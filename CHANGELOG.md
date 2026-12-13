# Journal des changements

## Non publié

- Extension (A17) : le corpus de détection est désormais rejoué dans Chromium
  avec l'extension chargée. Un échantillon documenté de 16 cas (12 pages
  login du corpus JSDOM et 4 pages structurelles : iframe de même origine,
  iframe d'une autre origine, formulaire injecté tardivement, formulaire
  masqué puis affiché) vérifie la détection réelle (mise en page réelle) et
  la valeur effectivement reçue par la page après remplissage. Le taux
  navigateur, publié séparément du taux JSDOM dans docs/QA-FINAL.md, est
  gardé par e2e/corpus/baseline-browser.json : la suite échoue si le taux
  baisse sous le seuil. Aucune logique de détection modifiée, aucun format
  ni manifeste changé.

- Extension (A09) : les connexions en deux étapes sont prises en charge.
  Quand un site demande d'abord l'identifiant, l'extension le reconnaît avec
  la même prudence qu'Android (autocomplete="username" seul, ou plusieurs
  indices concordants avec un contexte de connexion ; un champ e-mail seul de
  newsletter ne propose rien), remplit l'identifiant seul — le mot de passe
  n'est jamais transmis à la page de première étape — puis présente le compte
  choisi en premier à la seconde étape, pour le même onglet et le même site.
  À l'enregistrement, l'identifiant de la première étape et le mot de passe
  de la seconde sont réunis en un seul compte. Correctif d'audit : un
  contexte bloquant (recherche, réinitialisation, abonnement, paiement)
  refuse la première étape même avec autocomplete="username", le chemin
  sans autocomplete exige deux sources de contexte de connexion concordantes
  (un bouton « Continuer » générique de commande invitée ne suffit pas), et
  le repli injecté du popup ne reçoit mot de passe et TOTP que si la sonde a
  explicitement confirmé la seconde étape — sinon l'identifiant seul.
  Corpus : la page de première étape devient un cas positif, onze variantes
  ajoutées (dont sept pièges : newsletter, commentaire, réinitialisation de
  mot de passe, recherche, réinitialisation et recherche malgré
  autocomplete="username", commande invitée), taux de détection inchangé à
  100 % par catégorie. Aucune nouvelle permission du manifeste, format
  inchangé.

- Extension (P19, constats EXT-02/07/08) : l’appairage natif est lié aux clés.
  Le code à six chiffres devient un SAS calculé depuis un transcript ordonné
  (version, rôles, kind, recover, deux clés publiques) que l’extension, le
  desktop et le CLI recalculent — écart = abandon sans stockage. C’est un
  contrôle de cohérence seulement (un substitut actif recalcule le SAS de
  chacune de ses jambes, et 6 chiffres se meulent hors ligne) : la barrière
  réelle est la comparaison visuelle du code **et des deux empreintes
  croisées** hex16 affichées des deux côtés (l’extension affiche désormais
  l’empreinte de l’application reçue, le CLI celle du desktop). La modale
  desktop affiche aussi l’identifiant et le nom déclarés par l’extension
  (indicatif seulement). **Changement cassant pour les nouveaux appairages** :
  `BRIDGE_PROTOCOL_VERSION` passe à 3, lié au transcript et à un domaine HKDF
  distinct ; aucun nouvel appairage v2 n’est accepté (extension, desktop,
  CLI) — mettre à jour puis réappairer. Les sessions déjà appairées sont
  conservées transitoirement (tolérance `hello` bornée une release, clés v1
  inchangées ; résiduel et révocation globale dans `docs/SECURITY.md` § 2.11).
  La restauration d’appairage (`recover`) est liée au transcript et visible
  des deux côtés (« Restaurer l’appairage existant »), jamais silencieuse.
  Tentatives : 5 `pair-begin` bien formés / 5 min par kind côté application
  (`pairing-rate-limited`), expiration de 120 s inchangée. Format `.coffre`
  inchangé ; trames chiffrées et AAD inchangés.
- Formulaire : l’essentiel d’abord (U16). Pour une connexion, l’ordre devient
  site, titre, identifiant, mot de passe ; le titre se déduit du site
  (github.com → « GitHub », calcul local sans réseau) tant que l’utilisateur
  ne l’a pas tapé lui-même. À la création, un mot de passe fort est proposé
  sous le champ vide avec « Utiliser » (jamais pré-rempli, rien en
  modification ; une suggestion utilisée suit l’historique du générateur et
  est consommée à l’enregistrement, comme aujourd’hui). Le reste — coffre
  (sauf quand plusieurs coffres existent, toujours visible), étiquettes,
  rappel d’échéance, 2FA, champs personnalisés, notes, pièces jointes,
  séquence de saisie automatique, éléments associés et favori — passe sous
  « Plus d’options », ouvert d’office en modification quand un de ces champs
  est rempli. Une erreur dans un champ replié déplie la section et y place
  le focus. Les autres types gardent leur structure. Format inchangé.

- Alertes plus calmes (U17) : dans la liste, badge seulement pour un mot de
  passe compromis (« Compromis », bouclier, bordure pleine forte et texte en
  capitales), faible (« Faible », triangle) ou réutilisé (« Réutilisé », copie,
  bordure en tirets) — le niveau se distingue par l'icône, le libellé traduit
  et la forme, pas par la seule couleur ; les autres catégories (sans 2FA,
  ancien, HTTP, incomplet…) n'ont plus de badge de liste mais restent dans la
  fiche, le bilan de sécurité et les listes filtrées ouvertes depuis ce bilan.
  En fiche, un mot de passe faible est dit une fois sous le mot de passe
  (bandeau avec « Générer » en action principale ; la jauge et la ligne
  « Robustesse » du bloc Sécurité ne le répètent plus) ; le bloc Sécurité
  garde ancienneté, réutilisation, fuites connues et double authentification.
  « Sans 2FA » devient une suggestion neutre (icône info, plus d'alerte
  orange), dans le bandeau comme dans le bloc Sécurité. Score et contenu du
  bilan inchangés (calcul de `security.ts` non touché).

- Extension (P20, constat EXT-03) : le mode Web exige désormais un
  appairage. L’application Web et l’extension dérivent une clé de session
  (ECDH P-256 / HKDF / AES-GCM, primitives du pont natif) après autorisation
  explicite dans l’application, avec un code lié aux deux clés publiques ;
  avant chaque opération sensible, l’extension exige une preuve fraîche à
  usage unique et l’application refuse sans preuve récente. Sans appairage
  valide, un faux serveur local n’obtient ni n’impose aucun identifiant
  (harnais `extension/webModeFakeServer.test.ts` inversé en non-régression).
  Le repli silencieux « auto/desktop → onglet » est supprimé : sans pont
  natif, statut explicite d’appairage requis ou de mise à jour.
  **Changement cassant** : `EXTENSION_BRIDGE_VERSION` passe à 3 ; une
  application Web v2 est refusée explicitement — mettre à jour Coffre dans
  l’onglet et réappairer (l’adresse configurée est conservée). Clé applicative
  en IndexedDB de l’origine (jamais `localStorage` ni le contenu chiffré du
  coffre : format inchangé) ; clé extension liée à l’origine configurée.
  Limites (même origine) et migration dans `docs/SECURITY.md` § 2.10.

- Fiche : actions utiles en premier (U15). Sur une connexion, « Copier le mot
  de passe » devient le bouton le plus visible (primaire, en tête de la ligne
  d’actions) et « Ouvrir le site » s’ajoute en secondaire seulement si une
  adresse sûre existe (safeExternalUrl) ; sans adresse, « Copier » occupe
  seul la ligne. « Alias e-mail » quitte la ligne pour le menu « … » (toujours
  accessible au clavier) et « Modifier » reste sur la ligne du titre à toutes
  les largeurs, en style secondaire. Pour les autres types, l’action
  principale copie la valeur la plus utile (numéro de carte, IBAN, secret
  d’API, clé de licence…) quand elle existe ; à défaut, l’affichage est
  inchangé. Édition, corbeille et calcul du score de sécurité inchangés.
- Annuler une suppression (U20) : après la mise à la corbeille d’un ou
  plusieurs éléments, la notification propose « Annuler » pendant au moins
  8 secondes, compte à rebours suspendu au survol et au focus. L’annulation
  restaure les éléments depuis la corbeille via l’API existante
  (restoreItem) : elle ne rejoue aucun instantané, donc une modification
  synchronisée entre-temps est conservée, jamais écrasée. L’action
  facultative des notifications est générique (ToastProvider) ; la
  suppression définitive garde sa confirmation et ne propose pas
  d’annulation.
- Recherche tolérante aux fautes (U22) : « gihub » trouve GitHub, dans la
  liste comme dans la palette. Les résultats exacts gardent la tête et
  leur ordre ; les éléments proches (distance d’édition bornée,
  transposition comprise, mots de moins de 4 lettres exclus) ne sont
  ajoutés qu’en dessous de 5 résultats exacts. Aucun secret nouvellement
  indexé : la proximité se calcule sur les mêmes textes que la recherche
  exacte. Bench à 100 000 éléments (machine de développement, médianes
  de 3) : index 167 → 165 ms, 120 recherches exactes 226 → 228 ms
  (écart dans le bruit, chemin exact inchangé) ; le scénario de fautes
  ajouté à `bench:vault` mesure à part le seul repli tolérant
  (2 344 ms pour 20 requêtes fautives sur 100 000 éléments).
- Copier au clavier (U21) : sur l’élément sélectionné ou la ligne parcourue
  au clavier, `i` copie l’identifiant, `p` le mot de passe et `t` le code
  2FA (mêmes chemins de copie que la fiche, avec l’effacement automatique
  réglé), `o` ouvre le premier site sûr ; `?` affiche l’aide de tous les
  raccourcis et chacun est rappelé sur la commande correspondante de la fiche.
  Aucun raccourci pendant une saisie, une sélection de texte, un menu ouvert
  ou la sélection multiple ; sans code 2FA ni site, la touche reste sans
  effet. Format inchangé.
- Quatre défauts visibles corrigés (U14) : le bouton « Verrouiller » de la
  barre latérale passe sur sa propre ligne en pleine largeur et ne déborde
  plus en français ni en anglais ; le monogramme d’un élément prend
  l’initiale de son titre (celle du domaine seulement si le titre n’a ni
  lettre ni chiffre, teinte toujours dérivée du domaine) ; le lien des
  « Points d’attention » du tableau de bord s’appelle désormais « Voir le
  bilan de sécurité » et est traduit en anglais ; le bouton « Changer le mot
  de passe » d’une fiche n’est proposé que pour un problème de mot de passe
  (catégories PASSWORD_ISSUE_CATEGORIES), plus pour un compte sans 2FA au mot
  de passe solide. Le calcul du score de sécurité est inchangé.
- Extension (P16) : protection du menu et du bandeau d’enregistrement contre
  le détournement de clic. Avant un remplissage, un mot de passe proposé à
  l’inscription, un enregistrement ou la délivrance des détails d’une
  connexion depuis une surface intégrée à la page, le content script doit
  prouver que la surface est visible, stable et au premier plan (parents
  compris, délai minimal de 700 ms) ; le service worker n’accepte que des
  preuves fraîches, à usage unique, liées à l’onglet et au cadre, avec un
  horodatage d’affichage borné. Le contrôle balaie toute la surface (grille
  dense et peintres de toute position, shadow roots ouverts compris) et le
  moniteur le rejoue toutes les 150 ms. Les cartes et les identités
  demandent une confirmation explicite supplémentaire dans le menu, avec
  preuve re-vérifiée au clic de confirmation. Couvert par le smoke sur des
  pages locales hostiles (menu transparent, recouvert, déplacé ou réduit,
  leurres relative, enfant statique, backdrop-filter, shadow DOM et bouton
  seul, confirmation camouflée, clic trop rapide). Détails et limites
  restantes dans `docs/SECURITY.md` § 2.9.
- Budgets de poids et de vitesse (O11) : `bun run budget` fait échouer la
  CI « Qualité » (après le build PWA) si le JS/CSS du premier écran dépasse
  la mesure du 11 décembre 2026 + 3 % ; `bun run bench:report` mesure
  déverrouillage, recherche et ouverture de fiche à 100 / 1 000 / 10 000
  éléments (médiane, machine notée dans `docs/QA-FINAL.md` §8) et la CI
  publie ce rapport en artefact sans bloquer sur les temps. Aucun code
  applicatif modifié.

- Le bouton « Réglages » de la barre latérale ouvre de nouveau la page
  « Général ». Les alertes de conflits et de synchronisation ouvrent toujours
  « Synchronisation ».
- CLI : le pont desktop compile de nouveau sans avertissement sur Linux, macOS et
  Windows.
- Conflits de synchronisation visibles hors des réglages (Q9) : la barre
  latérale affiche un badge compteur quand des éléments portent un marqueur
  de conflit de synchronisation (hors corbeille), et le tableau de bord
  affiche un point d’attention cliquable. Dans les deux cas, le clic ouvre
  les réglages. La liste des conflits à examiner dans les réglages de
  synchronisation est inchangée et partage le même helper
  (`pendingConflictItems`) ; aucun changement au marqueur ni à la fusion.
- Migration tolérante des clés d’alias (`aliasKeys`) : le nom de service n’est
  plus une énumération fermée mais une chaîne bornée (`[a-z0-9-]{1,32}`). Une
  entrée d’un service inconnu (par exemple un futur `fastmail` écrit par une
  version plus récente) est préservée à l’identique — jamais déchiffrée,
  exposée ni convertie — et survit aux sauvegardes, à la rotation du mot de
  passe et aux fusions ; l’ouverture signale un avertissement. La création
  reste limitée aux services connus. Attention retour arrière : les versions
  antérieures rejettent toujours ces fichiers, ne les rouvrez pas avec une
  version plus ancienne.
- CLI via l'application desktop déverrouillée (X11, phase Unix) :
  `coffre-cli list|get|totp` peut désormais être servi par le pont natif
  de l'application déverrouillée, sans saisir le mot de passe dans le terminal
  et sans que le CLI reçoive jamais la clé maîtresse. La commande `run` n'est
  pas servie par le pont : elle reste exécutée localement, fichier lu avec le
  mot de passe saisi dans le terminal. Appairage du CLI
  distinct de celui de l'extension (clé séparée, confirmation dans
  l'application), messages additifs uniquement (protocole v2 inchangé),
  minimisation (list ne révèle aucun secret, get ne renvoie que le champ
  demandé, totp renvoie le code calculé par l'application) et journalisation
  de chaque révélation dans le journal d'activité chiffré (`cli-access`).
  Repli automatique sur le mot de passe terminal si l'application est absente,
  verrouillée ou refuse ; `--no-bridge` désactive le pont. Détails et limites
  (même modèle de confiance que le pont extension) dans `docs/SECURITY.md`
  § 2.11.1. Windows exclu pour l'instant.
- Extension (tests navigateur) : le harnais smoke vérifie aussi le remplissage
  automatique au chargement opt-in sur une page à shadow root ouvert
  (/shadow-login servie en HTTPS par le segment dédié, sans interaction menu ni
  popup) et un shadow root ouvert imbriqué dans un autre (/shadow-login-nested,
  remplissage via le menu contextuel sur la cible HTTP, le remplissage au
  chargement exigeant HTTPS), en navigateur réel (Chromium).
- Android : **passkeys via Credential Manager** (Android 14+). Coffre peut
  signer les passkeys déjà présentes dans le coffre dans les navigateurs
  compatibles, après authentification système. Le cache reste en mémoire,
  seules les métadonnées sont exposées à Kotlin et la clé privée reste dans
  Rust. La création depuis Android n’est pas encore proposée ; elle reste
  disponible depuis le site avec l’extension. Désactivé par défaut.

## 0.18.0 — 10 décembre 2026

Version mineure : application Android (déverrouillage biométrique, remplissage automatique des identifiants web, blocage des captures d'écran, mises à jour intégrées par APK signé, coque mobile refondue), synchronisation WebDAV opt-in par le stockage de l'utilisateur, conflits de synchronisation visibles et résolubles, fusion réversible des doublons, commande `coffre scan`, détection des formulaires dans les shadow roots ouverts et remplissage après navigation SPA, génération ssh-config durcie et manifestes Flatpak/Snap. Le format `.coffre` reste en version `4`, le manifeste en `3` et les protocoles locaux en `2` : les fichiers des versions antérieures restent lisibles. Le sidecar `webdavCredentials` (identifiants du serveur WebDAV, chiffrés) est nouveau dans cette version : mettez à jour tous vos appareils avant d'activer la synchronisation WebDAV.

- Synchronisation WebDAV utilisateur (S01, phase 1) : sur desktop uniquement
  et en opt-in, Coffre peut synchroniser ses fichiers chiffrés vers le
  serveur WebDAV de l’utilisateur (PROPFIND/GET/PUT avec ETag et If-Match ;
  un conflit 412 annule sans écrasement). Aucun serveur Coffre n’est
  utilisé. Les identifiants du serveur sont chiffrés dans le coffre
  (sidecar `webdavCredentials`, couvert par le manifeste d’intégrité) et
  jamais stockés en clair. URL HTTPS obligatoire (HTTP seulement en local
  pour les tests). Détails dans `docs/SECURITY.md`.
- Correctif de fusion WebDAV : les identifiants `webdavCredentials` sont
  départagés par leur horloge logique `{rev, writer}` (puis `updatedAt`)
  plutôt que par le seul horodatage mural, afin qu’une synchronisation ne
  conserve pas d’anciens identifiants lorsque deux appareils écrivent dans
  la même milliseconde ou que leurs horloges sont désynchronisées.
- CLI : `ssh-config` est durci contre l’injection de directives (AUD-110).
  Un commentaire, un hôte, un utilisateur, un port ou un chemin
  `IdentityAgent` contenant un saut de ligne ou un caractère de contrôle
  fait échouer la commande sans produire de bloc ; l’hôte est validé, les
  champs personnalisés `host`/`user`/`port` existants sont utilisés s’ils
  sont présents, et le chemin `IdentityAgent` est quoté et échappé si
  nécessaire. Aucun fichier n’est écrit : la sortie reste sur stdout.
  Aucun joker `*` n’est émis en `Host` généré (commentaire ou champ `host`
  personnalisé en joker refusé) et les clés SSH en corbeille sont exclues.
- Synchronisation : les conflits entre appareils sont désormais **visibles et
  résolubles**. Quand une fusion départage deux versions concurrentes d'un
  élément, la perdante reste archivée dans l'historique et la gagnante porte
  un marqueur de conflit dans son contenu chiffré (référence à la version
  perdante, révision, appareil, date — champ optionnel, format inchangé,
  ignoré par les anciennes versions). Les réglages de synchronisation
  affichent le nombre d'éléments en conflit (hors corbeille) et permettent
  d'ouvrir une comparaison côte à côte (secrets masqués par défaut, y
  compris champs personnalisés masqués/PIN/TOTP/carte/IBAN, clés de
  licence et mots de passe dans les URL) : garder la version actuelle,
  restaurer la perdante ou choisir champ par champ. Toute restauration
  crée une version d'historique réversible.
- Sécurité : **fusion réversible des doublons** depuis le tableau de bord
  Sécurité. L’élément à conserver est choisi parmi les éléments d’un même
  site ; les champs manquants, étiquettes, favori, champs personnalisés,
  adresses, pièces jointes (dédupliquées par SHA-256) et éléments liés des
  doublons sont repris sans écraser les valeurs du survivant. Son contenu
  précédent est archivé, le contenu et l’historique des perdants sont
  rechiffrés sous sa clé, puis les perdants passent en corbeille — aucune
  suppression définitive, restauration possible. Toute fusion impliquant
  une passkey est refusée ; le marqueur de conflit de synchronisation
  d’un doublon n’est jamais recopié sur le survivant.
- CLI : nouvelle commande `coffre scan <chemin>` en lecture seule (aucun
  coffre ouvert, aucune écriture) qui détecte des secrets en clair dans des
  fichiers — clés privées PEM, clés AWS, jetons GitHub/Stripe/Slack, clés
  `sk-…`, JWT, URL avec mot de passe, affectations sensibles et chaînes à
  haute entropie — en respectant `.gitignore`, avec retour masqué (quatre
  premiers caractères et longueur pour les secrets de plus de 8 caractères,
  longueur seule — aucun préfixe — pour les secrets courts) et codes de
  sortie 0 (aucun secret dans les fichiers analysés), 1 (trouvaille), 2
  (erreur d’usage ou racine inaccessible). Un `.gitignore` n’est lu que
  s’il est régulier, de 1 Mio au plus et canoniquement dans l’arbre analysé ;
  les fichiers ignorés (trop volumineux, illisibles, `.gitignore` non
  conforme) sont comptés dans le bilan. L’import dans le coffre
  (`--import`) est reporté.
- Extension : la détection des formulaires perce désormais les **shadow
  roots ouverts** du document courant (connexion, code à usage unique,
  changement de mot de passe, cartes et identités), récursivement — vérifié
  en navigateur réel par le harnais smoke (page /shadow-login, remplissage
  via le menu contextuel). Le remplissage par le popup, le raccourci
  `fill-login` à correspondance unique et le remplissage automatique au
  chargement traversent aussi ces shadow roots ouverts (l'injecteur du
  service worker collecte récursivement les racines ouvertes, plafonné
  comme la détection) — vérifié en navigateur réel par le harnais smoke
  (page /shadow-login, remplissage via le popup et via le menu
  Les shadow
  roots fermés restent indétectables par construction et ne sont jamais
  contournés ; aucune permission n'est ajoutée et aucun secret n'est lu avant
  le clic. La traversée est plafonnée par recherche, détection comme
  remplissage (256 racines et 20 000 éléments examinés) : au-delà, la
  détection et le remplissage s'arrêtent proprement sur les résultats
  déjà collectés.
- Extension : le remplissage au chargement opt-in est réarmé après une
  navigation interne sans rechargement (route SPA, nouvelle URL), une seule
  fois par URL et avec les mêmes gardes (HTTPS, cadre principal, connexion
  unique, TOTP jamais rempli au chargement, aucune soumission automatique).
  La déduplication du service worker est clé sur l’URL logique de la vue,
  validée en HTTPS et à origine identique avant tout usage.
- Dépendances Rust : résorption des advisories `cargo audit` / `cargo deny`
  (8 vulnérabilités) par montées ciblées dans les plages semver existantes —
  `cookie` 0.18.3, `serde_json` 1.0.157, `url` 2.5.9, `snow` 0.10.3 (correctif
  du rollback Noise) et `curve25519-dalek` 5.1.0 unifié. Aucun changement de
  manifeste ni de version produit ; `cargo audit` est à zéro vulnérabilité et
  `cargo deny` est vert, advisories inclus.

- Interface mobile : la barre de navigation flottante utilise un **verre
  dépoli** (fond translucide, flou et saturation), avec le rayon des grandes
  surfaces (`--radius-xl`) et non une pilule, et le contenu défile dessous.
  La bande blanche réservée sous la barre a été supprimée : l’accueil et les
  pages modales se comportent comme la page Sécurité. L’icône de lancement
  Android utilise désormais le **cadenas Coffre** des versions macOS et
  Windows, avec icônes adaptative et ronde ; un contrôle de lint empêche le
  retour de l’icône Tauri.
- Android : **remplissage automatique** des identifiants dans le navigateur et
  les formulaires web des autres applications (Autofill Framework, Android 8+).
  Le service lit un cache **en mémoire**, limité aux domaines correspondants et
  expirant avec le verrouillage automatique ; rien n’est écrit sur le disque et
  Coffre ne capture pas les mots de passe saisis ailleurs. Désactivé par
  défaut ; nécessite de laisser le coffre déverrouillé en arrière-plan.
- Android : **captures d’écran bloquées par défaut** avec `FLAG_SECURE`. Les
  captures, les enregistrements et l’aperçu dans les applications récentes sont
  masqués ; le choix est mémorisé côté natif et appliqué dès le démarrage. Il
  peut être désactivé dans Réglages → Sécurité.
- Android : **déverrouillage par empreinte digitale**. La clé maîtresse est
  chiffrée par Android Keystore via `biometricCipher` et n’est déchiffrée
  qu’après le dialogue biométrique. Le mot de passe maître reste la solution de
  secours ; une biométrie modifiée invalide la clé.
- Interface : le thème **clair devient le défaut** des nouvelles installations,
  et un bouton sur l’écran de verrouillage permet de basculer immédiatement
  entre clair et sombre.
- Mobile : **refonte de la coque**. Barre supérieure compacte avec menu,
  titre, recherche/tri et actions **générateur, réglages et badge sécurité**
  à droite ; navigation basse **flottante et persistante** (Accueil, Coffre,
  Favoris, Récents) avec bouton central de création ; barre translucide sans
  flou et barres système Android totalement transparentes pour l’effet
  flottant ; réglages, sécurité et formulaires en pages plein écran ;
  notifications et zones sûres Android.
- Mobile : **une seule notification à la fois** (les piles de bandeaux
  sombres masquaient le bas de l’écran) et retour en haut de la liste au
  changement d’onglet, de filtre ou de recherche.
- Android : le **bouton retour** ferme d’abord la couche courante (modale,
  détail, tiroir, recherche ou filtre), puis revient à l’accueil avant de
  quitter l’application. Le pont natif interroge l’interface et ne termine
  l’activité qu’au dernier niveau.
- Liste : suppression de `content-visibility` sur les lignes, tri intégré à
  la barre de recherche mobile et en-têtes de date remis dans le flux. Les
  groupes de dates ne masquent plus leur première ligne et ne laissent plus
  d’espace vide pendant le défilement, sur mobile comme sur desktop.
- Android : **mises à jour intégrées**. Coffre lit `android-beta.json` sur
  GitHub, télécharge l’APK, vérifie son SHA-256, puis ouvre l’installateur
  système. Android vérifie que la signature correspond à l’application
  installée et demande confirmation : aucune installation silencieuse. La
  recherche reste désactivée par défaut ; une proposition unique après le
  premier déverrouillage permet de l’activer au démarrage. La première
  installation de cette version reste manuelle, puisque l’ancienne bêta ne
  contient pas encore le mécanisme.
- Android : **bêta à chaque PR**. Le workflow Bêta PR publie un APK Android
  signé dans le canal bêta (`Coffre_beta_android-arm64.apk`), à côté de la
  bêta macOS, avec la même version.
- Android : **clé de signature fixe** (`scripts/setup-android-key.sh`, créée
  une fois par le mainteneur). Avec elle, l’APK est un build release non
  débogable, et chaque version s’installe par-dessus la précédente sans
  désinstaller l’application ni perdre le coffre local. L’APK signé s’appelle
  `app.coffre.desktop` ; l’ancien APK de test `app.coffre.desktop.debug` reste
  à part.
- `bun run release:update` récupère aussi l’APK Android d’une version publiée
  depuis sa release GitHub, quand son tag désigne le commit collecté.
- Android : premier démarrage possible par **synchronisation locale**. Un
  nouvel appareil rejoint le coffre d’un appareil déjà configuré avec un code
  d’appairage, reçoit le fichier chiffré et ses pièces jointes, puis l’importe
  avec le mot de passe maître.
- Android : le sélecteur de fichier accepte désormais les `.coffre` dont le
  type MIME est générique (`application/octet-stream`, texte, ZIP) en plus du
  JSON, ce qui permet de restaurer un fichier exporté.
- Synchronisation locale : l’action **Recevoir ou partager une
  synchronisation** peut servir un premier coffre à un nouvel appareil sans
  exiger de fichier entrant.
- Extension : bouton **Révoquer les extensions associées** (Réglages → Mises à
  jour → Extension navigateur). Il efface la clé d’association côté
  application : un navigateur perdu ou plus sûr ne peut plus utiliser Coffre,
  et chaque extension doit être associée de nouveau avec confirmation.
- `bun run release:status` et `bun run clean` trouvent le dossier `release/`
  de la racine du dépôt même lancés depuis un worktree, au lieu de le signaler
  absent.
- Contrôle des commandes de l’application (`bun run lint`) : couvre aussi les
  commandes appelées par une fonction intermédiaire (stockage, sauvegardes,
  synchronisation), soit 71 commandes au lieu de 52, et refuse un appel
  indirect qu’il ne sait pas vérifier.
- Documentation de sécurité : la reconnexion de l’extension réémet la clé
  existante ; la limite (pas de rotation ni de révocation sélective) est
  décrite dans `docs/SECURITY.md`.
- Packaging Linux (M17) : manifestes Flatpak et Snap dans `packaging/`
  (confinement sandbox, autorisations justifiées une par une, auto-mise à
  jour désactivée dans les builds sandbox). Non validés sur Linux : la
  machine de développement est macOS ; procédure de build et de validation
  sur GNOME/KDE dans `packaging/README.md`.
- `bun audit` repasse à **zéro vulnérabilité** pour la commande de la CI :
  `fast-xml-parser`, `glob`, `minimatch` et `terser` montent aux versions
  corrigées minimales dans leurs plages existantes, et `tar` est forcé vers
  `^8.0.2` par `overrides` (chaîne de build `@cyclonedx/cyclonedx-npm` →
  `libxmljs2` → `node-gyp`, dont aucun correctif n’existe avant `8.0.2`).

## 0.17.0 — 21 novembre 2026

Version mineure : nouveau type d’élément et nouveaux champs, sans
changement du format `.coffre` (`4`), du manifeste (`3`) ni des protocoles
(`2`). **Mettez à jour tous les appareils** : une application restée en 0.16.0
conserve les comptes bancaires dans le fichier mais ne les affiche pas, et
perd le lien « éléments associés » d’une fiche si elle la modifie.

- Comptes et cartes : un **compte bancaire** peut désormais stocker les
  identifiants du site (identifiant, mot de passe, adresses) en plus des
  coordonnées bancaires et de la carte, pour tout regrouper au même endroit.
- Éléments : **associations entre fiches** (compte mail utilisé pour une
  confirmation, identité rattachée à plusieurs comptes…). Les associations
  apparaissent sur les deux fiches et permettent d’ouvrir l’élément lié. Le
  bouton **Associer** est aussi disponible directement dans la fiche, sans
  passer par le mode modification.
- Champs personnalisés : un bouton **Générer** apparaît pour les champs de
  type mot de passe et ouvre le générateur avec application directe de la
  valeur.
- Générateur : bouton **Générateur** dans la barre latérale, à côté des
  réglages et du verrouillage, accessible depuis tous les écrans du coffre.
- Notes : rendu **Markdown sûr** dans la fiche — titres, gras/italique, code,
  listes et cases à cocher, citations et liens http(s). Aucun HTML brut n’est
  interprété ; les liens s’ouvrent dans le navigateur système sur desktop.
- i18n : les **erreurs des commandes natives** sont traduites en anglais à la
  frontière Tauri (coffre, sauvegardes, synchronisation, pont, saisie
  automatique, biométrie), sans modifier les messages techniques inconnus.
- Saisie automatique : **éditeur de séquence** dans la fiche d’une connexion,
  avec la même grammaire que le backend Rust et validation avant
  enregistrement. Une séquence invalide affiche le jeton fautif et bloque la
  sauvegarde.
- Performance : **recherche différée** sur les gros coffres — la saisie reste
  immédiate pendant que le filtrage et le tri s’exécutent — et index de
  recherche normalisé en une seule passe.
- Performance : **analyse de sécurité accélérée** (~20 s → ~1,4 s sur
  100 000 connexions). L’estimation d’entropie n’est plus recalculée pour les
  compteurs faible/fort/moyen, les vérifications de motifs sont pré-calculées
  par position et un cache `WeakMap` par élément réutilise le résultat entre
  deux analyses sans retenir les mots de passe.
- Banc `bun run bench:vault` : 100 000 éléments — index ~0,2 s, 120 recherches
  ~0,3 s, analyse sécurité ~1,4 s puis ~0,24 s avec le cache.
- Performance : ouverture d’un gros coffre — la clé de coffre est importée une
  fois par coffre pour déchiffrer les clés d’élément, et les pièces jointes
  sont pré-indexées par élément. Nouveau banc `bun run bench:unlock`
  (10 000 éléments : ~1,3 s sur le poste de développement).
- Performance : hors vues **Récents** et **Dernière utilisation**, ouvrir un
  élément ne recalcule plus le filtrage et le tri de toute la liste.
- Performance : la liste charge automatiquement la suite à l’approche du bas
  (le bouton « Charger plus » reste disponible) et les lignes hors écran sont
  exclues de la mise en page et du rendu via `content-visibility`.
- Interface : disposition **responsive par paliers** — barre latérale
  complète au-delà de 1140 px, rail d’icônes visible entre 768 et 1140 px,
  puis tiroir, panneau unique et barre d’onglets basse sous 768 px. La largeur
  minimale de la fenêtre passe à **360 × 600 px**. La navigation mobile est
  corrigée : filtres
  complets dans le tiroir, pied de barre latérale accessible, actions de
  réglages empilées, champs personnalisés sur plusieurs lignes et onglets
  bas ajustés aux petits écrans. Le bouton de repli/déploiement de la barre
  latérale est retiré : le rail est automatique et la zone des commandes de
  fenêtre reste libre.
- Extension : le panneau de détails d’une connexion affiche ses **liens
  enregistrés**, même lorsque le site courant ne correspond pas, pour les
  ouvrir dans un nouvel onglet sans révéler les identifiants.
- Mots de passe : **assistant de changement guidé** (ouverture de la page du
  site, mot de passe fort généré localement et copiable, enregistrement du
  nouveau mot de passe, archivage de l’ancien et rappel à un an). Disponible
  depuis le bandeau d’alerte et le menu de l’élément.
- Extension : la soumission d’un **formulaire de changement de mot de passe**
  est reconnue (champ actuel, trois champs ou libellé explicite). Le bandeau
  propose de mettre à jour la connexion visée au lieu d’en créer une
  seconde ; la cible est choisie par identifiant, dernière connexion remplie
  dans l’onglet ou unique connexion de l’hôte, sans deviner en cas de doute.
- Sécurité : **plan d’action ordonné par urgence** (fuites, réutilisations,
  faiblesses, 2FA, HTTPS, ancienneté, doublons, connexions incomplètes), avec
  accès direct aux listes filtrées et **export JSON agrégé sans donnée
  nominative**.
- Saisie : option **Formatage automatique** (Réglages → Général) pour grouper
  les IBAN, numéros de carte, téléphones français et codes de routage pendant
  la frappe, y compris dans les champs personnalisés. Les valeurs enregistrées
  restent normalisées et l’option peut être désactivée.
- Éléments : le type **Compte et carte** fusionne compte bancaire et carte
  bancaire (titulaire, banque, IBAN, BIC/SWIFT, numéro de compte,
  routing/sort code, agence, devise, puis carte associée : titulaire, numéro,
  expiration, CVC, PIN et réseau). Les anciennes cartes restent lisibles et
  modifiables ; les filtres, le tableau de bord, les modèles, la capture et le
  remplissage par l’extension sont fusionnés.
- Rappels : une **case à cocher « Rappel d’échéance »** précède le mot de passe
  (et reste disponible pour les autres types), avec date proposée à un an.
  Chaque **champ personnalisé** peut recevoir son propre rappel, repris dans le
  tableau de bord et la liste.
- Champs personnalisés : catalogue de **champs prédéfinis** (IBAN, BIC/SWIFT,
  numéro de carte, devise, identité, SSH, Wi-Fi, API, licence, document…), avec
  détection automatique du type et nouveaux types IBAN, BIC, carte et devise.
- Raccourci : **⌘N / Ctrl+N** crée directement un nouvel élément ; le raccourci
  est affiché sur le bouton (⌘N sur macOS, Ctrl+N ailleurs).
- Interface : le sélecteur de type du nouvel élément tient sur **une seule
  ligne** ; les types qui ne rentrent pas sont accessibles par le bouton « … ».
- Bibliothèque : option de tri **« Dernière utilisation »** (anciennement
  « Récents » dans le menu de tri). L’ordre suit l’horodatage de la dernière
  ouverture ou copie d’un élément ; copier un champ (mot de passe, code 2FA,
  etc.) actualise immédiatement cet horodatage.
- Pièces jointes : **aperçu intégré** des images, PDF, textes, sons et vidéos,
  qu’elles soient stockées dans le fichier ou en blob chiffré. Le contenu est
  déchiffré en mémoire, jamais écrit en clair sur le disque, et peut être
  téléchargé depuis l’aperçu.
- Palette de commandes : un élément choisi avec `⌘K` / `Ctrl+K` s’ouvre
  désormais dans une **modale**, sans remplacer la sélection de la bibliothèque.
- Accès rapide : la rangée affiche les **10 éléments les plus utilisés**, classés
  par nombre d’utilisations puis par dernière utilisation. L’ancien historique
  horodaté est migré automatiquement.
- Générateur : **options mémorisées**. Le mode, la longueur, les classes de
  caractères, le nombre de mots, le séparateur et les options de phrase de
  passe sont conservés localement et restaurés à la prochaine ouverture.
- Extension : **stockage d’appairage à trois backends** (`storage.local`,
  `storage.session`, IndexedDB), avec vérification de relecture avant de
  déclarer l’appairage réussi. Orion est ajouté explicitement à
  `install_native_hosts` sous macOS/Linux. Un diagnostic sans secret expose
  l’état des backends (`local`, `session`, IndexedDB) directement dans l’écran
  de reconnexion, et le popup propose une reconnexion en un clic.
- Extension : **récupération médiée par le desktop** quand l’extension a perdu
  sa clé. Le desktop réémet la clé existante après confirmation, sans rotation
  ni nouvelle paire : les autres contextes restent valides. Si aucun stockage du
  navigateur ne persiste, l’association reste utilisable pour la session et le
  popup le signale explicitement.
- Extension : **appairage fiabilisé**. Un clic sur « Associer l’extension »
  lance Coffre s’il est fermé et attend le déverrouillage ; une seule tentative
  est active à la fois, les anciennes demandes sont annulées explicitement, et
  une vérification transitoire ne transforme plus une association réussie en
  échec. Le popup bascule immédiatement sur l’état associé au lieu de laisser
  la carte et le bouton « Associer », et le lancement à froid attend jusqu’à
  30 s. Un clic sur « Associer » lorsque l’extension est déjà associée ne
  remplace plus la clé existante ; le bouton est désactivé dans les réglages.
  Une déconnexion native pendant le démarrage est retentée une fois. Le message
  distingue un coffre resté verrouillé et conserve le code technique en cas
  d’échec inconnu. Le statut expose désormais séparément la clé du desktop et
  celle de l’extension : après un échec, le popup indique laquelle des deux a
  été perdue. La clé est aussi conservée dans `storage.session` quand
  `storage.local` est peu fiable (Orion) ; le popup propose alors
  « Reconnecter l’extension » après un redémarrage du navigateur. La clé est
  stockée en chaîne JSON et relue même si Orion renvoie une chaîne au lieu de
  l’objet d’origine.
- Documentation : **CXP reporté** après analyse du Working Draft 2024 — absence
  de challenge/signature, d’identifiant anonyme et de paramètres JWE normatifs.
  CXF 1.0 reste la voie de portabilité supportée ; les risques et les prérequis
  sont dans `docs/CXF-CXP.md`.
- Robustesse : **fuzzing par propriétés** des parseurs CXF, imports, TOTP,
  parts Shamir et KDBX (`fast-check`). Les entrées arbitraires doivent produire
  une erreur contrôlée, jamais un crash. Un libellé TOTP mal encodé n’empêche
  plus de lire un secret valide.
- Portabilité : **CXF 1.0 couvre désormais tous les types Coffre** — Wi-Fi,
  identifiants d’API, clés SSH PKCS#8, licences, documents et documents
  d’identité, en plus des connexions, notes, cartes, identités et passkeys.
  `scope.androidApps` est conforme au format ; les types sans équivalent CXF
  utilisent une extension `coffre.local/item-type` pour un aller-retour fidèle,
  y compris les codes de secours et leur date d’utilisation.
  Le mapping, les limites et le plan CXP sont documentés dans
  `docs/CXF-CXP.md`.
- Accessibilité : **axe-core étendu à WCAG 2.2 A/AA** sur le générateur, la
  palette de commandes, le nouvel élément et l’assistant d’extension. Les
  onglets et le sélecteur de type se pilotent aux flèches avec un ordre de
  tabulation maîtrisé. Le périmètre et les vérifications manuelles restantes
  sont documentés dans `docs/ACCESSIBILITY.md`.
- Documentation : **périmètre et appel d’offres de l’audit de sécurité externe**
  (`docs/AUDIT-SCOPE.md`) — cryptographie, format `.coffre`, synchronisation,
  desktop, web, extension, Android alpha et supply chain.
- Android : premier **APK alpha arm64** joint à la prochaine release. Il
  couvre le coffre local, le déverrouillage, les éléments, le générateur et le
  TOTP ; l’autofill, les passkeys et la biométrie Android restent en 0.18.
  L’APK est signé en debug et réservé aux tests. Création, redémarrage et
  déverrouillage validés sur un émulateur Android 15 arm64. Les symboles de
  debug sont retirés du paquet, qui passe d’environ 230 Mo à 50 Mo.
- Extension : **assistant d’installation** après la création d’un coffre ou
  tant que l’extension n’a jamais été associée. Il indique le dossier géré,
  les étapes Chrome/Edge/Brave et Firefox, détecte l’appairage et reste
  accessible depuis Réglages → Extension navigateur.
- Fenêtre : sur Windows, la barre de titre native est remplacée par une barre
  intégrée à l’application (déplacement, réduire, agrandir/restaurer, fermer),
  comme la barre en surcouche de macOS.
- Distribution : paquets reproductibles Chrome/Edge (`coffre-extension.zip`) et
  Firefox (`coffre-extension.xpi`) avec empreintes SHA-256, fiche de store
  française et anglaise, justification des permissions et politique de
  confidentialité. La soumission reste manuelle : elle exige les comptes
  développeur Chrome Web Store, Firefox AMO et Edge.
- Tests : **corpus de détection E12** avec 50 pages reconstruites (connexion,
  inscription, changement de mot de passe, carte, identité, cas négatifs) et
  un taux de référence bloquant dans la CI. Les champs attendus sont décrits
  dans des fichiers statiques, sans dépendre de la sortie du détecteur.
- Extension : **panneau latéral** Chromium (`sidePanel`) et Firefox
  (`sidebar_action`). La popup propose un bouton pour ouvrir la même interface
  dans le panneau, qui reste affiché pendant les formulaires longs. La page
  s’adapte à la largeur du panneau et conserve la version en pied.

## 0.16.0 — 13 novembre 2026

Version de finition de l’extension. Le format `.coffre` reste `4`, le manifeste
`3` et les protocoles `2` : la mise à jour est compatible avec les fichiers et
les appareils 0.15.

- Extension : **remplissage au chargement** en opt-in. Sur HTTPS, dans le
  cadre principal et lorsqu’une seule connexion correspond, Coffre remplit
  identifiant et mot de passe après le chargement, sans TOTP ni soumission
  automatique. Les sites exclus, les formulaires déjà remplis et les signaux
  anti-hameçonnage bloquent le remplissage.
- Interface : le contenu des réglages revient en haut à chaque changement de
  section, au lieu de conserver la position de la page précédente.
- Maintenance : mises à jour de `notify`, `snow`, `windows`, `sha2`,
  `getrandom` et `actions/attest-build-provenance` ; adaptation des appels
  `snow 0.10` et Windows Hello pour `windows 0.62`.
- CI : les PR Dependabot exécutent `cargo check --workspace` au lieu d’une
  bêta signée impossible sans secrets ; les PR internes continuent de publier
  leur bêta.
- Release : les assets GitHub incluent désormais les installateurs Windows
  (MSI/NSIS), les paquets Linux (`.deb`, `.rpm`, `AppImage`) et les outils CLI
  des deux plateformes, récupérés depuis la CI du commit tagué.

## 0.15.0 — 12 novembre 2026

Version de finition de l’interface et de l’extension. Le format `.coffre`
reste `4`, le manifeste `3` et les protocoles `2` : la mise à jour est
compatible avec les fichiers et les appareils 0.14.

- Interface : l’en-tête et le pied de la barre latérale restent fixes ; seule
  la liste défile. Les coffres se choisissent dans un menu déroulant en haut,
  avec sélection, renommage, suppression et création.
- Interface : suppression de la bande vide entre deux groupes de dates et
  raccourci **⌘, / Ctrl+,** pour ouvrir directement les réglages.
- Extension : la version gérée s’affiche dans le pied de la popup, identique à
  celle visible dans Coffre ; le statut du pont natif tolère le réveil du
  service worker (3 s + nouvelle tentative) et l’ouverture de l’application
  desktop depuis la popup est fiabilisée.
- Verrouillage : l’activité réelle de l’extension repousse l’auto-lock ; les
  recherches de badge en arrière-plan sont exclues.
- Outillage : couverture Vitest bloquante sur `src/lib`, builds desktop sur
  chaque PR, vérification des versions citées dans la documentation, modèle de
  PR et `CODEOWNERS`.
- Nettoyage : `bun run clean`, `clean:build`, `clean:all` et
  `clean:worktrees` ; le dossier `release/` est protégé et actualisé par
  `bun run post-merge` / `release:update`, avec une seule version conservée.
- CI : Playwright est découpé en quatre shards par navigateur ; les checks
  `Parcours Playwright (chromium)` et `(webkit)` sont conservés par un gate.
- Outillage : commandes de boucle locale rapide (`test:changed`, `test:e2e:one`,
  `test:e2e:smoke`, `test:e2e:ui`) et guide `docs/DEV-FAST.md`.
- Bêta automatique par PR : version `0.15.0-beta.<run>` construite à la volée,
  publiée dans `canal-beta`, avec tests minimaux. La suite complète reste sur
  `main`, les labels `full-ci`/`stable` et `release.yml`.
- Mises à jour : recherche **continue toutes les minutes** (choix explicite,
  activée automatiquement en passant au canal bêta), vérification au retour sur
  la fenêtre, téléchargement automatique et carte d’installation.
- Mises à jour : notification système native optionnelle quand une bêta est
  détectée en arrière-plan, avec autorisation demandée depuis les réglages.
- Fiche : icône de copie pour chaque adresse web d’une connexion, sans
  l’ouvrir dans le navigateur.
- CI : `actions/cache` v6.1.0, `install-action` v2.90.3, runners Ubuntu 24.04 ;
  l’avis `glib` (GHSA-wrw7-89jp-8q8g) reste documenté, aucun correctif
  compatible avec Tauri 2.12 n’existe.
- Protection de `main` : checks requis `Qualité` et `Bêta macOS`.

## 0.14.2 — 12 novembre 2026

- Correctif : en 0.14.1, l’association de l’extension échouait avec « La clé du
  pont natif n’a pas pu être enregistrée » et le bloc « Extension navigateur »
  des réglages restait vide. Les cinq commandes ajoutées par cette version
  n’étaient pas déclarées dans la liste des commandes autorisées de
  l’application, qui les refusait donc à l’exécution.
- `bun run lint` vérifie désormais que chaque commande appelée par l’interface
  est enregistrée, déclarée et autorisée (`scripts/check-tauri-commands.mjs`).

## 0.14.1 — 12 novembre 2026

Version corrective : aucun changement de format `.coffre`, de manifeste ni de
protocole. La réponse `status` du pont natif gagne un champ facultatif
(`extensionVersion`), ignoré par une extension plus ancienne.

- Extension : l’association avec l’application n’est plus redemandée après
  chaque mise à jour. Sous macOS, la clé d’appairage est gardée dans un fichier
  privé de l’application plutôt que dans le trousseau, qui la refusait à chaque
  nouvelle version d’une application signée ad hoc. Une dernière association
  est nécessaire après l’installation de cette version.
- Extension : mise à jour automatique. L’application embarque l’extension et en
  tient une copie à jour dans un dossier fixe (Réglages → Mises à jour →
  Extension navigateur). Chargée une fois depuis ce dossier, l’extension se
  recharge d’elle-même après chaque mise à jour de Coffre, sans requête réseau.
- Mises à jour : interrupteur « Mettre à jour automatiquement », qui règle d’un
  coup la recherche, le téléchargement en arrière-plan et l’installation à la
  fermeture.
- macOS : l’icône de la barre de menus affiche le cadenas de Coffre au lieu
  d’un carré plein.

## 0.14.0 — 11 novembre 2026

- Documentation : `docs/RELEASE.md` et `docs/RELEASE-READINESS.md` décrivent
  désormais les mises à jour signées (B-02), la publication stable/bêta et la
  vérification d’une mise à jour depuis l’application.

### Sécurité

- **Manifeste d’intégrité 3** : l’identité publique complète des contacts
  d’urgence (clés de chiffrement et de signature, empreinte et enveloppe
  scellée) est désormais couverte par le MAC. Une clé remplacée sans changer le
  MAC est détectée ; l’empreinte est vérifiée avant tout changement de mot de
  passe ou récupération. Les manifestes 1 et 2 restent lisibles et sont réécrits
  en manifeste 3 à la première mutation.
- Les fichiers manifeste 3 sont ouverts en lecture seule par les applications
  0.12, qui ne peuvent pas vérifier le nouveau MAC. Voir
  [`docs/VERSIONING.md`](docs/VERSIONING.md) pour la procédure de mise à jour
  multi-appareils.
- `bun run version:check` vérifie désormais le format `.coffre`, le manifeste et
  les versions de protocoles en plus des versions produit.
- **Bundles de coffres partagés** : validation complète des identifiants, dates,
  doublons, relations élément/pièce jointe/version et pierres tombales avant
  import. Un bundle invalide est rejeté en entier et ne peut plus rendre le
  fichier local illisible.
- **Administrateur de coffre partagé épinglé** : un membre `write` ne peut plus
  se nommer administrateur avec un paquet plus récent. Le changement
  d’administrateur est refusé tant qu’une rotation signée par l’administrateur
  actuel n’est pas explicitement prise en charge.
- **Adoption d’époque** : les modèles, le journal d’activité, l’historique du
  générateur, les clés d’alias, l’identité de partage et l’accès d’urgence sont
  ré-enveloppés sous la nouvelle clé maîtresse. L’enveloppe PRF est retirée et
  doit être ré-enrôlée.
- **Fusion** : les enveloppes `emergency` et `prf` sont conservées au lieu
  d’être supprimées à chaque synchronisation.
- **Pièces jointes blob** : elles survivent au verrouillage, aux modifications
  et à la vérification ; leur suppression ne dépend plus d’un enregistrement
  inline et leur taille n’est plus plafonnée à 5 Mio.
- **Rotation Rust** : les sidecars modèles/activité/générateur/clés d’alias sont
  rescellés ; la rotation refuse explicitement le partage et l’accès d’urgence
  que le cœur Rust ne sait pas ré-envelopper, au lieu de les laisser sous
  l’ancienne clé. `templateWraps` est préservé.
- Une dégradation connue `v4 → v3` ouvre désormais le coffre en lecture seule.
- **LAN** : le protocole passe en version 2 et toutes les trames
  post-handshake (appairage, synchronisation, blobs) sont chiffrées et
  authentifiées par Noise. Les anciennes versions ne peuvent plus s’appairer
  avec cette version. Les codes d’appairage sont limités aux adresses locales,
  et une connexion invalide ne consomme plus toute la fenêtre d’appairage ou de
  synchronisation.
- **Fichiers blob** : les commandes `blob_encrypt`/`blob_decrypt` ouvrent un
  dialogue natif et ne reçoivent plus de chemin arbitraire depuis la WebView.
  Les fichiers temporaires sont créés en `0600`, nettoyés en cas d’échec et la
  cible déchiffrée reçoit aussi `0600`.
- **Origines locales Tauri** : seules `tauri://localhost` et
  `http://tauri.localhost` (sans port arbitraire) sont acceptées. Les variantes
  `tauri://evil`, `tauri.localhost:8080` et `https://tauri.localhost` sont
  refusées.
- **Auto-type** : la saisie est refusée dans la fenêtre Coffre côté Rust, le
  focus est revérifié entre chaque caractère et les secrets sont effacés après
  usage.
- **Lecture seule** : l’agent SSH et les mutations FFI refusent désormais un
  coffre dont le MAC global est invalide.
- **PDF** : la CSP autorise `frame-src blob:` pour l’aperçu des pièces jointes
  PDF, et `core:window:allow-hide` est accordé à l’auto-type.
- **Pont natif** : plafond de 16 connexions simultanées ; la variable de test
  `COFFRE_BRIDGE_SOCKET` n’est active qu’en build de débogage.
- Les identifiants de blobs et de synchronisation refusent les noms réservés
  Windows (`CON`, `NUL`, `COM1`, etc.).
- **Verrouillage** : les opérations longues (sync, import, restauration voyage)
  vérifient l’époque de verrouillage avant d’appliquer leur résultat ; une
  session ressuscitée est effacée immédiatement et les sidecars déchiffrés
  (activité, historique du générateur, clés d’alias, modèles) sont vidés.
- **Presse-papiers** : une copie qui se termine après le verrouillage est
  immédiatement effacée ; le code d’appairage LAN utilise le même mécanisme.
- **Mode voyage** : activation impossible sans source de synchronisation, le
  marqueur est écrit avant toute écriture destructive et les sauvegardes
  tournantes ne sont plus écrasées par la version strippée.
- **Exports en clair** : CXF, KDBX et journal d’activité exigent à nouveau le
  mot de passe maître.
- « Tout effacer » supprime aussi l’historique de sécurité, les préférences
  d’alias, les notifications d’échéance et la configuration de partage local.
- **Passerelle extension** : un hôte non vide est obligatoire pour remplir un
  identifiant ; `allowMismatch` n’est plus une autorisation fournie par
  l’appelant. Les recherches vides ne renvoient plus tout le coffre, la
  passerelle est révoquée au verrouillage et les passkeys demandent une
  confirmation.
- **Remplissage forcé** : un hôte différent de celui de l’élément est refusé
  même après l’avertissement anti-hameçonnage ; « Continuer » ne reste proposé
  que pour l’enregistrement, qui n’expose aucun secret.
- **Autofill** : l’origine et le port sont vérifiés dans le document cible juste
  avant l’injection, ce qui bloque le changement d’onglet pendant la
  récupération des identifiants.
- **Popup** : `DETAILS` transmet l’URL complète, le mode Web n’appelle plus le
  pont natif, et les propositions d’enregistrement sont purgées dès que le
  coffre est verrouillé.
- Les protocoles du pont natif et de l’extension passent en version 2.

### P2/P3

- **CSV** : les cellules commençant par `=`, `+`, `-`, `@`, tabulation ou retour
  chariot sont préfixées par `'` pour neutraliser les formules de tableur.
- **Imports KDBX/1PUX** : les paramètres Argon2 KDBX sont alignés sur les bornes
  du coffre (256 Mio / 6 passes / 8 threads), l’AES-KDF est plafonné à 2 millions
  de tours, la décompression KDBX est limitée à 128 Mio et l’archive 1PUX
  n’extrait que `export.attributes`/`export.data` avec un plafond de 128 Mio.
- **Rôle lecture** : corbeille, restauration, restauration de version,
  suppression de pièce jointe, renommage et suppression de coffre vérifient
  désormais le rôle local.
- **TOTP** : les algorithmes inconnus sont refusés ; les chiffres (6–8) et la
  période (1–300 s) sont validés de la même façon en TypeScript et en Rust.
- **Biométrie** : le texte du dialogue système est fixe côté Rust ; une page
  compromise ne peut plus présenter une demande trompeuse.
- `setAliasDefaults` tolère un stockage local indisponible ; `NOTICE` et le
  README reflètent les dépendances et compteurs actuels.
- `setVaultKey` efface l’ancienne clé ; `addVault` vérifie la clé de récupération
  avant toute mutation ; la vérification compte tous les enregistrements du
  manifeste ; les pierres tombales de modèles sont validées ; `addAttachment`
  relit le contenu existant pour appliquer les plafonds.
- **Accessibilité** : les notifications sont rendues hors de `#root`, donc
  annoncées même lorsqu’une modale est ouverte ; le focus revient au déclencheur
  après la fermeture d’une modale imbriquée ; la palette de commandes rend
  l’arrière-plan inerte via un verrou partagé ; le menu mobile ne reprend plus
  le focus à chaque rendu et se présente comme une boîte de dialogue.
- **Anglais** : les derniers libellés `tt()` sans traduction sont couverts, et
  `check-i18n.mjs` vérifie désormais chaque littéral `tt()` contre le
  dictionnaire anglais au lieu de laisser passer les clés non citées.

### Tauri

- **AppManifest** : les 67 commandes applicatives sont déclarées et couvertes
  par la capacité `default` de la fenêtre principale. Une WebView non locale
  ne peut plus appeler ces commandes par défaut.
- Les permissions générées par `tauri-build` sont ignorées par Git.
- **Extension** : les content scripts ne peuvent envoyer que `CONTENT_CONTEXT`,
  `FORM_SUBMITTED`, `GET_PENDING_BANNER`, `PASSKEY_REQUEST` et
  `PASSKEY_CANCEL` ; recherche, détails, remplissage, appairage et sauvegarde
  sont réservés aux pages de l’extension.
- **Menu inline** : chaque menu reçoit un jeton aléatoire lié à son onglet et à
  son cadre, enregistré avant le chargement de l’iframe. Un `menu.html` encadré
  directement par un site ne peut plus agir sans ce jeton.
- **Domaines** : correspondance exacte par défaut, avec la seule exception
  `www.example.com` ↔ `example.com`. Les relations parent/sous-domaine
  (`example.com` ↔ `login.example.com`) ne sont plus acceptées ; les vecteurs
  TypeScript/Rust et le smoke test sont alignés.
- **Appairage du pont natif** : l’application et l’extension affichent une
  empreinte courte de la clé publique de l’extension. L’utilisateur peut la
  comparer des deux côtés au lieu de traiter le code envoyé au demandeur comme
  une authentification.

### CI et release

- Toutes les actions GitHub sont épinglées par SHA, y compris le job de
  signature de release ; les checkouts utilisent `persist-credentials: false`.
- Le job de release exécute désormais formatage, clippy, tests workspace,
  `cargo deny` et `cargo audit` avant de signer.
- Le canal bêta échoue fermé si son manifeste courant existe mais est illisible.
- `bun audit` passe au niveau `moderate` ; `glob` et `minimatch` sont forcés
  vers des versions corrigées par `overrides`. L’alerte faible restante
  (`deepmerge`, sans version corrigée publiée) est documentée dans
  `docs/SECURITY.md`.
- `.gitignore` exclut les coffres locaux, fichiers `.env`, certificats et clés.
- Le script de release vérifie le lockfile (`cargo fetch --locked`) et sélectionne
  le DMG de la version courante.
- Le job de release génère une **attestation de provenance** GitHub pour le DMG,
  l’archive `.app.zip` et le paquet de mise à jour, vérifiable avec
  `gh attestation verify`.
- Le **SBOM web** est complété depuis `bun pm licenses --json` pour inclure les
  paquets que cyclonedx-npm omet (dont `@tauri-apps/api` et
  `@tauri-apps/plugin-dialog`) ; `scripts/check-sbom.mjs` vérifie les
  composants runtime attendus dans les SBOM web, cœur et FFI.

## 0.13.0 — 11 novembre 2026

- Fiche d’une connexion : le bloc « Sécurité » liste désormais les autres
  comptes qui utilisent exactement le même mot de passe, avec leur identifiant
  et leur site. Un clic ouvre le compte concerné pour changer son mot de passe
  sans perdre le fil de la vérification.
- `bun run release:collect` écrit toujours dans le dossier `release/` de la
  racine du dépôt, même lancé depuis un worktree, et retire les versions
  précédentes pour ne garder qu’un exemplaire (`--keep` pour les conserver).

## 0.12.0 — 11 novembre 2026

- Palette de commandes : `⌘K` / `Ctrl+K` ouvre une recherche unique pour
  ouvrir un élément ou lancer une action (nouvel élément, générateur, bilan de
  sécurité, réglages, verrouillage…). Elle ne cherche que dans le titre,
  l’identifiant, les adresses et les étiquettes, jamais dans les secrets.
- Accès rapide : les éléments utilisés récemment apparaissent en tête de la
  liste complète.
- Fiche d’un élément : un clic sur une ligne copie sa valeur, avec « Copié »
  affiché sur place ; la robustesse et l’alerte éventuelle sont sous le mot de
  passe ; un bloc « Sécurité » résume robustesse, ancienneté, réutilisation,
  fuites connues et double authentification.
- Icônes : un compte sans site reconnu reçoit une pastille à initiale teintée,
  calculée localement d’après son nom, sans aucune requête réseau.
- Champs personnalisés : réordonnables par glisser-déposer ou avec les flèches
  haut et bas sur la poignée.
- En-tête étroit : libellés courts (« Copier », « Alias ») avant de passer aux
  icônes seules.
- Les notifications ne recouvrent plus la barre d’état.

## 0.11.0 — 11 novembre 2026

- Duplication en un clic : bouton à côté du titre et raccourci `⌘D` /
  `Ctrl+D` ; la copie s’ouvre directement en modification.
- TOTP : saisie directe de la clé secrète fournie par le site (espaces et
  minuscules acceptés), enregistrée comme lien `otpauth://` avec le site et
  l’identifiant ; un lien `otpauth://` reste accepté et ses réglages
  particuliers sont conservés.
- Champs personnalisés : 13 types (texte, texte long, texte masqué, mot de
  passe, code PIN, code 2FA avec code en direct, adresse web, e-mail,
  téléphone, nombre, date, mois et année, oui / non), avec saisie adaptée,
  affichage formaté et validation indicative. Les valeurs secrètes ne sont plus
  indexées par la recherche. Un type inconnu est lu comme du texte au lieu de
  rendre l’élément illisible.
- En-tête de l’élément : « Modifier » (ou « Enregistrer », « Restaurer ») est
  toujours sur la ligne du titre, en texte ou en icône selon la largeur du
  panneau ; les autres actions tiennent sur une seule ligne justifiée en
  dessous, à toutes les tailles. La barre d’actions fixe du mobile disparaît.
- Barre d’état : version de l’application en bas à droite, avec à côté la
  recherche de mise à jour et son état (disponible, téléchargement,
  redémarrage, erreur) sur desktop.
- Vue étroite : les titres de groupe collants de la liste ne passent plus
  par-dessus le panneau de détail.

## 0.10.0 — 10 novembre 2026

- `bun run release:collect` rassemble dans un dossier local `release/` tous
  les exécutables construits par la CI sur `main` : DMG macOS, installateurs
  Windows, paquets Linux, outils en ligne de commande (`coffre-cli`,
  `coffre-git-sign`, `coffre-ssh-agent`) pour chaque système, extension,
  application Web et SBOM, avec empreintes SHA-256. La CI compile désormais
  ces outils sur les trois systèmes, ne conserve que les paquets finaux et les
  garde 30 jours.

- CI : le dépôt étant public, les runners GitHub sont gratuits. Chaque PR et
  chaque push lancent de nouveau les tests sur macOS et Windows et les
  parcours Playwright sur WebKit ; les bundles desktop et la reproductibilité
  macOS tournent sur chaque push vers `main`.
- Correctifs révélés par la première CI complète : l’application desktop
  compile de nouveau sous Linux (type du chemin de session logind) ; les tests
  du binaire de l’agent SSH ne tournent que sous Unix et un test vérifie le
  message d’indisponibilité sous Windows ; le raccourci « remplir la
  connexion » passe à `Alt+Shift+L` sur tous les systèmes, `Ctrl+Shift+L`
  n’étant pas attribué par Chromium sous Linux.

- Releases macOS sans compte Apple : `scripts/release-macos.sh` et la CI
  produisent par défaut un bundle universel signé ad hoc (hardened runtime),
  sans Developer ID ni notarisation, avec le paquet de mise à jour signé par
  la clé de Coffre. Les notes de release expliquent la première ouverture
  (« Ouvrir quand même ») ; les mises à jour suivantes s’installent depuis
  l’application. Le mode Developer ID reste disponible si un certificat est
  fourni. Plans : S0, S3, S4 et S5 (AutoFill macOS, passkeys système,
  extension Safari) sont hors programme.

- Codes de secours 2FA : nouveau type d’élément avec import par collage (un
  code par ligne ou séparés par des espaces, puces et doublons ignorés), suivi
  « utilisé » avec date, copie avec proposition de marquer le code utilisé, et
  alerte du tableau de bord à partir de deux codes restants. Les codes restent
  chiffrés dans le contenu de l’élément ; l’export `.coffre` les conserve. Le
  CSV complet ajoute une colonne `recovery_codes`, CXF et KDBX les placent dans
  un champ texte long documenté, en clair comme le reste de ces exports.
- Mises à jour de l’application desktop (Réglages → Mises à jour) : recherche
  manuelle ou automatique (au démarrage, quotidienne, hebdomadaire ;
  désactivée par défaut), canal stable ou bêta, téléchargement en
  arrière-plan, installation sur confirmation ou à la fermeture, version
  ignorée, notes de version et barre de progression, notification discrète
  dans la fenêtre. Paquets signés (minisign, `requireSignedVersion`) publiés
  sur les releases GitHub ; le coffre est verrouillé et les écritures
  terminées avant le redémarrage. CI : paquet et `latest.json` produits par
  « Release macOS », publication et canal bêta par « Publier une mise à
  jour » (Linux, manuel). Clé de signature à créer : `docs/RELEASE.md` § 3.1.
- Extension : la validation automatique du formulaire de connexion après
  remplissage devient une option, « Valider le formulaire après remplissage »,
  désactivée par défaut. Par défaut, l’utilisateur peut vérifier le compte
  choisi avant l’envoi.

- Extension, correctif : l’extension transmet l’origine de la page
  (`schéma://hôte:port`) à l’application au lieu du seul nom d’hôte. Depuis la
  règle de domaines partagée, les connexions dont l’URL précise un port
  (`http://localhost:3000`, routeur, NAS) n’étaient plus remplies ni
  reconnues, et le refus d’un élément HTTPS sur une page HTTP restait sans
  effet depuis l’extension. Une connexion enregistrée depuis l’extension garde
  aussi le schéma et le port de la page, au lieu de `https://hôte`.
- Extension, correctif : le bandeau d’enregistrement s’affiche aussi quand la
  page d’arrivée d’une redirection se charge avant la fin de la vérification
  de la proposition.

- Extensions macOS : `scripts/build-coffre-core-apple.sh` assemble désormais
  `CoffreCore.xcframework` sans Xcode complet, à partir des bibliothèques
  statiques arm64/x86_64 et des en-têtes générés par UniFFI. Le xcframework a
  été importé et lié dans un test Swift avec `swiftc`.
- Sauvegardes planifiées : copies datées du fichier `.coffre` déjà chiffré dans
  un dossier choisi (disque externe, NAS, dossier synchronisé), quotidiennes ou
  hebdomadaires, au démarrage puis toutes les heures tant que l’application
  tourne. Rétention réglable de 7 quotidiennes, 4 hebdomadaires et 12
  mensuelles, écriture atomique et contrôle SHA-256 de chaque copie ; quand le
  coffre est déverrouillé, la copie est immédiatement rouverte et son MAC
  vérifié. « Tester la restauration » rouvre une sauvegarde en lecture seule,
  vérifie son intégrité et compare le nombre d’éléments sans toucher au coffre
  courant. Alerte au tableau de bord si le dossier a disparu, si la dernière
  sauvegarde a échoué ou si elle date de plus de deux périodes. Le mode voyage
  suspend les écritures ; sur le Web, un rappel d’export manuel remplace la
  copie en arrière-plan. Aucune requête réseau.
- Cœur natif pour extensions (S2) : ouverture par clé maîtresse sans Argon2id,
  recherche de connexions par service avec la même règle de domaines que
  `loginAllowsHost` (suffixes publics, IDN, ports, HTTP/HTTPS, IP, localhost),
  révélation du seul élément demandé avec mot de passe et code TOTP, identités
  AutoFill sans secret, et assertions/créations de passkeys ES256 en Rust.
  Vecteurs croisés TypeScript ↔ Rust pour les domaines et les signatures de
  passkeys ; script local de génération de `CoffreCore.xcframework`.
- Intégration au système (S1) : verrouillage avec la session et à la mise en
  veille sur macOS, Windows et Linux, icône de barre de menus (ouvrir, recherche
  rapide, générateur, verrouiller) sans contenu du coffre, démarrage optionnel à
  l’ouverture de session dans un état verrouillé et masqué, et déverrouillage
  Windows Hello en plus de Touch ID. Le verrouillage système emprunte le même
  chemin que le verrouillage manuel et laisse les écritures déjà en file se
  terminer avant l’effacement des clés.
- Protection anti-hameçonnage au remplissage forcé et à l’enregistrement :
  analyse locale des domaines du coffre et de deux listes populaires embarquées
  (Apple MIT et Chrome UX Report CC BY 4.0, 1 000 origines), avec confusables
  Unicode TR39, distance de Damerau-Levenshtein, marque en sous-domaine, IP
  brute, HTTP, port inhabituel et identifiant déjà vu ailleurs. Bandeau
  Annuler / Continuer quand même dans l’extension et journalisation chiffrée du
  choix. Jeux de données datés (`popular-domains.json`,
  `popular-domains-crux.json`, `confusables.json`,
  `domain-equivalences.json`), scripts de mise à jour et aucune requête réseau
  à l’exécution.
- Disponibilité de la 2FA et des passkeys par site : instantanés datés de
  2FA Directory (MIT) et Passkeys Directory (CC BY 4.0), chargés dans un chunk
  séparé. « Sans 2FA » n’est plus affiché pour un site inconnu ou sans 2FA
  connue ; nouvelles catégories « Passkey disponible » et « Site sans HTTPS » ;
  méthodes de 2FA, documentation et action « Créer une passkey » dans la fiche
  d’une connexion. Le calcul du score passe en version 2 (pénalité HTTP, règle
  2FA plus juste) ; l’historique conserve les anciennes mesures et les annote.
- Historique chiffré du générateur : 50 derniers secrets générés par
  l’application ou l’extension, scellés par la clé maîtresse avec une AAD
  dédiée, dates et domaines compris, fusion par horloges, rétention de 1, 7 ou
  30 jours (ou désactivé), purge à l’ouverture et suppression automatique
  lorsqu’une entrée est enregistrée dans un élément. Écran « Historique » dans
  le générateur avec copie, création de connexion, suppression et effacement
  global. Aucun mot de passe en clair dans le fichier `.coffre` ni requête
  réseau.
- Manifeste d’intégrité 2 : l’historique du générateur et tous les sidecars
  (activité, modèles, alias, partage, urgence) sont couverts par le MAC global.
  Les fichiers signés avec le manifeste 1 restent lisibles et sont réécrits en
  manifeste 2 à la première mutation. Le cœur Rust et TypeScript partagent un
  vecteur croisé du manifeste canonique.
- Modèles intégrés pour tous les types d’éléments (connexion, note, carte,
  identité, passkey, clé SSH, Wi-Fi, identifiant d’API, licence logicielle,
  document), avec la liste complète de leurs champs, création directe depuis
  les réglages et choix du type dans les modèles personnalisés.
- Icônes de service locales sur les éléments : détection depuis l’URL, le RP ID
  d’une passkey, l’endpoint d’une API ou le site d’une licence (GitHub, Google,
  Apple, Amazon, bancaire, etc.), marque de carte, monogramme pour les domaines
  inconnus. Aucune requête réseau.
- Dette React : filtres, sélection, limite d’affichage, QR codes et historique
  de sécurité sont désormais dérivés pendant le rendu, sans effets de
  synchronisation ; `bun run lint` ne signale plus aucun avertissement.
- Reproductibilité desktop : `bun run repro:desktop` compare deux bundles
  macOS, avec recompilation de la caisse applicative et signature ad hoc entre
  les deux. La vérification Web/extension reste couverte par `repro:check`.
- Bundle découpé : les dialogues d’élément, de réglages, de sécurité et le
  générateur sont chargés à la demande, avec un écran d’attente accessible ;
  React, zod, hash-wasm, HPKE et Tauri sont répartis en chunks stables. Plus
  aucun chunk ne dépasse 500 Ko et l’avertissement `fflate` est supprimé.
- Liste groupée automatiquement par date : sections « Aujourd’hui », « Hier »,
  « 7 derniers jours », « Ce mois-ci » puis par mois, en-têtes sticky, tri
  appliqué à l’intérieur des groupes et option pour revenir à une liste plate.
- Correctifs de l’audit du 7 novembre 2026, portés sur le format 4 :
  - écritures contrôlées dans le navigateur : une modification calculée à
    partir d’une version périmée est refusée au lieu d’effacer celle d’un
    autre onglet ; chaque déverrouillage relit le fichier enregistré ;
  - verrouillage pendant un enregistrement : la modification en cours est
    signée et enregistrée avant l’effacement des clés, au lieu d’être perdue ;
  - fermeture de page : l’état passe à « verrouillé » (bfcache) sans retirer
    la clé du déverrouillage rapide ;
  - suppression d’un coffre : la clé n’est retirée de la session qu’après
    l’écriture réussie ;
  - export CSV en clair soumis à la saisie du mot de passe maître ;
  - estimateur de robustesse par motifs (dictionnaires, clavier, suites,
    dates, substitutions), sorti de `crypto.ts` pour ne pas alourdir
    l’extension ;
  - desktop : presse-papiers natif marqué secret et effacement différé fiable,
    raison Touch ID fixée côté Rust, serveur de développement refusé dans les
    builds de production, rotation des sauvegardes sans fichier courant ;
  - import Enpass : résolution des dossiers itérative et bornée ;
  - CI : actions épinglées par SHA, `persist-credentials: false`, permissions
    minimales et tests avant signature dans la release.

- Coffre de fichiers chiffrés en flux : blobs hors `.coffre`, AES-256-GCM par
  blocs de 64 Kio, nonce STREAM, détection de troncature/substitution,
  commandes Tauri, client TypeScript et ajout/téléchargement/suppression depuis
  la fiche d’élément, avec aperçu image/PDF en mémoire, synchronisation des
  blobs par dossier, échange des blobs manquants par le réseau local F2 et
  nettoyage des blobs orphelins.
- Alias e-mail hors ligne : générateur « plus » et catch-all, mémorisation des
  préférences, enregistrement dans l’élément ; intégration opt-in
  SimpleLogin/addy.io avec clé API chiffrée dans le coffre et création/copie
  d’alias depuis le menu de l’extension.
- Saisie automatique desktop : séquence KeePass, compte à rebours, vérification
  du focus avant chaque jeton, refus si la fenêtre change, commandes Tauri
  `autotype_active_window` et `autotype_run`, raccourci global et sélection des
  connexions correspondant à la fenêtre active.
- Outils développeur : `coffre-cli run --env-file` avec références
  `coffre://coffre/élément/champ`, assistant `git-credential` avec approbation
  explicite, signature `SSHSIG`, binaire `coffre-git-sign` pour `git commit -S`,
  génération de blocs `Host` SSH, et refus documenté des clés SSH FIDO2.
- Journal d’activité local chiffré : événements par identifiant, AAD dédiée,
  fusion, plafond de 5 000 entrées, page de consultation et export JSON.
- Modèles d’éléments personnalisés : éditeur dans les réglages, champs texte,
  secret, URL, date et texte long, stockage chiffré par modèle avec AAD dédiée,
  fusion, pierres tombales, changement de mot de passe, récupération et
  création d’éléments depuis un modèle et remplissage des champs `fillable`
  depuis l’onglet Modèles de l’extension, y compris via le pont natif desktop.
- Mode voyage (desktop) : marquage des coffres sûrs, retrait local des autres
  coffres, éléments, pièces jointes et versions sans pierre tombale, écrasement
  des sauvegardes locales, restauration depuis la synchronisation par dossier
  avec vérification du mot de passe maître.
- Synchronisation locale directe (desktop) : appairage par code/QR, identité
  X25519 locale, transport TCP chiffré par Noise XX, carnet de pairs, réception
  à la demande sur le port 47823 et fusion par `reconcileVaultFiles`. Aucun
  serveur ni connexion Internet ; annonce et découverte mDNS `_coffre._tcp`
  pendant la fenêtre de réception, mobile restant à faire.
- Extension : badge du nombre de connexions du site actif, avec priorité au
  point d’une proposition d’enregistrement ; copie optionnelle du code TOTP
  après remplissage, effacée après 30 secondes s’il n’a pas changé, avec la
  permission `clipboardRead` réservée à ce contrôle ; révocation de l’accès
  « Tous les sites » depuis les réglages.
- Extension : popup en sections « Pour ce site », « Favoris » et « Récents »,
  icônes SVG locales sans favicon, navigation complète au clavier (flèches,
  Entrée, Échap, `/`, copies `⌘C` / `⌘⇧C` / `⌘⌥C`) et états guidés avec action
  principale pour l’application fermée, l’appairage, le verrouillage, le site
  non autorisé et l’absence de résultat. Aucune permission ajoutée.
- Extension : exclusions par site « ne jamais remplir » et « ne jamais
  proposer d’enregistrer », modifiables depuis le bandeau, le menu du champ, le
  popup et la page d’options. Les listes ne contiennent que des domaines
  enregistrables ; une exclusion purge les propositions en attente et le
  retrait reprend effet sans recharger l’extension.
- Extension : proposition de mot de passe fort sur les formulaires
  d’inscription et de changement de mot de passe. Génération locale selon les
  règles du site, aperçu partiel, remplissage du champ et de sa confirmation
  après clic, sans soumission automatique. Les formulaires de connexion simple
  ne déclenchent pas la proposition.
- Extension : accueil à l’installation (`welcome.html`) pour choisir
  l’application desktop ou Web, associer ou configurer l’adresse, activer site
  par site (défaut) ou tous les sites, puis afficher les raccourcis. Note de
  mise à jour courte limitée aux changements de version concernés. Page
  d’options complète (connexion, remplissage, enregistrement, raccourcis,
  thème, permissions) avec réglages locaux sans secret.
- Extension : activation site par site par défaut ; les content scripts sont
  enregistrés dynamiquement sur les seules origines autorisées, et le menu dans
  les champs peut être désactivé dans les réglages.
- Extension : menu contextuel dans les champs (remplir une connexion du site,
  générer un mot de passe, insérer un alias, remplir une carte ou une
  identité) et sur la page (ouvrir Coffre, ajouter le site). Les connexions
  sont filtrées par domaine, le menu est reconstruit à l’activation d’un
  onglet et une seule entrée « Déverrouiller Coffre » reste disponible quand
  le coffre est verrouillé.
- Extension : raccourcis clavier pour ouvrir la popup (`⌘⇧Y` / `Ctrl+Shift+Y`),
  remplir la connexion (`⌘⇧L`, ou `Option+Shift+L` sur macOS), générer un mot
  de passe et remplir un code TOTP (sans touche par défaut). Le remplissage
  utilise `activeTab`, ouvre le menu du champ si plusieurs connexions
  correspondent, et la liste des raccourcis est visible dans le popup.
- Extension : bandeau d’enregistrement après une soumission, y compris après
  redirection. Il vit dans une iframe d’extension fermée et ne reçoit qu’un
  identifiant d’offre ; le mot de passe reste dans `storage.session`. L’identifiant
  est modifiable, « Plus tard » conserve la proposition dans le popup et le
  bandeau se ferme après 30 secondes sans interaction. Le signal Q1 est prévu
  comme point d’extension.
- Extension : déverrouillage depuis la popup. Avec le pont natif, Coffre
  reprend le premier plan et déclenche Touch ID si l’option est active ; le
  mot de passe maître reste saisi dans l’application. Si l’application est
  fermée, l’hôte natif la démarre sur ce clic explicite (jamais pour une simple
  lecture d’état). Le popup suit l’état et affiche un message clair en cas de
  refus ou d’expiration. Sans desktop, il ouvre l’onglet Coffre Web.
- Extension : les propositions d’enregistrement et la dernière connexion
  choisie survivent à l’arrêt du service worker MV3. Elles vivent dans
  `storage.session` (dix minutes, dix propositions au plus, purge à la
  fermeture de l’onglet et au verrouillage), restent inaccessibles aux content
  scripts et ne touchent jamais `storage.local` ; le badge est recalculé au
  réveil.
- Extension : options du générateur (longueur, classes de caractères,
  caractères ambigus, entropie estimée) mémorisées localement.
- Extension : le remplissage d’une connexion valide automatiquement le
  formulaire (bouton de connexion ou `requestSubmit`) pour réduire les
  interactions, sans soumettre les cartes ni les identités.
- Extension : icônes d’action 16/32/48/128 px et variantes clair/sombre
  (`theme_icons`) pour la barre d’outils.
- Extension : barre de recherche et bouton du générateur ancrés en haut pendant
  le défilement ; la recherche est focalisée à l’ouverture et toute touche
  imprimable lance une recherche automatiquement.
- Extension : logo Coffre thémable (carré clair avec cadenas sombre en thème
  sombre, inversé en clair) dans le popup, le menu inline, les réglages et la
  fenêtre passkey.
- Extension : la liste des connexions utilise toute la hauteur disponible ;
  l’indicateur de remplissage actif est réduit à une pastille verte dans le
  pied de page.
- Extension : plus de demande d’enregistrement quand les identifiants soumis
  correspondent déjà à une connexion du coffre ; une mise à jour est proposée
  uniquement si le mot de passe a changé.
- Extension : le bouton d’activation du remplissage est remplacé par un
  indicateur « Remplissage actif » dès que le content script répond dans
  l’onglet courant.
- Extension : réglages intégrés au popup (thème, adresse de l’application,
  test de connexion), barre d’actions et notification ancrées en bas de la
  fenêtre, et activation du remplissage compatible WebKit/Orion (repli
  d’injection et vérification du content script).
- Extension : thème clair/sombre (système, clair, sombre), détails de connexion
  avec copie individuelle de l’identifiant, du mot de passe et du code TOTP,
  et correction des débordements du popup et du menu inline.
- Extension : remplissage des cartes bancaires et des identités/adresses depuis
  le menu à trois onglets, détection `autocomplete` et libellés français, CVC et
  PIN uniquement sur action explicite, refus des cartes hors HTTPS ou dans une
  iframe tierce non prestataire, et enregistrement d’une carte ou d’une identité
  saisie dans un formulaire.
- Imports étendus : Dashlane JSON, export XML KeePass 2.x, Dashlane et Keeper
  CSV sans ligne d’en-tête, champs Bitwarden `fields`, et rapport des colonnes
  de métadonnées ignorées.
- Portabilité CXF 1.0 : import et export des connexions, notes, cartes,
  identités et passkeys (clé publique COSE recalculée à l’import), avec
  confirmation explicite avant l’export en clair.
- Format de fichier v4 : identifiant d’appareil, révision monotone, époque des
  clés, horloges par enregistrement et pierres tombales conservées 180 jours.
- MAC global HMAC-SHA-256 sur un manifeste canonique : détection des
  suppressions, substitutions et rejeux d’enregistrements, y compris avec des
  ciphertexts authentiques. Un fichier altéré s’ouvre en lecture seule.
- Clé de MAC aléatoire scellée par la clé maîtresse et tournée au changement de
  mot de passe ou après une récupération par phrase.
- Anti-retour en arrière local : la plus haute révision vue est conservée hors
  du fichier (IndexedDB ou `vault/state.json`), et un fichier plus ancien
  déclenche un avertissement. Les fichiers v1 à v3 restent lisibles et sont
  migrés en v4 à la première écriture.
- Pont natif extension ↔ application desktop : hôte de messagerie native
  installé pour Chrome, Chromium, Edge, Brave et Firefox, socket local `0600`,
  appairage par code à six chiffres, ECDH P-256 + HKDF-SHA-256, messages
  AES-256-GCM avec compteurs anti-rejeu, et contrôle de domaine dans
  l’application.
- L’extension utilise le pont natif en priorité et conserve l’onglet Coffre Web
  comme repli. Une application verrouillée ramène sa fenêtre au premier plan
  sans renvoyer de secret.
- Préparation de la synchronisation : `mergeVaultFiles` fusionne les fichiers
  v4 par horloges `{ rev, writer }`, pierres tombales, versions et pièces
  jointes. Fusion pure, commutative et idempotente, couverte par des tests de
  propriété `fast-check` ; les conflits à révision égale sont signalés pour être
  archivés par l’application.
- Synchronisation desktop : `sync_prepare`, `sync_list`, `sync_read` et
  `sync_write` confinés à `Coffre/<idFichier>/`, refus des noms dangereux et des
  liens symboliques, écritures atomiques `0600`, et surveillance `notify` avec
  anti-rebond.
- Interface « Synchronisation » dans les réglages desktop : choix du dossier,
  état, dernière synchronisation, conflits archivés et synchronisation
  manuelle.
- Vérification du MAC de chaque fichier distant avant fusion ; adoption d’une
  nouvelle époque de clés après saisie du nouveau mot de passe, sans fusionner
  de ciphertexts d’époques différentes.
- Archivage déterministe des contenus perdus lors d’un conflit dans l’historique
  de l’élément, sans doublon lors des synchronisations suivantes.
- Synchronisation Web (Chromium) via File System Access API : choix d’un dossier,
  handle persistant dans IndexedDB, permission lecture/écriture, mêmes fichiers
  `.coffre` signés et mêmes règles de fusion que sur desktop. Repli manuel sur
  Safari/Firefox.
- Extension : menu directement dans les champs, dans une iframe d’extension
  isolée ; détection locale des formulaires (30 pages de test), iframes,
  connexions en plusieurs étapes, remplissage TOTP et proposition d’enregistrer
  ou de mettre à jour après soumission.
- Permissions d’hôte optionnelles : le content script n’est enregistré qu’après
  activation explicite depuis le popup, et le mot de passe d’une soumission
  reste en mémoire du service worker au plus deux minutes.
- Passkeys WebAuthn : nouveau type d’élément `passkey` (RP ID, compte,
  identifiant de credential, clé privée ECDSA P-256 PKCS#8 et clé publique COSE
  dans le contenu chiffré). L’extension intercepte `navigator.credentials`
  dans le monde `MAIN`, affiche une fenêtre de confirmation, puis l’application
  crée l’attestation `none` ou signe l’assertion. La clé privée ne traverse
  jamais le pont ; le `rpId` est validé contre l’origine réelle et les suffixes
  publics courants sont refusés. Les sites exigeant une vérification
  utilisateur (`UV`) ou un authentificateur externe retombent sur le navigateur.
- Les passkeys sont visibles dans le filtre « Passkeys », en lecture seule, et
  le compteur d’assertion reste à zéro pour éviter une écriture du coffre à
  chaque connexion. Le partage hors ligne et la duplication sont masqués pour
  ne pas recopier une clé privée par inadvertance. Un test unitaire vérifie que
  la clé privée ne figure pas dans la réponse destinée au navigateur ; le smoke
  de l’extension couvre la création, la connexion, le `clientDataJSON`, le hash
  de RP ID et la vérification de la signature ECDSA avec les primitives Node.
- Nouveau type `ssh-key` : clé privée, clé publique, empreinte et commentaire
  chiffrés, avec formulaire, fiche détaillée et filtre « Clés SSH ». Aucune clé
  privée n’est incluse dans les exports CSV.
- Déverrouillage FIDO2/PRF optionnel : credential WebAuthn résident avec
  vérification utilisateur, sortie PRF transformée par HKDF-SHA-256 et
  enveloppe AES-256-GCM liée au fichier. Enrôlement/révocation dans les
  réglages, bouton de déverrouillage et suppression automatique lors d’un
  changement de mot de passe ou d’une récupération.
- Nouveau type `wifi` : SSID, mot de passe, sécurité WPA/WEP/ouvert et réseau
  masqué, avec QR code de connexion généré localement à la demande.
- Nouveau type `api-credential` : identifiant de clé, secret, environnement et
  point de terminaison, avec formulaire, fiche et filtre dédiés.
- Nouveau type `software-license` : clé de licence, titulaire, version, site
  web et date d’achat, avec formulaire, fiche et filtre dédiés.
- Nouveau type `document` : type, émetteur, numéro, date d’émission et pièce
  jointe principale, avec formulaire, fiche et filtre dédiés.
- Règles de génération par site : dataset Apple « Password Manager
  Resources » embarqué, parseur des classes et contraintes, génération de mots
  de passe compatibles dans le générateur.
- Socle de partage L10 : identités X25519 et Ed25519, empreintes SHA-256,
  enveloppes HPKE X25519/HKDF-SHA-256/AES-256-GCM pour les clés de coffre et
  l’accès d’urgence, enveloppes multi-membres, rotation de clé partagée et rôles
  signés. Identité persistée dans le fichier, ré-enveloppée au changement de
  mot de passe et créable depuis les réglages avec export public ; paquets de
  partage signés par membre, validation des identités/paquets importés et
  interface de génération/import dans les réglages, et paquet complet des
  éléments/pièces jointes/versions chiffrés, avec propagation des suppressions
  par pierres tombales. Le paquet peut être copié ou téléchargé en fichier
  `.coffre-shared.json` puis importé. Synchronisation par dossier : chaque
  membre écrit un bundle signé Ed25519 (`shared-<coffre>-<empreinte>.coffre-shared.json`),
  importé automatiquement toutes les 60 secondes ou à la demande ; les paquets
  de partage sont conservés chiffrés dans les métadonnées pour permettre les
  exports suivants. Une rotation de clé signée par le même administrateur est
  adoptée automatiquement : ré-enveloppe des clés d’éléments locales,
  métadonnées et récupération. Sur desktop, les pièces jointes binaires
  chiffrées sont exportées et importées via le même dossier de partage. Les
  coffres partagés en
  lecture seule bloquent les mutations dans l’application ; la limite face à un
  client modifié est documentée. Révocation d’un membre par rotation de la clé
  du coffre, re-enveloppe des clés d’éléments et nouveau paquet pour les
  membres restants. Accès d’urgence : enveloppe HPKE de la clé maîtresse pour
  un contact ou en parts Shamir 2/3, ré-enveloppée lors des rotations ; aucun
  délai imposé sans serveur.
- Chaîne d’approvisionnement : toolchain Rust épinglée, builds Web/extension
  comparés deux fois avec `SOURCE_DATE_EPOCH=0`, bundle macOS comparé après
  recompilation de la caisse applicative, SBOM CycloneDX Rust et web générés en
  CI et joints aux releases macOS avec une somme SHA-256. `cargo deny` contrôle
  licences, avis RUSTSEC et sources ; les exceptions sont documentées dans
  `src-tauri/deny.toml`, et `RUSTSEC-2023-0071` est retiré depuis le passage à
  `rsa` 0.10 / `ssh-key` 0.7.0-rc.12. Fuzzing hebdomadaire du parseur et de la
  fusion `coffre-core` avec libFuzzer.
- Divulgation responsable : `/.well-known/security.txt` avec contact GitHub
  privé, politique, langues et expiration ; validation automatique dans le lint.
- Cœur Rust partagé `coffre-core` : Argon2id, AES-256-GCM, AAD, HMAC-SHA-256,
  manifeste canonique, ouverture des fichiers v1 à v4, création/modification/
  suppression d’éléments, signature v4 (horloges, tombstones, MAC), rotation
  du mot de passe maître, fusion L3 et façade UniFFI JSON. Commande Tauri de
  fusion sans déchiffrement. Buffers `Zeroizing`, aucune dépendance réseau,
  vecteurs croisés TypeScript ↔ Rust et CI dédiée Linux/macOS/Windows.
- CLI `coffre-cli` : `list`, `get`, `totp` et `run --env` pour les scripts,
  mot de passe lu sans écho sur le terminal ou sur stdin, jamais en argument.
  Injection des secrets par l’environnement du processus enfant, propagation
  du code de sortie, tests unitaires et d’intégration, CI Linux/macOS/Windows.
- Agent SSH `coffre-ssh-agent` : protocole `SSH_AUTH_SOCK`, liste d’identités,
  signatures ed25519 et RSA, socket Unix `0600`, approbation obligatoire dans le
  terminal et binaire `--list`. Intégration desktop avec démarrage depuis les
  réglages, modale d’approbation par signature, Touch ID optionnel, signature
  de commits Git via `ssh-keygen -Y sign`, mémorisation opt-in de 15 secondes
  par clé et arrêt automatique au verrouillage.
- Surveillance des fuites optionnelle et désactivée par défaut : calcul SHA-1
  local, envoi des 5 premiers caractères seulement à Have I Been Pwned avec
  `Add-Padding`, réponse parsée en mémoire et résultats intégrés au tableau de
  bord Sécurité. Sur desktop, la requête passe par la commande Rust
  `hibp_range` (préfixe validé, délai et taille plafonnés) pour conserver la CSP
  de la WebView ; sur le Web, seul l’hôte HIBP est ajouté à `connect-src`.
  Aucun mot de passe, hash complet ou résultat n’est persisté.
- Compatibilité KeePass : import et export KDBX 4 avec mot de passe dédié et
  fichier clé optionnel à l’import. Le fichier exporté contient les éléments
  actifs, sans pièces jointes ni historique Coffre ; l’import passe par le
  provider et les contrôles de doublons habituels.
- Rappels d’échéance : date de révision des mots de passe, expiration des
  cartes et des documents d’identité, vue « Bientôt expirés », badges J-xx et
  notifications locales optionnelles (aucun serveur de notification).
- Kit d’urgence papier : parts Shamir `k` parmi `n` de la clé de récupération,
  encodées en mots EFF et QR codes, avec restauration depuis l’écran de
  récupération. Génération et impression entièrement locales.
- Partage ponctuel hors ligne : fichier `.coffre-share` chiffré par une clé
  aléatoire, clé transmise séparément en mots ou QR code, expiration facultative
  et import avec contrôle de la clé. Aucun serveur.
- Santé avancée : historique local du score (un point par jour, 365 jours) et
  assistant de changement de mot de passe avec ouverture de l’URL standard
  `/.well-known/change-password` du site.
- Internationalisation : socle français/anglais, réglage de langue, dates
  localisées, traduction de l’ensemble des composants de l’application et de
  l’interface de l’extension (`_locales`), et règle de lint `lint:i18n` contre
  les nouvelles chaînes d’interface en dur. Les messages Rust restent à
  traduire.
- Système de design : `src/styles/tokens.css` (typographie, espacement, rayons,
  profondeur, z-index, couleurs sémantiques), thème clair réduit à ses
  variables, échelle de tailles de police avec plancher à 12 px et contrôle
  automatique des valeurs littérales (`bun run lint:design`).
- Détail et édition unifiés : création dans une modale dédiée, puis lecture et
  modification dans le panneau persistant sur desktop, avec menu « … »
  (historique, déplacement entre coffres, duplication, suppression) et barre
  d’actions adaptée au pouce sur mobile.
- Liste et barre d’outils compactes : tri et sélection dans un menu, largeur
  minimale de 320 px, aucun débordement horizontal, pastilles d’alerte
  explicites (« Faible », « Réutilisé », « Sans 2FA ») et bandeau de sécurité
  dans le détail avec génération immédiate d’un nouveau mot de passe.
- Réglages en pages (Général, Sécurité, Sauvegarde et import, Stockage, Zone
  dangereuse) avec navigation latérale et vue compacte ; « Verrouiller
  maintenant » reste dans la barre latérale. L’effacement du coffre local passe
  par « Autres options » sur l’écran de déverrouillage et demande de taper
  `EFFACER`.
- Tableau de bord Sécurité honnête et actionnable : score plafonné à 40/100
  quand la majorité des connexions sont faibles ou réutilisées, explication
  du score, trois compteurs principaux, langage simplifié et ouverture des
  catégories dans la liste filtrée de la vue principale.
- Mobile de première classe : barre supérieure contextuelle avec retour,
  barre d’actions basse, onglets de navigation, menu latéral inerte lorsqu’il
  est fermé, piège à focus, appui long pour la sélection et glissement pour
  revenir.
- Accessibilité : navigation au clavier dans la liste, focus visible sur les
  lignes et cartes, animations neutralisées avec `prefers-reduced-motion`, et
  tests e2e de noms accessibles, de piège à focus, d’inertie du menu et
  d’absence de débordement à 1280, 1024, 768 et 375 px.
- Finitions : textes d’aide longs repliés derrière « En savoir plus » et
  explication d’une phrase pour chaque catégorie secondaire du tableau de bord
  Sécurité.
- Régression visuelle optionnelle : `e2e/visual.spec.ts` capture six écrans
  dans les deux thèmes (`bun run test:visual`).
- Colonnes redimensionnables sur desktop : largeur de la barre latérale et de
  la liste ajustable à la souris, au doigt ou au clavier, mémorisée localement.
- Barre latérale repliable en rail de 64 px avec uniquement les icônes, des
  infobulles et des noms accessibles ; état mémorisé et tiroir complet conservé
  sur mobile.
- Tableau de bord complet : score de santé, statistiques, points d’attention,
  éléments prioritaires, récents, coffres, échéances et actions rapides.
  Affiché par défaut après le déverrouillage, avec l’état du stockage local
  (dernière écriture, synchronisation en attente, sauvegardes tournantes).
  Accessible depuis la barre latérale et l’onglet « Accueil » sur mobile.
- Corrections d’interface : libellé « Retour à … » sur mobile, en-tête de
  détail ramené à une ligne, bandeau d’alerte qui passe sous le texte, libellé
  « Aucun élément » à zéro, trame de fond retirée de l’application et onglets
  bas exclusifs. Points de rupture unifiés (1099 / 768 / 639 px en largeur,
  deux en hauteur).
- Réglages : navigation latérale sticky et contenu défilant indépendamment.
- Correction du défilement résiduel en bas de l’application : le document est
  bloqué quand l’application est montée, les panneaux gèrent leur propre
  défilement et le débordement horizontal de la liste est masqué.
- Icône de marque plate et monochrome, pilotée par les variables du thème :
  carré plein et cadenas en réserve, lisibles en sombre comme en clair. Les
  favicons et icônes PWA/Tauri sont alignés sur ce dessin.

## 0.8.0 — 2026-11-07

- Stockage natif desktop : `app_data_dir()/vault/vault.coffre`, écritures
  atomiques, permissions restrictives, trois sauvegardes tournantes et
  migration automatique depuis IndexedDB.
- Retrait complet du portage expérimental Zig/nanoui et de ses dépendances
  vendorisées.
- Export CSV : format Mots de passe (Apple) pour les connexions et format
  complet Coffre pour tous les éléments, réimportable.
- Chaîne de release macOS : build universel, signature Developer ID,
  notarisation, vérification `spctl`, workflow sur tag et documentation.
- Tableau de bord Sécurité complet : score, répartition, faiblesses,
  réutilisations, variantes proches, ancienneté, 2FA, connexions incomplètes et
  doublons.
- Actions groupées : sélection multiple, favoris et corbeille.
- Thèmes sombre/clair neutres (noir et blanc) et mode système.
- Import 1Password `.1pux`.
- Variante Firefox de l’extension, avec manifeste compatible Chromium.
- Popup d’extension : recherche permanente, générateur de mot de passe local,
  correction des débordements et copie sécurisée.
- Verrouillage à la perte de focus sur desktop et raccourci global de recherche.
- Trousseau natif macOS/Windows/Linux et déverrouillage rapide optionnel.
- Déverrouillage Touch ID sur macOS, avec service de trousseau séparé.
- Interface desktop en colonnes (navigation, liste, détail persistant).
- Filtre « Récents », tri de la liste, sélecteurs habillés.
- Page de connexion compacte sans défilement aux hauteurs usuelles.
- Fenêtre macOS sans barre de titre native (feux de circulation en surcouche).
- Durcissements d’audit : clé de session après déverrouillage rapide, plafond
  KDF, vérification de l’enveloppe de récupération, liens externes Tauri,
  `strict` TypeScript, verrou multi-onglets, single-instance, effacement du
  presse-papiers au verrouillage, tests Rust/CI.

## 0.7.0

- Import Enpass et CSV de gestionnaires courants.
- Corbeille, historique des versions, sauvegardes locales, phrase de récupération.
- Extension Chromium et socle desktop Tauri.

## 0.6.0

- Extension navigateur Manifest V3 et remplissage automatique.

## 0.5.0

- Import Proton Pass et déduplication.
