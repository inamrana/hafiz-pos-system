import crypto from 'crypto';

/**
 * Password lock for the whole app. The password comes from the APP_PASSWORD
 * environment variable (set it in Vercel → Project Settings → Environment Variables).
 * Signing in stores a cookie holding an HMAC derived from the password, so changing
 * APP_PASSWORD signs every device out.
 */
export const LOCK_COOKIE = 'hp_unlock';

export function lockPassword(): string | null {
  const p = process.env.APP_PASSWORD;
  return p && p.trim() ? p : null;
}

export function unlockToken(password: string): string {
  return crypto.createHmac('sha256', password).update('hafiz-pos-unlock-v1').digest('hex');
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/** True when the app is unlocked for this cookie value (or no password is configured). */
export function isUnlocked(cookieValue: string | undefined): boolean {
  const password = lockPassword();
  if (!password) return true;
  return !!cookieValue && safeEqual(cookieValue, unlockToken(password));
}

export function passwordMatches(attempt: string): boolean {
  const password = lockPassword();
  if (!password) return true;
  // Compare HMACs so the comparison is constant-time regardless of length.
  return safeEqual(unlockToken(attempt), unlockToken(password));
}

export const LOCK_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 365, // stays signed in on the shop's devices for a year
};
