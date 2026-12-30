---
name: verify
description: Verifies a change to Cortex (tests, settings check, axe scan of every /demo tab, manual keyboard and screen reader pass, Vercel preview and production) and should be used after any code, content or config change and before opening or merging a pull request.
---

# Verify a change to Cortex

Run the steps that apply to the change. Report each as passed, failed or not run (with the reason), quoting the command and its summary line. Never skip or weaken a check to get green. These are the same checks as `.github/workflows/ci.yml`, whose "CI gate" job is the required status.

1. **Install:** `npm ci` (Node 22, see `engines` in `package.json`).
2. **Static checks:**
   - Type check runs inside `npm test` (`tsc -p tsconfig.json`; JS is checked through JSDoc and `src/types.d.ts`).
   - `npm run check:settings`: fails when the server reads an env var that `src/settings-lib.js` doesn't declare or `.env.example` doesn't document; warns for values still in `config.js`.
   - No lint or format script exists; match the surrounding style.
3. **Tests:** `npm test` (type check, then `node --test test/*.test.js`). Add or update a test in `test/` for changed behavior. For a dependency change also run `npm audit --omit=dev --audit-level=high`.
4. **UI and accessibility:**
   - `npx playwright install --with-deps chromium` once, then `npm run check:a11y` (`scripts/axe-check.mjs`: every `/demo` tab plus `/privacy`, at 1280x800 and 390x844, axe WCAG 2.0 to 2.2 A and AA, and fails on page errors or CSP violations).
   - Manual: keyboard-only pass of the changed flow (Tab order, visible focus, skip link, menu under 1100px) and a screen reader pass (NVDA or VoiceOver), plus 320px width and 200% zoom. List each as not run if you could not do it.
   - New write controls need `data-write="..."` so `/demo` blocks them.
5. **Build:** none. Cortex is static files plus Vercel functions with no build step; `npm test` is the gate.
6. **Live deployment:**
   - Deploys to Vercel project `cortex-brain` from `main` through the Vercel Git integration.
   - Each PR gets a Vercel preview deployment, linked from the PR's checks or Vercel comment. Real pages need sign-in, so check the changed tab under `/demo/...` on the preview. `npm run check:routes -- <preview URL>` checks that every real and demo route answers 200 and demo routes send `noindex` (a protected preview may answer 401; report that, don't bypass it).
   - After merge, open https://cortex.onesmall.company and the changed tab, and run `npm run check:routes -- https://cortex.onesmall.company`.
   - Watch the "Settings (live)" workflow (`.github/workflows/settings-live.yml`), which runs after each successful production deploy. Also see "ModsPack release check" (`modspack.yml`, advisory) and "Checkpoint contract" (`checkpoint.yml`).

## Report format

```
1. Install: passed. `npm ci`: "added N packages"
2. Static checks: passed. `npm run check:settings`: "<summary line>"
3. Tests: failed. `npm test`: "# fail 1" (test/xyz.test.js: reason)
4. UI and accessibility: axe passed (`npm run check:a11y`: "<summary line>"); keyboard pass not run (no browser); screen reader pass not run (no screen reader)
5. Build: not applicable (no build step)
6. Live deployment: preview checked at /demo/<tab>; production not run (not merged yet)
```
