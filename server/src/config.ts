import path from 'node:path';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');

// Load .env from repo root first, then local CWD if different
const rootEnvPath = path.join(repoRoot, '.env');
if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}
dotenv.config();

const boolFromEnv = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return fallback;
      return ['1', 'true', 'yes', 'on'].includes(val.toLowerCase());
    });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3080),
  HOST: z.string().default('0.0.0.0'),
  HA_URL: z
    .string()
    .url()
    .default('http://10.0.1.96:8123')
    .transform((u) => u.replace(/\/+$/, '')),
  HA_TOKEN: z.string().optional().default(''),
  KLIPPER_URL: z
    .string()
    .optional()
    .default('http://10.0.1.102')
    .transform((val) => {
      if (val === undefined || val === '') return val === '' ? '' : 'http://10.0.1.102';
      return val.trim().replace(/\/+$/, '');
    }),
  DEMO_MODE: z.string().optional(),
  JWT_SECRET: z.string().optional().default(''),
  JWT_EXPIRES_IN: z.string().default('30d'),
  AUTH_HASH: z.string().optional().default(''),
  DATA_DIR: z.string().optional(),
  TRUST_PROXY: boolFromEnv(true),
  COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  CORS_ORIGIN: z.string().optional().default(''),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(5),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
});

export interface AppConfig {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  host: string;
  haUrl: string;
  haToken: string;
  klipperUrl: string;
  demoMode: boolean;
  jwtSecret: string;
  jwtExpiresIn: string;
  authHash: string;
  dataDir: string;
  webDistDir: string;
  trustProxy: boolean;
  cookieSecure: 'auto' | 'true' | 'false';
  corsOrigin: string;
  loginRateLimitMax: number;
  loginRateLimitWindowMs: number;
}

export function loadConfig(envOverrides?: Record<string, string | undefined>): AppConfig {
  const raw = envOverrides ? { ...process.env, ...envOverrides } : process.env;
  const parsed = envSchema.parse(raw);

  const haToken = parsed.HA_TOKEN.trim();
  const demoMode =
    parsed.DEMO_MODE !== undefined && parsed.DEMO_MODE !== ''
      ? ['1', 'true', 'yes', 'on'].includes(parsed.DEMO_MODE.toLowerCase())
      : haToken.length === 0;

  let jwtSecret = parsed.JWT_SECRET.trim();
  if (!jwtSecret || jwtSecret.startsWith('change-me')) {
    if (parsed.NODE_ENV === 'production' && !demoMode) {
      throw new Error(
        'JWT_SECRET must be configured with a strong secret (>= 32 chars) in production mode.',
      );
    }
    jwtSecret = crypto.createHash('sha256').update(`dev-secret-${repoRoot}`).digest('hex');
  } else if (jwtSecret.length < 32 && parsed.NODE_ENV === 'production' && !demoMode) {
    throw new Error('JWT_SECRET must be at least 32 characters long in production.');
  }

  const dataDir = parsed.DATA_DIR
    ? path.resolve(repoRoot, parsed.DATA_DIR)
    : path.join(repoRoot, 'data');

  const webDistDir = path.join(repoRoot, 'web', 'dist');

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    host: parsed.HOST,
    haUrl: parsed.HA_URL,
    haToken,
    klipperUrl: parsed.KLIPPER_URL,
    demoMode,
    jwtSecret,
    jwtExpiresIn: parsed.JWT_EXPIRES_IN,
    authHash: parsed.AUTH_HASH.trim(),
    dataDir,
    webDistDir,
    trustProxy: parsed.TRUST_PROXY,
    cookieSecure: parsed.COOKIE_SECURE,
    corsOrigin: parsed.CORS_ORIGIN.trim(),
    loginRateLimitMax: parsed.LOGIN_RATE_LIMIT_MAX,
    loginRateLimitWindowMs: parsed.LOGIN_RATE_LIMIT_WINDOW_MS,
  };
}
