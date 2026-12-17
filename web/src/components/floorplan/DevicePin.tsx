import React, { useEffect, useRef } from 'react';
import clsx from 'clsx';
import {
  Fan,
  Lamp,
  Lightbulb,
  Monitor,
  Plug,
  Power,
  Printer,
  SlidersHorizontal,
  Sparkles,
  Speaker,
  Sun,
  Thermometer,
  Tv,
} from 'lucide-react';
import {
  getEntityFriendlyName,
  type FloorplanPin,
  type HaEntityState,
  type PinIconType,
} from '@home-dashboard/shared';
import { getLightRgbColor } from './LightGlowLayer';

export interface DevicePinProps {
  pin: FloorplanPin;
  entity?: HaEntityState;
  backlightEntity?: HaEntityState;
  powerEntity?: HaEntityState;
  showPowerBadge?: boolean;
  pinSizePx?: number;
  labelSizeScale?: number;
  editMode: boolean;
  isSelected: boolean;
  onToggle: () => void;
  onOpenDetail: (rect?: DOMRect) => void;
  onSelectInEditor: () => void;
  onDragStart: (e: React.PointerEvent) => void;
}

const INSTANT_TOGGLE_DOMAINS = new Set(['light', 'switch', 'fan', 'input_boolean']);

export function resolvePinIconComponent(
  icon: PinIconType | undefined,
  entity?: HaEntityState,
): React.ComponentType<{ className?: string }> {
  if (icon && icon !== 'auto') {
    switch (icon) {
      case 'ceiling':
        return Lightbulb;
      case 'lamp':
        return Lamp;
      case 'strip':
        return Sparkles;
      case 'spot':
        return Sun;
      case 'outlet':
        return Plug;
      case 'pc':
        return Monitor;
      case 'tv':
        return Tv;
      case 'speaker':
        return Speaker;
      case 'sensor':
        return Thermometer;
      case 'climate':
        return Thermometer;
      case 'printer':
        return Printer;
      case 'fan':
        return Fan;
    }
  }

  const entityId = entity?.entity_id.toLowerCase() ?? '';
  const domain = entity?.domain ?? '';

  if (entityId.includes('pasek') || entityId.includes('strip') || entityId.includes('ambilight') || entityId.includes('led')) {
    return Sparkles;
  }
  if (entityId.includes('lamp')) {
    return Lamp;
  }
  if (entityId.includes('tiskarna') || entityId.includes('printer')) {
    return Printer;
  }
  if (entityId.includes('pc') || entityId.includes('monitor') || entityId.includes('workstation')) {
    return Monitor;
  }
  if (entityId.includes('tv') || entityId.includes('televiz')) {
    return Tv;
  }
  if (entityId.includes('repro') || entityId.includes('speaker') || entityId.includes('spotify')) {
    return Speaker;
  }
  if (entityId.includes('zasuvka') || entityId.includes('outlet') || entityId.includes('kavovar')) {
    return Plug;
  }

  switch (domain) {
    case 'light':
      return Lightbulb;
    case 'switch':
    case 'input_boolean':
      return Power;
    case 'media_player':
      return Tv;
    case 'climate':
    case 'sensor':
    case 'binary_sensor':
      return Thermometer;
    case 'fan':
      return Fan;
    default:
      return Power;
  }
}

export const PinIcon: React.FC<{
  icon?: PinIconType;
  entity?: HaEntityState;
  className?: string;
}> = ({ icon, entity, className }) => {
  const IconComp = resolvePinIconComponent(icon, entity);
  return <IconComp className={className} />;
};

function parseLivePowerWatts(entity?: HaEntityState, powerEntity?: HaEntityState): number | null {
  if (powerEntity) {
    const parsed = Number.parseFloat(powerEntity.state);
    if (Number.isFinite(parsed)) {
      const unit = (powerEntity.attributes.unit_of_measurement ?? '').toLowerCase();
      return unit === 'kw' ? parsed * 1000 : parsed;
    }
  }
  if (entity) {
    if (typeof entity.attributes.current_power_w === 'number' && Number.isFinite(entity.attributes.current_power_w)) {
      return entity.attributes.current_power_w;
    }
    if (typeof entity.attributes.power === 'number' && Number.isFinite(entity.attributes.power)) {
      return entity.attributes.power;
    }
  }
  return null;
}

function getBrightnessPct(entity?: HaEntityState): number | null {
  if (!entity || entity.state !== 'on') return null;
  if (typeof entity.attributes.brightness === 'number') {
    return Math.max(1, Math.round((entity.attributes.brightness / 255) * 100));
  }
  return null;
}

function getHoverStatusText(
  entity: HaEntityState | undefined,
  powerWatts: number | null,
  backlightEntity?: HaEntityState,
): string {
  if (backlightEntity) {
    const mainOn = entity?.state === 'on';
    const backOn = backlightEntity.state === 'on';
    if (!mainOn && !backOn) {
      const mainUnavail = !entity || entity.state === 'unavailable' || entity.state === 'unknown';
      const backUnavail =
        backlightEntity.state === 'unavailable' || backlightEntity.state === 'unknown';
      return mainUnavail && backUnavail ? 'Nedostupné' : 'Zhasnuto';
    }
    const mainPct = getBrightnessPct(entity);
    const backPct = getBrightnessPct(backlightEntity);
    if (mainOn && backOn) {
      return `Hlavní ${mainPct !== null ? `${mainPct} %` : 'ON'} • RGB ${backPct !== null ? `${backPct} %` : 'ON'}`;
    }
    if (mainOn) {
      return mainPct !== null ? `Hlavní • ${mainPct} %` : 'Hlavní • Rozsvíceno';
    }
    return backPct !== null ? `RGB • ${backPct} %` : 'RGB • Rozsvíceno';
  }

  if (!entity) return 'Entita nenalezena';
  if (entity.state === 'unavailable' || entity.state === 'unknown') return 'Nedostupné';

  if (entity.domain === 'light') {
    if (entity.state !== 'on') return 'Zhasnuto';
    if (typeof entity.attributes.brightness === 'number') {
      return `${Math.round((entity.attributes.brightness / 255) * 100)} %`;
    }
    return 'Rozsvíceno';
  }

  if (entity.domain === 'switch' || entity.domain === 'input_boolean' || entity.domain === 'fan') {
    if (entity.state !== 'on') return 'Vypnuto';
    if (powerWatts !== null && powerWatts >= 0.5) {
      return `${Math.round(powerWatts)} W`;
    }
    return 'Zapnuto';
  }

  if (entity.domain === 'media_player') {
    if (entity.state === 'playing') return entity.attributes.media_title ?? 'Přehrává';
    if (entity.state === 'paused') return 'Pozastaveno';
    if (entity.state === 'idle') return 'Připraveno';
    if (entity.state === 'off' || entity.state === 'standby') return 'Vypnuto';
    return entity.state;
  }

  if (entity.domain === 'climate') {
    const cur = entity.attributes.current_temperature;
    const tgt = entity.attributes.temperature;
    if (typeof cur === 'number' && typeof tgt === 'number') {
      return `${cur.toFixed(1)} °C → ${tgt.toFixed(1)} °C`;
    }
    if (typeof cur === 'number') return `${cur.toFixed(1)} °C`;
    return entity.state === 'off' ? 'Vypnuto' : entity.state;
  }

  const unit = entity.attributes.unit_of_measurement;
  return unit ? `${entity.state} ${unit}` : entity.state;
}

export const DevicePin: React.FC<DevicePinProps> = ({
  pin,
  entity,
  backlightEntity,
  powerEntity,
  showPowerBadge = true,
  pinSizePx = 36,
  labelSizeScale = 1,
  editMode,
  isSelected,
  onToggle,
  onOpenDetail,
  onSelectInEditor,
  onDragStart,
}) => {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const pointerOriginRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerOriginRef.current = null;
  };

  const label =
    pin.label?.trim() ||
    (entity ? getEntityFriendlyName(entity) : backlightEntity ? getEntityFriendlyName(backlightEntity) : pin.entityId);
  const domain = entity?.domain ?? backlightEntity?.domain ?? '';
  const isMainUnavailable = !entity || entity.state === 'unavailable' || entity.state === 'unknown';
  const isBacklightUnavailable =
    !backlightEntity ||
    backlightEntity.state === 'unavailable' ||
    backlightEntity.state === 'unknown';
  const isUnavailable = backlightEntity ? isMainUnavailable && isBacklightUnavailable : isMainUnavailable;

  const isLight = domain === 'light' || Boolean(backlightEntity);
  const isMainLightOn = entity?.domain === 'light' && entity?.state === 'on';
  const isBacklightOn = Boolean(backlightEntity && backlightEntity.state === 'on');
  const isDualOn = isMainLightOn && isBacklightOn;
  const isLightOn = isLight && (isMainLightOn || isBacklightOn);

  const isSwitchLike = domain === 'switch' || domain === 'fan' || domain === 'input_boolean';
  const isSwitchOn = isSwitchLike && entity?.state === 'on';
  const isMediaActive = domain === 'media_player' && (entity?.state === 'playing' || entity?.state === 'on');
  const isClimateActive = domain === 'climate' && entity?.state !== 'off' && !isUnavailable;

  const mainBrightnessPct = getBrightnessPct(entity);
  const backBrightnessPct = getBrightnessPct(backlightEntity);

  const lightPillText = !isLightOn
    ? null
    : isDualOn
      ? 'Hlavní+RGB'
      : isBacklightOn && !isMainLightOn
        ? backBrightnessPct !== null
          ? `RGB • ${backBrightnessPct}%`
          : 'RGB'
        : mainBrightnessPct !== null
          ? `${mainBrightnessPct}%`
          : null;

  const powerWatts = parseLivePowerWatts(entity, powerEntity);
  const showWattChip =
    showPowerBadge &&
    !editMode &&
    isSwitchOn &&
    powerWatts !== null &&
    powerWatts >= 1;

  const [mr, mg, mb] = isMainLightOn ? getLightRgbColor(entity) : [255, 206, 128];
  const [br, bg, bb] = isBacklightOn ? getLightRgbColor(backlightEntity) : [255, 206, 128];

  const [r, g, b] = isMainLightOn ? [mr, mg, mb] : isBacklightOn ? [br, bg, bb] : [255, 206, 128];
  // Lift light icon color slightly toward white so even deep blues stay crisp
  const iconR = Math.round(r + (255 - r) * 0.25);
  const iconG = Math.round(g + (255 - g) * 0.25);
  const iconB = Math.round(b + (255 - b) * 0.25);

  const badgeStyle: React.CSSProperties | undefined = isDualOn
    ? {
        background: `radial-gradient(circle at 38% 34%, rgba(${mr}, ${mg}, ${mb}, 0.52) 0%, rgba(${br}, ${bg}, ${bb}, 0.28) 56%, rgba(11, 17, 30, 0.9) 86%)`,
        borderColor: `rgba(${br}, ${bg}, ${bb}, 0.92)`,
        color: `rgb(${iconR}, ${iconG}, ${iconB})`,
        boxShadow: `0 0 18px rgba(${br}, ${bg}, ${bb}, 0.58), 0 0 8px rgba(${mr}, ${mg}, ${mb}, 0.42), 0 4px 14px rgba(0, 0, 0, 0.58), inset 0 0 0 1.5px rgba(${br}, ${bg}, ${bb}, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.28)`,
      }
    : isLightOn
      ? {
          background: `radial-gradient(circle at 35% 30%, rgba(${r}, ${g}, ${b}, 0.42), rgba(11, 17, 30, 0.88) 78%)`,
          borderColor: `rgba(${r}, ${g}, ${b}, 0.82)`,
          color: `rgb(${iconR}, ${iconG}, ${iconB})`,
          boxShadow: `0 0 18px rgba(${r}, ${g}, ${b}, 0.52), 0 4px 14px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.26)`,
        }
      : isSwitchOn
        ? {
            background: 'radial-gradient(circle at 35% 30%, rgba(16, 185, 129, 0.28), rgba(11, 17, 30, 0.9) 80%)',
            borderColor: 'rgba(56, 189, 248, 0.72)',
            color: '#67e8f9',
            boxShadow: '0 0 16px rgba(56, 189, 248, 0.36), 0 4px 14px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.18)',
          }
        : isMediaActive
          ? {
              background: 'radial-gradient(circle at 35% 30%, rgba(56, 189, 248, 0.3), rgba(11, 17, 30, 0.9) 80%)',
              borderColor: 'rgba(56, 189, 248, 0.7)',
              color: '#7dd3fc',
              boxShadow: '0 0 15px rgba(56, 189, 248, 0.34), 0 4px 14px rgba(0, 0, 0, 0.58)',
            }
          : isClimateActive
            ? {
                background: 'radial-gradient(circle at 35% 30%, rgba(245, 158, 11, 0.28), rgba(11, 17, 30, 0.9) 80%)',
                borderColor: 'rgba(245, 158, 11, 0.65)',
                color: '#fcd34d',
                boxShadow: '0 0 14px rgba(245, 158, 11, 0.3), 0 4px 14px rgba(0, 0, 0, 0.58)',
              }
            : {
                background: 'rgba(15, 23, 42, 0.78)',
                borderColor: isUnavailable ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.26)',
                boxShadow: '0 4px 14px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
              };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editMode) {
      e.stopPropagation();
      onSelectInEditor();
      onDragStart(e);
      return;
    }

    if (e.button !== 0) return;
    e.stopPropagation();
    longPressFiredRef.current = false;
    pointerOriginRef.current = { x: e.clientX, y: e.clientY };

    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      longPressTimerRef.current = null;
      onOpenDetail(buttonRef.current?.getBoundingClientRect());
    }, 450);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editMode || !pointerOriginRef.current) return;
    const dx = e.clientX - pointerOriginRef.current.x;
    const dy = e.clientY - pointerOriginRef.current.y;
    if (Math.hypot(dx, dy) > 6) {
      clearLongPress();
    }
  };

  const handlePointerUp = () => {
    if (!editMode) {
      clearLongPress();
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (editMode) {
      onSelectInEditor();
      return;
    }
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    if (INSTANT_TOGGLE_DOMAINS.has(domain) || Boolean(backlightEntity)) {
      onToggle();
    } else {
      onOpenDetail(buttonRef.current?.getBoundingClientRect());
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (editMode) return;
    e.preventDefault();
    e.stopPropagation();
    clearLongPress();
    onOpenDetail(buttonRef.current?.getBoundingClientRect());
  };

  const handleDetailTriggerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    clearLongPress();
    onOpenDetail(buttonRef.current?.getBoundingClientRect());
  };

  const hoverStatus = getHoverStatusText(entity, powerWatts, backlightEntity);

  const iconSizePx = Math.max(12, Math.round(pinSizePx * 0.48));
  const isCompact = pinSizePx <= 28;
  const isHighLoad = isSwitchOn && powerWatts !== null && powerWatts >= 35;

  const safeLabelScale = Math.max(0.6, Math.min(1.8, labelSizeScale));
  const pinLabelFontPx = Math.round(Math.max(7, Math.min(18, 10 * safeLabelScale)) * 10) / 10;
  const pillBasePx = isCompact ? 8 : 9.5;
  const pillFontPx = Math.round(Math.max(7, Math.min(14, pillBasePx * safeLabelScale)) * 10) / 10;

  return (
    <div
      className={clsx(
        'group absolute -translate-x-1/2 -translate-y-1/2 select-none transition-transform duration-150',
        editMode && isSelected ? 'z-30' : isUnavailable && !editMode ? 'z-[5] hover:z-[25]' : 'z-10 hover:z-[25]',
      )}
      style={{
        left: `${pin.xPercent}%`,
        top: `${pin.yPercent}%`,
      }}
    >
      {/* Subtle slow breathing halo for active high-load power outlets */}
      {!editMode && isHighLoad && (
        <span
          aria-hidden="true"
          className="animate-power-breath pointer-events-none absolute -inset-1.5 rounded-full border border-sky-400/50 bg-sky-400/12 blur-[2px]"
        />
      )}

      {/* Dual outer backlight ring when both main light and RGB backlight are on */}
      {!editMode && isDualOn && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 rounded-full border-2 transition-all duration-300"
          style={{
            borderColor: `rgba(${br}, ${bg}, ${bb}, 0.72)`,
            boxShadow: `0 0 12px rgba(${br}, ${bg}, ${bb}, 0.45)`,
          }}
        />
      )}

      {/* Main interactive circular spatial pin */}
      <button
        ref={buttonRef}
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        aria-label={`${label} – ${hoverStatus}`}
        className={clsx(
          'relative flex items-center justify-center rounded-full border backdrop-blur-md transition-all duration-200 focus:outline-none',
          editMode
            ? 'cursor-grab touch-none active:cursor-grabbing'
            : 'cursor-pointer hover:scale-110 active:scale-95',
          isSelected && editMode && 'ring-2 ring-sky-400 ring-offset-2 ring-offset-[#05080f] scale-110',
          !isLightOn && !isSwitchOn && !isMediaActive && !isClimateActive && 'text-slate-300 hover:text-white hover:border-white/35',
          isUnavailable && !editMode && 'border-dashed opacity-45 scale-90 hover:opacity-90',
        )}
        style={{
          ...badgeStyle,
          width: `${pinSizePx}px`,
          height: `${pinSizePx}px`,
        }}
      >
        <span
          className="flex items-center justify-center"
          style={{ width: `${iconSizePx}px`, height: `${iconSizePx}px` }}
        >
          <PinIcon icon={pin.icon} entity={entity ?? backlightEntity} className="h-full w-full" />
        </span>

        {/* High-contrast frosted brightness / 2-in-1 status pill */}
        {!editMode && lightPillText !== null && (
          <span
            style={{
              fontSize: `${pillFontPx}px`,
              borderColor:
                isDualOn || (isBacklightOn && !isMainLightOn)
                  ? `rgba(${br}, ${bg}, ${bb}, 0.55)`
                  : 'rgba(255, 255, 255, 0.18)',
            }}
            className={clsx(
              'telemetry-num pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border bg-[#050912]/90 px-1.5 py-[2px] font-semibold leading-none shadow-[0_4px_12px_rgba(0,0,0,0.75)] backdrop-blur-md',
              isBacklightOn && !isMainLightOn ? 'text-slate-100' : 'text-amber-100',
            )}
          >
            {lightPillText}
          </span>
        )}
      </button>

      {/* Hover detail trigger (gear/sliders micro-button) in normal mode */}
      {!editMode && (entity || backlightEntity) && (
        <button
          type="button"
          onClick={handleDetailTriggerClick}
          onPointerDown={(e) => e.stopPropagation()}
          title="Detailní ovládání"
          aria-label={`Detailní ovládání: ${label}`}
          className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-white/25 bg-[#070c17]/95 text-slate-200 shadow-lg opacity-0 scale-90 transition-all duration-150 hover:border-sky-400/70 hover:text-sky-300 group-hover:opacity-100 group-hover:scale-100 focus:opacity-100 focus:scale-100 cursor-pointer"
        >
          <SlidersHorizontal className="h-2.5 w-2.5" />
        </button>
      )}

      {/* High-contrast live power pill under active switch/outlet */}
      {showWattChip && (
        <div
          style={{ fontSize: `${pillFontPx}px` }}
          className="telemetry-num pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full border border-sky-400/35 bg-[#050912]/92 px-1.5 py-[2px] font-semibold leading-none text-sky-100 shadow-[0_6px_14px_rgba(0,0,0,0.8)] backdrop-blur-md"
        >
          {Math.round(powerWatts)} W
        </div>
      )}

      {/* Persistent compact label in editMode OR when pin.showLabel is enabled */}
      {(editMode || (pin.showLabel && !showWattChip)) && (
        <div
          style={{ fontSize: `${pinLabelFontPx}px` }}
          className={clsx(
            'pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-md border px-1.5 py-0.5 font-medium leading-tight shadow-md backdrop-blur-md',
            editMode && isSelected
              ? 'border-sky-400/60 bg-sky-950/90 text-sky-100'
              : 'border-white/10 bg-[#080d18]/88 text-slate-200',
          )}
        >
          {label}
        </div>
      )}

      {/* Hover floating tooltip in normal mode */}
      {!editMode && (
        <div className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-400/20 bg-[#080e1c]/95 px-2.5 py-1 text-center shadow-xl backdrop-blur-md opacity-0 translate-y-1 transition-all duration-150 group-hover:opacity-100 group-hover:translate-y-0">
          <div className="text-[11px] font-semibold leading-tight text-slate-100">{label}</div>
          <div className="mt-0.5 font-mono text-[10px] leading-none text-slate-400">{hoverStatus}</div>
        </div>
      )}
    </div>
  );
};
