#!/bin/zsh
# Klik dua kali file ini untuk menjalankan program lokal Video Maker.
# Biarkan jendela Terminal ini terbuka selama memakai ekstensi.
cd "$(dirname "$0")/server" || exit 1
if [ ! -d node_modules ]; then
  echo "Memasang dependensi (sekali saja)…"
  npm install || exit 1
fi
exec node src/index.js
