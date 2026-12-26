import crypto from 'node:crypto';

export const OWNER_COOKIE = 'hp_owner';
export const OWNER_SESSION_SECONDS = 15 * 60;

export function ownerPassword(): string | undefined {
  const password = process.env.OWNER_PASSWORD;
  return password?.trim() ? password : undefined;
}

function digest(password: string, value: string) {
  return crypto.createHmac('sha256', password).update(value).digest('hex');
}

function equal(a: string, b: string) {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

export function ownerPasswordMatches(attempt: unknown) {
  const password = ownerPassword();
  return !!password && typeof attempt === 'string' && equal(digest(password, 'owner-password-check'), digest(attempt, 'owner-password-check'));
}

export function makeOwnerSession(password: string, now = Date.now()) {
  const expires = now + OWNER_SESSION_SECONDS * 1000;
  const payload = `${expires}.${crypto.randomBytes(16).toString('hex')}`;
  return `${payload}.${digest(password, 'hp-owner-v1:' + payload)}`;
}

export function ownerSessionExpiry(token: string | undefined, now = Date.now()): number | null {
  const password = ownerPassword();
  if (!password || !token || !/^\d{13}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(token)) return null;
  const [expires, nonce, signature] = token.split('.');
  const expiry = Number(expires);
  if (expiry <= now || expiry > now + OWNER_SESSION_SECONDS * 1000) return null;
  return equal(signature, digest(password, `hp-owner-v1:${expires}.${nonce}`)) ? expiry : null;
}

export const OWNER_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge: OWNER_SESSION_SECONDS,
};
