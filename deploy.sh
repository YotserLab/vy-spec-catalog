#!/usr/bin/env bash
# Publica o catálogo no Cloudflare Pages.
# Uso: ./deploy.sh           -> build completo + deploy (produção, branch main)
#      ./deploy.sh --skip-build  -> deploya o dist/ existente sem rebuild
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

command -v bun >/dev/null 2>&1 || { echo "[deploy] bun não encontrado no PATH"; exit 1; }
command -v wrangler >/dev/null 2>&1 || { echo "[deploy] wrangler não encontrado no PATH"; exit 1; }

# Conta Candido — necessária porque o OAuth do wrangler tem 3 contas e falha
# em modo não-interativo sem essa env var (config Pages não aceita account_id).
export CLOUDFLARE_ACCOUNT_ID="ff4d7acb251eaedad13f5e162b18bb36"

if [ "${1:-}" != "--skip-build" ]; then
  echo "[deploy] Buildando (index + export-specs + astro build, ~5min)..."
  bun run build
fi

[ -d dist ] || { echo "[deploy] dist/ não existe — rode sem --skip-build"; exit 1; }

echo "[deploy] Publicando dist/ -> spec-catalog.yotserlab.com ..."
wrangler pages deploy dist --project-name spec-catalog --branch main --commit-dirty=true

echo "[deploy] OK — https://spec-catalog.yotserlab.com"
