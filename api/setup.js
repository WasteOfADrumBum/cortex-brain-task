// GET /api/setup -> { connections: [{ id, label, unlocks, optional, ready, missing: [variable names] }] }
// Which Vercel variables are set, so the Ops page can say what to connect. Names only: no value ever leaves here.
// Env: sign-in (api/_session.js)
import { authorize } from './_session.js';
import { connections } from '../src/setup-lib.js';

const json = (/** @type {unknown} */ body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function GET(/** @type {Request} */ request) {
  const denied = authorize(request);
  if (denied) return denied;
  // A SESSION_SECRET that is set but too short doesn't switch sign-in on (api/_session.js), so say so here.
  const short = !!String(process.env.SESSION_SECRET ?? '').trim() && String(process.env.SESSION_SECRET).trim().length < 32;
  const rows = connections(process.env).map((c) => (c.id === 'session' && short ? { ...c, ready: false, missing: [...c.missing, 'a SESSION_SECRET of at least 32 characters'] } : c));
  return json({ connections: rows });
}
