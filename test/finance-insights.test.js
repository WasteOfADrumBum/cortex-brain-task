// The money-app views on the Finances page (src/finance-insights.js). Every number here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWorkbook } from "../src/finance-sheet.js";
import { buildModel } from "../src/finance-model.js";
import { noteOnlyAccounts, ownerOf, ownerNames, mortgagePayoff, ageDays, STALE_DAYS } from "../src/finance-insights.js";
import { demoWorkbook, DEMO_TAB_NAMES } from "../src/demo/finance-workbook.js";

const TODAY = new Date(2026, 10, 19); // Nov 19, 2026
const demoModel = (today = TODAY) => buildModel(parseWorkbook(demoWorkbook(today), DEMO_TAB_NAMES), today);

test("everyday accounts that only a note gives a balance for are found, and table accounts aren't repeated", () => {
  const note = "Reported cash snapshots: Shared Spend $410.20 after card payments; Bills Reserve $3,000.00; Main Checking $1,250.75; parents' $201.36; Rewards $0, Unlimited $306.91 current.";
  assert.deepEqual(noteOnlyAccounts(note, ["Bills Reserve"]), [{ name: "Shared Spend", balance: 410.2 }, { name: "Main Checking", balance: 1250.75 }]);
  assert.deepEqual(noteOnlyAccounts(note, ["Shared Spend", "Main Checking"]), []);
  assert.deepEqual(noteOnlyAccounts("", []), []);
});

test("owners come from the account name only: a named person, Joint, or not recorded", () => {
  const owners = ["Sam", "Alex", "Kid A"];
  assert.equal(ownerOf("Alexs Credit Card 2", owners), "Alex");
  assert.equal(ownerOf("Kid A's Savings", owners), "Kid A");
  assert.equal(ownerOf("Joint Spend", owners), "Joint");
  assert.equal(ownerOf("Personal Reserve", owners), "Not recorded");
  assert.equal(ownerOf("Store Card", owners), "Not recorded");
  const names = ownerNames(parseWorkbook(demoWorkbook(TODAY), DEMO_TAB_NAMES));
  assert.ok(names.includes("Sam") && names.includes("Alex") && names.includes("Kid A"));
  assert.ok(!names.includes("Joint"));
});

test("balance age counts whole days and old balances are flagged past the limit", () => {
  assert.equal(ageDays("2026-11-09", TODAY), 10);
  assert.equal(ageDays(null, TODAY), null);
  const m = demoModel();
  const old = m.accountView.accounts.filter((a) => a.stale);
  assert.ok(old.length > 0);
  assert.ok(old.every((a) => a.age > STALE_DAYS));
  assert.ok(m.accountView.accounts.filter((a) => !a.date).every((a) => !a.stale && a.age == null), "an undated balance is undated, not old");
  assert.ok(m.attention.some((a) => /balances are old/i.test(a.title)));
});

test("the account list groups every balance by type, keeps unknown balances unknown and leaves kids' savings out of totals", () => {
  const m = demoModel();
  const v = m.accountView;
  const names = v.groups.map((g) => g.name);
  assert.deepEqual(names, ["Cash", "Retirement", "Property", "Kids' savings", "Credit cards", "Loans"]);
  const cash = v.groups.find((g) => g.name === "Cash");
  assert.ok(cash.accounts.some((a) => a.name === "Main Checking" && /only in a note/i.test(a.detail)), "note-only accounts are listed and marked");
  assert.ok(!cash.accounts.some((a) => a.name === "Bills Reserve" && /note/i.test(a.detail)), "a table account mentioned in the note isn't listed twice");
  const card = v.accounts.find((a) => a.name === "Rewards Card");
  assert.equal(card.balance, null);
  assert.equal(card.status, "unknown");
  const kids = v.groups.find((g) => g.name === "Kids' savings");
  const counted = v.accounts.filter((a) => a.counted);
  assert.ok(kids.accounts.every((a) => !a.counted));
  const assets = counted.filter((a) => a.kind === "asset").reduce((n, a) => n + (a.balance ?? 0), 0);
  assert.equal(v.totals.assets, assets);
  assert.ok(v.totals.mixedDates);
  assert.ok(v.accounts.every((a) => a.dateKind !== "none" || a.date == null));
});

test("Alex's separately kept cash is listed under Cash with Alex as owner and its received date", () => {
  const v = demoModel().accountView;
  const sep = v.accounts.filter((a) => a.key.startsWith("sep-"));
  assert.equal(sep.length, 2);
  assert.ok(sep.every((a) => a.owner === "Alex" && a.dateKind === "received" && a.group === "Cash"));
});

test("net worth shows the latest record, its change from the one before, and what it's made of", () => {
  const nw = demoModel().netWorth;
  assert.equal(nw.value, 191700);
  assert.equal(nw.change, 800);
  assert.equal(nw.assets.find((x) => x.key === "home").amount, 330000);
  assert.equal(nw.points.length, 4);
  assert.ok(nw.gaps.length >= 1, "the long gap between old records is kept");
});

test("tracked bills compare the latest month with the month before only for bills paid in both", () => {
  const sp = demoModel().spending;
  assert.equal(sp.latest.month, "2026-10");
  assert.equal(sp.previous.month, "2026-09");
  assert.ok(sp.likeForLike);
  assert.equal(sp.likeForLike.services.length, sp.services.length);
  // A month with a bill missing is never compared against a full month as if it were like for like.
  const w = parseWorkbook(demoWorkbook(TODAY), DEMO_TAB_NAMES);
  w.billTrends[0].points = w.billTrends[0].points.map((p) => (p.month === "2026-10" ? { ...p, amount: null } : p));
  const m = buildModel(w, TODAY);
  assert.deepEqual(m.spending.likeForLike.services, ["Water", "Internet"]);
});

test("plan against paid matches each tracked bill by name and flags a bill that runs over its plan", () => {
  const m = demoModel();
  const electric = m.planVsPaid.find((x) => x.service === "Electric");
  assert.equal(electric.bill, "Electric");
  assert.equal(electric.plan, 180);
  assert.ok(electric.lastPaid != null && electric.average != null);
  const water = m.planVsPaid.find((x) => x.service === "Water");
  assert.equal(water.bill, "Water / Trash");
  assert.ok(m.attention.some((a) => /runs over plan/.test(a.title)));
});

test("the budget splits the plan into fixed, flexible and non-monthly without counting parent-paid bills", () => {
  const m = demoModel();
  const b = m.budget;
  assert.ok(b.fixed.total >= m.commitments.requiredDebt);
  assert.ok(b.flexible.items.some((x) => /spending money/i.test(x.name)), "the allowance is flexible");
  assert.ok(b.nonMonthly.items.some((x) => x.frequency === "Yearly"));
  assert.ok(b.nonMonthly.items.some((x) => x.category === "Irregular costs"));
  const all = [...b.fixed.items, ...b.flexible.items, ...b.nonMonthly.items].map((x) => x.name);
  assert.ok(!all.includes("Music Streaming"), "parent-paid bills stay out");
  assert.equal(b.flexible.estimatesTotal, 1260);
});

test("subscriptions: totals, a possible duplicate, a yearly renewal coming up and one set to end", () => {
  const sb = demoModel().subscriptions;
  assert.ok(sb.count >= 6);
  assert.equal(sb.duplicates.length, 1);
  assert.deepEqual([sb.duplicates[0].a, sb.duplicates[0].b].sort(), ["Sam's Prime", "Shop Prime"]);
  assert.ok(sb.renewSoon.some((x) => x.name === "Warehouse Club"));
  assert.ok(sb.ending.some((x) => x.name === "Photo App"));
  // Two streaming services aren't duplicates just because both are "streaming".
  assert.ok(!sb.duplicates.some((d) => /streaming/i.test(d.a)));
  assert.ok(sb.parentCount >= 1);
});

test("bills by paycheck: windows start on each predicted payday and parent-paid bills aren't counted", () => {
  const p = demoModel().paychecks;
  assert.ok(p);
  const paydays = p.windows.filter((w) => w.payday);
  assert.equal(paydays.length, 3);
  for (const w of p.windows) {
    const house = w.items.filter((i) => !i.parent).reduce((n, i) => n + (i.amount ?? 0), 0);
    assert.equal(w.total, house);
    if (w.payday) assert.equal(w.left, w.paycheck - w.total);
  }
  assert.ok(p.windows.some((w) => w.items.some((i) => i.parent)), "parent-paid bills are still listed");
  assert.equal(p.reserve.perPeriod, 900);
});

test("mortgage payoff uses the principal + interest split, not the balance, and checks the maturity date", () => {
  const notes = [{ text: "Mortgage evidence: principal $200,000.00, 4% fixed, payment $1,500.00 = principal $288.49 + interest $666.67 + escrow $544.84; maturity Jan 1, 2056.", date: "2026-01-15", ref: { tab: "Debt & Loans", range: "A20:K20" } }];
  const l = { name: "Mortgage", balance: 200000, apr: 0.04, monthly: 1500, date: "2026-01-15", ref: { tab: "Debt & Loans", range: "A3:K3" } };
  const r = mortgagePayoff(l, notes, TODAY);
  assert.ok(r.ok);
  assert.ok(Math.abs(r.principalAndInterest - 955.16) < 0.01);
  assert.equal(r.maturity, "2056-01");
  assert.equal(r.matchesMaturity, true);
  assert.ok(r.extra[0].monthsSooner > 0 && r.extra[0].interestSaved > 0);
  assert.equal(r.yearly[r.yearly.length - 1].balance, 0);
  // Without a split or escrow, there's no forecast rather than a guess.
  const none = mortgagePayoff({ ...l, monthly: null }, [{ text: "Mortgage snapshot: payment includes escrow.", date: null, ref: notes[0].ref }], TODAY);
  assert.equal(none.ok, false);
  // The demo mortgage note has the split, so the demo shows a forecast that matches its maturity date.
  const demo = demoModel().payoff[0];
  assert.ok(demo.ok);
  assert.equal(demo.matchesMaturity, true);
});

test("card interest is worked out only where both balance and APR are known", () => {
  const ci = demoModel().cardInterest;
  const store = ci.find((c) => c.name === "Store Card");
  assert.equal(store.apr, null);
  assert.equal(store.monthly, null);
});

test("a credit score is shown only when the sheet has a plausible one, and otherwise listed as missing", () => {
  const m = demoModel();
  assert.equal(m.creditScore, null);
  assert.ok(m.cannotShow.some((c) => c.key === "credit"));
  const w = parseWorkbook(demoWorkbook(TODAY), DEMO_TAB_NAMES);
  w.estimates.push({ section: "CREDIT", label: "Credit score", value: 742, b: "742", c: "Sample bureau", d: "", e: "", ref: { tab: "Estimate Inputs", range: "A40:E40" } });
  w.estimates.push({ section: "CREDIT", label: "Credit score date", value: "Nov 1, 2026", b: "Nov 1, 2026", c: "", d: "", e: "", ref: { tab: "Estimate Inputs", range: "A41:E41" } });
  const m2 = buildModel(w, TODAY);
  assert.equal(m2.creditScore.value, 742);
  assert.equal(m2.creditScore.date, "2026-11-01");
  assert.ok(!m2.cannotShow.some((c) => c.key === "credit"));
});

test("runway months turn into a calendar month from today", () => {
  const m = demoModel();
  assert.match(m.runway.normal, /^\d{4}-\d{2}$/);
  assert.ok(m.runway.normal > "2026-11");
});

test("separately kept cash is found by its title row, even when a note above mentions cash snapshots", () => {
  const f = parseWorkbook(demoWorkbook(TODAY), DEMO_TAB_NAMES);
  assert.equal(f.separateCash.length, 2);
  assert.equal(f.separateCashOwner, "Alex");
  assert.ok(f.separateCashDate);
});
