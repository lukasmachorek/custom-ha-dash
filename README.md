# Custom Home Assistant Dashboard (3D mapa bytu + NAS Gateway)

Moderní, rychlý a bezpečný dashboard pro Home Assistant s interaktivní 3D mapou bytu (denní & noční render + dynamické barevné světelné záře), vestavěným editorem rozmístění zařízení a verzovaným API (`/api/v1`, `/ws/v1`) připraveným i pro budoucí nativní mobilní aplikaci.

## Funkce

- **Interaktivní 3D mapa bytu**: plynulé přepínání den/noc (automaticky podle `sun.sun` nebo ručně), zoom & pan, barevný Light Glow efekt podle skutečné RGB barvy / teploty bílé a jasu rozsvícených světel.
- **Ovládání jedním klikem i do detailu**: 1-klik pro okamžité zapnutí/vypnutí, pravý klik / dlouhý stisk / ikona detailu pro skleněný popover (jas, RGB barva, teplota bílé v Kelvinech, spotřeba zásuvky, klima, média).
- **Editor mapy (Edit Mode)**: přetažení pinů drag & dropem, přidání libovolné entity nalezené na Home Assistantu, nastavení poloměru světelné záře a atomické uložení do `/app/data/floorplan.json`.
- **Automatické HA Discovery**: načítá *Areas*, *Devices* a *Entities* přímo přes Home Assistant WebSocket registr + obsahuje vestavěný **HA Discovery Inspector**.
- **Adaptivní widgety**: Rychlé scény & hlavní akce, Místnosti, Počasí & Klima, Média & Zařízení (prázdné sekce se automaticky skryjí).
- **Bezpečnost pro Tailscale Funnel**: `HA_TOKEN` zůstává výhradně na backendu. Přihlášení přes `scrypt` hash + podepsaný JWT (`HttpOnly` cookie pro web, `Bearer` token pro mobil) + rate-limiting loginu (5 pokusů / 15 min).

---

## Lokální vývoj (včetně Demo módu)

1. Nainstaluj závislosti:
   ```bash
   npm install
   ```
2. Zkopíruj konfiguraci:
   ```bash
   cp .env.example .env
   ```
   V režimu `DEMO_MODE=true` můžeš aplikaci spustit okamžitě bez HA tokenu (výchozí demo heslo/PIN: `demo1234` nebo `1234`).
3. Spusť vývojové servery (Fastify API + Vite dev server):
   ```bash
   npm run dev
   ```
   Dashboard bude dostupný na `http://localhost:5173` (API na `http://localhost:3080`).

---

## Nasazení na Raspberry Pi NAS (CasaOS + Docker)

### 1. Vygeneruj Long-Lived Access Token v Home Assistantu
1. Otevři `http://10.0.1.96:8123/profile/security`.
2. V sekci **Long-lived access tokens** klikni na **Create token** (např. `Custom Dashboard NAS`).
3. Token si ulož – vlož jej do `HA_TOKEN` v souboru `.env`.

### 2. Vygeneruj hash hesla / PINu a JWT tajemství
```bash
npm run hash-password
# nebo s vlastním heslem:
npm run hash-password -- "MojeSilneHeslo123"
```
Vygenerovaný `AUTH_HASH` a náhodný `JWT_SECRET` (`openssl rand -hex 32`) zapiš do `.env` a nastav `DEMO_MODE=false`.

### 3. Spusť kontejner (Docker Compose / CasaOS)
```bash
docker compose up -d --build
```
Dashboard poběží na `http://<IP-NAS>:3080`. Konfigurace pinů se ukládá perzistentně do `/DATA/AppData/home-dashboard/data/floorplan.json`.

### 4. Zpřístupnění přes Tailscale Funnel (HTTPS z internetu)
Na Raspberry Pi spusť:
```bash
tailscale funnel --bg 3080
```
Server automaticky respektuje `TRUST_PROXY=true` a nastavuje `Secure` cookie pro HTTPS provoz přes Tailscale Funnel.

---

## API dokumentace pro budoucí mobilní aplikaci (`/api/v1` & `/ws/v1`)

| Endpoint | Metoda | Popis |
| --- | --- | --- |
| `/api/v1/health` | `GET` | Veřejný healthcheck (`{ status, haConnected, demoMode }`) |
| `/api/v1/auth/login` | `POST` | Body `{ password, returnToken?: boolean }` → nastaví `HttpOnly` cookie a při `returnToken: true` vrátí `{ token, expiresAt }` |
| `/api/v1/auth/me` | `GET` | Ověření přihlášení (Cookie nebo `Authorization: Bearer <jwt>`) |
| `/api/v1/auth/logout` | `POST` | Odhlášení (smaže cookie) |
| `/api/v1/ha/bootstrap` | `GET` | Kompletní snapshot: entity, areas, devices, config, status |
| `/api/v1/ha/discovery` | `GET` | Rozpis nalezených oblastí, domén a schopností entit |
| `/api/v1/ha/service` | `POST` | Volání HA služby `{ domain, service, serviceData?, target? }` |
| `/api/v1/config` | `PUT` | Uložení konfigurace 3D mapy a dashboardu |
| `/ws/v1` | `WS` | Real-time události (`snapshot`, `entity_updated`, `ha_status`, `config_updated`). Auth přes cookie nebo `Authorization: Bearer <jwt>` (příp. query `?token=<jwt>`). |
