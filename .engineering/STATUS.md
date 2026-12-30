<!-- generated from .engineering/state.json (revision 16); edit state.json through a checkpoint, not this file -->

# cortex: development status

All values are **agent-reported**, not independently verified. Check GitHub before relying on them.

- Milestone: Cortex 2.0 live; owner sign-off pending
- Active task: none recorded
- Branch: `claude/prevention`
- Recorded commit: `1c99106` on `claude/prevention`
- Last checkpoint: 2026-12-30T18:13:58Z by Claude Code (Claude Duet)

## Next action

Joshua Small signs in on the live Finances page and checks Accounts, Net worth, Bills by paycheck, Budget and Subscriptions against his sheet, and that the Second Brain and the Rules index and About me quick links still load (file ids now come from Vercel); posts the 2.0 attestation (Hub PR #297).

## Completed

- PR #71 (2026-12-28): Finances accounts, net worth, budget, subscriptions, bills by paycheck and mortgage payoff views from the sheet
- PR #69 (2026-12-28): Finances upcoming bills and a what-if purchase check, merged
- PRs #58 to #62 and #64 to #68 merged between 2026-12-19 and 2026-12-26 (server-side sign-in, gitleaks, CSP, settings page, docs)
- PR #72 (2026-12-28): AI provenance adopted: agents sign commits (AI-Agent trailers), fill the PR Provenance section and append .engineering/PROVENANCE.md; advisory Provenance check added
- PR #63 (2026-12-30): Drive file ids moved out of the public config.js to Vercel (CORTEX_FINANCE_SHEET_ID, CORTEX_BRAIN_FOLDER_ID, CORTEX_RULES_DOC_ID, CORTEX_ABOUT_DOC_ID set in production and preview by Claude Duet on Joshua Small's go-ahead); Settings now reads them from Vercel
- PR #73 (2026-12-30): Dependabot auto-merge for non-major updates once required checks pass;CodeQL scanning (JavaScript/TypeScript and workflows) (One Small Engineering docs/pr-watch.md)

## In progress

_none recorded_

## Tests (agent-reported)

- `npm test`: pass, 2026-12-30T17:54:24Z

## Unverified changes

- PR #71: the new Finances views ran on /demo sample data and parts of the real sheet; nobody has looked at them signed in with the real sheet yet. Axe runs in CI only (no local browser).
- The open security PRs are checked by CI only; server-side sign-in (#62) and private file ids (#63) also need a signed-in check on the live site after the owner sets their variables.
- Cortex 2.0 is live but not yet attested by the owner.
