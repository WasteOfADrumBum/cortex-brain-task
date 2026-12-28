<!-- generated from .engineering/state.json (revision 11); edit state.json through a checkpoint, not this file -->

# cortex: development status

All values are **agent-reported**, not independently verified. Check GitHub before relying on them.

- Milestone: Cortex 2.0 sign-off and Finances additions
- Active task: finances-whatif-upcoming: Finances: what-if purchase simulator and upcoming-bills view
- Branch: `feat/finances-what-if-upcoming`
- Recorded commit: `8b58e2c` on `main`
- Last checkpoint: 2026-12-28T02:11:01.799Z by Claude Code

## Next action

Joshua Small checks the new Upcoming bills and What if panels on the live Finances tab with his own sheet, sets the CORTEX_* file id variables in Vercel before #63 merges, and posts the 2.0 attestation.

## Completed

- PRs #58, #59, #60, #61, #62, #64 to #68 merged between 2026-12-19 and 2026-12-26 (GitHub checked 2026-12-28).
- Finances: Upcoming bills (next due date of each bill, debt and card for 60 days, due within 3 days marked) and What if I buy it? (one-time or monthly purchase against cash, runway, savings rate and the monthly plan; nothing saved). Model in src/finance-model.js (whatIf, cardDue, upcomingBills), tests in test/finance-model.test.js, axe run now covers the form's error and result states.

## In progress

- PR #63 (Drive file ids out of config.js) is open and waits for the CORTEX_* file id variables in Vercel.
- Cortex 2.0 release attestation (the Hub's gates) waits for Joshua Small.

## Tests (agent-reported)

- `npm test (CI job 'Type check and tests')`: pass at `8b58e2c`, 2026-12-18T21:57:44Z
- `npm run check:a11y (CI job 'Accessibility (axe)')`: pass at `8b58e2c`, 2026-12-18T21:58:22Z

## Unverified changes

- The open security PRs are checked by CI only; server-side sign-in (#62) and private file ids (#63) also need a signed-in check on the live site after the owner sets their variables.
- Cortex 2.0 is live but not yet attested by the owner.
