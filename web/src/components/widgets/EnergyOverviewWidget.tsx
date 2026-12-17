import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Flame, Lightbulb, Lock, Plug, Power, ShieldAlert, Zap } from 'lucide-react';
import { getEntityFriendlyName, type HaEntityState } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

const CZK_PER_KWH = 6.5;
const HOLD_DURATION_MS = 1200;

interface ConsumerItem {
  id: string;
  name: string;
  watts: number;
  isEstimated: boolean;
  kind: 'switch' | 'sensor' | 'light';
  toggleEntityId: string | null;
  defaultProtected: boolean;
}

function getBaseToken(entityId: string): string {
  const objectId = entityId.split('.')[1] ?? entityId;
  return objectId
    .replace(/_(power|prikon|spotreba|watt|watts|zasuvka|switch|plug|outlet)$/i, '')
    .toLowerCase();
}

function isSensitiveOutlet(entityId: string, friendlyName: string): boolean {
  const haystack = `${entityId} ${friendlyName}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    haystack.includes('pc') ||
    haystack.includes('stul') ||
    haystack.includes('stoly') ||
    haystack.includes('nas') ||
    haystack.includes('server') ||
    haystack.includes('tiskarna') ||
    haystack.includes('printer')
  );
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

function formatCzk(value: number): string {
  return value.toLocaleString('cs-CZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function buildDemoSeedHistory(currentWatts: number): number[] {
  const base = Math.max(25, currentWatts);
  const offsets = [
    -0.22, -0.18, -0.25, -0.14, -0.08, -0.12, -0.05, 0.04, 0.09, 0.02, -0.04, 0.06,
    0.12, 0.08, 0.03, -0.02, 0.05, 0.09, 0.04, -0.01, 0.03, 0.01, -0.02, 0,
  ];
  return offsets.map((ratio) => Math.max(5, Math.round(base * (1 + ratio))));
}

/**
 * Pure SVG Sparkline with smooth cubic path, bottom glow gradient, and luminous endpoint dot.
 */
const PowerSparkline: React.FC<{
  points: number[];
  strokeColor: string;
  glowColor: string;
}> = ({ points, strokeColor, glowColor }) => {
  const gradId = useId();
  const safePoints = points.length >= 2 ? points : [points[0] ?? 0, points[0] ?? 0];
  const width = 220;
  const height = 40;
  const padY = 5;

  const minVal = Math.min(...safePoints);
  const maxVal = Math.max(...safePoints);
  const range = Math.max(20, maxVal - minVal);
  const floor = Math.max(0, minVal - range * 0.18);
  const ceil = maxVal + range * 0.14;

  const coords = safePoints.map((val, idx) => {
    const x = (idx / (safePoints.length - 1)) * width;
    const norm = (val - floor) / Math.max(1, ceil - floor);
    const y = height - padY - norm * (height - padY * 2);
    return { x, y };
  });

  // Smooth Catmull-Rom-like quadratic path through midpoints
  let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length - 1; i++) {
    const midX = (coords[i].x + coords[i + 1].x) / 2;
    const midY = (coords[i].y + coords[i + 1].y) / 2;
    linePath += ` Q ${coords[i].x.toFixed(1)} ${coords[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = coords[coords.length - 1];
  linePath += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;

  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="h-10 w-full overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.32" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ filter: `drop-shadow(0 0 5px ${glowColor})` }}
      />
      <circle
        cx={last.x}
        cy={last.y}
        r="3"
        fill="#ffffff"
        style={{ filter: `drop-shadow(0 0 6px ${strokeColor})` }}
      />
    </svg>
  );
};

/**
 * Hold-to-turn-off button (1.2s circular SVG progress ring) protecting sensitive outlets
 * like Gaming PC, desks, or 3D printers from accidental taps.
 */
const HoldPowerButton: React.FC<{
  name: string;
  protectedOutlet: boolean;
  onTrigger: () => void;
  onShortTapHint: () => void;
}> = ({ name, protectedOutlet, onTrigger, onShortTapHint }) => {
  const [progress, setProgress] = useState(0);
  const holdingRef = useRef(false);
  const completedRef = useRef(false);
  const startTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const cancelHold = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    holdingRef.current = false;
    setProgress(0);
  }, []);

  useEffect(() => cancelHold, [cancelHold]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!protectedOutlet) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    holdingRef.current = true;
    completedRef.current = false;
    startTimeRef.current = performance.now();
    e.currentTarget.setPointerCapture(e.pointerId);

    const tick = (now: number) => {
      if (!holdingRef.current) return;
      const ratio = Math.min(1, (now - startTimeRef.current) / HOLD_DURATION_MS);
      setProgress(ratio);
      if (ratio >= 1) {
        completedRef.current = true;
        cancelHold();
        onTrigger();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!protectedOutlet) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasHolding = holdingRef.current;
    cancelHold();
    if (wasHolding && !completedRef.current) {
      onShortTapHint();
    }
  };

  const handleClick = () => {
    if (!protectedOutlet) {
      onTrigger();
    }
  };

  const radius = 10.5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClick={handleClick}
      title={
        protectedOutlet
          ? `Chráněná zásuvka – podrž 1,2 s pro vypnutí (${name})`
          : `Vypnout ${name}`
      }
      aria-label={
        protectedOutlet
          ? `Podrž 1,2 s pro vypnutí ${name}`
          : `Vypnout ${name}`
      }
      className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-all cursor-pointer select-none touch-none ${
        protectedOutlet
          ? progress > 0
            ? 'border-rose-400/75 bg-rose-500/25 text-rose-100 scale-95'
            : 'border-amber-400/35 bg-amber-500/12 text-amber-200 hover:border-rose-400/55 hover:bg-rose-500/18 hover:text-rose-200'
          : 'border-rose-400/30 bg-rose-500/12 text-rose-300 hover:border-rose-400/55 hover:bg-rose-500/25 active:scale-95'
      }`}
    >
      {/* Circular 1.2s hold progress SVG ring */}
      {protectedOutlet && progress > 0 && (
        <svg
          viewBox="0 0 24 24"
          className="pointer-events-none absolute -inset-[1px] h-[26px] w-[26px] -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="12"
            cy="12"
            r={radius}
            fill="none"
            stroke="rgba(251, 113, 133, 0.95)"
            strokeWidth="2.2"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />
        </svg>
      )}

      <Power className="h-3 w-3" />

      {/* Micro shield indicator on protected outlets */}
      {protectedOutlet && progress === 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1 -right-1 flex h-3 w-3 items-center justify-center rounded-full border border-amber-400/50 bg-[#050912] text-amber-300"
        >
          <Lock className="h-[7px] w-[7px]" />
        </span>
      )}
    </button>
  );
};

export function EnergyOverviewWidget() {
  const { entityList, entities, config, demoMode, toggleEntity, showToast } = useDashboard();
  const [history, setHistory] = useState<number[]>([]);
  const seededRef = useRef(false);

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
      const displayName = matchedSwitch
        ? getEntityFriendlyName(matchedSwitch)
        : getEntityFriendlyName(sensor);

      items.push({
        id: sensor.entity_id,
        name: displayName,
        watts: rounded,
        isEstimated: false,
        kind: matchedSwitch ? 'switch' : 'sensor',
        toggleEntityId: isSwitchOn && matchedSwitch ? matchedSwitch.entity_id : null,
        defaultProtected: matchedSwitch
          ? isSensitiveOutlet(matchedSwitch.entity_id, displayName)
          : false,
      });
    }

    // Consistent active light count matching TopBar & QuickScenesWidget (all light.* with state === 'on')
    let activeLightCount = 0;
    for (const light of lights) {
      if (light.state !== 'on') continue;
      activeLightCount += 1;
      if (entityToPowerSensor.has(light.entity_id)) continue;
      const brightness =
        typeof light.attributes.brightness === 'number' ? light.attributes.brightness : 255;
      const estW = Math.round(4 + (brightness / 255) * 14);
      estimatedLights += estW;
    }

    if (estimatedLights > 0 && activeLightCount > 0) {
      const lightLabel =
        activeLightCount === 1
          ? 'Osvětlení (1 světlo)'
          : activeLightCount <= 4
            ? `Osvětlení (${activeLightCount} světla)`
            : `Osvětlení (${activeLightCount} světel)`;

      items.push({
        id: '__estimated_lights__',
        name: lightLabel,
        watts: estimatedLights,
        isEstimated: true,
        kind: 'light',
        toggleEntityId: null,
        defaultProtected: false,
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

  // Maintain rolling 24-point sparkline history (realistic mock seed in Demo mode + live updates)
  useEffect(() => {
    if (!hasAnyEnergyData) return;
    setHistory((prev) => {
      if (!seededRef.current) {
        seededRef.current = true;
        return demoMode
          ? buildDemoSeedHistory(totalWatts)
          : Array.from({ length: 12 }, () => totalWatts);
      }
      if (prev[prev.length - 1] === totalWatts) return prev;
      return [...prev.slice(-23), totalWatts];
    });
  }, [demoMode, hasAnyEnergyData, totalWatts]);

  if (!hasAnyEnergyData) {
    return null;
  }

  const loadMeta =
    totalWatts > 1000
      ? {
          label: 'Vysoká zátěž',
          badgeClass: 'bg-rose-500/15 text-rose-200 ring-1 ring-rose-400/30',
          dotClass: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]',
          barClass: 'bg-gradient-to-r from-rose-500 to-amber-400',
          barShadow: '0 0 10px rgba(251, 113, 133, 0.55)',
          strokeColor: '#fb7185',
          glowColor: 'rgba(251, 113, 133, 0.65)',
          valueClass: 'text-rose-200',
        }
      : totalWatts >= 300
        ? {
            label: 'Střední zátěž',
            badgeClass: 'bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/30',
            dotClass: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]',
            barClass: 'bg-gradient-to-r from-amber-500 to-yellow-300',
            barShadow: '0 0 10px rgba(251, 191, 36, 0.5)',
            strokeColor: '#fbbf24',
            glowColor: 'rgba(251, 191, 36, 0.65)',
            valueClass: 'text-amber-100',
          }
        : {
            label: 'Nízká zátěž',
            badgeClass: 'bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/30',
            dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]',
            barClass: 'bg-gradient-to-r from-emerald-500 to-sky-400',
            barShadow: '0 0 10px rgba(56, 189, 248, 0.5)',
            strokeColor: '#38bdf8',
            glowColor: 'rgba(56, 189, 248, 0.6)',
            valueClass: 'text-emerald-200',
          };

  const czkPerHour = (totalWatts / 1000) * CZK_PER_KWH;
  const czkPerDay = czkPerHour * 24;
  const topConsumers = consumers.slice(0, 5);
  const hasProtectedOutlets = topConsumers.some(
    (c) => c.toggleEntityId && c.defaultProtected,
  );

  return (
    <section className="glass-card rounded-2xl p-4" aria-label="Přehled spotřeby energie">
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25">
            <Zap className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">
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

      {/* Total power, costs & live SVG Sparkline */}
      <div className="mb-3 rounded-xl border border-white/10 bg-slate-950/55 p-3 shadow-inner">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-[11px] text-slate-400">Aktuální příkon bytu</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span
                className={`telemetry-num text-2xl font-bold tracking-tight ${loadMeta.valueClass}`}
              >
                {totalWatts.toLocaleString('cs-CZ')}
              </span>
              <span className="telemetry-num text-xs font-semibold text-slate-400">W</span>
            </div>
          </div>

          <div className="text-right">
            <div className="telemetry-num text-xs font-semibold text-slate-100">
              {formatCzk(czkPerHour)} Kč/h
            </div>
            <div className="telemetry-num mt-0.5 text-[11px] text-slate-400">
              ~{formatCzk(czkPerDay)} Kč/den
            </div>
          </div>
        </div>

        {/* SVG Telemetry Sparkline */}
        <div className="mt-2.5">
          <PowerSparkline
            points={history}
            strokeColor={loadMeta.strokeColor}
            glowColor={loadMeta.glowColor}
          />
        </div>

        {/* Subtle breakdown footer */}
        <div className="mt-1.5 flex items-center justify-between border-t border-white/8 pt-2 text-[10px] text-slate-400">
          <span className="telemetry-num">
            Měřeno: <strong className="text-slate-200">{measuredWatts} W</strong>
            {estimatedLightWatts > 0 && (
              <>
                {' '}
                • Světla: <strong className="text-amber-300/90">~{estimatedLightWatts} W</strong>
              </>
            )}
          </span>
          <span className="telemetry-num text-slate-500">{CZK_PER_KWH.toFixed(2)} Kč/kWh</span>
        </div>
      </div>

      {/* Top active consumers with strict vertical column alignment & laser-tip progress bars */}
      {topConsumers.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
            <span>Top aktivní spotřebiče</span>
            <div className="flex items-center gap-2">
              <span className="w-[54px] text-right">Příkon</span>
              <span className="w-[34px] text-right">Podíl</span>
              <span className="w-[26px]" aria-hidden="true" />
            </div>
          </div>

          {topConsumers.map((item) => {
            const sharePct =
              totalWatts > 0 ? Math.min(100, Math.round((item.watts / totalWatts) * 100)) : 0;
            const barWidth = Math.max(4, sharePct);

            return (
              <div
                key={item.id}
                className="rounded-xl border border-white/8 bg-slate-950/40 px-3 py-2 transition-colors hover:border-white/15"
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

                  {/* Strictly aligned right telemetry columns + fixed 26px action slot */}
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="telemetry-num w-[54px] text-right text-xs font-semibold text-slate-100">
                      {item.isEstimated ? `~${item.watts}` : item.watts} W
                    </span>
                    <span className="telemetry-num w-[34px] text-right text-[10px] text-slate-400">
                      {sharePct}%
                    </span>
                    <div className="flex w-[26px] shrink-0 justify-end">
                      {item.toggleEntityId ? (
                        <HoldPowerButton
                          name={item.name}
                          protectedOutlet={item.defaultProtected}
                          onTrigger={() => {
                            void toggleEntity(item.toggleEntityId!);
                            if (item.defaultProtected) {
                              showToast(`Zásuvka „${item.name}“ vypnuta`, 'info');
                            }
                          }}
                          onShortTapHint={() =>
                            showToast(`Podrž 1,2 s pro bezpečné vypnutí (${item.name})`, 'info')
                          }
                        />
                      ) : (
                        <span className="h-6 w-6" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                </div>

                {/* Slim 4px laser-tip progress bar */}
                <div className="mt-2 h-1 w-full rounded-full bg-white/[0.07]">
                  <div
                    className={`relative h-full rounded-full transition-all duration-500 ${
                      item.kind === 'light'
                        ? 'bg-gradient-to-r from-amber-500/90 to-amber-200'
                        : loadMeta.barClass
                    }`}
                    style={{
                      width: `${barWidth}%`,
                      boxShadow:
                        item.kind === 'light'
                          ? '0 0 10px rgba(251, 191, 36, 0.5)'
                          : loadMeta.barShadow,
                    }}
                  >
                    {/* Hot laser tip dot */}
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1/2 h-1.5 w-1.5 -translate-y-1/2 translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_#fff,0_0_12px_rgba(255,255,255,0.8)]"
                    />
                  </div>
                </div>
              </div>
            );
          })}

          {hasProtectedOutlets && (
            <div className="flex items-center gap-1.5 px-1 pt-0.5 text-[10px] text-slate-500">
              <ShieldAlert className="h-3 w-3 shrink-0 text-amber-400/75" />
              <span>Chráněné zásuvky vypneš podržením tlačítka (1,2 s)</span>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-white/8 bg-slate-950/35 px-3 py-2.5 text-center text-xs text-slate-400">
          Momentálně neběží žádné měřené spotřebiče ani světla.
        </div>
      )}
    </section>
  );
}

export default EnergyOverviewWidget;
