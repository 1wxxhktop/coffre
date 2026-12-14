# Site de documentation de Coffre (O01)

Le site est un ensemble de pages HTML statiques générées depuis les fichiers
Markdown du dépôt : `README.md`, `CHANGELOG.md`, `SECURITY.md`,
`CONTRIBUTING.md`, `AGENTS.md` et tous les documents de `docs/`. Aucun texte
n’est recopié dans le site : chaque page est rendue depuis sa source, et la
page d’accueil ne fait que relier, par thème, des sections qui existent déjà.

## Construire et servir en local

```bash
bun run docs:build    # génère site/dist/ (dossier ignoré par Git)
bun run docs:serve    # construit puis sert sur http://127.0.0.1:4173/
```

Aucune installation n’est requise au-delà de Node (>= 18) : le générateur
(`site/build.mjs`) n’utilise que la bibliothèque standard. Le `--serve` de
rechange accepte `--port=8080`. Le service n’écoute que sur `127.0.0.1`.

La compilation vérifie aussi les liens internes : lien vers un fichier
absent, ancre de titre inexistante ou ressource externe chargée par une page
font échouer le build. Tout nouveau document ajouté dans `docs/` doit être
déclaré dans `site/site.json` (page + catégorie), sinon le build échoue —
c’est ce qui garantit que les liens entre documents trouvent toujours une
page sur le site.

## Choix d’outillage

| Option écartée | Raison |
| --- | --- |
| VitePress, Docusaurus, MkDocs | Nouvel arbre de dépendances (framework, thèmes, Python pour MkDocs), poids et maintenance supplémentaires, alors que les documents sont déjà écrits en Markdown simple. |
| Dépendance Markdown seule (`marked`, `markdown-it`) | Le corpus n’utilise ni liens de référence ni HTML notable ; un convertisseur maison couvrant titres, listes, tableaux, citations, blocs de code, liens et images suffit, et le build ci-dessus signale toute construction non prise en charge. |
| Rendu côté client (JS dans le navigateur) | Imposerait un moteur Markdown livré au visiteur et un appel de plus à maintenir. |

Le choix retenu — un script Node sans dépendance — coûte zéro installation
en CI, zéro mise à jour de sécurité sur un parseur ajouté, et produit des
pages sans JavaScript, sans police externe et sans traceur. Les seuls liens
externes du site sont ceux, en texte, que contiennent déjà les documents
sources (par exemple le dépôt GitHub) : ils ne sont jamais chargés
automatiquement.

Limite assumée : le convertisseur est un sous-ensemble sûr de Markdown, pas
un moteur complet. Le HTML brut des sources est échappé (affiché tel quel),
et une construction non reconnue se voit dans la page générée ; le contrôle
des marqueurs résiduels (`**`, `](`) fait partie de la recette de la PR O01.

## Publier (accord préalable requis)

La fiche O01 exige un accord avant publication : rien n’est publié par cette
PR. Le dépôt contient le workflow manuel `.github/workflows/docs-pages.yml`
(`workflow_dispatch` uniquement, aucune publication automatique). Pour
publier, après accord explicite du mainteneur :

1. Activer GitHub Pages dans les réglages du dépôt (Source : *GitHub Actions*).
2. Lancer le workflow « Documentation (site) » depuis l’onglet Actions.
3. Vérifier l’URL affichée par le job de déploiement.

L’hébergement est alors GitHub Pages (gratuit pour un dépôt public), servi
depuis l’artefact de `site/dist/`, sans service ni compte supplémentaire.
Les liens internes du site sont relatifs, donc le site fonctionne aussi
sous le sous-chemin d’un Pages de projet (`/coffre/`).