export type FloorplanThemeMode = 'auto' | 'day' | 'night';

export type PinIconType =
  | 'auto'
  | 'ceiling'
  | 'lamp'
  | 'strip'
  | 'spot'
  | 'outlet'
  | 'pc'
  | 'tv'
  | 'speaker'
  | 'sensor'
  | 'climate'
  | 'printer'
  | 'fan';

export interface FloorplanPin {
  id: string;
  entityId: string;
  /** Horizontal position on the 3D floorplan image (0–100%) */
  xPercent: number;
  /** Vertical position on the 3D floorplan image (0–100%) */
  yPercent: number;
  /** Optional custom short label displayed under or on hover of the pin */
  label?: string;
  /** Optional visual icon override */
  icon?: PinIconType;
  /** Light glow radius as percentage of floorplan width (default ~16) */
  glowRadius?: number;
  /** Light glow intensity multiplier (0.2–2.0, default 1.0) */
  glowIntensity?: number;
  /** Individual pin size multiplier (0.5–2.0, default 1.0) */
  pinScale?: number;
  /** Secondary/backlight light.* entity merged with this pin (e.g. 2-in-1 main + backlight) */
  backlightEntityId?: string;
  /** Semantic light role for custom pin behavior and rendering */
  lightRole?: 'auto' | 'main' | 'backlight' | 'tv' | 'kallax' | 'lamp';
  /** Optional linked power sensor entity_id (e.g. sensor.pc_power) for switches/outlets */
  powerSensorEntityId?: string;
  /** Show compact label chip next to the pin */
  showLabel?: boolean;
}

export interface DashboardConfig {
  version: 1;
  themeMode: FloorplanThemeMode;
  showRoomLabels: boolean;
  showPowerBadges: boolean;
  /** Global pin size multiplier (0.6–1.8, default 1.0) */
  pinSizeScale?: number;
  /** Global label size multiplier (0.6–1.8, default 1.0) */
  labelSizeScale?: number;
  /** Optional Moonraker URL / IP (e.g. http://10.0.1.100:7125) */
  klipperUrl?: string;
  favoriteScenes: string[];
  hiddenAreas: string[];
  pins: FloorplanPin[];
  updatedAt: string;
}
