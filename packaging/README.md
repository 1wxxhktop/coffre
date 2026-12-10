# Packaging Linux — Flatpak et Snap (M17)

Manifestes de packaging Linux pour Coffre, rédigés depuis les sources du
dépôt. Objectif de la roadmap M17 : fournir les deux manifestes et la
procédure de validation, sans prétendre qu'ils sont déjà validés.

> **Statut : non validé sur Linux.** La machine de développement est macOS :
> ni `flatpak-builder`, ni `snapcraft`, ni un bureau GNOME/KDE n'y sont
> disponibles. Les deux manifestes sont syntaxiquement contrôlés (YAML
> analysé sur macOS) mais aucun build Flatpak ou Snap n'a été exécuté. Tout
> ce qui suit est la procédure à dérouler sur une vraie machine Linux ; les
> points marqués « à vérifier » sont ceux où le code actuel peut diverger
> des conventions supposées par les manifestes.

Contenu :

| Fichier | Rôle |
| --- | --- |
| `flatpak/app.coffre.desktop.yml` | Manifeste Flatpak (build local depuis les sources). |
| `flatpak/app.coffre.desktop` | Entrée de bureau, reprise de `src-tauri/tauri.conf.json` (identifiant, nom, catégorie `Utility`). Aucun fichier `.desktop` n'existe dans `src-tauri/` : Tauri génère le sien uniquement pendant un bundling. |
| `flatpak/app.coffre.desktop.metainfo.xml` | Métadonnées AppStream minimales (à compléter avant Flathub : captures, etc.). |
| `snap/snapcraft.yaml` | Manifeste Snap, confinement strict. Réutilise le même fichier `.desktop`. |

Dans les deux cas, le binaire est installé sous le nom `app.coffre.desktop`
(celui de l'identifiant Tauri) : c'est la `command` Flatpak, le nom du
binaire Snap, et le même binaire sert d'hôte de messagerie native pour
l'extension navigateur (`src-tauri/src/bridge.rs`, mode déclenché par un
argument `chrome-extension://…` ou `moz-extension://…`).

## Choix des runtimes de base

### Flatpak : GNOME Platform, construit sur le socle Freedesktop

Le manifeste utilise `org.gnome.Platform` / `org.gnome.Sdk`, branche `51`,
plutôt que `org.freedesktop.Platform` directement. Décision à connaître parce
qu'elle s'écarte de la formulation « runtime freedesktop » de la roadmap :

- GNOME Platform est construit sur le socle Freedesktop SDK : la branche 51
  suit les extensions de la branche Freedesktop `26.08` (supportée jusqu'en
  septembre 2028 ; la `25.08` l'est jusqu'en septembre 2027). C'est donc bien
  un runtime de la famille Freedesktop, récent et stable.
- En revanche, `org.freedesktop.Platform` seul ne fournit pas **WebKitGTK
  4.1**, la bibliothèque que Tauri 2 lie pour sa WebView sous Linux
  (`webkit2gtk-4.1`). GNOME Platform le fournit. L'alternative — compiler
  WebKitGTK depuis les sources dans le manifeste — a été écartée : des heures
  de compilation, une surface de maintenance disproportionnée pour un premier
  packaging.
- Conséquence assumée : si une future branche GNOME retire WebKitGTK 4.1,
  il faudra rester sur la dernière branche qui le fournit, ou compiler
  WebKitGTK en module, ou attendre le passage de Tauri à WebKitGTK 6.

Extensions SDK de build (convention du guide Flatpak de Tauri) :
`org.freedesktop.Sdk.Extension.node22` (Node ≥ 22.12 exigé par
`package.json`) et `org.freedesktop.Sdk.Extension.rust-stable`.

### Snap : base `core24`, confinement `strict`

`core24` (Ubuntu 24.04 LTS) est la base récente la plus largement déployée
au moment de la rédaction ; elle fournit les bibliothèques de la WebView
(`libwebkit2gtk-4.1`) dans les archives Ubuntu, ce qui évite un snap de
contenu GNOME séparé. Le confinement est `strict` : aucun mode `classic`,
qui exigerait une revue manuelle du Snap Store et supprimerait l'intérêt du
sandbox pour un coffre de mots de passe.

## Flatpak : autorisations (`finish-args`)

Chaque autorisation du manifeste est justifiée ci-dessous. Tout ce qui
n'est pas listé est refusé par défaut.

| Autorisation | Pourquoi | Code concerné |
| --- | --- | --- |
| `--socket=wayland`, `--socket=fallback-x11` | Afficher la fenêtre sous Wayland, avec repli X11/XWayland. | WebView Tauri/GTK. |
| `--share=ipc` | Mémoire partagée exigée par le socket X11 (MIT-SHM), utilisée par WebKitGTK. | — |
| `--device=dri` | Rendu accéléré WebKitGTK (EGL/GBM). | WebView. |
| `--share=network` | Uniquement les fonctions **optionnelles, désactivées par défaut** : recherche de mises à jour vers GitHub (action explicite), surveillance HIBP par plage de hachage (opt-in), synchronisation LAN et découverte mDNS (action explicite). Sans réseau, ces trois fonctions échouent proprement ; le coffre, hors ligne, fonctionne. | `src-tauri/src/updater.rs`, `src/lib/breach.ts` et `src-tauri/src/lib.rs` (HIBP), `src-tauri/src/lan_sync.rs` (TCP + mDNS-SD). |
| `--talk-name=org.freedesktop.secrets` | Trousseau système : sous Linux, la caisse `keyring` est compilée avec `sync-secret-service` et parle au Secret Service de la session D-Bus pour la clé maîtresse et la clé de session du pont navigateur. | `src-tauri/Cargo.toml` (cible Linux), `keychain_store/load/delete` dans `src-tauri/src/lib.rs`. |
| `--talk-name=org.freedesktop.Notifications` | Notifications natives. | `tauri-plugin-notification` (`src-tauri/Cargo.toml`). |
| `--talk-name=org.kde.StatusNotifierWatcher` et `--filesystem=xdg-run/tray-icon:create` | Icône de barre système et son menu. | Fonction `tray-icon` de Tauri, `src-tauri/src/tray.rs`. |

Explicitement **refusés**, après examen du code :

- `--filesystem=home` (ou `host`) : l'import/export de fichiers `.coffre` et
  de pièces jointes passe par les dialogues natifs du plugin dialog, donc
  par le portail de fichiers (`xdg-desktop-portal`), qui ne donne accès qu'aux
  fichiers choisis par l'utilisateur. Les données propres à l'application
  vivent dans `~/.var/app/app.coffre.desktop` (persistance par défaut du
  sandbox Flatpak, aucun argument requis).
- `--socket=pulseaudio`, `--device=all` : l'application ne joue aucun son et
  n'utilise aucun périphérique matériel autre que le GPU de la WebView.
- Accès au dossier du navigateur : voir « Pont natif » ci-dessous — il est
  perdu volontairement plutôt que d'ouvrir tout le dossier personnel.

## Snap : interfaces (`plugs`)

| Interface | Pourquoi |
| --- | --- |
| `desktop` | Session graphique : portails, thème, D-Bus de session filtré. Sans elle, une application GTK/WebKitGTK confinée strictement ne peut pas s'afficher correctement. |
| `wayland`, `x11` | Affichage Wayland, repli X11/XWayland sur les sessions X11. |
| `home` | La concession la plus large, et elle est nécessaire au code actuel : l'installation des manifestes d'hôte natif écrit dans `~/.config/<navigateur>/NativeMessagingHosts` et `~/.mozilla/native-messaging-hosts` (`install_native_hosts`, `bridge.rs`), et le démarrage automatique écrit dans `~/.config/autostart`. Sans `home`, ces deux fonctions sont cassées sous Snap ; le coffre lui-même fonctionne (données privées du snap). À défaut de mieux tant que l'installation du pont n'a pas de variante confinée. |
| `network` | Requêtes HTTPS sortantes des fonctions optionnelles désactivées par défaut : mises à jour (GitHub), HIBP. |
| `network-bind` | La synchronisation LAN écoute sur `0.0.0.0` (`TcpListener::bind` dans `lan_sync.rs`) ; la découverte mDNS (UDP multicast 5353) emprunte le même accès réseau. |

Explicitement **non déclarées**, après examen :

- `browser-sandbox` : elle sert aux snaps qui *embarquent* un navigateur.
  Coffre n'en embarque pas (WebKitGTK n'est pas un Chromium confiné) ; la
  déclarer serait une autorisation sans fonction.
- `dbus` (interface du même nom) : elle sert à *exposer* un service D-Bus
  avec un fichier de configuration du broker, pas à parler au Secret Service
  en client. L'accès client au trousseau sous confinement strict reste un
  point à vérifier au premier test (voir « Trousseau » ci-dessous) ; ne pas
  déclarer `dbus` en aveugle.
- `ssh-keys` / `ssh-agent` : l'agent SSH de Coffre sert ses clés depuis le
  coffre, via son propre socket dans les données de l'application. Il n'a
  pas à lire `~/.ssh`. En revanche, un client `ssh` *hors* du snap ne pourra
  pas atteindre ce socket privé : limite connue, voir ci-dessous.
- `classic` : refusé (voir ci-dessus).

## Mises à jour automatiques sous sandbox : désactivées, par construction

Vérifié dans le code (`src-tauri/src/updater.rs`) :

- La clé publique minisign est lue à la compilation dans la variable
  d'environnement `COFFRE_UPDATER_PUBKEY` (`option_env!`). Sans elle,
  `updater_info` répond `configured: false` et l'interface ne propose rien.
- Les deux manifestes **retirent explicitement** cette variable
  (`env -u COFFRE_UPDATER_PUBKEY cargo build …`) : un build sandbox ne doit
  jamais la définir.
- Raison : `updater_install` remplace le binaire courant puis redémarre.
  Sous Flatpak (`/app` en lecture seule) comme sous Snap (binaire dans un
  squashfs monté en lecture seule), ce remplacement ne peut pas aboutir.
  La mise à jour passe alors par le canal du magasin (`flatpak update`,
  refresh Snap), comme pour toute application sandboxed.
- Il n'existe aujourd'hui **aucune garde** `FLATPAK_ID` / `SNAP` dans le code
  de l'updater (vérifié par recherche) : si un build sandbox était produit
  par erreur avec la clé, l'interface proposerait une mise à jour qui
  échouerait à l'installation. Le seul paramétrage existant est donc
  l'absence de la variable au build, appliquée par les deux manifestes.
  Ajouter une garde automatique serait un changement de code, hors de la
  zone de cette tâche : signalé ici, à décider dans une tâche dédiée.
- Aucune requête n'est faite sans action explicite (`updater.rs`, en-tête du
  fichier) : la sandbox ne change rien à ce comportement.

## Build et validation Flatpak, pas à pas (machine Linux)

Prérequis : `flatpak`, `flatpak-builder`, et le dépôt Flathub.

```bash
flatpak remote-add --user --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo
flatpak install --user flathub org.gnome.Platform//51 org.gnome.Sdk//51 \
  org.freedesktop.Sdk.Extension.node22//26.08 \
  org.freedesktop.Sdk.Extension.rust-stable//26.08
```

Les builds Flatpak sont **hors ligne** : les dépendances Cargo et npm doivent
donc être vendues avant le build, avec les générateurs officiels
(flatpak-builder-tools). À faire depuis le clone à valider, une fois :

```bash
# Sources Rust hors ligne, depuis le lockfile du dépôt.
# (outil : flatpak-cargo-generator de flatpak/flatpak-builder-tools)
flatpak-cargo-generator src-tauri/Cargo.lock --output packaging/flatpak/cargo-sources.json

# Sources Node hors ligne. Le dépôt est verrouillé par bun.lock, que
# flatpak-node-generator ne sait pas lire : on génère donc sur la machine
# Linux un package-lock.json temporaire avec npm, puis les sources.
# Limite connue : les versions résolues par npm peuvent différer de bun.lock
# (comparer les deux lockfiles ; bun.lock reste la référence du dépôt).
npm install --package-lock-only --ignore-scripts
flatpak-node-generator npm package-lock.json --output packaging/flatpak/node-sources.json
```

Ensuite, depuis la racine du clone :

```bash
flatpak-builder --user --force-clean --install-deps-from=flathub \
  --repo=repo build packaging/flatpak/app.coffre.desktop.yml
flatpak-builder-lint manifest packaging/flatpak/app.coffre.desktop.yml
flatpak run app.coffre.desktop
```

Points à vérifier au premier build (le manifeste le mentionne aussi) :

1. L'extension `rust-stable` fournit un compilateur récent. Le dépôt épingle
   `1.99.1` dans `rust-toolchain.toml` et `rust-version = "1.90"` dans
   `src-tauri/Cargo.toml` (édition 2024) : si l'extension fournit une version
   inférieure, le build échouera sur l'édition — relever alors la version de
   l'extension, ne pas toucher au toolchain du dépôt pour le packaging.
2. L'emplacement de la copie embarquée de l'extension : le code la cherche
   dans `resource_dir()/extension`. Le manifeste installe trois copies
   candidates (`/app/share/coffre/resources/extension`,
   `/app/share/app.coffre.desktop/resources/extension`, `/app/resources/extension`) ;
   au premier lancement, les Réglages → Extension indiquent si la copie est
   trouvée (`available`). Garder le bon emplacement, retirer les deux autres
   du manifeste.
3. Le préfixe de build `/run/build/coffre/` (config Cargo vendue) suppose que
   le module s'appelle `coffre` : ne pas le renommer sans ajuster.

## Build et validation Snap, pas à pas (machine Linux)

Prérequis : `snapcraft`. Les builds Snapcraft ont accès au réseau, donc pas
de sources vendues : la partie unique télécharge Bun (version épinglée par
`packageManager` dans `package.json`) pour respecter `bun.lock`, construit le
frontend, puis Cargo via le plugin `rust` (qui utilise le
`rust-toolchain.toml` du dépôt).

```bash
snapcraft --file=packaging/snap/snapcraft.yaml
sudo snap install --dangerous coffre_0.17.0_amd64.snap
snap connections coffre
coffre
```

Si la version de Snapcraft n'accepte pas `--file` vers ce chemin, lancer le
build depuis `packaging/snap/` (la source `.` des parties désignera alors ce
dossier : ajuster temporairement, ou copier le fichier à la racine pour le
build de validation — le manifeste du dépôt reste celui-ci).

Points à vérifier au premier build :

1. `ldd` sur le binaire dans le snap (`snap run --shell coffre -c 'ldd $SNAP/bin/app.coffre.desktop'`) : compléter `stage-packages` avec toute
   bibliothèque manquante signalée. La WebView est la consommatrice principale.
2. Même question qu'en Flatpak pour l'emplacement de la copie de l'extension
   dans `resource_dir()`.
3. `journalctl -xe` pendant le lancement : toute violation AppArmor/seccomp
   désigne une interface manquante — l'ajouter seulement avec la justification
   correspondante dans le tableau ci-dessus.

## Pont natif navigateur (extension) sous sandbox : limite connue

C'est le point le plus fragile du packaging confiné, et il faut le dire
clairement : **en l'état du code, le pont natif n'est pas démontré fonctionnel
sous Flatpak ni sous Snap**, pour trois raisons indépendantes :

1. `install_native_hosts()` écrit les manifestes d'hôte natif dans
   `~/.config/<navigateur>/NativeMessagingHosts/` et
   `~/.mozilla/native-messaging-hosts/` (`bridge.rs`, branche Linux). Sous
   Flatpak, sans accès au dossier personnel, ces écritures atterrissent dans
   le domicile privé du sandbox (`~/.var/app/…/.config/…`) : le navigateur,
   hors sandbox, ne les verra jamais. Sous Snap, l'interface `home` rend ces
   écritures réelles — c'est une des justifications du `home` ci-dessus.
2. Le manifeste d'hôte natif contient le chemin du binaire courant
   (`current_exe()`), soit `/app/bin/app.coffre.desktop` sous Flatpak
   (resp. le chemin du snap). Un navigateur hors sandbox ne peut pas
   exécuter ce chemin : il faudrait un intermédiaire (`flatpak-spawn --host`
   côté Flatpak, ou un wrapper côté Snap) que le code actuel ne génère pas.
3. Les navigateurs eux-mêmes souvent confinés (Firefox en Snap ou Flatpak,
   Chromium en Snap) lisent leurs `NativeMessagingHosts` dans leur propre
   domicile confiné, pas dans le vrai `~/.config` : même avec des manifestes
   correctement écrits, la rencontre peut ne pas avoir lieu.

Procédure de test à dérouler quand même, pour mesurer ce qui fonctionne :

1. Lancer l'application sandboxed, déverrouiller, installer le pont depuis
   les Réglages → Extension (« Installer le pont natif » ou équivalent).
2. Vérifier où les fichiers ont été écrits réellement (hors sandbox pour le
   Snap, dans `~/.var/app/app.coffre.desktop/` pour le Flatpak) :
   `find ~ -name 'app.coffre.bridge.json' 2>/dev/null`.
3. Ouvrir le navigateur (de préférence un non confiné, p. ex. paquet de la
   distribution), charger la copie gérée de l'extension, tenter l'appairage.

Repli actuel : l'onglet Web Coffre reste utilisable par l'extension (décrit
dans `docs/SECURITY.md` §2.11). Corriger le pont sous sandbox demanderait un
changement de code (wrapper hôte + détection du sandbox) : hors de la zone de
cette tâche, signalé ici comme le principal reste à traiter.

## Trousseau système sous sandbox

- **Flatpak** : `--talk-name=org.freedesktop.secrets` donne accès au Secret
  Service de la session (GNOME Keyring, KWallet côté KDE). Test : activer le
  déverrouillage par le trousseau, redémarrer l'application, vérifier que la
  clé maîtresse est relue sans ressaisie. Sans trousseau (session sans
  Secret Service), le repli normal s'applique : mot de passe maître redemandé
  à chaque déverrouillage — le coffre reste utilisable.
- **Snap** : l'accès client au Secret Service depuis un confinement strict
  n'est pas établi (aucune interface déclarée ne le garantit à coup sûr).
  Tester comme ci-dessus ; si l'accès est refusé (violations AppArmor dans
  `journalctl`), le repli mot de passe maître s'applique et il faudra
  trancher : interface adaptée si snapd en fournit une pour ce cas, sinon
  documenter le repli. Ne pas passer en `classic` pour ce seul point sans
  décision explicite du mainteneur.
- Le socket du pont (`bridge.sock`, dossier `0700`, socket `0600`) et celui
  de l'agent SSH vivent dans les données privées du sandbox : ils ne sont
  joignables que depuis l'intérieur. Pour l'agent SSH, un client `ssh` hors
  sandbox ne pourra donc pas s'y connecter en l'état — limite connue.

## Reste à valider sur GNOME/KDE réels

À dérouler sur au moins une session GNOME/Wayland, une session KDE/Wayland
et une session X11, pour les deux formats :

- [ ] Premier lancement, création/déverrouillage d'un coffre, redémarrage.
- [ ] Rendu WebView Wayland et X11, HiDPI (125/150 %), thème clair/sombre
      système.
- [ ] Dialogues de fichiers (portail) : importer/exporter un `.coffre`,
      joindre et enregistrer une pièce jointe.
- [ ] Trousseau : mémorisation de la clé, relecture après redémarrage, sur
      GNOME Keyring et sur KWallet.
- [ ] Notifications natives affichées.
- [ ] Icône de barre système présente et menu fonctionnel (GNOME via
      l'extension AppIndicator, KDE nativement) ; sinon, retirer ou ajuster
      les autorisations tray du manifeste Flatpak.
- [ ] Raccourcis globaux (`Ctrl+Maj+A`, saisie automatique) : sous Wayland,
      le plugin d'envoi de touches repose sur X11/XWayland ; documenter ce
      qui fonctionne réellement au lieu de promettre.
- [ ] Démarrage automatique : sous Flatpak, le plugin écrit dans le domicile
      privé du sandbox — le démarrage à la session hôte ne fonctionnera pas
      sans accès supplémentaire, volontairement non accordé. Sous Snap
      (`home`), à tester.
- [ ] Synchronisation LAN entre deux machines (découverte mDNS, appairage),
      avec le pare-feu de la distribution.
- [ ] HIBP opt-in avec et sans réseau (`flatpak override --nofilesystem=…`
      n/a ; pour couper le réseau : `flatpak run --share=` est impossible,
      utiliser un profil réseau coupé ou le mode avion).
- [ ] Recherche de mises à jour : doit afficher « non configurée » dans les
      builds sandbox (clé publique absente), pas une erreur.
- [ ] Pont natif navigateur : procédure de la section dédiée.
- [ ] Saisie automatique (auto-type) vers une autre application, X11 d'abord.
- [ ] `flatpak-builder-lint` sur le manifeste et sur le repo construit ;
      pour le Snap, `snapcraft` sans violation, puis `snap connections`.

## Limites connues (résumé)

- Aucun des deux formats n'a été construit ni exécuté au moment de la
  rédaction (machine de développement macOS).
- Le pont natif navigateur n'est pas fonctionnel en l'état sous Flatpak et
  n'est pas démontré sous Snap (voir section dédiée).
- L'auto-mise à jour Tauri est désactivée dans les builds sandbox (clé
  publique retirée au build) ; les mises à jour viennent du magasin.
- Le démarrage automatique hôte ne fonctionne pas sous Flatpak avec les
  autorisations accordées ici.
- L'agent SSH intégré n'est pas joignable depuis l'extérieur du sandbox.
- Les sources Node Flatpak sont générées depuis un `package-lock.json`
  temporaire (npm), pas depuis `bun.lock` : divergence possible, à comparer.
- Publication Flathub non préparée au-delà du manifeste : soumission,
  captures d'écran épinglées, et identifiant au préfixe exigé par Flathub
  (un changement d'identifiant Tauri casserait les données des installations
  existantes : décision du mainteneur, hors de cette tâche).

## Maintenance

- **Version du produit** : le Flatpak ne porte pas de numéro de version (le
  build suit l'arbre des sources) ; le Snap épingle `version: "0.17.0"` dans
  `snapcraft.yaml`, à resynchroniser avec `package.json` à chaque release.
  `bun run version:check` ne couvre pas encore ces fichiers.
- **Runtime Flatpak** : suivre les branches supportées (Freedesktop : deux
  ans par branche annuelle). Mettre à jour `runtime-version`, les extensions
  SDK et les branches d'extensions ensemble ; vérifier à chaque montée que
  la branche fournit encore WebKitGTK 4.1.
- **Base Snap** : `core24` jusqu'à décision contraire ; un passage à une base
  plus récente se fait avec revalidation complète de la section « Reste à
  valider ».
- **Dépendances vendues** (Flatpak) : régénérer `cargo-sources.json` et
  `node-sources.json` à chaque changement de `Cargo.lock` / `package.json`
  affectant les dépendances.
- Les copies candidates de l'extension embarquée (`resources/extension`) et
  la liste `stage-packages` du Snap sont des points d'ajustement du premier
  build Linux : les réduire/compléter à ce moment-là, avec la justification
  dans le manifeste.
