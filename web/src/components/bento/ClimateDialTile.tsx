import React, { useCallback, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Flame, Power, Snowflake, Thermometer } from 'lucide-react';
import { getEntityFriendlyName } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

/**
 * Bottom-left Bento card on the right grid:
 * Exact GlassHome Climate tile with huge centered temperature readout,
 * current indoor temperature underneath, and draggable vertical dotted orange slider on the right.
 */
export const ClimateDialTile: React.FC = () => {
  const { entityList, callService } = useDashboard();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [dragTemp, setDragTemp] = useState<number | null>(null);

  const climate = useMemo(
    () => entityList.find((e) => e.domain === 'climate') ?? null,
    [entityList],
  );

  const fallbackIndoorTemp = useMemo(() => {
    const sensor = entityList.find(
      (e) =>
        e.domain === 'sensor' &&
        (e.attributes.device_class === 'temperature' || e.attributes.unit_of_measurement === '°C') &&
        !e.entity_id.toLowerCase().includes('outdoor') &&
        !e.entity_id.toLowerCase().includes('cpu') &&
        !e.entity_id.toLowerCase().includes('bed') &&
        !e.entity_id.toLowerCase().includes('extruder'),
    );
    if (!sensor) return null;
    const n = Number.parseFloat(sensor.state);
    return Number.isFinite(n) ? n : null;
  }, [entityList]);

  const minTemp = climate?.attributes.min_temp ?? 15;
  const maxTemp = climate?.attributes.max_temp ?? 28;
  const step = climate?.attributes.target_temp_step ?? 0.5;
  const serverTarget =
    climate?.attributes.temperature ??
    climate?.attributes.current_temperature ??
    fallbackIndoorTemp ??
    21;
  const currentTemp = climate?.attributes.current_temperature ?? fallbackIndoorTemp;

  const displayTarget = dragTemp ?? serverTarget;
  const isHeating = climate?.state === 'heat' || climate?.attributes.hvac_action === 'heating';
  const isCooling = climate?.state === 'cool' || climate?.attributes.hvac_action === 'cooling';
  const isOff = !climate || climate.state === 'off';

  const ratio = Math.max(0, Math.min(1, (displayTarget - minTemp) / Math.max(1, maxTemp - minTemp)));
  // Top = maxTemp (0%), Bottom = minTemp (100%)
  const knobTopPct = (1 - ratio) * 100;

  const commitTemp = useCallback(
    (nextTemp: number) => {
      if (!climate) return;
      void callService(
        {
          domain: 'climate',
          service: 'set_temperature',
          target: { entity_id: climate.entity_id },
          serviceData: { temperature: nextTemp },
        },
        { attributes: { ...climate.attributes, temperature: nextTemp } },
      );
    },
    [callService, climate],
  );

  const tempFromClientY = useCallback(
    (clientY: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return serverTarget;
      const clampedY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const raw = maxTemp - clampedY * (maxTemp - minTemp);
      const stepped = Math.round(raw / step) * step;
      return Math.max(minTemp, Math.min(maxTemp, Math.round(stepped * 10) / 10));
    },
    [maxTemp, minTemp, serverTarget, step],
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!climate) return;
    e.preventDefault();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragTemp(tempFromClientY(e.clientY));
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    setDragTemp(tempFromClientY(e.clientY));
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalTemp = tempFromClientY(e.clientY);
    setDragTemp(null);
    commitTemp(finalTemp);
  };

  const setHvacMode = (mode: string) => {
    if (!climate) return;
    void callService(
      {
        domain: 'climate',
        service: 'set_hvac_mode',
        target: { entity_id: climate.entity_id },
        serviceData: { hvac_mode: mode },
      },
      { state: mode },
    );
  };

  const title = climate ? getEntityFriendlyName(climate) : 'Klima';

  return (
    <section
      aria-label="Ovládání klimatu"
      className="glass-card relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-[28px] p-5"
    >
      {/* Warm heating glow when active */}
      {isHeating && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-12 left-1/2 h-36 w-52 -translate-x-1/2 rounded-full blur-3xl"
          style={{ background: 'rgba(255, 107, 26, 0.16)' }}
        />
      )}

      {/* Header: Thermostat badge + Title + Power button */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/12 bg-gradient-to-b from-zinc-800/80 to-zinc-950 shadow-inner">
            <span className="telemetry-num text-xs font-bold text-zinc-200">
              {Math.round(currentTemp ?? displayTarget)}°
            </span>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-zinc-500">Klima</div>
            <h2 className="truncate text-base font-bold tracking-tight text-zinc-50">{title}</h2>
          </div>
        </div>

        <button
          type="button"
          disabled={!climate}
          aria-label={isOff ? 'Zapnout topení' : 'Vypnout topení'}
          onClick={() => setHvacMode(isOff ? 'heat' : 'off')}
          className={clsx(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all cursor-pointer active:scale-95 disabled:opacity-40',
            !isOff
              ? 'border-white/18 bg-white/[0.09] text-zinc-100 hover:border-[#ff6b1a]/50 hover:text-white'
              : 'border-white/10 bg-white/[0.04] text-zinc-500 hover:text-zinc-200',
          )}
        >
          <Power className="h-4 w-4" />
        </button>
      </div>

      {/* Center: Big Temperature Readout + Vertical Dotted Orange Slider */}
      <div className="relative z-10 my-2 flex flex-1 items-center justify-center">
        <div className="flex flex-col items-center justify-center pr-6">
          <Flame
            className={clsx(
              'mb-1 h-5 w-5 transition-colors',
              isHeating ? 'text-[#ff6b1a] drop-shadow-[0_0_10px_rgba(255,107,26,0.75)]' : 'text-zinc-600',
            )}
          />
          <div className="flex items-baseline">
            <span className="telemetry-num text-4xl sm:text-[44px] font-bold leading-none tracking-tight text-zinc-50">
              {displayTarget.toFixed(1)}
            </span>
            <span className="ml-1 text-lg font-medium text-zinc-400">°C</span>
          </div>
          {currentTemp !== null && (
            <div className="telemetry-num mt-2 inline-flex items-center gap-1 text-xs text-zinc-400">
              <Thermometer className="h-3 w-3 text-zinc-500" />
              <span>{currentTemp.toFixed(1)}°C</span>
            </div>
          )}
        </div>

        {/* Vertical Dotted Orange Slider (exact GlassHome detail!) */}
        {climate && (
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label="Cílová teplota"
            aria-valuemin={minTemp}
            aria-valuemax={maxTemp}
            aria-valuenow={displayTarget}
            onPointerDown={handleTrackPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={handleTrackPointerUp}
            onPointerCancel={handleTrackPointerUp}
            className="absolute right-1 top-1/2 flex h-32 w-8 -translate-y-1/2 cursor-ns-resize touch-none select-none items-center justify-center"
          >
            {/* Vertical dotted scale */}
            <div className="relative h-full w-[2px]">
              {/* Upper inactive dots */}
              <div
                className="absolute inset-x-0 top-0 bottom-0"
                style={{
                  backgroundImage:
                    'radial-gradient(circle, rgba(255,255,255,0.22) 1px, transparent 1px)',
                  backgroundSize: '2px 6px',
                  backgroundRepeat: 'repeat-y',
                }}
              />
              {/* Lower active orange dots */}
              <div
                className="absolute inset-x-0 bottom-0"
                style={{
                  top: `${knobTopPct}%`,
                  backgroundImage:
                    'radial-gradient(circle, rgba(255,107,26,0.9) 1.2px, transparent 1.2px)',
                  backgroundSize: '2px 6px',
                  backgroundRepeat: 'repeat-y',
                }}
              />
            </div>

            {/* Draggable glowing orange circular knob */}
            <div
              className="telemetry-num pointer-events-none absolute left-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#ff6b1a] bg-[#1a1310] text-[9px] font-bold text-[#ff9b54] shadow-[0_0_16px_rgba(255,107,26,0.55)] transition-[top] duration-75"
              style={{ top: `${Math.max(8, Math.min(92, knobTopPct))}%` }}
            >
              {displayTarget.toFixed(1)}
            </div>
          </div>
        )}
      </div>

      {/* Bottom HVAC Mode Icons (Cool/Auto vs Heat) */}
      <div className="relative z-10 flex items-center justify-around border-t border-white/[0.06] pt-2.5">
        <button
          type="button"
          disabled={!climate}
          aria-label="Automatický / Úsporný režim"
          title="Auto / Chlazení"
          onClick={() =>
            setHvacMode(
              climate?.attributes.hvac_modes?.includes('cool')
                ? 'cool'
                : climate?.attributes.hvac_modes?.includes('auto')
                  ? 'auto'
                  : 'off',
            )
          }
          className={clsx(
            'flex h-8 w-12 items-center justify-center rounded-xl transition-colors cursor-pointer disabled:opacity-40',
            isCooling
              ? 'bg-sky-500/15 text-sky-300'
              : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200',
          )}
        >
          <Snowflake className="h-4.5 w-4.5" />
        </button>

        <button
          type="button"
          disabled={!climate}
          aria-label="Režim topení"
          title="Topení"
          onClick={() => setHvacMode('heat')}
          className={clsx(
            'flex h-8 w-12 items-center justify-center rounded-xl transition-colors cursor-pointer disabled:opacity-40',
            isHeating
              ? 'bg-[#ff6b1a]/15 text-[#ff6b1a] drop-shadow-[0_0_10px_rgba(255,107,26,0.6)]'
              : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200',
          )}
        >
          <Flame className="h-4.5 w-4.5" />
        </button>
      </div>
    </section>
  );
};
