// Accessibility check: serves this folder the way Vercel does (test/routes.js reads vercel.json), opens every
// /demo tab in Chromium and runs axe-core with the WCAG 2.0-2.2 A and AA rules. The demo uses sample data and
// needs no sign-in, so it covers every tab's real markup. Exits 1 on any violation, any script error on a page or
// anything the Content-Security-Policy blocks.
// Usage: npm run check:a11y   (CI installs Chromium with `npx playwright install --with-deps chromium`)
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { router } from "../test/routes.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const route = router(root);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
const server = createServer((req, res) => {
  const hit = route(req.url);
  if (hit.location) { res.writeHead(hit.status, { location: hit.location, ...hit.headers }); return res.end(); }
  if (!hit.file) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(hit.file)] || "application/octet-stream", ...hit.headers });
  res.end(readFileSync(path.join(root, hit.file)));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;
const axeSource = readFileSync(path.join(root, "node_modules/axe-core/axe.min.js"), "utf8");

const pages = ["/demo", ...["planner", "finances", "news", "vault", "ops", "briefing", "settings"].map((t) => `/demo/${t}`), "/privacy"];
const browser = await chromium.launch();
let failed = 0;
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    /** @type {string[]} */
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // The pages run under the same Content-Security-Policy as on Vercel (test/routes.js sends vercel.json's headers),
    // so anything the policy blocks, like an inline script, is recorded and fails the check too.
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => {
        // @ts-ignore a list kept on the page for the check below
        (window.__csp ||= []).push(`${e.violatedDirective} blocked ${e.blockedURI || "inline code"}`);
      });
    });
    /** Runs axe on the page as it is now and prints the result under `label`. */
    const scan = async (/** @type {string} */ label) => {
      // @ts-ignore set by the init script above
      errors.push(...(await page.evaluate(() => window.__csp || [])).map((m) => `CSP: ${m}`));
      // Injected through the DevTools protocol, which the page's script policy doesn't apply to (a <script> tag
      // with inline code would be blocked by script-src 'self').
      await page.evaluate(`${axeSource}\n;undefined`);
      const { violations } = await page.evaluate(() =>
        // @ts-ignore axe is injected above
        window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
      // A script error can leave a tab half drawn and still pass axe, so it fails the check too.
      if (errors.length) { failed += errors.length; console.log(`FAIL ${label}: script error: ${errors.join("; ")}`); }
      if (!violations.length) { if (!errors.length) console.log(`ok   ${label}`); return; }
      failed += violations.length;
      console.log(`FAIL ${label}`);
      for (const v of violations) console.log(`  ${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("\n    ")}`);
    };
    for (const p of pages) {
      errors.length = 0;
      await page.goto(base + p, { waitUntil: "networkidle" });
      await scan(`${p} at ${viewport.width}px`);
      if (p === "/demo/finances") {
        // The what-if result and its error message only exist after the form is used, so check both states too.
        errors.length = 0;
        await page.click("#whatif-form button[type=submit]");
        await scan(`${p} what-if error at ${viewport.width}px`);
        errors.length = 0;
        await page.fill("#wi-amount", "1,250");
        await page.check("#whatif-form input[name=when][value=monthly]");
        await page.check("#whatif-form input[name=from][value=savings]");
        await page.check("#wi-need");
        await page.click("#whatif-form button[type=submit]");
        await page.waitForSelector("#fin-whatif table");
        await scan(`${p} what-if result at ${viewport.width}px`);
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
