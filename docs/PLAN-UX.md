# Plan UX — une interface plus calme et plus directe

Document destiné à un agent de développement. Il vient d’une revue de 11 écrans
de la 0.18.0 (10 décembre 2026, commit `926c155`) avec un coffre de 10 comptes,
en 1366 × 860 et 390 × 844.

**Constat.** La base est solide : identité visuelle, trois colonnes, palette
`⌘K`, copie au clic, thème clair. Il ne faut **pas de refonte**. Il faut moins
d’alertes, des actions mieux hiérarchisées et un meilleur premier lancement.

Les règles de [AGENTS.md](../AGENTS.md) et de [DESIGN.md](DESIGN.md)
s’appliquent intégralement. Pour lancer un agent :
[PROMPT-AGENT-UX.md](PROMPT-AGENT-UX.md).

---

## 1. Vue d’ensemble

| Tâche | Sujet | Priorité | Taille | Maquette à valider |
| --- | --- | --- | --- | --- |
| U14 | Cinq défauts visibles | P0 | S | Non |
| U15 | Fiche : actions utiles en premier | P1 | S | Oui |
| U16 | Formulaire : l’essentiel d’abord | P1 | M | Oui |
| U17 | Alertes plus calmes | P1 | S | Non |
| U18 | Premier lancement en trois étapes | P1 | M | Oui |
| U19 | Accueil et barre latérale allégés | P1 | M | Oui |

### Ordre et parallélisme

```text
U14 (seule, d’abord) ─┬─► piste A : U15 ─► U16 ─► U17
                      └─► piste B : U18 ─► U19
```

- **U14 passe en premier** : elle touche les fichiers des deux pistes.
- **Piste A** (`ItemDialog.tsx`, `ItemRow.tsx`) et **piste B**
  (`Dashboard.tsx`, `Sidebar.tsx`) peuvent avancer **en même temps**, avec un
  agent par piste.
- **Dans une piste, une tâche à la fois** : elles modifient les mêmes fichiers.
- `CHANGELOG.md`, `src/lib/i18n-text.ts` et `VaultApp.tsx` sont communs aux deux
  pistes : s’attendre à de petits conflits et relire le CHANGELOG après chaque
  rebase.

### Règles propres à ce plan

1. **Maquette avant code** pour U15, U16, U18 et U19 : elles changent des
   habitudes. Montrer au mainteneur une maquette en thèmes clair et sombre, en
   bureau et en 390 px, puis attendre son accord.
2. **Aucune fonction retirée.** Une action déplacée reste accessible au clavier,
   dans un menu et avec le même nom accessible.
3. **Aucun changement** de format `.coffre`, de calcul du score de sécurité, ni
   de requête réseau.
4. **Captures avant et après** dans la PR : 1366 × 860 et 390 × 844, dans les
   deux thèmes.
5. Les noms de fonctions cités datent du commit `926c155`. Vérifier qu’ils
   existent encore, et signaler tout défaut déjà corrigé entre-temps.

---

## U14 — Cinq défauts visibles

| # | Défaut constaté | Cause | Résultat attendu |
| --- | --- | --- | --- |
| 1 | « Verrouiller » est coupé de moitié en bas de la barre latérale | Trois colonnes égales dans `.sidebar__footer-actions` (`app.css`). Le bouton va jusqu’à 324 px alors que la barre s’arrête à 272 px, mesuré à 1180, 1366, 1440 et 1920 px | Bouton entièrement visible et cliquable, en français et en anglais |
| 2 | « Réglages » s’ouvre sur « Synchronisation » | `onOpenSettings('sync')` écrit en dur sur `.sidebar__action--settings` (`Sidebar.tsx`) | Ouverture sur « Général ». Les alertes de synchronisation et de conflits continuent d’ouvrir « Synchronisation » |
| 3 | Initiales trompeuses : « Banque Postale » affiche L, « Impots.gouv » affiche G | `monogramForHost` prend l’initiale du domaine (`serviceIcons.ts`) | Initiale du **titre** ; celle du domaine seulement si le titre n’a ni lettre ni chiffre. Teinte toujours stable pour un même compte |
| 4 | Sur le tableau de bord, le lien des « Points d’attention » s’appelle « Tableau de bord » mais ouvre le bilan de sécurité | Texte en dur, non traduit (`Dashboard.tsx`) | « Voir le bilan de sécurité », traduit |
| 5 | « Changer le mot de passe » est proposé pour un compte sans 2FA au mot de passe solide | Le bouton s’affiche pour toute alerte dans `issueBanner` (`ItemDialog.tsx`) | Bouton réservé aux problèmes de mot de passe (`PASSWORD_ISSUE_CATEGORIES`) |

### Tests
- e2e : le bord droit de « Verrouiller » ne dépasse pas celui de la barre
  latérale, à 1180, 1366 et 1920 px, dans les deux langues.
- e2e : « Réglages » ouvre « Général ».
- Vitest : initiales de « Banque Postale » (B), « Impots.gouv » (I), d’un titre
  accentué et d’un titre sans lettre. Le test actuel qui attend « E » pour
  « Intranet » sur `portail.exemple.fr` doit changer : c’est le défaut corrigé.
- e2e : un compte sans 2FA au mot de passe solide ne propose pas de changer le
  mot de passe ; un compte faible le propose.

---

## U15 — Fiche : actions utiles en premier

### Pourquoi
Le bouton le plus visible d’une connexion est « Modifier », alors qu’on ouvre
une fiche surtout pour copier ou se connecter. « Alias e-mail », rarement utile,
occupe autant de place que « Copier le mot de passe ».

### Conception
- Dans `primaryAction` et `secondaryActions` (`ItemDialog.tsx`), pour une
  connexion :
  - **action principale** : « Copier le mot de passe » ;
  - **action secondaire** : « Ouvrir le site », si une adresse sûre existe
    (`safeExternalUrl`) ;
  - « Alias e-mail » passe dans le menu « … ».
- « Modifier » **reste sur la ligne du titre à toutes les largeurs** (demande
  explicite du mainteneur), dans un style secondaire.
- Les autres actions restent sur **une seule ligne** justifiée.
- Autres types : l’action principale copie la valeur la plus utile (numéro de
  carte, clé d’API…) ; à défaut, garder l’affichage actuel.
- Édition et corbeille : inchangées.

### Critères d’acceptation
- Copier un mot de passe demande un seul clic, sur le bouton le plus visible.
- Sans adresse, la ligne reste équilibrée, sans bouton mort.
- « Alias e-mail » reste accessible au clavier par le menu.

### Tests
Adapter `design.spec.ts`, `comfort.spec.ts` et `accessibility.spec.ts` ; ajouter
un cas avec et un cas sans adresse.

---

## U16 — Formulaire : l’essentiel d’abord

### Pourquoi
Créer une connexion fait traverser « Coffre », « Étiquettes », puis « Rappel
d’échéance », placé **entre** l’identifiant et le mot de passe.

### Conception
- Ordre pour une connexion : **site, titre, identifiant, mot de passe**.
- Le titre se remplit depuis le site (`github.com` → « GitHub ») tant que
  l’utilisateur ne l’a pas modifié. Calcul local, sans requête réseau.
- **À la création**, champ mot de passe vide : proposer dessous un mot de passe
  fort avec « Utiliser ». Ne **jamais** préremplir le champ : l’utilisateur
  enregistre souvent un mot de passe qui existe déjà. Rien n’est proposé en
  modification.
- Une suggestion utilisée suit l’historique du générateur, comme aujourd’hui.
- Le reste passe sous « Plus d’options » : coffre, étiquettes, rappel
  d’échéance, 2FA, champs personnalisés, notes, pièces jointes.
- En modification, « Plus d’options » est ouvert si l’un de ces champs est
  rempli : aucune donnée existante ne doit sembler avoir disparu.
- Avec plusieurs coffres, le coffre de destination reste visible sans déplier.

### Critères d’acceptation
- Enregistrer une connexion demande au plus quatre champs, sans défiler en
  1366 × 860.
- Une erreur dans un champ replié déplie la section et y place le focus.

### Tests
- Vitest : déduction du titre (sous-domaines, `co.uk`, adresse IP, saisie
  invalide).
- e2e : création minimale, suggestion utilisée, suggestion ignorée, modification
  d’un élément complet. Adapter `expiry-reminder.spec.ts`, `formatting.spec.ts`
  et `e2e/helpers.ts`.

---

## U17 — Alertes plus calmes

### Pourquoi
Dans le coffre de test, 9 comptes sur 10 portaient le même badge orange. Quand
tout alerte, plus rien n’alerte. Sur une fiche, la faiblesse du mot de passe est
dite trois fois : jauge, bandeau et bloc « Sécurité ».

### Conception
- **Liste** (`ItemRow.tsx`) : badge seulement pour `breached`, `weak` et
  `reused`. Les autres catégories restent dans la fiche, le bilan de sécurité et
  les listes filtrées ouvertes depuis ce bilan.
- Le niveau se distingue par la forme ou le texte, pas par la seule couleur.
- **Fiche** : un problème de mot de passe est dit **une fois**, sous le mot de
  passe, avec **une** action principale. Le bloc « Sécurité » garde les
  informations non répétées (ancienneté, réutilisation, fuites, 2FA).
- « Sans 2FA » devient une suggestion neutre, pas une alerte orange.
- Le score et le contenu du bilan de sécurité ne changent pas.

### Critères d’acceptation
- Un compte au mot de passe solide mais sans 2FA n’a pas de badge dans la liste.
- Un compte compromis, faible ou réutilisé en a un, lisible sans la couleur.
- Le nombre de problèmes du bilan est identique avant et après.

### Tests
Vitest pour le choix des badges ; e2e dans `security-dashboard.spec.ts` et
`comfort.spec.ts` ; axe dans les deux thèmes.

---

## U18 — Premier lancement en trois étapes

Précise **U02** (onboarding guidé) et sert de point d’entrée à **U01**
(assistant de migration).

### Pourquoi
L’accueil d’un coffre vide affiche des zéros et un anneau vert sans valeur. Il
ne propose pas d’importer ses mots de passe, alors que c’est la première chose
que fait quelqu’un qui change de gestionnaire.

### Conception
- Tant que le coffre est vide, `Dashboard.tsx` affiche trois étapes à la place
  des statistiques :
  1. **Importer** vos mots de passe, ou ajouter le premier à la main ;
  2. **Installer l’extension** (rouvre `ExtensionOnboarding`) ;
  3. **Prévoir la récupération** : sauvegarde ou phrase de récupération.
- « Importer » ouvre directement la page « Sauvegarde et import ».
- Chaque étape se coche d’après **l’état réel** (éléments présents, extension
  associée, sauvegarde faite), pas après un simple clic.
- Les étapes restantes demeurent visibles, en format réduit, après le premier
  élément. Elles peuvent être masquées et retrouvées dans les réglages.
- Web et Android : n’afficher que les étapes possibles sur la plateforme.
- Aucune donnée d’usage envoyée ; l’état masqué est une préférence locale.

### Critères d’acceptation
- Depuis un coffre vide, l’import s’ouvre en un clic.
- Aucun zéro ni score vide n’est affiché tant qu’il n’y a rien à mesurer.

### Tests
e2e dans `dashboard.spec.ts` : coffre vide, import puis retour à l’accueil,
étapes cochées, étapes masquées. Vérifier aussi 390 px et le clavier seul.

---

## U19 — Accueil et barre latérale allégés

### Pourquoi
L’accueil répète la barre latérale (compteurs par type) et affiche deux fois
« Nouvel élément ». La barre latérale liste tous les types, même vides.

### Conception
- **Accueil** d’un coffre rempli, dans cet ordre : recherche, comptes récents,
  trois actions de sécurité au plus, puis l’état des sauvegardes et de la
  synchronisation s’il demande une action.
- Un seul bouton « Nouvel élément » par écran. Les compteurs à zéro
  disparaissent.
- **Barre latérale** : les types sans élément sont regroupés sous « Autres
  types », repliés par défaut. Un type apparaît dès son premier élément. L’état
  replié est une préférence locale.
- Le type affiché reste visible même s’il est vide, pour ne jamais perdre sa
  position.
- La palette `⌘K` et le rail de 64 px donnent toujours accès à tous les types.

### Critères d’acceptation
- En 1366 × 860, l’accueil montre la recherche, les récents et les actions de
  sécurité sans défiler.
- Aucun type d’élément ne devient inaccessible à la souris, au clavier ou sur
  mobile.

### Tests
Adapter `dashboard.spec.ts`, `Sidebar.test.ts`, `Dashboard.test.ts` et
`e2e/helpers.ts` ; ajouter le passage d’un type de vide à non vide.

---

## 2. Suivi

| Tâche | État | PR |
| --- | --- | --- |
| U14 | À faire | — |
| U15 | À faire, après U14 | — |
| U16 | À faire, après U15 | — |
| U17 | À faire, après U16 | — |
| U18 | À faire, après U14 | — |
| U19 | À faire, après U18 | — |

Chaque PR met à jour sa ligne ici et dans [ROADMAP.md § 7.7](ROADMAP.md).
