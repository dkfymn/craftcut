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

console.log('image', w + 'x' + h)
const rowY = Math.floor(h * 0.45)
let line = ''
for (let x = 0; x < w; x += 80) line += ' ' + x + ':' + hex(px(x, rowY))
console.log('row y=' + rowY + ':' + line)

const seams = []
for (let x = 120; x < w - 120; x++) {
  let m0 = 0
  let m1 = 0
  let m2 = 0
  for (let y = 60; y < 600; y += 7) {
    const a = px(x - 1, y)
    const b = px(x, y)
    const c = px(x + 1, y)
    m0 += a[0] + a[1] + a[2]
    m1 += b[0] + b[1] + b[2]
    m2 += c[0] + c[1] + c[2]
  }
  if (Math.abs(m1 - m0) > 4000 && Math.abs(m1 - m2) > 4000) seams.push(x)
}
console.log('vertical seams:', seams.slice(0, 40).join(','))

const hseam = []
for (let y = 470; y < h - 10; y++) {
  let m0 = 0
  let m1 = 0
  for (let x = 140; x < w - 140; x += 9) {
    const a = px(x, y - 1)
    const b = px(x, y)
    m0 += a[0] + a[1] + a[2]
    m1 += b[0] + b[1] + b[2]
  }
  if (Math.abs(m1 - m0) > 3000) hseam.push(y)
}
console.log('horizontal seams:', hseam.slice(0, 40).join(','))
console.log(
  'corners tl',
  hex(px(4, 4)),
  'tr',
  hex(px(w - 5, 4)),
  'bl',
  hex(px(4, h - 5)),
  'br',
  hex(px(w - 5, h - 5))
)
