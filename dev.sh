#!/usr/bin/env bash
# Sobe o catálogo: valida specs, exporta JSONs por projeto, indexa e abre
# o Astro dev server em http://localhost:4321.
# Ctrl+C encerra tudo (processo único via exec).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

command -v bun >/dev/null 2>&1 || { echo "[dev] bun não encontrado no PATH"; exit 1; }

if [ ! -d node_modules ]; then
  echo "[dev] Instalando dependências..."
  bun install
fi

# ./dev.sh          -> dev rápido (sem gate; specs já validadas no commit)
# ./dev.sh --check  -> roda bun run validate antes (371 check.py, lento)
if [ "${1:-}" = "--check" ]; then
  echo "[dev] Validando catálogo (371 specs, pode demorar)..."
  bun run validate
fi

echo "[dev] Exportando specs e indexando..."
bun run export-specs

echo "[dev] Astro dev -> http://localhost:4321"

# Ctrl+C / kill: encerra o grupo inteiro (bun + astro + filhos) — nada fica órfão.
trap 'kill -INT 0 2>/dev/null; exit 130' INT TERM HUP
bun run dev
