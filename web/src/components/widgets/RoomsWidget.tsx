import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Droplets,
  Fan,
  Flame,
  Home,
  Lightbulb,
  Plug,
  Power,
  Thermometer,
} from 'lucide-react';
import {
  getEntityFriendlyName,
  kelvinToRgb,
  type HaArea,
  type HaEntityState,
} from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

const CONTROLLABLE_DOMAINS = new Set(['light', 'switch', 'climate', 'fan']);
const DOMAIN_SORT_ORDER: Record<string, number> = {
  light: 0,
  switch: 1,
  fan: 2,
  climate: 3,
};

const SYSTEM_SENSOR_PATTERN = /cpu|gpu|nas|disk|rpi|server|processor|battery|baterie/i;

interface RoomGroup {
  area: HaArea;
  controllables: HaEntityState[];
  lights: HaEntityState[];
  activeLights: HaEntityState[];
  tempSensor: HaEntityState | null;
  humiditySensor: HaEntityState | null;
  powerSensors: HaEntityState[];
}

function formatLightRatioCz(active: number, total: number): string {
  if (total === 1) return `${active}/${total} světlo`;
  if (total >= 2 && total <= 4) return `${active}/${total} světla`;
  return `${active}/${total} světel`;
}

function getLightColorRgb(entity: HaEntityState): [number, number, number] {
  if (Array.isArray(entity.attributes.rgb_color) && entity.attributes.rgb_color.length === 3) {
    return entity.attributes.rgb_color;
  }
  if (typeof entity.attributes.color_temp_kelvin === 'number') {
    return kelvinToRgb(entity.attributes.color_temp_kelvin);
  }
  if (typeof entity.attributes.color_temp === 'number' && entity.attributes.color_temp > 0) {
    return kelvinToRgb(Math.round(1_000_000 / entity.attributes.color_temp));
  }
  return [251, 191, 36];
}

function formatNumeric(raw: string, decimals = 1): string | null {
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return null;
  return n.toLocaleString('cs-CZ', {
    minimumFractionDigits: decimals === 0 ? 0 : 0,
    maximumFractionDigits: decimals,
  });
}

function findLinkedPowerWatts(
  entity: HaEntityState,
  roomPowerSensors: HaEntityState[],
  allEntities: Record<string, HaEntityState>,
  pinPowerMap: Map<string, string>,
): number | null {
  if (typeof entity.attributes.current_power_w === 'number') {
    return entity.attributes.current_power_w;
  }
  if (typeof entity.attributes.power === 'number') {
    return entity.attributes.power;
  }

  const mappedSensorId = pinPowerMap.get(entity.entity_id);
  if (mappedSensorId && allEntities[mappedSensorId]) {
    const val = Number.parseFloat(allEntities[mappedSensorId].state);
    if (Number.isFinite(val)) return val;
  }

  if (entity.device_id) {
    const sameDeviceSensor = roomPowerSensors.find((s) => s.device_id === entity.device_id);
    if (sameDeviceSensor) {
      const val = Number.parseFloat(sameDeviceSensor.state);
      if (Number.isFinite(val)) return val;
    }
  }

  const objectId = entity.entity_id.split('.')[1] ?? '';
  const baseToken = objectId.replace(/_(zasuvka|switch|plug|outlet)$/, '');
  if (baseToken.length >= 3) {
    const prefixSensor = roomPowerSensors.find((s) => s.entity_id.includes(baseToken));
    if (prefixSensor) {
      const val = Number.parseFloat(prefixSensor.state);
      if (Number.isFinite(val)) return val;
    }
  }

  return null;
}

export function RoomsWidget() {
  const { areas, entities, entityList, config, toggleEntity, callService } = useDashboard();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const hasAutoExpandedRef = useRef(false);

  const pinPowerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pin of config.pins ?? []) {
      if (pin.powerSensorEntityId) {
        map.set(pin.entityId, pin.powerSensorEntityId);
      }
    }
    return map;
  }, [config.pins]);

  const rooms = useMemo<RoomGroup[]>(() => {
    const hidden = new Set(config.hiddenAreas ?? []);
    const byArea = new Map<string, HaEntityState[]>();

    for (const entity of entityList) {
      if (!entity.area_id || hidden.has(entity.area_id)) continue;
      const list = byArea.get(entity.area_id);
      if (list) list.push(entity);
      else byArea.set(entity.area_id, [entity]);
    }

    const groups: RoomGroup[] = [];

    for (const area of areas) {
      if (hidden.has(area.area_id)) continue;
      const areaEntities = byArea.get(area.area_id) ?? [];
      if (areaEntities.length === 0) continue;

      const controllables = areaEntities
        .filter((e) => CONTROLLABLE_DOMAINS.has(e.domain))
        .sort((a, b) => {
          const da = DOMAIN_SORT_ORDER[a.domain] ?? 9;
          const db = DOMAIN_SORT_ORDER[b.domain] ?? 9;
          if (da !== db) return da - db;
          return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
        });

      const tempSensor =
        areaEntities.find(
          (e) =>
            e.domain === 'sensor' &&
            !SYSTEM_SENSOR_PATTERN.test(e.entity_id) &&
            (e.attributes.device_class === 'temperature' ||
              e.attributes.unit_of_measurement === '°C') &&
            Number.isFinite(Number.parseFloat(e.state)),
        ) ?? null;

      const humiditySensor =
        areaEntities.find(
          (e) =>
            e.domain === 'sensor' &&
            !SYSTEM_SENSOR_PATTERN.test(e.entity_id) &&
            e.attributes.device_class === 'humidity' &&
            Number.isFinite(Number.parseFloat(e.state)),
        ) ?? null;

      const powerSensors = areaEntities.filter(
        (e) =>
          e.domain === 'sensor' &&
          (e.attributes.device_class === 'power' || e.attributes.unit_of_measurement === 'W'),
      );

      if (controllables.length === 0 && !tempSensor && !humiditySensor) {
        continue;
      }

      const lights = controllables.filter((e) => e.domain === 'light');
      const activeLights = lights.filter((e) => e.state === 'on');

      groups.push({
        area,
        controllables,
        lights,
        activeLights,
        tempSensor,
        humiditySensor,
        powerSensors,
      });
    }

    return groups;
  }, [areas, entityList, config.hiddenAreas]);

  // Expand the first room with active lights once on initial data load for immediate glanceability
  useEffect(() => {
    if (hasAutoExpandedRef.current || rooms.length === 0) return;
    hasAutoExpandedRef.current = true;
    const firstActive = rooms.find((r) => r.activeLights.length > 0 && r.controllables.length > 0);
    if (firstActive) {
      setExpandedIds(new Set([firstActive.area.area_id]));
    }
  }, [rooms]);

  if (rooms.length === 0) {
    return null;
  }

  const toggleExpand = (areaId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(areaId)) next.delete(areaId);
      else next.add(areaId);
      return next;
    });
  };

  const handleToggleRoomLights = async (
    e: React.MouseEvent,
    room: RoomGroup,
  ) => {
    e.stopPropagation();
    if (room.lights.length === 0) return;
    const anyOn = room.activeLights.length > 0;
    const targetIds = anyOn
      ? room.activeLights.map((l) => l.entity_id)
      : room.lights.map((l) => l.entity_id);

    await callService({
      domain: 'light',
      service: anyOn ? 'turn_off' : 'turn_on',
      target: { entity_id: targetIds },
    });
  };

  const handleToggleDevice = async (entity: HaEntityState) => {
    if (entity.domain === 'climate') {
      const nextMode = entity.state === 'off' ? 'heat' : 'off';
      await callService(
        {
          domain: 'climate',
          service: 'set_hvac_mode',
          serviceData: { hvac_mode: nextMode },
          target: { entity_id: entity.entity_id },
        },
        { state: nextMode },
      );
      return;
    }
    await toggleEntity(entity.entity_id);
  };

  return (
    <section className="glass-card rounded-2xl p-4" aria-label="Místnosti">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-400/20">
            <Home className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Místnosti
          </h2>
        </div>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          {rooms.length} {rooms.length === 1 ? 'zóna' : rooms.length <= 4 ? 'zóny' : 'zón'}
        </span>
      </div>

      <div className="space-y-2">
        {rooms.map((room) => {
          const isExpanded = expandedIds.has(room.area.area_id);
          const hasLights = room.lights.length > 0;
          const anyLightOn = room.activeLights.length > 0;
          const tempStr = room.tempSensor ? formatNumeric(room.tempSensor.state, 1) : null;
          const humStr = room.humiditySensor ? formatNumeric(room.humiditySensor.state, 0) : null;

          return (
            <div
              key={room.area.area_id}
              className={`overflow-hidden rounded-xl border transition-colors ${
                anyLightOn
                  ? 'border-amber-400/20 bg-slate-900/65'
                  : 'border-slate-800/80 bg-slate-900/45'
              }`}
            >
              {/* Room header */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => room.controllables.length > 0 && toggleExpand(room.area.area_id)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && room.controllables.length > 0) {
                    e.preventDefault();
                    toggleExpand(room.area.area_id);
                  }
                }}
                aria-expanded={isExpanded}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 transition-colors ${
                  room.controllables.length > 0 ? 'cursor-pointer hover:bg-slate-800/50' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {room.controllables.length > 0 ? (
                      isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      )
                    ) : (
                      <span className="w-3.5 shrink-0" />
                    )}
                    <span className="truncate text-sm font-medium text-slate-100">
                      {room.area.name}
                    </span>
                  </div>

                  {/* Ambient pills & light count */}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-5">
                    {tempStr && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 tabular-nums">
                        <Thermometer className="h-2.5 w-2.5 text-sky-400" />
                        {tempStr} °C
                      </span>
                    )}
                    {humStr && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 tabular-nums">
                        <Droplets className="h-2.5 w-2.5 text-cyan-400" />
                        {humStr} %
                      </span>
                    )}
                    {hasLights && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
                          anyLightOn
                            ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/20'
                            : 'bg-slate-800/60 text-slate-400'
                        }`}
                      >
                        <Lightbulb className="h-2.5 w-2.5" />
                        {formatLightRatioCz(room.activeLights.length, room.lights.length)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Quick room light toggle */}
                {hasLights && (
                  <button
                    type="button"
                    onClick={(e) => handleToggleRoomLights(e, room)}
                    title={
                      anyLightOn
                        ? `Zhasnout všechna světla v místnosti ${room.area.name}`
                        : `Rozsvítit světla v místnosti ${room.area.name}`
                    }
                    aria-label={
                      anyLightOn
                        ? `Zhasnout světla v ${room.area.name}`
                        : `Rozsvítit světla v ${room.area.name}`
                    }
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-all active:scale-95 ${
                      anyLightOn
                        ? 'border-amber-400/40 bg-amber-500/20 text-amber-300 shadow-[0_0_14px_-4px_rgba(245,158,11,0.75)] hover:bg-amber-500/30'
                        : 'border-slate-700/70 bg-slate-800/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Expanded controllable devices */}
              {isExpanded && room.controllables.length > 0 && (
                <div className="divide-y divide-slate-800/70 border-t border-slate-800/70 bg-slate-950/35 px-2.5 py-1">
                  {room.controllables.map((device) => {
                    const isOn =
                      device.domain === 'climate'
                        ? device.state !== 'off' && device.state !== 'unavailable'
                        : device.state === 'on';
                    const name = getEntityFriendlyName(device);
                    const brightnessPct =
                      device.domain === 'light' &&
                      isOn &&
                      typeof device.attributes.brightness === 'number'
                        ? Math.max(1, Math.round((device.attributes.brightness / 255) * 100))
                        : null;
                    const lightRgb =
                      device.domain === 'light' && isOn ? getLightColorRgb(device) : null;
                    const powerW =
                      device.domain === 'switch'
                        ? findLinkedPowerWatts(device, room.powerSensors, entities, pinPowerMap)
                        : null;

                    return (
                      <button
                        key={device.entity_id}
                        type="button"
                        onClick={() => handleToggleDevice(device)}
                        className="group flex w-full items-center justify-between gap-2.5 py-2 text-left transition-colors hover:bg-slate-800/35 first:rounded-t-lg last:rounded-b-lg px-1.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                              isOn
                                ? device.domain === 'light'
                                  ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                                  : device.domain === 'climate'
                                    ? 'border-orange-400/35 bg-orange-500/15 text-orange-300'
                                    : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                                : 'border-slate-800 bg-slate-900/70 text-slate-500 group-hover:text-slate-300'
                            }`}
                            style={
                              lightRgb
                                ? {
                                    borderColor: `rgba(${lightRgb[0]}, ${lightRgb[1]}, ${lightRgb[2]}, 0.45)`,
                                    backgroundColor: `rgba(${lightRgb[0]}, ${lightRgb[1]}, ${lightRgb[2]}, 0.16)`,
                                    color: `rgb(${lightRgb[0]}, ${lightRgb[1]}, ${lightRgb[2]})`,
                                  }
                                : undefined
                            }
                          >
                            {device.domain === 'light' && <Lightbulb className="h-3.5 w-3.5" />}
                            {device.domain === 'switch' && <Plug className="h-3.5 w-3.5" />}
                            {device.domain === 'fan' && <Fan className="h-3.5 w-3.5" />}
                            {device.domain === 'climate' && <Flame className="h-3.5 w-3.5" />}
                          </span>

                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-slate-200 group-hover:text-white">
                              {name}
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                              {device.domain === 'light' && (
                                <span>
                                  {isOn
                                    ? brightnessPct !== null
                                      ? `Jas ${brightnessPct} %`
                                      : 'Zapnuto'
                                    : 'Vypnuto'}
                                </span>
                              )}
                              {device.domain === 'switch' && (
                                <span className="tabular-nums">
                                  {isOn
                                    ? powerW !== null && powerW > 0
                                      ? `Zapnuto • ${Math.round(powerW)} W`
                                      : 'Zapnuto'
                                    : 'Vypnuto'}
                                </span>
                              )}
                              {device.domain === 'fan' && (
                                <span>{isOn ? 'Běží' : 'Vypnuto'}</span>
                              )}
                              {device.domain === 'climate' && (
                                <span className="tabular-nums">
                                  {typeof device.attributes.current_temperature === 'number'
                                    ? `${device.attributes.current_temperature.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} °C`
                                    : ''}
                                  {typeof device.attributes.temperature === 'number'
                                    ? ` → ${device.attributes.temperature.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} °C`
                                    : ''}
                                  {device.attributes.hvac_action === 'heating' ? ' • Topí' : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Status pill / toggle indicator */}
                        <div className="flex shrink-0 items-center gap-2">
                          {device.domain === 'switch' && isOn && powerW !== null && powerW > 0 && (
                            <span className="rounded-md bg-sky-500/12 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 ring-1 ring-sky-400/20 tabular-nums">
                              {Math.round(powerW)} W
                            </span>
                          )}
                          {device.domain === 'light' && brightnessPct !== null && (
                            <span className="font-mono text-[10px] text-amber-300/90 tabular-nums">
                              {brightnessPct}%
                            </span>
                          )}
                          <span
                            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                              isOn
                                ? device.domain === 'light'
                                  ? 'bg-amber-500/80'
                                  : 'bg-emerald-500/80'
                                : 'bg-slate-700/80'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                                isOn ? 'translate-x-4.5' : 'translate-x-1'
                              }`}
                            />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default RoomsWidget;
