#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -f .env.local ]]; then
  (umask 077
   cat > .env.local <<ENV
DB_PASSWORD=$(openssl rand -hex 24)
ROOT_PASSWORD=$(openssl rand -hex 24)
ADMIN_EMAIL=${ADMIN_EMAIL:-admin@example.org}
ADMIN_BOOTSTRAP_PASSWORD=$(openssl rand -hex 16)
ENV
  )
fi
docker compose --env-file .env.local -f compose.local.yaml up -d --wait
if [[ ! -x frontend/node_modules/.bin/next ]]; then (cd frontend && npm ci); fi
(
  set -a
  source .env.local
  unset ROOT_PASSWORD
  export LOCAL_PAYMENT=true
  export PRODUCT_PREFIX=makershop-local
  export SERVER_ADDRESS=127.0.0.1 SERVER_PORT=8300 COOKIE_SECURE=false
  export SERVER_SERVLET_SESSION_COOKIE_NAME=MAKERSHOP_LOCAL
  export DB_URL=jdbc:mariadb://127.0.0.1:13306/makershop
  export SMTP_HOST=127.0.0.1 SMTP_PORT=11025 SMTP_SSL=false SMTP_USER= SMTP_PASSWORD=
  cd backend
  exec ./gradlew bootRun
) &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
cd frontend
npm run dev -- --hostname 127.0.0.1 --port 3300
