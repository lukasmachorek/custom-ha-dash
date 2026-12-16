import React from 'react';
import { kelvinToRgb, type FloorplanPin, type HaEntityState } from '@home-dashboard/shared';

export interface LightGlowLayerProps {
  pins: FloorplanPin[];
  entities: Record<string, HaEntityState>;
  isNight: boolean;
}

const DEFAULT_WARM_AMBER: [number, number, number] = [255, 206, 128];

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

export const LightGlowLayer: React.FC<LightGlowLayerProps> = ({ pins, entities, isNight }) => {
  return (
    <div
      className="pointer-events-none absolute inset-0"
      style={{ mixBlendMode: 'screen' }}
      aria-hidden="true"
    >
      {pins.map((pin) => {
        const entity = entities[pin.entityId];
        if (!entity || entity.domain !== 'light') {
          return null;
        }

        const isOn = entity.state === 'on';
        const [r, g, b] = getLightRgbColor(entity);
        const brightnessRatio = Math.max(
          0.12,
          Math.min(1, (entity.attributes.brightness ?? 255) / 255),
        );
        const themeBoost = isNight ? 0.62 : 0.3;
        const intensity = pin.glowIntensity ?? 1;
        const opacity = isOn
          ? Math.max(0.06, Math.min(0.95, brightnessRatio * themeBoost * intensity))
          : 0;

        const radiusPct = pin.glowRadius ?? 16;
        const diameterPct = radiusPct * 2;

        const gradient = `radial-gradient(circle, rgba(${r}, ${g}, ${b}, 0.92) 0%, rgba(${r}, ${g}, ${b}, 0.52) 24%, rgba(${r}, ${g}, ${b}, 0.16) 50%, rgba(${r}, ${g}, ${b}, 0) 72%)`;

        return (
          <div
            key={pin.id}
            className="pointer-events-none absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-500 ease-out will-change-[opacity,transform]"
            style={{
              left: `${pin.xPercent}%`,
              top: `${pin.yPercent}%`,
              width: `${diameterPct}%`,
              opacity,
              background: gradient,
              transform: `translate(-50%, -50%) scale(${isOn ? 1 : 0.72})`,
            }}
          />
        );
      })}
    </div>
  );
};
