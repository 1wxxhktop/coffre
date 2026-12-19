/**
 * Catalogues de traduction.
 *
 * Le français est la langue par défaut. Les clés sont stables et les textes
 * anglais vivent dans `i18n-en.ts` et `i18n-text-en.ts`, chargés à la demande (U26). Les
 * pluriels sont exprimés par deux clés (`one` / `other`) et les valeurs
 * dynamiques par `{nom}`.
 */

import {
  isEnTextLoaded,
  isEsTextLoaded,
  loadEnTextCatalog,
  loadEsTextCatalog,
} from './i18n-text'

export type Locale = 'fr' | 'en' | 'es'

export const DEFAULT_LOCALE: Locale = 'fr'

/**
 * Langue active, lue par les couches non React (erreurs natives, pont).
 * `I18nProvider` la maintient à jour ; le français reste le repli.
 */
let activeLocale: Locale = DEFAULT_LOCALE

export function setActiveLocale(locale: Locale): void {
  activeLocale = locale
}

export function getActiveLocale(): Locale {
  return activeLocale
}

export const LOCALES: Array<{ id: Locale; label: string }> = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
  { id: 'es', label: 'Español' },
]

const fr = {
  'common.cancel': 'Annuler',
  'common.close': 'Fermer',
  'common.closeNotification': 'Fermer la notification',
  'common.delete': 'Supprimer',
  'common.loading': 'Chargement…',
  'common.or': 'ou',
  'common.version': 'Version',
  'common.processing': 'Traitement…',
  'common.error': 'Une erreur est survenue',
  'common.typeToConfirm': 'Tapez {text} pour confirmer',
  'onboarding.extension.title': 'Installez l’extension Coffre',
  'onboarding.extension.description':
    'Votre coffre est prêt. L’extension remplit vos identifiants dans le navigateur et se connecte à cette application.',
  'onboarding.extension.stepInstall': 'Installer l’extension',
  'onboarding.extension.stepPair': 'Associer l’extension',
  'onboarding.extension.installCopy':
    'Coffre garde une copie à jour de l’extension. Chargez-la une fois ; elle suivra ensuite les mises à jour de l’application.',
  'onboarding.extension.chrome':
    'Chrome, Edge ou Brave : ouvrez la page des extensions, activez le mode développeur, puis « Charger l’extension non empaquetée ».',
  'onboarding.extension.firefox':
    'Firefox : ouvrez about:debugging, cliquez sur « Ce Firefox », puis « Charger un module temporaire » et choisissez manifest.json.',
  'onboarding.extension.path': 'Dossier de l’extension',
  'onboarding.extension.reveal': 'Afficher le dossier',
  'onboarding.extension.installed': 'J’ai installé l’extension',
  'onboarding.extension.later': 'Plus tard',
  'onboarding.extension.pairTitle': 'Associez l’extension',
  'onboarding.extension.pairCopy':
    'Ouvrez l’extension dans le navigateur et cliquez sur « Associer ». Coffre affichera un code à confirmer ici.',
  'onboarding.extension.pairWaiting': 'En attente de l’extension…',
  'onboarding.extension.pairCheck': 'Vérifier à nouveau',
  'onboarding.extension.pairDoneTitle': 'Extension associée',
  'onboarding.extension.pairDoneCopy':
    'Vous pouvez remplir vos identifiants depuis le navigateur. Les étapes restent disponibles dans Réglages → Extension navigateur.',
  'onboarding.extension.finish': 'Terminer',
  'onboarding.extension.unavailable':
    'Ce build n’embarque pas l’extension. Utilisez une version publiée de Coffre, puis rouvrez cet assistant depuis les réglages.',
  'onboarding.extension.settingsHint':
    'Vous pourrez retrouver ces étapes dans Réglages → Extension navigateur.',
  'onboarding.extension.revealFailed':
    'Impossible d’ouvrir le dossier de l’extension.',
  'onboarding.extension.reopen': 'Revoir l’assistant d’installation',
  'window.minimize': 'Réduire la fenêtre',
  'window.maximize': 'Agrandir la fenêtre',
  'window.restore': 'Restaurer la fenêtre',
  'window.close': 'Fermer la fenêtre',

  'app.splash.opening': 'Ouverture du coffre local…',
  'quick.searchPlaceholder': 'Rechercher un élément…',
  'quick.escape': 'Échap',
  'quick.recent': 'Récents',
  'quick.results': 'Résultats',
  'quick.empty': 'Aucun élément trouvé',
  'quick.hint': 'Entrée : mot de passe · Alt+I : identifiant · Alt+P : mot de passe · Alt+T : code 2FA',
  'quick.copied': '{label} copié',
  'quick.copyFailed': 'Copie impossible',
  'quick.lockedTitle': 'Coffre verrouillé',
  'quick.lockedCopy': 'Déverrouillez sur place pour copier un élément.',
  'quick.masterPassword': 'Mot de passe maître',
  'quick.unlock': 'Déverrouiller',
  'quick.unlockFailed': 'Mot de passe incorrect',
  'quick.biometric': 'Déverrouiller avec la biométrie',
  'app.vaultLoadFailed.title': 'L’écran du coffre n’a pas pu se charger',
  'app.vaultLoadFailed.copy':
    'Les données locales sont intactes. Rechargez la page pour réessayer.',
  'app.error.title': 'Impossible d’ouvrir le coffre local',
  'app.error.default': 'Le stockage local est inaccessible dans ce navigateur.',
  'app.error.restoreTitle': 'Restaurer une sauvegarde locale',
  'app.error.restoreCopy':
    'Coffre conserve les trois dernières versions du fichier chiffré. Choisissez une sauvegarde et saisissez son mot de passe maître.',
  'app.error.backup': 'Sauvegarde',
  'app.error.mostRecent': 'la plus récente',
  'app.error.items.one': '{count} élément',
  'app.error.items.other': '{count} éléments',
  'app.error.restore': 'Restaurer',
  'app.error.restoreFailed': 'Restauration impossible',
  'app.error.noBackup': 'Aucune sauvegarde locale n’est disponible.',
  'app.error.reload': 'Recharger la page',
  'app.error.erase': 'Effacer et recommencer',
  'app.error.privacy': 'Aucune donnée n’est envoyée à un serveur, même en cas d’erreur.',
  'app.error.eraseTitle': 'Effacer les données locales ?',
  'app.error.eraseDescription':
    'Le coffre et sa sauvegarde stockés dans ce navigateur seront supprimés définitivement.',
  'app.error.eraseConfirm': 'Effacer définitivement',
  'app.error.eraseRequire': 'SUPPRIMER',
  'app.error.storageUnavailable': 'Stockage indisponible',

  'auth.eyebrow': 'Gestionnaire de mots de passe',
  'auth.headline.line1': 'Vos secrets',
  'auth.headline.line2': 'restent',
  'auth.headline.em': 'chez vous.',
  'auth.lead':
    'Un coffre chiffré, stocké uniquement sur cet appareil. Pas de compte, pas de serveur, pas de trace.',
  'auth.feature.encryption.title': 'Chiffrement authentifié',
  'auth.feature.encryption.copy': 'AES-256-GCM, clé dérivée par Argon2id',
  'auth.feature.offline.title': 'Hors ligne par défaut',
  'auth.feature.offline.copy': 'Zéro requête réseau, zéro télémétrie',
  'auth.feature.portable.title': 'Portable et lisible',
  'auth.feature.portable.copy': 'Exportez un fichier .coffre chiffré',
  'auth.visual.encrypted': 'chiffré',
  'auth.visual.local': 'local',
  'auth.noConnection': 'Aucune connexion',
  'auth.setupEyebrow': 'Première utilisation',
  'auth.lockedEyebrow': 'Coffre local',
  'auth.createTitle': 'Créer votre coffre',
  'auth.unlockTitle': 'Déverrouiller',
  'auth.createSubtitle':
    'Un seul mot de passe protège tout. Choisissez-le solide et mémorisable.',
  'auth.unlockSubtitle':
    'Saisissez votre mot de passe maître pour déchiffrer vos données.',
  'auth.vaultCount.one': '{count} coffre',
  'auth.vaultCount.other': '{count} coffres',
  'auth.itemCount.one': '{count} élément',
  'auth.itemCount.other': '{count} éléments',
  'auth.noItems': 'Aucun élément',
  'auth.modifiedAt': 'modifié le {date}',
  'auth.biometric.checking': 'Vérification…',
  'auth.biometric.unlock': 'Déverrouiller avec la biométrie',
  'auth.prf.unlock': 'Déverrouiller avec une clé de sécurité',
  'auth.prf.checking': 'Vérification de la clé…',
  'auth.prf.orPassword': 'ou avec le mot de passe',
  'auth.biometric.orPassword': 'ou avec le mot de passe',
  'auth.field.vaultName': 'Nom du coffre',
  'auth.field.masterPassword': 'Mot de passe maître',
  'auth.field.password': 'Mot de passe',
  'auth.field.confirmPassword': 'Confirmer le mot de passe',
  'auth.placeholder.vaultName': 'Personnel',
  'auth.placeholder.passwordCreate': '12 caractères minimum',
  'auth.placeholder.passwordUnlock': 'Saisissez votre mot de passe',
  'auth.placeholder.confirm': 'Répétez le mot de passe',
  'auth.password.show': 'Afficher le mot de passe',
  'auth.password.hide': 'Masquer le mot de passe',
  'auth.error.passwordWeak':
    'Choisissez un mot de passe de 12 caractères minimum, moins devinable.',
  'auth.error.passwordMismatch': 'Les deux mots de passe ne correspondent pas.',
  'auth.error.acknowledge': 'Confirmez avoir compris que la récupération est optionnelle.',
  'auth.error.generic': 'Une erreur est survenue',
  'auth.error.biometric': 'Déverrouillage biométrique impossible',
  'auth.error.prf': 'Déverrouillage par clé de sécurité impossible',
  'auth.mismatchHint': 'Les mots de passe ne correspondent pas.',
  'auth.acknowledge.bold': 'Aucune récupération par défaut.',
  'auth.acknowledge.copy':
    'Si j’oublie ce mot de passe et que je n’ai pas configuré de phrase de récupération, mes données seront définitivement inaccessibles.',
  'auth.requirement.password': 'Mot de passe : 12 caractères minimum, difficile à deviner.',
  'auth.requirement.confirm': 'Confirmez le mot de passe dans le second champ.',
  'auth.requirement.acknowledge': 'Cochez la reconnaissance ci-dessus pour continuer.',
  'auth.busy.creating': 'Création du coffre…',
  'auth.busy.decrypting': 'Déchiffrement…',
  'auth.action.create': 'Créer mon coffre',
  'auth.action.unlock': 'Déverrouiller',
  'auth.action.restore': 'Restaurer un fichier .coffre',
  'auth.action.lanRestore': 'Synchroniser depuis un autre appareil',
  'auth.action.recovery': 'Déverrouiller avec une phrase de récupération',
  'auth.action.more': 'Autres options',
  'auth.theme.toLight': 'Passer en thème clair',
  'auth.theme.toDark': 'Passer en thème sombre',
  'auth.action.erase': 'Effacer le coffre local…',
  'auth.fineprint':
    'Modèle de chiffrement inspiré du projet open source Proton Pass. Coffre sous licence GPL-3.0, sans aucun service distant.',
  'auth.footer.local': 'Local-first · Aucune connexion',
  'auth.footer.offline': 'Fait pour rester hors ligne',
  'auth.lan.title': 'Recevoir le coffre par le réseau local',
  'auth.lan.description':
    'Associez cet appareil à un appareil déjà configuré sur le même réseau Wi-Fi. Le coffre chiffré et ses pièces jointes sont transférés directement, sans Internet.',
  'auth.lan.code': 'Code d’appairage',
  'auth.lan.codeHint':
    'Sur l’autre appareil, ouvrez Réglages → Synchronisation → Synchronisation locale, créez un code puis copiez-le ici.',
  'auth.lan.pair': 'Associer',
  'auth.lan.paired': 'Appareil associé : {name}',
  'auth.lan.instructions':
    'Sur l’autre appareil, cliquez sur « Recevoir une synchronisation ». La réception se fera automatiquement ici.',
  'auth.lan.waiting': 'En attente de l’autre appareil…',
  'auth.lan.receivedToast': 'Coffre reçu par le réseau local.',
  'auth.lan.empty': 'L’autre appareil n’a pas envoyé de coffre.',
  'auth.lan.receiveError': 'Réception impossible.',
  'auth.lan.timeout':
    'Délai dépassé. Vérifiez que les deux appareils sont sur le même réseau.',
  'auth.lan.pairError': 'Appairage impossible.',
  'auth.lan.retry': 'Réessayer',
  'auth.lan.received':
    'Coffre reçu. Saisissez son mot de passe maître pour l’importer.',
  'auth.lan.blobs': 'Pièces jointes reçues : {count}.',
  'auth.lan.password': 'Mot de passe maître du coffre',
  'auth.lan.import': 'Importer et déverrouiller',
  'auth.lan.importError': 'Import impossible',
  'auth.lan.success': 'Coffre importé et déverrouillé',
  'auth.restore.title': 'Restaurer un coffre',
  'auth.restore.description':
    'Choisissez un fichier .coffre exporté depuis Coffre, puis saisissez son mot de passe maître.',
  'auth.restore.busy': 'Restauration…',
  'auth.restore.action': 'Restaurer',
  'auth.restore.success': 'Coffre restauré et déverrouillé',
  'auth.restore.choose': 'Choisir un fichier .coffre',
  'auth.restore.local': 'Le fichier reste sur cet appareil',
  'auth.restore.password': 'Mot de passe maître du fichier',
  'auth.restore.passwordPlaceholder': 'Saisissez le mot de passe du fichier',
  'auth.restore.replace':
    'Je comprends que le coffre actuellement stocké dans ce navigateur sera remplacé.',
  'auth.restore.tooLarge': 'Fichier trop volumineux (100 Mo maximum).',
  'auth.restore.error': 'Import impossible',
  'auth.erase.title': 'Effacer le coffre local ?',
  'auth.erase.description':
    'Cette action supprime définitivement le coffre stocké dans ce navigateur. Elle est irréversible. Pensez à exporter une sauvegarde avant de continuer.',
  'auth.erase.confirm': 'Effacer définitivement',
  'auth.erase.require': 'EFFACER',
  'auth.erase.success': 'Coffre local effacé',

  'sidebar.navigation': 'Navigation du coffre',
  'sidebar.close': 'Fermer le menu',
  'sidebar.security.label': 'Sécurité du coffre',
  'layout.resizeSidebar': 'Redimensionner la barre latérale',
  'layout.resizeList': 'Redimensionner la liste des éléments',
  'layout.resetSize': 'Réinitialiser la largeur',
  'sidebar.filters': 'Filtres',
  'sidebar.dashboard': 'Tableau de bord',
  'sidebar.home': 'Accueil',
  'sidebar.library': 'Bibliothèque',
  'sidebar.pinned': 'Épinglés',
  'sidebar.pinUp': 'Monter {title}',
  'sidebar.pinDown': 'Descendre {title}',
  'sidebar.otherTypes': 'Autres types',
  'sidebar.vaults': 'Coffres',
  'sidebar.vaultSelector': 'Choisir un coffre',
  'sidebar.allVaults': 'Tous les coffres',
  'sidebar.createVault': 'Créer un coffre',
  'sidebar.renameVault': 'Renommer {name}',
  'sidebar.deleteVault': 'Supprimer {name}',
  'sidebar.rename': 'Renommer',
  'sidebar.delete': 'Supprimer',
  'sidebar.settings': 'Réglages',
  'sidebar.generator': 'Générateur',
  'sidebar.lock': 'Verrouiller',
  'sidebar.security': 'Sécurité',
  'sidebar.security.ok': 'Aucune connexion analysée',
  'sidebar.security.issues.one': '{count} à revoir',
  'sidebar.security.issues.other': '{count} à revoir',
  'sidebar.security.noIssue': 'aucun problème',
  'sidebar.sync': 'Synchronisation',
  'sidebar.sync.copy': 'Des fichiers ont changé dans le dossier',
  'sidebar.autoLock.after': 'Verrouillage automatique après {count} min',
  'sidebar.autoLock.off': 'Verrouillage automatique désactivé',
  'sidebar.localFirst': 'local-first',

  'filter.all': 'Tous les éléments',
  'filter.favorites': 'Favoris',
  'filter.recent': 'Récents',
  'filter.expiring': 'Bientôt expirés',
  'filter.trash': 'Corbeille',
  'filter.login': 'Connexions',
  'filter.card': 'Cartes',
  'filter.note': 'Notes',
  'filter.identity': 'Identités',
  'filter.passkey': 'Passkeys',
  'security.category.breached': 'Compromis',
  'security.category.weak': 'Faibles',
  'security.category.reused': 'Réutilisés',
  'security.category.similar': 'Variantes proches',
  'security.category.no2fa': 'Sans 2FA',
  'security.category.passkey': 'Passkey disponible',
  'security.category.noHttps': 'Sans HTTPS',
  'security.category.old': 'Anciens',
  'security.category.incomplete': 'Incomplètes',
  'security.category.duplicates': 'Doublons',
  'security.category.phishing': 'Trompeurs',
  'security.issue.breached': 'Mot de passe compromis',
  'security.issue.weak': 'Mot de passe faible',
  'security.issue.reused': 'Mot de passe réutilisé',
  'security.issue.similar': 'Variante proche',
  'security.issue.no2fa': 'Sans 2FA',
  'security.issue.passkey': 'Passkey disponible',
  'security.issue.noHttps': 'Site sans HTTPS',
  'security.issue.old': 'Mot de passe ancien',
  'security.issue.incomplete': 'Connexion incomplète',
  'security.issue.duplicates': 'Site en doublon',
  'security.issue.phishing': 'Site trompeur',
  'security.title': 'Sécurité du coffre',
  'security.description':
    'Analyse locale des connexions actives. Aucun mot de passe ne quitte l’appareil.',
  'security.analyzing': 'Analyse de sécurité en cours…',
  'security.analysisError':
    'Analyse de sécurité impossible pour le moment. Fermez puis rouvrez ce bilan pour réessayer.',
  'security.score.excellent': 'Excellent',
  'security.score.good': 'Bon',
  'security.score.fair': 'À améliorer',
  'security.score.critical': 'Critique',
  'security.noLogins': 'Aucune connexion à analyser',
  'security.excellent': 'Excellent — aucun problème détecté',
  'security.affected.one': '{label} · {count} élément à revoir',
  'security.affected.other': '{label} · {count} éléments à revoir',
  'security.reason.noLogins': 'Ajoutez une connexion pour commencer l’analyse.',
  'security.reason.noIssues': 'Aucun problème détecté sur les connexions actives.',
  'security.reason.breached.one':
    '{count} connexion sur {total} figure dans une fuite connue.',
  'security.reason.breached.other':
    '{count} connexions sur {total} figurent dans une fuite connue.',
  'security.reason.weak.one':
    '{count} connexion sur {total} est faible ou réutilisée.',
  'security.reason.weak.other':
    '{count} connexions sur {total} sont faibles ou réutilisées.',
  'security.reason.issues.one': '{count} connexion sur {total} à vérifier.',
  'security.reason.issues.other': '{count} connexions sur {total} à vérifier.',
  'security.capped':
    'Score plafonné à 40/100 : plus de la moitié des connexions sont faibles ou réutilisées.',
  'security.distribution.aria':
    '{strong} mots de passe solides, {medium} moyens, {weak} faibles',
  'security.legend.strong': 'Solides',
  'security.legend.medium': 'Moyens',
  'security.legend.weak': 'Faibles',
  'security.empty':
    'Mots de passe solides, aucun doublon, aucune réutilisation et pas de connexion incomplète. Continuez à utiliser des mots de passe uniques et la double authentification.',
  'security.plan.title': 'Plan d’action',
  'security.plan.copy': 'Corrigez d’abord les problèmes les plus urgents.',
  'security.plan.action.one': '{count} action prioritaire',
  'security.plan.action.other': '{count} actions prioritaires',
  'security.weak': 'Faibles',
  'security.weak.hint': 'Mots de passe faciles à deviner',
  'security.reused': 'Réutilisés',
  'security.reused.hint': 'Un même mot de passe pour plusieurs comptes',
  'security.no2fa': 'Sans 2FA',
  'security.no2fa.hint': 'Aucune double authentification',
  'security.passkey': 'Passkeys disponibles',
  'security.passkey.hint': 'Connexion sans mot de passe possible',
  'security.noHttps': 'Sites sans HTTPS',
  'security.noHttps.hint': 'URL servie en clair sur le réseau',
  'security.similar': 'Variantes proches',
  'security.similar.hint': 'Des mots de passe qui se ressemblent se devinent ensemble.',
  'security.old': 'Non modifiés depuis un an',
  'security.old.hint': 'Un mot de passe inchangé mérite une vérification.',
  'security.incomplete': 'Connexions incomplètes',
  'security.incomplete.hint': 'Il manque un identifiant, un mot de passe ou une URL.',
  'security.duplicates': 'Sites en doublon',
  'security.duplicates.hint': 'Plusieurs éléments pointent vers le même site.',
  'security.phishing': 'Sites trompeurs',
  'security.phishing.hint': 'Adresse qui imite un site connu',
  'security.breached': 'Mots de passe compromis',
  'security.breached.hint': 'Retrouvés dans une fuite connue',
  'security.breach.title': 'Fuites connues',
  'security.breach.privacy':
    'Seuls les 5 premiers caractères du SHA-1 sont envoyés à Have I Been Pwned. Le mot de passe et le hash complet restent sur l’appareil.',
  'security.breach.off':
    'Surveillance désactivée. Activez-la dans les réglages de sécurité.',
  'security.breach.idle':
    'Aucune vérification récente. Lancez-la quand vous le souhaitez.',
  'security.breach.checking': 'Vérification…',
  'security.breach.none': 'Aucun mot de passe compromis détecté.',
  'security.breach.found.one': '{count} mot de passe compromis détecté.',
  'security.breach.found.other': '{count} mots de passe compromis détectés.',
  'security.breach.error': 'Vérification impossible. Réessayez plus tard.',
  'security.breach.check': 'Vérifier maintenant',
  'security.breach.settings': 'Ouvrir les réglages',
  'security.categoryHint':
    'Chaque action ouvre la liste filtrée dans la vue principale.',
  'security.export': 'Exporter le rapport',
  'security.noLoginsHint': 'Ajoutez une connexion pour lancer l’analyse locale.',
  'security.footnote':
    'Analyse locale sur les connexions actives. La vérification de fuites, optionnelle, n’envoie qu’un préfixe SHA-1 de 5 caractères ; les notes, cartes, identités, pièces jointes et éléments en corbeille ne sont pas inclus.',
  'security.history.title': 'Évolution du score',
  'security.history.empty':
    'L’historique se construit jour après jour. Revenez demain pour voir la première évolution.',
  'security.history.range.one': '{from} → {to} · {count} mesure',
  'security.history.range.other': '{from} → {to} · {count} mesures',
  'security.history.aria':
    'Évolution du score de sécurité du {from} au {to} : de {first} à {last}, minimum {min}, maximum {max}.',
  'security.history.min': 'Min.',
  'security.history.max': 'Max.',
  'security.history.current': 'Actuel',
  'security.history.scoringChanged':
    'Le calcul du score a changé : la rupture de la courbe est normale.',
  'merge.title': 'Fusionner les doublons',
  'merge.description':
    'Choisissez l’élément à conserver. Les champs manquants seront repris des autres éléments, sans jamais écraser ceux du survivant.',
  'merge.action': 'Fusionner',
  'merge.survivorLabel': 'Élément à conserver',
  'merge.confirmCopy':
    'Les autres éléments seront déplacés dans la corbeille, avec leur historique et leurs pièces jointes. Vous pourrez les restaurer à tout moment ; rien n’est supprimé définitivement.',
  'merge.summary.title': 'Champs repris des autres éléments',
  'merge.summary.none': 'Aucun champ complémentaire à reprendre.',
  'merge.summary.favorite': 'Ajouté aux favoris',
  'merge.summary.fields': 'Champs remplis : {fields}',
  'merge.summary.tags.one': '{count} étiquette ajoutée',
  'merge.summary.tags.other': '{count} étiquettes ajoutées',
  'merge.summary.urls.one': '{count} adresse ajoutée',
  'merge.summary.urls.other': '{count} adresses ajoutées',
  'merge.summary.customAdded.one': '{count} champ personnalisé ajouté',
  'merge.summary.customAdded.other': '{count} champs personnalisés ajoutés',
  'merge.summary.customFilled.one': '{count} champ personnalisé rempli',
  'merge.summary.customFilled.other': '{count} champs personnalisés remplis',
  'merge.summary.attachments.one': '{count} pièce jointe ajoutée',
  'merge.summary.attachments.other': '{count} pièces jointes ajoutées',
  'merge.summary.related.one': '{count} élément lié ajouté',
  'merge.summary.related.other': '{count} éléments liés ajoutés',
  'merge.summary.codes.one': '{count} code de secours ajouté',
  'merge.summary.codes.other': '{count} codes de secours ajoutés',
  'merge.duplicates.copy.one': '{count} élément partage ce site.',
  'merge.duplicates.copy.other': '{count} éléments partagent ce site.',
  'merge.refused.passkey': 'Les passkeys ne peuvent pas être fusionnées.',
  'merge.refused.type-mismatch':
    'Seuls des éléments du même type peuvent être fusionnés.',
  'merge.refused.deleted':
    'Un élément en corbeille ne peut pas participer à une fusion.',
  'merge.refused.same-item': 'Un élément ne peut pas être fusionné avec lui-même.',
  'merge.field.title': 'Titre',
  'merge.field.username': 'Identifiant',
  'merge.field.password': 'Mot de passe',
  'merge.field.urls': 'Adresses',
  'merge.field.totp': 'Double authentification (TOTP)',
  'merge.field.notes': 'Notes',
  'merge.field.expiresAt': 'Échéance',
  'merge.field.templateId': 'Modèle',
  'merge.field.autotypeSequence': 'Saisie automatique',
  'merge.field.emailAlias': 'Alias e-mail',

  'vault.appEyebrow': 'Coffre local',
  'vault.openMenu': 'Ouvrir le menu',
  'vault.search': 'Rechercher un élément…',
  'vault.searchLabel': 'Rechercher un élément',
  'vault.newItem': 'Nouvel élément',
  'vault.encryptedLocally': 'Chiffré localement',
  'vault.select': 'Sélectionner',
  'vault.cancelSelection': 'Annuler',
  'vault.sort': 'Trier les éléments',
  'vault.sortBy': 'Trier par',
  'vault.listOptions': 'Options de la liste',
  'vault.groupByDate': 'Grouper par date',
  'vault.dateGroup.today': 'Aujourd’hui',
  'vault.dateGroup.yesterday': 'Hier',
  'vault.dateGroup.week': '7 derniers jours',
  'vault.dateGroup.month': 'Ce mois-ci',
  'vault.dateGroup.unknown': 'Sans date',
  'vault.sort.lastUsed': 'Dernière utilisation',
  'vault.sort.nameAsc': 'Nom A–Z',
  'vault.sort.nameDesc': 'Nom Z–A',
  'vault.sort.updated': 'Modifiés',
  'vault.sort.created': 'Créés',
  'vault.sort.type': 'Par type',
  'vault.selected.one': '{count} sélectionné',
  'vault.selected.other': '{count} sélectionnés',
  'vault.selectAll': 'Tout sélectionner',
  'vault.deselectAll': 'Tout désélectionner',
  'vault.addFavorite': 'Ajouter aux favoris',
  'vault.removeFavorite': 'Retirer des favoris',
  'vault.trash': 'Corbeille',
  'vault.trashNotice':
    'Les éléments de la corbeille restent chiffrés et peuvent être restaurés.',
  'vault.trashVaultFilter': 'Coffre de la corbeille',
  'vault.trashEmptyForVault.title': 'Corbeille vide pour ce coffre',
  'vault.trashEmptyForVault.copy':
    'Aucun élément de ce coffre n’est dans la corbeille. Choisissez un autre coffre pour voir les éléments supprimés ailleurs.',
  'vault.trashShowAllVaults': 'Voir tous les coffres',
  'vault.emptyTrash': 'Vider la corbeille',
  'vault.emptyTrash.title': 'La corbeille est vide',
  'vault.emptyTrash.copy':
    'Les éléments supprimés apparaîtront ici. Vous pourrez les restaurer ou les supprimer définitivement.',
  'vault.backToList': 'Retour à {list}',
  'vault.itemCount.none': 'Aucun élément',
  'vault.dashboardTitle': 'Tableau de bord',
  'vault.dashboardSub': 'Vue d’ensemble de votre coffre',
  'vault.home': 'Accueil',
  'vault.backToLibrary': 'Revenir à la bibliothèque',
  'vault.emptyExpiring.title': 'Aucune échéance proche',
  'vault.emptyExpiring.copy':
    'Ajoutez une date d’échéance à une carte, un document d’identité ou un mot de passe pour le voir apparaître ici soixante jours avant terme.',
  'vault.viewAll': 'Voir tous les éléments',
  'vault.showAll': 'Tout afficher',
  'vault.all': 'Tout',
  'vault.vaultTab': 'Coffre',
  'vault.filters': 'Filtres',
  'vault.mainNavigation': 'Navigation principale',
  'vault.emptyVault.title': 'Votre coffre est vide',
  'vault.emptyVault.copy':
    'Ajoutez votre première connexion. Tout est chiffré dans le navigateur avant d’être écrit sur le disque.',
  'vault.addItem': 'Ajouter un élément',
  'vault.createVault': 'Créer un coffre',
  'vault.noResult.title': 'Aucun résultat',
  'vault.noResult.copy':
    'Aucun élément ne correspond à ce filtre ou à cette recherche. Essayez un autre mot-clé.',
  'vault.resetFilters': 'Réinitialiser les filtres',
  'vault.noSelection.title': 'Aucun élément sélectionné',
  'vault.noSelection.copy':
    'Choisissez un élément dans la liste pour afficher ses champs, son code 2FA et ses pièces jointes.',
  'vault.footer.storage': 'Stockage local · IndexedDB',
  'vault.footer.format': 'Format chiffré v4',
  'vault.warnings.one': '{count} avertissement pendant le déchiffrement',
  'vault.warnings.other': '{count} avertissements pendant le déchiffrement',
  'vault.warnings.details': 'Voir les détails',
  'vault.warnings.dismiss': 'Ignorer les avertissements',
  'vault.deletedOn': 'Supprimé le {date}',
  'vault.securityIssue': 'Problème de sécurité',
  'vault.attachments.one': '{count} pièce jointe',
  'vault.attachments.other': '{count} pièces jointes',
  'vault.favorite': 'Favori',
  'vault.pinned': 'Épinglé',
  'itemType.login': 'Connexion',
  'itemType.note': 'Note',
  'itemType.card': 'Carte',
  'itemType.identity': 'Identité',
  'itemType.bankAccount': 'Compte et carte',
  'itemType.passkey': 'Passkey',
  'itemType.sshKey': 'Clé SSH',
  'itemType.wifi': 'Wi-Fi',
  'itemType.apiCredential': 'Identifiant d’API',
  'itemType.softwareLicense': 'Licence logicielle',
  'itemType.document': 'Document',
  'itemType.recoveryCodes': 'Codes de secours',
  'filter.bankAccount': 'Comptes et cartes',
  'filter.sshKey': 'Clés SSH',
  'filter.wifi': 'Wi-Fi',
  'filter.apiCredential': 'Identifiants d’API',
  'filter.softwareLicense': 'Licences logicielles',
  'filter.document': 'Documents',
  'filter.recoveryCodes': 'Codes de secours',
  'itemSubtitle.passkey': 'Passkey',
  'itemSubtitle.note': 'Note sécurisée',
  'itemSubtitle.card': 'Carte bancaire',
  'vault.itemCount.one': '{count} élément',
  'vault.itemCount.other': '{count} éléments',
  'vault.expiryToast.one': '{count} échéance à vérifier',
  'vault.expiryToast.other': '{count} échéances à vérifier',
  'vault.categoryCount': '{count} dans cette catégorie',
  'vault.expiringCount': '{count} avec une échéance proche',
  'vault.readOnlyTooltip': 'Coffre en lecture seule : vérifiez l’intégrité du fichier',
  'vault.readOnlyTitle': 'Coffre ouvert en lecture seule',
  'vault.detail': 'Détail',
  'vault.creating': 'Création',
  'vault.detailTitle': 'Détail de l’élément',
  'vault.integrityWarning':
    'L’intégrité du fichier n’a pas pu être vérifiée : aucune modification ne sera enregistrée. Exportez une sauvegarde et vérifiez l’origine du fichier.',
  'vault.listLabel': 'Liste des éléments',
  'vault.encryptedTooltip': 'Chiffré localement. Aucune donnée ne quitte cet appareil.',
  'vault.selectionMode': 'Sélection multiple',
  'vault.selectionActions': 'Actions sur la sélection',
  'vault.emptyCategory.title': 'Aucun élément dans cette catégorie',
  'vault.emptyCategory.copy': 'Bonne nouvelle : rien à corriger ici pour le moment.',
  'vault.vaultDeleted': 'Coffre supprimé',
  'vault.favorite.added.one': '{count} élément ajouté aux favoris',
  'vault.favorite.added.other': '{count} éléments ajoutés aux favoris',
  'vault.favorite.removed.one': '{count} élément retiré des favoris',
  'vault.favorite.removed.other': '{count} éléments retirés des favoris',
  'vault.favorite.none': 'Aucun favori modifié',
  'vault.trash.moved.one': '{count} élément déplacé dans la corbeille',
  'vault.trash.moved.other': '{count} éléments déplacés dans la corbeille',
  'vault.trash.restored.one': '{count} élément restauré',
  'vault.trash.restored.other': '{count} éléments restaurés',
  'vault.trash.restorePartial': 'Restauration partielle : {restored} restauré(s), {failed} sans restauration possible.',
  'vault.trash.restoreFailed.one': '{count} élément n’a pas pu être restauré',
  'vault.trash.restoreFailed.other': '{count} éléments n’ont pas pu être restaurés',
  'vault.trash.none': 'Aucun élément déplacé',
  'vault.trash.bulkTitle.one': 'Mettre {count} élément à la corbeille ?',
  'vault.trash.bulkTitle.other': 'Mettre {count} éléments à la corbeille ?',
  'vault.trash.bulkDescription':
    'Les éléments resteront chiffrés et pourront être restaurés depuis la corbeille.',
  'vault.trash.bulkConfirm': 'Mettre à la corbeille',
  'vault.emptyTrash.alreadyEmpty': 'La corbeille est déjà vide',
  'vault.deleteVault.title': 'Supprimer « {name} » ?',
  'vault.deleteVault.description.one':
    'Ce coffre contient {count} élément. Le coffre et tous ses éléments seront définitivement supprimés.',
  'vault.deleteVault.description.other':
    'Ce coffre contient {count} éléments. Le coffre et tous ses éléments seront définitivement supprimés.',
  'vault.deleteVault.confirm': 'Supprimer le coffre',
  'vault.emptyTrash.titleConfirm': 'Vider la corbeille ?',
  'vault.emptyTrash.description.one':
    '{count} élément et ses pièces jointes seront définitivement supprimés. Cette action est irréversible.',
  'vault.emptyTrash.description.other':
    '{count} éléments et leurs pièces jointes seront définitivement supprimés. Cette action est irréversible.',
  'vault.emptyTrash.confirm': 'Vider définitivement',
  'vault.emptyTrash.require': 'SUPPRIMER',
  'vault.emptyTrash.done.one': '{count} élément supprimé définitivement',
  'vault.emptyTrash.done.other': '{count} éléments supprimés définitivement',
  'vault.footer.offline': 'Hors ligne par défaut',
  'vault.footer.settings': 'Réglages',
  'vault.footer.lock': 'Verrouiller',
  'vault.footer.recent': 'Récents',
  'vault.footer.security': 'Sécurité',

  'sshAgent.title': 'Agent SSH',
  'sshAgent.description': 'Signez avec les clés SSH du coffre sans les exporter.',
  'sshAgent.start': 'Activer l’agent',
  'sshAgent.stop': 'Arrêter l’agent',
  'sshAgent.running': 'Agent actif',
  'sshAgent.identities': '{count} clé(s) SSH',
  'sshAgent.noKeys': 'Ajoutez une clé SSH au coffre avant d’activer l’agent.',
  'sshAgent.stopped': 'L’agent est arrêté.',
  'sshAgent.started': 'Agent SSH activé',
  'sshAgent.stoppedToast': 'Agent SSH arrêté',
  'sshAgent.error': 'Opération impossible',
  'sshAgent.copySocket': 'Copier le chemin du socket',
  'sshAgent.approval.title': 'Demande de signature SSH',
  'sshAgent.approval.description': 'Une application demande une signature avec une clé du coffre.',
  'sshAgent.approval.key': 'Clé',
  'sshAgent.approval.fingerprint': 'Empreinte',
  'sshAgent.approval.algorithm': 'Algorithme',
  'sshAgent.approval.data': 'Données à signer',
  'sshAgent.approval.bytes': '{count} octets',
  'sshAgent.approval.digest': 'Empreinte des données (SHA-256)',
  'sshAgent.approval.preview': 'Aperçu des données',
  'sshAgent.approval.approve': 'Signer',
  'sshAgent.approval.deny': 'Refuser',
  'sshAgent.approval.touchId': 'Confirmer la signature SSH avec la biométrie',
  'sshAgent.approval.touchIdHint': 'Une authentification biométrique sera demandée après avoir cliqué sur Signer.',
  'sshAgent.approval.touchIdCancelled': 'Confirmation biométrique annulée.',
  'sshAgent.approval.remember': 'Autoriser cette clé pendant 15 secondes',
  'sshAgent.approval.rememberHint': 'Les signatures suivantes avec la même clé seront approuvées sans nouvelle demande.',
  'settings.title': 'Réglages',
  'settings.description': 'Préférences locales, sécurité, sauvegardes et stockage.',
  'settings.general': 'Général',
  'settings.general.description': 'Ces préférences restent dans ce navigateur.',
  'settings.language': 'Langue',
  'settings.language.description': 'Langue de l’interface et des dates.',
  'settings.appearance': 'Apparence',
  'settings.appearance.dark': 'Sombre',
  'settings.appearance.light': 'Clair',
  'settings.appearance.system': 'Suivre le système',
} as const

export type MessageKey = keyof typeof fr

/**
 * Catalogue anglais, chargé à la demande (U26) : le fichier principal ne
 * contient que le français, langue par défaut. `loadLocale` est appelé par
 * `main.tsx` avant le premier rendu quand la langue enregistrée est
 * l'anglais, et par `I18nProvider` lors d'un changement de langue. Le chunk
 * est précaché par le service worker avec le reste du build : aucun réseau
 * n'est attendu, hors ligne compris.
 */
let enCatalog: Record<MessageKey, string> | null = null
let enLoading: Promise<void> | null = null
let esCatalog: Record<MessageKey, string> | null = null
let esLoading: Promise<void> | null = null

export function registerEnCatalog(catalog: Record<MessageKey, string>): void {
  enCatalog = catalog
}

export function registerEsCatalog(catalog: Record<MessageKey, string>): void {
  esCatalog = catalog
}

/** Les deux catalogues de la langue (clés et textes sources) sont-ils en mémoire ? */
export function isLocaleLoaded(locale: Locale): boolean {
  if (locale === 'fr') return true
  if (locale === 'en') return enCatalog !== null && isEnTextLoaded()
  return esCatalog !== null && isEsTextLoaded()
}

function loadEnCatalog(): Promise<void> {
  if (enCatalog) return Promise.resolve()
  enLoading ??= import('./i18n-en')
    .then((module) => {
      registerEnCatalog(module.en)
    })
    .finally(() => {
      enLoading = null
    })
  return enLoading
}

function loadEsCatalog(): Promise<void> {
  if (esCatalog) return Promise.resolve()
  esLoading ??= import('./i18n-es')
    .then((module) => {
      registerEsCatalog(module.es)
    })
    .finally(() => {
      esLoading = null
    })
  return esLoading
}

/** Charge les catalogues de la langue demandée ; le français est déjà présent. */
export async function loadLocale(locale: Locale): Promise<void> {
  if (locale === 'en') {
    await Promise.all([loadEnCatalog(), loadEnTextCatalog()])
  } else if (locale === 'es') {
    await Promise.all([loadEsCatalog(), loadEsTextCatalog()])
  }
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params: Record<string, string | number> = {},
): string {
  const catalog = locale === 'en' ? enCatalog : locale === 'es' ? esCatalog : null
  const template = catalog?.[key] ?? fr[key]
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

/** Locale BCP 47 pour `Intl`. */
export function intlLocale(locale: Locale): string {
  if (locale === 'en') return 'en-US'
  if (locale === 'es') return 'es-ES'
  return 'fr-FR'
}

/** Clé de pluriel simple. */
export function pluralKey(
  count: number,
  one: MessageKey,
  other: MessageKey,
): MessageKey {
  return count === 1 ? one : other
}

export type Translate = (
  key: MessageKey,
  params?: Record<string, string | number>,
) => string
