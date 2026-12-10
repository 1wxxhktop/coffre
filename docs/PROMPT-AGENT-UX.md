# Prompt pour un agent — plan UX

À copier dans un nouvel agent, en remplaçant `<TÂCHE>` par **une seule** tâche
(`U14`, `U15`…). Le plan n’est pas recopié ici : l’agent le lit dans le dépôt,
toujours à jour.

**Quelle tâche confier ?** `U14` d’abord, seule. Une fois fusionnée, deux agents
peuvent travailler en même temps : un sur `U15` → `U16` → `U17`, l’autre sur
`U18` → `U19`.

---

```text
Tu travailles sur Coffre, un gestionnaire de mots de passe local-first
(dépôt 1wxxhktop/coffre). Ta mission : la tâche <TÂCHE> de docs/PLAN-UX.md,
et seulement celle-là.

Avant d’écrire du code :
1. Lis AGENTS.md en entier : ses règles priment sur tes habitudes.
2. Lis docs/PLAN-UX.md (§ 1 et ta tâche) et docs/DESIGN.md.
3. Pars du dernier origin/main, dans un worktree à toi. Vérifie que la tâche
   dont dépend la tienne est fusionnée et qu’aucune PR ouverte ne traite déjà
   <TÂCHE>. Sinon, arrête-toi et dis-le-moi.
4. Reproduis le problème sur l’application actuelle et prends les captures
   « avant ». Si un point est déjà corrigé, signale-le au lieu de le refaire.

Si le plan demande une maquette pour ta tâche, montre-la-moi et attends mon
accord avant de coder.

Pendant le travail :
- respecte les critères d’acceptation et écris les tests demandés ;
- n’enlève aucune fonction ; ne change ni le format .coffre, ni le calcul du
  score, ni les requêtes réseau ;
- utilise les jetons de design existants, en français et en anglais ;
- si tu dois t’écarter du plan, demande-moi au lieu de choisir.

Pour finir :
- lance les vérifications de AGENTS.md § 4 ;
- ouvre une PR avec le label full-ci, les captures avant et après (1366 × 860
  et 390 × 844, thèmes clair et sombre) et la section « Non vérifié » ;
- mets à jour CHANGELOG.md (Non publié), le suivi de docs/PLAN-UX.md et la
  ligne de docs/ROADMAP.md ;
- ne fusionne pas : donne-moi le lien de la PR et attends mon accord.
```
