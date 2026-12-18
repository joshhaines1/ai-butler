#!/usr/bin/env bash
# Runs the API and web app so a phone on the same Wi-Fi can use them: npm run dev:all-phone
# On a phone, "localhost" means the phone, so everything is addressed by this Mac's network IP.
set -euo pipefail
cd "$(dirname "$0")/.."

IP="$(ipconfig getifaddr en0 || ipconfig getifaddr en1 || true)"
[[ -n "$IP" ]] || { echo "No Wi-Fi address found. Are you connected to a network?" >&2; exit 1; }

supabase start

# These override apps/web/.env.local and apps/api/.env for this run only.
export VITE_SUPABASE_URL="http://$IP:54321"
export VITE_API_URL="http://$IP:8787"
export WEB_ORIGINS="http://localhost:5173,http://127.0.0.1:5173,http://$IP:5173"

echo "On your phone, open http://$IP:5173"
exec npx concurrently -k -n api,web -c blue,green "npm:dev:api" "npm:dev:phone"
