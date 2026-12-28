// The money rules behind the Finances page (src/finance-model.js). Every number here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWorkbook, amount, noteDate, scrub, isFormulaError } from "../src/finance-sheet.js";
import { buildModel, monthlyOf, funding, pricePeriods, priceIn, spendingTotal, isAllowance, whatIf, cardDue, UPCOMING_DAYS, SOON_DAYS } from "../src/finance-model.js";
import { demoWorkbook, DEMO_TAB_NAMES } from "../src/demo/finance-workbook.js";

const TODAY = new Date(2026, 10, 19); // Nov 19, 2026
const demoModel = (today = TODAY) => buildModel(parseWorkbook(demoWorkbook(today), DEMO_TAB_NAMES), today);
/** A bill with only the fields a test cares about. */
const bill = (o) => ({ name: "Bill", section: "Home", subcategory: "", owner: "", kind: "Need", amount: null, frequency: "Monthly", due: "", monthly: null, yearly: null, status: "Active", renewal: "", account: "Reserve", note: "", error: false, ref: { tab: "Recurring Expenses", range: "A1:N1" }, ...o });
/** An empty workbook model to fill in per test. */
const empty = () => parseWorkbook({});

test("spending totals leave out transfers and card repayments, and count the allowance once", () => {
  const r = spendingTotal([
    { amount: 100, basis: "purchase" },
    { amount: 400, basis: "transfer" }, // moving money to savings
    { amount: 100, basis: "card-repayment" }, // paying off the purchase above
    { amount: 300, basis: "allowance" },
    { amount: 20, basis: "in-allowance" }, // bought out of the allowance
    { amount: 50, basis: "debt" },
  ]);
  assert.equal(r.total, 450);
  assert.equal(r.excluded, 3);
});

test("funding: parent cards, the allowance and things paid from the allowance account are told apart", () => {
  const allowance = bill({ name: "Partner's Spending Money", subcategory: "Personal Spending", account: "Shared Spending", kind: "Want", monthly: 300 });
  const accounts = new Set(["sharedspending"]);
  assert.ok(isAllowance(allowance));
  assert.equal(funding(allowance, accounts), "allowance");
  assert.equal(funding(bill({ account: "Shared Spending" }), accounts), "in-allowance");
  assert.equal(funding(bill({ account: "Mom's Credit Card" }), accounts), "parent");
  assert.equal(funding(bill({ account: "Visa", note: "Receipt Oct 1; paid by parents." }), accounts), "parent");
  assert.equal(funding(bill({ account: "Unknown" }), accounts), "unknown");
  assert.equal(funding(bill({ account: "" }), accounts), "unknown");
  assert.equal(funding(bill({ account: "Bills Reserve" }), accounts), "household");
});

test("the plan counts household money only: no parent-paid bills and no double count through the allowance", () => {
  const f = empty();
  f.incomeSources = [{ name: "Salary (net estimated)", type: "Salary", include: true, netPerPeriod: 1000, grossPerPeriod: 1500, netMonthly: 2000, grossMonthly: 3000, netYearly: 24000, grossYearly: 36000, ref: { tab: "Income", range: "A4:I4" } }];
  f.bills = [
    bill({ name: "Electric", monthly: 100 }),
    bill({ name: "Streaming", kind: "Want", monthly: 15, account: "Mom's Credit Card" }),
    bill({ name: "Spending Money", subcategory: "Personal Spending", kind: "Want", monthly: 300, account: "Shared Spending" }),
    bill({ name: "Club", kind: "Want", monthly: 5, account: "Shared Spending" }),
  ];
  const m = buildModel(f, TODAY);
  assert.equal(m.commitments.needs, 100);
  assert.equal(m.commitments.wants, 300, "the allowance counts; the club paid from it and the parent-paid stream don't");
  assert.deepEqual(m.commitments.parent, { total: 15, count: 1 });
  assert.deepEqual(m.commitments.inAllowance.names, ["Club"]);
});

test("blank amounts stay unknown, never zero, and the residual is labelled as incomplete", () => {
  const f = empty();
  f.incomeSources = [{ name: "Salary", type: "Salary", include: true, netPerPeriod: 1000, grossPerPeriod: 1500, netMonthly: 2000, grossMonthly: 3000, netYearly: 24000, grossYearly: 36000, ref: { tab: "Income", range: "A4:I4" } }];
  f.bills = [bill({ monthly: 500 }), bill({ name: "Mystery", monthly: null, amount: null })];
  f.reserves = [{ name: "Vet", category: "Pets", kind: "Need", annual: null, monthly: null, status: "Active", timing: "Annual", note: "", ref: { tab: "Occasional Costs", range: "A5:N5" } }];
  const m = buildModel(f, TODAY);
  assert.equal(m.unallocated.complete, false);
  assert.equal(m.unallocated.label, "Unallocated in recorded plan");
  assert.equal(m.unallocated.recorded, 1500, "the blank bill and blank reserve add nothing, but are listed as missing");
  assert.ok(m.unallocated.missing.some((x) => x.key === "reserves"));
  assert.ok(m.unallocated.missing.some((x) => x.key === "unknown" && /Mystery/.test(x.text)));
  assert.ok(m.unallocated.missing.some((x) => x.key === "groceries"));
  assert.equal(m.unallocated.afterEstimates, null, "with no grocery estimate in the sheet, there's no after-estimates figure");
  assert.equal(m.income.status, "recorded");
});

test("a card with a blank balance is unknown unless it is marked paid off", () => {
  const grid = [
    ["Credit Cards"],
    ["Account", "Balance ($)", "APR", "Credit Limit", "Frequency", "Due Date", "Status"],
    ["Old Card", "-", "20%", 1000, "Monthly", "9th", "Paid Off"],
    ["New Card", "-", "21%", 1000, "Monthly", "Nov 2 (statement)", "Current $50; last statement minimum $25. Payment not confirmed."],
  ];
  const f = parseWorkbook({ "Debt & Loans": grid });
  assert.deepEqual(f.cards.map((c) => c.balance), [0, null]);
  const m = buildModel(f, TODAY);
  assert.equal(m.debt.cards[1].kind, "Unknown");
  assert.ok(m.debt.cards[1].gaps.includes("minimum payment"));
  assert.ok(m.attention.some((a) => a.title === "New Card balance"));
  assert.ok(m.timeline.undated.some((u) => u.name === "New Card" && /passed/.test(u.why)), "a yearless statement date that has passed isn't moved to next year");
});

test("savings rate uses take-home savings only; the Summary rate that mixes in payroll 401(k) is flagged", () => {
  const m = demoModel();
  assert.ok(Math.abs(m.allocation.savingsRate - 433.34 / 4800) < 1e-9);
  assert.equal(m.allocation.payroll401k, 350);
  assert.equal(m.allocation.mixedRate, true);
  assert.ok(m.attention.some((a) => a.title === "Savings rate mixes pay"));
});

test("dated prices: only the strict '<Mon>-<Mon> <YYYY> $amount' form is read, and overlaps are conflicts", () => {
  const note = "Offer 11/10/26: Nov-Dec 2026 $95.00; Jan-Dec 2027 $60.00/month. Check pricing again in 2028.";
  assert.deepEqual(pricePeriods(note), [{ from: "2026-11", to: "2026-12", amount: 95 }, { from: "2027-01", to: "2027-12", amount: 60 }]);
  const b = bill({ amount: 60, monthly: 60, note });
  assert.deepEqual(priceIn(b, "2026-11"), { amount: 95, source: "note" });
  assert.deepEqual(priceIn(b, "2027-03"), { amount: 60, source: "sheet" });
  assert.deepEqual(priceIn(b, "2028-02"), { amount: 60, source: "sheet" }, "no period: the sheet's amount");
  assert.deepEqual(pricePeriods("Price goes up to about $90 sometime next year"), [], "loose wording is ignored, not guessed at");
  const clash = bill({ amount: 80, note: "Nov-Dec 2026 $100.00; Nov-Nov 2026 $110.00" });
  assert.deepEqual(priceIn(clash, "2026-11"), { amount: null, source: "conflict" });
});

test("the timeline uses the note's price in the months it covers and flags the budget conflict", () => {
  const m = demoModel();
  const internet = m.timeline.items.find((i) => i.name === "Internet");
  assert.equal(internet.amount, 95);
  assert.equal(internet.priceFromNote, true);
  assert.ok(m.attention.some((a) => a.title === "Internet price" && a.level === "high"));
  assert.ok(!m.attention.some((a) => a.title === "Internet over budget"), "the price note already explains it");
});

test("emergency coverage leaves out the bills reserve, children's savings and retirement", () => {
  const f = empty();
  f.accounts = [
    { name: "Bills Reserve", purpose: "Bills reserve", balance: 5000, deposit: 500, group: "Household", ref: { tab: "Savings", range: "A7:E7" } },
    { name: "Long-Term", purpose: "Long-term household savings", balance: 8000, deposit: 100, group: "Household", ref: { tab: "Savings", range: "A8:E8" } },
    { name: "Kid's Savings", purpose: "Child savings", balance: 2000, deposit: null, group: "Child", ref: { tab: "Savings", range: "A9:E9" } },
  ];
  f.estimates = [{ section: "LIVING COSTS", label: "Estimated essential costs monthly", value: 4000, b: "$4,000.00", c: "", d: "", e: "", ref: { tab: "Estimate Inputs", range: "A40:E40" } }];
  f.investments = [{ name: "401(k)", type: "Retirement", perPeriod: 100, monthly: 216.67, status: "Active", note: "", ref: { tab: "Savings", range: "A3:H3" } }];
  const m = buildModel(f, TODAY);
  assert.equal(m.coverage.cash, 8000, "only the long-term account counts");
  assert.equal(m.coverage.normal, 2);
  assert.equal(m.coverage.cashStatus, "estimate");
  assert.equal(m.coverage.confirmed, false);
  const byKey = Object.fromEntries(m.buckets.map((b) => [b.key, b]));
  assert.equal(byKey.bills.amount, 5000);
  assert.equal(byKey.children.amount, 2000);
  assert.equal(byKey.emergency.amount, null, "nothing designated for emergencies yet: unknown, not zero");
  assert.equal(byKey.emergency.status, "unknown");
});

test("confirmed overrides replace estimates, and coverage is confirmed only with cash, essentials and a date", () => {
  const f = parseWorkbook(demoWorkbook(TODAY), DEMO_TAB_NAMES);
  const set = (rx, v) => { const row = f.dashboard.find((r) => rx.test(r.label)); row.value = v; row.b = String(v); };
  set(/^designated available emergency cash/i, 9000);
  set(/^confirmed essential monthly/i, 3000);
  let m = buildModel(f, TODAY);
  assert.equal(m.coverage.normal, 3);
  assert.equal(m.coverage.confirmed, false, "no as-of date yet");
  set(/^emergency balance as-of/i, "2026-11-15");
  set(/^additional monthly debt payments/i, 0);
  m = buildModel(f, TODAY);
  assert.equal(m.coverage.confirmed, true);
  assert.equal(m.buckets.find((b) => b.key === "emergency").amount, 9000);
  assert.deepEqual(m.commitments.adds.find((a) => a.key === "cards"), { key: "cards", label: "Card minimums", amount: 0, status: "confirmed", basis: "Confirmed override on Dashboard Data", ref: m.commitments.adds.find((a) => a.key === "cards").ref }, "a confirmed $0 is a real zero");
  assert.ok(!m.attention.some((a) => a.title === "Card minimums missing"));
});

test("precision is kept through the sums; only display rounds", () => {
  assert.equal(amount(1 / 3), 1 / 3, "sheet numbers keep full precision");
  const yearly = monthlyOf({ monthly: null, amount: 100, frequency: "Yearly" });
  assert.equal(yearly.amount, 100 / 12);
  assert.equal(yearly.computed, true);
  const f = empty();
  f.incomeSources = [{ name: "Salary", type: "Salary", include: true, netPerPeriod: null, grossPerPeriod: null, netMonthly: 1000, grossMonthly: null, netYearly: null, grossYearly: null, ref: { tab: "Income", range: "A4:I4" } }];
  f.bills = [1, 2, 3].map((i) => bill({ name: `Thing ${i}`, amount: 100, frequency: "Yearly" }));
  const m = buildModel(f, TODAY);
  assert.equal(m.commitments.needs, (100 / 12) * 3, "three yearly bills sum to exactly $25.00, not $24.99 from rounding each first");
  assert.equal(Math.round(m.commitments.needs * 100) / 100, 25);
});

test("paydays are predicted from the dated paystub; dateless items are listed, not dropped", () => {
  const m = demoModel();
  const paydays = m.timeline.items.filter((i) => i.kind === "payday");
  assert.ok(paydays.length >= 2);
  assert.ok(paydays.every((p) => p.dateKind === "predicted"));
  const gap = (new Date(paydays[1].date) - new Date(paydays[0].date)) / 864e5;
  assert.equal(gap, 14);
  for (const name of ["Water / Trash", "HOA", "Sample Watch"]) assert.ok(m.timeline.undated.some((u) => u.name === name), name);
  assert.ok(m.timeline.items.filter((i) => i.kind !== "payday").every((i) => i.status !== "Paid"), "the sheet never says a bill is paid");
});

test("one-time costs whose date has passed stay unresolved instead of being assumed paid or overdue", () => {
  const m = demoModel();
  const crown = m.attention.find((a) => a.title === "Dental crown");
  assert.ok(crown && /confirm whether it was paid/.test(crown.text));
  assert.ok(m.coverage.oneTimeKnown > 0);
  assert.ok(m.coverage.afterOneTime < m.coverage.normal);
});

test("conflicts the demo carries are all found", () => {
  const titles = demoModel().attention.map((a) => a.title);
  for (const t of ["Card minimums missing", "Water over budget", "Two sets of balances", "Paycheck routing differs", "Two job-loss budgets", "Retirement figures differ", "Paid from allowance account", "Irregular costs blank"]) {
    assert.ok(titles.includes(t), t);
  }
  const levels = demoModel().attention.map((a) => a.level);
  assert.deepEqual(levels, [...levels].sort((a, b) => ["high", "medium", "low"].indexOf(a) - ["high", "medium", "low"].indexOf(b)), "most important first");
});

test("formula errors are kept as errors, never read as numbers, and flagged with their cell", () => {
  assert.ok(isFormulaError("#REF!"));
  assert.equal(amount("#DIV/0!"), null);
  const f = parseWorkbook({ Summary: [["CURRENT SNAPSHOT", "Pay Period ($)", "Monthly ($)"], ["Net Income (estimated)", "#REF!", 2000]] });
  assert.deepEqual(f.errors, [{ tab: "Summary", range: "B2", value: "#REF!" }]);
  assert.ok(buildModel(f, TODAY).attention.some((a) => a.title === "Formula error" && /Summary B2/.test(a.text)));
});

test("note dates ignore future dates; notes lose account digits, links and long numbers", () => {
  assert.equal(noteDate("Snapshot Oct 12 2026; matures Jun 1, 2055.", "2026-11-19"), "2026-10-12");
  const s = scrub("Paid by Visa x1357 and ••••2468 on Oct 30, 2026; account 908172; see https://example.com/a?b=1 and msg 0a1b2c3d4e5f6a7b. Total $1,234.56.");
  for (const bad of ["1357", "2468", "908172", "example.com", "0a1b2c3d4e5f6a7b"]) assert.ok(!s.includes(bad), bad);
  assert.ok(s.includes("Oct 30, 2026") && s.includes("$1,234.56"), "dates and amounts stay");
});

test("the model never offers a 'safe to spend' figure", () => {
  const text = JSON.stringify(demoModel());
  assert.ok(!/safe to spend|can afford|spending money left/i.test(text));
});

// ---------- Upcoming bills ----------

test("upcoming bills: each bill's next due date, soonest first, with the ones due within 3 days flagged", () => {
  const f = empty();
  f.bills = [
    bill({ name: "Electric", due: "21", amount: 120, monthly: 120 }), // Nov 21: 2 days away
    bill({ name: "Internet", due: "19th", amount: 60, monthly: 60 }), // today
    bill({ name: "Streaming", kind: "Want", due: "30", amount: 15, monthly: 15, account: "Mom's Credit Card" }),
    bill({ name: "Property Tax", frequency: "Yearly", due: "Jan 10", amount: 300 }), // 52 days away
    bill({ name: "Club", frequency: "Yearly", due: "Mar 1", amount: 50 }), // past the horizon
    bill({ name: "HOA", frequency: "Quarterly", due: "", amount: 75 }),
    bill({ name: "Allowance", due: "TBD", amount: 100 }),
  ];
  f.loans = [{ name: "Mortgage", group: "Loans", type: "Mortgage", balance: 1000, payment: 900, frequency: "Monthly", monthly: 900, due: "1st", status: "Active", note: "", ref: { tab: "Debt & Loans", range: "A3:K3" } }];
  f.cards = [
    { name: "Cash Card", group: "Credit Cards", balance: 200, apr: 0.2, limit: 1000, due: "22nd", status: "Active", note: "Current balance", ref: { tab: "Debt & Loans", range: "A7:K7" } },
    { name: "Old Card", group: "Credit Cards", balance: 0, apr: 0.2, limit: 1000, due: "9th", status: "Paid Off", note: "", ref: { tab: "Debt & Loans", range: "A8:K8" } },
    { name: "Statement Card", group: "Credit Cards", balance: 50, apr: 0.2, limit: 1000, due: "Nov 2 (Oct 7 stmt)", status: "Active", note: "", ref: { tab: "Debt & Loans", range: "A9:K9" } },
  ];
  const u = buildModel(f, TODAY).upcomingBills;
  assert.equal(u.days, UPCOMING_DAYS);
  assert.equal(u.soonDays, SOON_DAYS);
  assert.deepEqual(u.items.map((i) => [i.name, i.date, i.days, i.soon]), [
    ["Internet", "2026-11-19", 0, true],
    ["Electric", "2026-11-21", 2, true],
    ["Cash Card", "2026-11-22", 3, true],
    ["Streaming", "2026-11-30", 11, false],
    ["Mortgage", "2026-12-01", 12, false],
    ["Property Tax", "2027-01-10", 52, false],
  ]);
  assert.equal(u.items.filter((i) => i.name === "Mortgage").length, 1, "only the next date of each, not every repeat");
  assert.deepEqual(u.soon, { count: 3, total: 180, unknown: 1 }, "the card's minimum isn't recorded, so it's counted as unknown, not $0");
  assert.equal(u.total, 180 + 900 + 300, "the parent-paid bill is listed but not in the household total");
  assert.deepEqual([u.parentCount, u.parentTotal], [1, 15]);
  assert.equal(u.items.find((i) => i.name === "Streaming").paidFrom, "Parent's card");
  assert.deepEqual(u.noDate.map((n) => n.name).sort(), ["Allowance", "HOA", "Statement Card"], "dateless bills are listed as gaps, never given a made-up date");
  assert.match(u.noDate.find((n) => n.name === "Statement Card").why, /has passed/);
});

test("upcoming bills use the dated price from a note for the month they fall in", () => {
  const f = empty();
  f.bills = [bill({ name: "Internet", due: "21", amount: 80, monthly: 80, note: "Retention offer: Nov-Dec 2026 $125.00; Jan-Dec 2027 $80.00." })];
  const item = buildModel(f, TODAY).upcomingBills.items[0];
  assert.equal(item.amount, 125);
  assert.equal(item.priceFromNote, true);
});

test("card due dates: a day repeats monthly; a month and day is one statement and isn't rolled forward", () => {
  assert.equal(cardDue("9th", TODAY).date?.getDate(), 9);
  assert.equal(cardDue("9th", TODAY).date?.getMonth(), 11);
  assert.deepEqual(cardDue("Nov 2 (Oct 7 stmt)", TODAY), { lead: true, date: null });
  assert.deepEqual(cardDue("TBD", TODAY), { lead: false, date: null });
});

test("the demo always has bills coming up and something due soon", () => {
  const u = demoModel(new Date()).upcomingBills;
  assert.ok(u.items.length > 0);
  assert.ok(u.items.every((i, n) => n === 0 || u.items[n - 1].date <= i.date), "sorted by date");
});

// ---------- What if ----------

/** A small model with made-up numbers for the simulator. */
function whatIfModel() {
  const f = empty();
  f.incomeSources = [{ name: "Salary", type: "Salary", include: true, netPerPeriod: 2000, grossPerPeriod: 3000, netMonthly: 4000, grossMonthly: 6000, netYearly: 48000, grossYearly: 72000, ref: { tab: "Income", range: "A4:I4" } }];
  f.bills = [bill({ name: "Rent", monthly: 2000 })];
  f.routing = [{ account: "Savings", purpose: "Savings", perPeriod: 200, monthly: 400, savings: true, ref: { tab: "Income", range: "A9:F9" } }];
  f.dashboard = [
    { section: "OVERRIDE INPUTS", label: "Designated available emergency cash", value: 12000, b: "12000", c: "", d: "", e: "", ref: { tab: "Dashboard Data", range: "A5:E5" } },
    { section: "OVERRIDE INPUTS", label: "Confirmed essential monthly costs", value: 3000, b: "3000", c: "", d: "", e: "", ref: { tab: "Dashboard Data", range: "A6:E6" } },
    { section: "OVERRIDE INPUTS", label: "Emergency balance as-of date", value: "2026-11-01", b: "2026-11-01", c: "", d: "", e: "", ref: { tab: "Dashboard Data", range: "A7:E7" } },
    { section: "OVERRIDE INPUTS", label: "All required debt payments included?", value: "Yes", b: "Yes", c: "", d: "", e: "", ref: { tab: "Dashboard Data", range: "A8:E8" } },
  ];
  f.estimates = [{ section: "BASE", label: "Job-loss essential cost", value: 4000, b: "4000", c: "", d: "", e: "", ref: { tab: "Estimate Inputs", range: "A9:E9" } }];
  return buildModel(f, TODAY);
}
const effect = (r, key) => r.effects.find((e) => e.key === key);

test("what if: bad amounts are refused with a message, not worked out", () => {
  const m = whatIfModel();
  for (const amount of [0, -5, NaN, "abc", undefined]) assert.equal(whatIf(m, { amount, when: "once" }).ok, false, String(amount));
  assert.match(whatIf(m, { amount: 0, when: "once" }).error, /above \$0/);
});

test("what if: a one-time purchase comes out of emergency cash and shortens the runway", () => {
  const m = whatIfModel();
  const r = whatIf(m, { amount: 3000, when: "once" });
  assert.ok(r.ok);
  assert.deepEqual([effect(r, "cash").before, effect(r, "cash").after], [12000, 9000]);
  assert.deepEqual([effect(r, "runway").before, effect(r, "runway").after], [4, 3]);
  assert.deepEqual([effect(r, "jobLoss").before, effect(r, "jobLoss").after], [3, 2.25]);
  assert.equal(effect(r, "share").after, 0.75);
  assert.ok(r.notes.some((n) => /about 2 months/.test(n)), "refill time from the $1,600 a month left unallocated");
  const big = whatIf(m, { amount: 10000, when: "once" });
  assert.ok(big.warnings.some((w) => /below 3 months/.test(w)));
  assert.ok(whatIf(m, { amount: 13000, when: "once" }).warnings.some((w) => /more than the cash/.test(w)));
});

test("what if: a monthly want comes out of what's unallocated and leaves the runway and savings rate alone", () => {
  const m = whatIfModel();
  const r = whatIf(m, { amount: 100, when: "monthly", from: "plan", need: false });
  assert.equal(effect(r, "yearly").after, 1200);
  assert.deepEqual([effect(r, "unallocated").before, effect(r, "unallocated").after], [1600, 1500]);
  assert.equal(effect(r, "rate").before, effect(r, "rate").after);
  assert.equal(effect(r, "runway"), undefined);
});

test("what if: a monthly need paid by cutting savings lowers the savings rate and the runway", () => {
  const m = whatIfModel();
  const r = whatIf(m, { amount: 600, when: "monthly", from: "savings", need: true });
  assert.deepEqual([effect(r, "savings").before, effect(r, "savings").after], [400, 0]);
  assert.deepEqual([effect(r, "rate").before, effect(r, "rate").after], [0.1, 0]);
  assert.equal(effect(r, "unallocated").after, 1400, "the $200 the savings transfers can't cover comes out of unallocated");
  assert.ok(r.warnings.some((w) => /more than the savings transfers/.test(w)));
  assert.deepEqual([effect(r, "runway").before, effect(r, "runway").after], [4, 12000 / 3600]);
});

test("what if: with no essentials in the sheet the runway effect is unknown, never zero", () => {
  const r = whatIf(buildModel(empty(), TODAY), { amount: 500, when: "once" });
  assert.equal(effect(r, "runway").before, null);
  assert.equal(effect(r, "runway").after, null);
  assert.equal(effect(r, "share").after, null, "no take-home pay, so no share of it");
  assert.ok(r.warnings.some((w) => /runway is unknown/.test(w)));
});
