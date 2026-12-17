import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Activity,
  Minus,
  Palette,
  Pause,
  Play,
  Plus,
  Power,
  Sun,
  Thermometer,
  Volume2,
  VolumeX,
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
  backlightEntity?: HaEntityState;
  powerEntity?: HaEntityState;
  anchorRect?: DOMRect | null;
  avoidRightSidebar?: boolean;
  onClose: () => void;
}

const COLOR_SWATCHES: Array<{ name: string; rgb: [number, number, number]; hex: string }> = [
  { name: 'Teplá jantarová', rgb: [255, 188, 92], hex: '#ffbc5c' },
  { name: 'Zlatá', rgb: [255, 214, 10], hex: '#ffd60a' },
  { name: 'Oranžová', rgb: [255, 118, 38], hex: '#ff7626' },
  { name: 'Korálová', rgb: [255, 92, 118], hex: '#ff5c76' },
  { name: 'Ledová azurová', rgb: [56, 189, 248], hex: '#38bdf8' },
  { name: 'Královská modrá', rgb: [59, 130, 246], hex: '#3b82f6' },
  { name: 'Smaragdová', rgb: [16, 185, 129], hex: '#10b981' },
  { name: 'Čistá bílá', rgb: [248, 250, 252], hex: '#f8fafc' },
];

const HVAC_LABELS: Record<string, string> = {
  heat: 'Topení',
  cool: 'Chlazení',
  auto: 'Auto',
  heat_cool: 'Auto',
  dry: 'Odvlhčení',
  fan_only: 'Ventilátor',
  off: 'Vypnuto',
};

function rgbToHex([r, g, b]: [number, number, number]): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '');
  const num = Number.parseInt(cleaned, 16);
  if (Number.isNaN(num)) return [255, 206, 128];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function formatRelativeCz(iso?: string): string {
  if (!iso) return 'právě teď';
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (Number.isNaN(diffSec)) return 'právě teď';
  if (diffSec < 10) return 'právě teď';
  if (diffSec < 60) return `před ${diffSec} s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `před ${diffMin} min`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `před ${diffHrs} h`;
  return `před ${Math.floor(diffHrs / 24)} d`;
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
    case 'fan':
    case 'input_boolean':
      return entity.state === 'on' ? 'Zapnuto' : 'Vypnuto';
    case 'climate': {
      const action = entity.attributes.hvac_action;
      if (action === 'heating') return 'Právě topí';
      if (action === 'cooling') return 'Právě chladí';
      return HVAC_LABELS[entity.state] ?? entity.state;
    }
    case 'media_player':
      if (entity.state === 'playing') return 'Přehrává';
      if (entity.state === 'paused') return 'Pozastaveno';
      if (entity.state === 'off') return 'Vypnuto';
      return 'Připraveno';
    case 'binary_sensor':
      return entity.state === 'on' ? 'Aktivní / Otevřeno' : 'Neaktivní / Zavřeno';
    default: {
      const unit = entity.attributes.unit_of_measurement;
      return unit ? `${entity.state} ${unit}` : entity.state;
    }
  }
}

/**
 * Tactile VisionOS / Apple Home style capsule slider (height 38–40px)
 * with smooth pointer tracking, luminous fill, and inline telemetry value.
 */
interface CapsuleSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  valueLabel: string;
  icon: React.ReactNode;
  fillStyle?: React.CSSProperties;
  trackBackground?: string;
  showThumbIndicator?: boolean;
  heightClass?: string;
  onDragStart?: () => void;
  onChange: (val: number) => void;
  onCommit: (val: number) => void;
}

const CapsuleSlider: React.FC<CapsuleSliderProps> = ({
  value,
  min,
  max,
  step = 1,
  label,
  valueLabel,
  icon,
  fillStyle,
  trackBackground,
  showThumbIndicator = false,
  heightClass = 'h-10',
  onDragStart,
  onChange,
  onCommit,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const ratio = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  const pct = ratio * 100;

  const valueFromClientX = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return value;
      const clampedRatio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = min + clampedRatio * (max - min);
      const stepped = Math.round(raw / step) * step;
      return Math.max(min, Math.min(max, stepped));
    },
    [max, min, step, value],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    draggingRef.current = true;
    onDragStart?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = valueFromClientX(e.clientX);
    onChange(next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const next = valueFromClientX(e.clientX);
    onChange(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const next = valueFromClientX(e.clientX);
    onCommit(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const bigStep = step * 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(max, value + (e.shiftKey ? bigStep : step));
      onCommit(next);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.max(min, value - (e.shiftKey ? bigStep : step));
      onCommit(next);
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      className={clsx(
        'group relative w-full cursor-pointer touch-none select-none overflow-hidden rounded-2xl border border-white/15 shadow-inner outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sky-400/70',
        heightClass,
      )}
      style={{
        background: trackBackground ?? 'rgba(15, 23, 42, 0.72)',
      }}
    >
      {/* Dynamic luminous fill bar */}
      {!trackBackground && (
        <div
          className="pointer-events-none absolute inset-y-0 left-0 rounded-2xl transition-[width] duration-75 ease-out"
          style={{
            width: `${Math.max(4, pct)}%`,
            ...fillStyle,
          }}
        >
          {/* Specular leading highlight bar */}
          <span className="absolute inset-y-1.5 right-1.5 w-1 rounded-full bg-white/80 shadow-[0_0_8px_rgba(255,255,255,0.85)]" />
        </div>
      )}

      {/* Tactile thumb pill for full-gradient tracks (like Color Temperature) */}
      {showThumbIndicator && (
        <div
          className="pointer-events-none absolute top-1 bottom-1 w-3.5 -translate-x-1/2 rounded-full border-2 border-white bg-[#070b14]/55 shadow-[0_0_12px_rgba(0,0,0,0.7)] backdrop-blur-sm transition-[left] duration-75 ease-out"
          style={{ left: `${Math.max(3, Math.min(97, pct))}%` }}
        />
      )}

      {/* Inline icon, label, and tabular telemetry value */}
      <div className="pointer-events-none relative z-10 flex h-full items-center justify-between px-3.5">
        <span
          className={clsx(
            'flex items-center gap-2 text-xs font-semibold',
            trackBackground ? 'text-slate-950 drop-shadow-[0_1px_1px_rgba(255,255,255,0.55)]' : 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]',
          )}
        >
          {icon}
          <span>{label}</span>
        </span>
        <span
          className={clsx(
            'telemetry-num rounded-md px-1.5 py-0.5 text-xs font-bold',
            trackBackground
              ? 'bg-[#050912]/72 text-white backdrop-blur-sm'
              : 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]',
          )}
        >
          {valueLabel}
        </span>
      </div>
    </div>
  );
};

interface LightControlSectionProps {
  entity: HaEntityState;
  pinId: string;
  sectionTitle?: string;
  showSectionHeader?: boolean;
  defaultColorTab?: boolean;
}

const LightControlSection: React.FC<LightControlSectionProps> = ({
  entity,
  pinId,
  sectionTitle,
  showSectionHeader = false,
  defaultColorTab = false,
}) => {
  const { callService } = useDashboard();
  const isOn = entity.state === 'on';
  const capabilities = useMemo(
    () => entity.capabilities ?? getLightCapabilities(entity.attributes),
    [entity],
  );

  const inferLightTab = useCallback((): 'white' | 'color' => {
    if (capabilities.supportsColor && !capabilities.supportsColorTemp) return 'color';
    if (!capabilities.supportsColor) return 'white';
    const mode = entity.attributes.color_mode;
    if (mode === 'rgb' || mode === 'rgbw' || mode === 'rgbww' || mode === 'hs' || mode === 'xy') {
      return 'color';
    }
    if (Array.isArray(entity.attributes.rgb_color) && !entity.attributes.color_temp_kelvin) {
      return 'color';
    }
    return defaultColorTab ? 'color' : 'white';
  }, [
    capabilities.supportsColor,
    capabilities.supportsColorTemp,
    defaultColorTab,
    entity.attributes.color_mode,
    entity.attributes.color_temp_kelvin,
    entity.attributes.rgb_color,
  ]);

  const [lightTab, setLightTab] = useState<'white' | 'color'>(inferLightTab);

  useEffect(() => {
    setLightTab(inferLightTab());
  }, [pinId, entity.entity_id]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const [brightnessPct, setBrightnessPct] = useState(serverBrightnessPct);
  const [kelvin, setKelvin] = useState(serverKelvin);
  const draggingRef = useRef<'brightness' | 'kelvin' | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (draggingRef.current !== 'brightness') {
      setBrightnessPct(serverBrightnessPct);
    }
  }, [serverBrightnessPct]);

  useEffect(() => {
    if (draggingRef.current !== 'kelvin') {
      setKelvin(serverKelvin);
    }
  }, [serverKelvin]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const scheduleLightService = useCallback((fn: () => void, immediate = false) => {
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
      }, 90);
    }
  }, []);

  const handleToggle = () => {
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
    const brightness = Math.max(1, Math.min(255, Math.round((nextPct / 100) * 255)));
    scheduleLightService(() => {
      void callService(
        {
          domain: 'light',
          service: 'turn_on',
          target: { entity_id: entity.entity_id },
          serviceData: { brightness },
        },
        {
          state: 'on',
          attributes: { ...entity.attributes, brightness },
        },
      );
    }, immediate);
  };

  const commitKelvin = (nextKelvin: number, immediate = false) => {
    setKelvin(nextKelvin);
    setLightTab('white');
    scheduleLightService(() => {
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
    setLightTab('color');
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

  const currentRgb = getLightRgbColor(entity);
  const currentHex = rgbToHex(currentRgb);
  const [lr, lg, lb] = currentRgb;

  const brightnessFillStyle: React.CSSProperties = isOn
    ? {
        background: `linear-gradient(90deg, rgba(${lr}, ${lg}, ${lb}, 0.42) 0%, rgba(${lr}, ${lg}, ${lb}, 0.78) 100%)`,
        boxShadow: `0 0 22px -6px rgba(${lr}, ${lg}, ${lb}, 0.65)`,
      }
    : {
        background: 'linear-gradient(90deg, rgba(226, 232, 240, 0.16) 0%, rgba(248, 250, 252, 0.28) 100%)',
      };

  const hasBothWhiteAndColor = Boolean(
    capabilities.supportsColorTemp && capabilities.supportsColor,
  );

  const friendlyName = getEntityFriendlyName(entity);

  return (
    <div
      className={clsx(
        'space-y-2.5',
        showSectionHeader && 'rounded-2xl border border-white/10 bg-slate-950/45 p-3',
      )}
    >
      {showSectionHeader && (
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full border border-white/25 transition-colors"
                style={{
                  backgroundColor: isOn ? `rgb(${lr}, ${lg}, ${lb})` : 'rgba(148, 163, 184, 0.3)',
                  boxShadow: isOn ? `0 0 8px rgba(${lr}, ${lg}, ${lb}, 0.7)` : undefined,
                }}
              />
              <span className="truncate text-xs font-semibold text-slate-100">
                {sectionTitle ?? friendlyName}
              </span>
            </div>
            <p className="telemetry-num mt-0.5 truncate text-[10px] text-slate-400">
              {friendlyName} • {getEntitySubtitle(entity)}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isOn}
            aria-label={isOn ? `Vypnout ${sectionTitle ?? friendlyName}` : `Zapnout ${sectionTitle ?? friendlyName}`}
            onClick={handleToggle}
            className={clsx(
              'relative inline-flex h-5.5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-all duration-200',
              !isOn && 'border-white/15 bg-slate-800/90',
            )}
            style={
              isOn
                ? {
                    backgroundColor: `rgba(${lr}, ${lg}, ${lb}, 0.82)`,
                    borderColor: `rgba(${lr}, ${lg}, ${lb}, 0.95)`,
                    boxShadow: `0 0 12px -2px rgba(${lr}, ${lg}, ${lb}, 0.6)`,
                  }
                : undefined
            }
          >
            <span
              className={clsx(
                'inline-block h-3.5 w-3.5 rounded-full bg-white shadow-md transition-transform duration-200',
                isOn ? 'translate-x-5' : 'translate-x-1',
              )}
            />
          </button>
        </div>
      )}

      {/* Tactile Capsule Brightness Slider */}
      {capabilities.supportsBrightness && (
        <CapsuleSlider
          value={brightnessPct}
          min={1}
          max={100}
          step={1}
          label="Jas"
          valueLabel={`${brightnessPct} %`}
          icon={<Sun className="h-4 w-4" />}
          fillStyle={brightnessFillStyle}
          heightClass={showSectionHeader ? 'h-9' : 'h-10'}
          onDragStart={() => {
            draggingRef.current = 'brightness';
          }}
          onChange={(v) => commitBrightness(v, false)}
          onCommit={(v) => {
            draggingRef.current = null;
            commitBrightness(v, true);
          }}
        />
      )}

      {/* Segmented Mode Control: Bílá | Barvy */}
      {hasBothWhiteAndColor && (
        <div
          role="tablist"
          aria-label={`Režim barvy světla: ${sectionTitle ?? friendlyName}`}
          className="grid grid-cols-2 rounded-xl border border-white/10 bg-slate-950/65 p-0.5 shadow-inner"
        >
          <button
            type="button"
            role="tab"
            aria-selected={lightTab === 'white'}
            onClick={() => setLightTab('white')}
            className={clsx(
              'flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-xs font-semibold transition-all cursor-pointer',
              lightTab === 'white'
                ? 'bg-white/14 text-white shadow-sm ring-1 ring-white/20'
                : 'text-slate-400 hover:text-slate-200',
            )}
          >
            <Thermometer className="h-3.5 w-3.5" />
            <span>Bílá</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={lightTab === 'color'}
            onClick={() => setLightTab('color')}
            className={clsx(
              'flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-xs font-semibold transition-all cursor-pointer',
              lightTab === 'color'
                ? 'bg-white/14 text-white shadow-sm ring-1 ring-white/20'
                : 'text-slate-400 hover:text-slate-200',
            )}
          >
            <Palette className="h-3.5 w-3.5" />
            <span>Barvy</span>
          </button>
        </div>
      )}

      {/* WHITE MODE: Tactile Kelvin Capsule Slider + Presets */}
      {capabilities.supportsColorTemp && (!hasBothWhiteAndColor || lightTab === 'white') && (
        <div className="space-y-2">
          <CapsuleSlider
            value={Math.max(
              capabilities.minColorTempKelvin,
              Math.min(capabilities.maxColorTempKelvin, kelvin),
            )}
            min={capabilities.minColorTempKelvin}
            max={capabilities.maxColorTempKelvin}
            step={50}
            label="Teplota bílé"
            valueLabel={`${kelvin} K`}
            icon={<Thermometer className="h-4 w-4" />}
            trackBackground="linear-gradient(90deg, #ff9636 0%, #ffd89b 42%, #f8fafc 74%, #bae6fd 100%)"
            showThumbIndicator
            heightClass={showSectionHeader ? 'h-9' : 'h-10'}
            onDragStart={() => {
              draggingRef.current = 'kelvin';
            }}
            onChange={(v) => commitKelvin(v, false)}
            onCommit={(v) => {
              draggingRef.current = null;
              commitKelvin(v, true);
            }}
          />
          <div className="grid grid-cols-3 gap-1.5">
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
                    'rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-all cursor-pointer active:scale-95',
                    active
                      ? 'border-white/30 bg-white/14 text-white'
                      : 'border-white/10 bg-slate-950/45 text-slate-400 hover:border-white/20 hover:text-slate-100',
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* COLOR MODE: Curated Swatches + Custom Color Picker */}
      {capabilities.supportsColor && (!hasBothWhiteAndColor || lightTab === 'color') && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Rychlé barvy</span>
            <label className="relative flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/60 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-white/30 hover:text-white">
              <span
                className="h-3 w-3 rounded-full border border-white/40"
                style={{ backgroundColor: currentHex }}
              />
              <span>Vlastní</span>
              <input
                type="color"
                value={currentHex}
                onChange={(e) => commitRgbColor(hexToRgb(e.target.value))}
                aria-label={`Vybrat vlastní RGB barvu (${sectionTitle ?? friendlyName})`}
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
                    'h-7.5 w-full rounded-xl border transition-transform hover:scale-110 active:scale-95 cursor-pointer',
                    isMatch ? 'border-white ring-2 ring-white/60 scale-105' : 'border-white/20',
                  )}
                  style={{
                    backgroundColor: swatch.hex,
                    boxShadow: isMatch ? `0 0 14px ${swatch.hex}99` : undefined,
                  }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const DevicePopover: React.FC<DevicePopoverProps> = ({
  pin,
  entity,
  backlightEntity,
  powerEntity,
  anchorRect,
  avoidRightSidebar = false,
  onClose,
}) => {
  const { callService } = useDashboard();
  const cardRef = useRef<HTMLDivElement | null>(null);

  const label = pin.label?.trim() || getEntityFriendlyName(entity);
  const isDualLight = Boolean(
    entity.domain === 'light' && backlightEntity && backlightEntity.domain === 'light',
  );
  const isMainOn = entity.state === 'on';
  const isBacklightOn = Boolean(backlightEntity && backlightEntity.state === 'on');
  const isOn = isDualLight ? isMainOn || isBacklightOn : isMainOn;

  const serverVolumePct = useMemo(() => {
    if (typeof entity.attributes.volume_level === 'number') {
      return Math.max(0, Math.min(100, Math.round(entity.attributes.volume_level * 100)));
    }
    return 40;
  }, [entity.attributes.volume_level]);

  const [volumePct, setVolumePct] = useState(serverVolumePct);
  const draggingSliderRef = useRef<'volume' | null>(null);
  const debounceRef = useRef<number | null>(null);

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

  // Non-blocking outside-click & Escape dismissal (keeps 3D floorplan vivid & unobstructed!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (cardRef.current && target && !cardRef.current.contains(target)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onPointerDown);
    }, 10);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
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
      }, 90);
    }
  }, []);

  // Smart non-overlapping floating position near the selected pin (avoids right floating sidebar)
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties | undefined>(undefined);
  const [isDockedFallback, setIsDockedFallback] = useState(false);

  useLayoutEffect(() => {
    const computePosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (!anchorRect || vw < 640) {
        setIsDockedFallback(true);
        setPopoverStyle(undefined);
        return;
      }

      const cardW = isDualLight ? 348 : 332;
      const cardH = cardRef.current?.offsetHeight || (isDualLight ? 480 : 340);
      const margin = 16;
      const topSafe = vw >= 1024 ? 86 : margin;
      const rightSafe = avoidRightSidebar && vw >= 1024 ? (vw >= 1280 ? 426 : 400) : margin;
      const gap = 18;

      let left = anchorRect.right + gap;
      if (left + cardW > vw - rightSafe) {
        left = anchorRect.left - cardW - gap;
      }
      if (left < margin) {
        left = Math.max(margin, Math.min(vw - rightSafe - cardW, anchorRect.left - cardW / 2 + anchorRect.width / 2));
      }

      let top = anchorRect.top + anchorRect.height / 2 - cardH / 2;
      top = Math.max(topSafe, Math.min(vh - cardH - margin, top));

      setIsDockedFallback(false);
      setPopoverStyle({
        position: 'fixed',
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        width: `${cardW}px`,
      });
    };

    computePosition();
    window.addEventListener('resize', computePosition);
    return () => window.removeEventListener('resize', computePosition);
  }, [anchorRect, avoidRightSidebar, entity.domain, isDualLight]);

  // Master light toggle (supports 2-in-1 combined pins)
  const handleLightToggle = () => {
    if (isDualLight && backlightEntity) {
      if (isMainOn || isBacklightOn) {
        if (isMainOn) {
          void callService(
            {
              domain: 'light',
              service: 'turn_off',
              target: { entity_id: entity.entity_id },
            },
            { state: 'off' },
          );
        }
        if (isBacklightOn) {
          void callService(
            {
              domain: 'light',
              service: 'turn_off',
              target: { entity_id: backlightEntity.entity_id },
            },
            { state: 'off' },
          );
        }
      } else {
        void callService(
          {
            domain: 'light',
            service: 'turn_on',
            target: { entity_id: entity.entity_id },
          },
          { state: 'on' },
        );
      }
      return;
    }

    const nextOn = !isMainOn;
    void callService(
      {
        domain: 'light',
        service: nextOn ? 'turn_on' : 'turn_off',
        target: { entity_id: entity.entity_id },
      },
      { state: nextOn ? 'on' : 'off' },
    );
  };

  const handleSimpleToggle = () => {
    const nextOn = !isMainOn;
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

  const activeHeaderEntity =
    isDualLight && !isMainOn && isBacklightOn && backlightEntity ? backlightEntity : entity;
  const currentRgb = getLightRgbColor(activeHeaderEntity);
  const [lr, lg, lb] = currentRgb;

  const headerSubtitle = useMemo(() => {
    if (!isDualLight || !backlightEntity) {
      return getEntitySubtitle(entity);
    }
    if (!isMainOn && !isBacklightOn) return 'Zhasnuto';
    const parts: string[] = [];
    if (isMainOn) {
      const pct =
        typeof entity.attributes.brightness === 'number'
          ? ` ${Math.round((entity.attributes.brightness / 255) * 100)} %`
          : '';
      parts.push(`Hlavní${pct}`);
    }
    if (isBacklightOn) {
      const pct =
        typeof backlightEntity.attributes.brightness === 'number'
          ? ` ${Math.round((backlightEntity.attributes.brightness / 255) * 100)} %`
          : '';
      parts.push(`RGB${pct}`);
    }
    return parts.join(' • ');
  }, [backlightEntity, entity, isBacklightOn, isDualLight, isMainOn]);

  const isHeaderToggleable =
    entity.domain === 'light' ||
    entity.domain === 'switch' ||
    entity.domain === 'fan' ||
    entity.domain === 'input_boolean';

  const iconAccentStyle: React.CSSProperties | undefined =
    entity.domain === 'light' && isOn
      ? {
          backgroundColor: `rgba(${lr}, ${lg}, ${lb}, 0.2)`,
          borderColor: `rgba(${lr}, ${lg}, ${lb}, 0.55)`,
          color: `rgb(${lr}, ${lg}, ${lb})`,
          boxShadow: `0 0 18px -4px rgba(${lr}, ${lg}, ${lb}, 0.6)`,
        }
      : undefined;

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={`Ovládání: ${label}`}
      style={popoverStyle}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className={clsx(
        'glass-popover animate-spatial-in relative z-50 max-h-[calc(100vh-32px)] overflow-y-auto overflow-x-hidden rounded-2xl p-4 text-slate-100',
        isDockedFallback &&
          'fixed bottom-4 left-4 right-4 sm:left-5 sm:right-auto sm:bottom-5 sm:w-[344px]',
      )}
    >
      {/* Dynamic subtle ambient top glow synced to the active light's color */}
      {entity.domain === 'light' && isOn && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-14 left-1/2 h-28 w-64 -translate-x-1/2 rounded-full blur-2xl transition-colors duration-500"
          style={{
            background: `radial-gradient(circle, rgba(${lr}, ${lg}, ${lb}, 0.34) 0%, transparent 72%)`,
          }}
        />
      )}

      {/* Compact Header with inline power switch & close button */}
      <div className="relative z-10 flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all duration-300',
              entity.domain === 'light' && isOn
                ? ''
                : isOn || isMediaPlaying
                  ? 'border-sky-400/45 bg-sky-400/15 text-sky-300'
                  : 'border-white/12 bg-slate-900/75 text-slate-400',
            )}
            style={iconAccentStyle}
          >
            <PinIcon icon={pin.icon} entity={entity} className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-slate-50">{label}</h3>
            <p className="telemetry-num truncate text-[11px] text-slate-400">
              {headerSubtitle}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isHeaderToggleable && (
            <button
              type="button"
              role="switch"
              aria-checked={isOn}
              aria-label={isOn ? `Vypnout ${label}` : `Zapnout ${label}`}
              onClick={entity.domain === 'light' ? handleLightToggle : handleSimpleToggle}
              className={clsx(
                'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-all duration-200',
                !isOn && 'border-white/15 bg-slate-800/90',
              )}
              style={
                isOn
                  ? entity.domain === 'light'
                    ? {
                        backgroundColor: `rgba(${lr}, ${lg}, ${lb}, 0.82)`,
                        borderColor: `rgba(${lr}, ${lg}, ${lb}, 0.95)`,
                        boxShadow: `0 0 14px -2px rgba(${lr}, ${lg}, ${lb}, 0.65)`,
                      }
                    : {
                        backgroundColor: 'rgba(16, 185, 129, 0.85)',
                        borderColor: 'rgba(52, 211, 153, 0.9)',
                      }
                  : undefined
              }
            >
              <span
                className={clsx(
                  'inline-block h-4 w-4 rounded-full bg-white shadow-md transition-transform duration-200',
                  isOn ? 'translate-x-5.5' : 'translate-x-1',
                )}
              />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít ovládání"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-slate-400 transition-colors hover:border-white/15 hover:bg-white/8 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="relative z-10 mt-3.5 space-y-3">
        {/* LIGHT CONTROLS (single or 2-in-1 Main + Backlight) */}
        {entity.domain === 'light' && (
          isDualLight && backlightEntity ? (
            <div className="space-y-3">
              <LightControlSection
                entity={entity}
                pinId={pin.id}
                sectionTitle="Hlavní světlo"
                showSectionHeader
              />
              <LightControlSection
                entity={backlightEntity}
                pinId={pin.id}
                sectionTitle="Backlight (podsvícení)"
                showSectionHeader
                defaultColorTab
              />
            </div>
          ) : (
            <LightControlSection entity={entity} pinId={pin.id} />
          )
        )}

        {/* SWITCH / OUTLET / FAN DETAILS */}
        {(entity.domain === 'switch' || entity.domain === 'fan' || entity.domain === 'input_boolean') && (
          <div className="space-y-2.5">
            {livePowerWatts !== null ? (
              <div className="flex items-center justify-between rounded-xl border border-sky-400/20 bg-sky-950/25 px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs text-sky-200">
                  <Zap className="h-4 w-4 text-sky-300" />
                  <span>Aktuální příkon</span>
                </div>
                <span className="telemetry-num text-base font-bold text-sky-100">
                  {Math.round(livePowerWatts)} W
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/45 px-3.5 py-2.5 text-xs text-slate-400">
                <span>Aktualizováno</span>
                <span className="telemetry-num text-slate-300">
                  {formatRelativeCz(entity.last_updated)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* CLIMATE CONTROLS */}
        {entity.domain === 'climate' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/50 px-3.5 py-3">
              <div>
                <div className="text-[11px] text-slate-400">Aktuální teplota</div>
                <div className="telemetry-num text-lg font-bold text-slate-50">
                  {typeof currentTemp === 'number' ? `${currentTemp.toFixed(1)} °C` : '—'}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleClimateStep(-tempStep)}
                  disabled={targetTemp <= minTemp}
                  aria-label="Snížit cílovou teplotu"
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-900/80 text-slate-200 transition-colors hover:border-white/30 hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <div className="min-w-[60px] text-center">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Cíl</div>
                  <div className="telemetry-num text-sm font-bold text-amber-300">
                    {targetTemp.toFixed(1)} °C
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleClimateStep(tempStep)}
                  disabled={targetTemp >= maxTemp}
                  aria-label="Zvýšit cílovou teplotu"
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-900/80 text-slate-200 transition-colors hover:border-white/30 hover:text-white disabled:opacity-40 cursor-pointer"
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
                      'flex-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                      active
                        ? 'border-amber-400/50 bg-amber-500/18 text-amber-100'
                        : 'border-white/10 bg-slate-950/45 text-slate-400 hover:border-white/20 hover:text-slate-100',
                    )}
                  >
                    {HVAC_LABELS[mode] ?? mode}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* MEDIA PLAYER CONTROLS */}
        {entity.domain === 'media_player' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 bg-slate-950/50 px-3.5 py-2.5">
              <div className="truncate text-xs font-semibold text-slate-100">
                {entity.attributes.media_title || entity.attributes.app_name || 'Nic se nepřehrává'}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-400">
                {[entity.attributes.media_artist, entity.attributes.app_name]
                  .filter(Boolean)
                  .join(' • ') || getEntitySubtitle(entity)}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleMediaPower}
                aria-label={isMediaOn ? 'Vypnout přehrávač' : 'Zapnout přehrávač'}
                className={clsx(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer',
                  isMediaOn
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                    : 'border-white/12 bg-slate-900/70 text-slate-400 hover:text-white',
                )}
              >
                <Power className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleMediaPlayPause}
                className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/18 px-3 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/28 cursor-pointer"
              >
                {isMediaPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isMediaPlaying ? 'Pozastavit' : 'Přehrát'}</span>
              </button>

              <button
                type="button"
                onClick={handleMediaMute}
                aria-label={isMuted ? 'Zapnout zvuk' : 'Ztlumit zvuk'}
                className={clsx(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer',
                  isMuted
                    ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                    : 'border-white/12 bg-slate-900/70 text-slate-300 hover:text-white',
                )}
              >
                {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>

            <CapsuleSlider
              value={volumePct}
              min={0}
              max={100}
              step={1}
              heightClass="h-9"
              label="Hlasitost"
              valueLabel={`${volumePct} %`}
              icon={isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              fillStyle={{
                background: 'linear-gradient(90deg, rgba(56, 189, 248, 0.38) 0%, rgba(56, 189, 248, 0.72) 100%)',
              }}
              onDragStart={() => {
                draggingSliderRef.current = 'volume';
              }}
              onChange={(v) => commitVolume(v, false)}
              onCommit={(v) => {
                draggingSliderRef.current = null;
                commitVolume(v, true);
              }}
            />
          </div>
        )}

        {/* SENSOR / BINARY SENSOR READOUT */}
        {(entity.domain === 'sensor' || entity.domain === 'binary_sensor') && (
          <div className="rounded-xl border border-white/10 bg-slate-950/50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Activity className="h-4 w-4 text-sky-300" />
                <span>Aktuální hodnota</span>
              </div>
              <div className="telemetry-num text-base font-bold text-slate-50">
                {entity.domain === 'binary_sensor'
                  ? entity.state === 'on'
                    ? 'Aktivní'
                    : 'Neaktivní'
                  : `${entity.state}${entity.attributes.unit_of_measurement ? ` ${entity.attributes.unit_of_measurement}` : ''}`}
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-white/8 pt-2 text-[11px] text-slate-400">
              <span>Poslední aktualizace</span>
              <span className="telemetry-num text-slate-300">
                {formatRelativeCz(entity.last_updated)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
