// The Finances page's "money app" views, worked out from the sheet and the base model (src/finance-model.js):
// one list of accounts grouped by type with owner and how old each balance is, net worth from the dated records,
// tracked bills this month against last month, plan against what was actually paid, a fixed / flexible /
// non-monthly budget, subscriptions with duplicates and renewals, bills grouped by paycheck, and a mortgage payoff
// forecast. These are the views apps like Monarch and Rocket Money lead with; here they come from the sheet only,
// read-only, with no bank connection, so every balance carries its own date and old ones are called old.
// Same ground rules as the model: unknown is never zero, a sync or edit time is never a balance date, and an
// estimate is labelled as one. Pure functions with no browser APIs, so the tests run them directly.

/** @typedef {import('./types').SheetFinance} SheetFinance */
/** @typedef {import('./types').SheetRef} SheetRef */
/** @typedef {import('./types').FinStatus} FinStatus */
/** @typedef {import('./types').FinAttention} FinAttention */

import { amount, nextDue, noteDate } from './finance-sheet.js';

/** A balance older than this many days is flagged as stale. */
export const STALE_DAYS = 30;
/** How far ahead the paycheck view and renewal list look. */
export const PAYCHECK_WINDOWS = 3;
export const RENEWAL_DAYS = 45;

const DAY = 864e5;
const sum = (/** @type {(number | null | undefined)[]} */ xs) => xs.reduce((/** @type {number} */ n, x) => n + (x ?? 0), 0);
const norm = (/** @type {string} */ s) => (s || '').toLowerCase().replace(/[^a-z]/g, '');
const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
const isoDay = (/** @type {Date} */ d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ym = (/** @type {Date} */ d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const fromIso = (/** @type {string} */ s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const addDays = (/** @type {Date} */ d, /** @type {number} */ n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (/** @type {Date} */ d, /** @type {number} */ n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const prevMonth = (/** @type {string} */ m) => ym(addMonths(fromIso(m), -1));
const escRx = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Whole days from an ISO date to today (positive = in the past). */
export function ageDays(/** @type {string | null} */ iso, /** @type {Date} */ today) {
  if (!iso) return null;
  return Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - fromIso(iso).getTime()) / DAY);
}

// ---------------------------------------------------------------------------------------------------------------
// Owners
// ---------------------------------------------------------------------------------------------------------------

/** People the sheet names as owners: the Owner column on bills, and possessive account names ("Kid A's Savings"). */
export function ownerNames(/** @type {SheetFinance} */ f) {
  const names = new Set();
  for (const b of [...f.bills, ...f.planned]) {
    const o = (b.owner || '').trim();
    if (o && !/^(joint|shared|household|unknown|n\/a)$/i.test(o)) names.add(o);
  }
  for (const a of f.accounts) {
    const m = /^([A-Z][\w-]*(?: [A-Z])?)['’]s\b/.exec(a.name);
    if (m) names.add(m[1]);
  }
  if (f.separateCashOwner) names.add(f.separateCashOwner);
  return [...names];
}

/** Whose account it is, from its name only: a named owner ("Maggies Credit Card" -> Maggie), "Joint", or not recorded. */
export function ownerOf(/** @type {string} */ name, /** @type {string[]} */ owners, fallback = '') {
  for (const o of owners) if (new RegExp(`\\b${escRx(o)}(?:['’]?s)?\\b`, 'i').test(name)) return o;
  if (/\b(joint|shared)\b/i.test(name)) return 'Joint';
  return fallback || 'Not recorded';
}

/**
 * Everyday accounts a note gives a balance for but the accounts table leaves out ("Joint Spend $704.60"). Only names
 * that read like a spending or checking account count, and only when the table doesn't already list them.
 */
export function noteOnlyAccounts(/** @type {string} */ text, /** @type {string[]} */ known) {
  const out = [];
  const seen = new Set(known.map(norm));
  for (const m of (text || '').matchAll(/\b([A-Z][A-Za-z'’]+(?: [A-Z][A-Za-z'’]+){0,3}) \$(\d[\d,]*\.\d{2})(?![\d.])/g)) {
    const name = m[1];
    if (!/spend|checking|everyday/i.test(name) || seen.has(norm(name))) continue;
    seen.add(norm(name));
    out.push({ name, balance: amount(m[2]) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Insights
// ---------------------------------------------------------------------------------------------------------------

/**
 * @typedef {{ priceIn: (b: any, month: string) => { amount: number | null, source: string }, cardDue: (due: string, now: Date) => { lead: boolean, date: Date | null } }} Helpers
 * @typedef {'source' | 'note' | 'received' | 'record' | 'none'} DateKind
 * @typedef {{ key: string, name: string, group: string, kind: 'asset' | 'liability', owner: string, balance: number | null, status: FinStatus, date: string | null, dateKind: DateKind, age: number | null, stale: boolean, counted: boolean, detail: string, ref: SheetRef | null }} FinAccount
 */

/**
 * @param {SheetFinance} f
 * @param {any} m the base model from buildModel
 * @param {Date} now local midnight
 * @param {Helpers} h
 */
export function buildInsights(f, m, now, h) {
  const todayIso = isoDay(now);
  const thisMonth = ym(now);
  const writtenOn = (/** @type {string} */ text) => noteDate(text || '', todayIso);
  const owners = ownerNames(f);
  /** @type {Omit<FinAttention, 'id'>[]} */
  const flags = [];

  // ----- Accounts, grouped by type (Monarch's account list), each balance with its date and age -----
  /** @type {FinAccount[]} */
  const accounts = [];
  const push = (/** @type {Omit<FinAccount, 'age' | 'stale'>} */ a) => {
    const age = ageDays(a.date, now);
    accounts.push({ ...a, age, stale: age != null && age > STALE_DAYS });
  };
  const savingsNote = f.savingsNotes.find((n) => /balance/i.test(n.text)) || f.savingsNotes[0] || null;
  const savingsDate = savingsNote ? writtenOn(savingsNote.text) : null;
  const isChild = (/** @type {{ purpose: string, group: string }} */ a) => /child|kid/i.test(`${a.purpose} ${a.group}`);
  for (const a of f.accounts) {
    const child = isChild(a);
    push({
      key: `cash-${norm(a.name)}`, name: a.name, group: child ? "Kids' savings" : 'Cash', kind: 'asset',
      owner: ownerOf(a.name, owners, child ? '' : ''), balance: a.balance, status: a.balance == null ? 'unknown' : 'reported',
      date: savingsDate, dateKind: savingsDate ? 'note' : 'none', counted: !child, detail: a.purpose, ref: a.ref,
    });
  }
  const fromNotes = savingsNote ? noteOnlyAccounts(savingsNote.text, f.accounts.map((a) => a.name)) : [];
  for (const a of fromNotes) {
    push({
      key: `note-${norm(a.name)}`, name: a.name, group: 'Cash', kind: 'asset', owner: ownerOf(a.name, owners),
      balance: a.balance, status: 'reported', date: savingsDate, dateKind: savingsDate ? 'note' : 'none', counted: true,
      detail: 'Only in a note, not the accounts table', ref: savingsNote.ref,
    });
  }
  for (const a of f.separateCash) {
    push({
      key: `sep-${norm(a.name)}`, name: a.name, group: 'Cash', kind: 'asset', owner: f.separateCashOwner || ownerOf(a.name, owners),
      balance: a.balance, status: a.balance == null ? 'unknown' : 'reported', date: f.separateCashDate, dateKind: f.separateCashDate ? 'received' : 'none',
      counted: true, detail: a.kind || 'Kept separately', ref: a.ref,
    });
  }
  const ret = m.retirement;
  const retBucket = m.buckets.find((/** @type {any} */ b) => b.key === 'retirement');
  if (ret.verified != null || ret.undated != null) {
    const name = f.investments.find((i) => /retire/i.test(i.type))?.name || 'Retirement';
    push({
      key: 'retirement', name, group: 'Retirement', kind: 'asset', owner: 'Not recorded',
      balance: ret.verified ?? ret.undated, status: 'reported', date: ret.verified != null ? ret.verifiedDate : null,
      dateKind: ret.verified != null && ret.verifiedDate ? 'source' : 'none', counted: true,
      detail: ret.verified != null ? 'Statement balance' : 'Snapshot with no date', ref: retBucket?.ref || null,
    });
  }
  const homeRec = [...f.netWorth].reverse().find((r) => r.home != null && r.home > 0) || null;
  if (homeRec) {
    push({
      key: 'home', name: 'Home', group: 'Property', kind: 'asset', owner: 'Not recorded', balance: homeRec.home, status: 'estimate',
      date: homeRec.date, dateKind: 'record', counted: true, detail: 'Estimated value from the net worth record', ref: homeRec.ref,
    });
  }
  for (const l of m.debt.mortgages) {
    push({
      key: `loan-${norm(l.name)}`, name: l.name, group: 'Loans', kind: 'liability', owner: ownerOf(l.name, owners), balance: l.balance,
      status: l.balance == null ? 'unknown' : 'reported', date: l.date, dateKind: l.date ? 'note' : 'none', counted: true,
      detail: l.apr != null ? `${Math.round(l.apr * 100000) / 1000}% APR` : 'APR not recorded', ref: l.ref,
    });
  }
  const cardNote = [...f.debtNotes].filter((n) => /card/i.test(n.text) && !/^mortgage/i.test(n.text)).map((n) => writtenOn(n.text)).filter(Boolean).sort().pop() || null;
  for (const c of m.debt.cards) {
    if (c.kind === 'Paid off') continue;
    push({
      key: `card-${norm(c.name)}`, name: c.name, group: 'Credit cards', kind: 'liability', owner: ownerOf(c.name, owners), balance: c.balance,
      status: c.balance == null ? 'unknown' : 'reported', date: c.balance == null ? null : cardNote, dateKind: c.balance != null && cardNote ? 'note' : 'none',
      counted: true, detail: c.kind, ref: c.ref,
    });
  }
  for (const l of m.debt.devices) {
    if (!(l.balance > 0)) continue;
    const d = writtenOn(l.note);
    push({
      key: `device-${norm(l.name)}`, name: l.name, group: 'Loans', kind: 'liability', owner: ownerOf(l.name, owners), balance: l.balance,
      status: 'reported', date: d, dateKind: d ? 'note' : 'none', counted: true, detail: l.type || 'Installment', ref: l.ref,
    });
  }
  const GROUP_ORDER = ['Cash', 'Retirement', 'Property', "Kids' savings", 'Credit cards', 'Loans'];
  const groups = GROUP_ORDER.map((g) => {
    const list = accounts.filter((a) => a.group === g);
    const dated = list.filter((a) => a.date).map((a) => /** @type {string} */ (a.date)).sort();
    return {
      name: g, kind: list[0]?.kind || (g === 'Credit cards' || g === 'Loans' ? 'liability' : 'asset'), accounts: list,
      total: sum(list.map((a) => a.balance)), unknown: list.filter((a) => a.balance == null).length,
      oldest: dated[0] || null, newest: dated[dated.length - 1] || null, stale: list.some((a) => a.stale),
    };
  }).filter((g) => g.accounts.length);
  const counted = accounts.filter((a) => a.counted);
  const assets = sum(counted.filter((a) => a.kind === 'asset').map((a) => a.balance));
  const liabilities = sum(counted.filter((a) => a.kind === 'liability').map((a) => a.balance));
  const datedAll = accounts.filter((a) => a.date);
  const ages = datedAll.map((a) => /** @type {number} */ (a.age));
  const freshness = {
    newest: datedAll.map((a) => a.date).sort().pop() || null,
    oldest: datedAll.map((a) => a.date).sort()[0] || null,
    newestAge: ages.length ? Math.min(...ages) : null,
    oldestAge: ages.length ? Math.max(...ages) : null,
    stale: accounts.filter((a) => a.stale).length,
    undated: accounts.filter((a) => !a.date && a.balance != null).length,
    staleDays: STALE_DAYS,
  };
  const cashOnHand = {
    total: sum(counted.filter((a) => a.group === 'Cash').map((a) => a.balance)),
    count: counted.filter((a) => a.group === 'Cash').length,
    unknown: counted.filter((a) => a.group === 'Cash' && a.balance == null).length,
    billsReserve: sum(f.accounts.filter((a) => /bill/i.test(a.purpose)).map((a) => a.balance)),
  };
  const accountView = {
    groups, accounts, freshness, cashOnHand,
    totals: { assets, liabilities, net: assets - liabilities, unknown: counted.filter((a) => a.balance == null).length, mixedDates: new Set(datedAll.map((a) => a.date)).size > 1 },
    fromNotes: fromNotes.length,
  };
  if (freshness.oldestAge != null && freshness.oldestAge > STALE_DAYS) {
    flags.push({ level: 'medium', kind: 'undated', title: 'Balances are old', text: `The newest balance in the sheet is ${freshness.newestAge} days old and the oldest ${freshness.oldestAge}. Update the Savings and Debt & Loans tabs to refresh them.`, ref: savingsNote?.ref || null });
  }
  if (fromNotes.length) {
    flags.push({ level: 'low', kind: 'missing', title: 'Accounts only in a note', text: `${fromNotes.map((a) => a.name).join(' and ')} ${fromNotes.length === 1 ? 'has' : 'have'} a balance in the Savings note but no row in the accounts table. They're listed, marked "only in a note".`, ref: savingsNote?.ref || null });
  }

  // ----- Net worth (the latest dated record, its change and what it's made of) -----
  const recs = f.netWorth.filter((r) => r.date && r.netWorth != null);
  const latest = recs[recs.length - 1] || null;
  const previous = recs[recs.length - 2] || null;
  const netWorth = latest ? {
    value: latest.netWorth, date: latest.date, age: ageDays(latest.date, now), stale: (ageDays(latest.date, now) ?? 0) > STALE_DAYS,
    basis: latest.basis, ref: latest.ref,
    change: previous ? /** @type {number} */ (latest.netWorth) - /** @type {number} */ (previous.netWorth) : null,
    previousDate: previous?.date || null,
    assets: [{ key: 'cash', label: 'Cash', amount: latest.cash }, { key: 'home', label: 'Home', amount: latest.home }, { key: 'retirement', label: 'Retirement', amount: latest.retirement }],
    liabilities: [{ key: 'mortgage', label: 'Mortgage', amount: latest.mortgage }, { key: 'other', label: 'Other debt', amount: latest.otherDebt }],
    points: recs.map((r) => ({ date: /** @type {string} */ (r.date), value: /** @type {number} */ (r.netWorth), ref: r.ref })),
    gaps: m.trends.netWorthGaps,
  } : null;

  // ----- Tracked bills: the latest month with payments against the month before, like for like -----
  const series = f.billTrends.filter((s) => s.points.some((p) => p.amount != null));
  const at = (/** @type {typeof series[number]} */ s, /** @type {string} */ month) => s.points.find((p) => p.month === month)?.amount ?? null;
  const monthsWith = [...new Set(series.flatMap((s) => s.points.filter((p) => p.amount != null && p.month <= thisMonth).map((p) => p.month)))].sort();
  const latestMonth = monthsWith[monthsWith.length - 1] || null;
  let spending = null;
  if (latestMonth) {
    const before = prevMonth(latestMonth);
    const both = series.filter((s) => at(s, latestMonth) != null && at(s, before) != null);
    const per = series.map((s) => ({ service: s.service, latest: at(s, latestMonth), previous: at(s, before) }));
    const total = (/** @type {string} */ mo) => sum(series.map((s) => at(s, mo)));
    const count = (/** @type {string} */ mo) => series.filter((s) => at(s, mo) != null).length;
    const complete = monthsWith.filter((mo) => mo < thisMonth && count(mo) === series.length).slice(-12);
    spending = {
      services: series.map((s) => s.service), thisMonth, thisMonthCount: count(thisMonth),
      latest: { month: latestMonth, total: total(latestMonth), count: count(latestMonth), partial: latestMonth === thisMonth },
      previous: { month: before, total: total(before), count: count(before) },
      likeForLike: both.length ? {
        services: both.map((s) => s.service),
        latest: sum(both.map((s) => at(s, latestMonth))), previous: sum(both.map((s) => at(s, before))),
      } : null,
      per,
      average: complete.length >= 3 ? { months: complete.length, total: sum(complete.map(total)) / complete.length } : null,
      months: monthsWith.slice(-12).map((mo) => ({ month: mo, total: total(mo), count: count(mo) })),
    };
  }

  // ----- Plan against paid, for each bill Bill Trends tracks (Monarch's budget / actual / remaining) -----
  const householdLines = m.lines.filter((/** @type {any} */ l) => l.funding !== 'parent' && l.funding !== 'in-allowance');
  const planVsPaid = series.map((s) => {
    const rx = new RegExp(`\\b${escRx(s.service)}\\b`, 'i');
    const matches = householdLines.filter((/** @type {any} */ l) => rx.test(l.name) || rx.test(l.subcategory));
    const bill = matches.length === 1 ? matches[0] : null;
    const paid = s.points.filter((p) => p.amount != null && p.month < thisMonth);
    const last = paid[paid.length - 1] || null;
    const recent = paid.slice(-6);
    const avg = recent.length >= 3 ? sum(recent.map((p) => p.amount)) / recent.length : null;
    const plan = bill ? bill.monthlyAmount : null;
    return {
      service: s.service, bill: bill?.name || null, ambiguous: matches.length > 1, plan, planRef: bill?.ref || null,
      lastMonth: last?.month || null, lastPaid: last?.amount ?? null, lastRef: last?.ref || null, average: avg, averageMonths: recent.length,
      overLast: plan != null && last ? /** @type {number} */ (last.amount) - plan : null,
      overAverage: plan != null && avg != null ? avg - plan : null,
    };
  });
  for (const p of planVsPaid) {
    if (p.overAverage != null && p.plan && p.overAverage > Math.max(10, p.plan * 0.1)) {
      flags.push({ level: 'medium', kind: 'conflict', title: `${p.bill} runs over plan`, text: `The plan has ${fmt(p.plan)} a month, but the last ${p.averageMonths} recorded payments averaged ${fmt(p.average)}.`, ref: p.planRef });
    }
  }

  // ----- Fixed, flexible and non-monthly (Monarch's flex budget), from the plan -----
  const isMonthly = (/** @type {string} */ fq) => /month|week/i.test(fq || '') && !/quarter|year|annual/i.test(fq || '');
  const variable = (/** @type {any} */ l) => l.funding === 'allowance';
  const budgetLines = householdLines.filter((/** @type {any} */ l) => l.monthlyAmount != null);
  const fixedLines = budgetLines.filter((/** @type {any} */ l) => isMonthly(l.frequency) && !variable(l));
  const flexLines = budgetLines.filter((/** @type {any} */ l) => variable(l));
  const nonMonthlyLines = budgetLines.filter((/** @type {any} */ l) => !isMonthly(l.frequency) && !variable(l));
  const estimates = m.commitments.adds.filter((/** @type {any} */ a) => a.key === 'groceries' || a.key === 'fuel');
  const reserves = m.reserves.filter((/** @type {any} */ r) => !/optional/i.test(r.status) && r.monthlyAmount != null);
  const item = (/** @type {any} */ l) => ({ name: l.name, category: l.section, monthly: l.monthlyAmount, frequency: l.frequency, kind: l.kind, ref: l.ref });
  const catNames = [...new Set(budgetLines.map((/** @type {any} */ l) => l.section))];
  const budget = {
    fixed: { total: sum(fixedLines.map((/** @type {any} */ l) => l.monthlyAmount)) + m.commitments.requiredDebt, debt: m.commitments.requiredDebt, items: fixedLines.map(item) },
    flexible: {
      total: sum(flexLines.map((/** @type {any} */ l) => l.monthlyAmount)), items: flexLines.map(item),
      estimates: estimates.map((/** @type {any} */ a) => ({ name: a.label, monthly: a.amount, status: a.status, ref: a.ref })),
      estimatesTotal: estimates.some((/** @type {any} */ a) => a.amount == null) ? null : sum(estimates.map((/** @type {any} */ a) => a.amount)),
    },
    nonMonthly: {
      total: sum(nonMonthlyLines.map((/** @type {any} */ l) => l.monthlyAmount)) + sum(reserves.map((/** @type {any} */ r) => r.monthlyAmount)),
      items: [...nonMonthlyLines.map(item), ...reserves.map((/** @type {any} */ r) => ({ name: r.name, category: 'Irregular costs', monthly: r.monthlyAmount, frequency: r.timing || 'As needed', kind: r.kind, ref: r.ref }))],
      blankReserves: m.reserves.filter((/** @type {any} */ r) => !/optional/i.test(r.status) && r.monthlyAmount == null).length,
    },
    categories: catNames.map((c) => {
      const list = budgetLines.filter((/** @type {any} */ l) => l.section === c);
      return { name: c, monthly: sum(list.map((/** @type {any} */ l) => l.monthlyAmount)), count: list.length, needs: list.filter((/** @type {any} */ l) => l.kind === 'Need').length };
    }).sort((a, b) => b.monthly - a.monthly),
    unknownAmounts: householdLines.filter((/** @type {any} */ l) => l.monthlyAmount == null).length,
  };

  // ----- Subscriptions (Rocket Money's recurring view): totals, duplicates, renewals, endings -----
  const isSub = (/** @type {any} */ l) => /subscri|software|stream|membership|entertain|gaming|cloud/i.test(`${l.section} ${l.subcategory}`);
  const subs = m.lines.filter(isSub).map((/** @type {any} */ l) => {
    const next = l.due ? nextDue(l.due, now) : null;
    return {
      name: l.name, category: l.subcategory || l.section, owner: l.owner, monthly: l.monthlyAmount,
      yearly: l.monthlyAmount == null ? null : l.monthlyAmount * 12, amount: l.amount, frequency: l.frequency,
      renewal: l.renewal, next: next ? isoDay(next) : null, days: next ? Math.round((next.getTime() - now.getTime()) / DAY) : null,
      parent: l.funding === 'parent', ref: l.ref,
    };
  });
  const STOP = new Set(['plus', 'premium', 'membership', 'subscription', 'plan', 'personal', 'family', 'duo', 'the', 'and', 'pro', 'basic', 'standard', 'monthly', 'yearly', 'annual']);
  const ownerWords = new Set(owners.map(norm));
  const tokens = (/** @type {typeof subs[number]} */ s) => new Set(s.name.toLowerCase().replace(/['’]s\b/g, '').split(/[^a-z0-9+]+/)
    .filter((t) => t.length >= 4 && !STOP.has(t) && !ownerWords.has(t) && !new RegExp(`\\b${escRx(t)}\\b`, 'i').test(s.category)));
  const duplicates = [];
  for (let i = 0; i < subs.length; i++) for (let j = i + 1; j < subs.length; j++) {
    const a = subs[i], b = subs[j];
    if (norm(a.category) !== norm(b.category)) continue;
    const ta = tokens(a);
    const shared = [...tokens(b)].filter((t) => ta.has(t));
    if (shared.length) duplicates.push({ a: a.name, b: b.name, word: shared[0], monthly: sum([a.monthly, b.monthly]), refs: [a.ref, b.ref] });
  }
  const yearlyKinds = (/** @type {string} */ fq) => /year|annual/i.test(fq || '');
  const household = subs.filter((s) => !s.parent);
  const subscriptions = {
    items: subs.sort((a, b) => (b.monthly ?? 0) - (a.monthly ?? 0)),
    count: subs.length,
    monthly: sum(household.map((s) => s.monthly)), yearly: sum(household.map((s) => s.yearly)),
    parentCount: subs.length - household.length, parentMonthly: sum(subs.filter((s) => s.parent).map((s) => s.monthly)),
    yearlyCount: subs.filter((s) => yearlyKinds(s.frequency)).length,
    duplicates,
    renewSoon: subs.filter((s) => yearlyKinds(s.frequency) && s.days != null && s.days <= RENEWAL_DAYS).sort((a, b) => /** @type {number} */ (a.days) - /** @type {number} */ (b.days)),
    ending: subs.filter((s) => /will not renew|won'?t renew|cancel/i.test(s.renewal)),
    unknownRenewal: subs.filter((s) => !s.renewal || /unknown/i.test(s.renewal)).length,
    noDue: subs.filter((s) => !s.next).length,
  };
  for (const d of duplicates) flags.push({ level: 'low', kind: 'change', title: 'Possible duplicate subscription', text: `${d.a} and ${d.b} are both "${d.word}" in the same category, ${fmt(d.monthly)} a month together. Check whether you need both.`, ref: d.refs[0] });

  // ----- Bills by paycheck (Rocket Money's payday view), from the dated paystub and due dates -----
  const p = f.paychecks;
  let paychecks = null;
  if (p.anchor && p.periodDays && p.periodDays >= 7 && p.periodDays <= 31) {
    let d = fromIso(p.anchor);
    while (d < now) d = addDays(d, p.periodDays);
    const days = [d];
    for (let i = 0; i < PAYCHECK_WINDOWS; i++) days.push(addDays(days[days.length - 1], p.periodDays));
    const end = days[days.length - 1];
    /** Every due date of each household bill, debt and card before the last window ends. */
    const due = [];
    const repeat = (/** @type {string} */ text) => /^\d{1,2}(?:st|nd|rd|th)?$/i.test(text.trim());
    const dates = (/** @type {string} */ text) => {
      const out = [];
      let cursor = now;
      for (let i = 0; i < 4; i++) {
        const x = nextDue(text, cursor);
        if (!x || x >= end) break;
        out.push(x);
        if (!repeat(text)) break;
        cursor = addDays(x, 1);
      }
      return out;
    };
    for (const l of m.lines) {
      if (!l.due) continue;
      for (const x of dates(l.due)) due.push({ date: isoDay(x), name: l.name, amount: h.priceIn(l, ym(x)).amount, parent: l.funding === 'parent', kind: 'bill', ref: l.ref });
    }
    for (const l of f.loans) {
      if (!l.due || /one-?time|once/i.test(l.frequency) || !(l.monthly > 0)) continue;
      for (const x of dates(l.due)) due.push({ date: isoDay(x), name: l.name, amount: l.monthly, parent: false, kind: 'debt', ref: l.ref });
    }
    for (const c of m.debt.cards) {
      if (c.kind === 'Paid off') continue;
      const { date: x } = h.cardDue(c.due, now);
      if (x && x < end) due.push({ date: isoDay(x), name: c.name, amount: null, parent: false, kind: 'card', ref: c.ref });
    }
    const billsReserve = f.routing.find((r) => /bill/i.test(`${r.purpose} ${r.account}`)) || null;
    const slot = (/** @type {Date} */ from, /** @type {Date} */ to, /** @type {boolean} */ payday) => {
      const list = due.filter((x) => x.date >= isoDay(from) && x.date < isoDay(to)).sort((a, b) => a.date.localeCompare(b.date));
      const house = list.filter((x) => !x.parent);
      const known = sum(house.map((x) => x.amount));
      return {
        from: isoDay(from), to: isoDay(addDays(to, -1)), payday, paycheck: payday ? m.income.perPaycheck : null,
        items: list, total: known, unknown: house.filter((x) => x.amount == null).length,
        parentTotal: sum(list.filter((x) => x.parent).map((x) => x.amount)),
        left: payday && m.income.perPaycheck != null ? m.income.perPaycheck - known : null,
        reserveDeposit: payday ? billsReserve?.perPeriod ?? null : null,
      };
    };
    const windows = [];
    if (isoDay(days[0]) > todayIso) windows.push(slot(now, days[0], false));
    for (let i = 0; i < PAYCHECK_WINDOWS; i++) windows.push(slot(days[i], days[i + 1], true));
    paychecks = { periodDays: p.periodDays, perPaycheck: m.income.perPaycheck, status: m.income.status, windows, reserve: billsReserve ? { account: billsReserve.account, perPeriod: billsReserve.perPeriod, ref: billsReserve.ref } : null, ref: p.anchorRef };
  }

  // ----- Mortgage payoff (Monarch's debt paydown), only when the sheet gives balance, rate and payment split -----
  const payoff = m.debt.mortgages.map((/** @type {any} */ l) => mortgagePayoff(l, f.debtNotes, now)).filter(Boolean);
  const cardInterest = m.debt.cards.filter((/** @type {any} */ c) => c.kind !== 'Paid off' && c.balance > 0).map((/** @type {any} */ c) => ({
    name: c.name, balance: c.balance, apr: c.apr, monthly: c.apr != null ? (c.balance * c.apr) / 12 : null, ref: c.ref,
  }));

  // ----- How long the cash would last, as a month (from the coverage estimate) -----
  const cov = m.coverage;
  const until = (/** @type {number | null} */ months) => (months == null ? null : ym(addDays(now, Math.floor(months * 30.44))));
  const runway = { normal: until(cov.normal), jobLoss: until(cov.jobLoss), cashDate: cov.cashDate };

  // ----- Optional credit score row (Estimate Inputs or Dashboard Data) -----
  const scoreRow = [...f.estimates, ...f.dashboard].find((r) => /^credit score\b(?!.*date)/i.test(r.label)) || null;
  const scoreDateRow = [...f.estimates, ...f.dashboard].find((r) => /^credit score date/i.test(r.label)) || null;
  const scoreValue = scoreRow ? Number(String(scoreRow.value ?? '').replace(/[^\d]/g, '')) : NaN;
  const creditScore = scoreRow && scoreValue >= 300 && scoreValue <= 850
    ? { value: scoreValue, date: scoreDateRow ? normalizeDate(scoreDateRow.value) : null, source: scoreRow.c || '', ref: scoreRow.ref }
    : null;

  // ----- What the money apps show that this sheet can't, and what would unlock it -----
  const cannotShow = [
    { key: 'live', title: 'Live balances', text: 'Balances are snapshots typed into the sheet. Cortex never connects to a bank, by design, so update the Savings and Debt & Loans tabs to refresh them.' },
    creditScore ? null : { key: 'credit', title: 'Credit score', text: 'Not in the sheet. Add a "Credit score" row (and a "Credit score date" row) on Estimate Inputs to show it here.' },
    { key: 'categories', title: 'Spending by category', text: 'The sheet has no list of purchases, so groceries, dining and shopping can only show the plan and its estimates, not what was spent.' },
    { key: 'goals', title: 'Savings goals', text: 'No goal amounts or dates are recorded, so there is no progress bar to show.' },
  ].filter(Boolean);

  return { accountView, netWorth, spending, planVsPaid, budget, subscriptions, paychecks, payoff, cardInterest, runway, creditScore, cannotShow, insightFlags: flags };
}

/** "Oct 14, 2026", "2026-10-14" or a sheet date serial -> ISO date, else null. */
function normalizeDate(/** @type {unknown} */ v) {
  if (typeof v === 'number' && v > 59) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * DAY); return d.toISOString().slice(0, 10); }
  const s = String(v ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return noteDate(s) || null;
}

/** Money for sentences in flags (the page has its own formatting). */
function fmt(/** @type {number | null | undefined} */ n) {
  return n == null ? 'unknown' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * A mortgage payoff forecast from the sheet: balance, APR, and the principal + interest part of the payment (from
 * the mortgage note "principal $X + interest $Y", or payment minus "escrow $Z"). Without all three it returns null
 * rather than guess. Starts from the note's date when it has one, and checks itself against the note's maturity date.
 * @param {any} l a mortgage from the model
 * @param {import('./types').SheetNote[]} notes Debt & Loans notes
 * @param {Date} now
 */
export function mortgagePayoff(l, notes, now) {
  const text = notes.filter((n) => /mortgage/i.test(n.text)).map((n) => n.text).join(' ');
  const money = (/** @type {RegExp} */ rx) => { const m = rx.exec(text); return m ? amount(m[1]) : null; };
  // Only the split written as "principal $X + interest $Y": a bare "principal $X" elsewhere is the balance.
  const split = /principal \$(\d[\d,]*\.\d{2})\s*\+\s*interest \$(\d[\d,]*\.\d{2})/i.exec(text);
  const escrow = money(/escrow \$(\d[\d,]*\.\d{2})/i);
  const pi = split ? /** @type {number} */ (amount(split[1])) + /** @type {number} */ (amount(split[2])) : escrow != null && l.monthly != null ? l.monthly - escrow : null;
  const apr = l.apr ?? (() => { const m = /(\d+(?:\.\d+)?)%\s*fixed/i.exec(text); return m ? Number(m[1]) / 100 : null; })();
  const mat = /maturity\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(text);
  const maturity = mat && MON3.indexOf(mat[1].toLowerCase()) >= 0 ? `${mat[3]}-${pad(MON3.indexOf(mat[1].toLowerCase()) + 1)}` : null;
  if (l.balance == null || apr == null || pi == null || pi <= 0) {
    return { name: l.name, ok: false, why: l.balance == null ? 'No balance' : apr == null ? 'No APR' : 'The payment isn\'t split into principal and interest in the sheet', ref: l.ref };
  }
  const start = l.date ? fromIso(l.date) : now;
  const run = (/** @type {number} */ payment) => {
    const r = apr / 12;
    let b = /** @type {number} */ (l.balance);
    let months = 0, interest = 0;
    const yearly = [{ month: ym(start), balance: b }];
    while (b > 0.005 && months < 720) {
      const i = b * r;
      if (payment <= i) return null;
      interest += i;
      b = Math.max(0, b + i - payment);
      months++;
      if (months % 12 === 0 || b <= 0.005) yearly.push({ month: ym(addMonths(start, months)), balance: b });
    }
    return months >= 720 ? null : { months, interest, payoff: ym(addMonths(start, months)), yearly };
  };
  const base = run(pi);
  if (!base) return { name: l.name, ok: false, why: 'The payment doesn\'t cover the interest', ref: l.ref };
  const extra = [100, 250].map((x) => {
    const e = run(pi + x);
    return e ? { extra: x, payoff: e.payoff, monthsSooner: base.months - e.months, interestSaved: base.interest - e.interest } : null;
  }).filter(Boolean);
  const monthsBetween = (/** @type {string} */ a, /** @type {string} */ b) => { const [ya, ma] = a.split('-').map(Number); const [yb, mb] = b.split('-').map(Number); return (yb - ya) * 12 + (mb - ma); };
  return {
    name: l.name, ok: true, balance: l.balance, from: ym(start), fromNote: !!l.date, apr, principalAndInterest: pi, escrow,
    months: base.months, payoff: base.payoff, interest: base.interest, yearly: base.yearly, extra,
    maturity, matchesMaturity: maturity ? Math.abs(monthsBetween(maturity, base.payoff)) <= 2 : null, ref: l.ref,
  };
}
