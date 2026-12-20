// Every setting Cortex reads, with a readable label, and where each one's value comes from: set privately in Vercel,
// coming from the public repo (config.js), or missing. Shared by /api/settings (which Vercel variables are set),
// the Settings tab (adds what config.js holds), the /demo sample data and scripts/check-settings.mjs in CI.
// Only names and states ever leave the server: never a value, a length or part of a value.

/** @typedef {import('./types').SettingDef} SettingDef */
/** @typedef {import('./types').SettingFlag} SettingFlag */
/** @typedef {import('./types').SettingRow} SettingRow */

// Google file and folder ids are letters, digits, "-" and "_" (the same rule /api/files uses).
const GOOGLE_ID = /^[A-Za-z0-9_-]{10,128}$/;
const long = (/** @type {string} */ v) => v.length >= 32;
const googleId = (/** @type {string} */ v) => GOOGLE_ID.test(v);
const clientId = (/** @type {string} */ v) => /^[A-Za-z0-9.-]+\.apps\.googleusercontent\.com$/.test(v);

/** @type {SettingDef[]} */
export const SETTINGS = [
  // Sign-in
  { name: 'ALLOWED_EMAIL', label: 'Allowed email', group: 'Sign-in', required: true, use: 'The Google account (or accounts) allowed to use Cortex.' },
  { name: 'SESSION_SECRET', label: 'Session secret', group: 'Sign-in', required: true, use: 'Signs the 12-hour sign-in cookie.', valid: long, invalid: 'shorter than the 32 characters it needs' },
  { name: 'GOOGLE_SIGNIN_CLIENT_ID', label: 'Google sign-in client ID', group: 'Sign-in', required: true, use: 'Lets the server check your Google sign-in. Same value as googleClientId in config.js, which stays there because the browser needs it (it is not a secret).', valid: clientId, invalid: 'not a Google client ID' },
  { name: 'ALLOW_DASH_KEY', label: 'Allow dashboard key', group: 'Sign-in', required: false, use: 'Keeps the old dashboard key working while you move to Google sign-in. Delete it once every device has signed in.' },
  { name: 'DASH_KEY', label: 'Dashboard key (old)', group: 'Sign-in', required: false, use: 'The older shared key. Delete it once Google sign-in works on every device.' },
  // Planner
  { name: 'TODOIST_TOKEN', label: 'Todoist token', group: 'Planner and Ops', required: true, use: 'The Planner, the Home Top 3, approvals and the Ops health checks.' },
  { name: 'GCAL_ICS_URLS', label: 'Google Calendar feeds', group: 'Planner and Ops', required: true, use: 'Calendar events on the Planner and Home.' },
  { name: 'GITHUB_TOKEN', label: 'GitHub token', group: 'Planner and Ops', required: true, use: 'Reliable project cards on Ops (without it GitHub allows 60 calls an hour).' },
  // Google server access
  { name: 'GOOGLE_CLIENT_ID', label: 'Google client ID (server)', group: 'Google Drive and Calendar', required: true, use: 'Approvals and the audit log write to Drive and Calendar with it.' },
  { name: 'GOOGLE_CLIENT_SECRET', label: 'Google client secret', group: 'Google Drive and Calendar', required: true, use: 'Goes with the server client ID.' },
  { name: 'GOOGLE_REFRESH_TOKEN', label: 'Google refresh token', group: 'Google Drive and Calendar', required: true, use: 'Lets the server act for you in Drive and Calendar.' },
  // Private Drive file ids. readsEnv: false until Cortex reads them from Vercel (the change that moves them out of
  // config.js, PR #63, sets it to true); until then the app uses config.js even when the variable is set.
  { name: 'CORTEX_FINANCE_SHEET_ID', readsEnv: false, label: 'Finance sheet ID', group: 'Your Drive files', required: true, use: 'Finances and the Home Money panel.', valid: googleId, invalid: 'not a Google file id (paste only the id, not the link)', repo: { key: 'financeSheetId', check: googleId } },
  { name: 'CORTEX_BRAIN_FOLDER_ID', readsEnv: false, label: 'Second Brain folder ID', group: 'Your Drive files', required: true, use: 'The Second Brain on Home, Vault and Ops.', valid: googleId, invalid: 'not a Google file id (paste only the id, not the link)', repo: { key: 'brainFolderId', check: googleId } },
  { name: 'CORTEX_RULES_DOC_ID', readsEnv: false, label: 'Rules index doc ID', group: 'Your Drive files', required: true, use: 'The Rules index quick link.', valid: googleId, invalid: 'not a Google file id (paste only the id, not the link)', repo: { launcher: 'Rules index' } },
  { name: 'CORTEX_ABOUT_DOC_ID', readsEnv: false, label: 'About me doc ID', group: 'Your Drive files', required: true, use: 'The About me quick link.', valid: googleId, invalid: 'not a Google file id (paste only the id, not the link)', repo: { launcher: 'About me' } },
  // Checks
  { name: 'SETTINGS_CHECK_TOKEN', label: 'Settings check token', group: 'Checks', required: false, use: 'Lets the CI pipeline read this page\'s states after each production deploy. Same value as the GitHub secret of the same name.', valid: long, invalid: 'shorter than the 32 characters it needs' },
];

export const GROUPS = [...new Set(SETTINGS.map((s) => s.group))];

/**
 * Which settings are set in the environment, as "set", "unset" or "invalid" (set but unusable). Never a value.
 * @param {Record<string, string | undefined>} env
 * @returns {Record<string, SettingFlag>}
 */
export function envFlags(env) {
  /** @type {Record<string, SettingFlag>} */
  const flags = {};
  for (const s of SETTINGS) {
    const v = String(env[s.name] ?? '').trim();
    flags[s.name] = !v ? 'unset' : s.valid && !s.valid(v) ? 'invalid' : 'set';
  }
  return flags;
}

/**
 * Whether the public config.js (window.CORTEX_CONFIG, or the same object read in CI) holds a usable value for this
 * setting. Only true or false comes out.
 * @param {SettingDef} s
 * @param {Record<string, any> | null | undefined} cfg
 */
export function repoHas(s, cfg) {
  if (!s.repo || !cfg) return false;
  if (s.repo.key) {
    const v = String(cfg[s.repo.key] ?? '').trim();
    return !!v && (!s.repo.check || s.repo.check(v));
  }
  if (s.repo.launcher) {
    const link = (Array.isArray(cfg.launchers) ? cfg.launchers : []).find((l) => l?.label === s.repo?.launcher);
    const m = /\/d\/([A-Za-z0-9_-]+)/.exec(String(link?.url ?? ''));
    return !!m && googleId(m[1]);
  }
  return false;
}

/**
 * One row per setting with its state:
 *   private  set in Vercel (repoCopy: config.js still holds a copy too; readsEnv false: Cortex doesn't read the
 *            variable yet and still uses config.js)
 *   repo     not in Vercel; Cortex gets it from the public config.js
 *   invalid  set in Vercel but unusable (reason says why, never the value)
 *   missing  a required setting that is nowhere
 *   optional an optional setting that isn't set
 * @param {Record<string, SettingFlag>} flags from envFlags() on the server
 * @param {Record<string, any> | null | undefined} cfg config.js
 * @returns {SettingRow[]}
 */
export function settingRows(flags, cfg) {
  return SETTINGS.map((s) => {
    const flag = flags[s.name] ?? 'unset';
    const inRepo = repoHas(s, cfg);
    /** @type {SettingRow['state']} */
    const state = flag === 'set' ? 'private' : flag === 'invalid' ? 'invalid' : inRepo ? 'repo' : s.required ? 'missing' : 'optional';
    return {
      name: s.name, label: s.label, group: s.group, use: s.use, required: s.required, state,
      repoCopy: flag === 'set' && inRepo,
      readsEnv: s.readsEnv !== false,
      reason: flag === 'invalid' ? (s.invalid || 'not usable') : '',
    };
  });
}

/** Counts per state, for a one-line summary. @param {SettingRow[]} rows */
export function summarize(rows) {
  /** @type {Record<SettingRow['state'], number>} */
  const n = { private: 0, repo: 0, invalid: 0, missing: 0, optional: 0 };
  for (const r of rows) n[r.state]++;
  return n;
}
