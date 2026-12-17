import React, { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  Camera,
  Check,
  Clock,
  FileCode2,
  Flame,
  FolderOpen,
  Globe,
  Layers,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  Power,
  Printer,
  RefreshCw,
  Square,
  Timer,
  VideoOff,
  X,
} from 'lucide-react';
import type { KlipperCommandRequest, KlipperStatusResponse } from '@home-dashboard/shared';
import { ApiError, api } from '../../api/client';
import { useDashboard } from '../../store/useDashboard';

export interface KlipperFullModalProps {
  open: boolean;
  onClose: () => void;
}

function normalizeKlipperInput(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const url = new URL(withProto);
    return url.toString().replace(/\/+$/, '');
  } catch {
    return trimmed;
  }
}

function formatDurationCz(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '0 min';
  const totalSec = Math.round(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs} h ${mins} min`;
  if (mins > 0) return `${mins} min ${secs} s`;
  return `${secs} s`;
}

function formatEtaCz(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('cs-CZ', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatFileSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function getStateBadge(state: KlipperStatusResponse['state'], powerOn: boolean) {
  if (!powerOn || state === 'offline') {
    return {
      text: 'VYPNUTO',
      className: 'border-white/12 bg-zinc-800/80 text-zinc-400',
    };
  }
  switch (state) {
    case 'printing':
      return {
        text: 'TISKNE SE',
        className:
          'border-[#ff6b1a]/60 bg-[#ff6b1a]/20 text-[#ff9b54] shadow-[0_0_20px_rgba(255,107,26,0.28)]',
      };
    case 'paused':
      return {
        text: 'POZASTAVENO',
        className: 'border-amber-400/50 bg-amber-500/20 text-amber-200',
      };
    case 'complete':
      return {
        text: 'DOKONČENO',
        className: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
      };
    case 'error':
      return {
        text: 'CHYBA',
        className: 'border-rose-400/55 bg-rose-500/20 text-rose-200',
      };
    case 'standby':
    default:
      return {
        text: 'PŘIPRAVENA',
        className: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
      };
  }
}

export const KlipperFullModal: React.FC<KlipperFullModalProps> = ({ open, onClose }) => {
  const { config, entityList, entities, showToast } = useDashboard();

  const [status, setStatus] = useState<KlipperStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [cmdBusy, setCmdBusy] = useState(false);

  const [ipInput, setIpInput] = useState(config.klipperUrl ?? '');
  const [savingIp, setSavingIp] = useState(false);

  const [extInput, setExtInput] = useState('210');
  const [bedInput, setBedInput] = useState('60');
  const [extEditing, setExtEditing] = useState(false);
  const [bedEditing, setBedEditing] = useState(false);

  const [webcamTick, setWebcamTick] = useState(() => Date.now());
  const [webcamError, setWebcamError] = useState(false);

  useEffect(() => {
    setIpInput(config.klipperUrl ?? '');
  }, [config.klipperUrl]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const fetchStatus = useCallback(async (withSpinner = false) => {
    if (withSpinner) setLoading(true);
    try {
      const next = await api.getKlipperStatus();
      setStatus(next);
      setWebcamError(false);
    } catch {
      // Keep HA fallback
    } finally {
      if (withSpinner) setLoading(false);
    }
  }, []);

  // Poll Klipper status every 3 seconds while modal is open
  useEffect(() => {
    if (!open) return;
    void fetchStatus(true);
    const timer = window.setInterval(() => {
      void fetchStatus(false);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [open, fetchStatus]);

  // Refresh webcam snapshot every 2.5s while open
  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setWebcamTick(Date.now());
    }, 2500);
    return () => window.clearInterval(timer);
  }, [open]);

  // Sync direct numeric inputs when not actively typing
  useEffect(() => {
    if (!extEditing && status) {
      setExtInput(String(Math.round(status.extruderTarget)));
    }
  }, [extEditing, status]);

  useEffect(() => {
    if (!bedEditing && status) {
      setBedInput(String(Math.round(status.bedTarget)));
    }
  }, [bedEditing, status]);

  const haEntities = useMemo(() => {
    const sw =
      entities['switch.tiskarna_3d'] ??
      entityList.find(
        (e) =>
          e.domain === 'switch' &&
          (e.entity_id.toLowerCase().includes('tiskarna') ||
            e.entity_id.toLowerCase().includes('printer')),
      ) ??
      null;
    const powerSensor =
      entities['sensor.tiskarna_3d_power'] ??
      entityList.find(
        (e) =>
          e.domain === 'sensor' &&
          (e.entity_id.includes('tiskarna') || e.entity_id.includes('printer')) &&
          (e.attributes.device_class === 'power' || e.attributes.unit_of_measurement === 'W'),
      ) ??
      null;
    const camera =
      entityList.find(
        (e) =>
          e.domain === 'camera' &&
          (e.entity_id.toLowerCase().includes('printer') ||
            e.entity_id.toLowerCase().includes('tiskarna') ||
            e.entity_id.toLowerCase().includes('klipper') ||
            e.entity_id.toLowerCase().includes('octoprint')),
      ) ??
      entityList.find((e) => e.domain === 'camera') ??
      null;

    return { sw, powerSensor, camera };
  }, [entities, entityList]);

  if (!open) return null;

  const powerOn = status ? status.powerOn : haEntities.sw ? haEntities.sw.state === 'on' : true;
  const effectiveState: KlipperStatusResponse['state'] = !powerOn
    ? 'offline'
    : status?.state ?? 'standby';

  const isPrinting = effectiveState === 'printing';
  const isPaused = effectiveState === 'paused';
  const progressPct = powerOn ? Math.max(0, Math.min(100, status?.progressPct ?? 0)) : 0;
  const extruderTemp = status?.extruderTemp ?? 0;
  const extruderTarget = status?.extruderTarget ?? 0;
  const bedTemp = status?.bedTemp ?? 0;
  const bedTarget = status?.bedTarget ?? 0;
  const etaTime = formatEtaCz(status?.etaIso);
  const badge = getStateBadge(effectiveState, powerOn);

  const powerWatts = haEntities.powerSensor ? Number.parseFloat(haEntities.powerSensor.state) : null;
  const availableFiles = status?.availableFiles ?? [];

  const sendCommand = async (req: KlipperCommandRequest, successMsg?: string) => {
    if (cmdBusy) return;
    setCmdBusy(true);
    try {
      const updated = await api.sendKlipperCommand(req);
      setStatus(updated);
      if (successMsg) showToast(successMsg, 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Příkaz pro Klipper selhal.';
      showToast(msg, 'error');
    } finally {
      setCmdBusy(false);
    }
  };

  const handleSaveIp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingIp) return;
    setSavingIp(true);
    try {
      const normalizedUrl = normalizeKlipperInput(ipInput);
      await api.saveConfig({
        ...config,
        klipperUrl: normalizedUrl,
        updatedAt: new Date().toISOString(),
      });
      setWebcamError(false);
      await fetchStatus(true);
      showToast(
        normalizedUrl
          ? `Adresa Klipperu uložena (${normalizedUrl})`
          : 'Adresa Klipperu odstraněna',
        'success',
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Nepodařilo se uložit IP adresu.';
      showToast(msg, 'error');
    } finally {
      setSavingIp(false);
    }
  };

  const haCameraPicture =
    typeof haEntities.camera?.attributes.entity_picture === 'string'
      ? haEntities.camera.attributes.entity_picture
      : null;

  const webcamSrc = haCameraPicture
    ? `${haCameraPicture}${haCameraPicture.includes('?') ? '&' : '?'}t=${webcamTick}`
    : powerOn && (status?.webcamUrl || config.klipperUrl)
      ? `/api/v1/klipper/webcam?t=${webcamTick}`
      : null;

  const applyExtruderInput = () => {
    setExtEditing(false);
    const parsed = Number.parseFloat(extInput);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.min(310, Math.round(parsed)));
    void sendCommand(
      { action: 'set_temp', extruderTarget: clamped },
      `Cílová teplota trysky: ${clamped} °C`,
    );
  };

  const applyBedInput = () => {
    setBedEditing(false);
    const parsed = Number.parseFloat(bedInput);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.min(120, Math.round(parsed)));
    void sendCommand(
      { action: 'set_temp', bedTarget: clamped },
      `Cílová teplota podložky: ${clamped} °C`,
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="3D Tiskárna – Klipper"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/82 backdrop-blur-xl p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel animate-spatial-in relative my-auto w-full max-w-6xl rounded-[32px] p-4 sm:p-7"
      >
        {/* TOP BAR: Status, Power, IP Input, Close */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="orange-orb-active flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-50">
                  3D Tiskárna – Klipper
                </h2>
                <span
                  className={clsx(
                    'rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wider',
                    badge.className,
                  )}
                >
                  {badge.text}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                <span>
                  Zdroj:{' '}
                  <strong className="text-zinc-200">
                    {status?.source === 'moonraker'
                      ? 'Moonraker Live'
                      : status?.source === 'ha'
                        ? 'Home Assistant'
                        : 'Demo simulace'}
                  </strong>
                </span>
                {powerWatts !== null && Number.isFinite(powerWatts) && (
                  <span>
                    Příkon:{' '}
                    <strong className="telemetry-num text-zinc-200">
                      {Math.round(powerWatts)} W
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Klipper IP / URL Input Form */}
            <form onSubmit={handleSaveIp} className="flex items-center gap-1.5">
              <div className="flex items-center gap-1.5 rounded-full border border-white/12 bg-black/45 px-3 py-1.5">
                <Globe className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                <input
                  type="text"
                  value={ipInput}
                  onChange={(e) => setIpInput(e.target.value)}
                  placeholder="http://10.0.1.102"
                  aria-label="IP adresa nebo URL Klipper / Moonraker"
                  className="telemetry-num w-40 sm:w-52 bg-transparent text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingIp}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#ff6b1a]/45 bg-[#ff6b1a]/18 px-3 text-xs font-semibold text-[#ff9b54] transition-all hover:bg-[#ff6b1a]/28 hover:text-white cursor-pointer disabled:opacity-50"
              >
                {savingIp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>Uložit IP</span>
              </button>
            </form>

            {/* Printer Outlet Power Toggle */}
            <button
              type="button"
              disabled={cmdBusy}
              onClick={() =>
                void sendCommand(
                  { action: 'toggle_power' },
                  powerOn ? 'Zásuvka tiskárny vypnuta' : 'Zásuvka tiskárny zapnuta',
                )
              }
              className={clsx(
                'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-50',
                powerOn
                  ? 'orange-orb-active'
                  : 'border-white/12 bg-white/[0.05] text-zinc-300 hover:border-white/25 hover:text-white',
              )}
            >
              <Power className="h-3.5 w-3.5" />
              <span>{powerOn ? 'Zásuvka ZAP' : 'Zásuvka VYP'}</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchStatus(true)}
              aria-label="Obnovit stav Klipperu"
              title="Obnovit"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition-colors hover:border-white/25 hover:text-white cursor-pointer"
            >
              <RefreshCw className={clsx('h-4 w-4', loading && 'animate-spin')} />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Zavřít rozhraní Klipper"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-zinc-300 transition-colors hover:border-white/25 hover:text-white cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* MAIN CONTENT GRID */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT 7 COLS: Webcam + Print Progress + Temperature Controls */}
          <div className="space-y-4 lg:col-span-7">
            {/* Webcam / Live Animated Chamber HUD */}
            <div className="glass-card relative overflow-hidden rounded-[26px] border border-white/10">
              <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <Camera className="h-3.5 w-3.5 text-[#ff8a47]" />
                  <span>Webkamera tiskové komory</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                  <span
                    className={clsx(
                      'h-2 w-2 rounded-full',
                      webcamSrc && !webcamError
                        ? 'bg-emerald-400 animate-pulse'
                        : powerOn
                          ? 'bg-[#ff8a47] animate-pulse'
                          : 'bg-zinc-600',
                    )}
                  />
                  {webcamSrc && !webcamError
                    ? 'Živý přenos'
                    : powerOn
                      ? 'Simulovaný HUD náhled'
                      : 'Kamera neaktivní'}
                </span>
              </div>

              <div className="relative aspect-video w-full overflow-hidden bg-[#0c0c0f]">
                {webcamSrc && !webcamError ? (
                  <img
                    src={webcamSrc}
                    alt="Živý obraz z webkamery 3D tiskárny"
                    onError={() => setWebcamError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  /* Realistic Animated Live HUD Preview Fallback */
                  <div className="cockpit-grid-bg relative flex h-full w-full flex-col justify-between p-4 sm:p-5">
                    {/* HUD Corner Reticles */}
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span className="telemetry-num inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/50 px-2.5 py-1">
                        <VideoOff className="h-3 w-3 text-[#ff8a47]" />
                        {!powerOn
                          ? 'Tiskárna vypnuta'
                          : status?.source === 'moonraker'
                            ? 'Stream kamery nedostupný'
                            : 'Live HUD náhled komory'}
                      </span>
                      <span className="telemetry-num rounded-full border border-white/10 bg-black/50 px-2.5 py-1 text-zinc-300">
                        {isPrinting ? `REC · ${progressPct.toFixed(1)} %` : badge.text}
                      </span>
                    </div>

                    {/* Stylized Animated 3D Printer Chamber SVG */}
                    <div className="relative mx-auto flex w-full max-w-md flex-1 items-center justify-center">
                      <svg viewBox="0 0 320 145" className="h-full max-h-44 w-full select-none">
                        {/* Outer frame */}
                        <rect
                          x="36"
                          y="10"
                          width="248"
                          height="122"
                          rx="10"
                          fill="rgba(14,14,18,0.72)"
                          stroke="rgba(255,255,255,0.14)"
                          strokeWidth="1.5"
                        />
                        {/* Heated build plate */}
                        <rect
                          x="68"
                          y="108"
                          width="184"
                          height="10"
                          rx="3"
                          fill={
                            bedTemp > 40 ? 'rgba(245, 158, 11, 0.35)' : 'rgba(255,255,255,0.1)'
                          }
                          stroke={bedTemp > 40 ? '#f59e0b' : 'rgba(255,255,255,0.2)'}
                          strokeWidth="1.2"
                        />
                        {/* Printed model silhouette */}
                        <rect
                          x="118"
                          y={isPrinting || isPaused ? Math.max(58, 108 - (progressPct / 100) * 46) : 96}
                          width="84"
                          height={isPrinting || isPaused ? Math.max(12, (progressPct / 100) * 46) : 12}
                          rx="2"
                          fill="rgba(255, 107, 26, 0.25)"
                          stroke="#ff6b1a"
                          strokeWidth="1.2"
                          opacity={isPrinting || isPaused || effectiveState === 'complete' ? 0.9 : 0.25}
                        />
                        {/* Gantry rail */}
                        <line
                          x1="44"
                          y1={isPrinting ? 48 : 34}
                          x2="276"
                          y2={isPrinting ? 48 : 34}
                          stroke="rgba(255,255,255,0.28)"
                          strokeWidth="3"
                        />
                        {/* Moving Extruder Carriage */}
                        <g
                          style={{
                            transform: isPrinting
                              ? 'translateX(0px)'
                              : 'translateX(0px)',
                            animation: isPrinting
                              ? 'pulse 1.8s ease-in-out infinite'
                              : undefined,
                          }}
                        >
                          <rect
                            x="146"
                            y={isPrinting ? 36 : 22}
                            width="28"
                            height="22"
                            rx="4"
                            fill="#27272a"
                            stroke="#ff8a47"
                            strokeWidth="1.5"
                          />
                          <polygon
                            points={`156,${isPrinting ? 58 : 44} 164,${isPrinting ? 58 : 44} 160,${isPrinting ? 66 : 52}`}
                            fill={extruderTemp > 100 ? '#ff6b1a' : '#a1a1aa'}
                          />
                          {isPrinting && (
                            <circle
                              cx="160"
                              cy="67"
                              r="5"
                              fill="rgba(255,107,26,0.45)"
                              className="animate-ping"
                            />
                          )}
                        </g>
                      </svg>
                    </div>

                    {/* HUD Bottom Telemetry Strip */}
                    <div className="telemetry-num flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/55 px-3.5 py-2 text-[11px]">
                      <span className="text-orange-300">
                        Tryska: <strong>{extruderTemp.toFixed(1)} °C</strong> / {Math.round(extruderTarget)} °C
                      </span>
                      <span className="text-amber-300">
                        Podložka: <strong>{bedTemp.toFixed(1)} °C</strong> / {Math.round(bedTarget)} °C
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Print Progress, ETA & Transport Actions */}
            <div className="glass-card rounded-[26px] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Aktivní úloha
                  </div>
                  <div className="mt-0.5 flex items-center gap-2">
                    <FileCode2 className="h-4.5 w-4.5 shrink-0 text-[#ff8a47]" />
                    <span className="truncate text-base font-bold text-zinc-50">
                      {status?.filename ?? 'Žádný aktivní .gcode soubor'}
                    </span>
                  </div>
                </div>

                <div className="telemetry-num text-2xl font-bold text-[#ff9b54]">
                  {progressPct.toFixed(1)} %
                </div>
              </div>

              {/* Big Orange Progress Bar */}
              <div className="h-3.5 w-full overflow-hidden rounded-full bg-white/[0.08] p-0.5">
                <div
                  className={clsx(
                    'h-full rounded-full transition-all duration-500',
                    isPrinting
                      ? 'bg-gradient-to-r from-[#ff6b1a] via-[#ff8a2b] to-[#f59e0b] shadow-[0_0_16px_rgba(255,107,26,0.7)]'
                      : isPaused
                        ? 'bg-amber-400'
                        : effectiveState === 'complete'
                          ? 'bg-emerald-400'
                          : 'bg-zinc-600',
                  )}
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {/* Duration / Remaining / ETA */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl border border-white/8 bg-black/30 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Timer className="h-3.5 w-3.5 text-zinc-400" />
                    Doba tisku
                  </div>
                  <div className="telemetry-num mt-0.5 text-sm font-bold text-zinc-100">
                    {formatDurationCz(status?.printDurationSec)}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/8 bg-black/30 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Clock className="h-3.5 w-3.5 text-amber-400" />
                    Zbývá
                  </div>
                  <div className="telemetry-num mt-0.5 text-sm font-bold text-zinc-100">
                    {status?.remainingTimeSec !== null && status?.remainingTimeSec !== undefined
                      ? `~${formatDurationCz(status.remainingTimeSec)}`
                      : '—'}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/8 bg-black/30 px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Check className="h-3.5 w-3.5 text-[#ff8a47]" />
                    Dokončení
                  </div>
                  <div className="telemetry-num mt-0.5 text-sm font-bold text-zinc-100">
                    {etaTime ? `Dotiskne se v ${etaTime}` : '—'}
                  </div>
                </div>
              </div>

              {/* Print Control Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {isPrinting && (
                  <button
                    type="button"
                    disabled={cmdBusy}
                    onClick={() => void sendCommand({ action: 'pause' }, 'Tisk pozastaven')}
                    className="inline-flex flex-1 min-w-[140px] items-center justify-center gap-2 rounded-2xl border border-amber-400/45 bg-amber-500/18 px-4 py-2.5 text-xs font-bold text-amber-200 transition-all hover:bg-amber-500/28 cursor-pointer active:scale-95 disabled:opacity-45"
                  >
                    <Pause className="h-4 w-4" />
                    <span>Pozastavit tisk</span>
                  </button>
                )}

                {isPaused && (
                  <button
                    type="button"
                    disabled={cmdBusy}
                    onClick={() => void sendCommand({ action: 'resume' }, 'Tisk pokračuje')}
                    className="inline-flex flex-1 min-w-[140px] items-center justify-center gap-2 rounded-2xl border border-emerald-400/45 bg-emerald-500/18 px-4 py-2.5 text-xs font-bold text-emerald-200 transition-all hover:bg-emerald-500/28 cursor-pointer active:scale-95 disabled:opacity-45"
                  >
                    <Play className="h-4 w-4" />
                    <span>Pokračovat v tisku</span>
                  </button>
                )}

                {(isPrinting || isPaused) && (
                  <button
                    type="button"
                    disabled={cmdBusy}
                    onClick={() => void sendCommand({ action: 'cancel' }, 'Tisk zrušen')}
                    className="inline-flex flex-1 min-w-[140px] items-center justify-center gap-2 rounded-2xl border border-rose-400/45 bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-200 transition-all hover:bg-rose-500/25 cursor-pointer active:scale-95 disabled:opacity-45"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Zrušit tisk</span>
                  </button>
                )}

                {!isPrinting && !isPaused && availableFiles.length > 0 && (
                  <button
                    type="button"
                    disabled={cmdBusy}
                    onClick={() =>
                      void sendCommand(
                        { action: 'start_print', filename: availableFiles[0].filename },
                        `Spuštěn tisk: ${availableFiles[0].filename}`,
                      )
                    }
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[#ff6b1a]/55 bg-[#ff6b1a]/22 px-4 py-2.5 text-xs font-bold text-[#ff9b54] transition-all hover:bg-[#ff6b1a]/32 hover:text-white cursor-pointer active:scale-95 disabled:opacity-45"
                  >
                    <Play className="h-4 w-4" />
                    <span>Spustit tisk ({availableFiles[0].filename})</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS: Temperature Controls & G-Code Print Queue */}
          <div className="space-y-4 lg:col-span-5">
            {/* Temperature Controls */}
            <div className="glass-card rounded-[26px] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-200">
                  Nastavení teploty
                </h3>
                {!powerOn && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                    <AlertTriangle className="h-3 w-3" />
                    Zásuvka vypnuta
                  </span>
                )}
              </div>

              {/* Quick Material Presets */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  disabled={!powerOn || cmdBusy}
                  onClick={() =>
                    void sendCommand(
                      { action: 'set_temp', extruderTarget: 0, bedTarget: 0 },
                      'Ohřev vypnut (0 °C)',
                    )
                  }
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:border-white/25 hover:text-white cursor-pointer disabled:opacity-40"
                >
                  Vypnout 0°C
                </button>
                <button
                  type="button"
                  disabled={!powerOn || cmdBusy}
                  onClick={() =>
                    void sendCommand(
                      { action: 'set_temp', extruderTarget: 205, bedTarget: 60 },
                      'Předehřev PLA (205 / 60 °C)',
                    )
                  }
                  className="rounded-xl border border-[#ff6b1a]/35 bg-[#ff6b1a]/12 px-2.5 py-2 text-xs font-semibold text-[#ff9b54] transition-colors hover:bg-[#ff6b1a]/22 cursor-pointer disabled:opacity-40"
                >
                  PLA 205/60
                </button>
                <button
                  type="button"
                  disabled={!powerOn || cmdBusy}
                  onClick={() =>
                    void sendCommand(
                      { action: 'set_temp', extruderTarget: 235, bedTarget: 75 },
                      'Předehřev PETG (235 / 75 °C)',
                    )
                  }
                  className="rounded-xl border border-amber-400/35 bg-amber-500/12 px-2.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/22 cursor-pointer disabled:opacity-40"
                >
                  PETG 235/75
                </button>
                <button
                  type="button"
                  disabled={!powerOn || cmdBusy}
                  onClick={() =>
                    void sendCommand(
                      { action: 'set_temp', extruderTarget: 250, bedTarget: 100 },
                      'Předehřev ABS (250 / 100 °C)',
                    )
                  }
                  className="rounded-xl border border-rose-400/35 bg-rose-500/12 px-2.5 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/22 cursor-pointer disabled:opacity-40"
                >
                  ABS 250/100
                </button>
              </div>

              {/* Extruder Block */}
              <div className="rounded-2xl border border-white/8 bg-black/30 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <Flame className="h-4 w-4 text-[#ff6b1a]" />
                    Tryska (Extruder)
                  </span>
                  <span className="telemetry-num text-sm font-bold text-zinc-100">
                    {extruderTemp.toFixed(1)} °C{' '}
                    <span className="text-xs font-normal text-zinc-400">
                      / cíl {Math.round(extruderTarget)} °C
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!powerOn || cmdBusy}
                    onClick={() =>
                      void sendCommand({
                        action: 'set_temp',
                        extruderTarget: Math.max(0, Math.round(extruderTarget - 5)),
                      })
                    }
                    className="flex h-9 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.05] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.12] cursor-pointer disabled:opacity-40"
                  >
                    <Minus className="h-3.5 w-3.5" />
                    <span className="telemetry-num">5°</span>
                  </button>

                  <input
                    type="number"
                    min={0}
                    max={310}
                    value={extInput}
                    disabled={!powerOn}
                    aria-label="Cílová teplota trysky"
                    onFocus={() => setExtEditing(true)}
                    onChange={(e) => setExtInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyExtruderInput();
                    }}
                    className="telemetry-num h-9 w-full rounded-xl border border-white/12 bg-black/50 px-3 text-center text-xs font-bold text-zinc-100 focus:border-[#ff6b1a]/60 focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={!powerOn || cmdBusy}
                    onClick={applyExtruderInput}
                    className="h-9 rounded-xl border border-[#ff6b1a]/45 bg-[#ff6b1a]/15 px-3 text-xs font-semibold text-[#ff9b54] hover:bg-[#ff6b1a]/25 cursor-pointer disabled:opacity-40"
                  >
                    OK
                  </button>

                  <button
                    type="button"
                    disabled={!powerOn || cmdBusy}
                    onClick={() =>
                      void sendCommand({
                        action: 'set_temp',
                        extruderTarget: Math.min(310, Math.round(extruderTarget + 5)),
                      })
                    }
                    className="flex h-9 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.05] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.12] cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="telemetry-num">5°</span>
                  </button>
                </div>
              </div>

              {/* Bed Block */}
              <div className="rounded-2xl border border-white/8 bg-black/30 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <Layers className="h-4 w-4 text-amber-400" />
                    Podložka (Bed)
                  </span>
                  <span className="telemetry-num text-sm font-bold text-zinc-100">
                    {bedTemp.toFixed(1)} °C{' '}
                    <span className="text-xs font-normal text-zinc-400">
                      / cíl {Math.round(bedTarget)} °C
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!powerOn || cmdBusy}
                    onClick={() =>
                      void sendCommand({
                        action: 'set_temp',
                        bedTarget: Math.max(0, Math.round(bedTarget - 5)),
                      })
                    }
                    className="flex h-9 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.05] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.12] cursor-pointer disabled:opacity-40"
                  >
                    <Minus className="h-3.5 w-3.5" />
                    <span className="telemetry-num">5°</span>
                  </button>

                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={bedInput}
                    disabled={!powerOn}
                    aria-label="Cílová teplota podložky"
                    onFocus={() => setBedEditing(true)}
                    onChange={(e) => setBedInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') applyBedInput();
                    }}
                    className="telemetry-num h-9 w-full rounded-xl border border-white/12 bg-black/50 px-3 text-center text-xs font-bold text-zinc-100 focus:border-[#ff6b1a]/60 focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={!powerOn || cmdBusy}
                    onClick={applyBedInput}
                    className="h-9 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer disabled:opacity-40"
                  >
                    OK
                  </button>

                  <button
                    type="button"
                    disabled={!powerOn || cmdBusy}
                    onClick={() =>
                      void sendCommand({
                        action: 'set_temp',
                        bedTarget: Math.min(120, Math.round(bedTarget + 5)),
                      })
                    }
                    className="flex h-9 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.05] px-3 text-xs font-semibold text-zinc-200 hover:bg-white/[0.12] cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="telemetry-num">5°</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Print Queue / G-Code Files */}
            <div className="glass-card rounded-[26px] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-zinc-200">
                  <FolderOpen className="h-4 w-4 text-[#ff8a47]" />
                  Soubory pro tisk (.gcode)
                </h3>
                <span className="telemetry-num text-xs text-zinc-500">{availableFiles.length}</span>
              </div>

              {availableFiles.length > 0 ? (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {availableFiles.map((file) => {
                    const isCurrent = status?.filename === file.filename && (isPrinting || isPaused);
                    return (
                      <div
                        key={file.filename}
                        className={clsx(
                          'flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 transition-colors',
                          isCurrent
                            ? 'border-[#ff6b1a]/45 bg-[#ff6b1a]/12'
                            : 'border-white/8 bg-black/30 hover:border-white/18',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-zinc-100">
                            {file.filename}
                          </div>
                          <div className="telemetry-num mt-0.5 flex items-center gap-2 text-[11px] text-zinc-400">
                            <span>{formatFileSize(file.size)}</span>
                            {typeof file.estimatedTimeSec === 'number' && (
                              <span>· ~{formatDurationCz(file.estimatedTimeSec)}</span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={cmdBusy || isPrinting}
                          onClick={() =>
                            void sendCommand(
                              { action: 'start_print', filename: file.filename },
                              `Spuštěn tisk: ${file.filename}`,
                            )
                          }
                          className={clsx(
                            'inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer active:scale-95 disabled:opacity-40',
                            isCurrent
                              ? 'border-[#ff6b1a]/50 bg-[#ff6b1a]/25 text-[#ff9b54]'
                              : 'border-white/12 bg-white/[0.06] text-zinc-200 hover:border-[#ff6b1a]/50 hover:bg-[#ff6b1a]/20 hover:text-white',
                          )}
                        >
                          <Play className="h-3 w-3" />
                          <span>{isCurrent ? 'Tiskne se' : 'Spustit tisk'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl border border-white/8 bg-black/25 p-5 text-center text-xs text-zinc-400">
                  {config.klipperUrl
                    ? 'Žádné .gcode soubory nebyly z Moonrakeru načteny.'
                    : 'Zadej výše IP adresu Klipper / Moonraker serveru pro načtení seznamu .gcode souborů.'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
