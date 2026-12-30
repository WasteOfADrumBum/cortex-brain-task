// GET /api/settings -> { flags: { NAME: "set" | "unset" | "invalid" } }
// Which of Cortex's settings are set in Vercel, for the Settings tab (which adds what config.js holds) and for the
// post-deploy check in CI. Names and states only: no value, length or part of a value ever leaves here. Never cached.
// Who may ask: a signed-in browser or the dashboard key (api/_session.js), or the CI check with
// `Authorization: Bearer <SETTINGS_CHECK_TOKEN>` (compared in constant time; this token opens this route only).
// Env: sign-in (api/_session.js), SETTINGS_CHECK_TOKEN (optional, at least 32 characters).
import { authorize } from './_session.js';
import { keyMatches } from './_key.js';
import { allow } from './_rate.js';
import { envFlags } from '../src/settings-lib.js';

const json = (/** @type {unknown} */ body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** True when the request carries the CI check token and that token is set up (32+ characters). */
export function checkTokenOk(/** @type {Request} */ request, env = process.env) {
  const expected = String(env.SETTINGS_CHECK_TOKEN ?? '').trim();
  if (expected.length < 32) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '');
  return !!m && keyMatches(m[1], expected);
}

export async function GET(/** @type {Request} */ request) {
  if (request.headers.has('authorization')) {
    // A brake on guessing: 30 token checks an hour per instance, whether they pass or not.
    if (!allow('settings-check', 30)) return json({ error: 'Too many checks; try again later' }, 429);
    if (!checkTokenOk(request)) return json({ error: 'Wrong or unset settings check token' }, 401);
  } else {
    const denied = authorize(request);
    if (denied) return denied;
  }
  return json({ flags: envFlags(process.env) });
}
