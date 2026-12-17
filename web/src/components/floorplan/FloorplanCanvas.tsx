import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Loader2,
  Minus,
  Move,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import { useDashboard } from '../../store/useDashboard';
import {
  AUTO_ROOMS_CLIP,
  BATCAVE_CLIP,
  LightGlowLayer,
  OBYVAK_CLIP,
  analyzeRoomLighting,
  getLightRgbColor,
} from './LightGlowLayer';
import { DevicePin } from './DevicePin';
import { DevicePopover } from './DevicePopover';

// Native aspect ratio of both /floorplan-day.webp and /floorplan-night.webp (771x755)
const FLOORPLAN_WIDTH = 771;
const FLOORPLAN_HEIGHT = 755;
const FLOORPLAN_ASPECT = FLOORPLAN_WIDTH / FLOORPLAN_HEIGHT;

const MIN_ZOOM = 0.85;
const MAX_ZOOM = 2.2;
const ZOOM_STEP = 0.2;

export interface FloorplanCanvasProps {
  /** Reserves visual safe space on the right & top on desktop for floating HUD panels */
  hasFloatingSidebar?: boolean;
  /** Hides desktop mouse hints and uses full-screen stage centering */
  kioskMode?: boolean;
  /** Compact transparent mode for embedding inside the GlassHome Hero Bento card */
  embedded?: boolean;
}

interface RoomLabelSpec {
  id: string;
  name: string;
  xPercent: number;
  yPercent: number;
}

const ROOM_LABELS: RoomLabelSpec[] = [
  { id: 'obyvak', name: 'Obývák', xPercent: 34, yPercent: 42 },
  { id: 'batcave', name: 'Batcave', xPercent: 40, yPercent: 89 },
  { id: 'loznice', name: 'Ložnice', xPercent: 75, yPercent: 86 },
  { id: 'kuchyn', name: 'Kuchyň', xPercent: 61, yPercent: 46 },
  { id: 'koupelna', name: 'Koupelna', xPercent: 76, yPercent: 17 },
  { id: 'chodba', name: 'Chodba', xPercent: 59, yPercent: 28 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export const FloorplanCanvas: React.FC<FloorplanCanvasProps> = ({
  hasFloatingSidebar = false,
  kioskMode = false,
  embedded = false,
}) => {
  const {
    entities,
    entityList,
    config,
    draftConfig,
    editMode,
    savingConfig,
    resolvedTheme,
    selectedPinId,
    setSelectedPinId,
    callService,
    toggleEntity,
    updateDraftConfig,
    saveDraftConfig,
    cancelEditMode,
  } = useDashboard();

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageAreaRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);

  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [draggingPinId, setDraggingPinId] = useState<string | null>(null);
  const [activePopover, setActivePopover] = useState<{
    pinId: string;
    rect: DOMRect | null;
  } | null>(null);

  const panStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const activeConfig = editMode && draftConfig ? draftConfig : config;
  const isNight = resolvedTheme === 'night';

  // Close popover whenever editMode is entered
  useEffect(() => {
    if (editMode) {
      setActivePopover(null);
    }
  }, [editMode]);

  // Compute reactive ambient bleed behind the apartment based on active lights
  const ambientBleed = useMemo(() => {
    const activeLights = entityList.filter((e) => e.domain === 'light' && e.state === 'on');
    if (activeLights.length === 0) {
      return {
        rgb: isNight ? '56, 189, 248' : '186, 230, 253',
        opacity: isNight ? 0.08 : 0.1,
      };
    }

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;

    for (const light of activeLights) {
      const [r, g, b] = getLightRgbColor(light);
      const weight = Math.max(0.25, (light.attributes.brightness ?? 255) / 255);
      rSum += r * weight;
      gSum += g * weight;
      bSum += b * weight;
      weightSum += weight;
    }

    const rAvg = Math.round(rSum / weightSum);
    const gAvg = Math.round(gSum / weightSum);
    const bAvg = Math.round(bSum / weightSum);
    const intensity = Math.min(1, 0.35 + activeLights.length * 0.12);

    return {
      rgb: `${rAvg}, ${gAvg}, ${bAvg}`,
      opacity: (isNight ? 0.2 : 0.12) * intensity,
    };
  }, [entityList, isNight]);

  // Keep the 3D apartment tightly aspect-locked to 771x755 inside the open cockpit area
  useEffect(() => {
    const el = stageAreaRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const padX = embedded ? (rect.width < 480 ? 12 : 20) : rect.width < 640 ? 20 : 48;
      const padY = embedded
        ? rect.height < 360
          ? 8
          : 14
        : rect.width < 640
          ? 28
          : kioskMode
            ? 96
            : 44;
      const availW = Math.max(220, rect.width - padX);
      const availH = Math.max(220, rect.height - padY);

      let width = availW;
      let height = width / FLOORPLAN_ASPECT;
      if (height > availH) {
        height = availH;
        width = height * FLOORPLAN_ASPECT;
      }

      setStageSize({
        width: Math.round(width),
        height: Math.round(height),
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [embedded, hasFloatingSidebar, kioskMode]);

  const clampPan = useCallback(
    (nextX: number, nextY: number, targetScale: number) => {
      if (targetScale <= 1) return { x: 0, y: 0 };
      const maxOffsetX = ((stageSize?.width ?? 680) * (targetScale - 1)) / 2 + 140;
      const maxOffsetY = ((stageSize?.height ?? 665) * (targetScale - 1)) / 2 + 140;
      return {
        x: clamp(nextX, -maxOffsetX, maxOffsetX),
        y: clamp(nextY, -maxOffsetY, maxOffsetY),
      };
    },
    [stageSize],
  );

  const applyZoom = useCallback(
    (nextScaleRaw: number) => {
      const nextScale = Math.round(clamp(nextScaleRaw, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
      setScale(nextScale);
      setPan((prev) => clampPan(prev.x, prev.y, nextScale));
    },
    [clampPan],
  );

  const resetView = useCallback(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Mouse wheel zoom with passive: false
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (activePopover) return;
      e.preventDefault();
      const direction = e.deltaY < 0 ? 1 : -1;
      const factor = Math.abs(e.deltaY) > 60 ? 0.14 : 0.08;
      setScale((prev) => {
        const next = Math.round(clamp(prev + direction * factor, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
        setPan((p) => clampPan(p.x, p.y, next));
        return next;
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [activePopover, clampPan]);

  // Background drag-to-pan when zoomed > 1
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;

    if (editMode && !draggingPinId) {
      setSelectedPinId(null);
    }

    if (scale <= 1) return;

    panStartRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStartRef.current || panStartRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - panStartRef.current.startX;
    const dy = e.clientY - panStartRef.current.startY;
    setPan(clampPan(panStartRef.current.originX + dx, panStartRef.current.originY + dy, scale));
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (panStartRef.current && panStartRef.current.pointerId === e.pointerId) {
      panStartRef.current = null;
      setIsPanning(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  // Drag & Drop pin repositioning in editMode
  const handlePinDragStart = useCallback(
    (pinId: string, e: React.PointerEvent) => {
      if (!editMode) return;
      e.preventDefault();
      e.stopPropagation();
      setDraggingPinId(pinId);
      setSelectedPinId(pinId);

      const updatePinPosition = (clientX: number, clientY: number) => {
        const box = stageBoxRef.current?.getBoundingClientRect();
        if (!box || box.width === 0 || box.height === 0) return;
        const xPercent = Math.round(clamp(((clientX - box.left) / box.width) * 100, 2, 98) * 10) / 10;
        const yPercent = Math.round(clamp(((clientY - box.top) / box.height) * 100, 2, 98) * 10) / 10;

        updateDraftConfig((prev) => ({
          ...prev,
          pins: prev.pins.map((p) => (p.id === pinId ? { ...p, xPercent, yPercent } : p)),
        }));
      };

      const onMove = (moveEvent: PointerEvent) => {
        updatePinPosition(moveEvent.clientX, moveEvent.clientY);
      };

      const onEnd = () => {
        setDraggingPinId(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    },
    [editMode, setSelectedPinId, updateDraftConfig],
  );

  const draggingPin = useMemo(
    () => (draggingPinId ? activeConfig.pins.find((p) => p.id === draggingPinId) ?? null : null),
    [activeConfig.pins, draggingPinId],
  );

  const popoverPin = useMemo(
    () => (activePopover ? activeConfig.pins.find((p) => p.id === activePopover.pinId) ?? null : null),
    [activeConfig.pins, activePopover],
  );
  const popoverEntity = popoverPin ? entities[popoverPin.entityId] : undefined;
  const popoverBacklightEntity = popoverPin?.backlightEntityId
    ? entities[popoverPin.backlightEntityId]
    : undefined;
  const popoverPowerEntity = popoverPin?.powerSensorEntityId
    ? entities[popoverPin.powerSensorEntityId]
    : undefined;

  const roomLighting = useMemo(
    () => analyzeRoomLighting(activeConfig.pins, entities),
    [activeConfig.pins, entities],
  );

  const basePinSizePx = clamp((stageSize?.width ?? 600) * 0.052, 24, 38);
  const pinSizeScale = activeConfig.pinSizeScale ?? 1;
  const labelSizeScale = activeConfig.labelSizeScale ?? 1;
  const baseRoomLabelPx = (stageSize?.width ?? 600) < 460 ? 7.5 : 9.5;
  const roomLabelFontPx = Math.round(clamp(baseRoomLabelPx * labelSizeScale, 6, 18) * 10) / 10;

  return (
    <div
      ref={viewportRef}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      onDoubleClick={(e) => {
        if (
          e.target === viewportRef.current ||
          e.target === stageAreaRef.current ||
          e.target === stageBoxRef.current
        ) {
          resetView();
        }
      }}
      className={clsx(
        'relative flex h-full w-full flex-1 overflow-hidden select-none',
        embedded ? 'min-h-[300px] bg-transparent' : 'min-h-[430px] bg-[#0b0b0d]',
        (scale > 1 || Boolean(draggingPinId)) && 'touch-none',
        scale > 1 && !draggingPinId && (isPanning ? 'cursor-grabbing' : 'cursor-grab'),
      )}
    >
      {/* Technical Blueprint Dot-Grid Background (full-screen map / edit / kiosk only) */}
      {!embedded && (
        <div
          aria-hidden="true"
          className="cockpit-grid-bg pointer-events-none absolute inset-0"
        />
      )}

      {/* Dynamic Reactive Ambient Light Bleed behind the apartment */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-all duration-1000 ease-out"
        style={{
          background: embedded
            ? `radial-gradient(ellipse 60% 60% at 50% 50%, rgba(${ambientBleed.rgb}, ${(ambientBleed.opacity * 0.85).toFixed(3)}) 0%, transparent 72%)`
            : `radial-gradient(ellipse 52% 56% at ${
                hasFloatingSidebar ? '36% 52%' : '50% 50%'
              }, rgba(${ambientBleed.rgb}, ${ambientBleed.opacity.toFixed(3)}) 0%, rgba(18, 18, 22, 0.22) 52%, transparent 78%)`,
        }}
      />

      {/* Open Cockpit Stage Area */}
      <div
        ref={stageAreaRef}
        className={clsx(
          'relative flex h-full w-full items-center justify-center',
          !embedded && hasFloatingSidebar && 'lg:pt-[80px] lg:pr-[396px] xl:pt-[86px] xl:pr-[424px]',
        )}
      >
        {/* Ultra-thin HUD Corner L-Brackets framing the full-screen 3D viewport */}
        {!embedded && (
          <div
            aria-hidden="true"
            className={clsx(
              'pointer-events-none absolute inset-3 sm:inset-5',
              hasFloatingSidebar && 'lg:left-5 lg:top-[84px] lg:bottom-5 lg:right-[408px] xl:top-[88px] xl:right-[436px]',
            )}
          >
            <span className="absolute left-0 top-0 h-5 w-5 border-l border-t border-white/[0.11]" />
            <span className="absolute right-0 top-0 h-5 w-5 border-r border-t border-white/[0.11]" />
            <span className="absolute bottom-0 left-0 h-5 w-5 border-b border-l border-white/[0.11]" />
            <span className="absolute bottom-0 right-0 h-5 w-5 border-b border-r border-white/[0.11]" />
          </div>
        )}

        {/* Top-center Edit Mode Banner */}
        {editMode && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className={clsx(
              'glass-popover animate-spatial-in absolute left-1/2 top-4 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-2xl border-[#ff6b1a]/40 px-3.5 py-2 shadow-2xl',
              hasFloatingSidebar && 'lg:top-[92px]',
            )}
          >
            <div className="flex items-center gap-2 text-xs font-medium text-amber-100">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#ff6b1a]/20 text-[#ff8a47]">
                <Move className="h-3.5 w-3.5" />
              </span>
              <span>
                {draggingPin ? (
                  <span className="telemetry-num text-amber-200">
                    Pozice: X {draggingPin.xPercent.toFixed(1)}% · Y {draggingPin.yPercent.toFixed(1)}%
                  </span>
                ) : (
                  'Režim úprav mapy • Přetáhni piny na přesné místo'
                )}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cancelEditMode}
                disabled={savingConfig}
                className="rounded-xl border border-white/15 bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:border-white/30 hover:text-white disabled:opacity-50 cursor-pointer"
              >
                Zrušit
              </button>
              <button
                type="button"
                onClick={() => void saveDraftConfig()}
                disabled={savingConfig}
                className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/22 px-3 py-1 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-500/32 disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Uložit změny</span>
              </button>
            </div>
          </div>
        )}

        {/* Transformable Floorplan Stage (Zoom + Pan) */}
        <div
          className={clsx(
            'relative flex items-center justify-center will-change-transform',
            !isPanning && !draggingPinId && 'transition-transform duration-200 ease-out',
          )}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
          }}
        >
          {/* Exact 771x755 aspect-locked wrapper matching the floorplan image bounds pixel-for-pixel */}
          <div
            ref={stageBoxRef}
            className="relative"
            style={
              stageSize
                ? { width: `${stageSize.width}px`, height: `${stageSize.height}px` }
                : { width: 'min(92vw, 680px)', aspectRatio: `${FLOORPLAN_WIDTH} / ${FLOORPLAN_HEIGHT}` }
            }
          >
            {/* Base dark 3D Floorplan render */}
            <img
              src="/floorplan-night.webp"
              alt="3D půdorys bytu – noční pohled"
              draggable={false}
              className="floorplan-shadow pointer-events-none absolute inset-0 h-full w-full select-none object-fill opacity-100"
            />

            {/* Selective Day Render Layer 1: Ostatní místnosti na automat (Chodba, Koupelna, Kuchyň, Ložnice) */}
            <img
              src="/floorplan-day.webp"
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ clipPath: AUTO_ROOMS_CLIP }}
              className={clsx(
                'pointer-events-none absolute inset-0 h-full w-full select-none object-fill transition-opacity duration-700 ease-in-out',
                !isNight ? 'opacity-100' : 'opacity-0',
              )}
            />

            {/* Selective Day Render Layer 2: Batcave (rozsvítí se jen při hlavním světle nebo lampě) */}
            <img
              src="/floorplan-day.webp"
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ clipPath: BATCAVE_CLIP }}
              className={clsx(
                'pointer-events-none absolute inset-0 h-full w-full select-none object-fill transition-opacity duration-700 ease-in-out',
                roomLighting.batcave.normalOn ? 'opacity-100' : 'opacity-0',
              )}
            />
            <div
              aria-hidden="true"
              style={{ clipPath: BATCAVE_CLIP }}
              className={clsx(
                'pointer-events-none absolute inset-0 bg-[#04060c]/28 transition-opacity duration-700 ease-in-out',
                !roomLighting.batcave.normalOn && !roomLighting.batcave.backlightOn
                  ? 'opacity-100'
                  : 'opacity-0',
              )}
            />

            {/* Selective Day Render Layer 3: Obývák (rozsvítí se při normálním/stropním světle) */}
            <img
              src="/floorplan-day.webp"
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ clipPath: OBYVAK_CLIP }}
              className={clsx(
                'pointer-events-none absolute inset-0 h-full w-full select-none object-fill transition-opacity duration-700 ease-in-out',
                roomLighting.obyvak.normalLightOn ? 'opacity-100' : 'opacity-0',
              )}
            />
            <div
              aria-hidden="true"
              style={{ clipPath: OBYVAK_CLIP }}
              className={clsx(
                'pointer-events-none absolute inset-0 bg-[#04060c]/25 transition-opacity duration-700 ease-in-out',
                !roomLighting.obyvak.normalLightOn &&
                  !roomLighting.obyvak.tvOn &&
                  !roomLighting.obyvak.kallaxOn
                  ? 'opacity-100'
                  : 'opacity-0',
              )}
            />

            {/* Crisp Cockpit HUD Room Labels */}
            {activeConfig.showRoomLabels && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                {ROOM_LABELS.map((room) => (
                  <div
                    key={room.id}
                    style={{
                      left: `${room.xPercent}%`,
                      top: `${room.yPercent}%`,
                      fontSize: `${roomLabelFontPx}px`,
                    }}
                    className={clsx(
                      'absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/12 bg-[#050912]/72 font-medium uppercase tracking-[0.18em] text-slate-200/85 shadow-[0_4px_12px_rgba(0,0,0,0.55)] backdrop-blur-md',
                      (stageSize?.width ?? 600) < 460 ? 'px-1.5 py-[1px]' : 'px-2.5 py-[2px]',
                    )}
                  >
                    {room.name}
                  </div>
                ))}
              </div>
            )}

            {/* Dynamic screen-blended radial + directional light glow layer */}
            <LightGlowLayer
              pins={activeConfig.pins}
              entities={entities}
              isNight={isNight}
            />

            {/* Interactive spatial device pins */}
            {activeConfig.pins.map((pin) => {
              const entity = entities[pin.entityId];
              const backlightEntity = pin.backlightEntityId
                ? entities[pin.backlightEntityId]
                : undefined;
              const powerEntity = pin.powerSensorEntityId
                ? entities[pin.powerSensorEntityId]
                : undefined;
              const pinSizePx = Math.round(
                clamp(basePinSizePx * pinSizeScale * (pin.pinScale ?? 1), 18, 64),
              );

              return (
                <DevicePin
                  key={pin.id}
                  pin={pin}
                  entity={entity}
                  backlightEntity={backlightEntity}
                  powerEntity={powerEntity}
                  showPowerBadge={activeConfig.showPowerBadges}
                  pinSizePx={pinSizePx}
                  labelSizeScale={labelSizeScale}
                  editMode={editMode}
                  isSelected={editMode && selectedPinId === pin.id}
                  onToggle={() => {
                    if (backlightEntity) {
                      const mainOn = entity?.state === 'on';
                      const backOn = backlightEntity.state === 'on';
                      if (mainOn || backOn) {
                        if (mainOn && entity) {
                          void callService(
                            {
                              domain: 'light',
                              service: 'turn_off',
                              target: { entity_id: entity.entity_id },
                            },
                            { state: 'off' },
                          );
                        }
                        if (backOn) {
                          void callService(
                            {
                              domain: 'light',
                              service: 'turn_off',
                              target: { entity_id: backlightEntity.entity_id },
                            },
                            { state: 'off' },
                          );
                        }
                      } else if (entity) {
                        void callService(
                          {
                            domain: 'light',
                            service: 'turn_on',
                            target: { entity_id: entity.entity_id },
                          },
                          { state: 'on' },
                        );
                      } else {
                        void callService(
                          {
                            domain: 'light',
                            service: 'turn_on',
                            target: { entity_id: backlightEntity.entity_id },
                          },
                          { state: 'on' },
                        );
                      }
                    } else if (entity) {
                      void toggleEntity(entity.entity_id);
                    }
                  }}
                  onOpenDetail={(rect) => {
                    if (entity || backlightEntity) {
                      setActivePopover({ pinId: pin.id, rect: rect ?? null });
                    }
                  }}
                  onSelectInEditor={() => setSelectedPinId(pin.id)}
                  onDragStart={(e) => handlePinDragStart(pin.id, e)}
                />
              );
            })}
          </div>
        </div>

        {/* Empty-map onboarding hint */}
        {!editMode && activeConfig.pins.length === 0 && (
          <div className="glass-panel pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs text-slate-300">
            Zatím nejsou umístěny žádné piny • Otevři Nastavení → Upravit mapu
          </div>
        )}

        {/* Mouse interaction hint – hidden in Embedded, Edit & Kiosk Mode */}
        {!embedded && !editMode && !kioskMode && activeConfig.pins.length > 0 && (
          <div
            className={clsx(
              'pointer-events-none absolute bottom-5 hidden items-center gap-1.5 rounded-full border border-white/10 bg-[#121215]/80 px-3 py-1 text-[11px] text-zinc-400 backdrop-blur-md md:flex',
              hasFloatingSidebar ? 'lg:right-[416px] xl:right-[444px] right-5' : 'right-5',
            )}
          >
            <SlidersHorizontal className="h-3 w-3 text-zinc-500" />
            <span>Klik: přepnout • Podrž / pravý klik: detail</span>
          </div>
        )}

        {/* Floating Zoom & Pan HUD Capsule */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={clsx(
            'glass-panel absolute z-20 flex items-center gap-0.5 rounded-xl p-1 transition-opacity',
            embedded
              ? 'bottom-2 left-4 scale-90 origin-bottom-left opacity-65 hover:opacity-100'
              : 'bottom-4 left-4 lg:bottom-5 lg:left-5',
          )}
        >
          <button
            type="button"
            onClick={() => applyZoom(scale - ZOOM_STEP)}
            disabled={scale <= MIN_ZOOM}
            aria-label="Oddálit mapu"
            title="Oddálit"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={resetView}
            title="Obnovit výchozí přiblížení"
            className="telemetry-num min-w-[44px] rounded-lg px-1.5 py-1 text-center text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            {Math.round(scale * 100)}%
          </button>

          <button
            type="button"
            onClick={() => applyZoom(scale + ZOOM_STEP)}
            disabled={scale >= MAX_ZOOM}
            aria-label="Přiblížit mapu"
            title="Přiblížit"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          {(scale !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={resetView}
              aria-label="Resetovat pohled mapy"
              title="Resetovat pohled"
              className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-lg border-l border-white/12 pl-1 text-[#ff8a47] transition-colors hover:bg-white/10 hover:text-[#ffab76] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Non-blocking Spatial Device Popover */}
      {!editMode && popoverPin && (popoverEntity || popoverBacklightEntity) && (
        <DevicePopover
          pin={popoverPin}
          entity={(popoverEntity ?? popoverBacklightEntity)!}
          backlightEntity={popoverEntity ? popoverBacklightEntity : undefined}
          powerEntity={popoverPowerEntity}
          anchorRect={activePopover?.rect ?? null}
          avoidRightSidebar={hasFloatingSidebar}
          onClose={() => setActivePopover(null)}
        />
      )}
    </div>
  );
};
