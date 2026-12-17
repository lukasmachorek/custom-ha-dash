import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import WebSocket from 'ws';
import type {
  AuthMeResponse,
  BootstrapResponse,
  ConfigUpdateResponse,
  DashboardConfig,
  HaDiscoverySummary,
  HaEntityState,
  HealthResponse,
  KlipperCommandRequest,
  KlipperStatusResponse,
  LoginResponse,
  ServerWsMessage,
} from '@home-dashboard/shared';
import { createApp, type AppContext } from './app.js';
import { hashPassword, signAuthToken, verifyAuthToken, verifyPassword } from './auth/crypto.js';
import { AUTH_COOKIE_NAME } from './auth/middleware.js';
import { loadConfig } from './config.js';
import { ConfigStore } from './storage/config-store.js';

const TEST_PASSWORD = 'super-secret-pin-4242';
const TEST_JWT_SECRET = 'test-jwt-secret-key-that-is-at-least-32-chars-long';

async function createTestServer(overrides?: {
  dataDir?: string;
  loginRateLimitMax?: number;
  authHash?: string;
}): Promise<{
  ctx: AppContext;
  baseUrl: string;
  wsUrl: string;
  dataDir: string;
  cleanup: () => Promise<void>;
}> {
  const dataDir =
    overrides?.dataDir ?? (await fs.mkdtemp(path.join(os.tmpdir(), 'ha-dash-test-')));
  const authHash = overrides?.authHash ?? (await hashPassword(TEST_PASSWORD));

  const config = loadConfig({
    NODE_ENV: 'test',
    DEMO_MODE: 'true',
    JWT_SECRET: TEST_JWT_SECRET,
    AUTH_HASH: authHash,
    DATA_DIR: dataDir,
    COOKIE_SECURE: 'false',
    LOGIN_RATE_LIMIT_MAX: String(overrides?.loginRateLimitMax ?? 5),
    LOGIN_RATE_LIMIT_WINDOW_MS: '60000',
  });

  const ctx = await createApp({ config, logger: false });
  await ctx.bridge.start();
  const address = await ctx.app.listen({ host: '127.0.0.1', port: 0 });
  const parsedUrl = new URL(address);
  const wsUrl = `ws://${parsedUrl.host}/ws/v1`;

  return {
    ctx,
    baseUrl: address,
    wsUrl,
    dataDir,
    cleanup: async () => {
      await ctx.app.close();
      await ctx.bridge.stop();
      if (!overrides?.dataDir) {
        await fs.rm(dataDir, { recursive: true, force: true });
      }
    },
  };
}

describe('Auth crypto helpers', () => {
  it('hashes and verifies passwords with scrypt and rejects wrong passwords', async () => {
    const hash = await hashPassword('my-home-pin-9876');
    assert.ok(hash.startsWith('scrypt$'));

    assert.equal(await verifyPassword('my-home-pin-9876', hash), true);
    assert.equal(await verifyPassword('wrong-pin', hash), false);
    assert.equal(await verifyPassword('', hash), false);
    assert.equal(await verifyPassword('my-home-pin-9876', 'invalid-hash-format'), false);
  });

  it('signs and verifies JWT tokens and rejects wrong secret or tampered tokens', async () => {
    const { token, expiresAt } = await signAuthToken(TEST_JWT_SECRET, '1h');
    assert.ok(token.length > 20);
    assert.ok(Date.parse(expiresAt) > Date.now());

    const payload = await verifyAuthToken(token, TEST_JWT_SECRET);
    assert.ok(payload);
    assert.equal(payload.sub, 'home-owner');
    assert.equal(payload.role, 'owner');

    const wrongSecretPayload = await verifyAuthToken(
      token,
      'different-secret-that-is-definitely-wrong-32chars',
    );
    assert.equal(wrongSecretPayload, null);

    const tamperedPayload = await verifyAuthToken(`${token}tampered`, TEST_JWT_SECRET);
    assert.equal(tamperedPayload, null);
  });
});

describe('Home Dashboard backend integration', () => {
  let server: Awaited<ReturnType<typeof createTestServer>>;
  let sessionCookie = '';
  let bearerToken = '';

  before(async () => {
    server = await createTestServer({ loginRateLimitMax: 20 });
  });

  after(async () => {
    await server.cleanup();
  });

  it('exposes public /api/v1/health and rejects unauthenticated REST requests with 401', async () => {
    const healthRes = await server.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/health',
    });
    assert.equal(healthRes.statusCode, 200);
    const health = healthRes.json<HealthResponse>();
    assert.equal(health.status, 'ok');
    assert.equal(health.demoMode, true);
    assert.equal(health.haConnected, true);

    const protectedEndpoints: Array<{ method: 'GET' | 'POST' | 'PUT'; url: string; payload?: unknown }> = [
      { method: 'GET', url: '/api/v1/ha/bootstrap' },
      { method: 'GET', url: '/api/v1/ha/state' },
      { method: 'GET', url: '/api/v1/ha/discovery' },
      {
        method: 'POST',
        url: '/api/v1/ha/service',
        payload: { domain: 'light', service: 'toggle', target: { entity_id: 'light.obyvak_strop' } },
      },
      {
        method: 'PUT',
        url: '/api/v1/config',
        payload: { version: 1, themeMode: 'night', pins: [] },
      },
    ];

    for (const ep of protectedEndpoints) {
      const res = await server.ctx.app.inject({
        method: ep.method,
        url: ep.url,
        payload: ep.payload,
      });
      assert.equal(res.statusCode, 401, `Expected 401 for ${ep.method} ${ep.url}`);
    }
  });

  it('rejects unauthenticated /ws/v1 connections with error and close code 4401', async () => {
    const result = await new Promise<{ message: ServerWsMessage | null; closeCode: number }>(
      (resolve, reject) => {
        const ws = new WebSocket(server.wsUrl);
        let firstMsg: ServerWsMessage | null = null;
        const timeout = setTimeout(() => {
          ws.terminate();
          reject(new Error('Timed out waiting for unauthorized WS close'));
        }, 5_000);

        ws.on('message', (data) => {
          firstMsg = JSON.parse(data.toString('utf8')) as ServerWsMessage;
        });

        ws.on('close', (code) => {
          clearTimeout(timeout);
          resolve({ message: firstMsg, closeCode: code });
        });

        ws.on('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      },
    );

    assert.equal(result.closeCode, 4401);
    assert.ok(result.message);
    assert.equal(result.message.type, 'error');
    if (result.message.type === 'error') {
      assert.equal(result.message.code, 'UNAUTHORIZED');
    }
  });

  it('authenticates via login with HttpOnly cookie and optional Bearer token, and serves WS snapshot', async () => {
    const loginRes = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { password: TEST_PASSWORD, returnToken: true },
    });
    assert.equal(loginRes.statusCode, 200);
    const body = loginRes.json<LoginResponse>();
    assert.equal(body.authenticated, true);
    assert.ok(body.token && body.token.length > 20);
    assert.ok(Date.parse(body.expiresAt) > Date.now());
    bearerToken = body.token;

    const setCookieHeader = loginRes.headers['set-cookie'];
    const cookieStr = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
    assert.ok(cookieStr && cookieStr.includes(`${AUTH_COOKIE_NAME}=`));
    assert.ok(cookieStr.toLowerCase().includes('httponly'));
    sessionCookie = cookieStr.split(';')[0];

    // Check /api/v1/auth/me using cookie
    const meCookieRes = await server.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: sessionCookie },
    });
    assert.equal(meCookieRes.statusCode, 200);
    assert.equal(meCookieRes.json<AuthMeResponse>().authenticated, true);

    // Check /api/v1/ha/bootstrap & /api/v1/ha/discovery using Bearer token
    const bootRes = await server.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/ha/bootstrap',
      headers: { authorization: `Bearer ${bearerToken}` },
    });
    assert.equal(bootRes.statusCode, 200);
    const bootstrap = bootRes.json<BootstrapResponse>();
    assert.equal(bootstrap.areas.length, 6);
    assert.ok(bootstrap.entities.length >= 25);
    assert.ok(bootstrap.config.pins.length >= 14);

    const discRes = await server.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/ha/discovery',
      headers: { authorization: `Bearer ${bearerToken}` },
    });
    assert.equal(discRes.statusCode, 200);
    const discovery = discRes.json<HaDiscoverySummary>();
    assert.equal(discovery.totalAreas, 6);
    assert.equal(discovery.totalEntities, bootstrap.entities.length);
    assert.ok(discovery.domainCounts.light >= 10);

    // Authenticated WebSocket receives snapshot and answers ping with pong
    const wsResult = await new Promise<{ snapshot: ServerWsMessage; pong: ServerWsMessage }>(
      (resolve, reject) => {
        const ws = new WebSocket(`${server.wsUrl}?token=${encodeURIComponent(bearerToken)}`);
        let snapshotMsg: ServerWsMessage | null = null;
        const timeout = setTimeout(() => {
          ws.terminate();
          reject(new Error('Timed out waiting for authenticated WS messages'));
        }, 5_000);

        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString('utf8')) as ServerWsMessage;
          if (msg.type === 'snapshot') {
            snapshotMsg = msg;
            ws.send(JSON.stringify({ type: 'ping', timestamp: 123456 }));
          } else if (msg.type === 'pong' && snapshotMsg) {
            clearTimeout(timeout);
            ws.close();
            resolve({ snapshot: snapshotMsg, pong: msg });
          }
        });

        ws.on('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      },
    );

    assert.equal(wsResult.snapshot.type, 'snapshot');
    assert.equal(wsResult.pong.type, 'pong');
    if (wsResult.pong.type === 'pong') {
      assert.equal(wsResult.pong.timestamp, 123456);
    }
  });

  it('validates POST /api/v1/ha/service and applies light toggle and color updates', async () => {
    // Invalid body -> 400
    const badRes = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/ha/service',
      headers: { authorization: `Bearer ${bearerToken}` },
      payload: { domain: 'INVALID DOMAIN!', service: '' },
    });
    assert.equal(badRes.statusCode, 400);

    // Toggle light.loznice_strop (starts off in demo mode -> becomes on)
    const toggleRes = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/ha/service',
      headers: { authorization: `Bearer ${bearerToken}` },
      payload: {
        domain: 'light',
        service: 'toggle',
        target: { entity_id: 'light.loznice_strop' },
      },
    });
    assert.equal(toggleRes.statusCode, 200);

    // Update RGB color + brightness on light.batcave_led_pasek
    const colorRes = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/ha/service',
      headers: { authorization: `Bearer ${bearerToken}` },
      payload: {
        domain: 'light',
        service: 'turn_on',
        target: { entity_id: 'light.batcave_led_pasek' },
        serviceData: {
          brightness: 180,
          rgb_color: [12, 234, 190],
        },
      },
    });
    assert.equal(colorRes.statusCode, 200);

    // Verify states updated
    const stateRes = await server.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/ha/state',
      headers: { cookie: sessionCookie },
    });
    assert.equal(stateRes.statusCode, 200);
    const { entities } = stateRes.json<{ entities: HaEntityState[] }>();

    const lozniceStrop = entities.find((e) => e.entity_id === 'light.loznice_strop');
    assert.ok(lozniceStrop);
    assert.equal(lozniceStrop.state, 'on');

    const batcaveLed = entities.find((e) => e.entity_id === 'light.batcave_led_pasek');
    assert.ok(batcaveLed);
    assert.equal(batcaveLed.state, 'on');
    assert.equal(batcaveLed.attributes.brightness, 180);
    assert.deepEqual(batcaveLed.attributes.rgb_color, [12, 234, 190]);
  });

  it('enforces login rate limiting and returns 429 after max failed attempts', async () => {
    const rateLimited = await createTestServer({ loginRateLimitMax: 3 });
    try {
      for (let i = 0; i < 3; i++) {
        const res = await rateLimited.ctx.app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          remoteAddress: '203.0.113.10',
          payload: { password: 'wrong-password' },
        });
        assert.equal(res.statusCode, 401);
      }

      const blockedRes = await rateLimited.ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: '203.0.113.10',
        payload: { password: 'wrong-password' },
      });
      assert.equal(blockedRes.statusCode, 429);
    } finally {
      await rateLimited.cleanup();
    }
  });

  it('atomically saves PUT /api/v1/config to disk and persists across reloads', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ha-dash-config-'));
    const isolated = await createTestServer({ dataDir: tempDir });
    try {
      const loginRes = await isolated.ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { password: TEST_PASSWORD, returnToken: true },
      });
      const { token } = loginRes.json<LoginResponse>();
      assert.ok(token);

      // Invalid config rejected with 400
      const invalidRes = await isolated.ctx.app.inject({
        method: 'PUT',
        url: '/api/v1/config',
        headers: { authorization: `Bearer ${token}` },
        payload: {
          version: 1,
          themeMode: 'night',
          pins: [{ id: 'bad', entityId: 'not-valid', xPercent: 150, yPercent: -10 }],
        },
      });
      assert.equal(invalidRes.statusCode, 400);

      // Valid config saved atomically
      const nextConfig: DashboardConfig = {
        version: 1,
        themeMode: 'night',
        showRoomLabels: false,
        showPowerBadges: true,
        favoriteScenes: ['scene.gaming_batcave'],
        hiddenAreas: ['chodba'],
        pins: [
          {
            id: 'pin-custom-1',
            entityId: 'light.obyvak_strop',
            xPercent: 31.5,
            yPercent: 48.2,
            label: 'Obývák hlavní',
            icon: 'ceiling',
            glowRadius: 24,
            glowIntensity: 1.2,
          },
        ],
        updatedAt: new Date().toISOString(),
      };

      const putRes = await isolated.ctx.app.inject({
        method: 'PUT',
        url: '/api/v1/config',
        headers: { authorization: `Bearer ${token}` },
        payload: nextConfig,
      });
      assert.equal(putRes.statusCode, 200);
      const putBody = putRes.json<ConfigUpdateResponse>();
      assert.equal(putBody.ok, true);
      assert.equal(putBody.config.themeMode, 'night');
      assert.equal(putBody.config.pins.length, 1);

      // Verify no leftover temp files exist in dataDir
      const entries = await fs.readdir(tempDir);
      assert.deepEqual(entries, ['floorplan.json']);

      // Reload from disk using a fresh ConfigStore instance
      const reloadedStore = new ConfigStore(tempDir, false);
      const loaded = await reloadedStore.load();
      assert.equal(loaded.themeMode, 'night');
      assert.equal(loaded.showRoomLabels, false);
      assert.deepEqual(loaded.favoriteScenes, ['scene.gaming_batcave']);
      assert.deepEqual(loaded.hiddenAreas, ['chodba']);
      assert.equal(loaded.pins.length, 1);
      assert.equal(loaded.pins[0].entityId, 'light.obyvak_strop');
      assert.equal(loaded.pins[0].xPercent, 31.5);
      assert.equal(loaded.pins[0].yPercent, 48.2);
    } finally {
      await isolated.cleanup();
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('PUT /api/v1/config stores and ConfigStore reloads pinSizeScale, labelSizeScale, klipperUrl and pin pinScale, backlightEntityId, lightRole', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ha-dash-config-ext-'));
    const isolated = await createTestServer({ dataDir: tempDir });
    try {
      const loginRes = await isolated.ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { password: TEST_PASSWORD, returnToken: true },
      });
      const { token } = loginRes.json<LoginResponse>();

      const advancedConfig: DashboardConfig = {
        version: 1,
        themeMode: 'day',
        showRoomLabels: true,
        showPowerBadges: true,
        pinSizeScale: 1.4,
        labelSizeScale: 1.2,
        klipperUrl: 'http://192.168.1.50:7125',
        favoriteScenes: [],
        hiddenAreas: [],
        pins: [
          {
            id: 'pin-advanced-test',
            entityId: 'light.obyvak_strop',
            xPercent: 40,
            yPercent: 40,
            label: 'Test Pin',
            icon: 'ceiling',
            pinScale: 1.5,
            backlightEntityId: 'light.obyvak_ambilight',
            lightRole: 'tv',
          },
        ],
        updatedAt: new Date().toISOString(),
      };

      const putRes = await isolated.ctx.app.inject({
        method: 'PUT',
        url: '/api/v1/config',
        headers: { authorization: `Bearer ${token}` },
        payload: advancedConfig,
      });
      assert.equal(putRes.statusCode, 200);

      const reloadedStore = new ConfigStore(tempDir, false);
      const loaded = await reloadedStore.load();
      assert.equal(loaded.pinSizeScale, 1.4);
      assert.equal(loaded.labelSizeScale, 1.2);
      assert.equal(loaded.klipperUrl, 'http://192.168.1.50:7125');
      assert.equal(loaded.pins.length, 1);
      assert.equal(loaded.pins[0].pinScale, 1.5);
      assert.equal(loaded.pins[0].backlightEntityId, 'light.obyvak_ambilight');
      assert.equal(loaded.pins[0].lightRole, 'tv');
    } finally {
      await isolated.cleanup();
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces authentication on Klipper status and command endpoints and processes set_temp, start_print, pause, resume', async () => {
    // Unauthenticated -> 401
    const unauthStatus = await server.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/klipper/status',
    });
    assert.equal(unauthStatus.statusCode, 401);

    const unauthCmd = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/klipper/command',
      payload: { action: 'pause' },
    });
    assert.equal(unauthCmd.statusCode, 401);

    // Authenticated GET status
    const statusRes = await server.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/klipper/status',
      headers: { authorization: `Bearer ${bearerToken}` },
    });
    assert.equal(statusRes.statusCode, 200);
    const klipperStatus = statusRes.json<KlipperStatusResponse>();
    assert.ok(klipperStatus);

    // Command: set_temp
    const setTempRes = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/klipper/command',
      headers: { authorization: `Bearer ${bearerToken}` },
      payload: { action: 'set_temp', extruderTarget: 215, bedTarget: 60 } as KlipperCommandRequest,
    });
    assert.equal(setTempRes.statusCode, 200);
    const setTempBody = setTempRes.json<KlipperStatusResponse>();
    assert.equal(setTempBody.extruderTarget, 215);
    assert.equal(setTempBody.bedTarget, 60);

    // Command: start_print
    const startRes = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/klipper/command',
      headers: { authorization: `Bearer ${bearerToken}` },
      payload: { action: 'start_print', filename: 'batcave_cable_mount_v3.gcode' } as KlipperCommandRequest,
    });
    assert.equal(startRes.statusCode, 200);
    const startBody = startRes.json<KlipperStatusResponse>();
    assert.equal(startBody.state, 'printing');
    assert.equal(startBody.filename, 'batcave_cable_mount_v3.gcode');

    // Command: pause
    const pauseRes = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/klipper/command',
      headers: { authorization: `Bearer ${bearerToken}` },
      payload: { action: 'pause' } as KlipperCommandRequest,
    });
    assert.equal(pauseRes.statusCode, 200);
    assert.equal(pauseRes.json<KlipperStatusResponse>().state, 'paused');

    // Command: resume
    const resumeRes = await server.ctx.app.inject({
      method: 'POST',
      url: '/api/v1/klipper/command',
      headers: { authorization: `Bearer ${bearerToken}` },
      payload: { action: 'resume' } as KlipperCommandRequest,
    });
    assert.equal(resumeRes.statusCode, 200);
    assert.equal(resumeRes.json<KlipperStatusResponse>().state, 'printing');
  });
});
