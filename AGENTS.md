# AGENTS.md — Instructions for AI Coding Agents

This repository (`lukasmachorek/custom-ha-dash`) is a TypeScript monorepo implementing **Domov**, a 3D Home Assistant dashboard (**GlassHome Dark-Orange Bento UI**) paired with a Fastify 5 API + WebSocket gateway deployed via Docker on a Raspberry Pi NAS (CasaOS).

> **Public repository warning:** Never commit secrets, Home Assistant tokens (`HA_TOKEN`), passwords, `JWT_SECRET`, `AUTH_HASH`, SSH private keys, or personal Tailscale/LAN IP addresses into any file in this repo.

## 1. Monorepo Architecture

- `shared/` (`@home-dashboard/shared`) — Shared TypeScript contracts (`ha.ts`, `floorplan.ts`, `protocol.ts`).
- `server/` (`@home-dashboard/server`) — Fastify 5 backend, `scrypt` + HS256 JWT auth, `LiveHaBridge` (Home Assistant WebSocket/Registry) + `MockHaBridge` (Demo mode), atomic `ConfigStore` for `data/floorplan.json`, and static serving of `web/dist`.
- `web/` (`@home-dashboard/web`) — React 19 + Vite 6 + Tailwind CSS v4 frontend.
  - `web/src/components/bento/` — GlassHome Dark-Orange Bento cards (`HeroFloorplanCard`, `MediaOrPrinterTile`, `ActivityFeedTile`, `ClimateDialTile`, `AllLightsBulbTile`).
  - `web/src/components/floorplan/` — Interactive 3D floorplan (`FloorplanCanvas`, `DevicePin`, `LightGlowLayer`, `DevicePopover`, `FloorplanEditor`).
  - `web/src/components/layout/` — `TopBar`, `BottomDock`, `CommandPaletteModal`, `AmbientKioskOverlay`.
  - `web/src/components/widgets/` — `QuickScenesWidget`, `RoomsWidget`, `EnergyOverviewWidget`, `ClimateWeatherWidget`, `MediaDevicesWidget`, `DiscoveryModal`.
  - `web/public/` — 3D apartment renders (`floorplan-day.webp`, `floorplan-night.webp`) and studio bulb asset (`bulb-orange.jpg`).

## 2. Core Invariants (Always Preserve)

- **Czech UI copy:** Keep all user-facing strings in natural Czech.
- **Zero-leak architecture:** `HA_TOKEN` stays strictly on the server (`.env`). Never expose it to `web/`.
- **WebSocket-first mutations:** `call_service` and `save_config` go over `/ws/v1` first with REST fallback.
- **Demo mode compatibility:** Always keep `DEMO_MODE=true` fully working without a real Home Assistant instance.
- **Atomic persistence:** `data/floorplan.json` is written atomically (`write` -> `fsync` -> `rename`). Never overwrite it during deploys.
- **Keep dependencies minimal:** Prefer React 19, Tailwind CSS v4, Lucide icons, and pure CSS/SVG over adding new npm packages.

## 3. Verification Before Commit or Deploy

Always run all three checks from the repository root:

```bash
npm run typecheck
npm run build
npm test
```

All TypeScript workspaces (`shared`, `server`, `web`) must pass with zero errors and all backend integration tests (`npm test`) must pass.

## 4. Deploying to the Raspberry Pi NAS

**Read [`docs/AI_AGENT_NAS_DEPLOY.md`](docs/AI_AGENT_NAS_DEPLOY.md) before your first deployment.**

Quick summary for repeat deploys once Tailscale + passwordless SSH are configured:

```bash
# Dry run first if unsure:
NAS_HOST="<nas-tailscale-or-lan-ip>" ./scripts/deploy-nas.sh --dry-run

# Full verified deploy (typecheck + build + test + rsync + docker compose + healthcheck):
NAS_HOST="<nas-tailscale-or-lan-ip>" ./scripts/deploy-nas.sh
```

**Critical NAS Safety Rules:**
1. **NEVER overwrite or delete `.env` or `data/` on the NAS.** Always use `./scripts/deploy-nas.sh` (which excludes `.env`, `.env.*`, and `data/` from `rsync`).
2. **NEVER print or echo `.env`, `HA_TOKEN`, `JWT_SECRET`, `AUTH_HASH`, or SSH private keys** in terminal output or chat messages.
3. **Verify health after deploy:** Confirm `http://127.0.0.1:3080/api/v1/health` on the NAS returns `{"status":"ok","haConnected":true,"demoMode":false}`.
4. **Update `README.md` screenshots** when making major visual changes (see `docs/screenshots/`).
