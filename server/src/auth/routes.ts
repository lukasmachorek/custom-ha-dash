import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthMeResponse, LoginResponse } from '@home-dashboard/shared';
import type { AppConfig } from '../config.js';
import { hashPassword, signAuthToken, verifyAuthToken, verifyPassword } from './crypto.js';
import { AUTH_COOKIE_NAME, extractAuthToken } from './middleware.js';

const loginBodySchema = z.object({
  password: z.string().min(1, 'Zadej heslo nebo PIN').max(256),
  returnToken: z.boolean().optional().default(false),
});

function isSecureCookie(request: FastifyRequest, config: AppConfig): boolean {
  if (config.cookieSecure === 'true') return true;
  if (config.cookieSecure === 'false') return false;
  const forwardedProto = request.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return request.protocol === 'https';
}

export async function registerAuthRoutes(app: FastifyInstance, config: AppConfig): Promise<void> {
  // In Demo Mode without a configured AUTH_HASH, prepare scrypt hashes for demo credentials
  const demoHashes =
    !config.authHash && config.demoMode
      ? await Promise.all([hashPassword('demo1234'), hashPassword('1234')])
      : [];

  app.post(
    '/api/v1/auth/login',
    {
      config: {
        rateLimit: {
          max: config.loginRateLimitMax,
          timeWindow: config.loginRateLimitWindowMs,
          errorResponseBuilder: () => ({
            statusCode: 429,
            error: 'TOO_MANY_REQUESTS',
            message: 'Příliš mnoho pokusů o přihlášení. Zkus to prosím znovu za 15 minut.',
          }),
        },
      },
    },
    async (request, reply) => {
      const parsed = loginBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Neplatný formát požadavku.',
        });
      }

      const { password, returnToken } = parsed.data;
      let valid = false;

      if (config.authHash) {
        valid = await verifyPassword(password, config.authHash);
      } else if (config.demoMode && demoHashes.length > 0) {
        for (const h of demoHashes) {
          if (await verifyPassword(password, h)) {
            valid = true;
            break;
          }
        }
      } else {
        return reply.code(503).send({
          error: 'AUTH_NOT_CONFIGURED',
          message: 'Na serveru není nastaven AUTH_HASH. Vygeneruj jej pomocí npm run hash-password.',
        });
      }

      if (!valid) {
        return reply.code(401).send({
          error: 'INVALID_CREDENTIALS',
          message: 'Nesprávné heslo nebo PIN.',
        });
      }

      const { token, expiresAt } = await signAuthToken(config.jwtSecret, config.jwtExpiresIn);
      const maxAgeSec = Math.max(60, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000));

      reply.setCookie(AUTH_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecureCookie(request, config),
        path: '/',
        maxAge: maxAgeSec,
      });

      const response: LoginResponse = {
        authenticated: true,
        expiresAt,
        ...(returnToken ? { token } : {}),
      };

      return reply.code(200).send(response);
    },
  );

  app.get('/api/v1/auth/me', async (request, reply) => {
    const token = extractAuthToken(request, false);
    if (!token) {
      const res: AuthMeResponse = {
        authenticated: false,
        demoMode: config.demoMode,
        requiresSetup: !config.authHash && !config.demoMode,
      };
      return reply.code(200).send(res);
    }

    const payload = await verifyAuthToken(token, config.jwtSecret);
    if (!payload) {
      const res: AuthMeResponse = {
        authenticated: false,
        demoMode: config.demoMode,
        requiresSetup: !config.authHash && !config.demoMode,
      };
      return reply.code(200).send(res);
    }

    const res: AuthMeResponse = {
      authenticated: true,
      demoMode: config.demoMode,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    };
    return reply.code(200).send(res);
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    reply.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecureCookie(request, config),
      path: '/',
    });
    return reply.code(200).send({ ok: true });
  });
}
