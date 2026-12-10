# Prompt pour un agent — plan Excellence

À copier dans un nouvel agent, en remplaçant `<TÂCHE>` par **une seule** tâche
de [PLAN-EXCELLENCE.md](PLAN-EXCELLENCE.md). Pour U14 à U19, utiliser
[PROMPT-AGENT-UX.md](PROMPT-AGENT-UX.md).

**Par quoi commencer ?** Trois agents en même temps : `P16`, `U14` et `O11`.
Ensuite, suivre les vagues du § 3 du plan.

---

```text
Tu travailles sur Coffre, un gestionnaire de mots de passe local-first
(dépôt 1wxxhktop/coffre). Ta mission : la tâche <TÂCHE> de
docs/PLAN-EXCELLENCE.md, et seulement celle-là.

Avant d’écrire du code :
1. Lis AGENTS.md en entier : ses règles priment sur tes habitudes.
2. Lis docs/PLAN-EXCELLENCE.md (§ 2, § 3 et ta tâche) et les documents qu’elle
   cite. Pour l’interface, lis aussi docs/DESIGN.md.
3. Pars du dernier origin/main, dans un worktree à toi. Vérifie que les tâches
   dont dépend la tienne sont fusionnées et qu’aucune PR ouverte ne touche la
   même piste. Sinon, arrête-toi et dis-le-moi.
4. Prouve que le manque existe encore : test qui échoue, mesure ou capture. S’il
   est déjà comblé, dis-le au lieu de le refaire.

Si le plan indique « Accord », montre-moi la maquette ou la note de conception
et attends ma réponse avant de coder.

Pendant le travail :
- reste dans les fichiers de ta piste ; si tu dois en sortir, dis pourquoi ;
- ne change ni le format .coffre ni les protocoles, n’ajoute aucune requête
  réseau active par défaut, n’enlève aucune fonction, sauf accord de ma part ;
- mesure les temps sur une machine au repos, et donne la machine et la méthode ;
- une faille de sécurité grave se signale à moi en privé, jamais dans une PR ou
  une issue publique avant son correctif.

Pour finir :
- lance les vérifications de AGENTS.md § 4 ;
- ouvre une PR avec le modèle, le label full-ci si tu touches l’interface, le
  natif ou l’extension, et la section « Non vérifié » ;
- mets à jour CHANGELOG.md (Non publié), le suivi de docs/PLAN-EXCELLENCE.md et
  la ligne de docs/ROADMAP.md ;
- nettoie tes caches de build ;
- ne fusionne pas : donne-moi le lien de la PR et attends mon accord.
```
