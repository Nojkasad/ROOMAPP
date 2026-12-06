# The whole app (Express API + built React client) as one image.
# Used by compose.yaml locally and by the cloud deploy (render.yaml).
# All configuration comes from environment variables at run time (see .env.example).

# ---- 1. Build: install dependencies, generate the Prisma client, build the React app ----
FROM node:22-slim AS build
WORKDIR /app
# Prisma needs OpenSSL to pick its engine; the slim image doesn't include it.
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

# Dependency manifests first, so `npm ci` is cached until they change.
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/prisma.config.js server/
COPY server/prisma server/prisma
RUN npm ci

COPY . .
RUN npm run build -w client

# ---- 2. Run ----
FROM node:22-slim
WORKDIR /app
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=3000 \
    STATIC_DIR=/app/client/dist

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/server server
COPY --from=build /app/client/dist client/dist

WORKDIR /app/server
EXPOSE 3000
# Applies migrations, loads demo data if SEED_DEMO=true, then starts the server.
CMD ["sh", "docker-start.sh"]
