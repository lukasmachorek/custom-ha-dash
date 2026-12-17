<div align="center">

# Domov • Spatial Glass 3D Home Assistant Dashboard & NAS Gateway

**Futuristický Smart Home kokpit ve stylu *Spatial Glass / Cockpit HUD* s full-bleed interaktivní 3D mapou bytu, živou světelnou září, telemetrií spotřeby a lehkou NAS API/WebSocket bránou.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B1120)](https://react.dev/)
[![Fastify 5](https://img.shields.io/badge/Fastify-5-0F172A?style=for-the-badge&logo=fastify&logoColor=white)](https://fastify.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=0B1120)](https://tailwindcss.com/)
[![Docker ARM64 & AMD64](https://img.shields.io/badge/Docker-ARM64%20%7C%20AMD64-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

<br />

<img src="docs/screenshots/dashboard-night.png" alt="Spatial Glass 3D Home Assistant Dashboard – Noční HUD scéna" width="100%" />

</div>

---

## O projektu

**Domov** spojuje prémiový **Spatial Glass / Cockpit HUD** frontend (inspirovaný Apple VisionOS a moderními automotive kokpity) s bezpečnou **Fastify 5 API + WebSocket bránou** běžící v jediném lehkém Docker kontejneru (~70–90 MB RAM na Raspberry Pi / CasaOS).

- **Full-bleed 3D kokpit (`100vw × 100vh`)** – 3D půdorys bytu leží nad jemnou blueprint tečkovanou mřížkou s reaktivní ambientní září, zatímco všechny ovládací panely z kouřového skla se světelnou horní hranou (*Specular Rim*) levitují nad scénou.
- **Zero-leak bezpečnost pro Tailscale Funnel** – `HA_TOKEN` nikdy neopouští backend na NASu; klienti komunikují výhradně přes zabezpečené `/api/v1` a `/ws/v1` (připraveno i pro budoucí mobilní aplikaci).
- **Živá synchronizace v milisekundách** – změny z vypínačů na zdi, automatizací i mobilu se okamžitě promítají do 3D světelné záře, wattmetrů a sparkline grafu.

---

## Ukázky rozhraní

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/dashboard-day.png" alt="Denní 3D render bytu" />
      <br />
      <sub><strong>Denní 3D scéna</strong> – automatický crossfade podle <code>sun.sun</code> nebo ručního přepínače <code>Auto | Den | Noc</code></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/device-popover-rgb.png" alt="Neblokující ovládání světla" />
      <br />
      <sub><strong>Neblokující Spatial Popover</strong> – kapsulové slidery (<code>40 px</code>), přepínač <code>Bílá | Barvy</code> a živý náhled na 3D mapě</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/kiosk-mode.png" alt="Nástěnný Kiosk HUD režim" />
      <br />
      <sub><strong>Nástěnný Kiosk HUD</strong> – celoobrazovkový dotykový režim pro tablet s hodinami, počasím a rychlými scénami</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/edit-mode.png" alt="Vestavěný Editor 3D mapy" />
      <br />
      <sub><strong>Editor 3D mapy</strong> – drag &amp; drop pinů, výběr ikon, poloměr záře a párování wattmetrů</sub>
    </td>
  </tr>
</table>

---

## Klíčové funkce (Spatial Glass / Cockpit HUD)

### 1. Full-bleed 3D mapa bytu & HUD vrstva
- **Blueprint mřížka & reaktivní ambientní záře** – tečkované technické pozadí s radiální maskou do `#05080f`, architektonické zaměřovací L-závorky v rozích scény a jemná ambientní záře za bytem reagující na počet a barvu rozsvícených světel.
- **Den / Noc / Auto crossfade** – plynulé prolínání pixelově zarovnaných průhledných 3D renderů (`floorplan-day.webp` & `floorplan-night.webp`) podle `sun.sun` nebo ručního přepínače.
- **Dynamický Light Glow** – vrstva `LightGlowLayer` (`mix-blend-mode: screen`) vykresluje barevnou záři podle `rgb_color` nebo převodu `color_temp_kelvin` a jasu každého světla bez ořezu u zdí.
- **Prostorové piny & živá zátěž** – piny se proporcionálně škálují od mobilu (`24 px`) po desktop (`38 px`), zobrazují kontrastní pilulky hodnot (`%`, `W`) čitelné i za dne a u zatížených zásuvek (`≥ 35 W`) přidávají jemný pomalý *breathing* pulz.
- **Zoom, Pan & dotykový Kiosk** – přiblížení (`0.85× – 2.2×`), podpora `long-press` pro otevření detailu na dotykovém displeji a automatické skrytí myších nápověd v Kiosk režimu.

### 2. Neblokující Spatial ovládání zařízení
- **Živý náhled bez ztmavení scény** – `DevicePopover` se otevírá jako levitující skleněná karta vedle vybraného pinu bez tmavého overlaye, takže při tažení jasu či RGB rovnou sleduješ měnící se osvětlení bytu.
- **Kompaktní hlavička & režimy `Bílá | Barvy`** – vypínač je integrovaný přímo v hlavičce s barevnou září synchronizovanou se světlem; u RGB+CCT světel odděluje teplotu bílé a barvy čistý segmented přepínač.
- **Hmatové kapsulové slidery (`40 px`)** – styl Apple Home / VisionOS se svítící výplní a `tabular-nums` hodnotou přímo uvnitř lišty (včetně plynulého gradientu `2200 K – 6500 K` u teploty bílé).

### 3. Levitující horní lišta & pravý kokpit panel
- **Čistá hierarchie horní lišty** – pulzující indikátor `LIVE` / `DEMO`, živá telemetrie (`rozsvíceno`, venkovní teplota), `Auto | Den | Noc`, rychlé `Hledat (⌘K)`, `Kiosk` a oddělený dropdown **Nastavení** (`Upravit mapu`, `HA Discovery`, `Odhlásit se`).
- **Telemetrie spotřeby energie** – součet wattmetrů + odhad příkonu aktivních světel, **SVG liniová sparkline křivka** s glow gradientem, tenké `4 px` **laser-tip progress bary**, přesně zarovnané sloupce `Příkon` / `Podíl` a **ochrana citlivých zásuvek (`hold 1,2 s` s kruhovým SVG indikátorem)** proti nechtěnému vypnutí PC, stolů či 3D tiskárny.
- **Rychlé scény, Místnosti, Počasí & Klima, Média & Systém** – adaptivní widgety z kouřového skla, které se automaticky přizpůsobí nalezeným entitám z tvého Home Assistanta.
- **Příkazová paleta (`Ctrl+K` / `⌘K`)** – vyhledávání bez diakritiky přes všechny entity i rychlé akce včetně funkce *Najít na mapě*.
- **HA Discovery Inspector** – kompletní přehled oblastí, zařízení, entit a capability odznaků (`RGB`, `Kelvin`, `Jas`) s **JSON exportem** jedním klikem.

### 4. Bezpečnost & spolehlivost na Raspberry Pi NAS
- `HA_TOKEN` zůstává výhradně v `.env` na serveru.
- Autentizace přes Node `crypto.scrypt` (`timingSafeEqual`) + podepsaný HS256 JWT (`HttpOnly` cookie pro web, `Bearer` token pro mobilní klienty).
- Přísný rate-limiting přihlášení (5 pokusů / 15 min, `TRUST_PROXY=true` pro Tailscale Funnel).
- Atomický zápis `floorplan.json` (`write` → `fsync` → `rename`) odolný proti výpadku napájení RPi.

---

## Architektura

```mermaid
flowchart LR
    subgraph Clients["Klienti"]
        WEB["Spatial Glass Web HUD (PC / Tablet / Mobil)\nReact 19 + Vite 6 + Tailwind v4"]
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
│   ├── public/             # Průhledné 3D rendery bytu (floorplan-day.webp, floorplan-night.webp)
│   └── src/
│       ├── styles/         # Spatial Glass & Cockpit HUD tokeny (index.css)
│       ├── api/            # REST klient + real-time useHomeSocket hook (WS-first transport)
│       ├── store/          # DashboardProvider (optimistické aktualizace + živý stav)
│       └── components/     # auth/, layout/, floorplan/, widgets/
├── scripts/                # Verifikační skript pro 3D floorplan assety
├── Dockerfile              # Optimalizovaný multi-stage node:22-alpine (ARM64 & AMD64)
├── docker-compose.yml      # Připraveno pro CasaOS / Raspberry Pi NAS
└── .env.example            # Šablona konfigurace
```

---

## Lokální vývoj (včetně Demo režimu)

Projekt obsahuje realistický **Demo režim** (6 místností, 44 entit, RGB/Kelvin světla, scény, spotřeba se sparkline a simulace živých wattmetrů), takže si celý kokpit vyzkoušíš i bez Home Assistanta.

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
