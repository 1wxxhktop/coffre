#!/bin/sh
# Serveur WebDAV réel pour les tests d'intégration S01 (phase 2).
#
# Installe une fois WsgiDAV + cheroot (versions épinglees, Python pur)
# dans un dossier temporaire hors du dépôt, puis affiche le chemin du
# binaire. Le serveur ne tourne qu'en boucle locale, lance par le
# harnais de test ; aucun service tiers, aucun secret.
#
# Prerequis : python3 et pip. Usage : scripts/webdav-test-server.sh
# (usage manuel : PYTHONPATH=<dossier affiche>/../../lib <binaire> ;
#  le harnais Rust positionne PYTHONPATH lui-meme.)
set -eu
DEST="${COFFRE_WEBDAV_HOME:-${TMPDIR:-/tmp}/coffre-webdav-test}"
BIN="$DEST/lib/bin/wsgidav"
if [ ! -x "$BIN" ]; then
  python3 -m pip install --quiet --target "$DEST/lib" \
    "wsgidav==4.2.0" "cheroot==11.1.2" \
    || python3 -m pip install --quiet --break-system-packages \
      --target "$DEST/lib" "wsgidav==4.2.0" "cheroot==11.1.2"
fi
printf '%s\n' "$BIN"
