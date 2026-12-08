# Production image for the Safety Platform API (deployed by Coolify).
# Build context: the backend/ folder.

# ---- build ------------------------------------------------------------------
FROM node:22-alpine AS build
RUN apk add --no-cache openssl
WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma
# --include=dev: the build needs the Nest CLI even if NODE_ENV=production is passed in.
RUN npm ci --include=dev

COPY . .
# `build` runs `prisma generate` + `nest build`; `build:scripts` compiles the seed
# so it can run without ts-node in the slim runtime image.
RUN npm run build && npm run build:scripts \
  && npm prune --omit=dev

# ---- runtime ----------------------------------------------------------------
FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/dist-scripts ./dist-scripts

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

# Apply pending migrations, then start the API. If a migration fails the
# container exits, the healthcheck never passes, and Coolify keeps the old
# version running. (Coolify's pre-deployment command runs in the *old*
# container, so it can't be used for migrations.) Prisma takes an advisory
# lock, so overlapping containers during a rolling update are safe.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/main"]
