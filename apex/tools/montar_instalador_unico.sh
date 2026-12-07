#!/usr/bin/env bash
# Junta todos os scripts de apex/db num único arquivo, sem comandos @/PROMPT/SET, para rodar em
# APEX > SQL Workshop > SQL Scripts (Upload e Run). Uso: tools/montar_instalador_unico.sh
set -euo pipefail
cd "$(dirname "$0")/../db"
OUT=instalar_unico.sql
: > "$OUT"
for f in $(grep -E '^@' instalar.sql | sed 's/^@//'); do
  { echo "-- ===== $f ====="; cat "$f"; echo; } >> "$OUT"
done
echo "gerado db/$OUT"
