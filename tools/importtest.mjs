// importtest.mjs - drives the shipped lib/import.ts against a stubbed
// window.craftcut (probe + thumbnail), exactly as MediaPool/Timeline/App do.
// Pure Node: no Electron, no window. Nothing outside app/tools/.tmp is written.
import { build } from 'esbuild'
import path from 'node:path'
import fs from 'node:fs'

const HERE = path.dirname(new URL(import.meta.url).pathname)
const TMP = path.join(HERE, '.tmp')
fs.mkdirSync(TMP, { recursive: true })

const bundle = await build({
  entryPoints: [path.join(HERE, '..', 'src', 'renderer', 'src', 'lib', 'import.ts')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  alias: {
    react: path.join(HERE, 'stubs', 'react.js')
  },
  plugins: [{
    name: 'shared-store',
    setup(build) {
      build.onResolve({ filter: /store/ }, (args) => {
        if (args.kind === 'entry-point') return null
        return { path: path.join(TMP, 'store.mjs'), external: true }
      })
      build.onLoad({ filter: /store\.mjs$/ }, async (args) => {
        const src = await import('node:fs').then((fs) =>
          fs.promises.readFile(args.path, 'utf8')
        )
        return { contents: src, loader: 'js', resolveDir: TMP }
      })
    }
  }]
})

const body = bundle.outputFiles[0].text
const probeCalls = []
const thumbCalls = []
const win = {
  craftcut: {
    async probe(file) {
      probeCalls.push(file)
      return { ok: true, duration: 4, width: 640, height: 360, hasVideo: true, hasAudio: true }
    },
    async thumbnail(file, at) {
      thumbCalls.push([file, at])
      return 'data:image/png;base64,AAAA'
    }
  }
}

const module = { exports: {} }
new Function('module', 'exports', 'require', 'window', body)(
  module,
  module.exports,
  (m) => {
    throw new Error('unexpected require ' + m)
  },
  win
)
const { importFiles } = module.exports

const useStore = (await import(path.join(TMP, 'store.mjs'))).useStudio
const events = []
const videos = [
  { path: path.join(HERE, 'a.mp4'), name: 'a.mp4', size: 1 },
  { path: path.join(HERE, 'b.mp3'), name: 'b.mp3', size: 1 },
  { path: path.join(HERE, 'c.png'), name: 'c.png', size: 1 }
]

await importFiles(videos, (m) => events.push('status ' + m))
const st = useStore.getState()
console.log('imported ' + st.clips.length + ' clips')
console.log('tracks ' + st.clips.map((c) => c.track).join(','))
console.log('names ' + st.clips.map((c) => c.name).join(','))
console.log('probe calls ' + probeCalls.length + '  thumbnail calls ' + thumbCalls.length)
console.log('status messages ' + events.length + ' last=' + events[events.length - 1])
useStore.getState().undo()
console.log('after undo ' + useStore.getState().clips.length + ' clips')

// A drop-style import: File objects that carry an Electron .path.
const dropped = [
  { path: path.join(HERE, 'd.mp4'), name: 'd.mp4', size: 1 },
  { path: path.join(HERE, 'e.wav'), name: 'e.wav', size: 1 }
]
await importFiles(dropped, () => {})
console.log('after drop import ' + useStore.getState().clips.map((c) => c.track + ':' + c.name).join(' '))

// Files with no .path (browser mode) must be skipped, not crash.
await importFiles([{ name: 'f.mp4', size: 1 }], (m) => events.push('skip ' + m))
console.log('after pathless import ' + useStore.getState().clips.length + ' clips')

console.log('\nDONE')