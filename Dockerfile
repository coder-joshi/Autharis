# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY apps/dashboard/package.json apps/dashboard/package-lock.json apps/dashboard/
RUN npm ci --prefix apps/dashboard
COPY tsconfig.json tsconfig.build.json ./
COPY apps ./apps
RUN npm run build && npm run dashboard:build && npm prune --omit=dev

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    DASHBOARD_DIR=/app/dashboard/dist
WORKDIR /app
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
            /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
  && addgroup -S -g 10001 autharis \
  && adduser -S -u 10001 -G autharis autharis
COPY --from=build --chown=autharis:autharis /app/node_modules ./node_modules
COPY --from=build --chown=autharis:autharis /app/dist ./dist
COPY --from=build --chown=autharis:autharis /app/apps/server/public ./public
COPY --from=build --chown=autharis:autharis /app/apps/dashboard/dist ./dashboard/dist
COPY --chown=autharis:autharis drizzle ./drizzle
COPY --chown=autharis:autharis package.json ./
USER autharis
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "dist/server.js"]
