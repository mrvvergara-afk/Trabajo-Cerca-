FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS builder
WORKDIR /src
RUN --mount=type=secret,id=ca,mode=0444 --mount=type=bind,source=core_v2/runtime,target=/src/runtime if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm install --no-audit --no-fund esbuild@0.28.2 && node_modules/.bin/esbuild runtime/inbox.ts --bundle --platform=node --outfile=inbox.cjs
FROM python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
WORKDIR /app
RUN --mount=type=secret,id=ca,mode=0444 --mount=type=bind,source=.,target=/src --mount=type=bind,from=builder,source=/src/inbox.cjs,target=/tmp/inbox.cjs --mount=type=bind,from=builder,source=/usr/local/bin/node,target=/tmp/node if [ -f /run/secrets/ca ]; then echo 'Acquire::https::CaInfo "/run/secrets/ca";' > /etc/apt/apt.conf.d/99tempca; fi; sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources && apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-spa tesseract-ocr-eng libstdc++6 && apt-get clean && : > /etc/apt/apt.conf.d/99tempca && if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi && pip install --no-cache-dir requests==2.32.5 beautifulsoup4==4.14.3 && mkdir /data /backup && chown 10001:10001 /data /backup && mkdir -p /app/automation /app/deploy && cp /tmp/node /usr/local/bin/node && cp /tmp/inbox.cjs /app/ && cp -r /src/core_v2 /app/ && cp /src/automation/motor_d_express.py /app/automation/ && cp /src/deploy/*.json /app/deploy/ && chmod -R a+rX /app && chmod 755 /usr/local/bin/node
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 TC_ROOT=/data TC_BACKUP=/backup
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD ["python","-m","core_v2.daemon","health"]
CMD ["python","-m","core_v2.daemon"]
