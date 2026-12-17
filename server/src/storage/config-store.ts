import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { DashboardConfig, FloorplanPin } from '@home-dashboard/shared';

const entityIdSchema = z
  .string()
  .min(3)
  .max(160)
  .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/i, 'Neplatný formát entity_id');

export const pinIconTypeSchema = z.enum([
  'auto',
  'ceiling',
  'lamp',
  'strip',
  'spot',
  'outlet',
  'pc',
  'tv',
  'speaker',
  'sensor',
  'climate',
  'printer',
  'fan',
]);

export const floorplanPinSchema = z.object({
  id: z.string().min(1).max(120),
  entityId: entityIdSchema,
  xPercent: z.number().min(0).max(100),
  yPercent: z.number().min(0).max(100),
  label: z.string().max(64).optional(),
  icon: pinIconTypeSchema.optional(),
  glowRadius: z.number().min(4).max(50).optional(),
  glowIntensity: z.number().min(0.2).max(2.0).optional(),
  pinScale: z.number().min(0.5).max(2.0).optional(),
  backlightEntityId: entityIdSchema.optional(),
  lightRole: z.enum(['auto', 'main', 'backlight', 'tv', 'kallax', 'lamp']).optional(),
  powerSensorEntityId: entityIdSchema.optional(),
  showLabel: z.boolean().optional(),
});

export const dashboardConfigSchema = z.object({
  version: z.literal(1).default(1),
  themeMode: z.enum(['auto', 'day', 'night']).default('auto'),
  showRoomLabels: z.boolean().default(true),
  showPowerBadges: z.boolean().default(true),
  pinSizeScale: z.number().min(0.6).max(1.8).optional().default(1),
  labelSizeScale: z.number().min(0.6).max(1.8).optional().default(1),
  klipperUrl: z.string().max(260).optional(),
  favoriteScenes: z.array(z.string().min(1).max(160)).max(50).default([]),
  hiddenAreas: z.array(z.string().min(1).max(160)).max(100).default([]),
  pins: z.array(floorplanPinSchema).max(200).default([]),
  updatedAt: z
    .string()
    .optional()
    .default(() => new Date().toISOString()),
});

export type DashboardConfigInput = z.input<typeof dashboardConfigSchema>;

function createDemoPins(): FloorplanPin[] {
  return [
    // Obývák
    {
      id: 'pin-obyvak-strop',
      entityId: 'light.obyvak_strop',
      xPercent: 26,
      yPercent: 49,
      label: 'Strop obývák',
      icon: 'ceiling',
      glowRadius: 22,
      glowIntensity: 1.0,
    },
    {
      id: 'pin-jidelni-stul',
      entityId: 'light.jidelni_stul',
      xPercent: 25,
      yPercent: 36,
      label: 'Jídelní stůl',
      icon: 'ceiling',
      glowRadius: 17,
      glowIntensity: 0.95,
    },
    {
      id: 'pin-obyvak-ambilight',
      entityId: 'light.obyvak_ambilight',
      xPercent: 21,
      yPercent: 62,
      label: 'Světlo u TV',
      icon: 'strip',
      lightRole: 'tv',
      glowRadius: 24,
      glowIntensity: 1.25,
    },
    {
      id: 'pin-obyvak-kallax',
      entityId: 'light.obyvak_kallax',
      xPercent: 42,
      yPercent: 31,
      label: 'Světlo Kallax',
      icon: 'strip',
      lightRole: 'kallax',
      glowRadius: 24,
      glowIntensity: 1.25,
    },
    {
      id: 'pin-obyvak-tv',
      entityId: 'media_player.obyvak_tv',
      xPercent: 26,
      yPercent: 64,
      label: 'TV Obývák',
      icon: 'tv',
    },
    {
      id: 'pin-tiskarna-3d',
      entityId: 'switch.tiskarna_3d',
      xPercent: 47,
      yPercent: 58,
      label: '3D tiskárna',
      icon: 'printer',
      powerSensorEntityId: 'sensor.tiskarna_3d_power',
    },

    // Batcave
    {
      id: 'pin-batcave-hlavni',
      entityId: 'light.batcave_hlavni',
      backlightEntityId: 'light.batcave_led_pasek',
      xPercent: 25,
      yPercent: 77,
      label: 'Batcave Hlavní + Backlight',
      icon: 'ceiling',
      lightRole: 'main',
      glowRadius: 24,
      glowIntensity: 1.15,
    },
    {
      id: 'pin-batcave-lampa',
      entityId: 'light.batcave_stojaci_lampa',
      xPercent: 14,
      yPercent: 83,
      label: 'Stojací lampa',
      icon: 'lamp',
      lightRole: 'lamp',
      glowRadius: 16,
      glowIntensity: 1.0,
    },
    {
      id: 'pin-batcave-pc',
      entityId: 'switch.batcave_pc_zasuvka',
      xPercent: 32,
      yPercent: 72,
      label: 'Herní PC',
      icon: 'pc',
      powerSensorEntityId: 'sensor.batcave_pc_power',
    },

    // Ložnice
    {
      id: 'pin-loznice-lampicka',
      entityId: 'light.loznice_lampicka',
      xPercent: 66,
      yPercent: 73,
      label: 'Lampička',
      icon: 'lamp',
      glowRadius: 14,
      glowIntensity: 0.9,
    },
    {
      id: 'pin-loznice-strop',
      entityId: 'light.loznice_strop',
      xPercent: 76,
      yPercent: 78,
      label: 'Strop ložnice',
      icon: 'ceiling',
      glowRadius: 20,
      glowIntensity: 1.0,
    },
    {
      id: 'pin-loznice-stul',
      entityId: 'switch.loznice_stul',
      xPercent: 79,
      yPercent: 61,
      label: 'Stůl ložnice',
      icon: 'outlet',
      powerSensorEntityId: 'sensor.loznice_stul_power',
    },

    // Kuchyň
    {
      id: 'pin-kuchyn-linka',
      entityId: 'light.kuchyn_linka',
      xPercent: 74,
      yPercent: 43,
      label: 'Kuchyňská linka',
      icon: 'strip',
      glowRadius: 18,
      glowIntensity: 0.95,
    },
    {
      id: 'pin-kavovar',
      entityId: 'switch.kavovar',
      xPercent: 70,
      yPercent: 52,
      label: 'Kávovar',
      icon: 'outlet',
      powerSensorEntityId: 'sensor.kavovar_power',
    },

    // Koupelna & WC
    {
      id: 'pin-koupelna-zrcadlo',
      entityId: 'light.koupelna_zrcadlo',
      xPercent: 77,
      yPercent: 24,
      label: 'Zrcadlo',
      icon: 'spot',
      glowRadius: 14,
      glowIntensity: 0.95,
    },

    // Chodba
    {
      id: 'pin-chodba-predsine',
      entityId: 'light.chodba_predsine',
      xPercent: 59,
      yPercent: 19,
      label: 'Předsíň',
      icon: 'ceiling',
      glowRadius: 13,
      glowIntensity: 0.9,
    },
  ];
}

export function createDefaultDashboardConfig(demoMode: boolean): DashboardConfig {
  return {
    version: 1,
    themeMode: 'auto',
    showRoomLabels: true,
    showPowerBadges: true,
    pinSizeScale: 1,
    labelSizeScale: 1,
    klipperUrl: 'http://10.0.1.102',
    favoriteScenes: demoMode
      ? [
          'scene.vecerni_pohoda',
          'scene.gaming_batcave',
          'scene.film_obyvak',
          'scene.dobrou_noc',
        ]
      : [],
    hiddenAreas: [],
    pins: demoMode ? createDemoPins() : [],
    updatedAt: new Date().toISOString(),
  };
}

export class ConfigStore {
  private readonly filePath: string;
  private cached: DashboardConfig | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    private readonly dataDir: string,
    private readonly demoMode: boolean,
  ) {
    this.filePath = path.join(dataDir, 'floorplan.json');
  }

  getFilePath(): string {
    return this.filePath;
  }

  get(): DashboardConfig {
    if (!this.cached) {
      this.cached = createDefaultDashboardConfig(this.demoMode);
    }
    return this.cached;
  }

  async load(): Promise<DashboardConfig> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const json: unknown = JSON.parse(raw);
      const parsed = dashboardConfigSchema.parse(json);
      const normalized: DashboardConfig = {
        ...parsed,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
      this.cached = normalized;
      return normalized;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if (code !== 'ENOENT') {
        console.warn(
          `[ConfigStore] Failed to read or parse ${this.filePath}, falling back to default config:`,
          err instanceof Error ? err.message : err,
        );
      }
      const fallback = createDefaultDashboardConfig(this.demoMode);
      this.cached = fallback;
      return fallback;
    }
  }

  async save(input: DashboardConfigInput): Promise<DashboardConfig> {
    const parsed = dashboardConfigSchema.parse(input);
    const nextConfig: DashboardConfig = {
      ...parsed,
      version: 1,
      updatedAt: new Date().toISOString(),
    };

    const payload = `${JSON.stringify(nextConfig, null, 2)}\n`;

    const writeOp = this.writeChain.then(async () => {
      await fs.mkdir(this.dataDir, { recursive: true });
      const tmpPath = path.join(
        this.dataDir,
        `.floorplan.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`,
      );

      let handle: fs.FileHandle | null = null;
      try {
        handle = await fs.open(tmpPath, 'w', 0o600);
        await handle.writeFile(payload, 'utf8');
        await handle.sync();
        await handle.close();
        handle = null;

        await fs.rename(tmpPath, this.filePath);
        this.cached = nextConfig;
      } catch (err) {
        if (handle) {
          await handle.close().catch(() => {});
        }
        await fs.unlink(tmpPath).catch(() => {});
        throw err;
      }
    });

    // Keep the chain healthy even if a write fails
    this.writeChain = writeOp.catch(() => {});
    await writeOp;

    return nextConfig;
  }
}
