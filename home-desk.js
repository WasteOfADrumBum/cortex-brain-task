// Cortex Home, desktop layout (1101px and up): clock hub, schedule, Top 3, forecast, brain, music and links.
// home.js owns the data loading and the one clock interval; it hands everything to these render functions.
// The phone and tablet Home keeps its own markup, so nothing here changes it.
const HomeDesk = (() => {
  const CFG = window.CORTEX_CONFIG;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtTime = (d) => Brain.fmtTime(d);
  const fmtDur = (m) => { const h = Math.floor(m / 60), r = Math.round(m % 60); return [h ? `${h} hr` : "", r ? `${r} min` : ""].filter(Boolean).join(" "); };
  // Schedule bars and priority badges cycle through the accent colours.
  const ACCENTS = ["violet", "blue", "orange"];
  const PRI_ACCENTS = ["orange", "blue", "violet"];

  // ---------- Clock hub ----------
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const rings = {
    year: [$("d-ring-year"), 178], month: [$("d-ring-month"), 168], hour: [$("d-ring-hour"), 154],
    min: [$("d-ring-min"), 141], sec: [$("d-ring-sec"), 128],
  };
  const secDot = $("d-sec-dot");
  // Same math as the mockup: the dash is the share of the circle that has elapsed.
  function setRing([node, r], p) {
    const c = 2 * Math.PI * r;
    node.setAttribute("stroke-dasharray", `${(c * Math.max(p, 0.001)).toFixed(1)} ${c.toFixed(1)}`);
  }

  // "Eastern Time" where the browser supports generic zone names, otherwise the zone id.
  (function timeZoneLabel() {
    let label = "";
    try {
      label = new Intl.DateTimeFormat("en-US", { timeZoneName: "longGeneric" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value || "";
    } catch { /* older browser */ }
    if (!label) label = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ").replace(/^.*\//, "");
    $("d-tz").textContent = label;
  })();
  $("d-name").textContent = CFG.userName || "there";

  // Orbitron has no tabular digits, so each character gets its own fixed-width slot (.hd-g in styles.css).
  const slots = (text) => [...text].map((c) => `<span class="hd-g${c === ":" ? " hd-g-colon" : ""}">${c}</span>`).join("");

  const pad = (n) => String(n).padStart(2, "0");
  // Legend percentages: whole numbers, rounded down, so each ring reads 0-99% and only reaches 100% when it completes.
  const pct = (p) => `${Math.floor(p * 100)}%`;
  let lastHms = "";
  let lastMinute = -1;
  function tick(d) {
    const h = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
    const y = d.getFullYear(), mo = d.getMonth(), day = d.getDate();
    const dayP = (h * 3600 + m * 60 + s) / 86400;
    const monthP = (day - 1 + dayP) / new Date(y, mo + 1, 0).getDate();
    const yearP = (d - new Date(y, 0, 1)) / (new Date(y + 1, 0, 1) - new Date(y, 0, 1));
    const hourP = (m * 60 + s) / 3600;
    const minP = s / 60;

    // Each ring shows the same share as its legend entry: year, month, day (the hour ring), hour (minute ring), minute.
    setRing(rings.year, yearP);
    setRing(rings.month, monthP);
    setRing(rings.hour, dayP);
    setRing(rings.min, hourP);
    setRing(rings.sec, minP);
    // The seconds marker rides the tip of the seconds arc.
    const a = minP * 2 * Math.PI;
    secDot.setAttribute("cx", (200 + 128 * Math.sin(a)).toFixed(1));
    secDot.setAttribute("cy", (200 - 128 * Math.cos(a)).toFixed(1));
    $("d-year-pct").textContent = pct(yearP);
    $("d-month-pct").textContent = pct(monthP);
    $("d-hour-pct").textContent = pct(dayP);
    $("d-min-pct").textContent = pct(hourP);
    $("d-sec-pct").textContent = pct(minP);

    // Always 24-hour and zero-padded on this panel, whatever clock24h says.
    const hms = `${pad(h)}:${pad(m)}:${pad(s)}`;
    if (hms !== lastHms) { $("d-hms").innerHTML = slots(hms); lastHms = hms; }
    if (m === lastMinute) return;

    // Everything below changes at most once a minute.
    lastMinute = m;
    $("d-time-sr").textContent = `${pad(h)}:${pad(m)}`;
    $("d-greeting").textContent = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    $("d-day").textContent = day;
    $("d-month").textContent = MONTHS[mo];
    $("d-weekday").textContent = d.toLocaleDateString([], { weekday: "long" });
    $("d-date-full").textContent = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  }

  // ---------- Weather circle, its pop-overs, and the Forecast panel ----------
  const pops = [[$("d-wx-more-btn"), $("d-wx-more")], [$("d-wx-loc-btn"), $("d-wx-loc")]];
  function openPop(btn, open) {
    for (const [b, p] of pops) {
      const on = b === btn && open;
      b.setAttribute("aria-expanded", String(on));
      p.hidden = !on;
    }
    if (open && btn === $("d-wx-loc-btn")) $("d-weather-city").focus();
  }
  for (const [btn] of pops) btn.addEventListener("click", () => openPop(btn, btn.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = pops.find(([b]) => b.getAttribute("aria-expanded") === "true");
    if (open) { openPop(open[0], false); open[0].focus(); }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".hd-wx-bar, .hd-pop")) pops.forEach(([b]) => b.getAttribute("aria-expanded") === "true" && openPop(b, false));
  });

  const shortDay = (d, i) => (i === 0 ? "Today" : d.toLocaleDateString([], { weekday: "short" }));
  function weather(info) {
    $("d-wx-err").textContent = info.formError || "";
    if (info.formError) return;
    const place = info.loc?.place || info.loc?.name || "";
    $("d-fc-place").textContent = place;
    $("d-wx-place").textContent = place;
    const url = Weather.forecastUrl();
    $("d-fc-link").parentElement.hidden = !url;
    if (url) $("d-fc-link").href = url;
    if (!info.ok) {
      $("d-wx").innerHTML = `<span class="hd-wx-msg">${esc(info.error)}</span>`;
      $("d-fc").innerHTML = `<p class="hd-note">${esc(info.error)}</p>`;
      $("d-wx-rows").innerHTML = "";
      $("d-wx-updated").textContent = "";
      return;
    }
    // A location change succeeded: close the form and show the new weather.
    if ($("d-wx-loc-btn").getAttribute("aria-expanded") === "true") openPop($("d-wx-loc-btn"), false);
    const w = Weather.summary(info.result);
    $("d-wx").innerHTML = `
      <span class="visually-hidden">${w.temp}${w.deg}, ${esc(w.cond)}, high ${w.hi}°, low ${w.lo}°</span>
      <svg class="hd-wx-icon" viewBox="0 0 48 48" aria-hidden="true">${w.icon}</svg>
      <span class="hd-wx-temp" aria-hidden="true">${w.temp}${w.deg}</span>
      <span class="hd-wx-cond" aria-hidden="true">${esc(w.cond)}</span>
      <span class="hd-wx-hilo" aria-hidden="true">H ${w.hi}° · L ${w.lo}°</span>`;
    $("d-wx-updated").textContent = `Updated ${fmtTime(info.at)}`;
    $("d-wx-rows").innerHTML = w.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
    $("d-fc").innerHTML = `<ul class="hd-fc">${w.days.map((d, i) => `
      <li${i === 0 ? ' class="is-today"' : ""}>
        <span class="hd-fc-day" aria-hidden="true">${esc(shortDay(d.date, i))}</span>
        <svg viewBox="0 0 48 48" aria-hidden="true">${d.icon}</svg>
        <span class="hd-fc-hi" aria-hidden="true">${d.hi}°</span>
        <span class="hd-fc-lo" aria-hidden="true">${d.lo}°</span>
        <span class="visually-hidden">${i === 0 ? "Today" : d.date.toLocaleDateString([], { weekday: "long" })}: ${esc(d.cond)}, high ${d.hi}°, low ${d.lo}°</span>
      </li>`).join("")}</ul>`;
  }

  // ---------- Today's schedule ----------
  // "2–4 PM", "11:30 AM–1 PM": hours without :00, and one AM/PM when both ends share it.
  function shortRange(a, b) {
    if (CFG.clock24h) return `${fmtTime(a)}–${fmtTime(b)}`;
    const part = (d) => { const h = d.getHours() % 12 || 12, m = d.getMinutes(); return m ? `${h}:${String(m).padStart(2, "0")}` : String(h); };
    const ap = (d) => (d.getHours() < 12 ? "AM" : "PM");
    return ap(a) === ap(b) ? `${part(a)}–${part(b)} ${ap(b)}` : `${part(a)} ${ap(a)}–${part(b)} ${ap(b)}`;
  }

  // model: { timed, all, upcoming, open, note } from home.js, or { message } when the calendar can't load.
  function schedule(model) {
    const host = $("d-sched");
    if (model.message) { host.innerHTML = `<p class="hd-note">${esc(model.message)}</p>`; $("d-open").textContent = ""; return; }
    const { all, upcoming, open, note } = model;
    $("d-open").textContent = open ? `Open ${shortRange(open.from, open.to)}` : "No open block";
    // Every remaining event: the panel has a fixed height and scrolls inside, so a long day never stretches it.
    const shown = upcoming;
    let html = note ? `<p class="hd-note">${esc(note)}</p>` : "";
    if (all.length) html += `<p class="hd-allday">All day: ${all.map((e) => esc(e.title)).join(", ")}</p>`;
    html += shown.length
      ? `<ul class="hd-sched">${shown.map((e, i) => `<li class="acc-${ACCENTS[i % 3]}"><span class="hd-sched-time">${fmtTime(e.start)}</span><span class="hd-sched-title">${esc(e.title)}</span></li>`).join("")}</ul>`
      : `<p class="hd-note">${model.timed.length ? "Nothing else on the calendar today." : "Nothing scheduled today."}</p>`;
    host.innerHTML = html;
  }

  // ---------- Top 3 priorities ----------
  // Top 3 is the Planner's "Critical this week" bucket in the Planner's order, from the shared rules in task-rules.js:
  // overdue, or P1/P2 due in the next 7 days; sorted by due time, then priority. @system tasks never appear.
  const sod = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  function dueText(t, today) {
    const diff = Math.round((t.dueDay - today) / 864e5);
    let text = diff < 0 ? `Overdue ${-diff} day${diff === -1 ? "" : "s"}` : diff === 0 ? "Due today" : diff === 1 ? "Due tomorrow"
      : `Due ${t.dueDay.toLocaleDateString([], { weekday: "long" })}`;
    if (t.due.length > 10) text += `, ${fmtTime(t.dueAt)}`;
    return text;
  }
  // model.needKey: "missing" (no key saved) or "rejected" (the saved key got a 401). Shows the inline key form.
  function tasks(model) {
    const host = $("d-tasks");
    const form = $("d-key-form");
    const needKey = !Demo.on && model.needKey;
    form.hidden = !needKey;
    $("d-key-err").textContent = needKey === "rejected" ? "That key wasn't accepted. Check it and try again." : "";
    if (needKey) {
      host.innerHTML = '<p class="hd-note">Enter your dashboard key to see your top tasks and today\'s schedule here. It\'s the same key the Planner uses.</p>';
      return;
    }
    if (model.message) { host.innerHTML = `<p class="hd-note">${esc(model.message)}</p>`; return; }
    const today = sod(new Date());
    // Ranked by home.js with src/priorities-lib.js; the strongest rule a task met is its "why".
    const top = model.ranked || [];
    if (!top.length) { host.innerHTML = '<p class="hd-note">Nothing stands out today. Pick something up in the Planner.</p>'; return; }
    host.innerHTML = `<ol class="hd-pri">${top.map(({ task: t, why, minutes }, i) => {
      const meta = [why, dueText(t, today), minutes ? `about ${fmtDur(minutes)}` : ""].filter(Boolean).join(" · ");
      const url = t.url || `https://app.todoist.com/app/task/${encodeURIComponent(t.id)}`;
      // Topic chips are plain text; private topics (Health, Money) also replace the title with "<Topic> task".
      const chips = t.topics.length
        ? `<span class="hd-chips"><span class="visually-hidden">Topics: </span>${t.topics.map((x) => `<span class="hd-chip">${esc(x.name)}</span>`).join('<span class="visually-hidden">, </span>')}</span>`
        : "";
      return `<li class="acc-${PRI_ACCENTS[i]}"><span class="hd-pri-n" aria-hidden="true">${i + 1}</span><span class="hd-pri-text">
        <span class="hd-pri-head"><a class="hd-pri-title" href="${esc(url)}" target="_blank" rel="noopener">${esc(TaskRules.homeTitle(t))}<span class="visually-hidden"> (opens Todoist)</span></a>${chips}</span>
        <span class="hd-pri-meta">${esc(meta)}</span></span></li>`;
    }).join("")}</ol>${model.total > top.length ? `<p class="hd-more">${model.total - top.length} more open in the Planner</p>` : ""}`;
  }

  // ---------- Second brain ----------
  const ICON_OK = '<svg class="hd-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" stroke="#34D399" stroke-width="2.6" fill="none"/></svg>';
  const ICON_WARN = '<svg class="hd-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2z" stroke="#FB923C" stroke-width="2" fill="none" stroke-linejoin="round"/><path d="M12 10v5M12 17.5v.5" stroke="#FB923C" stroke-width="2" stroke-linecap="round"/></svg>';
  const ICON_OPEN = '<svg class="hd-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke="#FB923C" stroke-width="2.4" fill="none"/></svg>';
  function brain(state) {
    const host = $("d-brain");
    if (state.mode === "idle") {
      host.innerHTML = `<p class="hd-note">${esc(Brain.idleText(state))}</p>`;
      return;
    }
    const s = Brain.stats(state.files);
    const sweep = Brain.routine("Claude", /sweep/i);
    const muse = Brain.routine("Muse");
    const next = sweep ? Brain.nextOccurrence(sweep.day, sweep.time) : null;
    const short = (d) => `${d.toLocaleDateString([], { weekday: "short" })} ${fmtTime(d)}`;
    const n = (k, one) => `${k} ${k === 1 ? one : `${one}s`}`;
    const sweepLine = s.lastSweep
      ? `Last sweep: ${short(s.lastSweep)}${s.sweepFresh ? "" : " (overdue)"}${next ? ` · next: ${short(next)}` : ""}`
      : `No sweep found yet${next ? ` · next: ${short(next)}` : ""}`;
    const museLine = muse
      ? `Muse checks ${new Date(2000, 0, 2 + muse.day).toLocaleDateString([], { weekday: "long" })}s ${fmtTime(new Date(`2000-01-01T${muse.time}`))} · not confirmed yet`
      : "";
    host.innerHTML = `
      <p class="hd-big">${n(s.total, "note")}, <span class="hd-accent">${s.newThisWeek} new this week</span></p>
      <ul class="hd-checks">
        <li>${s.sweepFresh ? ICON_OK : ICON_WARN}<span>${esc(sweepLine)}</span></li>
        ${museLine ? `<li>${ICON_OPEN}<span>${esc(museLine)}</span></li>` : ""}
      </ul>`;
  }

  // ---------- Ops health ----------
  // model: { body: OpsResponse } from home.js, or { message }. One line per project: state word, then last deploy.
  const ICON_BAD = '<svg class="hd-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="#F87171" stroke-width="2.6" stroke-linecap="round"/></svg>';
  function ops(model) {
    const host = $("d-ops");
    const meta = $("d-ops-meta");
    if (!model.body) { host.innerHTML = `<p class="hd-note">${esc(model.message)}</p>`; meta.textContent = ""; return; }
    const { projects, totals } = model.body;
    const words = { healthy: "Healthy", building: "Building", failed: "Failed", unknown: "Can't tell" };
    const icons = { healthy: ICON_OK, building: ICON_OPEN, failed: ICON_BAD, unknown: ICON_WARN };
    const live = projects.filter((p) => p.deploy || p.error);
    const failing = live.filter((p) => p.error || p.deploy.state === "failed").length;
    meta.textContent = failing ? `${failing} need${failing === 1 ? "s" : ""} a look` : "All healthy";
    host.innerHTML = `
      <p class="hd-big">${totals.mergedWeek} PR${totals.mergedWeek === 1 ? "" : "s"} merged <span class="hd-accent">this week</span></p>
      <ul class="hd-checks">${live.map((p) => {
        const st = p.error ? "unknown" : p.deploy.state;
        const when = p.error ? p.error : p.deploy.at ? `deployed ${Brain.ago(p.deploy.at)}` : "";
        return `<li>${icons[st]}<span><strong>${esc(p.name)}</strong>: ${words[st]}${when ? `, ${esc(when)}` : ""}</span></li>`;
      }).join("")}</ul>`;
  }

  // ---------- Money this month ----------
  // model: { body: { income, out, left, leftLabel, complete, attention, soon, billCount, modifiedTime } } from home.js
  // (the J&M P&L sheet via src/finance-model.js), or { message }. "Left" is only "unallocated in the recorded plan"
  // until the plan is complete, so it never gets a green tick.
  const fmtMoney = (n) => (n == null ? "unknown" : n.toLocaleString([], { style: "currency", currency: "USD", maximumFractionDigits: 0 }));
  function money(model) {
    const host = $("d-money");
    const meta = $("d-money-meta");
    if (!model.body) { host.innerHTML = `<p class="hd-note">${esc(model.message)}</p>`; meta.textContent = ""; return; }
    const b = model.body;
    const soonText = b.soon.map((x) => `${x.name} (${x.date.toLocaleDateString([], { weekday: "short" })})`).join(", ");
    meta.textContent = b.modifiedTime ? `Sheet edited ${Brain.ago(b.modifiedTime)}` : "";
    host.innerHTML = `
      <p class="hd-big">In ${fmtMoney(b.income)} · <span class="hd-accent">Planned ${fmtMoney(b.out)}</span></p>
      <ul class="hd-checks">
        <li>${b.left == null || b.left < 0 ? ICON_WARN : b.complete ? ICON_OK : ICON_OPEN}<span>${b.left != null && b.left < 0 ? `${fmtMoney(-b.left)} over the recorded plan` : `${fmtMoney(b.left)} ${esc((b.leftLabel || "unallocated").toLowerCase())}`}${b.complete ? "" : " (incomplete)"}</span></li>
        ${b.attention ? `<li>${ICON_WARN}<span>${b.attention} important ${b.attention === 1 ? "item" : "items"} to check on Finances</span></li>` : ""}
        <li>${b.soon.length ? ICON_OPEN : ICON_OK}<span>${b.soon.length ? `Due in 7 days: ${esc(soonText)}` : "Nothing due in the next 7 days"}</span></li>
        <li>${ICON_OK}<span>${b.billCount} recurring ${b.billCount === 1 ? "bill" : "bills"} tracked</span></li>
      </ul>`;
  }

  // ---------- Headlines: the newest 3 from Home's groups (Work) ----------
  function news(model) {
    const host = $("d-news");
    $("d-news-meta").textContent = "";
    if (!model.body) { host.innerHTML = `<p class="hd-note">${esc(model.message)}</p>`; return; }
    const top = model.body.items.filter((i) => model.body.homeGroups.includes(i.group)).slice(0, 3);
    host.innerHTML = top.length ? `<ul class="hd-news">${top.map((i) => `<li>
        <a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.title)}<span class="visually-hidden"> (opens in a new tab)</span></a>
        <span class="hd-news-meta">${esc(i.source)} · ${esc(Brain.ago(i.publishedAt))}</span></li>`).join("")}</ul>`
      : '<p class="hd-note">No headlines right now.</p>';
  }

  // ---------- Now playing (Spotify embed) ----------
  // The demo has no Spotify embed (that would be a real playlist): a same-size sample player whose controls show "Demo only".
  async function demoMusic() {
    const host = $("d-music");
    const list = (await Demo.data()).playlist;
    host.innerHTML = `
      <div class="hd-embed hd-fake-player">
        <p class="hd-fake-now"><span class="hd-fake-label">Sample playlist</span><span class="hd-fake-title">${esc(list[0].title)}</span><span class="hd-fake-artist">${esc(list[0].artist)} · ${esc(list[0].length)}</span></p>
        <button type="button" class="btn btn-ghost" data-write="Playing music">Play</button>
        <ol class="hd-fake-list" aria-label="Up next">${list.slice(1).map((t) => `<li>${esc(t.title)} <span>${esc(t.artist)}</span></li>`).join("")}</ol>
      </div>`;
    $("d-music-link").innerHTML = '<a class="hd-link" href="#demo-only" data-write="Opening Spotify">Open in Spotify</a>';
    $("d-eq").hidden = false;
  }

  function music() {
    if (Demo.on) { demoMusic(); return; }
    const raw = (CFG.spotifyPlaylistUrl || "").trim();
    const m = raw.match(/^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album|track|artist|show|episode)\/([A-Za-z0-9]+)/);
    const host = $("d-music");
    if (!m) {
      host.innerHTML = `<p class="hd-note">${raw ? "That Spotify link isn't one Cortex can embed." : "Add a playlist link in config.js"} (<code>spotifyPlaylistUrl</code>) to play it here.</p>`;
      return;
    }
    const [, type, id] = m;
    const open = `https://open.spotify.com/${type}/${id}`;
    host.innerHTML = `
      <div class="hd-embed">
        <iframe title="Spotify player: Cortex playlist" src="https://open.spotify.com/embed/${type}/${id}?utm_source=generator&amp;theme=0"
          width="100%" height="152" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>
      </div>`;
    $("d-music-link").innerHTML = `<a class="hd-link" href="${open}" target="_blank" rel="noopener">Open in Spotify<span class="visually-hidden"> (opens in a new tab)</span></a>`;
    $("d-eq").hidden = false;
  }

  // ---------- Quick links ----------
  function links() {
    const ul = $("d-links");
    for (const l of CFG.launchers) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      // A link to one of the private Drive files stays hidden until /api/files gives its id.
      if (l.url) a.href = l.url;
      else { li.hidden = true; Drive.launcherUrl(l).then((url) => { if (url) { a.href = url; li.hidden = false; } }); }
      a.target = "_blank";
      a.rel = "noopener";
      a.innerHTML = '<span class="hd-code" aria-hidden="true"></span><span class="hd-link-label"></span><span class="visually-hidden"> (opens in a new tab)</span>';
      a.querySelector(".hd-code").textContent = l.code || l.label.slice(0, 2).toUpperCase();
      a.querySelector(".hd-link-label").textContent = l.label;
      li.appendChild(a);
      ul.appendChild(li);
    }
  }

  function bindWeather(host, after) {
    Weather.bind($("d-weather-form"), $("d-weather-city"), $("d-weather-geo"), host, after);
    Weather.subscribe(weather);
  }

  // ---------- Fixed panels that scroll inside ----------
  // A panel body that overflows becomes a keyboard stop (tabindex 0) named by its panel heading, so it can be
  // scrolled without a mouse; one that fits stays out of the tab order.
  function syncScroll(body) {
    const over = body.scrollHeight > body.clientHeight + 1;
    if (over) {
      body.tabIndex = 0;
      body.setAttribute("role", "region");
      body.setAttribute("aria-labelledby", body.closest(".hd-panel").querySelector(".hd-label").id);
    } else {
      body.removeAttribute("tabindex");
      body.removeAttribute("role");
      body.removeAttribute("aria-labelledby");
    }
  }
  const bodies = [...document.querySelectorAll(".home-desk .hd-body")];
  const resized = new ResizeObserver(() => bodies.forEach(syncScroll));
  const changed = new MutationObserver(() => bodies.forEach(syncScroll));
  for (const b of bodies) {
    resized.observe(b);
    changed.observe(b, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
  }

  music();
  links();
  return { tick, schedule, tasks, brain, ops, money, news, bindWeather };
})();
