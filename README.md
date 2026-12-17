<div align="center">

# Domov • Custom Home Assistant 3D Dashboard & NAS Gateway

**Moderní, rychlý a bezpečný dashboard pro Home Assistant s interaktivní 3D mapou bytu, živou světelnou září a lehkou NAS API/WebSocket bránou.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B1120)](https://react.dev/)
[![Fastify 5](https://img.shields.io/badge/Fastify-5-0F172A?style=for-the-badge&logo=fastify&logoColor=white)](https://fastify.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=for-the-badge&logo=tailwindcss&logoColor=0B1120)](https://tailwindcss.com/)
[![Docker ARM64 & AMD64](https://img.shields.io/badge/Docker-ARM64%20%7C%20AMD64-2496ED?style=for-the-badge&logo=docker&logoColor=white)](https://www.docker.com/)

<br />

<img src="docs/screenshots/dashboard-night.png" alt="Noční 3D mapa bytu s barevnými Light Glow efekty a bočním panelem" width="100%" />

</div>

---

## Přehled

Projekt kombinuje **interaktivní 3D webový dashboard** a **zabezpečenou NAS bránu** v jediném lehkém Docker kontejneru (~70–90 MB RAM, připraveno pro Raspberry Pi / CasaOS).

- **Home Assistant Long-Lived Access Token (`HA_TOKEN`) nikdy neopustí backend** – prohlížeč ani mobilní aplikace komunikují pouze s vlastním verzovaným API (`/api/v1`, `/ws/v1`).
- **Real-time synchronizace přes WebSocket** – jakákoliv změna v bytě (vypínač na zdi, aplikace v mobilu, automatizace) se okamžitě promítne do 3D půdorysu, světelné záře i widgetů.
- **Plně responzivní** – desktop (`1440×900+`), tablet i mobil s proporcionálním škálováním pinů podle velikosti 3D mapy.

---

## Ukázky rozhraní

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/dashboard-day.png" alt="Denní 3D render bytu" />
      <br />
      <sub><strong>Denní 3D scéna</strong> – automatický crossfade podle <code>sun.sun</code> nebo ručního přepínače</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/device-popover-rgb.png" alt="Skleněný Device Popover pro světla" />
      <br />
      <sub><strong>Device Popover</strong> – plynulý jas, teplota bílé (K) i RGB barva s okamžitou září na mapě</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/kiosk-mode.png" alt="Nástěnný Kiosk režim" />
      <br />
      <sub><strong>Nástěnný Kiosk režim</strong> – celoobrazovková 3D mapa pro tablet s hodinami, počasím a scénami</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/edit-mode.png" alt="Vestavěný Editor 3D mapy" />
      <br />
      <sub><strong>Editor 3D mapy</strong> – drag &amp; drop pinů, ikony, poloměr záře a párování wattmetrů</sub>
    </td>
  </tr>
</table>

---

## Hlavní funkce

### Interaktivní 3D mapa bytu
- **Den / Noc / Auto** – plynulé prolínání průhledného denního a nočního 3D renderu (`floorplan-day.webp` & `floorplan-night.webp`) podle entity `sun.sun` z Home Assistanta nebo ručního přepínače.
- **Dynamický Light Glow** – vrstva `LightGlowLayer` (`mix-blend-mode: screen`) vykresluje měkkou barevnou záři podle skutečné `rgb_color` nebo převodu `color_temp_kelvin` a jasu každého zapnutého světla.
- **1-klik ovládání + detailní Popover** – levým klikem okamžitě přepneš světlo/zásuvku/čističku, pravým klikem (nebo dlouhým stiskem / ikonou nastavení) otevřeš detailní ovládání jasu, RGB, teploty bílé, termostatu nebo médií.
- **Zoom & Pan + responzivní piny** – přiblížení kolečkem či tlačítky (`0.85× – 2.2×`) a piny, které se na mobilu i desktopu škálují přesně podle rozměru 3D půdorysu.
- **Vestavěný Editor mapy** – vyhledávání ze všech entit z Home Assistanta, drag & drop přesouvání pinů, vlastní popisky, výběr ze 13 ikon, nastavení poloměru/intenzity záře a atomické uložení do `floorplan.json`.

### Adaptivní widgety & produktivita
- **Rychlé scény & Zhasnout vše** – přehled `scene.*` a `script.*` + hlavní vypínač všech rozsvícených světel.
- **Spotřeba energie & náklady** – živý součet wattmetrů (`W`) + odhad příkonu aktivních světel, indikátor zátěže, odhadovaná cena v `Kč/h` a `Kč/den` a žebříček top spotřebičů s rychlým vypínačem zásuvek.
- **Místnosti** – automaticky generované z HA *Areas* včetně teploty/vlhkosti a rychlého přepínání zařízení.
- **Počasí & Klima** – aktuální počasí, předpověď a ovládání termostatů (`climate.*`).
- **Média & Systém** – ovládání přehrávačů (`media_player.*`) + telemetrie PC/NAS/senzorů.
- **Příkazová paleta (`Ctrl+K`)** – bleskové vyhledávání bez diakritiky napříč všemi entitami a rychlými akcemi + akce *Najít na mapě*.
- **Nástěnný Kiosk režim** – celoobrazovkový režim pro tablet na zdi s digitálními hodinami, datem, počasím, vnitřním klimatem a spodním dokem scén.
- **HA Discovery Inspector** – kompletní strom nalezených oblastí, zařízení, entit a capability odznaků (`RGB`, `Kelvin`, `Jas`) s 1-klik **JSON exportem**.

### Bezpečnost (připraveno pro Tailscale Funnel)
- `HA_TOKEN` je výhradně v `.env` na backendu a nikdy se neposílá klientovi.
- Heslo / PIN se ověřuje přes Node `crypto.scrypt` + `timingSafeEqual`.
- Relace používají podepsaný HS256 JWT (`HttpOnly` + `SameSite=Lax` + auto `Secure` cookie pro web, `Authorization: Bearer` pro budoucí mobilní aplikaci).
- Login endpoint chrání přísný **rate-limiting** (max. 5 neúspěšných pokusů za 15 minut na IP s podporou `TRUST_PROXY=true`).
- Konfigurace `floorplan.json` se ukládá **atomicky** (`write` → `fsync` → `rename`), aby ji nepoškodil ani náhlý výpadek napájení Raspberry Pi.

---

## Architektura

```mermaid
flowchart LR
    subgraph Clients["Klienti"]
        WEB["Web Dashboard (PC / Tablet / Mobil)\nReact 19 + Vite + Tailwind v4"]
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
│       ├── api/            # REST klient + real-time useHomeSocket hook
│       ├── store/          # DashboardProvider (optimistické aktualizace + WS-first transport)
│       └── components/     # auth/, layout/, floorplan/, widgets/
├── scripts/                # Verifikační skript pro 3D floorplan assety
├── Dockerfile              # Multi-stage node:22-alpine (ARM64 & AMD64)
├── docker-compose.yml      # Připraveno pro CasaOS / Raspberry Pi NAS
└── .env.example            # Šablona konfigurace
```

---

## Lokální vývoj (včetně Demo režimu)

Projekt obsahuje plně interaktivní **Demo režim** (simulace 6 místností, 44 entit, RGB/Kelvin světel, scén a spotřeby), takže si vše spustíš i bez napojení na Home Assistant.

```bash
# 1. Instalace závislostí (npm workspaces)
npm install

# 2. Konfigurace (výchozí DEMO_MODE=true, demo PIN: 1234 nebo demo1234)
cp .env.example .env

# 3. Spuštění vývojových serverů (Fastify :3080 + Vite :5173)
npm run dev
```

### Užitečné příkazy

| Příkaz | Popis |
| --- | --- |
| `npm run dev` | Paralelní vývojový běh `server` + `web` |
| `npm run build` | Produkční kompilace `shared` → `web` → `server` |
| `npm run typecheck` | Přísná TypeScript kontrola všech 3 workspaces |
| `npm test` | Jednotkové a integrační testy backendu (`node:test`) |
| `npm run hash-password` | Vygeneruje `AUTH_HASH=scrypt$...` pro `.env` |

---

## Nasazení na Raspberry Pi NAS (CasaOS + Docker)

### 1. Vytvoř Long-Lived Access Token v Home Assistantu
1. V Home Assistantu otevři **Profil → Zabezpečení** (`/profile/security`).
2. V sekci **Dlouhodobé přístupové tokeny** klikni na **Vytvořit token** (např. `Home Dashboard NAS`).

### 2. Připrav `.env`
```bash
cp .env.example .env
```
Vygeneruj tajný klíč a hash hesla:
```bash
openssl rand -hex 32
npm run hash-password -- "TvojeSilneHeslo"
```
Doplň do `.env` (doporučeno obalit hodnoty obsahující `$` do jednoduchých uvozovek `'...'`):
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
Dashboard poběží na `http://<IP-NAS>:3080` a healthcheck ověříš na `http://<IP-NAS>:3080/api/v1/health`.

### 4. Volitelně: Tailscale Funnel (veřejné HTTPS)
```bash
# Samostatný port 8443 (nekoliduje s existujícím Funnel na 443)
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
