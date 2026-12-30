# Provenance ledger: Cortex

Who made each merged change, and why. Append-only: the agent that makes a pull request adds one line in the same PR, and nobody edits or removes earlier lines. On a merge conflict, keep every line from both sides, in date order. Reviews, approvals and merges are recorded in each PR's Provenance section.

Rules: `.ai/shared/provenance.md` (One Small AI Engineering Standards). Agent ids: `claude-duet`, `claude-code`, `chatgpt-codex`, `chatgpt`, `grok-bulma`, `copilot`, `gemini`, `joshua`.

One line per pull request, oldest first: `- <date, UTC> | <#PR or branch> | <agent>: <role> | <why>`.

- 2026-12-28 | #72 | claude-duet: made | adopt AI provenance (ai-standards 1.3.0): agent instructions, PR template, this ledger and an advisory check
- 2026-12-30 | #63 | claude-duet: made | finish moving private Drive file ids out of the public config.js: merge main, Settings reads the ids from Vercel, variables set
- 2026-12-30 | #73 | claude-duet: made | prevention: Dependabot auto-merge for non-major updates once required checks pass;CodeQL scanning (JavaScript/TypeScript and workflows)
