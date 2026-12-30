# Changelog

All notable changes to Cortex. Versions follow [Semantic Versioning](https://semver.org/); Cortex is a web app, so a major version means new tabs or a new kind of access, not a breaking API.

## [Unreleased]

### Added

- **Finances: money-app views, from the sheet only.** Borrowed from how Monarch Money and Rocket Money lay out money, and checked against what the J&M P&L actually records: an **Accounts** list grouped by type (cash, retirement, property, kids' savings, cards, loans) with owner, balance and how old each balance is, marked **Old** past 30 days; a **Net worth** panel with the latest record, its change, a chart and what it's made of; **Cash on hand** and **Net worth** cards; a strip saying how old the sheet's balances are; **Bills by paycheck** (each predicted payday against the bills due before the next one); **tracked bills this month against last**, like for like; **plan against paid** for each tracked bill, flagged when a bill runs over plan; a **fixed / flexible / non-monthly budget**; **Subscriptions** with totals, possible duplicates, yearly renewals coming up and ones set to end; a **mortgage payoff** forecast checked against the lender's maturity date, with +$100 and +$250 a month, and card interest if balances are carried; the emergency runway as a month; and a list of what money apps show that the sheet can't yet. Every chart has the same numbers in text or a table. No bank connection, no new setting.

- **Finances: Upcoming bills.** The next due date of every bill, debt payment and card for the next 60 days, soonest first, with anything due in 3 days or less marked with a badge and the words "Due in N days" (not colour alone). Shows the household total, what's on a parent's card, and a folded list of bills with no usable due date in the sheet, so none are given a made-up date.
- **Finances: What if I buy it?** Enter a purchase, one time or every month, and see how it moves the cash counted for emergencies, both emergency runways, the savings rate and the monthly plan, with warnings when a runway drops below 3 or 6 months or the plan goes over take-home pay. It only works out numbers in the browser; nothing is saved and the sheet isn't changed. CI's axe run now also checks the form's error and result states.
- **Settings page** (`/settings`, linked from the Connections panel on Ops): every setting Cortex reads, by a readable label, shown as set privately in Vercel, from the repo's public `config.js`, missing, not usable, or optional and not set, with an icon and words for each. Names and states only, from the new `GET /api/settings`. CI checks that every variable the server reads is declared and documented, and warns for values still in `config.js`; a new **Settings (live)** workflow checks the live site after each production deploy once `SETTINGS_CHECK_TOKEN` is set.
- **SECURITY.md**: how to report a vulnerability privately (a GitHub security advisory), what is supported (production) and what to expect.
- **Ops trends**: live deploys per week (12 weeks, with a table view), build success from each project's newest 15 deploys, pull requests merged per project, and whether each live site answers right now and how fast. Every bar has its number written beside it.
- **Ops card previews**: a screenshot of each live site at the top of its card (`/api/preview`, Microlink's free tier, cached a day on Vercel's CDN), with the project logo in the corner; a logo full size when there is no site. Drop `<project>.png` into `assets/projects/` to replace a placeholder. Each card now has **Open site**, **GitHub repo** and **Pull requests** buttons.
- **News summaries and pictures**: each headline has a summary of one paragraph or less and a small square picture on the left, from the feed or, when the feed has none, the article page's own preview tags; a tile with the source's initials stands in when there is no picture.
- **Secret scan in CI**: a gitleaks job scans the whole git history on every pull request and push to main, with the binary pinned by version and checked against its sha256. The CI gate now waits for it.

- **Connections panel** on the Ops tab: which server connections are set up (Todoist and Calendar, GitHub, Google, finance automation), what each one unlocks, and the Vercel variable names still missing. `/api/setup` reports names and true/false only, never values.

### Changed

- **Scripts locked to Cortex's own files**: the Content-Security-Policy now sends `script-src 'self'` on every page, so the browser runs only Cortex's own script files (no inline code, no other site's scripts). Google sign-in still works because it is a full-page redirect, not a Google script. CI's axe run loads every `/demo` tab under the same policy and fails on anything it blocks.

- **Finances rebuilt to read the sheet honestly** ([docs/finances.md](docs/finances.md)): an overview of take-home, commitments, **unallocated in recorded plan** (renamed from "left over", with what's missing listed) and emergency coverage; a Needs attention panel that links each gap or conflict to its tab and row; paydays (predicted from the dated paystub) and due dates for the next 31 days, with undated items listed; the monthly plan as recorded and with the sheet's own estimates, against 50/30/20 as a reference; savings in separate buckets (bills reserve, emergency, other, children's, retirement) with runway only when it can be worked out; debt with balance types and missing fields; trends from dated records with gaps left empty. Every figure says whether it is recorded, an estimate, confirmed or unknown. Parent-paid bills, the spending allowance, card repayments and payroll 401(k) are no longer double counted or mixed in. Easier to read: plainer font, bigger text, details folded away. Home's Money panel uses the same rules and no longer shows a green tick for an incomplete plan.

- **Your Drive file ids left the public code.** `config.js` (which anyone can load at `/config.js`) no longer holds the budget sheet's id, its map of named tabs, the Second Brain folder's id or the two personal docs in the quick links. The ids are now Vercel settings (`CORTEX_FINANCE_SHEET_ID`, `CORTEX_BRAIN_FOLDER_ID`, `CORTEX_RULES_DOC_ID`, `CORTEX_ABOUT_DOC_ID`) that the new `/api/files` gives only to a signed-in browser; a missing one shows as "not set up yet" where it is needed. Finances links to a tab with the Sheets API's tab ids, and opens the sheet itself when that API is off. `/demo` is unchanged.

- **Finances reads the J&M P&L Google Sheet directly** (`financeSheetId` in `config.js`), in the browser with the existing read-only Google sign-in: each month (take-home, out, left over), bills and debt payments due in the next 14 days, the 50/30/20 split against its targets, bills by section, debt, and savings against the safety net. The paste-the-JSON dialog is gone; numbers never reach the Cortex server. Home's Money panel and the Ops checklist read the same sheet. `/api/finance` and `/api/ingest/finance` are unchanged but no longer used by the pages.

- **The server checks who you are before any read or change.** Signing in with Google now also sends Google's ID token to the new `/api/session`, which verifies it on the server (Google's signature, issuer, this app's client ID, expiry, and a verified email that is `ALLOWED_EMAIL`) and sets a 12-hour HttpOnly, Secure, SameSite=Strict session cookie. Every `/api` route accepts that cookie. The old dashboard key keeps working until `ALLOWED_EMAIL`, `SESSION_SECRET` and `GOOGLE_SIGNIN_CLIENT_ID` are set, and after that only while `ALLOW_DASH_KEY=1`. Signing out ends the server session too. Built on Node's own crypto; no new dependency.

- **Sign-in goes to Google and back in the same tab** instead of a popup. Google's popup could finish without handing the sign-in back, which left Cortex on the sign-in screen with no message. The Google client now needs the site URL (with a trailing slash) under Authorized redirect URIs. Any sign-in failure now says why on the sign-in screen.
- "Not set up yet" messages in Finances and approvals now name only the Google variables that are actually missing and point to the Connections panel.

### Removed

- **`/api/finance` and `/api/ingest/finance`**, with their Drive save code (`api/_finance-store.js`), the JSON month schema (`src/finance-lib.js`) and the `CORTEX_INGEST_TOKEN` setting. No page has called them since Finances started reading the sheet directly, and they still deployed with Drive write access. Months already saved in Drive under `/Cortex/finance/` are left where they are.

### Fixed

- **Finances: separately kept cash is read again.** A note on the Savings tab that mentions "cash snapshots" was taken for the separate cash section's title, so that section came back empty; the title row is now matched in capitals only.

## [2.0.0] - unreleased

Cortex 2.0 adds the four tabs that were "coming later" in 1.0 (spec phases 3 to 6) and, for the first time, lets Cortex save data and make changes, always on the owner's approval.

### Added

- **Ops project cards** (spec phase 3, [#39](https://github.com/WasteOfADrumBum/cortex-brain-task/pull/39)): a card per project in `config/ops.json` with live deploy state, last deploy, open PRs, failed deploys in 7 days, the last 3 merged PRs and the npm version; shipping totals; merged PRs per week for 12 weeks with a table view; the Home Ops panel.
- **Finances** (spec phase 4, [#40](https://github.com/WasteOfADrumBum/cortex-brain-task/pull/40)): This month and This year views, the paste-in import of the ChatGPT Finances report, the authenticated ingest endpoint (`/api/ingest/finance`) with its schema, account-number guard and rate limit, and the Home Money panel. Months are saved to Drive as `/Cortex/finance/YYYY-MM.json`, keeping the replaced copy as `.prev.json`.
- **News** (spec phase 5, [#41](https://github.com/WasteOfADrumBum/cortex-brain-task/pull/41)): headlines from the free RSS feeds in `config/news-feeds.json`, one section per category with filters, and Home headlines. Enterprise AI and Small Business & SaaS wait for their sources.
- **Assistant** (spec phase 6, [#42](https://github.com/WasteOfADrumBum/cortex-brain-task/pull/42)): the morning briefing from `/Cortex/briefings/` on Home and the new `/briefing` page; Top 3 ranked by the rules in `config/priorities.json`; an approvals inbox that adds, reschedules or completes Todoist tasks and adds or moves Calendar events only when approved, with an allowlist, a stale check, an audit log in `/Cortex/logs/` and a 10-second Undo; the routine prompt in `docs/briefing-routine.md`.
- `/demo/briefing`, and sample data for every new tab.

### Changed

- The `/api` functions compare the dashboard key in constant time ([#38](https://github.com/WasteOfADrumBum/cortex-brain-task/pull/38)).
- CI runs axe on every `/demo` tab at desktop and phone width and fails on page script errors ([#38](https://github.com/WasteOfADrumBum/cortex-brain-task/pull/38), [#39](https://github.com/WasteOfADrumBum/cortex-brain-task/pull/39)); a Checkpoint contract job checks `.engineering/state.json` ([#43](https://github.com/WasteOfADrumBum/cortex-brain-task/pull/43)).
- Home's Top 3 is ranked by rules with a short reason instead of showing the first three critical tasks.

### Access and security

- The browser still asks only for read-only Drive access (`drive.readonly`).
- New, server side and optional until set in Vercel: a Google refresh token with `drive.file` (Cortex sees and changes only files it creates) and `calendar.events` (used only when an approved proposal changes the calendar), and a read-only `GITHUB_TOKEN` for Ops. Without them those features say they are not set up and change nothing.
- Nothing is ever deleted from Todoist, Calendar or Drive.

## [1.0.0] - 2026-11-11

Home, Planner, Vault, the Ops Second Brain checklist and the `/demo` portfolio version. Approved by Joshua Small; see the hub's [Cortex 1.0 closeout](https://github.com/WasteOfADrumBum/one-small-engineering/blob/main/docs/acceptance/cortex-1.0-closeout.md).
