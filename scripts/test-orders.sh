#!/usr/bin/env bash
# Run with the local Next.js UI on 3300. All API writes and mail go to disposable services.
set -euo pipefail
cd "$(dirname "$0")/.."
(cd backend && ./gradlew bootJar)
export LOCAL_PAYMENT=true TOSS_CLIENT_KEY= TOSS_SECRET_KEY=
export ADMIN_BOOTSTRAP_PASSWORD="$(openssl rand -hex 16)"
export DB_PASSWORD=test-only ADMIN_EMAIL=admin@example.org COOKIE_SECURE=false SERVER_ADDRESS=127.0.0.1
export SMTP_HOST=127.0.0.1 SMTP_SSL=false SMTP_USER= SMTP_PASSWORD=
db=$(docker run --rm -d -p 127.0.0.1::3306 -e MARIADB_RANDOM_ROOT_PASSWORD=yes -e MARIADB_DATABASE=makershop -e MARIADB_USER=makershop -e MARIADB_PASSWORD="$DB_PASSWORD" mariadb:11.4)
cleanup() {
  if [[ -n ${api:-} ]]; then kill "$api" 2>/dev/null || true; fi
  docker stop "$db" ${mail:-} >/dev/null
  rm -f "$log"
}
log=$(mktemp)
trap cleanup EXIT
mail=$(docker run --rm -d -p 127.0.0.1::1025 -p 127.0.0.1::8025 axllent/mailpit:latest)
export DB_URL="jdbc:mariadb://$(docker port "$db" 3306)/makershop"
export SMTP_PORT=$(docker port "$mail" 1025 | cut -d: -f2)
export TEST_MAIL="http://$(docker port "$mail" 8025)"
for i in {1..60}; do
  if docker exec "$db" healthcheck.sh --connect --innodb_initialized >/dev/null 2>&1; then break; fi
  sleep 1
done
java -jar backend/build/libs/makershop-*-SNAPSHOT.jar --server.port=0 >"$log" 2>&1 &
api=$!
for i in {1..60}; do
  port=$(sed -n 's/.*Tomcat started on port \([0-9]*\).*/\1/p' "$log" | tail -1)
  if [[ -n $port ]]; then break; fi
  sleep 1
done
if [[ -z $port ]]; then tail -30 "$log"; exit 1; fi
export TEST_API="http://127.0.0.1:$port"
docker exec -i -e MYSQL_PWD="$DB_PASSWORD" "$db" mariadb -umakershop makershop <<'SQL'
INSERT INTO category(name) VALUES('동물');
INSERT INTO product(name,category_id,series,description,status) VALUES('고양이',1,'미니','테스트','ACTIVE');
INSERT INTO sku(product_id,code,label,price,stock) VALUES(1,'CAT','치즈',3000,10);
SQL
node frontend/tests/orders-ui.mjs
