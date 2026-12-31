#!/usr/bin/env bash
# Update the Claude Agent SDK (new Claude Code features and models arrive only with it).
#   scripts/update-sdk.sh <X.Y.Z> [--no-restart]
# Installs that version keeping the caret range, checks types and tests, and restarts the server (5 s later, from
# outside, so this script is not killed with it). Before it installs, it copies node_modules, package.json and
# package-lock.json to data/update-backup/ (a btrfs reflink copy: instant, no extra space); any failure moves that copy
# back, with no network needed. It used to run `npm ci` instead, which empties node_modules first: on 2026-11-24 at
# 04:00 a version not yet on npm failed, the network was down for the `npm ci`, node_modules stayed empty and the
# server crashed at every start until it was reinstalled by hand. A version npm does not have yet is skipped quietly.
# scripts/serve.mjs also puts the copy back at start if node_modules is broken. Log: data/update.log. The app's UPDATE button and the 04:00 run call this; it also works by hand.
# --no-restart: skip the restart and the desktop notices (for testing in a copy of the repo).
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PKG="@anthropic-ai/claude-agent-sdk"
VERSION="${1:-}"
RESTART=1
[ "${2:-}" = "--no-restart" ] && RESTART=0

# Everything below runs in a memory-capped scope: a runaway npm must not take the whole user session down.
if [ -z "${PHOSPHOR_UPDATE_SCOPED:-}" ] && command -v systemd-run >/dev/null; then
  exec env PHOSPHOR_UPDATE_SCOPED=1 systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 -- bash "$0" "$@"
fi

mkdir -p "$ROOT/data"
LOG="$ROOT/data/update.log"
log() { echo "$(date -u +%Y-%m-%dT%H:%M:%S.000Z) script: $*" >> "$LOG"; }
# Test runs (--no-restart, in a copy of the repo) stay quiet: their failures once reached the owner's bell.
say() { [ "$RESTART" = 1 ] && command -v notify-send >/dev/null && notify-send --app-name "Phosphor-OS" "$1" "$2" || true; }

if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Usage: $0 <X.Y.Z> [--no-restart]" >&2
  exit 2
fi

cd "$ROOT" || exit 1
BACKUP="$ROOT/data/update-backup"
healthy() { [ -f "$ROOT/node_modules/tsx/dist/loader.mjs" ] && [ -f "$ROOT/node_modules/$PKG/package.json" ]; }
# Put the copy back: package files, then node_modules by a rename (instant, no network).
restore() {
  cp "$BACKUP/package.json" "$BACKUP/package-lock.json" "$ROOT/" &&
    rm -rf "$ROOT/node_modules" && mv "$BACKUP/node_modules" "$ROOT/node_modules" && rm -rf "$BACKUP"
}

# A copy left by a run that was killed: put it back if node_modules is broken, else it is stale.
if [ -d "$BACKUP" ]; then
  if healthy; then rm -rf "$BACKUP"; log "removed a stale backup"; else restore && log "node_modules was broken: put the backup back"; fi
fi
healthy || { log "node_modules is broken and there is no backup; run npm ci by hand"; say "Phosphor-OS packages are broken" "Run npm ci in $ROOT"; exit 1; }

# A version npm does not have yet (the release notice can come first) or no network: try again next time, quietly.
if [ "$(npm view "$PKG@$VERSION" version 2>>"$LOG")" != "$VERSION" ]; then
  log "skipped: npm has no $VERSION yet, or the registry cannot be reached"
  exit 0
fi

mkdir -p "$BACKUP"
cp package.json package-lock.json "$BACKUP/"
cp -a --reflink=auto node_modules "$BACKUP/node_modules" 2>>"$LOG" || cp -a node_modules "$BACKUP/node_modules" ||
  { rm -rf "$BACKUP"; log "could not copy node_modules; update skipped"; exit 1; }
echo "$$" > "$BACKUP/RUNNING"
log "updating to $VERSION (root $ROOT)"

fail() {
  log "FAILED: $1; putting the old files back"
  restore || log "could not put the backup back: it is in $BACKUP; scripts/serve.mjs tries again at the next start"
  say "Claude Code update failed" "$1. Nothing changed. Details: data/update.log"
  exit 1
}

# --save-exact=false keeps the caret range (^X.Y.Z) in package.json.
npm install "$PKG@$VERSION" --save-exact=false >> "$LOG" 2>&1 || fail "npm install failed"
npx tsc --noEmit -p . >> "$LOG" 2>&1 || fail "the type check failed"
npm run test:router >> "$LOG" 2>&1 || fail "the router tests failed"
log "installed $VERSION, checks passed"
rm -rf "$BACKUP"

# Only the copy the unit runs may restart it: a test copy elsewhere once restarted the live server (2026-10-26).
UNIT_DIR="$(systemctl --user show phosphor-os-server -p WorkingDirectory --value 2>/dev/null)"
if [ "$RESTART" = 1 ] && [ -n "$UNIT_DIR" ] && [ "$UNIT_DIR" != "$ROOT" ]; then
  log "restart skipped: phosphor-os-server runs $UNIT_DIR, not this copy"
  exit 0
fi
if [ "$RESTART" = 1 ] && ! command -v systemd-run >/dev/null; then
  # Windows (no systemd): ask the supervisor (scripts/serve.mjs) for a restart; it reads this file every second.
  echo "Claude Code update to $VERSION" > "$ROOT/data/restart-request"
  log "restart asked of the supervisor"
elif [ "$RESTART" = 1 ]; then
  # A timer outside this unit: the server cannot restart itself from inside (that would kill this script).
  systemd-run --user -q --on-active=5 systemctl --user restart phosphor-os-server >> "$LOG" 2>&1 \
    || { log "could not schedule the restart; restart the server by hand"; say "Claude Code $VERSION installed" "Restart Phosphor-OS to use it."; exit 1; }
  log "restart in 5 s"
else
  log "restart skipped (--no-restart)"
fi
