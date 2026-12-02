#!/bin/sh
set -eu

echo "Applying database migrations..."
npx --no-install prisma migrate deploy

# The front-desk export is the app's starting data. The seed is idempotent (skips a non-empty DB).
echo "Seeding database from the export..."
node dist/seed.js

exec node dist/server.js
