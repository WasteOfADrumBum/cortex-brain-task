<!-- generated from .engineering/state.json (revision 13); edit state.json through a checkpoint, not this file -->

# cortex: development status

All values are **agent-reported**, not independently verified. Check GitHub before relying on them.

- Milestone: Cortex 2.0 live; owner sign-off pending
- Active task: none recorded
- Branch: `main` · PR #63
- Recorded commit: `6510c52` on `main`
- Last checkpoint: 2026-12-28T17:36:37Z by Claude Code (Claude Duet)

## Next action

Joshua Small checks the Upcoming bills and What if panels with his own sheet, sets the CORTEX_* file id variables in Vercel so #63 can merge, and posts the 2.0 attestation (Hub PR #297).

## Completed

- PR #69 (2026-12-28): Finances upcoming bills and a what-if purchase check, merged
- PRs #58 to #62 and #64 to #68 merged between 2026-12-19 and 2026-12-26 (server-side sign-in, gitleaks, CSP, settings page, docs)
- PR #72 (2026-12-28): AI provenance adopted: agents sign commits (AI-Agent trailers), fill the PR Provenance section and append .engineering/PROVENANCE.md; advisory Provenance check added

## In progress

- PR #63 (Drive file ids out of config.js) open; must not merge before the CORTEX_* variables are set in Vercel

## Tests (agent-reported)

- `npm test (CI job 'Type check and tests')`: pass at `8b58e2c`, 2026-12-18T21:57:44Z
- `npm run check:a11y (CI job 'Accessibility (axe)')`: pass at `8b58e2c`, 2026-12-18T21:58:22Z

## Unverified changes

- The open security PRs are checked by CI only; server-side sign-in (#62) and private file ids (#63) also need a signed-in check on the live site after the owner sets their variables.
- Cortex 2.0 is live but not yet attested by the owner.
