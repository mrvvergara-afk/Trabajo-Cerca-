FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS builder
WORKDIR /src
RUN --mount=type=secret,id=ca,mode=0444 if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm install --no-audit --no-fund esbuild@0.28.2
COPY --chown=10001:10001 core_v2/runtime/ runtime/
RUN node_modules/.bin/esbuild runtime/inbox.ts --bundle --platform=node --outfile=inbox.cjs
FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
RUN --mount=type=secret,id=ca,mode=0444 if [ -f /run/secrets/ca ]; then echo 'Acquire::https::CaInfo "/run/secrets/ca";' > /etc/apt/apt.conf.d/99tempca; fi; sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources && apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-spa tesseract-ocr-eng libstdc++6 && apt-get clean && : > /etc/apt/apt.conf.d/99tempca
RUN --mount=type=secret,id=ca,mode=0444 if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi; pip install --no-cache-dir requests==2.32.5 beautifulsoup4==4.14.3 && mkdir /data /backup && chown 10001:10001 /data /backup
COPY --from=builder /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=builder /src/inbox.cjs /app/inbox.cjs
COPY --chown=10001:10001 automation/motor_d_express.py automation/
COPY --chown=10001:10001 core_v2/ core_v2/
COPY --chown=10001:10001 deploy/sources.json deploy/holds.json deploy/
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 TC_ROOT=/data TC_BACKUP=/backup
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD ["python","-m","core_v2.daemon","health"]
CMD ["python","-m","core_v2.daemon"]
