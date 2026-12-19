// Google Drive access (read-only). Sign-in sends the whole page to Google and back (OAuth 2.0 for client-side web
// apps, response_type=token), instead of a popup: Google's popup could finish without ever handing the token back
// to the page, which left Cortex on the sign-in screen with no message.
// Once the server has Google sign-in set up (GET /api/session says enabled), the same trip also asks for an ID token
// (openid email); it goes straight to POST /api/session, which checks it and sets Cortex's HttpOnly session cookie.
// Drive.api() is how pages call Cortex's own /api routes: it waits for that cookie and sends it.
const Drive = (() => {
  const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
  const API = "https://www.googleapis.com/drive/v3";
  const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
  const FIELDS = "nextPageToken,files(id,name,mimeType,createdTime,modifiedTime,webViewLink,parents)";
  const FOLDER = "application/vnd.google-apps.folder";

  // The access token is kept in this browser until it expires (about an hour) so a reload
  // doesn't drop the link. It is read-only and never leaves this origin except to Google.
  const SESSION_KEY = "cortex.drive.session";
  const LINKED_KEY = "cortex.drive.linked";
  // The sign-in in flight: a random state value and the page to return to. Kept for this tab only.
  const PENDING_KEY = "cortex.drive.pending";
  // "1" when the server last said Google sign-in is set up, so the next sign-in asks for an ID token too.
  const SESSION_ON_KEY = "cortex.session.enabled";
  // Why the server didn't accept the last sign-in, kept for this tab so it survives the hop back to the start page.
  const PROBLEM_KEY = "cortex.session.problem";

  let token = null;
  let expiresAt = 0;
  let lastError = "";
  let onChange = () => {};
  let sessionReady = Promise.resolve(false); // the ID token exchange after a sign-in, when there is one
  let exchanged = false; // true once this page load swapped an ID token for a session cookie
  let needSignIn = false; // the last /api answer asked for Google sign-in

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
  };
  const tab = {
    get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); return true; } catch { return false; } },
    del(k) { try { sessionStorage.removeItem(k); } catch { /* storage unavailable */ } },
  };
  function saveSession() {
    store.set(SESSION_KEY, JSON.stringify({ token, expiresAt }));
    store.set(LINKED_KEY, "1");
  }
  function restoreSession() {
    try {
      const s = JSON.parse(store.get(SESSION_KEY) || "null");
      if (s?.token && Date.now() < s.expiresAt - 60000) { token = s.token; expiresAt = s.expiresAt; return true; }
    } catch { /* corrupt entry */ }
    store.del(SESSION_KEY);
    return false;
  }
  function dropToken() {
    token = null;
    store.del(SESSION_KEY);
  }

  function configured() {
    return Boolean((window.CORTEX_CONFIG.googleClientId || "").trim());
  }
  // Google sends the page back here. It must be listed under the client's Authorized redirect URIs.
  const redirectUri = () => `${location.origin}/`;

  const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  // The nonce inside an ID token, so an ID token this tab didn't ask for is never sent on. Only read, not trusted:
  // the server checks the signature.
  function tokenNonce(jwt) {
    try {
      const part = String(jwt).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(atob(part + "=".repeat((4 - (part.length % 4)) % 4))).nonce || "";
    } catch { return ""; }
  }

  // Google's error codes in plain words. Anything else is shown as Google sent it.
  const ERRORS = {
    access_denied: "Sign-in was cancelled, or Google didn't allow it. Try again and choose Continue on each Google screen.",
    redirect_uri_mismatch: "Google doesn't know this address yet. Add it to the client's Authorized redirect URIs (see README).",
    invalid_client: "Google doesn't recognise the client ID in config.js.",
    unauthorized_client: "This Google client can't sign in from the browser. Check that it is a Web application client.",
  };

  /**
   * Reads Google's answer from the address after a sign-in. Pure: no storage, no page changes.
   * @param {string} hash location.hash, with or without the leading #
   * @param {{state: string, path: string} | null} pending what signIn stored for this tab
   * @param {number} now Date.now()
   * @returns {null | {error: string} | {token: string, expiresAt: number, path: string}}
   */
  function readReturn(hash, pending, now) {
    const p = new URLSearchParams(String(hash || "").replace(/^#/, ""));
    if (!p.has("access_token") && !p.has("error")) return null;
    if (!pending || !pending.state || p.get("state") !== pending.state) {
      return { error: "That sign-in didn't start from this tab, so Cortex ignored it. Sign in again." };
    }
    if (p.has("error")) return { error: ERRORS[p.get("error")] || `Google said: ${p.get("error")}` };
    const scopes = (p.get("scope") || "").split(" ");
    if (!scopes.includes(SCOPE)) {
      return { error: "Google didn't give Cortex read access to Drive. Sign in again and allow Drive access." };
    }
    const idToken = p.get("id_token");
    return {
      token: p.get("access_token"),
      expiresAt: now + (Number(p.get("expires_in")) || 3600) * 1000,
      path: pending.path && pending.path.startsWith("/") && !pending.path.startsWith("//") ? pending.path : "/",
      ...(idToken && pending.nonce && tokenNonce(idToken) === pending.nonce ? { idToken } : {}),
    };
  }

  // Swaps Google's ID token for Cortex's session cookie. A refusal is kept as a message for the pages; the Drive
  // link itself keeps working either way.
  async function startSession(idToken) {
    let problem = "";
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ credential: idToken }),
      });
      if (!res.ok) problem = (await res.json().catch(() => ({}))).error || `Cortex's server refused the sign-in (error ${res.status}).`;
    } catch {
      problem = "Cortex's server couldn't be reached to finish signing in.";
    }
    if (problem) tab.set(PROBLEM_KEY, problem); else { tab.del(PROBLEM_KEY); exchanged = true; }
    return !problem;
  }

  // Runs as soon as this script loads, so pages see the new session on first paint.
  // The token is taken out of the address straight away so it isn't left in history or bookmarks.
  (function finishSignIn() {
    let pending = null;
    try { pending = JSON.parse(tab.get(PENDING_KEY) || "null"); } catch { /* corrupt entry */ }
    const r = readReturn(location.hash, pending, Date.now());
    if (!r) return;
    tab.del(PENDING_KEY);
    history.replaceState(null, "", location.pathname + location.search);
    if ("error" in r) { lastError = r.error; return; }
    token = r.token;
    expiresAt = r.expiresAt;
    saveSession();
    const back = () => { if (r.path !== location.pathname + location.search) location.replace(r.path); };
    // With an ID token, leave only after the session cookie is set, or the exchange would be cut off.
    if (r.idToken) { sessionReady = startSession(r.idToken); sessionReady.then(back); } else back();
  })();

  // Asks the server whether Google sign-in is set up (remembered for the next sign-in) and whether this browser
  // has a session. A Drive link from before the server's sign-in was set up has no session, so it is ended and the
  // page offers to sign in again, once: not when this page just made a session or the server refused the last one.
  async function checkSession() {
    if (typeof fetch !== "function" || (typeof Demo !== "undefined" && Demo.on)) return;
    await sessionReady;
    let info = null;
    try { info = await (await fetch("/api/session", { credentials: "same-origin" })).json(); } catch { return; }
    if (!info || typeof info.enabled !== "boolean") return;
    store.set(SESSION_ON_KEY, info.enabled ? "1" : "0");
    if (info.enabled && !info.signedIn && linked() && !exchanged && !tab.get(PROBLEM_KEY)) {
      dropToken();
      onChange("expired");
    }
  }

  async function init(changeHandler) {
    onChange = changeHandler;
    if (!configured()) return "unconfigured";
    checkSession();
    if (lastError) return "error";
    if (restoreSession()) return "linked";
    return store.get(LINKED_KEY) ? "expired" : "ready";
  }

  function signIn() {
    if (!configured()) return;
    const state = randomHex();
    // With the server's sign-in set up, also ask for an ID token (and the email in it) for POST /api/session.
    const nonce = store.get(SESSION_ON_KEY) === "1" ? randomHex() : "";
    if (!tab.set(PENDING_KEY, JSON.stringify({ state, path: location.pathname + location.search, ...(nonce ? { nonce } : {}) }))) {
      lastError = "This browser is blocking site storage, which sign-in needs. Allow it for this site and try again.";
      onChange("error", lastError);
      return;
    }
    const params = new URLSearchParams({
      client_id: window.CORTEX_CONFIG.googleClientId.trim(),
      redirect_uri: redirectUri(),
      response_type: nonce ? "token id_token" : "token",
      scope: nonce ? `openid email ${SCOPE}` : SCOPE,
      include_granted_scopes: "true",
      state,
    });
    if (nonce) params.set("nonce", nonce);
    // After the first consent, skip the consent screen and just confirm the account.
    if (!store.get(LINKED_KEY)) params.set("prompt", "consent");
    location.assign(`${AUTH}?${params}`);
  }

  function signOut() {
    if (token) {
      // Tell Google to forget this token. Fire and forget: the page signs out either way.
      fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      }).catch(() => {});
    }
    // End Cortex's own session too (the HttpOnly cookie can only be cleared by the server).
    if (typeof fetch === "function") fetch("/api/session", { method: "DELETE", credentials: "same-origin" }).catch(() => {});
    tab.del(PROBLEM_KEY);
    dropToken();
    store.del(LINKED_KEY);
    onChange("signed-out");
  }

  /**
   * Calls one of Cortex's own /api routes: waits for a sign-in in progress, sends the session cookie, and sends the
   * older dashboard key too while this browser still has one saved. Resolves to the Response, like fetch.
   * @param {string} url
   * @param {RequestInit} [init]
   */
  async function api(url, init = {}) {
    await sessionReady;
    const headers = { ...(init.headers || {}) };
    const key = store.get("dashKey");
    if (key) headers["x-dash-key"] = key;
    const res = await fetch(url, { ...init, headers, credentials: "same-origin" });
    if (res.status === 401) {
      const body = await res.clone().json().catch(() => ({}));
      needSignIn = body.signIn === true && body.dashKey === false;
    } else if (res.ok) needSignIn = false;
    return res;
  }
  // What to tell someone a route turned away, once the server takes only Google sign-in (no dashboard key).
  // Returns "" while the key still works, so pages keep their own key wording and key form.
  function signInText(what) {
    if (!needSignIn) return "";
    const problem = tab.get(PROBLEM_KEY);
    return problem ? `${problem} Sign in with Google again (top bar) to ${what}.` : `Sign in with Google (top bar) to ${what}.`;
  }

  const linked = () => Boolean(token) && Date.now() < expiresAt - 30000;
  // True when this browser holds an unexpired session, without waiting for Google sign-in to load.
  // Pages use it to pick the sign-in screen or the app on first paint.
  const hasSession = () => linked() || restoreSession();

  // as: "json" (default), "text" or "bytes" (an ArrayBuffer). A failed answer throws an Error with .status set.
  async function request(url, as = "json") {
    if (as === true) as = "text";
    if (!linked()) { dropToken(); onChange("expired"); throw new Error("Drive session expired. Link Drive again."); }
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) { dropToken(); onChange("expired"); throw new Error("Drive session expired. Link Drive again."); }
    if (!res.ok) throw Object.assign(new Error(`Drive returned ${res.status}.`), { status: res.status });
    return as === "text" ? res.text() : as === "bytes" ? res.arrayBuffer() : res.json();
  }

  async function list(q) {
    const out = [];
    let pageToken = "";
    do {
      const params = new URLSearchParams({ q, fields: FIELDS, pageSize: "200", orderBy: "modifiedTime desc", supportsAllDrives: "true", includeItemsFromAllDrives: "true" });
      if (pageToken) params.set("pageToken", pageToken);
      const data = await request(`${API}/files?${params}`);
      out.push(...data.files);
      pageToken = data.nextPageToken || "";
    } while (pageToken && out.length < 2000);
    return out;
  }

  const quote = (s) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

  // Walks the brain folder (3 levels deep) and returns { files, folders }.
  async function loadBrain(rootId) {
    const folders = [{ id: rootId, name: "Second Brain", path: "" }];
    const files = [];
    let level = [folders[0]];
    for (let depth = 0; depth < 3 && level.length; depth++) {
      const next = [];
      // Query up to 20 parents at a time.
      for (let i = 0; i < level.length; i += 20) {
        const chunk = level.slice(i, i + 20);
        const parentQ = chunk.map((f) => `'${quote(f.id)}' in parents`).join(" or ");
        const items = await list(`(${parentQ}) and trashed = false`);
        for (const item of items) {
          const parent = chunk.find((f) => item.parents?.includes(f.id)) || chunk[0];
          // Full path of the parent folder below the brain root ("" for the root itself).
          const path = parent.path ? `${parent.path}/${parent.name}` : (parent.id === rootId ? "" : parent.name);
          if (item.mimeType === FOLDER) {
            const folder = { id: item.id, name: item.name, path };
            folders.push(folder);
            next.push(folder);
          } else {
            files.push({ ...item, folder: path });
          }
        }
      }
      level = next;
    }
    return { files, folders };
  }

  // Account storage (all of Drive, Gmail and Photos). about.get works with drive.readonly.
  async function storage() {
    const { storageQuota: q } = await request(`${API}/about?fields=storageQuota`);
    return { used: Number(q.usage) || 0, limit: q.limit ? Number(q.limit) : null, trash: Number(q.usageInDriveTrash) || 0 };
  }

  async function searchContent(text, folderIds) {
    const parents = folderIds.slice(0, 40).map((id) => `'${quote(id)}' in parents`).join(" or ");
    return list(`fullText contains '${quote(text)}' and trashed = false and (${parents})`);
  }

  async function readFile(file) {
    if (file.mimeType === "application/vnd.google-apps.document") {
      return request(`${API}/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`, true);
    }
    const textual = /^text\//.test(file.mimeType) || /\.(md|markdown|txt|json|csv)$/i.test(file.name) || file.mimeType === "application/json";
    if (!textual) return null;
    return request(`${API}/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`, true);
  }

  // Morning briefings: the Markdown files the Claude routine writes to /Cortex/briefings (docs/briefing-routine.md).
  // Finds a "briefings" folder whose parent is named "Cortex" and returns its .md files, newest name first, with
  // the folder's link. Returns { files: [], folder: null } when there is no such folder yet.
  async function briefings() {
    const dirs = await list(`name = 'briefings' and mimeType = '${FOLDER}' and 'me' in owners and trashed = false`);
    for (const d of dirs) {
      const parents = d.parents || [];
      for (const p of parents) {
        const parent = await request(`${API}/files/${encodeURIComponent(p)}?fields=name&supportsAllDrives=true`);
        if (parent.name !== "Cortex") continue;
        const files = (await list(`'${quote(d.id)}' in parents and 'me' in owners and trashed = false and name contains '.md'`))
          .sort((a, b) => b.name.localeCompare(a.name));
        return { files, folder: d };
      }
    }
    return { files: [], folder: null };
  }

  // A Google Sheet for the Finances tab: its name, last change and link, then the whole workbook as .xlsx bytes.
  // Both work with drive.readonly, so reading the sheet needs no extra Google setting or permission.
  async function sheetInfo(id) {
    return request(`${API}/files/${encodeURIComponent(id)}?fields=name,modifiedTime,webViewLink&supportsAllDrives=true`);
  }
  // Tab ids (gids) for links straight to a tab and range. Uses the Sheets API with the same read-only Drive sign-in;
  // if that API isn't enabled for the Google project this fails quietly and Finances falls back to config.js.
  async function sheetTabs(id) {
    const data = await request(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}?fields=sheets.properties(sheetId,title)`);
    return Object.fromEntries((data.sheets || []).map((s) => [s.properties.title, s.properties.sheetId]));
  }
  async function exportXlsx(id) {
    const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    return request(`${API}/files/${encodeURIComponent(id)}/export?mimeType=${encodeURIComponent(mime)}`, "bytes");
  }

  // ---------- The owner's own Drive file ids, from GET /api/files (kept out of the public config.js) ----------
  const FILE_VARS = { financeSheet: "CORTEX_FINANCE_SHEET_ID", brainFolder: "CORTEX_BRAIN_FOLDER_ID", rulesDoc: "CORTEX_RULES_DOC_ID", aboutDoc: "CORTEX_ABOUT_DOC_ID" };
  let filesPending = null;
  // { files } (null for each one not set up) or { message } when the server can't be asked. One request per page;
  // a failed one is tried again next time.
  function privateFiles() {
    return (filesPending ||= (async () => {
      let res = null, body = null;
      try { res = await api("/api/files"); } catch { /* offline */ }
      try { body = await res?.json(); } catch { /* not JSON */ }
      if (!res?.ok) filesPending = null;
      if (body?.files) return { files: body.files };
      if (!res) return { message: "Cortex's server couldn't be reached to find your Drive files." };
      if (res.status === 401) return { message: signInText("open your Drive files") || "Enter your dashboard key on the Planner so Cortex can find your Drive files." };
      return { message: body?.error ? `${body.error}.` : `Cortex couldn't look up your Drive files (error ${res.status}).` };
    })());
  }
  /**
   * One file's id, or a message to show in its place ("setup needed", or why the server couldn't say).
   * @param {"financeSheet" | "brainFolder" | "rulesDoc" | "aboutDoc"} name
   * @param {string} what the file in plain words, for the message
   */
  async function privateId(name, what) {
    const r = await privateFiles();
    if (r.files?.[name]) return { id: r.files[name] };
    return { message: r.message || `${what} isn't set up yet: add ${FILE_VARS[name]} in Vercel (Ops lists what's missing under Connections).` };
  }
  // A quick link's address: its own url, or a Drive link built from one of the private file ids (null until known).
  async function launcherUrl(l) {
    if (l.url) return l.url;
    if (!l.file) return null;
    const r = await privateFiles();
    const id = r.files?.[l.file];
    if (!id) return null;
    return l.kind === "folder" ? `https://drive.google.com/drive/folders/${encodeURIComponent(id)}` : `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
  }

  return { init, signIn, signOut, linked, hasSession, readReturn, error: () => lastError, loadBrain, storage, searchContent, readFile, briefings, sheetInfo, sheetTabs, exportXlsx, configured, api, signInText, privateId, launcherUrl };
})();
