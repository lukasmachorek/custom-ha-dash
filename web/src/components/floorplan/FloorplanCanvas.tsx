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
import { LightGlowLayer } from './LightGlowLayer';
import { DevicePin } from './DevicePin';
import { DevicePopover } from './DevicePopover';

// Native aspect ratio of both /floorplan-day.webp and /floorplan-night.webp (771x755)
const FLOORPLAN_WIDTH = 771;
const FLOORPLAN_HEIGHT = 755;
const FLOORPLAN_ASPECT = FLOORPLAN_WIDTH / FLOORPLAN_HEIGHT;

const MIN_ZOOM = 0.85;
const MAX_ZOOM = 2.2;
const ZOOM_STEP = 0.2;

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

export const FloorplanCanvas: React.FC = () => {
  const {
    entities,
    config,
    draftConfig,
    editMode,
    savingConfig,
    resolvedTheme,
    selectedPinId,
    setSelectedPinId,
    toggleEntity,
    updateDraftConfig,
    saveDraftConfig,
    cancelEditMode,
  } = useDashboard();

  const viewportRef = useRef<HTMLDivElement | null>(null);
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

  // Keep the floorplan box tightly aspect-locked to 771x755 inside the viewport
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const padX = rect.width < 640 ? 16 : 40;
      const padY = rect.width < 640 ? 24 : 44;
      const availW = Math.max(240, rect.width - padX);
      const availH = Math.max(240, rect.height - padY);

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
  }, []);

  const clampPan = useCallback(
    (nextX: number, nextY: number, targetScale: number) => {
      if (targetScale <= 1) return { x: 0, y: 0 };
      const maxOffsetX = ((stageSize?.width ?? 680) * (targetScale - 1)) / 2 + 120;
      const maxOffsetY = ((stageSize?.height ?? 665) * (targetScale - 1)) / 2 + 120;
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

  // Mouse wheel zoom with passive: false to prevent page scroll while hovering floorplan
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
          pins: prev.pins.map((p) =>
            p.id === pinId ? { ...p, xPercent, yPercent } : p,
          ),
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
  const popoverPowerEntity = popoverPin?.powerSensorEntityId
    ? entities[popoverPin.powerSensorEntityId]
    : undefined;

  return (
    <div
      ref={viewportRef}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      onDoubleClick={(e) => {
        if (e.target === viewportRef.current || e.target === stageBoxRef.current) {
          resetView();
        }
      }}
      className={clsx(
        'relative flex h-full min-h-[420px] w-full flex-1 items-center justify-center overflow-hidden rounded-3xl border border-slate-400/12 bg-[#070b14]/70 select-none transition-colors duration-700',
        (scale > 1 || Boolean(draggingPinId)) && 'touch-none',
        scale > 1 && !draggingPinId && (isPanning ? 'cursor-grabbing' : 'cursor-grab'),
      )}
    >
      {/* Subtle ambient studio backlight adapting to day/night */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{
          background: isNight
            ? 'radial-gradient(circle at 50% 48%, rgba(56, 189, 248, 0.08) 0%, rgba(245, 158, 11, 0.04) 36%, transparent 70%)'
            : 'radial-gradient(circle at 50% 48%, rgba(186, 230, 253, 0.09) 0%, rgba(251, 191, 36, 0.05) 36%, transparent 70%)',
        }}
      />

      {/* Top-center Edit Mode Banner */}
      {editMode && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="glass-popover absolute left-1/2 top-3.5 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-2xl border-sky-400/35 px-3.5 py-2 shadow-2xl"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-sky-100">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300">
              <Move className="h-3.5 w-3.5" />
            </span>
            <span>
              {draggingPin ? (
                <span className="font-mono text-sky-200">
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
              className="rounded-xl border border-slate-400/25 bg-slate-900/75 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:border-slate-300/45 hover:text-slate-100 disabled:opacity-50"
            >
              Zrušit
            </button>
            <button
              type="button"
              onClick={() => void saveDraftConfig()}
              disabled={savingConfig}
              className="flex items-center gap-1.5 rounded-xl border border-amber-400/55 bg-amber-500/22 px-3 py-1 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/32 disabled:opacity-50"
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
          {/* Base 3D Floorplan Images with smooth Day/Night crossfade */}
          <img
            src="/floorplan-day.webp"
            alt="3D půdorys bytu – denní pohled"
            draggable={false}
            className="floorplan-shadow pointer-events-none absolute inset-0 h-full w-full select-none object-fill"
          />
          <img
            src="/floorplan-night.webp"
            alt="3D půdorys bytu – noční pohled"
            draggable={false}
            className={clsx(
              'floorplan-shadow pointer-events-none absolute inset-0 h-full w-full select-none object-fill transition-opacity duration-700 ease-in-out',
              isNight ? 'opacity-100' : 'opacity-0',
            )}
          />

          {/* Subtle floating room labels */}
          {activeConfig.showRoomLabels && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              {ROOM_LABELS.map((room) => (
                <div
                  key={room.id}
                  style={{ left: `${room.xPercent}%`, top: `${room.yPercent}%` }}
                  className={clsx(
                    'absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/10 bg-[#070b14]/55 font-medium uppercase tracking-wider text-slate-200/80 shadow-sm backdrop-blur-sm',
                    (stageSize?.width ?? 600) < 460
                      ? 'px-1.5 py-[1px] text-[8px]'
                      : 'px-2 py-0.5 text-[10px]',
                  )}
                >
                  {room.name}
                </div>
              ))}
            </div>
          )}

          {/* Dynamic screen-blended radial light glow layer */}
          <LightGlowLayer
            pins={activeConfig.pins}
            entities={entities}
            isNight={isNight}
          />

          {/* Interactive device pins */}
          {activeConfig.pins.map((pin) => {
            const entity = entities[pin.entityId];
            const powerEntity = pin.powerSensorEntityId
              ? entities[pin.powerSensorEntityId]
              : undefined;
            const pinSizePx = Math.round(clamp((stageSize?.width ?? 600) * 0.052, 24, 38));

            return (
              <DevicePin
                key={pin.id}
                pin={pin}
                entity={entity}
                powerEntity={powerEntity}
                showPowerBadge={activeConfig.showPowerBadges}
                pinSizePx={pinSizePx}
                editMode={editMode}
                isSelected={editMode && selectedPinId === pin.id}
                onToggle={() => {
                  if (entity) {
                    void toggleEntity(entity.entity_id);
                  }
                }}
                onOpenDetail={(rect) => {
                  if (entity) {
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

      {/* Subtle empty-map onboarding hint */}
      {!editMode && activeConfig.pins.length === 0 && (
        <div className="glass-panel pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs text-slate-300">
          Zatím nejsou umístěny žádné piny • Klikni na „Upravit mapu“
        </div>
      )}

      {/* Subtle interaction hint (bottom-right) */}
      {!editMode && activeConfig.pins.length > 0 && (
        <div className="pointer-events-none absolute bottom-3.5 right-4 hidden items-center gap-1.5 rounded-full border border-slate-400/12 bg-[#070b14]/70 px-3 py-1 text-[11px] text-slate-400 backdrop-blur-md md:flex">
          <SlidersHorizontal className="h-3 w-3 text-slate-500" />
          <span>Klik: přepnout • Pravý klik / ikona: detail</span>
        </div>
      )}

      {/* Zoom & Pan Floating Toolbar (bottom-left) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="glass-panel absolute bottom-3.5 left-3.5 z-20 flex items-center gap-0.5 rounded-xl p-1"
      >
        <button
          type="button"
          onClick={() => applyZoom(scale - ZOOM_STEP)}
          disabled={scale <= MIN_ZOOM}
          aria-label="Oddálit mapu"
          title="Oddálit"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800/75 hover:text-slate-100 disabled:opacity-35"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={resetView}
          title="Obnovit výchozí přiblížení"
          className="min-w-[46px] rounded-lg px-1.5 py-1 text-center font-mono text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800/75 hover:text-slate-100 tabular-nums"
        >
          {Math.round(scale * 100)}%
        </button>

        <button
          type="button"
          onClick={() => applyZoom(scale + ZOOM_STEP)}
          disabled={scale >= MAX_ZOOM}
          aria-label="Přiblížit mapu"
          title="Přiblížit"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800/75 hover:text-slate-100 disabled:opacity-35"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        {(scale !== 1 || pan.x !== 0 || pan.y !== 0) && (
          <button
            type="button"
            onClick={resetView}
            aria-label="Resetovat pohled mapy"
            title="Resetovat pohled"
            className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-lg border-l border-slate-400/15 pl-1 text-sky-300 transition-colors hover:bg-slate-800/75 hover:text-sky-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Active Device Detail Popover */}
      {!editMode && popoverPin && popoverEntity && (
        <DevicePopover
          pin={popoverPin}
          entity={popoverEntity}
          powerEntity={popoverPowerEntity}
          anchorRect={activePopover?.rect ?? null}
          onClose={() => setActivePopover(null)}
        />
      )}
    </div>
  );
};
