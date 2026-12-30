FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,id=private-workers-npm,target=/root/.npm npm ci --prefer-offline --no-audit --no-fund
COPY src/ src/
COPY tsconfig.json index.html ./
COPY scripts/run.js scripts/
COPY public/ public/
RUN npm run build
RUN ./node_modules/.bin/esbuild src/main.js --bundle --format=esm --platform=neutral --main-fields=module,main --external:node:* --external:cloudflare:* --outdir=bundle
RUN --mount=type=cache,id=private-workers-npm,target=/root/.npm npm prune --omit=dev --offline --no-audit --no-fund

FROM node:26-bookworm-slim
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --chown=node:node --from=build /app/node_modules/ node_modules/
COPY --chown=node:node --from=build /app/bundle/ bundle/
COPY --chown=node:node package.json ./
COPY --chown=node:node docker/server.mjs docker/start.mjs docker/
COPY --chown=node:node --from=build /app/dist/ dist/
COPY --chown=node:node src/providers.js src/
COPY --chown=node:node LICENSE ./
# workerd looks for system roots. The slim base ships Node's bundled CA set.
RUN mkdir -p /etc/ssl/certs && node -e "console.log(require('node:tls').rootCertificates.join('\n'))" > /etc/ssl/certs/ca-certificates.crt
USER node
EXPOSE 8080
CMD ["node", "docker/start.mjs"]
