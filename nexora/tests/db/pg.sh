# Временный Postgres на сокете, удаляется при выходе. Подключается через source.
# PG_BIN можно задать явно; от root сервер запускается под пользователем postgres.
PG_BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
PG_BIN=${PG_BIN:-$(dirname "$(command -v postgres)")}
PG_TMP=$(mktemp -d)
as_pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$PG_TMP"
stop_pg() { as_pg "$PG_BIN/pg_ctl" -D "$PG_TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$PG_TMP"; }
trap stop_pg EXIT
as_pg "$PG_BIN/initdb" -D "$PG_TMP/data" -U postgres -A trust -E UTF8 --locale=C >/dev/null
as_pg "$PG_BIN/pg_ctl" -D "$PG_TMP/data" -w -o "-c listen_addresses='' -k $PG_TMP" -l "$PG_TMP/log" start >/dev/null
export PGHOST=$PG_TMP PGUSER=postgres PGDATABASE=postgres
