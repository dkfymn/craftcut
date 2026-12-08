# CraftCut Unslop UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild CraftCut's entire desktop UI from an AI-looking glowing dark-cyan template into a quiet, exact, hardware-inspired colorist edit bay using the `unslop` 9-pass methodology while preserving 100% of existing video-editing, preview-proxy, Wayland, and FFmpeg export functionality.

**Architecture:** Replace the blue-tinted, glow-heavy design tokens in `src/renderer/src/index.css` with a strictly neutral Graphite dark ramp (`#0f0f10` -> `#141415` -> `#19191b` -> `#232325`), off-white primary actions (`#ededed` on `#0f0f10`), and a single warm signal-amber cue accent (`#e59a3a`) reserved for the playhead needle, active clip selection, and In/Out range markers. Refactor shared UI primitives (`ui.tsx`) first, then apply the 4px spacing grid, sentence-case typography, unified `16px` (`strokeWidth={1.5}`) Lucide iconography, calm copy, and quiet chrome systematically across `TopBar`, `App`, `Player`, `AssetBrowser`, `Inspector`, `Timeline`, and modals (`ExportDialog`, `SettingsDialog`, `ShortcutsDialog`), backed by automated design-invariant tests and headless Electron screenshot redline checks.

**Tech Stack:** Electron 33, React 19, TypeScript 5.9, Tailwind CSS v4 (`@theme` + `@layer components`), Zustand 5, Lucide React (`16px`, `strokeWidth={1.5}`), Node test runner (`npm test`), `electron-vite`.

**Spec:** Embedded below (Unslop Audit + 5-Line Direction derived directly from `shots/after.png` and `src/renderer/src/`).

---

## Unslop Audit (Verdict: Heavy Slop -> Full 9-Pass Redesign)

Every slop sign observed in the live screenshot (`shots/after.png`) and component code:

1. **Cyan hue gradient + colored glow on Primary CTA**: `src/renderer/src/index.css` (`.cc-btn-primary`) uses `linear-gradient(135deg, #2be4f0, #00c8d7)` + `box-shadow: 0 2px 14px rgba(0,200,215,0.28)`.
2. **Gradient logo tile**: `src/renderer/src/components/TopBar.tsx` (`Logo`) uses `<linearGradient id="cc-logo">` cyan-to-teal tile.
3. **Colored glows on Play button and status dots**: `src/renderer/src/components/Player.tsx` (`shadow-[0_0_16px_rgba(0,200,215,0.35)]`, `bg-gradient-to-br from-accent-2 to-accent`) and `TopBar.tsx` (`shadow-[0_0_6px_#34d399]`, `shadow-[0_0_6px_#2be4f0]`).
4. **Radial color wash + decorative dot-grid behind canvas**: `src/renderer/src/index.css` (`.cc-stage`) paints a radial cyan wash and a 20px decorative dot grid behind the video monitor.
5. **Blue-tinted dark chrome surfaces**: `src/renderer/src/index.css` (`#0a0c10`, `#12151c`, `#1a1f29`, `#242b38`) adds a cold blue cast across all panels, biasing color perception during video editing.
6. **Three competing cyan CTA buttons on one screen**: `TopBar.tsx` (`Export`), `Player.tsx` empty stage (`Import Media`), and `Timeline.tsx` empty lane (`Import Media`) all use `.cc-btn-primary` simultaneously.
7. **Floating glassmorphism empty card over empty canvas**: `src/renderer/src/components/Player.tsx` renders a `rounded-2xl bg-panel/75 backdrop-blur-md shadow-2xl` box with a glowing cyan icon tile inside an empty monitor.
8. **Uppercase tracked labels everywhere**: `src/renderer/src/index.css` (`.cc-label`: `text-transform: uppercase; letter-spacing: 0.08em; font-size: 10px`) hits `PLAYER`, `PROJECT`, `PROJECT NAME`, `ASPECT RATIO`, `FRAME RATE`, `CANVAS BACKDROP`, `BACKGROUND COLOUR`, `SUMMARY`, `NO GRID`, `ORIGINAL`.
9. **Mixed icon sizes and strokes**: Icons across `TopBar.tsx`, `Player.tsx`, `AssetBrowser.tsx`, `Timeline.tsx`, `Inspector.tsx`, and `SettingsDialog.tsx` range from `9px` to `20px` with default stroke `2` instead of uniform `16px` stroke `1.5`.
10. **Off-grid arbitrary spacing & sub-12px font sizes**: `h-[44px]`, `h-[42px]`, `h-[38px]`, `h-[22px]`, `w-[74px]`, `w-[134px]`, `w-[150px]`, `w-[58px]`, `text-[8px]`..`text-[12.5px]`, `py-1.5`/`py-2.5` break the 4px spacing scale and type scale.
11. **Mixed corner radii & pill overuse**: `rounded-full` transport capsule next to `rounded-2xl` empty card, `rounded-xl` menus, `rounded-[9px]` tool groups, `rounded-[7px]` icon buttons, and `rounded-[4px]` canvas.
12. **Bouncy hover scale & catch-all transitions**: `Player.tsx` Play button uses `hover:scale-105`; `AssetBrowser.tsx` uses `transition-all` on dropzones.
13. **Trailing periods & chatty UI copy**: `AssetBrowser.tsx` (`No media yet. Import or drop files above.`), `SettingsDialog.tsx` (`Uses the FFmpeg bundled inside CraftCut (works out of the box).`), `Inspector.tsx` (`Fills letterbox / pillarbox edges...`), `TopBar.tsx` glowing `FFmpeg Ready` pill.
14. **Generic AI video-editor template look**: Swapping `CraftCut` for any other name would look indistinguishable from generic dark-cyan vibecoded editors.

---

## Unslop Direction (5 Lines)

- **Product:** A local Linux desktop nonlinear video editor for creators who cut, layer, grade, and export MP4 footage with native FFmpeg.
- **Character:** Exact, quiet, tactile.
- **World:** A colorist's edit bay — strictly neutral matte graphite hardware, calibrated monitor glass, physical splice tape, and warm film-cue amber marks.
- **Moments:** (1) The calibrated **Monitor Frame** sitting in a dead-quiet neutral graphite surround with four hairline corner registration marks so the footage itself holds 100% of the screen's color and light; (2) the **Multi-Layer Filmstrip Timeline** where video frame strips, audio waveforms, and a precision signal-amber playhead needle carry the craft.
- **Signature:** Monospace tabular SMPTE timecode readouts paired with flat hardware keycaps (`Space`, `Ctrl B`, `I`, `O`) and hairline corner registration ticks around the monitor frame.

---

## Global Constraints

- **Neutral Graphite Ramp (exact hex values):**
  - Deepest surface (monitor well, timeline canvas, inputs): `#0f0f10` (`--color-shell`)
  - Base panel surface (header, sidebars, ruler, footer): `#141415` (`--color-panel`)
  - Raised card / control surface: `#19191b` (`--color-elev`)
  - Active row / hover surface: `#232325` (`--color-hover`)
  - Hairline borders: `rgba(237, 237, 237, 0.08)` (`--color-line`), strong `rgba(237, 237, 237, 0.14)` (`--color-line-strong`)
- **Three Text Roles (exact hex values):**
  - Primary: `#ededed` (`--color-ink-1`)
  - Secondary: `#a1a1a6` (`--color-ink-2`)
  - Muted (meta/captions/icons only): `#85858b` (`--color-ink-3`)
- **Primary Button & Single Accent:**
  - Primary action buttons (`Export`, primary dialog submit, empty-stage primary CTA): off-white `#ededed` fill with `#0f0f10` text (contrast > 16:1), subtle top highlight `inset 0 1px 0 rgba(255,255,255,0.2)`, hover `#ffffff`. Never more than ONE primary filled button competing in the main workspace when clips exist (and at most one in the empty monitor stage; zero duplicate cyan CTA in the timeline).
  - Single Accent: warm signal amber `#e59a3a` (`--color-accent`) / bright cue `#f0ae54` (`--color-accent-2`) with dark `#0f0f10` ink whenever text sits on it (contrast > 8:1). Reserved strictly for the playhead needle, active clip selection ring, In/Out cue bracket, active toggle indicator, and active tab underline.
  - Toned semantic colors: positive `#4cc38a` (`--color-ok`), negative `#e5484d` (`--color-danger`), warning `#e59a3a` (`--color-warn`).
  - Muted track cues (strictly inside timeline clips only): main video `#2a4742`, overlay/text `#3a3154`, audio `#243b55` — calm, film-lab muted strips, never neon.
- **Zero Slop Rules:**
  - Zero hue gradients (`linear-gradient` / `bg-gradient-*`) on buttons, logos, surfaces, or text.
  - Zero colored glows (`shadow-[0_0_*rgba(...)]`), zero radial color washes, zero dot grids, zero `backdrop-blur` glass cards over the monitor.
  - Zero `uppercase` + wide-tracking labels (`.cc-label` becomes sentence case, `12px`, `font-weight: 500`, `letter-spacing: 0`, `--color-ink-2`).
  - Zero `italic` UI text, zero exclamation marks, zero trailing periods on labels/buttons/captions (only multi-sentence paragraphs keep periods).
  - Zero `transition-all`, zero `hover:scale-*`, zero `animate-pulse`/`animate-ping`.
- **Spacing & Radius Grid:**
  - All heights, paddings, margins, and gaps on the 4px grid (`4, 8, 12, 16, 20, 24, 32, 40, 48`; `2px` allowed only inside micro-controls).
  - Header `48px`, Player bar `44px` -> `48px`, Timeline toolbar `44px` -> `40px`, Ruler `28px`, Footer `24px`, Left gutter `48px`.
  - Nested radii: keycaps/tags `4px`, buttons/inputs/rows `8px`, cards `12px`, modals/panels `16px` (`inner = outer - padding`, minimum `4px`).
- **Icons:** Lucide React only, `size={16}` and `strokeWidth={1.5}` across all toolbar/nav/action controls (`14px` only inside compact `24px` lane gutter toggles), inheriting text role color.
- **Motion:** Single easing curve `cubic-bezier(0.22, 1, 0.36, 1)`, durations `140ms` hover/press (`active:scale-[0.98]`), `180ms` menus/tooltips, transitioning only `color, background-color, border-color, opacity, transform`.
- **Functional Preservation:** All 49 existing unit tests (`npm test`), `npm run typecheck`, `npm run build`, Wayland `createWindow`, `.webm` preview proxy, drag-drop, multi-layer stacking, canvas snap guides, In/Out range export, Detach Audio, and Freeze Frame MUST remain 100% working.

---

## Review Focus

1. **CSS Cascade / Tailwind v4 Layer Safety**: Custom `.cc-*` rules in `src/renderer/src/index.css` MUST stay inside `@layer components` so Tailwind utilities (`pl-8`, `w-16`, `px-3`) never get overridden again (preventing icon-on-text collisions like the prior `Search media` bug). -> *Pinned by automated CSS invariant test in Task 1.*
2. **Zero-Slop Regression Guard**: No glowing shadows, hue gradients, uppercase `.cc-label`, dot-grid washes, `transition-all`, or `hover:scale-*` may sneak back into `index.css` or any component during refactors. -> *Pinned by static CSS/JSX audit test in Task 1 & Task 7.*
3. **Interactive Canvas & Timeline Hit-Testing Integrity**: Removing glass wrappers and refactoring markup in `Player.tsx` and `Timeline.tsx` must NOT block pointer events on the `<canvas>` (drag/resize/rotate/snap guides) or `data-dropzone="media"` / `data-dropzone="timeline"` drag-and-drop targets, nor alter playhead scrub/auto-scroll geometry. -> *Pinned by `data-dropzone` & geometry verification in Task 4 & Task 6.*
4. **Compact Minimum Window (`1100×700`) Overflow Safety**: With `minWidth: 1100`, the 3-column upper workspace (`leftW + Player + rightW`) and 40px Timeline Toolbar must never clip controls, wrap awkwardly, or create unintended horizontal overflow on `#root`. -> *Pinned by headless screenshot verification at both standard and `1100×700` viewports in Task 7.*
5. **Contrast & Keyboard Focus Accessibility**: All buttons (including off-white primary buttons and amber selection indicators), muted labels (`#85858b` on `#141415`), and keyboard `:focus-visible` outlines must remain crisp and distinguishable without relying on color alone. -> *Pinned by contrast/token check in Task 1 and manual keyboard-tab check in Task 7.*

---

## File Structure

- **Create:** `tests/ui-audit.test.mjs` — Automated design-system invariant tests checking `src/renderer/src/index.css` and `src/renderer/src/components/*.tsx` for zero slop (neutral graphite tokens, `@layer components`, no hue gradients/colored glows/dot-grid washes, no uppercase `.cc-label`, no `transition-all`/`hover:scale`, presence of `data-dropzone` targets).
- **Modify:** `src/renderer/src/index.css` — Full Graphite neutral ramp, warm amber cue accent, 4px scale, sentence-case `.cc-label`, flat `.cc-btn` / `.cc-btn-primary` (off-white), `.cc-keycap`, `.cc-stage` (pure neutral matte well), `cubic-bezier(0.22, 1, 0.36, 1)`.
- **Modify:** `src/renderer/src/components/ui.tsx` — Sentence-case `Field`, `NumField`, `Slider`, `Seg`, `Section`, `Modal`, `Tip`, plus new `Keycap` primitive; 4px spacing and nested radii (`16px` modal -> `8px` controls).
- **Modify:** `src/renderer/src/components/TopBar.tsx` — Flat geometric CraftCut SVG mark (no gradient), quiet 48px chrome, centered project title, quiet mono FFmpeg status text (no glowing pill), off-white `Export` primary button.
- **Modify:** `src/renderer/src/App.tsx` — Align `HEADER_H = 48`, `FOOTER_H = 24`, quiet mono status bar with consistent timecode format (`00:00.00`).
- **Modify:** `src/renderer/src/components/Player.tsx` — Calibrated monitor frame with 4 hairline corner registration ticks (signature detail), calm empty monitor text directly on matte frame (no floating glass card), neutral circular Play control (`40px`, no glow/gradient/hover-scale), amber selection border/handles on canvas, unified `16px` `strokeWidth={1.5}` icons.
- **Modify:** `src/renderer/src/components/AssetBrowser.tsx` — 4px grid (`80px` rail, `16px`/`12px` padding), uniform `16px` stroke `1.5` icons, clean `Search` placeholder, calm filmstrip media cards (`12px` outer / `8px` inner thumb), remove `transition-all` & trailing periods.
- **Modify:** `src/renderer/src/components/Inspector.tsx` — Sentence-case section titles (`24px` above / `8px` below rhythm), aligned `16px` stroke `1.5` icons, calm copy without trailing periods, quiet active state steps.
- **Modify:** `src/renderer/src/components/Timeline.tsx` — `40px` toolbar on 4px grid with unified `16px` stroke `1.5` icons, signal-amber playhead needle + In/Out cue bracket + snap guide, quiet muted filmstrip clips, remove duplicate primary CTA button from empty lane (replace with quiet single-line hint + keycap).
- **Modify:** `src/renderer/src/components/ExportDialog.tsx`, `SettingsDialog.tsx`, `ShortcutsDialog.tsx` — Nested radii (`16px` -> `12px` -> `8px`), calm copy without trailing periods, uniform `Keycap` styling in `ShortcutsDialog.tsx`.

---

### Task 1: Design Tokens, Graphite Ramp & Automated Unslop Guard (`index.css` + `tests/ui-audit.test.mjs`)

**Files:**
- Create: `tests/ui-audit.test.mjs`
- Modify: `src/renderer/src/index.css:1-345`

**Interfaces:**
- Produces CSS custom properties in `src/renderer/src/index.css`:
  - Surfaces: `--color-shell: #0f0f10`, `--color-panel: #141415`, `--color-elev: #19191b`, `--color-hover: #232325`
  - Hairlines: `--color-line: rgba(237, 237, 237, 0.08)`, `--color-line-strong: rgba(237, 237, 237, 0.14)`
  - Text roles (preserving `mist-*` aliases so components migrate cleanly): `--color-mist-100: #ededed`, `--color-mist-300: #a1a1a6`, `--color-mist-500: #85858b`
  - Accent & semantic: `--color-accent: #e59a3a`, `--color-accent-2: #f0ae54`, `--color-ok: #4cc38a`, `--color-danger: #e5484d`, `--color-warn: #e59a3a`
  - Track clip tints: `--color-teal: #2a4742`, `--color-violet: #3a3154`, `--color-blue: #243b55`
  - Component classes inside `@layer components`: `.cc-stage`, `.cc-panel`, `.cc-tool-group`, `.cc-btn`, `.cc-btn-primary`, `.cc-icon-btn`, `.cc-field`, `.cc-label`, `.cc-tab`, `.cc-pill`, `.cc-keycap`, `.cc-split-h`, `.cc-split-v`, `.tooltip`.

- [ ] **Step 1: Write the failing design-system invariant test (`tests/ui-audit.test.mjs`)**

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const CSS_PATH = path.resolve('src/renderer/src/index.css')
const COMP_DIR = path.resolve('src/renderer/src/components')

const readCss = () => fs.readFileSync(CSS_PATH, 'utf8')
const readComponents = () =>
  fs.readdirSync(COMP_DIR)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => ({ name: f, text: fs.readFileSync(path.join(COMP_DIR, f), 'utf8') }))

test('index.css uses neutral graphite ramp and signal amber accent', () => {
  const css = readCss()
  assert.match(css, /--color-shell:\s*#0f0f10/i)
  assert.match(css, /--color-panel:\s*#141415/i)
  assert.match(css, /--color-elev:\s*#19191b/i)
  assert.match(css, /--color-hover:\s*#232325/i)
  assert.match(css, /--color-mist-100:\s*#ededed/i)
  assert.match(css, /--color-accent:\s*#e59a3a/i)
})

test('index.css removes gradients, cyan glows, dot grids, and uppercase tracked labels', () => {
  const css = readCss()
  assert.doesNotMatch(css, /linear-gradient\(/i, 'no hue gradients in CSS')
  assert.doesNotMatch(css, /radial-gradient\(/i, 'no radial color washes or dot grids')
  assert.doesNotMatch(css, /rgba\(0,\s*200,\s*215/i, 'no cyan glow shadows')
  assert.doesNotMatch(css, /\.cc-label\s*\{[^}]*text-transform:\s*uppercase/s, 'sentence-case labels only')
  assert.match(css, /@layer components\s*\{/, 'custom classes stay in @layer components')
  assert.match(css, /cubic-bezier\(0\.22,\s*1,\s*0\.36,\s*1\)/, 'single unslop easing curve')
})

test('components contain no slop gradients, glows, hover:scale, or transition-all', () => {
  for (const { name, text } of readComponents()) {
    assert.doesNotMatch(text, /bg-gradient-to-/, `${name}: no Tailwind bg-gradient`)
    assert.doesNotMatch(text, /linearGradient/, `${name}: no SVG gradient logo/tile`)
    assert.doesNotMatch(text, /shadow-\[0_0_/, `${name}: no colored glow shadow`)
    assert.doesNotMatch(text, /hover:scale-/, `${name}: no hover:scale on controls`)
    assert.doesNotMatch(text, /transition-all/, `${name}: no catch-all transition-all`)
    assert.doesNotMatch(text, /backdrop-blur/, `${name}: no glassmorphism blur cards`)
  }
})

test('critical drag-drop targets remain intact', () => {
  const assets = fs.readFileSync(path.join(COMP_DIR, 'AssetBrowser.tsx'), 'utf8')
  const timeline = fs.readFileSync(path.join(COMP_DIR, 'Timeline.tsx'), 'utf8')
  assert.match(assets, /data-dropzone="media"/)
  assert.match(timeline, /data-dropzone="timeline"/)
})
```

- [ ] **Step 2: Run test to verify it fails against the current UI**

Run: `node --test tests/ui-audit.test.mjs`
Expected: FAIL on graphite ramp, gradients/glows/dot-grid, uppercase `.cc-label`, and component slop checks.

- [ ] **Step 3: Rewrite `src/renderer/src/index.css` with the Graphite ramp, off-white primary CTA, amber cue accent, sentence-case `.cc-label`, `.cc-keycap`, matte `.cc-stage`, and single easing curve**

Replace the palette and component rules in `src/renderer/src/index.css`:
- `@theme` sets Graphite dark ramp (`#0f0f10`, `#141415`, `#19191b`, `#232325`), 3 text roles (`#ededed`, `#a1a1a6`, `#85858b`), hairline borders (`rgba(237,237,237,0.08)` / `0.14`), single amber cue accent (`#e59a3a` / `#f0ae54`), toned semantic colors (`#4cc38a`, `#e5484d`), and muted film-lab clip fills (`#2a4742`, `#3a3154`, `#243b55`).
- Typography: `'IBM Plex Sans', Inter, system-ui, -apple-system, sans-serif` base (`13px` / line-height `1.45`), `'IBM Plex Mono', 'JetBrains Mono', ui-monospace, monospace` for `.tnum` timecode & `.cc-keycap`.
- `.cc-stage`: flat matte `#0b0b0c` well with zero radial wash and zero dot grid.
- `.cc-btn-primary`: solid `#ededed` fill, `#0f0f10` text, `font-weight: 500`, `border: 1px solid #ededed`, `box-shadow: inset 0 1px 0 rgba(255,255,255,0.22)`, hover `#ffffff`, press `scale(0.98)`.
- `.cc-label`: `font-size: 12px; font-weight: 500; line-height: 16px; color: var(--color-mist-300); letter-spacing: 0;` (sentence case — NO uppercase, NO wide tracking).
- `.cc-keycap`: `height: 20px; padding: 0 6px; border-radius: 4px; background: var(--color-elev); border: 1px solid var(--color-line-strong); font-size: 11px; color: var(--color-mist-300);` (monospaced keycap signature).
- `.cc-icon-btn`: `32px × 28px`, `border-radius: 6px`, hover `#232325`, active `#232325` + `inset 0 1px 0 rgba(255,255,255,0.10)` + amber icon/border cue (`rgba(229,154,58,0.45)`).
- Range slider thumb: `12px` solid `#ededed` circle with `2px solid #0f0f10` border; track `3px` `#2a2a2e`.
- Single easing variable `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)` used on all transitions (`140ms` controls, `180ms` menus/tooltips).

- [ ] **Step 4: Run CSS portion of audit + typecheck**

Run: `npm run typecheck && node --test --test-name-pattern="index\.css" tests/ui-audit.test.mjs`
Expected: PASS for both `index.css` tests and `tsc --noEmit` exits 0.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/renderer/src/index.css tests/ui-audit.test.mjs
git commit -m "style(ui): establish neutral graphite tokens and unslop audit tests"
```

---

### Task 2: Shared UI Primitives (`src/renderer/src/components/ui.tsx`)

**Files:**
- Modify: `src/renderer/src/components/ui.tsx:1-196`

**Interfaces:**
- Consumes: `.cc-label`, `.cc-field`, `.cc-tab`, `.cc-panel`, `.cc-keycap`, `.cc-icon-btn` from `index.css`.
- Produces: `Tip`, `Field`, `NumField`, `Slider`, `Seg`, `Section`, `Modal`, and new `Keycap({ children }: { children: ReactNode })` exported from `src/renderer/src/components/ui.tsx`.

- [ ] **Step 1: Add `Keycap` and normalize all primitives in `src/renderer/src/components/ui.tsx` to 4px spacing, nested radii, sentence-case labels, and `16px` `strokeWidth={1.5}` icons**

Update `src/renderer/src/components/ui.tsx`:
- Export `Keycap` rendering `<kbd className="cc-keycap tnum font-mono">{children}</kbd>`.
- `Field`: `gap-1.5` -> `gap-2` (`8px`), hint text `text-[12px] text-mist-500` (no sub-11px tiny copy).
- `NumField`: `w-20` (`80px`) right-aligned `tnum font-mono text-[12px]`, suffix `text-[12px] text-mist-500`.
- `Slider`: label (`12px`) + mono `tnum` readout (`12px` `text-mist-300`), `mb-1` (`4px`).
- `Seg`: outer `rounded-[10px] border border-line bg-shell p-1`, inner tab buttons `rounded-[6px]` (nested radius `10 - 4 = 6px`), `text-[12px] font-medium`.
- `Section`: `space-y-3` (`12px`), sentence-case title `text-[12px] font-medium text-mist-100`, subtle top divider option or clean `24px` separation between sections.
- `Modal`: outer `rounded-2xl` (`16px`) `border border-line-strong bg-panel` with neutral elevation shadow (`shadow-[0_24px_64px_rgba(0,0,0,0.65)]`), header `px-5 py-4` (`20px / 16px`), title `text-[15px] font-medium text-mist-100`, close icon `<X size={16} strokeWidth={1.5} />`, body `p-5`, footer `px-5 py-4`.

- [ ] **Step 2: Verify typecheck and unit tests**

Run: `npm run typecheck && npm test`
Expected: `tsc --noEmit` exits 0; all 49 logic tests pass.

- [ ] **Step 3: Commit Task 2**

```bash
git add src/renderer/src/components/ui.tsx
git commit -m "style(ui): refine shared primitives on 4px grid with nested radii and Keycap"
```

---

### Task 3: Top Bar & Application Shell (`TopBar.tsx` + `App.tsx`)

**Files:**
- Modify: `src/renderer/src/components/TopBar.tsx:1-180`
- Modify: `src/renderer/src/App.tsx:17-20, 240-349`

**Interfaces:**
- Consumes: `TopBar` props unchanged (`name`, `dirty`, `canUndo`, `canRedo`, `ffmpeg`, callbacks); `Keycap`, `Tip` from `./ui`.
- Produces: Quiet `48px` header bar and `24px` mono status bar.

- [ ] **Step 1: Redesign `Logo` and `TopBar` in `src/renderer/src/components/TopBar.tsx`**

Apply unslop passes 1–7 to `TopBar.tsx`:
- Replace gradient SVG tile with a flat, single-color geometric film-gate mark (`24×24`, `#ededed` stroke `1.5` frame + single amber `#e59a3a` splice notch — zero `<linearGradient>`), next to `CraftCut` (`14px`, `font-medium`, `#ededed`).
- Header height `h-12` (`48px`), `px-4` (`16px`), `bg-panel border-b border-line` (no box shadow).
- Left: Brand mark + `Menu` button (`h-8 px-3 rounded-lg text-[12px]`) + quiet Save/Undo/Redo group (`h-8`, icons `size={16} strokeWidth={1.5}`). Unsaved dirty dot is a plain `6px` solid `#e59a3a` dot with zero glow.
- Center: Centered editable project name (`w-60 h-8 rounded-lg text-center text-[13px] font-medium text-mist-100`).
- Right: Quiet inline FFmpeg status text button (small `6px` solid `#4cc38a` or `#e5484d` dot — zero glow — + mono `12px` text `FFmpeg` / `Missing`, NOT a pill), Shortcuts icon button, Settings icon button (`size={16} strokeWidth={1.5}`), and one off-white primary `Export` button (`cc-btn cc-btn-primary h-8 px-4 text-[12px]`).
- Remove all `shadow-[0_0_*]`, `rounded-full` pills, and trailing periods in menu items.

- [ ] **Step 2: Align shell dimensions and status footer in `src/renderer/src/App.tsx`**

Update `src/renderer/src/App.tsx`:
- Set `HEADER_H = 48`, `FOOTER_H = 24`, `MIN_TIMELINE = 240`, default `leftW = 280`, `rightW = 280`.
- Footer (`h-6 px-4 bg-panel border-t border-line`): quiet `12px` mono status text on left; right side shows `timecode(playheadMs, project.fps)`, `{r.short} · {r.width}×{r.height}`, and quiet FFmpeg version (`text-mist-500` when ok, `text-danger` when missing).

- [ ] **Step 3: Verify typecheck and audit for `TopBar.tsx`**

Run: `npm run typecheck`
Expected: exits 0 with zero errors.

- [ ] **Step 4: Commit Task 3**

```bash
git add src/renderer/src/components/TopBar.tsx src/renderer/src/App.tsx
git commit -m "style(ui): unslop TopBar with flat mark, quiet chrome, and 48px rhythm"
```

---

### Task 4: Calibrated Monitor Stage & Player (`Player.tsx`)

**Files:**
- Modify: `src/renderer/src/components/Player.tsx:570-875`

**Interfaces:**
- Consumes: `Player` props unchanged (`playing`, `muted`, `volume`, `onTogglePlay`, `onTime`, `onEnded`, `onVolume`, `onToggleMute`, `onImport`, `canvasRef`).
- Produces: Calibrated monitor viewport with 4 hairline registration corners (signature detail), calm empty monitor state, neutral `48px` transport bar, and amber canvas selection handles (`#e59a3a`).

- [ ] **Step 1: Replace glass empty card, glowing play button, and uppercase header in `src/renderer/src/components/Player.tsx`**

Update `src/renderer/src/components/Player.tsx`:
- Player header bar (`h-10 px-4 bg-panel border-b border-line`): sentence-case `Monitor` (`text-[12px] font-medium text-mist-200`), quiet `Original` text tag when `compareOriginal` is active (`text-accent`), subtle `Optimizing preview` text when proxy is generating; right side shows mono `{r.short} · {r.width}×{r.height} · {fps} fps` and quiet grid state text (no uppercase pill boxes).
- Stage viewport (`.cc-stage`): matte `#0b0b0c`, `p-6` (`24px`).
- **Signature Detail — Corner Registration Marks**: Around the canvas wrapper, render 4 ultra-thin (`10px × 10px`, `1px solid rgba(237,237,237,0.22)`) L-shaped framing crop marks positioned `8px` outside the 4 corners of the canvas frame (pure pointer-events-none CSS borders — zero glow, zero bloat).
- Empty state inside the monitor when `activeVisuals.length === 0`: remove the `rounded-2xl backdrop-blur-md shadow-2xl` floating card and glowing icon box completely. Place calm, direct typography on the black monitor surface:
  - Title: `No clip at playhead` (when `total > 0`) or `Empty monitor` (when `total === 0`), `text-[14px] font-medium text-mist-100`.
  - Meta line: mono `{r.short} · {r.width}×{r.height} · {fps} fps` (`text-[12px] text-mist-500`).
  - When `total === 0`: one primary off-white button (`Import media`) and one secondary button (`Add title`) side-by-side (`gap-2`, `mt-4`), nothing stacked under them.
- Transport control bar (`h-12 px-4 border-t border-line bg-panel`):
  - Left: mono `tnum` timecode (`text-[12px]`), current time in `#ededed` (`font-medium`), separator `/` and total in `#85858b`.
  - Center: flat transport row (`gap-1`, no pill border): `SkipBack`, `ChevronLeft`, solid `#ededed` `h-8 w-8 rounded-full` Play/Pause button with `#0f0f10` icon (NO gradient, NO glow, NO `hover:scale-105` — use `hover:bg-white active:scale-[0.98]`), `ChevronRight`, `SkipForward` — all icons `size={16} strokeWidth={1.5}`.
  - Right: `Columns2` (Original compare), compact aspect `<select>` (`h-8`), `Grid3x3`, zoom `<select>` (`h-8`), `Volume2`/`VolumeX`, `w-16` volume range, `Maximize2`.
- Canvas selection box (`drawSelection` + `GuideOverlay`): change cyan `#22D3EE` selection border, rotate handle, and center snap guide to signal amber `#e59a3a` (`#f0ae54` for center line, `#ededed` for layer edge snap), matching the single-accent rule.
- Ensure `<canvas>` pointer handlers (`onPointerDown/Move/Up`) remain completely unobstructed and empty-state buttons use `pointer-events-auto` only on the button row so clicking canvas never breaks.

- [ ] **Step 2: Verify typecheck**

Run: `npm run typecheck`
Expected: exits 0 with zero errors.

- [ ] **Step 3: Commit Task 4**

```bash
git add src/renderer/src/components/Player.tsx
git commit -m "style(ui): unslop Player monitor stage with registration corners and neutral transport"
```

---

### Task 5: Asset Browser & Inspector (`AssetBrowser.tsx` + `Inspector.tsx`)

**Files:**
- Modify: `src/renderer/src/components/AssetBrowser.tsx:1-680`
- Modify: `src/renderer/src/components/Inspector.tsx:1-645`

**Interfaces:**
- Consumes: `useStudio` state/actions and `./ui` primitives unchanged.
- Produces: 4px-aligned Asset Browser & Inspector with sentence-case labels, uniform `16px` `strokeWidth={1.5}` icons, nested radii, calm copy (no trailing periods), and zero `transition-all`.

- [ ] **Step 1: Unslop `src/renderer/src/components/AssetBrowser.tsx`**

Apply passes 1–7 & 9 across `AssetBrowser.tsx`:
- Top 6-tab bar (`Media`, `Audio`, `Text`, `Transitions`, `Filters`, `Adjust`): `h-12`, icons `size={16} strokeWidth={1.5}`, label `text-[11px] font-medium` (no `9.5px`), active indicator is a crisp `2px` `#e59a3a` bottom bar + `#ededed` text/icon.
- Left sub-rail (`Rail`): `w-20` (`80px`), `p-2` (`8px`), rows `h-8 px-2 rounded-lg text-[12px]` (active row `#232325` + `#ededed`, inactive `#a1a1a6` — no colored cyan wash).
- Search input: placeholder `Search` (short copy), `pl-8 h-8 text-[12px]`, `<Search size={16} strokeWidth={1.5} />` cleanly positioned at `left-2.5`.
- Dropzone (`data-dropzone="media"` preserved!): replace `transition-all` with `transition-colors`, `rounded-xl p-4`, calm copy `Drop media here` / `Release to import` (no trailing periods).
- `MediaCard`: outer `rounded-xl border border-line bg-elev p-2` (`12px` outer / `8px` padding -> `4px` inner thumb `rounded-[4px]`), quiet `Added` mono tag (`bg-hover text-mist-100`, not bright cyan), proxy badge in quiet mono text (`Optimizing` / `Proxy`), hover `+` button uses off-white `bg-mist-100 text-shell` (`rounded-md`).
- Remove all trailing periods on empty-state hints (`No media yet`, `No audio yet`, `No matches`) and normalize every icon in `TransitionsTab`, `FiltersTab`, `TextTab`, `AdjustTab` to `size={16} strokeWidth={1.5}` and `transition-colors`.
- Bottom summary strip: `h-8 px-3 border-t border-line text-[12px] tnum text-mist-500`.

- [ ] **Step 2: Unslop `src/renderer/src/components/Inspector.tsx`**

Apply passes 1–7 across `Inspector.tsx`:
- Header bar: `h-10 px-4 border-b border-line`, sentence-case title (`Project` or `Clip`, `text-[12px] font-medium text-mist-100`), right meta in quiet mono text (`Settings` or `video · L0`, `text-[12px] font-mono text-mist-500`, no pill box).
- Body padding `p-4` (`16px`), section spacing `space-y-6` (`24px` between groups, `8px` inside groups).
- Aspect ratio & option cards: `rounded-lg p-2.5` -> `rounded-lg p-3` (`12px`), active card uses `border-accent bg-hover` with `inset 0 1px 0 rgba(255,255,255,0.08)` (no bright cyan tint wash).
- Remove trailing period on Blurred Fill helper caption (`Fills letterbox and pillarbox edges with a blurred frame for vertical edits`).
- Normalize all icons (`RotateCcw`, `Scissors`, `Copy`, `Trash2`, alignment icons, flip icons) to `size={16} strokeWidth={1.5}` inheriting text role color.

- [ ] **Step 3: Verify typecheck**

Run: `npm run typecheck`
Expected: exits 0 with zero errors.

- [ ] **Step 4: Commit Task 5**

```bash
git add src/renderer/src/components/AssetBrowser.tsx src/renderer/src/components/Inspector.tsx
git commit -m "style(ui): unslop AssetBrowser and Inspector spacing, icons, and copy"
```

---

### Task 6: Multi-Layer Timeline & Dialogs (`Timeline.tsx`, `ExportDialog.tsx`, `SettingsDialog.tsx`, `ShortcutsDialog.tsx`)

**Files:**
- Modify: `src/renderer/src/components/Timeline.tsx:440-1240`
- Modify: `src/renderer/src/components/ExportDialog.tsx:1-265`
- Modify: `src/renderer/src/components/SettingsDialog.tsx:1-120`
- Modify: `src/renderer/src/components/ShortcutsDialog.tsx:1-72`

**Interfaces:**
- Consumes: `Keycap`, `Modal`, `Tip`, `Field` from `./ui`; `useStudio` unchanged.
- Produces: Precision film-lab timeline (amber playhead, amber In/Out cue bracket, muted clip tints, quiet empty-timeline prompt without duplicate primary button) and consistent dialogs.

- [ ] **Step 1: Unslop `src/renderer/src/components/Timeline.tsx`**

Apply passes 1–7 & 9 across `Timeline.tsx`:
- Toolbar: `h-10 px-3 bg-panel border-b border-line gap-2`, clean `.cc-tool-group` capsules (`bg-shell border border-line rounded-lg p-0.5`), all icons unified to `size={16} strokeWidth={1.5}`.
- `[I` and `O]` range buttons rendered as crisp keycap-style toolbar toggles (`h-7 px-2 font-mono text-[11px]`).
- Empty timeline state (`clips.length === 0 && !externalDragging`): remove the duplicate glowing `Import Media` primary button; render a single quiet inline hint centered in the track area (`Drop media here or click Import media in the monitor` — zero competing primary CTA, keeping `data-dropzone="timeline"` 100% active).
- Ruler & Playhead:
  - Ruler (`h-7 bg-panel border-b border-line`) with crisp `11px` mono `tnum` timestamps (`0:00`, `0:05`, `0:10`).
  - Signal-amber playhead cap (`bg-accent`) and `2px` vertical `#e59a3a` needle (zero glow shadow).
  - In/Out range highlight on ruler: `border-x-2 border-accent bg-accent/15` with sentence-case `In – Out` mono text.
  - Snap guide line: `1px` solid `#e59a3a`.
- Clips (`ClipBlock`):
  - Keep real filmstrip thumbnails & audio waveforms prominent (the 2nd "moment" from our Direction!).
  - Replace neon cyan/purple borders with calm muted surfaces (`#2a4742` video, `#3a3154` text, `#243b55` audio) and a crisp `#e59a3a` selection ring (`ring-2 ring-accent`) on the selected clip + solid `#ededed` trim grip bars.
  - Remove `rgba(0,214,229,0.55)` cyan drop shadow; use `ring-1 ring-inset ring-accent/60` when dragging over timeline.
  - Lane gutter (`48px` fixed): compact `size={14} strokeWidth={1.5}` Eye/Mute/Lock icons in muted `#85858b`, lighting up to `#ededed` or `#e59a3a` when toggled.
  - Right-click context menu: `rounded-xl p-1`, items `h-8 px-3 rounded-lg text-[12px]`, shortcuts rendered via `<Keycap>`.

- [ ] **Step 2: Unslop `ExportDialog.tsx`, `SettingsDialog.tsx`, and `ShortcutsDialog.tsx`**

- `ExportDialog.tsx`: Nested radii (`16px` modal -> `12px` option cards -> `8px` buttons/inputs), active Quality & Range cards use `border-accent bg-hover`, progress bar uses solid `#e59a3a` fill on `#0f0f10` track, sentence-case headings, no trailing periods.
- `SettingsDialog.tsx`: Remove trailing periods from `modeHint` (`Uses the FFmpeg bundled inside CraftCut`, `Uses the FFmpeg installed on this machine`), unified `size={16} strokeWidth={1.5}` icons, `border-accent bg-hover` active mode card.
- `ShortcutsDialog.tsx`: Replace raw `<kbd>` with `<Keycap>`, sentence-case group titles (`Project`, `Editing`, `Playback and timeline`), `text-[12px]` labels.

- [ ] **Step 3: Verify typecheck and full test suite**

Run: `npm run typecheck && npm test`
Expected: `tsc --noEmit` exits 0; all 49 logic tests + all `tests/ui-audit.test.mjs` tests PASS!

- [ ] **Step 4: Commit Task 6**

```bash
git add src/renderer/src/components/Timeline.tsx src/renderer/src/components/ExportDialog.tsx src/renderer/src/components/SettingsDialog.tsx src/renderer/src/components/ShortcutsDialog.tsx
git commit -m "style(ui): unslop Timeline and dialogs with amber cue accents and calm copy"
```

---

### Task 7: Final Redline Check, Screenshot Verification & Linux Package Rebuild

**Files:**
- Verify: `shots/unslop-check.png` (gitignored), `release/craftcut_1.0.0_amd64.deb`, `release/CraftCut-1.0.0.AppImage`

**Interfaces:**
- Consumes: Complete redesigned renderer bundle + Electron main/preload.
- Produces: Visually verified screenshot passing the full `unslop` checklist and updated Linux Mint `.deb` & `.AppImage` artifacts.

- [ ] **Step 1: Run full automated checks**

Run: `npm run typecheck && npm test && npm run build`
Expected: 0 TypeScript errors, 100% tests pass (logic + `ui-audit.test.mjs`), clean `electron-vite build`.

- [ ] **Step 2: Render headless Electron screenshot and inspect visually against the Unslop Checklist**

Run: `npx electron . --screenshot shots/unslop-check.png`
Inspect `shots/unslop-check.png` directly with `read_file` and verify every item:
- Strictly neutral graphite surfaces (no blue tint, no cyan glows, no radial wash, no dot grid)
- One flat geometric logo + quiet 48px header + centered project title + single off-white `Export` button
- Calibrated monitor with 4 corner registration hairlines + calm empty state (no floating glass box, no duplicate timeline CTA)
- Zero uppercase tracked labels; sentence case everywhere; `Search` icon cleanly spaced
- Uniform `16px` `strokeWidth={1.5}` icons, tabular mono timecodes, amber playhead needle
- Template check: clearly reads as a dedicated Linux colorist/editing bay, not a generic AI web template.
If any item fails visual inspection, fix it inline, re-run `npm run typecheck && npm test && npm run build`, and re-capture (at most 3 total renders).

- [ ] **Step 3: Rebuild Linux Mint packages (`.deb` & `AppImage`)**

Run: `npm run dist && ls -lh release/*.deb release/*.AppImage`
Expected: Both `release/craftcut_1.0.0_amd64.deb` and `release/CraftCut-1.0.0.AppImage` exit 0 and exist on disk.

- [ ] **Step 4: Present Unslop report (direction + per-pass summary + before/after screenshots)**

Report the 5-line direction, concise summary per pass (1–9), and exact verification outputs.
