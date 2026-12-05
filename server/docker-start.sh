#!/bin/sh
# Container start command (Dockerfile CMD). Same steps locally (compose.yaml) and in the cloud.
set -e

# Bring the database schema up to date. Safe to run on every start: applied migrations are skipped.
npx prisma migrate deploy

# Demo data for the presentation. The seed replaces only the demo households and users.
if [ "$SEED_DEMO" = "true" ]; then
  node prisma/seed.js
fi

exec node src/index.js
