#!/usr/bin/env bash
# Атаки на схему базы на временном Postgres. Docker и проект Supabase не нужны.
set -euo pipefail
cd "$(dirname "$0")/../.."
source tests/db/pg.sh
run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
run -f tests/db/auth_stub.sql
for f in supabase/migrations/*.sql; do run -f "$f"; done
run -f tests/db/helpers.sql -f tests/db/foundation.test.sql -f tests/db/agents.test.sql -f tests/db/social.test.sql
