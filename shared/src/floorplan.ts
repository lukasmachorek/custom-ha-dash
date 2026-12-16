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
  /** Light glow intensity multiplier (0.2–1.5, default 1.0) */
  glowIntensity?: number;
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
  favoriteScenes: string[];
  hiddenAreas: string[];
  pins: FloorplanPin[];
  updatedAt: string;
}
