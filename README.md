# CraftCut

A clean-room desktop non-linear video editor built with Electron, React, TypeScript, Tailwind CSS, Zustand, and bundled FFmpeg.

## Features

- **Multi-track timeline**: Video, Text, and Audio tracks with split, trim, duplicate, snap-to-edge/playhead, zoom, track mute/hide/lock, and undo/redo history.
- **Aspect-locked Canvas 2D preview**: Real-time compositing for `16:9` (1920x1080), `9:16` (1080x1920), `1:1` (1080x1080), and `4:5` (1080x1350) at `24`, `30`, or `60` fps, with direct on-canvas drag/scale handles.
- **Asset browser & contextual inspector**: Media import, text templates, filter presets (`cinematic`, `warm`, `cool`, `noir`, `vivid`, `vintage`), color adjustments (brightness, contrast, saturation), transitions (`crossfade`, `fadeBlack`, `fadeWhite`), speed, opacity, rotation, and audio fade in/out.
- **FFmpeg export**: Exports H.264/AAC MP4 (`libx264` + `aac`) matching the live preview filter graph. Ships with bundled `ffmpeg-static` and `ffprobe-static`, plus a Settings toggle to use system FFmpeg instead.
- **Project persistence**: Save and load `.craftcut.json` project files.

## Tech Stack

- **Shell & Bundling**: Electron 33, `electron-vite`, `electron-builder`
- **Frontend**: React 19, TypeScript 5.9, Tailwind CSS 4, Zustand 5, `lucide-react`
- **Media Engine**: `ffmpeg-static`, `ffprobe-static`

## Getting Started

### Prerequisites

- Node.js 20+ and npm
- Linux (for `.deb` / `AppImage` packaging)

### Install & Run in Development

```bash
git clone https://github.com/DhikaFebryRahman/craftcut.git
cd craftcut
npm install
npm run dev
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Electron app with hot reload |
| `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm test` | Build and run unit tests (`tests/logic.test.mjs`) |
| `npm run build` | Bundle main, preload, and renderer into `out/` |
| `npm run dist` | Build Linux `.deb` and `AppImage` installers into `release/` |

## Packaging (Linux)

```bash
npm run dist
```

Outputs are generated in `release/`:
- `craftcut_1.0.0_amd64.deb` (Debian/Ubuntu/Linux Mint)
- `CraftCut-1.0.0.AppImage` (Portable AppImage)

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + N` / `Ctrl + O` | New / Open project |
| `Ctrl + S` / `Ctrl + Shift + S` | Save / Save project as |
| `Ctrl + Z` / `Ctrl + Shift + Z` | Undo / Redo |
| `Ctrl + B` | Split clip at playhead |
| `Ctrl + D` | Duplicate selected clip |
| `Delete` / `Backspace` | Delete selected clip |
| `T` | Add text clip |
| `M` | Mute / unmute preview |
| `Ctrl + E` | Export MP4 |
| `Space` | Play / pause |
| `Left` / `Right` | Step one frame |
| `Home` / `End` | Jump to start / end |
| `+` / `-` | Zoom timeline in / out |

## Project Structure

```text
src/
  main/        Electron main process, IPC handlers, FFmpeg arg builder
  preload/     Context-bridged preload API
  renderer/    React UI, Zustand store, Canvas 2D compositor, export planner
tests/         Unit tests for timeline logic, planner, and FFmpeg args
tools/         Test bundler and end-to-end FFmpeg export verification
build/         Application icons for packaging
```

## License

MIT
