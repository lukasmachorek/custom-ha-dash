import { useMemo } from 'react';
import { Flame, Lightbulb, Plug, Power, Zap } from 'lucide-react';
import { getEntityFriendlyName, type HaEntityState } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

const CZK_PER_KWH = 6.5;

interface ConsumerItem {
  id: string;
  name: string;
  watts: number;
  isEstimated: boolean;
  kind: 'switch' | 'sensor' | 'light';
  toggleEntityId: string | null;
}

function getBaseToken(entityId: string): string {
  const objectId = entityId.split('.')[1] ?? entityId;
  return objectId
    .replace(/_(power|prikon|spotreba|watt|watts|zasuvka|switch|plug|outlet)$/i, '')
    .toLowerCase();
}

function findMatchingSwitch(
  sensor: HaEntityState,
  switches: HaEntityState[],
  sensorToPinEntity: Map<string, string>,
  entities: Record<string, HaEntityState>,
): HaEntityState | null {
  const mappedEntityId = sensorToPinEntity.get(sensor.entity_id);
  if (mappedEntityId) {
    const mapped = entities[mappedEntityId];
    if (mapped && mapped.domain === 'switch') {
      return mapped;
    }
  }

  if (sensor.device_id) {
    const sameDevice = switches.find((sw) => sw.device_id === sensor.device_id);
    if (sameDevice) return sameDevice;
  }

  const sensorToken = getBaseToken(sensor.entity_id);
  if (sensorToken.length >= 3) {
    const exactTokenMatch = switches.find((sw) => getBaseToken(sw.entity_id) === sensorToken);
    if (exactTokenMatch) return exactTokenMatch;

    const partialMatch = switches.find(
      (sw) =>
        sw.entity_id.toLowerCase().includes(sensorToken) ||
        sensor.entity_id.toLowerCase().includes(getBaseToken(sw.entity_id)),
    );
    if (partialMatch) return partialMatch;
  }

  return null;
}

function hasOwnPowerSensor(
  light: HaEntityState,
  powerSensors: HaEntityState[],
  entityToPowerSensor: Map<string, string>,
): boolean {
  if (entityToPowerSensor.has(light.entity_id)) return true;
  if (light.device_id && powerSensors.some((s) => s.device_id === light.device_id)) return true;
  const token = getBaseToken(light.entity_id);
  if (token.length >= 4 && powerSensors.some((s) => getBaseToken(s.entity_id) === token)) {
    return true;
  }
  return false;
}

function formatCzk(value: number): string {
  return value.toLocaleString('cs-CZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function EnergyOverviewWidget() {
  const { entityList, entities, config, toggleEntity } = useDashboard();

  const {
    hasAnyEnergyData,
    totalWatts,
    measuredWatts,
    estimatedLightWatts,
    consumers,
  } = useMemo(() => {
    const powerSensors: HaEntityState[] = [];
    const switches: HaEntityState[] = [];
    const lights: HaEntityState[] = [];

    for (const entity of entityList) {
      if (
        entity.domain === 'sensor' &&
        (entity.attributes.unit_of_measurement === 'W' ||
          entity.attributes.device_class === 'power')
      ) {
        powerSensors.push(entity);
      } else if (entity.domain === 'switch') {
        switches.push(entity);
      } else if (entity.domain === 'light') {
        lights.push(entity);
      }
    }

    const sensorToPinEntity = new Map<string, string>();
    const entityToPowerSensor = new Map<string, string>();
    for (const pin of config.pins ?? []) {
      if (pin.powerSensorEntityId) {
        sensorToPinEntity.set(pin.powerSensorEntityId, pin.entityId);
        entityToPowerSensor.set(pin.entityId, pin.powerSensorEntityId);
      }
    }

    const items: ConsumerItem[] = [];
    let measured = 0;
    let estimatedLights = 0;

    for (const sensor of powerSensors) {
      const watts = Number.parseFloat(sensor.state);
      if (!Number.isFinite(watts) || watts <= 0) continue;
      const rounded = Math.round(watts);
      measured += rounded;

      const matchedSwitch = findMatchingSwitch(sensor, switches, sensorToPinEntity, entities);
      const isSwitchOn = matchedSwitch?.state === 'on';

      items.push({
        id: sensor.entity_id,
        name: matchedSwitch ? getEntityFriendlyName(matchedSwitch) : getEntityFriendlyName(sensor),
        watts: rounded,
        isEstimated: false,
        kind: matchedSwitch ? 'switch' : 'sensor',
        toggleEntityId: isSwitchOn && matchedSwitch ? matchedSwitch.entity_id : null,
      });
    }

    let activeEstimatedLightCount = 0;
    for (const light of lights) {
      if (light.state !== 'on') continue;
      if (hasOwnPowerSensor(light, powerSensors, entityToPowerSensor)) continue;
      const brightness = typeof light.attributes.brightness === 'number' ? light.attributes.brightness : 255;
      const estW = Math.round(4 + (brightness / 255) * 14);
      estimatedLights += estW;
      activeEstimatedLightCount += 1;
    }

    if (estimatedLights > 0) {
      const lightLabel =
        activeEstimatedLightCount === 1
          ? 'Osvětlení (1 světlo)'
          : activeEstimatedLightCount <= 4
            ? `Osvětlení (${activeEstimatedLightCount} světla)`
            : `Osvětlení (${activeEstimatedLightCount} světel)`;

      items.push({
        id: '__estimated_lights__',
        name: lightLabel,
        watts: estimatedLights,
        isEstimated: true,
        kind: 'light',
        toggleEntityId: null,
      });
    }

    items.sort((a, b) => b.watts - a.watts);

    return {
      hasAnyEnergyData: powerSensors.length > 0 || lights.length > 0,
      totalWatts: measured + estimatedLights,
      measuredWatts: measured,
      estimatedLightWatts: estimatedLights,
      consumers: items,
    };
  }, [entityList, entities, config.pins]);

  if (!hasAnyEnergyData) {
    return null;
  }

  const loadMeta =
    totalWatts > 1000
      ? {
          label: 'Vysoká zátěž',
          badgeClass: 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30',
          dotClass: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]',
          barClass: 'bg-gradient-to-r from-rose-500 to-amber-400',
          valueClass: 'text-rose-200',
        }
      : totalWatts >= 300
        ? {
            label: 'Střední zátěž',
            badgeClass: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/30',
            dotClass: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]',
            barClass: 'bg-gradient-to-r from-amber-500 to-yellow-300',
            valueClass: 'text-amber-200',
          }
        : {
            label: 'Nízká zátěž',
            badgeClass: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30',
            dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]',
            barClass: 'bg-gradient-to-r from-emerald-500 to-sky-400',
            valueClass: 'text-emerald-200',
          };

  const czkPerHour = (totalWatts / 1000) * CZK_PER_KWH;
  const czkPerDay = czkPerHour * 24;
  const topConsumers = consumers.slice(0, 5);

  return (
    <section className="glass-card rounded-2xl p-4" aria-label="Přehled spotřeby energie">
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-400/20">
            <Zap className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Spotřeba energie
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${loadMeta.badgeClass}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${loadMeta.dotClass}`} />
          {loadMeta.label}
        </span>
      </div>

      {/* Total power & cost summary */}
      <div className="mb-3 rounded-xl border border-slate-800/80 bg-gradient-to-br from-slate-900/85 via-slate-900/60 to-slate-950/70 p-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-[11px] text-slate-400">Aktuální příkon bytu</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span
                className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${loadMeta.valueClass}`}
              >
                {totalWatts.toLocaleString('cs-CZ')}
              </span>
              <span className="font-mono text-xs font-semibold text-slate-400">W</span>
            </div>
          </div>

          <div className="text-right">
            <div className="font-mono text-xs font-semibold text-slate-100 tabular-nums">
              {formatCzk(czkPerHour)} Kč/h
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
              ~{formatCzk(czkPerDay)} Kč/den
            </div>
          </div>
        </div>

        {/* Subtle breakdown footer */}
        <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/75 pt-2 text-[10px] text-slate-400 tabular-nums">
          <span>
            Měřeno: <strong className="font-mono text-slate-300">{measuredWatts} W</strong>
            {estimatedLightWatts > 0 && (
              <>
                {' '}
                • Světla:{' '}
                <strong className="font-mono text-amber-300/90">~{estimatedLightWatts} W</strong>
              </>
            )}
          </span>
          <span className="font-mono text-slate-500">{CZK_PER_KWH.toFixed(2)} Kč/kWh</span>
        </div>
      </div>

      {/* Top active consumers */}
      {topConsumers.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Top aktivní spotřebiče</span>
            <span className="font-mono text-[10px] text-slate-500">Podíl</span>
          </div>

          {topConsumers.map((item) => {
            const sharePct =
              totalWatts > 0 ? Math.min(100, Math.round((item.watts / totalWatts) * 100)) : 0;

            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800/80 bg-slate-900/45 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                        item.kind === 'light'
                          ? 'bg-amber-500/15 text-amber-300'
                          : item.kind === 'switch'
                            ? 'bg-sky-500/15 text-sky-300'
                            : 'bg-slate-800/80 text-slate-300'
                      }`}
                    >
                      {item.kind === 'light' ? (
                        <Lightbulb className="h-3 w-3" />
                      ) : item.kind === 'switch' ? (
                        <Plug className="h-3 w-3" />
                      ) : (
                        <Flame className="h-3 w-3" />
                      )}
                    </span>
                    <span className="truncate text-xs font-medium text-slate-200">
                      {item.name}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-100 tabular-nums">
                      {item.isEstimated ? `~${item.watts}` : item.watts} W
                    </span>
                    <span className="w-8 text-right font-mono text-[10px] text-slate-400 tabular-nums">
                      {sharePct}%
                    </span>
                    {item.toggleEntityId && (
                      <button
                        type="button"
                        onClick={() => void toggleEntity(item.toggleEntityId!)}
                        title={`Vypnout ${item.name}`}
                        aria-label={`Vypnout ${item.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded-lg border border-rose-400/30 bg-rose-500/12 text-rose-300 transition-colors hover:border-rose-400/55 hover:bg-rose-500/25 active:scale-95"
                      >
                        <Power className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Share progress bar */}
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/85">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      item.kind === 'light'
                        ? 'bg-gradient-to-r from-amber-500/90 to-amber-300/90'
                        : loadMeta.barClass
                    }`}
                    style={{ width: `${Math.max(4, sharePct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800/75 bg-slate-900/35 px-3 py-2.5 text-center text-xs text-slate-400">
          Momentálně neběží žádné měřené spotřebiče ani světla.
        </div>
      )}
    </section>
  );
}

export default EnergyOverviewWidget;
