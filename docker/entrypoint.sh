#!/bin/sh
set -eu

mkdir -p /data/cache/huggingface
# Avoid blocking recursive chown on large model directories during boot
if [ "$(id -u)" = "0" ]; then
    chown app:app /data /data/cache /data/cache/huggingface 2>/dev/null || true
fi

# Enforce fail-closed internal auth between Spring Boot and Python FastAPI.
# If no token was injected via Space secrets, generate a container-local random secret
# so both child processes spawned by supervisord share it and the ML API never runs open.
if [ -z "${EXPENSE_ML_INTERNAL_TOKEN:-}" ]; then
    EXPENSE_ML_INTERNAL_TOKEN="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
    export EXPENSE_ML_INTERNAL_TOKEN
fi
export EXPENSE_ML_REQUIRE_INTERNAL_TOKEN=1

# Fail fast before spawning Spring Boot / ML if nginx config is invalid
/usr/sbin/nginx -t -c /etc/nginx/nginx.conf
exec /usr/bin/supervisord -n -c /etc/supervisor/conf.d/expense-tracker.conf
