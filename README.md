<div align="center">

# Domov • GlassHome Dark-Orange 3D Home Assistant Dashboard

**Moderní Smart Home dashboard ve stylu *GlassHome Dark-Orange Bento* s interaktivním 3D půdorysem bytu, živou světelnou září, telemetrií spotřeby a lehkou NAS API/WebSocket bránou.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B1120)](https://react.dev/)
[![Fastify 5](https://img.shields.io/badge/Fastify-5-0F172A?style=for-the-badge&logo=fastify&logoColor=white)](https://fastify.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=0B1120)](https://tailwindcss.com/)
[![Docker ARM64 & AMD64](https://img.shields.io/badge/Docker-ARM64%20%7C%20AMD64-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

<br />

<img src="docs/screenshots/dashboard-night.png" alt="GlassHome Dark-Orange Bento 3D Home Assistant Dashboard – Noční scéna" width="100%" />

</div>

---

## O projektu

**Domov** spojuje prémiový **GlassHome Dark-Orange Bento** frontend (matný uhlík `#0b0b0d`, zaoblené skleněné karty `#161619` se světelnou horní hranou, teplý oranžový akcent `#ff6b1a` a spodní plovoucí dock) s bezpečnou **Fastify 5 API + WebSocket bránou** běžící v jediném lehkém Docker kontejneru (~70–90 MB RAM na Raspberry Pi / CasaOS).

- **Asymetrický 50 / 50 Bento grid** – vlevo velká interaktivní 3D mapa bytu se stavovými pilulkami a rychlými akcemi, vpravo 2×2 chytré dlaždice (**Média / 3D tiskárna Klipper**, **Živá aktivita**, **Klima s vertikálním oranžovým posuvníkem**, **Všechna světla se studiovou Edison žárovkou**).
- **Zero-leak bezpečnost pro Tailscale Funnel** – `HA_TOKEN` nikdy neopouští backend na NASu; klienti komunikují výhradně přes zabezpečené `/api/v1` a `/ws/v1` (připraveno i pro budoucí mobilní aplikaci).
- **Živá synchronizace v milisekundách** – změny z vypínačů na zdi, automatizací i mobilu se okamžitě promítají do 3D světelné záře, wattmetrů, feedu aktivit i sparkline grafu spotřeby.

---

## Ukázky rozhraní

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/dashboard-day.png" alt="GlassHome Dark-Orange Bento – Denní 3D scéna" />
      <br />
      <sub><strong>Denní 3D scéna</strong> – automatický crossfade podle <code>sun.sun</code> nebo přepínače <code>Den / Noc</code> přímo v Hero kartě</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/device-popover-rgb.png" alt="Neblokující ovládání světla RGB a teploty bílé" />
      <br />
      <sub><strong>Neblokující Spatial Popover</strong> – kapsulové slidery (<code>40 px</code>), přepínač <code>Bílá | Barvy</code> a živý náhled na 3D mapě</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/energy-telemetry.png" alt="Spotřeba energie se sparkline křivkou, počasí a média" />
      <br />
      <sub><strong>Energie &amp; Telemetrie</strong> – SVG sparkline průběhu příkonu, laser-tip bary a ochrana citlivých zásuvek (<code>hold 1,2 s</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/rooms-scenes.png" alt="Místnosti a rychlé scény" />
      <br />
      <sub><strong>Místnosti &amp; Scény</strong> – rychlé akce, ovládání po zónách a sjednocené počty aktivních světel</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/kiosk-mode.png" alt="Nástěnný Kiosk HUD režim" />
      <br />
      <sub><strong>Nástěnný Kiosk režim</strong> – celoobrazovkový dotykový režim pro tablet s hodinami, počasím a rychlými scénami</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/edit-mode.png" alt="Vestavěný Editor 3D mapy" />
      <br />
      <sub><strong>Editor 3D mapy</strong> – drag &amp; drop pinů, výběr ikon, poloměr záře a párování wattmetrů</sub>
    </td>
  </tr>
</table>

---

## Klíčové funkce

### 1. GlassHome Dark-Orange Bento přehled (`Domov`)
- **Plovoucí horní lišta (`TopBar`)** – oranžový symbol domova, živý status (`LIVE` / `DEMO`), český pozdrav s datem, časem, venkovní teplotou/počasím, zářící oranžová pilulka rozsvícených světel a rychlý vstup do úprav mapy.
- **Hero 3D mapa bytu (`HeroFloorplanCard`)** – interaktivní 3D půdorys s plynulým prolínáním denního a nočního renderu (`floorplan-day.webp` & `floorplan-night.webp`), `LightGlowLayer` barevnou září (`mix-blend-mode: screen`), proporcionálně škálovanými piny (`24–38 px`), živými wattmetry, horními stavovými pilulkami a spodní lištou rychlých akcí.
- **Adaptivní dlaždice Média / 3D tiskárna (`MediaOrPrinterTile`)** – zobrazuje aktivní přehrávač médií (TV / reproduktory), nebo se automaticky přepne na telemetrii **3D tiskárny (Klipper)** + čističky vzduchu **Core 200S**.
- **Živá aktivita (`ActivityFeedTile`)** – chronologický přehled posledních událostí z Home Assistanta se zářícími oranžovými tečkami a přepínáním na klik.
- **Klima & Termostat (`ClimateDialTile`)** – velký `tabular-nums` ukazatel cílové teploty se svislým tečkovaným oranžovým posuvníkem a přepínačem režimů.
- **Všechna světla (`AllLightsBulbTile`)** – ikonická karta se studiovou matně černou závěsnou Edison žárovkou (`bulb-orange.jpg`), která se dynamicky rozsvěcí a stmívá podle stavu světel, plus 4 rychlé akce.
- **Spodní plovoucí dock (`BottomDock`)** – rychlé přepínání mezi sekcemi **Domov**, **Místnosti & Scény**, **Energie & Telemetrie**, **Celá 3D mapa & Kiosk** a **Nastavení & HA Discovery**.

### 2. Neblokující Spatial ovládání & telemetrie
- **Živý náhled bez ztmavení scény (`DevicePopover`)** – otevírá se jako levitující skleněná karta vedle vybraného pinu (pravý klik nebo `long-press` na dotyku), s hmatovými kapsulovými slidery (`40 px`), plynulým gradientem `2200 K – 6500 K` a přepínačem `Bílá | Barvy`.
- **Telemetrie spotřeby (`EnergyOverviewWidget`)** – součet wattmetrů + odhad příkonu aktivních světel, **SVG sparkline křivka** s glow gradientem, tenké `4 px` **laser-tip progress bary**, přesné zarovnání sloupců a **ochrana citlivých zásuvek (`hold 1,2 s`)** proti nechtěnému vypnutí PC či 3D tiskárny.
- **Příkazová paleta (`Ctrl+K` / `⌘K`)** – vyhledávání bez diakritiky přes všechny entity a rychlé akce včetně funkce *Najít na mapě*.
- **HA Discovery Inspector** – kompletní přehled oblastí, zařízení, entit a capability odznaků (`RGB`, `Kelvin`, `Jas`) s **JSON exportem** jedním klikem.

### 3. Bezpečnost & spolehlivost na Raspberry Pi NAS
- `HA_TOKEN` zůstává výhradně v `.env` na serveru.
- Autentizace přes Node `crypto.scrypt` (`timingSafeEqual`) + podepsaný HS256 JWT (`HttpOnly` cookie pro web, `Bearer` token pro mobilní klienty).
- Přísný rate-limiting přihlášení (5 pokusů / 15 min, `TRUST_PROXY=true` pro Tailscale Funnel).
- Atomický zápis `floorplan.json` (`write` → `fsync` → `rename`) odolný proti výpadku napájení RPi.

---

## Architektura

```mermaid
flowchart LR
    subgraph Clients["Klienti"]
        WEB["GlassHome Dark-Orange Web UI (PC / Tablet / Mobil)\nReact 19 + Vite 6 + Tailwind v4"]
        MOB["Budoucí mobilní aplikace\n(React Native / Flutter)"]
    end

    subgraph NAS["Raspberry Pi NAS (CasaOS Docker)"]
        TF["LAN :3080 / Tailscale VPN\nnebo Tailscale Funnel (HTTPS)"]
        GW["Home Dashboard Gateway\nFastify 5 API v1 + WS v1\nAuth (scrypt + JWT) + Static Web"]
        DATA[("Persistent Volume\n/app/data/floorplan.json")]
        HA["Home Assistant\nWebSocket + Registry API"]
    end

    WEB -- "HttpOnly Cookie / WSS" --> TF
    MOB -- "Bearer JWT / WSS" --> TF
    TF --> GW
    GW <--> DATA
    GW <-- "HA_TOKEN jen v .env" --> HA
```

---

## Struktura projektu

```text
custom-ha-dash/
├── shared/                 # Sdílené TypeScript typy a kontrakty (@home-dashboard/shared)
│   └── src/                # ha.ts, floorplan.ts, protocol.ts
├── server/                 # Fastify 5 backend + HA WebSocket Bridge (@home-dashboard/server)
│   └── src/
│       ├── auth/           # scrypt + JWT crypto, middleware, login/me/logout routes
│       ├── ha/             # LiveHaBridge (WS), MockHaBridge (Demo), discovery, routes
│       ├── storage/        # Atomický ConfigStore pro floorplan.json
│       └── scripts/        # CLI generátor hashe hesla (hash-password.ts)
├── web/                    # React 19 + Vite 6 + Tailwind CSS v4 (@home-dashboard/web)
│   ├── public/             # 3D rendery (floorplan-day.webp, floorplan-night.webp) + bulb-orange.jpg
│   └── src/
│       ├── styles/         # GlassHome Dark-Orange Bento tokeny (index.css)
│       ├── api/            # REST klient + real-time useHomeSocket hook (WS-first transport)
│       ├── store/          # DashboardProvider (optimistické aktualizace + živý stav)
│       └── components/     # auth/, bento/, layout/, floorplan/, widgets/
├── docs/screenshots/       # Aktuální screenshoty GlassHome Dark-Orange rozhraní
├── scripts/                # Verifikační skript pro 3D floorplan assety
├── Dockerfile              # Optimalizovaný multi-stage node:22-alpine (ARM64 & AMD64)
├── docker-compose.yml      # Připraveno pro CasaOS / Raspberry Pi NAS
└── .env.example            # Šablona konfigurace
```

---

## Lokální vývoj (včetně Demo režimu)

Projekt obsahuje realistický **Demo režim** (6 místností, 44 entit, RGB/Kelvin světla, scény, spotřeba se sparkline a simulace živých wattmetrů), takže si celý dashboard vyzkoušíš i bez Home Assistanta.

```bash
# 1. Instalace závislostí (npm workspaces)
npm install

# 2. Konfigurace (výchozí DEMO_MODE=true, demo PIN: 1234 nebo demo1234)
cp .env.example .env

# 3. Spuštění vývojových serverů (Fastify :3080 + Vite :5173)
npm run dev
```

| Příkaz | Popis |
| --- | --- |
| `npm run dev` | Paralelní vývojový běh `server` + `web` |
| `npm run build` | Produkční kompilace `shared` → `web` → `server` |
| `npm run typecheck` | Přísná TypeScript kontrola všech 3 workspaces |
| `npm test` | Jednotkové a integrační testy backendu (`node:test`) |
| `npm run hash-password` | Vygeneruje `AUTH_HASH=scrypt$...` pro `.env` |

---

## Nasazení na Raspberry Pi NAS (CasaOS + Docker)

### 1. Vygeneruj Long-Lived Access Token v Home Assistantu
V Home Assistantu otevři **Profil → Zabezpečení** (`/profile/security`) → **Dlouhodobé přístupové tokeny** → **Vytvořit token**.

### 2. Připrav `.env`
```bash
cp .env.example .env
openssl rand -hex 32
npm run hash-password -- "TvojeSilneHeslo"
```
Doplň do `.env` (hodnoty obsahující `$` obal do jednoduchých uvozovek `'...'`):
```env
HA_URL=http://10.0.1.96:8123
HA_TOKEN='tvoje-ha-token'
DEMO_MODE=false
JWT_SECRET='vygenerovany-64-znakovy-hex'
AUTH_HASH='scrypt$16384$8$1$...'
HOST_DATA_DIR=/DATA/AppData/home-dashboard/data
```

### 3. Spusť kontejner
```bash
docker compose up -d --build
```
Dashboard běží na `http://<IP-NAS>:3080` a healthcheck ověříš na `http://<IP-NAS>:3080/api/v1/health`.

### 4. Volitelně: Tailscale Funnel (veřejné HTTPS)
```bash
tailscale funnel --bg --https=8443 3080
```

---

## API v1 & WebSocket v1 (připraveno pro mobilní aplikaci)

| Endpoint | Metoda | Auth | Popis |
| --- | --- | --- | --- |
| `/api/v1/health` | `GET` | Veřejný | Healthcheck (`{ status, haConnected, demoMode }`) |
| `/api/v1/auth/login` | `POST` | Veřejný | `{ password, returnToken?: boolean }` → nastaví `HttpOnly` cookie, volitelně vrátí Bearer JWT |
| `/api/v1/auth/me` | `GET` | Volitelný | Stav přihlášení a režimu serveru |
| `/api/v1/auth/logout` | `POST` | Volitelný | Odhlášení (vymazání cookie) |
| `/api/v1/ha/bootstrap` | `GET` | JWT / Cookie | Kompletní snapshot: `status`, `areas`, `devices`, `entities`, `config` |
| `/api/v1/ha/state` | `GET` | JWT / Cookie | Aktuální seznam entit a stav spojení s HA |
| `/api/v1/ha/discovery` | `GET` | JWT / Cookie | Strukturovaný přehled oblastí, domén a schopností entit |
| `/api/v1/ha/service` | `POST` | JWT / Cookie | Volání HA služby `{ domain, service, serviceData?, target? }` |
| `/api/v1/config` | `PUT` | JWT / Cookie | Validace a atomické uložení `floorplan.json` + WS broadcast |
| `/ws/v1` | `WS` | Cookie / Bearer / `?token=` | Real-time kanál (`snapshot`, `entity_updated`, `entities_removed`, `ha_status`, `config_updated`, `call_service`, `save_config`, `ping`/`pong`) |
