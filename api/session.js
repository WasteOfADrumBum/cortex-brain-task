// GET    /api/session -> { enabled, signedIn, expiresAt, dashKey }: whether Google sign-in is set up on the server,
//        whether this browser has a session, and whether the old dashboard key is still accepted. Nothing private.
// POST   /api/session { credential: <Google ID token> } -> { ok: true, expiresAt } and a 12-hour session cookie;
//        401 when Google's token doesn't check out or isn't for ALLOWED_EMAIL, 503 when sign-in isn't set up.
//        At most 30 tries an hour.
// DELETE /api/session -> { ok: true } and the cookie cleared (signing out).
// Env: ALLOWED_EMAIL, SESSION_SECRET, GOOGLE_SIGNIN_CLIENT_ID (see api/_session.js).
import { allow } from './_rate.js';
import { currentSession, dashKeyAllowed, sessionCookie, sessionSettings, signSession, verifyGoogleIdToken } from './_session.js';

/** @param {unknown} body @param {number} [status] @param {Record<string, string>} [extra] */
const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });

export async function GET(/** @type {Request} */ request) {
  const session = currentSession(request);
  return json({ enabled: sessionSettings().ready, signedIn: !!session, expiresAt: session?.expiresAt ?? null, dashKey: dashKeyAllowed() });
}

export async function POST(/** @type {Request} */ request) {
  const settings = sessionSettings();
  if (!settings.ready) return json({ error: 'Google sign-in is not set up on the server yet' }, 503);
  if (!allow('session', 30)) return json({ error: 'Too many sign-in attempts this hour; try again later' }, 429);
  // JSON only: a form or text/plain post from another site can't reach this without a CORS preflight.
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return json({ error: 'Send JSON' }, 415);
  const text = await request.text();
  if (text.length > 8000) return json({ error: 'Body is too large' }, 413);
  let credential = '';
  try { credential = JSON.parse(text)?.credential; } catch { /* checked below */ }
  if (typeof credential !== 'string' || !credential) return json({ error: 'Send { "credential": <Google ID token> }' }, 400);
  const checked = await verifyGoogleIdToken(credential, settings);
  if ('reason' in checked) {
    // The reason is logged for the owner; the page gets one plain answer. Neither carries the token.
    console.warn(`session: refused a Google sign-in (${checked.reason})`);
    const notAllowed = checked.reason === 'email not allowed';
    return json({ error: notAllowed ? "This Google account isn't the one allowed to use Cortex" : "Google's sign-in couldn't be checked; sign in again" }, 401);
  }
  const { value, expiresAt } = signSession(checked.email, settings.secret);
  return json({ ok: true, expiresAt }, 200, { 'set-cookie': sessionCookie(value) });
}

export async function DELETE() {
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
}
