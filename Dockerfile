FROM node:24-bookworm-slim@sha256:0e0ff40c39bc087845bfb27465a0df4ea419520094bc35842ff83dd8cbe6f9b6 AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.19.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN mkdir -p /app/.local/docker-build/kit \
    && node -e "const fs=require('node:fs');const config=JSON.parse(fs.readFileSync('tsconfig.json','utf8'));config.extends='./.local/docker-build/kit/tsconfig.json';fs.writeFileSync('tsconfig.json',JSON.stringify(config));fs.writeFileSync('.local/docker-build/kit/tsconfig.json','{}');" \
    && SITE_VERIFY_ROOT=/app/.local/docker-build NODE_OPTIONS=--require=/app/scripts/retain-generated.cjs pnpm build \
    && SITE_VERIFY_ROOT=/app/.local/docker-build NODE_OPTIONS=--require=/app/scripts/retain-generated.cjs node scripts/build-worker.mjs /app/.local/docker-build/workers
# Production dependencies only. tsx stays here because migrations and backup scripts run from source.
FROM node:24-bookworm-slim@sha256:0e0ff40c39bc087845bfb27465a0df4ea419520094bc35842ff83dd8cbe6f9b6 AS runtime-deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.19.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod
FROM node:24-bookworm-slim@sha256:0e0ff40c39bc087845bfb27465a0df4ea419520094bc35842ff83dd8cbe6f9b6
WORKDIR /app
COPY --from=builder --chown=node:node /app/.local/docker-build/app ./build
COPY --from=builder --chown=node:node /app/.local/docker-build/workers ./workers
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=runtime-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/src ./src
COPY --from=builder --chown=node:node /app/scripts ./scripts
COPY --from=builder --chown=node:node /app/drizzle ./drizzle
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["node", "build"]
