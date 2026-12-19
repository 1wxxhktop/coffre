/**
 * Catalogue anglais par texte source (U26), pendant de `i18n-text.ts`.
 *
 * Chargé à la demande avec le catalogue anglais des clés ; précaché par le
 * service worker comme le reste du build (hors ligne préservé).
 */
export const EN_TEXT: Record<string, string> = {
  'Actions irréversibles sur le coffre local.': 'Irreversible actions on the local vault.',
  'Stockage persistant activé : le navigateur ne doit plus effacer le coffre.':
    'Persistent storage enabled: the browser should no longer erase the vault.',
  'Le navigateur a refusé le stockage persistant.':
    'The browser refused persistent storage.',
  'Notifications refusées ou indisponibles dans cet environnement. Le rappel reste visible dans la vue « Bientôt expirés ».':
    'Notifications refused or unavailable in this environment. The reminder remains visible in the “Expiring soon” view.',
  'Export CSV impossible': 'CSV export failed',
  'Intégrité du coffre vérifiée': 'Vault integrity verified',
  'Mot de passe maître modifié': 'Master password changed',
  'Coffre importé et déverrouillé': 'Vault imported and unlocked',
  'Partage importé': 'Share imported',
  'Clé biométrique réinitialisée': 'Biometric key reset',
  'Réinitialisation biométrique impossible': 'Biometric reset failed',
  'Coffre exporté': 'Vault exported',
  'Export impossible': 'Export failed',
  'Aucun élément importé': 'No item imported',
  'Import impossible': 'Import failed',
  'Import du partage impossible': 'Share import failed',
  'Réglages': 'Settings',
  'Préférences locales, sécurité, sauvegardes et stockage.':
    'Local preferences, security, backups and storage.',
  'Sections des réglages': 'Settings sections',
  'Effacer tout le coffre ?': 'Erase the entire vault?',
  'Tous les coffres et éléments stockés dans ce navigateur seront supprimés. Cette action est définitive.':
    'All vaults and items stored in this browser will be deleted. This cannot be undone.',
  'Effacer définitivement': 'Erase permanently',
  'Vider la corbeille ?': 'Empty the trash?',
  'Vider définitivement': 'Empty permanently',
  'Mots de la clé, ou contenu du QR code': 'Key words, or QR code content',
  '12 caractères minimum': 'At least 12 characters',
  Apparence: 'Appearance',
  'Après 1 an': 'After 1 year',
  'Après 1 heure': 'After 1 hour',
  'Après 1 minute': 'After 1 minute',
  'Après 15 minutes': 'After 15 minutes',
  'Après 15 secondes': 'After 15 seconds',
  'Après 2 minutes': 'After 2 minutes',
  'Après 30 jours': 'After 30 days',
  'Après 30 minutes': 'After 30 minutes',
  'Après 30 secondes': 'After 30 seconds',
  'Après 5 minutes': 'After 5 minutes',
  'Après 7 jours': 'After 7 days',
  'Après 90 jours': 'After 90 days',
  'Ces préférences restent dans ce navigateur.': 'These preferences stay in this browser.',
  Clair: 'Light',
  'Clé de partage': 'Share key',
  'Coffre complet — tous les éléments': 'Full vault — all items',
  'Coffre de destination': 'Destination vault',
  Confirmer: 'Confirm',
  'Conservation de la corbeille': 'Trash retention',
  'Contenu du coffre': 'Vault contents',
  'Déchiffre et vérifie chaque coffre, élément et pièce jointe.':
    'Decrypts and verifies each vault, item and attachment.',
  'Déverrouillage rapide par le trousseau de l’appareil.':
    'Quick unlock with the device keychain.',
  'Déverrouiller avec la biométrie (Touch ID / Windows Hello)':
    'Unlock with biometrics (Touch ID / Windows Hello)',
  'Réinitialiser le déverrouillage biométrique': 'Reset biometric unlock',
  '(remplacé par la biométrie)': '(replaced by biometrics)',
  'Intégration au système': 'System integration',
  'Verrouillage avec la session, barre de menus et démarrage à l’ouverture de session.':
    'Lock with the session, menu bar and launch at login.',
  'Verrouiller avec la session': 'Lock with the session',
  'Verrouiller à la mise en veille': 'Lock when the computer sleeps',
  'Garder Coffre dans la barre de menus à la fermeture de la fenêtre':
    'Keep Coffre in the menu bar when the window closes',
  'Démarrer à l’ouverture de session': 'Launch at login',
  'Coffre démarre verrouillé et masqué ; ouvrez-le depuis la barre de menus.':
    'Coffre starts locked and hidden; open it from the menu bar.',
  'Démarrage à l’ouverture de session activé': 'Launch at login enabled',
  'Démarrage à l’ouverture de session désactivé': 'Launch at login disabled',
  'Impossible de modifier le démarrage à l’ouverture de session':
    'Unable to change launch at login',
  'Effacement du presse-papiers': 'Clipboard clearing',
  'Effacer le coffre local': 'Erase the local vault',
  'En savoir plus': 'Learn more',
  'Exporter en CSV': 'Export as CSV',
  'Exporter le coffre': 'Export the vault',
  'Exports chiffrés, exports CSV et imports depuis d’autres outils.':
    'Encrypted exports, CSV exports and imports from other tools.',
  Fichier: 'File',
  Couleur: 'Color',
  'Référence': 'Reference',
  'Sélecteur de couleur': 'Color picker',
  'Rechercher un élément…': 'Search for an item…',
  'Rechercher un élément du coffre': 'Search for an item in this vault',
  'Référence introuvable': 'Reference not found',
  'Aucune pièce jointe': 'No attachment',
  'Pièce jointe introuvable': 'Attachment not found',
  'Couleur invalide : utilisez un code hexadécimal comme #336699.':
    'Invalid color: use a hex code such as #336699.',
  'Référence invalide : choisissez un élément du même coffre.':
    'Invalid reference: choose an item from the same vault.',
  'Pièce jointe introuvable dans cet élément.': 'Attachment not found in this item.',
  'Ajoutez d’abord une pièce jointe à cet élément, puis choisissez-la ici.':
    'First add an attachment to this item, then choose it here.',
  'Fichier de partage': 'Share file',
  'Format CSV': 'CSV format',
  Général: 'General',
  'Ignorer les doublons.': 'Skip duplicates.',
  'Importer depuis un autre gestionnaire': 'Import from another manager',
  'Importer un coffre': 'Import a vault',
  'Importer un partage hors ligne': 'Import an offline share',
  'Intégrité du coffre': 'Vault integrity',
  Jamais: 'Never',
  'Jamais purger automatiquement': 'Never purge automatically',
  'Je comprends que le coffre local actuel sera remplacé.':
    'I understand that the current local vault will be replaced.',
  'Kit d’urgence': 'Emergency kit',
  Langue: 'Language',
  'Langue de l’interface et des dates.': 'Interface and date language.',
  'Le fichier .coffre est chiffré avec votre mot de passe maître.':
    'The .coffre file is encrypted with your master password.',
  'Le fichier importé remplace le coffre stocké dans ce navigateur.':
    'The imported file replaces the vault stored in this browser.',
  'Les éléments sont ajoutés au coffre choisi, puis chiffrés.':
    'Items are added to the chosen vault, then encrypted.',
  'Mot de passe actuel': 'Current password',
  'Mot de passe du fichier': 'File password',
  'Mot de passe maître': 'Master password',
  'Mot de passe maître incorrect': 'Incorrect master password',
  'Mot de passe maître pour l’export CSV': 'Master password for the CSV export',
  'Mot de passe maître, récupération et trousseau du système.':
    'Master password, recovery and system keychain.',
  'Mots de passe (Apple) — connexions': 'Passwords (Apple) — logins',
  'Nouveau mot de passe': 'New password',
  'Parts imprimables de la clé de récupération, avec QR codes.':
    'Printable recovery key shares with QR codes.',
  'Persistance, intégrité et sauvegardes locales.': 'Persistence, integrity and local backups.',
  'Phrase de récupération': 'Recovery phrase',
  'Quand le coffre se ferme et comment les copies sont effacées.':
    'When the vault locks and how copies are cleared.',
  'Recevoir un rappel pour les échéances proches': 'Get a reminder for upcoming expiries',
  'Sauvegarde et import': 'Backup and import',
  'Sel unique par coffre, clé AES de 256 bits.': 'Unique salt per vault, 256-bit AES key.',
  Sombre: 'Dark',
  Stockage: 'Storage',
  'Chiffré localement, sans serveur.': 'Encrypted locally, no server.',
  'Coffre local à jour': 'Local vault up to date',
  'Synchronisation en attente': 'Sync pending',
  'Dernière écriture :': 'Last write:',
  'Aucune écriture locale': 'No local write yet',
  '3 sauvegardes locales tournantes · AES-256-GCM':
    '3 rotating local backups · AES-256-GCM',
  'Suivre le système': 'Follow system',
  Sécurité: 'Security',
  'Thème, densité de la liste et taille du texte.':
    'Theme, list density and text size.',
  Densité: 'Density',
  Confortable: 'Comfortable',
  Compacte: 'Compact',
  'Taille du texte': 'Text size',
  Standard: 'Standard',
  Grande: 'Large',
  'Très grande': 'Extra large',
  'Trousseau du système': 'System keychain',
  'Déverrouillage rapide': 'Quick unlock',
  'Empreinte digitale ou biométrie de l’appareil.':
    'Fingerprint or device biometrics.',
  'Déverrouiller avec l’empreinte digitale': 'Unlock with fingerprint',
  'La clé maîtresse est chiffrée par Android Keystore et n’est déchiffrée qu’après une authentification biométrique réussie.':
    'The master key is encrypted with Android Keystore and only decrypted after successful biometric authentication.',
  'La clé maîtresse est rangée dans un trousseau biométrique séparé et n’est libérée qu’après une authentification réussie. La clé reste en place pendant le verrouillage pour permettre le déverrouillage rapide, puis elle est supprimée si l’option est désactivée ou le coffre réinitialisé.':
    'The master key is stored in a separate biometric keychain and is only released after successful authentication. It stays in place while the vault is locked for quick unlock, then is removed when the option is disabled or the vault is reset.',
  'Une seconde clé optionnelle, jamais stockée en clair.':
    'An optional second key, never stored in clear.',
  'Verrouillage automatique': 'Auto-lock',
  'Verrouillage et presse-papiers': 'Locking and clipboard',
  'Verrouiller lorsque la fenêtre perd le focus': 'Lock when the window loses focus',
  'Verrouiller lorsque l’onglet passe en arrière-plan':
    'Lock when the tab goes to the background',
  'Zone dangereuse': 'Danger zone',
  'en clair': 'in clear',
  'et clé transmis séparément.': 'and key transmitted separately.',

  // ItemDialog
  'Adresses': 'Addresses',
  'Code 2FA': '2FA code',
  'Coffre': 'Vault',
  'Marquer comme favori': 'Mark as favorite',
  'Séparées par des virgules.': 'Separated by commas.',
  'Type': 'Type',
  'Étiquettes': 'Tags',
  'Aucune échéance dans les 60 prochains jours.': 'No expiry in the next 60 days.',
  Coffres: 'Vaults',
  'Les 60 prochains jours.': 'The next 60 days.',
  'Les signaux faibles de votre coffre, classés par priorité.':
    'Weak signals in your vault, sorted by priority.',
  'Les éléments qui exposent le plus votre coffre.':
    'The items that expose your vault the most.',
  'Points d’attention': 'Points of attention',
  'Bienvenue dans votre coffre.': 'Welcome to your vault.',
  'Ajoutez votre première connexion pour voir apparaître votre santé de sécurité, vos échéances et vos éléments récents.':
    'Add your first login to see your security health, expiries and recent items appear.',
  'Actions de sécurité': 'Security actions',
  'Les signaux qui demandent votre attention, par priorité.':
    'The signals that need your attention, in priority order.',
  'Voir le bilan de sécurité': 'View the security review',
  Récents: 'Recent',
  'Santé du coffre': 'Vault health',
  'Vos derniers éléments utilisés.': 'Your most recently used items.',
  'Vos éléments récemment ouverts apparaîtront ici.':
    'Your recently opened items will appear here.',
  'Votre bibliothèque locale.': 'Your local library.',
  'Vue d’ensemble': 'Overview',
  'À traiter en priorité': 'Priority items',
  Échéances: 'Expiries',
  'Coffre local': 'Local vault',
  'Emplacement des sauvegardes': 'Backup location',
  'Généré le': 'Generated on',
  'Identifiant du coffre': 'Vault ID',
  'Mode d’emploi': 'Instructions',
  'Mot de passe maître actuel (à écrire à la main)':
    'Current master password (write by hand)',
  'Mots à recopier ou à scanner :': 'Words to copy or scan:',
  'Nombre total de parts (n)': 'Total shares (n)',
  'Parts nécessaires (k)': 'Required shares (k)',
  'Personnes dépositaires des parts': 'Share custodians',
  'QR en cours…': 'QR pending…',
  'À remettre à :': 'Give to:',
  'Clé de partage (à dicter ou scanner)': 'Share key (dictate or scan)',
  'Expiration du partage': 'Share expiry',
  'Fichier à transmettre': 'File to send',
  'Le fichier': 'The file',
  'Second QR code : la clé, à transmettre séparément.':
    'Second QR code: the key, to send separately.',
  'Conflits archivés :': 'Archived conflicts:',
  'Dernière synchronisation :': 'Last sync:',
  'Dossier :': 'Folder:',
  'Dossier partagé': 'Shared folder',
  'Fichier de cet appareil :': 'This device’s file:',
  Synchronisation: 'Synchronization',
  Espace: 'Space',
  'Point ( . )': 'Dot ( . )',
  Séparateur: 'Separator',
  'Tiret ( - )': 'Hyphen ( - )',
  'Tiret bas ( _ )': 'Underscore ( _ )',
  'Confirmer le mot de passe': 'Confirm password',
  'Nouveau mot de passe maître': 'New master password',
  'Aucune version enregistrée': 'No saved version',
  'Déchiffrement de l’historique…': 'Decrypting history…',
  'J’ai noté la phrase.': 'I have written down the phrase.',
  'Nom du coffre': 'Vault name',
  'Statistiques du coffre': 'Vault statistics',
  'Type de secret': 'Secret type',
  Historique: 'History',
  'Restaurer cette version ?': 'Restore this version?',
  Restaurer: 'Restore',
  'Associer l’extension navigateur': 'Pair the browser extension',
  'Mots de la part, ou contenu du QR code': 'Share words, or QR code content',
  'Partager hors ligne': 'Share offline',
  'Copier le code TOTP': 'Copy TOTP code',
  'Impossible de copier le code': 'Unable to copy the code',
  'Ouvrir le menu': 'Open menu',
  'Ex. Travail': 'e.g. Work',
  'Importer une base KeePass (KDBX 4)': 'Import a KeePass database (KDBX 4)',
  'Fichier .kdbx, mot de passe et éventuel fichier de clé.':
    'A .kdbx file, its password and an optional key file.',
  'Fichier KDBX': 'KDBX file',
  'Fichier trop volumineux (100 Mo maximum)': 'File too large (100 MB maximum)',
  'Fichier de clé (optionnel)': 'Key file (optional)',
  'Importer la base KDBX': 'Import KDBX database',
  'Import KDBX en cours…': 'Importing KDBX…',
  'Base KDBX importée': 'KDBX database imported',
  'Import KDBX impossible': 'KDBX import failed',
  'Exporter en KDBX': 'Export to KDBX',
  'Exporter en CXF': 'Export to CXF',
  'Export CXF téléchargé': 'CXF export downloaded',
  'Format de portabilité FIDO pour les mots de passe et les passkeys.':
    'FIDO portability format for passwords and passkeys.',
  'Le fichier CXF n’est pas chiffré : il contient vos mots de passe et les clés privées de vos passkeys en clair.':
    'The CXF file is not encrypted: it contains your passwords and passkey private keys in clear text.',
  'Transférez-le uniquement vers un gestionnaire de confiance, puis supprimez-le. Les pièces jointes ne sont pas incluses.':
    'Transfer it only to a trusted manager, then delete it. Attachments are not included.',
  'Je comprends que ce fichier contient des secrets en clair et je le stocke en conséquence.':
    'I understand this file contains clear-text secrets and will store it accordingly.',
  'Exporter le fichier CXF': 'Export the CXF file',
  '{count} élément(s) actif(s), dont {passkeys} passkey(s).':
    '{count} active item(s), including {passkeys} passkey(s).',
  'Une base KeePass 4 chiffrée avec un mot de passe dédié.':
    'A KeePass 4 database encrypted with a dedicated password.',
  'Mot de passe KDBX': 'KDBX password',
  'Mot de passe de l’export Bitwarden': 'Bitwarden export password',
  'Mot de passe dédié choisi lors de l’export dans Bitwarden, distinct du mot de passe maître de ce coffre. Le fichier est déchiffré ici, en mémoire seulement.':
    'Dedicated password chosen when exporting from Bitwarden, distinct from this vault’s master password. The file is decrypted here, in memory only.',
  'Lire l’export protégé': 'Read the protected export',
  'Déchiffrement…': 'Decrypting…',
  'Lecture de l’export Bitwarden impossible': 'Could not read the Bitwarden export',
  'Export Bitwarden lié au compte : Coffre ne peut pas le lire. Dans Bitwarden, choisissez plutôt l’export JSON protégé par un mot de passe dédié.':
    'Bitwarden account-linked export: Coffre cannot read it. In Bitwarden, choose the JSON export protected by a dedicated password instead.',
  '8 caractères minimum': 'At least 8 characters',
  'Répétez le mot de passe': 'Repeat the password',
  Annuler: 'Cancel',
  'Le fichier .kdbx contient tous les éléments actifs. Les pièces jointes et l’historique ne sont pas inclus.':
    'The .kdbx file contains all active items. Attachments and history are not included.',
  Exporter: 'Export',
  'Export en cours…': 'Exporting…',
  'Mot de passe trop court (8 caractères minimum).':
    'Password too short (at least 8 characters).',
  'Les mots de passe ne correspondent pas.': 'The passwords do not match.',
  'Export KDBX impossible': 'KDBX export failed',
  'Base KDBX exportée': 'KDBX database exported',
  'Service d’alias indisponible': 'Alias service unavailable',
  'Service d’alias (optionnel)': 'Alias service (optional)',
  'Clé API': 'API key',
  'Générer via le service': 'Generate via service',
  'La clé API n’est utilisée que pour cette requête et n’est pas enregistrée.':
    'The API key is only used for this request and is not stored.',
  'Alias e-mail': 'Email alias',
  'Enregistrer la clé chiffrée dans le coffre': 'Save the key encrypted in the vault',
  'Une clé est déjà enregistrée pour ce service.': 'A key is already saved for this service.',
  'La clé n’est pas enregistrée sauf si vous cochez la case.': 'The key is not saved unless you check the box.',
  SimpleLogin: 'SimpleLogin',
  'addy.io': 'addy.io',
  'Génère une adresse « plus » ou catch-all sans contacter de service.':
    'Generate a plus or catch-all address without contacting any service.',
  'prenom@domaine.fr': 'name@domain.com',
  'Adresse e-mail de base': 'Base email address',
  'Adresse e-mail de base invalide': 'Invalid base email address',
  Mode: 'Mode',
  'Adresse « plus » (prenom+site@domaine)': 'Plus address (name+site@domain)',
  'Catch-all sur mon domaine (site@domaine)': 'Catch-all on my domain (site@domain)',
  'Étiquette du site': 'Site tag',
  'Régénérer l’étiquette': 'Regenerate tag',
  'Utiliser cet alias': 'Use this alias',
  'Alias e-mail enregistré': 'Email alias saved',
  'Alias e-mail impossible': 'Email alias failed',
  'Saisie automatique': 'Auto-type',
  'Saisie…': 'Typing…',
  'Aucune connexion disponible.': 'No login available.',
  'Coffre va masquer sa fenêtre puis taper la séquence dans l’application active.':
    'Coffre will hide its window, then type the sequence into the active application.',
  'Activez la fenêtre cible avant la fin du compte à rebours.':
    'Focus the target window before the countdown ends.',
  'Saisie automatique effectuée.': 'Auto-type completed.',
  'Saisie automatique impossible.': 'Auto-type failed.',
  Séquence: 'Sequence',
  'Après le démarrage, activez la fenêtre cible. La saisie est annulée si le focus change en cours de route.':
    'After starting, focus the target window. Typing is cancelled if focus changes.',
  'Séquence de saisie automatique': 'Auto-type sequence',
  'Laissez vide pour utiliser la séquence par défaut. Jetons : {USERNAME}, {PASSWORD}, {TOTP}, {TAB}, {ENTER}, {SPACE}, {BACKSPACE}, {ESC}, {DELAY 500} et {{ / }} pour des accolades littérales.':
    'Leave empty to use the default sequence. Tokens: {USERNAME}, {PASSWORD}, {TOTP}, {TAB}, {ENTER}, {SPACE}, {BACKSPACE}, {ESC}, {DELAY 500}, and {{ / }} for literal braces.',
  'Séquence de saisie trop longue.': 'Input sequence too long.',
  'Jeton de saisie non terminé.': 'Unfinished input token.',
  'Délai supérieur à 60 secondes.': 'Delay exceeds 60 seconds.',
  'Délai invalide : {token}': 'Invalid delay: {token}',
  'Jeton de saisie inconnu : {token}': 'Unknown input token: {token}',
  Démarrer: 'Start',
  'Journal d’activité': 'Activity log',
  'Événements sensibles conservés chiffrés dans le coffre. Utile pour repérer un usage inattendu.':
    'Sensitive events kept encrypted in the vault. Useful to spot unexpected use.',
  'Événements récents': 'Recent events',
  'événement(s)': 'event(s)',
  'Aucun événement enregistré.': 'No events recorded.',
  'Exporter le journal': 'Export the log',
  Déverrouillage: 'Unlock',
  'Échec de déverrouillage': 'Unlock failure',
  Verrouillage: 'Lock',
  Export: 'Export',
  'Changement de mot de passe': 'Password change',
  'Changement de récupération': 'Recovery change',
  Appairage: 'Pairing',
  Partage: 'Share',
  'Remplissage par l’extension': 'Extension fill',
  'Accès par le CLI': 'CLI access',
  'Associer le CLI Coffre': 'Pair the Coffre CLI',
  'Le CLI Coffre demande à se connecter à ce coffre.':
    'The Coffre CLI asks to connect to this vault.',
  'Empreinte du CLI': 'CLI fingerprint',
  'Avertissement anti-hameçonnage': 'Phishing warning',
  'Agent SSH': 'SSH agent',
  Appel: 'Phone call',
  'Clé matérielle': 'Hardware key',
  Application: 'App',
  Matériel: 'Hardware',
  '2FA disponible': '2FA available',
  Documentation: 'Documentation',
  'Passkey disponible': 'Passkey available',
  'Passkey d’abord sur ce site': 'Passkey first on this site',
  'Passkey sur ce site': 'Passkey on this site',
  'Je me connecte avec': 'I sign in with',
  'Identifiant absent': 'Username missing',
  'Site absent': 'Site missing',
  'Non renseigné': 'Not provided',
  'Passkey, mot de passe, Continuer avec Google…':
    'Passkey, password, Continue with Google…',
  'Affiché dans le menu et la popup de l’extension, sans jamais bloquer la saisie.':
    'Shown in the extension menu and popup, without ever blocking entry.',
  'Continuer avec Google': 'Continue with Google',
  'Continuer avec Apple': 'Continue with Apple',
  'Code reçu par e-mail': 'Code sent by email',
  'Ce site accepte les passkeys.': 'This site supports passkeys.',
  'Créer une passkey': 'Create a passkey',
  'Sans double authentification': 'No two-factor authentication',
  'Le compte dépend du seul mot de passe': 'The account relies on its password alone',
  'Sites sans HTTPS': 'Sites without HTTPS',
  'Sites trompeurs': 'Misleading sites',
  'Adresse qui imite un site connu': 'Address imitating a known site',
  'URL servie en clair sur le réseau': 'URL sent in clear text over the network',
  'Connexion sans mot de passe possible': 'Passwordless sign-in is possible',
  Aperçu: 'Preview',
  'Aperçu impossible': 'Preview failed',
  'Aperçu en mémoire, sans écriture en clair sur le disque.':
    'In-memory preview, without writing clear text to disk.',
  'Aperçu tronqué aux 2 premiers Mo.':
    'Preview truncated to the first 2 MB.',
  'Choisir un document volumineux': 'Choose a large document',
  'Document chiffré ajouté': 'Encrypted document added',
  'Ajout du document impossible': 'Unable to add document',
  'Document volumineux': 'Large document',
  'Aucun coffre de destination disponible.': 'No destination vault available.',
  'Élément créé depuis le modèle.': 'Item created from template.',
  'Création impossible.': 'Creation failed.',
  'Créer un élément depuis {name}': 'Create an item from {name}',
  'Modèle mis à jour.': 'Template updated.',
  'Modèle créé.': 'Template created.',
  'Enregistrement impossible.': 'Saving failed.',
  'Modèle supprimé.': 'Template deleted.',
  'Modèles d’éléments': 'Item templates',
  'Définissez vos propres types d’éléments. Les modèles sont chiffrés dans le coffre et synchronisés avec lui.':
    'Define your own item types. Templates are encrypted in the vault and synced with it.',
  'Modifier le modèle': 'Edit template',
  'Nouveau modèle': 'New template',
  'Jusqu’à 30 champs par modèle.': 'Up to 30 fields per template.',
  'Créer un modèle': 'Create a template',
  'Nom du modèle': 'Template name',
  'Icône': 'Icon',
  'Libellé du champ': 'Field label',
  'Type du champ': 'Field type',
  'Remplissable': 'Fillable',
  'Supprimer le champ': 'Delete field',
  'Enregistrer le modèle': 'Save template',
  'Modèles enregistrés': 'Saved templates',
  'modèle(s)': 'template(s)',
  'champ(s)': 'field(s)',
  'Modifier {name}': 'Edit {name}',
  'Supprimer {name}': 'Delete {name}',
  Texte: 'Text',
  Secret: 'Secret',
  Date: 'Date',
  'Texte long': 'Long text',
  'Mode voyage activé.': 'Travel mode enabled.',
  'Activation impossible.': 'Enabling failed.',
  'Mode voyage désactivé avec des conflits archivés.':
    'Travel mode disabled with archived conflicts.',
  'Mode voyage désactivé, coffres restaurés.':
    'Travel mode disabled, vaults restored.',
  'Désactivation impossible.': 'Disabling failed.',
  'Mode voyage': 'Travel mode',
  'Retire de cet appareil les coffres qui ne sont pas sûrs pour le voyage. Ils seront restaurés depuis la synchronisation à la désactivation.':
    'Removes vaults that are not travel-safe from this device. They are restored from sync when travel mode is disabled.',
  'Cochez les coffres à conserver pendant le voyage. Les autres seront retirés du fichier local, pas seulement masqués.':
    'Select the vaults to keep during travel. The others are removed from the local file, not just hidden.',
  'élément(s)': 'item(s)',
  'Activer le mode voyage': 'Enable travel mode',
  'Coffres conservés sur cet appareil :': 'Vaults kept on this device:',
  'Les autres coffres ne sont plus dans le fichier local. Cette protection vise l’inspection de l’appareil, pas une contrainte exercée sur la personne.':
    'The other vaults are no longer in the local file. This protects against device inspection, not against coercion.',
  'Configurez une synchronisation par dossier avant de désactiver le mode voyage.':
    'Configure folder sync before disabling travel mode.',
  'Mot de passe maître actuel': 'Current master password',
  'Mot de passe maître de l’autre appareil': 'Other device’s master password',
  'Désactiver et restaurer les coffres': 'Disable and restore vaults',
  'Découverte impossible.': 'Discovery failed.',
  'Découvrir les appareils': 'Discover devices',
  'Adresse du pair mise à jour.': 'Peer address updated.',
  'Mise à jour impossible.': 'Update failed.',
  'Mettre à jour l’adresse': 'Update address',
  'Blobs orphelins supprimés.': 'Orphan blobs deleted.',
  'Nettoyage impossible.': 'Cleanup failed.',
  'Documents chiffrés': 'Encrypted documents',
  'blob(s)': 'blob(s)',
  'Supprimer {count} blob(s) orphelin(s)': 'Delete {count} orphan blob(s)',
  'Réseau local indisponible.': 'Local network unavailable.',
  'Appareil appairé.': 'Device paired.',
  'Appairage impossible.': 'Pairing failed.',
  'Code d’appairage prêt. Il expire dans deux minutes.':
    'Pairing code ready. It expires in two minutes.',
  'Synchronisation locale terminée avec des conflits archivés.':
    'Local sync completed with archived conflicts.',
  'Synchronisation locale terminée.': 'Local sync completed.',
  'Synchronisation locale impossible.': 'Local sync failed.',
  'Fichier reçu de {name} ({count} blob(s)).': 'File received from {name} ({count} blob(s)).',
  'Réception impossible.': 'Receiving failed.',
  'Suppression impossible.': 'Deletion failed.',
  'Code copié.': 'Code copied.',
  'Copie impossible.': 'Copy failed.',
  'Synchronisation locale': 'Local sync',
  'Appareils sur le même réseau Wi-Fi, sans serveur ni Internet. Le port n’est ouvert que pendant une réception.':
    'Devices on the same Wi-Fi network, with no server or Internet. The port is only open while receiving.',
  'Empreinte de cet appareil': 'This device’s fingerprint',
  'Empreinte de l’extension': 'Extension fingerprint',
  'Une extension demande à se connecter à ce coffre via l’application Web.':
    'An extension is asking to connect to this vault via the web app.',
  'Changer l’adresse Web dans l’extension exigera un nouvel appairage.':
    'Changing the web address in the extension will require pairing again.',
  'La clé d’appairage n’a pas pu être enregistrée.':
    'The pairing key could not be saved.',
  'Nom de cet appareil': 'This device’s name',
  'Créer un code d’appairage': 'Create a pairing code',
  'Recevoir une synchronisation': 'Receive a sync',
  'Recevoir ou partager une synchronisation': 'Receive or share a sync',
  'Coffre envoyé à un nouvel appareil.': 'Vault sent to a new device.',
  Refuser: 'Decline',
  'Autoriser l’extension': 'Authorize the extension',
  'Association…': 'Pairing…',
  'Vérifiez que le code et l’empreinte affichés dans l’extension sont identiques, puis autorisez l’accès. L’extension pourra demander des identifiants uniquement lorsque ce coffre est déverrouillé.':
    'Check that the code and fingerprint shown in the extension match, then authorize access. The extension will only be able to request credentials while this vault is unlocked.',
  'Vérifiez que le code et les deux empreintes affichés dans l’extension sont identiques à ceux-ci, puis autorisez l’accès. Comparer le seul code ne suffit pas. L’extension pourra demander des identifiants uniquement lorsque ce coffre est déverrouillé.':
    'Check that the code and both fingerprints shown in the extension match these, then authorize access. Comparing the code alone is not enough. The extension will only be able to request credentials while this vault is unlocked.',
  'Vérifiez que le code et les deux empreintes affichés dans le terminal sont identiques à ceux-ci, puis autorisez l’accès. Comparer le seul code ne suffit pas. Le CLI pourra lister les éléments et révéler le champ demandé d’un élément uniquement lorsque ce coffre est déverrouillé ; chaque révélation est journalisée. Il ne reçoit jamais le mot de passe maître.':
    'Check that the code and both fingerprints shown in the terminal match these, then authorize access. Comparing the code alone is not enough. The CLI will be able to list items and reveal the requested field of an item only while this vault is unlocked; each reveal is logged. It never receives the master password.',
  'Restaurer l’appairage existant': 'Restore the existing pairing',
  'L’extension a perdu sa copie de la clé d’appairage. La clé existante lui sera renvoyée chiffrée ; les autres contextes déjà associés ne sont pas invalidés.':
    'The extension has lost its copy of the pairing key. The existing key will be sent back encrypted; other contexts that are already paired are not invalidated.',
  'Restauration…': 'Restoring…',
  'Empreinte de l’application': 'Application fingerprint',
  'Extension déclarée (indicatif seulement, non authentifié)':
    'Declared extension (indicative only, not authenticated)',
  'Code d’appairage': 'Pairing code',
  'Scannez ce code ou copiez-le sur l’autre appareil.':
    'Scan this code or copy it to the other device.',
  'Copier le code': 'Copy code',
  'coffre-lan://pair/…': 'coffre-lan://pair/…',
  'Rejoindre avec un code': 'Join with a code',
  'Appairer cet appareil': 'Pair this device',
  'Appareil sans nom': 'Unnamed device',
  Synchroniser: 'Sync',
  'Oublier cet appareil': 'Forget this device',
  'Adopter le nouveau mot de passe': 'Adopt the new password',
  'Créer un coffre': 'Create a vault',
  'Code TOTP copié': 'TOTP code copied',
  'Phrase copiée': 'Phrase copied',
  'Phrase de récupération supprimée': 'Recovery phrase removed',
  'Une seconde clé, optionnelle, pour retrouver l’accès sans le mot de passe maître.':
    'An optional second key to regain access without the master password.',
  'Dossier de synchronisation configuré.': 'Sync folder configured.',
  'Synchronisation terminée.': 'Synchronization complete.',
  'Serveur WebDAV (votre stockage)': 'WebDAV server (your storage)',
  'Synchronisez via votre propre serveur WebDAV. Coffre y écrit un sous-dossier Coffre/<identifiant>/ ; aucun serveur Coffre n’intervient et le fichier envoyé reste chiffré.':
    'Sync through your own WebDAV server. Coffre writes a Coffre/<id>/ subfolder there; no Coffre server is involved and the uploaded file stays encrypted.',
  'La synchronisation WebDAV est disponible dans l’application desktop.':
    'WebDAV sync is available in the desktop app.',
  'Saisissez l’URL de base de votre serveur WebDAV (HTTPS requis, HTTP uniquement en local pour les tests). Vos identifiants sont chiffrés dans le coffre et ne sont jamais envoyés ailleurs qu’à ce serveur.':
    'Enter your WebDAV server base URL (HTTPS required, HTTP on loopback only for testing). Your credentials are encrypted inside the vault and are never sent anywhere but to this server.',
  'URL du serveur': 'Server URL',
  'Mot de passe du serveur': 'Server password',
  'Tester la connexion': 'Test connection',
  'Activer la synchronisation WebDAV': 'Enable WebDAV sync',
  'Connexion WebDAV réussie.': 'WebDAV connection succeeded.',
  'Synchronisation WebDAV configurée.': 'WebDAV sync configured.',
  'Serveur Nextcloud (votre stockage)': 'Nextcloud server (your storage)',
  'Synchronisez via votre instance Nextcloud en WebDAV : Coffre y écrit le même sous-dossier Coffre/<identifiant>/, avec le même moteur que le WebDAV ci-dessus. Le fichier envoyé reste chiffré.':
    'Sync through your Nextcloud instance over WebDAV: Coffre writes the same Coffre/<id>/ subfolder there, using the same engine as WebDAV above. The uploaded file stays encrypted.',
  'La synchronisation Nextcloud est disponible dans l’application desktop.':
    'Nextcloud sync is available in the desktop app.',
  'Créez un mot de passe d’application dans les réglages de sécurité de votre Nextcloud, puis saisissez l’URL du serveur. Coffre utilise /remote.php/dav/files/<identifiant>/ ; vos identifiants sont chiffrés dans le coffre, comme pour le WebDAV, et rien n’est envoyé tant que vous ne testez pas ou n’activez pas la synchronisation.':
    'Create an app password in your Nextcloud security settings, then enter the server URL. Coffre uses /remote.php/dav/files/<username>/; your credentials are encrypted inside the vault, as for WebDAV, and nothing is sent until you test or enable sync.',
  'URL du serveur Nextcloud': 'Nextcloud server URL',
  'Identifiant Nextcloud': 'Nextcloud username',
  'Mot de passe d’application Nextcloud': 'Nextcloud app password',
  'Activer la synchronisation Nextcloud': 'Enable Nextcloud sync',
  'Connexion Nextcloud réussie.': 'Nextcloud connection succeeded.',
  'Synchronisation Nextcloud configurée.': 'Nextcloud sync configured.',
  'Une synchronisation Nextcloud est déjà configurée pour ce coffre (voir la section Nextcloud ci-dessous).':
    'Nextcloud sync is already configured for this vault (see the Nextcloud section below).',
  'Une synchronisation WebDAV est déjà configurée pour ce coffre. Désactivez-la pour configurer Nextcloud à la place.':
    'WebDAV sync is already configured for this vault. Disable it to configure Nextcloud instead.',
  'https://cloud.example.com/': 'https://cloud.example.com/',
  'URL :': 'URL:',
  'https://dav.example.com/': 'https://dav.example.com/',
  'Identifiant :': 'Username:',
  'Synchronisation désactivée pour ce coffre.': 'Synchronization disabled for this vault.',
  'Désactiver la synchronisation ?': 'Disable synchronization?',
  'Le fichier de cet appareil reste dans le dossier, mais Coffre ne le lira ni ne l’écrira plus.':
    'This device’s file stays in the folder, but Coffre will no longer read or write it.',
  Désactiver: 'Disable',
  'Clé de partage copiée': 'Share key copied',
  'La copie automatique a échoué ; notez les mots à la main.':
    'Automatic copy failed; write down the words by hand.',
  'Un fichier chiffré et une clé séparée, à transmettre par deux canaux différents.':
    'An encrypted file and a separate key, to be sent through two different channels.',
  'Version restaurée': 'Version restored',
  'Coffre créé': 'Vault created',
  'Coffre renommé': 'Vault renamed',
  'La copie automatique a échoué ; recopiez les mots à la main.':
    'Automatic copy failed; copy the words by hand.',
  'Un document papier pour reconstituer la clé de récupération avec plusieurs personnes de confiance.':
    'A paper document to reconstruct the recovery key with several trusted people.',
  'Valeur copiée': 'Value copied',
  Générateur: 'Generator',
  'Modèle par site': 'Per-site model',
  'Site (domaine)': 'Site (domain)',
  'Appliquer': 'Apply',
  'Domaine invalide : saisissez un domaine valide, par exemple exemple.com': 'Invalid domain: enter a valid domain, for example exemple.com',
  'Limite de {max} modèles atteinte : supprimez un modèle avant d’enregistrer un autre': 'Limit of {max} site models reached: delete a model before saving another',
  'Modèle enregistré pour {domain}': 'Model saved for {domain}',
  'Modèle supprimé pour {domain}': 'Model deleted for {domain}',
  'Aucun modèle': 'No template',
  'Modèles livrés': 'Built-in templates',
  'Mes modèles': 'My templates',
  'Note de réunion': 'Meeting note',
  'Compte de développement': 'Development account',
  'Abonnement logiciel': 'Software subscription',
  'Enregistrer comme modèle': 'Save as template',
  'Créer un modèle local': 'Create a local template',
  'Le modèle pré-remplit la structure : type, étiquettes, champs et squelette de note. Aucune valeur n’est reprise.': 'The template pre-fills the structure: type, tags, fields and note skeleton. No value is copied.',
  'Structure seule : type, étiquettes, champs personnalisés et squelette de note. Les valeurs secrètes (mot de passe, TOTP, carte, valeurs de champs) ne sont pas reprises ; le nom, les étiquettes, les libellés et le squelette de note sont conservés tels quels dans les réglages locaux de cet appareil — n’y mettez aucun secret. Le modèle reste sur cet appareil, sans synchronisation.': "Structure only: type, tags, custom fields and note skeleton. Secret values (password, TOTP, card, field values) are not carried over; the name, tags, labels and note skeleton are kept as-is in this device's local settings — do not put any secret in them. The template stays on this device, without sync.",
  'Modèle enregistré sur cet appareil. Aucune valeur secrète n’a été reprise ; squelette, étiquettes et libellés sont conservés tels quels.': 'Template saved on this device. No secret value was carried over; skeleton, tags and labels are kept as-is.',
  'Les éléments passkey ne peuvent pas être enregistrés comme modèles locaux.': 'Passkey items cannot be saved as local templates.',
  'Limite de {max} modèles locaux atteinte : supprimez un modèle dans Réglages → Modèles avant d’enregistrer un autre': 'Limit of {max} local templates reached: delete a template in Settings → Templates before saving another',
  'Nom du modèle invalide : saisissez un nom (80 caractères maximum)': 'Invalid template name: enter a name (80 characters maximum)',
  'Modèles locaux de cet appareil': 'Local templates on this device',
  'Les modèles locaux ne contiennent que des structures, sans aucune valeur. Ils ne sont pas synchronisés et servent à pré-remplir le formulaire de création.': 'Local templates contain structures only, with no values. They are not synced and are used to pre-fill the creation form.',
  'Aucun modèle local enregistré.': 'No local template saved.',
  'Supprimer le modèle local {name}': 'Delete local template {name}',
  'Enregistrer comme modèle de ce site': 'Save as this site’s model',
  'Remplacer le modèle de ce site': 'Replace this site’s model',
  'Supprimer le modèle': 'Delete model',
  'Appliquer le modèle de {domain}': 'Apply the model for {domain}',
  'Supprimer le modèle de {domain}': 'Delete the model for {domain}',
  'Liste complète des suffixes publics indisponible : modèle non enregistré':
    'Full public suffix list unavailable: model not saved',
  'Généré localement avec le générateur cryptographique du navigateur.':
    'Generated locally with the browser’s cryptographic generator.',
  'Copier la valeur générée': 'Copy the generated value',
  'Méthode de récupération': 'Recovery method',
  'Une extension demande à se connecter à ce coffre.':
    'An extension is requesting access to this vault.',
  'Pièce jointe supprimée': 'Attachment deleted',
  'Pièce jointe téléchargée': 'Attachment downloaded',
  'Presse-papiers effacé': 'Clipboard cleared',
  'Impossible de copier': 'Unable to copy',
  'Élément enregistré': 'Item saved',
  'Élément créé': 'Item created',
  'Impossible de modifier le favori': 'Unable to change favorite',
  'Élément déplacé dans la corbeille': 'Item moved to trash',
  'Élément restauré': 'Item restored',
  'Élément supprimé définitivement': 'Item permanently deleted',
  'Mot de passe remplacé': 'Password replaced',
  'Duplication impossible': 'Duplication failed',
  'Déplacement impossible': 'Move failed',
  'Retirer des favoris': 'Remove from favorites',
  'Ajouter aux favoris': 'Add to favorites',
  'Plus d’actions': 'More actions',
  'Type d’élément': 'Item type',
  'travail, perso': 'work, personal',
  'email ou nom d’utilisateur': 'email or username',
  'Saisissez votre mot de passe': 'Enter your password',
  'Générer un mot de passe': 'Generate a password',
  'Retirer l’adresse': 'Remove address',
  'Nom sur la carte': 'Name on card',
  'Optionnel': 'Optional',
  'Informations complémentaires…': 'Additional information…',
  'Nom du champ': 'Field name',
  'Nom du champ personnalisé': 'Custom field name',
  'Type du champ personnalisé': 'Custom field type',
  'Valeur': 'Value',
  'Actions de l’élément': 'Item actions',
  'Déplacer vers la corbeille ?': 'Move to trash?',
  'Mettre à la corbeille': 'Move to trash',
  'Supprimer définitivement ?': 'Delete permanently?',
  'Supprimer cette pièce jointe ?': 'Delete this attachment?',
  'Télécharger': 'Download',
  'Ajouter un champ': 'Add a field',
  'Ajouter une adresse': 'Add an address',
  'Ajouter une pièce jointe': 'Add an attachment',
  'Ajout de': 'Adding',
  'Annuler l’ajout': 'Cancel upload',
  'Les pièces jointes de cet élément dépasseraient 50 Mo.':
    'The attachments on this item would exceed 50 MB.',
  'Un élément ne peut pas contenir plus de 10 pièces jointes.':
    'An item cannot contain more than 10 attachments.',
  'Adresse': 'Address',
  'Adresse web': 'Web address',
  'Adresses du site': 'Site addresses',
  'Afficher le mot de passe': 'Show password',
  'Aucune pièce jointe.': 'No attachment.',
  'Aucune version enregistrée.': 'No saved version.',
  'Aucune adresse': 'No address',
  'Autres URL': 'Other URLs',
  'Carte bancaire': 'Bank card',
  'Champ personnalisé': 'Custom field',
  'Champs personnalisés': 'Custom fields',
  'Code PIN': 'PIN code',
  'Code TOTP (otpauth://)': 'TOTP code (otpauth://)',
  'Code postal': 'Postal code',
  'Commentaire': 'Comment',
  'Confirmer la suppression': 'Confirm deletion',
  'Copier': 'Copy',
  'Copié': 'Copied',
  'Créé le': 'Created on',
  'Date de naissance': 'Date of birth',
  'Déplacer vers': 'Move to',
  'Dernière modification': 'Last modified',
  'Dupliquer': 'Duplicate',
  'E-mail': 'Email',
  'Enregistrer': 'Save',
  'Enregistré': 'Saved',
  'Expiration': 'Expiry',
  'Expiration de la carte d’identité': 'Identity card expiry',
  'Expiration du passeport': 'Passport expiry',
  'Expiration du permis de conduire': 'Driving licence expiry',
  'Fermer': 'Close',
  'Générer': 'Generate',
  'Identifiant': 'Username',
  'Identité': 'Identity',
  'Masquer le mot de passe': 'Hide password',
  'Modifier': 'Edit',
  'Mot de passe': 'Password',
  'copié': 'copied',
  'Recherche rapide (raccourci global)': 'Quick search (global shortcut)',
  'Mini-fenêtre': 'Mini window',
  'Fenêtre principale (ancien comportement)': 'Main window (previous behaviour)',
  'La mini-fenêtre cherche et copie sans quitter votre application actuelle ; après une copie, elle reste ouverte pour une seconde copie.':
    'The mini window searches and copies without leaving your current app; after a copy, it stays open for a second copy.',
  'Mot de passe à changer': 'Password to change',
  'Nom': 'Last name',
  'Nom complet': 'Full name',
  'Notes': 'Notes',
  'Nouvel élément': 'New item',
  'Numéro': 'Number',
  'Numéro de carte': 'Card number',
  'Numéro de compte': 'Account number',
  'Routing / sort code': 'Routing / sort code',
  'IBAN': 'IBAN',
  'BIC / SWIFT': 'BIC / SWIFT',
  'Banque': 'Bank',
  'Agence': 'Branch',
  'Devise': 'Currency',
  'Titulaire du compte': 'Account holder',
  'Éléments associés': 'Related items',
  'Associer un élément': 'Link an item',
  Associer: 'Link',
  'Aucun élément associé.': 'No related item.',
  'Associations mises à jour': 'Links updated',
  'Retirer l’association': 'Remove link',
  'Reliez un compte mail, une identité ou un autre compte utilisé avec cet élément. Les associations apparaissent sur les deux fiches.':
    'Link an email account, an identity or another account used with this item. Links appear on both item pages.',
  'Les associations apparaissent sur les deux fiches. Les liens créés depuis un autre élément sont visibles ici en lecture seule.':
    'Links appear on both item pages. Links created from another item are shown here read-only.',
  'Rechercher un élément à associer': 'Search for an item to link',
  'Titre, identifiant, adresse…': 'Title, username, address…',
  'Aucun élément à associer.': 'No item to link.',
  'Éléments disponibles': 'Available items',
  Terminer: 'Done',
  'Identifiants de connexion (facultatif)': 'Login credentials (optional)',
  'Renseignez l’identifiant et le mot de passe du site bancaire ou du portail de la carte, ainsi que ses adresses.':
    'Enter the username and password for the bank website or card portal, along with its addresses.',
  'FR76 3000 6000 0112 3456 7890 189': 'FR76 3000 6000 0112 3456 7890 189',
  'AGRIFRPP': 'AGRIFRPP',
  'EUR': 'EUR',
  'Plus de types d’éléments': 'More item types',
  'Titulaire, banque, IBAN, BIC/SWIFT et coordonnées du compte.':
    'Account holder, bank, IBAN, BIC/SWIFT and account details.',
  'Pays': 'Country',
  'Pièces jointes': 'Attachments',
  'Prénom': 'First name',
  'Rappel d’échéance': 'Expiry reminder',
  'Date du rappel d’échéance': 'Reminder date',
  'Carte bancaire associée': 'Linked bank card',
  'Carte associée': 'Linked card',
  'Titulaire de la carte': 'Cardholder',
  'Formatage automatique': 'Automatic formatting',
  'Ajoute les séparateurs pendant la saisie des numéros.':
    'Adds separators while typing numbers.',
  'Formater automatiquement les numéros': 'Automatically format numbers',
  'IBAN par groupes de quatre, cartes bancaires, téléphones français et codes de routage. Les valeurs enregistrées restent nettoyées de la même façon.':
    'IBAN in groups of four, bank cards, French phone numbers and routing codes. Stored values are still cleaned the same way.',
  'Ajouter un champ prédéfini': 'Add a preset field',
  'Champ prédéfini…': 'Preset field…',
  'Optionnel. Un rappel apparaît soixante jours avant cette date.':
    'Optional. A reminder appears sixty days before this date.',
  'Cochez pour être rappelé de changer ce mot de passe. Le rappel apparaît soixante jours avant la date choisie.':
    'Tick to be reminded to change this password. The reminder appears sixty days before the chosen date.',
  'Facultatif. Renseignez la carte qui accompagne ce compte.':
    'Optional. Fill in the card linked to this account.',
  'Réseau': 'Network',
  'Réseau / type': 'Network / type',
  'Retirer': 'Remove',
  'Sans titre': 'Untitled',
  'Supprimer': 'Delete',
  'Supprimer définitivement': 'Delete permanently',
  'Téléphone': 'Phone',
  'Titre': 'Title',
  'Titulaire': 'Cardholder',
  'Valeur de': 'Value of',
  'Ville': 'City',
  'Voir': 'View',
  'À remettre à': 'Give to',
  'Choisir un fichier': 'Choose a file',
  'Changer sur le site': 'Change on the site',
  'Compléter': 'Complete',
  'Problème de sécurité': 'Security issue',
  'Favori': 'Favorite',
  'Supprimé le': 'Deleted on',
  'pièce jointe': 'attachment',
  'pièces jointes': 'attachments',
  'Clé de sécurité FIDO2': 'FIDO2 security key',
  'Déverrouillage par FIDO2/PRF, sans mot de passe.':
    'FIDO2/PRF unlock, without a password.',
  'Clé de sécurité configurée': 'Security key configured',
  'Clé de sécurité révoquée': 'Security key revoked',
  'Configuration de la clé de sécurité impossible':
    'Could not configure the security key',
  'Révocation de la clé de sécurité impossible':
    'Could not revoke the security key',
  'Révoquer la clé': 'Revoke key',
  'Configurer une clé': 'Configure a key',
  'Configuration…': 'Configuring…',
  'Révocation…': 'Revoking…',
  'Clé privée': 'Private key',
  'Clé publique': 'Public key',
  'Empreinte': 'Fingerprint',
  '-----BEGIN OPENSSH PRIVATE KEY-----': '-----BEGIN OPENSSH PRIVATE KEY-----',
  'ssh-ed25519 AAAA…': 'ssh-ed25519 AAAA…',
  'SHA256:…': 'SHA256:…',
  'SSID': 'SSID',
  'WPA/WPA2/WPA3': 'WPA/WPA2/WPA3',
  'WEP': 'WEP',
  'Sans mot de passe': 'No password',
  'Réseau masqué': 'Hidden network',
  'Oui': 'Yes',
  'Non': 'No',
  'QR code Wi-Fi': 'Wi-Fi QR code',
  'Afficher le QR code Wi-Fi': 'Show Wi-Fi QR code',
  'Masquer le QR code Wi-Fi': 'Hide Wi-Fi QR code',
  'Scannez ce code pour rejoindre le réseau.': 'Scan this code to join the network.',
  'Identifiant de clé': 'Key ID',
  'Environnement': 'Environment',
  'Point de terminaison': 'Endpoint',
  'Production': 'Production',
  'https://api.exemple.fr': 'https://api.example.com',
  'Clé de licence': 'License key',
  'Licencié à': 'Licensed to',
  'Version': 'Version',
  'Site web': 'Website',
  'Date d’achat': 'Purchase date',
  'XXXX-XXXX-XXXX-XXXX': 'XXXX-XXXX-XXXX-XXXX',
  'https://exemple.fr': 'https://example.com',
  'Type de document': 'Document type',
  'Émetteur': 'Issuer',
  'Numéro du document': 'Document number',
  'Date d’émission': 'Issue date',
  'Contrat': 'Contract',
  'Facture': 'Invoice',
  'Certificat': 'Certificate',
  'Autre': 'Other',
  'Pièce jointe principale': 'Primary attachment',
  'Règles du site appliquées :': 'Site rules applied:',
  'Identité de partage': 'Sharing identity',
  'Prépare le partage de coffres avec un contact de confiance.':
    'Prepare vault sharing with a trusted contact.',
  'Identité de partage créée': 'Sharing identity created',
  'Création de l’identité impossible': 'Could not create the identity',
  'Transmettez cette identité publique hors bande. Elle ne contient aucune clé privée.':
    'Share this public identity out of band. It contains no private key.',
  'Identité publique': 'Public identity',
  'Identité copiée': 'Identity copied',
  'Copier l’identité publique': 'Copy public identity',
  'Aucune identité de partage pour ce coffre.':
    'No sharing identity for this vault.',
  'Créer mon identité': 'Create my identity',
  'Créer un paquet de partage': 'Create a sharing package',
  'Coffre à partager': 'Vault to share',
  'Identités des membres (une par ligne)': 'Member identities (one per line)',
  'Collez une identité publique JSON par ligne': 'Paste one public identity JSON per line',
  'Générer le paquet': 'Generate package',
  'Génération du paquet impossible': 'Could not generate the package',
  'Paquet de partage': 'Sharing package',
  'Paquet de partage généré': 'Sharing package generated',
  'Paquet copié': 'Package copied',
  'Copier le paquet': 'Copy package',
  'Les rôles sont vérifiés à l’import ; l’écriture n’est pas encore restreinte par le rôle.':
    'Roles are verified on import; write access is not yet restricted by role.',
  'Le rôle signé est vérifié à l’import : un membre en lecture seule ne peut pas modifier ce coffre dans l’application.':
    'The signed role is verified on import: a read-only member cannot modify this vault in the app.',
  'Importer un coffre partagé': 'Import a shared vault',
  'Collez le paquet JSON reçu': 'Paste the received JSON package',
  'Nom du coffre importé': 'Imported vault name',
  'Importer le coffre': 'Import vault',
  'Coffre partagé importé': 'Shared vault imported',
  'Import du coffre impossible': 'Could not import the vault',
  'Le paquet complet contient les éléments chiffrés du coffre. Le paquet de clé seule n’ajoute que le coffre vide.':
    'The full package contains the vault’s encrypted items. The key-only package adds an empty vault.',
  'Générer le paquet complet': 'Generate full package',
  'Synchronisation par dossier': 'Folder sync',
  'Chaque membre dépose un bundle signé dans un dossier commun. Les fichiers restent chiffrés ; choisissez un dossier déjà synchronisé (iCloud Drive, Dropbox, Syncthing…).':
    'Each member drops a signed bundle into a shared folder. Files stay encrypted; choose a folder that is already synced (iCloud Drive, Dropbox, Syncthing…).',
  'jamais': 'never',
  'Synchroniser maintenant': 'Sync now',
  'Changer de dossier': 'Change folder',
  'Synchronisation automatique toutes les 60 secondes lorsque le coffre est déverrouillé.':
    'Automatic sync every 60 seconds while the vault is unlocked.',
  'Choisir un dossier': 'Choose a folder',
  'Choisir un dossier de partage': 'Choose a sharing folder',
  'Dossier de partage configuré.': 'Sharing folder configured.',
  'Configuration du dossier impossible.': 'Could not configure the folder.',
  'Synchronisation impossible.': 'Sync failed.',
  'Synchronisation du partage désactivée.': 'Sharing sync disabled.',
  'Paquet complet généré': 'Full package generated',
  'Lecture seule': 'Read-only',
  'Liens familiaux': 'Family links',
  'Famille': 'Family',
  'Enfant': 'Child',
  'Adolescent': 'Teenager',
  'Adulte': 'Adult',
  'Membre enfant': 'Child member',
  'Catégorie familiale': 'Family category',
  'Catégorie déclarative définie par l’administrateur épinglé. Elle ne donne aucun droit : seul le rôle signé du paquet compte, et un enfant est en lecture seule.':
    'Declarative category set by the pinned administrator. It grants no rights: only the signed package role counts, and a child is read-only.',
  'Aucun lien familial déclaré.': 'No family link declared.',
  'Déclarer le lien familial': 'Declare the family link',
  'Lien familial déclaré': 'Family link declared',
  'Lien familial retiré': 'Family link removed',
  'Déclaration du lien impossible.': 'Could not declare the link.',
  'Retrait du lien impossible.': 'Could not remove the link.',
  'Rôle des nouveaux membres': 'Role for new members',
  'Un enfant déclaré doit être en lecture seule ; un adolescent ou un adulte, en écriture.':
    'A declared child must be read-only; a teenager or adult must be able to write.',
  'Promouvoir en adolescent': 'Promote to teenager',
  'Rétrograder': 'Demote',
  'Déclarer adulte': 'Declare adult',
  'Membre promu en adolescent, nouveau paquet généré.':
    'Member promoted to teenager, new package generated.',
  'Membre rétrogradé, nouveau paquet généré.':
    'Member demoted, new package generated.',
  'Membre déclaré adulte, nouveau paquet généré.':
    'Member declared adult, new package generated.',
  'Changement de rôle impossible.': 'Could not change the role.',
  'Promouvoir, rétrograder ou déclarer adulte produit un nouveau paquet complet signé par l’administrateur épinglé, affiché dans « Créer un paquet de partage » : transmettez-le au membre concerné.':
    'Promoting, demoting or declaring an adult produces a new full package signed by the pinned administrator, shown under “Create a sharing package”: send it to the member concerned.',
  'Partage ponctuel impossible : ce coffre partagé est en lecture seule.':
    'One-off sharing is not possible: this shared vault is read-only.',
  'Membres du coffre': 'Vault members',
  'Aucun membre enregistré.': 'No members saved.',
  'Écriture': 'Write',
  'Lecture': 'Read',
  'Administrateur': 'Administrator',
  'Révoquer': 'Revoke',
  'Membre révoqué, nouveau paquet généré.':
    'Member revoked, new package generated.',
  'Un membre révoqué conserve l’ancienne clé pour les contenus déjà reçus.':
    'A revoked member keeps the old key for content already received.',
  'Révocation impossible.': 'Revocation failed.',
  'Accès d’urgence': 'Emergency access',
  'Enveloppe la clé maîtresse pour un contact de confiance.':
    'Wrap the master key for a trusted contact.',
  'Contact configuré le': 'Contact configured on',
  'Supprimer l’accès d’urgence': 'Remove emergency access',
  'Identité du contact': 'Contact identity',
  'Collez l’identité publique JSON du contact': 'Paste the contact’s public JSON identity',
  'Configurer l’accès d’urgence': 'Configure emergency access',
  'Accès d’urgence configuré': 'Emergency access configured',
  'Accès d’urgence supprimé': 'Emergency access removed',
  'Configuration impossible': 'Configuration failed',
  'Suppression impossible': 'Deletion failed',
  'Mode d’accès d’urgence': 'Emergency access mode',
  'Contact unique (immédiat)': 'Single contact (immediate)',
  'Shamir 2/3': 'Shamir 2/3',
  'Identités des contacts (une par ligne)': 'Contact identities (one per line)',
  'Contacts requis': 'Required contacts',
  'contacts requis pour ouvrir l’accès d’urgence':
    'contacts required to open emergency access',
  'Sans serveur, aucun délai ne peut être imposé : un accès immédiat s’ouvre dès que le contact possède le fichier et sa clé privée. En mode Shamir, le nombre de contacts configuré est requis.':
    'Without a server, no delay can be enforced: immediate access opens as soon as the contact holds the file and their private key. In Shamir mode, the configured number of contacts is required.',
  'Télécharger le paquet': 'Download package',
  'Fuites connues': 'Known breaches',
  'Surveillance optionnelle en k-anonymat.': 'Optional k-anonymity monitoring.',
  'Vérifier mes mots de passe dans les fuites connues (Have I Been Pwned)':
    'Check my passwords against known breaches (Have I Been Pwned)',
  'Mot de passe et code 2FA au même endroit':
    'Password and 2FA code in the same place',
  'Code 2FA et mot de passe au même endroit':
    '2FA code and password in the same place',
  'Signaler les connexions qui portent les deux facteurs dans le même élément.':
    'Flag logins that carry both factors in the same item.',
  'M’avertir quand un mot de passe et son code 2FA sont dans le même élément':
    'Warn me when a password and its 2FA code are in the same item',
  'Quand cette option est activée, la fiche d’une connexion portant à la fois un mot de passe et un secret TOTP affiche un avertissement explicite et propose de déplacer le seul code 2FA vers un autre coffre du même fichier. Le déplacement est confirmé avant exécution, ne montre jamais le secret, et le retrait reste réversible depuis l’historique de l’élément source. Le calcul du score de sécurité ne change pas.':
    'When this option is on, the detail view of a login carrying both a password and a TOTP secret shows an explicit warning and offers to move only the 2FA code to another vault in the same file. The move is confirmed before it runs, never shows the secret, and removing it from the source stays reversible from the source item history. The security score calculation does not change.',
  'Désactivé par défaut. Aucun signalement n’est affiché tant que l’option est éteinte.':
    'Off by default. Nothing is flagged while the option is off.',
  'Diagnostics locaux': 'Local diagnostics',
  'Instantané local à la demande, sans aucun envoi.':
    'On-demand local snapshot, never sent anywhere.',
  'Activer les diagnostics locaux': 'Enable local diagnostics',
  'Quand cette option est activée, le bouton ci-dessous génère un fichier JSON téléchargé localement sur votre appareil. Il ne contient qu’une liste fixe de champs non sensibles : version de l’application, plateforme, version du format du coffre ouvert, nombre de coffres, d’éléments, d’éléments en corbeille et de pièces jointes avec leur taille totale, et la seule présence de la phrase de récupération, de la clé de sécurité et de l’intégrité du fichier. Jamais de titres, d’identifiants, d’URL, de noms de fichiers, de chemins, de mots de passe ni de messages d’erreur. Aucun journal d’erreurs n’est joint : l’application n’en conserve pas en mémoire. Rien n’est envoyé sur le réseau, dans aucun cas.':
    'When this option is on, the button below generates a JSON file downloaded locally on your device. It contains only a fixed list of non-sensitive fields: application version, platform, vault format version of the open vault, counts of vaults, items, trashed items and attachments with their total size, and only the presence of the recovery phrase, the security key and file integrity. Never titles, usernames, URLs, file names, paths, passwords or error messages. No error log is attached: the application keeps none in memory. Nothing is sent over the network, in any case.',
  'Générer l’instantané': 'Generate snapshot',
  'Désactivé par défaut. L’instantané n’est généré que lorsque vous cliquez sur le bouton, et il n’est jamais envoyé.':
    'Off by default. The snapshot is generated only when you click the button, and it is never sent.',
  'Instantané de diagnostic téléchargé': 'Diagnostics snapshot downloaded',
  'Cette connexion conserve son mot de passe et le secret de son code 2FA dans le même élément : qui obtient ce coffre obtient les deux facteurs.':
    'This login keeps its password and its 2FA code secret in the same item: whoever gets this vault gets both factors.',
  'Déplacer le code 2FA vers un autre coffre': 'Move the 2FA code to another vault',
  'Créez un second coffre pour séparer le mot de passe et le code 2FA.':
    'Create a second vault to separate the password and the 2FA code.',
  'Déplacer le code 2FA de « {source} » vers « {cible} » ? Le retrait dans la source reste réversible depuis son historique.':
    'Move the 2FA code from “{source}” to “{cible}”? Removing it from the source stays reversible from its history.',
  'Confirmer le déplacement': 'Confirm move',
  'Historique du générateur': 'Generator history',
  'Les 50 derniers mots de passe générés restent chiffrés dans le coffre.':
    'The last 50 generated passwords stay encrypted in the vault.',
  Conservation: 'Retention',
  Désactivé: 'Disabled',
  '1 jour': '1 day',
  '7 jours': '7 days',
  '30 jours': '30 days',
  'Aucun mot de passe généré récemment.': 'No recently generated password.',
  'Sans domaine': 'No domain',
  Masquer: 'Hide',
  Afficher: 'Show',
  'Créer une connexion': 'Create a login',
  'Connexion générée': 'Generated login',
  'Connexion créée depuis l’historique': 'Login created from history',
  'Historique du générateur effacé': 'Generator history cleared',
  'Historique du générateur purgé': 'Generator history purged',
  'Les mots de passe générés restent chiffrés dans le coffre.':
    'Generated passwords stay encrypted in the vault.',
  'Secrets générés localement, jamais en clair.':
    'Secrets generated locally, never in clear text.',
  'entrée(s) disponible(s) dans l’historique.':
    'entry/entries available in history.',
  'Aucun coffre disponible': 'No vault available',
  'Création impossible': 'Creation failed',
  'Tout effacer': 'Clear all',
  'Régénérer': 'Regenerate',
  'Sauvegardes planifiées': 'Scheduled backups',
  'Sauvegarde planifiée': 'Scheduled backup',
  'Copies chiffrées du fichier .coffre dans un dossier choisi, même quand le coffre est verrouillé.':
    'Encrypted copies of the .coffre file in a chosen folder, even while the vault is locked.',
  'Sur le Web, Coffre ne peut pas écrire en arrière-plan : un rappel vous invite à exporter.':
    'On the Web, Coffre cannot write in the background: a reminder invites you to export.',
  'Le mode voyage suspend les sauvegardes planifiées pour ne pas écrire un coffre réduit par-dessus la rétention.':
    'Travel mode pauses scheduled backups so a reduced vault is not written over the retention set.',
  Fréquence: 'Frequency',
  Quotidienne: 'Daily',
  Hebdomadaire: 'Weekly',
  'Dossier cible': 'Target folder',
  'Choisir un dossier de sauvegarde': 'Choose a backup folder',
  'Dossier de sauvegarde configuré.': 'Backup folder configured.',
  'Impossible de choisir ce dossier.': 'Unable to choose this folder.',
  'Quotidiennes conservées': 'Daily backups kept',
  'Hebdomadaires conservées': 'Weekly backups kept',
  'Mensuelles conservées': 'Monthly backups kept',
  'Dernière sauvegarde :': 'Last backup:',
  'Aucune sauvegarde réussie pour le moment.': 'No successful backup yet.',
  'Sauvegarder maintenant': 'Back up now',
  'Tester la restauration': 'Test restore',
  'Aucune sauvegarde à tester.': 'No backup to test.',
  'Sauvegarde effectuée.': 'Backup completed.',
  'Aucune sauvegarde nécessaire.': 'No backup needed.',
  'Le dossier de sauvegarde est introuvable.': 'The backup folder cannot be found.',
  'Sauvegarde impossible.': 'Backup failed.',
  'Intégrité confirmée : {items} éléments (coffre courant : {current}).':
    'Integrity confirmed: {items} items (current vault: {current}).',
  'Vérification impossible. Saisissez le mot de passe de cette sauvegarde.':
    'Verification failed. Enter this backup’s password.',
  'Sauvegarde illisible ou corrompue.': 'Backup unreadable or corrupted.',
  'Test de restauration :': 'Restore test:',
  'Mot de passe de la sauvegarde': 'Backup password',
  Vérifier: 'Verify',
  Tester: 'Test',
  'Sauvegardes suspendues par le mode voyage.': 'Backups paused by travel mode.',
  'Le dossier de sauvegarde est introuvable (disque débranché ?).':
    'The backup folder cannot be found (drive disconnected?).',
  'Choisissez un dossier de sauvegarde.': 'Choose a backup folder.',
  'La dernière sauvegarde a échoué.': 'The last backup failed.',
  'Aucune sauvegarde planifiée n’a encore réussi.':
    'No scheduled backup has succeeded yet.',
  'La dernière sauvegarde date de plus de deux périodes.':
    'The last backup is more than two periods old.',
  'Pensez à exporter une sauvegarde manuelle.':
    'Remember to export a manual backup.',
  'Ajouter les codes': 'Add codes',
  'Ajouter un code': 'Add a code',
  'Aucun code détecté dans le texte.': 'No code detected in the text.',
  'Aucun code enregistré.': 'No code saved.',
  'Aucun code pour le moment.': 'No code yet.',
  'Ces codes sont déjà présents.': 'These codes are already present.',
  'Code de secours': 'Recovery code',
  'Codes de secours à renouveler': 'Recovery codes to renew',
  'Coller des codes de secours': 'Paste recovery codes',
  'Copier ce code': 'Copy this code',
  'Marquer ce code comme utilisé ?': 'Mark this code as used?',
  'Marquer utilisé': 'Mark used',
  'Mise à jour impossible': 'Update failed',
  'Changer le mot de passe': 'Change password',
  'Ouvrez la page de changement de mot de passe du site, puis utilisez le mot de passe proposé ci-dessous.':
    "Open the site's password change page, then use the suggested password below.",
  'Ouvrir la page': 'Open page',
  'Aucune adresse n’est enregistrée pour cet élément.':
    'No address is saved for this item.',
  'Mot de passe proposé': 'Suggested password',
  'Plus d’options': 'More options',
  'Suggestion — mot de passe fort à utiliser seulement si le site vous en demande un nouveau (le champ ci-dessus reste vide) :':
    'Suggestion — strong password to use only if the site asks you for a new one (the field above stays empty):',
  'Généré localement selon vos préférences. Copiez-le avant de changer le mot de passe sur le site.':
    'Generated locally with your preferences. Copy it before changing the password on the site.',
  'Une fois le changement confirmé sur le site, enregistrez le nouveau mot de passe ici. L’ancien reste dans l’historique et un rappel d’échéance est fixé à un an.':
    'Once the change is confirmed on the site, save the new password here. The old one stays in history and a one-year expiry reminder is set.',
  'Enregistrer dans Coffre': 'Save to Coffre',
  'Le mot de passe ne peut pas être vide.': 'The password cannot be empty.',
  'Le nouveau mot de passe doit être différent de l’actuel.':
    'The new password must differ from the current one.',
  'Mot de passe mis à jour.': 'Password updated.',
  'Rétablir': 'Restore',
  'Supprimer ce code': 'Remove this code',
  'Un code par ligne ou séparés par des espaces':
    'One code per line or separated by spaces',
  'Un élément ne contient plus que deux codes de secours ou moins.':
    'One item has only two recovery codes or fewer left.',
  '{count} éléments ne contiennent plus que deux codes de secours ou moins.':
    '{count} items have only two recovery codes or fewer left.',
  Utilisé: 'Used',
  'Utilisé le': 'Used on',
  Disponible: 'Available',
  'Codes restants': 'Remaining codes',
  'Ouvrir': 'Open',
  'Les puces, numéros de liste et doublons sont ignorés. Les codes restent chiffrés dans le coffre.':
    'Bullets, list numbers and duplicates are ignored. Codes stay encrypted in the vault.',
  'Le code copié sera daté et ne sera plus proposé. Vous pourrez le rétablir depuis la fiche.':
    'The copied code will be dated and no longer offered. You can restore it from the item.',
  "Mises à jour":
    "Updates",
  "Mises à jour Android":
    "Android updates",
  "Passkeys Android":
    "Android passkeys",
  "Signe avec les passkeys du coffre dans les navigateurs compatibles (Android 14+).":
    "Signs in with vault passkeys in supported browsers (Android 14+).",
  "Le coffre se verrouille dès que vous quittez Coffre : le cache des passkeys est vidé avant que le navigateur puisse l’utiliser.":
    "The vault locks as soon as you leave Coffre: the passkey cache is cleared before the browser can use it.",
  "Sans cette modification, les passkeys ne peuvent pas être proposées hors de Coffre.":
    "Without this change, passkeys cannot be offered outside Coffre.",
  "Proposer les passkeys de Coffre dans Android":
    "Offer Coffre passkeys in Android",
  "Le coffre est déverrouillé : les passkeys peuvent être proposées par le navigateur.":
    "The vault is unlocked: the browser can offer passkeys.",
  "Coffre doit être choisi comme fournisseur de passkeys dans Android. Seuls les navigateurs de la liste de confiance peuvent présenter une origine ; les applications natives sans Digital Asset Links ne sont pas prises en charge.":
    "Coffre must be selected as the passkey provider in Android. Only browsers in the trusted list can present an origin; native apps without Digital Asset Links are not supported.",
  "La création d’une passkey depuis Android n’est pas encore disponible : créez-la depuis le site avec l’extension Coffre, puis elle apparaîtra ici.":
    "Creating a passkey from Android is not available yet: create it on the site with the Coffre extension, then it will appear here.",
  "Remplissage Android":
    "Android autofill",
  "Propose les connexions du coffre dans les formulaires des autres applications et du navigateur.":
    "Offers vault logins in forms in other apps and in the browser.",
  "Service de remplissage":
    "Autofill service",
  "Coffre doit être choisi dans les réglages Android, puis le coffre doit rester déverrouillé.":
    "Coffre must be selected in Android settings, and the vault must stay unlocked.",
  "Coffre est le service de remplissage sélectionné.":
    "Coffre is the selected autofill service.",
  "Coffre n’est pas encore le service de remplissage d’Android.":
    "Coffre is not Android's autofill service yet.",
  "Le remplissage Android nécessite Android 8 ou une version plus récente.":
    "Android autofill requires Android 8 or later.",
  "Choisir Coffre dans Android":
    "Choose Coffre in Android",
  "Actualiser l’état":
    "Refresh status",
  "Verrouillage en arrière-plan":
    "Background lock",
  "Le coffre se verrouille dès que vous quittez Coffre : le cache de remplissage est vidé avant que le navigateur puisse l’utiliser.":
    "The vault locks as soon as you leave Coffre: the autofill cache is cleared before the browser can use it.",
  "Désactivez ce verrouillage pour permettre le remplissage. Le coffre restera protégé par le délai d’inactivité.":
    "Disable this lock to allow autofill. The vault remains protected by the inactivity timeout.",
  "Désactivez ce verrouillage pour permettre le remplissage. Le coffre ne sera alors verrouillé que manuellement.":
    "Disable this lock to allow autofill. The vault will then only lock manually.",
  "Désactiver le verrouillage en arrière-plan":
    "Disable background lock",
  "Sans cette modification, le remplissage ne peut pas fonctionner : le cache est effacé dès la sortie de Coffre.":
    "Without this change, autofill cannot work: the cache is cleared as soon as you leave Coffre.",
  "Autoriser le remplissage":
    "Allow autofill",
  "Les connexions restent en mémoire uniquement et ne sont jamais écrites sur le disque.":
    "Logins stay in memory only and are never written to disk.",
  "Proposer les connexions de Coffre dans les formulaires":
    "Offer Coffre logins in forms",
  "Le coffre est déverrouillé : les connexions sont disponibles pour le remplissage.":
    "The vault is unlocked: logins are available for autofill.",
  "Seules les connexions dont l’adresse correspond exactement au domaine du formulaire sont proposées. Les applications natives sans domaine web ne reçoivent rien pour l’instant. Coffre ne propose jamais d’enregistrer un mot de passe saisi dans une autre application.":
    "Only logins whose address exactly matches the form's domain are offered. Native apps without a web domain receive nothing for now. Coffre never offers to save a password typed in another app.",
  "Le cache expire après le délai de verrouillage automatique, même si Android met Coffre en veille.":
    "The cache expires after the auto-lock timeout, even if Android puts Coffre to sleep.",
  "Le verrouillage automatique est désactivé : le cache reste disponible jusqu’au verrouillage manuel de Coffre.":
    "Auto-lock is disabled: the cache stays available until Coffre is locked manually.",
  "Choisissez Coffre dans Android pour que le remplissage apparaisse dans les autres applications.":
    "Choose Coffre in Android so autofill appears in other apps.",
  "Remplissage Android désactivé.":
    "Android autofill disabled.",
  "Remplissage Android activé.":
    "Android autofill enabled.",
  "Impossible d’ouvrir les réglages Android.":
    "Unable to open Android settings.",
  "Verrouillage en arrière-plan désactivé.":
    "Background lock disabled.",
  "Captures d’écran":
    "Screenshots",
  "Masque le coffre dans les captures, les enregistrements et l’aperçu des applications récentes.":
    "Hides the vault in screenshots, recordings and the recent apps preview.",
  "Bloquer les captures d’écran et l’enregistrement":
    "Block screenshots and screen recording",
  "Actif par défaut. Le réglage est appliqué dès le démarrage de l’application.":
    "On by default. The setting is applied as soon as the app starts.",
  "Le blocage utilise FLAG_SECURE d’Android. Désactivez-le si vous devez capturer ou partager l’écran de Coffre ; un appareil rooté ou un outil de capture privilégié peut contourner cette protection.":
    "Blocking uses Android's FLAG_SECURE. Disable it if you need to capture or share the Coffre screen; a rooted device or a privileged capture tool can bypass this protection.",
  "Coffre peut vérifier au démarrage si une nouvelle version est publiée sur GitHub. Aucune donnée du coffre n’est envoyée.":
    "Coffre can check at launch whether a new version is published on GitHub. No vault data is sent.",
  "Vérifier au démarrage":
    "Check at launch",
  "Recherche automatique désactivée":
    "Automatic check is off",
  "Activez-la pour être prévenu des nouvelles bêtas Android au démarrage.":
    "Turn it on to be notified of new Android betas at launch.",
  "Activer au démarrage":
    "Turn on at launch",
  "Mises à jour Android : APK signé, vérifié par SHA-256 avant l’ouverture de l’installateur système.":
    "Android updates: signed APK, verified by SHA-256 before opening the system installer.",
  "Les APK Android sont publiés sur le canal bêta, avec la version de test de la PR. Android demande confirmation avant chaque installation.":
    "Android APKs are published on the beta channel, with the PR test version. Android asks for confirmation before each installation.",
  "Nouvelles versions publiées sur GitHub, signées et vérifiées avant installation.":
    "New versions published on GitHub, signed and verified before installation.",
  "La version Web se met à jour automatiquement à chaque visite, sans action de votre part.":
    "The web version updates itself automatically on each visit, with nothing to do.",
  "Version installée :":
    "Installed version:",
  "Version installée":
    "Installed version",
  "Dernière vérification":
    "Last check",
  "Recherche…":
    "Checking…",
  "Rechercher maintenant":
    "Check now",
  "Coffre est à jour.":
    "Coffre is up to date.",
  "Version {version} disponible":
    "Version {version} available",
  "Préversion":
    "Pre-release",
  "Notes de version":
    "Release notes",
  "Téléchargement de la mise à jour":
    "Downloading the update",
  "Téléchargement…":
    "Downloading…",
  "Téléchargement… {percent} %":
    "Downloading… {percent}%",
  "Installer et redémarrer":
    "Install and restart",
  "Installer la mise à jour":
    "Install the update",
  "Ouverture de l’installateur Android…":
    "Opening the Android installer…",
  "Installation… Coffre va redémarrer.":
    "Installing… Coffre will restart.",
  "Ignorer cette version":
    "Skip this version",
  "La mise à jour sera installée à la fermeture de Coffre.":
    "The update will be installed when Coffre quits.",
  "Recherche automatique":
    "Automatic check",
  "Désactivée":
    "Off",
  "À chaque démarrage":
    "At every launch",
  "Chaque jour":
    "Every day",
  "Chaque semaine":
    "Every week",
  "En continu (1 min)":
    "Continuous (1 min)",
  "En canal bêta, la recherche continue vérifie les nouvelles versions toutes les minutes.":
    "On the beta channel, continuous checking looks for new versions every minute.",
  "Canal":
    "Channel",
  "Stable":
    "Stable",
  "Bêta (préversions)":
    "Beta (pre-releases)",
  "Installation":
    "Installation",
  "Me demander":
    "Ask me",
  "À la fermeture de Coffre":
    "When Coffre quits",
  "Télécharger automatiquement en arrière-plan":
    "Download automatically in the background",
  "Notification système quand une mise à jour est disponible":
    "System notification when an update is available",
  "Notifications système refusées. Autorisez Coffre dans les réglages du système.":
    "System notifications refused. Allow Coffre in system settings.",
  "Les préversions apportent les nouveautés plus tôt mais peuvent contenir des défauts. Gardez des sauvegardes à jour.":
    "Pre-releases bring new features earlier but may contain bugs. Keep your backups up to date.",
  "Version ignorée : {version}":
    "Skipped version: {version}",
  "Ne plus ignorer":
    "Stop skipping",
  "La recherche contacte github.com : GitHub voit votre adresse IP et la version de Coffre. Aucune donnée du coffre n’est envoyée. Chaque paquet est signé et sa signature vérifiée avant installation ; le coffre est verrouillé avant le redémarrage.":
    "Checking contacts github.com: GitHub sees your IP address and Coffre version. No vault data is sent. Every package is signed and its signature verified before installation; the vault is locked before restarting.",
  "La recherche contacte github.com : GitHub voit votre adresse IP et la version de Coffre. Aucune donnée du coffre n’est envoyée. L’APK est vérifié par SHA-256 et Android demande confirmation avant installation.":
    "Checking contacts github.com: GitHub sees your IP address and Coffre version. No vault data is sent. The APK is verified by SHA-256 and Android asks for confirmation before installation.",
  "Coffre {version} est disponible":
    "Coffre {version} is available",
  "Plus tard":
    "Later",
  "Prête : elle sera installée à la fermeture de Coffre.":
    "Ready: it will be installed when Coffre quits.",
  "Les mises à jour ne sont pas disponibles dans ce build : la clé de signature n’y est pas intégrée (build local ou de développement).":
    "Updates are not available in this build: the signing key is not embedded (local or development build).",
  "Canal de mise à jour invalide.":
    "Invalid update channel.",
  "Impossible de joindre le serveur de mises à jour. Vérifiez la connexion et réessayez.":
    "Cannot reach the update server. Check your connection and try again.",
  "Téléchargement impossible, ou signature du paquet invalide. Rien n’a été installé.":
    "Download failed, or the package signature is invalid. Nothing was installed.",
  "Le fichier téléchargé ne correspond pas à l’empreinte SHA-256 publiée. Rien n’a été installé.":
    "The downloaded file does not match the published SHA-256 checksum. Nothing was installed.",
  "Le manifeste de mise à jour ne contient pas d’empreinte SHA-256.":
    "The update manifest does not contain a SHA-256 checksum.",
  "Les mises à jour ne sont pas disponibles sur cette plateforme.":
    "Updates are not available on this platform.",
  "Ce build Android de développement n’est pas signé par la clé fixe : les mises à jour sont désactivées.":
    "This Android development build is not signed with the fixed key: updates are disabled.",
  "Installation impossible. Coffre reste dans sa version actuelle.":
    "Installation failed. Coffre stays on its current version.",
  "Cette mise à jour n’est plus disponible. Relancez une recherche.":
    "This update is no longer available. Check again.",
  "Téléchargez la mise à jour avant de l’installer.":
    "Download the update before installing it.",
  "Une opération de mise à jour est déjà en cours.":
    "An update operation is already in progress.",
  "Texte masqué":
    "Hidden text",
  "Code 2FA (TOTP)":
    "2FA code (TOTP)",
  "Nombre":
    "Number",
  "Mois et année":
    "Month and year",
  "Oui / non":
    "Yes / no",
  "Clé TOTP invalide":
    "Invalid TOTP key",
  "champ":
    "field",
  "Valeur inhabituelle pour ce type de champ.":
    "Unusual value for this field type.",
  "Clé TOTP (2FA)":
    "TOTP key (2FA)",
  "Lire un QR code depuis une image": "Read a QR code from an image",
  "Lecture du QR code…": "Reading the QR code…",
  "ou collez ou déposez une image du QR code ici.":
    "or paste or drop an image of the QR code here.",
  "Image du QR code à lire": "Image of the QR code to read",
  "QR code lu": "QR code read",
  "compte 2FA": "2FA account",
  "Vérifiez avant d’enregistrer.": "Check it before saving.",
  "Image trop volumineuse : 10 Mio maximum.":
    "Image too large: 10 MiB maximum.",
  "Image trop grande à lire : réduisez sa taille puis réessayez.":
    "Image too large to read: make it smaller and try again.",
  "Le fichier choisi n’est pas une image.":
    "The selected file is not an image.",
  "Image illisible : choisissez une autre image.":
    "Unreadable image: choose another image.",
  "Aucun QR code lisible dans cette image.":
    "No readable QR code in this image.",
  "Ce QR code ne contient pas un lien otpauth:// de 2FA.":
    "This QR code does not contain a 2FA otpauth:// link.",
  "Le QR code contient un lien otpauth:// invalide.":
    "The QR code contains an invalid otpauth:// link.",
  "Clé invalide : lettres A à Z et chiffres 2 à 7 (au moins 8 caractères), ou lien otpauth://.":
    "Invalid key: letters A to Z and digits 2 to 7 (at least 8 characters), or an otpauth:// link.",
  "Saisissez la clé affichée par le site lors de l’activation de la 2FA (souvent sous le QR code). Un lien otpauth:// fonctionne aussi.":
    "Enter the key the site shows when you turn on 2FA (often below the QR code). An otpauth:// link works too.",
  "{title} (copie)":
    "{title} (copy)",
  "Élément dupliqué":
    "Item duplicated",
  "Élément dupliqué, sans les pièces jointes":
    "Item duplicated, without attachments",
  "Dupliquer (⌘D)":
    "Duplicate (⌘D)",
  "{version} disponible — Télécharger":
    "{version} available — Download",
  "Redémarrer pour mettre à jour":
    "Restart to update",
  "Installation…":
    "Installing…",
  "Réessayer":
    "Retry",
  "Rechercher les mises à jour":
    "Check for updates",
  "À jour":
    "Up to date",
  "Saisie":
    "Type",
  "Alias":
    "Alias",
  "Inconnue":
    "Unknown",
  "Aujourd’hui":
    "Today",
  "Hier":
    "Yesterday",
  "Il y a {count} jours":
    "{count} days ago",
  "Il y a {count} mois":
    "{count} months ago",
  "Il y a plus d’un an":
    "More than a year ago",
  "Robustesse":
    "Strength",
  "Aucun mot de passe":
    "No password",
  "Réutilisation":
    "Reuse",
  "Proche d’un autre mot de passe":
    "Similar to another password",
  "Mot de passe unique":
    "Unique password",
  "Utilisé par 1 autre compte":
    "Used by 1 other account",
  "Utilisé par {count} autres comptes":
    "Used by {count} other accounts",
  "Comptes qui partagent ce mot de passe":
    "Accounts sharing this password",
  "Ouvrir {title}":
    "Open {title}",
  "Vérification désactivée":
    "Check turned off",
  "Présent dans une fuite":
    "Found in a breach",
  "Aucune fuite connue":
    "No known breach",
  "Double authentification":
    "Two-factor authentication",
  "Configurée":
    "Set up",
  "Disponible, non configurée":
    "Available, not set up",
  "Non renseignée":
    "Not recorded",
  "Palette de commandes":
    "Command palette",
  "Rechercher un élément ou une action":
    "Search for an item or an action",
  "Rechercher un élément ou une action…":
    "Search for an item or an action…",
  "Échap":
    "Esc",
  "Aucun résultat":
    "No results",
  "Actions":
    "Actions",
  "Éléments":
    "Items",
  "Utilisés récemment":
    "Recently used",
  "Tableau de bord":
    "Dashboard",
  "Tous les éléments":
    "All items",
  "Favoris":
    "Favorites",
  "Corbeille":
    "Trash",
  "Bilan de sécurité":
    "Security review",
  "Sélectionner plusieurs éléments":
    "Select several items",
  "Verrouiller le coffre":
    "Lock the vault",
  "Accès rapide":
    "Quick access",
  "Déplacer le champ":
    "Move field",
  "sans nom":
    "unnamed",
  "Glisser pour déplacer (ou flèches haut et bas)":
    "Drag to move (or up and down arrows)",
  "Très faible":
    "Very weak",
  "Faible":
    "Weak",
  "Moyen":
    "Fair",
  "Solide":
    "Strong",
  "Excellent":
    "Excellent",
  "Aucun élément":
    "No items",
  "CVC":
    "CVC",
  "Chargement…":
    "Loading…",
  "Copier le mot de passe":
    "Copy password",
  "Copier l’adresse web":
    "Copy web address",
  "Copier le numéro de carte":
    "Copy card number",
  "Copier l’IBAN":
    "Copy IBAN",
  "Copier l’e-mail":
    "Copy email",
  "Copier la clé privée":
    "Copy private key",
  "Copier le SSID":
    "Copy SSID",
  "Copier le secret":
    "Copy secret",
  "Copier l’identifiant de clé":
    "Copy key ID",
  "Copier la clé de licence":
    "Copy licence key",
  "Copier le numéro du document":
    "Copy document number",
  "Ouvrir le site":
    "Open site",
  "Créer un élément":
    "Create item",
  "Créé via WebAuthn":
    "Created via WebAuthn",
  "Enregistrement…":
    "Saving…",
  "La sortie PRF de la clé dérive une KEK qui scelle la clé maîtresse dans le fichier. Le mot de passe maître reste le secret racine ; l’enveloppe est révocable et supprimée lors d’un changement de mot de passe ou d’une récupération.":
    "The PRF output derives a KEK that seals the master key in the file. The master password remains the root secret; the envelope is revocable and removed on password change or recovery.",
  "Les passkeys se créent depuis un site via WebAuthn.":
    "Passkeys are created from a site via WebAuthn.",
  "Modèles intégrés":
    "Built-in templates",
  "Remplacer la liste":
    "Replace list",
  "Ressaisissez votre mot de passe maître":
    "Re-enter your master password",
  "Tous les modèles incluent :":
    "All templates include:",
  "Tous les types d’éléments du coffre, avec leurs champs.":
    "All vault item types, with their fields.",
  "Utiliser":
    "Use",
  "Élément créé depuis le modèle intégré.":
    "Item created from the built-in template.",
  "Extension navigateur":
    "Browser extension",
  "Coffre garde une copie à jour de l’extension dans un dossier fixe. Chargez ce dossier une fois dans votre navigateur : l’extension se rechargera ensuite d’elle-même après chaque mise à jour de Coffre.":
    "Coffre keeps an up-to-date copy of the extension in a fixed folder. Load that folder once in your browser: the extension then reloads itself after each Coffre update.",
  "Version de l’extension":
    "Extension version",
  "Dossier à charger":
    "Folder to load",
  "Impossible d’ouvrir le dossier":
    "Could not open the folder",
  "Afficher le dossier":
    "Show the folder",
  "Ouvrez la page des extensions du navigateur (chrome://extensions).":
    "Open your browser’s extensions page (chrome://extensions).",
  "Activez le « Mode développeur ».":
    "Turn on “Developer mode”.",
  "Cliquez sur « Charger l’extension non empaquetée » et choisissez ce dossier.":
    "Click “Load unpacked” and choose this folder.",
  "Si l’extension était déjà chargée depuis un autre dossier, retirez-la puis chargez celui-ci : c’est le seul que Coffre tient à jour.":
    "If the extension was already loaded from another folder, remove it and load this one: it is the only one Coffre keeps up to date.",
  "Ce build n’embarque pas l’extension (build local ou de développement). Utilisez une version publiée de Coffre.":
    "This build does not include the extension (local or development build). Use a published version of Coffre.",
  "Mettre à jour automatiquement":
    "Update automatically",
  "Coffre cherche les nouvelles versions, les télécharge en arrière-plan et les installe à sa fermeture. Les réglages ci-dessous permettent d’ajuster chaque étape.":
    "Coffre looks for new versions, downloads them in the background and installs them when it quits. The settings below let you adjust each step.",
  "La clé du pont natif n’a pas pu être enregistrée.":
    "The native bridge key could not be saved.",
  "Extensions dissociées. Associez de nouveau celles que vous utilisez.":
    "Extensions unpaired. Pair the ones you use again.",
  "La révocation a échoué : l’association est conservée.":
    "Revocation failed: the pairing is kept.",
  "Une extension est associée à Coffre. Si un navigateur associé n’est plus sûr ou n’est plus utilisé, révoquez l’association : toutes les extensions devront être associées de nouveau.":
    "An extension is paired with Coffre. If a paired browser is no longer safe or no longer used, revoke the pairing: every extension will need to be paired again.",
  "Révoquer les extensions associées":
    "Revoke paired extensions",
  "Révoquer les extensions associées ?":
    "Revoke paired extensions?",
  "La clé d’association est effacée. Chaque navigateur devra être associé de nouveau, avec confirmation dans Coffre. Votre coffre et vos éléments ne changent pas.":
    "The pairing key is erased. Each browser will need to be paired again, with confirmation in Coffre. Your vault and items are unchanged.",
  "Modèle": "Template",
  "Éléments liés": "Linked items",
  "Échéance": "Expiry",
  "Nom d'utilisateur": "Username",
  "Adresses (sites)": "Addresses (sites)",
  "Code TOTP": "TOTP code",
  "Marque": "Brand",
  "Expiration de la carte d'identité": "ID card expiry",
  "Expiration du permis": "Licence expiry",
  "SWIFT/BIC": "SWIFT/BIC",
  "Numéro d'acheminement": "Routing number",
  "Expiration de la carte": "Card expiry",
  "CVC de la carte": "Card CVC",
  "PIN de la carte": "Card PIN",
  "Marque de la carte": "Card brand",
  "Domaine (RP)": "Domain (RP)",
  "Identifiant utilisateur": "User ID",
  "Identifiant de credential": "Credential ID",
  "Compteur de signature": "Signature counter",
  "Date d'achat": "Purchase date",
  "Numéro de document": "Document number",
  "Date de délivrance": "Issue date",
  "Codes de secours": "Recovery codes",
  "Conflits à examiner": "Conflicts to review",
  "Un élément présente un conflit de synchronisation à examiner dans vos coffres.": "One item has a sync conflict to review across your vaults.",
  "{count} éléments présentent un conflit de synchronisation à examiner dans vos coffres.": "{count} items have sync conflicts to review across your vaults.",
  "élément(s) avec un conflit de synchronisation": "item(s) with a sync conflict",
  "Conflit du": "Conflict from",
  "Examiner": "Review",
  "Conflit de synchronisation": "Sync conflict",
  "Un autre appareil a modifié cet élément en même temps. Comparez les deux versions, puis choisissez.": "Another device changed this item at the same time. Compare the two versions, then choose.",
  "Garder la version actuelle": "Keep the current version",
  "Restaurer la version perdante": "Restore the losing version",
  "Appliquer la sélection": "Apply selection",
  "Version perdante :": "Losing version:",
  "révision": "revision",
  "Version perdante indisponible": "Losing version unavailable",
  "Conflit résolu": "Conflict resolved",
  "Résolution impossible": "Could not resolve",
  "Déchiffrement de la version perdante…": "Decrypting the losing version…",
  "La version perdante associée est introuvable dans l’historique. Vous pouvez garder la version actuelle pour effacer le marqueur.": "The associated losing version was not found in the history. You can keep the current version to clear the marker.",
  "Le type de l’élément a changé entre les deux versions : seul le choix par version entière est proposé.": "The item type changed between the two versions: only whole-version choice is available.",
  "Aucun champ ne diffère entre les deux versions.": "No field differs between the two versions.",
  "Version actuelle": "Current version",
  "Version perdante": "Losing version",
  "Garder actuelle": "Keep current",
  "Choisir perdante": "Choose losing",
  "(vide)": "(empty)",
  'Premiers pas': 'First steps',
  'Pour bien démarrer.': 'To get started.',
  '{done} sur {total} étapes faites.': '{done} of {total} steps done.',
  'Toutes les étapes sont faites.': 'All steps are done.',
  'Plus qu’une étape pour être prêt.': 'One more step to be ready.',
  'Plus que {count} étapes pour être prêt.': 'Only {count} steps left to be ready.',
  'Importer vos mots de passe': 'Import your passwords',
  'ou ajoutez le premier à la main': 'or add the first one manually',
  'Installer l’extension': 'Install the extension',
  'pour remplir vos connexions dans le navigateur':
    'to fill your logins in the browser',
  'Prévoir la récupération': 'Plan your recovery',
  'sauvegarde .coffre ou phrase de récupération':
    '.coffre backup or recovery phrase',
  Importer: 'Import',
  'Ajouter à la main': 'Add manually',
  Fait: 'Done',
  'À faire': 'To do',
  'Ces étapes se cochent toutes seules dès qu’elles sont faites. Vous pourrez les retrouver dans les réglages.':
    'These steps check themselves off as soon as they are done. You can find them again in Settings.',
  'Chaque étape se coche dès qu’elle est vraiment faite. Vous pourrez masquer ces étapes et les retrouver dans les réglages.':
    'Each step checks off as soon as it is really done. You can hide these steps and find them again in Settings.',
  'La carte « Premiers pas » de l’accueil vous aide à importer vos mots de passe, installer l’extension et prévoir la récupération.':
    'The “First steps” card on the home screen helps you import your passwords, install the extension and plan your recovery.',
  'La carte « Premiers pas » est affichée sur l’accueil.':
    'The “First steps” card is shown on the home screen.',
  'Réafficher les premiers pas': 'Show first steps again',
  Compromis: 'Breached',
  Réutilisé: 'Reused',
  'Suggestion : ajoutez la double authentification sur ce site pour mieux protéger le compte.':
    'Suggestion: add two-factor authentication on this site to better protect the account.',
  "Raccourcis clavier": "Keyboard shortcuts",
  "Ils s’appliquent dans l’application, hors saisie de texte et hors sélection de texte.":
    "They apply in the app, outside text entry and text selection.",
  "Élément sélectionné": "Selected item",
  "Copier l’identifiant": "Copy username",
  "Copier le code 2FA": "Copy 2FA code",
  "Épingler": "Pin",
  "Désépingler": "Unpin",
  "Impossible de modifier l’épinglage": "Could not change the pin",
  "Copier le mot de passe (p)": "Copy password (p)",
  "Ouvrir le site (o)": "Open site (o)",
  "Dupliquer l’élément affiché dans le détail":
    "Duplicate the item shown in the detail",
  "Dans l’application": "In the app",
  "Ouvrir la palette de commandes": "Open the command palette",
  "Ouvrir les réglages": "Open settings",
  "Afficher cette aide": "Show this help",
  Liste: "List",
  "Parcourir la liste": "Browse the list",
  "Aller au premier ou au dernier élément":
    "Go to the first or last item",
  "Ouvrir l’élément": "Open the item",
  "Palettes, menus et dialogues": "Palettes, menus and dialogs",
  "Choisir dans la palette ou un menu": "Choose in the palette or a menu",
  "Valider dans la palette": "Confirm in the palette",
  "Déplacer le focus dans le dialogue (la palette piège Tab sur place)":
    "Move focus in the dialog (the palette traps Tab in place)",
  "Première ou dernière entrée du menu": "First or last menu entry",
  "Redimensionner la colonne latérale au séparateur focalisé":
    "Resize the sidebar column at the focused separator",
  "Fermer le dialogue, le menu ou désélectionner":
    "Close the dialog or menu, or clear the selection",
  Retour: 'Back',
  Continuer: 'Continue',
  'Importation…': 'Importing…',
  // Assistant de migration (U01)
  ' (copie)': ' (copy)',
  'Assistant de migration': 'Migration assistant',
  'De l’ancien gestionnaire au coffre, sans rien écrire avant votre confirmation explicite.':
    'From your old manager to your vault, writing nothing before your explicit confirmation.',
  Étapes: 'Steps',
  'Abandonner l’import ?': 'Abandon this import?',
  'Le fichier lu et le mot de passe d’export ne sont pas conservés : rien n’est écrit dans le coffre.':
    'The read file and export password are not kept: nothing is written to the vault.',
  'Continuer l’import': 'Continue the import',
  Abandonner: 'Abandon',
  'Choisir votre ancien gestionnaire': 'Choose your previous manager',
  'Voir comment exporter': 'See how to export',
  'Aperçu avant écriture': 'Preview before writing',
  Doublons: 'Duplicates',
  'Import après confirmation': 'Import after confirmation',
  'Ce qui n’a pas été repris': 'What was not imported',
  'Supprimer le fichier exporté': 'Delete the exported file',
  'JSON — export protégé par mot de passe dédié recommandé':
    'JSON — password-protected export recommended',
  JSON: 'JSON',
  'JSON / CSV': 'JSON / CSV',
  '.1pux (pièces jointes) / CSV': '.1pux (attachments) / CSV',
  CSV: 'CSV',
  'XML — la base KDBX suit le flux séparé, plus bas':
    'XML — the KDBX database uses the separate flow, below',
  'JSON CXF — passkeys, flux dédié': 'CXF JSON — passkeys, dedicated flow',
  'CSV — colonnes détectées': 'CSV — columns detected',
  Connexion: 'Login',
  Note: 'Note',
  Carte: 'Card',
  'Compte et carte': 'Account and card',
  Passkey: 'Passkey',
  'Clé SSH': 'SSH key',
  'Wi-Fi': 'Wi-Fi',
  'Identifiant d’API': 'API credential',
  'Licence logicielle': 'Software license',
  Document: 'Document',
  'Dans Bitwarden, ouvrez les réglages du coffre, puis « Exporter ». Choisissez ensuite le fichier ci-dessous.':
    'In Bitwarden, open the vault settings, then “Export”. Then choose the file below.',
  'Dans Proton Pass, ouvrez les réglages, puis « Exporter » pour obtenir un fichier JSON.':
    'In Proton Pass, open the settings, then “Export” to get a JSON file.',
  'Dans Enpass, exportez vos données en JSON (ou en CSV) depuis les réglages.':
    'In Enpass, export your data as JSON (or CSV) from the settings.',
  'Dans 1Password, exportez votre coffre au format .1pux : les pièces jointes sont incluses et seront listées dans l’aperçu.':
    'In 1Password, export your vault in .1pux format: attachments are included and will be listed in the preview.',
  'Dans LastPass, ouvrez le tableau de bord, puis « Exporter » pour obtenir un fichier CSV.':
    'In LastPass, open the dashboard, then “Export” to get a CSV file.',
  'Dans Chrome, Edge ou Brave, ouvrez le gestionnaire de mots de passe, puis exportez les mots de passe en CSV.':
    'In Chrome, Edge or Brave, open the password manager, then export your passwords as CSV.',
  'Dans Firefox, ouvrez « Identifiants et mots de passe », puis le menu pour exporter en CSV.':
    'In Firefox, open “Logins and passwords”, then the menu to export as CSV.',
  'Dans Safari, exportez vos mots de passe depuis les réglages Safari, dans un fichier CSV.':
    'In Safari, export your passwords from the Safari settings, as a CSV file.',
  'Dans Dashlane, exportez vos données en JSON (ou en CSV) depuis les réglages.':
    'In Dashlane, export your data as JSON (or CSV) from the settings.',
  'Exportez la base en XML depuis KeePass ou KeePassXC. La base KDBX s’importe avec le flux séparé, plus bas dans cette page.':
    'Export the database as XML from KeePass or KeePassXC. The KDBX database is imported with the separate flow, lower on this page.',
  'Dans NordPass, ouvrez les réglages, puis exportez vos éléments en CSV.':
    'In NordPass, open the settings, then export your items as CSV.',
  'Dans Keeper, exportez vos éléments en CSV depuis le coffre.':
    'In Keeper, export your items as CSV from the vault.',
  'Dans RoboForm, exportez vos éléments en CSV depuis les options.':
    'In RoboForm, export your items as CSV from the options.',
  'Dans SafeInCloud, exportez vos éléments en CSV depuis les réglages.':
    'In SafeInCloud, export your items as CSV from the settings.',
  'Exportez un fichier CXF (passkeys) depuis l’autre gestionnaire, puis choisissez-le ci-dessous.':
    'Export a CXF file (passkeys) from your other manager, then choose it below.',
  'Choisissez le fichier CSV exporté : les colonnes courantes sont détectées automatiquement.':
    'Choose the exported CSV file: common columns are detected automatically.',
  'Choisissez le fichier exporté (JSON, CSV, XML, CXF ou .1pux) : Coffre détectera son format à la lecture.':
    'Choose the exported file (JSON, CSV, XML, CXF or .1pux): Coffre will detect its format when reading it.',
  'XML KeePass': 'KeePass XML',
  'Choisissez d’où vient votre fichier. Si vous ne savez pas, choisissez « Je ne sais pas / autre CSV » : le format sera détecté à la lecture.':
    'Choose where your file comes from. If you don’t know, choose “I don’t know / other CSV”: the format will be detected when reading.',
  'Je ne sais pas / autre CSV': 'I don’t know / other CSV',
  'le format sera détecté après lecture du fichier':
    'the format will be detected after reading the file',
  'Préférer l’export protégé': 'Prefer the protected export',
  'Exportez le JSON protégé par un mot de passe dédié : Coffre le déchiffre ici, en mémoire seulement, avec ce mot de passe seul. Évitez l’export lié au compte Bitwarden, que Coffre ne peut pas lire.':
    'Export the JSON protected by a dedicated password: Coffre decrypts it here, in memory only, with that password alone. Avoid the Bitwarden account-linked export, which Coffre cannot read.',
  'Un export CSV est en clair : gardez le fichier le moins longtemps possible et supprimez-le à la fin (étape 7).':
    'A CSV export is in plain text: keep the file for as short a time as possible and delete it at the end (step 7).',
  'Choisir le fichier exporté': 'Choose the exported file',
  'Le fichier est lu ici, en mémoire seulement : ni conservé, ni envoyé.':
    'The file is read here, in memory only: neither kept nor sent.',
  '{count} éléments détectés · {format} {source}':
    '{count} items detected · {format} {source}',
  ' · 1 doublon': ' · 1 duplicate',
  ' · {count} doublons': ' · {count} duplicates',
  '{count} pièces jointes détectées': '{count} attachments detected',
  '(sans titre)': '(untitled)',
  'Pièces jointes : {list}': 'Attachments: {list}',
  'Rien n’est écrit dans le coffre à ce stade.':
    'Nothing is written to the vault at this stage.',
  'Vous pourrez abandonner avant la confirmation (étapes 1 à 5).':
    'You can abandon before confirming (steps 1 to 5).',
  'Choisissez d’abord un fichier à l’étape 2.':
    'Choose a file at step 2 first.',
  'Aucun doublon détecté dans le coffre de destination.':
    'No duplicate detected in the destination vault.',
  '{count} éléments seront importés.': '{count} items will be imported.',
  'Ces éléments existent déjà dans le coffre de destination. Le choix par défaut est « Ignorer ».':
    'These items already exist in the destination vault. The default choice is “Skip”.',
  Ignorer: 'Skip',
  '(défaut)': '(default)',
  'Importer une copie': 'Import a copy',
  'Nom dans le coffre : {title}': 'Name in the vault: {title}',
  'Aucun élément n’est remplacé : « Importer une copie » crée un élément distinct, avec le nom suffixé ci-dessus.':
    'Nothing is replaced: “Import a copy” creates a separate item, with the suffixed name above.',
  'Lisez d’abord un fichier à l’étape 2.': 'Read a file at step 2 first.',
  'éléments seront ajoutés à {vault}': 'items will be added to {vault}',
  ' · 1 doublon ignoré': ' · 1 duplicate skipped',
  ' · {count} doublons ignorés': ' · {count} duplicates skipped',
  ' · 1 copie importée': ' · 1 copy imported',
  ' · {count} copies importées': ' · {count} copies imported',
  ' · {count} pièces jointes avec leurs éléments':
    ' · {count} attachments with their items',
  'Tous les éléments de ce fichier sont déjà présents et ignorés. Revenez à l’étape précédente pour importer une copie, ou abandonnez.':
    'Every item in this file is already present and skipped. Go back to the previous step to import a copy, or abandon.',
  'Je confirme': 'I confirm',
  'importer ces éléments dans ce coffre. Cette confirmation explicite est l’étape d’écriture : avant elle, tout abandon ne change rien.':
    'importing these items into this vault. This explicit confirmation is the writing step: before it, abandoning changes nothing.',
  '1 élément ajouté au coffre.': '1 item added to the vault.',
  '{count} éléments ajoutés au coffre.': '{count} items added to the vault.',
  'Tout a été repris : aucun élément, champ ni pièce jointe n’a été ignoré.':
    'Everything was imported: no item, field or attachment was skipped.',
  'Aucun import terminé pour le moment.': 'No import completed yet.',
  'Doublons ignorés': 'Skipped duplicates',
  'Pièces jointes non reprises': 'Attachments not imported',
  'Avertissements généraux du fichier': 'General file warnings',
  'Doublon ignoré': 'Duplicate skipped',
  'Pièce jointe non reprise': 'Attachment not imported',
  Avertissement: 'Warning',
  'Supprimez le fichier exporté.': 'Delete the exported file.',
  'C’est un fichier qui contient vos secrets en clair (ou protégé par un mot de passe dédié) : supprimez-le de vos Téléchargements, du Bureau et de la Corbeille.':
    'It is a file containing your secrets in plain text (or protected by a dedicated password): delete it from your Downloads, Desktop and Trash.',
  'Ne le laissez pas dans un dossier synchronisé.':
    'Do not leave it in a synced folder.',
  'Si vous fermez cet assistant avant de l’avoir supprimé, ce rappel réapparaîtra sur l’accueil jusqu’à ce que vous l’acquittiez.':
    'If you close this assistant before deleting it, this reminder will reappear on the home screen until you acknowledge it.',
  'Abandonner — rien n’est écrit': 'Abandon — nothing is written',
  'Voir l’aperçu': 'See the preview',
  'Voir les doublons': 'See duplicates',
  'Importer définitivement': 'Import for good',
  'Fermer plus tard': 'Close for now',
  'J’ai supprimé le fichier exporté': 'I deleted the exported file',
  'Après votre import, supprimez le fichier exporté de vos Téléchargements, du Bureau et de la Corbeille : il contient vos secrets.':
    'After your import, delete the exported file from your Downloads, Desktop and Trash: it contains your secrets.',
  'Lire le mot de passe en grand': 'Read the password in large print',
  'Lire en grand': 'Read in large print',
  'Mode lecture du mot de passe : {count} caractères, {letters} lettres, {digits} chiffres, {symbols} symboles.':
    'Password reading mode: {count} characters, {letters} letters, {digits} digits, {symbols} symbols.',
  'Lire le mot de passe en grand, caractère par caractère':
    'Read the password in large print, character by character',
  'Fermer la lecture du mot de passe': 'Close the password reading view',
  'Fermer la lecture': 'Close reading view',
  'Lettres en clair ; chiffres soulignés, avec un point en dessous ; symboles encadrés.':
    'Letters plain; digits underlined, with a dot below; symbols boxed.',
  'Masquage automatique dans {seconds} s.': 'Automatic masking in {seconds} s.',
  'QR code de mon identité publique': 'QR code of my public identity',
  'Payload d’invitation': 'Invitation payload',
  'Scannez ce QR code avec l’appareil du parent, ou transmettez ce payload à la main.':
    'Scan this QR code with the parent’s device, or pass this payload by hand.',
  'Ce QR code ne contient que des clés publiques, aucun secret. L’empreinte reste à confronter hors bande : le parent doit la vérifier avec vous avant de générer le paquet.':
    'This QR code contains only public keys, no secret. The fingerprint must still be compared out of band: the parent must check it with you before generating the package.',
  'QR d’identité de l’enfant (scanné ou saisi)': 'Child’s identity QR (scanned or entered)',
  'Collez le payload lu dans le QR code': 'Paste the payload read from the QR code',
  'L’empreinte est recalculée depuis les clés publiques et doit concorder ; confrontez-la ensuite hors bande avec l’enfant.':
    'The fingerprint is recomputed from the public keys and must match; then compare it out of band with the child.',
  'Vérifier et ajouter le membre': 'Verify and add the member',
  'Scanner avec la caméra': 'Scan with the camera',
  'Arrêter le scan': 'Stop scanning',
  'Vue de la caméra pour scanner le QR code': 'Camera view to scan the QR code',
  'Empreinte vérifiée : confrontez cette empreinte hors bande avec l’enfant avant de générer le paquet.':
    'Fingerprint verified: compare this fingerprint out of band with the child before generating the package.',
  'Caméra indisponible sur cet appareil : saisissez ou collez le payload.':
    'Camera unavailable on this device: enter or paste the payload.',
  'Payload d’invitation invalide': 'Invalid invitation payload',
  'Télécharger l’invitation (.coffre-invite)': 'Download the invitation (.coffre-invite)',
  'Un fichier .coffre-invite est le même paquet renommé pour l’usage familial : il s’importe ici comme un paquet de partage.':
    'A .coffre-invite file is the same package renamed for family use: it is imported here like a sharing package.',
  'Appareil perdu': 'Lost device',
  'Retirer un membre': 'Remove a member',
  'Retirer ce membre': 'Remove this member',
  'L’appareil de ce membre est perdu ou volé. Révoquez son ancienne identité et tournez la clé du coffre familial, puis ré-invitez le membre depuis son nouvel appareil.':
    'This member’s device is lost or stolen. Revoke their old identity and rotate the family vault key, then re-invite the member from their new device.',
  'Révoquer, tourner la clé et préparer la ré-invitation':
    'Revoke, rotate the key and prepare re-invitation',
  'Ce membre doit quitter le coffre familial. Révoquez son identité et tournez la clé du coffre familial, sans ré-invitation.':
    'This member must leave the family vault. Revoke their identity and rotate the family vault key, with no re-invitation.',
  'Révoquer et tourner la clé': 'Revoke and rotate the key',
  'Avant de confirmer, lisez ces cinq limites : le retrait ne peut pas les reprendre.':
    'Before confirming, read these five limits: removal cannot take them back.',
  'Je confirme avoir compris ces cinq limites.':
    'I confirm I understand these five limits.',
  'Les contenus déjà reçus restent lisibles par l’ancien membre : il a l’ancienne clé du coffre et ses copies des éléments, pièces jointes et versions reçus avant la rotation. La rotation protège les écritures futures seulement (`docs/SECURITY.md:2012-2015`).':
    'Content already received remains readable by the former member: they hold the old vault key and their copies of items, attachments and versions received before rotation. Rotation protects future writes only (`docs/SECURITY.md:2012-2015`).',
  'Ce qui a été lu, copié, photographié ou exporté en clair ne revient pas. Aucune révocation ne les efface sur l’appareil de l’ancien membre.':
    'What was read, copied, photographed or exported in plaintext does not come back. No revocation erases it from the former member’s device.',
  'Les bundles déjà déposés dans le dossier de sync restent importables par les membres restants tant qu’ils y sont ; retirer le fichier du dossier est un geste manuel hors Coffre.':
    'Bundles already placed in the sync folder remain importable by the remaining members while they are there; removing the file from the folder is a manual step outside Coffre.',
  'Les métadonnées de famille (`familyLinks`) déjà lues par l’ancien membre (catégories, empreintes) restent connues de lui.':
    'Family metadata (`familyLinks`) already read by the former member (categories, fingerprints) remains known to them.',
  'L’identité de partage de l’ancien membre n’est pas « désactivée » chez elle : son fichier personnel continue de s’ouvrir ; seule la clé du coffre familial a changé. Si l’on révoque pour compromission, il faut aussi considérer les secrets familiaux déjà lus comme exposés.':
    'The former member’s sharing identity is not “disabled” on their side: their personal vault keeps opening; only the family vault key has changed. If you revoke for compromise, also consider family secrets already read as exposed.',
  'Appareil perdu : membre révoqué, clé tournée, nouveau paquet généré.':
    'Lost device: member revoked, key rotated, new package generated.',
  'Membre retiré, clé tournée, nouveau paquet généré.':
    'Member removed, key rotated, new package generated.',
  'Nouveau paquet pour les membres restants':
    'New package for the remaining members',
  'Nouveau paquet après révocation': 'New package after revocation',
  'Ré-invitez le membre depuis son nouvel appareil : demandez-lui le QR code de sa nouvelle identité publique (ou la saisie de cette identité), confrontez l’empreinte hors bande dans « Créer un paquet de partage », ajoutez la nouvelle identité, générez l’invitation (.coffre-invite) et transmettez-la-lui.':
    'Re-invite the member from their new device: ask them for the QR code of their new public identity (or enter that identity), compare the fingerprint out of band in “Create a sharing package”, add the new identity, generate the invitation (.coffre-invite) and send it to them.',
  'Aucune ré-invitation : transmettez ce nouveau paquet aux membres restants seulement.':
    'No re-invitation: send this new package to the remaining members only.',
  'Télécharger le bundle pour les membres restants (.coffre-shared.json)':
    'Download the bundle for the remaining members (.coffre-shared.json)',
  'Pour un appareil perdu ou un membre à retirer, utilisez les guidages de chaque lien familial : les cinq limites s’affichent avant confirmation.':
    'For a lost device or a member to remove, use the guidance under each family link: the five limits are shown before confirmation.',
  "Configuration d’accès d’urgence":
    "Emergency access configuration",
  "Configuration libre":
    "Free configuration",
  "Famille : un parent":
    "Family: one parent",
  "Famille : deux parents":
    "Family: two parents",
  "Préréglage familial pour le coffre personnel de l’enfant : la clé maîtresse est enveloppée immédiatement pour ce parent. Le parent doit posséder le fichier de l’enfant et sa clé privée pour l’ouvrir — sans serveur, aucun délai ne peut lui être imposé.":
    "Family preset for the child’s personal vault: the master key is immediately wrapped for this parent. The parent must have the child’s file and their private key to open it — without a server, no delay can be imposed on them.",
  "Préréglage familial pour le coffre personnel de l’enfant : la clé maîtresse est partagée en Shamir entre les deux parents (seuil de 2). Deux identités parentales distinctes sont requises.":
    "Family preset for the child’s personal vault: the master key is split with Shamir between the two parents (threshold of 2). Two distinct parental identities are required.",
  "Vérifiez l’empreinte du parent hors bande avant de configurer : le payload collé ou saisi doit être celui du parent.":
    "Check the parent’s fingerprint out of band before configuring: the pasted or entered payload must be the parent’s.",
  "Identité publique du parent (QR S08 ou JSON)":
    "Parent’s public identity (S08 QR code or JSON)",
  "Identité publique du premier parent (QR S08 ou JSON)":
    "First parent’s public identity (S08 QR code or JSON)",
  "Identité publique du deuxième parent (QR S08 ou JSON)":
    "Second parent’s public identity (S08 QR code or JSON)",
  "Collez le payload QR de l’identité publique ou l’identité publique JSON":
    "Paste the public identity QR payload or the public identity JSON",
  "Contact d’urgence familial : cette configuration se fait sur l’appareil de l’enfant, dans « Accès d’urgence » de son coffre personnel — pas sur le coffre familial. Le coffre familial n’a pas d’enveloppe d’urgence propre en v1 : l’administrateur épinglé en est le recours, et la perte de son identité se traite par recréation de l’identité puis ré-émission des paquets. Sur l’appareil de l’enfant, choisissez « Famille : un parent » ou « Famille : deux parents » avec l’identité publique du parent (payload affiché sur l’appareil du parent, collé ou saisi à la main — pas de caméra dans ce parcours d’urgence).":
    "Family emergency contact: this configuration is done on the child’s device, in “Emergency access” of their personal vault — not on the family vault. The family vault itself has no emergency envelope of its own in v1: the pinned administrator is its fallback, and losing that identity is handled by recreating it and reissuing the packages. On the child’s device, choose “Family: one parent” or “Family: two parents” with the parent’s public identity (payload shown on the parent’s device, pasted or typed by hand — no camera in this emergency flow).",
  "Préréglages familiaux réservés au coffre personnel : le fichier ouvert ne contient aucun coffre personnel. Le coffre familial partagé n’a pas d’enveloppe d’urgence via ces préréglages en v1 — l’administrateur épinglé en est le recours.":
    "Family presets are reserved for the personal vault: the open file contains no personal vault. The shared family vault has no emergency envelope via these presets in v1 — the pinned administrator is its fallback.",
  "Collez ou saisissez le payload affiché sur l’appareil du parent : aucun scan caméra dans ce parcours d’urgence — la caméra reste disponible dans l’ajout de membre familial (S08).":
    "Paste or type the payload shown on the parent’s device: no camera scanning in this emergency flow — the camera remains available in the family member addition flow (S08).",
  'Différences avec l’élément actuel': 'Differences from the current item',
  'version du': 'version from',
  'Aucune différence avec l’élément actuel.': 'No differences from the current item.',
  Modifiés: 'Modified',
  Ajoutés: 'Added',
  Retirés: 'Removed',
  'valeur masquée': 'value masked',
  "Date d'émission": 'Issue date',
  échéance: 'expiry',
}

