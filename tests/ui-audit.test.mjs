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
