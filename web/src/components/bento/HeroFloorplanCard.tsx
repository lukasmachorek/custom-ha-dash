import React, { useMemo } from 'react';
import clsx from 'clsx';
import {
  ChevronRight,
  Droplets,
  Fan,
  Lightbulb,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  Printer,
  Sun,
  Thermometer,
} from 'lucide-react';
import { useDashboard } from '../../store/useDashboard';
import { FloorplanCanvas } from '../floorplan/FloorplanCanvas';

export interface HeroFloorplanCardProps {
  onOpenFullMap: () => void;
}

export const HeroFloorplanCard: React.FC<HeroFloorplanCardProps> = ({ onOpenFullMap }) => {
  const {
    entityList,
    entities,
    config,
    resolvedTheme,
    setThemeMode,
    callService,
    toggleEntity,
    showToast,
  } = useDashboard();

  const {
    activeLights,
    totalLights,
    primaryClimate,
    avgTemp,
    avgHumidity,
    airPurifier,
    primaryMedia,
    printerSwitch,
  } = useMemo(() => {
    const lights = entityList.filter((e) => e.domain === 'light');
    const climate = entityList.find((e) => e.domain === 'climate') ?? null;
    const fan = entityList.find((e) => e.domain === 'fan') ?? null;
    const media = entityList.find((e) => e.domain === 'media_player') ?? null;
    const printer =
      entityList.find(
        (e) =>
          e.domain === 'switch' &&
          (e.entity_id.toLowerCase().includes('tiskarna') ||
            e.entity_id.toLowerCase().includes('printer')),
      ) ?? null;

    const temps: number[] = [];
    const hums: number[] = [];
    for (const e of entityList) {
      if (e.domain !== 'sensor') continue;
      const idLow = e.entity_id.toLowerCase();
      if (idLow.includes('outdoor') || idLow.includes('venkovni') || idLow.includes('cpu') || idLow.includes('bed') || idLow.includes('extruder')) {
        continue;
      }
      const val = Number.parseFloat(e.state);
      if (!Number.isFinite(val)) continue;
      if (e.attributes.device_class === 'temperature' || e.attributes.unit_of_measurement === '°C') {
        temps.push(val);
      } else if (
        e.attributes.device_class === 'humidity' ||
        (e.attributes.unit_of_measurement === '%' && idLow.includes('vlhk')) ||
        (e.attributes.unit_of_measurement === '%' && idLow.includes('humid'))
      ) {
        hums.push(val);
      }
    }

    if (temps.length === 0 && typeof climate?.attributes.current_temperature === 'number') {
      temps.push(climate.attributes.current_temperature);
    }

    return {
      activeLights: lights.filter((l) => l.state === 'on'),
      totalLights: lights.length,
      primaryClimate: climate,
      avgTemp: temps.length > 0 ? temps.reduce((a, b) => a + b, 0) / temps.length : null,
      avgHumidity: hums.length > 0 ? hums.reduce((a, b) => a + b, 0) / hums.length : null,
      airPurifier: fan,
      primaryMedia: media,
      printerSwitch: printer,
    };
  }, [entityList]);

  const targetTemp =
    primaryClimate?.attributes.temperature ??
    primaryClimate?.attributes.current_temperature ??
    21;
  const tempStep = primaryClimate?.attributes.target_temp_step ?? 0.5;
  const minTemp = primaryClimate?.attributes.min_temp ?? 15;
  const maxTemp = primaryClimate?.attributes.max_temp ?? 28;

  const handleStepTemp = (delta: number) => {
    if (!primaryClimate) return;
    const next = Math.max(minTemp, Math.min(maxTemp, Math.round((targetTemp + delta) * 10) / 10));
    void callService(
      {
        domain: 'climate',
        service: 'set_temperature',
        target: { entity_id: primaryClimate.entity_id },
        serviceData: { temperature: next },
      },
      {
        attributes: { ...primaryClimate.attributes, temperature: next },
      },
    );
  };

  const handleToggleAllLights = () => {
    if (activeLights.length > 0) {
      if (entities['script.vse_zhasnout']) {
        void callService({
          domain: 'script',
          service: 'turn_on',
          target: { entity_id: 'script.vse_zhasnout' },
        });
      } else {
        void callService({
          domain: 'light',
          service: 'turn_off',
          target: { entity_id: activeLights.map((l) => l.entity_id) },
        });
      }
      showToast('Všechna světla byla zhasnuta', 'success');
    } else {
      const availableLights = entityList
        .filter((e) => e.domain === 'light' && e.state !== 'unavailable')
        .map((e) => e.entity_id);
      if (availableLights.length > 0) {
        void callService({
          domain: 'light',
          service: 'turn_on',
          target: { entity_id: availableLights },
        });
        showToast('Světla rozsvícena', 'success');
      }
    }
  };

  const isNight = resolvedTheme === 'night';

  return (
    <section
      aria-label="3D mapa bytu"
      className="glass-card relative flex min-h-[480px] lg:min-h-0 lg:h-full flex-col overflow-hidden rounded-[28px]"
    >
      {/* Subtle warm living-room architectural studio lamp glow behind 3D floorplan */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 24% 26%, rgba(255, 165, 92, 0.11) 0%, rgba(28, 28, 32, 0.25) 48%, rgba(15, 15, 18, 0.92) 100%)',
        }}
      />

      {/* Top Overlay: Title + Status Pills (GlassHome exact structure) */}
      <div className="relative z-20 flex flex-wrap items-start justify-between gap-2 px-5 pt-4 sm:px-6 sm:pt-5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-zinc-50">
            Můj byt
          </h1>
          <p className="telemetry-num mt-0.5 text-xs text-zinc-500">
            {entityList.length} entit · {config.pins.length} na mapě
          </p>
        </div>

        {/* Status pills top-right */}
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {avgTemp !== null && (
            <span className="telemetry-num inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/35 px-2.5 py-1 text-[11px] font-medium text-zinc-200 backdrop-blur-md">
              <Thermometer className="h-3 w-3 text-zinc-400" />
              {avgTemp.toFixed(1)}°
            </span>
          )}

          {avgHumidity !== null && (
            <span className="telemetry-num inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/35 px-2.5 py-1 text-[11px] font-medium text-zinc-300 backdrop-blur-md">
              <Droplets className="h-3 w-3 text-zinc-400" />
              {Math.round(avgHumidity)} %
            </span>
          )}

          {airPurifier && (
            <span
              className={clsx(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur-md',
                airPurifier.state === 'on'
                  ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 bg-black/35 text-zinc-400',
              )}
            >
              <Fan className={clsx('h-3 w-3', airPurifier.state === 'on' && 'animate-spin [animation-duration:6s]')} />
              {airPurifier.state === 'on' ? 'Vzduch OK' : 'Čistička vyp.'}
            </span>
          )}

          {/* Day / Night compact toggle pill */}
          <button
            type="button"
            id={isNight ? 'theme-mode-day' : 'theme-mode-night'}
            onClick={() => void setThemeMode(isNight ? 'day' : 'night')}
            title={isNight ? 'Přepnout na denní 3D scénu' : 'Přepnout na noční 3D scénu'}
            className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-black/40 px-2.5 py-1 text-[11px] font-medium text-zinc-200 backdrop-blur-md transition-colors hover:border-[#ff6b1a]/50 hover:text-white cursor-pointer"
          >
            {isNight ? (
              <>
                <Moon className="h-3 w-3 text-[#ff8a47]" />
                <span>Noc</span>
              </>
            ) : (
              <>
                <Sun className="h-3 w-3 text-amber-300" />
                <span>Den</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Center: Interactive 3D Floorplan Canvas */}
      <div className="relative z-10 flex-1 min-h-[340px] sm:min-h-[420px] lg:min-h-0">
        <FloorplanCanvas embedded />
      </div>

      {/* Bottom Floating Quick Controls Bar (exact GlassHome bottom pills) */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 pb-4 pt-1 sm:px-5 sm:pb-5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Pill 1: Master Lights */}
          {totalLights > 0 && (
            <button
              type="button"
              onClick={handleToggleAllLights}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium backdrop-blur-md transition-all cursor-pointer active:scale-95',
                activeLights.length > 0
                  ? 'border-[#ff6b1a]/45 bg-[#ff6b1a]/18 text-amber-100 hover:bg-[#ff6b1a]/28'
                  : 'border-white/12 bg-white/[0.06] text-zinc-300 hover:border-white/22 hover:text-white',
              )}
            >
              <Lightbulb
                className={clsx(
                  'h-3.5 w-3.5',
                  activeLights.length > 0 ? 'text-[#ff8a47]' : 'text-zinc-400',
                )}
              />
              <span>
                {activeLights.length > 0 ? `Zhasnout (${activeLights.length})` : 'Světla vyp.'}
              </span>
            </button>
          )}

          {/* Pill 2: Inline Climate Target Stepper */}
          {primaryClimate && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] pl-3 pr-1.5 py-1 text-xs font-medium text-zinc-200 backdrop-blur-md">
              <Thermometer className="h-3.5 w-3.5 text-[#ff8a47]" />
              <span className="telemetry-num font-semibold">{targetTemp.toFixed(1)}°</span>
              <button
                type="button"
                aria-label="Snížit teplotu"
                onClick={() => handleStepTemp(-tempStep)}
                className="ml-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.08] text-zinc-200 transition-colors hover:bg-white/[0.16] cursor-pointer"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label="Zvýšit teplotu"
                onClick={() => handleStepTemp(tempStep)}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.08] text-zinc-200 transition-colors hover:bg-white/[0.16] cursor-pointer"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Pill 3: Air Purifier / Media / 3D Printer quick toggle */}
          {airPurifier ? (
            <button
              type="button"
              onClick={() => void toggleEntity(airPurifier.entity_id)}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium backdrop-blur-md transition-all cursor-pointer active:scale-95',
                airPurifier.state === 'on'
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : 'border-white/12 bg-white/[0.06] text-zinc-300 hover:border-white/22 hover:text-white',
              )}
            >
              <Fan className="h-3.5 w-3.5" />
              <span>{airPurifier.state === 'on' ? 'Čistička zap.' : 'Čistička vyp.'}</span>
            </button>
          ) : primaryMedia ? (
            <button
              type="button"
              onClick={() => void toggleEntity(primaryMedia.entity_id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-zinc-200 backdrop-blur-md transition-colors hover:border-white/22 hover:text-white cursor-pointer"
            >
              {primaryMedia.state === 'playing' ? (
                <Pause className="h-3.5 w-3.5 text-[#ff8a47]" />
              ) : (
                <Play className="h-3.5 w-3.5 text-zinc-400" />
              )}
              <span>{primaryMedia.state === 'playing' ? 'Přehrává' : 'Pozastaveno'}</span>
            </button>
          ) : printerSwitch ? (
            <button
              type="button"
              onClick={() => void toggleEntity(printerSwitch.entity_id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-zinc-200 backdrop-blur-md transition-colors hover:border-white/22 hover:text-white cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-[#ff8a47]" />
              <span>{printerSwitch.state === 'on' ? 'Tiskárna zap.' : 'Tiskárna vyp.'}</span>
            </button>
          ) : null}
        </div>

        {/* Right link: Více / Celá mapa > */}
        <button
          type="button"
          onClick={onOpenFullMap}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-100 cursor-pointer"
        >
          <span>Více</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
};
