// Cortex Settings page: every setting Cortex reads, by a readable label, with where its value comes from.
// /api/settings says which are set in Vercel (names and states only); this page adds whether the public config.js
// holds the value, using the same rules as CI (src/settings-lib.js). Status is shown by icon and words, not color.
import { settingRows, summarize, GROUPS } from "/src/settings-lib.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const STATE = {
  private: ["✓", "Set privately"],
  repo: ["!", "From the repo"],
  invalid: ["✕", "Set, but not usable"],
  missing: ["✕", "Missing"],
  optional: ["–", "Optional, not set"],
};

async function fetchFlags() {
  if (Demo.on) return { flags: (await Demo.data()).settings().flags };
  let res = null, body = null;
  try { res = await Drive.api("/api/settings"); } catch { /* offline */ }
  try { body = await res?.json(); } catch { /* not JSON */ }
  if (!res) return { message: "Couldn't reach Cortex (offline or blocked)." };
  if (res.status === 401) return { message: Drive.signInText("see Cortex's settings") || "Open the Planner once and enter your dashboard key, then come back to see Cortex's settings." };
  if (res.status === 404) return { message: "The settings route isn't deployed yet." };
  if (!res.ok || !body?.flags) return { message: `Settings unavailable: ${body?.error || `error ${res.status}`}.` };
  return { flags: body.flags };
}

function detail(r) {
  if (r.state === "invalid") return `The value in Vercel is ${r.reason}.`;
  if (r.state === "repo") return "Add it in Vercel to keep it out of the public code.";
  if (r.state === "missing") return "Add it in Vercel.";
  if (r.state === "private" && !r.readsEnv) return r.repoCopy
    ? "Cortex still uses the copy in config.js until the update that reads this from Vercel is live. Keep config.js as it is until then."
    : "Cortex starts using it once the update that reads it from Vercel is live.";
  if (r.state === "private" && r.repoCopy) return "config.js still has a copy, which can come out.";
  if (r.state === "repo" && !r.readsEnv) return "Add it in Vercel now; config.js can drop it once the update that reads it from Vercel is live.";
  return "";
}

function render(rows) {
  const n = summarize(rows);
  const bad = n.missing + n.invalid;
  $("st-summary").textContent = `${n.private} set privately, ${n.repo} from the repo, ${bad} missing or not usable, ${n.optional} optional and not set.`;
  $("st-groups").innerHTML = GROUPS.map((g, gi) => {
    const list = rows.filter((r) => r.group === g);
    return `<section class="panel st-group" aria-labelledby="h-st-${gi}">
      <h2 class="panel-title" id="h-st-${gi}">${esc(g)}</h2>
      <div class="st-scroll" tabindex="0" role="region" aria-label="${esc(g)} table (scrolls sideways on small screens)">
      <table class="st-table">
        <caption class="visually-hidden">${esc(g)}: each setting and where its value comes from</caption>
        <thead><tr><th scope="col">Setting</th><th scope="col">Status</th><th scope="col">Used for</th></tr></thead>
        <tbody>${list.map((r) => {
          const [icon, word] = STATE[r.state];
          const more = detail(r);
          return `<tr>
            <th scope="row"><span class="st-label">${esc(r.label)}</span> <code class="st-name">${esc(r.name)}</code></th>
            <td class="st-state st-${r.state}"><span class="st-icon" aria-hidden="true">${icon}</span> <span class="st-word">${word}</span>${more ? `<span class="st-more">${esc(more)}</span>` : ""}</td>
            <td class="st-use">${esc(r.use)}${r.required ? "" : " Optional."}</td>
          </tr>`;
        }).join("")}</tbody>
      </table>
      </div>
    </section>`;
  }).join("");
}

let loading = false, done = false;
async function load() {
  if (loading || done) return;
  loading = true;
  const r = await fetchFlags();
  loading = false;
  if (!r.flags) { $("st-summary").textContent = r.message; $("st-groups").innerHTML = ""; return; }
  done = true;
  render(settingRows(r.flags, window.CORTEX_CONFIG));
}

Brain.boot({ onUpdate(state) { if (state.auth === "in") load(); } });
