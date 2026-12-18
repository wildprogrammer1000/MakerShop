#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export DB_PASSWORD=test-only ROOT_PASSWORD=root-test-only ADMIN_EMAIL=admin@example.org
cid=$(docker run --rm -d -p 127.0.0.1::3306 -e MARIADB_RANDOM_ROOT_PASSWORD=yes \
    -e MARIADB_DATABASE=makershop -e MARIADB_USER=makershop -e MARIADB_PASSWORD="$DB_PASSWORD" mariadb:11.4)
trap 'docker stop "$cid" >/dev/null' EXIT
for i in {1..60}; do
    if docker exec "$cid" healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; then break; fi
    sleep 1
done
docker exec "$cid" healthcheck.sh --connect --innodb_initialized
export DB_URL="jdbc:mariadb://$(docker port "$cid" 3306)/makershop" EXPORT_DOCS=true
(cd backend && ./gradlew test --rerun-tasks)
node scripts/docs.mjs
