// Which server connections Cortex has: each one names the Vercel variables it needs and what it unlocks. Used by
// /api/setup (real environment) and the /demo sample data. Only variable names and true/false leave the server,
// never a value.

/** @typedef {import('./types').Connection} Connection */

export const CONNECTIONS = [
  {
    id: 'planner',
    label: 'Todoist and Calendar',
    vars: ['TODOIST_TOKEN', 'GCAL_ICS_URLS'],
    unlocks: 'The Planner, the Home Top 3 and the health checks on this page.',
    optional: false,
  },
  {
    id: 'files',
    label: 'Your Drive files',
    vars: ['CORTEX_FINANCE_SHEET_ID', 'CORTEX_BRAIN_FOLDER_ID', 'CORTEX_RULES_DOC_ID', 'CORTEX_ABOUT_DOC_ID'],
    unlocks: 'Finances, the Second Brain on Home, Vault and Ops, and the Second Brain, Rules index and About me quick links. The ids stay out of the public code and go only to a signed-in browser.',
    optional: false,
  },
  {
    id: 'github',
    label: 'GitHub (read-only)',
    vars: ['GITHUB_TOKEN'],
    unlocks: 'Reliable project cards on this page. Without it GitHub allows 60 calls an hour, which the cards can run out of.',
    optional: false,
  },
  {
    id: 'session',
    label: 'Google sign-in check (server)',
    vars: ['ALLOWED_EMAIL', 'SESSION_SECRET', 'GOOGLE_SIGNIN_CLIENT_ID'],
    unlocks: 'The server checks your Google sign-in before it reads or changes anything, instead of trusting a saved dashboard key. Once it is set and you have signed in, remove DASH_KEY.',
    optional: false,
  },
  {
    id: 'google',
    label: 'Google Drive and Calendar (server)',
    vars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN'],
    unlocks: 'Approving briefing proposals and the audit log. Finances reads your budget sheet in the browser and does not need this.',
    optional: false,
  },
  {
    id: 'ingest',
    label: 'Finance automation',
    vars: ['CORTEX_INGEST_TOKEN'],
    unlocks: 'Only for the older monthly finance JSON import. Finances now reads your budget sheet directly.',
    optional: true,
  },
];

/**
 * @param {Record<string, string | undefined>} env
 * @returns {Connection[]}
 */
export function connections(env) {
  return CONNECTIONS.map((c) => {
    const missing = c.vars.filter((v) => !String(env[v] ?? '').trim());
    return { id: c.id, label: c.label, unlocks: c.unlocks, optional: c.optional, ready: missing.length === 0, missing };
  });
}
