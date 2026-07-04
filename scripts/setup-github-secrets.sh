#!/usr/bin/env bash
# One-command GitHub Actions secrets setup.
#
# Reads your local .env and pushes every secret the workflows need to
# github.com/3aruch-dev/Shabbat-Agent, plus the DRY_RUN repo variable
# (kept "true" — flip it manually after a clean soak week).
#
# Prerequisites: `gh auth login` as 3aruch-dev, and a filled .env.
#
# Usage:  ./scripts/setup-github-secrets.sh [owner/repo]

set -euo pipefail

REPO="${1:-3aruch-dev/Shabbat-Agent}"
ENV_FILE="$(dirname "$0")/../.env"

if [ ! -f "$ENV_FILE" ]; then
  echo "✗ No .env found at $ENV_FILE — copy config/.env.example and fill it in first." >&2
  exit 1
fi
if ! gh auth status >/dev/null 2>&1; then
  echo "✗ gh CLI is not authenticated — run: gh auth login" >&2
  exit 1
fi

# Every secret referenced by .github/workflows/*.yml
SECRETS=(
  TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN TWILIO_WHATSAPP_FROM TWILIO_SMS_FROM
  TWILIO_CONTENT_SID_INVITE
  OWNER_WHATSAPP OWNER_SMS
  GMAIL_CLIENT_ID GMAIL_CLIENT_SECRET GMAIL_REFRESH_TOKEN
  NOTION_API_KEY
  NOTION_DB_RECIPES NOTION_DB_MEAL_PLANS NOTION_DB_GUESTS NOTION_DB_RSVPS
  NOTION_DB_INVITATIONS NOTION_DB_PREP_TASKS NOTION_DB_SHABBAT_TIMES
  NOTION_DB_TORAH_PORTIONS NOTION_DB_AWAY_STATUS NOTION_DB_MESSAGE_QUEUE
  NOTION_DB_DIGESTS NOTION_DB_ISSUES
)

get_env() {
  # Print the value of $1 from .env (last occurrence wins), or empty
  grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- || true
}

set_count=0
skip_count=0
for key in "${SECRETS[@]}"; do
  value="$(get_env "$key")"
  if [ -n "$value" ]; then
    printf '%s' "$value" | gh secret set "$key" --repo "$REPO"
    echo "✓ secret $key"
    set_count=$((set_count + 1))
  else
    echo "– skipped $key (empty in .env)"
    skip_count=$((skip_count + 1))
  fi
done

# Repo variables (non-secret)
gh variable set DRY_RUN --repo "$REPO" --body "true"
gh variable set LOCATION_TIMEZONE --repo "$REPO" --body "$(get_env LOCATION_TIMEZONE || echo Asia/Jerusalem)"
gh variable set LOCATION_LAT --repo "$REPO" --body "$(get_env LOCATION_LAT || echo 32.0853)"
gh variable set LOCATION_LNG --repo "$REPO" --body "$(get_env LOCATION_LNG || echo 34.7818)"
echo "✓ variables DRY_RUN=true, LOCATION_*"

echo
echo "Done: $set_count secrets set, $skip_count skipped (empty)."
echo "Re-run this script any time you add credentials to .env."
echo "After a clean dry-run week: gh variable set DRY_RUN --repo $REPO --body false"
