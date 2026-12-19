#!/usr/bin/env node
/**
 * Budget de poids du premier écran (O11).
 *
 * Mesure les fichiers JS/CSS sous /assets/ cités par dist/index.html
 * (script d'entrée, modulepreload et feuilles de style) et échoue si
 * l'un des seuils est dépassé. Les seuils valent la mesure du build réel
 * du 13 décembre 2026 (U26, mesure après fusion de main 80964ab)
 * augmentée de 3 %, arrondie au Ko supérieur. U26 a abaissé les seuils
 * O11 du 11 décembre 2026 (1 371 / 407 / 827 / 262 Ko) : le catalogue
 * anglais et l'écran déverrouillé sont sortis du fichier principal. La
 * mesure inclut les fonctionnalités mergées depuis la base U26
 * (#209, #211, #213, #214) et le repli de chargement du chunk du coffre.
 *
 *   - total premier écran brut : 1 085 822 o -> budget 1 093 Ko
 *   - total premier écran gzip :   312 916 o -> budget   315 Ko
 *   - plus gros JS brut         :   367 326 o -> budget   370 Ko
 *   - plus gros JS gzip         :   102 976 o -> budget   104 Ko
 *
 * Correctif d'audit S09, 15 décembre 2026 (run CI 49469932596) : les
 * guidages de retrait familial (« appareil perdu » et « retirer un
 * membre ») et les textes des cinq limites de la note §2.8 ont fait
 * passer le chunk principal au-dessus des seuils U26 restés inchangés
 * (380 327 o bruts / 106 873 o gzip mesurés en CI sur la tête S09
 * initiale b0b4e76, pour 378 880 o / 106 496 o budgétés). Aucun
 * découpage paresseux trivial ne sort le code ajouté du chunk
 * principal sans toucher au VaultProvider (chemin de révocation déjà
 * en place) : les seuils sont donc relevés au plus juste au-dessus
 * des mesures locales après correctifs d'audit (citation finale de
 * la limite 1, libellé honnête du bundle tourné) :
 *   - total premier écran brut : 1 116 051 o -> budget inchangé 1 093 Ko
 *   - total premier écran gzip :   322 560 o -> budget 316 Ko (mesure
 *     exactement au plafond 315 Ko, relevée au Ko supérieur)
 *   - plus gros JS brut         :   380 358 o -> budget 372 Ko
 *   - plus gros JS gzip         :   106 899 o -> budget 105 Ko
 * Après fusion de #242 (P21), mesure cumulée du 15 décembre 2026 :
 * plus gros JS brut 381 415 o — principalBrut relevé à 373 Kio
 * (381 952 o) au plus juste au-dessus de la mesure cumulée.
 * Correctif S10 du 15 décembre 2026 : préréglages familiaux d’urgence
 * (mesures locales 384 901 o bruts / 108 031 o gzip sur le principal,
 * totaux 1 121 931 o / 324 031 o) — seuils relevés à 1096/317/376/106 Kio.
 * Correctif C09 du 15 décembre 2026 : filtre de corbeille par coffre
 * (total premier écran brut mesuré 1 122 472 o) — totalBrut à 1097 Kio.

 *
 * Correctif d’audit C11, 15 décembre 2026 (run CI 49504940020, tête
 * adfc7fb) : l’épinglage (PR #249) a porté le total premier écran brut
 * à 1 122 544 o pour 1 122 304 o budgétés (1096 Kio) et le principal
 * brut à 385 080 o pour 385 024 o budgétés (376 Kio) ; mesures locales
 * après correctifs d’audit identiques en brut (1122544 / 385080 o,
 * gzip 324174 / 108062 o, sous les seuils inchangés). Seuils relevés
 * au plus juste au-dessus : totalBrut 1096 -> 1097 Kio (1 123 328 o),
 * principalBrut 376 -> 377 Kio (386 048 o) ; gzip inchangés.

 * Correctif P22 du 15 décembre 2026 (processus O11) : la Public Suffix
 * List complète (10 600 règles) part dans un chunk paresseux séparé
 * (225 148 o, hors premier écran mesuré ici) ; seul l'algorithme PSL et le
 * repli réduit élargi restent dans le principal, dont le brut baisse
 * (384 678 o mesurés contre 384 901 o avant P22, le jeu codé en dur de
 * domains.ts ayant disparu). Le total premier écran brut passe malgré
 * tout à 1 123 197 o (mesure locale avant P22 : 1 121 931 o), au-dessus
 * du seuil S10 de 1 122 304 o : totalBrut relevé de 1096 à 1097 Kio
 * (1 123 328 o), au plus juste au-dessus de la mesure. Les trois autres
 * seuils sont inchangés et vérifiés (gzip total 324 433 o / 324 608 o).
 *
 * Correctif du 15 décembre 2026 (P21, processus O11) : l’alerte mot de passe
 * + code 2FA et le déplacement du code (PR #242) portent le plus gros JS brut
 * mesuré à 379 656 o en build local, identique au run CI 49469378945
 * (+776 o au-dessus des 378 880 o budgétés). Seuil principalBrut relevé de
 * 370 à 371 Kio (379 904 o), au plus juste au-dessus de la mesure ; le gzip
 * du principal (106 377 o mesurés après correctif) reste sous le seuil
 * inchangé de 104 Kio (106 496 o) et les totaux premier écran sont inchangés.
 *
 * Correctif d’audit P22 du 15 décembre 2026 (processus O11) : la
 * validation RP-ID attend désormais le chargement de la liste complète
 * (passkeys.ts importe la garde du chargeur paresseux) et les textes de
 * refus nommé entrent dans le principal : mesures locales 1 123 568 o
 * bruts / 324 656 o gzip au total premier écran. Seuils relevés au plus
 * juste : totalBrut 1097 → 1098 Kio (1 124 352 o), totalGzip 317 → 318 Kio
 * (325 632 o). Les seuils du plus gros JS sont inchangés et vérifiés
 * (384 900 o bruts / 108 038 o gzip).
 * Après fusion de C09 (#248) et C11 (#249), mesure cumulée du 15
 * décembre 2026 : total premier écran brut 1 124 752 o — totalBrut
 * relevé à 1099 Kio (1 125 376 o) au plus juste au-dessus.
 * Correctif C10 du 15 décembre 2026 : diff visuel d’historique (total
 * premier écran brut mesuré 1 126 764 o en CI run 49550270748) —
 * totalBrut relevé à 1101 Kio (1 127 424 o) au plus juste au-dessus.
 * Correctif C02 du 16 décembre 2026 : champs couleur/référence/fichier
 * (mesures CI run 49695429433 : totaux 1 128 013 o / 325 682 o) —
 * totalBrut à 1102 Kio et totalGzip à 319 Kio, au plus juste.

 * Correctif C12 du 16 décembre 2026 : modèles de générateur par site
 * (mesures CI run 49695539714 : total brut 1 129 884 o, principal
 * 392 824 o / 110 672 o gzip) — seuils à 1104/384/109 Kio au plus juste.
 *
 * Correctif C03 du 16 décembre 2026 : modèles d’éléments locaux
 * (mesures locales `bun run build` puis budget, zlib niveau 9 : totaux
 * 1 134 031 o bruts / 326 887 o gzip, principal 388 063 o / 109 353 o
 * gzip inchangé sous ses seuils) — totalBrut à 1108 Kio et totalGzip
 * à 320 Kio, au plus juste au-dessus des mesures.

 * Correctif U12 du 16 décembre 2026 : densité et taille du texte
 * (mesure locale après build : total brut 1 132 339 o, gzip 326 072 o ;
 * principal 393 116 o / 110 780 o gzip, sous les seuils inchangés) —
 * totalBrut relevé à 1107 Kio (1 133 568 o), au-dessus de la mesure
 * locale avec la marge que la variance CI des correctifs C11/P22 a
 * déjà montrée (un seuil à 1106 Kio ne laisserait que 205 o).
 *
 * Correctif U07 du 19 décembre 2026 : espagnol (troisième langue complète,
 * chargée à la demande hors premier écran : `i18n-es` 31,6 Ko,
 * `i18n-text-es` 124,8 Ko). Mesure locale après build : total premier écran
 * brut 1 136 124 o, gzip 327 450 o ; principal 388 222 o / 109 403 o gzip,
 * sous les seuils inchangés — totalBrut relevé de 1109 à 1110 Kio
 * (1 136 640 o), au plus juste au-dessus.
 *
 * Correctif P10 du 19 décembre 2026 : signaux anti-hameçonnage v2 et kind
 * `phishing` dans l’analyse de sécurité (mesures locales et CI run
 * 49743782499 identiques : total premier écran brut 1 137 018 o, gzip
 * 327 712 o ; principal 389 495 o / 109 775 o gzip, sous les seuils
 * inchangés) — totalBrut relevé à 1111 Kio (1 137 664 o) et totalGzip à
 * 321 Kio (328 704 o), au plus juste au-dessus.
 *
 * Correctif S03 du 19 décembre 2026 : configuration Nextcloud sur le moteur
 * WebDAV existant (mesures locales et CI run 49744405188 identiques : total
 * premier écran brut 1 138 385 o, gzip 328 058 o ; principal 391 042 o /
 * 110 170 o gzip, sous les seuils inchangés) — totalBrut relevé à 1112 Kio
 * (1 138 688 o) et totalGzip à 321 Kio (328 704 o), au plus juste au-dessus.
 *
 * La compression est celle de cette machine (zlib niveau 9), pas celle
 * affichée par Vite : le contrôle doit être reproductible partout.
 * Les icônes, le manifeste PWA et registerSW.js ne sont pas du JS/CSS
 * applicatif et restent hors périmètre.
 *
 * Prérequis : `bun run build` d'abord (dist/ est ignoré par Git).
 * Variable de test : COFFRE_BUDGET_SCALE multiplie tous les seuils
 * (par exemple 0.5 pour prouver que le contrôle devient rouge) ;
 * elle ne sert pas en CI.
 *
 * Câblage : la CI « Qualité » appelle ce script après le build PWA,
 * car `bun run lint` y tourne avant que dist/ existe. En local :
 * `bun run build && bun run budget`.
 */
import { existsSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'

export const BUDGETS_KIB = {
  totalBrut: 1112,
  totalGzip: 321,
  principalBrut: 384,
  principalGzip: 109,
}

const KIB = 1024

export function firstScreenRefs(html) {
  const all = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
  return [
    ...new Set(
      all.filter(
        (r) =>
          r.startsWith('/assets/') &&
          (r.endsWith('.js') || r.endsWith('.css')),
      ),
    ),
  ]
}

export function measureFirstScreen(distDir = new URL('../dist/', import.meta.url)) {
  const indexPath = new URL('index.html', distDir)
  if (!existsSync(indexPath)) return null
  const html = readFileSync(indexPath, 'utf8')
  const files = firstScreenRefs(html).map((ref) => {
    const bytes = readFileSync(new URL('.' + ref, distDir))
    return { ref, brut: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }
  })
  const totalBrut = files.reduce((s, f) => s + f.brut, 0)
  const totalGzip = files.reduce((s, f) => s + f.gzip, 0)
  const jsFiles = files.filter((f) => f.ref.endsWith('.js'))
  const pool = jsFiles.length > 0 ? jsFiles : files
  const principal = pool.reduce((m, f) => (f.brut > m.brut ? f : m), pool[0] ?? { ref: '', brut: 0, gzip: 0 })
  return { files, totalBrut, totalGzip, principalBrut: principal.brut, principalGzip: principal.gzip, principalRef: principal.ref }
}

export function budgetsInBytes(scale = 1) {
  return {
    totalBrut: Math.floor(BUDGETS_KIB.totalBrut * KIB * scale),
    totalGzip: Math.floor(BUDGETS_KIB.totalGzip * KIB * scale),
    principalBrut: Math.floor(BUDGETS_KIB.principalBrut * KIB * scale),
    principalGzip: Math.floor(BUDGETS_KIB.principalGzip * KIB * scale),
  }
}

function main() {
  const scale = Number(process.env.COFFRE_BUDGET_SCALE ?? 1)
  if (!Number.isFinite(scale) || scale <= 0) {
    console.error('COFFRE_BUDGET_SCALE invalide : nombre positif attendu.')
    process.exit(1)
  }
  if (scale !== 1 && process.env.GITHUB_ACTIONS === 'true') {
    console.error('COFFRE_BUDGET_SCALE est interdit en CI : le budget ne se négocie pas par variable d’environnement.')
    process.exit(1)
  }
  const measured = measureFirstScreen()
  if (!measured) {
    console.error("dist/index.html absent : lancer « bun run build » d'abord.")
    process.exit(1)
  }
  for (const f of measured.files) {
    console.log(`${f.ref}  ${f.brut} o (gzip ${f.gzip} o)`)
  }
  const budgets = budgetsInBytes(scale)
  const rows = [
    ['Total premier écran (brut)', measured.totalBrut, budgets.totalBrut],
    ['Total premier écran (gzip)', measured.totalGzip, budgets.totalGzip],
    [`Plus gros JS (brut) — ${measured.principalRef}`, measured.principalBrut, budgets.principalBrut],
    [`Plus gros JS (gzip) — ${measured.principalRef}`, measured.principalGzip, budgets.principalGzip],
  ]
  let failed = false
  for (const [label, value, budget] of rows) {
    const ok = value <= budget
    if (!ok) failed = true
    console.log(`${ok ? 'OK  ' : 'KO  '} ${label} : ${value} o / budget ${budget} o`)
  }
  if (failed) {
    console.error(
      'Budget de poids dépassé (O11) : le premier écran a grossi au-delà de la mesure de référence + 3 %. ' +
        'Si la hausse est assumée, relever les seuils dans scripts/check-bundle-budget.mjs en expliquant pourquoi.',
    )
    process.exit(1)
  }
  console.log('Budget de poids respecté (O11).')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}