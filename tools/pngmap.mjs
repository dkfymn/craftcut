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

const COLS = 100
const ROWS = 49
const cw = Math.floor(w / COLS)
const rh = Math.floor(h / ROWS)
const ramp = ' .:-=+*#%@'
console.log('map ' + w + 'x' + h + '  cell ' + cw + 'x' + rh)
const header = []
for (let c = 0; c < COLS; c++) header.push(c % 10 === 0 ? String((c * cw / 100) | 0).slice(-1) : ' ')
console.log('     ' + header.join(''))
for (let r = 0; r < ROWS; r++) {
  let row = ''
  for (let c = 0; c < COLS; c++) {
    let sum = 0
    let n = 0
    for (let y = r * rh; y < (r + 1) * rh; y += 3) {
      for (let x = c * cw; x < (c + 1) * cw; x += 3) {
        const q = px(x, y)
        sum += 0.299 * q[0] + 0.587 * q[1] + 0.114 * q[2]
        n++
      }
    }
    const lum = sum / n
    row += ramp[Math.min(ramp.length - 1, Math.floor((lum / 60) * (ramp.length - 1)))]
  }
  console.log(String(r * rh).padStart(4) + ' ' + row)
}
