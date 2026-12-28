<!-- generated from .engineering/state.json (revision 13) -->

# Handoff: cortex

Read this, then **verify against GitHub** (branch head, open PRs, CI) before continuing. Nothing below is independently verified.

- Checkpoint: revision 13, `finances-money-app-views-2026-12-28`, 2026-12-28T17:36:07.394Z by Claude Code (claude-opus-5-5)
- Written by: a local edit that the agent then pushed; confirm the branch head matches
- Uncommitted work outside this checkpoint: **none**

## Continue with

Trust GitHub over this file. Context docs: docs/PRODUCT.md, docs/DESIGN.md, docs/SECURITY.md (threat model), .claude/skills/verify/SKILL.md. Protect main ruleset is active (checked 2026-12-28).

## Unfinished

- Owner: check the new Finances views signed in against the J&M P&L (PR #71)
- Owner: set CORTEX_FINANCE_SHEET_ID, CORTEX_BRAIN_FOLDER_ID, CORTEX_RULES_DOC_ID and CORTEX_ABOUT_DOC_ID in Vercel, then #63 merges
- Owner: ALLOWED_EMAIL, SESSION_SECRET and GOOGLE_SIGNIN_CLIENT_ID in Vercel for server sign-in
- Owner: Cortex 2.0 sign-off on Hub PR #297
- Owner: make the repo private or scrub git history (old file ids remain in history)
- Owner answers in ROADMAP: Vault legend words, News sources for two categories, briefing time, Muse check

## Blockers

- #63 must not merge before the CORTEX_* variables are set in Vercel

## Decisions

- [human] Ship the live Cortex as 1.0; spec phases 3 to 6 move to ROADMAP.md (Joshua Small, project chat 2026-11-11 05:35 UTC: "Ship as 1.0")

## Constraints

_none recorded_

## Unresolved decisions

_none recorded_
