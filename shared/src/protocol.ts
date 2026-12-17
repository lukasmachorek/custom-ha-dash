import type { DashboardConfig } from './floorplan.js';
import type { HaArea, HaDevice, HaEntityState, HaServiceCallRequest } from './ha.js';

export interface HealthResponse {
  status: 'ok';
  haConnected: boolean;
  demoMode: boolean;
}

export interface LoginRequest {
  password: string;
  /** When true, also returns a Bearer JWT in the JSON body (for mobile clients) */
  returnToken?: boolean;
}

export interface LoginResponse {
  authenticated: true;
  token?: string;
  expiresAt: string;
}

export interface AuthMeResponse {
  authenticated: boolean;
  demoMode: boolean;
  requiresSetup?: boolean;
  expiresAt?: string;
}

export interface HaStatusPayload {
  connected: boolean;
  demoMode: boolean;
  haUrl: string;
  lastSyncAt: string | null;
  error?: string | null;
}

export interface BootstrapResponse {
  status: HaStatusPayload;
  areas: HaArea[];
  devices: HaDevice[];
  entities: HaEntityState[];
  config: DashboardConfig;
}

export interface ServiceCallResponse {
  ok: true;
  domain: string;
  service: string;
}

export interface ConfigUpdateResponse {
  ok: true;
  config: DashboardConfig;
}

export type ServerWsMessage =
  | {
      type: 'snapshot';
      payload: BootstrapResponse;
    }
  | {
      type: 'entity_updated';
      payload: HaEntityState;
    }
  | {
      type: 'entities_removed';
      payload: { entity_ids: string[] };
    }
  | {
      type: 'ha_status';
      payload: HaStatusPayload;
    }
  | {
      type: 'config_updated';
      payload: DashboardConfig;
    }
  | {
      type: 'pong';
      timestamp: number;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };

export type ClientWsMessage =
  | {
      type: 'ping';
      timestamp?: number;
    }
  | {
      type: 'call_service';
      requestId?: string;
      payload: HaServiceCallRequest;
    }
  | {
      type: 'save_config';
      requestId?: string;
      payload: DashboardConfig;
    };

export interface KlipperGcodeFile {
  filename: string;
  size?: number;
  modified?: number;
  estimatedTimeSec?: number;
}

export interface KlipperStatusResponse {
  connected: boolean;
  source: 'moonraker' | 'ha' | 'demo';
  klipperUrl: string | null;
  powerOn: boolean;
  powerEntityId: string | null;
  state: 'printing' | 'paused' | 'complete' | 'standby' | 'error' | 'offline';
  stateLabel: string;
  filename: string | null;
  progressPct: number; // 0..100
  printDurationSec: number;
  remainingTimeSec: number | null;
  etaIso: string | null;
  extruderTemp: number;
  extruderTarget: number;
  bedTemp: number;
  bedTarget: number;
  webcamUrl: string | null;
  availableFiles: KlipperGcodeFile[];
}

export interface KlipperCommandRequest {
  action: 'set_temp' | 'start_print' | 'pause' | 'resume' | 'cancel' | 'toggle_power';
  extruderTarget?: number;
  bedTarget?: number;
  filename?: string;
}
