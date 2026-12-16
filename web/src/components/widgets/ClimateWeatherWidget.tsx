import { useMemo } from 'react';
import {
  Cloud,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudRain,
  CloudRainWind,
  CloudSnow,
  CloudSun,
  Droplets,
  Flame,
  Gauge,
  Minus,
  Moon,
  Plus,
  Snowflake,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import { getEntityFriendlyName, type HaEntityState } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

const SYSTEM_SENSOR_PATTERN = /cpu|gpu|nas|disk|rpi|server|processor|battery|baterie/i;

function getWeatherConditionMeta(condition: string) {
  const normalized = condition.toLowerCase();
  switch (normalized) {
    case 'sunny':
      return { label: 'Jasno', Icon: Sun, iconClass: 'text-amber-400' };
    case 'clear-night':
      return { label: 'Jasná noc', Icon: Moon, iconClass: 'text-sky-300' };
    case 'partlycloudy':
      return { label: 'Polojasno', Icon: CloudSun, iconClass: 'text-amber-300' };
    case 'cloudy':
      return { label: 'Zataženo', Icon: Cloud, iconClass: 'text-slate-300' };
    case 'rainy':
      return { label: 'Déšť', Icon: CloudRain, iconClass: 'text-sky-400' };
    case 'pouring':
      return { label: 'Silný déšť', Icon: CloudRainWind, iconClass: 'text-sky-300' };
    case 'lightning':
    case 'lightning-rainy':
      return { label: 'Bouřka', Icon: CloudLightning, iconClass: 'text-amber-400' };
    case 'snowy':
      return { label: 'Sněžení', Icon: Snowflake, iconClass: 'text-cyan-200' };
    case 'snowy-rainy':
      return { label: 'Déšť se sněhem', Icon: CloudSnow, iconClass: 'text-cyan-300' };
    case 'fog':
      return { label: 'Mlha', Icon: CloudFog, iconClass: 'text-slate-400' };
    case 'windy':
    case 'windy-variant':
      return { label: 'Větrno', Icon: Wind, iconClass: 'text-sky-300' };
    case 'hail':
      return { label: 'Krupobití', Icon: CloudHail, iconClass: 'text-cyan-300' };
    default:
      return { label: condition || 'Neznámo', Icon: CloudSun, iconClass: 'text-slate-300' };
  }
}

function getHvacActionMeta(entity: HaEntityState): {
  label: string;
  badgeClass: string;
  Icon: typeof Flame | null;
} {
  if (entity.state === 'off') {
    return {
      label: 'Vypnuto',
      badgeClass: 'bg-slate-800/80 text-slate-400 ring-1 ring-slate-700/60',
      Icon: null,
    };
  }
  const action = (entity.attributes.hvac_action ?? '').toLowerCase();
  if (action === 'heating' || (action === '' && entity.state === 'heat')) {
    return {
      label: 'Topí',
      badgeClass: 'bg-amber-500/18 text-amber-300 ring-1 ring-amber-400/30',
      Icon: Flame,
    };
  }
  if (action === 'cooling' || (action === '' && entity.state === 'cool')) {
    return {
      label: 'Chladí',
      badgeClass: 'bg-sky-500/18 text-sky-300 ring-1 ring-sky-400/30',
      Icon: Snowflake,
    };
  }
  if (action === 'idle') {
    return {
      label: 'Nečinný',
      badgeClass: 'bg-slate-800/80 text-slate-300 ring-1 ring-slate-700/70',
      Icon: null,
    };
  }
  if (action === 'off') {
    return {
      label: 'Vypnuto',
      badgeClass: 'bg-slate-800/80 text-slate-400 ring-1 ring-slate-700/60',
      Icon: null,
    };
  }
  return {
    label: entity.state === 'auto' ? 'Auto' : 'Aktivní',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25',
    Icon: null,
  };
}

function formatDayShortCz(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '—';
  const raw = new Intl.DateTimeFormat('cs-CZ', { weekday: 'short' }).format(d);
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/\.$/, '');
}

function formatTemp(value: number | undefined, decimals = 1): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toLocaleString('cs-CZ', {
    minimumFractionDigits: decimals === 0 ? 0 : 0,
    maximumFractionDigits: decimals,
  });
}

export function ClimateWeatherWidget() {
  const { entityList, callService } = useDashboard();

  const { weather, climates, avgIndoorTemp, avgIndoorHumidity } = useMemo(() => {
    const primaryWeather = entityList.find((e) => e.domain === 'weather') ?? null;
    const climateEntities = entityList
      .filter((e) => e.domain === 'climate')
      .sort((a, b) => getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs'));

    const indoorTemps: number[] = [];
    const indoorHums: number[] = [];

    for (const e of entityList) {
      if (e.domain !== 'sensor' || SYSTEM_SENSOR_PATTERN.test(e.entity_id)) continue;
      const val = Number.parseFloat(e.state);
      if (!Number.isFinite(val)) continue;
      if (e.attributes.device_class === 'temperature' && val > 5 && val < 45) {
        indoorTemps.push(val);
      } else if (e.attributes.device_class === 'humidity' && val >= 0 && val <= 100) {
        indoorHums.push(val);
      }
    }

    const avgTemp =
      indoorTemps.length > 0
        ? indoorTemps.reduce((acc, v) => acc + v, 0) / indoorTemps.length
        : null;
    const avgHum =
      indoorHums.length > 0
        ? indoorHums.reduce((acc, v) => acc + v, 0) / indoorHums.length
        : null;

    return {
      weather: primaryWeather,
      climates: climateEntities,
      avgIndoorTemp: avgTemp,
      avgIndoorHumidity: avgHum,
    };
  }, [entityList]);

  if (!weather && climates.length === 0) {
    return null;
  }

  const handleStepTemp = async (climate: HaEntityState, delta: number) => {
    const step = climate.attributes.target_temp_step ?? 0.5;
    const min = climate.attributes.min_temp ?? 10;
    const max = climate.attributes.max_temp ?? 30;
    const currentTarget =
      typeof climate.attributes.temperature === 'number'
        ? climate.attributes.temperature
        : climate.attributes.current_temperature ?? 21;

    const nextTemp = Math.round(Math.min(max, Math.max(min, currentTarget + delta * step)) * 10) / 10;
    if (nextTemp === currentTarget) return;

    await callService(
      {
        domain: 'climate',
        service: 'set_temperature',
        serviceData: { temperature: nextTemp },
        target: { entity_id: climate.entity_id },
      },
      {
        attributes: {
          ...climate.attributes,
          temperature: nextTemp,
        },
      },
    );
  };

  const weatherMeta = weather ? getWeatherConditionMeta(weather.state) : null;
  const WeatherIcon = weatherMeta?.Icon ?? CloudSun;
  const forecast =
    weather && Array.isArray(weather.attributes.forecast)
      ? weather.attributes.forecast.slice(0, 4)
      : [];

  return (
    <section className="glass-card rounded-2xl p-4" aria-label="Počasí a klima">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/20">
            <Thermometer className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Počasí &amp; Klima
          </h2>
        </div>

        {(avgIndoorTemp !== null || avgIndoorHumidity !== null) && (
          <div className="flex items-center gap-1.5 rounded-full bg-slate-900/70 px-2.5 py-0.5 font-mono text-[10px] text-slate-300 ring-1 ring-slate-700/60 tabular-nums">
            <span className="text-slate-400 font-sans">Byt</span>
            {avgIndoorTemp !== null && <span>{formatTemp(avgIndoorTemp, 1)} °C</span>}
            {avgIndoorTemp !== null && avgIndoorHumidity !== null && (
              <span className="text-slate-600">•</span>
            )}
            {avgIndoorHumidity !== null && <span>{Math.round(avgIndoorHumidity)} %</span>}
          </div>
        )}
      </div>

      {/* Weather header & forecast */}
      {weather && weatherMeta && (
        <div className="rounded-xl border border-slate-800/80 bg-gradient-to-br from-slate-900/85 via-slate-900/60 to-sky-950/30 p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-800/75 ring-1 ring-slate-700/60">
                <WeatherIcon className={`h-6 w-6 ${weatherMeta.iconClass}`} />
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
                    {formatTemp(weather.attributes.temperature, 1)}°
                  </span>
                  <span className="text-xs font-medium text-slate-300">{weatherMeta.label}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
                  {typeof weather.attributes.humidity === 'number' && (
                    <span className="inline-flex items-center gap-1">
                      <Droplets className="h-3 w-3 text-cyan-400/85" />
                      {Math.round(weather.attributes.humidity)} %
                    </span>
                  )}
                  {typeof weather.attributes.wind_speed === 'number' && (
                    <span className="inline-flex items-center gap-1">
                      <Wind className="h-3 w-3 text-sky-400/85" />
                      {Math.round(weather.attributes.wind_speed)} km/h
                    </span>
                  )}
                  {typeof weather.attributes.pressure === 'number' && (
                    <span className="inline-flex items-center gap-1">
                      <Gauge className="h-3 w-3 text-slate-400" />
                      {Math.round(weather.attributes.pressure)} hPa
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {forecast.length > 0 && (
            <div className="mt-3 grid grid-cols-4 gap-1.5 border-t border-slate-800/75 pt-2.5">
              {forecast.map((day, idx) => {
                const dayMeta = getWeatherConditionMeta(day.condition);
                const DayIcon = dayMeta.Icon;
                return (
                  <div
                    key={`${day.datetime}-${idx}`}
                    className="flex flex-col items-center rounded-lg bg-slate-950/40 px-1.5 py-1.5 text-center"
                    title={dayMeta.label}
                  >
                    <span className="text-[10px] font-medium text-slate-400">
                      {formatDayShortCz(day.datetime)}
                    </span>
                    <DayIcon className={`my-1 h-4 w-4 ${dayMeta.iconClass}`} />
                    <div className="font-mono text-[11px] leading-none tabular-nums">
                      <span className="font-semibold text-slate-100">
                        {formatTemp(day.temperature, 0)}°
                      </span>
                      {typeof day.templow === 'number' && (
                        <span className="ml-1 text-slate-500">
                          {formatTemp(day.templow, 0)}°
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Climate thermostat cards */}
      {climates.length > 0 && (
        <div className={`space-y-2 ${weather ? 'mt-3' : ''}`}>
          {climates.map((climate) => {
            const name = getEntityFriendlyName(climate);
            const actionMeta = getHvacActionMeta(climate);
            const ActionIcon = actionMeta.Icon;
            const currentTemp = climate.attributes.current_temperature;
            const targetTemp = climate.attributes.temperature;
            const isHeating =
              climate.attributes.hvac_action === 'heating' || climate.state === 'heat';

            return (
              <div
                key={climate.entity_id}
                className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                  isHeating && climate.state !== 'off'
                    ? 'border-amber-400/20 bg-slate-900/65'
                    : 'border-slate-800/80 bg-slate-900/45'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-xs font-semibold text-slate-100">{name}</span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${actionMeta.badgeClass}`}
                    >
                      {ActionIcon && <ActionIcon className="h-2.5 w-2.5" />}
                      {actionMeta.label}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                    Aktuálně{' '}
                    <span className="font-mono font-medium text-slate-200">
                      {formatTemp(currentTemp, 1)} °C
                    </span>
                  </div>
                </div>

                {/* Target temp stepper */}
                <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-700/60 bg-slate-950/60 p-1">
                  <button
                    type="button"
                    onClick={() => handleStepTemp(climate, -1)}
                    aria-label={`Snížit cílovou teplotu pro ${name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white active:scale-95"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[3.2rem] text-center font-mono text-xs font-semibold text-white tabular-nums">
                    {formatTemp(targetTemp, 1)}°
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStepTemp(climate, 1)}
                    aria-label={`Zvýšit cílovou teplotu pro ${name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white active:scale-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default ClimateWeatherWidget;
