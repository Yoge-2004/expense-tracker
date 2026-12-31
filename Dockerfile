ARG UV_VERSION=0.11.21

FROM ghcr.io/astral-sh/uv:${UV_VERSION} AS uv_bin
FROM eclipse-temurin:27-jre

ENV DEBIAN_FRONTEND=noninteractive \
    UV_PYTHON_INSTALL_DIR=/opt/uv/python \
    UV_PYTHON_BIN_DIR=/opt/uv/bin \
    PATH=/opt/uv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONWARNINGS="ignore::SyntaxWarning" \
    MODEL_ID=Yoge-2004/expense-intelligence-model \
    MODEL_REVISION=production \
    MODEL_TYPE=tfidf \
    EXPENSE_ML_NO_TRANSFORMER=1 \
    HF_HOME=/data/cache/huggingface

COPY --from=uv_bin /uv /uvx /usr/local/bin/

RUN apt-get update \
    && apt-get install -y --no-install-recommends nginx supervisor ca-certificates curl tesseract-ocr tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/* \
    && if id -u 1000 >/dev/null 2>&1; then \
        OLD_USER=$(getent passwd 1000 | cut -d: -f1); \
        OLD_GROUP=$(getent group 1000 | cut -d: -f1); \
        [ "$OLD_USER" != "app" ] && usermod -l app "$OLD_USER"; \
        [ -n "$OLD_GROUP" ] && [ "$OLD_GROUP" != "app" ] && groupmod -n app "$OLD_GROUP"; \
        usermod -d /home/app -m app 2>/dev/null || true; \
    else \
        useradd --create-home --uid 1000 --shell /usr/sbin/nologin app; \
    fi \
    && mkdir -p /data/cache/huggingface /var/log/nginx /var/lib/nginx /run/nginx \
    && chown -R app:app /data /var/log/nginx /var/lib/nginx /run/nginx \
    && uv python install 3.14

WORKDIR /app

# Pre-cache Python ML dependencies before copying full application code
COPY ml/pyproject.toml ml/uv.lock /app/ml/
RUN cd /app/ml && uv sync --frozen --no-dev --no-install-project --extra serve --extra classical

COPY app.jar /app/app.jar
COPY ml /app/ml
COPY docker/supervisord.conf /etc/supervisor/conf.d/expense-tracker.conf
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/entrypoint.sh /app/entrypoint.sh

# Optimize cold boot: pre-sync dependencies, pre-compile bytecode (.pyc), and warm model cache
RUN chmod +x /app/entrypoint.sh \
    && cd /app/ml \
    && uv sync --frozen --no-dev --extra serve --extra classical \
    && .venv/bin/python -m compileall -q src \
    && (HF_HOME=/data/cache/huggingface .venv/bin/python -c "from expense_ml.inference.model_registry import ModelRegistry; ModelRegistry.from_environment()" 2>/dev/null || true) \
    && mkdir -p /app/artifacts /app/ml/data \
    && chown -R app:app /app /opt/uv /data

USER app
# Validate nginx config as the non-root runtime user and clean test pid
RUN /usr/sbin/nginx -t -c /etc/nginx/nginx.conf && rm -f /tmp/nginx.pid

# Only Nginx gateway port 7860 is externally reachable; Spring Boot (8080) and ML (8000) bind 127.0.0.1 only.
EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=5 \
    CMD curl -fsS http://127.0.0.1:7860/actuator/health >/dev/null && curl -fsS http://127.0.0.1:7860/health | grep -q '"status"[[:space:]]*:[[:space:]]*"ok"' || exit 1

ENTRYPOINT ["/app/entrypoint.sh"]
