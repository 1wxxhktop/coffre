# U23 — Mini-fenêtre d’accès rapide : maquettes et note d’isolation

**Statut : phase conception (PR 1 sur 3). Aucune implémentation.**
Cette PR ne modifie aucun code applicatif. Elle livre les maquettes et
la note d’isolation exigées par la fiche U23 de `docs/TACHES.md` avant
tout code, puis **STOP** : l’implémentation attend l’accord du
mainteneur sur les questions numérotées du § 7.

Zone de la PR : `scripts/capture-u23.mjs`, `docs/screenshots/u23/`,
ce document, et la colonne PR de la ligne U23 dans `docs/TACHES.md`
(statut « À faire » inchangé).

## 1. Avant — le comportement actuel, prouvé par le code

Le raccourci global de recherche rapide existe déjà (macOS
`⌘⇧Espace`, ailleurs `Ctrl+Shift+Espace`) :

- définition du raccourci : `src-tauri/src/lib.rs:466-474`
  (`Modifiers::SUPER` sur macOS, `CONTROL` sinon, plus `SHIFT`,
  `Code::Space`) ;
- enregistrement au démarrage, échec seulement journalisé :
  `src-tauri/src/lib.rs:1004-1006` ;
- à la frappe, le handler ne fait **que** ramener la fenêtre principale
  au premier plan (`unminimize`/`show`/`set_focus`) puis émettre
  `coffre:quick-search` : `src-tauri/src/lib.rs:959-967`. Il n’y a ni
  seconde fenêtre, ni recherche côté Rust ;
- côté interface, cet événement focalise et sélectionne la recherche de
  la barre haute : `src/components/VaultApp.tsx:591-594` (champ déclaré
  `src/components/VaultApp.tsx:517`, rendu dans la barre haute vers
  `src/components/VaultApp.tsx:1932-1946`).

Conséquence pour l’utilisateur, dans une autre application : toute la
fenêtre Coffre revient au premier plan, la recherche est dans la barre
haute de la liste principale, puis il faut ouvrir la fiche et copier
(bouton, ou raccourcis `i`/`p`/`t` de U21 sur l’élément sélectionné :
`src/components/VaultApp.tsx:668-750`). La palette `⌘K`/`Ctrl+K` ne
copie pas directement : elle ouvre la fiche de l’élément
(`src/components/VaultApp.tsx:2746-2754`, `onOpenItem` →
`paletteItem`, fiche ouverte dès `src/components/VaultApp.tsx:2756`).

**Captures avant réelles** (`docs/screenshots/u23/`, 1366×860 et
390×844, clair et sombre) : `avant-raccourci-<format>-<theme>.png`.
Limite honnête : le harnais web headless ne peut pas déclencher le
raccourci global Tauri ni les changements d’application du système.
Les captures avant reproduisent donc l’effet *interface* du raccourci,
lu dans le code ci-dessus, par un clic réel dans la recherche puis la
frappe réelle de « git ». Elles prouvent l’état de l’application
d’aujourd’hui, pas le geste système.

## 2. Après — maquettes par DOM temporaire divulgué

Les captures `apres-*.png` sont des **maquettes**, pas une
implémentation. `scripts/capture-u23.mjs` injecte dans la page réelle
des éléments temporaires qui n’utilisent que des classes existantes du
dépôt (`.palette`, `.palette__search`, `.palette__list`,
`.palette__section`, `.palette__option`, `.field`, `.input`,
`.checkbox`, `.button`, `.toast`, `.modal`) et portent la mention
visible « Maquette U23 ». Aucun fichier applicatif ni de styles n’est
modifié. La frappe, `↑`/`↓` et `Entrée` sont de vrais événements
clavier Playwright sur ce DOM temporaire.

| État maqueté | Parcours visé | Fichiers (×2 formats ×2 thèmes) |
| --- | --- | --- |
| Recherche à vide | Raccourci → champ focalisé, récents proposés | `apres-recherche-*.png` |
| Résultats | Frappe « git » → résultats, premier résultat sélectionné | `apres-resultats-*.png` |
| Copie au clavier | `Entrée` → retour « mot de passe copié », fenêtre refermée ensuite | `apres-copie-*.png` |
| Déverrouillage sur place | Coffre verrouillé → mot de passe maître saisi dans la mini-fenêtre, sans ouvrir la fenêtre principale | `apres-deverrouillage-*.png` |
| Perte de focus | La maquette est retirée du DOM (relevé du script), seule la légende l’atteste | `apres-disparition-focus-*.png` |
| Verrouillage | Verrouillage **réel** via la palette (`Ctrl+K` → « Verrouiller ») → écran de verrouillage réel, aucune palette ne survit | `apres-verrouillage-*.png` |
| Option ancien comportement | Réglage radio : mini-fenêtre ou comportement actuel (fenêtre principale + recherche) | `apres-option-ancien-*.png` |

32 fichiers au total (8 états × 1366×860/390×844 × clair/sombre),
dimensions vérifiées par le script, aucun débordement horizontal, et
palette contenue dans le viewport à chaque état.

**Objectif fiche — copier en moins de 3 secondes au clavier.**
Parcours cible : raccourci → taper la requête → `↓`/`↑` → `Entrée`.
Mesure sur la maquette, du début de la frappe à l’événement de copie
(la capture « résultats » et son attente de 350 ms sont incluses dans
la mesure, donc borne prudente) : **756 ms** (1366 clair), **642 ms**
(1366 sombre), **535 ms** (390 clair), **465 ms** (390 sombre), sur
cette machine, Chromium headless. Ce temps ne prouve **pas** celui de
la vraie fenêtre Tauri : il devra être remesuré en PR d’implémentation
(machine et méthode notées dans la PR), geste système compris.

Interactions proposées (à confirmer, § 7) : `↑`/`↓` naviguent
(comme `CommandPalette.tsx:106-116`), `Entrée` copie le mot de passe
puis ferme et rend le focus à l’application précédente, `Échap`
ferme sans rien copier, `Tab` reste piégé dans le champ unique
(`CommandPalette.tsx:117-120`), perte de focus ferme et efface.

## 3. Principe d’isolation retenu

La mini-fenêtre est une **surface d’affichage et de saisie non
digne de confiance** : elle ne détient jamais la session déverrouillée,
jamais de copie du coffre, jamais de secret durable. Le seul détenteur
des secrets reste le processus principal : Rust et la fenêtre
principale (`main`), où vivent déjà la session et le déverrouillage
(`src/state/VaultProvider.tsx:993`, verrouillage `lockWith`
`src/state/VaultProvider.tsx:1657-1708`). La mini-fenêtre ne parle
qu’au processus principal, par des événements ciblés (§ 4.3).

Aujourd’hui, cet isolement est déjà effectif par construction : la
seule capacité Tauri déclare la fenêtre `main` uniquement
(`src-tauri/capabilities/default.json:5-7`) et la configuration ne
déclare qu’une fenêtre (`src-tauri/tauri.conf.json:13-32`). Une
seconde fenêtre créée demain sans nouvelle capacité serait refusée
pour toute commande — il faut donc créer sa capacité à part, minimale,
et ne jamais lui appliquer la capacité par défaut.

## 4. Modèle de menace de la seconde fenêtre

### 4.1 Actifs et adversaires

- **Actifs** : session déverrouillée et clés en mémoire dans `main` ;
  mot de passe maître saisi pour le déverrouillage sur place ; secrets
  copiés (mot de passe, identifiant, code TOTP) ; métadonnées révélées
  à l’écran (titres, identifiants, adresses) ; historique du
  presse-papiers système.
- **Adversaires dans le périmètre** : code compromis ou XSS dans la
  WebView de la mini-fenêtre ; logiciels locaux de la même session
  utilisateur (capture/partage d’écran, lecture du presse-papiers) ;
  personne regardant l’écran par-dessus l’épaule.
- **Hors périmètre** (inchangé, cf. `docs/SECURITY.md` § 8) : système
  d’exploitation ou appareil compromis, enregistreur de frappes,
  caméra externe. Aucune de ces protections ne doit être sur-vendue.

### 4.2 Permissions Tauri minimales, par capacité séparée

État actuel vérifié dans `src-tauri/capabilities/default.json` :
capacité unique `default` pour `main` (`:3-7`), qui reçoit notamment
`core:event:default` (`:106`), les opérations de fenêtre
`:107-115`, le presse-papiers (`:61-62`), le coffre (`:99-105`), le
trousseau (`:67-69`), la biométrie (`:40-46`), le pont natif, SSH,
WebDAV, LAN et les mises à jour (`:8-118`).

Proposition pour la PR de socle (§ 6) : une **seconde capacité**,
par exemple `quick.json`, limitée à la fenêtre `quick`, avec
uniquement :

| Permission proposée | Pourquoi | Base actuelle |
| --- | --- | --- |
| `core:event:default` | Écouter/émettre les seuls événements du pont (§ 4.3) | déjà accordée à `main`, `default.json:106` |
| `core:window:allow-hide` | Fermer par perte de focus/Échap sans détruire la fenêtre | `default.json:108` |
| `core:window:allow-close` | Fermeture explicite si le mainteneur la veut | `default.json:107` |
| `core:window:allow-show`, `allow-set-focus`, `allow-unminimize` | Seulement si la mini-fenêtre doit se montrer elle-même ; sinon Rust le fait et on les retire | `default.json:111-112,115` |

Explicitement **refusées** à la mini-fenêtre : tout `allow-vault-*`
(`:99-105`), `allow-clipboard-*` (`:61-62` — la copie est exécutée par
`main`, § 4.4), trousseau/session (`:67-69`), biométrie (`:40-46`),
pont natif/extension/CLI/SSH, WebDAV/LAN, `open_external_url`,
autostart, tray, updater, `dialog:default` et `notification:default`
(`:116-117`), et le reste des opérations de fenêtre (`:109-110,113-115`
sauf décision contraire). Le contrôle existant
(`scripts/check-tauri-commands.mjs`) ne lit aujourd’hui que
`default.json` : la PR de socle devra l’étendre pour vérifier aussi la
capacité `quick` et son caractère minimal, faute de quoi une
permission ajoutée par erreur passerait inaperçue.

Point de vigilance relevé dans le code : le handler d’événements de
fenêtre ignore toute fenêtre qui n’est pas `main`
(`src-tauri/src/lib.rs:971-974`). La fermeture et la perte de focus de
la mini-fenêtre devront donc être branchées explicitement, pas
supposées couvertes. De même, l’instance unique et le lancement masqué
ramènent aujourd’hui `main` (`src-tauri/src/lib.rs:934-940,1001-1003`) :
à ne pas détourner silencieusement.

### 4.3 Le pont du processus principal : événements ciblés, zéro secret

Les événements actuels sont émis en diffusion (`app.emit`,
`src-tauri/src/lib.rs:955,966` ; constantes `src-tauri/src/tray.rs:14-16`).
Pour la seconde fenêtre, diffusion = fuite entre fenêtres. Proposition :
des événements **ciblés par fenêtre** (`emit_to` vers `main` ou
`quick` uniquement, à confirmer dans la version Tauri épinglée,
`src-tauri/Cargo.toml:18`), préfixés `coffre:quick-*`, sans aucun
secret dans les charges utiles :

| Sens | Événement proposé | Charge utile |
| --- | --- | --- |
| Rust → mini | ouverture | aucune (requête et sélection commencent vides) |
| mini → main | requête | texte tapé, jamais journalisé ni conservé après fermeture |
| main → mini | résultats | titre, type, identifiant et adresse affichés (métadonnées, § 4.5), identifiant d’élément interne ; **jamais** mot de passe, TOTP, notes ni champs — même règle que l’index de recherche existant (`src/lib/palette.ts:27-32`), recherche réutilisée (`src/lib/palette.ts:49-125`) |
| mini → main | demande de copie | identifiant d’élément + nature du champ (`password`/`username`/`totp`) |
| main → mini | retour de copie | libellé seul (« Mot de passe de GitHub copié ») |
| main/Rust → mini | verrouillage / fermeture | aucune ; la mini-fenêtre s’efface avant de se masquer |

La mini-fenêtre n’appelle **aucune commande Tauri de coffre** : elle
ne reçoit ni `vault-read`, ni le fichier `.coffre`, ni la clé de
session. Entrée distincte obligatoire : un branchement avant le
montage de l’application actuelle (`src/main.tsx:52-56` monte `App`
sans distinction de fenêtre) pour que la mini-fenêtre ne monte ni
`VaultProvider` ni le déchiffrement. Aucun stockage durable côté mini :
ni `localStorage`, ni IndexedDB, ni session de coffre — seul le thème
et la langue déjà partagés (`src/lib/settings.ts:4`) sont lus, et
aucun réglage nouveau ne doit y stocker autre chose qu’une énumération
non secrète (le choix mini/ancien comportement, § 7 Q11).

### 4.4 Copie et déverrouillage sur place

**Copie.** La mini-fenêtre ne voit jamais le secret : `main` exécute
la copie par le circuit existant — commande native
`clipboard_copy_secret` (`src-tauri/src/lib.rs:764-771`, déclarée
`src-tauri/build.rs:43`, autorisée à `main` par
`src-tauri/capabilities/default.json:62`, appelée par
`src/lib/clipboard.ts:53` via `copySensitive`) — puis le retour
« copié » seul revient à la mini-fenêtre. L’effacement différé réglable
(defaut 30 s, `src/lib/types.ts:784`) et l’effacement au verrouillage
restent ceux de `main`.

**Déverrouillage sur place (proposition retenue, à valider Q5).**
La mini-fenêtre affiche un champ mot de passe maître (maquette
`apres-deverrouillage-*.png`). À la validation, le mot de passe part
une seule fois, par l’événement ciblé, vers `main`, qui exécute son
flux de déverrouillage existant. Le champ est effacé immédiatement
(soumission, perte de focus, fermeture, verrouillage) ; le mot de passe
n’est ni journalisé, ni stocké, ni renvoyé à la mini-fenêtre. En cas
d’échec : message générique, la mini-fenêtre reste verrouillée et ne
conserve rien. Alternative écartée : déchiffrer dans la mini-fenêtre
(exigerait le fichier du coffre et une seconde session — contraire au
§ 3). La biométrie ne doit pas être accordée à la mini-fenêtre
(`default.json:40-46` reste à `main`) ; si le mainteneur la veut sur
place, elle devra être déléguée au processus principal comme une
demande, jamais comme une permission de la mini-fenêtre.

### 4.5 Verrouillage conjoint et perte de focus

Les deux fenêtres se verrouillent ensemble, exigence de la fiche :
toute voie de verrouillage existante doit aussi fermer et effacer la
mini-fenêtre — verrouillage manuel et icône de barre de menus
(`src/components/VaultApp.tsx:613` reçoit l’événement et appelle
`lock()`), inactivité/perte de focus/système (`src/hooks/useAutoLock.ts:56-58,80`),
verrouillage applicatif qui vide déjà session, éléments et
presse-papiers (`src/state/VaultProvider.tsx:1657-1708`), et
préparation au redémarrage (`prepareForRestart`,
`src/state/VaultProvider.tsx:1710`). Filet de sécurité proposé : un
numéro d’époque de session côté `main`, joint à chaque réponse ;
toute réponse d’une époque révolue est rejetée et la mini-fenêtre se
masque. Perte de focus de la mini-fenêtre seule : masquage + effacement
de la requête, de la sélection et du champ de mot de passe, **sans**
verrouiller le coffre — sauf si le réglage existant de verrouillage à
la perte de focus commande déjà le verrouillage global (Q6).

### 4.6 Captures et partages d’écran

La fiche demande l’exclusion des captures partagées « si le système le
permet ». Proposition : à la création de la fenêtre, Rust demande la
protection de contenu là où la version Tauri épinglée l’offre
(macOS : type de partage de la fenêtre ; Windows : affinité
d’affichage), et dégrade proprement ailleurs — jamais de promesse
Linux/Wayland non vérifiée. Ce n’est **pas** le `FLAG_SECURE` Android
(`docs/SECURITY.md` § 2.31, permissions `default.json:24-25`), qui ne
concerne que la fenêtre Android. La protection réelle et portable
reste comportementale : fenêtre brève, effacée à la perte de focus et
au verrouillage, aucun secret affiché (titres/identifiants seuls,
§ 4.3). L’état atteint par OS devra être documenté dans
`docs/SECURITY.md` par la PR d’implémentation, avec les plateformes
non couvertes nommées.

## 5. Ce que cette PR ne prouve pas

Aucune vraie seconde fenêtre Tauri n’existe encore : ni le geste du
raccourci global sur le système, ni la perte de focus réelle entre
applications, ni l’exclusion des captures, ni le multi-écran, ni
Windows/Linux n’ont pu être vérifiés ici. Tout cela est « Non
vérifié » et renvoyé aux PR suivantes (§ 6) et à la recette du
mainteneur.

## 6. Découpage des deux PR suivantes

**PR-B — socle isolé, sans aucun secret.** Fenêtre `quick` créée
masquée (configuration à côté de `main`, `src-tauri/tauri.conf.json:13-32`),
capacité séparée minimale (§ 4.2) et extension du contrôle de
capabilities, entrée distincte qui ne monte pas l’application
principale (§ 4.3), raccourci branché par Rust avec repli par défaut
sur l’ancien comportement, fermeture à `Échap`/perte de focus.
Preuves : la mini-fenêtre ne peut invoquer ni coffre, ni
presse-papiers, ni trousseau (tests du contrôle de capabilities) ;
coquille vide fonctionnelle sur macOS, dégradation capture testée
par OS. Aucune recherche, aucune copie dans cette PR.

**PR-C — fonctionnel, sur le socle prouvé.** Pont ciblé `coffre:quick-*`
(copie et déverrouillage délégués à `main`, § 4.3-4.4), recherche sur
l’index non secret existant, copie au clavier mesurée en Tauri réel
(objectif < 3 s, machine et méthode notées), déverrouillage sur
place, verrouillage conjoint (§ 4.5), réglage du mode
mini/ancien comportement (nouveau champ non secret dans les réglages
existants) avec l’ancien comportement comme porte de sortie,
captures avant/après réelles de l’implémentation, `docs/SECURITY.md`
mis à jour. La ligne U23 passera à « Livré » dans cette PR-là
seulement (version visée, numéro de PR, reste), jamais avant.

## 7. Questions pour le mainteneur

1. **Mode par défaut** : la mini-fenêtre est-elle le nouveau défaut du
   raccourci dès la PR-C, ou un opt-in pendant une version, l’ancien
   comportement restant le défaut ?
2. **Raccourci** : on garde `⌘⇧Espace` / `Ctrl+Shift+Espace`
   (`src-tauri/src/lib.rs:466-474`) pour la mini-fenêtre, ou en
   faut-il un autre, distinct de la saisie automatique
   (`src-tauri/src/lib.rs:476-484`) ?
3. **Touches de copie** : `Entrée` copie le mot de passe ; comment
   copier l’identifiant ou le code TOTP depuis la mini-fenêtre
   (`Alt+Entrée`, touches `i`/`p`/`t` de U21, autre) ?
4. **Après copie** : confirmation puis fermeture immédiate avec
   retour à l’application précédente (fiche), ou rester ouvert pour
   une seconde copie ? Quelle durée d’affichage du retour « copié » ?
5. **Déverrouillage sur place** : mot de passe maître seul (§ 4.4),
   ou aussi un bouton biométrie délégué à `main` ? La fenêtre
   principale verrouillée reste-t-elle visible derrière ?
6. **Perte de focus** : masquer la mini-fenêtre suffit-il, ou doit-elle
   aussi verrouiller le coffre quand le réglage « verrouiller à la
   perte de focus » est actif ?
7. **Icône de barre de menus** : son entrée de recherche rapide
   (`src-tauri/src/tray.rs:112-118`, qui montre aujourd’hui `main`)
   ouvre-t-elle la mini-fenêtre ou la fenêtre principale ?
8. **Métadonnées affichées** : identifiant et adresse visibles dans
   les résultats comme la palette actuelle, ou titre seul pour limiter
   l’exposition à l’écran ?
9. **Capture d’écran** : accepte-t-on une mini-fenêtre non exclue des
   captures là où le système ne le permet pas (§ 4.6), ou faut-il
   alors désactiver la mini-fenêtre sur ces plateformes ?
10. **Position** : fenêtre centrée sur l’écran du curseur/de
    l’application précédente, ou toujours sur l’écran principal ?
11. **Réglage persistant** : le choix mini/ancien comportement est-il
    stocké dans les réglages existants (énumération non secrète,
    `src/lib/settings.ts:4`) avec `mini` comme défaut proposé en Q1 ?
12. **Création de la fenêtre** : créée masquée au démarrage (plus
    rapide, surface présente en permanence) ou à la demande (zéro
    surface au repos, premier affichage plus lent) ?

## 8. Critères de fin rappelés (fiche U23)

Copier un mot de passe au clavier en moins de 3 secondes (à mesurer
sur la vraie fenêtre en PR-C) ; les deux fenêtres se verrouillent
ensemble ; option pour l’ancien comportement ; fenêtre absente des
captures partagées quand le système le permet ; permissions Tauri
minimales et aucune copie durable du coffre (§ 4.2-4.3).
## 9. Implémentation — tranche 1 livrée dans cette PR (arbitrages mainteneur)

Les douze questions du § 7 ont été arbitrées par le mainteneur ; elles
prévalent sur la note en cas d’écart. La première tranche du § 6 (socle +
fonctionnel, fusionnées sur arbitrage) est livrée ici ; la seconde tranche
(durcissement et retours de recette, § 9.3) reste à faire et la ligne U23
reste « À faire » tant que le critère de la fiche n’est pas prouvé en
Tauri réel.

### 9.1 Arbitrages appliqués

- **Défaut** : la mini-fenêtre est le nouveau défaut du raccourci global
  existant (⌘⇧Espace / Ctrl+Shift+Espace, distinct de la saisie
  automatique) ; l’ancien comportement est conservé en option des
  réglages existants (`quickSearchMode`, énumération non secrète, défaut
  `mini`). Rust porte le mode (`quick_set_mode`, fenêtre principale
  uniquement) : raccourci et icône de barre de menus suivent le même
  routage. L’entrée « Recherche rapide » de la barre de menus ouvre donc
  la mini-fenêtre par défaut.
- **Copie** : Entrée = mot de passe ; i/p/t comme U21 (voir écart 9.2).
  Après copie, la fenêtre **reste ouverte** pour une seconde copie avec un
  bref retour « copié » (arbitrage explicite, contraire à la fermeture
  immédiate de la fiche, amendée dans la fiche du § 5 de TACHES.md).
- **Déverrouillage sur place** : mot de passe maître et bouton biométrie
  délégué à la fenêtre principale, dès cette tranche.
- **Focus** : perte de focus = masquage + effacement, sauf si le réglage
  « verrouiller à la perte de focus » est actif (alors verrouillage
  conjoint, décidé par la fenêtre principale).
- **Métadonnées** : identifiant et adresse visibles comme la palette.
- **Position** : écran du curseur quand Tauri le permet
  (`cursor_position` + `monitor_from_point`, tiers supérieur centré),
  sinon écran principal, sinon centrage Tauri.
- **Création** : à la demande (aucune surface au repos), par le constructeur
  Rust à la première activation ; la fenêtre masquée est ensuite réutilisée.
- **Captures** : protection de contenu demandée à la création
  (`content_protected(true)`) sans désactiver la fonctionnalité quand le
  système ne l’honore pas ; limites documentées dans SECURITY.md § 2.33.

### 9.2 Écarts d’API Tauri réelle par rapport à la note

1. **Déclaration de la fenêtre** : la note proposait une fenêtre déclarée
   dans `tauri.conf.json` créée masquée. L’arbitrage « création à la
   demande » prime : la fenêtre est construite par
   `WebviewWindowBuilder` dans Rust (`quick_window.rs`) à la première
   activation. Aucune entrée statique dans la configuration.
   Conséquence : avant la première activation, aucune surface n’existe ;
   après, la WebView masquée est réutilisée (pas de destruction/recréation).
2. **Touches i/p/t pendant la saisie** : dans la mini-fenêtre, le champ de
   recherche a le focus ; les lettres nues y sont donc de la frappe de
   requête (U21 ne s’applique que hors saisie). Implémentation : i/p/t
   directs quand le champ n’a pas le focus (liste focalisée après un clic,
   contexte U21), Alt+I / Alt+P / Alt+T pendant la saisie, Entrée = mot de
   passe. L’aide en pied de fenêtre l’indique.
3. **Pont par événements ciblés** : `emit_to` Rust et `emitTo` JS confirmés
   dans l’API épinglée (tauri 2.12.5). Le pont vit dans
   `QuickSearchBridge`, monté en permanence dans la fenêtre principale y
   compris verrouillé (VaultApp, lui, n’existe que déverrouillé).
   L’entrée distincte `?window=quick` ne monte ni `VaultProvider` ni
   déchiffrement ; seuls thème et langue des réglages existants sont lus.
4. **Masquage depuis la mini-fenêtre** : sa capacité inclut
   `allow-hide`/`allow-close` (masquage et fermeture interceptée côté
   Rust = masquage), pas de `show`/`set-focus` : Rust montre et focalise.
5. **Verrouillage conjoint** : un numéro d’époque de session côté pont
   rejette les réponses d’une époque révolue ; tout passage à l’état
   verrouillé émet `coffre:quick-locked` puis fait masquer la fenêtre par
   la commande `quick_hide` (fenêtre principale uniquement).

Isolation vérifiée mécaniquement : `scripts/check-tauri-commands.mjs`
étendu — la capacité `quick` doit viser exactement la fenêtre `quick` et
n’autoriser que `core:event:default`, `core:window:allow-hide` et
`core:window:allow-close` ; toute permission de coffre, presse-papiers,
trousseau ou biométrie y serait un échec de lint.

### 9.3 Tranche 2 (reste nommé)

Durcissement et retours de la note, après recette manuelle du mainteneur
en Tauri réel : mesure du critère « copier en moins de 3 secondes au
clavier » (machine et méthode notées), focus réel entre applications,
multi-écran, exclusion des captures par OS (macOS/Windows honoré ? Linux),
retour à l’application précédente, captures avant/après réelles de
l’implémentation. La ligne U23 passera à « Livré » dans une PR ultérieure
si et seulement si ce critère est prouvé.

### 9.4 Correctifs suite aux audits de la tranche 1

- **Course d'initialisation.** À la première activation, l'événement
  d'ouverture pouvait partir avant l'enregistrement des écouteurs JS
  (`locked=null` durable). Désormais la mini-fenêtre notifie sa
  préparation au montage et demande l'état courant au pont ; Rust
  attend cette préparation (`quick_ready`, repli borné 1,5 s puis
  affichage quand même) pour une fenêtre nouvellement créée. Une
  fenêtre déjà chargée s'affiche immédiatement. Résidu Tauri réel :
  les délais réels de chargement de WebView restent à confirmer en
  recette (tranche 2).
- **Alt+I/P/T sur macOS.** Le raccourci en saisie utilise `event.code`
  (`KeyI`/`KeyP`/`KeyT`), jamais la touche composée par Alt ; rien ne
  part pendant une composition IME. Les touches nues restent pour le
  contexte hors saisie, via `event.key`.
- **Blur de la fenêtre principale.** Tant que la mini-fenêtre est
  visible (marqueur du pont, signalé par Rust avant focalisation),
  le blur de main n'applique pas le verrouillage à la perte de focus.
- **Purge avant masquage.** Échap et toute demande de masquage
  purgent mot de passe, requête et métadonnées avant le hide
  (§2.33 de SECURITY.md pour le résidu sans acquittement synchrone).
- **Protocole daté et routage initial.** Le `requestId` émis par la
  mini est porté par les réponses et comparé côté mini (réponse
  périmée de même époque rejetée) ; avant la première synchronisation
  du réglage, Rust retombe sur le mode classique au lieu d'ouvrir la
  mini ; Entrée hors champ copie comme Entrée dans le champ.
- **Preuves headless complémentaires.** Parcours e2e Chromium headless de
  la mini-fenêtre web à IPC Tauri simulé (`e2e/quick-window.spec.ts`) :
  recherche, copie Entrée/Alt+T, fenêtre toujours ouverte après copie,
  déverrouillage sur place effaçant le champ, aucun débordement horizontal
  à 680 px et 390 px ; compteur d’usage resynchronisé dans la fenêtre
  principale après une copie rapide ; calcul de position d’écran en
  fonction pure testée (centrage, tiers supérieur, saturation, origine
  négative multi-écran).
