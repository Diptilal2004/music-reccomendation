# syntax=docker/dockerfile:1

# ---- Build stage: install the workspace and build server + client ----
FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY client/package.json ./client/package.json
RUN npm install

COPY . .
# Prisma client generation needs a (dummy) DATABASE_URL present.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    npx prisma generate --schema server/prisma/schema.prisma
RUN npm run build -w @music-reco/server && npm run build -w @music-reco/client

# ---- Runtime stage ----
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    CLIENT_DIST_PATH=/app/client/dist

COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY client/package.json ./client/package.json
COPY --from=build /app/node_modules ./node_modules
COPY server/prisma ./server/prisma
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/client/dist ./client/dist

USER node
EXPOSE 8080

# Apply migrations, then start. The server also loads the track
# index + CF neighbours into memory before accepting requests.
CMD ["sh", "-c", "npx prisma migrate deploy --schema server/prisma/schema.prisma && node server/dist/index.js"]
