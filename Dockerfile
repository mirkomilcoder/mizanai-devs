# 1-qism: panel yig'iladi
FROM node:22-alpine AS web
WORKDIR /w
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# 2-qism: server. Bitta jarayon API, panel va yuborishni birga bajaradi
FROM python:3.12-slim
LABEL itc-host.rolling="true"
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 STATIC_DIR=/app/web PATH=/app/.venv/bin:$PATH
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN pip install --no-cache-dir uv==0.8.17 && uv sync --frozen --no-dev --no-install-project && pip uninstall -y uv
COPY backend/app app
COPY backend/migrations migrations
COPY --from=web /w/dist web
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client && rm -rf /var/lib/apt/lists/* \
 && useradd -r -u 10001 app && mkdir /data && chown app /data
USER app
EXPOSE 8080
HEALTHCHECK --interval=20s --timeout=4s --start-period=20s CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8080/health', timeout=3)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080", "--no-access-log", "--no-server-header", "--timeout-graceful-shutdown", "15"]
