import React from 'react';
import { kelvinToRgb, type FloorplanPin, type HaEntityState } from '@home-dashboard/shared';

export interface LightGlowLayerProps {
  pins: FloorplanPin[];
  entities: Record<string, HaEntityState>;
  isNight: boolean;
}

export const OBYVAK_CLIP = 'polygon(4% 24.5%, 52.2% 24.5%, 52.2% 66.5%, 4% 66.5%)';
export const BATCAVE_CLIP = 'polygon(4% 66.5%, 52.2% 66.5%, 52.2% 96%, 4% 96%)';
export const AUTO_ROOMS_CLIP =
  'polygon(52.2% 0%, 100% 0%, 100% 100%, 52.2% 100%, 52.2% 24.5%, 4% 24.5%, 4% 0%)';

const DEFAULT_WARM_AMBER: [number, number, number] = [255, 206, 128];

const BACKLIGHT_REGEX = /backlight|led_pasek|pasek|strip|wled/i;
const MAIN_OR_LAMP_REGEX = /hlavni|strop|lampa|ceiling|lamp/i;
const TV_LIGHT_REGEX = /ambilight|tv|televiz/i;
const KALLAX_LIGHT_REGEX = /kallax|kalax/i;
const OBYVAK_NORMAL_REGEX = /strop|jidelni|hlavni|ceiling|lampa|lamp/i;

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/**
 * Resolves the display RGB color for a Home Assistant light entity:
 * 1. Explicit `rgb_color`
 * 2. `color_temp_kelvin` converted via `kelvinToRgb`
 * 3. Legacy `color_temp` (mireds) converted via `1_000_000 / mireds`
 * 4. Warm ambient amber fallback `[255, 206, 128]`
 */
export function getLightRgbColor(entity?: HaEntityState): [number, number, number] {
  if (!entity) return DEFAULT_WARM_AMBER;
  const attrs = entity.attributes;

  if (Array.isArray(attrs.rgb_color) && attrs.rgb_color.length === 3) {
    return [
      clampByte(attrs.rgb_color[0]),
      clampByte(attrs.rgb_color[1]),
      clampByte(attrs.rgb_color[2]),
    ];
  }

  if (typeof attrs.color_temp_kelvin === 'number' && Number.isFinite(attrs.color_temp_kelvin)) {
    return kelvinToRgb(attrs.color_temp_kelvin);
  }

  if (typeof attrs.color_temp === 'number' && Number.isFinite(attrs.color_temp) && attrs.color_temp > 0) {
    return kelvinToRgb(Math.round(1_000_000 / attrs.color_temp));
  }

  return DEFAULT_WARM_AMBER;
}

export interface RoomLightSource {
  entity: HaEntityState;
  xPercent: number;
  yPercent: number;
  glowIntensity: number;
  glowRadius: number;
}

export interface RoomLightingAnalysis {
  batcave: {
    normalOn: boolean;
    backlightOn: boolean;
    activeBacklights: RoomLightSource[];
  };
  obyvak: {
    normalLightOn: boolean;
    tvOn: boolean;
    kallaxOn: boolean;
    activeTvSources: RoomLightSource[];
    activeKallaxSources: RoomLightSource[];
  };
}

export function analyzeRoomLighting(
  pins: FloorplanPin[],
  entities: Record<string, HaEntityState>,
): RoomLightingAnalysis {
  const batcaveNormalLights: HaEntityState[] = [];
  const batcaveBacklights: RoomLightSource[] = [];
  const seenBatcaveIds = new Set<string>();

  const obyvakNormalLights: HaEntityState[] = [];
  const tvSources: RoomLightSource[] = [];
  const kallaxSources: RoomLightSource[] = [];
  const seenObyvakIds = new Set<string>();

  for (const pin of pins) {
    const pinEntity = entities[pin.entityId];
    const pinBacklight = pin.backlightEntityId ? entities[pin.backlightEntityId] : undefined;

    // --- BATCAVE ---
    const inBatcave =
      (pin.xPercent < 52.2 && pin.yPercent >= 66.5) ||
      pinEntity?.area_id === 'batcave' ||
      pin.entityId.toLowerCase().includes('batcave');

    if (inBatcave) {
      if (pinBacklight && pinBacklight.domain === 'light' && !seenBatcaveIds.has(pinBacklight.entity_id)) {
        seenBatcaveIds.add(pinBacklight.entity_id);
        batcaveBacklights.push({
          entity: pinBacklight,
          xPercent: pin.xPercent,
          yPercent: pin.yPercent,
          glowIntensity: pin.glowIntensity ?? 1,
          glowRadius: pin.glowRadius ?? 22,
        });
      }

      if (pinEntity && pinEntity.domain === 'light' && !seenBatcaveIds.has(pinEntity.entity_id)) {
        seenBatcaveIds.add(pinEntity.entity_id);
        const text = `${pinEntity.entity_id} ${pinEntity.attributes.friendly_name ?? ''} ${pin.label ?? ''}`;
        if (pin.lightRole === 'backlight') {
          batcaveBacklights.push({
            entity: pinEntity,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1,
            glowRadius: pin.glowRadius ?? 22,
          });
        } else if (
          Boolean(pin.backlightEntityId) ||
          pin.lightRole === 'main' ||
          pin.lightRole === 'lamp' ||
          MAIN_OR_LAMP_REGEX.test(text)
        ) {
          batcaveNormalLights.push(pinEntity);
        } else if (BACKLIGHT_REGEX.test(text)) {
          batcaveBacklights.push({
            entity: pinEntity,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1,
            glowRadius: pin.glowRadius ?? 22,
          });
        } else {
          batcaveNormalLights.push(pinEntity);
        }
      }
    }

    // --- OBÝVÁK ---
    const inObyvak =
      (pin.xPercent < 52.2 && pin.yPercent >= 24.5 && pin.yPercent < 66.5) ||
      pinEntity?.area_id === 'obyvak' ||
      pin.entityId.toLowerCase().includes('obyvak');

    if (inObyvak) {
      if (pinEntity && pinEntity.domain === 'light' && !seenObyvakIds.has(pinEntity.entity_id)) {
        seenObyvakIds.add(pinEntity.entity_id);
        const text = `${pinEntity.entity_id} ${pinEntity.attributes.friendly_name ?? ''} ${pin.label ?? ''}`;

        if (pin.lightRole === 'tv') {
          tvSources.push({
            entity: pinEntity,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1.25,
            glowRadius: pin.glowRadius ?? 24,
          });
        } else if (pin.lightRole === 'kallax') {
          kallaxSources.push({
            entity: pinEntity,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1.25,
            glowRadius: pin.glowRadius ?? 24,
          });
        } else if (pin.lightRole === 'main' || pin.lightRole === 'lamp') {
          obyvakNormalLights.push(pinEntity);
        } else if (TV_LIGHT_REGEX.test(text)) {
          tvSources.push({
            entity: pinEntity,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1.25,
            glowRadius: pin.glowRadius ?? 24,
          });
        } else if (KALLAX_LIGHT_REGEX.test(text)) {
          kallaxSources.push({
            entity: pinEntity,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1.25,
            glowRadius: pin.glowRadius ?? 24,
          });
        } else if (OBYVAK_NORMAL_REGEX.test(text)) {
          obyvakNormalLights.push(pinEntity);
        } else if (pin.xPercent < 52.2 && pin.yPercent >= 50 && pin.yPercent < 66.5) {
          tvSources.push({
            entity: pinEntity,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1.25,
            glowRadius: pin.glowRadius ?? 24,
          });
        } else if (pin.xPercent < 52.2 && pin.yPercent >= 24.5 && pin.yPercent < 48) {
          kallaxSources.push({
            entity: pinEntity,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1.25,
            glowRadius: pin.glowRadius ?? 24,
          });
        } else {
          obyvakNormalLights.push(pinEntity);
        }
      }

      if (pinBacklight && pinBacklight.domain === 'light' && !seenObyvakIds.has(pinBacklight.entity_id)) {
        seenObyvakIds.add(pinBacklight.entity_id);
        const bText = `${pinBacklight.entity_id} ${pinBacklight.attributes.friendly_name ?? ''}`;
        if (TV_LIGHT_REGEX.test(bText)) {
          tvSources.push({
            entity: pinBacklight,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1.25,
            glowRadius: pin.glowRadius ?? 24,
          });
        } else if (KALLAX_LIGHT_REGEX.test(bText)) {
          kallaxSources.push({
            entity: pinBacklight,
            xPercent: pin.xPercent,
            yPercent: pin.yPercent,
            glowIntensity: pin.glowIntensity ?? 1.25,
            glowRadius: pin.glowRadius ?? 24,
          });
        }
      }
    }
  }

  // Fallback for unpinned entities in Batcave & Obývák
  for (const entity of Object.values(entities)) {
    if (entity.domain !== 'light') continue;
    const idLower = entity.entity_id.toLowerCase();
    const text = `${entity.entity_id} ${entity.attributes.friendly_name ?? ''}`;

    if ((entity.area_id === 'batcave' || idLower.includes('batcave')) && !seenBatcaveIds.has(entity.entity_id)) {
      seenBatcaveIds.add(entity.entity_id);
      if (!MAIN_OR_LAMP_REGEX.test(text) && BACKLIGHT_REGEX.test(text)) {
        batcaveBacklights.push({
          entity,
          xPercent: 25,
          yPercent: 77,
          glowIntensity: 1,
          glowRadius: 24,
        });
      } else {
        batcaveNormalLights.push(entity);
      }
    }

    if (
      (entity.area_id === 'obyvak' || idLower.includes('obyvak') || idLower.includes('jidelni')) &&
      !seenObyvakIds.has(entity.entity_id)
    ) {
      seenObyvakIds.add(entity.entity_id);
      if (TV_LIGHT_REGEX.test(text)) {
        tvSources.push({
          entity,
          xPercent: 21,
          yPercent: 62,
          glowIntensity: 1.25,
          glowRadius: 24,
        });
      } else if (KALLAX_LIGHT_REGEX.test(text)) {
        kallaxSources.push({
          entity,
          xPercent: 42,
          yPercent: 31,
          glowIntensity: 1.25,
          glowRadius: 24,
        });
      } else {
        obyvakNormalLights.push(entity);
      }
    }
  }

  const activeBacklights = batcaveBacklights.filter((b) => b.entity.state === 'on');
  const activeTvSources = tvSources.filter((s) => s.entity.state === 'on');
  const activeKallaxSources = kallaxSources.filter((s) => s.entity.state === 'on');

  return {
    batcave: {
      normalOn: batcaveNormalLights.some((e) => e.state === 'on'),
      backlightOn: activeBacklights.length > 0,
      activeBacklights,
    },
    obyvak: {
      normalLightOn: obyvakNormalLights.some((e) => e.state === 'on'),
      tvOn: activeTvSources.length > 0,
      kallaxOn: activeKallaxSources.length > 0,
      activeTvSources,
      activeKallaxSources,
    },
  };
}

function getBrightnessRatio(entity?: HaEntityState): number {
  if (!entity) return 0;
  return Math.max(0.14, Math.min(1, (entity.attributes.brightness ?? 255) / 255));
}

export const LightGlowLayer: React.FC<LightGlowLayerProps> = ({ pins, entities, isNight }) => {
  const analysis = React.useMemo(() => analyzeRoomLighting(pins, entities), [pins, entities]);

  const themeBoost = isNight ? 0.62 : 0.3;

  return (
    <div
      className="pointer-events-none absolute inset-0"
      style={{ mixBlendMode: 'screen' }}
      aria-hidden="true"
    >
      {/* 1. Batcave wide ambient backlight room glow clipped to BATCAVE_CLIP */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-700 ease-in-out"
        style={{ clipPath: BATCAVE_CLIP }}
      >
        {analysis.batcave.activeBacklights.map((src) => {
          const [r, g, b] = getLightRgbColor(src.entity);
          const brightnessRatio = getBrightnessRatio(src.entity);
          const intensity = Math.max(0.4, Math.min(2, src.glowIntensity));
          // Stronger immersive room wash when normal lights are off; subtle color accent on top when normal light is on
          const baseOpacity = analysis.batcave.normalOn
            ? 0.24 * brightnessRatio * Math.min(1.4, intensity)
            : Math.min(0.92, (0.48 + 0.42 * brightnessRatio) * Math.min(1.35, intensity));

          return (
            <React.Fragment key={`batcave-room-${src.entity.entity_id}`}>
              <div
                className="pointer-events-none absolute inset-0 transition-all duration-700 ease-out"
                style={{
                  opacity: baseOpacity,
                  background: `radial-gradient(ellipse 68% 58% at ${src.xPercent}% ${src.yPercent}%, rgba(${r}, ${g}, ${b}, 0.85) 0%, rgba(${r}, ${g}, ${b}, 0.48) 38%, rgba(${r}, ${g}, ${b}, 0.22) 72%, rgba(${r}, ${g}, ${b}, 0.1) 100%)`,
                }}
              />
              <div
                className="pointer-events-none absolute inset-0 transition-all duration-700 ease-out"
                style={{
                  opacity: baseOpacity * 0.72,
                  background: `linear-gradient(135deg, rgba(${r}, ${g}, ${b}, 0.34) 0%, rgba(${r}, ${g}, ${b}, 0.14) 55%, rgba(${r}, ${g}, ${b}, 0.28) 100%)`,
                }}
              />
            </React.Fragment>
          );
        })}
      </div>

      {/* 2. Obývák directional + radial RGB glow from TV & Kallax clipped to OBYVAK_CLIP */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-700 ease-in-out"
        style={{ clipPath: OBYVAK_CLIP }}
      >
        {analysis.obyvak.activeTvSources.map((src) => {
          const [r, g, b] = getLightRgbColor(src.entity);
          const brightnessRatio = getBrightnessRatio(src.entity);
          const tvX = src.xPercent ?? 21;
          const tvY = src.yPercent ?? 62;
          const roomScale = analysis.obyvak.normalLightOn ? 0.38 : 1;
          const opacity = Math.min(
            0.94,
            (0.45 + 0.48 * brightnessRatio) * Math.min(1.4, src.glowIntensity) * roomScale,
          );

          return (
            <React.Fragment key={`obyvak-tv-${src.entity.entity_id}`}>
              {/* Radial pool right around TV */}
              <div
                className="pointer-events-none absolute inset-0 transition-all duration-500 ease-out"
                style={{
                  opacity,
                  background: `radial-gradient(circle at ${tvX}% ${tvY}%, rgba(${r}, ${g}, ${b}, 0.88) 0%, rgba(${r}, ${g}, ${b}, 0.45) 18%, rgba(${r}, ${g}, ${b}, 0.14) 40%, transparent 62%)`,
                }}
              />
              {/* Directional Ambilight wash spreading upward-right into living room */}
              <div
                className="pointer-events-none absolute inset-0 transition-all duration-500 ease-out"
                style={{
                  opacity: opacity * 0.88,
                  background: `radial-gradient(ellipse 48% 44% at ${Math.min(48, tvX + 8)}% ${Math.max(30, tvY - 12)}%, rgba(${r}, ${g}, ${b}, 0.56) 0%, rgba(${r}, ${g}, ${b}, 0.24) 46%, transparent 78%)`,
                }}
              />
            </React.Fragment>
          );
        })}

        {analysis.obyvak.activeKallaxSources.map((src) => {
          const [r, g, b] = getLightRgbColor(src.entity);
          const brightnessRatio = getBrightnessRatio(src.entity);
          const kx = src.xPercent ?? 42;
          const ky = src.yPercent ?? 31;
          const roomScale = analysis.obyvak.normalLightOn ? 0.38 : 1;
          const opacity = Math.min(
            0.94,
            (0.45 + 0.48 * brightnessRatio) * Math.min(1.4, src.glowIntensity) * roomScale,
          );

          return (
            <React.Fragment key={`obyvak-kallax-${src.entity.entity_id}`}>
              {/* Radial pool right around Kallax */}
              <div
                className="pointer-events-none absolute inset-0 transition-all duration-500 ease-out"
                style={{
                  opacity,
                  background: `radial-gradient(circle at ${kx}% ${ky}%, rgba(${r}, ${g}, ${b}, 0.88) 0%, rgba(${r}, ${g}, ${b}, 0.45) 18%, rgba(${r}, ${g}, ${b}, 0.14) 40%, transparent 62%)`,
                }}
              />
              {/* Directional shelf wash spreading downward-left into living room */}
              <div
                className="pointer-events-none absolute inset-0 transition-all duration-500 ease-out"
                style={{
                  opacity: opacity * 0.88,
                  background: `radial-gradient(ellipse 48% 44% at ${Math.max(12, kx - 10)}% ${Math.min(60, ky + 13)}%, rgba(${r}, ${g}, ${b}, 0.56) 0%, rgba(${r}, ${g}, ${b}, 0.24) 46%, transparent 78%)`,
                }}
              />
            </React.Fragment>
          );
        })}
      </div>

      {/* 3. Per-pin radial light glows (including secondary backlight of merged 2-in-1 pins) */}
      {pins.map((pin) => {
        const entity = entities[pin.entityId];
        const backlightEntity = pin.backlightEntityId ? entities[pin.backlightEntityId] : undefined;
        const hasMainLight = entity && entity.domain === 'light';
        const hasBacklight = backlightEntity && backlightEntity.domain === 'light';

        if (!hasMainLight && !hasBacklight) {
          return null;
        }

        const radiusPct = pin.glowRadius ?? 16;
        const diameterPct = radiusPct * 2;
        const intensity = pin.glowIntensity ?? 1;

        const mainOn = hasMainLight && entity.state === 'on';
        const backOn = hasBacklight && backlightEntity.state === 'on';

        const [mr, mg, mb] = getLightRgbColor(entity);
        const mainOpacity = mainOn
          ? Math.max(0.06, Math.min(0.95, getBrightnessRatio(entity) * themeBoost * intensity))
          : 0;

        const [br, bg, bb] = getLightRgbColor(backlightEntity);
        const backBoost = mainOn ? themeBoost * 0.75 : Math.max(themeBoost, 0.56);
        const backOpacity = backOn
          ? Math.max(0.08, Math.min(0.95, getBrightnessRatio(backlightEntity) * backBoost * intensity))
          : 0;

        return (
          <React.Fragment key={pin.id}>
            {hasMainLight && (
              <div
                className="pointer-events-none absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-500 ease-out will-change-[opacity,transform]"
                style={{
                  left: `${pin.xPercent}%`,
                  top: `${pin.yPercent}%`,
                  width: `${diameterPct}%`,
                  opacity: mainOpacity,
                  background: `radial-gradient(circle, rgba(${mr}, ${mg}, ${mb}, 0.92) 0%, rgba(${mr}, ${mg}, ${mb}, 0.52) 24%, rgba(${mr}, ${mg}, ${mb}, 0.16) 50%, rgba(${mr}, ${mg}, ${mb}, 0) 72%)`,
                  transform: `translate(-50%, -50%) scale(${mainOn ? 1 : 0.72})`,
                }}
              />
            )}
            {hasBacklight && (
              <div
                className="pointer-events-none absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-500 ease-out will-change-[opacity,transform]"
                style={{
                  left: `${pin.xPercent}%`,
                  top: `${pin.yPercent}%`,
                  width: `${Math.min(90, diameterPct * 1.15)}%`,
                  opacity: backOpacity,
                  background: `radial-gradient(circle, rgba(${br}, ${bg}, ${bb}, 0.9) 0%, rgba(${br}, ${bg}, ${bb}, 0.5) 26%, rgba(${br}, ${bg}, ${bb}, 0.16) 54%, rgba(${br}, ${bg}, ${bb}, 0) 76%)`,
                  transform: `translate(-50%, -50%) scale(${backOn ? 1 : 0.72})`,
                }}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

