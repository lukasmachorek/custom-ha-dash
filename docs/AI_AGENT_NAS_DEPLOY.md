# AI Agent Runbook: Deploying `custom-ha-dash` to Raspberry Pi NAS

This guide explains how any AI coding agent (Antigravity, Claude Code, Codex, Cursor, Gemini CLI, etc.) can safely connect to the user's Raspberry Pi NAS (CasaOS + Docker), sync changes from this repository, rebuild the container, and verify live Home Assistant connectivity — **without ever risking `.env` secrets or `data/floorplan.json`**.

---

## Quick Decision Tree

1. **Can you already reach the NAS via passwordless SSH?**
   Test:
   ```bash
   ssh -o BatchMode=yes -o ConnectTimeout=6 "${NAS_USER:-pi}@${NAS_HOST}" 'echo SSH_OK'
   ```
   - **Yes (`SSH_OK`):** Skip straight to [Step 3: Deploy with `scripts/deploy-nas.sh`](#step-3-deploy-with-scriptsdeploy-nassh).
   - **No:** Complete [Step 1 (Tailscale)](#step-1-connect-to-tailscale-cloud-vm--sandbox-only) and [Step 2 (SSH Key)](#step-2-configure-passwordless-ed25519-ssh).

---

## Required Parameters (Ask the User If Unknown)

Never commit these values to the repository (it is public). Store them only in shell env vars or an untracked `.env.deploy` file (ignored by `.gitignore`):

| Variable | Description | Default |
| --- | --- | --- |
| `NAS_HOST` | Tailscale IP (`100.x.y.z`) or LAN IP of the Raspberry Pi NAS | *(required)* |
| `NAS_USER` | SSH username on the NAS | `pi` |
| `NAS_APP_DIR` | Path to the app directory on the NAS | `/DATA/AppData/home-dashboard` |
| `NAS_PORT` | Exposed container HTTP port on the NAS | `3080` |

---

## Step 1: Connect to Tailscale (Cloud VM / Sandbox Only)

Skip this step if you are running on a local machine that is already on the user's LAN or Tailnet.

Cloud agent VMs usually do **not** have a `/dev/net/tun` kernel device, so Tailscale must run in **userspace networking mode**.

### 1.1 Install Tailscale (if not installed)
```bash
if ! command -v tailscale >/dev/null 2>&1; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi
```

### 1.2 Start `tailscaled` in userspace mode (as a background daemon)
Run this as a persistent background daemon (e.g. `IsDaemon: true` or `nohup`):
```bash
sudo mkdir -p /var/lib/tailscale /run/tailscale
sudo tailscaled \
  --state=/var/lib/tailscale/tailscaled.state \
  --socket=/run/tailscale/tailscaled.sock \
  --tun=userspace-networking \
  --socks5-server=127.0.0.1:1055 \
  --outbound-http-proxy-listen=127.0.0.1:1055
```

### 1.3 Authenticate Tailscale
- **Interactive login (most common):**
  ```bash
  sudo tailscale up --accept-dns=false
  ```
  Send the printed `https://login.tailscale.com/...` URL to the user so they can approve the ephemeral agent node in their Tailnet.
- **Or with a one-time / ephemeral Tailscale auth key (if the user provided one securely via env var `$TS_AUTHKEY`):**
  ```bash
  sudo tailscale up --authkey="$TS_AUTHKEY" --accept-dns=false --hostname="ai-deploy-agent"
  ```

Verify the NAS peer is visible:
```bash
tailscale status
```

---

## Step 2: Configure Passwordless Ed25519 SSH

### 2.1 Generate a dedicated Ed25519 key (if `~/.ssh/id_ed25519` does not exist)
```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
if [[ ! -f ~/.ssh/id_ed25519 ]]; then
  ssh-keygen -t ed25519 -N "" -C "ai-agent-nas-deploy" -f ~/.ssh/id_ed25519
fi
cat ~/.ssh/id_ed25519.pub
```
Ask the user to append that **public key** (`id_ed25519.pub` — never the private key!) to `~/.ssh/authorized_keys` on their Raspberry Pi NAS:
```bash
# User runs this once on the Raspberry Pi NAS:
mkdir -p ~/.ssh && chmod 700 ~/.ssh
echo '<PASTE_PUBLIC_KEY_HERE>' >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

### 2.2 Configure `~/.ssh/config` for Tailscale userspace tunneling
When using `tailscaled --tun=userspace-networking`, direct TCP to `100.x.y.z` does not route through the kernel, so SSH **must** use `ProxyCommand tailscale nc %h %p`:

```bash
cat > ~/.ssh/config <<EOF
Host ${NAS_HOST}
  HostName ${NAS_HOST}
  User ${NAS_USER:-pi}
  IdentityFile ~/.ssh/id_ed25519
  ProxyCommand tailscale nc %h %p
  StrictHostKeyChecking accept-new
  ServerAliveInterval 30
EOF
chmod 600 ~/.ssh/config
```

*(If running on a normal local machine with kernel Tailscale or LAN IP, omit the `ProxyCommand` line.)*

### 2.3 Verify passwordless SSH
```bash
ssh -o BatchMode=yes -o ConnectTimeout=8 "${NAS_USER:-pi}@${NAS_HOST}" 'echo SSH_OK'
```
You must see `SSH_OK` without any password prompt.

---

## Step 3: Deploy with `scripts/deploy-nas.sh`

Always use the repository's deploy script instead of writing ad-hoc `rsync` commands:

```bash
# Optional: preview exactly what will sync (safe dry run)
NAS_HOST="<nas-ip>" ./scripts/deploy-nas.sh --dry-run

# Full verified deploy:
# 1) Verifies SSH
# 2) Runs `npm run typecheck`, `npm run build`, `npm test`
# 3) Syncs source via `rsync` while strictly excluding `.env` and `data/`
# 4) Runs `docker compose up -d --build` on NAS and checks `/api/v1/health`
NAS_HOST="<nas-ip>" ./scripts/deploy-nas.sh
```

Optional flags:
- `--skip-checks` — skip local `typecheck` / `build` / `test` if you literally just ran them.
- `--no-build` — restart container without rebuilding the Docker image.

You can also place `NAS_HOST`, `NAS_USER`, and `NAS_APP_DIR` in an **untracked** `.env.deploy` file at the repo root so subsequent runs are simply:
```bash
./scripts/deploy-nas.sh
```

---

## Step 4: Verify Live Status & Troubleshooting

### Check container health & logs
```bash
ssh -o BatchMode=yes "${NAS_USER:-pi}@${NAS_HOST}" \
  'curl -sS http://127.0.0.1:3080/api/v1/health && echo "" && docker compose --project-directory /DATA/AppData/home-dashboard ps'
```
Expected healthy response on production NAS:
```json
{"status":"ok","haConnected":true,"demoMode":false}
```

View recent container logs (never dumps `.env`):
```bash
ssh -o BatchMode=yes "${NAS_USER:-pi}@${NAS_HOST}" \
  'docker compose --project-directory /DATA/AppData/home-dashboard logs --tail=50'
```

### Verify `floorplan.json` was preserved
```bash
ssh -o BatchMode=yes "${NAS_USER:-pi}@${NAS_HOST}" \
  'ls -lh /DATA/AppData/home-dashboard/data/floorplan.json'
```

---

## Non-Negotiable Safety Rules for AI Agents

1. **NEVER sync or overwrite `.env` or `data/`** on the NAS. The NAS `.env` holds `HA_TOKEN`, `JWT_SECRET`, and `AUTH_HASH`; `data/floorplan.json` holds the user's real Home Assistant pin coordinates.
2. **NEVER print `.env` contents or private SSH keys** (`~/.ssh/id_ed25519`) to stdout, logs, artifacts, or chat.
3. **NEVER commit `.env.deploy` or personal IPs** to git (`lukasmachorek/custom-ha-dash` is a public GitHub repository).
4. **Docker build performance note:** The `Dockerfile` intentionally runs `chown node:node /app/data` (not recursive `chown -R node:node /app`), keeping incremental frontend rebuilds on Raspberry Pi to ~30–45 seconds. Do not reintroduce recursive `chown -R` over `node_modules`.
5. **Cleanup reminder:** If you spawned an ephemeral Tailscale node for a one-off task, inform the user so they can remove it from their Tailscale admin console when no longer needed.
