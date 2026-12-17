import React, { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  Clock,
  Disc3,
  Flame,
  Layers,
  Maximize2,
  Pause,
  Play,
  Power,
  Printer,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getEntityFriendlyName, type KlipperStatusResponse } from '@home-dashboard/shared';
import { api } from '../../api/client';
import { useDashboard } from '../../store/useDashboard';

export interface MediaOrPrinterTileProps {
  onExpand?: () => void;
}

function formatEtaTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('cs-CZ', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function mapStateLabelCz(state: KlipperStatusResponse['state'] | undefined, powerOn: boolean): string {
  if (!powerOn || state === 'offline') return 'Vypnuto';
  switch (state) {
    case 'printing':
      return 'Tiskne se';
    case 'paused':
      return 'Pozastaveno';
    case 'complete':
      return 'Dokončeno';
    case 'error':
      return 'Chyba tisku';
    case 'standby':
    default:
      return 'Připravena';
  }
}

/**
 * Top-left Bento card on the right grid:
 * - Always defaults to "3D Tiskárna – Klipper" whenever printer/Klipper entities exist
 * - Offers a small header toggle icon to switch to Media Player if media_player.* entities also exist
 * - Polls api.getKlipperStatus() every 5 seconds and expands into KlipperFullModal on click/Maximize2
 */
export const MediaOrPrinterTile: React.FC<MediaOrPrinterTileProps> = ({ onExpand }) => {
  const { entityList, entities, callService, toggleEntity, showToast } = useDashboard();
  const [showMediaView, setShowMediaView] = useState(false);
  const [klipperStatus, setKlipperStatus] = useState<KlipperStatusResponse | null>(null);
  const [powerBusy, setPowerBusy] = useState(false);

  const primaryMedia = useMemo(() => {
    const players = entityList.filter((e) => e.domain === 'media_player');
    if (players.length === 0) return null;
    return players.find((p) => p.state === 'playing') ?? players[0];
  }, [entityList]);

  const printerInfo = useMemo(() => {
    const sw =
      entityList.find((e) => e.entity_id === 'switch.tiskarna_3d') ??
      entityList.find(
        (e) =>
          e.domain === 'switch' &&
          (e.entity_id.toLowerCase().includes('tiskarna') ||
            e.entity_id.toLowerCase().includes('printer')),
      ) ??
      null;

    const klipperEntities = entityList.filter((e) => e.entity_id.toLowerCase().includes('klipper'));
    const printState =
      entities['sensor.klipper_current_print_state'] ??
      klipperEntities.find((e) => e.entity_id.includes('print_state')) ??
      null;
    const progress =
      entities['sensor.klipper_print_progress'] ??
      klipperEntities.find((e) => e.entity_id.includes('progress')) ??
      null;
    const bedTemp =
      entities['sensor.klipper_bed_temperature'] ??
      klipperEntities.find((e) => e.entity_id.includes('bed') && e.entity_id.includes('temp')) ??
      null;
    const bedTarget =
      entities['sensor.klipper_bed_target'] ??
      klipperEntities.find((e) => e.entity_id.includes('bed') && e.entity_id.includes('target')) ??
      null;
    const extTemp =
      entities['sensor.klipper_extruder_temperature'] ??
      klipperEntities.find((e) => e.entity_id.includes('extruder') && e.entity_id.includes('temp')) ??
      null;
    const extTarget =
      entities['sensor.klipper_extruder_target'] ??
      klipperEntities.find((e) => e.entity_id.includes('extruder') && e.entity_id.includes('target')) ??
      null;
    const filename =
      entities['sensor.klipper_filename'] ??
      klipperEntities.find((e) => e.entity_id.includes('filename')) ??
      null;

    const hasPrinterEntities = Boolean(sw || klipperEntities.length > 0);

    return {
      hasPrinterEntities,
      sw,
      printState,
      progress,
      bedTemp,
      bedTarget,
      extTemp,
      extTarget,
      filename,
    };
  }, [entities, entityList]);

  const showPrinterCard = printerInfo.hasPrinterEntities && !showMediaView;

  const fetchKlipper = useCallback(async () => {
    try {
      const data = await api.getKlipperStatus();
      setKlipperStatus(data);
    } catch {
      // Keep HA entity fallback when polling fails
    }
  }, []);

  useEffect(() => {
    if (!showPrinterCard) return;
    let active = true;

    const load = async () => {
      try {
        const data = await api.getKlipperStatus();
        if (active) setKlipperStatus(data);
      } catch {
        // Fallback to HA entities
      }
    };

    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [showPrinterCard]);

  // 1. MEDIA PLAYER VIEW (only when no printer exists OR user toggled to media view)
  if (!showPrinterCard && primaryMedia) {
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
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: isPlaying
              ? 'radial-gradient(circle at 50% 45%, rgba(255, 107, 26, 0.22) 0%, rgba(24, 24, 28, 0.5) 55%, rgba(14, 14, 17, 0.96) 100%)'
              : 'radial-gradient(circle at 50% 45%, rgba(255, 255, 255, 0.05) 0%, rgba(18, 18, 21, 0.95) 75%)',
          }}
        />

        <div className="relative z-10 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-zinc-400">{artist}</div>
            <h2 className="truncate text-base font-bold tracking-tight text-zinc-50">{title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {printerInfo.hasPrinterEntities && (
              <button
                type="button"
                title="Přepnout na 3D tiskárnu"
                aria-label="Přepnout zpět na 3D tiskárnu"
                onClick={() => setShowMediaView(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-300 transition-colors hover:border-[#ff6b1a]/45 hover:text-white cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
              </button>
            )}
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
        </div>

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

  // 2. KLIPPER 3D PRINTER CARD (Default primary view)
  const haPowerOn = printerInfo.sw ? printerInfo.sw.state === 'on' : true;
  const powerOn = klipperStatus ? klipperStatus.powerOn : haPowerOn;

  const parseNum = (raw: string | undefined): number | null => {
    if (!raw) return null;
    const n = Number.parseFloat(raw);
    return Number.isFinite(n) ? n : null;
  };

  const haStateRaw = printerInfo.printState?.state?.toLowerCase();
  const effectiveState: KlipperStatusResponse['state'] = !powerOn
    ? 'offline'
    : klipperStatus?.state ??
      (haStateRaw === 'printing' ||
      haStateRaw === 'paused' ||
      haStateRaw === 'complete' ||
      haStateRaw === 'error'
        ? haStateRaw
        : 'standby');

  const isPrinting = effectiveState === 'printing';
  const isPaused = effectiveState === 'paused';

  const progressPct = Math.max(
    0,
    Math.min(
      100,
      klipperStatus?.progressPct ?? parseNum(printerInfo.progress?.state) ?? 0,
    ),
  );

  const extTemp = klipperStatus?.extruderTemp ?? parseNum(printerInfo.extTemp?.state);
  const extTarget = klipperStatus?.extruderTarget ?? parseNum(printerInfo.extTarget?.state) ?? 0;
  const bedTemp = klipperStatus?.bedTemp ?? parseNum(printerInfo.bedTemp?.state);
  const bedTarget = klipperStatus?.bedTarget ?? parseNum(printerInfo.bedTarget?.state) ?? 0;

  const filename =
    klipperStatus?.filename ??
    (printerInfo.filename?.state &&
    printerInfo.filename.state !== 'unknown' &&
    printerInfo.filename.state !== 'unavailable'
      ? printerInfo.filename.state
      : null);

  const etaFormatted = formatEtaTime(klipperStatus?.etaIso);
  const statusLabel = mapStateLabelCz(effectiveState, powerOn);

  const handleTogglePower = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (powerBusy) return;
    setPowerBusy(true);
    try {
      const updated = await api.sendKlipperCommand({ action: 'toggle_power' });
      setKlipperStatus(updated);
      showToast(updated.powerOn ? '3D tiskárna zapnuta' : '3D tiskárna vypnuta', 'success');
    } catch {
      if (printerInfo.sw) {
        await toggleEntity(printerInfo.sw.entity_id);
        void fetchKlipper();
      }
    } finally {
      setPowerBusy(false);
    }
  };

  return (
    <section
      aria-label="3D Tiskárna – Klipper"
      onClick={() => onExpand?.()}
      className={clsx(
        'glass-card relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-[28px] p-4 sm:p-5',
        onExpand && 'cursor-pointer',
      )}
    >
      {/* Ambient status glow */}
      <div
        aria-hidden="true"
        className={clsx(
          'pointer-events-none absolute inset-0 transition-opacity duration-500',
          isPrinting && 'animate-pulse',
        )}
        style={{
          background: !powerOn
            ? 'radial-gradient(circle at 80% 15%, rgba(255, 255, 255, 0.03) 0%, transparent 60%)'
            : isPrinting
              ? 'radial-gradient(circle at 75% 20%, rgba(255, 107, 26, 0.25) 0%, transparent 62%)'
              : 'radial-gradient(circle at 75% 20%, rgba(245, 158, 11, 0.14) 0%, transparent 60%)',
        }}
      />

      {/* Header */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={clsx(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border transition-colors',
              !powerOn
                ? 'border-white/10 bg-white/[0.04] text-zinc-500'
                : isPrinting
                  ? 'border-[#ff6b1a]/50 bg-[#ff6b1a]/18 text-[#ff8a47]'
                  : 'border-white/15 bg-white/[0.07] text-zinc-200',
            )}
          >
            <Printer className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <span>Klipper</span>
              <span
                className={clsx(
                  'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                  !powerOn
                    ? 'bg-zinc-800/80 text-zinc-500'
                    : isPrinting
                      ? 'bg-[#ff6b1a]/20 text-[#ff9b54]'
                      : isPaused
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-300',
                )}
              >
                {statusLabel}
              </span>
            </div>
            <h2 className="truncate text-base font-bold tracking-tight text-zinc-50">
              3D Tiskárna
            </h2>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {primaryMedia && (
            <button
              type="button"
              title="Přepnout na přehrávač médií"
              aria-label="Přepnout na přehrávač médií"
              onClick={(e) => {
                e.stopPropagation();
                setShowMediaView(true);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-400 transition-colors hover:border-white/25 hover:bg-white/[0.1] hover:text-white cursor-pointer"
            >
              <Disc3 className="h-3.5 w-3.5" />
            </button>
          )}
          {onExpand && (
            <button
              type="button"
              title="Otevřít Klipper rozhraní"
              aria-label="Otevřít full-screen Klipper rozhraní"
              onClick={(e) => {
                e.stopPropagation();
                onExpand();
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-300 transition-colors hover:border-[#ff6b1a]/50 hover:bg-white/[0.1] hover:text-white cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
          {(printerInfo.sw || klipperStatus?.powerEntityId) && (
            <button
              type="button"
              disabled={powerBusy}
              aria-label={powerOn ? 'Vypnout 3D tiskárnu' : 'Zapnout 3D tiskárnu'}
              title={powerOn ? 'Vypnout zásuvku tiskárny' : 'Zapnout zásuvku tiskárny'}
              onClick={handleTogglePower}
              className={clsx(
                'flex h-8 w-8 items-center justify-center rounded-full border transition-all cursor-pointer active:scale-95 disabled:opacity-50',
                powerOn
                  ? 'orange-orb-active'
                  : 'border-white/12 bg-white/[0.06] text-zinc-400 hover:bg-white/[0.12] hover:text-white',
              )}
            >
              <Power className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Progress, Filename & ETA */}
      <div className="relative z-10 my-2.5 space-y-2">
        <div className="rounded-2xl border border-white/8 bg-black/35 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-zinc-300">
              {!powerOn
                ? 'Zásuvka vypnuta'
                : filename
                  ? filename
                  : effectiveState === 'complete'
                    ? 'Tisk dokončen'
                    : 'Čeká na úlohu'}
            </span>
            <span
              className={clsx(
                'telemetry-num shrink-0 text-xs font-bold',
                isPrinting ? 'text-[#ff9b54]' : 'text-zinc-300',
              )}
            >
              {powerOn && (isPrinting || isPaused || effectiveState === 'complete')
                ? `${Math.round(progressPct)} %`
                : '—'}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className={clsx(
                'h-full rounded-full transition-all duration-500',
                isPrinting
                  ? 'bg-gradient-to-r from-[#ff6b1a] to-[#f59e0b] shadow-[0_0_12px_rgba(255,107,26,0.65)]'
                  : isPaused
                    ? 'bg-amber-400/80'
                    : effectiveState === 'complete'
                      ? 'bg-emerald-400'
                      : 'bg-zinc-600',
              )}
              style={{ width: `${powerOn ? Math.max(0, Math.min(100, progressPct)) : 0}%` }}
            />
          </div>

          {powerOn && etaFormatted && (isPrinting || isPaused) && (
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3 text-[#ff8a47]" />
                Dotiskne v <strong className="telemetry-num text-zinc-200">{etaFormatted}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Nozzle & Bed Temperatures */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-white/8 bg-black/30 px-3 py-2">
            <div className="flex items-center gap-1 text-[10px] font-medium text-zinc-400">
              <Flame className="h-3 w-3 text-[#ff6b1a]" />
              Tryska
            </div>
            <div className="telemetry-num mt-0.5 flex items-baseline gap-1 text-sm font-bold text-zinc-100">
              <span>{extTemp !== null ? `${Math.round(extTemp)}°C` : '—'}</span>
              {powerOn && extTarget > 0 && (
                <span className="text-[11px] font-normal text-zinc-500">/ {Math.round(extTarget)}°</span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-white/8 bg-black/30 px-3 py-2">
            <div className="flex items-center gap-1 text-[10px] font-medium text-zinc-400">
              <Layers className="h-3 w-3 text-amber-400" />
              Podložka
            </div>
            <div className="telemetry-num mt-0.5 flex items-baseline gap-1 text-sm font-bold text-zinc-100">
              <span>{bedTemp !== null ? `${Math.round(bedTemp)}°C` : '—'}</span>
              {powerOn && bedTarget > 0 && (
                <span className="text-[11px] font-normal text-zinc-500">/ {Math.round(bedTarget)}°</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer CTA to open full-screen Klipper */}
      {onExpand && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExpand();
          }}
          className="relative z-10 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#ff6b1a]/30 bg-[#ff6b1a]/12 px-3 py-2 text-xs font-semibold text-[#ff9b54] transition-all hover:border-[#ff6b1a]/55 hover:bg-[#ff6b1a]/20 hover:text-white cursor-pointer active:scale-[0.98]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>Otevřít Klipper</span>
        </button>
      )}
    </section>
  );
};
