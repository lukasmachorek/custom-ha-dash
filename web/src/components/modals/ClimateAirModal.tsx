import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  Droplets,
  Fan,
  Flame,
  Gauge,
  Minus,
  Plus,
  Power,
  Snowflake,
  Sparkles,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';
import { getEntityFriendlyName, type HaEntityState } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

export interface ClimateAirModalProps {
  open: boolean;
  onClose: () => void;
}

const SYSTEM_SENSOR_PATTERN = /cpu|gpu|nas|disk|rpi|server|processor|battery|baterie|extruder|bed/i;

const TEMP_PRESETS: Array<{ label: string; temp: number }> = [
  { label: 'Noc', temp: 19.0 },
  { label: 'Eko', temp: 20.5 },
  { label: 'Doma', temp: 21.5 },
  { label: 'Komfort', temp: 22.5 },
  { label: 'Boost', temp: 24.0 },
];

const FAN_SPEED_PRESETS = [25, 50, 75, 100];
const DEFAULT_FAN_MODES = ['Auto', 'Noc', 'Nízký', 'Střední', 'Turbo'];

const BIG_ARC_CX = 120;
const BIG_ARC_CY = 112;
const BIG_ARC_R = 88;
const BIG_ARC_START = 140;
const BIG_ARC_SWEEP = 260;
const BIG_ARC_LEN = (BIG_ARC_R * BIG_ARC_SWEEP * Math.PI) / 180;

function polarPoint(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

export const ClimateAirModal: React.FC<ClimateAirModalProps> = ({ open, onClose }) => {
  const { areas, entityList, callService, toggleEntity } = useDashboard();
  const gradId = useId();
  const glowId = useId();

  const [selectedClimateId, setSelectedClimateId] = useState<string | null>(null);
  const [selectedFanId, setSelectedFanId] = useState<string | null>(null);
  const [fanSliderDraft, setFanSliderDraft] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const { climates, fans, roomMetrics, avgTemp, avgHumidity } = useMemo(() => {
    const climateList = entityList
      .filter((e) => e.domain === 'climate')
      .sort((a, b) => getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs'));

    const fanList = entityList
      .filter((e) => e.domain === 'fan')
      .sort((a, b) => getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs'));

    const temps: number[] = [];
    const hums: number[] = [];

    for (const e of entityList) {
      if (e.domain !== 'sensor' || SYSTEM_SENSOR_PATTERN.test(e.entity_id)) continue;
      if (e.entity_id.toLowerCase().includes('outdoor')) continue;
      const val = Number.parseFloat(e.state);
      if (!Number.isFinite(val)) continue;
      if (e.attributes.device_class === 'temperature' && val > 5 && val < 45) {
        temps.push(val);
      } else if (e.attributes.device_class === 'humidity' && val >= 0 && val <= 100) {
        hums.push(val);
      }
    }

    const areaMetrics = areas
      .map((area) => {
        const areaEntities = entityList.filter((e) => e.area_id === area.area_id);
        const tempSensor = areaEntities.find(
          (e) =>
            e.domain === 'sensor' &&
            !SYSTEM_SENSOR_PATTERN.test(e.entity_id) &&
            (e.attributes.device_class === 'temperature' || e.attributes.unit_of_measurement === '°C') &&
            Number.isFinite(Number.parseFloat(e.state)),
        );
        const humSensor = areaEntities.find(
          (e) =>
            e.domain === 'sensor' &&
            !SYSTEM_SENSOR_PATTERN.test(e.entity_id) &&
            e.attributes.device_class === 'humidity' &&
            Number.isFinite(Number.parseFloat(e.state)),
        );
        const areaClimate = areaEntities.find((e) => e.domain === 'climate') ?? null;

        const tempVal = tempSensor
          ? Number.parseFloat(tempSensor.state)
          : areaClimate?.attributes.current_temperature ?? null;
        const humVal = humSensor
          ? Number.parseFloat(humSensor.state)
          : areaClimate?.attributes.current_humidity ?? null;

        if (tempVal === null && humVal === null) return null;

        return {
          area,
          temp: tempVal !== null && Number.isFinite(tempVal) ? tempVal : null,
          humidity: humVal !== null && Number.isFinite(humVal) ? humVal : null,
          climate: areaClimate,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      climates: climateList,
      fans: fanList,
      roomMetrics: areaMetrics,
      avgTemp: temps.length > 0 ? temps.reduce((a, b) => a + b, 0) / temps.length : null,
      avgHumidity: hums.length > 0 ? hums.reduce((a, b) => a + b, 0) / hums.length : null,
    };
  }, [areas, entityList]);

  const activeClimate: HaEntityState | null = useMemo(() => {
    if (climates.length === 0) return null;
    if (selectedClimateId) {
      const match = climates.find((c) => c.entity_id === selectedClimateId);
      if (match) return match;
    }
    return climates[0];
  }, [climates, selectedClimateId]);

  const activeFan: HaEntityState | null = useMemo(() => {
    if (fans.length === 0) return null;
    if (selectedFanId) {
      const match = fans.find((f) => f.entity_id === selectedFanId);
      if (match) return match;
    }
    return fans[0];
  }, [fans, selectedFanId]);

  const setTargetTemp = useCallback(
    (climate: HaEntityState, nextTemp: number) => {
      const min = climate.attributes.min_temp ?? 15;
      const max = climate.attributes.max_temp ?? 28;
      const clamped = Math.max(min, Math.min(max, Math.round(nextTemp * 2) / 2));
      const nextState = climate.state === 'off' ? 'heat' : climate.state;
      const current = climate.attributes.current_temperature;
      const nextAction =
        typeof current === 'number'
          ? clamped > current
            ? 'heating'
            : 'idle'
          : climate.attributes.hvac_action;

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
    [callService],
  );

  const setHvacMode = useCallback(
    (climate: HaEntityState, mode: string) => {
      void callService(
        {
          domain: 'climate',
          service: 'set_hvac_mode',
          target: { entity_id: climate.entity_id },
          serviceData: { hvac_mode: mode },
        },
        {
          state: mode,
          attributes: {
            ...climate.attributes,
            hvac_action: mode === 'off' ? 'off' : 'heating',
          },
        },
      );
    },
    [callService],
  );

  const setFanPercentage = useCallback(
    (fan: HaEntityState, pct: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      void callService(
        {
          domain: 'fan',
          service: 'set_percentage',
          target: { entity_id: fan.entity_id },
          serviceData: { percentage: clamped },
        },
        {
          state: clamped > 0 ? 'on' : 'off',
          attributes: {
            ...fan.attributes,
            percentage: clamped,
          },
        },
      );
    },
    [callService],
  );

  const setFanPreset = useCallback(
    (fan: HaEntityState, preset: string) => {
      void callService(
        {
          domain: 'fan',
          service: 'set_preset_mode',
          target: { entity_id: fan.entity_id },
          serviceData: { preset_mode: preset },
        },
        {
          state: 'on',
          attributes: {
            ...fan.attributes,
            preset_mode: preset,
          },
        },
      );
    },
    [callService],
  );

  if (!open) return null;

  const minTemp = activeClimate?.attributes.min_temp ?? 15;
  const maxTemp = activeClimate?.attributes.max_temp ?? 28;
  const targetTemp =
    activeClimate?.attributes.temperature ??
    activeClimate?.attributes.current_temperature ??
    21.5;
  const currentTemp = activeClimate?.attributes.current_temperature ?? null;
  const isOff = !activeClimate || activeClimate.state === 'off';
  const isCooling =
    !isOff &&
    (activeClimate.state === 'cool' || activeClimate.attributes.hvac_action === 'cooling');
  const isHeating =
    !isOff &&
    !isCooling &&
    (activeClimate.attributes.hvac_action === 'heating' || activeClimate.state === 'heat');

  const tempRatio = Math.max(
    0,
    Math.min(1, (targetTemp - minTemp) / Math.max(0.5, maxTemp - minTemp)),
  );
  const dashOffset = BIG_ARC_LEN * (1 - tempRatio);
  const arcStart = polarPoint(BIG_ARC_CX, BIG_ARC_CY, BIG_ARC_R, BIG_ARC_START);
  const arcEnd = polarPoint(BIG_ARC_CX, BIG_ARC_CY, BIG_ARC_R, BIG_ARC_START + BIG_ARC_SWEEP);
  const arcPath = `M ${arcStart.x.toFixed(2)} ${arcStart.y.toFixed(2)} A ${BIG_ARC_R} ${BIG_ARC_R} 0 1 1 ${arcEnd.x.toFixed(2)} ${arcEnd.y.toFixed(2)}`;
  const tipPos = polarPoint(
    BIG_ARC_CX,
    BIG_ARC_CY,
    BIG_ARC_R,
    BIG_ARC_START + tempRatio * BIG_ARC_SWEEP,
  );

  const availableHvacModes = activeClimate?.attributes.hvac_modes ?? ['heat', 'auto', 'off'];
  const hvacOptions: Array<{ mode: string; label: string; icon: typeof Flame }> = [
    { mode: 'heat', label: 'Topení', icon: Flame },
    {
      mode: availableHvacModes.includes('auto')
        ? 'auto'
        : availableHvacModes.includes('heat_cool')
          ? 'heat_cool'
          : 'auto',
      label: 'Auto',
      icon: Sparkles,
    },
    { mode: 'off', label: 'Vypnuto', icon: Power },
  ];

  const isFanOn = activeFan?.state === 'on';
  const serverFanPct =
    typeof activeFan?.attributes.percentage === 'number'
      ? Math.round(activeFan.attributes.percentage)
      : isFanOn
        ? 66
        : 0;
  const displayFanPct = fanSliderDraft ?? serverFanPct;
  const activePreset =
    typeof activeFan?.attributes.preset_mode === 'string' ? activeFan.attributes.preset_mode : null;
  const presetModes =
    Array.isArray(activeFan?.attributes.preset_modes) && activeFan.attributes.preset_modes.length > 0
      ? (activeFan.attributes.preset_modes as string[])
      : DEFAULT_FAN_MODES;

  const spinDurationSec = Math.max(0.8, 4.2 - (displayFanPct / 100) * 3.1);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Topení a vzduch"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 backdrop-blur-xl p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel animate-spatial-in relative my-auto w-full max-w-5xl rounded-[32px] p-4 sm:p-7"
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="orange-orb-active flex h-11 w-11 items-center justify-center rounded-2xl">
              <Thermometer className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-50">
                Topení a vzduch
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                {avgTemp !== null && (
                  <span className="inline-flex items-center gap-1.5">
                    <Thermometer className="h-3.5 w-3.5 text-[#ff8a47]" />
                    Průměrná teplota v bytě:{' '}
                    <strong className="telemetry-num text-zinc-100">{avgTemp.toFixed(1)} °C</strong>
                  </span>
                )}
                {avgHumidity !== null && (
                  <span className="inline-flex items-center gap-1.5">
                    <Droplets className="h-3.5 w-3.5 text-sky-400" />
                    Vlhkost:{' '}
                    <strong className="telemetry-num text-zinc-100">
                      {Math.round(avgHumidity)} %
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít okno Topení a vzduch"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition-colors hover:border-white/25 hover:bg-white/[0.1] hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Main 2-Column Content */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT BLOCK: Heating & Thermostats */}
          <div className="space-y-4 lg:col-span-7">
            <div className="glass-card relative overflow-hidden rounded-[26px] p-5">
              {/* Thermal glow */}
              {isHeating && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-12 left-1/2 h-56 w-72 -translate-x-1/2 rounded-full blur-3xl animate-pulse"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(255, 107, 26, 0.25) 0%, rgba(245, 158, 11, 0.1) 55%, transparent 75%)',
                  }}
                />
              )}

              {/* Thermostat Selector */}
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {climates.map((cl) => {
                    const selected = activeClimate?.entity_id === cl.entity_id;
                    const heating = cl.state === 'heat' || cl.attributes.hvac_action === 'heating';
                    return (
                      <button
                        key={cl.entity_id}
                        type="button"
                        onClick={() => setSelectedClimateId(cl.entity_id)}
                        className={clsx(
                          'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                          selected
                            ? 'border-[#ff6b1a]/55 bg-[#ff6b1a]/18 text-white shadow-[0_0_20px_rgba(255,107,26,0.2)]'
                            : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:border-white/20 hover:text-zinc-200',
                        )}
                      >
                        <Flame
                          className={clsx(
                            'h-3.5 w-3.5',
                            heating ? 'text-[#ff8a47]' : 'text-zinc-500',
                          )}
                        />
                        <span>{getEntityFriendlyName(cl)}</span>
                        <span className="telemetry-num text-[11px] opacity-80">
                          {(cl.attributes.temperature ?? cl.attributes.current_temperature ?? 21).toFixed(1)}°
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeClimate && (
                  <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/40 p-1">
                    {hvacOptions.map(({ mode, label, icon: Icon }) => {
                      const active = activeClimate.state === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setHvacMode(activeClimate, mode)}
                          className={clsx(
                            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer',
                            active
                              ? mode === 'off'
                                ? 'bg-zinc-700 text-zinc-100'
                                : 'orange-orb-active'
                              : 'text-zinc-400 hover:text-zinc-100',
                          )}
                        >
                          <Icon className="h-3 w-3" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Large Animated SVG Thermostat */}
              {activeClimate ? (
                <div className="relative z-10 mt-3 flex flex-col items-center">
                  <div className="relative w-full max-w-[290px]">
                    <svg viewBox="0 0 240 205" className="w-full overflow-visible select-none">
                      <defs>
                        <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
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
                              <stop offset="50%" stopColor="#ff8a2b" />
                              <stop offset="100%" stopColor="#fbbf24" />
                            </>
                          )}
                        </linearGradient>
                        <filter id={glowId} x="-30%" y="-30%" width="160%" height="160%">
                          <feGaussianBlur stdDeviation="4.5" result="blur" />
                          <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                          </feMerge>
                        </filter>
                      </defs>

                      {/* Live Heat Waves when heating */}
                      {isHeating && (
                        <g className="animate-pulse" opacity="0.55">
                          <path
                            d="M 88 156 Q 82 146 88 136 Q 94 126 88 116"
                            fill="none"
                            stroke="#ff8a47"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                          <path
                            d="M 120 158 Q 114 146 120 134 Q 126 122 120 110"
                            fill="none"
                            stroke="#f59e0b"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                          />
                          <path
                            d="M 152 156 Q 146 146 152 136 Q 158 126 152 116"
                            fill="none"
                            stroke="#ff8a47"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                        </g>
                      )}

                      {/* Background track */}
                      <path
                        d={arcPath}
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="12"
                        strokeLinecap="round"
                      />

                      {/* Heating outer halo */}
                      {isHeating && (
                        <path
                          d={arcPath}
                          fill="none"
                          stroke={`url(#${gradId})`}
                          strokeWidth="18"
                          strokeLinecap="round"
                          strokeDasharray={BIG_ARC_LEN}
                          strokeDashoffset={dashOffset}
                          opacity="0.22"
                          className="animate-pulse transition-[stroke-dashoffset] duration-300"
                        />
                      )}

                      {/* Active arc */}
                      <path
                        d={arcPath}
                        fill="none"
                        stroke={`url(#${gradId})`}
                        strokeWidth="12"
                        strokeLinecap="round"
                        strokeDasharray={BIG_ARC_LEN}
                        strokeDashoffset={dashOffset}
                        filter={!isOff ? `url(#${glowId})` : undefined}
                        className="transition-[stroke-dashoffset] duration-300"
                      />

                      {/* Knob */}
                      <circle
                        cx={tipPos.x}
                        cy={tipPos.y}
                        r="8"
                        fill="#ffffff"
                        stroke={isCooling ? '#38bdf8' : isOff ? '#71717a' : '#ff6b1a'}
                        strokeWidth="3.5"
                        className="transition-all duration-300"
                      />
                    </svg>

                    {/* Centered Temperature Display */}
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-4">
                      <span
                        className={clsx(
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider',
                          isHeating
                            ? 'bg-[#ff6b1a]/15 text-[#ff9b54]'
                            : isCooling
                              ? 'bg-sky-500/15 text-sky-300'
                              : isOff
                                ? 'bg-zinc-800 text-zinc-400'
                                : 'bg-white/[0.06] text-zinc-300',
                        )}
                      >
                        {isHeating ? (
                          <>
                            <Flame className="h-3 w-3" /> Topí
                          </>
                        ) : isCooling ? (
                          <>
                            <Snowflake className="h-3 w-3" /> Chladí
                          </>
                        ) : isOff ? (
                          'Vypnuto'
                        ) : (
                          'Udržuje teplotu'
                        )}
                      </span>

                      <div className="mt-2 flex items-baseline">
                        <span className="telemetry-num text-5xl font-bold leading-none tracking-tight text-zinc-50">
                          {targetTemp.toFixed(1)}
                        </span>
                        <span className="ml-1.5 text-xl font-semibold text-zinc-400">°C</span>
                      </div>

                      {currentTemp !== null && (
                        <div className="telemetry-num mt-2 text-xs text-zinc-400">
                          Aktuálně v místnosti:{' '}
                          <span className="font-semibold text-zinc-200">
                            {currentTemp.toFixed(1)} °C
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Big -0.5 °C / +0.5 °C Buttons */}
                  <div className="mt-1 flex w-full max-w-sm items-center gap-3">
                    <button
                      type="button"
                      disabled={targetTemp <= minTemp}
                      onClick={() => setTargetTemp(activeClimate, targetTemp - 0.5)}
                      className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/[0.06] text-sm font-bold text-zinc-100 transition-all hover:border-[#ff6b1a]/45 hover:bg-white/[0.12] active:scale-95 cursor-pointer disabled:opacity-35"
                    >
                      <Minus className="h-4 w-4" />
                      <span className="telemetry-num">- 0.5 °C</span>
                    </button>

                    <button
                      type="button"
                      disabled={targetTemp >= maxTemp}
                      onClick={() => setTargetTemp(activeClimate, targetTemp + 0.5)}
                      className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-[#ff6b1a]/45 bg-[#ff6b1a]/18 text-sm font-bold text-[#ff9b54] transition-all hover:border-[#ff6b1a]/70 hover:bg-[#ff6b1a]/28 hover:text-white active:scale-95 cursor-pointer disabled:opacity-35"
                    >
                      <Plus className="h-4 w-4" />
                      <span className="telemetry-num">+ 0.5 °C</span>
                    </button>
                  </div>

                  {/* Quick Temperature Presets */}
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {TEMP_PRESETS.map((preset) => {
                      const active = Math.abs(targetTemp - preset.temp) < 0.1 && !isOff;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setTargetTemp(activeClimate, preset.temp)}
                          className={clsx(
                            'rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer active:scale-95',
                            active
                              ? 'border-[#ff6b1a]/60 bg-[#ff6b1a]/20 text-[#ff9b54]'
                              : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/25 hover:text-white',
                          )}
                        >
                          <span className="telemetry-num">{preset.temp.toFixed(1)} °C</span>{' '}
                          <span className="text-zinc-400">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-zinc-400">
                  V Home Assistantu nebyl nalezen žádný termostat (`climate.*`).
                </div>
              )}
            </div>

            {/* Room Temperatures & Humidity Overview */}
            {roomMetrics.length > 0 && (
              <div className="glass-card rounded-[24px] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Teploty a vlhkost v místnostech
                  </h3>
                  <span className="text-[11px] text-zinc-500">{roomMetrics.length} místností</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {roomMetrics.map(({ area, temp, humidity, climate }) => (
                    <div
                      key={area.area_id}
                      onClick={() => {
                        if (climate) setSelectedClimateId(climate.entity_id);
                      }}
                      className={clsx(
                        'rounded-2xl border border-white/8 bg-black/30 px-3 py-2.5 transition-colors',
                        climate && 'cursor-pointer hover:border-[#ff6b1a]/40',
                      )}
                    >
                      <div className="truncate text-xs font-semibold text-zinc-300">
                        {area.name}
                      </div>
                      <div className="telemetry-num mt-1 flex items-center justify-between text-xs">
                        <span className="font-bold text-zinc-100">
                          {temp !== null ? `${temp.toFixed(1)} °C` : '—'}
                        </span>
                        {humidity !== null && (
                          <span className="inline-flex items-center gap-0.5 text-sky-300/90">
                            <Droplets className="h-3 w-3" />
                            {Math.round(humidity)} %
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT BLOCK: Air Purifier (Core 200S / fan.*) */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="glass-card relative flex flex-1 flex-col justify-between overflow-hidden rounded-[26px] p-5">
              {/* Ambient purifier aura */}
              <div
                aria-hidden="true"
                className={clsx(
                  'pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full blur-3xl transition-opacity duration-500',
                  isFanOn ? 'opacity-100' : 'opacity-0',
                )}
                style={{
                  background:
                    'radial-gradient(circle, rgba(34, 197, 94, 0.2) 0%, rgba(56, 189, 248, 0.08) 55%, transparent 75%)',
                }}
              />

              {/* Header */}
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Čištění vzduchu
                  </span>
                  <h3 className="mt-0.5 text-lg font-bold tracking-tight text-zinc-50">
                    {activeFan ? getEntityFriendlyName(activeFan) : 'Čistička Core 200S'}
                  </h3>
                  {fans.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {fans.map((f) => (
                        <button
                          key={f.entity_id}
                          type="button"
                          onClick={() => setSelectedFanId(f.entity_id)}
                          className={clsx(
                            'rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer',
                            activeFan?.entity_id === f.entity_id
                              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                              : 'border-white/10 bg-white/[0.04] text-zinc-400',
                          )}
                        >
                          {getEntityFriendlyName(f)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {activeFan && (
                  <button
                    type="button"
                    onClick={() => void toggleEntity(activeFan.entity_id)}
                    className={clsx(
                      'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-all cursor-pointer active:scale-95',
                      isFanOn
                        ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200 shadow-[0_0_24px_rgba(34,197,94,0.28)]'
                        : 'border-white/12 bg-white/[0.05] text-zinc-400 hover:border-white/25 hover:text-white',
                    )}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>{isFanOn ? 'ZAPNUTA' : 'VYPNUTA'}</span>
                  </button>
                )}
              </div>

              {activeFan ? (
                <>
                  {/* Animated Airflow & Turbine Visualization */}
                  <div className="relative z-10 my-5 flex flex-col items-center justify-center">
                    <div className="relative flex h-44 w-44 items-center justify-center">
                      {/* Animated concentric airflow rings */}
                      <div
                        className={clsx(
                          'absolute inset-0 rounded-full border border-dashed transition-all duration-700',
                          isFanOn
                            ? 'border-emerald-400/35 animate-spin [animation-duration:18s]'
                            : 'border-white/10',
                        )}
                      />
                      <div
                        className={clsx(
                          'absolute inset-4 rounded-full border transition-all duration-700',
                          isFanOn
                            ? 'border-emerald-400/30 shadow-[0_0_32px_rgba(34,197,94,0.18)] animate-pulse'
                            : 'border-white/8',
                        )}
                      />

                      {/* Turbine core */}
                      <div
                        className={clsx(
                          'relative flex h-28 w-28 flex-col items-center justify-center rounded-full border transition-all',
                          isFanOn
                            ? 'border-emerald-400/45 bg-gradient-to-b from-emerald-950/60 to-zinc-950/90'
                            : 'border-white/10 bg-zinc-900/70',
                        )}
                      >
                        <Fan
                          className={clsx(
                            'h-11 w-11 transition-colors',
                            isFanOn ? 'text-emerald-300' : 'text-zinc-600',
                          )}
                          style={
                            isFanOn
                              ? {
                                  animation: `spin ${spinDurationSec.toFixed(2)}s linear infinite`,
                                }
                              : undefined
                          }
                        />
                        <span className="telemetry-num mt-1 text-sm font-bold text-zinc-100">
                          {isFanOn ? `${displayFanPct} %` : 'VYP'}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1 text-xs text-zinc-300">
                      <Wind
                        className={clsx(
                          'h-3.5 w-3.5',
                          isFanOn ? 'text-emerald-400' : 'text-zinc-500',
                        )}
                      />
                      <span>
                        {isFanOn
                          ? `Režim: ${activePreset ?? 'Manuální'} · Výkon ${displayFanPct} %`
                          : 'Čistička je vypnutá'}
                      </span>
                    </div>
                  </div>

                  {/* Speed Slider & Presets */}
                  <div className="relative z-10 space-y-4">
                    <div className="rounded-2xl border border-white/8 bg-black/30 p-3.5">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
                          <Gauge className="h-3.5 w-3.5 text-emerald-400" />
                          Výkon ventilátoru
                        </span>
                        <span className="telemetry-num font-bold text-emerald-300">
                          {displayFanPct} %
                        </span>
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        aria-label="Výkon čističky vzduchu v procentech"
                        value={displayFanPct}
                        onChange={(e) => setFanSliderDraft(Number(e.target.value))}
                        onMouseUp={(e) => {
                          const val = Number((e.target as HTMLInputElement).value);
                          setFanSliderDraft(null);
                          setFanPercentage(activeFan, val);
                        }}
                        onTouchEnd={(e) => {
                          const val = Number((e.target as HTMLInputElement).value);
                          setFanSliderDraft(null);
                          setFanPercentage(activeFan, val);
                        }}
                        onKeyUp={(e) => {
                          const val = Number((e.target as HTMLInputElement).value);
                          setFanSliderDraft(null);
                          setFanPercentage(activeFan, val);
                        }}
                        className="w-full"
                      />

                      <div className="mt-3 grid grid-cols-4 gap-2">
                        {FAN_SPEED_PRESETS.map((pct) => {
                          const active = isFanOn && Math.abs(displayFanPct - pct) <= 4;
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                setFanSliderDraft(null);
                                setFanPercentage(activeFan, pct);
                              }}
                              className={clsx(
                                'telemetry-num rounded-xl border py-1.5 text-xs font-semibold transition-all cursor-pointer active:scale-95',
                                active
                                  ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/25 hover:text-white',
                              )}
                            >
                              {pct} %
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Preset Mode Buttons */}
                    <div>
                      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Režimy čističky
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {presetModes.map((mode) => {
                          const active = isFanOn && activePreset === mode;
                          return (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setFanPreset(activeFan, mode)}
                              className={clsx(
                                'rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer active:scale-95',
                                active
                                  ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100 shadow-[0_0_16px_rgba(34,197,94,0.2)]'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/25 hover:text-white',
                              )}
                            >
                              {mode}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="my-auto py-12 text-center text-sm text-zinc-400">
                  V Home Assistantu nebyla nalezena žádná čistička vzduchu (`fan.*`).
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
