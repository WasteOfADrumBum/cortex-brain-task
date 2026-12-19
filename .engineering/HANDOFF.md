<!-- generated from .engineering/state.json (revision 10) -->

# Handoff: cortex

Read this, then **verify against GitHub** (branch head, open PRs, CI) before continuing. Nothing below is independently verified.

- Checkpoint: revision 10, `cp-2026-12-19-security-audit-fixes`, 2026-12-19T19:37:17Z by Claude Code (claude-opus-5-5)
- Written by: a local edit that the agent then pushed; confirm the branch head matches
- Uncommitted work outside this checkpoint: **none**

## Continue with

Joshua Small sets the Vercel variables from #62 and #63, merges the open PRs in the order in nextAction, and posts the 2.0 attestation.

## Unfinished

- Owner decision: make the repo private or scrub git history (the old file ids and tab names remain in history).
- ROADMAP open questions for Joshua: Vault legend words, News sources for two categories, briefing time, Muse check.

## Blockers

- Merge approval belongs to Joshua Small
- #63 must not merge before CORTEX_FINANCE_SHEET_ID, CORTEX_BRAIN_FOLDER_ID, CORTEX_RULES_DOC_ID and CORTEX_ABOUT_DOC_ID are set in Vercel
- Server sign-in takes effect only after ALLOWED_EMAIL, SESSION_SECRET and GOOGLE_SIGNIN_CLIENT_ID are set in Vercel

## Decisions

- [human] Ship the live Cortex as 1.0; spec phases 3 to 6 move to ROADMAP.md (Joshua Small, project chat 2026-11-11 05:35 UTC: "Ship as 1.0")

## Constraints

_none recorded_

## Unresolved decisions

_none recorded_
