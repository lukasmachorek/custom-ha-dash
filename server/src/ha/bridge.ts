import WebSocket from 'ws';
import {
  getEntityDomain,
  getLightCapabilities,
  type HaArea,
  type HaDevice,
  type HaEntityAttributes,
  type HaEntityState,
  type HaServiceCallRequest,
  type HaStatusPayload,
} from '@home-dashboard/shared';
import type { HaBridge, HaBridgeEvent, HaBridgeListener, HaBridgeSnapshot } from './types.js';

interface RawHaState {
  entity_id: string;
  state: string;
  attributes: HaEntityAttributes;
  last_changed: string;
  last_updated: string;
}

interface RawHaArea {
  area_id: string;
  name: string;
  icon?: string | null;
  floor_id?: string | null;
}

interface RawHaDevice {
  id: string;
  name?: string | null;
  name_by_user?: string | null;
  area_id?: string | null;
  manufacturer?: string | null;
  model?: string | null;
}

interface RawHaEntityRegistryEntry {
  entity_id: string;
  area_id?: string | null;
  device_id?: string | null;
  disabled_by?: string | null;
}

interface PendingCommand {
  resolve: (result: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const PING_INTERVAL_MS = 25_000;
const COMMAND_TIMEOUT_MS = 15_000;
const BASE_RECONNECT_MS = 1_500;
const MAX_RECONNECT_MS = 30_000;

export class LiveHaBridge implements HaBridge {
  private readonly wsUrl: string;
  private readonly listeners = new Set<HaBridgeListener>();
  private readonly areas = new Map<string, HaArea>();
  private readonly devices = new Map<string, HaDevice>();
  private readonly entityRegistry = new Map<
    string,
    { area_id: string | null; device_id: string | null }
  >();
  private readonly entities = new Map<string, HaEntityState>();
  private readonly pendingCommands = new Map<number, PendingCommand>();

  private ws: WebSocket | null = null;
  private msgId = 1;
  private stopped = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private registryRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  private status: HaStatusPayload;

  constructor(
    private readonly haUrl: string,
    private readonly haToken: string,
  ) {
    this.wsUrl = `${haUrl.replace(/^http/i, 'ws')}/api/websocket`;
    this.status = {
      connected: false,
      demoMode: false,
      haUrl: this.haUrl,
      lastSyncAt: null,
      error: null,
    };
  }

  async start(): Promise<void> {
    this.stopped = false;
    if (!this.haToken) {
      this.updateStatus({
        connected: false,
        error: 'Chybí HA_TOKEN v konfiguraci serveru.',
      });
      return;
    }
    this.connect();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.clearTimers();
    this.rejectAllPending(new Error('HA bridge stopped'));
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.close(1000, 'Server shutting down');
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
    this.updateStatus({ connected: false });
  }

  getSnapshot(): HaBridgeSnapshot {
    return {
      status: { ...this.status },
      areas: [...this.areas.values()],
      devices: [...this.devices.values()],
      entities: [...this.entities.values()],
    };
  }

  subscribe(listener: HaBridgeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async callService(request: HaServiceCallRequest): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.status.connected) {
      throw new Error('Home Assistant není aktuálně připojen.');
    }

    const payload: Record<string, unknown> = {
      type: 'call_service',
      domain: request.domain,
      service: request.service,
    };
    if (request.serviceData && Object.keys(request.serviceData).length > 0) {
      payload.service_data = request.serviceData;
    }
    if (request.target && Object.keys(request.target).length > 0) {
      payload.target = request.target;
    }

    await this.sendCommand(payload);
  }

  private emit(event: HaBridgeEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (err) {
        console.error('[LiveHaBridge] Listener error:', err);
      }
    }
  }

  private updateStatus(partial: Partial<HaStatusPayload>): void {
    this.status = {
      ...this.status,
      ...partial,
    };
    this.emit({ type: 'ha_status', status: { ...this.status } });
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.registryRefreshTimer) {
      clearTimeout(this.registryRefreshTimer);
      this.registryRefreshTimer = null;
    }
  }

  private rejectAllPending(err: Error): void {
    for (const pending of this.pendingCommands.values()) {
      clearTimeout(pending.timer);
      pending.reject(err);
    }
    this.pendingCommands.clear();
  }

  private connect(): void {
    if (this.stopped) return;
    this.clearTimers();

    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.terminate();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.wsUrl, {
        handshakeTimeout: 10_000,
      });
    } catch (err) {
      this.updateStatus({
        connected: false,
        error: err instanceof Error ? err.message : 'Nepodařilo se otevřít WebSocket spojení.',
      });
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.on('message', (raw) => {
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      this.handleMessage(text);
    });

    socket.on('error', (err) => {
      this.updateStatus({
        connected: false,
        error: err.message || 'Chyba WebSocket spojení s Home Assistantem.',
      });
    });

    socket.on('close', () => {
      if (this.ws === socket) {
        this.ws = null;
      }
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.rejectAllPending(new Error('Home Assistant WebSocket closed'));
      if (this.status.connected) {
        this.updateStatus({
          connected: false,
          error: 'Spojení s Home Assistantem bylo přerušeno. Obnovuji...',
        });
      }
      if (!this.stopped) {
        this.scheduleReconnect();
      }
    });
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const delay = Math.min(
      MAX_RECONNECT_MS,
      Math.round(BASE_RECONNECT_MS * Math.pow(2, this.reconnectAttempts) + Math.random() * 500),
    );
    this.reconnectAttempts = Math.min(this.reconnectAttempts + 1, 10);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
    this.reconnectTimer.unref();
  }

  private handleMessage(rawText: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = msg.type;
    if (type === 'auth_required') {
      this.sendRaw({
        type: 'auth',
        access_token: this.haToken,
      });
      return;
    }

    if (type === 'auth_invalid') {
      const reason =
        typeof msg.message === 'string' ? msg.message : 'Neplatný Home Assistant token.';
      this.updateStatus({ connected: false, error: reason });
      this.ws?.close(4001, 'Auth invalid');
      return;
    }

    if (type === 'auth_ok') {
      this.reconnectAttempts = 0;
      void this.onAuthenticated();
      return;
    }

    if (type === 'result' || type === 'pong') {
      const id = typeof msg.id === 'number' ? msg.id : -1;
      const pending = this.pendingCommands.get(id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingCommands.delete(id);
        if (type === 'pong' || msg.success === true) {
          pending.resolve(msg.result);
        } else {
          const errObj = msg.error as { code?: string; message?: string } | undefined;
          pending.reject(
            new Error(errObj?.message || errObj?.code || 'Home Assistant command failed'),
          );
        }
      }
      return;
    }

    if (type === 'event') {
      this.handleHaEvent(msg.event as Record<string, unknown> | undefined);
    }
  }

  private async onAuthenticated(): Promise<void> {
    try {
      await this.loadRegistriesAndStates();

      await Promise.allSettled([
        this.sendCommand({ type: 'subscribe_events', event_type: 'state_changed' }),
        this.sendCommand({ type: 'subscribe_events', event_type: 'area_registry_updated' }),
        this.sendCommand({ type: 'subscribe_events', event_type: 'device_registry_updated' }),
        this.sendCommand({ type: 'subscribe_events', event_type: 'entity_registry_updated' }),
      ]);

      this.updateStatus({
        connected: true,
        lastSyncAt: new Date().toISOString(),
        error: null,
      });

      this.emit({ type: 'registry_updated', snapshot: this.getSnapshot() });
      this.startHeartbeat();
    } catch (err) {
      this.updateStatus({
        connected: false,
        error:
          err instanceof Error
            ? err.message
            : 'Chyba při úvodní synchronizaci s Home Assistantem.',
      });
      this.ws?.terminate();
    }
  }

  private async loadRegistriesAndStates(): Promise<void> {
    const [areasRes, devicesRes, entityRegRes, statesRes] = await Promise.allSettled([
      this.sendCommand({ type: 'config/area_registry/list' }),
      this.sendCommand({ type: 'config/device_registry/list' }),
      this.sendCommand({ type: 'config/entity_registry/list' }),
      this.sendCommand({ type: 'get_states' }),
    ]);

    if (areasRes.status === 'fulfilled' && Array.isArray(areasRes.value)) {
      this.areas.clear();
      for (const raw of areasRes.value as RawHaArea[]) {
        if (raw && typeof raw.area_id === 'string') {
          this.areas.set(raw.area_id, {
            area_id: raw.area_id,
            name: raw.name || raw.area_id,
            icon: raw.icon ?? null,
            floor_id: raw.floor_id ?? null,
          });
        }
      }
    }

    if (devicesRes.status === 'fulfilled' && Array.isArray(devicesRes.value)) {
      this.devices.clear();
      for (const raw of devicesRes.value as RawHaDevice[]) {
        if (raw && typeof raw.id === 'string') {
          this.devices.set(raw.id, {
            id: raw.id,
            name: raw.name_by_user || raw.name || raw.id,
            name_by_user: raw.name_by_user ?? null,
            area_id: raw.area_id ?? null,
            manufacturer: raw.manufacturer ?? null,
            model: raw.model ?? null,
          });
        }
      }
    }

    if (entityRegRes.status === 'fulfilled' && Array.isArray(entityRegRes.value)) {
      this.entityRegistry.clear();
      for (const raw of entityRegRes.value as RawHaEntityRegistryEntry[]) {
        if (raw && typeof raw.entity_id === 'string') {
          this.entityRegistry.set(raw.entity_id, {
            area_id: raw.area_id ?? null,
            device_id: raw.device_id ?? null,
          });
        }
      }
    }

    if (statesRes.status !== 'fulfilled' || !Array.isArray(statesRes.value)) {
      throw new Error('Nepodařilo se načíst seznam entit z Home Assistantu (get_states).');
    }

    this.entities.clear();
    for (const raw of statesRes.value as RawHaState[]) {
      if (raw && typeof raw.entity_id === 'string') {
        const enriched = this.enrichState(raw);
        this.entities.set(enriched.entity_id, enriched);
      }
    }
  }

  private enrichState(raw: RawHaState): HaEntityState {
    const domain = getEntityDomain(raw.entity_id);
    const reg = this.entityRegistry.get(raw.entity_id);
    const device_id = reg?.device_id ?? null;
    const area_id =
      reg?.area_id ?? (device_id ? this.devices.get(device_id)?.area_id ?? null : null);
    const attributes: HaEntityAttributes = raw.attributes ?? {};

    return {
      entity_id: raw.entity_id,
      domain,
      state: String(raw.state ?? 'unknown'),
      attributes,
      last_changed: raw.last_changed ?? new Date().toISOString(),
      last_updated: raw.last_updated ?? new Date().toISOString(),
      area_id,
      device_id,
      ...(domain === 'light' ? { capabilities: getLightCapabilities(attributes) } : {}),
    };
  }

  private handleHaEvent(event: Record<string, unknown> | undefined): void {
    if (!event) return;
    const eventType = event.event_type;
    const data = event.data as Record<string, unknown> | undefined;

    if (eventType === 'state_changed' && data) {
      const entityId = typeof data.entity_id === 'string' ? data.entity_id : null;
      const newState = data.new_state as RawHaState | null | undefined;
      if (!entityId) return;

      this.status.lastSyncAt = new Date().toISOString();

      if (!newState) {
        if (this.entities.delete(entityId)) {
          this.emit({ type: 'entities_removed', entityIds: [entityId] });
        }
        return;
      }

      const enriched = this.enrichState(newState);
      this.entities.set(enriched.entity_id, enriched);
      this.emit({ type: 'entity_updated', entity: enriched });
      return;
    }

    if (
      eventType === 'area_registry_updated' ||
      eventType === 'device_registry_updated' ||
      eventType === 'entity_registry_updated'
    ) {
      this.scheduleRegistryRefresh();
    }
  }

  private scheduleRegistryRefresh(): void {
    if (this.registryRefreshTimer || this.stopped) return;
    this.registryRefreshTimer = setTimeout(() => {
      this.registryRefreshTimer = null;
      void this.refreshRegistries();
    }, 800);
    this.registryRefreshTimer.unref();
  }

  private async refreshRegistries(): Promise<void> {
    if (!this.status.connected || this.stopped) return;
    try {
      await this.loadRegistriesAndStates();
      this.status.lastSyncAt = new Date().toISOString();
      this.emit({ type: 'registry_updated', snapshot: this.getSnapshot() });
    } catch (err) {
      console.warn(
        '[LiveHaBridge] Registry refresh failed:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  private startHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
    }
    this.pingTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      void this.sendCommand({ type: 'ping' }, 10_000).catch(() => {
        this.ws?.terminate();
      });
    }, PING_INTERVAL_MS);
    this.pingTimer.unref();
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(payload));
  }

  private sendCommand(
    payload: Record<string, unknown>,
    timeoutMs = COMMAND_TIMEOUT_MS,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Home Assistant WebSocket is not open'));
        return;
      }

      const id = this.msgId++;
      const timer = setTimeout(() => {
        this.pendingCommands.delete(id);
        reject(new Error(`Home Assistant command timed out (${String(payload.type)})`));
      }, timeoutMs);
      timer.unref();

      this.pendingCommands.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, ...payload }));
      } catch (err) {
        clearTimeout(timer);
        this.pendingCommands.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}
