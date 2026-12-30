// Cortex Home: what matters today. Each panel summarises another tab and links to it.
(() => {
  const CFG = window.CORTEX_CONFIG;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const { fmtTime } = Brain;

  // ---------- Today strip: date, time, weather ----------
  const ringClock = HUD.ringClock($("ring-clock"));
  $("clock-tz").textContent = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ");
  function tick() {
    const now = new Date();
    const h = now.getHours();
    const hh = CFG.clock24h ? String(h).padStart(2, "0") : String(h % 12 || 12);
    $("clock-hm").textContent = `${hh}:${String(now.getMinutes()).padStart(2, "0")}`;
    $("clock-ampm").textContent = CFG.clock24h ? "" : h < 12 ? "AM" : "PM";
    $("clock").setAttribute("datetime", now.toISOString());
    $("clock-date").textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    $("date-day").textContent = now.getDate();
    $("date-month").textContent = now.toLocaleDateString([], { month: "long" });
    $("date-weekday").textContent = now.toLocaleDateString([], { weekday: "long" });
    ringClock.set(now);
    HomeDesk.tick(now);
  }

  const wxHost = $("weather");
  function forecastLink() {
    const url = Weather.forecastUrl();
    $("forecast-link").parentElement.hidden = !url;
    if (url) $("forecast-link").href = url;
  }
  Weather.bind($("weather-form"), $("weather-city"), $("weather-geo"), wxHost, forecastLink);
  HomeDesk.bindWeather(wxHost, forecastLink);

  // ---------- Today's schedule (same calendar route and dashboard key as the Planner) ----------
  // The Planner's day view runs 6 AM to 10 PM and counts gaps of 30 minutes or more as open time.
  const DAY_START = 6, DAY_END = 22, MIN_OPEN = 30;
  const fmtDur = (m) => { const h = Math.floor(m / 60), r = Math.round(m % 60); return [h ? `${h} hr` : "", r ? `${r} min` : ""].filter(Boolean).join(" "); };

  function largestOpen(day, timed) {
    const base = new Date(day.getFullYear(), day.getMonth(), day.getDate(), DAY_START).getTime();
    const span = (DAY_END - DAY_START) * 60;
    const busy = timed
      .map((e) => [Math.max(0, (e.start - base) / 6e4), Math.min(span, (e.end - base) / 6e4)])
      .filter(([s, f]) => f > s)
      .sort((a, b) => a[0] - b[0]);
    let cur = Math.ceil(Math.max(0, (Date.now() - base) / 6e4) / 15) * 15;
    let best = null;
    const consider = (s, f) => { if (f - s >= MIN_OPEN && (!best || f - s > best[1] - best[0])) best = [s, f]; };
    for (const [s, f] of busy) { consider(cur, s); cur = Math.max(cur, f); }
    consider(cur, span);
    return best && { from: new Date(base + best[0] * 6e4), to: new Date(base + best[1] * 6e4), mins: best[1] - best[0] };
  }

  function renderSchedule(events, note) {
    const day = Brain.startOfDay(new Date());
    const next = new Date(day.getTime() + Brain.DAY);
    const evs = events.map((e) => e.allDay
      ? { ...e, start: new Date(`${e.start.slice(0, 10)}T00:00`), end: new Date(`${e.end.slice(0, 10)}T00:00`) }
      : { ...e, start: new Date(e.start), end: new Date(e.end) });
    const all = evs.filter((e) => e.allDay && e.start < next && e.end > day);
    const timed = evs.filter((e) => !e.allDay && e.start < next && e.end > day).sort((a, b) => a.start - b.start);
    const open = largestOpen(day, timed);
    setOpen(open ? open.mins : null);
    const upcoming = timed.filter((e) => e.end > new Date());
    HomeDesk.schedule({ timed, all, upcoming, open, note });
    const shown = upcoming.slice(0, 5);
    const done = timed.length - upcoming.length;

    let html = "";
    if (note) html += `<p class="panel-note">${esc(note)}</p>`;
    html += `<p class="big-line">${timed.length ? `${timed.length} event${timed.length > 1 ? "s" : ""} today` : "Nothing scheduled today"}${done ? `, ${done} done` : ""}</p>`;
    html += `<p class="sub-line">${open
      ? `Largest open block: ${fmtDur(open.mins)}, ${fmtTime(open.from)} to ${fmtTime(open.to)}`
      : "No open block of 30 minutes or more left before 10 PM"}</p>`;
    if (all.length) html += `<p class="sub-line">All day: ${all.map((e) => esc(e.title)).join(", ")}</p>`;
    if (shown.length) {
      html += `<ul class="agenda" aria-label="Coming up today">${shown.map((e) =>
        `<li><span class="agenda-time">${fmtTime(e.start)}</span><span class="agenda-title">${esc(e.title)}</span></li>`).join("")}</ul>`;
      if (upcoming.length > shown.length) html += `<p class="sub-line">${upcoming.length - shown.length} more later today</p>`;
    }
    $("schedule-body").innerHTML = html;
  }

  // deskText: the desktop panel's own wording, where it differs from the phone's.
  function scheduleMessage(text, deskText = text) {
    setOpen(null);
    $("schedule-body").innerHTML = `<p class="panel-note">${esc(text)}</p>`;
    HomeDesk.schedule({ message: deskText });
  }

  // ---------- Top 3 priorities (desktop Home): the same tasks route and dashboard key as the Planner ----------
  // Ranked by the rules in config/priorities.json (src/priorities-lib.js). "Fits today's largest open block" needs
  // the schedule, so the list is ranked again when the schedule arrives.
  let openMins = null, lastTasks = null;
  const prio = Promise.all([
    import("/src/priorities-lib.js"),
    fetch("/config/priorities.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  async function show(model) {
    lastTasks = model;
    if (!model.body) { HomeDesk.tasks(model); return; }
    const [{ rank }, config] = await prio;
    const tasks = TaskRules.prepare(model.body).tasks;
    const today = Brain.startOfDay(new Date());
    HomeDesk.tasks({ ...model, ranked: rank(tasks, { today, now: new Date(), openMinutes: openMins, config: config || undefined }), total: tasks.length });
  }
  function setOpen(mins) {
    openMins = mins;
    if (lastTasks?.body) show(lastTasks);
  }

  async function loadTasks() {
    if (Demo.on) {
      const demo = await Demo.data();
      try { await TaskRules.ready(); } catch (e) { show({ message: e.message }); return; }
      show({ body: demo.tasks(Brain.startOfDay(new Date())) });
      return;
    }
    let key = "";
    try { key = localStorage.getItem("dashKey") || ""; } catch { /* storage blocked */ }
    let res;
    try {
      res = await Drive.api("/api/tasks");
    } catch {
      show({ message: "Couldn't reach Todoist (offline or blocked)." });
      return;
    }
    if (res.status === 401) {
      const signIn = Drive.signInText("see your top tasks");
      show(signIn ? { message: signIn } : { needKey: key ? "rejected" : "missing" });
      return;
    }
    let body = null;
    try { body = await res.json(); } catch { /* not JSON */ }
    if (!res.ok || !body) {
      show({ message: res.status === 404 ? "The tasks route isn't deployed yet." : `Tasks unavailable: ${body?.error || `error ${res.status}`}.` });
      return;
    }
    // Size and topic labels come from config/topics.json. Without it Home can't hide @system tasks or private
    // titles, so it shows a message instead of guessing.
    try { await TaskRules.ready(); } catch (e) { show({ message: e.message }); return; }
    show({ body });
  }

  // ---------- Ops health (desktop Home): the Ops tab's route and the same dashboard key ----------
  async function loadOps() {
    if (Demo.on) { HomeDesk.ops({ body: (await Demo.data()).ops(new Date()) }); return; }
    let res = null, body = null;
    try { res = await Drive.api("/api/ops"); } catch { /* offline */ }
    try { body = await res?.json(); } catch { /* not JSON */ }
    HomeDesk.ops(!res ? { message: "Couldn't reach GitHub (offline or blocked)." }
      : res.status === 401 ? { message: Drive.signInText("see your projects") || "Enter your dashboard key in Top 3 to see your projects." }
      : res.status === 404 ? { message: "The Ops route isn't deployed yet." }
      : !res.ok || !body ? { message: `Projects unavailable: ${body?.error || `error ${res.status}`}.` }
      : { body });
  }

  // ---------- Money this month (desktop Home): the J&M P&L sheet, read in this browser like the Finances tab ----------
  async function loadMoney(fresh = false) {
    try {
      const [{ loadSheetFinance }, { upcoming }, { buildModel }] = await Promise.all([import("/finance-source.js"), import("/src/finance-sheet.js"), import("/src/finance-model.js")]);
      const r = await loadSheetFinance({ fresh });
      if ("message" in r) { HomeDesk.money({ message: r.message }); return; }
      const f = r.result.finance;
      const m = buildModel(f, new Date());
      HomeDesk.money({ body: { income: m.income.net, out: m.commitments.total + (m.allocation.recorded.savings || 0), left: m.unallocated.recorded, leftLabel: m.unallocated.label, complete: m.unallocated.complete, attention: m.attention.filter((a) => a.level === "high").length, soon: upcoming(f, new Date(), 7), billCount: f.bills.length, modifiedTime: r.result.modifiedTime } });
    } catch {
      HomeDesk.money({ message: "Couldn't read the finance sheet." });
    }
  }

  // ---------- Headlines (desktop Home): the News tab's route, newest 3 from Home's groups ----------
  async function loadNews() {
    if (Demo.on) { HomeDesk.news({ body: (await Demo.data()).news(new Date()) }); return; }
    let res = null, body = null;
    try { res = await Drive.api("/api/news"); } catch { /* offline */ }
    try { body = await res?.json(); } catch { /* not JSON */ }
    HomeDesk.news(!res ? { message: "Couldn't reach the news feeds." }
      : res.status === 401 ? { message: Drive.signInText("see headlines") || "Enter your dashboard key in Top 3 to see headlines." }
      : !res.ok || !body ? { message: `Headlines unavailable: ${body?.error || `error ${res.status}`}.` }
      : { body });
  }

  // One failing source shows its own message here and leaves the rest of Home alone.
  async function loadSchedule() {
    const day = Brain.startOfDay(new Date());
    const to = new Date(day.getTime() + Brain.DAY);
    if (Demo.on) { renderSchedule((await Demo.data()).calendar(day, to).events, ""); return; }
    let key = "";
    try { key = localStorage.getItem("dashKey") || ""; } catch { /* storage blocked */ }
    let res;
    try {
      res = await Drive.api(`/api/calendar?from=${day.toISOString()}&to=${to.toISOString()}`);
    } catch {
      scheduleMessage("Couldn't reach the calendar (offline or blocked).");
      return;
    }
    const signIn = res.status === 401 && Drive.signInText("see today's events");
    if (signIn) { scheduleMessage(signIn); return; }
    if (res.status === 401) {
      // The phone Home has no key form, so it still points at the Planner; the desktop form is under Top 3.
      scheduleMessage(
        key ? "Your dashboard key wasn't accepted. Open the Planner to enter it again." : "Open the Planner once and enter your dashboard key to see today's events here.",
        key ? "Your dashboard key wasn't accepted. Enter it again under Top 3 priorities." : "Enter your dashboard key under Top 3 priorities to see today's events here.",
      );
      return;
    }
    let body = null;
    try { body = await res.json(); } catch { /* not JSON */ }
    if (!res.ok || !body) {
      scheduleMessage(res.status === 404 ? "The calendar route isn't deployed yet." : `Calendar unavailable: ${body?.error || `error ${res.status}`}.`);
      return;
    }
    const skipped = body.errors || [];
    renderSchedule(body.events || [], skipped.length ? `Skipped ${skipped.length === 1 ? "a calendar feed" : `${skipped.length} calendar feeds`}.` : "");
  }

  // ---------- Dashboard key form (desktop Top 3) ----------
  // Saves to the same localStorage entry as the Planner, then reloads the schedule and tasks at once.
  // The key is never logged or shown: the field is a password field and is cleared on save.
  $("d-key-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (Demo.on) return;
    const input = $("d-key");
    const value = input.value.trim();
    if (!value) return;
    try { localStorage.setItem("dashKey", value); } catch {
      $("d-key-err").textContent = "This browser blocked saving the key, so it can't be kept.";
      return;
    }
    input.value = "";
    $("d-key-err").textContent = "Checking the key…";
    await Promise.all([loadSchedule(), loadTasks(), loadOps(), loadMoney(), loadNews()]);
    // Accepted: the form is gone, so move focus to the Top 3 heading instead of losing it.
    if ($("d-key-form").hidden) $("d-h-pri").focus();
    else input.focus();
  });

  // ---------- Second Brain ----------
  function plural(n, one, many = `${one}s`) { return `${n} ${n === 1 ? one : many}`; }

  function renderBrain(state) {
    const host = $("brain-body");
    if (state.mode === "idle") {
      host.innerHTML = `<p class="panel-note">${esc(Brain.idleText(state))}</p>`;
      HomeDesk.brain(state);
      return;
    }
    HomeDesk.brain(state);
    const s = Brain.stats(state.files);
    const sweep = Brain.routine("Claude", /sweep/i);
    const muse = Brain.routine("Muse");
    const next = sweep ? Brain.nextOccurrence(sweep.day, sweep.time) : null;
    const short = (d) => `${d.toLocaleDateString([], { weekday: "short" })} ${fmtTime(d)}`;
    const lastSweep = s.lastSweep
      ? `Last sweep: ${short(s.lastSweep)}${s.daysSince >= 7 ? ` (${plural(s.daysSince, "day")} ago)` : ""}`
      : "Last sweep: none found yet";
    const museLine = muse
      ? `Muse checks the sweep ${new Date(2000, 0, 2 + muse.day).toLocaleDateString([], { weekday: "long" })}s at ${fmtTime(new Date(`2000-01-01T${muse.time}`))}. Cortex can't confirm its runs yet.`
      : "";
    host.innerHTML = `
      <p class="big-line">${plural(s.total, "note")}, ${s.newThisWeek} new this week</p>
      <p class="sub-line"><span class="state-icon" aria-hidden="true">${s.sweepFresh ? "✓" : "!"}</span> ${esc(lastSweep)}${next ? ` · next: ${esc(short(next))}` : ""}</p>
      ${s.lastSweep && !s.sweepFresh ? '<p class="sub-line warn-text">The weekly sweep is overdue.</p>' : ""}
      ${museLine ? `<p class="sub-line">${esc(museLine)}</p>` : ""}`;
  }

  // ---------- Go to: every tab, plus quick links ----------
  const TABS = [
    ["/planner", "Planner", "Schedule, open hours and task buckets", ""],
    ["/finances", "Finances", "Each month, bills due, debt and savings", ""],
    ["/briefing", "Briefing", "This morning's briefing and approvals", ""],
    ["/news", "News", "Headlines by category", ""],
    ["/vault", "Vault", "Notes you can understand and find", ""],
    ["/ops", "Ops", "Is everything healthy, and what shipped", ""],
  ];
  function renderGoto() {
    $("goto").innerHTML = TABS.map(([href, label, job, soon]) => `
      <li><a href="${href}"><span class="goto-label">${label}</span><span class="goto-job">${job}${soon ? `<span class="goto-soon"> · ${soon}</span>` : ""}</span></a></li>`).join("");
    const ul = $("launchers");
    for (const l of CFG.launchers) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      // A link to one of the private Drive files stays hidden until /api/files gives its id.
      if (l.url) a.href = l.url;
      else { li.hidden = true; Drive.launcherUrl(l).then((url) => { if (url) { a.href = url; li.hidden = false; } }); }
      a.target = "_blank";
      a.rel = "noopener";
      a.innerHTML = '<span class="launch-code" aria-hidden="true"></span><span class="launch-label"></span><span class="visually-hidden"> (opens in a new tab)</span>';
      a.querySelector(".launch-code").textContent = l.code || l.label.slice(0, 2).toUpperCase();
      a.querySelector(".launch-label").textContent = l.label;
      li.appendChild(a);
      ul.appendChild(li);
    }
  }

  // ---------- Boot ----------
  renderGoto();
  // One interval drives both clocks. It stops when the page is hidden for good or put in the back/forward cache.
  tick();
  let clock = setInterval(tick, 1000);
  addEventListener("pagehide", () => { clearInterval(clock); clock = null; });
  addEventListener("pageshow", (e) => { if (e.persisted && !clock) { tick(); clock = setInterval(tick, 1000); } });
  // Weather, calendar and tasks load only once signed in (or in the demo); signed out, Home is the sign-in screen.
  let started = false;
  function start() {
    started = true;
    Weather.refresh(wxHost).then(forecastLink);
    loadSchedule();
    loadTasks();
    loadOps();
    loadMoney();
    loadNews();
    setInterval(loadNews, 30 * 60000);
    setInterval(() => Weather.refresh(wxHost), 15 * 60000);
    setInterval(() => { loadSchedule(); loadTasks(); loadOps(); loadMoney(true); }, 10 * 60000);
  }
  Brain.boot({
    onUpdate(state) {
      renderBrain(state);
      if (state.auth === "in" && !started) start();
      window.HomeAssistant?.update(state);
    },
  });
})();
