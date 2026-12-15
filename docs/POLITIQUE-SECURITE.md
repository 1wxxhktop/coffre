# Politique de sécurité publique de Coffre

Cette page est la page publique dédiée à la divulgation responsable de
Coffre. Elle réutilise les formulations déjà publiées dans le dépôt et
n’ajoute aucun engagement nouveau : en cas d’écart, les documents liés
font foi.

Le détail technique est dans [SECURITY.md](SECURITY.md). Le fichier
lisible par machine est `public/.well-known/security.txt`, validé par
`bun run lint` (contact, politique, langues et date d’expiration).

## Portée

Selon [VERSIONING.md](VERSIONING.md), il y a une seule version produit
pour l’application web/PWA, la coque Tauri, l’extension, le CLI, l’agent
SSH, le FFI et les crates Rust.

La version de référence écrite dans `VERSIONING.md` est 0.18.0. Pour le
support, le même document (§ 7) écrit que la version mineure précédente
reste supportée pour la lecture pendant au moins une release mineure ;
cette page ne promet pas de support au-delà de ce texte.

## Canal de signalement

Pour signaler une vulnérabilité, n’ouvrez pas d’issue publique. Le canal
publié est l’avis de sécurité privé GitHub :

<https://github.com/1wxxhktop/coffre/security/advisories/new>

Les champs déjà publiés dans `public/.well-known/security.txt` sont :

- **Preferred-Languages** : `fr, en` — français, anglais ;
- **Expires** : `2027-11-09T00:00:00Z` — 9 novembre 2027.

Aucun autre contact, adresse ou délai n’est ajouté par cette page.

## Contenu d’un signalement utile

Un signalement doit inclure la version, la plateforme, les étapes de
reproduction et une preuve de concept minimale, ainsi que l’impact
estimé. Il ne doit contenir ni secret réel ni donnée personnelle :
ne joignez jamais un vrai coffre ni un vrai mot de passe, et n’accédez
pas sans autorisation à des systèmes tiers pour démontrer le problème.

## Prime et divulgation coordonnée

Le projet ne propose pas encore de prime financière.

Les échanges restent privés jusqu’à la publication d’un correctif.

## Références

- Détail technique et modèle de menace : [SECURITY.md](SECURITY.md) ;
- Fichier lisible par machine : `public/.well-known/security.txt`
  (son champ Policy pointe vers `docs/SECURITY.md`) ;
- Versions et support : [VERSIONING.md](VERSIONING.md).
