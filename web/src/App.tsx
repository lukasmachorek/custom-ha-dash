import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Heart,
  Info,
  Loader2,
  LogOut,
  MapPin,
  Maximize2,
  Moon,
  Pencil,
  Radio,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import clsx from 'clsx';
import type { FloorplanThemeMode } from '@home-dashboard/shared';
import { useDashboard } from './store/useDashboard';
import { api } from './api/client';
import { LoginScreen } from './components/auth/LoginScreen';
import { TopBar } from './components/layout/TopBar';
import { BottomDock, type DashboardTab } from './components/layout/BottomDock';
import { CommandPaletteModal } from './components/layout/CommandPaletteModal';
import { AmbientKioskOverlay } from './components/layout/AmbientKioskOverlay';
import { FloorplanCanvas } from './components/floorplan/FloorplanCanvas';
import { FloorplanEditor } from './components/floorplan/FloorplanEditor';
import { HeroFloorplanCard } from './components/bento/HeroFloorplanCard';
import { MediaOrPrinterTile } from './components/bento/MediaOrPrinterTile';
import { ActivityFeedTile } from './components/bento/ActivityFeedTile';
import { ClimateDialTile } from './components/bento/ClimateDialTile';
import { AllLightsBulbTile } from './components/bento/AllLightsBulbTile';
import { QuickScenesWidget } from './components/widgets/QuickScenesWidget';
import { EnergyOverviewWidget } from './components/widgets/EnergyOverviewWidget';
import { RoomsWidget } from './components/widgets/RoomsWidget';
import { ClimateWeatherWidget } from './components/widgets/ClimateWeatherWidget';
import { MediaDevicesWidget } from './components/widgets/MediaDevicesWidget';
import { DiscoveryModal } from './components/widgets/DiscoveryModal';
import { ClimateAirModal } from './components/modals/ClimateAirModal';
import { LightsFullModal } from './components/modals/LightsFullModal';
import { KlipperFullModal } from './components/modals/KlipperFullModal';

const THEME_OPTIONS: Array<{ mode: FloorplanThemeMode; label: string; icon: typeof Sun }> = [
  { mode: 'auto', label: 'Auto', icon: Sparkles },
  { mode: 'day', label: 'Den', icon: Sun },
  { mode: 'night', label: 'Noc', icon: Moon },
];

export default function App() {
  const {
    authState,
    demoMode,
    wsConnected,
    status,
    areas,
    devices,
    entityList,
    config,
    editMode,
    toast,
    setThemeMode,
    enterEditMode,
    cancelEditMode,
    showToast,
    setDiscoveryOpen,
    logout,
  } = useDashboard();

  const [activeTab, setActiveTab] = useState<DashboardTab>('home');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [kioskMode, setKioskMode] = useState(false);
  const [expandedModal, setExpandedModal] = useState<'climate' | 'lights' | 'klipper' | null>(null);
  const [klipperUrlInput, setKlipperUrlInput] = useState('');

  useEffect(() => {
    setKlipperUrlInput(config.klipperUrl ?? '');
  }, [config.klipperUrl]);

  const handleSaveKlipperUrl = async () => {
    const trimmed = klipperUrlInput.trim();
    try {
      await api.saveConfig({
        ...config,
        klipperUrl: trimmed || undefined,
        updatedAt: new Date().toISOString(),
      });
      showToast('Klipper URL byla úspěšně uložena', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Chyba při ukládání Klipper URL';
      showToast(msg, 'error');
    }
  };

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    if (authState !== 'authenticated') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authState]);

  // Automatically leave Kiosk mode if user enters Edit Mode
  useEffect(() => {
    if (editMode && kioskMode) {
      setKioskMode(false);
    }
  }, [editMode, kioskMode]);

  if (authState === 'loading') {
    return (
      <div className="min-h-screen w-full bg-[#0b0b0d] flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="orange-orb-active flex h-16 w-16 items-center justify-center rounded-full animate-pulse">
            <Heart className="h-7 w-7 text-[#ff8a47]" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-zinc-100">Domov</h2>
            <p className="text-sm text-zinc-400 flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#ff6b1a]" />
              <span>Připojování k Home Dashboardu…</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return <LoginScreen />;
  }

  const toastBanner = toast ? (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className={clsx(
        'fixed top-5 right-5 z-50 animate-toast-in glass-popover rounded-2xl px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-medium max-w-[92vw] sm:max-w-md',
        toast.type === 'success' && 'border-emerald-400/35 text-emerald-100',
        toast.type === 'error' && 'border-rose-400/40 text-rose-100',
        toast.type === 'info' && 'border-[#ff6b1a]/35 text-zinc-100',
      )}
    >
      {toast.type === 'success' && (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
      )}
      {toast.type === 'error' && <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />}
      {toast.type === 'info' && <Info className="h-4 w-4 shrink-0 text-[#ff8a47]" />}
      <span className="leading-snug">{toast.message}</span>
    </div>
  ) : null;

  if (kioskMode) {
    return (
      <div className="relative h-screen w-screen overflow-hidden bg-[#0b0b0d]">
        <FloorplanCanvas kioskMode />
        <AmbientKioskOverlay active={kioskMode} onExit={() => setKioskMode(false)} />
        <CommandPaletteModal
          open={commandPaletteOpen}
          onClose={() => setCommandPaletteOpen(false)}
          onEnterKiosk={() => setKioskMode(true)}
        />
        <DiscoveryModal />
        {toastBanner}
      </div>
    );
  }

  const isHomeBentoDesktop = !editMode && activeTab === 'home';
  const isMapView = !editMode && activeTab === 'map';

  return (
    <div
      className={clsx(
        'min-h-screen w-full bg-[#0b0b0d] text-zinc-100 px-3 pt-3 sm:px-5 sm:pt-4',
        isHomeBentoDesktop || isMapView || editMode
          ? 'lg:h-screen lg:flex lg:flex-col lg:overflow-hidden pb-24 lg:pb-0'
          : 'pb-28',
      )}
    >
      {/* Top Floating GlassHome Header Pill */}
      <div className="mx-auto w-full max-w-[1600px] shrink-0">
        <TopBar
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onEnterKiosk={() => setKioskMode(true)}
          onLightsBadgeClick={() => setActiveTab('rooms')}
          onGoHome={() => {
            setActiveTab('home');
            setExpandedModal(null);
            if (editMode) cancelEditMode();
            if (kioskMode) setKioskMode(false);
          }}
        />
      </div>

      {/* Main Content Stage */}
      <main
        className={clsx(
          'mx-auto w-full max-w-[1600px] mt-3.5 sm:mt-4',
          (isHomeBentoDesktop || isMapView || editMode) && 'lg:flex-1 lg:min-h-0',
        )}
      >
        {/* EDIT MODE: 3D Map + Pin Editor Side-by-Side */}
        {editMode ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-full lg:pb-4">
            <div className="glass-card relative overflow-hidden rounded-[28px] lg:col-span-8 min-h-[460px] lg:min-h-0 lg:h-full">
              <FloorplanCanvas />
            </div>
            <div className="lg:col-span-4 lg:h-full lg:overflow-y-auto glass-scroll">
              <FloorplanEditor />
            </div>
          </div>
        ) : activeTab === 'home' ? (
          /* HOME TAB: Signature GlassHome Dark-Orange Asymmetric Bento Grid */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-full lg:pb-[88px]">
            {/* Left 50%: Tall Hero 3D Apartment Card */}
            <div className="lg:col-span-6 lg:h-full lg:min-h-0">
              <HeroFloorplanCard onOpenFullMap={() => setActiveTab('map')} />
            </div>

            {/* Right 50%: 3 Smart Bento Tiles */}
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-rows-2 gap-4 lg:h-full lg:min-h-0">
              <div className="sm:col-span-2 min-h-0 flex flex-col [&>*]:flex-1">
                <ClimateDialTile onExpand={() => setExpandedModal('climate')} />
              </div>
              <MediaOrPrinterTile onExpand={() => setExpandedModal('klipper')} />
              <AllLightsBulbTile
                onOpenRooms={() => setActiveTab('rooms')}
                onOpenCommandPalette={() => setCommandPaletteOpen(true)}
                onExpand={() => setExpandedModal('lights')}
              />
            </div>
          </div>
        ) : activeTab === 'activity' ? (
          /* ACTIVITY FEED TAB */
          <div className="lg:h-full lg:pb-[88px]">
            <ActivityFeedTile fullPage />
          </div>
        ) : activeTab === 'rooms' ? (
          /* ROOMS & SCENES TAB */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 space-y-4">
              <QuickScenesWidget />
            </div>
            <div className="lg:col-span-7 space-y-4">
              <RoomsWidget />
            </div>
          </div>
        ) : activeTab === 'energy' ? (
          /* ENERGY & TELEMETRY TAB */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 space-y-4">
              <EnergyOverviewWidget />
            </div>
            <div className="lg:col-span-5 space-y-4">
              <ClimateWeatherWidget />
              <MediaDevicesWidget />
            </div>
          </div>
        ) : activeTab === 'map' ? (
          /* FULL 3D FLOORPLAN TAB */
          <div className="relative lg:h-full lg:pb-[88px]">
            <div className="glass-card relative h-[calc(100vh-190px)] min-h-[480px] lg:h-full overflow-hidden rounded-[28px]">
              <FloorplanCanvas />
              <button
                type="button"
                id="btn-kiosk-mode"
                onClick={() => setKioskMode(true)}
                className="glass-panel absolute top-4 right-4 z-20 inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:border-[#ff6b1a]/45 hover:text-white cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[#ff8a47]" />
                <span>Nástěnný Kiosk</span>
              </button>
            </div>
          </div>
        ) : (
          /* SETTINGS & DISCOVERY HUB TAB */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Quick Controls & Theme */}
            <section className="glass-card rounded-[28px] p-5 sm:p-6 lg:col-span-7 space-y-5">
              <div>
                <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                  Vzhled & Ovládání
                </span>
                <h2 className="mt-0.5 text-xl font-bold tracking-tight text-zinc-50">
                  Nastavení dashboardu
                </h2>
              </div>

              {/* Theme Mode Segmented Selector */}
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-zinc-100">3D scéna půdorysu</div>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Automaticky podle slunce (sun.sun) nebo pevný denní/noční render.
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/40 p-1">
                    {THEME_OPTIONS.map(({ mode, label, icon: Icon }) => {
                      const active = config.themeMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          id={`settings-theme-${mode}`}
                          onClick={() => void setThemeMode(mode)}
                          className={clsx(
                            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                            active
                              ? 'orange-orb-active'
                              : 'text-zinc-400 hover:text-zinc-100',
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Klipper URL Setting */}
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 space-y-3">
                <div>
                  <div className="text-sm font-semibold text-zinc-100">IP / URL adresa Klipperu</div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Moonraker API pro 3D tiskárnu (např. http://192.168.1.50:7125)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={klipperUrlInput}
                    onChange={(e) => setKlipperUrlInput(e.target.value)}
                    placeholder="http://192.168.1.150:7125"
                    className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-[#ff6b1a]/50 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveKlipperUrl()}
                    className="rounded-xl px-4 py-2 text-xs font-semibold orange-orb-active cursor-pointer shrink-0"
                  >
                    Uložit
                  </button>
                </div>
              </div>

              {/* Action Tiles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  id="btn-discovery-settings"
                  onClick={() => setDiscoveryOpen(true)}
                  className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4 text-left transition-all hover:border-[#ff6b1a]/45 hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ff6b1a]/15 text-[#ff8a47]">
                    <Cpu className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-100">HA Discovery</div>
                    <div className="text-xs text-zinc-400 truncate">
                      Procházet a exportovat entity z HA
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => enterEditMode()}
                  className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4 text-left transition-all hover:border-[#ff6b1a]/45 hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ff6b1a]/15 text-[#ff8a47]">
                    <Pencil className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-100">Upravit 3D mapu</div>
                    <div className="text-xs text-zinc-400 truncate">
                      Přidat nebo přesunout piny ({config.pins.length})
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCommandPaletteOpen(true)}
                  className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4 text-left transition-all hover:border-[#ff6b1a]/45 hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-zinc-200">
                    <Search className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-100">Příkazová paleta</div>
                    <div className="text-xs text-zinc-400 truncate">
                      Rychlé hledání a akce (Ctrl+K)
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setKioskMode(true)}
                  className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4 text-left transition-all hover:border-[#ff6b1a]/45 hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-zinc-200">
                    <Maximize2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-100">Nástěnný Kiosk</div>
                    <div className="text-xs text-zinc-400 truncate">
                      Celá obrazovka pro tablet na zeď
                    </div>
                  </div>
                </button>
              </div>
            </section>

            {/* System & Connection Telemetry */}
            <section className="glass-card rounded-[28px] p-5 sm:p-6 lg:col-span-5 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
                    Systém & Home Assistant
                  </span>
                  <h2 className="mt-0.5 text-xl font-bold tracking-tight text-zinc-50">
                    Stav připojení
                  </h2>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-zinc-400">
                      <Radio className="h-3.5 w-3.5 text-[#ff8a47]" />
                      Režim připojení
                    </span>
                    <span className="font-semibold text-zinc-100">
                      {demoMode ? 'Demo režim' : wsConnected ? 'Živý WebSocket' : 'Obnovuje se…'}
                    </span>
                  </div>

                  {status?.haUrl && (
                    <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5">
                      <span className="text-zinc-400">HA server</span>
                      <span className="telemetry-num text-zinc-200 truncate max-w-[60%]">
                        {status.haUrl}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 text-center">
                      <div className="telemetry-num text-lg font-bold text-zinc-100">
                        {entityList.length}
                      </div>
                      <div className="text-[11px] text-zinc-500">Entit</div>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 text-center">
                      <div className="telemetry-num text-lg font-bold text-zinc-100">
                        {devices.length}
                      </div>
                      <div className="text-[11px] text-zinc-500">Zařízení</div>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3 text-center">
                      <div className="telemetry-num text-lg font-bold text-[#ff8a47]">
                        {areas.length}
                      </div>
                      <div className="text-[11px] text-zinc-500">Místností</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-zinc-400">
                      <MapPin className="h-3.5 w-3.5 text-[#ff8a47]" />
                      Piny na 3D mapě
                    </span>
                    <span className="telemetry-num font-semibold text-zinc-100">
                      {config.pins.length}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                id="btn-logout"
                onClick={() => void logout()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/12 px-4 py-3 text-sm font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Odhlásit se z dashboardu</span>
              </button>
            </section>
          </div>
        )}
      </main>

      {/* Centered Floating GlassHome Bottom Dock (hidden during map pin editing) */}
      {!editMode && <BottomDock activeTab={activeTab} onSelectTab={setActiveTab} />}

      {/* Global Modals & Toasts */}
      <ClimateAirModal open={expandedModal === 'climate'} onClose={() => setExpandedModal(null)} />
      <LightsFullModal open={expandedModal === 'lights'} onClose={() => setExpandedModal(null)} />
      <KlipperFullModal open={expandedModal === 'klipper'} onClose={() => setExpandedModal(null)} />
      <DiscoveryModal />
      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onEnterKiosk={() => setKioskMode(true)}
      />
      {toastBanner}
    </div>
  );
}

