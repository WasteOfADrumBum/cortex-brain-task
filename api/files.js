// GET /api/files -> { files: { financeSheet, brainFolder, rulesDoc, aboutDoc }, missing: [variable names] }
// The ids of the owner's own Google Drive files, kept out of the public code (config.js is served to anyone) and
// given only to a signed-in request. A file whose variable isn't set comes back as null and its variable is named
// in `missing`, so the page can say what to set up; with none set the answer is 503. Never cached.
// Env: CORTEX_FINANCE_SHEET_ID, CORTEX_BRAIN_FOLDER_ID, CORTEX_RULES_DOC_ID, CORTEX_ABOUT_DOC_ID, plus sign-in
// (api/_session.js).
import { authorize } from './_session.js';

/** Which variable holds each file's id. */
export const FILE_VARS = {
  financeSheet: 'CORTEX_FINANCE_SHEET_ID',
  brainFolder: 'CORTEX_BRAIN_FOLDER_ID',
  rulesDoc: 'CORTEX_RULES_DOC_ID',
  aboutDoc: 'CORTEX_ABOUT_DOC_ID',
};

// Google file and folder ids are letters, digits, "-" and "_". Anything else is treated as not set, so a pasted URL
// or stray character never ends up inside a link or an API call.
const ID = /^[A-Za-z0-9_-]{10,128}$/;

const json = (/** @type {unknown} */ body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** The configured ids (null when unset or malformed) and the variables still missing. */
export function privateFiles(env = process.env) {
  /** @type {Record<string, string | null>} */
  const files = {};
  /** @type {string[]} */
  const missing = [];
  for (const [name, variable] of Object.entries(FILE_VARS)) {
    const value = String(env[variable] ?? '').trim();
    files[name] = ID.test(value) ? value : null;
    if (!files[name]) missing.push(variable);
  }
  return { files, missing };
}

export async function GET(/** @type {Request} */ request) {
  const denied = authorize(request);
  if (denied) return denied;
  const { files, missing } = privateFiles();
  if (missing.length === Object.keys(FILE_VARS).length) {
    return json({ error: `Your Drive file ids aren't set up yet: add ${missing.join(', ')} in Vercel`, files, missing }, 503);
  }
  return json({ files, missing });
}
