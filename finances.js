// Cortex Finances: the J&M P&L sheet, read in this browser (finance-source.js), worked out by src/finance-model.js
// and drawn here. This file only presents: every money rule lives in the model so the tests cover it.
// Reading rules for the page: short labels, one idea per line, details folded away,
// and every figure carries a word for its status (Recorded plan, Estimate, Confirmed, Unknown, Conflict), so
// nothing depends on colour. Charts repeat numbers that are also written out or in a table.
import { loadSheetFinance } from "/finance-source.js";
import { buildModel, whatIf, STATUS, shortDate } from "/src/finance-model.js";
import { amount as parseAmount } from "/src/finance-sheet.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Display rounding only: whole dollars by default, cents in tables. */
const money = (n, cents = false) => (n == null ? "Unknown" : n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }));
const signed = (n) => (n == null ? "Unknown" : n < 0 ? `−${money(-n)}` : money(n));
const pct = (f) => (f == null ? "Unknown" : `${Math.round(f * 1000) / 10}%`);
const monthsText = (n) => (n == null ? "Unknown" : `${(Math.round(n * 10) / 10).toFixed(1)} months`);
const SECTIONS = ["fin-overview", "fin-accounts", "fin-networth", "fin-paychecks", "fin-spending", "fin-subscriptions", "fin-budget", "fin-upcoming", "fin-whatif", "fin-attention", "fin-timeline", "fin-allocation", "fin-safety", "fin-debt", "fin-trends", "fin-bills", "fin-sources"];
const ICON = { confirmed: "✓", recorded: "•", reported: "•", estimate: "≈", unknown: "?", conflict: "!", computed: "=" };

/** A status word with a shape, never colour alone. */
const badge = (status, text = STATUS[status]) => `<span class="fin-badge b-${esc(status)}"><span aria-hidden="true">${ICON[status] || "•"}</span> ${esc(text)}</span>`;

let ctx = { url: "", gids: {} };
/** The model the what-if form works from; null until the sheet has been read. */
let current = null;
/** A link to a tab and range in the sheet: "Recurring Expenses, row 7". */
function sheetLink(ref, text) {
  if (!ref) return "";
  const rows = /^[A-Z]+(\d+)(?::[A-Z]+(\d+))?$/.exec(ref.range);
  const where = rows ? (rows[2] && rows[2] !== rows[1] ? `rows ${rows[1]}–${rows[2]}` : `row ${rows[1]}`) : ref.range;
  const gid = ctx.gids?.[ref.tab];
  const href = ctx.url && gid != null ? `${ctx.url}#gid=${gid}&range=${encodeURIComponent(ref.range)}` : ctx.url || "#";
  const label = text ? `${text}<span class="visually-hidden">: ${esc(ref.tab)}, ${esc(where)}</span>` : esc(`${ref.tab}, ${where}`);
  return `<a class="fin-src" href="${esc(href)}" target="_blank" rel="noopener">${label}<span class="visually-hidden"> (opens the sheet in a new tab)</span></a>`;
}
const when = (iso, today) => {
  const d = new Date(`${iso}T00:00:00`);
  const days = Math.round((d - today) / 864e5);
  return days === 0 ? "Today" : days === 1 ? "Tomorrow" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
};
const table = (caption, head, rows, cls = "") => `<div class="table-scroll fin-scroll" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="fin-table ${cls}">
  <caption class="visually-hidden">${esc(caption)}</caption>
  <thead><tr>${head.map((h, i) => `<th scope="col"${i && (typeof h === "string" || h.num !== false) ? ' class="num"' : ""}>${esc(typeof h === "string" ? h : h.label)}</th>`).join("")}</tr></thead>
  <tbody>${rows.join("")}</tbody></table></div>`;
/** "61 days old", "today". */
const ageWords = (n) => (n == null ? "no date" : n <= 0 ? "from today" : n === 1 ? "1 day old" : `${n} days old`);
const oldBadge = () => `<span class="fin-badge b-old"><span aria-hidden="true">!</span> Old</span>`;
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2027-04" -> "April 2027". */
const monthName = (ymText) => { const [y, mo] = ymText.split("-").map(Number); return `${MONTHS_LONG[mo - 1]} ${y}`; };
const DATE_WORD = { source: "As of", note: "Note mentions", received: "Received", record: "Record dated" };
/** Where a balance's date comes from and how old it is; old ones get a word, not just a colour. */
function balanceDate(a) {
  if (!a.date) return `${badge("unknown", "Undated")} No date in the sheet`;
  return `${esc(DATE_WORD[a.dateKind] || "Dated")} ${esc(shortDate(a.date))} · ${esc(ageWords(a.age))}${a.stale ? ` ${oldBadge()}` : ""}`;
}
const more = (summary, body, open = false) => `<details class="fin-more"${open ? " open" : ""}><summary>${summary}</summary><div class="fin-more-body">${body}</div></details>`;

async function load(fresh = false) {
  $("btn-refresh").disabled = true;
  $("fin-updated").textContent = "Reading the J&M P&L sheet…";
  const r = await loadSheetFinance({ fresh });
  $("btn-refresh").disabled = false;
  if ("message" in r) {
    current = null;
    // A failed read shows the reason everywhere. Sample numbers are never swapped in.
    $("fin-updated").textContent = r.message;
    for (const id of SECTIONS) $(id).innerHTML = `<p class="panel-note">${esc(r.message)}</p>`;
    return;
  }
  try {
    render(r.result);
  } catch (e) {
    current = null;
    const msg = `The sheet was read, but Cortex couldn't work out the numbers (${e.message}). Nothing is shown, so a partial result isn't mistaken for the whole.`;
    $("fin-updated").textContent = msg;
    for (const id of SECTIONS) $(id).innerHTML = `<p class="panel-note">${esc(msg)}</p>`;
  }
}

function render({ finance: f, modifiedTime, url, name, gids }) {
  ctx = { url, gids: gids || {} };
  const link = $("fin-sheet-link");
  link.href = url;
  link.hidden = false;
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const m = buildModel(f, today);
  const missingTabs = f.missing.length ? ` Couldn't find ${f.missing.length === 1 ? "the tab" : "these tabs"}: ${f.missing.join(", ")}, so those parts are empty.` : "";
  $("fin-updated").innerHTML = `From <strong>${esc(name)}</strong>${modifiedTime ? `, edited ${esc(Brain.ago(modifiedTime))}` : ""}. An edit time is when the file changed, not when balances were checked.${esc(missingTabs)}`;
  current = m;
  renderFreshness(m);
  renderOverview(m);
  renderAccounts(m);
  renderNetWorth(m);
  renderUpcoming(m, start);
  renderPaychecks(m, start);
  renderSpending(m);
  renderSubscriptions(m, start);
  renderBudget(m);
  renderWhatIf();
  renderAttention(m);
  renderTimeline(m, start);
  renderAllocation(m);
  renderSafety(m);
  renderDebt(m);
  renderTrends(m);
  renderBills(m);
  renderSources(m);
}

// ---------- 1. Overview ----------
function card(title, value, status, lines, extra = "", statusText = undefined) {
  return `<li class="fin-card panel">
    <h3 class="fin-card-title">${esc(title)}</h3>
    <p class="fin-card-value">${value}</p>
    <p class="fin-card-status">${badge(status, statusText)}</p>
    ${lines.filter(Boolean).map((l) => `<p class="fin-card-line">${l}</p>`).join("")}
    ${extra}
  </li>`;
}
const MISSING_WORD = { groceries: "groceries", fuel: "fuel", cards: "card minimums", reserves: "irregular costs", planned: "planned bills", unknown: "bills with no amount", savings: "savings transfers" };
function renderOverview(m) {
  const inc = m.income;
  const c = m.commitments;
  const u = m.unallocated;
  const cov = m.coverage;
  const excluded = inc.excluded.length ? more(`Not counted (${inc.excluded.length})`, `<ul class="fin-list">${inc.excluded.map((x) => `<li>${esc(x.name)}: ${money(x.amount)} a ${x.per} (${esc(x.note)}). ${sheetLink(x.ref)}</li>`).join("")}</ul>`) : "";
  const addsStatus = c.adds.some((a) => a.status === "unknown") ? "unknown" : c.adds.every((a) => a.status === "confirmed") ? "confirmed" : "estimate";
  const nw = m.netWorth;
  const cash = m.accountView.cashOnHand;
  const cashGroup = m.accountView.groups.find((g) => g.name === "Cash");
  $("fin-overview").innerHTML = `<ul class="fin-cards">
    ${card("Net worth", nw ? money(nw.value) : "Unknown", nw ? "estimate" : "unknown", nw ? [
      `Record dated ${esc(shortDate(nw.date))}, ${esc(ageWords(nw.age))}.${nw.stale ? ` ${oldBadge()}` : ""}`,
      nw.change != null ? `${nw.change >= 0 ? "Up" : "Down"} ${money(Math.abs(nw.change))} since the ${esc(shortDate(nw.previousDate))} record.` : "",
      sheetLink(nw.ref),
    ] : ["No dated net worth record in the sheet."])}
    ${card("Cash on hand", cash.count ? money(cash.total) : "Unknown", cash.count ? (cash.unknown ? "unknown" : "reported") : "unknown", cash.count ? [
      `${cash.count} ${cash.count === 1 ? "account" : "accounts"}${cash.unknown ? `, ${cash.unknown} with no balance` : ""}. Kids' savings and retirement left out.`,
      cash.billsReserve ? `Includes ${money(cash.billsReserve)} in the bills reserve, which pays bills.` : "",
      cashGroup?.oldest ? `Balances from ${esc(shortDate(cashGroup.oldest))}${cashGroup.newest !== cashGroup.oldest ? ` to ${esc(shortDate(cashGroup.newest))}` : ""}.${cashGroup.stale ? ` ${oldBadge()}` : ""}` : "No balance dates recorded.",
    ] : ["No cash balances in the sheet."])}
    ${m.creditScore ? card("Credit score", String(m.creditScore.value), "reported", [m.creditScore.date ? `As of ${esc(shortDate(m.creditScore.date))}.` : "No date in the sheet.", m.creditScore.source ? esc(m.creditScore.source) : "", sheetLink(m.creditScore.ref)]) : ""}
    ${card("Take-home a month", money(inc.net), inc.status, [
      inc.sources.length ? `Counts: ${esc(inc.sources.join(", "))}.` : "",
      inc.perPaycheck != null ? `About ${money(inc.perPaycheck)} a paycheck.` : "",
      sheetLink(inc.ref),
    ], excluded)}
    ${card("Monthly commitments", money(c.total), "recorded", [
      c.adds.length ? `With sheet estimates: <strong>${money(c.withEstimates)}</strong> ${badge(addsStatus)}` : "",
      c.adds.length ? `Adds ${esc(c.adds.map((a) => `${a.label.toLowerCase()} ${money(a.amount)}`).join(", "))}.` : "",
      c.parent.count ? `Not counted: ${money(c.parent.total)} a month on a parent's card.` : "",
    ])}
    ${card(u.label, signed(u.recorded), u.complete ? "recorded" : "unknown", [
      u.complete ? "" : `<strong>Incomplete.</strong> Not in the plan: ${esc(u.missing.map((x) => MISSING_WORD[x.key] || x.key).join(", "))}.`,
      u.afterEstimates != null && !u.complete ? `After sheet estimates: <strong>${signed(u.afterEstimates)}</strong> ${badge("estimate")}${u.afterEstimates < 0 ? " That's more going out than estimated take-home." : ""}` : "",
      "Not money to spend: the sheet has no dated cash balance or unpaid-bills list.",
    ], "", u.complete ? undefined : "Incomplete")}
    ${card("Emergency coverage", cov.valid ? `About ${monthsText(cov.normal)}` : "Unknown", cov.valid ? (cov.confirmed ? "confirmed" : "estimate") : "unknown", cov.valid ? [
      m.runway.normal ? `That's to about ${esc(monthName(m.runway.normal))}, if the counted cash is still there today.` : "",
      `Job loss: about ${monthsText(cov.jobLoss)}${m.runway.jobLoss ? `, to about ${esc(monthName(m.runway.jobLoss))}` : ""}${cov.insurance != null ? ", with replacement health insurance" : ""}.`,
      `Cash counted: ${money(cov.cash)}${cov.cashDate ? `, ${cov.cashDateKind === "report" ? "report date" : "as of"} ${esc(shortDate(cov.cashDate))}` : ", undated"}.${cov.cashDateKind === "report" ? " Not a bank balance date." : ""}`,
      "Leaves out the bills reserve, kids' savings and retirement.",
    ] : ["Needs a cash amount and monthly essentials in the sheet."])}
  </ul>`;
}

// ---------- How old the balances are ----------
function renderFreshness(m) {
  const fr = m.accountView.freshness;
  const el = $("fin-fresh");
  if (!fr.newest) { el.hidden = true; return; }
  el.hidden = false;
  const range = fr.newestAge === fr.oldestAge ? `${ageWords(fr.newestAge)}` : `${fr.newestAge} to ${fr.oldestAge} days old`;
  el.innerHTML = `${fr.stale ? oldBadge() : badge("reported", "Dated")} <strong>Balances in the sheet are ${esc(range)}</strong> (newest ${esc(shortDate(fr.newest))}, oldest ${esc(shortDate(fr.oldest))})${fr.undated ? `, and ${fr.undated} ${fr.undated === 1 ? "has" : "have"} no date` : ""}. Cortex never connects to a bank, so they change only when the sheet is updated.`;
}

// ---------- Accounts (grouped by type, with owner and how old each balance is) ----------
const GROUP_NOTE = { "Kids' savings": "The kids' money. Not counted in the totals.", Property: "An estimate, not an appraisal.", Retirement: "Locked up for retirement." };
function renderAccounts(m) {
  const v = m.accountView;
  if (!v.accounts.length) { $("fin-accounts").innerHTML = '<p class="panel-note">No balances found in the sheet.</p>'; return; }
  const t = v.totals;
  const acct = (a) => `<li class="acct">
    <p class="acct-head"><span class="acct-name">${esc(a.name)}</span> <span class="acct-amt">${a.balance == null ? "Unknown" : money(a.balance, true)}</span></p>
    <p class="acct-meta">${esc(a.owner === "Not recorded" ? "Owner not recorded" : a.owner)}${a.detail ? ` · ${esc(a.detail)}` : ""}</p>
    <p class="acct-meta">${balanceDate(a)} · ${badge(a.status)} ${sheetLink(a.ref, "Sheet")}</p>
  </li>`;
  $("fin-accounts").innerHTML = `
    <p class="fin-lead">Assets <strong>${money(t.assets)}</strong> · Owed <strong>${money(t.liabilities)}</strong> · Net <strong>${signed(t.net)}</strong> ${t.mixedDates ? badge("estimate", "Mixed dates") : ""}</p>
    <p class="fin-note">Adds balances from different dates${t.unknown ? `; ${t.unknown} ${t.unknown === 1 ? "balance is" : "balances are"} unknown and left out` : ""}. Kids' savings aren't counted.</p>
    ${v.groups.map((g) => `<h3 class="fin-h3 acct-group"><span>${esc(g.name)}${g.kind === "liability" ? " (owed)" : ""}</span> <span class="acct-amt">${money(g.total)}${g.unknown ? ` + ${g.unknown} unknown` : ""}</span></h3>
      ${GROUP_NOTE[g.name] ? `<p class="fin-note acct-note">${esc(GROUP_NOTE[g.name])}</p>` : ""}
      <ul class="acct-list">${g.accounts.map(acct).join("")}</ul>`).join("")}
    ${v.fromNotes ? `<p class="fin-note">Accounts marked "only in a note" have a balance in the Savings note but no row in its accounts table.</p>` : ""}`;
}

// ---------- Net worth ----------
/** Net worth records on a time axis. Solid line between nearby records, dashed across long gaps with no data. Decorative: the table repeats it. */
function netWorthChart(points, gaps) {
  if (points.length < 2) return "";
  const t = points.map((p) => Date.parse(p.date));
  const v = points.map((p) => p.value);
  const t0 = Math.min(...t), t1 = Math.max(...t);
  const lo = Math.min(0, ...v), hi = Math.max(...v) || 1;
  const x = (ms) => 8 + ((ms - t0) / (t1 - t0 || 1)) * 284;
  const y = (n) => 92 - ((n - lo) / (hi - lo || 1)) * 80;
  const gapAt = new Set(gaps.map((g) => g.to));
  const segs = points.slice(1).map((p, i) => `<line x1="${x(t[i])}" y1="${y(v[i])}" x2="${x(t[i + 1])}" y2="${y(v[i + 1])}" class="${gapAt.has(p.date) ? "nw-gap" : "nw-line"}"/>`).join("");
  return `<svg class="nw-chart" viewBox="0 0 300 100" aria-hidden="true" focusable="false">
    <line x1="8" y1="${y(0)}" x2="292" y2="${y(0)}" class="ch-axis"/>
    ${segs}
    ${points.map((p, i) => `<circle cx="${x(t[i])}" cy="${y(v[i])}" r="3.2" class="nw-dot"/>`).join("")}
  </svg>`;
}
function renderNetWorth(m) {
  const nw = m.netWorth;
  if (!nw) { $("fin-networth").innerHTML = '<p class="panel-note">No dated net worth records on Net Worth History.</p>'; return; }
  const assets = nw.assets.filter((x) => x.amount != null && x.amount !== 0);
  const debts = nw.liabilities.filter((x) => x.amount != null && x.amount !== 0);
  const first = nw.points[0], last = nw.points[nw.points.length - 1];
  $("fin-networth").innerHTML = `
    <p class="fin-big">${money(nw.value)} ${badge("estimate")}</p>
    <p class="fin-note">Record dated ${esc(shortDate(nw.date))}, ${esc(ageWords(nw.age))}.${nw.stale ? ` ${oldBadge()}` : ""}${nw.change != null ? ` ${nw.change >= 0 ? "Up" : "Down"} <strong>${money(Math.abs(nw.change))}</strong> since the ${esc(shortDate(nw.previousDate))} record.` : ""} ${sheetLink(nw.ref)}</p>
    ${netWorthChart(nw.points, nw.gaps)}
    ${nw.points.length >= 2 ? `<p class="trend-axis" aria-hidden="true"><span>${esc(shortDate(first.date))}</span><span>${esc(shortDate(last.date))}</span></p>
    <p class="fin-note">${nw.points.length} records. ${nw.gaps.length ? "Dashed lines cross years with no records, so they don't show what happened in between." : "Lines join records; they don't show what happened in between."}</p>` : ""}
    ${table("What the latest net worth record is made of", ["Part", "Amount"], [
      ...assets.map((x) => `<tr><th scope="row">${esc(x.label)}</th><td class="num">${money(x.amount)}</td></tr>`),
      ...debts.map((x) => `<tr><th scope="row">${esc(x.label)} (owed)</th><td class="num">−${money(x.amount)}</td></tr>`),
      `<tr class="fin-total"><th scope="row">Net worth</th><td class="num">${money(nw.value)}</td></tr>`,
    ])}
    ${nw.basis ? `<p class="fin-note"><strong>Basis:</strong> ${esc(nw.basis)}</p>` : ""}
    <p class="fin-note">The balances under Accounts add up to ${signed(m.accountView.totals.net)}${m.accountView.totals.mixedDates ? ", from different dates" : ""}.</p>`;
}

// ---------- Upcoming bills ----------
const UP_KIND = { bill: "Bill", debt: "Debt payment", card: "Card payment" };
const inDays = (n) => (n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`);
function renderUpcoming(m, today) {
  const u = m.upcomingBills;
  const row = (i) => `<li class="tl-item up-item${i.soon ? " up-soon" : ""}">
    <span class="tl-when">${esc(when(i.date, today))}</span>
    <span class="tl-name">${esc(i.name)}</span>
    <span class="tl-amt">${i.amount != null ? money(i.amount, true) : "No amount"}</span>
    <span class="tl-meta">${i.soon ? `<span class="fin-badge b-soon"><span aria-hidden="true">!</span> ${esc(inDays(i.days))}</span>` : esc(inDays(i.days))} · ${esc(i.kind === "bill" ? i.group : UP_KIND[i.kind])}${i.frequency ? `, ${esc(i.frequency.toLowerCase())}` : ""} · From ${esc(i.paidFrom || "not recorded")}${i.priceFromNote ? " · Price from the note" : ""}${i.kind === "card" ? " · Minimum not recorded" : ""} · ${sheetLink(i.ref, "Sheet")}</span>
  </li>`;
  const top = u.items.slice(0, 8);
  const rest = u.items.slice(8);
  const soonText = u.soon.count
    ? `<strong>${u.soon.count} due in the next ${u.soonDays} days</strong>: ${money(u.soon.total, true)}${u.soon.unknown ? `, plus ${u.soon.unknown} with no amount` : ""}.`
    : `Nothing is due in the next ${u.soonDays} days.`;
  $("fin-upcoming").innerHTML = `
    <p class="fin-lead">${soonText}</p>
    <p class="fin-note">Next ${u.days} days: ${u.items.length} ${u.items.length === 1 ? "payment" : "payments"}, <strong>${money(u.total, true)}</strong> from household money${u.unknown ? `, plus ${u.unknown} with no amount` : ""}.${u.parentCount ? ` ${money(u.parentTotal, true)} more is on a parent's card.` : ""} Due dates come from the sheet; it doesn't record what's been paid.</p>
    ${u.items.length ? `<ol class="tl">${top.map(row).join("")}</ol>${rest.length ? more(`Show ${rest.length} more`, `<ol class="tl" start="${top.length + 1}">${rest.map(row).join("")}</ol>`) : ""}` : `<p class="panel-note">Nothing with a due date in the next ${u.days} days.</p>`}
    ${u.noDate.length ? more(`No usable due date in the sheet (${u.noDate.length})`, `<p class="fin-note">These aren't in the list above. Add a due date in the sheet to see them here.</p><ul class="fin-list">${u.noDate.map((x) => `<li><strong>${esc(x.name)}</strong>${x.amount != null ? `, ${money(x.amount, true)}` : ""} (${esc(x.frequency || "how often not recorded")}): ${esc(x.why)}. ${sheetLink(x.ref)}</li>`).join("")}</ul>`) : ""}`;
}

// ---------- Bills by paycheck ----------
function renderPaychecks(m, today) {
  const p = m.paychecks;
  if (!p) { $("fin-paychecks").innerHTML = '<p class="panel-note">The sheet needs a dated paystub and pay period on the paycheck history tab to group bills by paycheck.</p>'; return; }
  const item = (i) => `<li class="pc-item"><span class="tl-when">${esc(when(i.date, today))}</span> <span class="tl-name">${esc(i.name)}</span> <span class="tl-amt">${i.amount != null ? money(i.amount, true) : "No amount"}</span>${i.parent ? ` <span class="fin-tag">Parent's card</span>` : ""}${i.kind === "card" ? ` <span class="fin-tag">Minimum not recorded</span>` : ""}</li>`;
  const slot = (w) => `<li class="pc-slot">
    <h3 class="fin-h3 pc-head">${w.payday ? `Payday ${esc(when(w.from, today))}` : "Before the next payday"} <span class="pc-range">${esc(shortDate(w.from))} to ${esc(shortDate(w.to))}</span></h3>
    <dl class="fin-facts">
      ${w.payday ? `<div><dt>Paycheck</dt><dd>${money(w.paycheck, true)} ${badge("estimate", "Predicted")}</dd></div>` : ""}
      <div><dt>Bills due</dt><dd>${money(w.total, true)}${w.unknown ? ` + ${w.unknown} unknown` : ""}</dd></div>
      ${w.payday ? `<div><dt>Left after bills</dt><dd>${signed(w.left)}</dd></div>` : ""}
    </dl>
    ${w.items.length ? `<ul class="pc-list">${w.items.map(item).join("")}</ul>` : '<p class="panel-note">Nothing due in this stretch.</p>'}
  </li>`;
  $("fin-paychecks").innerHTML = `
    <p class="fin-lead">Each paycheck against the bills due before the next one, every ${p.periodDays} days.</p>
    ${p.reserve?.perPeriod != null ? `<p class="fin-note">The bills reserve gets ${money(p.reserve.perPeriod, true)} from each paycheck. ${sheetLink(p.reserve.ref)}</p>` : ""}
    <ol class="pc-slots">${p.windows.map(slot).join("")}</ol>
    <p class="fin-note">"Left after bills" is before groceries, fuel, savings transfers and other spending, so it isn't money to spend. Bills on a parent's card are listed but not counted. Paydays are predicted from the paystub dated on the sheet. ${sheetLink(p.ref)}</p>`;
}

// ---------- Tracked bills: latest month against the month before ----------
function renderSpending(m) {
  const sp = m.spending;
  if (!sp) { $("fin-spending").innerHTML = '<p class="panel-note">Bill Trends has no recorded payments yet, so there is nothing to compare.</p>'; return; }
  const L = sp.latest, P = sp.previous, lf = sp.likeForLike;
  const diff = lf ? lf.latest - lf.previous : null;
  const pctText = lf && lf.previous ? ` (${Math.round((Math.abs(diff) / lf.previous) * 100)}%)` : "";
  const lead = lf
    ? `<strong>${esc(monthLabel(L.month))}${L.partial ? " so far" : ""}: ${money(lf.latest, true)}</strong>, ${Math.abs(diff) < 0.005 ? "the same as" : `${diff > 0 ? "up" : "down"} ${money(Math.abs(diff), true)}${pctText} on`} ${esc(monthLabel(P.month))}, for ${esc(lf.services.join(", "))}.`
    : `<strong>${esc(monthLabel(L.month))}: ${money(L.total, true)}</strong> for ${L.count} of ${sp.services.length} tracked bills; ${esc(monthLabel(P.month))} has none of the same bills recorded, so there's nothing like for like to compare.`;
  const max = Math.max(...sp.months.map((x) => x.total), 1);
  const w = 100 / Math.max(sp.months.length, 1);
  const bars = `<svg class="fin-chart" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <line x1="0" y1="39.5" x2="100" y2="39.5" class="ch-axis"/>
    ${sp.months.map((x, i) => `<rect x="${i * w + w * 0.15}" y="${39 - (x.total / max) * 36}" width="${w * 0.7}" height="${(x.total / max) * 36}" class="${x.count < sp.services.length ? "ch-partial" : "ch-bar"}"/>`).join("")}
  </svg>`;
  const change = (a, b) => (a == null || b == null ? "–" : Math.abs(a - b) < 0.005 ? "Same" : `${a > b ? "+" : "−"}${money(Math.abs(a - b), true)}`);
  $("fin-spending").innerHTML = `
    <p class="fin-lead">${lead}</p>
    ${L.count < sp.services.length ? `<p class="fin-note">${esc(monthLabel(L.month))} has ${L.count} of ${sp.services.length} tracked bills recorded so far.</p>` : ""}
    ${sp.thisMonthCount === 0 && L.month !== sp.thisMonth ? `<p class="fin-note">No payments are recorded for ${esc(monthLabel(sp.thisMonth))} yet.</p>` : ""}
    ${sp.average ? `<p class="fin-note">A typical month with every tracked bill recorded: ${money(sp.average.total, true)} (average of ${sp.average.months} months).</p>` : ""}
    ${table(`Tracked bills, ${monthLabel(L.month)} and ${monthLabel(P.month)}`, ["Bill", monthLabel(L.month), monthLabel(P.month), "Change"], sp.per.map((x) =>
      `<tr><th scope="row">${esc(x.service)}</th><td class="num">${x.latest == null ? "No record" : money(x.latest, true)}</td><td class="num">${x.previous == null ? "No record" : money(x.previous, true)}</td><td class="num">${esc(change(x.latest, x.previous))}</td></tr>`))}
    <h3 class="fin-h3">Last ${sp.months.length} months</h3>
    ${bars}
    ${sp.months.length ? `<p class="trend-axis" aria-hidden="true"><span>${esc(monthLabel(sp.months[0].month))}</span><span>${esc(monthLabel(sp.months[sp.months.length - 1].month))}</span></p>` : ""}
    ${more("Show the numbers", table("Tracked bills paid by month", ["Month", "Paid", "Bills recorded"], sp.months.map((x) => `<tr><th scope="row">${esc(monthLabel(x.month))}</th><td class="num">${money(x.total, true)}</td><td class="num">${x.count} of ${sp.services.length}</td></tr>`)))}
    <p class="fin-note">Only the bills Bill Trends tracks (${esc(sp.services.join(", "))}), not all spending: the sheet has no list of purchases. Lighter bars are months with some bills unrecorded.</p>`;
}

// ---------- Subscriptions ----------
function renderSubscriptions(m, today) {
  const sb = m.subscriptions;
  if (!sb.count) { $("fin-subscriptions").innerHTML = '<p class="panel-note">No subscriptions found on the Recurring Expenses tab.</p>'; return; }
  const row = (x) => `<tr><th scope="row">${esc(x.name)}${x.parent ? ` <span class="fin-tag">Parent's card</span>` : ""}</th><td class="num">${x.monthly == null ? "Unknown" : money(x.monthly, true)}</td><td class="num">${x.yearly == null ? "Unknown" : money(x.yearly, true)}</td><td class="num">${x.next ? esc(when(x.next, today)) : "–"}</td><td>${esc(x.renewal || "Not recorded")} ${sheetLink(x.ref, "Sheet")}</td></tr>`;
  $("fin-subscriptions").innerHTML = `
    <p class="fin-lead"><strong>${sb.count}</strong> subscriptions and memberships: <strong>${money(sb.monthly, true)}</strong> a month, <strong>${money(sb.yearly)}</strong> a year from household money.${sb.parentCount ? ` ${sb.parentCount} more (${money(sb.parentMonthly, true)} a month) ${sb.parentCount === 1 ? "is" : "are"} on a parent's card.` : ""}</p>
    ${sb.duplicates.length ? `<h3 class="fin-h3">Possible duplicates</h3><ul class="fin-list">${sb.duplicates.map((d) => `<li><strong>${esc(d.a)}</strong> and <strong>${esc(d.b)}</strong>: both "${esc(d.word)}", ${money(d.monthly, true)} a month together. Worth checking whether you need both.</li>`).join("")}</ul>` : ""}
    ${sb.renewSoon.length ? `<h3 class="fin-h3">Yearly renewals in the next ${45} days</h3><ul class="fin-list">${sb.renewSoon.map((x) => `<li><strong>${esc(x.name)}</strong> renews ${esc(when(x.next, today))}${x.amount != null ? ` for ${money(x.amount, true)}` : ""} (${esc(x.renewal || "renewal method not recorded")}).</li>`).join("")}</ul>` : ""}
    ${sb.ending.length ? `<h3 class="fin-h3">Set to end</h3><ul class="fin-list">${sb.ending.map((x) => `<li><strong>${esc(x.name)}</strong>: ${esc(x.renewal)}${x.next ? `, next date ${esc(shortDate(x.next))}` : ""}. Still counted until it's marked canceled.</li>`).join("")}</ul>` : ""}
    ${more(`All ${sb.count} subscriptions`, table("Subscriptions and memberships", ["Name", "A month", "A year", "Next date", { label: "Renewal", num: false }], sb.items.map(row)))}
    <p class="fin-note">${sb.unknownRenewal ? `${sb.unknownRenewal} ${sb.unknownRenewal === 1 ? "has" : "have"} no renewal method recorded. ` : ""}${sb.noDue ? `${sb.noDue} ${sb.noDue === 1 ? "has" : "have"} no due date. ` : ""}Yearly costs are shown as a monthly share too.</p>`;
}

// ---------- Budget: fixed, flexible and non-monthly ----------
function renderBudget(m) {
  const b = m.budget;
  const est = b.flexible.estimatesTotal;
  const parts = [{ key: "fixed", label: "Fixed", amount: b.fixed.total }, { key: "flex", label: "Flexible", amount: b.flexible.total + (est ?? 0) }, { key: "nonmonthly", label: "Non-monthly", amount: b.nonMonthly.total }];
  const all = sum3(parts.map((p) => p.amount));
  const inc = m.income.net;
  const base = Math.max(all, inc ?? 0) || 1;
  const pv = m.planVsPaid.filter((x) => x.lastPaid != null);
  const over = (n) => (n == null ? "–" : Math.abs(n) < 0.005 ? "On plan" : n > 0 ? `Over ${money(n, true)}` : `Under ${money(-n, true)}`);
  $("fin-budget").innerHTML = `
    <ul class="fin-cards budget-cards">
      ${card("Fixed", money(b.fixed.total), "recorded", [`Monthly bills with set amounts, plus ${money(b.fixed.debt)} of required debt.`, `${b.fixed.items.length} bills.`])}
      ${card("Flexible", money(b.flexible.total + (est ?? 0)), est == null ? "unknown" : b.flexible.estimates.length ? "estimate" : "recorded", [
        b.flexible.items.length ? `${esc(b.flexible.items.map((x) => x.name).join(", "))}: ${money(b.flexible.total)}.` : "",
        b.flexible.estimates.length ? `Sheet estimates: ${esc(b.flexible.estimates.map((x) => `${x.name.toLowerCase()} ${money(x.monthly)}`).join(", "))}.` : "",
        "Changes month to month.",
      ])}
      ${card("Non-monthly", money(b.nonMonthly.total), "recorded", ["Yearly and quarterly bills and irregular costs, as a monthly set-aside.", b.nonMonthly.blankReserves ? `${b.nonMonthly.blankReserves} irregular ${b.nonMonthly.blankReserves === 1 ? "cost has" : "costs have"} no amount yet.` : ""])}
    </ul>
    <p class="fin-bar-label">All three: ${money(all)} a month${inc != null ? ` of ${money(inc)} take-home` : ""}</p>
    <p class="fin-stack" aria-hidden="true">${parts.filter((p) => p.amount > 0).map((p) => `<span class="fin-seg seg-${p.key}" style="width:${(p.amount / base) * 100}%"></span>`).join("")}</p>
    <ul class="fin-legend" aria-hidden="true">${parts.map((p) => `<li><span class="fin-key seg-${p.key}"></span>${esc(p.label)}</li>`).join("")}</ul>
    <h3 class="fin-h3">Plan against paid</h3>
    ${pv.length ? `${table("Plan against what was paid, for tracked bills", ["Bill", "Plan a month", "Last month paid", "Against plan", "Recent average"], pv.map((x) =>
      `<tr><th scope="row">${esc(x.bill || x.service)}${x.bill && x.bill !== x.service ? ` <span class="fin-tag">${esc(x.service)}</span>` : ""}</th><td class="num">${x.plan == null ? (x.ambiguous ? "Matches several bills" : "No matching bill") : money(x.plan, true)}</td><td class="num">${money(x.lastPaid, true)}<span class="fin-date"> ${esc(monthLabel(x.lastMonth))}</span></td><td class="num">${esc(over(x.overLast))}</td><td class="num">${x.average == null ? "–" : `${money(x.average, true)}<span class="fin-date"> ${x.averageMonths} months</span>`}</td></tr>`))}
      <p class="fin-note">Paid amounts come from Bill Trends; plans from Recurring Expenses. Only bills Bill Trends tracks can be checked.</p>` : '<p class="panel-note">Bill Trends has no payments for bills in the plan yet.</p>'}
    <h3 class="fin-h3">By category</h3>
    ${table("Monthly plan by category", ["Category", "A month", "Bills"], b.categories.map((c) => `<tr><th scope="row">${esc(c.name)}</th><td class="num">${money(c.monthly, true)}</td><td class="num">${c.count}</td></tr>`))}
    ${b.nonMonthly.items.length ? more(`Non-monthly items (${b.nonMonthly.items.length})`, table("Non-monthly bills and irregular costs", ["Item", "A month set aside", { label: "How often", num: false }], b.nonMonthly.items.map((x) => `<tr><th scope="row">${esc(x.name)} ${sheetLink(x.ref, "Sheet")}</th><td class="num">${money(x.monthly, true)}</td><td>${esc(x.frequency || "–")}</td></tr>`))) : ""}
    <p class="fin-note">Built from the plan, not from purchases: the sheet doesn't list what was spent in each category.${b.unknownAmounts ? ` ${b.unknownAmounts} ${b.unknownAmounts === 1 ? "bill has" : "bills have"} no amount and ${b.unknownAmounts === 1 ? "isn't" : "aren't"} included.` : ""}</p>`;
}
const sum3 = (xs) => xs.reduce((n, x) => n + (x ?? 0), 0);

// ---------- What if ----------
const form = $("whatif-form");
const amountInput = $("wi-amount");
const amountError = $("wi-amount-error");
/** A figure in its unit; percent changes are in points. */
function fmt(unit, n) {
  if (n == null) return "Unknown";
  if (unit === "months") return monthsText(n);
  if (unit === "percent") return pct(n);
  return signed(n);
}
function change(e) {
  if (e.before == null || e.after == null) return "–";
  const d = e.after - e.before;
  if (Math.abs(d) < 0.0005) return "No change";
  const sign = d < 0 ? "−" : "+";
  if (e.unit === "months") return `${sign}${(Math.round(Math.abs(d) * 10) / 10).toFixed(1)} months`;
  if (e.unit === "percent") return `${sign}${Math.round(Math.abs(d) * 1000) / 10} points`;
  return `${sign}${money(Math.abs(d))}`;
}
function showAmountError(text) {
  amountError.textContent = text;
  amountError.hidden = !text;
  if (text) amountInput.setAttribute("aria-invalid", "true");
  else amountInput.removeAttribute("aria-invalid");
}
function readForm() {
  const data = new FormData(form);
  return { amount: parseAmount(String(data.get("amount") || "").trim()), when: data.get("when") === "monthly" ? "monthly" : "once", from: data.get("from") === "savings" ? "savings" : "plan", need: data.get("need") === "on" };
}
function syncMonthly() { $("wi-monthly").hidden = new FormData(form).get("when") !== "monthly"; }
/** Draws the result for what's in the form; a blank form shows nothing. */
function renderWhatIf({ announce = false, focus = false } = {}) {
  const out = $("fin-whatif");
  if (!current) { out.innerHTML = '<p class="panel-note">The sheet needs to load before a purchase can be checked.</p>'; return; }
  if (!amountInput.value.trim()) { out.innerHTML = ""; return; }
  const input = readForm();
  const r = whatIf(current, input);
  if (!r.ok) { showAmountError(r.error); out.innerHTML = ""; if (focus) amountInput.focus(); return; }
  showAmountError("");
  const i = r.input;
  const what = i.when === "once" ? `A one-time ${money(i.amount, true)} purchase` : `${money(i.amount, true)} a month${i.need ? ", as a need" : ", as a want"}${i.from === "savings" ? ", paid by saving less" : ""}`;
  const rows = r.effects.map((e) => `<tr><th scope="row">${esc(e.label)} ${badge(e.status)}${e.note ? `<span class="wi-row-note">${esc(e.note)}</span>` : ""}</th><td class="num">${e.before == null && (e.key === "share" || e.key === "yearly") ? "–" : fmt(e.unit, e.before)}</td><td class="num">${fmt(e.unit, e.after)}</td><td class="num">${esc(change(e))}</td></tr>`);
  out.innerHTML = `<h3 class="fin-h3">${esc(what)}</h3>
    ${r.warnings.length ? `<ul class="wi-warnings">${r.warnings.map((w) => `<li><span class="wi-warn-mark" aria-hidden="true">!</span> <strong>Heads up:</strong> ${esc(w)}</li>`).join("")}</ul>` : ""}
    ${table(`Effect of ${what}`, ["Figure", "Now", "After", "Change"], rows)}
    <ul class="fin-list">${r.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`;
  if (announce) $("wi-status").textContent = `${what}: ${r.warnings.length ? `${r.warnings.length} ${r.warnings.length === 1 ? "thing" : "things"} to note. ` : ""}Results are below the form.`;
}
form.addEventListener("submit", (ev) => { ev.preventDefault(); if (!amountInput.value.trim()) { showAmountError("Enter an amount above $0."); amountInput.focus(); return; } renderWhatIf({ announce: true, focus: true }); });
form.addEventListener("change", (ev) => { syncMonthly(); if (ev.target !== amountInput && amountInput.value.trim() && amountInput.getAttribute("aria-invalid") !== "true") renderWhatIf({ announce: true }); });
form.addEventListener("reset", () => { setTimeout(() => { syncMonthly(); showAmountError(""); $("fin-whatif").innerHTML = ""; $("wi-status").textContent = "Cleared."; }); });

// ---------- 7. Needs attention ----------
const KIND = { missing: "Missing", conflict: "Conflict", undated: "Undated", unresolved: "Unresolved", change: "Coming up" };
function renderAttention(m) {
  const list = m.attention;
  if (!list.length) { $("fin-attention").innerHTML = '<p class="panel-note">Nothing flagged in the sheet.</p>'; return; }
  const item = (a) => `<li class="att att-${a.level}"><p class="att-head"><span class="att-kind">${esc(KIND[a.kind])}</span> <strong>${esc(a.title)}</strong></p><p class="att-text">${esc(a.text)} ${sheetLink(a.ref)}</p></li>`;
  const top = list.slice(0, 6);
  const rest = list.slice(6);
  const counts = ["high", "medium", "low"].map((l) => [l, list.filter((a) => a.level === l).length]).filter(([, n]) => n);
  $("fin-attention").innerHTML = `<p class="fin-lead">${list.length} ${list.length === 1 ? "thing" : "things"} to check: ${counts.map(([l, n]) => `${n} ${l === "high" ? "important" : l === "medium" ? "worth a look" : "minor"}`).join(", ")}.</p>
    <ol class="att-list">${top.map(item).join("")}</ol>
    ${rest.length ? more(`Show ${rest.length} more`, `<ol class="att-list" start="${top.length + 1}">${rest.map(item).join("")}</ol>`) : ""}`;
}

// ---------- 2. Timeline ----------
const DATE_KIND = { due: "Due date in sheet", predicted: "Predicted", posted: "Posted payment" };
function renderTimeline(m, today) {
  const t = m.timeline;
  const row = (i) => `<li class="tl-item tl-${esc(i.kind)}">
    <span class="tl-when">${esc(when(i.date, today))}</span>
    <span class="tl-name">${esc(i.name)}</span>
    <span class="tl-amt">${i.amount != null ? (i.kind === "payday" ? "+" : "") + money(i.amount, true) : "No amount"}</span>
    <span class="tl-meta">${i.kind === "payday" ? `${badge("estimate", "Predicted")} ${esc(i.source)}` : `${esc(DATE_KIND[i.dateKind] || i.dateKind)} · From ${esc(i.account || "not recorded")} · Paid? ${esc(i.status)}${i.priceFromNote ? " · Price from the note" : ""}`} · ${sheetLink(i.ref, "Sheet")}</span>
  </li>`;
  const out = t.items.filter((i) => i.kind !== "payday");
  $("fin-timeline").innerHTML = `
    <p class="fin-lead">${t.paydays} ${t.paydays === 1 ? "payday" : "paydays"} (predicted) and ${out.length} ${out.length === 1 ? "payment" : "payments"} due: <strong>${money(t.outKnown)}</strong>${t.outUnknown ? `, plus ${t.outUnknown} with no amount` : ""}.</p>
    <p class="fin-note">Paychecks come every pay period, so some months have three; monthly figures use annual ÷ 12. Dates come from the sheet. This is not a list of what's been paid.</p>
    ${t.items.length ? `<ol class="tl">${t.items.map(row).join("")}</ol>` : '<p class="panel-note">Nothing with a date in the next 31 days.</p>'}
    ${t.undated.length ? more(`No date in the sheet (${t.undated.length})`, `<ul class="fin-list">${t.undated.map((u) => `<li><strong>${esc(u.name)}</strong>${u.amount != null ? `, ${money(u.amount, true)}` : ""} (${esc(u.frequency || "how often not recorded")}): ${esc(u.why)}. ${sheetLink(u.ref)}</li>`).join("")}</ul>`) : ""}
    ${more(`Posted payments, last 30 days (${t.posted.length})`, t.posted.length ? `<ul class="fin-list">${t.posted.map((p) => `<li>${esc(shortDate(p.date))}: ${esc(p.name)} ${money(p.amount, true)} ${sheetLink(p.ref)}</li>`).join("")}</ul>` : '<p class="panel-note">None in the last 30 days. Only the water log has dated payments.</p>')}`;
}

// ---------- 3. Monthly allocation ----------
function stack(parts, base) {
  return `<p class="fin-stack" aria-hidden="true">${parts.filter((p) => p.amount > 0).map((p) => `<span class="fin-seg seg-${p.key}" style="width:${(p.amount / base) * 100}%"></span>`).join("")}</p>`;
}
function renderAllocation(m) {
  const a = m.allocation;
  if (a.income == null) { $("fin-allocation").innerHTML = '<p class="panel-note">No take-home income in the sheet, so there is nothing to split.</p>'; return; }
  const r = a.recorded, w = a.withEstimates;
  const recParts = [{ key: "needs", amount: r.needs }, { key: "wants", amount: r.wants }, { key: "savings", amount: r.savings }, { key: "left", amount: Math.max(0, r.unallocated ?? 0) }];
  const estParts = [{ key: "needs", amount: w.needs }, { key: "extra", amount: w.extra }, { key: "wants", amount: w.wants }, { key: "savings", amount: w.savings }, { key: "left", amount: Math.max(0, w.unallocated ?? 0) }];
  const base = Math.max(a.income, r.needs + r.wants + r.savings, w.needs + w.extra + w.wants + w.savings) || 1;
  const over = w.unallocated != null && w.unallocated < 0 ? -w.unallocated : 0;
  const share = (n) => pct(n / a.income);
  const legend = [["needs", "Needs and required debt"], ["extra", "Sheet estimates"], ["wants", "Wants"], ["savings", "Savings"], ["left", "Unallocated"]];
  $("fin-allocation").innerHTML = `
    <p class="fin-lead">Out of <strong>${money(a.income)}</strong> take-home a month ${badge(m.income.status)}</p>
    <div class="fin-bars">
      <p class="fin-bar-label">Recorded plan</p>${stack(recParts, base)}
      <p class="fin-bar-label">Plan + sheet estimates ${badge("estimate")}${over ? ` <strong class="fin-over">Over by ${money(over)}</strong>` : ""}</p>${stack(estParts, base)}
      <p class="fin-bar-label">Actual</p>
      ${a.actual.available ? stack([{ key: "needs", amount: a.actual.needs }, { key: "wants", amount: a.actual.wants }, { key: "savings", amount: a.actual.savings }, { key: "left", amount: Math.max(0, a.actual.income - a.actual.needs - a.actual.wants - a.actual.savings) }], Math.max(base, a.actual.income)) : `<p class="fin-unavailable">${badge("unknown", "Unavailable")} ${esc(a.actual.reason)}</p>`}
    </div>
    <ul class="fin-legend" aria-hidden="true">${legend.map(([k, l]) => `<li><span class="fin-key seg-${k}"></span>${esc(l)}</li>`).join("")}</ul>
    ${table("Monthly plan by part", ["Part", "Recorded plan", "With estimates", "Share of take-home", "50/30/20 reference"], [
      `<tr><th scope="row">Needs and required debt</th><td class="num">${money(r.needs)}</td><td class="num">${money(w.needs + w.extra)}</td><td class="num">${share(r.needs)} → ${share(w.needs + w.extra)}</td><td class="num">${pct(a.reference.needs)}</td></tr>`,
      `<tr><th scope="row">Wants</th><td class="num">${money(r.wants)}</td><td class="num">${money(w.wants)}</td><td class="num">${share(r.wants)}</td><td class="num">${pct(a.reference.wants)}</td></tr>`,
      `<tr><th scope="row">Savings from take-home</th><td class="num">${money(r.savings)}</td><td class="num">${money(w.savings)}</td><td class="num">${share(r.savings)}</td><td class="num">${pct(a.reference.savings)}</td></tr>`,
      `<tr class="fin-total"><th scope="row">Unallocated</th><td class="num">${signed(r.unallocated)}</td><td class="num">${signed(w.unallocated)}</td><td class="num">${r.unallocated == null ? "Unknown" : share(r.unallocated)}</td><td class="num">–</td></tr>`,
    ])}
    <p class="fin-note">Parts aren't forced to add up to 100%, because the plan is incomplete. 50/30/20 is only a reference: room left in wants isn't spending money.</p>
    <p class="fin-note">Saved from take-home: <strong>${pct(a.savingsRate)}</strong> (plan). Payroll 401(k): ${money(a.payroll401k)} a month, taken out before take-home pay, so it's not in that rate. ${sheetLink(a.payrollRef)}</p>
    ${a.mixedRate ? `<p class="fin-note">${badge("conflict")} The Summary tab's ${pct(a.summaryRate)} savings rate adds payroll 401(k) to take-home savings but divides by take-home pay. ${sheetLink(a.summaryRef)}</p>` : ""}`;
}

// ---------- 4. Savings and safety net ----------
function renderSafety(m) {
  const b = m.buckets;
  const top = Math.max(...b.map((x) => x.amount ?? 0), 1);
  const dateText = (x) => x.date ? (x.dateKind === "note" ? `Note mentions ${shortDate(x.date)}; no bank date` : `As of ${shortDate(x.date)}`) : "No date";
  const cov = m.coverage;
  const runway = (label, n, status) => `<li class="run"><p class="run-head"><span>${esc(label)}</span> <strong>${monthsText(n)}</strong> ${badge(status)}</p>
      <span class="run-track" aria-hidden="true"><span class="run-fill" style="width:${Math.min(100, Math.max(0, ((n ?? 0) / 8) * 100))}%"></span><span class="run-mark" style="left:37.5%"></span><span class="run-mark" style="left:75%"></span></span></li>`;
  $("fin-safety").innerHTML = `
    <ul class="bucket-list">${b.map((x) => `<li class="bucket">
      <p class="bucket-head"><strong>${esc(x.label)}</strong> <span class="bucket-amt">${money(x.amount)}</span> ${badge(x.status)}</p>
      <span class="fin-track" aria-hidden="true"><span class="fin-fill bucket-${x.key}" style="width:${Math.round(((x.amount ?? 0) / top) * 100)}%"></span></span>
      <p class="bucket-note">${esc(x.note)} ${esc(dateText(x))}. ${sheetLink(x.ref)}</p>
    </li>`).join("")}</ul>
    ${m.separateCash.length ? `<p class="fin-note">Accounts kept separate on the Savings tab (${money(m.separateCash.reduce((n, x) => n + (x.balance ?? 0), 0))}${m.separateCashDate ? `, received ${esc(shortDate(m.separateCashDate))}` : ""}) aren't counted above.</p>` : ""}
    <h3 class="fin-h3">Emergency runway</h3>
    ${cov.valid ? `<p class="fin-note">Months the counted cash would cover. Marks at 3 and 6 months.${cov.confirmed ? "" : " Estimates, not a promise."}</p>
      <ul class="run-list">
        ${runway("Normal months", cov.normal, cov.confirmed ? "confirmed" : "estimate")}
        ${runway("Job loss", cov.jobLoss, "estimate")}
        ${cov.upper != null ? runway("Job loss, using the whole bills reserve", cov.upper, "estimate") : ""}
        ${cov.oneTimeKnown ? runway("If unpaid one-time costs come out of savings", cov.afterOneTime, "estimate") : ""}
      </ul>
      ${more("Assumptions", `<ul class="fin-list">${cov.assumptions.map((s) => `<li>${esc(s)}</li>`).join("")}<li>Monthly essentials: ${money(cov.essentials)} (${esc(STATUS[cov.essentialsStatus])}). Job-loss essentials: ${money(cov.jobLossEssentials)}.</li></ul><p>${cov.refs.map((r) => sheetLink(r)).join(" · ")}</p>`)}`
      : `<p class="fin-unavailable">${badge("unknown", "Not shown")} The sheet needs a cash amount counted as available and monthly essentials before a runway can be worked out.</p>`}`;
}

// ---------- 5. Debt ----------
function renderDebt(m) {
  const d = m.debt;
  if (!d.mortgages.length && !d.cards.length && !d.devices.length) { $("fin-debt").innerHTML = '<p class="panel-note">No debt found in the sheet.</p>'; return; }
  const cards = d.cards.filter((c) => c.kind !== "Paid off");
  const paidOff = d.cards.length - cards.length;
  const escrow = /escrow/i.test(d.notes.map((n) => n.text).join(" "));
  $("fin-debt").innerHTML = `
    <p class="fin-lead">Required each month: <strong>${money(d.requiredMonthly)}</strong> ${badge("recorded")}${d.cardPayments ? ` + card minimums ${money(d.cardPayments.amount)} ${badge(d.cardPayments.status)}` : ""}</p>
    ${d.mortgages.map((l) => `<h3 class="fin-h3">${esc(l.name)}</h3>
      <dl class="fin-facts">
        <div><dt>Balance</dt><dd>${money(l.balance)} ${badge("reported")}${l.date ? ` <span class="fin-date">note dated ${esc(shortDate(l.date))}</span>` : ""}</dd></div>
        ${l.estimatePrincipal != null ? `<div><dt>Estimated now</dt><dd>${money(l.estimatePrincipal)} ${badge("estimate")}</dd></div>` : ""}
        <div><dt>Payment</dt><dd>${money(l.monthly, true)} a month${escrow ? ", with escrow" : ""}</dd></div>
        <div><dt>APR</dt><dd>${l.apr != null ? pct(l.apr) : "Not recorded"}</dd></div>
        <div><dt>Due</dt><dd>${esc(l.due || "Not recorded")}</dd></div>
      </dl><p class="fin-note">${sheetLink(l.ref)}${l.estimateRef ? ` · ${sheetLink(l.estimateRef)}` : ""}</p>`).join("")}
    <h3 class="fin-h3">Credit cards</h3>
    ${cards.length ? table("Credit cards", ["Card", "Balance", "Type", "APR", "Due", { label: "Missing", num: false }], cards.map((c) =>
      `<tr><th scope="row">${esc(c.name)} ${sheetLink(c.ref, "Sheet")}</th><td class="num">${money(c.balance, true)}</td><td class="num">${esc(c.kind)}</td><td class="num">${c.apr != null ? pct(c.apr) : "–"}</td><td class="num">${esc(c.due || "–")}</td><td>${esc(c.gaps.join(", ") || "–")}</td></tr>`)) : '<p class="panel-note">No open card balances recorded.</p>'}
    ${paidOff ? `<p class="fin-note">${paidOff} paid-off ${paidOff === 1 ? "card is" : "cards are"} not listed.</p>` : ""}
    ${cards.some((c) => c.note) ? more("Card notes from the sheet", `<ul class="fin-list">${cards.filter((c) => c.note).map((c) => `<li><strong>${esc(c.name)}:</strong> ${esc(c.note)}</li>`).join("")}</ul>`) : ""}
    ${d.cardEstimates.length ? more("Other card figures (Estimate Inputs)", table("Card figures on Estimate Inputs", ["Figure", "Amount", { label: "How it's used", num: false }], d.cardEstimates.map((x) => `<tr><th scope="row">${esc(x.label)} ${sheetLink(x.ref, "Sheet")}</th><td class="num">${money(x.amount, true)}</td><td>${esc(x.basis)}</td></tr>`))) : ""}
    ${d.devices.length ? `<h3 class="fin-h3">Devices</h3>${table("Device installments", ["Device", "Balance", "Payment", { label: "When", num: false }], d.devices.map((l) =>
      `<tr><th scope="row">${esc(l.name)} ${sheetLink(l.ref, "Sheet")}</th><td class="num">${money(l.balance, true)}</td><td class="num">${/one-?time/i.test(l.frequency) ? `${money(l.payment, true)} once` : `${money(l.monthly, true)} a month`}</td><td>${esc(l.due || "Not recorded")}</td></tr>`))}` : ""}
    ${m.payoff.map((p) => p.ok ? `<h3 class="fin-h3">${esc(p.name)} payoff</h3>
      <p class="fin-lead">Paid off around <strong>${esc(monthName(p.payoff))}</strong> ${badge("estimate")}, about ${Math.round(p.months / 12 * 10) / 10} years from ${esc(monthName(p.from))}.</p>
      <p class="fin-note">${money(p.balance)} at ${pct(p.apr)} with ${money(p.principalAndInterest, true)} a month toward principal and interest${p.escrow != null ? ` (escrow of ${money(p.escrow, true)} is on top)` : ""}. Interest still to pay: about ${money(p.interest)}.${p.matchesMaturity === true ? ` That matches the lender's maturity date, ${esc(monthName(p.maturity))}.` : p.matchesMaturity === false ? ` The lender's maturity date is ${esc(monthName(p.maturity))}, which doesn't match; check the balance and payment split.` : ""}</p>
      ${payoffChart(p.yearly)}
      <p class="trend-axis" aria-hidden="true"><span>${esc(monthLabel(p.yearly[0].month))}</span><span>${esc(monthLabel(p.yearly[p.yearly.length - 1].month))}</span></p>
      ${p.extra.length ? table(`Paying more toward the ${p.name.toLowerCase()}`, ["Extra a month", "Paid off", "Sooner", "Interest saved"], p.extra.map((e) => `<tr><th scope="row">+${money(e.extra)}</th><td class="num">${esc(monthName(e.payoff))}</td><td class="num">${Math.floor(e.monthsSooner / 12)} yr ${e.monthsSooner % 12} mo</td><td class="num">${money(e.interestSaved)}</td></tr>`)) : ""}
      ${more("Balance by year", table(`${p.name} balance by year`, ["Month", "Balance"], p.yearly.map((y) => `<tr><th scope="row">${esc(monthLabel(y.month))}</th><td class="num">${money(y.balance)}</td></tr>`)))}`
      : `<p class="fin-note">${esc(p.name)}: no payoff forecast. ${esc(p.why)}.</p>`).join("")}
    ${m.cardInterest.length ? `<h3 class="fin-h3">Card interest if balances are carried</h3>
      <ul class="fin-list">${m.cardInterest.map((c) => `<li><strong>${esc(c.name)}</strong>: ${c.monthly != null ? `about ${money(c.monthly, true)} a month on ${money(c.balance, true)} at ${pct(c.apr)} ${badge("estimate")}` : `${money(c.balance, true)} owed, APR not recorded`}.</li>`).join("")}</ul>` : ""}
    <p class="fin-note">No card payoff dates: card minimum payments aren't in the sheet, so a forecast would be a guess.</p>
    ${d.notes.length ? more("Debt notes from the sheet", `<ul class="fin-list">${d.notes.map((n) => `<li>${esc(n.text)} ${sheetLink(n.ref)}</li>`).join("")}</ul>`) : ""}`;
}

/** Mortgage balance by year, falling to zero. Decorative: the table repeats it. */
function payoffChart(points) {
  if (points.length < 2) return "";
  const max = points[0].balance || 1;
  const x = (i) => (i / (points.length - 1)) * 100;
  const y = (b) => 38 - (b / max) * 34;
  return `<svg class="fin-chart" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <line x1="0" y1="39.5" x2="100" y2="39.5" class="ch-axis"/>
    <polygon points="0,39.5 ${points.map((p, i) => `${x(i)},${y(p.balance)}`).join(" ")} 100,39.5" class="po-area"/>
  </svg>`;
}

// ---------- 6. Trends ----------
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (ym) => { const [y, mo] = ym.split("-").map(Number); return `${MON[mo - 1]} ${y}`; };
/** Monthly bars with gaps left as a flat mark (a blank month is no record, not $0). Decorative: a table repeats it. */
function barChart(points, thisMonth) {
  const max = Math.max(...points.map((p) => p.amount ?? 0), 1);
  const w = 100 / points.length;
  return `<svg class="fin-chart" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <line x1="0" y1="39.5" x2="100" y2="39.5" class="ch-axis"/>
    ${points.map((p, i) => p.amount == null
      ? `<rect x="${i * w + w * 0.15}" y="38" width="${w * 0.7}" height="1.5" class="ch-gap"/>`
      : `<rect x="${i * w + w * 0.15}" y="${39 - (p.amount / max) * 36}" width="${w * 0.7}" height="${(p.amount / max) * 36}" class="${p.month === thisMonth ? "ch-partial" : "ch-bar"}"/>`).join("")}
  </svg>`;
}
function renderTrends(m) {
  const t = m.trends;
  const thisMonth = m.asOf.slice(0, 7);
  const bills = t.bills.map((s) => {
    const shown = s.points;
    const gaps = shown.filter((p) => p.amount == null && p.month !== thisMonth).length;
    const last = shown[shown.length - 1];
    return `<li class="trend">
      <h4 class="trend-title">${esc(s.service)}</h4>
      <p class="trend-line">${s.recentAvg != null ? `Recent average <strong>${money(s.recentAvg, true)}</strong> over ${s.recentCount} recorded months.` : "Not enough recorded months for an average."}${gaps ? ` ${gaps} ${gaps === 1 ? "month has" : "months have"} no record (flat mark).` : ""}</p>
      ${barChart(shown, thisMonth)}
      <p class="trend-axis" aria-hidden="true"><span>${esc(monthLabel(shown[0].month))}</span><span>${esc(monthLabel(last.month))}${last.month === thisMonth ? " (so far)" : ""}</span></p>
      ${more("Show the numbers", table(`${s.service} payments by month`, ["Month", "Paid"], shown.map((p) => `<tr><th scope="row">${esc(monthLabel(p.month))}</th><td class="num">${p.amount == null ? "No record" : money(p.amount, true)}${p.month === thisMonth ? " (month in progress)" : ""}</td></tr>`)))}
    </li>`;
  }).join("");
  const salary = t.salary.length ? `<h3 class="fin-h3">Salary rate</h3>
    <p class="fin-note">Annual pay rate from each change date. A rate, not wages received that year.</p>
    ${table("Salary rate history", ["Effective", "Annual rate", { label: "Reason", num: false }], t.salary.map((s) => `<tr><th scope="row">${esc(shortDate(s.date))}</th><td class="num">${money(s.annual)}</td><td>${esc(s.reason)}</td></tr>`))}` : "";
  const nw = t.netWorth.length ? `<h3 class="fin-h3">Net worth records</h3>
    <p class="fin-note">Separate records, not a line: the gaps have no data and each record covers different accounts.</p>
    ${table("Net worth records", ["Date", "Net worth", "Kind", { label: "Basis", num: false }], t.netWorth.map((r) => `<tr><th scope="row">${esc(shortDate(r.date))} ${sheetLink(r.ref, "Sheet")}</th><td class="num">${money(r.netWorth)}</td><td class="num">${r.kind === "recorded" ? "Recorded" : "Estimated"}</td><td>${esc(r.basis)}</td></tr>`))}` : "";
  $("fin-trends").innerHTML = `
    ${t.bills.length ? `<h3 class="fin-h3">Bills paid by month</h3><p class="fin-note">Actual payments only, up to 24 months. The current month is partial and drawn lighter.</p><ul class="trend-list">${bills}</ul>` : ""}
    <div class="fin-two-inner"><div>${salary}</div><div>${nw}</div></div>
    ${t.missing.length ? `<h3 class="fin-h3">Not enough data yet</h3><ul class="fin-list">${t.missing.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}`;
}

// ---------- Bills and subscriptions (folded) ----------
const FUND = { parent: "Parent's card", allowance: "Allowance", "in-allowance": "Inside allowance", unknown: "Not recorded" };
function renderBills(m) {
  const lines = m.lines;
  if (!lines.length) { $("fin-bills").innerHTML = '<p class="panel-note">No active bills found on the Recurring Expenses tab.</p>'; return; }
  const sections = [...new Set(lines.map((b) => b.section))];
  const sum = (xs) => xs.reduce((n, b) => n + (b.monthlyAmount ?? 0), 0);
  const due = (d) => (d ? (/^\d+$/.test(d) ? `Day ${d}` : d) : "–");
  const inA = m.commitments.inAllowance.names;
  $("fin-bills").innerHTML = `
    <p class="fin-lead">${lines.length} active bills. The household pays <strong>${money(m.commitments.needsBills + m.commitments.wantsBills)}</strong> a month${m.commitments.parent.count ? `; ${money(m.commitments.parent.total)} more is on a parent's card` : ""}.</p>
    ${inA.length ? `<p class="fin-note">${esc(inA.join(", "))} ${inA.length === 1 ? "is" : "are"} paid from the allowance account, so ${inA.length === 1 ? "it's" : "they're"} inside the allowance, not counted again.</p>` : ""}
    <ul class="fin-sections">${sections.map((s) => {
      const list = lines.filter((b) => b.section === s);
      return `<li><details>
      <summary><span class="fin-sec-name">${esc(s)}</span><span class="fin-sec-sum">${money(sum(list.filter((b) => b.funding !== "parent" && b.funding !== "in-allowance")))} a month · ${list.length} ${list.length === 1 ? "bill" : "bills"}</span></summary>
      ${table(`${s} bills`, ["Bill", "Amount", "How often", "Due", "Monthly", { label: "Paid from", num: false }], list.map((b) =>
        `<tr><th scope="row">${esc(b.name)}${b.kind ? ` <span class="fin-tag">${esc(b.kind)}</span>` : ""}${b.note ? `<details class="fin-row-note"><summary>Note</summary>${esc(b.note)}</details>` : ""}</th>
        <td class="num">${money(b.amount, true)}</td><td class="num">${esc(b.frequency || "–")}</td><td class="num">${esc(due(b.due))}</td>
        <td class="num">${b.monthlyAmount == null ? "Unknown" : money(b.monthlyAmount, true)}${b.computed ? " (worked out)" : ""}</td>
        <td>${esc(FUND[b.funding] || b.account)} ${sheetLink(b.ref, "Sheet")}</td></tr>`))}
    </details></li>`;
    }).join("")}</ul>
    ${m.planned.length ? `<p class="fin-note">Planned, no amount yet: ${esc(m.planned.map((p) => p.name).join(", "))}.</p>` : ""}`;
}

// ---------- Where the numbers come from ----------
function renderSources(m) {
  $("fin-sources").innerHTML = `<h3 class="fin-h3">What money apps show that the sheet can't yet</h3>
    <ul class="fin-list">${m.cannotShow.map((c) => `<li><strong>${esc(c.title)}:</strong> ${esc(c.text)}</li>`).join("")}</ul>
    ${m.creditScore ? `<p class="fin-note">Credit score from the sheet: <strong>${m.creditScore.value}</strong>${m.creditScore.date ? `, ${esc(shortDate(m.creditScore.date))}` : ", undated"}. ${sheetLink(m.creditScore.ref)}</p>` : ""}` + more("How each number is worked out", `<dl class="fin-sources">${m.sources.map((s) => `<div>
    <dt>${esc(s.metric)}</dt>
    <dd><p>${esc(s.formula)}</p><p><strong>Date:</strong> ${esc(s.date)}</p><p><strong>Limits:</strong> ${esc(s.limits)}</p>${s.refs.length ? `<p>${s.refs.map((r) => sheetLink(r)).join(" · ")}</p>` : ""}</dd>
  </div>`).join("")}</dl>`) + (m.savingsNote ? more("Savings source note", `<p>${esc(m.savingsNote.text)}</p>`) : "");
}

$("btn-refresh").addEventListener("click", () => load(true));

let started = false;
Brain.boot({ onUpdate(state) { if (state.auth === "in" && !started) { started = true; load(); } } });
