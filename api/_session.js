// Who may use the /api routes. The browser signs in with Google; POST /api/session checks that Google ID token here
// on the server (signature against Google's published keys, issuer, audience, expiry, a verified email that is
// ALLOWED_EMAIL) and sets a signed, HttpOnly session cookie for 12 hours. Every route then calls authorize().
// Built on node:crypto only, no dependency. Files starting with "_" are not Vercel functions.
//
// Env: ALLOWED_EMAIL (your Google address; several may be comma-separated), SESSION_SECRET (at least 32 random
// characters; changing it signs everyone out) and GOOGLE_SIGNIN_CLIENT_ID (the googleClientId in config.js).
// Until all three are set, routes keep accepting the old dashboard key (DASH_KEY in the x-dash-key header).
// Once they are set, the key is refused unless ALLOW_DASH_KEY=1 is also set: a switch for the move only.
import { createHmac, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import { keyMatches } from './_key.js';

export const COOKIE = '__Host-cortex_session';
export const SESSION_SECONDS = 12 * 3600;
export const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const SKEW_SECONDS = 60;

const json = (/** @type {unknown} */ body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/**
 * The sign-in settings from the environment. `ready` is true only when all three are set and the secret is long
 * enough to sign cookies safely.
 * @param {Record<string, string | undefined>} [env]
 */
export function sessionSettings(env = process.env) {
  const secret = String(env.SESSION_SECRET ?? '').trim();
  const clientId = String(env.GOOGLE_SIGNIN_CLIENT_ID ?? '').trim();
  const emails = String(env.ALLOWED_EMAIL ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return { ready: secret.length >= 32 && !!clientId && emails.length > 0, secret, clientId, emails };
}

/** Whether the old dashboard key still opens the routes: before sign-in is set up, or while ALLOW_DASH_KEY=1. */
export function dashKeyAllowed(env = process.env) {
  return !sessionSettings(env).ready || String(env.ALLOW_DASH_KEY ?? '').trim() === '1';
}

const b64url = (/** @type {Buffer} */ buf) => buf.toString('base64url');
const fromB64url = (/** @type {string} */ s) => Buffer.from(s, 'base64url');

// ---------- Google ID token ----------

/** @typedef {{ kid: string, kty: string, n: string, e: string, alg?: string }} Jwk */
/** @typedef {(opts: { refresh: boolean }) => Promise<Jwk[]>} KeySource */

/** @type {{ keys: Jwk[], until: number, at: number } | null} */
let jwksCache = null;

/** Google's signing keys, kept for as long as Google's cache-control allows (an hour when it doesn't say). */
export async function googleKeys({ refresh = false } = {}) {
  const now = Date.now();
  if (jwksCache && !refresh && now < jwksCache.until) return jwksCache.keys;
  // A refresh for an unknown key id is allowed at most every 5 minutes, so a stream of made-up ids can't hammer Google.
  if (jwksCache && refresh && now - jwksCache.at < 5 * 60e3) return jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error(`Google's keys answered ${res.status}`);
  const body = await res.json();
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]) || 3600;
  jwksCache = { keys: Array.isArray(body.keys) ? body.keys : [], until: now + Math.min(maxAge, 86400) * 1000, at: now };
  return jwksCache.keys;
}

/** Forgets the cached keys (tests). */
export function resetKeyCache() { jwksCache = null; }

/**
 * Checks a Google ID token. Returns the verified email, or the reason it was refused (never the token itself).
 * @param {string} token
 * @param {{ clientId: string, emails: string[], now?: number, keys?: KeySource }} opts
 * @returns {Promise<{ ok: true, email: string } | { ok: false, reason: string }>}
 */
export async function verifyGoogleIdToken(token, { clientId, emails, now = Date.now(), keys = googleKeys }) {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return { ok: false, reason: 'not a JWT' };
  let header, payload;
  try {
    header = JSON.parse(fromB64url(parts[0]).toString('utf8'));
    payload = JSON.parse(fromB64url(parts[1]).toString('utf8'));
  } catch {
    return { ok: false, reason: 'unreadable JWT' };
  }
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string') return { ok: false, reason: 'unexpected algorithm' };
  let jwk;
  try {
    jwk = (await keys({ refresh: false })).find((k) => k.kid === header.kid) || (await keys({ refresh: true })).find((k) => k.kid === header.kid);
  } catch {
    return { ok: false, reason: "couldn't fetch Google's keys" };
  }
  if (!jwk || jwk.kty !== 'RSA') return { ok: false, reason: 'unknown signing key' };
  let good = false;
  try {
    const key = createPublicKey({ key: /** @type {any} */ (jwk), format: 'jwk' });
    good = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, fromB64url(parts[2]));
  } catch {
    good = false;
  }
  if (!good) return { ok: false, reason: 'bad signature' };
  const sec = Math.floor(now / 1000);
  if (!ISSUERS.includes(payload.iss)) return { ok: false, reason: 'wrong issuer' };
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!clientId || !aud.includes(clientId)) return { ok: false, reason: 'wrong audience' };
  if (typeof payload.exp !== 'number' || payload.exp + SKEW_SECONDS < sec) return { ok: false, reason: 'expired' };
  if (typeof payload.iat === 'number' && payload.iat - SKEW_SECONDS > sec) return { ok: false, reason: 'issued in the future' };
  if (payload.email_verified !== true && payload.email_verified !== 'true') return { ok: false, reason: 'email not verified' };
  const email = String(payload.email || '').toLowerCase();
  if (!email || !emails.includes(email)) return { ok: false, reason: 'email not allowed' };
  return { ok: true, email };
}

// ---------- Session cookie ----------

const mac = (/** @type {string} */ secret, /** @type {string} */ data) => createHmac('sha256', secret).update(data).digest();

/** A signed cookie value: base64url JSON { e: email, x: expiry in seconds } and its HMAC-SHA256. */
export function signSession(/** @type {string} */ email, /** @type {string} */ secret, now = Date.now()) {
  const exp = Math.floor(now / 1000) + SESSION_SECONDS;
  const data = b64url(Buffer.from(JSON.stringify({ e: email, x: exp })));
  return { value: `${data}.${b64url(mac(secret, data))}`, expiresAt: new Date(exp * 1000).toISOString() };
}

/**
 * The session in a cookie value, or null when it is missing, forged, expired or for an email no longer allowed.
 * @param {string | null | undefined} value
 * @param {{ secret: string, emails: string[] }} settings
 */
export function readSession(value, { secret, emails }, now = Date.now()) {
  if (!value || !secret) return null;
  const [data, sig, extra] = String(value).split('.');
  if (!data || !sig || extra !== undefined) return null;
  const want = mac(secret, data);
  const got = fromB64url(sig);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  let s;
  try { s = JSON.parse(fromB64url(data).toString('utf8')); } catch { return null; }
  if (typeof s?.x !== 'number' || s.x * 1000 <= now) return null;
  if (typeof s.e !== 'string' || !emails.includes(s.e)) return null;
  return { email: s.e, expiresAt: new Date(s.x * 1000).toISOString() };
}

/** The session cookie's value from a request, if it sent one. */
export function cookieValue(/** @type {Request} */ request) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return null;
}

/** Set-Cookie for a new session (HttpOnly, Secure, SameSite=Strict, whole site, 12 hours), or to clear it. */
export function sessionCookie(/** @type {string} */ value, maxAge = SESSION_SECONDS) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

/** The current session, or null. */
export function currentSession(/** @type {Request} */ request, env = process.env, now = Date.now()) {
  const s = sessionSettings(env);
  return s.ready ? readSession(cookieValue(request), s, now) : null;
}

/**
 * The check every /api route makes first. Returns null when the request may go on, or the answer to send:
 * 401 (with signIn: true once Google sign-in is set up, and dashKey: whether the key still works, so the page can
 * ask for the right thing) or 500 when nothing is set up.
 * @param {Request} request
 */
export function authorize(request, env = process.env, now = Date.now()) {
  const settings = sessionSettings(env);
  if (settings.ready && readSession(cookieValue(request), settings, now)) return null;
  const keyAllowed = dashKeyAllowed(env);
  if (keyAllowed && env.DASH_KEY && keyMatches(request.headers.get('x-dash-key'), env.DASH_KEY)) return null;
  if (!settings.ready && !env.DASH_KEY) {
    return json({ error: 'Sign-in is not set up: add ALLOWED_EMAIL, SESSION_SECRET and GOOGLE_SIGNIN_CLIENT_ID (or the older DASH_KEY) in Vercel' }, 500);
  }
  if (!settings.ready) return json({ error: 'Missing or wrong dashboard key' }, 401);
  return json({ error: keyAllowed ? 'Sign in with Google, or enter your dashboard key' : 'Sign in with Google to continue', signIn: true, dashKey: keyAllowed }, 401);
}
