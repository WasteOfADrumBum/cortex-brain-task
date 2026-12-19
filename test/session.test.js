// Server-side sign-in (api/_session.js, api/session.js): Google ID token checks against a locally made RSA key and a
// mocked key list, the signed session cookie, and the guard every /api route runs first. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  authorize, cookieValue, COOKIE, dashKeyAllowed, readSession, resetKeyCache, sessionSettings, signSession, verifyGoogleIdToken, JWKS_URL,
} from "../api/_session.js";
import * as sessionRoute from "../api/session.js";
import { GET as setupGET } from "../api/setup.js";

const CLIENT = "client-123.apps.googleusercontent.com";
const EMAIL = "owner@example.com";
const SECRET = "s".repeat(40);
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
const sec = Math.floor(NOW / 1000);

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "key-1", alg: "RS256", use: "sig" };
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function idToken(claims = {}, { header = {}, key = privateKey } = {}) {
  const h = b64({ alg: "RS256", kid: "key-1", typ: "JWT", ...header });
  const p = b64({ iss: "https://accounts.google.com", aud: CLIENT, email: EMAIL, email_verified: true, iat: sec - 10, exp: sec + 3600, nonce: "n", ...claims });
  return `${h}.${p}.${sign("RSA-SHA256", Buffer.from(`${h}.${p}`), key).toString("base64url")}`;
}
const keys = async () => [jwk];
const check = (token, extra = {}) => verifyGoogleIdToken(token, { clientId: CLIENT, emails: [EMAIL], now: NOW, keys, ...extra });

const ENV = { ALLOWED_EMAIL: EMAIL, SESSION_SECRET: SECRET, GOOGLE_SIGNIN_CLIENT_ID: CLIENT };
const req = (headers = {}, path = "/api/setup") => new Request(`https://x${path}`, { headers });
const cookieFor = (email = EMAIL, now = NOW) => `${COOKIE}=${signSession(email, SECRET, now).value}`;

async function withEnv(vars, fn) {
  const saved = { ...process.env };
  try {
    for (const k of ["ALLOWED_EMAIL", "SESSION_SECRET", "GOOGLE_SIGNIN_CLIENT_ID", "ALLOW_DASH_KEY", "DASH_KEY"]) delete process.env[k];
    Object.assign(process.env, vars);
    return await fn();
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
}

test("a Google ID token signed by Google's key, for this client and the allowed email, is accepted", async () => {
  assert.deepEqual(await check(idToken()), { ok: true, email: EMAIL });
  assert.deepEqual(await check(idToken({ email: "Owner@Example.com" })), { ok: true, email: EMAIL }, "email case doesn't matter");
  assert.deepEqual(await check(idToken({ email_verified: "true" })), { ok: true, email: EMAIL });
  assert.deepEqual(await check(idToken({ iss: "accounts.google.com" })), { ok: true, email: EMAIL });
});

test("ID tokens that don't check out are refused with a reason and never echoed", async () => {
  const cases = [
    [idToken({ aud: "someone-else.apps.googleusercontent.com" }), "wrong audience"],
    [idToken({ iss: "https://evil.example" }), "wrong issuer"],
    [idToken({ exp: sec - 3600 }), "expired"],
    [idToken({ iat: sec + 3600 }), "issued in the future"],
    [idToken({ email_verified: false }), "email not verified"],
    [idToken({ email: "stranger@example.com" }), "email not allowed"],
    [idToken({}, { key: other.privateKey }), "bad signature"],
    [idToken({}, { header: { kid: "key-2" } }), "unknown signing key"],
    [idToken({}, { header: { alg: "HS256" } }), "unexpected algorithm"],
    [idToken({}, { header: { alg: "none" } }), "unexpected algorithm"],
    ["not.a-token", "not a JWT"],
    ["", "not a JWT"],
  ];
  for (const [token, reason] of cases) {
    const r = await check(token);
    assert.equal(r.ok, false, reason);
    assert.equal(r.reason, reason);
  }
  // A payload changed after signing fails the signature check.
  const [h, , s] = idToken().split(".");
  assert.equal((await check(`${h}.${b64({ iss: "https://accounts.google.com", aud: CLIENT, email: EMAIL, email_verified: true, exp: sec + 3600 })}.${s}`)).reason, "bad signature");
  assert.equal((await check(idToken(), { clientId: "" })).reason, "wrong audience", "no client id configured accepts nothing");
  assert.equal((await check(idToken(), { keys: async () => { throw new Error("offline"); } })).reason, "couldn't fetch Google's keys");
});

test("Google's key list is fetched from Google, cached, and fetched again for an unknown key id", async () => {
  resetKeyCache();
  const realFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => { urls.push(String(url)); return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "cache-control": "public, max-age=19000" } }); };
  try {
    const opts = { clientId: CLIENT, emails: [EMAIL], now: NOW };
    assert.equal((await verifyGoogleIdToken(idToken(), opts)).ok, true);
    assert.equal((await verifyGoogleIdToken(idToken(), opts)).ok, true);
    assert.deepEqual(urls, [JWKS_URL], "the second check uses the cached keys");
    resetKeyCache();
    assert.equal((await verifyGoogleIdToken(idToken({}, { header: { kid: "rotated" } }), opts)).reason, "unknown signing key");
    assert.equal(urls.length, 2, "an unknown key id right after a fetch doesn't fetch again within 5 minutes");
  } finally {
    globalThis.fetch = realFetch;
    resetKeyCache();
  }
});

test("the session cookie is signed, expires after 12 hours and ends when the email is no longer allowed", () => {
  const settings = { secret: SECRET, emails: [EMAIL] };
  const { value, expiresAt } = signSession(EMAIL, SECRET, NOW);
  assert.equal(expiresAt, new Date(NOW + 12 * 3600e3).toISOString());
  assert.deepEqual(readSession(value, settings, NOW + 3600e3), { email: EMAIL, expiresAt });
  assert.equal(readSession(value, settings, NOW + 12 * 3600e3), null, "expired");
  assert.equal(readSession(value, { secret: "t".repeat(40), emails: [EMAIL] }, NOW), null, "another secret");
  assert.equal(readSession(value, { secret: SECRET, emails: ["new@example.com"] }, NOW), null, "email removed from ALLOWED_EMAIL");
  const [data, sig] = value.split(".");
  const forged = Buffer.from(JSON.stringify({ e: EMAIL, x: Math.floor(NOW / 1000) + 99 * 3600 })).toString("base64url");
  assert.equal(readSession(`${forged}.${sig}`, settings, NOW), null, "a changed body fails the signature");
  assert.equal(readSession(`${data}.${sig}.x`, settings, NOW), null);
  assert.equal(readSession("", settings, NOW), null);
  assert.equal(cookieValue(new Request("https://x", { headers: { cookie: `a=1; ${COOKIE}=${value}; b=2` } })), value);
});

test("sign-in turns on only with all three settings and a long enough secret", () => {
  assert.equal(sessionSettings(ENV).ready, true);
  assert.equal(sessionSettings({ ...ENV, SESSION_SECRET: "short" }).ready, false);
  assert.equal(sessionSettings({ ...ENV, ALLOWED_EMAIL: " " }).ready, false);
  assert.equal(sessionSettings({ ...ENV, GOOGLE_SIGNIN_CLIENT_ID: "" }).ready, false);
  assert.deepEqual(sessionSettings({ ...ENV, ALLOWED_EMAIL: "A@x.com, b@x.com" }).emails, ["a@x.com", "b@x.com"]);
  assert.equal(dashKeyAllowed({}), true, "before sign-in is set up the key works");
  assert.equal(dashKeyAllowed(ENV), false, "after, it doesn't");
  assert.equal(dashKeyAllowed({ ...ENV, ALLOW_DASH_KEY: "1" }), true, "unless the move switch is on");
});

test("the route guard: dashboard key until sign-in is set up, then only the session (or the key with ALLOW_DASH_KEY=1)", async () => {
  const status = (r) => (r ? r.status : 200);
  const key = { "x-dash-key": "k" };
  // Nothing set up at all.
  assert.equal(status(authorize(req(), {}, NOW)), 500);
  // Only the old key, as today.
  assert.equal(status(authorize(req(key), { DASH_KEY: "k" }, NOW)), 200);
  const wrong = authorize(req({ "x-dash-key": "nope" }), { DASH_KEY: "k" }, NOW);
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.json()).signIn, undefined);
  // Sign-in set up: the key alone is refused and the answer asks for Google sign-in.
  const env = { ...ENV, DASH_KEY: "k" };
  const refused = authorize(req(key), env, NOW);
  assert.equal(refused.status, 401);
  assert.deepEqual(await refused.json(), { error: "Sign in with Google to continue", signIn: true, dashKey: false });
  assert.equal(status(authorize(req({ cookie: cookieFor() }), env, NOW)), 200);
  assert.equal(status(authorize(req({ cookie: cookieFor() }), env, NOW + 13 * 3600e3)), 401, "an expired session");
  assert.equal(status(authorize(req({ cookie: cookieFor("stranger@example.com") }), env, NOW)), 401);
  // The move switch keeps the key working next to sessions.
  assert.equal(status(authorize(req(key), { ...env, ALLOW_DASH_KEY: "1" }, NOW)), 200);
  assert.equal((await authorize(req(), { ...env, ALLOW_DASH_KEY: "1" }, NOW).json()).dashKey, true);
  // Sign-in set up and no DASH_KEY at all: sessions only, never a 500.
  assert.equal(authorize(req(), ENV, NOW).status, 401);
});

test("/api/session: status, a checked sign-in sets a strict HttpOnly cookie, a bad one doesn't, sign-out clears it", async () => {
  resetKeyCache();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url) === JWKS_URL ? new Response(JSON.stringify({ keys: [jwk] })) : new Response("", { status: 404 }));
  const post = (credential, type = "application/json") => sessionRoute.POST(new Request("https://x/api/session", { method: "POST", headers: { "content-type": type }, body: JSON.stringify({ credential }) }));
  const now = Math.floor(Date.now() / 1000);
  const fresh = (claims = {}) => idToken({ iat: now - 5, exp: now + 3600, ...claims });
  try {
    await withEnv({}, async () => {
      assert.deepEqual(await (await sessionRoute.GET(req())).json(), { enabled: false, signedIn: false, expiresAt: null, dashKey: true });
      assert.equal((await post(fresh())).status, 503);
    });
    await withEnv(ENV, async () => {
      const ok = await post(fresh());
      assert.equal(ok.status, 200);
      const cookie = ok.headers.get("set-cookie");
      assert.match(cookie, new RegExp(`^${COOKIE}=[\\w-]+\\.[\\w-]+; Path=/; Max-Age=43200; HttpOnly; Secure; SameSite=Strict$`));
      const value = cookie.split(";")[0];
      const status = await (await sessionRoute.GET(req({ cookie: value }))).json();
      assert.equal(status.enabled, true);
      assert.equal(status.signedIn, true);
      assert.equal(status.dashKey, false);
      assert.equal((await setupGET(req({ cookie: value }))).status, 200, "a route accepts the session");
      for (const bad of [fresh({ email: "stranger@example.com" }), fresh({ aud: "other" }), "garbage"]) {
        const r = await post(bad);
        assert.equal(r.status, 401);
        assert.equal(r.headers.get("set-cookie"), null);
        assert.ok(!(await r.text()).includes(bad.slice(0, 20)), "the token is never echoed");
      }
      assert.equal((await sessionRoute.POST(new Request("https://x/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }))).status, 400);
      assert.equal((await post(fresh(), "text/plain")).status, 415, "a cross-site form or text post is refused");
      const out = await sessionRoute.DELETE();
      assert.match(out.headers.get("set-cookie"), new RegExp(`^${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict$`));
    });
  } finally {
    globalThis.fetch = realFetch;
    resetKeyCache();
  }
});

test("/api/setup reports the sign-in connection and flags a SESSION_SECRET that is too short", async () => {
  await withEnv({ DASH_KEY: "k", ALLOWED_EMAIL: EMAIL, SESSION_SECRET: "short", GOOGLE_SIGNIN_CLIENT_ID: CLIENT }, async () => {
    const res = await setupGET(req({ "x-dash-key": "k" }));
    const row = (await res.json()).connections.find((c) => c.id === "session");
    assert.equal(row.ready, false);
    assert.deepEqual(row.missing, ["a SESSION_SECRET of at least 32 characters"]);
  });
});
