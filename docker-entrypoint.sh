#!/bin/sh
set -e
npx prisma migrate deploy
# Idempotent: only creates the owner if none exists.
npm run db:seed || true
exec npm start