import { existsSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import type { WebSocket } from 'ws';
import type {
  BootstrapResponse,
  ClientWsMessage,
  HealthResponse,
  ServerWsMessage,
} from '@home-dashboard/shared';
import { createAuthGuard, verifyWsAuth } from './auth/middleware.js';
import { registerAuthRoutes } from './auth/routes.js';
import { loadConfig, type AppConfig } from './config.js';
import { LiveHaBridge } from './ha/bridge.js';
import { MockHaBridge } from './ha/mock-bridge.js';
import { registerHaRoutes, serviceCallSchema } from './ha/routes.js';
import type { HaBridge } from './ha/types.js';
import { registerKlipperRoutes } from './klipper/routes.js';
import { ConfigStore, dashboardConfigSchema } from './storage/config-store.js';

export interface CreateAppOptions {
  config?: AppConfig;
  bridge?: HaBridge;
  configStore?: ConfigStore;
  logger?: boolean;
}

export interface AppContext {
  app: FastifyInstance;
  bridge: HaBridge;
  configStore: ConfigStore;
  config: AppConfig;
}

function resolveCorsOrigin(config: AppConfig): boolean | string | string[] {
  if (config.corsOrigin === '*') return true;
  if (config.corsOrigin.length > 0) {
    const origins = config.corsOrigin
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    return origins.length === 1 ? origins[0] : origins;
  }
  return config.nodeEnv !== 'production';
}

function sendWs(socket: WebSocket, message: ServerWsMessage): void {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

export async function createApp(options: CreateAppOptions = {}): Promise<AppContext> {
  const config = options.config ?? loadConfig();
  const configStore = options.configStore ?? new ConfigStore(config.dataDir, config.demoMode);
  await configStore.load();

  const bridge =
    options.bridge ??
    (config.demoMode
      ? new MockHaBridge(config.haUrl)
      : new LiveHaBridge(config.haUrl, config.haToken));

  const app = Fastify({
    trustProxy: config.trustProxy,
    logger: options.logger ?? config.nodeEnv !== 'test',
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  });

  await app.register(cors, {
    origin: resolveCorsOrigin(config),
    credentials: true,
  });

  await app.register(cookie);

  await app.register(rateLimit, {
    global: false,
  });

  await app.register(websocket);

  const wsClients = new Set<WebSocket>();

  const buildSnapshotPayload = (): BootstrapResponse => {
    const snapshot = bridge.getSnapshot();
    return {
      status: snapshot.status,
      areas: snapshot.areas,
      devices: snapshot.devices,
      entities: snapshot.entities,
      config: configStore.get(),
    };
  };

  const broadcastWs = (message: ServerWsMessage): void => {
    const encoded = JSON.stringify(message);
    for (const client of wsClients) {
      if (client.readyState === client.OPEN) {
        client.send(encoded);
      }
    }
  };

  const unsubscribeBridge = bridge.subscribe((event) => {
    switch (event.type) {
      case 'entity_updated':
        broadcastWs({ type: 'entity_updated', payload: event.entity });
        break;
      case 'entities_removed':
        broadcastWs({
          type: 'entities_removed',
          payload: { entity_ids: event.entityIds },
        });
        break;
      case 'ha_status':
        broadcastWs({ type: 'ha_status', payload: event.status });
        break;
      case 'registry_updated':
        broadcastWs({
          type: 'snapshot',
          payload: {
            status: event.snapshot.status,
            areas: event.snapshot.areas,
            devices: event.snapshot.devices,
            entities: event.snapshot.entities,
            config: configStore.get(),
          },
        });
        break;
    }
  });

  app.addHook('onClose', async () => {
    unsubscribeBridge();
    for (const client of wsClients) {
      try {
        client.close(1001, 'Server shutting down');
      } catch {
        // ignore
      }
    }
    wsClients.clear();
  });

  // Public healthcheck for Docker / CasaOS
  app.get('/api/v1/health', async (_request, reply) => {
    const response: HealthResponse = {
      status: 'ok',
      haConnected: bridge.getSnapshot().status.connected,
      demoMode: config.demoMode,
    };
    return reply.code(200).send(response);
  });

  // Auth routes
  await registerAuthRoutes(app, config);

  // Authenticated HA & Config REST routes
  const requireAuth = createAuthGuard(config);
  await registerHaRoutes(app, {
    bridge,
    configStore,
    requireAuth,
    broadcastConfigUpdated: (savedConfig) => {
      broadcastWs({ type: 'config_updated', payload: savedConfig });
    },
  });

  // Authenticated Klipper / 3D printer REST routes
  await registerKlipperRoutes(app, {
    bridge,
    configStore,
    config,
    requireAuth,
  });

  // Authenticated real-time WebSocket gateway
  app.get('/ws/v1', { websocket: true }, async (socket, request) => {
    const user = await verifyWsAuth(request, config);
    if (!user) {
      sendWs(socket, {
        type: 'error',
        code: 'UNAUTHORIZED',
        message: 'Vyžadováno přihlášení.',
      });
      socket.close(4401, 'Unauthorized');
      return;
    }

    wsClients.add(socket);

    sendWs(socket, {
      type: 'snapshot',
      payload: buildSnapshotPayload(),
    });

    socket.on('message', async (raw) => {
      let msg: ClientWsMessage;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        msg = JSON.parse(text) as ClientWsMessage;
      } catch {
        sendWs(socket, {
          type: 'error',
          code: 'INVALID_JSON',
          message: 'Neplatný JSON formát WebSocket zprávy.',
        });
        return;
      }

      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
        return;
      }

      if (msg.type === 'ping') {
        sendWs(socket, {
          type: 'pong',
          timestamp: typeof msg.timestamp === 'number' ? msg.timestamp : Date.now(),
        });
        return;
      }

      if (msg.type === 'call_service') {
        const parsed = serviceCallSchema.safeParse(msg.payload);
        if (!parsed.success) {
          sendWs(socket, {
            type: 'error',
            code: 'VALIDATION_ERROR',
            message: 'Neplatné parametry volání služby.',
          });
          return;
        }

        try {
          await bridge.callService(parsed.data);
        } catch (err) {
          sendWs(socket, {
            type: 'error',
            code: 'HA_SERVICE_FAILED',
            message:
              err instanceof Error
                ? err.message
                : 'Volání služby v Home Assistantu selhalo.',
          });
        }
        return;
      }

      if (msg.type === 'save_config') {
        const parsed = dashboardConfigSchema.safeParse(msg.payload);
        if (!parsed.success) {
          sendWs(socket, {
            type: 'error',
            code: 'VALIDATION_ERROR',
            message: 'Neplatná konfigurace dashboardu.',
          });
          return;
        }

        try {
          const saved = await configStore.save(parsed.data);
          broadcastWs({ type: 'config_updated', payload: saved });
        } catch (err) {
          sendWs(socket, {
            type: 'error',
            code: 'CONFIG_SAVE_FAILED',
            message:
              err instanceof Error ? err.message : 'Nepodařilo se uložit konfiguraci dashboardu.',
          });
        }
      }
    });

    const cleanup = () => {
      wsClients.delete(socket);
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });

  // Serve built frontend bundle + SPA fallback if web/dist exists
  if (existsSync(config.webDistDir)) {
    await app.register(fastifyStatic, {
      root: config.webDistDir,
      prefix: '/',
    });

    app.setNotFoundHandler((request, reply) => {
      if (
        request.method === 'GET' &&
        !request.url.startsWith('/api') &&
        !request.url.startsWith('/ws')
      ) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({
        error: 'NOT_FOUND',
        message: 'Požadovaný endpoint nebyl nalezen.',
      });
    });
  }

  return { app, bridge, configStore, config };
}
