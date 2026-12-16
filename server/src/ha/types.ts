import type {
  HaArea,
  HaDevice,
  HaEntityState,
  HaServiceCallRequest,
  HaStatusPayload,
} from '@home-dashboard/shared';

export interface HaBridgeSnapshot {
  status: HaStatusPayload;
  areas: HaArea[];
  devices: HaDevice[];
  entities: HaEntityState[];
}

export type HaBridgeEvent =
  | {
      type: 'entity_updated';
      entity: HaEntityState;
    }
  | {
      type: 'entities_removed';
      entityIds: string[];
    }
  | {
      type: 'ha_status';
      status: HaStatusPayload;
    }
  | {
      type: 'registry_updated';
      snapshot: HaBridgeSnapshot;
    };

export type HaBridgeListener = (event: HaBridgeEvent) => void;

export interface HaBridge {
  start(): Promise<void>;
  stop(): Promise<void>;
  getSnapshot(): HaBridgeSnapshot;
  callService(request: HaServiceCallRequest): Promise<void>;
  subscribe(listener: HaBridgeListener): () => void;
}
