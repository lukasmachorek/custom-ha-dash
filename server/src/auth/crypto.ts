import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function scryptAsync(
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Hashes a password or PIN with Node crypto.scrypt.
 * Output format: scrypt$<N>$<r>$<p>$<saltHex>$<hashHex>
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

/**
 * Verifies a password/PIN against a scrypt hash using constant-time comparison.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltHex = parts[4];
  const hashHex = parts[5];

  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) {
    return false;
  }

  try {
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    if (salt.length === 0 || expected.length === 0) return false;

    const derived = await scryptAsync(password, salt, expected.length, { N, r, p });
    if (derived.length !== expected.length) return false;

    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface AuthTokenPayload {
  sub: string;
  role: 'owner';
  exp: number;
  iat: number;
}

export async function signAuthToken(
  secret: string,
  expiresIn = '30d',
): Promise<{ token: string; expiresAt: string }> {
  const key = new TextEncoder().encode(secret);
  const token = await new SignJWT({ role: 'owner' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('home-owner')
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);

  const verified = await jwtVerify(token, key);
  const expMs = (verified.payload.exp ?? Math.floor(Date.now() / 1000) + 86400) * 1000;
  return {
    token,
    expiresAt: new Date(expMs).toISOString(),
  };
}

export async function verifyAuthToken(
  token: string,
  secret: string,
): Promise<AuthTokenPayload | null> {
  if (!token) return null;
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
    });
    if (payload.sub !== 'home-owner' || payload.role !== 'owner' || !payload.exp || !payload.iat) {
      return null;
    }
    return {
      sub: payload.sub,
      role: 'owner',
      exp: payload.exp,
      iat: payload.iat,
    };
  } catch {
    return null;
  }
}
