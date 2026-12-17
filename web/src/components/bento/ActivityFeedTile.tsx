import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import { getEntityFriendlyName, type HaEntityState } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';
import { Search, X, Activity, Lightbulb, Zap, Thermometer, Tv, Fan } from 'lucide-react';

export interface ActivityFeedTileProps {
  fullPage?: boolean;
}

const DOMAIN_LABELS: Record<string, string> = {
  light: 'Světlo',
  switch: 'Zásuvka',
  fan: 'Čistička',
  climate: 'Klima',
  sensor: 'Senzor',
  binary_sensor: 'Senzor',
  media_player: 'Média',
  scene: 'Scéna',
};

const FEED_DOMAINS = new Set([
  'light',
  'switch',
  'fan',
  'climate',
  'binary_sensor',
  'media_player',
  'sensor',
]);

function formatTimeHHMM(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatShortState(entity: HaEntityState): string {
  if (entity.state === 'unavailable') return 'off';
  if (entity.state === 'unknown') return '—';
  const unit = entity.attributes.unit_of_measurement;
  if (unit) {
    const n = Number.parseFloat(entity.state);
    if (Number.isFinite(n)) {
      const formatted = Math.abs(n) >= 100 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString();
      return `${formatted} ${unit}`;
    }
  }
  return entity.state;
}

function isEntityActive(entity: HaEntityState): boolean {
  return entity.state === 'on' || entity.state === 'playing' || entity.state === 'heat';
}

export const ActivityFeedTile: React.FC<ActivityFeedTileProps> = ({ fullPage = false }) => {
  const { entityList, toggleEntity, areas } = useDashboard();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');

  const areaNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const area of areas) {
      map.set(area.area_id, area.name);
    }
    return map;
  }, [areas]);

  const allFilteredEntities = useMemo(() => {
    const filtered = entityList.filter((e) => {
      if (!FEED_DOMAINS.has(e.domain)) return false;
      if (e.domain === 'sensor') {
        const dc = e.attributes.device_class;
        if (!dc || !['temperature', 'humidity', 'power'].includes(dc)) return false;
        if (e.state === 'unavailable' || e.state === 'unknown') return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const tDiff = Date.parse(b.last_changed || b.last_updated) - Date.parse(a.last_changed || a.last_updated);
      if (!Number.isNaN(tDiff) && Math.abs(tDiff) > 1000) return tDiff;
      const aAct = isEntityActive(a) ? 0 : 1;
      const bAct = isEntityActive(b) ? 0 : 1;
      if (aAct !== bAct) return aAct - bAct;
      return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
    });

    return filtered;
  }, [entityList]);

  const activeCount = useMemo(() => {
    return allFilteredEntities.filter(isEntityActive).length;
  }, [allFilteredEntities]);

  const displayedItems = useMemo(() => {
    let result = allFilteredEntities;

    // Category filter for fullPage
    if (fullPage && activeCategory !== 'all') {
      result = result.filter((e) => {
        if (activeCategory === 'active') return isEntityActive(e);
        if (activeCategory === 'lights') return e.domain === 'light';
        if (activeCategory === 'power') {
          return (
            e.domain === 'switch' ||
            e.attributes.device_class === 'power' ||
            e.entity_id.toLowerCase().includes('power') ||
            e.entity_id.toLowerCase().includes('energy')
          );
        }
        if (activeCategory === 'climate') {
          return (
            e.domain === 'climate' ||
            e.attributes.device_class === 'temperature' ||
            e.attributes.device_class === 'humidity' ||
            e.entity_id.toLowerCase().includes('climate') ||
            e.entity_id.toLowerCase().includes('teplota')
          );
        }
        if (activeCategory === 'media') {
          return (
            e.domain === 'media_player' ||
            e.entity_id.toLowerCase().includes('printer') ||
            e.entity_id.toLowerCase().includes('tiskarna') ||
            e.entity_id.toLowerCase().includes('media') ||
            e.entity_id.toLowerCase().includes('tv')
          );
        }
        if (activeCategory === 'sensors') {
          return e.domain === 'sensor' || e.domain === 'binary_sensor';
        }
        return true;
      });
    }

    // Search query filter
    if (fullPage && searchQuery.trim().length > 0) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter((e) => {
        const name = getEntityFriendlyName(e).toLowerCase();
        const id = e.entity_id.toLowerCase();
        const areaName = (e.area_id ? areaNameById.get(e.area_id) : '')?.toLowerCase() ?? '';
        const domainLabel = (DOMAIN_LABELS[e.domain] ?? e.domain).toLowerCase();
        return name.includes(q) || id.includes(q) || areaName.includes(q) || domainLabel.includes(q);
      });
    }

    const limit = fullPage ? 50 : 12;
    return result.slice(0, limit);
  }, [allFilteredEntities, fullPage, activeCategory, searchQuery, areaNameById]);

  if (!fullPage) {
    // Compact widget mode
    return (
      <section
        aria-label="Aktivita domácnosti"
        className="glass-card flex min-h-[250px] max-h-[340px] lg:max-h-none flex-col overflow-hidden rounded-[28px] p-5"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold tracking-tight text-zinc-50">Aktivita</h2>
          <span className="telemetry-num text-[11px] text-zinc-500">{displayedItems.length}</span>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
          {displayedItems.map((entity) => {
            const active = isEntityActive(entity);
            const controllable =
              entity.domain === 'light' ||
              entity.domain === 'switch' ||
              entity.domain === 'fan';
            const name = getEntityFriendlyName(entity);
            const sub = DOMAIN_LABELS[entity.domain] ?? entity.domain;

            return (
              <div
                key={entity.entity_id}
                onClick={controllable ? () => void toggleEntity(entity.entity_id) : undefined}
                className={clsx(
                  'flex items-center justify-between gap-3 rounded-xl px-1.5 py-1 transition-colors',
                  controllable && 'cursor-pointer hover:bg-white/[0.05]',
                )}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={clsx(
                      'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                      active
                        ? 'bg-[#ff8a3d] shadow-[0_0_8px_rgba(255,138,61,0.9)]'
                        : 'bg-zinc-600',
                    )}
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-[13px] font-semibold text-zinc-100">{name}</div>
                    <div className="mt-0.5 text-[11px] text-zinc-500">{sub}</div>
                  </div>
                </div>

                <div className="shrink-0 text-right leading-tight">
                  <div
                    className={clsx(
                      'telemetry-num text-xs font-medium',
                      active ? 'text-[#ff9c54]' : 'text-zinc-400',
                    )}
                  >
                    {formatShortState(entity)}
                  </div>
                  <div className="telemetry-num mt-0.5 text-[10px] text-zinc-500">
                    {formatTimeHHMM(entity.last_changed || entity.last_updated)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // Full page mode (`fullPage={true}`)
  const categories = [
    { id: 'all', label: 'Vše' },
    { id: 'active', label: 'Aktivní' },
    { id: 'lights', label: 'Světla' },
    { id: 'power', label: 'Zásuvky & Spotřeba' },
    { id: 'climate', label: 'Topení & Vzduch' },
    { id: 'media', label: 'Tiskárna & Média' },
    { id: 'sensors', label: 'Senzory' },
  ];

  return (
    <div className="glass-card rounded-[28px] p-5 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-50">Aktivita domácnosti</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ff8a47]/30 bg-[#ff8a47]/10 px-2.5 py-0.5 telemetry-num text-xs font-semibold text-[#ff9c54]">
              {activeCount} aktivních / {allFilteredEntities.length} celkem
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Chronologický přehled a ovládání sledovaných entit a senzorů v reálném čase.
          </p>
        </div>

        {/* Search input */}
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Hledat v aktivitě..."
            className="w-full rounded-2xl border border-white/10 bg-white/[0.05] pl-9 pr-9 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none transition-all focus:border-[#ff8a47]/50 focus:bg-white/[0.08] focus:ring-1 focus:ring-[#ff8a47]/50"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Filter categories */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {categories.map((cat) => {
          const isActive = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={clsx(
                'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer active:scale-95',
                isActive
                  ? 'bg-[#ff6b1a] text-white shadow-[0_0_16px_rgba(255,107,26,0.45)]'
                  : 'border border-white/10 bg-white/[0.04] text-zinc-300 hover:border-white/20 hover:bg-white/[0.08] hover:text-white',
              )}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Grid of events */}
      {displayedItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.02] py-12 text-center">
          <Activity className="h-10 w-10 text-zinc-600 mb-2" />
          <p className="text-sm font-semibold text-zinc-300">Žádné entity neodpovídají filtrům</p>
          <p className="mt-1 text-xs text-zinc-500">Zkuste upravit vyhledávání nebo zvolit jinou kategorii.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveCategory('all');
            }}
            className="mt-4 rounded-full border border-white/10 bg-white/[0.06] px-4 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.12] transition-colors cursor-pointer"
          >
            Obnovit filtry
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {displayedItems.map((entity) => {
            const active = isEntityActive(entity);
            const controllable =
              entity.domain === 'light' ||
              entity.domain === 'switch' ||
              entity.domain === 'fan';
            const name = getEntityFriendlyName(entity);
            const sub = DOMAIN_LABELS[entity.domain] ?? entity.domain;
            const areaName = entity.area_id ? areaNameById.get(entity.area_id) : null;

            return (
              <div
                key={entity.entity_id}
                onClick={controllable ? () => void toggleEntity(entity.entity_id) : undefined}
                className={clsx(
                  'flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 transition-all',
                  controllable && 'cursor-pointer hover:border-[#ff8a47]/40 hover:bg-white/[0.07] active:scale-[0.99]',
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={clsx(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
                      active
                        ? 'border-[#ff8a47]/40 bg-[#ff8a47]/15 text-[#ff9c54] shadow-[0_0_12px_rgba(255,138,61,0.3)]'
                        : 'border-white/10 bg-white/[0.05] text-zinc-400',
                    )}
                  >
                    {entity.domain === 'light' ? (
                      <Lightbulb className="h-4 w-4" />
                    ) : entity.domain === 'switch' ? (
                      <Zap className="h-4 w-4" />
                    ) : entity.domain === 'climate' || entity.attributes.device_class === 'temperature' ? (
                      <Thermometer className="h-4 w-4" />
                    ) : entity.domain === 'media_player' ? (
                      <Tv className="h-4 w-4" />
                    ) : entity.domain === 'fan' ? (
                      <Fan className="h-4 w-4" />
                    ) : (
                      <Activity className="h-4 w-4" />
                    )}
                  </div>

                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-sm font-semibold text-zinc-100">{name}</div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400">
                      <span>{sub}</span>
                      {areaName && (
                        <>
                          <span className="text-zinc-600">·</span>
                          <span className="text-zinc-300 font-medium">{areaName}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right leading-tight">
                  <div
                    className={clsx(
                      'telemetry-num text-xs font-bold px-2 py-1 rounded-lg border',
                      active
                        ? 'border-[#ff8a47]/30 bg-[#ff8a47]/10 text-[#ff9c54]'
                        : 'border-white/10 bg-white/[0.03] text-zinc-300',
                    )}
                  >
                    {formatShortState(entity)}
                  </div>
                  <div className="telemetry-num mt-1 text-[10px] text-zinc-500">
                    {formatTimeHHMM(entity.last_changed || entity.last_updated)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
