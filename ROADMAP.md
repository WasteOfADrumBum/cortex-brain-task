# Cortex roadmap

Cortex 2.0 is what is live today: Home, Planner, Finances, News, Vault, Ops, the Briefing page and the `/demo` portfolio version (see [CHANGELOG.md](CHANGELOG.md)). Everything below is planned, not promised. The detailed plan, with acceptance criteria for each item, is in [docs/cortex-v2-spec.md](docs/cortex-v2-spec.md) under "Build phases".

Done in 1.0: spec phases 1 (tabs, routes and cleanup) and 2 (demo mode), plus the Vault list, reader and search from phase 5.

Done in 2.0: spec phases 3 (Ops project cards), 4 (Finances), the News part of 5, and 6 (Assistant), see below.

## Next

1. Done 2026-11-12: **Ops project cards** (spec phase 3): `config/ops.json`, `/api/ops`, a card per project with health, last deploy and the last 3 PRs, a totals strip, a 12-week shipping chart and the Home Ops panel. Health comes from the production deployments Vercel reports to GitHub, so no Vercel token is needed. Live data needs `GITHUB_TOKEN` in Vercel (read-only).
2. Done 2026-11-12: **Finances** (spec phase 4): the This month and Year views, paste-in import of the ChatGPT Finances JSON saved to Drive, the authenticated ingest endpoint with its schema, account-number guard and rate limit, and the Home Money panel. Saving needs the Drive variables in Vercel (README); the endpoint is ready for the email automation once the open question below is answered.
3. Done 2026-11-12: **News** (spec phase 5): an RSS route, the News tab by category and the Home Headlines panel. Enterprise AI and Small Business & SaaS are left out until their sources are chosen (open question below). The Vault type legend also waits on its wording.
4. Done 2026-11-12: **Assistant** (spec phase 6): the briefing reader (Home panel and the `/briefing` page), rule-based Top 3 (`config/priorities.json`), the approvals inbox for Todoist and Calendar with an allowlist, stale check, audit log and a 10-second Undo, and the routine prompt in `docs/briefing-routine.md`. Live use needs the routine set up and the Google variables (with `calendar.events`) in Vercel.

## Open questions for Joshua (needed before the matching item)

- One-line meanings of digest, profile and retired notes for the Vault legend. (Vault)
- News sources for Enterprise AI and Small Business & SaaS. (News)
- Briefing time and days; weekdays at 6:30 AM is the assumption and what `docs/briefing-routine.md` uses. (Assistant)
- How Muse's check shows up. Recorded in Joshua's notes as a "Muse check ran" Todoist task, which the Ops checklist already reads; confirm and close.

## Hardening worth doing

- Done 2026-11-11: the `/api` functions compare the dashboard key in constant time (`api/_key.js`).
- Done 2026-11-11: CI runs axe on every `/demo` tab at desktop and phone width (`npm run check:a11y`).

## Closed questions

- Closed 2026-12-19: whether the ChatGPT Finances task could email its results for a Claude routine to pick up. Not needed: Finances reads the J&M P&L sheet directly, and the JSON import routes are no longer used (removed in #58).
