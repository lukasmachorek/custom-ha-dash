import { useMemo, useState } from 'react';
import {
  Activity,
  Battery,
  Cpu,
  DoorClosed,
  DoorOpen,
  HardDrive,
  Monitor,
  Music,
  Pause,
  Play,
  Power,
  Server,
  Speaker,
  Tv,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { getEntityFriendlyName, type HaEntityState } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

const BINARY_CLASSES = new Set([
  'connectivity',
  'running',
  'door',
  'opening',
  'window',
  'plug',
  'power',
  'problem',
  'motion',
]);

const BINARY_NAME_PATTERN = /pc|nas|server|door|dvere|online|ping|printer|tiskarna/i;
const TELEMETRY_SENSOR_PATTERN =
  /cpu|ram|mem|nas|rpi|server|disk|load|power|prikon|spotreba|battery|baterie|pc|tiskarna/i;
const TELEMETRY_DEVICE_CLASSES = new Set(['power', 'battery', 'data_size']);

function getMediaPlayerIcon(entity: HaEntityState) {
  const haystack = `${entity.entity_id} ${entity.attributes.friendly_name ?? ''} ${entity.attributes.device_class ?? ''}`.toLowerCase();
  if (/tv|televiz|apple_tv|shield|chromecast|lg|samsung/.test(haystack)) return Tv;
  if (/repro|speaker|sonos|homepod|echo|audio/.test(haystack)) return Speaker;
  return Music;
}

function getMediaStateLabel(state: string): string {
  switch (state) {
    case 'playing':
      return 'Přehrává';
    case 'paused':
      return 'Pozastaveno';
    case 'idle':
      return 'Nečinný';
    case 'on':
      return 'Zapnuto';
    case 'standby':
      return 'Pohotovost';
    case 'off':
      return 'Vypnuto';
    case 'unavailable':
      return 'Nedostupné';
    default:
      return state;
  }
}

interface TelemetryBadge {
  entity: HaEntityState;
  label: string;
  valueText: string;
  tone: 'emerald' | 'amber' | 'sky' | 'rose' | 'slate';
  Icon: typeof Cpu;
}

function buildTelemetryBadge(entity: HaEntityState): TelemetryBadge {
  const label = getEntityFriendlyName(entity);
  const haystack = `${entity.entity_id} ${label}`.toLowerCase();

  if (entity.domain === 'binary_sensor') {
    const dc = (entity.attributes.device_class ?? '').toLowerCase();
    const isOn = entity.state === 'on';

    if (dc === 'door' || dc === 'opening' || dc === 'window' || /dvere|door|okno/.test(haystack)) {
      return {
        entity,
        label,
        valueText: isOn ? 'Otevřeno' : 'Zavřeno',
        tone: isOn ? 'amber' : 'emerald',
        Icon: isOn ? DoorOpen : DoorClosed,
      };
    }

    if (dc === 'connectivity' || /online|pc|nas|server|ping/.test(haystack)) {
      const Icon = /pc|komp|desktop/.test(haystack)
        ? Monitor
        : /nas|server|rpi/.test(haystack)
          ? Server
          : isOn
            ? Wifi
            : WifiOff;
      return {
        entity,
        label,
        valueText: isOn ? 'Online' : 'Offline',
        tone: isOn ? 'emerald' : 'slate',
        Icon,
      };
    }

    if (dc === 'running') {
      return {
        entity,
        label,
        valueText: isOn ? 'Běží' : 'Klid',
        tone: isOn ? 'sky' : 'slate',
        Icon: Activity,
      };
    }

    if (dc === 'problem') {
      return {
        entity,
        label,
        valueText: isOn ? 'Problém' : 'OK',
        tone: isOn ? 'rose' : 'emerald',
        Icon: Activity,
      };
    }

    return {
      entity,
      label,
      valueText: isOn ? 'Aktivní' : 'Neaktivní',
      tone: isOn ? 'sky' : 'slate',
      Icon: Activity,
    };
  }

  // Numeric sensor
  const unit = entity.attributes.unit_of_measurement ?? '';
  const num = Number.parseFloat(entity.state);
  const formattedVal = Number.isFinite(num)
    ? `${num.toLocaleString('cs-CZ', { maximumFractionDigits: num >= 10 ? 0 : 1 })}${unit ? ` ${unit}` : ''}`
    : `${entity.state}${unit ? ` ${unit}` : ''}`;

  if (/cpu/.test(haystack)) {
    const high = Number.isFinite(num) && (unit === '°C' ? num >= 70 : num >= 85);
    return {
      entity,
      label,
      valueText: formattedVal,
      tone: high ? 'amber' : 'sky',
      Icon: Cpu,
    };
  }
  if (/ram|mem|disk/.test(haystack)) {
    const high = Number.isFinite(num) && num >= 85;
    return {
      entity,
      label,
      valueText: formattedVal,
      tone: high ? 'amber' : 'sky',
      Icon: HardDrive,
    };
  }
  if (entity.attributes.device_class === 'battery' || /battery|baterie/.test(haystack)) {
    const low = Number.isFinite(num) && num <= 20;
    return {
      entity,
      label,
      valueText: formattedVal,
      tone: low ? 'rose' : 'emerald',
      Icon: Battery,
    };
  }
  if (entity.attributes.device_class === 'power' || unit === 'W') {
    const active = Number.isFinite(num) && num >= 5;
    return {
      entity,
      label,
      valueText: formattedVal,
      tone: active ? 'amber' : 'slate',
      Icon: Zap,
    };
  }
  return {
    entity,
    label,
    valueText: formattedVal,
    tone: 'sky',
    Icon: Server,
  };
}

const TONE_DOT: Record<TelemetryBadge['tone'], string> = {
  emerald: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]',
  amber: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]',
  sky: 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.75)]',
  rose: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]',
  slate: 'bg-slate-500',
};

const TONE_TEXT: Record<TelemetryBadge['tone'], string> = {
  emerald: 'text-emerald-300',
  amber: 'text-amber-300',
  sky: 'text-sky-300',
  rose: 'text-rose-300',
  slate: 'text-slate-400',
};

export function MediaDevicesWidget() {
  const { entityList, callService } = useDashboard();
  const [localVolumes, setLocalVolumes] = useState<Record<string, number>>({});
  const [showAllTelemetry, setShowAllTelemetry] = useState(false);

  const { mediaPlayers, telemetryBadges } = useMemo(() => {
    const players = entityList
      .filter((e) => e.domain === 'media_player')
      .sort((a, b) => {
        const aPlaying = a.state === 'playing' ? 0 : a.state === 'off' ? 2 : 1;
        const bPlaying = b.state === 'playing' ? 0 : b.state === 'off' ? 2 : 1;
        if (aPlaying !== bPlaying) return aPlaying - bPlaying;
        return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
      });

    const systemSensors: HaEntityState[] = [];
    for (const e of entityList) {
      if (e.domain === 'binary_sensor') {
        const dc = (e.attributes.device_class ?? '').toLowerCase();
        if (BINARY_CLASSES.has(dc) || BINARY_NAME_PATTERN.test(e.entity_id)) {
          systemSensors.push(e);
        }
      } else if (e.domain === 'sensor') {
        const dc = (e.attributes.device_class ?? '').toLowerCase();
        const haystack = `${e.entity_id} ${e.attributes.friendly_name ?? ''}`;
        if (TELEMETRY_DEVICE_CLASSES.has(dc) || TELEMETRY_SENSOR_PATTERN.test(haystack)) {
          systemSensors.push(e);
        }
      }
    }

    // Prioritize connectivity/door & NAS CPU/RAM sensors before raw outlet wattages
    systemSensors.sort((a, b) => {
      const rank = (ent: HaEntityState) => {
        if (ent.domain === 'binary_sensor') return 0;
        if (/nas|cpu|ram|server|rpi/i.test(ent.entity_id)) return 1;
        if (ent.attributes.device_class === 'battery') return 2;
        return 3;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return getEntityFriendlyName(a).localeCompare(getEntityFriendlyName(b), 'cs');
    });

    return {
      mediaPlayers: players,
      telemetryBadges: systemSensors.map(buildTelemetryBadge),
    };
  }, [entityList]);

  if (mediaPlayers.length === 0 && telemetryBadges.length === 0) {
    return null;
  }

  const handlePlayPause = async (player: HaEntityState) => {
    const nextState = player.state === 'playing' ? 'paused' : 'playing';
    await callService(
      {
        domain: 'media_player',
        service: 'media_play_pause',
        target: { entity_id: player.entity_id },
      },
      { state: nextState },
    );
  };

  const handleTogglePower = async (player: HaEntityState) => {
    const turningOn = player.state === 'off' || player.state === 'standby';
    await callService(
      {
        domain: 'media_player',
        service: turningOn ? 'turn_on' : 'turn_off',
        target: { entity_id: player.entity_id },
      },
      { state: turningOn ? 'idle' : 'off' },
    );
  };

  const handleToggleMute = async (player: HaEntityState) => {
    const nextMuted = !Boolean(player.attributes.is_volume_muted);
    await callService(
      {
        domain: 'media_player',
        service: 'volume_mute',
        serviceData: { is_volume_muted: nextMuted },
        target: { entity_id: player.entity_id },
      },
      { attributes: { ...player.attributes, is_volume_muted: nextMuted } },
    );
  };

  const commitVolume = async (player: HaEntityState, pct: number) => {
    const level = Math.round(Math.min(100, Math.max(0, pct))) / 100;
    setLocalVolumes((prev) => {
      const next = { ...prev };
      delete next[player.entity_id];
      return next;
    });
    await callService(
      {
        domain: 'media_player',
        service: 'volume_set',
        serviceData: { volume_level: level },
        target: { entity_id: player.entity_id },
      },
      { attributes: { ...player.attributes, volume_level: level, is_volume_muted: false } },
    );
  };

  const visibleTelemetry = showAllTelemetry ? telemetryBadges : telemetryBadges.slice(0, 6);
  const hiddenTelemetryCount = telemetryBadges.length - visibleTelemetry.length;

  return (
    <section className="glass-card rounded-2xl p-4" aria-label="Média a zařízení">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-400/20">
            <Activity className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Média &amp; Zařízení
          </h2>
        </div>
        {mediaPlayers.some((p) => p.state === 'playing') && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-300 ring-1 ring-sky-400/25">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" />
            Přehrává
          </span>
        )}
      </div>

      {/* Media players */}
      {mediaPlayers.length > 0 && (
        <div className="space-y-2.5">
          {mediaPlayers.map((player) => {
            const Icon = getMediaPlayerIcon(player);
            const name = getEntityFriendlyName(player);
            const isOff = player.state === 'off' || player.state === 'unavailable';
            const isPlaying = player.state === 'playing';
            const isMuted = Boolean(player.attributes.is_volume_muted);
            const serverVolPct =
              typeof player.attributes.volume_level === 'number'
                ? Math.round(player.attributes.volume_level * 100)
                : 35;
            const volPct = localVolumes[player.entity_id] ?? serverVolPct;

            const title =
              player.attributes.media_title ||
              player.attributes.app_name ||
              player.attributes.source ||
              name;
            const subtitleParts = [
              player.attributes.media_artist,
              player.attributes.app_name && player.attributes.app_name !== title
                ? player.attributes.app_name
                : null,
              title !== name ? name : null,
            ].filter(Boolean);
            const subtitle =
              subtitleParts.length > 0 ? subtitleParts.join(' • ') : getMediaStateLabel(player.state);

            return (
              <div
                key={player.entity_id}
                className={`rounded-xl border p-3 transition-colors ${
                  isPlaying
                    ? 'border-sky-400/25 bg-gradient-to-br from-slate-900/80 via-slate-900/60 to-sky-950/25'
                    : 'border-slate-800/80 bg-slate-900/45'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                        isPlaying
                          ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                          : isOff
                            ? 'border-slate-800 bg-slate-900/80 text-slate-500'
                            : 'border-slate-700/70 bg-slate-800/75 text-slate-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-100">
                        {isOff ? name : title}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">
                        {isOff ? getMediaStateLabel(player.state) : subtitle}
                      </div>
                    </div>
                  </div>

                  {/* Playback & Power buttons */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!isOff && (
                      <button
                        type="button"
                        onClick={() => handlePlayPause(player)}
                        aria-label={isPlaying ? `Pozastavit ${name}` : `Přehrát ${name}`}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-all active:scale-95 ${
                          isPlaying
                            ? 'border-sky-400/40 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                            : 'border-slate-700/70 bg-slate-800/75 text-slate-200 hover:border-sky-400/35 hover:text-white'
                        }`}
                      >
                        {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleTogglePower(player)}
                      aria-label={isOff ? `Zapnout ${name}` : `Vypnout ${name}`}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-all active:scale-95 ${
                        isOff
                          ? 'border-slate-800 bg-slate-900/70 text-slate-500 hover:border-slate-700 hover:text-slate-300'
                          : 'border-slate-700/70 bg-slate-800/60 text-slate-300 hover:border-amber-400/35 hover:text-amber-200'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Mute & compact volume slider */}
                {!isOff && (
                  <div className="mt-2.5 flex items-center gap-2 border-t border-slate-800/70 pt-2">
                    <button
                      type="button"
                      onClick={() => handleToggleMute(player)}
                      aria-label={isMuted ? `Zrušit ztlumení ${name}` : `Ztlumit ${name}`}
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors ${
                        isMuted
                          ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {isMuted ? (
                        <VolumeX className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </button>

                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={isMuted ? 0 : volPct}
                      aria-label={`Hlasitost ${name}`}
                      style={{
                        background: `linear-gradient(to right, rgba(56, 189, 248, 0.85) 0%, rgba(56, 189, 248, 0.85) ${isMuted ? 0 : volPct}%, rgba(148, 163, 184, 0.18) ${isMuted ? 0 : volPct}%, rgba(148, 163, 184, 0.18) 100%)`,
                      }}
                      onChange={(e) =>
                        setLocalVolumes((prev) => ({
                          ...prev,
                          [player.entity_id]: Number(e.target.value),
                        }))
                      }
                      onPointerUp={(e) => commitVolume(player, Number(e.currentTarget.value))}
                      onKeyUp={(e) => commitVolume(player, Number(e.currentTarget.value))}
                      className="flex-1 cursor-pointer"
                    />

                    <span className="w-8 text-right font-mono text-[10px] text-slate-400 tabular-nums">
                      {isMuted ? '0%' : `${volPct}%`}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* PC / NAS / System telemetry strip */}
      {telemetryBadges.length > 0 && (
        <div className={mediaPlayers.length > 0 ? 'mt-3' : ''}>
          <div className="grid grid-cols-2 gap-1.5">
            {visibleTelemetry.map((item) => {
              const Icon = item.Icon;
              return (
                <div
                  key={item.entity.entity_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/50 px-2.5 py-2"
                  title={`${item.label}: ${item.valueText}`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate text-[11px] text-slate-300">{item.label}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className={`h-1.5 w-1.5 rounded-full ${TONE_DOT[item.tone]}`} />
                    <span
                      className={`font-mono text-[11px] font-medium tabular-nums ${TONE_TEXT[item.tone]}`}
                    >
                      {item.valueText}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {(hiddenTelemetryCount > 0 || showAllTelemetry) && telemetryBadges.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllTelemetry((prev) => !prev)}
              className="mt-2 w-full rounded-lg border border-slate-800/80 bg-slate-900/40 py-1 text-center text-[11px] font-medium text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-200"
            >
              {showAllTelemetry
                ? 'Zobrazit méně'
                : `Zobrazit další senzory (+${hiddenTelemetryCount})`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export default MediaDevicesWidget;
