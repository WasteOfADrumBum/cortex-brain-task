# Design principles: Cortex

How Cortex looks, reads and behaves. Agents read this before UI work.

## Principles

1. **One look, one stylesheet.** Plain HTML, CSS and JavaScript with no build step and no UI framework. Rules out adding React, Tailwind or a component kit.
2. **Status in words and icons, never color alone.** Rules out red/green dots without text.
3. **Every panel has a plain heading and a link to its detail.** Rules out decorative panels and unexplained numbers.
4. **Real and demo share the same markup.** `/demo` runs the real pages with sample data, so a layout change shows in both. Rules out demo-only page copies.
5. **Scripts live in their own files.** The Content-Security-Policy in `vercel.json` allows `script-src 'self'` only. Rules out inline `<script>` and `onclick` attributes.

## Visual language

- Source of truth: the custom properties in the `:root` block at the top of `styles.css`. A dark "HUD" theme (`color-scheme: dark`): background `--bg`, translucent `--panel`, cyan lines and accents (`--cyan`, `--line`, `--line-strong`), text `--text` and `--muted`, status colors `--amber`, `--green`, `--red`, `--violet`.
- Type: `--font-display` (Orbitron) for the brand and labels, `--font-ui` (Rajdhani) for body text at 17px, `--font-mono` (JetBrains Mono) for codes and figures. Loaded from Google Fonts with system fallbacks.
- Spacing and shape: `--gap` (16px) and `--radius` (6px). The ticker height is `--ticker-h`.
- Motion: subtle glow (`--glow`) and transitions; all switched off under `prefers-reduced-motion: reduce`.
- Reference mockup and before/after screenshots: `docs/design/home-mockup.dc.html`, `docs/design/home-desktop/`, `docs/screenshots/`.
- `planner.css` adds the Planner's grid styles on top of `styles.css`.

## Components and patterns

Reuse these before building something new:

| Need | Use |
| --- | --- |
| Top bar, tab menu (folds into a menu button under 1100px) | `header.js` |
| Sign-in screen, Drive link, note types, titles and summaries | `brain.js` |
| Panel with heading and detail link | `.panel`, `.panel-title`, `.panel-link`; Home uses the `hd-*` classes |
| Filter chips | `<button class="chip" aria-pressed>` (News, Vault) |
| Ring clock and bar chart, with a table view of the chart | `hud.js` |
| Approval cards, 10-second Undo | `assistant-ui.js` with rules in `src/approvals-lib.js` |
| Demo banner and "Demo only" message for write controls | `src/demo/mode.js`; mark controls with `data-write="<what it does>"` |
| Escaping before `innerHTML` | the local `esc()` helper each page script defines |
| Screen-reader-only text | `.visually-hidden` |

- Navigation: one clean URL per tab (`cleanUrls` in `vercel.json`) so links and the back button work.
- Feedback: loading and error text sits inside the panel that failed; other panels keep working.
- Empty states say what is missing and what to do (for example the Planner names the missing setting instead of showing sample tasks).
- Settings show names and states only ("Set privately", "From the repo", "Missing", "Set, but not usable", "Optional, not set"), each with an icon and words.

## Content voice

- Plain, short, second person ("Link Drive first"). Written for a non-developer.
- Every number has a label and a link to where it comes from.
- Finance figures say whether they are recorded, an estimate, confirmed or unknown. Never present an estimate as a fact.
- Private Todoist topics (`@health`, `@money`) show on Home only as "Health task" or "Money task".
- Avoid jargon, hype and unexplained abbreviations. No em dashes in copy.

## Accessibility bar

- WCAG 2.2 AA minimum on every screen, including screen reader support (spec design rule 8). No part of the repo sets a stricter (AAA) target today.
- In place (README): one `h1` per tab, landmarks and headings for every panel, a skip link, visible focus outlines (`:focus-visible` in `styles.css`), 44px touch targets on buttons, status with words and icons, a table view for the activity chart, reduced motion respected.
- Automated: `npm run check:a11y` (`scripts/axe-check.mjs`) opens every `/demo` tab plus `/privacy` in Chromium at 1280x800 and 390x844, runs axe-core with the WCAG 2.0 to 2.2 A and AA rules, and also fails on page script errors and CSP violations. CI runs it in the "Accessibility (axe)" job.
- Manual (not automated): a keyboard-only pass and a screen reader pass (NVDA or VoiceOver) of any changed flow, plus 320px width and 200% zoom. Automated checks cover only part of WCAG; never claim compliance from them alone.

## Non-goals

- A light theme or a second visual style.
- A UI framework, bundler or build step.
- Inline scripts or any third-party script. Google sign-in is a redirect (`drive.js`), and Home's CSP allows only the Spotify and Google frames.
- Charts without a text or table alternative.
- Showing sample data on real pages when a source is missing (sample data lives only in `/demo`).
