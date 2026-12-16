import React, { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Lightbulb,
  Minimize2,
  Moon,
  Power,
  Sparkles,
  Sun,
  Thermometer,
} from 'lucide-react';
import { getEntityFriendlyName } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

export interface AmbientKioskOverlayProps {
  active: boolean;
  onExit: () => void;
}

const WEATHER_LABELS: Record<string, string> = {
  sunny: 'Jasno',
  'clear-night': 'Jasná noc',
  partlycloudy: 'Polojasno',
  cloudy: 'Zataženo',
  rainy: 'Déšť',
  pouring: 'Silný déšť',
  snowy: 'Sněžení',
  'snowy-rainy': 'Déšť se sněhem',
  fog: 'Mlha',
  lightning: 'Bouřka',
  'lightning-rainy': 'Bouřka s deštěm',
  windy: 'Větrno',
  hail: 'Krupobití',
};

function renderWeatherIcon(condition: string): React.ReactNode {
  switch (condition) {
    case 'sunny':
      return <Sun className="h-4 w-4 text-amber-300" />;
    case 'clear-night':
      return <Moon className="h-4 w-4 text-sky-300" />;
    case 'partlycloudy':
      return <CloudSun className="h-4 w-4 text-amber-200" />;
    case 'rainy':
    case 'pouring':
    case 'snowy-rainy':
      return <CloudRain className="h-4 w-4 text-sky-300" />;
    case 'snowy':
    case 'hail':
      return <CloudSnow className="h-4 w-4 text-cyan-200" />;
    case 'lightning':
    case 'lightning-rainy':
      return <CloudLightning className="h-4 w-4 text-amber-300" />;
    case 'fog':
      return <CloudFog className="h-4 w-4 text-slate-300" />;
    default:
      return <Cloud className="h-4 w-4 text-slate-300" />;
  }
}

export const AmbientKioskOverlay: React.FC<AmbientKioskOverlayProps> = ({
  active,
  onExit,
}) => {
  const {
    entities,
    entityList,
    resolvedTheme,
    callService,
    setThemeMode,
    showToast,
  } = useDashboard();

  const [now, setNow] = useState(() => new Date());
  const [triggeredSceneId, setTriggeredSceneId] = useState<string | null>(null);

  // Live 1-second clock while Kiosk mode is active
  useEffect(() => {
    if (!active) return;
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  // Escape exits Kiosk mode
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, onExit]);

  const weatherEntity = useMemo(
    () => entityList.find((e) => e.domain === 'weather'),
    [entityList],
  );

  const scenes = useMemo(
    () =>
      entityList
        .filter((e) => e.domain === 'scene')
        .sort((a, b) => getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs'))
        .slice(0, 6),
    [entityList],
  );

  const activeLights = useMemo(
    () => entityList.filter((e) => e.domain === 'light' && e.state === 'on'),
    [entityList],
  );
  const totalLights = useMemo(
    () => entityList.filter((e) => e.domain === 'light').length,
    [entityList],
  );

  // Average indoor temperature & humidity from HA sensors (excluding CPU/NAS sensors)
  const indoorStats = useMemo(() => {
    const temps: number[] = [];
    const humids: number[] = [];

    for (const entity of entityList) {
      if (entity.domain !== 'sensor') continue;
      const id = entity.entity_id.toLowerCase();
      if (id.includes('cpu') || id.includes('nas') || id.includes('gpu') || id.includes('venku') || id.includes('outdoor')) {
        continue;
      }
      const val = Number.parseFloat(entity.state);
      if (!Number.isFinite(val)) continue;
      const dc = (entity.attributes.device_class ?? '').toLowerCase();
      const unit = entity.attributes.unit_of_measurement ?? '';

      if ((dc === 'temperature' || unit === '°C') && val > 5 && val < 40) {
        temps.push(val);
      } else if ((dc === 'humidity' || unit === '%') && (dc === 'humidity' || id.includes('vlhk') || id.includes('humid'))) {
        if (val >= 0 && val <= 100) humids.push(val);
      }
    }

    const avgTemp =
      temps.length > 0 ? temps.reduce((sum, v) => sum + v, 0) / temps.length : null;
    const avgHumidity =
      humids.length > 0 ? humids.reduce((sum, v) => sum + v, 0) / humids.length : null;

    return { avgTemp, avgHumidity };
  }, [entityList]);

  if (!active) return null;

  const timeString = now.toLocaleTimeString('cs-CZ', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const dateRaw = now.toLocaleDateString('cs-CZ', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const dateString = dateRaw.charAt(0).toUpperCase() + dateRaw.slice(1);

  const isNight = resolvedTheme === 'night';

  const handleRunScene = (entityId: string, name: string) => {
    setTriggeredSceneId(entityId);
    window.setTimeout(() => {
      setTriggeredSceneId((prev) => (prev === entityId ? null : prev));
    }, 900);
    void callService({
      domain: 'scene',
      service: 'turn_on',
      target: { entity_id: entityId },
    });
    showToast(`Scéna aktivována: ${name}`, 'success');
  };

  const handleTurnOffAll = () => {
    if (entities['script.vse_zhasnout']) {
      void callService({
        domain: 'script',
        service: 'turn_on',
        target: { entity_id: 'script.vse_zhasnout' },
      });
    } else if (activeLights.length > 0) {
      void callService({
        domain: 'light',
        service: 'turn_off',
        target: { entity_id: activeLights.map((l) => l.entity_id) },
      });
    }
    showToast('Všechna světla zhasnuta', 'success');
  };

  const handleToggleDayNight = () => {
    void setThemeMode(isNight ? 'day' : 'night');
  };

  const weatherTemp = weatherEntity?.attributes.temperature;
  const weatherLabel = weatherEntity
    ? WEATHER_LABELS[weatherEntity.state] ?? weatherEntity.state
    : null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between p-4 sm:p-6"
      aria-label="Nástěnný Kiosk HUD"
    >
      {/* Top-left floating Clock + Weather + Home Telemetry HUD */}
      <div className="flex items-start justify-between gap-4">
        <div className="glass-popover pointer-events-auto rounded-2xl border-slate-400/20 px-5 py-4 shadow-2xl">
          <div className="font-mono text-3xl font-bold tracking-tight text-slate-50 tabular-nums sm:text-4xl">
            {timeString}
          </div>
          <div className="mt-0.5 text-xs font-medium text-slate-400">{dateString}</div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-slate-400/12 pt-3 text-xs">
            {/* Outdoor weather */}
            {weatherEntity && (
              <div className="flex items-center gap-1.5 rounded-full border border-slate-400/15 bg-slate-900/70 px-2.5 py-1 text-slate-200">
                {renderWeatherIcon(weatherEntity.state)}
                {typeof weatherTemp === 'number' && (
                  <span className="font-mono font-semibold tabular-nums">
                    {Math.round(weatherTemp)} °C
                  </span>
                )}
                {weatherLabel && <span className="text-slate-400">{weatherLabel}</span>}
              </div>
            )}

            {/* Average indoor temperature & humidity */}
            {(indoorStats.avgTemp !== null || indoorStats.avgHumidity !== null) && (
              <div className="flex items-center gap-2 rounded-full border border-slate-400/15 bg-slate-900/70 px-2.5 py-1 text-slate-200">
                {indoorStats.avgTemp !== null && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Thermometer className="h-3.5 w-3.5 text-amber-300" />
                    {indoorStats.avgTemp.toFixed(1)} °C
                  </span>
                )}
                {indoorStats.avgHumidity !== null && (
                  <span className="inline-flex items-center gap-1 font-mono text-slate-300 tabular-nums">
                    <Droplets className="h-3.5 w-3.5 text-sky-300" />
                    {Math.round(indoorStats.avgHumidity)} %
                  </span>
                )}
              </div>
            )}

            {/* Active lights counter */}
            <div
              className={clsx(
                'flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs tabular-nums',
                activeLights.length > 0
                  ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                  : 'border-slate-400/15 bg-slate-900/70 text-slate-400',
              )}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>
                {activeLights.length}/{totalLights} světel
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-center floating Kiosk Dock */}
      <div className="flex justify-center">
        <div className="glass-popover pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border-slate-400/22 px-2.5 py-2 shadow-2xl">
          {/* Quick Scenes */}
          {scenes.map((scene) => {
            const name = getEntityFriendlyName(scene);
            const isFlashing = triggeredSceneId === scene.entity_id;
            return (
              <button
                key={scene.entity_id}
                type="button"
                onClick={() => handleRunScene(scene.entity_id, name)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all',
                  isFlashing
                    ? 'border-amber-400/70 bg-amber-500/25 text-amber-100 scale-95'
                    : 'border-slate-400/15 bg-slate-900/65 text-slate-200 hover:border-sky-400/45 hover:bg-slate-800/80 hover:text-white',
                )}
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span className="whitespace-nowrap">{name}</span>
              </button>
            );
          })}

          {scenes.length > 0 && (
            <div className="mx-0.5 hidden h-5 w-px bg-slate-400/15 sm:block" aria-hidden="true" />
          )}

          {/* Turn off all lights */}
          <button
            type="button"
            onClick={handleTurnOffAll}
            disabled={activeLights.length === 0 && !entities['script.vse_zhasnout']}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-40"
          >
            <Power className="h-3.5 w-3.5" />
            <span>Zhasnout vše</span>
          </button>

          {/* Day / Night toggle */}
          <button
            type="button"
            onClick={handleToggleDayNight}
            aria-label={isNight ? 'Přepnout na denní režim' : 'Přepnout na noční režim'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/20 bg-slate-900/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/45 hover:text-sky-200"
          >
            {isNight ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-300" />
                <span>Den</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-sky-300" />
                <span>Noc</span>
              </>
            )}
          </button>

          {/* Exit Kiosk */}
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            <span>Ukončit Kiosk (Esc)</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default AmbientKioskOverlay;
