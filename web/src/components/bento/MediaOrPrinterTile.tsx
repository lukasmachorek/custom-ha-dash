import React, { useMemo } from 'react';
import clsx from 'clsx';
import {
  Disc3,
  Fan,
  Flame,
  Pause,
  Play,
  Power,
  Printer,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getEntityFriendlyName } from '@home-dashboard/shared';
import { useDashboard } from '../../store/useDashboard';

/**
 * Top-left Bento card on the right grid:
 * - Renders the GlassHome Media Player card when a media_player.* exists
 * - Automatically adapts into a sleek Klipper 3D Printer & Core 200S card when no media_player is configured
 */
export const MediaOrPrinterTile: React.FC = () => {
  const { entityList, entities, callService, toggleEntity } = useDashboard();

  const primaryMedia = useMemo(() => {
    const players = entityList.filter((e) => e.domain === 'media_player');
    if (players.length === 0) return null;
    return players.find((p) => p.state === 'playing') ?? players[0];
  }, [entityList]);

  const printerInfo = useMemo(() => {
    const sw =
      entityList.find(
        (e) =>
          e.domain === 'switch' &&
          (e.entity_id.toLowerCase().includes('tiskarna') ||
            e.entity_id.toLowerCase().includes('printer')),
      ) ?? null;
    const printState = entities['sensor.klipper_current_print_state'] ?? null;
    const bedTemp = entities['sensor.klipper_bed_temperature'] ?? null;
    const extTemp = entities['sensor.klipper_extruder_temperature'] ?? null;
    const filename = entities['sensor.klipper_filename'] ?? null;
    const power = entities['sensor.3d_tiskarna_power'] ?? null;
    const fan = entityList.find((e) => e.domain === 'fan') ?? null;

    return { sw, printState, bedTemp, extTemp, filename, power, fan };
  }, [entities, entityList]);

  // 1. MEDIA PLAYER MODE (GlassHome exact layout)
  if (primaryMedia) {
    const isPlaying = primaryMedia.state === 'playing';
    const isMuted = Boolean(primaryMedia.attributes.is_volume_muted);
    const artist =
      primaryMedia.attributes.media_artist ||
      primaryMedia.attributes.app_name ||
      getEntityFriendlyName(primaryMedia);
    const title =
      primaryMedia.attributes.media_title ||
      (isPlaying ? 'Přehrává se' : 'Pozastaveno');

    return (
      <section
        aria-label="Přehrávač médií"
        className="glass-card relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-[28px] p-5"
      >
        {/* Ambient vinyl/artwork glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: isPlaying
              ? 'radial-gradient(circle at 50% 45%, rgba(255, 107, 26, 0.22) 0%, rgba(24, 24, 28, 0.5) 55%, rgba(14, 14, 17, 0.96) 100%)'
              : 'radial-gradient(circle at 50% 45%, rgba(255, 255, 255, 0.05) 0%, rgba(18, 18, 21, 0.95) 75%)',
          }}
        />

        {/* Header: Artist + Title + Mute button */}
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-zinc-400">{artist}</div>
            <h2 className="truncate text-base font-bold tracking-tight text-zinc-50">{title}</h2>
          </div>
          <button
            type="button"
            aria-label={isMuted ? 'Zapnout zvuk' : 'Ztlumit zvuk'}
            onClick={() =>
              void callService(
                {
                  domain: 'media_player',
                  service: 'volume_mute',
                  target: { entity_id: primaryMedia.entity_id },
                  serviceData: { is_volume_muted: !isMuted },
                },
                { attributes: { ...primaryMedia.attributes, is_volume_muted: !isMuted } },
              )
            }
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            {isMuted ? <VolumeX className="h-4 w-4 text-[#ff8a47]" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Center stylized glowing disc artwork */}
        <div className="relative z-10 my-3 flex flex-1 items-center justify-center">
          <div
            className={clsx(
              'relative flex h-24 w-24 items-center justify-center rounded-full border transition-all duration-500',
              isPlaying
                ? 'border-[#ff6b1a]/45 bg-gradient-to-br from-[#2a1d15] via-[#17171a] to-[#121215] shadow-[0_0_40px_-4px_rgba(255,107,26,0.45)]'
                : 'border-white/10 bg-[#141417]',
            )}
          >
            <Disc3
              className={clsx(
                'h-12 w-12 transition-colors',
                isPlaying ? 'text-[#ff8a47] animate-spin [animation-duration:10s]' : 'text-zinc-600',
              )}
            />
          </div>
        </div>

        {/* Bottom Transport Controls */}
        <div className="relative z-10 flex items-center justify-center gap-6 pt-1">
          <button
            type="button"
            aria-label="Předchozí"
            onClick={() =>
              void callService({
                domain: 'media_player',
                service: 'media_previous_track',
                target: { entity_id: primaryMedia.entity_id },
              })
            }
            className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/8 hover:text-white cursor-pointer"
          >
            <SkipBack className="h-4.5 w-4.5 fill-current" />
          </button>

          <button
            type="button"
            aria-label={isPlaying ? 'Pozastavit' : 'Přehrát'}
            onClick={() => void toggleEntity(primaryMedia.entity_id)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/12 bg-white/[0.08] text-white transition-all hover:border-[#ff6b1a]/50 hover:bg-[#ff6b1a]/20 active:scale-95 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-5 w-5 fill-current" />
            )}
          </button>

          <button
            type="button"
            aria-label="Další"
            onClick={() =>
              void callService({
                domain: 'media_player',
                service: 'media_next_track',
                target: { entity_id: primaryMedia.entity_id },
              })
            }
            className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/8 hover:text-white cursor-pointer"
          >
            <SkipForward className="h-4.5 w-4.5 fill-current" />
          </button>
        </div>
      </section>
    );
  }

  // 2. KLIPPER 3D PRINTER & CORE 200S MODE (for real HA without media_player)
  const isPrinterOn = printerInfo.sw?.state === 'on';
  const isFanOn = printerInfo.fan?.state === 'on';
  const stateRaw = printerInfo.printState?.state;
  const printStateLabel =
    !isPrinterOn || !stateRaw || stateRaw === 'unavailable' || stateRaw === 'unknown'
      ? isPrinterOn
        ? 'Připravena'
        : 'Vypnuto'
      : stateRaw;

  const parseTemp = (s?: string) => {
    const n = s ? Number.parseFloat(s) : Number.NaN;
    return Number.isFinite(n) ? `${Math.round(n)}°C` : '—';
  };

  return (
    <section
      aria-label="3D tiskárna a čistička"
      className="glass-card relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-[28px] p-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isPrinterOn
            ? 'radial-gradient(circle at 80% 15%, rgba(255, 107, 26, 0.22) 0%, transparent 60%)'
            : 'radial-gradient(circle at 80% 15%, rgba(255, 255, 255, 0.04) 0%, transparent 60%)',
        }}
      />

      {/* Header */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={clsx(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border',
              isPrinterOn
                ? 'border-[#ff6b1a]/45 bg-[#ff6b1a]/15 text-[#ff8a47]'
                : 'border-white/10 bg-white/[0.05] text-zinc-400',
            )}
          >
            <Printer className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-zinc-400">Klipper</div>
            <h2 className="truncate text-base font-bold tracking-tight text-zinc-50">
              3D Tiskárna
            </h2>
          </div>
        </div>

        {printerInfo.sw && (
          <button
            type="button"
            aria-label={isPrinterOn ? 'Vypnout 3D tiskárnu' : 'Zapnout 3D tiskárnu'}
            onClick={() => void toggleEntity(printerInfo.sw!.entity_id)}
            className={clsx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all cursor-pointer active:scale-95',
              isPrinterOn
                ? 'orange-orb-active'
                : 'border-white/12 bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12] hover:text-white',
            )}
          >
            <Power className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Telemetry */}
      <div className="relative z-10 my-3 space-y-2">
        <div className="flex items-center justify-between rounded-2xl border border-white/8 bg-black/30 px-3.5 py-2.5">
          <span className="text-xs text-zinc-400">Stav tisku</span>
          <span
            className={clsx(
              'telemetry-num text-xs font-semibold',
              isPrinterOn ? 'text-[#ff9b54]' : 'text-zinc-400',
            )}
          >
            {printStateLabel}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-white/8 bg-black/30 px-3 py-2">
            <div className="flex items-center gap-1 text-[10px] text-zinc-500">
              <Flame className="h-3 w-3 text-[#ff6b1a]" />
              Tryska
            </div>
            <div className="telemetry-num mt-0.5 text-sm font-bold text-zinc-100">
              {parseTemp(printerInfo.extTemp?.state)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/8 bg-black/30 px-3 py-2">
            <div className="text-[10px] text-zinc-500">Podložka</div>
            <div className="telemetry-num mt-0.5 text-sm font-bold text-zinc-100">
              {parseTemp(printerInfo.bedTemp?.state)}
            </div>
          </div>
        </div>
      </div>

      {/* Footer: Core 200S Air Purifier Quick Row */}
      {printerInfo.fan && (
        <button
          type="button"
          onClick={() => void toggleEntity(printerInfo.fan!.entity_id)}
          className={clsx(
            'relative z-10 flex w-full items-center justify-between rounded-2xl border px-3.5 py-2 text-xs font-medium transition-all cursor-pointer active:scale-[0.98]',
            isFanOn
              ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/18'
              : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200',
          )}
        >
          <span className="flex items-center gap-2">
            <Fan className={clsx('h-3.5 w-3.5', isFanOn && 'animate-spin [animation-duration:5s]')} />
            <span>Čistička Core 200S</span>
          </span>
          <span className="telemetry-num font-semibold">{isFanOn ? 'ZAP' : 'VYP'}</span>
        </button>
      )}
    </section>
  );
};
