import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config.js';
import { verifyAuthToken, type AuthTokenPayload } from './crypto.js';

export const AUTH_COOKIE_NAME = 'ha_dash_session';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthTokenPayload;
  }
}

export function extractAuthToken(
  request: FastifyRequest,
  allowQueryToken = false,
): string | null {
  // 1. Authorization: Bearer <jwt> (used by future mobile app / API clients)
  const authHeader = request.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }

  // 2. HttpOnly session cookie (used by web dashboard)
  const cookieToken = request.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }

  // 3. Optional ?token=<jwt> for WebSocket clients that cannot set custom headers
  if (allowQueryToken && request.url) {
    try {
      const url = new URL(request.url, 'http://localhost');
      const queryToken = url.searchParams.get('token');
      if (queryToken && queryToken.length > 0) {
        return queryToken;
      }
    } catch {
      // ignore malformed URL
    }
  }

  return null;
}

export function createAuthGuard(config: AppConfig) {
  return async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = extractAuthToken(request, false);
    if (!token) {
      await reply.code(401).send({
        error: 'UNAUTHORIZED',
        message: 'Vyžadováno přihlášení.',
      });
      return;
    }

    const payload = await verifyAuthToken(token, config.jwtSecret);
    if (!payload) {
      await reply.code(401).send({
        error: 'UNAUTHORIZED',
        message: 'Relace vypršela nebo je neplatná.',
      });
      return;
    }

    request.authUser = payload;
  };
}

export async function verifyWsAuth(
  request: FastifyRequest,
  config: AppConfig,
): Promise<AuthTokenPayload | null> {
  const token = extractAuthToken(request, true);
  if (!token) return null;
  return verifyAuthToken(token, config.jwtSecret);
}
