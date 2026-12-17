import { useMemo } from 'react';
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
    <header className="glass-panel rounded-2xl px-3.5 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2.5">
      {/* Left: Brand + Connection Pill + Quick Telemetry */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400/20 via-slate-900/90 to-sky-400/15 border border-slate-700/70">
            <Home className="h-4.5 w-4.5 text-amber-300" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-50">
                Domov
              </span>
              {/* Live Connection Status Pill */}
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
                  'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold tracking-tight',
                  isDemo
                    ? 'border-amber-400/30 bg-amber-400/12 text-amber-200'
                    : isLiveConnected
                      ? 'border-emerald-400/30 bg-emerald-400/12 text-emerald-200'
                      : isReconnecting
                        ? 'border-sky-400/30 bg-sky-400/12 text-sky-200'
                        : 'border-rose-400/35 bg-rose-500/15 text-rose-200',
                )}
              >
                <span
                  className={clsx(
                    'h-1.5 w-1.5 rounded-full',
                    isDemo
                      ? 'bg-amber-400'
                      : isLiveConnected
                        ? 'bg-emerald-400 animate-pulse'
                        : isReconnecting
                          ? 'bg-sky-400 animate-pulse'
                          : 'bg-rose-400',
                  )}
                />
                <span>
                  {isDemo
                    ? 'Demo režim'
                    : isLiveConnected
                      ? 'HA Live'
                      : isReconnecting
                        ? 'Připojuji…'
                        : 'Offline'}
                </span>
              </span>
            </div>
            <p className="hidden sm:block text-[11px] text-slate-400">
              3D půdorys bytu • {resolvedTheme === 'day' ? 'Denní scéna' : 'Noční scéna'}
            </p>
          </div>
        </div>

        {/* Subtle divider */}
        <div className="hidden md:block h-6 w-px bg-slate-800/90" />

        {/* Active Lights Counter Badge */}
        <div
          id="active-lights-badge"
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors',
            activeLightsCount > 0
              ? 'border-amber-400/25 bg-amber-400/10 text-amber-100'
              : 'border-slate-800/80 bg-slate-900/50 text-slate-400',
          )}
        >
          <Lightbulb
            className={clsx(
              'h-3.5 w-3.5',
              activeLightsCount > 0 ? 'text-amber-300' : 'text-slate-500',
            )}
          />
          <span className="font-mono tabular-nums font-semibold">{activeLightsCount}</span>
          <span className="hidden sm:inline text-slate-300/90">rozsvíceno</span>
        </div>

        {/* Weather Temperature Snippet */}
        {weatherEntity && weatherTemp !== null && (
          <div
            id="topbar-weather-badge"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-800/80 bg-slate-900/50 px-2.5 py-1.5 text-xs font-medium text-slate-200"
          >
            <WeatherMiniIcon condition={weatherEntity.state} />
            <span className="font-mono tabular-nums font-semibold">{weatherTemp} °C</span>
          </div>
        )}
      </div>

      {/* Right: Day/Night/Auto Switcher + Discovery + Edit Mode + Logout */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Segmented Day / Night / Auto Toggle */}
        <div
          role="group"
          aria-label="Režim osvětlení 3D mapy"
          className="inline-flex items-center rounded-xl border border-slate-800/90 bg-slate-950/65 p-0.5"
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
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                  isActive
                    ? mode === 'day'
                      ? 'bg-amber-400/20 text-amber-200 shadow-sm ring-1 ring-amber-400/30'
                      : 'bg-sky-400/18 text-sky-200 shadow-sm ring-1 ring-sky-400/30'
                    : 'text-slate-400 hover:text-slate-200',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Command Palette Button */}
        {onOpenCommandPalette && (
          <button
            type="button"
            id="btn-command-palette"
            aria-label="Hledat a příkazy (Ctrl+K)"
            title="Hledat entity a rychlé příkazy (Ctrl+K)"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-900/70 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400/40 hover:bg-slate-800/80 hover:text-sky-100 transition-all cursor-pointer"
          >
            <Search className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden lg:inline">Hledat</span>
            <kbd className="hidden xl:inline-flex items-center rounded border border-slate-700/80 bg-slate-950/80 px-1 py-0.5 font-mono text-[10px] text-slate-400">
              Ctrl+K
            </kbd>
          </button>
        )}

        {/* Kiosk Mode Button */}
        {onEnterKiosk && (
          <button
            type="button"
            id="btn-kiosk-mode"
            aria-label="Spustit nástěnný Kiosk režim"
            title="Nástěnný Kiosk režim na celou obrazovku"
            onClick={onEnterKiosk}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-900/70 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400/40 hover:bg-slate-800/80 hover:text-amber-100 transition-all cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden lg:inline">Kiosk</span>
          </button>
        )}

        {/* HA Discovery Button */}
        <button
          type="button"
          id="btn-discovery"
          aria-label="Otevřít HA Discovery"
          onClick={() => setDiscoveryOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-900/70 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400/40 hover:bg-slate-800/80 hover:text-sky-100 transition-all cursor-pointer"
        >
          <Radar className="h-3.5 w-3.5 text-sky-400" />
          <span className="hidden md:inline">HA Discovery</span>
        </button>

        {/* Edit Floorplan Mode Toggle */}
        <button
          type="button"
          id="btn-edit-mode"
          aria-label={editMode ? 'Ukončit režim úprav mapy' : 'Upravit 3D mapu'}
          title={editMode ? 'Ukončit úpravy' : 'Upravit mapu'}
          aria-pressed={editMode}
          onClick={() => (editMode ? cancelEditMode() : enterEditMode())}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
            editMode
              ? 'border-sky-400/55 bg-sky-400/20 text-sky-100 shadow-sm shadow-sky-500/15 hover:bg-sky-400/25'
              : 'border-slate-700/70 bg-slate-900/70 text-slate-200 hover:border-amber-400/40 hover:bg-slate-800/80 hover:text-amber-100',
          )}
        >
          {editMode ? (
            <>
              <X className="h-3.5 w-3.5 text-sky-300" />
              <span className="hidden sm:inline">Ukončit úpravy</span>
            </>
          ) : (
            <>
              <Pencil className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden sm:inline">Upravit mapu</span>
            </>
          )}
        </button>

        {/* Logout Button */}
        <button
          type="button"
          id="btn-logout"
          aria-label="Odhlásit se"
          title="Odhlásit se"
          onClick={() => void logout()}
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-800/90 bg-slate-900/60 text-slate-400 hover:border-rose-400/35 hover:bg-rose-500/12 hover:text-rose-200 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
