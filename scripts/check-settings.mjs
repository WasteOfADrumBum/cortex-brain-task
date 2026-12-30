// Checks Cortex's settings in CI, by name and state only (never a value).
//
//   node scripts/check-settings.mjs            static check (every pull request and push, in the CI test job)
//   node scripts/check-settings.mjs --live URL  also asks the deployed site which settings are set in Vercel
//
// Static: every variable the server code reads is declared in src/settings-lib.js and documented in .env.example,
// every Connections variable is declared, and for each setting it reports whether the public config.js still holds
// a value (a warning: that value is public). Fails only on an undeclared or undocumented name.
// Live: GET <URL>/api/settings with `Authorization: Bearer $SETTINGS_CHECK_TOKEN`, combined with config.js the same way
// the Settings tab does it. Without the token it says so and exits 0 (skipped). Fails when a required setting is
// missing or a set value is not usable.
import { readFileSync, readdirSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { SETTINGS, settingRows, repoHas, summarize } from "../src/settings-lib.js";
import { CONNECTIONS } from "../src/setup-lib.js";

const root = new URL("../", import.meta.url).pathname;
const read = (f) => readFileSync(join(root, f), "utf8");
const gha = !!process.env.GITHUB_ACTIONS;
const declared = new Set(SETTINGS.map((s) => s.name));
let failed = 0;
const fail = (msg) => { failed++; console.log(gha ? `::error::${msg}` : `FAIL ${msg}`); };
const warn = (msg) => console.log(gha ? `::warning::${msg}` : `warn ${msg}`);
const summary = (md) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`); };

// ---------- Every name the server reads is declared ----------
const files = (dir) => readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && /\.(m?js|ts)$/.test(d.name) && !d.name.endsWith(".d.ts"))
  .map((d) => join(d.parentPath ?? d.path, d.name).slice(root.length));
const used = new Set();
for (const f of [...files("api"), ...files("src")]) {
  if (f.startsWith("src/demo/")) continue; // sample data, not the server
  const text = read(f);
  for (const m of text.matchAll(/\b(?:process\.)?env(?:\.([A-Z][A-Z0-9_]+)|\[\s*['"]([A-Z][A-Z0-9_]+)['"]\s*\])/g)) used.add(m[1] || m[2]);
}
for (const v of CONNECTIONS.flatMap((c) => c.vars)) used.add(v);
for (const v of [...used].sort()) if (!declared.has(v)) fail(`${v} is read by the server but not declared in src/settings-lib.js`);

// ---------- Every declared name is documented ----------
const example = read(".env.example");
for (const s of SETTINGS) if (!new RegExp(`^${s.name}=`, "m").test(example)) fail(`${s.name} is declared but missing from .env.example`);

// ---------- What the public config.js holds ----------
const sandbox = { window: {} };
vm.runInNewContext(read("config.js"), sandbox, { filename: "config.js" });
const cfg = sandbox.window.CORTEX_CONFIG || {};
console.log("\nSettings (static view; CI can't see Vercel):");
const staticRows = SETTINGS.map((s) => {
  const inRepo = repoHas(s, cfg);
  const where = inRepo ? "config.js has a value (public)" : s.repo ? "not in config.js" : "Vercel only";
  if (inRepo) warn(`${s.label} (${s.name}) still comes from the public config.js; set it in Vercel${s.readsEnv === false ? "; config.js can drop it once Cortex reads it from Vercel" : " and remove it from config.js"}`);
  console.log(`  ${inRepo ? "!" : "-"} ${s.label.padEnd(28)} ${s.name.padEnd(26)} ${where}`);
  return `| ${s.label} | \`${s.name}\` | ${inRepo ? "⚠️ " : ""}${where} |`;
});
summary(["### Cortex settings (static)", "", "| Setting | Name | In the repo |", "| --- | --- | --- |", ...staticRows, ""].join("\n"));

// ---------- Live ----------
const i = process.argv.indexOf("--live");
if (i > -1) {
  const base = String(process.argv[i + 1] || "").replace(/\/$/, "");
  const token = String(process.env.SETTINGS_CHECK_TOKEN || "").trim();
  if (!/^https:\/\//.test(base)) fail("--live needs an https:// address");
  else if (!token) {
    console.log("\nLive check skipped: the SETTINGS_CHECK_TOKEN secret isn't set in GitHub.");
    summary("Live check skipped: add the `SETTINGS_CHECK_TOKEN` secret in GitHub and the same value in Vercel to turn it on.\n");
  } else {
    let res = null, body = null;
    try { res = await fetch(`${base}/api/settings`, { headers: { authorization: `Bearer ${token}` } }); } catch { /* network */ }
    try { body = await res?.json(); } catch { /* not JSON */ }
    if (!res || !res.ok || !body?.flags) fail(`Live check couldn't read ${base}/api/settings (${res ? `HTTP ${res.status}` : "no answer"})`);
    else {
      const rows = settingRows(body.flags, cfg);
      const word = { private: "✓ Set privately", repo: "! From the repo", invalid: "✕ Set, but not usable", missing: "✕ Missing", optional: "– Optional, not set" };
      console.log(`\nSettings on ${base}:`);
      for (const r of rows) {
        console.log(`  ${word[r.state].padEnd(22)} ${r.label.padEnd(28)} ${r.name}`);
        if (r.state === "missing") fail(`${r.label} (${r.name}) is missing on the live site`);
        if (r.state === "invalid") fail(`${r.label} (${r.name}) is set in Vercel but ${r.reason}`);
        if (r.state === "repo") warn(`${r.label} (${r.name}) comes from the public config.js on the live site`);
      }
      const n = summarize(rows);
      summary(["### Cortex settings (live)", "", `${n.private} set privately, ${n.repo} from the repo, ${n.missing + n.invalid} missing or not usable, ${n.optional} optional and not set.`, "",
        "| Setting | Name | Status |", "| --- | --- | --- |", ...rows.map((r) => `| ${r.label} | \`${r.name}\` | ${word[r.state]} |`), ""].join("\n"));
    }
  }
}

console.log(failed ? `\n${failed} problem(s).` : "\nSettings check passed.");
process.exit(failed ? 1 : 0);
