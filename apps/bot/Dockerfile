# Build from the repository root: docker build -f apps/bot/Dockerfile .
ARG VITE_PLUS_VERSION=1.9.0

FROM ghcr.io/voidzero-dev/vite-plus:${VITE_PLUS_VERSION} AS build
WORKDIR /app
COPY --chown=vp:vp . .
RUN vp install --frozen-lockfile --filter . --filter "@mudae-watcher/bot..."
RUN vp run @mudae-watcher/bot#build
RUN vp env exec pnpm deploy --filter @mudae-watcher/bot --prod --legacy /tmp/bot
RUN cp "$(vp env which node | head -1)" /tmp/node

FROM debian:trixie-slim
RUN apt-get update \
  && apt-get install --yes --no-install-recommends libatomic1 libstdc++6 \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /tmp/node /usr/local/bin/node
COPY --from=build /tmp/bot/package.json ./
COPY --from=build /tmp/bot/node_modules ./node_modules
COPY --from=build /app/apps/bot/dist ./dist
USER nobody
CMD ["node", "--enable-source-maps", "dist/index.mjs"]
