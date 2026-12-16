# Plán implementace: Custom Home Assistant Dashboard (3D mapa bytu + NAS Gateway)

## Cíl projektu

Vytvořit moderní, rychlý a bezpečný vlastní dashboard pro tvůj Home Assistant (`http://10.0.1.96:8123/`), který poběží jako lehký Docker kontejner na tvém Raspberry Pi NAS (CasaOS).

Systém navrhujeme ze dvou čistě oddělených částí v jednom repozitáři (běžících spolu v jednom lehkém kontejneru na NASu):
1. **NAS API & WebSocket Gateway (`server/`)** – udržuje trvalé WebSocket spojení s Home Assistantem, automaticky objevuje místnosti a entity, chrání přístup vlastním přihlášením (bezpečné i pro veřejný **Tailscale Funnel**) a ukládá konfiguraci mapy/dashboardu na disk NASu. Díky verzovanému REST + WS API (`/api/v1`, `/ws/v1`) bude stejný backend připravený i pro tvoji budoucí nativní mobilní aplikaci (React Native / Flutter).
2. **Tmavý webový dashboard (`web/`)** – desktop/tablet rozhraní ve stylu tmavého moderního skla s **interaktivní 3D mapou tvého bytu** (automatické přepínání denního a nočního renderu + barevná světelná záře aktivních světel), ovládáním světel (jas, RGB, teplota bílé) a zásuvek přímo kliknutím do mapy, vestavěným editorem rozmístění zařízení a adaptivními widgety podle toho, co se reálně najde na tvém Home Assistantu.

---

## Architektura systému

```mermaid
flowchart LR
    subgraph Clients["Klienti"]
        WEB["Web Dashboard (PC / Tablet)\nReact + Vite + Tailwind"]
        MOB["Budoucí mobilní appka\n(React Native / Flutter)"]
    end

    subgraph NAS["Raspberry Pi NAS (CasaOS Docker)"]
        TF["Tailscale Funnel (HTTPS)\nnebo LAN :3080"]
        GW["Home Dashboard Server\nFastify API v1 + WS v1\nAuth (PIN/Heslo + JWT)\nStatické soubory webu"]
        DATA[("Persistent Volume\n/app/data/floorplan.json")]
        HA["Home Assistant\nhttp://10.0.1.96:8123"]
    end

    WEB -- "Cookie / WSS" --> TF
    MOB -- "Bearer JWT / WSS" --> TF
    TF --> GW
    GW <--> DATA
    GW <-- "HA WebSocket + REST\n(HA_TOKEN jen v .env)" --> HA
```

---

## Důležité architektonické a bezpečnostní rozhodnutí (User Review Required)

> [!IMPORTANT]
> **Zabezpečení pro Tailscale Funnel:**
> Tailscale Funnel vystaví port dashboardu **veřejně do internetu** (na rozdíl od privátního Tailscale Serve/VPN). Proto:
> - **Home Assistant Long-Lived Access Token (`HA_TOKEN`) nikdy neopustí backend na NASu** (nikdy se nepošle do prohlížeče ani do mobilní appky).
> - Všechny endpointy (`/api/v1/*` i WebSocket `/ws/v1`) budou vyžadovat platné přihlášení (heslo/PIN hashované přes Node `crypto.scrypt`, podepsaný JWT, `HttpOnly + Secure` cookie pro web a `Bearer` token pro budoucí mobilní appku).
> - Login endpoint bude chráněn striktním **rate limitingem** (max. 5 neúspěšných pokusů za 15 minut na IP, se správným `trustProxy: true` pro Tailscale Funnel).

> [!TIP]
> **Úprava tvých 3D obrázků bytu (den & noc):**
> Oba nahrané 3D rendery bytu mají kolem zdí čistě bílé pozadí. Aby mapa na hlubokém tmavém pozadí dashboardu nepůsobila jako bílý obdélník, v rámci přípravy assetů **odstraníme vnější bílé pozadí** a uložíme oba obrázky jako pixelově zarovnané průhledné `.webp` soubory (`floorplan-day.webp`, `floorplan-night.webp`). Byt tak bude přirozeně „levitovat“ na tmavém plátně s jemným stínem a plynulým prolínáním mezi dnem a nocí.

> [!NOTE]
> **Automatické napojení podle tvého HA (Fáze 1 vs. Fáze 2):**
> Protože se chceme orientovat hlavně podle toho, co vše reálně běží na tvém Home Assistantu:
> - **Fáze 1 (teď):** Postavíme kompletní aplikaci s automatickým HA Discovery (načte všechny tvé *Areas*, *Devices* a *Entities* přímo z HA WebSocket registru) + **Demo módem** (realistická simulace tvého bytu – Obývák, Kuchyň, Batcave, Ložnice, Koupelna, Chodba), abychom mohli vše hned vizuálně otestovat ještě před připojením ostrého tokenu.
> - **Fáze 2 (po nasazení / zadání tokenu):** Přes vestavěný **HA Discovery Inspector** (nebo export z `/api/v1/ha/discovery`) uvidíme přesný seznam všech tvých entit (světla, zásuvky, senzory, média, PC/NAS, počasí, klima) a doladíme konkrétní widgety a výchozí scény na míru tvé domácnosti.

---

## Navrhovaná struktura projektu a změny

Projekt vytvoříme jako čistý TypeScript monorepo (npm workspaces) v aktuální složce workspace:

```text
Custom homassistant dashboard/
├── package.json                  # npm workspaces root (shared, server, web) + dev/build skripty
├── .gitignore                    # ignoruje .env, node_modules, dist, data/*.json (mimo example)
├── .env.example                  # šablona konfigurace pro NAS / CasaOS
├── Dockerfile                    # multi-stage ARM64 + AMD64 build (node:22-alpine)
├── docker-compose.yml            # hotový compose pro import do CasaOS
├── README.md                     # návod pro CasaOS, HA token, Tailscale Funnel + API dokumentace pro mobil
├── shared/                       # sdílené typy a kontrakty (využitelné i pro budoucí mobilní appku)
│   └── src/
│       ├── ha.ts                 # typy HA entit, oblastí, služeb a capabilities (RGB, kelvin, jas)
│       ├── floorplan.ts          # typy pinů, světelných zón, konfigurace dashboardu
│       └── protocol.ts           # typy REST API a WebSocket zpráv (/ws/v1)
├── server/                       # Fastify backend + HA WebSocket Bridge
│   └── src/
│       ├── index.ts              # start serveru, helmet, cors, rate-limit, statický serving web/dist
│       ├── config.ts             # validace .env přes zod (HA_URL, HA_TOKEN, JWT_SECRET, AUTH_HASH)
│       ├── auth/
│       │   ├── crypto.ts         # scrypt hash/verify (timingSafeEqual) + JWT sign/verify
│       │   ├── routes.ts         # POST /api/v1/auth/login, /logout, GET /me
│       │   └── middleware.ts     # guard pro REST i WebSocket (cookie + Bearer JWT)
│       ├── ha/
│       │   ├── bridge.ts         # persistentní HA WS klient (auto-reconnect, ping/pong, registry)
│       │   ├── mock-bridge.ts    # realistický Demo mód podle místností z tvého 3D půdorysu
│       │   ├── discovery.ts      # sumarizace nalezených oblastí, domén a schopností entit
│       │   └── routes.ts         # GET /api/v1/ha/state, /discovery, POST /api/v1/ha/service
│       ├── storage/
│       │   └── config-store.ts   # atomické ukládání /app/data/floorplan.json (safe při výpadku RPi)
│       └── scripts/
│           └── hash-password.ts  # CLI pomocník: npm run hash-password
└── web/                          # React 19 + TypeScript + Vite + Tailwind CSS v4
    ├── public/
    │   ├── floorplan-day.webp    # vyčištěný denní 3D render bytu (průhledné pozadí)
    │   └── floorplan-night.webp  # vyčištěný noční 3D render bytu (průhledné pozadí)
    └── src/
        ├── styles/index.css      # tmavé glassmorphism tokeny, typografie, glow efekty
        ├── api/
        │   ├── client.ts         # REST klient + auto-handling 401
        │   └── useHomeSocket.ts  # živý WebSocket hook + optimistické aktualizace + auto-reconnect
        ├── store/
        │   └── useDashboard.ts   # stav entit, oblastí, konfigurace mapy a editačního módu
        ├── components/
        │   ├── auth/
        │   │   └── LoginScreen.tsx        # čistá přihlašovací obrazovka (heslo / PIN)
        │   ├── layout/
        │   │   ├── TopBar.tsx             # stav HA spojení, počasí, aktivní světla, den/noc, Edit mód
        │   │   └── DashboardShell.tsx     # responzivní layout (Desktop: 3D mapa + boční panel)
        │   ├── floorplan/
        │   │   ├── FloorplanCanvas.tsx    # interaktivní 3D mapa (den/noc crossfade, zoom/pan, klik)
        │   │   ├── LightGlowLayer.tsx     # dynamické barevné radial-gradient záře aktivních světel
        │   │   ├── DevicePin.tsx          # pin na mapě (ikona, stav, barva, 1-klik toggle / detail)
        │   │   ├── DevicePopover.tsx      # ovládání světla (jas, RGB, teplota), zásuvky, klimatu, médií
        │   │   └── FloorplanEditor.tsx    # režim úprav: výběr z HA entit, drag&drop pinů, nastavení glow
        │   └── widgets/
        │       ├── QuickScenesWidget.tsx  # scény, skripty a hlavní vypínač (Vše zhasnout apod.)
        │       ├── RoomsWidget.tsx        # místnosti z HA s kartami světel, zásuvek a senzorů
        │       ├── ClimateWeatherWidget.tsx # počasí + teploty/vlhkost + termostaty
        │       ├── MediaDevicesWidget.tsx # TV, Spotify/reproduktory + stav PC/NAS senzorů
        │       └── DiscoveryModal.tsx     # přehled všeho, co se našlo na Home Assistantu
        └── App.tsx
```

---

### Klíčové technické detaily jednotlivých komponent

#### 1. Zpracování 3D renderů bytu (`scripts/process-floorplan.mjs`)
- Oba nahrané obrázky (`media_1797457086475_72a3e9cf.jpg` a `media_1797457086476_fb64425f.jpg`) převedeme pomocí lokálního skriptu (flood-fill z okrajů s jemným anti-aliasingem hran) na průhledné `floorplan-day.webp` a `floorplan-night.webp`.
- Zachováme naprosto shodný poměr stran a ořez obou obrázků, takže souřadnice pinů (`xPercent`, `yPercent` v rozsahu `0–100`) budou sedět s přesností na pixel jak v denním, tak v nočním režimu i na různých rozlišeních obrazovky.

#### 2. Backend Gateway (`server/`) – připravený pro web i budoucí mobilní appku
- **REST API v1 (`/api/v1`)**:
  - `GET /api/v1/health` – veřejný healthcheck pro Docker/CasaOS (vrací jen `{ status: "ok", haConnected: boolean }`, žádné citlivé údaje).
  - `POST /api/v1/auth/login` – ověří heslo/PIN proti `scrypt` hashi, nastaví `HttpOnly` cookie (pro web) a volitelně vrátí Bearer JWT (pro mobil).
  - `GET /api/v1/auth/me` & `POST /api/v1/auth/logout`
  - `GET /api/v1/ha/bootstrap` – jednorázový snapshot: všechny entity, oblasti (Areas), zařízení (Devices) a aktuální `floorplan.json` konfigurace.
  - `GET /api/v1/ha/discovery` – přehledný rozpis všeho, co se na HA našlo (roztříděno podle oblastí a domén).
  - `POST /api/v1/ha/service` – volání HA služby (`light.turn_on` s `brightness`/`rgb_color`/`color_temp_kelvin`, `light.toggle`, `switch.toggle`, `scene.turn_on`, `media_player.*`, `climate.*` atd.), validováno přes `zod`.
  - `PUT /api/v1/config` – uložení rozmístění pinů na 3D mapě, oblíbených scén a nastavení dashboardu (atomický zápis na disk).
- **WebSocket v1 (`/ws/v1`)**:
  - Autentizovaný real-time kanál. Jakmile v bytě přepneš vypínač na zdi nebo přes mobil, stav světla, jeho barva i glow efekt na 3D mapě se okamžitě aktualizují (latence v řádu desítek ms).
- **Živá podpora HA registrů**:
  - Přes HA WebSocket zavoláme `config/area_registry/list`, `config/device_registry/list` a `config/entity_registry/list`. Díky tomu automaticky poznáme, do které místnosti každé světlo, zásuvka nebo senzor patří, aniž bys to musel ručně definovat.

#### 3. Interaktivní 3D mapa a světelné efekty (`web/src/components/floorplan/`)
- **Přepínání Den / Noc**:
  - Režim `Auto` sleduje entitu `sun.sun` z Home Assistanta (`above_horizon` -> denní 3D render, `below_horizon` -> noční 3D render s plynulou CSS transition). Kdykoliv lze ručně přepnout v horní liště (`Auto` / `Den` / `Noc`).
- **Dynamický Light Glow efekt**:
  - Nad 3D mapou leží lehká vrstva `LightGlowLayer` (`pointer-events: none`, `mix-blend-mode: screen`), která pro každé zapnuté světlo umístěné na mapě vykreslí měkkou barevnou záři podle skutečné barvy (`rgb_color` nebo převod `color_temp_kelvin` na teplou/studenou bílou) a jasu (`brightness`). V nočním režimu mapa doslova „ožije“ reálným osvětlením bytu.
- **Ovládání na 1 klik vs. detailní nastavení**:
  - **Kliknutí na pin** u zásuvky/světla: okamžité zapnutí/vypnutí (optimistická odezva).
  - **Kliknutí na ikonu nastavení / pravý klik / delší podržení** (nebo přepínací režim detailu): otevře skleněný **Device Popover** přímo u pinu:
    - Pro světla: přepínač, plynulý slider jasu, výběr RGB barvy (kolo + rychlé předvolby barev) a slider teploty bílé (2700K–6500K) – zobrazí se jen ovládací prvky, které dané světlo dle HA `supported_color_modes` opravdu podporuje.
    - Pro zásuvky: přepínač + živý příkon ve Wattech (pokud má zásuvka spárovaný senzor spotřeby).
    - Pro senzory / klima / média: aktuální hodnota, ovládání hlasitosti / přehrávání nebo cílové teploty.
- **Vestavěný Editor mapy (Edit Mode)**:
  - Jedním kliknutím přepneš mapu do editačního režimu. V bočním panelu uvidíš vyhledávatelný seznam všech entit z tvého HA (seskupených po místnostech).
  - Kliknutím nebo přetažením umístíš entitu přesně na místo v bytě (např. světlo nad jídelním stolem, lampa v Batcave, zásuvka u PC, TV v obýváku), můžeš piny přesouvat drag & dropem, nastavit poloměr světelného glow efektu a jedním tlačítkem uložit do NASu.

#### 4. Adaptivní widgety (`web/src/components/widgets/`)
Widgety v pravém panelu se automaticky přizpůsobí nalezeným entitám z HA (prázdné sekce se inteligentně skryjí):
- **Rychlé scény & hlavní akce** (`scene.*`, `script.*` + master akce „Vypnout všechna světla“).
- **Místnosti** (automaticky podle HA Areas – u každé místnosti teplota/vlhkost ze senzorů, počet rozsvícených světel a rozbalitelné karty zařízení).
- **Počasí & Klima** (`weather.*`, `climate.*`, teplotní/vlhkostní `sensor.*`).
- **Média & Zařízení** (`media_player.*` pro TV/Spotify/reproduktory + stav PC/NAS ze senzorů, `binary_sensor.*` nebo `device_tracker.*`).

#### 5. Docker & CasaOS nasazení (`Dockerfile`, `docker-compose.yml`)
- Multi-stage `Dockerfile` na `node:22-alpine` (podpora `linux/arm64` pro Raspberry Pi i `linux/amd64` pro PC).
- Jediný kontejner na portu `3080` (RAM footprint cca 60–90 MB).
- Připravený `docker-compose.yml` pro přímý import do **CasaOS** (včetně volume mapování `/DATA/AppData/home-dashboard/data:/app/data` a `HA_URL=http://10.0.1.96:8123`).

---

## Plán ověření (Verification Plan)

### 1. Automatizované testy a build kontrola
- **Typecheck & Build celého monorepa:**
  - `npm run typecheck` (kontrola TypeScript typů napříč `shared`, `server`, `web`)
  - `npm run build` (produkční build serveru i Vite bundlu)
- **Jednotkové a integrační testy backendu (`server/`):**
  - `npm test --workspace=server` (Node built-in test runner / Vitest):
    - ověření `scrypt` hashování a JWT generování/verifikace,
    - ověření zamítnutí neautentizovaných požadavků (REST `401` i WebSocket `4401`),
    - ověření rate-limitingu na `/api/v1/auth/login`,
    - ověření validace `POST /api/v1/ha/service` a atomického zápisu `floorplan.json`.

### 2. Vizuální a funkční ověření v prohlížeči
- Spuštění aplikace lokálně v Demo módu (který simuluje tvé místnosti a zařízení na tvé reálné 3D mapě bytu) a ověření v prohlížeči na desktopovém i užším rozlišení:
  - Kontrola průhlednosti vyčištěných 3D obrázků (žádné bílé okraje na tmavém pozadí).
  - Přihlášení přes `LoginScreen`.
  - Plynulé přepínání Den / Noc renderu.
  - Zapnutí/vypnutí světla na 3D mapě -> viditelný barevný glow efekt + změna barvy RGB a jasu v popoveru.
  - Přidání a přetažení nového pinu v Editoru mapy -> uložení a reload stránky (ověření persistence v `floorplan.json`).
  - Kontrola zobrazení widgetů (Scény, Místnosti, Počasí/Klima, Média/Zařízení) a HA Discovery modalu.

### 3. Manuální ověření na tvém Raspberry Pi NAS (Fáze 2)
- Vygenerování Long-Lived Access Tokenu v Home Assistantu (`http://10.0.1.96:8123/profile/security`) a nastavení hesla/PINu v `.env`.
- Spuštění přes `docker compose up -d --build` (nebo import do CasaOS).
- Otevření HA Discovery modalu -> ověření načtení všech reálných místností a entit z `10.0.1.96:8123`.
- Rozmístění reálných světel a zásuvek na 3D mapu a test přes Tailscale Funnel z telefonu.

---

## Otevřené body před spuštěním implementace

1. **Rozlišení a vzhled:** Sedí ti navržené rozložení (velká interaktivní 3D mapa bytu vlevo/uprostřed + boční panel se scénami, místnostmi, počasím a médii vpravo)?
2. **Testování proti ostrému HA už při vývoji:** Chceš, abychom teď v 1. fázi rovnou postavili celý projekt s Demo módem (a čistým připojením na `http://10.0.1.96:8123`), a hned jak to poběží, mi pošleš výpis z Discovery (nebo si to rovnou napojíš na svém PC v lokální síti) pro doladění widgetů na tvé přesné entity?
