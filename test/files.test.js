// The owner's Drive file ids: not in the public config.js, served only to a signed-in request by /api/files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GET, privateFiles, FILE_VARS } from "../api/files.js";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const IDS = { CORTEX_FINANCE_SHEET_ID: "sheet_ID-0123456789", CORTEX_BRAIN_FOLDER_ID: "folderID0123456789", CORTEX_RULES_DOC_ID: "rulesDoc0123456789", CORTEX_ABOUT_DOC_ID: "aboutDoc0123456789" };

async function withEnv(vars, fn) {
  const saved = { ...process.env };
  try {
    for (const k of [...Object.values(FILE_VARS), "DASH_KEY", "ALLOWED_EMAIL", "SESSION_SECRET", "GOOGLE_SIGNIN_CLIENT_ID", "ALLOW_DASH_KEY"]) delete process.env[k];
    Object.assign(process.env, vars);
    return await fn();
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
}
const ask = (key) => GET(new Request("https://x/api/files", { headers: key ? { "x-dash-key": key } : {} }));

test("config.js, which anyone can load, holds no Drive file ids and no sheet tab map", () => {
  const cfg = read("config.js");
  assert.ok(!/financeSheetTabs|financeSheetId|brainFolderId/.test(cfg));
  assert.ok(!/drive\.google\.com\/(file|drive\/folders)/.test(cfg));
  // The only long id left is the Google OAuth client id, which every sign-in sends to Google in the open anyway.
  const longIds = (cfg.match(/[-\w]{25,}/g) || []).filter((s) => /\d/.test(s));
  for (const id of longIds) assert.match(id, /^\d+-[a-z0-9]+$/, `config.js still has an id: ${id.slice(0, 4)}...`);
});

test("/api/files needs sign-in and never caches the ids", async () => {
  await withEnv({ DASH_KEY: "k", ...IDS }, async () => {
    assert.equal((await ask()).status, 401);
    assert.equal((await ask("wrong")).status, 401);
    const res = await ask("k");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), { files: { financeSheet: IDS.CORTEX_FINANCE_SHEET_ID, brainFolder: IDS.CORTEX_BRAIN_FOLDER_ID, rulesDoc: IDS.CORTEX_RULES_DOC_ID, aboutDoc: IDS.CORTEX_ABOUT_DOC_ID }, missing: [] });
  });
});

test("/api/files names what is missing, and answers 503 when nothing is set up", async () => {
  await withEnv({ DASH_KEY: "k" }, async () => {
    const res = await ask("k");
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.match(body.error, /CORTEX_FINANCE_SHEET_ID, CORTEX_BRAIN_FOLDER_ID, CORTEX_RULES_DOC_ID, CORTEX_ABOUT_DOC_ID/);
    assert.deepEqual(Object.values(body.files), [null, null, null, null]);
  });
  await withEnv({ DASH_KEY: "k", CORTEX_BRAIN_FOLDER_ID: IDS.CORTEX_BRAIN_FOLDER_ID }, async () => {
    const body = await (await ask("k")).json();
    assert.equal(body.files.brainFolder, IDS.CORTEX_BRAIN_FOLDER_ID);
    assert.equal(body.files.financeSheet, null);
    assert.deepEqual(body.missing, ["CORTEX_FINANCE_SHEET_ID", "CORTEX_RULES_DOC_ID", "CORTEX_ABOUT_DOC_ID"]);
  });
});

test("a value that isn't a bare Drive id (a pasted link, spaces, quotes) counts as not set", () => {
  const { files, missing } = privateFiles({
    CORTEX_FINANCE_SHEET_ID: "https://docs.google.com/spreadsheets/d/abc/edit", CORTEX_BRAIN_FOLDER_ID: "  folderID0123456789  ",
    CORTEX_RULES_DOC_ID: "short", CORTEX_ABOUT_DOC_ID: 'id"><script>',
  });
  assert.equal(files.brainFolder, "folderID0123456789", "surrounding spaces are trimmed");
  assert.deepEqual(missing, ["CORTEX_FINANCE_SHEET_ID", "CORTEX_RULES_DOC_ID", "CORTEX_ABOUT_DOC_ID"]);
});
