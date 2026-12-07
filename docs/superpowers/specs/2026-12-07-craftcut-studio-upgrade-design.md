# CraftCut Studio Upgrade — Design

Date: 2026-12-07
Spec: the six-requirement brief in the session prompt.
Codebase: `/mnt/DataLinux/craft-anything-render/app` (the `/mnt/DataLinux/craft-anything` path in the brief is an unrelated Rust project).

## Intent

Turn the working single-track editor into a CapCut-style layered NLE: free-form
stacking, working OS drag-and-drop, live preview for every visual control,
on-canvas alignment guides, a window that survives Cinnamon workspace gestures,
and a pro-looking shell. Preview (Canvas 2D) and export (FFmpeg) must agree.

## Goals

1. Dynamic layers: main spine at layer 0, visual overlays at 1..N, audio at -1..-N. Overlap auto-promotes instead of blocking. Empty lanes collapse.
2. Every drag flow works on Linux Electron, including OS files via `webUtils.getPathForFile`.
3. Every video/photo/text control previews live at 60fps; cards show real thumbnails with hover preview.
4. Canvas smart guides (center, edges, thirds, other layers) with magnetic snap, Alt to disable; coordinate/angle pill; resize + rotate handles; grid toggle.
5. Standard `BrowserWindow`; restore max state once in `ready-to-show`; no bounds calls on blur/focus.
6. Pro shell polish per the brief.

## Non-goals

- No new codecs/render engines; FFmpeg stays `libx264`/`aac`.
- No third-party branding or assets.
- No collaborative/multi-user features.

## Approaches considered

**A. Layer number on `Clip` (chosen).** Add `clip.layer: number`; derive lanes
from the clips at render time. Lanes therefore collapse for free, and the
existing `Clip` pipeline (store, compositor, planner) keeps working.
Trade-off: lane identity is implied, so lane-level flags need a synthetic key
(`visual:0`, `visual:1`, `audio:-1`).

**B. First-class `Lane[]` entities.** Explicit lanes, explicit ordering.
Trade-off: two sources of truth to keep consistent on every move/split/undo;
large rewrite of store and save format for no user-visible gain.

**C. Keep `track` + add `overlayIndex` only for video.** Smallest diff.
Trade-off: text cannot live on overlay layers and audio cannot stack, so it
fails requirements 1 and 3.

## Data model

```ts
Clip.layer: number            // 0 main; >=1 visual overlay; <=-1 audio
Clip.flipH: boolean           // mirror
Clip.flipV: boolean
Adjust.temperature: number    // -1..1, 0 = neutral
LaneKey = `${'visual'|'audio'}:${layer}`
LaneFlags = { visible, muted, locked }
laneFlags: Record<LaneKey, LaneFlags>
```

`track` stays as the semantic kind (`video` | `text` | `audio`) for the
inspector and compositor. Visual order = `layer` ascending, then `startMs`.
Text draws above picture within the same layer. Project file bumps to
`version: 3`; v2 files load with `layer: 0` (audio `-1`) and lane flags
synthesised from the old `trackFlags`.

## Auto-stacking rule (pure function)

`assignLayer(clips, candidate, preferredLayer)`:

1. Clamp preferred layer to the direction allowed by the clip kind.
2. If no other clip on that exact layer overlaps in time, keep it.
3. Otherwise walk upward (visual) or downward (audio) one layer at a time
   until a free slot is found.

Dragging upward into an empty overlay row uses that row directly. Never
overwrites, never blocks.

## Export parity

`ExportSegment` gains `layer`, `flipH`, `flipV`. `buildFfmpegArgs` builds one
ordered list of compositing steps `(layer, startMs)` covering both media
segments and text PNGs, then chains a single `overlay` sequence in that order.
Non-zero rotation and flips are applied with `rotate`/`hflip`/`vflip`.
Temperature folds into `hue`/`saturation` with the same formula the preview
uses.

## Live preview + cards

- `lib/snapshot.ts` keeps a downscaled copy of the last rendered frame.
- Store `hoverPreview` overrides one clip for one render (`applyHover` pure
  helper), so filter/transition/effect hover is live on the main player and
  reverts on mouse-out.
- Filter and transition cards render the snapshot through the candidate
  effect; text cards render the actual preset typography; nothing is a
  text-only box.
- Sliders already write on `onChange`; the render loop runs every rAF, so this
  becomes 60fps without extra work. Reset buttons reset whole sections.

## Canvas guides

New pure module `lib/guides.ts`:

- `buildGuides(frameW, frameH, otherRects)` → center x/y, four edges,
  thirds x/y, other-layer centres and edges.
- `snapRect(rect, guides, thresholdPx)` → `{ dx, dy, hits }`; caller skips it
  while Alt is held.
- Player draws hit guides in cyan/magenta, handles in white, rotate handle in
  cyan, and an `X/Y` or `45°` pill while dragging.

## Window fix

Standard framed window (`resizable`, no kiosk/fullscreen/alwaysOnTop),
`minWidth 1100`, `minHeight 700`, saved bounds in `userData/window-state.json`,
restore then `maximize()` once inside `ready-to-show`, never call
`setBounds`/`unmaximize` from blur/focus/resize handlers. Root CSS pinned to
`100%/100%/overflow:hidden`.

## Risks

- Layer promotion during a drag can feel jumpy; mitigate by resolving the layer
  on drop and showing the ghost lane during the drag.
- Canvas rotation-resize math is easy to get wrong; use local-axis projection
  and pin the opposite corner.
- FFmpeg ordering regression; covered by a dedicated test on the overlay chain.

## Verification

`npm run typecheck`, `npm test` (new tests: overlap promotion, audio stacking,
guide snapping, multi-layer overlay order/flip/rotate), `npm run build`, then
launch with `--screenshot` and inspect the capture.
