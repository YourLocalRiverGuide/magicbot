#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   ./pi-update-magicbot.sh /path/to/repo/bot magicbot.service
# Defaults:
#   repo_bot_dir=/home/yourcal/magicbot/windsurf-project/bot
#   service_name=magicbot.service

REPO_BOT_DIR="${1:-/home/yourcal/magicbot/windsurf-project/bot}"
SERVICE_NAME="${2:-magicbot.service}"

if [[ ! -d "$REPO_BOT_DIR" ]]; then
  echo "Repo bot dir not found: $REPO_BOT_DIR" >&2
  exit 1
fi

if [[ ! -f "$REPO_BOT_DIR/package.json" ]]; then
  echo "package.json not found in: $REPO_BOT_DIR" >&2
  exit 1
fi

echo "== Updating repo =="
# Pull using the repo root (one level above bot dir)
REPO_ROOT="$(cd "$REPO_BOT_DIR/.." && pwd)"
cd "$REPO_ROOT"
git pull

echo "== Installing/building bot =="
cd "$REPO_BOT_DIR"

# Prefer clean, repeatable installs on servers
if [[ -f package-lock.json ]]; then
  npm ci
else
  npm install
fi

npm run build

# Re-register commands (optional but usually desired)
# Comment this out if you don't want it on every deploy.
npm run register

echo "== Restarting service =="
sudo systemctl daemon-reload
sudo systemctl restart "$SERVICE_NAME"
sudo systemctl status "$SERVICE_NAME" --no-pager

echo "Done."
