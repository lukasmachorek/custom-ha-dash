import { useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Heart,
  Pencil,
  Sun,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { useDashboard } from '../../store/useDashboard';

export interface TopBarProps {
  onOpenCommandPalette?: () => void;
  onEnterKiosk?: () => void;
  onLightsBadgeClick?: () => void;
  onGoHome?: () => void;
}

const WEATHER_CZ: Record<string, string> = {
  sunny: 'Jasno',
  'clear-night': 'Jasno',
  partlycloudy: 'Polojasno',
  cloudy: 'Zataženo',
  rainy: 'Déšť',
  pouring: 'Silný déšť',
  snowy: 'Sněžení',
  'snowy-rainy': 'Déšť se sněhem',
  fog: 'Mlha',
  lightning: 'Bouřka',
  'lightning-rainy': 'Bouřka',
  windy: 'Větrno',
};

function WeatherMiniIcon({ condition }: { condition: string }) {
  const c = condition.toLowerCase();
  if (c.includes('lightning') || c.includes('thunder')) {
    return <CloudLightning className="h-3.5 w-3.5 text-[#ff8a47]" />;
  }
  if (c.includes('rain') || c.includes('pouring')) {
    return <CloudRain className="h-3.5 w-3.5 text-[#ff8a47]" />;
  }
  if (c.includes('snow') || c.includes('hail')) {
    return <CloudSnow className="h-3.5 w-3.5 text-zinc-200" />;
  }
  if (c.includes('fog')) {
    return <CloudFog className="h-3.5 w-3.5 text-zinc-400" />;
  }
  if (c.includes('partly') || c.includes('few')) {
    return <CloudSun className="h-3.5 w-3.5 text-[#ff8a47]" />;
  }
  if (c.includes('sunny') || c.includes('clear')) {
    return <Sun className="h-3.5 w-3.5 text-[#ff8a47]" />;
  }
  return <Cloud className="h-3.5 w-3.5 text-zinc-400" />;
}

function getCzechGreeting(hour: number): string {
  if (hour >= 5 && hour < 10) return 'DOBRÉ RÁNO';
  if (hour >= 10 && hour < 12) return 'DOBRÉ DOPOLEDNE';
  if (hour >= 12 && hour < 18) return 'DOBRÉ ODPOLEDNE';
  if (hour >= 18 && hour < 22) return 'DOBRÝ VEČER';
  return 'DOBROU NOC';
}

function formatCzechShortDate(date: Date): string {
  const dayNames = ['NE', 'PO', 'ÚT', 'ST', 'ČT', 'PÁ', 'SO'];
  const monthNames = [
    'LED',
    'ÚNO',
    'BŘE',
    'DUB',
    'KVĚ',
    'ČVN',
    'ČVC',
    'SRP',
    'ZÁŘ',
    'ŘÍJ',
    'LIS',
    'PRO',
  ];
  return `${dayNames[date.getDay()]}. ${date.getDate()}. ${monthNames[date.getMonth()]}.`;
}

export function TopBar({ onLightsBadgeClick, onGoHome }: TopBarProps = {}) {
  const {
    demoMode,
    wsConnected,
    status,
    entityList,
    editMode,
    enterEditMode,
    cancelEditMode,
  } = useDashboard();

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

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

  // Prefer dedicated outdoor temperature sensor if present on real HA, else weather temperature
  const outdoorTemp = useMemo(() => {
    const outdoorSensor = entityList.find(
      (e) =>
        e.domain === 'sensor' &&
        (e.entity_id.toLowerCase().includes('outdoor_temperature') ||
          e.entity_id.toLowerCase().includes('venkovni_teplota')),
    );
    if (outdoorSensor) {
      const parsed = Number.parseFloat(outdoorSensor.state);
      if (Number.isFinite(parsed)) return Math.round(parsed * 10) / 10;
    }
    if (typeof weatherEntity?.attributes.temperature === 'number') {
      return Math.round(weatherEntity.attributes.temperature * 10) / 10;
    }
    return null;
  }, [entityList, weatherEntity]);

  const isDemo = Boolean(status?.demoMode ?? demoMode);
  const isLiveConnected = Boolean(status?.connected) && wsConnected;
  const isReconnecting = Boolean(status?.connected) && !wsConnected;

  const greeting = getCzechGreeting(now.getHours());
  const dateShort = formatCzechShortDate(now);
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const weatherConditionLabel = weatherEntity
    ? WEATHER_CZ[weatherEntity.state.toLowerCase()] ?? weatherEntity.state
    : null;

  return (
    <header className="glass-panel rounded-[26px] px-4 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-3">
      {/* Left: Warm Orange Heart-Home Brand + subtle LIVE/DEMO dot */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          id="btn-go-home"
          onClick={onGoHome}
          title="Přejít na hlavní stránku Domov"
          className="flex items-center gap-2.5 rounded-full pr-2 py-0.5 text-left transition-all hover:opacity-90 active:scale-95 cursor-pointer"
        >
          <Heart className="h-6 w-6 shrink-0 text-[#ff6b1a] drop-shadow-[0_0_12px_rgba(255,107,26,0.45)]" strokeWidth={2.1} />
          <span className="text-lg sm:text-xl font-bold tracking-tight text-zinc-50">
            Domov
          </span>
        </button>

        <span
          id="ha-connection-status"
          title={
            isDemo
              ? 'Demo režim'
              : status?.haUrl
                ? `Home Assistant: ${status.haUrl}`
                : 'Stav spojení'
          }
          className={clsx(
            'hidden xs:inline-flex sm:inline-flex items-center gap-1.5 rounded-full border px-2 py-[2px] font-mono text-[10px] font-semibold uppercase tracking-widest',
            isDemo
              ? 'border-amber-400/25 bg-amber-500/10 text-amber-200/90'
              : isLiveConnected
                ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                : isReconnecting
                  ? 'border-amber-400/25 bg-amber-500/10 text-amber-200'
                  : 'border-rose-400/30 bg-rose-500/12 text-rose-300',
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
                    ? 'bg-amber-300 animate-pulse'
                    : 'bg-rose-400',
            )}
          />
          <span>{isDemo ? 'DEMO' : isLiveConnected ? 'LIVE' : isReconnecting ? 'SYNC' : 'OFFLINE'}</span>
        </span>
      </div>

      {/* Right: Greeting / Date / Live Clock / Weather + Glowing Lights Pill + Edit Pencil */}
      <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
        {/* Stacked Greeting + Time & Weather */}
        <div className="hidden md:flex flex-col items-end leading-tight">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
            {greeting} · {dateShort}
          </span>
          <div className="mt-0.5 flex items-center gap-2 text-xs">
            <span className="telemetry-num font-bold text-zinc-100">{timeStr}</span>
            {(outdoorTemp !== null || weatherEntity) && (
              <>
                <span className="text-zinc-600">·</span>
                <span className="inline-flex items-center gap-1 text-zinc-300">
                  {weatherEntity && <WeatherMiniIcon condition={weatherEntity.state} />}
                  {outdoorTemp !== null && (
                    <span className="telemetry-num font-semibold text-zinc-100">
                      {outdoorTemp}°C
                    </span>
                  )}
                  {weatherConditionLabel && (
                    <span className="text-zinc-400">{weatherConditionLabel}</span>
                  )}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Glowing Active Lights Pill (GlassHome signature pill) */}
        <button
          type="button"
          id="active-lights-badge"
          onClick={onLightsBadgeClick}
          title={
            activeLightsCount > 0
              ? `Svítí ${activeLightsCount} světel`
              : 'Všechna světla jsou zhasnutá'
          }
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 cursor-pointer active:scale-95',
            activeLightsCount > 0
              ? 'border-[#ff9c38]/55 bg-gradient-to-b from-[#7a5216]/75 to-[#4a310d]/85 text-[#ffe6b3] shadow-[0_0_22px_-2px_rgba(255,152,46,0.45),inset_0_1px_0_rgba(255,230,179,0.28)] hover:brightness-110'
              : 'border-white/10 bg-white/[0.05] text-zinc-400 hover:border-white/20 hover:text-zinc-200',
          )}
        >
          <Sun
            className={clsx(
              'h-3.5 w-3.5',
              activeLightsCount > 0 ? 'text-[#ffbe55]' : 'text-zinc-500',
            )}
          />
          <span className="telemetry-num font-bold">{activeLightsCount}</span>
          <span className="text-[11px] font-medium opacity-80">zap.</span>
        </button>

        {/* Circular Edit Map Pencil Button */}
        <button
          type="button"
          id="btn-edit-mode"
          aria-label={editMode ? 'Ukončit režim úprav mapy' : 'Upravit 3D mapu'}
          title={editMode ? 'Ukončit úpravy mapy' : 'Upravit 3D mapu'}
          aria-pressed={editMode}
          onClick={() => (editMode ? cancelEditMode() : enterEditMode())}
          className={clsx(
            'flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border transition-all duration-200 cursor-pointer active:scale-95',
            editMode
              ? 'orange-orb-active'
              : 'border-white/10 bg-white/[0.06] text-zinc-300 hover:border-white/20 hover:bg-white/[0.12] hover:text-white',
          )}
        >
          {editMode ? <X className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}
