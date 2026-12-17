import {
  getEntityDomain,
  getLightCapabilities,
  kelvinToRgb,
  type HaArea,
  type HaDevice,
  type HaEntityAttributes,
  type HaEntityState,
  type HaServiceCallRequest,
  type HaStatusPayload,
} from '@home-dashboard/shared';
import type { HaBridge, HaBridgeEvent, HaBridgeListener, HaBridgeSnapshot } from './types.js';

function hsToRgb(hue: number, saturation: number): [number, number, number] {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, saturation)) / 100;
  const c = s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = 1 - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toStringArray(value: string | string[] | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

interface SwitchPowerMapping {
  powerSensorId: string;
  onWatts: number;
  standbyWatts: number;
  onlineBinarySensorId?: string;
}

const SWITCH_POWER_MAP: Record<string, SwitchPowerMapping> = {
  'switch.batcave_pc_zasuvka': {
    powerSensorId: 'sensor.batcave_pc_power',
    onWatts: 248.5,
    standbyWatts: 1.8,
    onlineBinarySensorId: 'binary_sensor.batcave_pc_online',
  },
  'switch.tiskarna_3d': {
    powerSensorId: 'sensor.tiskarna_3d_power',
    onWatts: 168.0,
    standbyWatts: 2.4,
  },
  'switch.loznice_stul': {
    powerSensorId: 'sensor.loznice_stul_power',
    onWatts: 42.0,
    standbyWatts: 0.9,
  },
  'switch.kavovar': {
    powerSensorId: 'sensor.kavovar_power',
    onWatts: 965.0,
    standbyWatts: 1.2,
  },
};

export class MockHaBridge implements HaBridge {
  private readonly listeners = new Set<HaBridgeListener>();
  private readonly areas: HaArea[];
  private readonly devices: HaDevice[];
  private readonly entities = new Map<string, HaEntityState>();
  private readonly lastLightBrightness = new Map<string, number>();
  private readonly lastFanPercentage = new Map<string, number>();

  private status: HaStatusPayload;
  private jitterTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly haUrl = 'http://10.0.1.96:8123') {
    const now = new Date().toISOString();
    this.status = {
      connected: true,
      demoMode: true,
      haUrl: this.haUrl,
      lastSyncAt: now,
      error: null,
    };

    this.areas = [
      { area_id: 'obyvak', name: 'Obývák', icon: 'mdi:sofa' },
      { area_id: 'batcave', name: 'Batcave', icon: 'mdi:desktop-tower-monitor' },
      { area_id: 'loznice', name: 'Ložnice', icon: 'mdi:bed' },
      { area_id: 'kuchyn', name: 'Kuchyň', icon: 'mdi:silverware-fork-knife' },
      { area_id: 'koupelna', name: 'Koupelna & WC', icon: 'mdi:shower' },
      { area_id: 'chodba', name: 'Chodba', icon: 'mdi:door' },
    ];

    this.devices = [
      {
        id: 'dev_obyvak_hue',
        name: 'Philips Hue Obývák',
        area_id: 'obyvak',
        manufacturer: 'Signify',
        model: 'Hue White & Color Ambiance',
      },
      {
        id: 'dev_obyvak_tv',
        name: 'LG OLED C3',
        area_id: 'obyvak',
        manufacturer: 'LG Electronics',
        model: 'OLED55C3',
      },
      {
        id: 'dev_tiskarna_plug',
        name: 'Zásuvka 3D tiskárna',
        area_id: 'obyvak',
        manufacturer: 'Aqara',
        model: 'Smart Plug EU',
      },
      {
        id: 'dev_batcave_wled',
        name: 'Batcave WLED',
        area_id: 'batcave',
        manufacturer: 'WLED',
        model: 'ESP32 LED Controller',
      },
      {
        id: 'dev_batcave_pc_plug',
        name: 'Zásuvka Herní PC',
        area_id: 'batcave',
        manufacturer: 'Shelly',
        model: 'Plus Plug S',
      },
      {
        id: 'dev_batcave_nas',
        name: 'Raspberry Pi NAS',
        area_id: 'batcave',
        manufacturer: 'Raspberry Pi',
        model: 'Pi 5 CasaOS',
      },
      {
        id: 'dev_loznice_lights',
        name: 'Osvětlení Ložnice',
        area_id: 'loznice',
        manufacturer: 'IKEA',
        model: 'TRÅDFRI',
      },
      {
        id: 'dev_kuchyn_strip',
        name: 'Kuchyňská linka Zigbee',
        area_id: 'kuchyn',
        manufacturer: 'Gledopto',
        model: 'GL-C-006P',
      },
      {
        id: 'dev_koupelna_spot',
        name: 'Zrcadlo Koupelna',
        area_id: 'koupelna',
        manufacturer: 'Philips Hue',
        model: 'Adore Mirror',
      },
      {
        id: 'dev_chodba_sensor',
        name: 'Chodba vstup',
        area_id: 'chodba',
        manufacturer: 'Aqara',
        model: 'Door & Window Sensor',
      },
    ];

    this.seedEntities(now);
  }

  async start(): Promise<void> {
    this.status = {
      ...this.status,
      connected: true,
      lastSyncAt: new Date().toISOString(),
      error: null,
    };
    this.emit({ type: 'ha_status', status: { ...this.status } });

    if (!this.jitterTimer) {
      this.jitterTimer = setInterval(() => {
        this.applyTelemetryJitter();
      }, 6_000);
      this.jitterTimer.unref();
    }
  }

  async stop(): Promise<void> {
    if (this.jitterTimer) {
      clearInterval(this.jitterTimer);
      this.jitterTimer = null;
    }
  }

  getSnapshot(): HaBridgeSnapshot {
    return {
      status: { ...this.status },
      areas: this.areas.map((a) => ({ ...a })),
      devices: this.devices.map((d) => ({ ...d })),
      entities: [...this.entities.values()].map((e) => ({
        ...e,
        attributes: { ...e.attributes },
        ...(e.capabilities ? { capabilities: { ...e.capabilities } } : {}),
      })),
    };
  }

  subscribe(listener: HaBridgeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async callService(request: HaServiceCallRequest): Promise<void> {
    const { domain, service } = request;
    const data = request.serviceData ?? {};

    // Support direct script invocation like script.vse_zhasnout
    if (domain === 'script' && service !== 'turn_on' && service !== 'turn_off') {
      this.runScript(`script.${service}`);
      return;
    }

    const targetIds = this.resolveTargetEntityIds(domain, request);

    if (domain === 'homeassistant') {
      for (const entityId of targetIds) {
        const entityDomain = getEntityDomain(entityId);
        await this.callService({
          domain: entityDomain,
          service,
          serviceData: data,
          target: { entity_id: entityId },
        });
      }
      return;
    }

    switch (domain) {
      case 'light':
        this.handleLightService(service, targetIds, data);
        break;
      case 'switch':
        this.handleSwitchService(service, targetIds);
        break;
      case 'scene':
        if (service === 'turn_on') {
          for (const sceneId of targetIds) {
            this.activateScene(sceneId);
          }
        }
        break;
      case 'script':
        if (service === 'turn_on') {
          for (const scriptId of targetIds) {
            this.runScript(scriptId);
          }
        }
        break;
      case 'climate':
        this.handleClimateService(service, targetIds, data);
        break;
      case 'media_player':
        this.handleMediaPlayerService(service, targetIds, data);
        break;
      case 'fan':
        this.handleFanService(service, targetIds, data);
        break;
      default:
        // Generic toggle/turn_on/turn_off fallback for any other controllable mock entity
        for (const entityId of targetIds) {
          const entity = this.entities.get(entityId);
          if (!entity) continue;
          if (service === 'turn_on') this.updateEntity(entityId, { state: 'on' });
          else if (service === 'turn_off') this.updateEntity(entityId, { state: 'off' });
          else if (service === 'toggle') {
            this.updateEntity(entityId, { state: entity.state === 'on' ? 'off' : 'on' });
          }
        }
        break;
    }
  }

  private emit(event: HaBridgeEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.error('[MockHaBridge] Listener error:', err);
      }
    }
  }

  private resolveTargetEntityIds(domain: string, request: HaServiceCallRequest): string[] {
    const ids = new Set<string>();

    for (const id of toStringArray(request.target?.entity_id)) {
      ids.add(id);
    }

    const dataEntityId = request.serviceData?.entity_id;
    if (typeof dataEntityId === 'string' || Array.isArray(dataEntityId)) {
      for (const id of toStringArray(dataEntityId as string | string[])) {
        ids.add(id);
      }
    }

    const areaIds = new Set(toStringArray(request.target?.area_id));
    if (areaIds.size > 0) {
      for (const entity of this.entities.values()) {
        if (
          entity.area_id &&
          areaIds.has(entity.area_id) &&
          (domain === 'homeassistant' || entity.domain === domain)
        ) {
          ids.add(entity.entity_id);
        }
      }
    }

    const deviceIds = new Set(toStringArray(request.target?.device_id));
    if (deviceIds.size > 0) {
      for (const entity of this.entities.values()) {
        if (
          entity.device_id &&
          deviceIds.has(entity.device_id) &&
          (domain === 'homeassistant' || entity.domain === domain)
        ) {
          ids.add(entity.entity_id);
        }
      }
    }

    return [...ids];
  }

  private handleLightService(
    service: string,
    entityIds: string[],
    data: Record<string, unknown>,
  ): void {
    for (const entityId of entityIds) {
      const entity = this.entities.get(entityId);
      if (!entity || entity.domain !== 'light') continue;

      if (service === 'toggle') {
        if (entity.state === 'on') {
          this.turnOffLight(entity);
        } else {
          this.turnOnLight(entity, data);
        }
      } else if (service === 'turn_on') {
        this.turnOnLight(entity, data);
      } else if (service === 'turn_off') {
        this.turnOffLight(entity);
      }
    }
  }

  private turnOnLight(entity: HaEntityState, data: Record<string, unknown>): void {
    const nextAttrs: HaEntityAttributes = { ...entity.attributes };
    const caps = entity.capabilities ?? getLightCapabilities(nextAttrs);

    if (typeof data.brightness === 'number' && Number.isFinite(data.brightness)) {
      nextAttrs.brightness = Math.round(clamp(data.brightness, 1, 255));
    } else if (typeof data.brightness_pct === 'number' && Number.isFinite(data.brightness_pct)) {
      nextAttrs.brightness = Math.round(clamp((data.brightness_pct / 100) * 255, 1, 255));
    } else if (!nextAttrs.brightness || nextAttrs.brightness <= 0) {
      nextAttrs.brightness = this.lastLightBrightness.get(entity.entity_id) ?? 200;
    }

    this.lastLightBrightness.set(entity.entity_id, nextAttrs.brightness);

    if (Array.isArray(data.rgb_color) && data.rgb_color.length === 3) {
      const rgb: [number, number, number] = [
        Math.round(clamp(Number(data.rgb_color[0]), 0, 255)),
        Math.round(clamp(Number(data.rgb_color[1]), 0, 255)),
        Math.round(clamp(Number(data.rgb_color[2]), 0, 255)),
      ];
      nextAttrs.rgb_color = rgb;
      nextAttrs.color_mode = 'rgb';
    } else if (Array.isArray(data.hs_color) && data.hs_color.length === 2) {
      const hs: [number, number] = [Number(data.hs_color[0]), Number(data.hs_color[1])];
      nextAttrs.hs_color = hs;
      nextAttrs.rgb_color = hsToRgb(hs[0], hs[1]);
      nextAttrs.color_mode = 'hs';
    } else if (typeof data.color_temp_kelvin === 'number' && Number.isFinite(data.color_temp_kelvin)) {
      const kelvin = Math.round(
        clamp(data.color_temp_kelvin, caps.minColorTempKelvin, caps.maxColorTempKelvin),
      );
      nextAttrs.color_temp_kelvin = kelvin;
      nextAttrs.color_temp = Math.round(1_000_000 / kelvin);
      nextAttrs.rgb_color = kelvinToRgb(kelvin);
      nextAttrs.color_mode = 'color_temp';
    } else if (typeof data.color_temp === 'number' && Number.isFinite(data.color_temp) && data.color_temp > 0) {
      const kelvin = Math.round(
        clamp(1_000_000 / data.color_temp, caps.minColorTempKelvin, caps.maxColorTempKelvin),
      );
      nextAttrs.color_temp_kelvin = kelvin;
      nextAttrs.color_temp = Math.round(data.color_temp);
      nextAttrs.rgb_color = kelvinToRgb(kelvin);
      nextAttrs.color_mode = 'color_temp';
    }

    this.updateEntity(entity.entity_id, {
      state: 'on',
      attributes: nextAttrs,
    });
  }

  private turnOffLight(entity: HaEntityState): void {
    if (typeof entity.attributes.brightness === 'number' && entity.attributes.brightness > 0) {
      this.lastLightBrightness.set(entity.entity_id, entity.attributes.brightness);
    }
    const nextAttrs: HaEntityAttributes = { ...entity.attributes };
    delete nextAttrs.brightness;
    this.updateEntity(entity.entity_id, {
      state: 'off',
      attributes: nextAttrs,
    });
  }

  private handleSwitchService(service: string, entityIds: string[]): void {
    for (const entityId of entityIds) {
      const entity = this.entities.get(entityId);
      if (!entity || entity.domain !== 'switch') continue;

      let nextState = entity.state;
      if (service === 'turn_on') nextState = 'on';
      else if (service === 'turn_off') nextState = 'off';
      else if (service === 'toggle') nextState = entity.state === 'on' ? 'off' : 'on';

      if (nextState !== entity.state) {
        this.updateEntity(entityId, { state: nextState });
        const mapping = SWITCH_POWER_MAP[entityId];
        if (mapping) {
          const watts = nextState === 'on' ? mapping.onWatts : mapping.standbyWatts;
          this.updateEntity(mapping.powerSensorId, { state: watts.toFixed(1) });
          if (mapping.onlineBinarySensorId) {
            this.updateEntity(mapping.onlineBinarySensorId, { state: nextState });
          }
        }
      }
    }
  }

  private activateScene(sceneId: string): void {
    const sceneEntity = this.entities.get(sceneId);
    if (sceneEntity) {
      this.updateEntity(sceneId, { state: new Date().toISOString() });
    }

    const setLight = (
      id: string,
      on: boolean,
      opts?: { brightness?: number; rgb_color?: [number, number, number]; color_temp_kelvin?: number },
    ) => {
      const entity = this.entities.get(id);
      if (!entity) return;
      if (!on) this.turnOffLight(entity);
      else this.turnOnLight(entity, opts ?? {});
    };

    switch (sceneId) {
      case 'scene.vecerni_pohoda':
        setLight('light.obyvak_strop', true, { brightness: 135, color_temp_kelvin: 2600 });
        setLight('light.jidelni_stul', true, { brightness: 110, color_temp_kelvin: 2500 });
        setLight('light.obyvak_ambilight', true, { brightness: 195, rgb_color: [255, 154, 68] });
        setLight('light.batcave_led_pasek', true, { brightness: 120, rgb_color: [245, 158, 11] });
        setLight('light.batcave_stojaci_lampa', true, { brightness: 140, color_temp_kelvin: 2400 });
        setLight('light.loznice_lampicka', true, { brightness: 95, color_temp_kelvin: 2300 });
        setLight('light.loznice_strop', false);
        setLight('light.kuchyn_linka', true, { brightness: 120, color_temp_kelvin: 2800 });
        setLight('light.koupelna_zrcadlo', false);
        setLight('light.chodba_predsine', false);
        break;

      case 'scene.gaming_batcave':
        setLight('light.batcave_led_pasek', true, { brightness: 245, rgb_color: [34, 211, 238] });
        setLight('light.batcave_stojaci_lampa', true, { brightness: 205, rgb_color: [245, 158, 11] });
        setLight('light.obyvak_strop', false);
        setLight('light.jidelni_stul', false);
        setLight('light.obyvak_ambilight', true, { brightness: 95, rgb_color: [56, 189, 248] });
        setLight('light.kuchyn_linka', true, { brightness: 75, color_temp_kelvin: 3000 });
        this.handleSwitchService('turn_on', ['switch.batcave_pc_zasuvka']);
        this.handleMediaPlayerService('media_play', ['media_player.batcave_repro'], {});
        break;

      case 'scene.film_obyvak':
        setLight('light.obyvak_strop', false);
        setLight('light.jidelni_stul', false);
        setLight('light.obyvak_ambilight', true, { brightness: 140, rgb_color: [255, 118, 46] });
        setLight('light.kuchyn_linka', false);
        setLight('light.batcave_led_pasek', false);
        setLight('light.batcave_stojaci_lampa', false);
        setLight('light.loznice_strop', false);
        setLight('light.chodba_predsine', false);
        this.handleMediaPlayerService('media_play', ['media_player.obyvak_tv'], {});
        break;

      case 'scene.dobrou_noc':
        for (const entity of this.entities.values()) {
          if (entity.domain === 'light') {
            if (entity.entity_id === 'light.loznice_lampicka') {
              this.turnOnLight(entity, { brightness: 45, color_temp_kelvin: 2200 });
            } else {
              this.turnOffLight(entity);
            }
          }
        }
        this.handleMediaPlayerService('media_pause', ['media_player.obyvak_tv', 'media_player.batcave_repro'], {});
        break;

      default:
        break;
    }
  }

  private runScript(scriptId: string): void {
    const scriptEntity = this.entities.get(scriptId);
    if (scriptEntity) {
      this.updateEntity(scriptId, { state: 'off' });
    }
    if (scriptId === 'script.vse_zhasnout') {
      for (const entity of this.entities.values()) {
        if (entity.domain === 'light' && entity.state === 'on') {
          this.turnOffLight(entity);
        }
      }
    }
  }

  private handleClimateService(
    service: string,
    entityIds: string[],
    data: Record<string, unknown>,
  ): void {
    for (const entityId of entityIds) {
      const entity = this.entities.get(entityId);
      if (!entity || entity.domain !== 'climate') continue;

      const attrs = { ...entity.attributes };
      let nextState = entity.state;

      if (service === 'set_temperature' && typeof data.temperature === 'number') {
        const minTemp = attrs.min_temp ?? 15;
        const maxTemp = attrs.max_temp ?? 28;
        const rounded = Math.round(clamp(data.temperature, minTemp, maxTemp) * 2) / 2;
        attrs.temperature = rounded;
        if (nextState === 'off') {
          nextState = 'heat';
        }
        const current = attrs.current_temperature ?? rounded;
        attrs.hvac_action = rounded > current ? 'heating' : 'idle';
      } else if (service === 'set_hvac_mode' && typeof data.hvac_mode === 'string') {
        nextState = data.hvac_mode;
        if (nextState === 'off') {
          attrs.hvac_action = 'off';
        } else {
          const target = attrs.temperature ?? 21;
          const current = attrs.current_temperature ?? 21;
          attrs.hvac_action = target > current ? 'heating' : 'idle';
        }
      }

      this.updateEntity(entityId, { state: nextState, attributes: attrs });
    }
  }

  private handleMediaPlayerService(
    service: string,
    entityIds: string[],
    data: Record<string, unknown>,
  ): void {
    for (const entityId of entityIds) {
      const entity = this.entities.get(entityId);
      if (!entity || entity.domain !== 'media_player') continue;

      const attrs = { ...entity.attributes };
      let nextState = entity.state;

      switch (service) {
        case 'media_play_pause':
          nextState = entity.state === 'playing' ? 'paused' : 'playing';
          break;
        case 'media_play':
          nextState = 'playing';
          break;
        case 'media_pause':
          nextState = 'paused';
          break;
        case 'turn_on':
          nextState = 'idle';
          break;
        case 'turn_off':
          nextState = 'off';
          break;
        case 'toggle':
          nextState = entity.state === 'off' ? 'playing' : 'off';
          break;
        case 'volume_set':
          if (typeof data.volume_level === 'number' && Number.isFinite(data.volume_level)) {
            attrs.volume_level = Math.round(clamp(data.volume_level, 0, 1) * 100) / 100;
            if (attrs.volume_level > 0) attrs.is_volume_muted = false;
          }
          break;
        case 'volume_mute':
          if (typeof data.is_volume_muted === 'boolean') {
            attrs.is_volume_muted = data.is_volume_muted;
          } else {
            attrs.is_volume_muted = !attrs.is_volume_muted;
          }
          break;
        case 'select_source':
          if (typeof data.source === 'string') {
            attrs.source = data.source;
          }
          break;
        default:
          break;
      }

      this.updateEntity(entityId, { state: nextState, attributes: attrs });
    }
  }

  private handleFanService(
    service: string,
    entityIds: string[],
    data: Record<string, unknown>,
  ): void {
    const presetPercentages: Record<string, number> = {
      Auto: 66,
      Noc: 25,
      Nízký: 33,
      Střední: 66,
      Turbo: 100,
    };

    for (const entityId of entityIds) {
      const entity = this.entities.get(entityId);
      if (!entity || entity.domain !== 'fan') continue;

      const attrs: HaEntityAttributes = { ...entity.attributes };
      let nextState = entity.state;

      if (service === 'turn_off') {
        if (typeof attrs.percentage === 'number' && attrs.percentage > 0) {
          this.lastFanPercentage.set(entityId, attrs.percentage);
        }
        nextState = 'off';
        attrs.percentage = 0;
      } else if (service === 'turn_on' || (service === 'toggle' && entity.state === 'off')) {
        nextState = 'on';
        if (typeof data.percentage === 'number' && Number.isFinite(data.percentage)) {
          const pct = Math.round(clamp(data.percentage, 0, 100));
          attrs.percentage = pct;
          if (pct > 0) this.lastFanPercentage.set(entityId, pct);
          else nextState = 'off';
        } else if (typeof data.preset_mode === 'string') {
          attrs.preset_mode = data.preset_mode;
          const presetPct = presetPercentages[data.preset_mode];
          if (presetPct !== undefined) {
            attrs.percentage = presetPct;
            this.lastFanPercentage.set(entityId, presetPct);
          }
        } else if (typeof attrs.percentage !== 'number' || attrs.percentage <= 0) {
          attrs.percentage = this.lastFanPercentage.get(entityId) ?? 66;
        }
      } else if (service === 'toggle' && entity.state === 'on') {
        if (typeof attrs.percentage === 'number' && attrs.percentage > 0) {
          this.lastFanPercentage.set(entityId, attrs.percentage);
        }
        nextState = 'off';
        attrs.percentage = 0;
      } else if (
        service === 'set_percentage' &&
        typeof data.percentage === 'number' &&
        Number.isFinite(data.percentage)
      ) {
        const pct = Math.round(clamp(data.percentage, 0, 100));
        attrs.percentage = pct;
        if (pct <= 0) {
          nextState = 'off';
        } else {
          nextState = 'on';
          this.lastFanPercentage.set(entityId, pct);
        }
      } else if (service === 'set_preset_mode' && typeof data.preset_mode === 'string') {
        attrs.preset_mode = data.preset_mode;
        nextState = 'on';
        const presetPct = presetPercentages[data.preset_mode];
        if (presetPct !== undefined) {
          attrs.percentage = presetPct;
          this.lastFanPercentage.set(entityId, presetPct);
        } else if (typeof attrs.percentage !== 'number' || attrs.percentage <= 0) {
          attrs.percentage = this.lastFanPercentage.get(entityId) ?? 66;
        }
      }

      this.updateEntity(entityId, { state: nextState, attributes: attrs });
    }
  }

  private applyTelemetryJitter(): void {
    // Subtle realistic jitter on active power sensors and NAS telemetry
    for (const [switchId, mapping] of Object.entries(SWITCH_POWER_MAP)) {
      const sw = this.entities.get(switchId);
      const sensor = this.entities.get(mapping.powerSensorId);
      if (!sw || !sensor) continue;

      if (sw.state === 'on') {
        const delta = (Math.random() - 0.5) * Math.max(2.0, mapping.onWatts * 0.04);
        const nextVal = Math.max(1, mapping.onWatts + delta);
        this.updateEntity(mapping.powerSensorId, { state: nextVal.toFixed(1) });
      }
    }

    const nasCpu = this.entities.get('sensor.nas_cpu_teplota');
    if (nasCpu) {
      const nextCpu = clamp(46.2 + (Math.random() - 0.5) * 2.4, 41.0, 56.0);
      this.updateEntity('sensor.nas_cpu_teplota', { state: nextCpu.toFixed(1) });
    }

    const nasRam = this.entities.get('sensor.nas_ram_vyuziti');
    if (nasRam) {
      const nextRam = Math.round(clamp(38 + (Math.random() - 0.5) * 4, 30, 62));
      this.updateEntity('sensor.nas_ram_vyuziti', { state: String(nextRam) });
    }
  }

  private updateEntity(
    entityId: string,
    patch: { state?: string; attributes?: HaEntityAttributes },
  ): void {
    const existing = this.entities.get(entityId);
    if (!existing) return;

    const now = new Date().toISOString();
    const nextState = patch.state ?? existing.state;
    const nextAttributes = patch.attributes ?? existing.attributes;
    const stateChanged = nextState !== existing.state;

    const updated: HaEntityState = {
      ...existing,
      state: nextState,
      attributes: nextAttributes,
      last_changed: stateChanged ? now : existing.last_changed,
      last_updated: now,
      ...(existing.domain === 'light'
        ? { capabilities: getLightCapabilities(nextAttributes) }
        : {}),
    };

    this.entities.set(entityId, updated);
    this.status.lastSyncAt = now;
    this.emit({ type: 'entity_updated', entity: updated });
  }

  private addEntity(
    entityId: string,
    state: string,
    attributes: HaEntityAttributes,
    areaId: string | null,
    deviceId: string | null,
    timestamp: string,
  ): void {
    const domain = getEntityDomain(entityId);
    const entity: HaEntityState = {
      entity_id: entityId,
      domain,
      state,
      attributes,
      last_changed: timestamp,
      last_updated: timestamp,
      area_id: areaId,
      device_id: deviceId,
      ...(domain === 'light' ? { capabilities: getLightCapabilities(attributes) } : {}),
    };
    this.entities.set(entityId, entity);
    if (domain === 'light' && typeof attributes.brightness === 'number' && attributes.brightness > 0) {
      this.lastLightBrightness.set(entityId, attributes.brightness);
    }
    if (domain === 'fan' && typeof attributes.percentage === 'number' && attributes.percentage > 0) {
      this.lastFanPercentage.set(entityId, attributes.percentage);
    }
  }

  private seedEntities(now: string): void {
    // ── Lights ──
    this.addEntity(
      'light.obyvak_strop',
      'off',
      {
        friendly_name: 'Strop obývák',
        color_temp_kelvin: 2900,
        rgb_color: kelvinToRgb(2900),
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6500,
        color_mode: 'color_temp',
        supported_color_modes: ['color_temp'],
      },
      'obyvak',
      'dev_obyvak_hue',
      now,
    );

    this.addEntity(
      'light.jidelni_stul',
      'off',
      {
        friendly_name: 'Jídelní stůl',
        color_temp_kelvin: 2700,
        rgb_color: kelvinToRgb(2700),
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6500,
        color_mode: 'color_temp',
        supported_color_modes: ['color_temp'],
      },
      'obyvak',
      'dev_obyvak_hue',
      now,
    );

    this.addEntity(
      'light.obyvak_ambilight',
      'on',
      {
        friendly_name: 'Ambilight TV',
        brightness: 215,
        rgb_color: [255, 166, 77],
        color_temp_kelvin: 2700,
        min_color_temp_kelvin: 2000,
        max_color_temp_kelvin: 6500,
        color_mode: 'rgb',
        supported_color_modes: ['rgb', 'color_temp'],
      },
      'obyvak',
      'dev_obyvak_hue',
      now,
    );

    this.addEntity(
      'light.obyvak_kallax',
      'on',
      {
        friendly_name: 'Světlo Kallax',
        brightness: 210,
        rgb_color: [168, 85, 247],
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6500,
        color_mode: 'rgb',
        supported_color_modes: ['rgb', 'color_temp'],
      },
      'obyvak',
      'dev_obyvak_hue',
      now,
    );

    this.addEntity(
      'light.batcave_hlavni',
      'off',
      {
        friendly_name: 'Batcave hlavní světlo',
        brightness: 220,
        color_temp_kelvin: 3200,
        rgb_color: kelvinToRgb(3200),
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6500,
        color_mode: 'color_temp',
        supported_color_modes: ['color_temp'],
      },
      'batcave',
      'dev_batcave_wled',
      now,
    );

    this.addEntity(
      'light.batcave_led_pasek',
      'on',
      {
        friendly_name: 'Batcave Backlight',
        brightness: 230,
        rgb_color: [56, 189, 248],
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6500,
        color_mode: 'rgb',
        supported_color_modes: ['rgb', 'color_temp'],
      },
      'batcave',
      'dev_batcave_wled',
      now,
    );

    this.addEntity(
      'light.batcave_stojaci_lampa',
      'off',
      {
        friendly_name: 'Stojací lampa Batcave',
        rgb_color: [245, 158, 11],
        color_temp_kelvin: 2500,
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6500,
        color_mode: 'rgb',
        supported_color_modes: ['rgb', 'color_temp'],
      },
      'batcave',
      'dev_batcave_wled',
      now,
    );

    this.addEntity(
      'light.loznice_lampicka',
      'on',
      {
        friendly_name: 'Noční lampička',
        brightness: 120,
        color_temp_kelvin: 2400,
        rgb_color: kelvinToRgb(2400),
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 4500,
        color_mode: 'color_temp',
        supported_color_modes: ['color_temp'],
      },
      'loznice',
      'dev_loznice_lights',
      now,
    );

    this.addEntity(
      'light.loznice_strop',
      'off',
      {
        friendly_name: 'Strop ložnice',
        color_temp_kelvin: 3000,
        rgb_color: kelvinToRgb(3000),
        min_color_temp_kelvin: 2200,
        max_color_temp_kelvin: 6500,
        color_mode: 'color_temp',
        supported_color_modes: ['color_temp'],
      },
      'loznice',
      'dev_loznice_lights',
      now,
    );

    this.addEntity(
      'light.kuchyn_linka',
      'on',
      {
        friendly_name: 'Kuchyňská linka',
        brightness: 205,
        color_temp_kelvin: 3600,
        rgb_color: kelvinToRgb(3600),
        min_color_temp_kelvin: 2700,
        max_color_temp_kelvin: 6500,
        color_mode: 'color_temp',
        supported_color_modes: ['color_temp'],
      },
      'kuchyn',
      'dev_kuchyn_strip',
      now,
    );

    this.addEntity(
      'light.koupelna_zrcadlo',
      'off',
      {
        friendly_name: 'Zrcadlo koupelna',
        color_temp_kelvin: 4200,
        rgb_color: kelvinToRgb(4200),
        min_color_temp_kelvin: 2700,
        max_color_temp_kelvin: 6500,
        color_mode: 'color_temp',
        supported_color_modes: ['color_temp'],
      },
      'koupelna',
      'dev_koupelna_spot',
      now,
    );

    this.addEntity(
      'light.chodba_predsine',
      'off',
      {
        friendly_name: 'Předsíň světlo',
        color_mode: 'brightness',
        supported_color_modes: ['brightness'],
      },
      'chodba',
      null,
      now,
    );

    // ── Switches & Power Sensors ──
    this.addEntity(
      'switch.tiskarna_3d',
      'on',
      { friendly_name: '3D tiskárna', device_class: 'outlet' },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );
    this.addEntity(
      'sensor.tiskarna_3d_power',
      '168.0',
      {
        friendly_name: '3D tiskárna příkon',
        device_class: 'power',
        unit_of_measurement: 'W',
        state_class: 'measurement',
      },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );

    // ── Klipper 3D Printer Sensors ──
    this.addEntity(
      'sensor.klipper_current_print_state',
      'printing',
      { friendly_name: 'Klipper stav tisku' },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );
    this.addEntity(
      'sensor.klipper_print_progress',
      '64',
      {
        friendly_name: 'Klipper postup tisku',
        unit_of_measurement: '%',
        state_class: 'measurement',
      },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );
    this.addEntity(
      'sensor.klipper_extruder_temperature',
      '215.4',
      {
        friendly_name: 'Tryska teplota',
        device_class: 'temperature',
        unit_of_measurement: '°C',
        state_class: 'measurement',
      },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );
    this.addEntity(
      'sensor.klipper_extruder_target',
      '215.0',
      {
        friendly_name: 'Tryska cíl',
        unit_of_measurement: '°C',
      },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );
    this.addEntity(
      'sensor.klipper_bed_temperature',
      '60.1',
      {
        friendly_name: 'Podložka teplota',
        device_class: 'temperature',
        unit_of_measurement: '°C',
        state_class: 'measurement',
      },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );
    this.addEntity(
      'sensor.klipper_bed_target',
      '60.0',
      {
        friendly_name: 'Podložka cíl',
        unit_of_measurement: '°C',
      },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );
    this.addEntity(
      'sensor.klipper_filename',
      'batcave_cable_mount_v3.gcode',
      { friendly_name: 'Tisknutý soubor' },
      'obyvak',
      'dev_tiskarna_plug',
      now,
    );

    // ── Fans / Air Purifier ──
    this.addEntity(
      'fan.cisticka_vzduchu',
      'on',
      {
        friendly_name: 'Čistička Core 200S',
        percentage: 66,
        preset_mode: 'Auto',
        preset_modes: ['Auto', 'Noc', 'Nízký', 'Střední', 'Turbo'],
      },
      'obyvak',
      null,
      now,
    );

    this.addEntity(
      'switch.batcave_pc_zasuvka',
      'on',
      { friendly_name: 'Herní PC zásuvka', device_class: 'outlet' },
      'batcave',
      'dev_batcave_pc_plug',
      now,
    );
    this.addEntity(
      'sensor.batcave_pc_power',
      '248.5',
      {
        friendly_name: 'Herní PC příkon',
        device_class: 'power',
        unit_of_measurement: 'W',
        state_class: 'measurement',
      },
      'batcave',
      'dev_batcave_pc_plug',
      now,
    );

    this.addEntity(
      'switch.loznice_stul',
      'on',
      { friendly_name: 'Stůl ložnice zásuvka', device_class: 'outlet' },
      'loznice',
      'dev_loznice_lights',
      now,
    );
    this.addEntity(
      'sensor.loznice_stul_power',
      '42.0',
      {
        friendly_name: 'Stůl ložnice příkon',
        device_class: 'power',
        unit_of_measurement: 'W',
        state_class: 'measurement',
      },
      'loznice',
      'dev_loznice_lights',
      now,
    );

    this.addEntity(
      'switch.kavovar',
      'off',
      { friendly_name: 'Kávovar', device_class: 'outlet' },
      'kuchyn',
      null,
      now,
    );
    this.addEntity(
      'sensor.kavovar_power',
      '1.2',
      {
        friendly_name: 'Kávovar příkon',
        device_class: 'power',
        unit_of_measurement: 'W',
        state_class: 'measurement',
      },
      'kuchyn',
      null,
      now,
    );

    // ── Media Players ──
    this.addEntity(
      'media_player.obyvak_tv',
      'playing',
      {
        friendly_name: 'TV Obývák',
        app_name: 'Netflix',
        media_title: 'Dune: Part Two',
        media_artist: 'LG OLED C3',
        volume_level: 0.34,
        is_volume_muted: false,
        source: 'Netflix',
        source_list: ['HDMI 1', 'Netflix', 'YouTube', 'Spotify'],
      },
      'obyvak',
      'dev_obyvak_tv',
      now,
    );

    this.addEntity(
      'media_player.batcave_repro',
      'paused',
      {
        friendly_name: 'Batcave Reproduktory',
        app_name: 'Spotify',
        media_title: 'Nightcall (Synthwave Mix)',
        media_artist: 'Kavinsky',
        volume_level: 0.48,
        is_volume_muted: false,
        source: 'Spotify Connect',
        source_list: ['Spotify Connect', 'PC Optical', 'AirPlay'],
      },
      'batcave',
      null,
      now,
    );

    // ── Climate ──
    this.addEntity(
      'climate.obyvak_termostat',
      'heat',
      {
        friendly_name: 'Termostat Obývák',
        current_temperature: 22.4,
        temperature: 23.0,
        min_temp: 16,
        max_temp: 28,
        target_temp_step: 0.5,
        hvac_modes: ['heat', 'auto', 'off'],
        hvac_action: 'heating',
      },
      'obyvak',
      null,
      now,
    );

    this.addEntity(
      'climate.loznice_termostat',
      'heat',
      {
        friendly_name: 'Termostat Ložnice',
        current_temperature: 20.1,
        temperature: 20.0,
        min_temp: 15,
        max_temp: 26,
        target_temp_step: 0.5,
        hvac_modes: ['heat', 'auto', 'off'],
        hvac_action: 'idle',
      },
      'loznice',
      null,
      now,
    );

    // ── Room Temperature & Humidity Sensors ──
    const roomClimateSensors: Array<[string, string, string, string, string]> = [
      ['sensor.obyvak_teplota', '22.4', 'Teplota Obývák', 'temperature', '°C'],
      ['sensor.obyvak_vlhkost', '46', 'Vlhkost Obývák', 'humidity', '%'],
      ['sensor.batcave_teplota', '23.6', 'Teplota Batcave', 'temperature', '°C'],
      ['sensor.batcave_vlhkost', '43', 'Vlhkost Batcave', 'humidity', '%'],
      ['sensor.loznice_teplota', '20.1', 'Teplota Ložnice', 'temperature', '°C'],
      ['sensor.loznice_vlhkost', '51', 'Vlhkost Ložnice', 'humidity', '%'],
      ['sensor.kuchyn_teplota', '22.8', 'Teplota Kuchyň', 'temperature', '°C'],
      ['sensor.kuchyn_vlhkost', '49', 'Vlhkost Kuchyň', 'humidity', '%'],
      ['sensor.koupelna_teplota', '23.2', 'Teplota Koupelna', 'temperature', '°C'],
      ['sensor.koupelna_vlhkost', '61', 'Vlhkost Koupelna', 'humidity', '%'],
      ['sensor.chodba_teplota', '21.0', 'Teplota Chodba', 'temperature', '°C'],
    ];

    for (const [id, val, name, devClass, unit] of roomClimateSensors) {
      const areaId = id.split('.')[1].split('_')[0];
      this.addEntity(
        id,
        val,
        {
          friendly_name: name,
          device_class: devClass,
          unit_of_measurement: unit,
          state_class: 'measurement',
        },
        areaId,
        null,
        now,
      );
    }

    // ── NAS / PC / Door Sensors ──
    this.addEntity(
      'sensor.nas_cpu_teplota',
      '46.2',
      {
        friendly_name: 'NAS CPU teplota',
        device_class: 'temperature',
        unit_of_measurement: '°C',
        state_class: 'measurement',
      },
      'batcave',
      'dev_batcave_nas',
      now,
    );

    this.addEntity(
      'sensor.nas_ram_vyuziti',
      '38',
      {
        friendly_name: 'NAS RAM využití',
        unit_of_measurement: '%',
        state_class: 'measurement',
      },
      'batcave',
      'dev_batcave_nas',
      now,
    );

    this.addEntity(
      'binary_sensor.batcave_pc_online',
      'on',
      {
        friendly_name: 'Herní PC',
        device_class: 'connectivity',
      },
      'batcave',
      'dev_batcave_pc_plug',
      now,
    );

    this.addEntity(
      'binary_sensor.vchodove_dvere',
      'off',
      {
        friendly_name: 'Vchodové dveře',
        device_class: 'door',
      },
      'chodba',
      'dev_chodba_sensor',
      now,
    );

    // ── Sun & Weather ──
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const forecastDays = [0, 1, 2, 3].map((offset) => {
      const d = new Date(Date.now() + (offset + 1) * 24 * 60 * 60 * 1000);
      const specs: Array<{ condition: string; temperature: number; templow: number }> = [
        { condition: 'partlycloudy', temperature: 8, templow: 2 },
        { condition: 'sunny', temperature: 10, templow: 3 },
        { condition: 'rainy', temperature: 6, templow: 1 },
        { condition: 'cloudy', temperature: 7, templow: 2 },
      ];
      return {
        datetime: d.toISOString(),
        ...specs[offset],
      };
    });

    this.addEntity(
      'sun.sun',
      'below_horizon',
      {
        friendly_name: 'Slunce',
        elevation: -14.2,
        next_rising: tomorrow.toISOString(),
        next_setting: new Date(Date.now() + 34 * 60 * 60 * 1000).toISOString(),
      },
      null,
      null,
      now,
    );

    this.addEntity(
      'weather.doma',
      'partlycloudy',
      {
        friendly_name: 'Počasí doma',
        temperature: 6.4,
        humidity: 74,
        pressure: 1018,
        wind_speed: 11.5,
        forecast: forecastDays,
      },
      null,
      null,
      now,
    );

    // ── Scenes & Scripts ──
    this.addEntity(
      'scene.vecerni_pohoda',
      now,
      { friendly_name: 'Večerní pohoda', icon: 'mdi:candle' },
      'obyvak',
      null,
      now,
    );
    this.addEntity(
      'scene.gaming_batcave',
      now,
      { friendly_name: 'Gaming Batcave', icon: 'mdi:controller' },
      'batcave',
      null,
      now,
    );
    this.addEntity(
      'scene.film_obyvak',
      now,
      { friendly_name: 'Film v obýváku', icon: 'mdi:movie-open' },
      'obyvak',
      null,
      now,
    );
    this.addEntity(
      'scene.dobrou_noc',
      now,
      { friendly_name: 'Dobrou noc', icon: 'mdi:weather-night' },
      'loznice',
      null,
      now,
    );
    this.addEntity(
      'script.vse_zhasnout',
      'off',
      { friendly_name: 'Zhasnout vše', icon: 'mdi:lightbulb-group-off' },
      null,
      null,
      now,
    );
  }
}
