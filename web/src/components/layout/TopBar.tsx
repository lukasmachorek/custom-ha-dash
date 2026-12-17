import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Home,
  Lightbulb,
  LogOut,
  Maximize2,
  Moon,
  Pencil,
  Radar,
  Search,
  Settings,
  Sun,
  SunMoon,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import type { FloorplanThemeMode } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

export interface TopBarProps {
  onOpenCommandPalette?: () => void;
  onEnterKiosk?: () => void;
}

function WeatherMiniIcon({ condition }: { condition: string }) {
  const c = condition.toLowerCase();
  if (c.includes('lightning') || c.includes('thunder')) {
    return <CloudLightning className="h-3.5 w-3.5 text-amber-300" />;
  }
  if (c.includes('rain') || c.includes('pouring')) {
    return <CloudRain className="h-3.5 w-3.5 text-sky-300" />;
  }
  if (c.includes('snow') || c.includes('hail')) {
    return <CloudSnow className="h-3.5 w-3.5 text-sky-200" />;
  }
  if (c.includes('fog')) {
    return <CloudFog className="h-3.5 w-3.5 text-slate-300" />;
  }
  if (c.includes('partly') || c.includes('few')) {
    return <CloudSun className="h-3.5 w-3.5 text-amber-300" />;
  }
  if (c.includes('sunny') || c.includes('clear')) {
    return <Sun className="h-3.5 w-3.5 text-amber-300" />;
  }
  return <Cloud className="h-3.5 w-3.5 text-slate-300" />;
}

const THEME_OPTIONS: Array<{
  mode: FloorplanThemeMode;
  label: string;
  id: string;
  ariaLabel: string;
}> = [
  { mode: 'auto', label: 'Auto', id: 'theme-mode-auto', ariaLabel: 'Automatický režim podle slunce' },
  { mode: 'day', label: 'Den', id: 'theme-mode-day', ariaLabel: 'Denní režim mapy' },
  { mode: 'night', label: 'Noc', id: 'theme-mode-night', ariaLabel: 'Noční režim mapy' },
];

export function TopBar({ onOpenCommandPalette, onEnterKiosk }: TopBarProps = {}) {
  const {
    demoMode,
    wsConnected,
    status,
    entityList,
    config,
    draftConfig,
    editMode,
    resolvedTheme,
    setThemeMode,
    enterEditMode,
    cancelEditMode,
    setDiscoveryOpen,
    logout,
  } = useDashboard();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [settingsOpen]);

  const activeThemeMode = (editMode && draftConfig ? draftConfig : config).themeMode;

  const activeLightsCount = useMemo(() => {
    let count = 0;
    for (const entity of entityList) {
      if (entity.domain === 'light' && entity.state === 'on') {
        count += 1;
      }
    }
    return count;
  }, [entityList]);

  const weatherEntity = useMemo(
    () => entityList.find((entity) => entity.domain === 'weather') ?? null,
    [entityList],
  );

  const isDemo = Boolean(status?.demoMode ?? demoMode);
  const isLiveConnected = Boolean(status?.connected) && wsConnected;
  const isReconnecting = Boolean(status?.connected) && !wsConnected;

  const weatherTemp =
    typeof weatherEntity?.attributes.temperature === 'number'
      ? Math.round(weatherEntity.attributes.temperature * 10) / 10
      : null;

  return (
    <header className="glass-panel rounded-2xl px-3 py-2 sm:px-4 flex flex-wrap items-center justify-between gap-2">
      {/* Left: Brand + Subtle LIVE/DEMO indicator + Live Telemetry */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400/20 via-slate-900/90 to-sky-400/15 border border-white/15 shadow-inner">
            <Home className="h-4 w-4 text-amber-300" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-50">
                Domov
              </span>

              {/* Subtle pulsing LIVE / DEMO status pill */}
              <span
                id="ha-connection-status"
                title={
                  isDemo
                    ? 'Běží v demonstračním režimu bez ostrého HA tokenu'
                    : status?.haUrl
                      ? `Home Assistant: ${status.haUrl}`
                      : 'Stav spojení s Home Assistantem'
                }
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-full border px-2 py-[2px] font-mono text-[10px] font-semibold uppercase tracking-widest',
                  isDemo
                    ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
                    : isLiveConnected
                      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                      : isReconnecting
                        ? 'border-sky-400/30 bg-sky-400/10 text-sky-200'
                        : 'border-rose-400/35 bg-rose-500/15 text-rose-200',
                )}
              >
                <span className="relative flex h-1.5 w-1.5">
                  {(isLiveConnected || isDemo || isReconnecting) && (
                    <span
                      className={clsx(
                        'absolute inline-flex h-full w-full animate-ping rounded-full opacity-60',
                        isDemo
                          ? 'bg-amber-400'
                          : isLiveConnected
                            ? 'bg-emerald-400'
                            : 'bg-sky-400',
                      )}
                    />
                  )}
                  <span
                    className={clsx(
                      'relative inline-flex h-1.5 w-1.5 rounded-full',
                      isDemo
                        ? 'bg-amber-400'
                        : isLiveConnected
                          ? 'bg-emerald-400'
                          : isReconnecting
                            ? 'bg-sky-400'
                            : 'bg-rose-400',
                    )}
                  />
                </span>
                <span>
                  {isDemo
                    ? 'DEMO'
                    : isLiveConnected
                      ? 'LIVE'
                      : isReconnecting
                        ? 'SYNC'
                        : 'OFFLINE'}
                </span>
              </span>
            </div>
            <p className="hidden md:block text-[11px] text-slate-400/90">
              3D půdorys bytu • {resolvedTheme === 'day' ? 'Denní scéna' : 'Noční scéna'}
            </p>
          </div>
        </div>

        {/* Hairline separator */}
        <div className="hidden sm:block h-5 w-px bg-white/10" aria-hidden="true" />

        {/* Live Telemetry: Active Lights + Weather */}
        <div className="flex items-center gap-1.5">
          <div
            id="active-lights-badge"
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors',
              activeLightsCount > 0
                ? 'border-amber-400/25 bg-amber-400/10 text-amber-100'
                : 'border-white/8 bg-slate-950/45 text-slate-400',
            )}
          >
            <Lightbulb
              className={clsx(
                'h-3.5 w-3.5',
                activeLightsCount > 0 ? 'text-amber-300' : 'text-slate-500',
              )}
            />
            <span className="telemetry-num font-semibold">{activeLightsCount}</span>
            <span className="hidden sm:inline text-slate-300/85">rozsvíceno</span>
          </div>

          {weatherEntity && weatherTemp !== null && (
            <div
              id="topbar-weather-badge"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-white/8 bg-slate-950/45 px-2.5 py-1 text-xs font-medium text-slate-200"
            >
              <WeatherMiniIcon condition={weatherEntity.state} />
              <span className="telemetry-num font-semibold">{weatherTemp} °C</span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Primary Scene Controls + Separated Settings Dropdown */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {/* Segmented Day / Night / Auto Control */}
        <div
          role="group"
          aria-label="Režim osvětlení 3D mapy"
          className="inline-flex items-center rounded-xl border border-white/10 bg-slate-950/60 p-0.5 shadow-inner"
        >
          {THEME_OPTIONS.map(({ mode, label, id, ariaLabel }) => {
            const isActive = activeThemeMode === mode;
            const Icon = mode === 'auto' ? SunMoon : mode === 'day' ? Sun : Moon;
            return (
              <button
                key={mode}
                type="button"
                id={id}
                aria-label={ariaLabel}
                aria-pressed={isActive}
                onClick={() => void setThemeMode(mode)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1 text-xs font-semibold transition-all duration-150 cursor-pointer',
                  isActive
                    ? mode === 'day'
                      ? 'bg-amber-400/20 text-amber-100 shadow-sm ring-1 ring-amber-400/35'
                      : 'bg-white/12 text-slate-50 shadow-sm ring-1 ring-white/20'
                    : 'text-slate-400 hover:text-slate-200',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Quick Search / Command Palette */}
        {onOpenCommandPalette && (
          <button
            type="button"
            id="btn-command-palette"
            aria-label="Hledat a příkazy (Ctrl+K)"
            title="Hledat entity a rychlé příkazy (Ctrl+K)"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/50 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400/35 hover:bg-slate-800/70 hover:text-white transition-all cursor-pointer active:scale-95"
          >
            <Search className="h-3.5 w-3.5 text-sky-300" />
            <span className="hidden md:inline">Hledat</span>
            <kbd className="hidden xl:inline-flex items-center rounded border border-white/10 bg-slate-900/90 px-1.5 py-[1px] font-mono text-[10px] text-slate-400">
              ⌘K
            </kbd>
          </button>
        )}

        {/* Quick Kiosk Mode trigger */}
        {onEnterKiosk && (
          <button
            type="button"
            id="btn-kiosk-mode"
            aria-label="Spustit nástěnný Kiosk režim"
            title="Nástěnný Kiosk režim na celou obrazovku"
            onClick={onEnterKiosk}
            className="inline-flex h-8 w-8 sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/50 sm:px-2.5 text-xs font-semibold text-slate-300 hover:border-white/25 hover:bg-slate-800/70 hover:text-white transition-all cursor-pointer active:scale-95"
          >
            <Maximize2 className="h-3.5 w-3.5 text-slate-300" />
            <span className="hidden xl:inline">Kiosk</span>
          </button>
        )}

        {/* Direct Exit Edit Mode pill while editing */}
        {editMode && (
          <button
            type="button"
            id="btn-edit-mode"
            aria-label="Ukončit režim úprav mapy"
            onClick={cancelEditMode}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-100 shadow-sm hover:bg-sky-500/30 transition-all cursor-pointer active:scale-95"
          >
            <X className="h-3.5 w-3.5 text-sky-300" />
            <span className="hidden sm:inline">Ukončit úpravy</span>
          </button>
        )}

        {/* Visual divider separating primary controls from administration */}
        <div className="h-5 w-px bg-white/10" aria-hidden="true" />

        {/* Administration Settings Dropdown */}
        <div ref={settingsMenuRef} className="relative">
          <button
            type="button"
            id="btn-settings"
            aria-label="Nastavení a správa"
            aria-expanded={settingsOpen}
            aria-haspopup="menu"
            title="Nastavení (Upravit mapu, HA Discovery, Odhlášení)"
            onClick={() => setSettingsOpen((prev) => !prev)}
            className={clsx(
              'relative inline-flex h-8 w-8 items-center justify-center rounded-xl border transition-all cursor-pointer active:scale-95',
              settingsOpen
                ? 'border-white/25 bg-white/12 text-white'
                : 'border-white/10 bg-slate-950/45 text-slate-400 hover:border-white/20 hover:bg-slate-800/65 hover:text-slate-100',
            )}
          >
            <Settings
              className={clsx(
                'h-4 w-4 transition-transform duration-300',
                settingsOpen && 'rotate-45',
              )}
            />
            {editMode && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-sky-400 ring-2 ring-[#070b14]" />
            )}
          </button>

          {settingsOpen && (
            <div
              role="menu"
              aria-label="Menu nastavení"
              className="glass-popover animate-spatial-in absolute right-0 top-full mt-2 w-56 rounded-2xl p-1.5 z-50"
            >
              <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                Správa dashboardu
              </div>

              <button
                type="button"
                role="menuitem"
                id={!editMode ? 'btn-edit-mode' : 'btn-edit-mode-menu'}
                onClick={() => {
                  setSettingsOpen(false);
                  if (editMode) cancelEditMode();
                  else enterEditMode();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-200 transition-colors hover:bg-white/8 hover:text-white cursor-pointer"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400/12 text-amber-300">
                  <Pencil className="h-3.5 w-3.5" />
                </span>
                <span className="flex-1">
                  <span className="block font-semibold">
                    {editMode ? 'Ukončit úpravy mapy' : 'Upravit mapu'}
                  </span>
                  <span className="block text-[10px] text-slate-400">
                    Přesouvání pinů a záře
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                id="btn-discovery"
                onClick={() => {
                  setSettingsOpen(false);
                  setDiscoveryOpen(true);
                }}
                className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-200 transition-colors hover:bg-white/8 hover:text-white cursor-pointer"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-400/12 text-sky-300">
                  <Radar className="h-3.5 w-3.5" />
                </span>
                <span className="flex-1">
                  <span className="block font-semibold">HA Discovery</span>
                  <span className="block text-[10px] text-slate-400">
                    Inspektor entit a JSON export
                  </span>
                </span>
              </button>

              <div className="my-1.5 h-px bg-white/8" role="separator" />

              <button
                type="button"
                role="menuitem"
                id="btn-logout"
                onClick={() => {
                  setSettingsOpen(false);
                  void logout();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/12 hover:text-rose-200 cursor-pointer"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/12 text-rose-300">
                  <LogOut className="h-3.5 w-3.5" />
                </span>
                <span className="font-semibold">Odhlásit se</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
