import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import type {
  HaEntityState,
  KlipperCommandRequest,
  KlipperGcodeFile,
  KlipperStatusResponse,
} from '@home-dashboard/shared';
import type { AppConfig } from '../config.js';
import type { HaBridge } from '../ha/types.js';
import type { ConfigStore } from '../storage/config-store.js';

export interface KlipperRoutesDeps {
  bridge: HaBridge;
  configStore: ConfigStore;
  config: AppConfig;
  requireAuth: preHandlerHookHandler;
}

const klipperCommandSchema = z.object({
  action: z.enum(['set_temp', 'start_print', 'pause', 'resume', 'cancel', 'toggle_power']),
  extruderTarget: z.number().min(0).max(320).optional(),
  bedTarget: z.number().min(0).max(130).optional(),
  filename: z.string().min(1).max(260).optional(),
});

const STATE_LABELS: Record<KlipperStatusResponse['state'], string> = {
  printing: 'Tiskne',
  paused: 'Pozastaveno',
  complete: 'Dokončeno',
  standby: 'Připravena',
  error: 'Chyba',
  offline: 'Offline',
};

const DEMO_GCODE_FILES: KlipperGcodeFile[] = [
  {
    filename: 'batcave_cable_mount_v3.gcode',
    size: 4_821_340,
    modified: Math.floor(Date.now() / 1000) - 3600,
    estimatedTimeSec: 5400,
  },
  {
    filename: 'vesa_ram_spacer.gcode',
    size: 2_190_120,
    modified: Math.floor(Date.now() / 1000) - 86400,
    estimatedTimeSec: 2700,
  },
  {
    filename: 'gridfinity_box_2x3.gcode',
    size: 6_450_880,
    modified: Math.floor(Date.now() / 1000) - 172800,
    estimatedTimeSec: 7800,
  },
  {
    filename: 'spool_holder_bearings.gcode',
    size: 3_310_400,
    modified: Math.floor(Date.now() / 1000) - 259200,
    estimatedTimeSec: 4200,
  },
];

interface MoonrakerQueryResponse {
  result?: {
    status?: {
      print_stats?: {
        state?: string;
        filename?: string;
        print_duration?: number;
        total_duration?: number;
      };
      virtual_sdcard?: {
        progress?: number;
      };
      display_status?: {
        progress?: number;
      };
      extruder?: {
        temperature?: number;
        target?: number;
      };
      heater_bed?: {
        temperature?: number;
        target?: number;
      };
    };
  };
}

interface MoonrakerFilesResponse {
  result?: Array<{
    path?: string;
    filename?: string;
    size?: number;
    modified?: number;
  }>;
}

interface SimulatedKlipperState {
  initialized: boolean;
  state: KlipperStatusResponse['state'];
  filename: string | null;
  progressPct: number;
  printDurationSec: number;
  extruderTemp: number;
  extruderTarget: number;
  bedTemp: number;
  bedTarget: number;
  lastTickAt: number;
}

function normalizeKlipperUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const url = new URL(withProto);
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function getMoonrakerCandidateUrls(baseUrl: string): string[] {
  try {
    const url = new URL(baseUrl);
    const cleanedBase = baseUrl.replace(/\/+$/, '');
    const candidates = [cleanedBase];
    if (!url.port) {
      candidates.push(`${url.protocol}//${url.hostname}:7125`);
    }
    return candidates;
  } catch {
    return [baseUrl];
  }
}

function mapKlipperState(raw: string | undefined): KlipperStatusResponse['state'] {
  const val = (raw ?? '').trim().toLowerCase();
  switch (val) {
    case 'printing':
      return 'printing';
    case 'paused':
      return 'paused';
    case 'complete':
      return 'complete';
    case 'error':
      return 'error';
    case 'offline':
    case 'unavailable':
    case 'unknown':
      return 'offline';
    case 'standby':
    case 'ready':
    case 'cancelled':
    case 'idle':
    default:
      return 'standby';
  }
}

function findPrinterPowerSwitch(entities: HaEntityState[]): HaEntityState | undefined {
  return (
    entities.find((e) => e.entity_id === 'switch.tiskarna_3d') ??
    entities.find(
      (e) =>
        e.domain === 'switch' &&
        (e.entity_id.toLowerCase().includes('tiskarna') ||
          e.entity_id.toLowerCase().includes('printer') ||
          (e.attributes.friendly_name ?? '').toLowerCase().includes('tiskárna') ||
          (e.attributes.friendly_name ?? '').toLowerCase().includes('printer')),
    )
  );
}

function parseNumericState(entity: HaEntityState | undefined): number | null {
  if (!entity) return null;
  const parsed = Number.parseFloat(entity.state);
  return Number.isFinite(parsed) ? parsed : null;
}

function findSensorByPatterns(
  entities: HaEntityState[],
  exactId: string,
  patterns: string[],
): HaEntityState | undefined {
  const exact = entities.find((e) => e.entity_id === exactId);
  if (exact) return exact;
  return entities.find((e) => {
    if (e.domain !== 'sensor') return false;
    const id = e.entity_id.toLowerCase();
    return (
      (id.includes('klipper') || id.includes('printer') || id.includes('tiskarna')) &&
      patterns.every((p) => id.includes(p))
    );
  });
}

export async function registerKlipperRoutes(
  app: FastifyInstance,
  deps: KlipperRoutesDeps,
): Promise<void> {
  const { bridge, configStore, config, requireAuth } = deps;

  const simState: SimulatedKlipperState = {
    initialized: false,
    state: 'standby',
    filename: null,
    progressPct: 0,
    printDurationSec: 0,
    extruderTemp: 23.4,
    extruderTarget: 0,
    bedTemp: 22.8,
    bedTarget: 0,
    lastTickAt: Date.now(),
  };

  const resolveConfiguredUrl = (): string | null => {
    return normalizeKlipperUrl(configStore.get().klipperUrl || config.klipperUrl);
  };

  const ensureSimInitialized = (entities: HaEntityState[]): boolean => {
    const stateSensor = findSensorByPatterns(entities, 'sensor.klipper_current_print_state', [
      'print',
      'state',
    ]);
    const progressSensor = findSensorByPatterns(entities, 'sensor.klipper_print_progress', [
      'progress',
    ]);
    const extTempSensor = findSensorByPatterns(entities, 'sensor.klipper_extruder_temperature', [
      'extruder',
      'temp',
    ]);
    const extTargetSensor = findSensorByPatterns(entities, 'sensor.klipper_extruder_target', [
      'extruder',
      'target',
    ]);
    const bedTempSensor = findSensorByPatterns(entities, 'sensor.klipper_bed_temperature', [
      'bed',
      'temp',
    ]);
    const bedTargetSensor = findSensorByPatterns(entities, 'sensor.klipper_bed_target', [
      'bed',
      'target',
    ]);
    const fileSensor = findSensorByPatterns(entities, 'sensor.klipper_filename', ['filename']);

    const hasHaSensors = Boolean(
      stateSensor || progressSensor || extTempSensor || bedTempSensor || fileSensor,
    );

    if (!simState.initialized) {
      simState.initialized = true;
      simState.lastTickAt = Date.now();
      if (hasHaSensors) {
        simState.state = mapKlipperState(stateSensor?.state);
        simState.progressPct = Math.max(0, Math.min(100, parseNumericState(progressSensor) ?? 0));
        simState.extruderTemp = parseNumericState(extTempSensor) ?? 23.4;
        simState.extruderTarget = parseNumericState(extTargetSensor) ?? 0;
        simState.bedTemp = parseNumericState(bedTempSensor) ?? 22.8;
        simState.bedTarget = parseNumericState(bedTargetSensor) ?? 0;
        const rawFile = fileSensor?.state?.trim();
        simState.filename =
          rawFile && rawFile !== 'unknown' && rawFile !== 'unavailable' ? rawFile : null;
        simState.printDurationSec =
          simState.state === 'printing' || simState.state === 'paused'
            ? Math.round((simState.progressPct / 100) * 5400)
            : 0;
      }
    }

    return hasHaSensors;
  };

  const advanceSimulation = (): void => {
    const now = Date.now();
    const dt = Math.max(0, Math.min(30, (now - simState.lastTickAt) / 1000));
    simState.lastTickAt = now;
    if (dt <= 0) return;

    if (simState.state === 'printing') {
      simState.printDurationSec += Math.round(dt);
      simState.progressPct = Math.min(100, Math.round((simState.progressPct + dt * 0.015) * 10) / 10);
      if (simState.progressPct >= 100) {
        simState.state = 'complete';
        simState.extruderTarget = 0;
        simState.bedTarget = 0;
      }
    }

    const ambient = 23.2;
    const desiredExt = simState.extruderTarget > 0 ? simState.extruderTarget : ambient;
    const desiredBed = simState.bedTarget > 0 ? simState.bedTarget : ambient;
    const factor = Math.min(1, dt * 0.2);
    simState.extruderTemp = Math.round((simState.extruderTemp + (desiredExt - simState.extruderTemp) * factor) * 10) / 10;
    simState.bedTemp = Math.round((simState.bedTemp + (desiredBed - simState.bedTemp) * factor) * 10) / 10;
  };

  const queryMoonrakerStatus = async (
    configuredUrl: string,
    powerOn: boolean,
    powerEntityId: string | null,
  ): Promise<KlipperStatusResponse | null> => {
    const candidates = getMoonrakerCandidateUrls(configuredUrl);
    for (const baseUrl of candidates) {
      try {
        if (config.nodeEnv === 'test') {
          try {
            const u = new URL(baseUrl);
            if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1' && u.hostname !== '::1') {
              continue;
            }
          } catch {}
        }

        const [queryRes, filesResult] = await Promise.all([
          fetch(
            `${baseUrl}/printer/objects/query?print_stats&virtual_sdcard&extruder&heater_bed&display_status`,
            { signal: AbortSignal.timeout(2500) },
          ),
          fetch(`${baseUrl}/server/files/list?root=gcodes`, {
            signal: AbortSignal.timeout(2500),
          }).catch(() => null),
        ]);

        if (!queryRes.ok) {
          continue;
        }

        const queryJson = (await queryRes.json()) as MoonrakerQueryResponse;
        const statusObj = queryJson.result?.status;
        if (!statusObj) {
          continue;
        }

        const printStats = statusObj.print_stats;
        const virtualSd = statusObj.virtual_sdcard;
        const displayStatus = statusObj.display_status;
        const extruder = statusObj.extruder;
        const bed = statusObj.heater_bed;

        const state = mapKlipperState(printStats?.state);
        const rawProgress = virtualSd?.progress ?? displayStatus?.progress ?? 0;
        const progressFraction = Math.max(0, Math.min(1, Number.isFinite(rawProgress) ? rawProgress : 0));
        const progressPct = Math.round(progressFraction * 1000) / 10;
        const printDurationSec = Math.max(0, Math.round(printStats?.print_duration ?? 0));

        let remainingTimeSec: number | null = null;
        if ((state === 'printing' || state === 'paused') && progressFraction > 0.005 && printDurationSec > 0) {
          const totalEstimated = printDurationSec / progressFraction;
          remainingTimeSec = Math.max(0, Math.round(totalEstimated - printDurationSec));
        }

        const etaIso =
          remainingTimeSec !== null ? new Date(Date.now() + remainingTimeSec * 1000).toISOString() : null;

        let availableFiles: KlipperGcodeFile[] = [];
        if (filesResult && filesResult.ok) {
          try {
            const filesJson = (await filesResult.json()) as MoonrakerFilesResponse;
            availableFiles = (filesJson.result ?? [])
              .map((item) => ({
                filename: item.path ?? item.filename ?? '',
                size: item.size,
                modified: item.modified,
              }))
              .filter((item) => item.filename.length > 0)
              .sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0))
              .slice(0, 50);
          } catch {
            availableFiles = [];
          }
        }

        return {
          connected: true,
          source: 'moonraker',
          klipperUrl: configuredUrl,
          powerOn,
          powerEntityId,
          state,
          stateLabel: STATE_LABELS[state],
          filename: printStats?.filename?.trim() || null,
          progressPct,
          printDurationSec,
          remainingTimeSec,
          etaIso,
          extruderTemp: Math.round((extruder?.temperature ?? 0) * 10) / 10,
          extruderTarget: Math.round((extruder?.target ?? 0) * 10) / 10,
          bedTemp: Math.round((bed?.temperature ?? 0) * 10) / 10,
          bedTarget: Math.round((bed?.target ?? 0) * 10) / 10,
          webcamUrl: '/api/v1/klipper/webcam',
          availableFiles,
        };
      } catch {
        // try next candidate
      }
    }
    return null;
  };

  const buildFallbackStatus = (configuredUrl: string | null): KlipperStatusResponse => {
    const snapshot = bridge.getSnapshot();
    const powerSwitch = findPrinterPowerSwitch(snapshot.entities);
    const powerEntityId = powerSwitch?.entity_id ?? null;
    const powerOn = powerSwitch ? powerSwitch.state === 'on' : true;
    const hasHaSensors = ensureSimInitialized(snapshot.entities);
    const source: 'ha' | 'demo' = snapshot.status.demoMode ? 'demo' : 'ha';

    if (!powerOn) {
      return {
        connected: false,
        source,
        klipperUrl: configuredUrl,
        powerOn: false,
        powerEntityId,
        state: 'offline',
        stateLabel: 'Vypnuto',
        filename: null,
        progressPct: 0,
        printDurationSec: 0,
        remainingTimeSec: null,
        etaIso: null,
        extruderTemp: 23.2,
        extruderTarget: 0,
        bedTemp: 22.8,
        bedTarget: 0,
        webcamUrl: null,
        availableFiles: snapshot.status.demoMode ? DEMO_GCODE_FILES : [],
      };
    }

    if (simState.state === 'offline') {
      simState.state = 'standby';
    }
    advanceSimulation();

    const progressFraction = simState.progressPct / 100;
    let remainingTimeSec: number | null = null;
    if ((simState.state === 'printing' || simState.state === 'paused') && progressFraction > 0.005) {
      if (simState.printDurationSec > 0) {
        const totalEstimated = simState.printDurationSec / progressFraction;
        remainingTimeSec = Math.max(0, Math.round(totalEstimated - simState.printDurationSec));
      } else {
        const matchedFile = DEMO_GCODE_FILES.find((f) => f.filename === simState.filename);
        const est = matchedFile?.estimatedTimeSec ?? 3600;
        remainingTimeSec = Math.max(0, Math.round(est * (1 - progressFraction)));
      }
    }

    const etaIso =
      remainingTimeSec !== null ? new Date(Date.now() + remainingTimeSec * 1000).toISOString() : null;

    return {
      connected: snapshot.status.demoMode || hasHaSensors,
      source,
      klipperUrl: configuredUrl,
      powerOn: true,
      powerEntityId,
      state: simState.state,
      stateLabel: STATE_LABELS[simState.state],
      filename: simState.filename,
      progressPct: simState.progressPct,
      printDurationSec: simState.printDurationSec,
      remainingTimeSec,
      etaIso,
      extruderTemp: simState.extruderTemp,
      extruderTarget: simState.extruderTarget,
      bedTemp: simState.bedTemp,
      bedTarget: simState.bedTarget,
      webcamUrl: null,
      availableFiles: snapshot.status.demoMode ? DEMO_GCODE_FILES : [],
    };
  };

  const getKlipperStatus = async (): Promise<KlipperStatusResponse> => {
    const snapshot = bridge.getSnapshot();
    const powerSwitch = findPrinterPowerSwitch(snapshot.entities);
    const powerEntityId = powerSwitch?.entity_id ?? null;
    const powerOn = powerSwitch ? powerSwitch.state === 'on' : true;
    const configuredUrl = resolveConfiguredUrl();

    if (configuredUrl && powerOn) {
      const moonrakerStatus = await queryMoonrakerStatus(configuredUrl, powerOn, powerEntityId);
      if (moonrakerStatus) {
        return moonrakerStatus;
      }
    }

    return buildFallbackStatus(configuredUrl);
  };

  const sendMoonrakerCommand = async (
    configuredUrl: string,
    cmd: KlipperCommandRequest,
  ): Promise<boolean> => {
    const candidates = getMoonrakerCandidateUrls(configuredUrl);
    for (const baseUrl of candidates) {
      try {
        if (config.nodeEnv === 'test') {
          try {
            const u = new URL(baseUrl);
            if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1' && u.hostname !== '::1') {
              continue;
            }
          } catch {}
        }

        const timeout = AbortSignal.timeout(3000);
        if (cmd.action === 'set_temp') {
          const scripts: string[] = [];
          if (typeof cmd.extruderTarget === 'number') {
            scripts.push(`M104 S${Math.round(cmd.extruderTarget)}`);
          }
          if (typeof cmd.bedTarget === 'number') {
            scripts.push(`M140 S${Math.round(cmd.bedTarget)}`);
          }
          if (scripts.length === 0) return true;
          const res = await fetch(`${baseUrl}/printer/gcode/script`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ script: scripts.join('\n') }),
            signal: timeout,
          });
          if (res.ok) return true;
          continue;
        }

        if (cmd.action === 'start_print') {
          const filename = cmd.filename?.trim();
          if (!filename) return false;
          const res = await fetch(
            `${baseUrl}/printer/print/start?filename=${encodeURIComponent(filename)}`,
            {
              method: 'POST',
              signal: timeout,
            },
          );
          if (res.ok) return true;
          continue;
        }

        if (cmd.action === 'pause' || cmd.action === 'resume' || cmd.action === 'cancel') {
          const res = await fetch(`${baseUrl}/printer/print/${cmd.action}`, {
            method: 'POST',
            signal: timeout,
          });
          if (res.ok) return true;
          continue;
        }
      } catch {
        // try next candidate
      }
    }
    return false;
  };

  app.get('/api/v1/klipper/status', { preHandler: [requireAuth] }, async (_request, reply) => {
    const status = await getKlipperStatus();
    return reply.code(200).send(status);
  });

  app.post('/api/v1/klipper/command', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = klipperCommandSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Neplatný příkaz pro 3D tiskárnu.',
        details: parsed.error.flatten(),
      });
    }

    const cmd = parsed.data;
    const snapshot = bridge.getSnapshot();
    ensureSimInitialized(snapshot.entities);
    const powerSwitch = findPrinterPowerSwitch(snapshot.entities);
    const configuredUrl = resolveConfiguredUrl();

    if (cmd.action === 'toggle_power') {
      if (powerSwitch) {
        try {
          await bridge.callService({
            domain: 'switch',
            service: 'toggle',
            target: { entity_id: powerSwitch.entity_id },
          });
        } catch (err) {
          return reply.code(502).send({
            error: 'HA_SERVICE_FAILED',
            message:
              err instanceof Error
                ? err.message
                : 'Přepnutí napájení tiskárny v Home Assistantu selhalo.',
          });
        }
      }

      const nextPowerSwitch = findPrinterPowerSwitch(bridge.getSnapshot().entities);
      const nextPowerOn = nextPowerSwitch ? nextPowerSwitch.state === 'on' : true;
      if (!nextPowerOn) {
        simState.state = 'offline';
        simState.filename = null;
        simState.progressPct = 0;
        simState.printDurationSec = 0;
        simState.extruderTarget = 0;
        simState.bedTarget = 0;
      } else if (simState.state === 'offline') {
        simState.state = 'standby';
      }

      const status = await getKlipperStatus();
      return reply.code(200).send(status);
    }

    if (cmd.action === 'start_print' && !cmd.filename?.trim()) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Pro spuštění tisku je nutné vybrat .gcode soubor.',
      });
    }

    if (configuredUrl) {
      const sent = await sendMoonrakerCommand(configuredUrl, cmd);
      if (sent) {
        const status = await getKlipperStatus();
        return reply.code(200).send(status);
      }
    }

    // Apply command to simulated / fallback state
    if (cmd.action === 'start_print') {
      if (powerSwitch && powerSwitch.state !== 'on') {
        await bridge.callService({
          domain: 'switch',
          service: 'turn_on',
          target: { entity_id: powerSwitch.entity_id },
        });
      }
      simState.state = 'printing';
      simState.filename = cmd.filename?.trim() ?? DEMO_GCODE_FILES[0].filename;
      simState.progressPct = 1;
      simState.printDurationSec = 10;
      simState.extruderTarget = simState.extruderTarget > 0 ? simState.extruderTarget : 210;
      simState.bedTarget = simState.bedTarget > 0 ? simState.bedTarget : 60;
      simState.lastTickAt = Date.now();
    } else if (cmd.action === 'set_temp') {
      if (typeof cmd.extruderTarget === 'number') {
        simState.extruderTarget = Math.round(cmd.extruderTarget);
      }
      if (typeof cmd.bedTarget === 'number') {
        simState.bedTarget = Math.round(cmd.bedTarget);
      }
    } else if (cmd.action === 'pause') {
      if (simState.state === 'printing') {
        simState.state = 'paused';
      }
    } else if (cmd.action === 'resume') {
      if (simState.state === 'paused') {
        simState.state = 'printing';
        simState.lastTickAt = Date.now();
      }
    } else if (cmd.action === 'cancel') {
      simState.state = 'standby';
      simState.progressPct = 0;
      simState.printDurationSec = 0;
      simState.extruderTarget = 0;
      simState.bedTarget = 0;
      simState.filename = null;
    }

    const status = await getKlipperStatus();
    return reply.code(200).send(status);
  });

  app.get('/api/v1/klipper/webcam', { preHandler: [requireAuth] }, async (_request, reply) => {
    const configuredUrl = resolveConfiguredUrl();
    if (configuredUrl) {
      try {
        const parsedUrl = new URL(configuredUrl);
        const origin = parsedUrl.origin;
        const protocol = parsedUrl.protocol;
        const hostname = parsedUrl.hostname;

        if (config.nodeEnv === 'test' && hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '::1') {
          return reply.code(404).send({
            error: 'WEBCAM_UNAVAILABLE',
            message: 'Webkamera tiskárny není dostupná.',
          });
        }

        const candidateWebcamUrls = [
          `${origin}/webcam/?action=snapshot`,
          `${protocol}//${hostname}:8080/?action=snapshot`,
          `${protocol}//${hostname}:8080/webcam/?action=snapshot`,
        ];

        for (const webcamUrl of candidateWebcamUrls) {
          try {
            const webcamRes = await fetch(webcamUrl, {
              signal: AbortSignal.timeout(2500),
            });
            if (webcamRes.ok) {
              const contentType = webcamRes.headers.get('content-type') || 'image/jpeg';
              const buffer = Buffer.from(await webcamRes.arrayBuffer());
              return reply.code(200).header('Content-Type', contentType).send(buffer);
            }
          } catch {
            // try next candidate webcam URL
          }
        }
      } catch {
        // Fall through to 404 when webcam is unreachable
      }
    }

    return reply.code(404).send({
      error: 'WEBCAM_UNAVAILABLE',
      message: 'Webkamera tiskárny není dostupná.',
    });
  });
}
