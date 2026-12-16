# P17 — Étude : prudence quand le navigateur est piloté

> **Nature :** étude documentaire uniquement, livrée par la PR P17. Aucun
> code de production ne change, aucun navigateur n’a été piloté pour cette
> étude, aucun outil d’automation n’a été exécuté. Chaque capacité de
> détection affirmée ci-dessous est rattachée à une API ou à un comportement
> navigateur nommé ; dès qu’un point dépend d’une version d’outil ou d’une
> course d’exécution non testée ici, il est écrit **non vérifié** plutôt
> qu’affirmé.
>
> **Verdict en une phrase : No-go.** Ne pas construire le mécanisme
> « accord dans l’application avant remplissage si pilotage détecté » sur
> les signaux disponibles à une extension aujourd’hui : le seul signal
> nominalement dédié (`navigator.webdriver`) est absent ou masquable dans
> les modes de pilotage qui comptent, et tous les autres attestent au mieux
> un canal d’entrée, jamais un humain. Les conditions exactes qui
> permettraient de rouvrir la question sont au §5.

Suivi : ligne P17 « Prudence quand le navigateur est piloté » de
[TACHES.md](TACHES.md) (§4) et fiche P17 (§5), qui accordait « étude courte
d’abord, abandonner si les signaux ne valent rien ». Cette étude est la
livraison de ce premier pas ; elle ne clôt pas la tâche (voir §5.3).

---

## 1. Question, menace et périmètre

### 1.1 La question

Un agent IA ou un script peut cliquer à la place de l’utilisateur. Si le
coffre est déverrouillé, un remplissage déclenché par ce pilote ferait
entrer le mot de passe du compte de l’utilisateur dans un formulaire,
comme si l’utilisateur venait de le demander. P17 demande si l’extension
peut détecter ce pilotage avec les signaux réellement accessibles à une
extension Manifest V3 et à ses content scripts, et, seulement si un
signal tient, exiger un accord dans l’application Coffre avant de libérer
un secret.

### 1.2 Trois profils de pilote, trois portées différentes

Le mot « piloté » recouvre des situations que l’extension ne peut pas
traiter de la même façon. Les confondre fausse toute l’étude.

- **Profil A — script dans la page.** Un script ordinaire de la page (ou
  injecté dans le monde `MAIN`) appelle `dispatchEvent`, fixe des valeurs
  de champs, ou clique par DOM. Il n’a aucun accès au canal d’entrée du
  navigateur.
- **Profil B — automation du navigateur.** Un outil (Playwright, Puppeteer,
  Selenium, un agent branché au navigateur de l’utilisateur, une extension
  d’agent) conduit le navigateur par le protocole WebDriver ou le Chrome
  DevTools Protocol (CDP), ou pilote les pages d’extension elles-mêmes.
  C’est le profil visé par la fiche et par le constat de la roadmap
  (« 1Password bloque son coffre quand un agent IA pilote le navigateur »,
  voir [ROADMAP.md](ROADMAP.md) §3.3 ; le mécanisme précis de ce produit
  tiers n’a pas été étudié ici : **non vérifié**).
- **Profil C — contrôle de la machine.** Le pilote agit au niveau du
  système (accessibilité OS, bureau à distance, injection d’événements OS).
  Il peut alors aussi conduire la fenêtre de l’application Coffre elle-même.
  Aucun signal d’extension ne le distingue, et un « accord dans
  l’application » serait cliquable par le même pilote. Ce profil est **hors
  périmètre** de P17 : la seule frontière qui y tienne est l’état de
  verrouillage du coffre, déjà traité ailleurs.

### 1.3 Ce que Coffre fait déjà au moment du remplissage

Pour situer l’étude, l’état actuel vérifié dans le code et
[SECURITY.md](SECURITY.md) :

- le remplissage exige une action explicite de l’utilisateur dans la
  surface d’extension (menu de champ, popup, panneau latéral, raccourci) ;
  le menu lui-même est protégé du détournement de clic depuis P16
  (visibilité réelle, stabilité, délai avant premier clic) ;
- avant de libérer un secret, le service worker revérifie l’exclusion de
  remplissage du site (`neverFillSites`) et l’application revérifie la
  correspondance de domaine (`loginAllowsHost`, `src/lib/extensionProtocol.ts`) ;
- les passkeys passent par une fenêtre de confirmation d’extension qui
  affiche domaine et compte avant toute signature (§3.2).

Le mécanisme étudié serait donc un garde supplémentaire, déclenché par un
signal de pilotage, **avant** cette libération. Toute la question est de
savoir si un signal assez fort existe pour déclencher ce garde sans
punir les usages légitimes.

---

## 2. Inventaire honnête des signaux

Lecture des colonnes : **détectable ici** = une extension MV3 Coffre peut,
avec ses permissions actuelles (`extension/public/manifest.json` : ni
`debugger`, ni `management`), observer ce signal depuis un content script
(monde isolé, ou monde `MAIN` quand c’est précisé) ou depuis le service
worker. **Contournement** = comment le profil B l’efface. **Faux positifs**
= usages légitimes qui produisent le même signal.

Point de méthode sur les mondes : un content script MV3 par défaut vit dans
un **monde isolé** — son JavaScript ne voit ni les globaux du monde `MAIN`
de la page, ni ceux d’un autre monde isolé. Coffre sait déjà injecter un
script en monde `MAIN` à `document_start` pour WebAuthn
(`webauthn-main.ts`, voir [SECURITY.md](SECURITY.md)), mais ce script
partage alors son environnement JavaScript avec la page : tout ce qu’il lit
peut être observé ou modifié par la page, et l’ordre entre cette injection
et un script posé par CDP (`Page.addScriptToEvaluateOnNewDocument`) avant
la création du document est **non vérifié** ici.

### 2.1 `navigator.webdriver`

- **Source nommée :** la spécification WebDriver du W3C expose la propriété
  `navigator.webdriver`, vraie quand le navigateur est sous contrôle
  d’automation, fausse sinon. Chrome la positionne notamment quand il est
  lancé avec le drapeau `--enable-automation`.
- **Détectable ici :** partiellement. Depuis le monde isolé, la visibilité
  exacte de cette propriété pour un content script n’a **pas été vérifiée**
  ici ; la lecture fiable supposerait un script en monde `MAIN` à
  `document_start` qui capture la valeur et la remonte au content script.
  Le canal par défaut des content scripts de Coffre est le monde isolé,
  où un script de page en monde `MAIN` ne peut pas réécrire le getter vu
  par le content script ; cette visibilité reste néanmoins **non
  vérifiée** ici (§6), et le signal demeure absent en mode attachement.
- **Contournement :** c’est le signal le plus fragile du lot, pour trois
  raisons indépendantes. (1) Un pilote qui **s’attache** à un navigateur déjà
  lancé (profil réel de l’utilisateur, extension Coffre déjà installée —
  le cas de menace central) ne lance pas le navigateur sous drapeau
  d’automation ; la valeur dans ce mode dépend de l’outil et de la version
  (**non vérifié** pour chaque outil : Puppeteer `connect`, Playwright
  `connectOverCDP`, attachement CDP simple). (2) Là où la valeur est vraie,
  elle est une simple propriété JavaScript du monde `MAIN` : un script
  posé avant les autres peut redéfinir le getter de
  `Navigator.prototype.webdriver` ; l’ordre de course avec l’injection
  `document_start` de Coffre est **non vérifié**. (3) Les bibliothèques
  dites « stealth » des écosystèmes Puppeteer/Playwright corrigent
  précisément cette propriété ; leurs noms et leur comportement exact par
  version n’ont pas été vérifiés ici, mais le principe (propriété JS
  modifiable dans le monde partagé) ne dépend d’aucune version.
- **Faux positifs :** un utilisateur qui lance légitimement ses propres
  tests Selenium/WebDriver dans le même navigateur que son coffre
  déverrouillé verrait chaque remplissage bloqué ou soumis à accord. Les
  technologies d’assistance ne modifient pas cette propriété à elles
  seules (**non vérifié** navigateur par navigateur).
- **Verdict partiel :** détectable parfois, **contournable par conception**
  dans le mode d’attachement qui compte. Ne peut pas porter un mécanisme de
  sécurité à lui seul.

### 2.2 Traces CDP et d’automation, côté page et côté extension

- **Côté page :** il n’existe aucune API de page — ni `navigator`, ni
  `window`, ni Performance API — qui énumère les clients CDP attachés ou le
  port de débogage distant. Le CDP est un canal hors processus entre le
  navigateur et l’outil de pilotage ; la page ne peut pas l’observer
  directement. Les « traces » invoquées par les détecteurs anti-bots sont
  des effets secondaires indirects, pas des lectures d’état :
  - les variables globales historiquement injectées par d’anciens pilotes
    dans le monde `MAIN` (famille `cdc_…` de l’ancien chromedriver) :
    noms exacts et présence dans les versions actuelles **non vérifiés** ;
  - les formats d’erreur et de console : forcer une erreur dont la pile
    mentionnerait le contexte d’évaluation, ou piéger les getters
    d’objets journalisés (`console.log`) et les traces de pile
    (`Error.prepareStackTrace`, propriété non standard propre à Chrome).
    Ces astuces dépendent du comportement de la console DevTools ouverte
    ou absente ; leur fiabilité pour un content script est **non vérifiée**
    et elles ne prouvent au mieux qu’une inspection, pas un pilotage.
- **Côté extension :** les API MV3 ne donnent aucun accès à cet état. Coffre
  n’a pas la permission `debugger` (qui sert à attacher le CDP soi-même,
  pas à détecter les autres clients) et ne la demande pas ; `chrome.tabs`,
  `chrome.windows` ou `chrome.automation` décrivent les onglets et
  l’arbre d’accessibilité, jamais l’existence d’un client CDP tiers.
  Énumérer d’autres extensions installées supposerait la permission
  `management`, intrusive, absente du manifeste actuel ; sa disponibilité
  et sa sémantique par navigateur sont **non vérifiées** ici, et elle ne
  nommerait de toute façon que des extensions, pas un pilote externe.
- **Contournement :** par construction pour l’essentiel : ne laisser aucun
  artefact dans le monde `MAIN`, attacher plutôt que lancer, utiliser un
  profil réel. Un pilote qui connaît la liste des artefacts recherchés les
  efface avant que la page ne les lise.
- **Faux positifs :** les outils de développement ouverts par
  l’utilisateur lui-même (DevTools), les autres extensions (gestionnaire
  de mots de passe concurrent, bloqueur, outil d’accessibilité) qui
  injectent leurs propres globaux ou modifient la console.
- **Verdict partiel :** **non détectable** de façon fiable ni côté page ni
  côté extension. Les artefacts résiduels sont une liste d’empreintes de
  versions, vouée à l’obsolescence, pas un signal de sécurité.

### 2.3 Artefacts d’injection Playwright, Puppeteer et Selenium

- **Source nommée :** ces outils exécutent du JavaScript dans la page ou
  dans des contextes d’évaluation séparés. Playwright et Puppeteer passent
  par CDP (`Runtime.evaluate`) et, pour leurs sondes internes, par des
  mondes isolés propres à l’outil ; Selenium (WebDriver classique) exécute
  ses scripts dans le contexte de la page.
- **Détectable ici :** seulement ce qui fuit dans le monde `MAIN`. Un
  content script Coffre en monde isolé ne voit **par principe** ni le
  monde isolé de Playwright/Puppeteer, ni leurs fonctions d’évaluation ;
  les noms exacts des propriétés qu’un binding CDP (`Runtime.addBinding`)
  laisserait dans `window` dépendent de la version de chaque outil et sont
  **non vérifiés** ici. Pour Selenium, d’éventuels globaux résiduels dans
  le monde `MAIN` dépendent là aussi de la version (**non vérifié**).
- **Contournement :** supprimer ou renommer la propriété avant lecture,
  évaluer dans un monde isolé, ou ne rien laisser de persistant — c’est le
  comportement par défaut d’un outil qui évalue sans installer de global.
- **Faux positifs :** toute bibliothèque ou extension légitime qui pose un
  global au nom proche ; les pages de test que l’utilisateur pilote
  lui-même avec ces outils.
- **Verdict partiel :** empreintes fragiles et version-dépendantes,
  invisibles dès que l’évaluation reste hors monde `MAIN`. **Non retenu.**

### 2.4 Activation utilisateur et gestes « réels »

C’est la famille la plus souvent présentée comme « preuve d’humain ». Il
faut la décomposer, car ses membres ne prouvent pas la même chose.

- **`Event.isTrusted`** (**source nommée :** l’interface `Event` du DOM —
  un événement est « trusted » quand le navigateur le produit, « untrusted »
  quand un script l’émet via `dispatchEvent`).
  - Contre le **profil A**, ce signal est réel : un `click()` ou un
    `dispatchEvent(new MouseEvent(...))` de page est non fiable au sens
    `isTrusted === false`, et Coffre peut légitimement l’ignorer.
  - Contre le **profil B**, il ne vaut rien : un événement émis par
    `Input.dispatchMouseEvent` / `Input.dispatchKeyEvent` du CDP, ou par
    les Actions WebDriver, est produit par le navigateur lui-même ; il est
    donc vu `isTrusted === true` par la page. Le test croisé par outil et
    par version n’a pas été mené ici (**non vérifié** dans le détail), mais
    le fondement est la définition même de `isTrusted` : elle distingue
    « produit par le navigateur » de « produit par un script de page », et
    non « produit par un humain » de « produit par un pilote ». Un pilote
    au niveau OS (profil C) passe évidemment le même test.
  - Faux positifs inversés : les technologies d’assistance qui synthétisent
    des clics au niveau OS ou navigateur (contrôle vocal, contrôle par
    commutateur, pilotage oculaire) produisent elles aussi des événements
    `isTrusted === true` — à juste titre, ce **sont** les gestes de
    l’utilisateur. Aucun seuil sur ce booléen ne sépare un commutateur
    d’un agent.
- **`navigator.userActivation`** (**source nommée :** l’API User Activation
  — `isActive` pour l’activation transitoire, `hasBeenActive` pour
  l’activation collante dans le document). Elle répond à « y a-t-il eu un
  geste déclencheur (clic, touche) dans ce document ? », pas à « qui a
  produit ce geste ? ». Un clic CDP d’un outil d’automation est précisément
  conçu pour déclencher les comportements liés à l’activation (ex. ouvrir
  un popup) ; sa prise en compte exacte par chaque outil est **non
  vérifiée** ici, mais rien dans l’API n’expose la source physique du
  geste. L’activation collante survit en outre à toute la session de page :
  un vrai clic de l’utilisateur « blanchit » ensuite tous les clics du
  pilote dans le même document.
- **Caractéristiques du geste** (`PointerEvent` : `movementX/Y`, pression,
  tangente ; trajets de souris, délais entre événements, entropie du
  déplacement). Un content script peut les enregistrer.
  - Contournement : le profil B déplace la souris par CDP avec des étapes
    intermédiaires (les API d’automation prévoient le déplacement par
    pas), frappe au clavier caractère par caractère, ou ne déplace rien du
    tout et agit au clavier seul. Rejouer une allure humaine statistique
    est un problème résolu depuis longtemps par les outils « stealth » ;
    leur qualité exacte est **non vérifiée** ici, mais l’extension ne
    dispose, elle, d’aucun modèle de référence vérifié.
  - Faux positifs massifs : clavier seul (aucun pointeur, accès légitime et
    recommandé), lecteur d’écran en mode parcours (le focus se déplace
    sans aucun geste physique), contrôle vocal et commutateurs (gestes
    synthétisés par le système, réguliers et « non humains » au sens
    statistique), bureau à distance, pavés tactiles et écrans tactiles.
    Tout détecteur d’« allure non humaine » punirait d’abord les
    utilisateurs assistés.
- **Verdict partiel :** `isTrusted` et `userActivation` attestent le
  **canal** d’entrée, jamais la présence d’un humain derrière ce canal.
  Utiles contre un script de page naïf (profil A, déjà hors de portée des
  surfaces d’extension isolées), **sans valeur** contre le profil B visé
  par P17. Les heuristiques de geste sont des paris statistiques avec des
  faux positifs d’accessibilité rédhibitoires pour un produit grand public.

### 2.5 Focus et visibilité

- **Sources nommées :** Page Visibility API (`document.visibilityState`,
  `document.hasFocus()`), événements `focus`/`blur`/`visibilitychange` ;
  côté extension, `chrome.windows.onFocusChanged` et `chrome.tabs`
  décrivent la fenêtre et l’onglet actifs.
- **Détectable ici :** oui, ces états sont lisibles — mais ils décrivent
  la fenêtre, pas son pilote. Une page pilotée par Playwright ou Puppeteer
  est, dans leurs configurations usuelles (**non vérifié** par version
  ici), visible et focussée (le mode headless moderne
  rend la page comme une page réelle ; le comportement exact du flag
  `--headless` selon les versions de Chrome est **non vérifié** ici).
- **Contournement :** trivial. Mettre la fenêtre au premier plan
  (`Page.bringToFront` du CDP, émulation du focus par
  `Emulation.setFocusEmulationEnabled`), ou simplement piloter le
  navigateur réel de l’utilisateur, déjà au premier plan.
- **Faux positifs :** travail multi-fenêtres, second écran, lecteur
  d’écran qui déplace le focus hors pointeur, enregistrement ou partage
  d’écran, fenêtre réduite légitime qu’un raccourci clavier rouvre.
  Exiger « fenêtre visible et focussée » ne ferait au mieux que gêner ces
  usages, sans arrêter un pilote.
- **Verdict partiel :** détectable, **sans valeur discriminante** contre le
  profil B.

### 2.6 Temps, réactivité et empreinte d’exécution

- **Sources nommées :** `requestAnimationFrame` (cadence de rendu),
  `performance.now()` (horloge de la page, résolution réduite par les
  mitigations spectrales actuelles), refus ou retard des minuteurs en
  arrière-plan (Page Lifecycle), et l’empreinte matérielle lisible en JS :
  `WEBGL_debug_renderer_info` (chaîne du moteur de rendu WebGL),
  `navigator.hardwareConcurrency`, dimensions d’écran, polices
  disponibles, `navigator.plugins`.
- **Détectable ici :** oui pour la lecture ; non pour l’interprétation.
  Historiquement, un rendu logiciel (type SwiftShader/llvmpipe), un écran
  standard de machine de test et l’absence d’entrées pointeur ont servi
  d’indices de « headless ». L’association exacte de chacun de ces indices
  aux versions actuelles de Chrome headless (qui partage le chemin de
  rendu de la version normale) est **non vérifiée** ici, et un pilote en
  mode fenêtré sur la machine de l’utilisateur présente l’empreinte de
  cette machine, par construction.
- **Contournement :** piloter un navigateur fenêtré réel (cas central du
  profil B), émuler écran/fuseau horaire/langue par CDP
  (`Emulation.setDeviceMetricsOverride` et consorts), ou laisser les
  bibliothèques « stealth » corriger les propriétés les plus connues.
- **Faux positifs :** machines virtuelles et environnements de bureau à
  distance (rendu logiciel légitime), navigateurs durcis contre
  l’empreinte (résistances explicites type Firefox `resistFingerprinting`),
  matériel modeste, distributions Linux sans polices courantes.
- **Verdict partiel :** famille d’indices probabilistes d’**empreinte de
  machine**, pas de pilotage. Les transformer en refus ou en accord
  systématique créerait une surface de faux positifs permanente, et
  collecter ces signaux par site reviendrait à constituer une empreinte
  d’usage — contraire à la règle du dépôt (« tout ce qui révèle des
  usages va dans le contenu chiffré », [TACHES.md](TACHES.md) §3).

### 2.7 Signaux indisponibles par conception

Pour clore l’inventaire, ce qu’**aucune** extension MV3 ne peut pas savoir,
indépendamment du soin apporté :

- qu’un client CDP est attaché au navigateur, ou que le navigateur a été
  lancé par un outil (aucune API MV3 ne le expose ; voir §2.2) ;
- qui a produit un événement du canal d’entrée : doigt humain, CDP,
  WebDriver, injection OS — le navigateur ne transmet pas la source, et
  `isTrusted` ne la distingue pas (§2.4) ;
- qu’une extension d’agent est en train de conduire les pages : Coffre ne
  peut pas énumérer les autres extensions sans la permission `management`,
  et même alors il ne verrait que leur présence, pas leur action ;
- un fait de présence physique : il n’existe pas d’attestation navigateur
  signée « pas d’automation » qu’une extension pourrait vérifier. WebAuthn
  atteste une clé et une origine (§3.2), pas l’état de pilotage du
  navigateur.

### 2.8 Tableau de synthèse

| Signal | Lisible par l’extension ? | Arrête le profil B ? | Faux positifs majeurs | Retenu ? |
| --- | --- | --- | --- | --- |
| `navigator.webdriver` | Parfois (monde `MAIN`, course non vérifiée ; monde isolé non vérifié) | Non : attachement, stealth, redéfinition | Tests WebDriver légitimes de l’utilisateur | Non |
| Artefacts CDP / globaux injectés (§2.2–2.3) | Résiduel, version-dépendant | Non : effaçables, mondes isolés | DevTools, autres extensions | Non |
| `isTrusted` / `userActivation` | Oui | Non : CDP passe le canal | (inversés : assistance légitime) | Non (profil A seul) |
| Allure du geste (pointeur, délais) | Oui, statistique | Non : rejouable, clavier seul | Clavier seul, lecteurs d’écran, contrôle vocal/commutateur, bureau distant | Non |
| Focus / visibilité | Oui | Non : premier plan trivial | Multi-fenêtres, assistance, partage d’écran | Non |
| Temps / empreinte machine (§2.6) | Oui, probabiliste | Non : machine réelle de l’utilisateur | VM, bureau distant, navigateurs durcis | Non |
| Attestation « non piloté » | **N’existe pas** en MV3 | — | — | — |

Le tableau se lit en une phrase : le seul signal qui nomme le pilotage
est modifiable par le pilote ; tous les autres décrivent un canal, une
fenêtre ou une machine, que le pilote partage avec l’utilisateur légitime.

---

## 3. Ce que le navigateur et WebAuthn garantissent déjà par ailleurs

L’absence de détecteur de pilotage ne signifie pas que le remplissage
piloté est sans bornes. Deux garanties existantes cadrent le risque réel.

### 3.1 La correspondance de domaine borne la destination du secret

- **Source nommée :** `loginAllowsHost` (`src/lib/extensionProtocol.ts`)
  n’autorise un élément que sur l’hôte de ses URL (égalité ou préfixe
  `www.` seulement, rejet des IP et des suffixes publics comme hôte,
  refus d’une page HTTP pour un élément HTTPS, port imposé quand l’URL
  du coffre en porte un) ; le service worker revérifie les exclusions
  `neverFillSites` par domaine enregistrable (Public Suffix List complète)
  avant toute libération, et les iframes ne sont remplies que si leur
  origine correspond à l’URL de l’élément (voir
  [SECURITY.md](SECURITY.md), section extension).
- **Conséquence :** un navigateur piloté sur un domaine piégé,
  `evil.example`, ne peut pas obtenir le secret d’un élément `github.com`,
  même si le pilote clique parfaitement dans le menu Coffre. Le pilote
  doit conduire le navigateur sur le **vrai** site de connexion, et le
  secret y est alors rempli dans le vrai formulaire. Le risque résiduel
  n’est donc pas l’exfiltration vers un mauvais domaine : c’est
  l’**usurpation** — se connecter comme l’utilisateur sur le service
  réel, puis lire ce que la page affiche, voire la valeur du champ rempli
  côté CDP, ce qu’une page pilotée peut faire puisque le secret finit
  dans son DOM. C’est ce risque-là, et lui seul, qu’un accord
  supplémentaire pourrait prétendre couvrir.

### 3.2 WebAuthn lie la cérémonie à l’origine, pas à un humain

- **Sources nommées :** WebAuthn (niveaux 2/3 du W3C) — le navigateur
  impose que le `rpId` demandé est égal à l’hôte de l’origine ou un
  suffixe enregistrable de celui-ci ; l’authenticator signe le
  `clientDataJSON` contenant le hash de l’origine (`origin` du client) ;
  une assertion produite sur un mauvais domaine est donc
  cryptographiquement invalide pour le vrai RP, pilotage ou non. Coffre
  redouble ce contrôle (`isValidRpId`, validation sur liste complète
  avant création ou signature) et exige une confirmation visible
  (domaine, compte, clic) dans une fenêtre d’extension avant toute
  création ou signature (voir [SECURITY.md](SECURITY.md)).
- **Limite honnête :** WebAuthn garantit la **destination** (le bon RP),
  pas la **main** qui déclenche. Sur le vrai domaine, un pilote du profil B
  peut mener la cérémonie jusqu’au point où un authenticateur de
  plateforme demande une présence (biométrie, code appareil) : cette
  présence est alors fournie par le système ou l’authenticator matériel,
  hors de portée d’un script de page — mais un pilote de profil C cliquerait
  la demande système comme un humain. WebAuthn ne change rien à P17 ; il
  borne déjà la destination, comme §3.1.

### 3.3 Ce qui n’est donc pas garanti

Ni la correspondance de domaine, ni WebAuthn, ni le menu P16 ne répondent
à la question : « la main qui a cliqué dans le menu Coffre est-elle celle
de l’utilisateur ? » C’est exactement la question de P17, et la réponse
de l’inventaire (§2) est qu’avec les signaux actuels, l’extension ne peut
pas y répondre de façon fiable contre le profil B.

---

## 4. Évaluation du mécanisme « accord dans l’application si pilotage détecté »

Le mécanisme supposerait la chaîne complète suivante. Chaque maillon doit
tenir ; un seul maillon faible suffit à le rendre trompeur.

1. **Un signal est présent dans le mode de pilotage réel** (navigateur de
   l’utilisateur, profil réel, attachement CDP ou extension d’agent).
   Échoue pour `navigator.webdriver` (§2.1 : mode d’attachement non
   vérifié, drapeau absent) et pour les artefacts (§2.2–2.3).
2. **Ce signal n’est pas forgeable par le pilote.** Échoue pour toutes les
   propriétés JavaScript du monde `MAIN`, que le pilote peut redéfinir,
   effacer ou faire précéder (§2.1–2.3) ; il n’existe pas d’attestation
   navigateur vérifiable par une extension (§2.7).
3. **La lecture n’est pas soumise à une course.** Non vérifié pour
   l’injection `document_start` face à `Page.addScriptToEvaluateOnNewDocument`
   (§2.1).
4. **Les faux positifs sont nuls ou assumables.** Échoue sur l’allure du
   geste et l’empreinte (§2.4, §2.6) : clavier seul, lecteurs d’écran en
   mode parcours, contrôle vocal, contrôle par commutateur, pilotage
   oculaire, bureau à distance sont des usages légitimes qui ressemblent
   trait pour trait à du pilotage automatisé — parce que, du point de vue
   du canal d’entrée, ils **sont** du pilotage synthétisé, au service de
   l’utilisateur. Un garde qui les interrompt à chaque remplissage, ou les
   bloque, exclut ces utilisateurs ; un garde qui se contente d’un clic
   d’accord les transforme en valideurs automatiques.
5. **La surface d’accord échappe au pilote.** Vrai contre un pilote de
   navigateur seul (profil B) : la fenêtre de l’application Coffre n’est
   pas dans le navigateur. Faux contre le profil C (§1.2), hors périmètre.
   Ce maillon est le seul qui tienne — et il ne sert à rien si les
   maillons 1–4 ne déclenchent jamais l’accord pour le vrai pilote, ou le
   déclenchent surtout pour les utilisateurs assistés.
6. **Le message ne ment pas.** Un accord qui ne s’affiche que « si
   pilotage détecté » enseignerait par contraste que « pas d’accord »
   signifie « humain détecté ». Cette implication serait fausse (§2), et
   Coffre ne doit pas la suggérer dans son interface ni dans
   [SECURITY.md](SECURITY.md).

S’y ajoutent deux coûts permanents : une surface d’injection `MAIN`
supplémentaire sur chaque origine accordée (lecture d’empreinte dans le
monde de la page, canal de remontée observable par la page), et une liste
d’empreintes d’outils à maintenir par version de navigateur et d’outil —
exactement le travail que les détecteurs anti-bots renouvellent sans fin,
pour un bénéfice que §2 montre nul contre le profil visé.

---

## 5. Recommandation

### 5.1 No-go : abandonner la piste du mécanisme conditionnel

**Recommandation explicite : No-go.** Ne pas implémenter « accord dans
l’application avant remplissage si pilotage détecté ».

Raisons, dans l’ordre de gravité :

1. **Aucun signal fort n’existe côté extension.** Le signal dédié
   (`navigator.webdriver`) est absent ou masquable précisément dans le
   mode d’attachement au navigateur réel de l’utilisateur, qui est le cas
   de menace de la fiche ; tous les autres signaux attestent un canal
   d’entrée, une fenêtre ou une machine (§2.8).
2. **Le mécanisme serait trompeur.** Il déclencherait rarement pour un
   pilote compétent et fréquemment pour des utilisateurs légitimes
   assistés ou automatisant leurs propres tests, tout en laissant entendre
   que l’absence d’accord vaut preuve d’humanité (§4, maillons 4 et 6).
3. **Le risque réel est déjà borné là où il peut l’être honnêtement.**
   La destination du secret est liée au domaine par `loginAllowsHost` et
   les exclusions revérifiées côté service worker ; les cérémonies
   WebAuthn sont liées à l’origine par le navigateur et revalidées par
   Coffre (§3). Ce qui reste — l’usurpation sur le vrai domaine par un
   pilote de navigateur — ne se laisse pas détecter avec les outils d’une
   extension MV3.

Ceci n’est pas un avis sur l’intérêt du sujet : la roadmap (§3.3) signale
à juste titre qu’un concurrent bloque son coffre face à un agent. C’est un
constat sur les signaux **disponibles à Coffre** : reproduire l’apparence du
mécanisme sans son signal serait pire que ne pas l’avoir.

### 5.2 Conditions exactes de réouverture

La piste ne devrait rouvrir que si **toutes** les conditions suivantes
deviennent vraies et sont démontrées, dans une nouvelle fiche, avant tout
code :

1. **Signal fort retenu :** le navigateur ou le système expose à
   l’extension une attestation du pilotage qui soit (a) **signée ou
   produite hors du monde JavaScript de la page** — pas une propriété que
   `Page.addScriptToEvaluateOnNewDocument` ou un script de page peut
   redéfinir ; (b) **présente aussi en mode attachement** à un navigateur
   réel, le cas central du profil B ; (c) **démontrée par un test
   reproductible** sur les navigateurs supportés par Coffre, versions
   épinglées dans la fiche, couvrant au moins un lancement automatisé, un
   attachement CDP et une extension d’agent.
2. **Lecture sans course démontrée :** l’ordre d’exécution entre
   l’injection de Coffre et les scripts pré-document du pilote est tranché
   par test, ou la lecture passe par une API officielle de service worker
   insensible à la page.
3. **Faux positifs mesurés nuls sur le corpus d’assistance :** clavier
   seul, VoiceOver et NVDA/JAWS en mode parcours, contrôle vocal, contrôle
   par commutateur, pilotage oculaire, bureau à distance, machine
   virtuelle, traits d’outils de test légitimes de l’utilisateur — zéro
   blocage, et des interruptions comptées et assumées dans la fiche.
4. **UX d’accord :** surface dans l’application (fenêtre distincte du
   navigateur), affichant domaine enregistrable, compte et **nom du
   signal déclencheur** en clair, refus par défaut à expiration (délai à
   fixer par le mainteneur dans la fiche, pas inventé ici), aucun « toujours
   autoriser », aucun secret dans la demande, et aucune formulation
   laissant entendre que l’absence de demande certifie un humain.
5. **Périmètre borné :** seuls les remplissages libérant un mot de passe
   (les passkeys ont déjà leur confirmation et leur liaison d’origine,
   §3.2) ; signaux conservés en session locale uniquement, jamais
   journalisés par site ni persistés (règle du dépôt sur les données
   d’usage) ; tests de non-régression rouges d’abord, comme pour P16 ;
   [SECURITY.md](SECURITY.md) réécrit pour nommer les limites restantes au
   lieu de promettre une détection.

Si une seule de ces conditions manque — et aujourd’hui, les conditions 1
et 2 manquent par conception des plateformes — la décision reste l’abandon.

### 5.3 Ce qui clôt la tâche

Cette étude propose l’abandon de la piste (§5.1). Conformément à la
fiche, **seule la décision du mainteneur clôt P17** : la ligne §4 reste
donc « À faire », avec pour reste exact la décision du mainteneur sur
cette recommandation. Si le mainteneur accepte l’abandon, la ligne
passera selon les règles du suivi ; s’il demande au contraire de rouvrir
la piste, ce sera sur la base des conditions du §5.2, dans une fiche
révisée. Aucun code, aucun nouveau garde et aucun délai ou contact ne sont
proposés par cette étude.

---

## 6. Non vérifié

Explicitement non vérifié par cette étude (aucun navigateur piloté, aucun
outil exécuté, aucun réseau externe consulté) :

- la visibilité de `navigator.webdriver` depuis un content script en monde
  isolé, et sa valeur en mode attachement (Puppeteer `connect`, Playwright
  `connectOverCDP`, CDP simple) par outil et par version ;
- l’ordre de course entre une injection extension `document_start` en
  monde `MAIN` et `Page.addScriptToEvaluateOnNewDocument` ;
- les noms actuels des artefacts globaux laissés par Playwright, Puppeteer
  et Selenium dans le monde `MAIN`, et la qualité des bibliothèques
  « stealth » ;
- la prise en compte d’un clic CDP par `navigator.userActivation`, par
  outil et par version ;
- le comportement exact du mode headless de Chrome par version (rendu,
  focus, `navigator.webdriver`) ;
- le mécanisme par lequel le produit tiers cité dans la roadmap détecte
  un agent IA, et son applicabilité à une extension MV3 tierce ;
- tout taux de faux positifs mesuré : le corpus d’assistance du §5.2(3)
  n’a pas été exécuté, seuls les mécanismes nommés des technologies
  d’assistance sont décrits.

Les conclusions des §2 et §5 ne reposent sur aucun de ces points non
vérifiés : elles reposent sur la nature des signaux nommés (propriétés du
monde `MAIN` modifiables par la page ou le pilote, canal d’entrée
indifférencié, absence d’API d’attestation en MV3), vérifiable dans les
spécifications citées sans exécution.