#!/usr/bin/env bash
# Сборка приложения и прогон в браузере на временной базе.
set -euo pipefail
cd "$(dirname "$0")/../.."
source tests/db/pg.sh
for f in tests/db/auth_stub.sql supabase/migrations/*.sql; do psql -X -q -v ON_ERROR_STOP=1 -f "$f"; done
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test
npm run build
node tests/e2e/run.mjs
