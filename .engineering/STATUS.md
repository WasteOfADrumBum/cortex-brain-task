<!-- generated from .engineering/state.json (revision 10); edit state.json through a checkpoint, not this file -->

# cortex: development status

All values are **agent-reported**, not independently verified. Check GitHub before relying on them.

- Milestone: Cortex 2.0 sign-off and security hardening
- Active task: security-audit-2026-12: Security audit fixes: dead finance routes, secret scan, script CSP, private file ids, server-side sign-in
- Branch: unknown
- Recorded commit: `8b58e2c` on `main`
- Last checkpoint: 2026-12-19T19:37:17Z by Claude Code

## Next action

Joshua Small sets the Vercel variables listed in #62 and #63, then reviews and merges #58, #59, #60, #62, then #63 (only after the CORTEX_* file id variables exist), then this PR. After that, sign in again on each device and remove DASH_KEY and ALLOW_DASH_KEY.

## Completed

- PR #50 (Finances read the P&L sheet honestly) merged 2026-11-19; PRs #51 to #57 merged since (AI standards, security headers and Dependabot, dependency bumps, concurrent approval decisions).
- Opened PRs: #58 removes /api/finance and /api/ingest/finance; #59 adds a pinned gitleaks scan to CI; #60 sets script-src 'self'; #62 server-side Google sign-in with a session cookie; #63 moves Drive file ids out of config.js (built on #62); plus this housekeeping PR (SECURITY.md, checkpoint, ROADMAP).

## In progress

- PRs #58, #59, #60, #62, #63 and this housekeeping PR wait for Joshua Small's review and merge.
- Cortex 2.0 release attestation (the Hub's 19 gates) waits for Joshua Small.

## Tests (agent-reported)

- `npm test (CI job 'Type check and tests')`: pass at `8b58e2c`, 2026-12-18T21:57:44Z
- `npm run check:a11y (CI job 'Accessibility (axe)')`: pass at `8b58e2c`, 2026-12-18T21:58:22Z

## Unverified changes

- The open security PRs are checked by CI only; server-side sign-in (#62) and private file ids (#63) also need a signed-in check on the live site after the owner sets their variables.
- Cortex 2.0 is live but not yet attested by the owner.
