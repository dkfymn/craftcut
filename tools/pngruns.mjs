import fs from 'node:fs'
import zlib from 'node:zlib'

const buf = fs.readFileSync(process.argv[2])
let p = 8
let w = 0
let h = 0
let ct = 0
const idat = []
while (p < buf.length) {
  const len = buf.readUInt32BE(p)
  const type = buf.toString('ascii', p + 4, p + 8)
  const data = buf.subarray(p + 8, p + 8 + len)
  if (type === 'IHDR') {
    w = data.readUInt32BE(0)
    h = data.readUInt32BE(4)
    ct = data[9]
  }
  if (type === 'IDAT') idat.push(data)
  p += 12 + len
}
const raw = zlib.inflateSync(Buffer.concat(idat))
const bpp = ct === 6 ? 4 : 3
const stride = w * bpp
const out = Buffer.alloc(h * stride)
let prev = Buffer.alloc(stride)
for (let y = 0; y < h; y++) {
  const ft = raw[y * (stride + 1)]
  const line = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride)
  const cur = Buffer.alloc(stride)
  for (let x = 0; x < stride; x++) {
    const a = x >= bpp ? cur[x - bpp] : 0
    const b = prev[x]
    const c = x >= bpp ? prev[x - bpp] : 0
    let v = line[x]
    if (ft === 1) v = (v + a) & 255
    else if (ft === 2) v = (v + b) & 255
    else if (ft === 3) v = (v + ((a + b) >> 1)) & 255
    else if (ft === 4) {
      const pa = Math.abs(b - c)
      const pb = Math.abs(a - c)
      const pc = Math.abs(a + b - 2 * c)
      const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      v = (v + pr) & 255
    }
    cur[x] = v
  }
  cur.copy(out, y * stride)
  prev = cur
}
const px = (x, y) => {
  const i = y * stride + x * bpp
  return [out[i], out[i + 1], out[i + 2]]
}
const hex = (c) => c.map((v) => v.toString(16).padStart(2, '0')).join('')

// most common colour in a rectangle
function dominant(x0, y0, x1, y1) {
  const tally = new Map()
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const k = hex(px(x, y))
      tally.set(k, (tally.get(k) || 0) + 1)
    }
  }
  const rows = [...tally.entries()].sort((a, b) => b[1] - a[1])
  const total = rows.reduce((s, r) => s + r[1], 0)
  return rows.slice(0, 3).map((r) => r[0] + ' x' + r[1] + '/' + total).join('  ')
}

console.log('== regions (dominant colours) ==')
const regions = [
  ['topbar', 600, 4, 900, 36],
  ['leftpanel', 20, 300, 260, 600],
  ['centre', 600, 300, 1000, 600],
  ['right 1300-1400', 1300, 300, 1400, 600],
  ['right 1400-1500', 1400, 300, 1500, 600],
  ['right 1500-1600', 1500, 300, 1598, 600],
  ['timeline', 600, 850, 900, 930],
  ['footer', 600, 950, 900, 978],
]
for (const [name, x0, y0, x1, y1] of regions) console.log(name.padEnd(18), dominant(x0, y0, x1, y1))

console.log('== row scan y=400: colour runs ==')
let last = null
for (let x = 0; x < w; x++) {
  const c = hex(px(x, 400))
  if (c !== last) {
    console.log('  x=' + String(x).padStart(4) + ' ' + c)
    last = c
  }
}
