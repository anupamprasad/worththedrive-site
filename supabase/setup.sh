#!/usr/bin/env bash
# One-time Supabase setup for the contact form.
#   1. supabase login            (opens your browser once)
#   2. bash supabase/setup.sh    (creates the project in Mumbai, the table, the function, and writes config.js)
#
# Re-run safely: if .env.supabase already has a project ref it reuses that project.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=.env.supabase
touch "$ENV_FILE"; chmod 600 "$ENV_FILE"
# shellcheck disable=SC1090
source "$ENV_FILE"

if [[ -z "${PROJECT_REF:-}" ]]; then
  echo "Your Supabase organisations:"
  supabase orgs list
  read -rp "Organisation ID to create the project in: " ORG_ID
  DB_PASSWORD=$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32)
  echo "Creating project 'worththedrive' in ap-south-1 (Mumbai)…"
  supabase projects create worththedrive --org-id "$ORG_ID" --region ap-south-1 --db-password "$DB_PASSWORD" -o json > /tmp/wtd_project.json
  PROJECT_REF=$(python3 -c 'import json;print(json.load(open("/tmp/wtd_project.json"))["id"])')
  rm -f /tmp/wtd_project.json
  { echo "PROJECT_REF=$PROJECT_REF"; echo "DB_PASSWORD=$DB_PASSWORD"; } >> "$ENV_FILE"
  echo "Waiting for the database to come up (about 2 minutes)…"
  sleep 120
fi

supabase link --project-ref "$PROJECT_REF" -p "$DB_PASSWORD"
supabase db push -p "$DB_PASSWORD"

# Function secrets. SMS credentials: fill these in .env.supabase first (see README), then re-run.
IP_HASH_SALT=${IP_HASH_SALT:-$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24)}
grep -q '^IP_HASH_SALT=' "$ENV_FILE" || echo "IP_HASH_SALT=$IP_HASH_SALT" >> "$ENV_FILE"
supabase secrets set --project-ref "$PROJECT_REF" \
  ALLOWED_ORIGINS="https://www.worththedrive.in,https://worththedrive.in" \
  IP_HASH_SALT="$IP_HASH_SALT" \
  SMS_PROVIDER="${SMS_PROVIDER:-twilio}" \
  OWNER_MOBILE="${OWNER_MOBILE:-}" \
  TWILIO_ACCOUNT_SID="${TWILIO_ACCOUNT_SID:-}" TWILIO_AUTH_TOKEN="${TWILIO_AUTH_TOKEN:-}" \
  TWILIO_FROM="${TWILIO_FROM:-}" TWILIO_MESSAGING_SERVICE_SID="${TWILIO_MESSAGING_SERVICE_SID:-}" \
  FAST2SMS_API_KEY="${FAST2SMS_API_KEY:-}"

node scripts/build-validator.mjs
supabase functions deploy contact --project-ref "$PROJECT_REF" --no-verify-jwt

# Write the public URL + anon key into the site config
ANON=$(supabase projects api-keys --project-ref "$PROJECT_REF" -o json | python3 -c 'import json,sys;k=json.load(sys.stdin);print(next(x["api_key"] for x in k if x.get("name")=="anon" or x.get("type")=="publishable"))')
python3 - "$PROJECT_REF" "$ANON" <<'PY'
import re, sys
ref, key = sys.argv[1], sys.argv[2]
p = "assets/js/config.js"; s = open(p).read()
s = re.sub(r'supabaseUrl: ".*?"', f'supabaseUrl: "https://{ref}.supabase.co"', s)
s = re.sub(r'supabaseAnonKey: ".*?"', f'supabaseAnonKey: "{key}"', s)
open(p, "w").write(s)
print("assets/js/config.js updated")
PY
echo "Done. Messages: https://supabase.com/dashboard/project/$PROJECT_REF/editor (table contact_messages)"
