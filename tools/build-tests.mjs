// Bundles the pure logic modules into a single ESM file so Node's built-in
// test runner can exercise TypeScript sources without a transform at runtime.
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

await build({
  entryPoints: [path.join(root, 'tests/entry.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: path.join(root, 'tools/.tmp/logic.mjs'),
  alias: { '@': path.join(root, 'src/renderer/src') },
  logLevel: 'warning'
})
console.log('built tests/entry.ts -> tools/.tmp/logic.mjs')
