// The script policy: every page is served with script-src 'self' and nothing looser, and no page relies on inline
// code that the policy would block (an inline <script>, an on* attribute or a javascript: link). CI's axe run
// (scripts/axe-check.mjs) loads every /demo tab under the same policy and fails on anything it blocks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { router } from "./routes.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const route = router(root);
const pages = readdirSync(root).filter((f) => f.endsWith(".html"));

test("every route is served with script-src 'self' and no inline or eval allowance", () => {
  for (const p of ["/", "/planner", "/finances", "/news", "/vault", "/ops", "/briefing", "/settings", "/privacy", "/demo", "/demo/planner", "/demo/settings", "/config.js"]) {
    const csp = route(p).headers["Content-Security-Policy"] || "";
    const script = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src "));
    assert.equal(script, "script-src 'self'", `${p} has ${script || "no script-src"}`);
    for (const d of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'"]) assert.ok(csp.includes(d), `${p} lost ${d}`);
  }
  assert.ok(route("/").headers["Content-Security-Policy"].includes("frame-src 'self' https://open.spotify.com"), "Home keeps its Spotify frame");
});

test("no page has inline scripts, inline event handlers or javascript: links", () => {
  for (const f of pages) {
    const html = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    for (const tag of html.match(/<script\b[^>]*>/gi) || []) assert.match(tag, /\ssrc="\/[^"]+"/, `${f}: inline <script> ${tag}`);
    assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=/i.test(html), `${f} has an inline event handler`);
    assert.ok(!/javascript:/i.test(html), `${f} has a javascript: link`);
  }
});
