import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createClip,
  splitAt,
  duplicateClip,
  trimLeft,
  trimRight,
  snapMs,
  snapCandidates,
  fitRect,
  durationMs,
  timecode,
  durationLabel,
  buildPlan,
  buildFfmpegArgs,
  atempoChain,
  sepiaFilter,
  useStudio,
  defaultProject,
  assignLayer,
  clipsOverlap,
  deriveLanes,
  maxVisualLayer,
  minAudioLayer,
  laneEndMs,
  buildGuides,
  snapRect,
  snapAngle,
  combinedFilter,
  applyHoverPreview,
  clampTransitionMs,
  TRANSITION_OPTIONS,
  TRANSITION_MIN_MS,
  TRANSITION_MAX_MS,
  sampleTransition,
  sampleClipTransitions,
  filmstripFrames,
  initialWindowBounds,
  needsPreviewProxy,
  proxyCacheKey,
  buildProxyFfmpegArgs
} from '../tools/.tmp/logic.mjs'

// ---------------------------------------------------------------------------
// format
// ---------------------------------------------------------------------------
test('timecode formats ms as MM:SS.ff', () => {
  assert.equal(timecode(0, 30), '00:00.00')
  assert.equal(timecode(65000, 30), '01:05.00')
  assert.equal(timecode(61500, 30), '01:01.15')
  assert.equal(timecode(3600000, 30), '01:00:00.00')
  assert.equal(durationLabel(4200), '0:04')
})

// ---------------------------------------------------------------------------
// timeline edit logic
// ---------------------------------------------------------------------------
test('createClip fills sensible defaults', () => {
  const c = createClip('text', 'text')
  assert.equal(c.track, 'text')
  assert.equal(c.scale, 1)
  assert.equal(c.speed, 1)
  assert.equal(c.volume, 1)
  assert.deepEqual(c.transitionIn, { type: 'none', durationMs: 500 })
  assert.deepEqual(c.transitionOut, { type: 'none', durationMs: 500 })
  assert.equal(c.adjust.saturation, 1)
})

test('splitAt cuts a clip into two aligned halves', () => {
  const c = createClip('video', 'video', { startMs: 0, durationMs: 4000, trimEndMs: 4000 })
  const res = splitAt([c], c.id, 1000)
  assert.ok(res)
  assert.equal(res.clips.length, 2)
  const [left, right] = res.clips
  assert.equal(left.durationMs, 1000)
  assert.equal(left.trimStartMs, 0)
  assert.equal(right.startMs, 1000)
  assert.equal(right.durationMs, 3000)
  assert.equal(right.trimStartMs, 1000)
  assert.equal(right.id, res.id)
})

test('splitAt refuses cuts outside the clip', () => {
  const c = createClip('video', 'video', { startMs: 0, durationMs: 4000 })
  assert.equal(splitAt([c], c.id, 0), null)
  assert.equal(splitAt([c], c.id, 4000), null)
})

test('trimLeft and trimRight keep source points aligned', () => {
  const c = createClip('video', 'video', { startMs: 1000, durationMs: 2000, trimStartMs: 0, trimEndMs: 2000 })
  const l = trimLeft(c, 1500)
  assert.equal(l.startMs, 1500)
  assert.equal(l.durationMs, 1500)
  assert.equal(l.trimStartMs, 500)
  // cannot extend before the source start
  assert.equal(trimLeft(c, 200).startMs, 1000)

  const r = trimRight(c, 2500)
  assert.equal(r.durationMs, 1500)
  assert.equal(r.trimEndMs, 1500)
})

test('duplicateClip places the copy immediately after', () => {
  const c = createClip('text', 'text', { startMs: 500, durationMs: 3000 })
  const res = duplicateClip([c], c.id)
  assert.ok(res)
  assert.equal(res.clips.length, 2)
  assert.equal(res.clips[1].startMs, 3500)
})

test('snapping picks the nearest edge within the threshold', () => {
  assert.equal(snapMs(990, [1000], 20), 1000)
  assert.equal(snapMs(900, [1000], 20), 900)
  const c = createClip('video', 'video', { startMs: 2000, durationMs: 3000 })
  const cands = snapCandidates([c], null, 1234)
  assert.deepEqual(cands.sort((a, b) => a - b), [0, 1234, 2000, 5000])
})

test('fitRect letterboxes to the frame aspect', () => {
  const r = fitRect(1920, 1080, 1080, 1920)
  assert.equal(Math.round(r.w), 1080)
  assert.equal(Math.round(r.h), 608)
  assert.equal(durationMs([createClip('text', 'text', { startMs: 1000, durationMs: 500 })]), 1500)
})

// ---------------------------------------------------------------------------
// export plan
// ---------------------------------------------------------------------------
const media = [
  { id: 'm1', name: 'clip.mp4', kind: 'video', file: '/tmp/clip.mp4', duration: 8, width: 1920, height: 1080, hasAudio: true, thumb: null }
]

const flags = {
  video: { visible: true, muted: false, locked: false },
  text: { visible: true, muted: false, locked: false },
  audio: { visible: true, muted: false, locked: false }
}

const raster = () => ({ png: 'data:image/png;base64,AAAA', w: 100, h: 40 })

test('buildPlan maps clips to video/audio/overlays', () => {
  const video = createClip('video', 'video', { mediaId: 'm1', startMs: 0, durationMs: 4000, trimEndMs: 4000, volume: 1 })
  const text = createClip('text', 'text', { startMs: 1000, durationMs: 2000, text: 'Hello' })
  const plan = buildPlan(
    { output: '/tmp/out.mp4', ratio: '16:9', fps: 30, backgroundColor: '#000000', clips: [video, text], media, trackFlags: flags, muted: false, crf: 20 },
    { rasterizeText: raster }
  )
  assert.equal(plan.width, 1920)
  assert.equal(plan.height, 1080)
  assert.equal(plan.video.length, 1)
  assert.equal(plan.audio.length, 1)
  assert.equal(plan.overlays.length, 1)
  assert.equal(plan.durationMs, 4000)
})

test('buildPlan honours hidden video and muted audio tracks', () => {
  const video = createClip('video', 'video', { mediaId: 'm1', startMs: 0, durationMs: 4000, trimEndMs: 4000, volume: 1 })
  const hidden = { ...flags, video: { ...flags.video, visible: false } }
  const p1 = buildPlan(
    { output: 'o', ratio: '16:9', fps: 30, backgroundColor: '#000', clips: [video], media, trackFlags: hidden, muted: false, crf: 20 },
    { rasterizeText: raster }
  )
  assert.equal(p1.video.length, 0)
  assert.equal(p1.audio.length, 0)

  const muted = { ...flags, audio: { ...flags.audio, muted: true } }
  const p2 = buildPlan(
    { output: 'o', ratio: '16:9', fps: 30, backgroundColor: '#000', clips: [video], media, trackFlags: muted, muted: false, crf: 20 },
    { rasterizeText: raster }
  )
  assert.equal(p2.video.length, 1)
  assert.equal(p2.audio.length, 1)
})

// ---------------------------------------------------------------------------
// ffmpeg arg builder
// ---------------------------------------------------------------------------
function seg(over = {}) {
  return {
    file: '/tmp/clip.mp4',
    startMs: 0,
    trimStartMs: 0,
    trimEndMs: 4000,
    durationMs: 4000,
    volume: 1,
    speed: 1,
    isImage: false,
    muted: false,
    fadeInMs: 0,
    fadeOutMs: 0,
    brightness: 0,
    contrast: 0,
    saturation: 1,
    hue: 0,
    sepia: 0,
    opacity: 1,
    sw: 1920,
    sh: 1080,
    scale: 1,
    x: 50,
    y: 50,
    rotation: 0,
    transitionIn: { type: 'none', durationMs: 500 },
    transitionOut: { type: 'none', durationMs: 500 },
    ...over
  }
}

test('atempoChain subdivides speeds beyond atempo range', () => {
  assert.deepEqual(atempoChain(1), ['atempo=1.000'])
  assert.deepEqual(atempoChain(2), ['atempo=2.000'])
  assert.deepEqual(atempoChain(3), ['atempo=2.0', 'atempo=1.500'])
  assert.deepEqual(atempoChain(0.25), ['atempo=0.5', 'atempo=0.500'])
})

test('sepiaFilter blends the matrix toward identity', () => {
  assert.match(sepiaFilter(1), /^colorchannelmixer=rr=0\.393/)
  assert.match(sepiaFilter(0), /^colorchannelmixer=rr=1\.000/)
})

test('buildFfmpegArgs emits x264/aac and a filter graph', () => {
  const plan = {
    output: '/tmp/out.mp4',
    width: 1920,
    height: 1080,
    fps: 30,
    durationMs: 4000,
    backgroundColor: '#000000',
    video: [seg()],
    audio: [seg(), seg({ startMs: 1000 })],
    overlays: [],
    muted: false,
    crf: 20
  }
  const args = buildFfmpegArgs(plan, [])
  assert.ok(args.includes('-filter_complex'))
  assert.ok(args.includes('libx264'))
  assert.ok(args.includes('aac'))
  assert.ok(args.includes('-crf'))
  assert.equal(args[args.length - 1], '/tmp/out.mp4')
  const graph = args[args.indexOf('-filter_complex') + 1]
  assert.match(graph, /scale=1920:1080/)
  assert.match(graph, /eq=brightness=0\.000:contrast=1\.000:saturation=1\.000/)
  assert.match(graph, /amix=inputs=2/)
})

test('buildFfmpegArgs applies speed, fades and transitions', () => {
  const plan = {
    output: 'o',
    width: 1080,
    height: 1920,
    fps: 30,
    durationMs: 4000,
    backgroundColor: '#000000',
    video: [seg({ speed: 2, fadeInMs: 500, fadeOutMs: 500, transitionIn: { type: 'fadeBlack', durationMs: 600 } })],
    audio: [],
    overlays: [],
    muted: false,
    crf: 18
  }
  const graph = buildFfmpegArgs(plan, [])[buildFfmpegArgs(plan, []).indexOf('-filter_complex') + 1]
  assert.match(graph, /setpts=\(PTS-STARTPTS\)\/2\.000/)
  assert.match(graph, /fade=t=in:st=0:d=0\.500:alpha=1/)
  assert.match(graph, /fade=t=out:st=3\.500:d=0\.500:alpha=1/)
  assert.match(graph, /c=black/)
})

// ---------------------------------------------------------------------------
// store: undo/redo + save/load
// ---------------------------------------------------------------------------
test('store supports undo/redo and serialize/load round-trip', () => {
  const s = useStudio.getState()
  s.newProject()
  assert.equal(useStudio.getState().clips.length, 0)

  useStudio.getState().addClip(createClip('text', 'text', { startMs: 0, durationMs: 2000, text: 'Hi' }))
  useStudio.getState().setProject({ name: 'My Cut', ratio: '9:16' })
  assert.equal(useStudio.getState().clips.length, 1)
  assert.equal(useStudio.getState().project.name, 'My Cut')

  useStudio.getState().undo()
  assert.equal(useStudio.getState().project.name, defaultProject().name)
  useStudio.getState().redo()
  assert.equal(useStudio.getState().project.name, 'My Cut')

  const json = useStudio.getState().serialize()
  useStudio.getState().newProject()
  assert.equal(useStudio.getState().clips.length, 0)
  assert.ok(useStudio.getState().load(JSON.parse(json)))
  assert.equal(useStudio.getState().clips.length, 1)
  assert.equal(useStudio.getState().project.ratio, '9:16')
  assert.equal(useStudio.getState().clips[0].text, 'Hi')
})

test('store split + duplicate work through the public API', () => {
  useStudio.getState().newProject()
  const c = createClip('video', 'video', { startMs: 0, durationMs: 4000, trimEndMs: 4000 })
  useStudio.getState().addClip(c)
  useStudio.getState().splitClip(c.id, 1000)
  assert.equal(useStudio.getState().clips.length, 2)
  const first = useStudio.getState().clips.find((x) => x.id === c.id)
  assert.ok(first)
  useStudio.getState().duplicate(c.id)
  assert.equal(useStudio.getState().clips.length, 3)
})

// ---------------------------------------------------------------------------
// dynamic layers
// ---------------------------------------------------------------------------
test('clipsOverlap treats shared edges as non-overlapping', () => {
  assert.equal(clipsOverlap({ startMs: 0, durationMs: 1000 }, { startMs: 1000, durationMs: 1000 }), false)
  assert.equal(clipsOverlap({ startMs: 0, durationMs: 1001 }, { startMs: 1000, durationMs: 1000 }), true)
})

test('assignLayer keeps a free layer and promotes on overlap', () => {
  const a = createClip('video', 'video', { id: 'a', startMs: 0, durationMs: 2000, layer: 0 })
  const b = createClip('video', 'video', { id: 'b', startMs: 500, durationMs: 1000, layer: 0 })
  assert.equal(assignLayer([a], b, 0), 1)
  // non-overlapping clip stays where it was asked to land
  const c = createClip('video', 'video', { id: 'c', startMs: 2000, durationMs: 1000, layer: 0 })
  assert.equal(assignLayer([a], c, 0), 0)
  // visual clips are clamped to >= 0
  assert.equal(assignLayer([], createClip('video', 'video', { id: 'd' }), -4), 0)
})

test('assignLayer stacks audio downward from -1', () => {
  const a = createClip('audio', 'audio', { id: 'a', startMs: 0, durationMs: 2000, layer: -1 })
  const b = createClip('audio', 'audio', { id: 'b', startMs: 1000, durationMs: 2000, layer: -1 })
  assert.equal(assignLayer([a], b, -1), -2)
  assert.equal(assignLayer([], createClip('audio', 'audio', { id: 'c' }), 3), -1)
})

test('deriveLanes lists overlays, the main spine and audio lanes', () => {
  const main = createClip('video', 'video', { id: 'm', startMs: 0, durationMs: 2000, layer: 0 })
  const over = createClip('text', 'text', { id: 'o', startMs: 0, durationMs: 2000, layer: 2 })
  const aud = createClip('audio', 'audio', { id: 'a', startMs: 0, durationMs: 2000, layer: -1 })
  const lanes = deriveLanes([main, over, aud])
  assert.deepEqual(
    lanes.map((l) => `${l.kind}:${l.layer}`),
    ['visual:2', 'visual:0', 'audio:-1']
  )
  const only = deriveLanes([main])
  assert.deepEqual(only.map((l) => l.key), ['visual:0'])
  assert.equal(maxVisualLayer([main, over]), 2)
  assert.equal(minAudioLayer([aud]), -1)
  assert.equal(laneEndMs([main, over], 'visual', 2), 2000)
})

test('store auto-promotes overlapping clips and keeps lane flags', () => {
  useStudio.getState().newProject()
  const a = createClip('video', 'video', { startMs: 0, durationMs: 3000, trimEndMs: 3000 })
  useStudio.getState().addClip(a)
  const b = createClip('video', 'video', { startMs: 1000, durationMs: 3000, trimEndMs: 3000 })
  useStudio.getState().addClip(b)
  const clips = useStudio.getState().clips
  assert.equal(clips.find((c) => c.id === a.id).layer, 0)
  assert.equal(clips.find((c) => c.id === b.id).layer, 1)
  useStudio.getState().toggleLaneFlag('visual:1', 'visible')
  assert.equal(useStudio.getState().laneFlags['visual:1'].visible, false)
})

test('v2 projects load as layer 0 (visual) / -1 (audio)', () => {
  useStudio.getState().newProject()
  const ok = useStudio.getState().load({
    format: 'craftcut',
    version: 2,
    project: { name: 'Old', ratio: '16:9', fps: 30, backgroundColor: '#000000' },
    clips: [
      { id: 'v', kind: 'video', track: 'video', mediaId: 'm1', startMs: 0, durationMs: 1000, trimEndMs: 1000, text: '' },
      { id: 'a', kind: 'audio', track: 'audio', mediaId: 'm2', startMs: 0, durationMs: 1000, trimEndMs: 1000, text: '' }
    ],
    trackFlags: flags
  })
  assert.ok(ok)
  const clips = useStudio.getState().clips
  assert.equal(clips.find((c) => c.id === 'v').layer, 0)
  assert.equal(clips.find((c) => c.id === 'a').layer, -1)
  assert.equal(clips.find((c) => c.id === 'v').flipH, false)
  assert.ok(useStudio.getState().laneFlags['visual:0'])
})

// ---------------------------------------------------------------------------
// canvas guides
// ---------------------------------------------------------------------------
test('buildGuides includes centre, edges, thirds and other layers', () => {
  const g = buildGuides(1920, 1080, [{ x: 100, y: 100, w: 200, h: 100 }])
  const xs = g.filter((l) => l.axis === 'x').map((l) => l.pos)
  const ys = g.filter((l) => l.axis === 'y').map((l) => l.pos)
  assert.ok(xs.includes(960) && xs.includes(0) && xs.includes(1920) && xs.includes(640))
  assert.ok(ys.includes(540) && ys.includes(360) && ys.includes(100))
})

test('snapRect snaps the nearest edge and reports hits', () => {
  const guides = buildGuides(1000, 1000, [])
  // The box centre is 7px to the right of the frame centre, so it snaps left.
  const near = snapRect({ x: 457, y: 100, w: 100, h: 100 }, guides, 8)
  assert.equal(Math.round(near.dx), -7)
  const far = snapRect({ x: 250, y: 250, w: 100, h: 100 }, guides, 4)
  assert.equal(far.dx, 0)
  assert.equal(far.dy, 0)
})

test('snapRect aligns to other layers', () => {
  const other = [{ x: 700, y: 0, w: 100, h: 100 }]
  const guides = buildGuides(1000, 1000, other)
  const res = snapRect({ x: 698, y: 420, w: 102, h: 100 }, guides, 6)
  assert.ok(Math.abs(res.dx) <= 6)
})

test('snapAngle snaps to 45° increments within tolerance', () => {
  assert.deepEqual(snapAngle(43, 4), { angle: 45, snapped: true })
  assert.deepEqual(snapAngle(20, 4), { angle: 20, snapped: false })
  assert.equal(snapAngle(-178, 4).angle, -180)
})

// ---------------------------------------------------------------------------
// colour + preview
// ---------------------------------------------------------------------------
test('combinedFilter folds temperature into hue and saturation', () => {
  const neutral = createClip('video', 'video')
  assert.equal(neutral.adjust.temperature, 0)
  const warm = createClip('video', 'video', { adjust: { brightness: 0, contrast: 0, saturation: 1, temperature: 1, filterPreset: 'none' } })
  const cool = createClip('video', 'video', { adjust: { brightness: 0, contrast: 0, saturation: 1, temperature: -1, filterPreset: 'none' } })
  const fw = combinedFilter(warm)
  const fc = combinedFilter(cool)
  assert.ok(fw.hue < 0, 'warm shifts hue toward amber')
  assert.ok(fc.hue > 0, 'cool shifts hue toward cyan')
  assert.ok(fw.saturation > 1)
})

test('applyHoverPreview overrides one clip only', () => {
  const a = createClip('video', 'video', { id: 'a' })
  const b = createClip('video', 'video', { id: 'b' })
  const list = [a, b]
  const next = applyHoverPreview(list, { kind: 'filter', clipId: 'a', preset: 'noir' })
  assert.equal(next.find((c) => c.id === 'a').adjust.filterPreset, 'noir')
  assert.equal(next.find((c) => c.id === 'b').adjust.filterPreset, 'none')
  assert.equal(applyHoverPreview(list, null), list)
})

// ---------------------------------------------------------------------------
// multi-layer export
// ---------------------------------------------------------------------------
test('buildFfmpegArgs orders overlays by layer and applies flips', () => {
  const low = seg({ layer: 0, file: '/tmp/low.mp4' })
  const high = seg({ layer: 2, scale: 0.5, flipH: true, flipV: true })
  const plan = {
    output: 'o',
    width: 1920,
    height: 1080,
    fps: 30,
    durationMs: 4000,
    backgroundColor: '#000000',
    video: [high, low],
    audio: [],
    overlays: [{ png: 'data:image/png;base64,AAAA', layer: 1, x: 10, y: 20, startMs: 0, endMs: 1000 }],
    muted: false,
    crf: 20
  }
  const args = buildFfmpegArgs(plan, ['/tmp/ov0.png'])
  const graph = args[args.indexOf('-filter_complex') + 1]
  // High layer (2) is composited last, so its overlay output is the final base.
  assert.match(graph, /hflip/)
  assert.match(graph, /vflip/)
  const lastOverlay = graph.lastIndexOf('overlay=')
  assert.ok(lastOverlay > graph.indexOf('o0]overlay='), 'layer ordering is ascending')
})

test('buildFfmpegArgs rotates clips with non-zero rotation', () => {
  const plan = {
    output: 'o',
    width: 1080,
    height: 1080,
    fps: 30,
    durationMs: 2000,
    backgroundColor: '#000000',
    video: [seg({ rotation: 90, layer: 0 })],
    audio: [],
    overlays: [],
    muted: false,
    crf: 20
  }
  const graph = buildFfmpegArgs(plan, [])[buildFfmpegArgs(plan, []).indexOf('-filter_complex') + 1]
  assert.match(graph, /rotate=1\.57080/)
  assert.match(graph, /overlay_w\/2/)
})

// ---------------------------------------------------------------------------
// transitions: in + out, custom duration
// ---------------------------------------------------------------------------
test('clampTransitionMs respects the range and half the clip length', () => {
  assert.equal(clampTransitionMs(1000, 5000), 1000)
  assert.equal(clampTransitionMs(50, 5000), TRANSITION_MIN_MS)
  assert.equal(clampTransitionMs(9000, 5000), 2500)
  assert.equal(clampTransitionMs(2000, 2000), 1000)
})

test('limited transition types are exposed for the UI', () => {
  const ids = TRANSITION_OPTIONS.map((t) => t.id)
  assert.deepEqual(ids, ['none', 'fade', 'fadeBlack', 'fadeWhite', 'slideLeft', 'slideRight', 'zoomIn', 'zoomOut'])
})

test('sample transition fades alpha in and out', () => {
  const fadeIn0 = sampleTransition('fade', 1000, 4000, 0, 'in')
  const fadeInEnd = sampleTransition('fade', 1000, 4000, 1000, 'in')
  assert.equal(fadeIn0.alpha, 0)
  assert.equal(fadeInEnd.alpha, 1)
  const fadeOutStart = sampleTransition('fade', 1000, 4000, 3000, 'out')
  const fadeOutEnd = sampleTransition('fade', 1000, 4000, 4000, 'out')
  assert.equal(fadeOutStart.alpha, 1)
  assert.equal(fadeOutEnd.alpha, 0)
})

test('sample transition fadeBlack / fadeWhite produce a wash', () => {
  const black = sampleTransition('fadeBlack', 800, 4000, 0, 'in')
  assert.equal(black.wash, 'black')
  assert.equal(black.washAlpha, 1)
  const white = sampleTransition('fadeWhite', 800, 4000, 4000, 'out')
  assert.equal(white.wash, 'white')
  assert.equal(white.washAlpha, 1)
})

test('sample transition slide and zoom carry motion parameters', () => {
  assert.equal(sampleTransition('slideLeft', 1000, 4000, 0, 'in').offsetX, 1)
  assert.equal(sampleTransition('slideLeft', 1000, 4000, 1000, 'in').offsetX, 0)
  assert.equal(sampleTransition('slideRight', 1000, 4000, 0, 'in').offsetX, -1)
  assert.ok(Math.abs(sampleTransition('zoomIn', 1000, 4000, 0, 'in').scale - 0.6) < 1e-9)
  assert.equal(sampleTransition('zoomIn', 1000, 4000, 1000, 'in').scale, 1)
})

test('sampleClipTransitions combines in and out without overlapping', () => {
  const mid = sampleClipTransitions('fade', 500, 'fade', 500, 4000, 2000)
  assert.equal(mid.alpha, 1)
  const start = sampleClipTransitions('fade', 500, 'none', 500, 4000, 0)
  assert.equal(start.alpha, 0)
  const end = sampleClipTransitions('none', 500, 'fade', 500, 4000, 4000)
  assert.equal(end.alpha, 0)
})

// ---------------------------------------------------------------------------
// filmstrip trim window
// ---------------------------------------------------------------------------
test('filmstripFrames selects the strip window matching the trim range', () => {
  const strip = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']
  const sub = filmstripFrames(strip, 10, 2000, 4000)
  assert.deepEqual(sub, ['s2', 's3'])
  assert.deepEqual(filmstripFrames(strip, 10, 0, 10000), strip)
  assert.deepEqual(filmstripFrames([], 10, 0, 1000), [])
})

// ---------------------------------------------------------------------------
// window bounds (Linux Mint work-area sizing)
// ---------------------------------------------------------------------------
test('initialWindowBounds fills the whole work area', () => {
  const b = initialWindowBounds({ x: 0, y: 24, width: 1920, height: 1056 })
  assert.deepEqual(b, { x: 0, y: 24, width: 1920, height: 1056 })
  const multi = initialWindowBounds({ x: 1920, y: 0, width: 1280, height: 1024 })
  assert.deepEqual(multi, { x: 1920, y: 0, width: 1280, height: 1024 })
})

// ---------------------------------------------------------------------------
// buildPlan + ffmpeg: in/out transitions
// ---------------------------------------------------------------------------
test('buildPlan carries both transitions and the layer', () => {
  const video = createClip('video', 'video', {
    mediaId: 'm1',
    startMs: 0,
    durationMs: 4000,
    trimEndMs: 4000,
    layer: 0,
    transitionIn: { type: 'fade', durationMs: 700 },
    transitionOut: { type: 'slideLeft', durationMs: 900 }
  })
  const plan = buildPlan(
    { output: 'o', ratio: '16:9', fps: 30, backgroundColor: '#000', clips: [video], media, trackFlags: flags, muted: true, crf: 20 },
    { rasterizeText: raster }
  )
  assert.equal(plan.video[0].transitionIn.type, 'fade')
  assert.equal(plan.video[0].transitionIn.durationMs, 700)
  assert.equal(plan.video[0].transitionOut.type, 'slideLeft')
  assert.equal(plan.video[0].transitionOut.durationMs, 900)
})

test('buildFfmpegArgs applies custom in and out transition durations', () => {
  const plan = {
    output: 'o',
    width: 1920,
    height: 1080,
    fps: 30,
    durationMs: 4000,
    backgroundColor: '#000000',
    video: [seg({ transitionIn: { type: 'fade', durationMs: 600 }, transitionOut: { type: 'fade', durationMs: 800 } })],
    audio: [],
    overlays: [],
    muted: true,
    crf: 20
  }
  const graph = buildFfmpegArgs(plan, [])[buildFfmpegArgs(plan, []).indexOf('-filter_complex') + 1]
  assert.match(graph, /fade=t=in:st=0:d=0\.600:alpha=1/)
  assert.match(graph, /fade=t=out:st=3\.200:d=0\.800:alpha=1/)
})

test('buildFfmpegArgs renders slide and zoom transitions as motion filters', () => {
  const slide = {
    output: 'o',
    width: 1280,
    height: 720,
    fps: 30,
    durationMs: 3000,
    backgroundColor: '#000000',
    video: [seg({ transitionIn: { type: 'slideLeft', durationMs: 500 } })],
    audio: [],
    overlays: [],
    muted: true,
    crf: 20
  }
  const sGraph = buildFfmpegArgs(slide, [])[buildFfmpegArgs(slide, []).indexOf('-filter_complex') + 1]
  assert.match(sGraph, /overlay=x='[^']*-overlay_w/)
  const zoom = {
    ...slide,
    video: [seg({ transitionIn: { type: 'zoomIn', durationMs: 500 } })]
  }
  const zGraph = buildFfmpegArgs(zoom, [])[buildFfmpegArgs(zoom, []).indexOf('-filter_complex') + 1]
  assert.match(zGraph, /scale=.*eval=frame/)
})

// ---------------------------------------------------------------------------
// store: copy / cut / paste
// ---------------------------------------------------------------------------
test('copy + paste places a fresh clip at the playhead with properties intact', () => {
  const s = useStudio.getState()
  s.newProject()
  const c = createClip('video', 'video', {
    id: 'cc1',
    startMs: 0,
    durationMs: 2000,
    trimEndMs: 2000,
    x: 31,
    rotation: 45,
    transitionIn: { type: 'fade', durationMs: 400 },
    transitionOut: { type: 'zoomIn', durationMs: 300 }
  })
  s.addClip(c)
  s.select('cc1')
  s.copyClip('cc1')
  s.setPlayhead(500)
  const pasted = useStudio.getState().pasteClip()
  assert.ok(pasted)
  assert.notEqual(pasted.id, 'cc1')
  assert.equal(pasted.startMs, 500)
  assert.equal(pasted.x, 31)
  assert.equal(pasted.rotation, 45)
  assert.equal(pasted.transitionIn.type, 'fade')
  assert.equal(pasted.transitionOut.type, 'zoomIn')
  assert.equal(useStudio.getState().clips.length, 2)
})

test('cut removes the clip but keeps it on the clipboard', () => {
  const s = useStudio.getState()
  s.newProject()
  const c = createClip('text', 'text', { id: 'cx1', startMs: 0, durationMs: 1500, text: 'Cut me' })
  s.addClip(c)
  s.cutClip('cx1')
  assert.equal(useStudio.getState().clips.length, 0)
  assert.ok(useStudio.getState().clipboard)
  assert.equal(useStudio.getState().clipboard.text, 'Cut me')
  useStudio.getState().undo()
  assert.equal(useStudio.getState().clips.length, 1)
})

test('paste over an occupied lane promotes to the next free overlay layer', () => {
  const s = useStudio.getState()
  s.newProject()
  const base = createClip('video', 'video', { id: 'b1', startMs: 0, durationMs: 4000, trimEndMs: 4000, layer: 0 })
  s.addClip(base)
  s.copyClip('b1')
  s.setPlayhead(1000)
  const pasted = useStudio.getState().pasteClip()
  assert.ok(pasted)
  assert.equal(pasted.layer, 1, 'overlapping paste is promoted above the occupied layer')
  assert.equal(useStudio.getState().clips.length, 2, 'existing clip is never overwritten')
})

// ---------------------------------------------------------------------------
// preview proxy (.webm VP8 + Opus for stock Linux Electron)
// ---------------------------------------------------------------------------
test('needsPreviewProxy detects H.264/HEVC/10-bit/MOV and skips native 8-bit WebM', () => {
  assert.equal(needsPreviewProxy({ file: '/a/clip.mp4', hasVideo: true, videoCodec: 'h264', pixFmt: 'yuv420p' }), true)
  assert.equal(needsPreviewProxy({ file: '/a/clip.mov', hasVideo: true, videoCodec: 'hevc', pixFmt: 'yuv420p10le' }), true)
  assert.equal(needsPreviewProxy({ file: '/a/clip.webm', hasVideo: true, videoCodec: 'vp9', pixFmt: 'yuv420p10le' }), true)
  assert.equal(needsPreviewProxy({ file: '/a/clip.webm', hasVideo: true, videoCodec: 'vp8', pixFmt: 'yuv420p' }), false)
  assert.equal(needsPreviewProxy({ file: '/a/clip.webm', hasVideo: true, videoCodec: 'vp9', pixFmt: 'yuv420p' }), false)
  assert.equal(needsPreviewProxy({ file: '/a/photo.png', hasVideo: false }), false)
})

test('proxyCacheKey is deterministic and reacts to file size or mtime changes', () => {
  const k1 = proxyCacheKey('/tmp/a.mp4', 1024, 1700000000000)
  const k2 = proxyCacheKey('/tmp/a.mp4', 1024, 1700000000000)
  const k3 = proxyCacheKey('/tmp/a.mp4', 2048, 1700000000000)
  assert.equal(k1, k2)
  assert.notEqual(k1, k3)
  assert.equal(k1.length, 20)
})

test('buildProxyFfmpegArgs emits fast VP8+Opus WebM args and respects silent clips', () => {
  const withAudio = buildProxyFfmpegArgs('/in.mp4', '/out.webm', true)
  assert.ok(withAudio.includes('libvpx'))
  assert.ok(withAudio.includes('libopus'))
  assert.ok(withAudio.includes('webm'))
  const silent = buildProxyFfmpegArgs('/in.mp4', '/out.webm', false)
  assert.ok(silent.includes('-an'))
  assert.ok(!silent.includes('libopus'))
})

// ---------------------------------------------------------------------------
// store: detachAudio & In/Out export range
// ---------------------------------------------------------------------------
test('detachAudio extracts an audio clip on layer -1 and mutes source video with Undo support', () => {
  const s = useStudio.getState()
  s.newProject()
  const mid = s.addMedia({
    name: 'v.mp4',
    kind: 'video',
    file: '/v.mp4',
    duration: 5,
    width: 1920,
    height: 1080,
    hasAudio: true
  })
  const vc = createClip('video', 'video', {
    id: 'vid1',
    mediaId: mid,
    name: 'v',
    startMs: 1000,
    durationMs: 3000,
    trimStartMs: 500,
    trimEndMs: 3500,
    layer: 0
  })
  s.addClip(vc)
  const detached = useStudio.getState().detachAudio('vid1')
  assert.ok(detached)
  assert.equal(detached.track, 'audio')
  assert.equal(detached.layer, -1)
  assert.equal(detached.startMs, 1000)
  assert.equal(detached.durationMs, 3000)
  assert.equal(detached.trimStartMs, 500)
  const updatedVideo = useStudio.getState().clips.find((c) => c.id === 'vid1')
  assert.equal(updatedVideo.muted, true)
  useStudio.getState().undo()
  assert.equal(useStudio.getState().clips.length, 1)
  assert.equal(useStudio.getState().clips[0].muted, false)
})

test('buildPlan trims and shifts clips cleanly when rangeStartMs and rangeEndMs are set', () => {
  const c1 = createClip('video', 'video', {
    id: 'r1',
    mediaId: 'm1',
    startMs: 0,
    durationMs: 4000,
    trimStartMs: 0,
    trimEndMs: 4000,
    layer: 0
  })
  const c2 = createClip('video', 'video', {
    id: 'r2',
    mediaId: 'm1',
    startMs: 5000,
    durationMs: 3000,
    trimStartMs: 0,
    trimEndMs: 3000,
    layer: 0
  })
  const plan = buildPlan(
    {
      output: 'o',
      ratio: '16:9',
      fps: 30,
      backgroundColor: '#000',
      clips: [c1, c2],
      media,
      trackFlags: flags,
      muted: true,
      crf: 20,
      rangeStartMs: 1000,
      rangeEndMs: 3000
    },
    { rasterizeText: raster }
  )
  assert.equal(plan.durationMs, 2000)
  assert.equal(plan.video.length, 1, 'clips outside the marked range are excluded')
  assert.equal(plan.video[0].startMs, 0)
  assert.equal(plan.video[0].durationMs, 2000)
  assert.equal(plan.video[0].trimStartMs, 1000)
})


