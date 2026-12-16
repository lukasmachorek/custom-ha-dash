import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import type {
  BootstrapResponse,
  ConfigUpdateResponse,
  DashboardConfig,
  ServiceCallResponse,
} from '@home-dashboard/shared';
import type { ConfigStore } from '../storage/config-store.js';
import { dashboardConfigSchema } from '../storage/config-store.js';
import { buildDiscoverySummary } from './discovery.js';
import type { HaBridge } from './types.js';

export const serviceCallSchema = z.object({
  domain: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_]+$/, 'Neplatný název domény'),
  service: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_]+$/, 'Neplatný název služby'),
  serviceData: z.record(z.unknown()).optional(),
  target: z
    .object({
      entity_id: z.union([z.string().min(1), z.array(z.string().min(1))]).optional(),
      area_id: z.union([z.string().min(1), z.array(z.string().min(1))]).optional(),
      device_id: z.union([z.string().min(1), z.array(z.string().min(1))]).optional(),
    })
    .optional(),
});

export interface HaRoutesDeps {
  bridge: HaBridge;
  configStore: ConfigStore;
  requireAuth: preHandlerHookHandler;
  broadcastConfigUpdated: (config: DashboardConfig) => void;
}

export async function registerHaRoutes(
  app: FastifyInstance,
  deps: HaRoutesDeps,
): Promise<void> {
  const { bridge, configStore, requireAuth, broadcastConfigUpdated } = deps;

  app.get('/api/v1/ha/bootstrap', { preHandler: [requireAuth] }, async (_request, reply) => {
    const snapshot = bridge.getSnapshot();
    const response: BootstrapResponse = {
      status: snapshot.status,
      areas: snapshot.areas,
      devices: snapshot.devices,
      entities: snapshot.entities,
      config: configStore.get(),
    };
    return reply.code(200).send(response);
  });

  app.get('/api/v1/ha/state', { preHandler: [requireAuth] }, async (_request, reply) => {
    const snapshot = bridge.getSnapshot();
    return reply.code(200).send({
      status: snapshot.status,
      entities: snapshot.entities,
    });
  });

  app.get('/api/v1/ha/discovery', { preHandler: [requireAuth] }, async (_request, reply) => {
    const summary = buildDiscoverySummary(bridge.getSnapshot());
    return reply.code(200).send(summary);
  });

  app.post('/api/v1/ha/service', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = serviceCallSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Neplatné parametry volání Home Assistant služby.',
        details: parsed.error.flatten(),
      });
    }

    try {
      await bridge.callService(parsed.data);
      const response: ServiceCallResponse = {
        ok: true,
        domain: parsed.data.domain,
        service: parsed.data.service,
      };
      return reply.code(200).send(response);
    } catch (err) {
      return reply.code(502).send({
        error: 'HA_SERVICE_FAILED',
        message: err instanceof Error ? err.message : 'Volání služby v Home Assistantu selhalo.',
      });
    }
  });

  app.put('/api/v1/config', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = dashboardConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Neplatná konfigurace dashboardu.',
        details: parsed.error.flatten(),
      });
    }

    const saved = await configStore.save(parsed.data);
    broadcastConfigUpdated(saved);

    const response: ConfigUpdateResponse = {
      ok: true,
      config: saved,
    };
    return reply.code(200).send(response);
  });
}
