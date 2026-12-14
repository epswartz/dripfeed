# Build from the repo root:  docker build -f server/Dockerfile .
# (needs ../shared/types.ts, and optionally web/dist for same-origin serving)
FROM node:22-slim AS deps
WORKDIR /app/server
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY server/package.json server/package-lock.json ./
RUN npm ci

FROM node:22-slim
ENV NODE_ENV=production PORT=8787 DATABASE_PATH=/data/dripfeed.db
WORKDIR /app/server
COPY --from=deps /app/server/node_modules ./node_modules
COPY shared /app/shared
COPY server/ ./
# COPY web/dist /app/web/dist   # and set WEB_DIST=/app/web/dist to serve the UI same-origin
USER node
EXPOSE 8787
CMD ["node_modules/.bin/tsx", "src/main.ts"]
