#!/usr/bin/env bash
# Testy integracyjne na lokalnym PostgreSQL: świeża baza rezervly_test, serwer na porcie 3300, node --test.
# Wymaga zbudowanej aplikacji (npm run build) i działającego Postgresa (TEST_DATABASE_URL).
set -euo pipefail
cd "$(dirname "$0")/.."
export DATABASE_URL="${TEST_DATABASE_URL:?Ustaw TEST_DATABASE_URL, np. postgresql://postgres@localhost:5432/rezervly_test}"
export DEMO_SESSIONS=1 TPAY_API_BASE=http://localhost:3399 OPERATOR_EMAILS=operator@rezervly.test REZERVLY_ENV=test AUTH_SECRET="${AUTH_SECRET:-test-secret-tylko-lokalnie}" APP_URL=http://localhost:3300 TEST_SERVER_LOG=/tmp/rezervly-test-server.log
# Asystent: atrapa modelu na porcie 3398 (włącza ją tests/50-asystent.test.mjs); gdy nie działa, odpowiada tryb bez modelu.
export AI_GATEWAY_API_KEY=atrapa ASSISTANT_MODEL=atrapa/model ASSISTANT_GATEWAY_URL=http://localhost:3398/v1/chat/completions
unset RESEND_API_KEY SMSAPI_TOKEN DATABASE_URL_POOLED || true
npx prisma migrate reset --force --skip-seed --skip-generate >/dev/null
node scripts/release.mjs check
node node_modules/next/dist/bin/next start -p 3300 > "$TEST_SERVER_LOG" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for i in $(seq 1 60); do curl -sf http://localhost:3300/logowanie >/dev/null && break; sleep 0.5; done
node --test --test-concurrency=1 --test-reporter=spec ${@:-tests/*.test.mjs}
