#!/usr/bin/env bash
# Safe, repeatable NAS deployment script for Domov (Custom Home Assistant Dashboard).
# Designed for both human developers and AI agents.
#
# Required environment variable (or put it in untracked .env.deploy in repo root):
#   NAS_HOST        Tailscale or LAN IP/hostname of the Raspberry Pi NAS (e.g. 100.x.y.z or 10.0.1.96)
#
# Optional environment variables:
#   NAS_USER        SSH username on NAS            (default: pi)
#   NAS_APP_DIR     App directory on NAS           (default: /DATA/AppData/home-dashboard)
#   NAS_PORT        Container HTTP port on NAS     (default: 3080)
#   SSH_OPTS        Extra SSH flags                (default: "")
#
# Flags:
#   --dry-run       Show rsync changes without touching the NAS or restarting Docker
#   --skip-checks   Skip local npm typecheck / build / test pre-flight checks
#   --no-build      Run `docker compose up -d` without `--build`

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"

# Load optional untracked local deploy config if present
if [[ -f "${REPO_ROOT}/.env.deploy" ]]; then
  # shellcheck disable=SC1091
  set -a
  source "${REPO_ROOT}/.env.deploy"
  set +a
fi

NAS_HOST="${NAS_HOST:-}"
NAS_USER="${NAS_USER:-pi}"
NAS_APP_DIR="${NAS_APP_DIR:-/DATA/AppData/home-dashboard}"
NAS_PORT="${NAS_PORT:-3080}"
SSH_OPTS="${SSH_OPTS:-}"

DRY_RUN=false
SKIP_CHECKS=false
NO_BUILD=false

for arg in "$@"; do
  case "$arg" in
    --dry-run)     DRY_RUN=true ;;
    --skip-checks) SKIP_CHECKS=true ;;
    --no-build)    NO_BUILD=true ;;
    -h|--help)
      sed -n '2,20p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $arg" >&2
      echo "Run with --help for usage." >&2
      exit 2
      ;;
  esac
done

if [[ -z "$NAS_HOST" ]]; then
  echo "ERROR: NAS_HOST is required." >&2
  echo "Example: NAS_HOST=100.x.y.z NAS_USER=pi ./scripts/deploy-nas.sh" >&2
  echo "Or create an untracked .env.deploy file in the repo root with NAS_HOST=..." >&2
  exit 2
fi

SSH_TARGET="${NAS_USER}@${NAS_HOST}"
SSH_BASE_ARGS=(-o BatchMode=yes -o ConnectTimeout=8)
if [[ -n "$SSH_OPTS" ]]; then
  # shellcheck disable=SC2206
  SSH_BASE_ARGS+=($SSH_OPTS)
fi

echo "==> Target NAS: ${SSH_TARGET}:${NAS_APP_DIR} (port ${NAS_PORT})"

# 1. Verify passwordless SSH connectivity before doing anything
echo "==> [1/4] Verifying SSH connectivity..."
if ! ssh "${SSH_BASE_ARGS[@]}" "$SSH_TARGET" 'echo "SSH_OK"' >/dev/null; then
  echo "ERROR: Passwordless SSH to ${SSH_TARGET} failed." >&2
  echo "See docs/AI_AGENT_NAS_DEPLOY.md for Tailscale + Ed25519 SSH key setup." >&2
  exit 1
fi
echo "    SSH connection verified."

# 2. Local pre-flight checks (typecheck, build, unit/integration tests)
if [[ "$SKIP_CHECKS" == "false" ]]; then
  echo "==> [2/4] Running local verification (typecheck, build, tests)..."
  (
    cd "$REPO_ROOT"
    npm run typecheck
    npm run build
    npm test
  )
else
  echo "==> [2/4] Skipping local checks (--skip-checks)."
fi

# 3. Sync source files safely (NEVER touch .env or data/floorplan.json on NAS!)
echo "==> [3/4] Syncing source files via rsync (preserving .env and data/)..."
RSYNC_ARGS=(
  -az
  --delete
  --exclude '.git/'
  --exclude 'node_modules/'
  --exclude 'dist/'
  --exclude 'shared/dist/'
  --exclude 'server/dist/'
  --exclude 'web/dist/'
  --exclude 'data/'
  --exclude '.env'
  --exclude '.env.*'
  --exclude 'assets/'
  --exclude 'docs/'
)

if [[ "$DRY_RUN" == "true" ]]; then
  RSYNC_ARGS+=(--dry-run --itemize-changes)
fi

RSYNC_SSH_CMD="ssh -o BatchMode=yes -o ConnectTimeout=8 ${SSH_OPTS}"
rsync "${RSYNC_ARGS[@]}" -e "$RSYNC_SSH_CMD" "${REPO_ROOT}/" "${SSH_TARGET}:${NAS_APP_DIR}/"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "==> Dry run complete. No changes were written and Docker was not restarted."
  exit 0
fi

# 4. Rebuild & restart Docker container and verify health + preserved data
echo "==> [4/4] Rebuilding and restarting Docker container on NAS..."
COMPOSE_FLAGS="up -d --build"
if [[ "$NO_BUILD" == "true" ]]; then
  COMPOSE_FLAGS="up -d"
fi

# ssh joins its arguments into one remote command line, so quote each one for the
# remote shell; otherwise "up -d --build" splits and only "up" reaches compose.
REMOTE_CMD="bash -s -- $(printf '%q ' "$NAS_APP_DIR" "$NAS_PORT" "$COMPOSE_FLAGS")"
ssh "${SSH_BASE_ARGS[@]}" "$SSH_TARGET" "$REMOTE_CMD" <<'REMOTE_EOF'
set -euo pipefail
APP_DIR="$1"
PORT="$2"
COMPOSE_FLAGS="$3"

# shellcheck disable=SC2086
# </dev/null: keep compose from reading the rest of this script from stdin
docker compose --project-directory "$APP_DIR" $COMPOSE_FLAGS </dev/null

echo "==> Waiting for container health endpoint..."
HEALTH_JSON=""
for i in $(seq 1 15); do
  if HEALTH_JSON="$(curl -fsS "http://127.0.0.1:${PORT}/api/v1/health" 2>/dev/null)"; then
    break
  fi
  sleep 1
done

if [[ -z "$HEALTH_JSON" ]]; then
  echo "ERROR: Health endpoint http://127.0.0.1:${PORT}/api/v1/health did not respond." >&2
  docker compose --project-directory "$APP_DIR" logs --tail=40 >&2 || true
  exit 1
fi

echo "    Health: ${HEALTH_JSON}"
if [[ -f "${APP_DIR}/data/floorplan.json" ]]; then
  echo "    Preserved config: $(ls -lh "${APP_DIR}/data/floorplan.json")"
fi
REMOTE_EOF

echo "==> Deployment complete!"
