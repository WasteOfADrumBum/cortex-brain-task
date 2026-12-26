# Threat model: Cortex

What Cortex protects, from whom, and how. Agents use it to calibrate security work: keep every control listed here, and do not add friction for threats marked accepted or out of scope. Vulnerability reporting: see the root [`SECURITY.md`](../SECURITY.md). This repository is public, so this file holds no secrets, values or details of unfixed weaknesses.

## System summary

- Static pages (HTML, CSS, JS, no build step) and small Node 22 functions in `api/`, hosted on Vercel (project `cortex-brain`), live at https://cortex.onesmall.company. No database.
- The browser signs in with Google (redirect flow in `drive.js`) and gets a read-only Drive token (`drive.readonly`) to read notes, briefings and the J&M P&L budget sheet. Finance numbers are worked out in the browser and never reach the server.
- The server holds tokens for Todoist, Google (refresh token with `drive.file` and `calendar.events` only), GitHub (read-only) and private iCal feed URLs. It writes only Cortex's own Drive files (`/Cortex/approvals/state.json`, `/Cortex/logs/audit-YYYY-MM.jsonl`) and changes Todoist or Calendar only on an approved proposal.
- Third parties: Google (Drive, Calendar, identity), Todoist, GitHub API, npm registry, Open-Meteo (weather), public RSS feeds, Microlink (Ops screenshots), Spotify embed.
- A Claude routine (outside this repo) reads Gmail and writes the daily briefing Markdown with proposals into Drive (`docs/briefing-routine.md`).

## Assets

| Asset | Why it matters |
| --- | --- |
| Household finance data in the budget sheet | Income, debts and savings of a family; must never reach the server, logs or the public repo |
| Todoist tasks and Google Calendar events | Personal schedule; writes can disrupt real plans |
| Server tokens (Todoist, Google refresh token, GitHub, iCal URLs) | Each grants ongoing access to a personal account |
| Session cookie and `SESSION_SECRET` | Whoever forges a session can approve writes |
| Drive notes and briefings (Second Brain) | Personal notes, health and money topics |
| Owner identity details (Drive file ids, quick links) | Help target the owner's accounts |

## Actors

- Anonymous visitor: can load static pages, `/demo`, `/privacy`, `GET /api/session` and `GET /api/preview`.
- Signed-in owner: the only intended user (`ALLOWED_EMAIL`).
- Someone holding a leaked token or the dashboard key.
- Malicious content: a crafted email that the briefing routine summarizes, a hostile RSS feed, or a Drive note with markup.
- Compromised dependency or GitHub Action.

## Entry points and trust boundaries

- `api/*.js` routes over HTTPS; every route except `session`, `preview` and the check-token path of `settings` calls `authorize()` first.
- `POST /api/session`: a Google ID token from the browser.
- `POST /api/approvals`: a proposal object from the briefing the page read (untrusted, re-checked on the server).
- Briefing Markdown and notes read from Drive in the browser (untrusted text, partly AI-written from email).
- RSS and Atom feeds fetched by `api/news.js` (untrusted XML).
- Responses from Todoist, Google, GitHub, npm and Microlink.
- GitHub Actions on pull requests (untrusted code from Dependabot or forks).

## Threats and controls

| Threat | Control | Enforced in | Status |
| --- | --- | --- | --- |
| Someone else calls the `/api` routes | Signed session cookie for `ALLOWED_EMAIL` only, or `DASH_KEY` until sign-in is set up or while `ALLOW_DASH_KEY=1`; constant-time key compare | `api/_session.js`, `api/_key.js` | in place in code; live use depends on the sign-in variables in Vercel (unverified) |
| Forged or replayed Google ID token | Signature against Google's keys, issuer, audience, expiry, verified email on the allowlist | `api/_session.js` (`verifyGoogleIdToken`), `test/session.test.js` | in place |
| Session theft or cross-site request | `__Host-` cookie, HttpOnly, Secure, SameSite=Strict, 12-hour expiry; JSON-only sign-in POST | `api/_session.js`, `api/session.js` | in place |
| Guessing sign-in or check tokens | 30 tries an hour on sign-in and on the settings check token; long random secrets | `api/_rate.js`, `api/session.js`, `api/settings.js` | partial (per-instance limit) |
| Prompt injection through the briefing (email text steers proposals) | Five-action allowlist, no deletes, re-check on the server, stale check against live data, human Approve, audit log, recurring tasks and all-day events refused | `src/approvals-lib.js`, `api/_approvals-run.js`, `api/approvals.js` | in place |
| XSS from feeds, notes, briefings or sheet text | `esc()` before every `innerHTML`, https-only links from feeds, CSP `script-src 'self'`, no inline scripts | page scripts, `src/news-lib.js`, `vercel.json`, `test/csp.test.js` | in place |
| Clickjacking | `frame-ancestors 'none'`, `X-Frame-Options: DENY` | `vercel.json` | in place |
| Finance data leaving the browser | Sheet read in the browser with `drive.readonly`; no server route for finance data | `finance-source.js`, `src/finance-sheet.js` | in place |
| Settings page leaking secret values | Names and set/unset/invalid only; check token opens that route only | `api/settings.js`, `api/setup.js`, `src/settings-lib.js` | in place |
| Server-side request forgery via screenshots | Only `https` URLs listed in `config/ops.json` | `api/preview.js` | in place |
| Over-broad Google access | Server token limited to `drive.file` and `calendar.events`; browser token `drive.readonly` | `api/_drive.js`, `drive.js`, README | in place |
| Personal identifiers in the public repo | Drive file ids move to `CORTEX_*` Vercel variables; `check:settings` warns for values still in `config.js` | `config.js`, `scripts/check-settings.mjs` | partial (move pending) |
| Real data shown in the demo | Demo replaces profile and data, never calls real services, sends `noindex` | `src/demo/`, `vercel.json`, `test/demo.test.js` | in place |
| Error messages leaking internals | Error answers never echo posted values; sign-in refusal reasons logged, not returned | `api/_http.js`, `api/session.js` | in place |
| Secrets committed to git | gitleaks scan of full history on every change; `.env*` ignored | `.github/workflows/ci.yml`, `.gitignore` | in place |
| Compromised action or package | Actions pinned to commit SHAs, `permissions` read-only, `persist-credentials: false`, Dependabot weekly, `package-lock.json` with `npm ci`, `npm audit --omit=dev --audit-level=high` | `.github/workflows/*.yml`, `.github/dependabot.yml` | in place |
| Undeclared server settings | CI fails when the server reads a variable not declared and documented | `scripts/check-settings.mjs`, `ci.yml` | in place |

## Secrets and configuration

- Vercel environment variables (Production): `TODOIST_TOKEN`, `GCAL_ICS_URLS`, `DASH_KEY`, `ALLOWED_EMAIL`, `SESSION_SECRET`, `GOOGLE_SIGNIN_CLIENT_ID`, `ALLOW_DASH_KEY`, `GITHUB_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `SETTINGS_CHECK_TOKEN`, `CORTEX_FINANCE_SHEET_ID`, `CORTEX_BRAIN_FOLDER_ID`, `CORTEX_RULES_DOC_ID`, `CORTEX_ABOUT_DOC_ID`. All are documented in `.env.example`.
- GitHub Actions repository secret: `SETTINGS_CHECK_TOKEN` (same value as the Vercel variable), used by `.github/workflows/settings-live.yml`.
- Public by design in `config.js`: the Google OAuth client ID and other browser settings.
- Browser storage: the Drive access token (short-lived) and, during the move, the dashboard key are kept in `localStorage`.

## Accepted risks

- Rate limits are per Vercel instance, not global: a brake on scripts, not a guarantee. Reason: no database or paid store. Review 2027-06.
- `GET /api/preview` needs no sign-in. Reason: it only screenshots public sites from `config/ops.json`; abuse costs at most the Microlink free quota. Review 2027-06.
- Browser tokens in `localStorage` would be exposed by an XSS. Reason: the strict CSP and escaping make that unlikely, and the Drive token is read-only and short-lived. Review 2027-06.
- Google's iCal feeds can lag the live calendar. Reason: accuracy issue, not security.

## Out of scope

- Compromise of the owner's Google, Todoist or GitHub account, or of his devices.
- Compromise of Vercel, Google, Todoist or GitHub themselves.
- Denial of service against the live site (personal tool, no SLA).
- Security of the Claude briefing routine and the Gmail it reads (lives outside this repo; Cortex treats its output as untrusted).

## Guidance for agents

- Free to change without extra review: page layout and copy, demo sample data, news feeds, priority weights, tests, docs.
- Never weaken: `authorize()` on every private route, the Google token checks, cookie flags, the approvals allowlist and stale check, "no deletes", the CSP and `esc()` escaping, finance staying in the browser, names-only settings, OAuth scopes, pinned actions and read-only workflow permissions, the gitleaks scan.
- Never add secret values, Drive file ids or personal data to the repo, logs, PRs or issues.

## Review log

- 2026-12-26: first version, written from the code at 346cdb5.
