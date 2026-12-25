# Journal des changements

## Non publié

- Extension en mode Web — recherches concurrentes (Q13) : deux recherches
  lancées en même temps par l’extension (badge du nombre de connexions et
  menu, ou popup) obtenaient chacune une preuve fraîche, mais l’application
  n’en gardait qu’une par méthode : la seconde écrasait la première et l’un
  des deux appels recevait une liste vide, sans erreur. Le menu ou la popup
  pouvait ainsi s’ouvrir vide par intermittence. Chaque preuve reste à usage
  unique et valable 30 secondes, mais plusieurs preuves d’une même méthode
  peuvent coexister (16 au plus).
- Test « Extension Chromium (smoke) » fiabilisé (Q13) : les pauses fixes du
  parcours P16 sont remplacées par une attente du délai d’affichage et de la
  stabilité observés dans la page ; chaque refus attendu est vérifié par le
  message de la surface (un camouflage doit être refusé comme « pas
  visible », pas seulement parce que le clic arrivait trop tôt) ; les
  propositions d’enregistrement, menus contextuels et réglages sont relus
  jusqu’à leur état attendu ; un échec cite le message affiché.

## 0.19.0 — 24 décembre 2026

Version mineure : sécurité de l’extension (menu protégé du détournement de clic, appairage natif lié aux clés, mode Web authentifié, bandeau anti-hameçonnage v2), remplissage des connexions en deux étapes et menu utilisable au clavier, partage familial (socle, rôles, invitations, contact d’urgence, retrait d’un appareil perdu), synchronisation Nextcloud et pièces jointes WebDAV, imports Dashlane, Bitwarden chiffré et pièces jointes 1Password, espagnol, accueil, fiche et formulaire repensés, recherche tolérante aux fautes, annulation d’une suppression et liste fluide à 10 000 éléments. Le format `.coffre` reste en version `4` et le manifeste en `3` : les fichiers des versions antérieures restent lisibles.

**Changement cassant pour l’extension** : le pont natif et le protocole extension ↔ application passent tous deux en version `3`. Mettez à jour l’application et l’extension ensemble, puis appairez de nouveau l’extension (et le CLI). Les appairages natifs existants restent acceptés pendant cette seule version ; le mode Web exige un nouvel appairage dès maintenant. Détails dans `docs/SECURITY.md` § 2.10 et § 2.11.

- Extension — bandeau anti-hameçonnage sûr, jetons unifiés et copie rapide (A19) :
  sur le bandeau anti-hameçonnage de l’extension (`menu.html`/`menu.ts`),
  **Annuler** reçoit désormais le style primaire et le focus initial tandis
  que **Continuer quand même** passe en secondaire. Dans la popup et le
  panneau latéral (`popup.html`/`popup.css`), le `linear-gradient` de
  l’en-tête est supprimé, les couleurs claires/sombres et rayons sont
  alignés sur `tokens.css`/`light.css`, et les glyphes bruts (`▤`, `⚙`,
  `×`) sont remplacés par des icônes SVG vectorielles. Chaque résultat
  expose des boutons compacts de copie rapide en 1 clic (identifiant, mot
  de passe, TOTP si présent) avec retour visuel « Copié ✓ » sans fermer le
  panneau latéral.

- Espagnol — troisième langue complète (U07) : ajout des catalogues
  espagnols paresseux `src/lib/i18n-es.ts` (541 clés) et
  `src/lib/i18n-text-es.ts` (1 452 textes sources) à parité exacte avec le
  français et l’anglais (clés et paramètres `{nom}`), du choix « Español »
  dans Réglages → Langue avec persistance locale (`'es'`) et `Intl`
  `es-ES`, ainsi que du dossier d’extension complet
  `extension/public/_locales/es/messages.json` (391 clés). Les chunks
  espagnols sont chargés à la demande hors premier écran (repli français
  entier tant que non chargés). Reste assumé : les erreurs natives
  (`backendErrors.ts`), le menu de la barre de menus (`tray.rs`) et les
  invites biométriques Android (`biometrics.ts`) conservent le repli
  français en attendant. Format `.coffre` inchangé.

- Anti-hameçonnage v2 (P10) : signaux locaux supplémentaires au remplissage
  et à l'enregistrement — marque punycode décodée confusable quel que soit
  le TLD, marque en segment hyphené du libellé enregistrable
  (`brand-embedded`) ou en sous-domaine hyphené/décodé, faute de frappe sur
  libellé punycode décodé, et identifiant piégeux dans l'URL (`userinfo` :
  domaine/marque connu en identifiant, ou mot de passe intégré à l'URL).
  Nouveau kind « Sites trompeurs » dans l'analyse de sécurité du coffre :
  les connexions enregistrées sont jugées contre l'index populaire seul,
  signaux danger uniquement, −20 au prorata et plafond 60 (comme les mots
  de passe compromis), affiché au tableau de bord, au plan d'action et en
  fiche sans nouveau design ; `http`, `port` et `ip` ne sont pas recomptés.
  La concaténation sans tiret (par exemple `googleapis.com`), la suppression
  de première lettre et le chemin d'URL sont écartés comme trop bruyants.
  Aucun réseau, aucune liste de marques nouvelle, format `.coffre` inchangé ;
  le score ne change que pour les connexions flaggées.

- Synchronisation Nextcloud (S03) : dans Réglages → Synchronisation, une
  section « Serveur Nextcloud » propose l’URL du serveur, l’identifiant et
  un mot de passe d’application Nextcloud. Coffre dérive l’URL WebDAV
  Nextcloud (`/remote.php/dav/files/<identifiant>/`) et réutilise le même
  moteur que le WebDAV générique (même dossier distant `Coffre/<id>/`,
  mêmes fichiers chiffrés, même résolution de conflits et mêmes blobs) :
  aucun format distant nouveau ni client Nextcloud parallèle. Les
  identifiants sont scellés dans le sidecar chiffré existant du coffre,
  jamais en clair ; la synchronisation reste désactivée par défaut et
  aucun appel réseau n’a lieu sans test ou activation explicite. Le
  provisionnement du dossier distant (MKCOL) échoue nommément, sans
  secret, s’il n’est pas créable. Format `.coffre` inchangé.

- Modèles d’éléments locaux (C03) : dans le dialogue de création, un
  sélecteur « Modèle » propose avec les types trois modèles livrés (note de
  réunion, compte de développement, abonnement logiciel) et les modèles de
  l’utilisateur ; le modèle choisi pré-remplit le formulaire (type,
  étiquettes, définitions de champs personnalisés aux valeurs vides,
  squelette de note). Depuis ce même formulaire, « Créer un modèle local »
  enregistre la structure courante sous un nom : type, étiquettes,
  définitions de champs et squelette de note seulement — aucune valeur
  n’est reprise (ni mot de passe, ni TOTP, ni numéro de carte, ni valeur de
  champ), par construction à la sauvegarde comme au nettoyage du schéma.
  Les modèles se gèrent (lister, supprimer) dans Réglages → Modèles, dans
  une section « locaux » distincte des modèles chiffrés. Ils vivent dans
  les réglages applicatifs de l’appareil (schéma étendu, absent = aucun
  modèle ; 100 modèles, nom ≤ 80 caractères), ne sont jamais synchronisés
  et ne changent pas le format .coffre : l’élément créé est un élément
  normal du coffre courant, y compris partagé en écriture.
<<<<<<< HEAD

=======
>>>>>>> origin/main
- Diagnostics opt-in (O03) : nouvelle bascule « Activer les diagnostics
  locaux » dans la section Sécurité des réglages, désactivée par défaut
  (réglage applicatif local, jamais dans le fichier `.coffre`). Activée, elle
  affiche un bouton « Générer l’instantané » qui télécharge localement un
  JSON construit par un builder pur à allowlist stricte : version,
  plateforme, version de format, compteurs (coffres, éléments, corbeille,
  pièces jointes et taille totale) et présence de la récupération, de la clé
  de sécurité et de l’intégrité — jamais de titres, secrets, URL, noms de
  fichiers, chemins ni messages d’erreur. Aucun envoi réseau dans aucun cas ;
  aucun journal d’erreurs n’existe en mémoire et aucun n’est joint. Format
  `.coffre` inchangé.

- Densité et taille du texte (U12) : deux réglages d'interface locaux, dans
  Réglages > Général > Apparence — densité de la liste (confortable par
  défaut, inchangée ; compacte réduit l'air vertical des lignes sans jamais
  descendre sous le minimum tactile de 44 px) et taille du texte en trois pas
  bornés (standard, grande, très grande) appliqués par variables CSS à la
  racine. Les deux valeurs vivent dans les réglages applicatifs de l'appareil
  (absent = affichage actuel, hors bornes = défaut), jamais dans le format
  .coffre ; application immédiate sans rechargement, comme le thème.
- Champs personnalisés supplémentaires (C02) : trois nouveaux types dans
  l’éditeur et la fiche — couleur (code hexadécimal normalisé `#rrggbb`,
  sélecteur de couleur et champ hex synchronisés, échantillon et code en
  fiche ; un hex invalide devient une valeur vide au schéma comme à
  l’enregistrement, jamais une couleur arbitraire stockée), référence
  (identifiant d’un autre élément du même coffre, choisi par recherche
  dans les titres ; en fiche, lien ouvrant l’élément comme les éléments
  associés ; cible supprimée, en corbeille ou introuvable affichée
  « Référence introuvable » sans exposer l’identifiant ; référence vers
  un autre coffre refusée à la validation) et fichier (référence à une
  pièce jointe du même élément, choisie parmi les siennes ; aperçu
  existant en fiche, aucun contenu de fichier stocké par le champ).
  Format .coffre v4 inchangé : un ancien binaire lit ces types comme du
  texte en gardant la valeur. Dans le diff d’historique, la couleur
  s’affiche en hex et la référence comme le fichier se comparent par
  présence seulement — aucun identifiant d’élément n’y paraît.

- Modèles de générateur par site (C12) : quand le générateur est ouvert pour un élément portant une URL, le domaine enregistré de cette URL (`app.exemple.com` → `exemple.com`) est proposé comme site ; les options courantes peuvent y être enregistrées explicitement comme modèle, remplacées ou supprimées depuis le générateur, et la liste des modèles enregistrés est gérable au même endroit (appliquer/supprimer par domaine ; domaine invalide et limite de 100 modèles refusés nommément). À la réouverture pour le même domaine, le modèle pré-remplit les options sans réécrire les préférences globales. Les modèles vivent dans les réglages applicatifs locaux de l’appareil (schéma étendu, absent = aucun modèle), jamais dans le format `.coffre` ; l’algorithme de génération est inchangé et, sans contexte de site, le comportement est celui d’avant.

- Étude P17 « prudence quand le navigateur est piloté » (documentation) :
  nouvelle page `docs/P17-ETUDE-NAVIGATEUR-PILOTE.md` qui inventorie les
  signaux réellement accessibles à une extension MV3 (`navigator.webdriver`,
  traces CDP, artefacts Playwright/Puppeteer/Selenium,
  `isTrusted`/`userActivation`, focus/visibilité, temps/empreinte,
  signaux indisponibles par conception), dit lesquels se contournent et
  leurs faux positifs (accessibilité, lecteurs d’écran, autres
  gestionnaires), et rappelle les bornes déjà fournies par la
  correspondance de domaine et WebAuthn. Recommandation **No-go** pour un
  mécanisme d’accord conditionnel, avec les conditions exactes d’une
  éventuelle réouverture (§5.2 de l’étude). Entrée au manifeste du site
  (catégorie Projet et développement, comme A18/S16). Aucun code ne
  change, format `.coffre` inchangé ; la ligne P17 reste « À faire » dans
  `docs/TACHES.md`, seule la décision du mainteneur clôt la tâche.

- Politique de sécurité publique (O06) : nouvelle page
  `docs/POLITIQUE-SECURITE.md` qui reprend, sans engagement nouveau, le canal
  déjà publié (avis de sécurité privés GitHub), les langues et l’expiration de
  `public/.well-known/security.txt` (9 novembre 2027), l’absence de prime
  financière à ce jour et les échanges privés jusqu’à la publication d’un
  correctif ; portée et versions selon `docs/VERSIONING.md`. Renvois croisés
  depuis `docs/SECURITY.md` (§ 2.28) et « Sécurité en bref » du `README.md`,
  entrée au manifeste du site dans la catégorie Sécurité existante
  (`security.txt` inchangé). Aucun changement de format.

- Diff visuel dans l’historique des versions (C10) : sélectionner une
  version dans le dialogue d’historique affiche ses différences avec
  l’élément actuel — champs ajoutés, retirés et modifiés, regroupés par
  type de changement puis par libellé de champ existant (titre,
  identifiant, mot de passe, adresse, note, TOTP, champs
  personnalisés, étiquettes, favori, dates utiles). Les valeurs non
  secrètes s’affichent avant/après ; les secrets (mot de passe, secret
  TOTP, champs personnalisés sensibles selon `isSecretFieldType`, champs
  inconnus au nom sensible) ne s’affichent jamais en clair dans le
  diff — seul l’état modifié compte, avec un masque ; les mots de passe
  éventuels dans une URL affichée sont masqués en conservant l’hôte.
  Les pièces jointes se comparent par nom et taille, sans contenu. Le
  diff est en lecture seule : la restauration confirmée existante reste
  la seule porte d’écriture. Logique pure séparée de l’interface
  (`src/lib/historyDiff.ts`, testée en unitaire) ; format .coffre
  inchangé, les versions existent déjà.



- Import direct Dashlane (E07) : l’export JSON déchiffré Dashlane est lu de
  bout en bout dans le flux Réglages existant (même aperçu, mêmes refus
  nommés). Les credentials deviennent des connexions (titre, identifiant,
  mot de passe, URL, note, TOTP quand l’export le porte, identifiant
  secondaire en champ personnalisé), les notes sécurisées des notes et les
  cartes de paiement des cartes. Le parseur dédié `src/lib/dashlane.ts` est
  défensif : les noms de listes varient selon les versions de l’export
  Dashlane (voir la fiche E07, qui distingue le chemin attesté par le
  fixture réel du dépôt des alias documentés par les convertisseurs
  publics) ; les champs inconnus sont nommés sans leurs valeurs, et une
  entrée malformée est sautée et comptée sans arrêter l’import. Seul le
  JSON déjà déchiffré hors de Coffre est lu : aucun export chiffré Dashlane
  n’est déchiffré. Format `.coffre` inchangé.

- Liste complète des suffixes publics (P22, Public Suffix List) : le jeu
  officiel complet (10 600 règles, sections ICANN et PRIVATE, instantané du
  13 décembre 2026 téléchargé une seule fois pendant le développement,
  MPL-2.0 citée dans NOTICE) est embarqué et daté dans
  src/lib/public-suffix-list.json, régénérable par
  scripts/update-public-suffix-list.mjs — jamais téléchargé à l'exécution.
  L'algorithme PSL complet (règles normales, jokers *.sch.uk, exceptions
  !www.ck, équivalence Unicode/punycode) remplace les trois listes réduites
  de l'application, de l'extension et de Rust, qui relisent les mêmes
  vecteurs (test-vectors/public-suffix.json). Le jeu complet part dans un
  chunk paresseux séparé (225 148 o, hors premier écran) chargé par l'app
  et le service worker ; tant qu'il n'est pas arrivé, un repli synchrone de
  57 suffixes sert les mêmes fonctions (le content script IIFE reste sur
  ce repli, les contrôles autoritatifs revérifient). Budget O11 mesuré
  avant/après : chunk principal en baisse, total brut relevé au plus juste
  (1096 → 1097 Kio, justification datée dans le script budget). Format
  .coffre inchangé.

- Corbeille filtrable par coffre (C09) : dans la vue Corbeille, un
  sélecteur natif « Coffre de la corbeille » (accessible au clavier,
  jamais persisté dans le coffre) borne la liste au coffre choisi —
  « Tous les coffres » par défaut — avec le compteur d’éléments en
  corbeille de chaque coffre. Il commande le même filtre de coffre que
  la barre latérale. Restaurer et supprimer définitivement restent les
  appels existants ; « Vider la corbeille » depuis la vue filtrée ne
  vide que le coffre affiché (compteur de confirmation suivi), celui
  des Réglages continue de tout vider. État vide propre au coffre
  choisi (« Corbeille vide pour ce coffre ») quand les autres coffres
  ont encore des éléments en corbeille. Les archives ne changent pas :
  il n’existe ni champ ni vue d’archivage aujourd’hui, et en créer un
  exigerait un changement de format .coffre (décision C13, voir la
  fiche C09). Format .coffre inchangé.

- Menu contextuel de la liste (A10) : clic droit sur un élément de la liste

- Épinglage et accès rapide personnalisable (C11) : « Épingler » /
  « Désépingler » dans le menu contextuel de la ligne (clic droit, touche
  Menu ou Maj+F10, comme les copies A10), badge épinglé sur la ligne, et
  section « Épinglés » dans la barre latérale listant les éléments épinglés
  dans l’ordre choisi — chaque entrée ouvre la fiche. Réordonnancement au
  clavier par les boutons « Monter » / « Descendre » de l’entrée (le focus
  est rendu à l’entrée quand le bouton devient désactivé en extrémité).
  L’épinglage est porté par le champ optionnel `pinnedAt` du contenu
  chiffré de l’élément (pattern du favori et de `syncConflict`) : il suit le
  fichier, survit au verrouillage / déverrouillage, et ne crée aucune
  version d’historique. Les éléments en corbeille sont filtrés (l’épingle
  revient à la restauration) ; les éléments supprimés définitivement
  emportent la leur. Dans un coffre partagé, l’épingle vit dans le contenu
  chiffré commun : visible par tous les membres, modifiable par les membres
  en écriture ; un membre en lecture seule la voit sans pouvoir la changer
  (aucune action au menu de ligne, boutons Monter/Descendre absents pour
  ses épingles, réordonnancement prévalidé sans écriture si un coffre
  touché par l’échange est en lecture seule). Une ancienne version qui lit
  un fichier récent relit le schéma tolérant sans toucher au contenu :
  perte bornée à la seule préférence (le test « schéma ancien » ne prouve
  que le strip par un schéma jouet ; aucun ancien binaire réel rejoué).
- Menu contextuel de la ligne (A10) : clic droit sur un élément de la liste
  (touche Menu ou Maj+F10 au clavier sur la ligne focalisée) propose
  « Copier le mot de passe » quand l’élément porte un mot de passe et
  « Copier le code 2FA » quand un secret TOTP valide est présent. État des
  lieux au départ : la liste n’avait aucun menu contextuel (clic droit =
  menu natif ; l’alias e-mail n’existe que dans la fiche). Les deux copies
  passent par le même circuit que la fiche et les raccourcis clavier :
  presse-papiers sensible avec effacement selon le réglage (et au
  verrouillage), toast, marquage d’usage ; aucun secret n’est affiché dans
  le menu ni journalisé, et le code TOTP copié est le code courant, calculé
  par la bibliothèque existante. En lecture seule, la copie reste autorisée
  comme les raccourcis existants ; coffre verrouillé, la liste n’est pas
  montée. Échap referme le menu et rend le focus à la ligne, flèches et
  Home/End y naviguent. Format .coffre inchangé.

- Correctif de compilation Android : la recherche rapide classique appelait
  `unminimize`, absent de Tauri sur Android (erreur E0599 du job « Bêta
  Android (APK) »). L’appel est désormais exclu sur cette cible ; le
  comportement desktop est inchangé. Aucun changement de format.

- Contact d’urgence familial (S10) : dans Réglages → Accès d’urgence, deux
  préréglages guidés pour le coffre personnel de l’enfant — « Famille : un
  parent » (enveloppe immédiate existante vers le parent contact) et
  « Famille : deux parents » (Shamir seuil 2 sur exactement deux identités
  parentales distinctes requises). Correctifs d’audit : préréglages refusés
  quand le fichier ouvert ne contient aucun coffre personnel, empreintes
  Shamir dupliquées refusées avant enveloppement, identité JSON limitée aux
  trois champs publics exacts, et voie par payload collé ou saisi depuis
  l’appareil du parent (aucune caméra dans ce parcours d’urgence). Les identités du parent
  acceptent le JSON existant ou le payload QR S08, après confrontation de
  l’empreinte hors bande rappelée dans l’interface ; aucun nouveau mode
  d’enveloppe, textes honnêtes inchangés (accès immédiat dès que le contact
  possède le fichier et sa clé privée, aucun délai sans serveur). La
  section « Liens familiaux » rappelle que la configuration se fait sur
  l’appareil de l’enfant pour son coffre personnel et que le coffre
  familial n’a pas d’enveloppe propre en v1 (recours : l’administrateur
  épinglé). Format `.coffre` et paquet inchangés.



- Limites de pièces jointes relevées et ajout en streaming (C06) :
  25 Mo par fichier (au lieu de 5), 50 Mo par élément (au lieu de 25) et
  64 Mo par coffre (au lieu de 50) pour les pièces inline ; 10 pièces par
  élément inchangé. Les constantes restent définies une seule fois
  (src/lib/types.ts) et tous les messages de refus sont construits depuis
  elles — y compris les avertissements de l’import 1Password, qui hérite
  des mêmes seuils. Le plafond par coffre est fixé à 64 Mo de clair : les
  pièces inline sont sérialisées en base64 dans le .coffre (environ 4/3 du
  clair ; 64 Mo de clair font environ 85 Mo de caractères base64), relu
  entièrement à chaque ouverture, et le fichier sérialisé est plafonné
  à 100 Mo côté synchronisation — 100 Mo de clair produiraient environ
  133 Mo de base64, au-dessus de ce plafond. L’ajout d’un fichier se lit désormais par
  morceaux (File.stream() quand il est disponible, tranches bornées sinon)
  avec progression affichée et annulation propre : en cas d’annulation ou
  d’échec pendant la lecture, aucune pièce partielle n’est créée et
  l’historique est inchangé. Le refus au-dessus des limites se fait sur la
  taille annoncée du fichier, avant toute lecture. Format .coffre inchangé :
  les pièces existantes sont relues à l’identique, et le chemin blob natif
  du desktop (« Document volumineux ») n’est pas modifié. Limite assumée :
  le chiffrement reçoit toujours le tableau complet exigé par l’API du
  coffre, donc le pic mémoire reste dominé par le stockage inline.

- Alerte « code 2FA et mot de passe au même endroit » (P21) : nouvelle option
  désactivée par défaut (réglage local, absent = désactivé). Activée, la fiche
  d’une connexion portant à la fois un mot de passe et un secret TOTP affiche
  un bandeau explicite — aucun signalement quand l’option est éteinte, et le
  score de sécurité ne change pas. Le bandeau propose de déplacer le seul
  code 2FA vers un autre coffre du même fichier : confirmation nommant la
  source et la cible sans jamais afficher le secret, création dans la cible,
  retrait de la source réversible depuis son historique ; un échec avant la
  fin laisse le fichier inchangé (une seule persistance). Le remplissage du
  code 2FA par l’extension retrouve l’élément déplacé par domaine, quel que
  soit son coffre dans le fichier. Format `.coffre` inchangé.


- Analyse de sécurité découpée en tranches (U28) : mesurée d’abord sur
  10 000 éléments synthétiques réalistes (Apple M4, bun/JavaScriptCore,
  médiane de 15 exécutions à froid sur objets neufs, comme après un
  déverrouillage), l’analyse synchrone bloquait l’interface 610 ms
  (567–709 ms) — au-dessus du seuil de 50 ms de la fiche. Le calcul du
  score et les règles de sécurité ne changent pas : analyzeSecurity
  reste disponible en synchrone, et un pilote asynchrone partage le même
  cœur découpé en tranches d’environ 8 ms qui cèdent la main à
  l’interface. VaultApp utilise le pilote asynchrone : tant que
  l’analyse n’est pas terminée, aucun rapport n’est affiché (jamais de
  résultat intermédiaire pris pour un résultat final — pastilles, score
  et comptes simplement absents pendant quelques instants sur un coffre
  ordinaire), et le verrouillage annule l’analyse en cours sans livrer
  de résultat partiel. Identité stricte des rapports avant/après prouvée
  par test sur corpus ; aucun worker, les éléments restent sur le fil
  principal qui détient déjà le coffre déchiffré. Si l’analyse échoue pour
une raison autre qu’une annulation, le bilan de sécurité affiche un message
générique signalant l’échec au lieu de rester sur « en cours ».

- Import des secrets détectés par le scan CLI (X01) : `coffre scan --import
  --vault <fichier.coffre> <chemin>` (lecture seule livrée avec #176)
  propose chaque secret détecté sous sa forme masquée, demande une
  confirmation explicite (« oui », défaut non, lue sur stdin ; avec
  `--password-stdin`, le mot de passe précède la réponse), copie chaque
  fichier modifié en « <nom>.bak-coffre-scan » sans jamais écraser de
  copie, crée un élément par secret dans le premier coffre du fichier
  donné, puis remplace le secret par
  `coffre://*/<titre de l’élément>/password`, résolue ensuite par
  `coffre run --env-file`. Refus de confirmation, échec de copie ou de
  création d’élément : rien n’est écrit ni dans le coffre ni dans les
  fichiers, et aucune copie ne subsiste. Aucun secret complet n’est
  affiché ni journalisé, y compris dans les messages d’erreur. Format
  `.coffre` inchangé.


- Lire un mot de passe sans erreur (U25) : le bouton « Lire le mot de passe
  en grand » de la fiche (connexions et comptes bancaires) déplie chaque
  caractère une fois, en grand et numéroté, pour recopier sur un autre
  appareil. Les lettres restent en clair ; les chiffres sont soulignés
  avec un point en dessous et les symboles encadrés avec un marqueur —
  la classe se lit par la couleur et par un signe, jamais par la couleur
  seule. Fermeture par Échap, bascule ou bouton, masquage automatique
  après 30 s (délai par défaut d’effacement du presse-papiers, aucun
  réglage nouveau) et masquage immédiat au verrouillage du coffre. La
  copie presse-papiers copie toujours la valeur exacte inchangée ; les
  fragments du secret ne vivent dans le DOM que pendant l’ouverture du
  mode lecture. Aucun format modifié.

- Retrait familial guidé (S09) : dans Réglages → Sécurité → Liens
  familiaux, l’administrateur épinglé peut traiter un appareil perdu
  (révocation de l’ancienne identité, rotation systématique de la clé du
  coffre familial, puis ré-invitation de la nouvelle identité par QR code
  ou fichier `.coffre-invite`) ou retirer un membre (même révocation et
  rotation, sans ré-invitation). Les deux guidages affichent les cinq
  limites du retrait — l’ancien contenu déjà reçu reste lisible par le
  membre révoqué, la rotation ne protège que les écritures futures —
  avant une confirmation explicite, puis régénèrent le paquet complet
  pour les membres restants et retirent le lien familial. Aucun format
  ni protocole nouveau.

- Socle familial déclaratif (S06, tranche 1 ; option A de
  `docs/S16-PARTAGE-FAMILIAL.md`) : l’administrateur épinglé d’un coffre
  partagé peut déclarer un lien familial vers un membre (catégorie manuelle
  enfant / adolescent / adulte, sans date de naissance ni transition
  automatique), visible en badge « Famille · … » dans Réglages → Sécurité.
  Le lien vit dans les métadonnées chiffrées existantes du coffre
  (`familyLinks`), préservées à chaque réécriture ; il ne donne aucun
  droit — seul le rôle signé du paquet compte, et la déclaration exige la
  correspondance catégorie/rôle (un enfant ne peut être déclaré qu’en
  lecture seule). Un bundle complet peut porter ces liens chez le membre
  qui l’importe. Format `.coffre` toujours v4, paquet et bundle toujours v1.
  Reste, hors de cette tranche : rôles et promotion signée (S07),
  invitations QR/fichier (S08), guidage de révocation et d’appareil perdu
  (S09), contact d’urgence familial (S10).

- Rôles et promotion familiale (S07, tranche 2 de l’option A) : à la
  génération d’un paquet de partage, l’administrateur épinglé choisit le
  rôle des nouveaux membres (lecture seule par défaut, cohérent avec une
  catégorie enfant ; un membre déjà connu garde son rôle signé existant
  lors d’une régénération). Dans la section des liens familiaux,
  l’administrateur seul peut « Promouvoir en adolescent », « Rétrograder »
  ou « Déclarer adulte » : chaque geste émet un nouveau paquet complet
  signé, avec le rôle réémis selon le mapping catégorie/rôle de S06 et la
  catégorie mise à jour, que le membre importe pour adopter son nouveau
  rôle ; un paquet signé par un autre administrateur reste refusé
  (épinglage AUD-13). Le partage ponctuel d’un élément (.coffre-share) est
  refusé quand le coffre partagé est en lecture seule et reste autorisé en
  écriture (adolescent). Format .coffre toujours v4, paquet et bundle
  toujours v1. Reste : invitations QR/fichier (S08), guidage de révocation
  et d’appareil perdu (S09), contact d’urgence familial (S10).

- Invitations familiales par QR code et fichier (S08, tranche 3 de
  l’option A) : dans Réglages → Sécurité, l’appareil de l’enfant affiche
  un QR code de son identité publique (clés publiques et empreinte
  uniquement, aucun secret) ; le parent le scanne avec la caméra ou
  saisit/colle le payload, l’empreinte est recalculée depuis les clés
  publiques et doit concorder avant que le membre soit ajouté — un
  payload malformé, d’une version inconnue ou à l’empreinte incohérente
  est refusé, et l’interface rappelle que l’empreinte reste à confronter
  hors bande. Le parent peut aussi télécharger le paquet généré sous le
  nom « .coffre-invite » : c’est le paquet v1 (ou le bundle complet)
  existant renommé, importé par le même parseur, sans nouveau format ni
  appel réseau (le « lien » d’invitation est écarté). Format .coffre
  toujours v4, paquet et bundle toujours v1. Reste : guidage de
  révocation et d’appareil perdu (S09), contact d’urgence familial (S10).

- Découpage de « ItemDialog.tsx », bloc historique des versions (O12, quatrième
  tranche ; refactor mécanique, aucun changement visible) : l’état d’ouverture
  de l’historique et le branchement du dialogue passent dans
  « src/components/useItemHistory.ts » et
  « src/components/ItemHistoryDialog.tsx ». La liste des versions, la
  restauration via le VaultProvider et sa confirmation restent dans
  « src/components/HistoryDialog.tsx », inchangé (diff vide contre
  origin/main) : getItemVersions et restoreItemVersion gardent les
  mêmes paramètres et le même ordre. ItemDialog reste l’orchestrateur : le
  déclencheur « Historique » du menu « Plus d’actions » est inchangé (même
  DOM, même classe, même libellé), le dialogue reste rendu hors du panneau
  du menu (qui se ferme au clic extérieur), et l’application de la version
  restaurée au brouillon est inchangée. « ItemDialog.tsx » reste à 1634 lignes :
  les lignes déplacées y sont remplacées une pour une par les imports,
  l’appel du hook et celui du composant — seul l’endroit du code change. Avec
  la lecture (#228), l’édition (#229) et les pièces jointes (#233), les quatre
  blocs nommés par la fiche O12 sont extraits. Aucun format modifié.


- Site de documentation (O01) : les documents du dépôt (`README.md`,
  `CHANGELOG.md` et `docs/`) sont maintenant assemblés en un site HTML
  statique (`bun run docs:build`, voir `site/README.md`), sans JavaScript,
  sans police externe et sans nouvelle dépendance — le générateur
  n’utilise que la bibliothèque standard de Node et échoue si un lien
  interne ou une ancre de titre est mort. La page d’accueil organise les
  gestes « installer, migrer, synchroniser, récupérer, dépanner » de la
  fiche O01 en liens vers les sections existantes, sans texte dupliqué.
  Publication en attente de l’accord du mainteneur (GitHub Pages, workflow
  manuel `docs-pages.yml`). Correctif associé : le lien « § 5.2 » de
  `docs/SECURITY.md` pointait vers une ancre inexistante
  (`#52-sauvegarde-locale` → `#52-sauvegardes-locales`). Aucun format modifié.

- Découpage de « ItemDialog.tsx », bloc écriture des pièces jointes (O12, troisième PR ;
  refactor mécanique, aucun changement visible) : l’ajout borné (5 Mo par fichier,
  10 par élément, 25 Mo au total), la suppression confirmée (le blob n’est retiré
  qu’après l’écriture signée réussie), l’ajout de document volumineux chiffré,
  l’aperçu en mémoire et le téléchargement passent dans
  « src/components/useItemAttachments.ts » et « src/components/ItemAttachmentDialogs.tsx ».
  Mêmes DOM, mêmes classes, mêmes libellés : seul l’endroit du code change.
  « ItemDialog.tsx » passe de 1881 à 1634 lignes et reste l’orchestrateur (il fournit
  l’élément courant, le brouillon et les fonctions du VaultProvider ; « blobStore » et
  le VaultProvider sont appelés avec les mêmes paramètres et le même ordre).
  Reste pour O12 : l’historique, en tranche suivante nommée explicitement.
  Aucun format modifié.


- Parcours complet sans souris (U29) : un nouveau parcours e2e rejoue au
  clavier seul (Tab, flèches, Entrée, Échap, frappe — aucun clic) la création
  d’un coffre, l’ajout, la recherche, la copie, la modification, la
  suppression et le verrouillage/déverrouillage en français (le parcours
  anglais rejoué couvre la bascule de langue et le verrouillage), avec un
  anneau de focus vérifié aux étapes clés, ainsi que les
  premières étapes de l’assistant de migration. Deux pertes de focus sont
  corrigées : après l’enregistrement ou l’annulation d’une modification de
  fiche, le focus revient au bouton « Modifier » au lieu de tomber sur la
  page ; après la fermeture d’un dialogue ouvert depuis une entrée de menu
  disparue (suppression depuis « Plus d’actions »), il revient au champ de
  recherche signalé comme repli au lieu d’être perdu. Aucun format modifié.

- Ajout de la 2FA depuis une image de QR code (U24) : dans l’édition d’une
  connexion, choisir, coller ou déposer l’image du QR code affiché par le
  site remplit le champ TOTP, après une lecture entièrement locale (l’image
  n’est ni envoyée ni stockée, et le secret lu ne va que dans le champ de
  l’élément). L’émetteur et le compte lus sont affichés avant
  l’enregistrement, et seuls les liens `otpauth://` valides sont acceptés,
  avec des refus nommés (image trop grande, aucun QR lisible, contenu qui
  n’est pas un lien 2FA). Le décodeur (jsQR, Apache-2.0) est chargé à la
  demande depuis le formulaire : il ne pèse rien au démarrage. La caméra
  reste hors périmètre. Aucun format modifié.


- Mini-fenêtre d’accès rapide (U23, tranche 1) : le raccourci global de
  recherche (⌘⇧Espace / Ctrl+Shift+Espace) et l’entrée « Recherche rapide »
  de la barre de menus ouvrent par défaut une petite fenêtre créée à la
  demande, centrée sur l’écran du curseur, qui cherche et copie au clavier
  (Entrée = mot de passe ; Alt+I/P/T ou i/p/t hors saisie = identifiant,
  mot de passe, code 2FA) sans quitter l’application précédente. Après une
  copie, elle reste ouverte pour une seconde copie. Déverrouillage sur
  place par mot de passe maître ou biométrie déléguée à la fenêtre
  principale ; les deux fenêtres se verrouillent ensemble. La mini-fenêtre
  ne détient ni coffre ni secret (capacité Tauri minimale vérifiée,
  protection des captures quand le système le permet) et l’ancien
  comportement reste disponible dans les réglages. Durcissement tranche 2
  inclus (handshake de première ouverture, Alt macOS par event.code,
  exemption du verrouillage au blur de la fenêtre principale, purge avant
  masquage, réponses datées, parcours e2e headless). Reste la recette du
  mainteneur en Tauri réel, dont le critère « copier en moins de
  3 secondes ». Aucun format modifié.

- Passkey et méthode habituelle d’abord (A18, tranche 1) : la méthode de
  connexion se note dans un champ personnalisé conventionnel (« Je me
  connecte avec », libellés fermés normalisés, champ unique créé ou mis
  à jour par une rangée dédiée dans l’édition, types secrets ignorés), sans
  changement de format. Les résumés de l’extension signalent en lecture seule
  une passkey associée — lien explicite ou même domaine et même identifiant
  en priorité douce après les favoris (hors recherche texte), domaine commun
  seul en badge neutre — affichés dans le menu, la popup et les détails
  (« Passkey d’abord », méthode, « sans identifiant » explicite) ainsi que
  dans la fiche de l’application (badge passkey, signalement non bloquant
  « Identifiant absent » / « Site absent »). Aucun bouton direct WebAuthn :
  le site garde l’initiative, les preuves P16 et les confirmations sont
  inchangées, et aucun lien n’est créé automatiquement. Android reste hors
  de cette tranche.

- Découpage de « ItemDialog.tsx », bloc lecture (O12, première PR ; refactor mécanique,
  aucun changement visible) : l’affichage d’un élément en lecture — « ItemDetails »,
  ses lignes de détail, les secrets masqués/dépliés, les alertes et faits de
  sécurité de la fiche et les dates d’expiration — passe dans
  « src/components/ItemDetails.tsx » ; la section des pièces jointes, partagée entre la
  lecture et l’édition, passe telle quelle dans
  « src/components/ItemAttachmentsSection.tsx » (ses fonctions d’ajout, de
  téléchargement, d’aperçu et de suppression restent orchestrées par
  « ItemDialog »). Même DOM, mêmes classes, mêmes libellés : seul l’endroit du
  code change. « ItemDialog.tsx » passe de 5 000 à 3 483 lignes et reste
  l’orchestrateur (état, sauvegarde, édition inchangés). Reste pour O12 :
  édition, écriture des pièces jointes et historique, en PR suivantes.

- Découpage de « ItemDialog.tsx », bloc édition (O12, deuxième PR ; refactor mécanique,
  aucun changement visible) : le formulaire d’édition — les champs de chaque type
  d’élément, la rangée « Je me connecte avec » (A18), les champs personnalisés éditables
  et leurs lignes de secret, les notes, les éléments associés et les boutons
  enregistrer/annuler — passe dans « src/components/ItemEditForm.tsx » et
  « src/components/ItemEditActions.tsx ». Même DOM, mêmes classes, mêmes libellés :
  seul l’endroit du code change. « ItemDialog.tsx » passe de 3 519 à 1 843 lignes et
  reste l’orchestrateur (état du brouillon, sauvegarde, écriture des pièces jointes et
  historique inchangés dans leurs responsabilités ; les fonctions d’écriture des pièces
  jointes restent dans « ItemDialog », seul leur rendu dans le formulaire est déplacé).
  Reste pour O12 : l’historique et l’écriture des pièces jointes, en tranche suivante
  nommée explicitement.

- Fuzzing des parseurs étendu aux fichiers valides (P14) : le harnais de
  robustesse part désormais de fichiers KDBX, CXF, .1pux et XML KeePass
  valides, puis les abîme (flips, troncatures, tailles déclarées
  mensongères, champs remplacés, supprimés ou dupliqués) avec un corpus
  seedé borné en taille et en durée. Oracle : réussite éventuelle, sinon
  erreur typée seule (KdbxError/ImportError). Deux crashs prouvés par la
  sonde sont corrigés avec tests de régression permanents : un CXF aux
  collections profondément imbriquées (RangeError) et un en-tête KDBX
  VariantDictionary désaligné (RangeError). Aucun format modifié.
  Correctifs d’audit sur la même PR : paramètres Argon2 KDBX non
  numériques ou non entiers refusés en KdbxError avant dérivation (les
  comparaisons sur NaN laissaient argon2 lever une erreur non typée) ;
  extraction .1pux de export.data en streaming sur les octets réellement
  produits (les tailles déclarées des en-têtes ne bornent plus) ;
  fichier de clé XML enveloppé en KdbxError ; plafond d’entrée CXF
  (100 Mio, avant JSON.parse). Tests de régression permanents par cas.

- Synchronisation WebDAV des pièces jointes (S01, phase 2 — tranche 1) :
  les pièces jointes stockées en blobs chiffrés séparés suivent désormais
  la synchronisation WebDAV, comme avec un dossier partagé. Les blobs sont
  téléversés dans `Coffre/<id>/blobs/` du serveur (octets déjà chiffrés,
  jamais supprimés ni réécrits lorsqu’ils y sont déjà) en deux passages :
  avant le snapshot local et, sur les identifiants de l’état fusionné,
  avant l’écriture du manifeste fusionné — en nominal, le manifeste ne
  référence alors que des pièces déjà présentes côté serveur. Si un
  téléversement échoue, le manifeste est publié avec un avertissement et
  les blobs sont réessayés au passage suivant (fenêtre de disponibilité
  temporaire, jamais de suppression) ; une coupure entre les blobs et le
  manifeste se termine de même au passage suivant, sans perte définitive. Un coffre synchronisé avant cette phase
  peut référencer des pièces jointes absentes du serveur : la
  synchronisation le signale au lieu d’échouer. Format `.coffre` et
  protocole de manifestes inchangés. Reste pour S01 : conflit avancé,
  disque plein et ancien appareil (plusieurs PR prévues).

- Synchronisation WebDAV des pièces jointes (S01, phase 2 — tranche 2,
  clôture de S01) : conflit avancé, disque plein et ancien appareil
  éprouvés sur vrai serveur WebDAV local. Deux appareils partis de la
  même base convergent par union des blobs — y compris ceux référencés
  uniquement par une version perdante archivée d’un conflit — sans perte
  ni suppression, manifeste toujours protégé par ETag (412 inchangé).
  Disque plein simulé (lecture seule/quota côté serveur, dossier local
  impossible) : échecs nommés par blob, coffre local intact, convergence
  complète au passage suivant après libération d’espace. Un appareil
  simulé sans support des blobs au niveau transport (re-PUT verbatim du
  manifeste lu, pas un binaire historique réel) ne dégrade que les
  pièces en avertissements et ne touche à aucun blob ; un appareil à
  jour les récupère ensuite intacts. Correctif d’audit : listing
  PROPFIND en échec et versions archivées illisibles signalés nommément,
  divergence d’un même blobId détectée à l’ouverture, preuve de
  composition par VaultProvider. Format `.coffre` et protocole de
  synchronisation inchangés. Coupure entre requêtes : tranche 1 (#221).

- Revue d’attaque interne P18 (13 décembre 2026,
  docs/AUDIT-P18-2026-12-13.md) : les cinq surfaces du périmètre d’audit
  (pont natif, extension, synchronisation, partage, imports) ont été
  passées en revue et les correctifs des audits internes 0.8.0/0.12.0
  retestés. Aucun constat grave. Un écart mineur corrigé : une date
  d’expiration illisible dans un fichier de partage hors ligne est
  désormais refusée au lieu d’être ignorée (test de non-régression).


- Assistant de migration (U01) : « Réglages → Sauvegarde et import » ouvre
  sur un assistant en sept étapes — choisir son ancien gestionnaire (les
  16 sources connues, plus « Je ne sais pas / autre CSV »), voir comment
  exporter (instructions courtes par gestionnaire, bloc « préférer
  l’export protégé » pour Bitwarden), choisir le fichier et le coffre de
  destination, aperçu détaillé sans mot de passe (titres, identifiants,
  types, noms et tailles des pièces jointes), doublons choisis élément
  par élément (« Ignorer » par défaut, « Importer une copie » suffixée,
  jamais de remplacement), confirmation explicite par case avant toute
  écriture, rapport regroupé par raison (doublons et pièces jointes
  nommés élément par élément ; avertissements généraux du fichier
  listés tels quels avec leur raison), puis rappel de supprimer le
  fichier exporté —
  fermable, mais réaffiché à l’accueil tant qu’il n’est pas acquitté
  (état local seul). Le fichier lu et le mot de passe d’export ne sont
  jamais conservés ; l’abandon après lecture demande une courte
  confirmation et ne change rien au coffre. La carte « Premiers pas »
  arrive directement sur cet assistant. Les parseurs existants (Bitwarden
  protégé, .1pux et ses pièces jointes) sont réutilisés tels quels.
  Format .coffre inchangé.

- Liste fluide avec 10 000 éléments (U27) : la liste des éléments
  n’affiche plus que les lignes visibles (fenêtrage manuel, sans
  dépendance) au lieu d’ajouter 200 lignes à chaque défilement sans
  jamais les retirer. Après un défilement complet sur 10 000 éléments,
  moins de 100 lignes existent dans la page (contre 10 000 avant). Les
  en-têtes de date restent à leur place, la sélection multiple (« Tout
  sélectionner » vaut pour la liste filtrée complète), les flèches,
  Début/Fin et la restauration de la position au retour sur la liste
  sont conservés ; le bouton « Afficher les 200 éléments suivants »
  disparaît, le défilement suffit. Après un défilement à la molette ou
  au tactile au-delà de la fenêtre, le focus clavier est reposé sur la
  ligne rendue la plus proche au lieu d’être perdu, et la taille de la
  liste filtrée complète est exposée au lecteur d’écran (position de
  chaque ligne rendue dans l’ensemble). Format `.coffre` inchangé,
  aucune dépendance ajoutée.

- Extension (A16) : le menu de champ est utilisable entièrement au clavier.
  Flèche bas depuis le champ (seule touche interceptée quand le menu est
  fermé, sans modification, hors composition IME et répétition de touche)
  pour y entrer, flèches haut/bas et Home/End pour choisir (sélection
  annoncée aux lecteurs d’écran, même motif listbox que le popup), Entrée
  sur l’option pour remplir par le même chemin que le clic (sur un bouton
  ou un lien de l’option, le comportement natif prime) — preuve
  de visibilité P16 et confirmation des cartes/identités inchangées —,
  Échap pour refermer et rendre le focus au champ. Dans le panneau, une
  composition IME n’est jamais interceptée et une Entrée maintenue
  (répétition automatique) ne remplit jamais : seul un appui distinct
  franchit la confirmation des cartes/identités. Aucune nouvelle
  permission, format inchangé.


- Accueil et barre latérale allégés (U19) : sur un coffre rempli, l’accueil
  montre dans l’ordre la recherche de la barre supérieure (la frappe bascule
  vers la liste filtrée, état partagé et raccourci de recherche conservés),
  les comptes récents, puis « Actions de sécurité » — les trois premières
  catégories non vides des points d’attention, lien « Voir le bilan de
  sécurité » conservé, bloc masqué si aucune catégorie n’est non vide, score
  inchangé — puis seulement les actions en attente (conflits de
  synchronisation, sauvegarde planifiée, codes de secours à renouveler,
  synchronisation en attente ; la carte Stockage ne paraît alors seulement).
  Le héros, les statistiques par type, la carte « Premiers pas » réduite et
  le second bouton « Nouvel élément » disparaissent de l’accueil rempli ; le
  bouton conservé est celui de la barre supérieure en bureau et l’onglet
  central « + » sur mobile. Le coffre vide garde le comportement U18
  (premiers pas complets). Dans la barre latérale, les types sans élément
  sont regroupés sous « Autres types », repliés par défaut (préférence locale
  à l’appareil) ; un type sort du groupe dès son premier élément, le type
  affiché reste visible même vide sans modifier la préférence, la palette
  ⌘K liste chaque type et le rail 64 px garde la bascule en icône seule.
  Compteurs à zéro masqués. Format .coffre et calcul du score inchangés.


- Import Bitwarden chiffré (E06) : l’export JSON Bitwarden protégé par un
  mot de passe dédié est lu directement dans « Importer depuis un autre
  gestionnaire ». Le mot de passe est demandé à ce moment-là, distinct du
  mot de passe maître du coffre, et le déchiffrement (PBKDF2-SHA256 ou
  Argon2id selon le fichier, clés étirées par HKDF-Expand, AES-256-CBC +
  HMAC-SHA-256) a lieu en mémoire seulement : aucun réseau, aucune donnée
  journalisée. Les paramètres de dérivation lus dans le fichier sont
  bornés avant tout calcul coûteux (itérations, mémoire, parallélisme,
  sel et longueurs) : un fichier piégé ne déclenche pas de dérivation
  géante, et un mauvais mot de passe ou un contenu modifié (MAC) est
  refusé. L’export chiffré lié au compte Bitwarden (clé du compte ou
  d’une organisation) ne peut pas être lu : l’interface le dit
  clairement et invite à exporter le JSON protégé par un mot de passe
  dédié. Format `.coffre` inchangé.



- Pièces jointes 1Password (E05) : les exports `.1pux` importent aussi leurs
  fichiers (entrées `files/<documentId>__…`, référencées par
  `documentAttributes` ou par un champ fichier de section) dans les pièces
  jointes de l’élément correspondant, chiffrées comme les autres. Bornes
  alignées sur le modèle du coffre (5 Mo par pièce jointe, 10 par élément,
  25 Mo par élément, 50 Mo au total importé), extraction alimentée par
  segments de 8 Kio et arrêtée dès le plafond franchi (en-tête mensonger
  compris), total du parseur compté par pièce poussée même si un document
  est partagé entre éléments, entrées en traversée, noms de fichier en
  traversée et références non sûres refusés, taille annoncée vérifiée. Une
  pièce jointe absente, corrompue ou trop grosse est refusée nommément dans
  le rapport d’import, sans bloquer le
  reste. Format `.coffre` inchangé.

- Démarrage plus léger (U26) : le fichier principal du build perd 56 % de
  son poids brut (839 183 → 367 326 o ; gzip 265 743 → 102 976 o). Les
  catalogues anglais et l’écran du coffre déverrouillé sont chargés à la
  demande depuis des chunks précachés par le service worker : le premier
  lancement en anglais charge son catalogue avant le premier rendu (aucun
  flash en français), un changement de langue garde l’ancienne langue
  affichée jusqu’à ce que la nouvelle soit prête, et le tout fonctionne
  hors ligne ; si le chunk du coffre échoue à se charger, un écran de repli propose de recharger la page sans toucher aux données. Les budgets de poids O11 sont abaissés d’autant (mesures
  dans `docs/QA-FINAL.md` §8). Format `.coffre` inchangé.

- Premier lancement en trois étapes (U18) : sur un coffre vide, l’accueil
  affiche la carte « Premiers pas » à la place des statistiques — anneau,
  grille et zéros masqués, hero en une colonne — avec « Importer vos mots
  de passe » (plus « Ajouter à la main »), « Installer l’extension » et
  « Prévoir la récupération ». Chaque étape se coche d’après l’état réel
  (éléments présents, clé d’appairage de l’extension, sauvegarde réussie ou
  phrase de récupération), jamais après un simple clic ; « Importer »
  ouvre directement « Sauvegarde et import », la récupération ouvre
  « Sécurité » et l’extension rouvre son assistant. Après le premier
  élément, les statistiques réapparaissent et les étapes restent visibles
  en format réduit entre hero et statistiques ; la carte est masquable et
  retrouvable dans Réglages > Général, préférence locale sans aucune
  donnée d’usage. Sur le web et Android, l’étape extension est masquée.
  Calcul du score et format inchangés.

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
