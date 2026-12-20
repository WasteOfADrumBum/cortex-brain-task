// Settings tab: which settings are set in Vercel, from config.js or missing (src/settings-lib.js, /api/settings,
// scripts/check-settings.mjs). Names and states only: no value, length or part of a value may come out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { SETTINGS, envFlags, settingRows, repoHas, summarize } from "../src/settings-lib.js";
import { CONNECTIONS } from "../src/setup-lib.js";
import { GET, checkTokenOk } from "../api/settings.js";

const by = (rows) => Object.fromEntries(rows.map((r) => [r.name, r]));
const ID = "1AbCdEfGhIjKlMnOpQrStUv";
const CLIENT = "123-abc.apps.googleusercontent.com";
const LONG = "x".repeat(40);

test("every Connections variable and the #63 file ids are declared once", () => {
  const names = SETTINGS.map((s) => s.name);
  assert.equal(new Set(names).size, names.length, "a setting is declared twice");
  for (const v of CONNECTIONS.flatMap((c) => c.vars)) assert.ok(names.includes(v), `${v} not declared`);
  for (const v of ["ALLOWED_EMAIL", "SESSION_SECRET", "ALLOW_DASH_KEY", "GOOGLE_SIGNIN_CLIENT_ID", "CORTEX_FINANCE_SHEET_ID", "CORTEX_BRAIN_FOLDER_ID", "CORTEX_RULES_DOC_ID", "CORTEX_ABOUT_DOC_ID"]) assert.ok(names.includes(v), `${v} not declared`);
});

test("envFlags: blank is unset, a bad format is invalid, never a value", () => {
  const f = envFlags({ TODOIST_TOKEN: "t", GCAL_ICS_URLS: "  ", SESSION_SECRET: "short", GOOGLE_SIGNIN_CLIENT_ID: "nope", CORTEX_FINANCE_SHEET_ID: `https://docs.google.com/d/${ID}/edit` });
  assert.equal(f.TODOIST_TOKEN, "set");
  assert.equal(f.GCAL_ICS_URLS, "unset");
  assert.equal(f.SESSION_SECRET, "invalid");
  assert.equal(f.GOOGLE_SIGNIN_CLIENT_ID, "invalid");
  assert.equal(f.CORTEX_FINANCE_SHEET_ID, "invalid", "a pasted link is not an id");
  assert.equal(envFlags({ SESSION_SECRET: LONG, GOOGLE_SIGNIN_CLIENT_ID: CLIENT }).SESSION_SECRET, "set");
  assert.deepEqual(new Set(Object.values(envFlags({ TODOIST_TOKEN: "secret-value" }))), new Set(["set", "unset"]));
});

test("rows: private, from the repo, missing, invalid and optional", () => {
  const cfg = { googleClientId: CLIENT, financeSheetId: ID, brainFolderId: "", launchers: [{ label: "Rules index", url: `https://drive.google.com/file/d/${ID}/view` }, { label: "About me", url: "https://example.com/" }] };
  const rows = by(settingRows(envFlags({ TODOIST_TOKEN: "t", CORTEX_FINANCE_SHEET_ID: ID, SESSION_SECRET: "short" }), cfg));
  assert.equal(rows.TODOIST_TOKEN.state, "private");
  assert.equal(rows.CORTEX_FINANCE_SHEET_ID.state, "private");
  assert.equal(rows.CORTEX_FINANCE_SHEET_ID.repoCopy, true);
  assert.equal(rows.CORTEX_FINANCE_SHEET_ID.readsEnv, false, "Cortex still reads config.js for the file ids until #63");
  assert.equal(rows.CORTEX_RULES_DOC_ID.state, "repo");
  assert.equal(rows.CORTEX_ABOUT_DOC_ID.state, "missing");
  assert.equal(rows.CORTEX_BRAIN_FOLDER_ID.state, "missing");
  assert.equal(rows.SESSION_SECRET.state, "invalid");
  assert.match(rows.SESSION_SECRET.reason, /32 characters/, "reason describes the rule, not the value");
  assert.equal(rows.GOOGLE_SIGNIN_CLIENT_ID.state, "missing", "the server never falls back to config.js for sign-in");
  assert.equal(rows.DASH_KEY.state, "optional");
  assert.equal(rows.TODOIST_TOKEN.readsEnv, true);
  const n = summarize(Object.values(rows));
  assert.equal(n.private + n.repo + n.invalid + n.missing + n.optional, SETTINGS.length);
  assert.equal(repoHas(SETTINGS.find((s) => s.name === "CORTEX_RULES_DOC_ID"), null), false);
});

test("/api/settings: signed in or dashboard key, or the CI token; names and states only", async () => {
  const saved = { ...process.env };
  try {
    for (const s of SETTINGS) delete process.env[s.name];
    Object.assign(process.env, { DASH_KEY: "k", TODOIST_TOKEN: "todoist-secret-value", GITHUB_TOKEN: "gh-secret-value" });
    const ask = (headers = {}) => GET(new Request("https://x/api/settings", { headers }));
    assert.equal((await ask()).status, 401);
    assert.equal((await ask({ "x-dash-key": "wrong" })).status, 401);
    const res = await ask({ "x-dash-key": "k" });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const text = await res.text();
    assert.ok(!text.includes("secret-value") && !text.includes('"k"'), "values stay on the server");
    const { flags } = JSON.parse(text);
    assert.equal(flags.TODOIST_TOKEN, "set");
    assert.equal(flags.GCAL_ICS_URLS, "unset");
    assert.equal(flags.DASH_KEY, "set");
    // CI token: refused until it is set (and long enough), then opens only this route.
    assert.equal((await ask({ authorization: `Bearer ${LONG}` })).status, 401);
    process.env.SETTINGS_CHECK_TOKEN = "too-short";
    assert.equal((await ask({ authorization: "Bearer too-short" })).status, 401);
    process.env.SETTINGS_CHECK_TOKEN = LONG;
    assert.equal(checkTokenOk(new Request("https://x", { headers: { authorization: `Bearer ${LONG}` } })), true);
    assert.equal((await ask({ authorization: `Bearer ${LONG}x` })).status, 401);
    const ok = await ask({ authorization: `Bearer ${LONG}` });
    assert.equal(ok.status, 200);
    assert.ok(!(await ok.text()).includes(LONG), "the token is never echoed");
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
});

test("the CI settings check passes on this repo and prints no values", () => {
  const out = execFileSync(process.execPath, ["scripts/check-settings.mjs"], { cwd: new URL("../", import.meta.url).pathname, encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "", GITHUB_STEP_SUMMARY: "" } });
  assert.match(out, /Settings check passed/);
  const cfg = readFileSync(new URL("../config.js", import.meta.url), "utf8");
  for (const id of cfg.match(/[A-Za-z0-9_-]{25,}/g) || []) assert.ok(!out.includes(id), "an id from config.js was printed");
});

test("the Settings page is linked from Ops and shows state in words", () => {
  const html = readFileSync(new URL("../settings.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.match(readFileSync(new URL("../ops.html", import.meta.url), "utf8"), /href="\/settings"/);
  assert.match(html, /<h1>Settings<\/h1>/);
  assert.match(js, /scope="col"/);
  for (const w of ["Set privately", "From the repo", "Missing", "Set, but not usable", "Optional, not set"]) assert.ok(js.includes(w), `no "${w}"`);
});
