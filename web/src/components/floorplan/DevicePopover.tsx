import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Activity,
  Flame,
  Minus,
  Palette,
  Pause,
  Play,
  Plus,
  Power,
  Snowflake,
  Sun,
  Thermometer,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  getEntityFriendlyName,
  getLightCapabilities,
  type FloorplanPin,
  type HaEntityState,
} from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';
import { getLightRgbColor } from './LightGlowLayer';
import { PinIcon } from './DevicePin';

export interface DevicePopoverProps {
  pin: FloorplanPin;
  entity: HaEntityState;
  powerEntity?: HaEntityState;
  anchorRect?: DOMRect | null;
  onClose: () => void;
}

interface ColorSwatch {
  name: string;
  rgb: [number, number, number];
  hex: string;
}

const COLOR_SWATCHES: ColorSwatch[] = [
  { name: 'Teplá jantarová', rgb: [255, 186, 92], hex: '#ffba5c' },
  { name: 'Zlatá', rgb: [250, 204, 21], hex: '#facc15' },
  { name: 'Ohnivá oranžová', rgb: [249, 115, 22], hex: '#f97316' },
  { name: 'Korálová', rgb: [251, 113, 133], hex: '#fb7185' },
  { name: 'Ledová azurová', rgb: [56, 189, 248], hex: '#38bdf8' },
  { name: 'Hluboká modrá', rgb: [59, 130, 246], hex: '#3b82f6' },
  { name: 'Smaragdová', rgb: [16, 185, 129], hex: '#10b981' },
  { name: 'Čistá bílá', rgb: [248, 250, 252], hex: '#f8fafc' },
];

const HVAC_MODE_LABELS: Record<string, string> = {
  heat: 'Topení',
  auto: 'Auto',
  heat_cool: 'Auto',
  cool: 'Chlazení',
  dry: 'Odvlhč.',
  fan_only: 'Ventilátor',
  off: 'Vypnuto',
};

const HVAC_ACTION_LABELS: Record<string, string> = {
  heating: 'Topí',
  cooling: 'Chladí',
  idle: 'Nečinný',
  off: 'Vypnuto',
  drying: 'Odvlhčuje',
  fan: 'Ventiluje',
};

function rgbToHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb
      .map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) || 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 206;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 128;
  return [r, g, b];
}

function formatRelativeTimeCz(isoTimestamp?: string): string {
  if (!isoTimestamp) return 'neznámý čas';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return 'neznámý čas';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 15) return 'právě teď';
  if (diffSec < 60) return `před ${diffSec} s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `před ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `před ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return `před ${diffDays} dny`;
}

function formatBinarySensorState(entity: HaEntityState): string {
  const on = entity.state === 'on';
  switch (entity.attributes.device_class) {
    case 'connectivity':
    case 'running':
      return on ? 'Online' : 'Offline';
    case 'door':
    case 'window':
    case 'garage_door':
    case 'opening':
      return on ? 'Otevřeno' : 'Zavřeno';
    case 'motion':
    case 'occupancy':
    case 'presence':
      return on ? 'Detekováno' : 'Klid';
    case 'plug':
    case 'power':
      return on ? 'Připojeno' : 'Odpojeno';
    default:
      return on ? 'Aktivní' : 'Neaktivní';
  }
}

function getEntitySubtitle(entity: HaEntityState): string {
  if (entity.state === 'unavailable' || entity.state === 'unknown') return 'Nedostupné';
  switch (entity.domain) {
    case 'light': {
      if (entity.state !== 'on') return 'Zhasnuto';
      const pct =
        typeof entity.attributes.brightness === 'number'
          ? Math.round((entity.attributes.brightness / 255) * 100)
          : null;
      return pct !== null ? `Rozsvíceno • ${pct} %` : 'Rozsvíceno';
    }
    case 'switch':
    case 'input_boolean':
    case 'fan':
      return entity.state === 'on' ? 'Zapnuto' : 'Vypnuto';
    case 'media_player':
      if (entity.state === 'playing') return 'Přehrává';
      if (entity.state === 'paused') return 'Pozastaveno';
      if (entity.state === 'idle') return 'Připraveno';
      if (entity.state === 'off' || entity.state === 'standby') return 'Vypnuto';
      return entity.state;
    case 'climate': {
      const action = entity.attributes.hvac_action;
      if (action && HVAC_ACTION_LABELS[action]) return HVAC_ACTION_LABELS[action];
      return HVAC_MODE_LABELS[entity.state] ?? entity.state;
    }
    case 'binary_sensor':
      return formatBinarySensorState(entity);
    default: {
      const unit = entity.attributes.unit_of_measurement;
      return unit ? `${entity.state} ${unit}` : entity.state;
    }
  }
}

export const DevicePopover: React.FC<DevicePopoverProps> = ({
  pin,
  entity,
  powerEntity,
  anchorRect,
  onClose,
}) => {
  const { callService } = useDashboard();
  const cardRef = useRef<HTMLDivElement | null>(null);

  const label = pin.label?.trim() || getEntityFriendlyName(entity);
  const isOn = entity.state === 'on';
  const capabilities = useMemo(
    () => (entity.domain === 'light' ? entity.capabilities ?? getLightCapabilities(entity.attributes) : null),
    [entity],
  );

  // Local slider states for buttery-smooth dragging
  const serverBrightnessPct = useMemo(() => {
    if (typeof entity.attributes.brightness === 'number') {
      return Math.max(1, Math.min(100, Math.round((entity.attributes.brightness / 255) * 100)));
    }
    return isOn ? 100 : 60;
  }, [entity.attributes.brightness, isOn]);

  const serverKelvin = useMemo(() => {
    if (typeof entity.attributes.color_temp_kelvin === 'number') {
      return Math.round(entity.attributes.color_temp_kelvin);
    }
    if (typeof entity.attributes.color_temp === 'number' && entity.attributes.color_temp > 0) {
      return Math.round(1_000_000 / entity.attributes.color_temp);
    }
    return 3000;
  }, [entity.attributes.color_temp_kelvin, entity.attributes.color_temp]);

  const serverVolumePct = useMemo(() => {
    if (typeof entity.attributes.volume_level === 'number') {
      return Math.max(0, Math.min(100, Math.round(entity.attributes.volume_level * 100)));
    }
    return 40;
  }, [entity.attributes.volume_level]);

  const [brightnessPct, setBrightnessPct] = useState(serverBrightnessPct);
  const [kelvin, setKelvin] = useState(serverKelvin);
  const [volumePct, setVolumePct] = useState(serverVolumePct);
  const draggingSliderRef = useRef<'brightness' | 'kelvin' | 'volume' | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (draggingSliderRef.current !== 'brightness') {
      setBrightnessPct(serverBrightnessPct);
    }
  }, [serverBrightnessPct]);

  useEffect(() => {
    if (draggingSliderRef.current !== 'kelvin') {
      setKelvin(serverKelvin);
    }
  }, [serverKelvin]);

  useEffect(() => {
    if (draggingSliderRef.current !== 'volume') {
      setVolumePct(serverVolumePct);
    }
  }, [serverVolumePct]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  // Dismiss on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const scheduleService = useCallback((fn: () => void, immediate = false) => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (immediate) {
      fn();
    } else {
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        fn();
      }, 120);
    }
  }, []);

  // Compute clamped viewport position near the clicked pin
  const popoverStyle = useMemo<React.CSSProperties>(() => {
    if (typeof window === 'undefined' || !anchorRect || window.innerWidth < 640) {
      return {};
    }
    const cardWidth = 336;
    const estimatedHeight = entity.domain === 'light' ? 390 : 270;
    const margin = 16;
    const gap = 14;

    let left = anchorRect.right + gap;
    if (left + cardWidth > window.innerWidth - margin) {
      left = anchorRect.left - cardWidth - gap;
    }
    left = Math.max(margin, Math.min(window.innerWidth - cardWidth - margin, left));

    let top = anchorRect.top + anchorRect.height / 2 - estimatedHeight / 2;
    top = Math.max(72, Math.min(window.innerHeight - estimatedHeight - margin, top));

    return {
      position: 'fixed',
      left: `${Math.round(left)}px`,
      top: `${Math.round(top)}px`,
      width: `${cardWidth}px`,
    };
  }, [anchorRect, entity.domain]);

  const isDockedFallback = Object.keys(popoverStyle).length === 0;

  // Light actions
  const handleLightToggle = () => {
    const nextOn = !isOn;
    void callService(
      {
        domain: 'light',
        service: nextOn ? 'turn_on' : 'turn_off',
        target: { entity_id: entity.entity_id },
      },
      { state: nextOn ? 'on' : 'off' },
    );
  };

  const commitBrightness = (nextPct: number, immediate = false) => {
    setBrightnessPct(nextPct);
    const nextRaw = Math.max(1, Math.min(255, Math.round((nextPct / 100) * 255)));
    scheduleService(() => {
      void callService(
        {
          domain: 'light',
          service: 'turn_on',
          target: { entity_id: entity.entity_id },
          serviceData: { brightness_pct: nextPct },
        },
        {
          state: 'on',
          attributes: { ...entity.attributes, brightness: nextRaw },
        },
      );
    }, immediate);
  };

  const commitKelvin = (nextKelvin: number, immediate = false) => {
    setKelvin(nextKelvin);
    scheduleService(() => {
      void callService(
        {
          domain: 'light',
          service: 'turn_on',
          target: { entity_id: entity.entity_id },
          serviceData: { color_temp_kelvin: nextKelvin },
        },
        {
          state: 'on',
          attributes: {
            ...entity.attributes,
            color_temp_kelvin: nextKelvin,
            rgb_color: undefined,
            color_mode: 'color_temp',
          },
        },
      );
    }, immediate);
  };

  const commitRgbColor = (rgb: [number, number, number]) => {
    void callService(
      {
        domain: 'light',
        service: 'turn_on',
        target: { entity_id: entity.entity_id },
        serviceData: { rgb_color: rgb },
      },
      {
        state: 'on',
        attributes: {
          ...entity.attributes,
          rgb_color: rgb,
          color_mode: 'rgb',
        },
      },
    );
  };

  // Switch / fan / input_boolean toggle
  const handleSimpleToggle = () => {
    const nextOn = !isOn;
    void callService(
      {
        domain: entity.domain,
        service: nextOn ? 'turn_on' : 'turn_off',
        target: { entity_id: entity.entity_id },
      },
      { state: nextOn ? 'on' : 'off' },
    );
  };

  // Climate controls
  const currentTemp = entity.attributes.current_temperature;
  const targetTemp = entity.attributes.temperature ?? currentTemp ?? 21;
  const tempStep = entity.attributes.target_temp_step ?? 0.5;
  const minTemp = entity.attributes.min_temp ?? 15;
  const maxTemp = entity.attributes.max_temp ?? 28;
  const hvacModes = entity.attributes.hvac_modes?.length
    ? entity.attributes.hvac_modes
    : ['heat', 'auto', 'off'];

  const handleClimateStep = (delta: number) => {
    const nextTemp = Math.max(minTemp, Math.min(maxTemp, Math.round((targetTemp + delta) * 10) / 10));
    void callService(
      {
        domain: 'climate',
        service: 'set_temperature',
        target: { entity_id: entity.entity_id },
        serviceData: { temperature: nextTemp },
      },
      {
        attributes: { ...entity.attributes, temperature: nextTemp },
      },
    );
  };

  const handleClimateMode = (mode: string) => {
    void callService(
      {
        domain: 'climate',
        service: 'set_hvac_mode',
        target: { entity_id: entity.entity_id },
        serviceData: { hvac_mode: mode },
      },
      { state: mode },
    );
  };

  // Media controls
  const isMediaOn = entity.state !== 'off' && entity.state !== 'standby' && entity.state !== 'unavailable';
  const isMediaPlaying = entity.state === 'playing';
  const isMuted = Boolean(entity.attributes.is_volume_muted);

  const handleMediaPlayPause = () => {
    void callService(
      {
        domain: 'media_player',
        service: 'media_play_pause',
        target: { entity_id: entity.entity_id },
      },
      { state: isMediaPlaying ? 'paused' : 'playing' },
    );
  };

  const handleMediaPower = () => {
    void callService(
      {
        domain: 'media_player',
        service: isMediaOn ? 'turn_off' : 'turn_on',
        target: { entity_id: entity.entity_id },
      },
      { state: isMediaOn ? 'off' : 'idle' },
    );
  };

  const handleMediaMute = () => {
    const nextMuted = !isMuted;
    void callService(
      {
        domain: 'media_player',
        service: 'volume_mute',
        target: { entity_id: entity.entity_id },
        serviceData: { is_volume_muted: nextMuted },
      },
      {
        attributes: { ...entity.attributes, is_volume_muted: nextMuted },
      },
    );
  };

  const commitVolume = (nextPct: number, immediate = false) => {
    setVolumePct(nextPct);
    const level = Math.round(nextPct) / 100;
    scheduleService(() => {
      void callService(
        {
          domain: 'media_player',
          service: 'volume_set',
          target: { entity_id: entity.entity_id },
          serviceData: { volume_level: level },
        },
        {
          attributes: { ...entity.attributes, volume_level: level, is_volume_muted: false },
        },
      );
    }, immediate);
  };

  // Power readout for switches
  const livePowerWatts = useMemo(() => {
    if (powerEntity) {
      const val = Number.parseFloat(powerEntity.state);
      if (Number.isFinite(val)) {
        const unit = (powerEntity.attributes.unit_of_measurement ?? '').toLowerCase();
        return unit === 'kw' ? val * 1000 : val;
      }
    }
    if (typeof entity.attributes.current_power_w === 'number') {
      return entity.attributes.current_power_w;
    }
    if (typeof entity.attributes.power === 'number') {
      return entity.attributes.power;
    }
    return null;
  }, [entity.attributes.current_power_w, entity.attributes.power, powerEntity]);

  const currentRgb = getLightRgbColor(entity);
  const currentHex = rgbToHex(currentRgb);

  const iconAccentStyle: React.CSSProperties | undefined =
    entity.domain === 'light' && isOn
      ? {
          backgroundColor: `rgba(${currentRgb[0]}, ${currentRgb[1]}, ${currentRgb[2]}, 0.2)`,
          borderColor: `rgba(${currentRgb[0]}, ${currentRgb[1]}, ${currentRgb[2]}, 0.55)`,
          color: `rgb(${currentRgb[0]}, ${currentRgb[1]}, ${currentRgb[2]})`,
        }
      : undefined;

  return (
    <>
      {/* Click-outside backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Popover card */}
      <div
        ref={cardRef}
        role="dialog"
        aria-label={`Ovládání: ${label}`}
        style={popoverStyle}
        onClick={(e) => e.stopPropagation()}
        className={clsx(
          'glass-popover z-50 rounded-2xl p-4 text-slate-100',
          isDockedFallback &&
            'fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[344px]',
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={clsx(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                entity.domain === 'light' && isOn
                  ? ''
                  : isOn || isMediaPlaying
                    ? 'border-cyan-400/45 bg-cyan-400/15 text-cyan-300'
                    : 'border-slate-400/20 bg-slate-800/70 text-slate-400',
              )}
              style={iconAccentStyle}
            >
              <PinIcon icon={pin.icon} entity={entity} className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-100">{label}</h3>
              <p className="truncate text-xs text-slate-400">{getEntitySubtitle(entity)}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít ovládání"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-slate-400 transition-colors hover:border-slate-400/20 hover:bg-slate-800/70 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* LIGHT CONTROLS */}
          {entity.domain === 'light' && capabilities && (
            <>
              {/* Power switch row */}
              <div className="flex items-center justify-between rounded-xl border border-slate-400/12 bg-slate-900/55 px-3 py-2.5">
                <span className="text-xs font-medium text-slate-300">
                  {isOn ? 'Světlo zapnuto' : 'Světlo vypnuto'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  onClick={handleLightToggle}
                  className={clsx(
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200',
                    isOn
                      ? 'border-amber-400/60 bg-amber-500/85'
                      : 'border-slate-500/35 bg-slate-800',
                  )}
                >
                  <span
                    className={clsx(
                      'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200',
                      isOn ? 'translate-x-5.5' : 'translate-x-1',
                    )}
                  />
                </button>
              </div>

              {/* Brightness slider */}
              {capabilities.supportsBrightness && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-slate-300">
                      <Sun className="h-3.5 w-3.5 text-amber-400" />
                      Jas
                    </span>
                    <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                      {brightnessPct} %
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    value={brightnessPct}
                    onPointerDown={() => {
                      draggingSliderRef.current = 'brightness';
                    }}
                    onChange={(e) => commitBrightness(Number(e.target.value), false)}
                    onPointerUp={(e) => {
                      draggingSliderRef.current = null;
                      commitBrightness(Number((e.target as HTMLInputElement).value), true);
                    }}
                    onTouchEnd={(e) => {
                      draggingSliderRef.current = null;
                      commitBrightness(Number((e.target as HTMLInputElement).value), true);
                    }}
                    aria-label="Jas světla"
                    className="w-full"
                    style={{
                      background: `linear-gradient(90deg, rgba(245, 158, 11, 0.9) 0%, rgba(251, 191, 36, 0.9) ${brightnessPct}%, rgba(148, 163, 184, 0.2) ${brightnessPct}%)`,
                    }}
                  />
                </div>
              )}

              {/* Color Temperature Kelvin slider */}
              {capabilities.supportsColorTemp && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-slate-300">
                      <Thermometer className="h-3.5 w-3.5 text-sky-300" />
                      Teplota bílé
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-200 tabular-nums">
                      {kelvin} K
                    </span>
                  </div>
                  <input
                    type="range"
                    min={capabilities.minColorTempKelvin}
                    max={capabilities.maxColorTempKelvin}
                    step={50}
                    value={Math.max(
                      capabilities.minColorTempKelvin,
                      Math.min(capabilities.maxColorTempKelvin, kelvin),
                    )}
                    onPointerDown={() => {
                      draggingSliderRef.current = 'kelvin';
                    }}
                    onChange={(e) => commitKelvin(Number(e.target.value), false)}
                    onPointerUp={(e) => {
                      draggingSliderRef.current = null;
                      commitKelvin(Number((e.target as HTMLInputElement).value), true);
                    }}
                    onTouchEnd={(e) => {
                      draggingSliderRef.current = null;
                      commitKelvin(Number((e.target as HTMLInputElement).value), true);
                    }}
                    aria-label="Teplota bílé v Kelvinech"
                    className="w-full"
                    style={{
                      background:
                        'linear-gradient(90deg, #ff9636 0%, #ffd89b 42%, #f8fafc 72%, #bae6fd 100%)',
                    }}
                  />
                  <div className="flex items-center justify-between gap-1.5 pt-0.5">
                    {[
                      { label: 'Teplá', value: 2700 },
                      { label: 'Neutrální', value: 4000 },
                      { label: 'Denní', value: 5500 },
                    ].map((preset) => {
                      const clamped = Math.max(
                        capabilities.minColorTempKelvin,
                        Math.min(capabilities.maxColorTempKelvin, preset.value),
                      );
                      const active = Math.abs(kelvin - clamped) <= 150 && !entity.attributes.rgb_color;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => commitKelvin(clamped, true)}
                          className={clsx(
                            'flex-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors',
                            active
                              ? 'border-amber-400/55 bg-amber-500/15 text-amber-200'
                              : 'border-slate-400/15 bg-slate-900/50 text-slate-400 hover:border-slate-300/30 hover:text-slate-200',
                          )}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* RGB Color Picker */}
              {capabilities.supportsColor && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-slate-300">
                      <Palette className="h-3.5 w-3.5 text-sky-400" />
                      Barva RGB
                    </span>
                    <label className="relative flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-400/20 bg-slate-900/60 px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-sky-400/50 hover:text-slate-100">
                      <span
                        className="h-3 w-3 rounded-full border border-white/30"
                        style={{ backgroundColor: currentHex }}
                      />
                      <span>Vlastní</span>
                      <input
                        type="color"
                        value={currentHex}
                        onChange={(e) => commitRgbColor(hexToRgb(e.target.value))}
                        aria-label="Vybrat vlastní RGB barvu"
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-8 gap-1.5">
                    {COLOR_SWATCHES.map((swatch) => {
                      const isMatch =
                        Array.isArray(entity.attributes.rgb_color) &&
                        Math.abs(entity.attributes.rgb_color[0] - swatch.rgb[0]) < 18 &&
                        Math.abs(entity.attributes.rgb_color[1] - swatch.rgb[1]) < 18 &&
                        Math.abs(entity.attributes.rgb_color[2] - swatch.rgb[2]) < 18;
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.name}
                          aria-label={`Barva: ${swatch.name}`}
                          onClick={() => commitRgbColor(swatch.rgb)}
                          className={clsx(
                            'h-7 w-full rounded-lg border transition-transform hover:scale-110 active:scale-95',
                            isMatch
                              ? 'border-white ring-2 ring-sky-400/70'
                              : 'border-white/20',
                          )}
                          style={{ backgroundColor: swatch.hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {/* SWITCH / OUTLET / FAN / INPUT_BOOLEAN CONTROLS */}
          {(entity.domain === 'switch' ||
            entity.domain === 'input_boolean' ||
            entity.domain === 'fan') && (
            <>
              <div className="flex items-center justify-between rounded-xl border border-slate-400/12 bg-slate-900/55 px-3.5 py-3">
                <div className="flex items-center gap-2">
                  <Power className={clsx('h-4 w-4', isOn ? 'text-cyan-300' : 'text-slate-500')} />
                  <span className="text-sm font-medium text-slate-200">
                    {isOn ? 'Napájení zapnuto' : 'Napájení vypnuto'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  onClick={handleSimpleToggle}
                  className={clsx(
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200',
                    isOn
                      ? 'border-cyan-400/60 bg-cyan-500/85'
                      : 'border-slate-500/35 bg-slate-800',
                  )}
                >
                  <span
                    className={clsx(
                      'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200',
                      isOn ? 'translate-x-5.5' : 'translate-x-1',
                    )}
                  />
                </button>
              </div>

              {livePowerWatts !== null && (
                <div className="rounded-xl border border-cyan-400/20 bg-gradient-to-br from-cyan-950/35 to-slate-900/65 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-cyan-200/85">
                      <Zap className="h-3.5 w-3.5 text-cyan-400" />
                      Aktuální příkon
                    </span>
                    {powerEntity && (
                      <span className="truncate max-w-[140px] text-[10px] text-slate-400">
                        {getEntityFriendlyName(powerEntity)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-bold tracking-tight text-slate-50 tabular-nums">
                      {livePowerWatts >= 10 ? Math.round(livePowerWatts) : livePowerWatts.toFixed(1)}
                    </span>
                    <span className="font-mono text-xs font-medium text-cyan-300">W</span>
                  </div>
                </div>
              )}
            </>
          )}

          {/* CLIMATE CONTROLS */}
          {entity.domain === 'climate' && (
            <>
              <div className="rounded-xl border border-slate-400/15 bg-slate-900/55 p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Aktuální:{' '}
                    <strong className="font-mono text-slate-200">
                      {typeof currentTemp === 'number' ? `${currentTemp.toFixed(1)} °C` : '—'}
                    </strong>
                  </span>
                  {typeof entity.attributes.current_humidity === 'number' && (
                    <span>
                      Vlhkost:{' '}
                      <strong className="font-mono text-slate-200">
                        {Math.round(entity.attributes.current_humidity)} %
                      </strong>
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleClimateStep(-tempStep)}
                    disabled={targetTemp <= minTemp}
                    aria-label="Snížit cílovou teplotu"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-400/20 bg-slate-800/75 text-slate-200 transition-colors hover:border-sky-400/50 hover:text-sky-300 disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>

                  <div className="text-center">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Cílová teplota
                    </div>
                    <div className="font-mono text-2xl font-bold text-amber-300 tabular-nums">
                      {targetTemp.toFixed(1)} °C
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleClimateStep(tempStep)}
                    disabled={targetTemp >= maxTemp}
                    aria-label="Zvýšit cílovou teplotu"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-400/20 bg-slate-800/75 text-slate-200 transition-colors hover:border-amber-400/50 hover:text-amber-300 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {hvacModes.map((mode) => {
                  const active = entity.state === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleClimateMode(mode)}
                      className={clsx(
                        'flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors',
                        active
                          ? mode === 'heat'
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                            : mode === 'cool'
                              ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                              : 'border-slate-300/45 bg-slate-700/70 text-slate-100'
                          : 'border-slate-400/15 bg-slate-900/55 text-slate-400 hover:border-slate-300/30 hover:text-slate-200',
                      )}
                    >
                      {mode === 'heat' && <Flame className="h-3.5 w-3.5" />}
                      {mode === 'cool' && <Snowflake className="h-3.5 w-3.5" />}
                      {mode === 'auto' && <Wind className="h-3.5 w-3.5" />}
                      <span>{HVAC_MODE_LABELS[mode] ?? mode}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* MEDIA PLAYER CONTROLS */}
          {entity.domain === 'media_player' && (
            <>
              <div className="rounded-xl border border-slate-400/15 bg-slate-900/55 p-3">
                <div className="truncate text-sm font-semibold text-slate-100">
                  {entity.attributes.media_title ||
                    (isMediaOn ? 'Nic se právě nepřehrává' : 'Zařízení je vypnuté')}
                </div>
                {(entity.attributes.media_artist || entity.attributes.app_name || entity.attributes.source) && (
                  <div className="mt-0.5 truncate text-xs text-slate-400">
                    {[entity.attributes.media_artist, entity.attributes.app_name || entity.attributes.source]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMediaPlayPause}
                    disabled={!isMediaOn}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/25 disabled:opacity-40"
                  >
                    {isMediaPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        Pozastavit
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        Přehrát
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleMediaPower}
                    aria-label={isMediaOn ? 'Vypnout přehrávač' : 'Zapnout přehrávač'}
                    className={clsx(
                      'flex h-9 w-9 items-center justify-center rounded-xl border transition-colors',
                      isMediaOn
                        ? 'border-amber-400/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                        : 'border-slate-400/20 bg-slate-800/70 text-slate-400 hover:text-slate-100',
                    )}
                  >
                    <Power className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={handleMediaMute}
                    className="flex items-center gap-1.5 font-medium text-slate-300 transition-colors hover:text-sky-300"
                  >
                    {isMuted ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-sky-400" />
                    )}
                    <span>{isMuted ? 'Ztlumeno' : 'Hlasitost'}</span>
                  </button>
                  <span className="font-mono text-xs font-semibold text-sky-300 tabular-nums">
                    {volumePct} %
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volumePct}
                  disabled={!isMediaOn}
                  onPointerDown={() => {
                    draggingSliderRef.current = 'volume';
                  }}
                  onChange={(e) => commitVolume(Number(e.target.value), false)}
                  onPointerUp={(e) => {
                    draggingSliderRef.current = null;
                    commitVolume(Number((e.target as HTMLInputElement).value), true);
                  }}
                  onTouchEnd={(e) => {
                    draggingSliderRef.current = null;
                    commitVolume(Number((e.target as HTMLInputElement).value), true);
                  }}
                  aria-label="Hlasitost přehrávače"
                  className="w-full"
                />
              </div>
            </>
          )}

          {/* SENSOR / BINARY SENSOR / GENERIC FALLBACK */}
          {entity.domain !== 'light' &&
            entity.domain !== 'switch' &&
            entity.domain !== 'input_boolean' &&
            entity.domain !== 'fan' &&
            entity.domain !== 'climate' &&
            entity.domain !== 'media_player' && (
              <div className="rounded-xl border border-slate-400/15 bg-slate-900/55 p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-sky-400" />
                    Aktuální stav
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {formatRelativeTimeCz(entity.last_updated)}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold text-slate-100">
                    {entity.domain === 'binary_sensor'
                      ? formatBinarySensorState(entity)
                      : entity.state}
                  </span>
                  {entity.attributes.unit_of_measurement && (
                    <span className="font-mono text-sm text-sky-300">
                      {entity.attributes.unit_of_measurement}
                    </span>
                  )}
                </div>
                <div className="mt-2 truncate font-mono text-[10px] text-slate-500">
                  {entity.entity_id}
                </div>
              </div>
            )}
        </div>
      </div>
    </>
  );
};
