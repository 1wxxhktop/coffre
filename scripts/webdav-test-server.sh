#!/bin/sh
# Serveur WebDAV réel pour les tests d'intégration S01 (phase 2).
#
# Installe WsgiDAV + cheroot (versions épinglées, Python pur) dans un
# dossier temporaire UNIQUE par invocation (mktemp -d, mode 0700,
# jamais un chemin partagé prévisible), puis affiche le chemin du
# binaire. Chaque invocation a donc sa propre copie : aucune course
# entre exécutions parallèles de tests, aucun DEST partagé à corrompre.
# Le dossier créé n'est pas supprimé par ce script (le binaire doit
# rester utilisable après l'appel) ; /tmp est purgé par l'OS.
# Le serveur ne tourne qu'en boucle locale, lancé par le harnais de
# test ; aucun service tiers, aucun secret.
#
# Après installation, les versions de wsgidav ET cheroot sont vérifiées
# via les métadonnées du paquet installé (importlib.metadata) :
# tout écart (version différente, paquet absent, binaire manquant)
# fait échouer le script explicitement. Aucun repli silencieux :
# si pip échoue, le script s'arrête avec un message — le harnais de
# test échoue alors explicitement, jamais de skip silencieux.
#
# RISQUE RÉSIDUEL EXPLICITEMENT ACCEPTÉ (revu aux audits S01) :
# harnais de test loopback uniquement, jamais livré ni lancé par
# l'application ; les dépendances transitives des deux paquets
# épinglés ne sont pas hashées (pip les résout selon les métadonnées
# déclarées, sans fichier de hashes vérifiable ici) ; impact produit
# nul — ce script n'installe rien dans l'environnement de
# l'application et ne sert qu'aux tests d'intégration locaux/CI.
#
# Prérequis : python3 et pip. Usage : scripts/webdav-test-server.sh
# (usage manuel : PYTHONPATH=<dossier affiché>/../../lib <binaire> ;
#  le harnais Rust positionne PYTHONPATH lui-même.)
set -eu
EXPECTED_WSGIDAV="4.2.0"
EXPECTED_CHEROOT="11.1.2"
DEST=$(mktemp -d "${TMPDIR:-/tmp}/coffre-webdav-test.XXXXXXXX")
LIB="$DEST/lib"
BIN="$LIB/bin/wsgidav"
if ! python3 -m pip install --quiet --target "$LIB" \
  "wsgidav==$EXPECTED_WSGIDAV" "cheroot==$EXPECTED_CHEROOT"; then
  echo "webdav-test-server: échec de l'installation pip de wsgidav==$EXPECTED_WSGIDAV et cheroot==$EXPECTED_CHEROOT dans $LIB" >&2
  exit 1
fi
if ! PYTHONPATH="$LIB" python3 -c '
import importlib.metadata as metadata
import sys

for name, expected in (("wsgidav", sys.argv[1]), ("cheroot", sys.argv[2])):
    try:
        installed = metadata.version(name)
    except metadata.PackageNotFoundError:
        print(f"webdav-test-server: paquet {name}@{expected} absent des métadonnées installées", file=sys.stderr)
        raise SystemExit(1)
    if installed != expected:
        print(f"webdav-test-server: {name} installé en {installed}, épinglé en {expected}", file=sys.stderr)
        raise SystemExit(1)
' "$EXPECTED_WSGIDAV" "$EXPECTED_CHEROOT"; then
  echo "webdav-test-server: vérification des versions installées échouée (métadonnées importlib.metadata)" >&2
  exit 1
fi
if [ ! -x "$BIN" ]; then
  echo "webdav-test-server: binaire wsgidav introuvable après installation : $BIN" >&2
  exit 1
fi
printf '%s\n' "$BIN"
