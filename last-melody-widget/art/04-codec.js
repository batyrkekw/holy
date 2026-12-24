// ═══════════════════════════════════════════════════════════════════════════
//  04 · CODEC — base64, PNG-кодер, PNG-декодер
// ═══════════════════════════════════════════════════════════════════════════

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes) {
  const parts = [];
  let chunk = '';
  const n = bytes.length;
  for (let i = 0; i < n; i += 3) {
    const v = (bytes[i] << 16) | ((i + 1 < n ? bytes[i + 1] : 0) << 8) | (i + 2 < n ? bytes[i + 2] : 0);
    chunk += B64[v >> 18] + B64[(v >> 12) & 63] + (i + 1 < n ? B64[(v >> 6) & 63] : '=') + (i + 2 < n ? B64[v & 63] : '=');
    if (chunk.length > 4096) {
      parts.push(chunk);
      chunk = '';
    }
  }
  parts.push(chunk);
  return parts.join('');
}

const B64_REVERSE = (() => {
  const t = new Uint8Array(128);
  for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

function base64ToBytes(text) {
  let n = text.length;
  while (n > 0 && text[n - 1] === '=') n--;
  const out = new Uint8Array(Math.floor((n * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < n; i++) {
    acc = ((acc << 6) | B64_REVERSE[text.charCodeAt(i) & 127]) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 255;
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

/** Пишет поток DEFLATE с фиксированными кодами Хаффмана. */
class DeflateWriter {
  constructor() {
    this.out = [];
    this.acc = 0;
    this.bits = 0;
    this.put(1, 1); // последний блок
    this.put(1, 2); // фиксированный Хаффман
  }

  put(value, count) {
    this.acc |= value << this.bits;
    this.bits += count;
    while (this.bits >= 8) {
      this.out.push(this.acc & 255);
      this.acc >>>= 8;
      this.bits -= 8;
    }
  }

  huff(code, count) {
    let r = 0;
    for (let i = 0; i < count; i++) r |= ((code >> i) & 1) << (count - 1 - i);
    this.put(r, count);
  }

  symbol(s) {
    if (s < 144) this.huff(48 + s, 8);
    else if (s < 256) this.huff(400 + s - 144, 9);
    else if (s < 280) this.huff(s - 256, 7);
    else this.huff(192 + s - 280, 8);
  }

  match(length, distance) {
    while (length > 0) {
      let n = Math.min(258, length);
      if (length - n > 0 && length - n < 3) n -= 3;
      let i = LENGTH_BASE.length - 1;
      while (LENGTH_BASE[i] > n) i--;
      this.symbol(257 + i);
      if (LENGTH_EXTRA[i]) this.put(n - LENGTH_BASE[i], LENGTH_EXTRA[i]);
      let d = DIST_BASE.length - 1;
      while (DIST_BASE[d] > distance) d--;
      this.huff(d, 5);
      if (DIST_EXTRA[d]) this.put(distance - DIST_BASE[d], DIST_EXTRA[d]);
      length -= n;
    }
  }

  finish() {
    this.symbol(256);
    if (this.bits > 0) this.put(0, 8 - this.bits);
    return this.out;
  }
}

/**
 * Кодирует поверхность в индексный PNG с целочисленным увеличением.
 * Повторы строк и пикселей уходят в LZ-ссылки, поэтому увеличение
 * почти не стоит ни времени, ни памяти.
 */
function encodePng(surface, scale) {
  const k = Math.max(1, Math.floor(scale || 1));
  const { w, h, px } = surface;
  const W = w * k;
  const stride = W + 1;
  const z = new DeflateWriter();
  let a = 1;
  let b = 0;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const same = y > 0 && (() => {
      for (let x = 0; x < w; x++) if (px[row + x] !== px[row - w + x]) return false;
      return true;
    })();
    if (same) {
      z.match(stride * k, stride);
    } else {
      z.symbol(0);
      let x = 0;
      while (x < w) {
        const v = px[row + x];
        let n = 1;
        while (x + n < w && px[row + x + n] === v) n++;
        const run = n * k;
        z.symbol(v);
        if (run - 1 >= 3) z.match(run - 1, 1);
        else for (let i = 1; i < run; i++) z.symbol(v);
        x += n;
      }
      if (k > 1) z.match(stride * (k - 1), stride);
    }
    // Adler-32 считается по логическим пикселям сразу для всей строки.
    for (let r = 0; r < k; r++) {
      b = (b + a) % 65521;
      for (let x = 0; x < w; x++) {
        const v = px[row + x];
        b += k * a + (v * k * (k + 1)) / 2;
        a += v * k;
        if ((x & 63) === 63) {
          a %= 65521;
          b %= 65521;
        }
      }
      a %= 65521;
      b %= 65521;
    }
  }

  const body = z.finish();
  const out = [137, 80, 78, 71, 13, 10, 26, 10];
  const u32 = (v) => out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const chunk = (type, data) => {
    u32(data.length);
    let crc = -1;
    const feed = (v) => {
      out.push(v);
      crc = CRC_TABLE[(crc ^ v) & 255] ^ (crc >>> 8);
    };
    for (let i = 0; i < 4; i++) feed(type.charCodeAt(i));
    for (let i = 0; i < data.length; i++) feed(data[i]);
    u32(~crc);
  };
  const H = h * k;
  chunk('IHDR', [W >>> 24, (W >>> 16) & 255, (W >>> 8) & 255, W & 255, H >>> 24, (H >>> 16) & 255, (H >>> 8) & 255, H & 255, 8, 3, 0, 0, 0]);
  const plte = [];
  for (const c of PALETTE) plte.push(c[0], c[1], c[2]);
  chunk('PLTE', plte);
  body.unshift(0x78, 0x01);
  body.push((b >>> 8) & 255, b & 255, (a >>> 8) & 255, a & 255);
  chunk('IDAT', body);
  chunk('IEND', []);
  return out;
}

function buildHuffman(lengths) {
  const count = new Uint16Array(16);
  for (const l of lengths) count[l]++;
  count[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
  const symbols = new Uint16Array(lengths.length);
  for (let i = 0; i < lengths.length; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i;
  return { count, symbols };
}

function inflate(src, start, size) {
  const out = new Uint8Array(size);
  let pos = start;
  let acc = 0;
  let bits = 0;
  let o = 0;
  const get = (n) => {
    while (bits < n) {
      if (pos >= src.length) throw new Error('PNG: поток данных обрывается');
      acc |= src[pos++] << bits;
      bits += 8;
    }
    const v = acc & ((1 << n) - 1);
    acc >>>= n;
    bits -= n;
    return v;
  };
  const decode = (t) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= get(1);
      const c = t.count[len];
      if (code - c < first) return t.symbols[index + code - first];
      index += c;
      first = (first + c) << 1;
      code <<= 1;
    }
    throw new Error('PNG: неверный код Хаффмана');
  };
  let last = false;
  while (!last && o < size) {
    last = get(1) === 1;
    const type = get(2);
    if (type === 0) {
      acc = 0;
      bits = 0;
      const n = src[pos] | (src[pos + 1] << 8);
      pos += 4;
      for (let i = 0; i < n && o < size; i++) out[o++] = src[pos++];
      continue;
    }
    if (type === 3) throw new Error('PNG: неизвестный тип блока');
    let lit;
    let dist;
    if (type === 1) {
      const l = [];
      for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
      lit = buildHuffman(l);
      dist = buildHuffman(new Array(30).fill(5));
    } else {
      const nl = get(5) + 257;
      const nd = get(5) + 1;
      const nc = get(4) + 4;
      const order = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
      const cl = new Array(19).fill(0);
      for (let i = 0; i < nc; i++) cl[order[i]] = get(3);
      const ct = buildHuffman(cl);
      const l = [];
      while (l.length < nl + nd) {
        const s = decode(ct);
        if (s < 16) l.push(s);
        else {
          const v = s === 16 ? l[l.length - 1] : 0;
          let n = s === 16 ? 3 + get(2) : s === 17 ? 3 + get(3) : 11 + get(7);
          while (n--) l.push(v);
        }
      }
      lit = buildHuffman(l.slice(0, nl));
      dist = buildHuffman(l.slice(nl, nl + nd));
    }
    for (;;) {
      const s = decode(lit);
      if (s === 256) break;
      if (s < 256) {
        out[o++] = s;
        continue;
      }
      const n = LENGTH_BASE[s - 257] + get(LENGTH_EXTRA[s - 257]);
      const ds = decode(dist);
      const d = DIST_BASE[ds] + get(DIST_EXTRA[ds]);
      if (d > o) throw new Error('PNG: ссылка за пределы данных');
      for (let i = 0; i < n && o < size; i++, o++) out[o] = out[o - d];
    }
  }
  return out;
}

/** Разбирает PNG, который iOS отдаёт через Data.fromPNG(). Возвращает {w, h, rgb}. */
function decodePng(bytes) {
  const u32 = (p) => ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
  if (bytes[0] !== 137 || bytes[1] !== 80) throw new Error('PNG: неверная сигнатура');
  let p = 8;
  let w = 0;
  let h = 0;
  let depth = 8;
  let type = 6;
  let palette = null;
  const idat = [];
  while (p + 8 <= bytes.length) {
    const len = u32(p);
    const name = String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]);
    const d = p + 8;
    if (name === 'IHDR') {
      w = u32(d);
      h = u32(d + 4);
      depth = bytes[d + 8];
      type = bytes[d + 9];
      if (bytes[d + 12]) throw new Error('PNG: чересстрочный формат не поддержан');
    } else if (name === 'PLTE') {
      palette = bytes.slice(d, d + len);
    } else if (name === 'IDAT') {
      for (let i = 0; i < len; i++) idat.push(bytes[d + i]);
    } else if (name === 'IEND') break;
    p = d + len + 4;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels || (depth !== 8 && depth !== 16)) throw new Error('PNG: неподдержанный формат цвета');
  const bpc = depth / 8;
  const bpp = channels * bpc;
  const stride = w * bpp;
  const raw = inflate(idat, 2, (stride + 1) * h);
  const rgb = new Uint8Array(w * h * 3);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const base = y * (stride + 1);
    const filter = raw[base];
    const line = raw.subarray(base + 1, base + 1 + stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      if (filter === 1) line[i] += a;
      else if (filter === 2) line[i] += b;
      else if (filter === 3) line[i] += (a + b) >> 1;
      else if (filter === 4) {
        const c = i >= bpp ? prev[i - bpp] : 0;
        const q = a + b - c;
        const pa = Math.abs(q - a);
        const pb = Math.abs(q - b);
        const pc = Math.abs(q - c);
        line[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    }
    for (let x = 0; x < w; x++) {
      const s = x * bpp;
      const t = (y * w + x) * 3;
      if (type === 3) {
        for (let c = 0; c < 3; c++) rgb[t + c] = palette[line[s] * 3 + c];
      } else {
        const gray = type === 0 || type === 4;
        const alpha = type === 6 ? line[s + 3 * bpc] / 255 : type === 4 ? line[s + bpc] / 255 : 1;
        for (let c = 0; c < 3; c++) rgb[t + c] = line[s + (gray ? 0 : c * bpc)] * alpha;
      }
    }
    prev = line;
  }
  return { w, h, rgb };
}
