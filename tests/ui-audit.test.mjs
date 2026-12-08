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

test('Player transport bar stays responsive at 1100px min window without clipping', () => {
  const player = fs.readFileSync(path.join(COMP_DIR, 'Player.tsx'), 'utf8')
  assert.match(player, /@container/, 'Player transport bar uses container query for narrow center pane')
  assert.match(player, /hidden @\[560px\]:block/, 'secondary volume slider collapses below 560px container width')
})

test('ClipInspector 2-column NumFields use compact stacked layout to prevent overflow at 288px', () => {
  const ui = fs.readFileSync(path.join(COMP_DIR, 'ui.tsx'), 'utf8')
  const inspector = fs.readFileSync(path.join(COMP_DIR, 'Inspector.tsx'), 'utf8')
  assert.match(ui, /compact\?:\s*boolean/, 'NumField supports compact stacked mode')
  assert.match(inspector, /label="Position X"[^>]*compact/, 'Position X uses compact stacked layout in grid-cols-2')
  assert.match(inspector, /label="Position Y"[^>]*compact/, 'Position Y uses compact stacked layout in grid-cols-2')
  assert.match(inspector, /label="Width"[^>]*compact/, 'Width uses compact stacked layout in grid-cols-2')
  assert.match(inspector, /label="Height"[^>]*compact/, 'Height uses compact stacked layout in grid-cols-2')
})

test('index.css defines --font-mono in @theme and preserves :focus-visible rings on fields', () => {
  const css = readCss()
  const topbar = fs.readFileSync(path.join(COMP_DIR, 'TopBar.tsx'), 'utf8')
  assert.match(css, /--font-mono:\s*'IBM Plex Mono'/, 'mono stack defined in @theme so Tailwind .font-mono uses it')
  assert.doesNotMatch(css, /\.font-mono\s*\{/, 'no shadowed .font-mono class in @layer components')
  assert.match(css, /\.cc-field:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-accent\)/s, '.cc-field restores focus-visible ring')
  assert.doesNotMatch(topbar, /outline-none/, 'TopBar project input does not suppress keyboard focus ring')
})

test('keyboard focus visibility and aria-labels exist on MediaCard, ToolButton, and LaneGutter', () => {
  const assets = fs.readFileSync(path.join(COMP_DIR, 'AssetBrowser.tsx'), 'utf8')
  const timeline = fs.readFileSync(path.join(COMP_DIR, 'Timeline.tsx'), 'utf8')
  assert.match(assets, /focus-visible:opacity-100/, 'MediaCard + button stays visible on keyboard focus')
  assert.match(timeline, /<button className="cc-icon-btn" onClick=\{onClick\} disabled=\{disabled\} aria-label=\{label\}/, 'ToolButton exposes aria-label')
  assert.match(timeline, /aria-label=\{flags\.locked \? 'Unlock lane' : 'Lock lane'\}/, 'LaneGutter exposes aria-label')
})

test('no pre-unslop blue surface, bg-accent/10 washes, or 13px icons remain in AssetBrowser and Inspector', () => {
  const assets = fs.readFileSync(path.join(COMP_DIR, 'AssetBrowser.tsx'), 'utf8')
  const inspector = fs.readFileSync(path.join(COMP_DIR, 'Inspector.tsx'), 'utf8')
  assert.doesNotMatch(assets, /bg-\[#0d1016\]/, 'no blue-tinted TextTab preview surface')
  assert.doesNotMatch(assets, /bg-accent\/10/, 'no tinted bg-accent/10 card wash in AssetBrowser')
  assert.doesNotMatch(inspector, /bg-accent\/10/, 'no tinted bg-accent/10 card wash in Inspector')
  assert.doesNotMatch(inspector, /size=\{13\}/, 'no leftover 13px icons in Inspector')
})

