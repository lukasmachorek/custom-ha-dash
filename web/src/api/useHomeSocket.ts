import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BootstrapResponse,
  ClientWsMessage,
  DashboardConfig,
  HaEntityState,
  HaStatusPayload,
  ServerWsMessage,
} from '@home-dashboard/shared';

export interface UseHomeSocketOptions {
  enabled: boolean;
  onSnapshot?: (payload: BootstrapResponse) => void;
  onEntityUpdated?: (entity: HaEntityState) => void;
  onEntitiesRemoved?: (entityIds: string[]) => void;
  onHaStatus?: (status: HaStatusPayload) => void;
  onConfigUpdated?: (config: DashboardConfig) => void;
  onUnauthorized?: () => void;
}

const INITIAL_RECONNECT_MS = 1_000;
const MAX_RECONNECT_MS = 15_000;
const PING_INTERVAL_MS = 25_000;

export function useHomeSocket(options: UseHomeSocketOptions): {
  wsConnected: boolean;
  sendWsMessage: (msg: ClientWsMessage) => boolean;
} {
  const [wsConnected, setWsConnected] = useState(false);

  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const activeSocketRef = useRef<WebSocket | null>(null);

  const sendWsMessage = useCallback((msg: ClientWsMessage): boolean => {
    const ws = activeSocketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (!options.enabled) {
      setWsConnected(false);
      return;
    }

    let disposed = false;
    let unauthorized = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer !== null) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (disposed || unauthorized) return;
      const delay = Math.min(MAX_RECONNECT_MS, INITIAL_RECONNECT_MS * Math.pow(2, attempt));
      attempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (disposed || unauthorized) return;
      clearTimers();

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/v1`;

      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        setWsConnected(false);
        scheduleReconnect();
        return;
      }

      socket = ws;
      activeSocketRef.current = ws;

      ws.addEventListener('open', () => {
        if (disposed || socket !== ws) return;
        attempt = 0;
        setWsConnected(true);

        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            const ping: ClientWsMessage = { type: 'ping', timestamp: Date.now() };
            ws.send(JSON.stringify(ping));
          }
        }, PING_INTERVAL_MS);
      });

      ws.addEventListener('message', (event) => {
        if (disposed || socket !== ws || typeof event.data !== 'string') return;
        let message: ServerWsMessage;
        try {
          message = JSON.parse(event.data) as ServerWsMessage;
        } catch {
          return;
        }

        const cbs = callbacksRef.current;
        switch (message.type) {
          case 'snapshot':
            cbs.onSnapshot?.(message.payload);
            break;
          case 'entity_updated':
            cbs.onEntityUpdated?.(message.payload);
            break;
          case 'entities_removed':
            cbs.onEntitiesRemoved?.(message.payload.entity_ids);
            break;
          case 'ha_status':
            cbs.onHaStatus?.(message.payload);
            break;
          case 'config_updated':
            cbs.onConfigUpdated?.(message.payload);
            break;
          case 'error':
            if (message.code === 'UNAUTHORIZED') {
              unauthorized = true;
              cbs.onUnauthorized?.();
            }
            break;
          case 'pong':
            break;
        }
      });

      ws.addEventListener('close', (event) => {
        if (socket === ws) {
          socket = null;
        }
        if (activeSocketRef.current === ws) {
          activeSocketRef.current = null;
        }
        clearTimers();
        if (!disposed) {
          setWsConnected(false);
        }

        if (event.code === 4401) {
          unauthorized = true;
          callbacksRef.current.onUnauthorized?.();
          return;
        }

        if (!disposed && !unauthorized) {
          scheduleReconnect();
        }
      });

      ws.addEventListener('error', () => {
        // Close event follows and triggers reconnect backoff cleanly
      });
    };

    connect();

    return () => {
      disposed = true;
      clearTimers();
      if (socket) {
        try {
          socket.close(1000, 'Client disconnect');
        } catch {
          // Ignore close errors
        }
        socket = null;
      }
      activeSocketRef.current = null;
      setWsConnected(false);
    };
  }, [options.enabled]);

  return { wsConnected, sendWsMessage };
}
