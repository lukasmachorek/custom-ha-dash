import React, { useCallback, useId, useMemo } from 'react';
import clsx from 'clsx';
import {
  Droplets,
  Fan,
  Flame,
  Maximize2,
  Minus,
  Plus,
  Power,
  Snowflake,
  Thermometer,
} from 'lucide-react';
import { getEntityFriendlyName } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

export interface ClimateDialTileProps {
  onExpand?: () => void;
}

const SYSTEM_SENSOR_PATTERN = /cpu|gpu|nas|disk|rpi|server|processor|battery|baterie|extruder|bed/i;

// SVG arc geometry (220° horseshoe arc inside viewBox 0 0 200 124)
const ARC_CX = 100;
const ARC_CY = 88;
const ARC_R = 70;
const ARC_START_DEG = 160;
const ARC_SWEEP_DEG = 220;
const ARC_LENGTH = (ARC_R * ARC_SWEEP_DEG * Math.PI) / 180;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

/**
 * Bento tile "Topení a vzduch":
 * - Animated SVG arc thermostat (orange -> amber) with +/- 0.5 °C step buttons
 * - Integrated air purifier (fan.* / Core 200S) control row at the bottom
 * - Expand button & clickable surface to open full-screen ClimateAirModal
 */
export const ClimateDialTile: React.FC<ClimateDialTileProps> = ({ onExpand }) => {
  const { entityList, callService, toggleEntity } = useDashboard();
  const gradientId = useId();
  const glowFilterId = useId();

  const climate = useMemo(
    () => entityList.find((e) => e.domain === 'climate') ?? null,
    [entityList],
  );

  const fan = useMemo(
    () => entityList.find((e) => e.domain === 'fan') ?? null,
    [entityList],
  );

  const { fallbackTemp, roomHumidity } = useMemo(() => {
    const areaId = climate?.area_id;

    const tempSensor =
      entityList.find(
        (e) =>
          e.domain === 'sensor' &&
          (!areaId || e.area_id === areaId) &&
          (e.attributes.device_class === 'temperature' || e.attributes.unit_of_measurement === '°C') &&
          !e.entity_id.toLowerCase().includes('outdoor') &&
          !SYSTEM_SENSOR_PATTERN.test(e.entity_id) &&
          Number.isFinite(Number.parseFloat(e.state)),
      ) ??
      entityList.find(
        (e) =>
          e.domain === 'sensor' &&
          (e.attributes.device_class === 'temperature' || e.attributes.unit_of_measurement === '°C') &&
          !e.entity_id.toLowerCase().includes('outdoor') &&
          !SYSTEM_SENSOR_PATTERN.test(e.entity_id) &&
          Number.isFinite(Number.parseFloat(e.state)),
      );

    const humSensor =
      entityList.find(
        (e) =>
          e.domain === 'sensor' &&
          (!areaId || e.area_id === areaId) &&
          e.attributes.device_class === 'humidity' &&
          !SYSTEM_SENSOR_PATTERN.test(e.entity_id) &&
          Number.isFinite(Number.parseFloat(e.state)),
      ) ??
      entityList.find(
        (e) =>
          e.domain === 'sensor' &&
          e.attributes.device_class === 'humidity' &&
          !SYSTEM_SENSOR_PATTERN.test(e.entity_id) &&
          Number.isFinite(Number.parseFloat(e.state)),
      );

    const parsedTemp = tempSensor ? Number.parseFloat(tempSensor.state) : Number.NaN;
    const parsedHum = humSensor ? Number.parseFloat(humSensor.state) : Number.NaN;

    return {
      fallbackTemp: Number.isFinite(parsedTemp) ? parsedTemp : null,
      roomHumidity:
        typeof climate?.attributes.current_humidity === 'number'
          ? climate.attributes.current_humidity
          : Number.isFinite(parsedHum)
            ? parsedHum
            : null,
    };
  }, [climate, entityList]);

  const minTemp = climate?.attributes.min_temp ?? 15;
  const maxTemp = climate?.attributes.max_temp ?? 28;
  const step = 0.5;
  const targetTemp =
    climate?.attributes.temperature ??
    climate?.attributes.current_temperature ??
    fallbackTemp ??
    21.5;
  const currentTemp = climate?.attributes.current_temperature ?? fallbackTemp;

  const isOff = !climate || climate.state === 'off';
  const isCooling =
    !isOff && (climate.state === 'cool' || climate.attributes.hvac_action === 'cooling');
  const isHeating =
    !isOff &&
    !isCooling &&
    (climate.attributes.hvac_action === 'heating' || climate.state === 'heat');

  const ratio = Math.max(
    0,
    Math.min(1, (targetTemp - minTemp) / Math.max(0.5, maxTemp - minTemp)),
  );
  const dashOffset = ARC_LENGTH * (1 - ratio);

  const arcStart = polarToCartesian(ARC_CX, ARC_CY, ARC_R, ARC_START_DEG);
  const arcEnd = polarToCartesian(ARC_CX, ARC_CY, ARC_R, ARC_START_DEG + ARC_SWEEP_DEG);
  const arcPath = `M ${arcStart.x.toFixed(2)} ${arcStart.y.toFixed(2)} A ${ARC_R} ${ARC_R} 0 1 1 ${arcEnd.x.toFixed(2)} ${arcEnd.y.toFixed(2)}`;
  const tipPos = polarToCartesian(ARC_CX, ARC_CY, ARC_R, ARC_START_DEG + ratio * ARC_SWEEP_DEG);

  const stepTemperature = useCallback(
    (delta: number) => {
      if (!climate) return;
      const raw = targetTemp + delta * step;
      const clamped = Math.max(minTemp, Math.min(maxTemp, Math.round(raw * 2) / 2));
      const nextState = climate.state === 'off' ? 'heat' : climate.state;
      const nextAction =
        currentTemp !== null && clamped > currentTemp ? 'heating' : climate.attributes.hvac_action;

      void callService(
        {
          domain: 'climate',
          service: 'set_temperature',
          target: { entity_id: climate.entity_id },
          serviceData: { temperature: clamped },
        },
        {
          state: nextState,
          attributes: {
            ...climate.attributes,
            temperature: clamped,
            ...(nextAction ? { hvac_action: nextAction } : {}),
          },
        },
      );
    },
    [callService, climate, currentTemp, maxTemp, minTemp, targetTemp],
  );

  const toggleClimatePower = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!climate) return;
    const nextMode = isOff ? 'heat' : 'off';
    void callService(
      {
        domain: 'climate',
        service: 'set_hvac_mode',
        target: { entity_id: climate.entity_id },
        serviceData: { hvac_mode: nextMode },
      },
      {
        state: nextMode,
        attributes: {
          ...climate.attributes,
          hvac_action: nextMode === 'off' ? 'off' : 'heating',
        },
      },
    );
  };

  const isFanOn = fan?.state === 'on';
  const fanPct =
    typeof fan?.attributes.percentage === 'number'
      ? Math.round(fan.attributes.percentage)
      : isFanOn
        ? 100
        : 0;
  const fanPreset =
    typeof fan?.attributes.preset_mode === 'string' && fan.attributes.preset_mode.length > 0
      ? fan.attributes.preset_mode
      : null;
  const fanName = fan ? getEntityFriendlyName(fan) : 'Čistička Core 200S';

  const subtitle = climate ? getEntityFriendlyName(climate) : 'Bytový termostat';

  return (
    <section
      aria-label="Topení a vzduch"
      onClick={() => onExpand?.()}
      className={clsx(
        'glass-card relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-[28px] p-4 sm:p-5',
        onExpand && 'cursor-pointer',
      )}
    >
      {/* Animated thermal glow when heating */}
      <div
        aria-hidden="true"
        className={clsx(
          'pointer-events-none absolute -top-10 left-1/2 h-44 w-56 -translate-x-1/2 rounded-full blur-3xl transition-opacity duration-700',
          isHeating ? 'opacity-100 animate-pulse' : isCooling ? 'opacity-70' : 'opacity-0',
        )}
        style={{
          background: isCooling
            ? 'radial-gradient(circle, rgba(56, 189, 248, 0.22) 0%, transparent 70%)'
            : 'radial-gradient(circle, rgba(255, 107, 26, 0.24) 0%, rgba(245, 158, 11, 0.12) 48%, transparent 75%)',
        }}
      />

      {/* Header */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={clsx(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border transition-colors',
              isHeating
                ? 'border-[#ff6b1a]/45 bg-[#ff6b1a]/15 text-[#ff8a47]'
                : isCooling
                  ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                  : 'border-white/12 bg-white/[0.05] text-zinc-300',
            )}
          >
            {isCooling ? (
              <Snowflake className="h-4.5 w-4.5" />
            ) : (
              <Flame className={clsx('h-4.5 w-4.5', isHeating && 'drop-shadow-[0_0_8px_rgba(255,107,26,0.75)]')} />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold tracking-tight text-zinc-50">
              Topení a vzduch
            </h2>
            <div className="truncate text-[11px] font-medium text-zinc-400">{subtitle}</div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onExpand && (
            <button
              type="button"
              aria-label="Otevřít Topení a vzduch na celou obrazovku"
              title="Detailní ovládání"
              onClick={(e) => {
                e.stopPropagation();
                onExpand();
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-400 transition-colors hover:border-white/25 hover:bg-white/[0.1] hover:text-white cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={!climate}
            aria-label={isOff ? 'Zapnout topení' : 'Vypnout topení'}
            title={isOff ? 'Zapnout topení' : 'Vypnout topení'}
            onClick={toggleClimatePower}
            className={clsx(
              'flex h-8 w-8 items-center justify-center rounded-full border transition-all cursor-pointer active:scale-95 disabled:opacity-40',
              !isOff
                ? 'orange-orb-active'
                : 'border-white/10 bg-white/[0.04] text-zinc-500 hover:border-white/25 hover:text-zinc-200',
            )}
          >
            <Power className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Center: Animated SVG Arc Thermostat + Ergonomic -/+ 0.5 °C buttons */}
      <div className="relative z-10 my-1 flex flex-1 flex-col items-center justify-center">
        <div className="relative flex w-full max-w-[232px] items-center justify-center">
          <svg
            viewBox="0 0 200 124"
            className="w-full overflow-visible select-none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
                {isCooling ? (
                  <>
                    <stop offset="0%" stopColor="#0284c7" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </>
                ) : isOff ? (
                  <>
                    <stop offset="0%" stopColor="#52525b" />
                    <stop offset="100%" stopColor="#71717a" />
                  </>
                ) : (
                  <>
                    <stop offset="0%" stopColor="#ff6b1a" />
                    <stop offset="55%" stopColor="#ff8a2b" />
                    <stop offset="100%" stopColor="#f59e0b" />
                  </>
                )}
              </linearGradient>
              <filter id={glowFilterId} x="-25%" y="-25%" width="150%" height="150%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Background Track */}
            <path
              d={arcPath}
              fill="none"
              stroke="rgba(255,255,255,0.09)"
              strokeWidth="10"
              strokeLinecap="round"
            />

            {/* Pulsing Outer Halo when Heating */}
            {isHeating && (
              <path
                d={arcPath}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={ARC_LENGTH}
                strokeDashoffset={dashOffset}
                opacity="0.22"
                className="animate-pulse transition-[stroke-dashoffset] duration-300 ease-out"
              />
            )}

            {/* Active Gradient Arc */}
            <path
              d={arcPath}
              fill="none"
              stroke={`url(#${gradientId})`}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={ARC_LENGTH}
              strokeDashoffset={dashOffset}
              filter={!isOff ? `url(#${glowFilterId})` : undefined}
              className="transition-[stroke-dashoffset] duration-300 ease-out"
            />

            {/* Active Tip Knob */}
            {climate && (
              <circle
                cx={tipPos.x}
                cy={tipPos.y}
                r="6"
                fill="#ffffff"
                stroke={isCooling ? '#38bdf8' : isOff ? '#71717a' : '#ff6b1a'}
                strokeWidth="3"
                className="transition-all duration-300 ease-out"
              />
            )}
          </svg>

          {/* Centered Temperature Readout inside the SVG arc */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-5">
            <span
              className={clsx(
                'mb-0.5 text-[10px] font-semibold uppercase tracking-wider',
                isHeating
                  ? 'text-[#ff9b54]'
                  : isCooling
                    ? 'text-sky-300'
                    : isOff
                      ? 'text-zinc-500'
                      : 'text-zinc-400',
              )}
            >
              {isHeating ? 'Topí' : isCooling ? 'Chladí' : isOff ? 'Vypnuto' : 'Cíl'}
            </span>
            <div className="flex items-baseline">
              <span className="telemetry-num text-3xl sm:text-[34px] font-bold leading-none tracking-tight text-zinc-50">
                {targetTemp.toFixed(1)}
              </span>
              <span className="ml-1 text-sm font-semibold text-zinc-400">°C</span>
            </div>
            {(currentTemp !== null || roomHumidity !== null) && (
              <div className="telemetry-num mt-1.5 flex items-center gap-2 text-[11px] text-zinc-400">
                {currentTemp !== null && (
                  <span className="inline-flex items-center gap-0.5">
                    <Thermometer className="h-3 w-3 text-zinc-500" />
                    {currentTemp.toFixed(1)} °C
                  </span>
                )}
                {roomHumidity !== null && (
                  <span className="inline-flex items-center gap-0.5">
                    <Droplets className="h-3 w-3 text-sky-400/80" />
                    {Math.round(roomHumidity)} %
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Ergonomic +/- 0.5 °C Stepper Row */}
        <div
          className="mt-0.5 flex w-full items-center justify-center gap-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            disabled={!climate || targetTemp <= minTemp}
            aria-label="Snížit teplotu o 0,5 stupně"
            onClick={() => stepTemperature(-1)}
            className="flex h-9 flex-1 max-w-[96px] items-center justify-center gap-1 rounded-2xl border border-white/12 bg-white/[0.06] text-xs font-semibold text-zinc-200 transition-all hover:border-[#ff6b1a]/45 hover:bg-white/[0.12] hover:text-white active:scale-95 cursor-pointer disabled:opacity-35"
          >
            <Minus className="h-3.5 w-3.5" />
            <span className="telemetry-num">0.5°</span>
          </button>

          <button
            type="button"
            disabled={!climate || targetTemp >= maxTemp}
            aria-label="Zvýšit teplotu o 0,5 stupně"
            onClick={() => stepTemperature(1)}
            className="flex h-9 flex-1 max-w-[96px] items-center justify-center gap-1 rounded-2xl border border-[#ff6b1a]/35 bg-[#ff6b1a]/15 text-xs font-semibold text-[#ff9b54] transition-all hover:border-[#ff6b1a]/60 hover:bg-[#ff6b1a]/25 hover:text-white active:scale-95 cursor-pointer disabled:opacity-35"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="telemetry-num">0.5°</span>
          </button>
        </div>
      </div>

      {/* Bottom Integrated Air Purifier (fan.* / Core 200S) */}
      <div className="relative z-10 mt-2 border-t border-white/[0.07] pt-2.5">
        {fan ? (
          <button
            type="button"
            aria-label={isFanOn ? `Vypnout ${fanName}` : `Zapnout ${fanName}`}
            onClick={(e) => {
              e.stopPropagation();
              void toggleEntity(fan.entity_id);
            }}
            className={clsx(
              'flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs transition-all cursor-pointer active:scale-[0.98]',
              isFanOn
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-100 hover:bg-emerald-500/18'
                : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:border-white/20 hover:text-zinc-200',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Fan
                className={clsx(
                  'h-4 w-4 shrink-0',
                  isFanOn
                    ? 'text-emerald-300 animate-spin [animation-duration:3.5s]'
                    : 'text-zinc-500',
                )}
              />
              <span className="truncate font-semibold">{fanName}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="telemetry-num text-[11px] text-zinc-300">
                {isFanOn
                  ? fanPreset
                    ? `${fanPreset} · ${fanPct} %`
                    : `${fanPct} %`
                  : 'Vypnuto'}
              </span>
              <span
                className={clsx(
                  'rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide',
                  isFanOn
                    ? 'bg-emerald-400/20 text-emerald-200'
                    : 'bg-white/[0.08] text-zinc-400',
                )}
              >
                {isFanOn ? 'ZAP' : 'VYP'}
              </span>
            </span>
          </button>
        ) : (
          <div className="flex items-center justify-between rounded-2xl border border-white/8 bg-white/[0.03] px-3 py-2 text-xs text-zinc-500">
            <span className="flex items-center gap-2">
              <Fan className="h-3.5 w-3.5" />
              <span>Čistička Core 200S</span>
            </span>
            <span>Nepřipojena</span>
          </div>
        )}
      </div>
    </section>
  );
};
