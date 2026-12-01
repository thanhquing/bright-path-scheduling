#!/bin/sh
set -eu

echo "Applying database migrations..."
npx --no-install prisma migrate deploy

if [ "${SEED:-false}" = "true" ]; then
  echo "Seeding database..."
  node dist/seed.js
fi

exec node dist/server.js
