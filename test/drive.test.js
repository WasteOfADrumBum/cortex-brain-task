// Checks for the browser sign-in in drive.js: how Google's answer is read back from the address. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../drive.js", import.meta.url), "utf8");
const SCOPE = "https://www.googleapis.com/auth/drive.readonly";

// Loads drive.js the way a page does, with a hash in the address and a pending sign-in for this tab.
function load({ hash = "", pending = null, path = "/", stored = {}, fetch = undefined } = {}) {
  const local = new Map(Object.entries(stored)), session = new Map();
  if (pending) session.set("cortex.drive.pending", JSON.stringify(pending));
  const calls = { replaced: null, history: null, assigned: null };
  const storage = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
  const ctx = {
    window: { CORTEX_CONFIG: { googleClientId: "id.apps.googleusercontent.com" } },
    location: { hash, pathname: path, search: "", origin: "https://cortex.example", replace: (u) => { calls.replaced = u; }, assign: (u) => { calls.assigned = u; } },
    history: { replaceState: (_s, _t, u) => { calls.history = u; } },
    localStorage: storage(local), sessionStorage: storage(session), URLSearchParams, Date, JSON, crypto: globalThis.crypto, atob,
    ...(fetch ? { fetch } : {}),
  };
  vm.runInNewContext(`${code}\nthis.Drive = Drive;`, ctx);
  return { Drive: ctx.Drive, local, session, calls };
}

test("a good answer signs in, clears the address and returns to the starting page", async () => {
  const hash = `#state=abc&access_token=tok&expires_in=3599&scope=${encodeURIComponent(SCOPE)}`;
  const { Drive, local, session, calls } = load({ hash, pending: { state: "abc", path: "/vault" } });
  assert.equal(calls.history, "/");
  assert.equal(calls.replaced, "/vault");
  assert.equal(session.has("cortex.drive.pending"), false);
  assert.equal(JSON.parse(local.get("cortex.drive.session")).token, "tok");
  assert.equal(await Drive.init(() => {}), "linked");
});

test("an answer this tab didn't ask for is ignored", async () => {
  const hash = `#state=other&access_token=tok&scope=${encodeURIComponent(SCOPE)}`;
  const { Drive, local } = load({ hash, pending: { state: "abc", path: "/" } });
  assert.equal(local.has("cortex.drive.session"), false);
  assert.equal(await Drive.init(() => {}), "error");
  assert.match(Drive.error(), /didn't start from this tab/);
});

test("Google's errors are shown in plain words", async () => {
  const { Drive } = load({ hash: "#state=abc&error=access_denied", pending: { state: "abc", path: "/" } });
  assert.equal(await Drive.init(() => {}), "error");
  assert.match(Drive.error(), /cancelled/);
});

test("a token without Drive read access is refused", () => {
  const { Drive } = load();
  const r = Drive.readReturn("#state=a&access_token=t&scope=email", { state: "a", path: "/" }, 0);
  assert.match(r.error, /read access to Drive/);
});

test("the return path stays on this site", () => {
  const { Drive } = load();
  const r = Drive.readReturn(`#state=a&access_token=t&scope=${encodeURIComponent(SCOPE)}`, { state: "a", path: "//evil.example" }, 0);
  assert.equal(r.path, "/");
});

test("no answer in the address leaves the page alone", async () => {
  const { Drive, calls } = load({ hash: "#main" });
  assert.equal(calls.history, null);
  assert.equal(await Drive.init(() => {}), "ready");
});

test("pages no longer load Google's popup sign-in script", () => {
  for (const page of ["index", "vault", "planner", "briefing", "news", "finances", "ops"]) {
    assert.doesNotMatch(readFileSync(new URL(`../${page}.html`, import.meta.url), "utf8"), /gsi\/client/, page);
  }
});

// An ID token as Google sends it in the address: only the nonce in the middle part matters to the page.
const fakeIdToken = (nonce) => `h.${Buffer.from(JSON.stringify({ nonce, email: "owner@example.com" })).toString("base64url")}.sig`;

test("with the server's sign-in on, signing in also asks Google for an ID token with a nonce", () => {
  const { Drive, session, calls } = load({ stored: { "cortex.session.enabled": "1" } });
  Drive.signIn();
  const url = new URL(calls.assigned);
  assert.equal(url.searchParams.get("response_type"), "token id_token");
  assert.equal(url.searchParams.get("scope"), `openid email ${SCOPE}`);
  const pending = JSON.parse(session.get("cortex.drive.pending"));
  assert.ok(pending.nonce && url.searchParams.get("nonce") === pending.nonce);
});

test("with the server's sign-in off, signing in asks for the Drive token only, as before", () => {
  const { Drive, calls } = load();
  Drive.signIn();
  const url = new URL(calls.assigned);
  assert.equal(url.searchParams.get("response_type"), "token");
  assert.equal(url.searchParams.get("scope"), SCOPE);
  assert.equal(url.searchParams.has("nonce"), false);
});

test("an ID token with this tab's nonce goes to /api/session before the page moves on; Drive.api waits for it", async () => {
  const posts = [];
  const fetch = async (url, init = {}) => {
    posts.push({ url, method: init.method || "GET", body: init.body, credentials: init.credentials, headers: init.headers });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  const id = fakeIdToken("n1");
  const hash = `#state=abc&access_token=tok&id_token=${id}&expires_in=3599&scope=${encodeURIComponent(`openid email ${SCOPE}`)}`;
  const { Drive, calls } = load({ hash, pending: { state: "abc", path: "/vault", nonce: "n1" }, fetch, stored: { dashKey: "old-key" } });
  assert.equal(calls.replaced, null, "doesn't leave before the session is set");
  await Drive.api("/api/tasks");
  assert.equal(calls.replaced, "/vault");
  assert.deepEqual(posts.map((p) => `${p.method} ${p.url}`), ["POST /api/session", "GET /api/tasks"]);
  assert.equal(JSON.parse(posts[0].body).credential, id);
  assert.equal(posts[1].credentials, "same-origin");
  assert.equal(posts[1].headers["x-dash-key"], "old-key", "the saved key still goes along during the move");
});

test("an ID token with another nonce is never sent to the server", async () => {
  const posts = [];
  const fetch = async (url, init = {}) => { posts.push(url); return new Response("{}"); };
  const hash = `#state=abc&access_token=tok&id_token=${fakeIdToken("evil")}&scope=${encodeURIComponent(SCOPE)}`;
  const { Drive } = load({ hash, pending: { state: "abc", path: "/", nonce: "n1" }, fetch });
  assert.equal(Drive.readReturn(hash, { state: "abc", path: "/", nonce: "n1" }, 0).idToken, undefined);
  await Drive.api("/api/tasks");
  assert.deepEqual(posts, ["/api/tasks"]);
});

test("a route that wants Google sign-in (and no longer the key) gets a sign-in message; a key-only answer doesn't", async () => {
  let answer = { error: "Sign in with Google to continue", signIn: true, dashKey: false };
  const fetch = async () => new Response(JSON.stringify(answer), { status: 401 });
  const { Drive } = load({ fetch });
  await Drive.api("/api/tasks");
  assert.equal(Drive.signInText("see your tasks"), "Sign in with Google (top bar) to see your tasks.");
  answer = { error: "Sign in with Google, or enter your dashboard key", signIn: true, dashKey: true };
  await Drive.api("/api/tasks");
  assert.equal(Drive.signInText("see your tasks"), "", "while the key still works, pages keep their key form");
});
