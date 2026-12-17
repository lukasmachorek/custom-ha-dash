import React, { useMemo } from 'react';
import clsx from 'clsx';
import { getEntityFriendlyName, type HaEntityState } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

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

export const ActivityFeedTile: React.FC = () => {
  const { entityList, toggleEntity } = useDashboard();

  const items = useMemo(() => {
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
      // Prioritize active items slightly among same-timestamp items, otherwise newest first
      const tDiff = Date.parse(b.last_changed || b.last_updated) - Date.parse(a.last_changed || a.last_updated);
      if (!Number.isNaN(tDiff) && Math.abs(tDiff) > 1000) return tDiff;
      const aAct = isEntityActive(a) ? 0 : 1;
      const bAct = isEntityActive(b) ? 0 : 1;
      if (aAct !== bAct) return aAct - bAct;
      return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
    });

    return filtered.slice(0, 12);
  }, [entityList]);

  return (
    <section
      aria-label="Aktivita domácnosti"
      className="glass-card flex min-h-[250px] max-h-[340px] lg:max-h-none flex-col overflow-hidden rounded-[28px] p-5"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-bold tracking-tight text-zinc-50">Aktivita</h2>
        <span className="telemetry-num text-[11px] text-zinc-500">{items.length}</span>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
        {items.map((entity) => {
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
};
