import React, { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  Layers,
  Lightbulb,
  Palette,
  Power,
  Sparkles,
  Sun,
  Thermometer,
  X,
} from 'lucide-react';
import {
  getEntityFriendlyName,
  getLightCapabilities,
  kelvinToRgb,
  type FloorplanPin,
  type HaArea,
  type HaEntityState,
} from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

export interface LightsFullModalProps {
  open: boolean;
  onClose: () => void;
}

const RGB_SWATCHES: Array<{ name: string; rgb: [number, number, number]; hex: string }> = [
  { name: 'Teplá jantarová', rgb: [255, 188, 92], hex: '#ffbc5c' },
  { name: 'Oranžová', rgb: [255, 107, 26], hex: '#ff6b1a' },
  { name: 'Korálová', rgb: [255, 92, 118], hex: '#ff5c76' },
  { name: 'Fialová', rgb: [168, 85, 247], hex: '#a855f7' },
  { name: 'Azurová', rgb: [56, 189, 248], hex: '#38bdf8' },
  { name: 'Modrá', rgb: [59, 130, 246], hex: '#3b82f6' },
  { name: 'Smaragdová', rgb: [16, 185, 129], hex: '#10b981' },
  { name: 'Čistá bílá', rgb: [248, 250, 252], hex: '#f8fafc' },
];

function rgbToHex([r, g, b]: [number, number, number]): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '');
  const num = Number.parseInt(cleaned, 16);
  if (Number.isNaN(num)) return [255, 180, 90];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function getDisplayRgb(entity: HaEntityState): [number, number, number] {
  if (Array.isArray(entity.attributes.rgb_color) && entity.attributes.rgb_color.length === 3) {
    return entity.attributes.rgb_color;
  }
  if (typeof entity.attributes.color_temp_kelvin === 'number') {
    return kelvinToRgb(entity.attributes.color_temp_kelvin);
  }
  if (typeof entity.attributes.color_temp === 'number' && entity.attributes.color_temp > 0) {
    return kelvinToRgb(Math.round(1_000_000 / entity.attributes.color_temp));
  }
  return [255, 168, 76];
}

interface LightControlBlockProps {
  entity: HaEntityState;
  labelOverride?: string;
  compact?: boolean;
}

const LightControlBlock: React.FC<LightControlBlockProps> = ({
  entity,
  labelOverride,
  compact = false,
}) => {
  const { callService, toggleEntity } = useDashboard();
  const [brightnessDraft, setBrightnessDraft] = useState<number | null>(null);
  const [kelvinDraft, setKelvinDraft] = useState<number | null>(null);

  const caps = useMemo(
    () => entity.capabilities ?? getLightCapabilities(entity.attributes),
    [entity.attributes, entity.capabilities],
  );

  const isOn = entity.state === 'on';
  const isUnavailable = entity.state === 'unavailable';

  const serverBrightnessPct =
    typeof entity.attributes.brightness === 'number'
      ? Math.max(1, Math.round((entity.attributes.brightness / 255) * 100))
      : isOn
        ? 100
        : 0;
  const displayBrightness = brightnessDraft ?? serverBrightnessPct;

  const minK = caps.minColorTempKelvin || 2200;
  const maxK = caps.maxColorTempKelvin || 6500;
  const serverKelvin =
    typeof entity.attributes.color_temp_kelvin === 'number'
      ? entity.attributes.color_temp_kelvin
      : typeof entity.attributes.color_temp === 'number' && entity.attributes.color_temp > 0
        ? Math.round(1_000_000 / entity.attributes.color_temp)
        : Math.round((minK + maxK) / 2);
  const displayKelvin = kelvinDraft ?? Math.max(minK, Math.min(maxK, serverKelvin));

  const currentRgb = getDisplayRgb(entity);
  const currentHex = rgbToHex(currentRgb);

  const commitBrightness = useCallback(
    (pct: number) => {
      const clamped = Math.max(1, Math.min(100, Math.round(pct)));
      void callService(
        {
          domain: 'light',
          service: 'turn_on',
          target: { entity_id: entity.entity_id },
          serviceData: { brightness_pct: clamped },
        },
        {
          state: 'on',
          attributes: {
            ...entity.attributes,
            brightness: Math.round((clamped / 100) * 255),
          },
        },
      );
    },
    [callService, entity.attributes, entity.entity_id],
  );

  const commitKelvin = useCallback(
    (kelvin: number) => {
      const clamped = Math.max(minK, Math.min(maxK, Math.round(kelvin)));
      void callService(
        {
          domain: 'light',
          service: 'turn_on',
          target: { entity_id: entity.entity_id },
          serviceData: { color_temp_kelvin: clamped },
        },
        {
          state: 'on',
          attributes: {
            ...entity.attributes,
            color_temp_kelvin: clamped,
            rgb_color: kelvinToRgb(clamped),
          },
        },
      );
    },
    [callService, entity.attributes, entity.entity_id, maxK, minK],
  );

  const commitRgb = useCallback(
    (rgb: [number, number, number]) => {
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
          },
        },
      );
    },
    [callService, entity.attributes, entity.entity_id],
  );

  const title = labelOverride ?? getEntityFriendlyName(entity);

  return (
    <div
      className={clsx(
        'space-y-3',
        compact && 'rounded-2xl border border-white/8 bg-black/25 p-3.5',
      )}
    >
      {/* Header row with ON/OFF toggle */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-all',
              isOn ? 'border-white/20 text-white' : 'border-white/10 bg-white/[0.04] text-zinc-500',
            )}
            style={
              isOn
                ? {
                    backgroundColor: `rgba(${currentRgb[0]}, ${currentRgb[1]}, ${currentRgb[2]}, 0.24)`,
                    borderColor: `rgba(${currentRgb[0]}, ${currentRgb[1]}, ${currentRgb[2]}, 0.55)`,
                    boxShadow: `0 0 18px rgba(${currentRgb[0]}, ${currentRgb[1]}, ${currentRgb[2]}, 0.35)`,
                  }
                : undefined
            }
          >
            <Lightbulb className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-zinc-100">{title}</div>
            <div className="telemetry-num text-[11px] text-zinc-400">
              {isUnavailable
                ? 'Nedostupné'
                : isOn
                  ? caps.supportsBrightness
                    ? `Zapnuto · ${displayBrightness} %`
                    : 'Zapnuto'
                  : 'Zhasnuto'}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isUnavailable}
          aria-label={isOn ? `Zhasnout ${title}` : `Rozsvítit ${title}`}
          onClick={() => void toggleEntity(entity.entity_id)}
          className={clsx(
            'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-40',
            isOn
              ? 'orange-orb-active'
              : 'border-white/12 bg-white/[0.05] text-zinc-400 hover:border-white/25 hover:text-zinc-100',
          )}
        >
          <Power className="h-3.5 w-3.5" />
          <span>{isOn ? 'ZAP' : 'VYP'}</span>
        </button>
      </div>

      {/* Brightness Slider */}
      {caps.supportsBrightness && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <Sun className="h-3 w-3 text-amber-400" />
              Jas
            </span>
            <span className="telemetry-num font-semibold text-zinc-200">
              {isOn ? `${displayBrightness} %` : '0 %'}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={100}
            step={1}
            disabled={isUnavailable}
            aria-label={`Jas ${title}`}
            value={isOn ? Math.max(1, displayBrightness) : 1}
            onChange={(e) => setBrightnessDraft(Number(e.target.value))}
            onMouseUp={(e) => {
              const val = Number((e.target as HTMLInputElement).value);
              setBrightnessDraft(null);
              commitBrightness(val);
            }}
            onTouchEnd={(e) => {
              const val = Number((e.target as HTMLInputElement).value);
              setBrightnessDraft(null);
              commitBrightness(val);
            }}
            onKeyUp={(e) => {
              const val = Number((e.target as HTMLInputElement).value);
              setBrightnessDraft(null);
              commitBrightness(val);
            }}
            className="w-full"
          />
        </div>
      )}

      {/* Color Temperature Slider */}
      {caps.supportsColorTemp && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <Thermometer className="h-3 w-3 text-[#ff9b54]" />
              Teplota bílé
            </span>
            <span className="telemetry-num font-semibold text-zinc-200">{displayKelvin} K</span>
          </div>
          <input
            type="range"
            min={minK}
            max={maxK}
            step={50}
            disabled={isUnavailable}
            aria-label={`Teplota bílé ${title}`}
            value={displayKelvin}
            style={{
              background:
                'linear-gradient(90deg, rgba(255,156,64,0.85) 0%, rgba(255,232,198,0.85) 55%, rgba(165,216,255,0.85) 100%)',
            }}
            onChange={(e) => setKelvinDraft(Number(e.target.value))}
            onMouseUp={(e) => {
              const val = Number((e.target as HTMLInputElement).value);
              setKelvinDraft(null);
              commitKelvin(val);
            }}
            onTouchEnd={(e) => {
              const val = Number((e.target as HTMLInputElement).value);
              setKelvinDraft(null);
              commitKelvin(val);
            }}
            onKeyUp={(e) => {
              const val = Number((e.target as HTMLInputElement).value);
              setKelvinDraft(null);
              commitKelvin(val);
            }}
            className="w-full"
          />
        </div>
      )}

      {/* RGB Palette + Custom Color Picker */}
      {caps.supportsColor && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <Palette className="h-3 w-3 text-[#ff8a47]" />
              Barva RGB
            </span>
            <span className="telemetry-num uppercase text-zinc-400">{currentHex}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {RGB_SWATCHES.map((swatch) => {
              const active =
                isOn &&
                Math.abs(currentRgb[0] - swatch.rgb[0]) < 15 &&
                Math.abs(currentRgb[1] - swatch.rgb[1]) < 15 &&
                Math.abs(currentRgb[2] - swatch.rgb[2]) < 15;
              return (
                <button
                  key={swatch.name}
                  type="button"
                  title={swatch.name}
                  aria-label={`${title} – barva ${swatch.name}`}
                  disabled={isUnavailable}
                  onClick={() => commitRgb(swatch.rgb)}
                  className={clsx(
                    'h-6 w-6 rounded-full border transition-transform hover:scale-110 cursor-pointer',
                    active ? 'border-white ring-2 ring-[#ff6b1a]' : 'border-white/25',
                  )}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}

            <label
              title="Vlastní barva"
              className="relative flex h-6 cursor-pointer items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 text-[10px] font-medium text-zinc-300 hover:border-white/30 hover:text-white"
            >
              <input
                type="color"
                aria-label={`Vlastní RGB barva pro ${title}`}
                value={currentHex}
                disabled={isUnavailable}
                onChange={(e) => commitRgb(hexToRgb(e.target.value))}
                className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
              />
              <span>Vlastní</span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
};

type LightCardEntry =
  | {
      kind: 'single';
      key: string;
      areaId: string | null;
      entity: HaEntityState;
      sortName: string;
    }
  | {
      kind: 'combo';
      key: string;
      areaId: string | null;
      pin: FloorplanPin;
      main: HaEntityState;
      backlight: HaEntityState;
      sortName: string;
    };

export const LightsFullModal: React.FC<LightsFullModalProps> = ({ open, onClose }) => {
  const { areas, config, entities, entityList, callService, showToast } = useDashboard();
  const [selectedAreaFilter, setSelectedAreaFilter] = useState<string>('all');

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

  const { allLights, activeLights, availableLights, roomGroups } = useMemo(() => {
    const lights = entityList.filter((e) => e.domain === 'light');
    const active = lights.filter((l) => l.state === 'on');
    const available = lights.filter((l) => l.state !== 'unavailable');

    // Detect 2-in-1 merged lights from config.pins with backlightEntityId
    const mergedMainMap = new Map<string, { pin: FloorplanPin; backlight: HaEntityState }>();
    const absorbedBacklightIds = new Set<string>();

    for (const pin of config.pins ?? []) {
      if (!pin.backlightEntityId) continue;
      const mainEntity = entities[pin.entityId];
      const backEntity = entities[pin.backlightEntityId];
      if (
        mainEntity &&
        backEntity &&
        mainEntity.domain === 'light' &&
        backEntity.domain === 'light' &&
        !absorbedBacklightIds.has(mainEntity.entity_id)
      ) {
        mergedMainMap.set(mainEntity.entity_id, { pin, backlight: backEntity });
        absorbedBacklightIds.add(backEntity.entity_id);
      }
    }

    const entries: LightCardEntry[] = [];
    for (const light of lights) {
      if (absorbedBacklightIds.has(light.entity_id)) continue;
      const combo = mergedMainMap.get(light.entity_id);
      if (combo) {
        const name = combo.pin.label || `${getEntityFriendlyName(light)} + Backlight`;
        entries.push({
          kind: 'combo',
          key: `combo-${light.entity_id}-${combo.backlight.entity_id}`,
          areaId: light.area_id ?? combo.backlight.area_id ?? null,
          pin: combo.pin,
          main: light,
          backlight: combo.backlight,
          sortName: name,
        });
      } else {
        entries.push({
          kind: 'single',
          key: light.entity_id,
          areaId: light.area_id ?? null,
          entity: light,
          sortName: getEntityFriendlyName(light),
        });
      }
    }

    const areaMap = new Map<string, HaArea>();
    for (const area of areas) {
      areaMap.set(area.area_id, area);
    }

    const grouped = new Map<string, { areaId: string; areaName: string; items: LightCardEntry[] }>();
    for (const item of entries) {
      const aId = item.areaId && areaMap.has(item.areaId) ? item.areaId : '__unassigned__';
      const aName =
        aId === '__unassigned__' ? 'Ostatní světla' : areaMap.get(aId)?.name ?? 'Ostatní světla';
      let bucket = grouped.get(aId);
      if (!bucket) {
        bucket = { areaId: aId, areaName: aName, items: [] };
        grouped.set(aId, bucket);
      }
      bucket.items.push(item);
    }

    const orderedGroups: Array<{ areaId: string; areaName: string; items: LightCardEntry[] }> = [];
    for (const area of areas) {
      const g = grouped.get(area.area_id);
      if (g && g.items.length > 0) {
        g.items.sort((a, b) => a.sortName.localeCompare(b.sortName, 'cs'));
        orderedGroups.push(g);
      }
    }
    const unassigned = grouped.get('__unassigned__');
    if (unassigned && unassigned.items.length > 0) {
      unassigned.items.sort((a, b) => a.sortName.localeCompare(b.sortName, 'cs'));
      orderedGroups.push(unassigned);
    }

    return {
      allLights: lights,
      activeLights: active,
      availableLights: available,
      roomGroups: orderedGroups,
    };
  }, [areas, config.pins, entities, entityList]);

  if (!open) return null;

  const anyOn = activeLights.length > 0;

  const handleToggleAll = () => {
    if (anyOn) {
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
    } else if (availableLights.length > 0) {
      void callService({
        domain: 'light',
        service: 'turn_on',
        target: { entity_id: availableLights.map((l) => l.entity_id) },
      });
      showToast('Všechna světla rozsvícena', 'success');
    }
  };

  const handleGlobalBrightness = (pct: number) => {
    const targets = (anyOn ? activeLights : availableLights).map((l) => l.entity_id);
    if (targets.length === 0) return;
    void callService({
      domain: 'light',
      service: 'turn_on',
      target: { entity_id: targets },
      serviceData: { brightness_pct: pct },
    });
    showToast(`Nastaven jas ${pct} %`, 'success');
  };

  const visibleGroups =
    selectedAreaFilter === 'all'
      ? roomGroups
      : roomGroups.filter((g) => g.areaId === selectedAreaFilter);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Všechna světla"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 backdrop-blur-xl p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel animate-spatial-in relative my-auto w-full max-w-6xl rounded-[32px] p-4 sm:p-7"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="orange-orb-active flex h-11 w-11 items-center justify-center rounded-2xl">
              <Lightbulb className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-50">
                Všechna světla
              </h2>
              <p className="text-xs text-zinc-400">
                Právě rozsvíceno:{' '}
                <strong className="telemetry-num text-[#ff9b54]">
                  {activeLights.length} / {allLights.length}
                </strong>{' '}
                světel
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Brightness Presets */}
            <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/40 p-1">
              {[30, 60, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handleGlobalBrightness(pct)}
                  className="telemetry-num rounded-full px-3 py-1.5 text-xs font-semibold text-zinc-300 transition-colors hover:bg-white/[0.1] hover:text-[#ff9b54] cursor-pointer"
                >
                  {pct} %
                </button>
              ))}
            </div>

            {/* All On / All Off */}
            <button
              type="button"
              onClick={handleToggleAll}
              className={clsx(
                'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-all cursor-pointer active:scale-95',
                anyOn
                  ? 'border-[#ff6b1a]/55 bg-[#ff6b1a]/18 text-[#ff9b54] hover:bg-[#ff6b1a]/28'
                  : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25',
              )}
            >
              <Power className="h-3.5 w-3.5" />
              <span>{anyOn ? 'Vše zhasnout' : 'Vše rozsvítit'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Zavřít správu světel"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition-colors hover:border-white/25 hover:bg-white/[0.1] hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Room Filter Pills */}
        {roomGroups.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedAreaFilter('all')}
              className={clsx(
                'rounded-full border px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                selectedAreaFilter === 'all'
                  ? 'orange-orb-active'
                  : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200',
              )}
            >
              Všechny místnosti ({allLights.length})
            </button>
            {roomGroups.map((g) => {
              const onInRoom = g.items.reduce((acc, item) => {
                if (item.kind === 'combo') {
                  return (
                    acc +
                    (item.main.state === 'on' ? 1 : 0) +
                    (item.backlight.state === 'on' ? 1 : 0)
                  );
                }
                return acc + (item.entity.state === 'on' ? 1 : 0);
              }, 0);

              return (
                <button
                  key={g.areaId}
                  type="button"
                  onClick={() => setSelectedAreaFilter(g.areaId)}
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                    selectedAreaFilter === g.areaId
                      ? 'orange-orb-active'
                      : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200',
                  )}
                >
                  <span>{g.areaName}</span>
                  {onInRoom > 0 && (
                    <span className="telemetry-num rounded-full bg-[#ff6b1a]/25 px-1.5 py-0.2 text-[10px] text-[#ff9b54]">
                      {onInRoom}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Grouped Rooms & Light Cards */}
        <div className="mt-5 space-y-6">
          {visibleGroups.map((group) => {
            const roomLightIds: string[] = [];
            for (const item of group.items) {
              if (item.kind === 'combo') {
                roomLightIds.push(item.main.entity_id, item.backlight.entity_id);
              } else {
                roomLightIds.push(item.entity.entity_id);
              }
            }
            const activeRoomIds = roomLightIds.filter((id) => entities[id]?.state === 'on');
            const roomAnyOn = activeRoomIds.length > 0;

            return (
              <section key={group.areaId} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#ff8a47]" />
                    <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-200">
                      {group.areaName}
                    </h3>
                    <span className="telemetry-num text-xs text-zinc-500">
                      ({activeRoomIds.length}/{roomLightIds.length})
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void callService({
                        domain: 'light',
                        service: roomAnyOn ? 'turn_off' : 'turn_on',
                        target: { entity_id: roomAnyOn ? activeRoomIds : roomLightIds },
                      })
                    }
                    className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold text-zinc-300 transition-colors hover:border-[#ff6b1a]/45 hover:text-white cursor-pointer"
                  >
                    {roomAnyOn ? 'Zhasnout místnost' : 'Rozsvítit místnost'}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                  {group.items.map((item) => {
                    if (item.kind === 'combo') {
                      const comboTitle =
                        item.pin.label ||
                        `${getEntityFriendlyName(item.main)} + Backlight`;
                      const bothOff =
                        item.main.state !== 'on' && item.backlight.state !== 'on';

                      return (
                        <div
                          key={item.key}
                          className={clsx(
                            'glass-card flex flex-col justify-between gap-3 rounded-[24px] p-4 md:col-span-2 xl:col-span-2',
                            !bothOff && 'border-[#ff6b1a]/30',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
                            <div className="flex items-center gap-2">
                              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#ff6b1a]/15 text-[#ff8a47]">
                                <Layers className="h-3.5 w-3.5" />
                              </span>
                              <div>
                                <div className="text-sm font-bold text-zinc-100">{comboTitle}</div>
                                <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                                  Sloučené 2v1 světlo (Hlavní + Backlight)
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                void callService({
                                  domain: 'light',
                                  service: bothOff ? 'turn_on' : 'turn_off',
                                  target: {
                                    entity_id: [item.main.entity_id, item.backlight.entity_id],
                                  },
                                })
                              }
                              className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold text-zinc-300 transition-colors hover:border-[#ff6b1a]/45 hover:text-white cursor-pointer"
                            >
                              {bothOff ? 'Zapnout obě' : 'Vypnout obě'}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <LightControlBlock
                              entity={item.main}
                              labelOverride={`Hlavní světlo (${getEntityFriendlyName(item.main)})`}
                              compact
                            />
                            <LightControlBlock
                              entity={item.backlight}
                              labelOverride={`Backlight (${getEntityFriendlyName(item.backlight)})`}
                              compact
                            />
                          </div>
                        </div>
                      );
                    }

                    const isOn = item.entity.state === 'on';
                    return (
                      <div
                        key={item.key}
                        className={clsx(
                          'glass-card rounded-[24px] p-4',
                          isOn && 'border-[#ff6b1a]/30',
                        )}
                      >
                        <LightControlBlock entity={item.entity} />
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {visibleGroups.length === 0 && (
            <div className="py-12 text-center text-sm text-zinc-400">
              V Home Assistantu nebyla nalezena žádná světla.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
