export type HaDomain =
  | 'light'
  | 'switch'
  | 'sensor'
  | 'binary_sensor'
  | 'climate'
  | 'weather'
  | 'media_player'
  | 'scene'
  | 'script'
  | 'sun'
  | 'device_tracker'
  | 'fan'
  | 'cover'
  | 'vacuum'
  | 'lock'
  | 'button'
  | 'input_boolean'
  | string;

export type LightColorMode =
  | 'unknown'
  | 'onoff'
  | 'brightness'
  | 'color_temp'
  | 'hs'
  | 'xy'
  | 'rgb'
  | 'rgbw'
  | 'rgbww'
  | 'white';

export interface LightCapabilities {
  supportsBrightness: boolean;
  supportsColor: boolean;
  supportsColorTemp: boolean;
  minColorTempKelvin: number;
  maxColorTempKelvin: number;
}

export interface HaEntityAttributes {
  friendly_name?: string;
  icon?: string;
  device_class?: string;
  unit_of_measurement?: string;
  state_class?: string;

  // Light attributes
  brightness?: number; // 0..255
  rgb_color?: [number, number, number];
  hs_color?: [number, number];
  xy_color?: [number, number];
  color_temp_kelvin?: number;
  color_temp?: number; // legacy mireds
  min_color_temp_kelvin?: number;
  max_color_temp_kelvin?: number;
  min_mireds?: number;
  max_mireds?: number;
  color_mode?: LightColorMode;
  supported_color_modes?: LightColorMode[];
  effect?: string;
  effect_list?: string[];

  // Climate & Weather attributes
  temperature?: number;
  current_temperature?: number;
  target_temp_step?: number;
  min_temp?: number;
  max_temp?: number;
  humidity?: number;
  current_humidity?: number;
  pressure?: number;
  wind_speed?: number;
  hvac_modes?: string[];
  hvac_action?: string;
  forecast?: Array<{
    datetime: string;
    condition: string;
    temperature: number;
    templow?: number;
  }>;

  // Media player attributes
  volume_level?: number;
  is_volume_muted?: boolean;
  media_title?: string;
  media_artist?: string;
  media_album_name?: string;
  app_name?: string;
  source?: string;
  source_list?: string[];
  entity_picture?: string;
  supported_features?: number;

  // Sun attributes
  elevation?: number;
  next_rising?: string;
  next_setting?: string;

  // Misc / power
  current_power_w?: number;
  power?: number;
  battery_level?: number;

  [key: string]: unknown;
}

export interface HaEntityState {
  entity_id: string;
  domain: HaDomain;
  state: string;
  attributes: HaEntityAttributes;
  last_changed: string;
  last_updated: string;
  area_id: string | null;
  device_id: string | null;
  capabilities?: LightCapabilities;
}

export interface HaArea {
  area_id: string;
  name: string;
  icon?: string | null;
  floor_id?: string | null;
}

export interface HaDevice {
  id: string;
  name: string;
  name_by_user?: string | null;
  area_id: string | null;
  manufacturer?: string | null;
  model?: string | null;
}

export interface HaServiceCallRequest {
  domain: string;
  service: string;
  serviceData?: Record<string, unknown>;
  target?: {
    entity_id?: string | string[];
    area_id?: string | string[];
    device_id?: string | string[];
  };
}

export interface HaDiscoveryAreaSummary {
  area: HaArea;
  entityCount: number;
  domains: Record<string, number>;
  entities: HaEntityState[];
}

export interface HaDiscoverySummary {
  connected: boolean;
  demoMode: boolean;
  haUrl: string;
  totalEntities: number;
  totalAreas: number;
  totalDevices: number;
  domainCounts: Record<string, number>;
  areas: HaDiscoveryAreaSummary[];
  unassignedEntities: HaEntityState[];
  generatedAt: string;
}

export function getEntityDomain(entityId: string): HaDomain {
  const dotIndex = entityId.indexOf('.');
  return dotIndex > 0 ? entityId.slice(0, dotIndex) : 'unknown';
}

export function getEntityFriendlyName(entity: Pick<HaEntityState, 'entity_id' | 'attributes'>): string {
  if (entity.attributes.friendly_name && entity.attributes.friendly_name.trim().length > 0) {
    return entity.attributes.friendly_name;
  }
  const [, objectId = entity.entity_id] = entity.entity_id.split('.');
  return objectId.replace(/_/g, ' ');
}

export function getLightCapabilities(attributes: HaEntityAttributes): LightCapabilities {
  const modes = attributes.supported_color_modes ?? [];
  const colorModes = new Set<LightColorMode>(['rgb', 'rgbw', 'rgbww', 'hs', 'xy']);
  const supportsColor =
    modes.some((m) => colorModes.has(m)) || Array.isArray(attributes.rgb_color);
  const supportsColorTemp =
    modes.includes('color_temp') ||
    typeof attributes.color_temp_kelvin === 'number' ||
    typeof attributes.color_temp === 'number';
  const supportsBrightness =
    supportsColor ||
    supportsColorTemp ||
    modes.includes('brightness') ||
    modes.includes('white') ||
    typeof attributes.brightness === 'number';

  const minColorTempKelvin =
    attributes.min_color_temp_kelvin ??
    (attributes.max_mireds ? Math.round(1_000_000 / attributes.max_mireds) : 2200);
  const maxColorTempKelvin =
    attributes.max_color_temp_kelvin ??
    (attributes.min_mireds ? Math.round(1_000_000 / attributes.min_mireds) : 6500);

  return {
    supportsBrightness,
    supportsColor,
    supportsColorTemp,
    minColorTempKelvin: Math.min(minColorTempKelvin, maxColorTempKelvin),
    maxColorTempKelvin: Math.max(minColorTempKelvin, maxColorTempKelvin),
  };
}

/**
 * Converts a color temperature in Kelvin (1800K–9000K) to approximate RGB [0..255]
 * for rendering realistic light glow overlays on the 3D floorplan.
 */
export function kelvinToRgb(kelvin: number): [number, number, number] {
  const temp = Math.max(1500, Math.min(10000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    b = 255;
  }

  return [
    Math.round(Math.max(0, Math.min(255, r))),
    Math.round(Math.max(0, Math.min(255, g))),
    Math.round(Math.max(0, Math.min(255, b))),
  ];
}
