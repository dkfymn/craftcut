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
  defaultProject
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
  assert.deepEqual(c.transitionIn, { kind: 'none', durationMs: 500 })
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
    transitionIn: { kind: 'none', durationMs: 500 },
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
    video: [seg({ speed: 2, fadeInMs: 500, fadeOutMs: 500, transitionIn: { kind: 'fadeBlack', durationMs: 600 } })],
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
