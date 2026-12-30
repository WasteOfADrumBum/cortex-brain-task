# Product principles: Cortex

What Cortex is for and how to decide when goals compete. Agents read this before changing behavior, scope or copy. Owner: Joshua Small.

## Purpose

- A personal command center for one person (Joshua) over his Second Brain in Google Drive, his Todoist tasks, his Google Calendars, the J&M P&L budget sheet, news feeds and the health of his One Small projects.
- Live at https://cortex.onesmall.company. Home summarizes the other tabs (Planner, Finances, News, Vault, Ops), plus the Briefing page and Settings.
- `/demo` is the portfolio version: the same pages with made-up sample data, for showing the work to others without exposing anything real.

## Principles

Ranked: when two conflict, the higher one wins. Most come from the design rules in `docs/cortex-v2-spec.md`.

1. **Private data stays private.** Finance numbers are read in the browser and never reach the Cortex server. Signed out, real pages show only a sign-in screen. The demo never calls a real service. Wins over convenience and over features.
2. **Human approval for every write.** Cortex changes Todoist or Calendar only when Joshua presses Approve on a proposal, and never deletes anything. Wins over automation.
3. **Rules decide, AI explains.** Top 3 priorities come from deterministic rules (`config/priorities.json`). The Claude briefing routine writes explanations and proposals; it never acts on its own.
4. **Keep what works.** The Planner, Google sign-in, Drive link and the Todoist and Calendar routes stay as they are unless there is a clear reason.
5. **Zero maintenance, no database, no paid services.** Static pages plus Vercel functions; Google Drive is the only store (Markdown and JSON). Live APIs are read on request, not stored.
6. **Every panel leads to an action.** A panel that can't answer "what do I do with this?" goes. Each Home panel ends with a link to its detail.
7. **Plain language.** No unexplained metrics; every number has a label a non-developer understands. Finance figures say whether they are recorded, an estimate, confirmed or unknown.

## Scope

- In scope: reading Drive notes and briefings; Todoist and Calendar views; the five approved write actions (add, reschedule or complete a Todoist task; add or move a Calendar event); reading the budget sheet; RSS headlines; project health from GitHub and npm; a settings page that shows names and states only; the `/demo` version.
- Out of scope:
  - Deleting tasks, events or files (too risky for a one-click approval).
  - Gmail access in Cortex (Gmail stays inside the Claude routine).
  - Changing recurring Todoist tasks or all-day events (left for Joshua to do by hand).
  - A database, user accounts for other people, or any paid API.
  - Finance JSON import (removed in #58; Finances reads the sheet directly).

## Quality bar

- `npm test`, `npm run check:settings` and `npm run check:a11y` pass, and the "CI gate" job in `.github/workflows/ci.yml` is green.
- Each data source fails on its own: a broken feed shows a message in its own panel, never a blank page.
- New write controls carry `data-write="<what it does>"` so the demo blocks them.
- WCAG 2.2 AA on every screen, including keyboard and screen reader use (see `docs/DESIGN.md`).
- Docs (README, CHANGELOG, `.env.example`) change in the same PR as the behavior.

## Decisions already made

- Ship the live Cortex as 1.0 and move spec phases 3 to 6 into the roadmap (Joshua, 2026-11-11). Version 2.0 is what is live now.
- Google Drive is the data store; no database (spec design rule 2).
- Finances reads the J&M P&L sheet straight from Drive in the browser; the ChatGPT JSON import and its routes are gone (closed 2026-12-19, #58).
- Server sign-in uses Google ID tokens and a signed session cookie, replacing the shared dashboard key (`DASH_KEY` stays only as a move-over switch).
- Ops health comes from the production deployments Vercel reports to GitHub, so no Vercel token is needed.
- The approvals allowlist is five actions, nothing is deleted, and every decision is written to an audit log in Drive.

## Open questions

- One-line meanings of digest, profile and retired notes for the Vault legend (ROADMAP).
- News sources for the Enterprise AI and Small Business & SaaS categories (ROADMAP).
- Briefing time and days; weekdays at 6:30 AM is assumed in `docs/briefing-routine.md`.
- How Muse's check shows up; assumed to be a "Muse check ran" Todoist task.
- Whether to make the repository private or clean old personal config out of git history (recorded in `.engineering/HANDOFF.md`).
