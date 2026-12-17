import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  Check,
  Loader2,
  MapPin,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  getEntityFriendlyName,
  type FloorplanPin,
  type HaArea,
  type HaEntityState,
  type PinIconType,
} from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';
import { PinIcon } from './DevicePin';

type DomainFilter = 'all' | 'light' | 'switch' | 'media' | 'climate' | 'sensor';

const FILTER_TABS: Array<{ id: DomainFilter; label: string }> = [
  { id: 'all', label: 'Vše' },
  { id: 'light', label: 'Světla' },
  { id: 'switch', label: 'Zásuvky' },
  { id: 'media', label: 'Média' },
  { id: 'climate', label: 'Klima' },
  { id: 'sensor', label: 'Senzory' },
];

const ICON_OPTIONS: Array<{ value: PinIconType; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'ceiling', label: 'Strop' },
  { value: 'lamp', label: 'Lampa' },
  { value: 'strip', label: 'LED' },
  { value: 'spot', label: 'Bodovka' },
  { value: 'outlet', label: 'Zásuvka' },
  { value: 'pc', label: 'PC' },
  { value: 'tv', label: 'TV' },
  { value: 'speaker', label: 'Repro' },
  { value: 'printer', label: '3D tisk' },
  { value: 'climate', label: 'Klima' },
  { value: 'sensor', label: 'Senzor' },
  { value: 'fan', label: 'Ventil.' },
];

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function getSmartRoomCenter(areaName?: string | null): { x: number; y: number } {
  if (!areaName) return { x: 50, y: 50 };
  const norm = normalizeText(areaName);
  if (norm.includes('obyvak') || norm.includes('living')) return { x: 28, y: 47 };
  if (norm.includes('batcave') || norm.includes('pracovn') || norm.includes('office')) {
    return { x: 26, y: 78 };
  }
  if (norm.includes('loznic') || norm.includes('bedroom')) return { x: 75, y: 74 };
  if (norm.includes('kuchyn') || norm.includes('kitchen')) return { x: 71, y: 45 };
  if (norm.includes('koupeln') || norm.includes('bath') || norm.includes('wc')) {
    return { x: 76, y: 24 };
  }
  if (norm.includes('chodb') || norm.includes('predsin') || norm.includes('hall')) {
    return { x: 59, y: 22 };
  }
  return { x: 50, y: 50 };
}

function matchesDomainFilter(entity: HaEntityState, filter: DomainFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'light':
      return entity.domain === 'light';
    case 'switch':
      return (
        entity.domain === 'switch' ||
        entity.domain === 'input_boolean' ||
        entity.domain === 'fan'
      );
    case 'media':
      return entity.domain === 'media_player';
    case 'climate':
      return entity.domain === 'climate';
    case 'sensor':
      return entity.domain === 'sensor' || entity.domain === 'binary_sensor';
  }
}

function domainPriority(domain: string): number {
  switch (domain) {
    case 'light':
      return 0;
    case 'switch':
      return 1;
    case 'media_player':
      return 2;
    case 'climate':
      return 3;
    case 'fan':
    case 'input_boolean':
      return 4;
    case 'sensor':
      return 5;
    case 'binary_sensor':
      return 6;
    default:
      return 7;
  }
}

export const FloorplanEditor: React.FC = () => {
  const {
    entities,
    entityList,
    areas,
    config,
    draftConfig,
    savingConfig,
    selectedPinId,
    setSelectedPinId,
    updateDraftConfig,
    saveDraftConfig,
    cancelEditMode,
    showToast,
  } = useDashboard();

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<DomainFilter>('all');

  const activeConfig = draftConfig ?? config;

  const selectedPin = useMemo(
    () => activeConfig.pins.find((p) => p.id === selectedPinId) ?? null,
    [activeConfig.pins, selectedPinId],
  );
  const selectedEntity = selectedPin ? entities[selectedPin.entityId] : undefined;

  // Map entity_id -> existing pin for instant lookup
  const pinByEntityId = useMemo(() => {
    const map = new Map<string, FloorplanPin>();
    for (const pin of activeConfig.pins) {
      map.set(pin.entityId, pin);
    }
    return map;
  }, [activeConfig.pins]);

  // Candidate power sensors for switch linking
  const powerSensors = useMemo(() => {
    return entityList
      .filter((entity) => {
        if (entity.domain !== 'sensor') return false;
        const unit = (entity.attributes.unit_of_measurement ?? '').toLowerCase();
        const dc = (entity.attributes.device_class ?? '').toLowerCase();
        const id = entity.entity_id.toLowerCase();
        return (
          dc === 'power' ||
          unit === 'w' ||
          unit === 'kw' ||
          id.includes('power') ||
          id.includes('prikon') ||
          id.includes('watt')
        );
      })
      .sort((a, b) => getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs'));
  }, [entityList]);

  // All light entities for 2-in-1 backlight linking
  const lightEntities = useMemo(() => {
    return entityList
      .filter((entity) => entity.domain === 'light')
      .sort((a, b) => getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs'));
  }, [entityList]);

  // Group filtered entities by HA Area + "Bez místnosti"
  const groupedEntities = useMemo(() => {
    const query = normalizeText(searchQuery.trim());
    const areaMap = new Map<string, HaArea>();
    for (const area of areas) {
      areaMap.set(area.area_id, area);
    }

    const groups = new Map<string, { areaId: string | null; name: string; items: HaEntityState[] }>();
    for (const area of areas) {
      groups.set(area.area_id, { areaId: area.area_id, name: area.name, items: [] });
    }
    const unassignedKey = '__unassigned__';
    groups.set(unassignedKey, { areaId: null, name: 'Bez místnosti', items: [] });

    for (const entity of entityList) {
      if (!matchesDomainFilter(entity, filter)) continue;

      const friendly = getEntityFriendlyName(entity);
      const areaName = entity.area_id ? areaMap.get(entity.area_id)?.name ?? '' : '';

      if (query.length > 0) {
        const haystack = normalizeText(`${friendly} ${entity.entity_id} ${areaName}`);
        if (!haystack.includes(query)) continue;
      }

      const key = entity.area_id && groups.has(entity.area_id) ? entity.area_id : unassignedKey;
      groups.get(key)!.items.push(entity);
    }

    const result: Array<{ areaId: string | null; name: string; items: HaEntityState[] }> = [];
    for (const group of groups.values()) {
      if (group.items.length === 0) continue;
      group.items.sort((a, b) => {
        const dp = domainPriority(a.domain) - domainPriority(b.domain);
        if (dp !== 0) return dp;
        return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
      });
      result.push(group);
    }
    return result;
  }, [areas, entityList, filter, searchQuery]);

  const updateSelectedPin = (patch: Partial<FloorplanPin>) => {
    if (!selectedPin) return;
    updateDraftConfig((prev) => ({
      ...prev,
      pins: prev.pins.map((p) => (p.id === selectedPin.id ? { ...p, ...patch } : p)),
    }));
  };

  const handleDeleteSelectedPin = () => {
    if (!selectedPin) return;
    const removedName =
      selectedPin.label ||
      (selectedEntity ? getEntityFriendlyName(selectedEntity) : selectedPin.entityId);
    updateDraftConfig((prev) => ({
      ...prev,
      pins: prev.pins.filter((p) => p.id !== selectedPin.id),
    }));
    setSelectedPinId(null);
    showToast(`Odebráno z mapy: ${removedName}`, 'info');
  };

  const handleEntityClick = (entity: HaEntityState, areaName: string) => {
    const existing = pinByEntityId.get(entity.entity_id);
    if (existing) {
      setSelectedPinId(existing.id);
      return;
    }

    const baseCenter = getSmartRoomCenter(areaName === 'Bez místnosti' ? null : areaName);
    // Offset slightly if another pin sits right on top of the smart center
    let x = baseCenter.x;
    let y = baseCenter.y;
    for (let attempt = 0; attempt < 8; attempt++) {
      const collides = activeConfig.pins.some(
        (p) => Math.hypot(p.xPercent - x, p.yPercent - y) < 4,
      );
      if (!collides) break;
      const angle = (attempt * Math.PI) / 4;
      x = Math.max(6, Math.min(94, Math.round((baseCenter.x + Math.cos(angle) * 5) * 10) / 10));
      y = Math.max(6, Math.min(94, Math.round((baseCenter.y + Math.sin(angle) * 5) * 10) / 10));
    }

    // Auto-detect matching power sensor for switch entities
    let autoPowerSensorId: string | undefined;
    if (entity.domain === 'switch') {
      const objectId = entity.entity_id.split('.')[1] ?? '';
      const baseSlug = objectId.replace(/_(zasuvka|outlet|switch)$/, '');
      const matchingPower = powerSensors.find((s) => {
        if (entity.device_id && s.device_id === entity.device_id) return true;
        return baseSlug.length >= 3 && s.entity_id.includes(baseSlug);
      });
      autoPowerSensorId = matchingPower?.entity_id;
    }

    const newPin: FloorplanPin = {
      id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      entityId: entity.entity_id,
      xPercent: x,
      yPercent: y,
      icon: 'auto',
      ...(entity.domain === 'light' ? { glowRadius: 16, glowIntensity: 1 } : {}),
      ...(autoPowerSensorId ? { powerSensorEntityId: autoPowerSensorId } : {}),
    };

    updateDraftConfig((prev) => ({
      ...prev,
      pins: [...prev.pins, newPin],
    }));
    setSelectedPinId(newPin.id);
    showToast(`Přidáno na mapu: ${getEntityFriendlyName(entity)} – přetáhni pin`, 'success');
  };

  const isSelectedLight =
    selectedEntity?.domain === 'light' || Boolean(selectedPin?.backlightEntityId);
  const isSelectedSwitch =
    selectedEntity?.domain === 'switch' ||
    selectedEntity?.domain === 'input_boolean' ||
    selectedEntity?.domain === 'fan';

  return (
    <div className="flex flex-col gap-3.5">
      {/* Top Editor Header + Actions + Display Toggles */}
      <div className="glass-card rounded-2xl p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Editor 3D mapy</h2>
              <p className="font-mono text-[11px] text-slate-400">
                {activeConfig.pins.length}{' '}
                {activeConfig.pins.length === 1
                  ? 'umístěný pin'
                  : activeConfig.pins.length >= 2 && activeConfig.pins.length <= 4
                    ? 'umístěné piny'
                    : 'umístěných pinů'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cancelEditMode}
              disabled={savingConfig}
              className="rounded-xl border border-slate-400/20 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-300/35 hover:text-slate-100 disabled:opacity-50"
            >
              Zrušit
            </button>
            <button
              type="button"
              onClick={() => void saveDraftConfig()}
              disabled={savingConfig}
              className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/30 disabled:opacity-50"
            >
              {savingConfig ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>Uložit</span>
            </button>
          </div>
        </div>

        {/* Map display toggles & global size sliders */}
        <div className="mt-3.5 grid grid-cols-1 gap-2 border-t border-slate-400/12 pt-3">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-400/10 bg-slate-900/45 px-3 py-2 text-xs text-slate-300 transition-colors hover:border-slate-400/20">
            <span>Popisky místností</span>
            <button
              type="button"
              role="switch"
              aria-checked={activeConfig.showRoomLabels}
              onClick={() =>
                updateDraftConfig((prev) => ({
                  ...prev,
                  showRoomLabels: !prev.showRoomLabels,
                }))
              }
              className={clsx(
                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
                activeConfig.showRoomLabels
                  ? 'border-sky-400/60 bg-sky-500/80'
                  : 'border-slate-500/35 bg-slate-800',
              )}
            >
              <span
                className={clsx(
                  'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
                  activeConfig.showRoomLabels ? 'translate-x-4.5' : 'translate-x-0.5',
                )}
              />
            </button>
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-400/10 bg-slate-900/45 px-3 py-2 text-xs text-slate-300 transition-colors hover:border-slate-400/20">
            <span>Příkon u zásuvek</span>
            <button
              type="button"
              role="switch"
              aria-checked={activeConfig.showPowerBadges}
              onClick={() =>
                updateDraftConfig((prev) => ({
                  ...prev,
                  showPowerBadges: !prev.showPowerBadges,
                }))
              }
              className={clsx(
                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
                activeConfig.showPowerBadges
                  ? 'border-sky-400/60 bg-sky-500/80'
                  : 'border-slate-500/35 bg-slate-800',
              )}
            >
              <span
                className={clsx(
                  'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
                  activeConfig.showPowerBadges ? 'translate-x-4.5' : 'translate-x-0.5',
                )}
              />
            </button>
          </label>

          <div className="space-y-2 rounded-xl border border-slate-400/10 bg-slate-900/45 px-3 py-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300">Velikost ikon na mapě</span>
                <span className="font-mono text-sky-300 tabular-nums">
                  {Math.round((activeConfig.pinSizeScale ?? 1) * 100)} %
                </span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.05}
                value={activeConfig.pinSizeScale ?? 1}
                onChange={(e) =>
                  updateDraftConfig((prev) => ({
                    ...prev,
                    pinSizeScale: Number(e.target.value),
                  }))
                }
                aria-label="Velikost ikon na mapě"
                className="w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300">Velikost popisků</span>
                <span className="font-mono text-sky-300 tabular-nums">
                  {Math.round((activeConfig.labelSizeScale ?? 1) * 100)} %
                </span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.05}
                value={activeConfig.labelSizeScale ?? 1}
                onChange={(e) =>
                  updateDraftConfig((prev) => ({
                    ...prev,
                    labelSizeScale: Number(e.target.value),
                  }))
                }
                aria-label="Velikost popisků"
                className="w-full"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Selected Pin Inspector */}
      {selectedPin ? (
        <div className="glass-card rounded-2xl border-sky-400/30 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-sky-400" />
                <h3 className="truncate text-xs font-semibold uppercase tracking-wider text-sky-300">
                  Vybraný pin
                </h3>
              </div>
              <p className="mt-1 truncate text-sm font-semibold text-slate-100">
                {selectedEntity ? getEntityFriendlyName(selectedEntity) : selectedPin.entityId}
              </p>
              <p className="truncate font-mono text-[10px] text-slate-400">
                {selectedPin.entityId}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSelectedPinId(null)}
              aria-label="Zrušit výběr pinu"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Coordinates readout */}
          <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-400/12 bg-slate-950/55 px-3 py-1.5 font-mono text-[11px] text-slate-300">
            <span className="text-slate-400">Pozice na mapě</span>
            <span>
              X: <strong className="text-sky-300">{selectedPin.xPercent.toFixed(1)}%</strong> · Y:{' '}
              <strong className="text-sky-300">{selectedPin.yPercent.toFixed(1)}%</strong>
            </span>
          </div>

          {/* Individual pin scale */}
          <div className="mt-3 space-y-1 rounded-xl border border-slate-400/12 bg-slate-950/45 px-3 py-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300">Velikost tohoto pinu</span>
              <span className="font-mono text-sky-300 tabular-nums">
                {Math.round((selectedPin.pinScale ?? 1) * 100)} %
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={selectedPin.pinScale ?? 1}
              onChange={(e) =>
                updateSelectedPin({ pinScale: Number(e.target.value) })
              }
              aria-label="Velikost tohoto pinu"
              className="w-full"
            />
          </div>

          {/* Custom label */}
          <div className="mt-3 space-y-1.5">
            <label htmlFor="pin-label-input" className="block text-[11px] font-medium text-slate-300">
              Popisek
            </label>
            <input
              id="pin-label-input"
              type="text"
              value={selectedPin.label ?? ''}
              placeholder={
                selectedEntity ? getEntityFriendlyName(selectedEntity) : 'Vlastní popisek'
              }
              onChange={(e) =>
                updateSelectedPin({ label: e.target.value || undefined })
              }
              className="w-full rounded-xl border border-slate-400/20 bg-slate-950/70 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-400/60"
            />
            <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[11px] text-slate-400">
              <input
                type="checkbox"
                checked={Boolean(selectedPin.showLabel)}
                onChange={(e) => updateSelectedPin({ showLabel: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-slate-500 bg-slate-900 accent-sky-400"
              />
              <span>Zobrazit popisek trvale pod pinem</span>
            </label>
          </div>

          {/* Icon selector grid */}
          <div className="mt-3.5 space-y-1.5">
            <span className="block text-[11px] font-medium text-slate-300">Ikona</span>
            <div className="grid grid-cols-5 gap-1.5">
              {ICON_OPTIONS.map((option) => {
                const isActive = (selectedPin.icon ?? 'auto') === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    title={option.label}
                    onClick={() => updateSelectedPin({ icon: option.value })}
                    className={clsx(
                      'flex flex-col items-center justify-center gap-0.5 rounded-xl border py-1.5 text-[10px] transition-colors',
                      isActive
                        ? 'border-sky-400/75 bg-sky-500/18 text-sky-200'
                        : 'border-slate-400/15 bg-slate-900/55 text-slate-400 hover:border-slate-300/30 hover:text-slate-200',
                    )}
                  >
                    <PinIcon
                      icon={option.value}
                      entity={selectedEntity}
                      className="h-3.5 w-3.5"
                    />
                    <span className="truncate max-w-full px-0.5">{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Light glow & 2-in-1 / role settings */}
          {isSelectedLight && (
            <div className="mt-3.5 space-y-3 rounded-xl border border-amber-400/15 bg-amber-500/5 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>Světelná záře (Glow) &amp; Role</span>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">Poloměr záře</span>
                  <span className="font-mono text-amber-300 tabular-nums">
                    {selectedPin.glowRadius ?? 16} %
                  </span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={45}
                  step={1}
                  value={selectedPin.glowRadius ?? 16}
                  onChange={(e) =>
                    updateSelectedPin({ glowRadius: Number(e.target.value) })
                  }
                  aria-label="Poloměr světelné záře"
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">Intenzita záře</span>
                  <span className="font-mono text-amber-300 tabular-nums">
                    {Math.round((selectedPin.glowIntensity ?? 1) * 100)} %
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  value={selectedPin.glowIntensity ?? 1}
                  onChange={(e) =>
                    updateSelectedPin({ glowIntensity: Number(e.target.value) })
                  }
                  aria-label="Intenzita světelné záře"
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5 pt-1">
                <label
                  htmlFor="pin-backlight-select"
                  className="block text-[11px] font-medium text-slate-300"
                >
                  Spojený Backlight (2v1 světlo)
                </label>
                <select
                  id="pin-backlight-select"
                  value={selectedPin.backlightEntityId ?? ''}
                  onChange={(e) =>
                    updateSelectedPin({
                      backlightEntityId: e.target.value || undefined,
                    })
                  }
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 outline-none focus:border-sky-400/60"
                >
                  <option value="">Žádný</option>
                  {lightEntities
                    .filter((light) => light.entity_id !== selectedPin.entityId)
                    .map((light) => (
                      <option key={light.entity_id} value={light.entity_id}>
                        {getEntityFriendlyName(light)} ({light.entity_id})
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="pin-light-role-select"
                  className="block text-[11px] font-medium text-slate-300"
                >
                  Role světla v místnosti
                </label>
                <select
                  id="pin-light-role-select"
                  value={selectedPin.lightRole ?? 'auto'}
                  onChange={(e) =>
                    updateSelectedPin({
                      lightRole: e.target.value as FloorplanPin['lightRole'],
                    })
                  }
                  className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 outline-none focus:border-sky-400/60"
                >
                  <option value="auto">Auto (automatická detekce)</option>
                  <option value="main">Hlavní</option>
                  <option value="backlight">Backlight</option>
                  <option value="tv">TV RGB</option>
                  <option value="kallax">Kallax RGB</option>
                  <option value="lamp">Lampa</option>
                </select>
              </div>
            </div>
          )}

          {/* Switch power sensor linking */}
          {isSelectedSwitch && (
            <div className="mt-3.5 space-y-1.5">
              <label
                htmlFor="pin-power-sensor-select"
                className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300"
              >
                <Zap className="h-3.5 w-3.5 text-cyan-400" />
                <span>Spárovaný senzor příkonu (W)</span>
              </label>
              <select
                id="pin-power-sensor-select"
                value={selectedPin.powerSensorEntityId ?? ''}
                onChange={(e) =>
                  updateSelectedPin({
                    powerSensorEntityId: e.target.value || undefined,
                  })
                }
                className="w-full rounded-xl border border-slate-400/20 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 outline-none focus:border-sky-400/60"
              >
                <option value="">Žádný senzor</option>
                {powerSensors.map((sensor) => (
                  <option key={sensor.entity_id} value={sensor.entity_id}>
                    {getEntityFriendlyName(sensor)} ({sensor.entity_id})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Delete pin */}
          <button
            type="button"
            onClick={handleDeleteSelectedPin}
            className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 transition-colors hover:border-rose-400/50 hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Odebrat z mapy</span>
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-400/20 bg-slate-900/35 px-4 py-3 text-center text-xs text-slate-400">
          Klikni na pin v 3D mapě pro úpravu popisku, ikony a záře, nebo přidej nové zařízení ze seznamu níže.
        </div>
      )}

      {/* Searchable HA Entity Picker grouped by Areas */}
      <div className="glass-card flex flex-col rounded-2xl p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Entity z Home Assistanta
          </h3>
          <span className="font-mono text-[11px] text-slate-500">{entityList.length}</span>
        </div>

        {/* Search input */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Hledat entitu nebo místnost..."
            aria-label="Hledat entitu v editoru mapy"
            className="w-full rounded-xl border border-slate-400/18 bg-slate-950/70 py-2 pl-8.5 pr-8 text-xs text-slate-100 placeholder-slate-500 outline-none transition-colors focus:border-sky-400/60"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Vymazat hledání"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filter tabs */}
        <div className="mt-2.5 flex flex-wrap gap-1">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={clsx(
                  'rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors',
                  active
                    ? 'border-sky-400/55 bg-sky-500/18 text-sky-200'
                    : 'border-slate-400/12 bg-slate-900/55 text-slate-400 hover:border-slate-300/25 hover:text-slate-200',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Grouped entity list */}
        <div className="mt-3 max-h-[380px] space-y-3.5 overflow-y-auto pr-1">
          {groupedEntities.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Žádné entity neodpovídají filtru.
            </div>
          ) : (
            groupedEntities.map((group) => (
              <div key={group.areaId ?? '__unassigned__'} className="space-y-1">
                <div className="sticky top-0 z-10 flex items-center justify-between bg-[#0c1322]/95 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 backdrop-blur-sm">
                  <span>{group.name}</span>
                  <span className="font-mono text-slate-500">{group.items.length}</span>
                </div>

                <div className="space-y-1">
                  {group.items.map((entity) => {
                    const placedPin = pinByEntityId.get(entity.entity_id);
                    const isFocused = placedPin && placedPin.id === selectedPinId;
                    const friendly = getEntityFriendlyName(entity);

                    return (
                      <button
                        key={entity.entity_id}
                        type="button"
                        onClick={() => handleEntityClick(entity, group.name)}
                        className={clsx(
                          'flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors',
                          isFocused
                            ? 'border-sky-400/65 bg-sky-500/15'
                            : placedPin
                              ? 'border-emerald-400/20 bg-emerald-500/6 hover:border-emerald-400/40'
                              : 'border-slate-400/10 bg-slate-900/45 hover:border-slate-300/25 hover:bg-slate-800/60',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <div
                            className={clsx(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                              placedPin
                                ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                                : 'border-slate-400/15 bg-slate-950/60 text-slate-400',
                            )}
                          >
                            <PinIcon entity={entity} className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-slate-100">
                              {friendly}
                            </div>
                            <div className="truncate font-mono text-[10px] text-slate-500">
                              {entity.entity_id}
                            </div>
                          </div>
                        </div>

                        {placedPin ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            <Check className="h-2.5 w-2.5" />
                            Na mapě
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-slate-400/20 bg-slate-900/80 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                            <Plus className="h-2.5 w-2.5" />
                            Přidat
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
