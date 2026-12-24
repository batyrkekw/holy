// ═══════════════════════════════════════════════════════════════════════════
//  05 · TEXT
// ═══════════════════════════════════════════════════════════════════════════

const FONTS = (() => {
  const fonts = {};
  for (const name of Object.keys(FONT_DATA)) {
    const src = FONT_DATA[name];
    const bytes = base64ToBytes(src.data);
    const glyphs = {};
    let p = 0;
    for (const ch of src.chars) {
      const w = bytes[p];
      const h = bytes[p + 1];
      const g = { w, h, left: bytes[p + 2] - 16, advance: bytes[p + 3], rise: bytes[p + 4] - 16, dots: [] };
      p += 5;
      for (let i = 0; i < w * h; i++) {
        if (bytes[p + (i >> 3)] & (128 >> (i & 7))) g.dots.push(i % w, Math.floor(i / w));
      }
      p += Math.ceil((w * h) / 8);
      glyphs[ch] = g;
    }
    fonts[name] = { glyphs, space: src.space, ascent: src.ascent, descent: src.descent };
  }
  return fonts;
})();

const LETTER_TWINS = { є: 'е', ї: 'і', ґ: 'г', Є: 'Е', Ї: 'І', Ґ: 'Г', '‑': '-', '−': '-', '´': "'", '`': "'", '×': 'x' };

/**
 * Знаки, которых нет в растровых шрифтах (иероглифы, грузинский, эмодзи),
 * рисуются системным шрифтом iOS и превращаются в те же пиксели.
 */
const systemGlyph = (() => {
  const memo = {};
  return (ch) => {
    if (memo[ch]) return memo[ch];
    let glyph = { w: 5, h: 7, left: 1, advance: 7, rise: 8, dots: [] };
    for (let x = 0; x < 5; x++) glyph.dots.push(x, 0, x, 6);
    for (let y = 1; y < 6; y++) glyph.dots.push(0, y, 4, y);
    try {
      const size = 16;
      const ctx = new DrawContext();
      ctx.size = new Size(size, size);
      ctx.respectScreenScale = false;
      ctx.opaque = true;
      ctx.setFillColor(new Color('#000000'));
      ctx.fillRect(new Rect(0, 0, size, size));
      ctx.setTextColor(new Color('#ffffff'));
      ctx.setFont(Font.systemFont(11));
      ctx.drawTextInRect(ch, new Rect(1, 0, size - 1, size));
      const img = decodePng(Data.fromPNG(ctx.getImage()).getBytes());
      const dots = [];
      let x0 = 99;
      let x1 = -1;
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          if (img.rgb[(y * img.w + x) * 3 + 1] < 105) continue;
          dots.push(x, y);
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
        }
      }
      if (x1 >= 0) {
        for (let i = 0; i < dots.length; i += 2) dots[i] -= x0;
        glyph = { w: x1 - x0 + 1, h: img.h, left: 0, advance: x1 - x0 + 3, rise: 11, dots };
      }
    } catch (e) {
      // Остаётся рамка-заместитель.
    }
    memo[ch] = glyph;
    return glyph;
  };
})();

function glyphsOf(font, text) {
  const out = [];
  for (const raw of String(text)) {
    if (/\s/.test(raw)) {
      out.push(null);
      continue;
    }
    if (/[\u200b-\u200f\ufe00-\ufe0f\u0300-\u036f]/.test(raw)) continue;
    let ch = LETTER_TWINS[raw] || raw;
    if (!font.glyphs[ch]) {
      const bare = ch.normalize('NFD')[0];
      if (font.glyphs[bare]) ch = bare;
    }
    out.push(font.glyphs[ch] || FONTS.bold.glyphs[ch] || systemGlyph(ch));
  }
  return out;
}

function textWidth(fontName, text, spacing) {
  const font = FONTS[fontName];
  let w = 0;
  for (const g of glyphsOf(font, text)) w += (g ? g.advance : font.space) + (spacing || 0);
  return Math.max(0, w - (spacing || 0));
}

function ellipsize(fontName, text, maxWidth) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (textWidth(fontName, clean) <= maxWidth) return clean;
  const chars = Array.from(clean);
  while (chars.length && textWidth(fontName, chars.join('') + '…') > maxWidth) chars.pop();
  return chars.join('').trimEnd() + '…';
}

function wrapText(fontName, text, maxWidth, maxLines) {
  const lines = [];
  for (const paragraph of String(text || '').split(/\n/)) {
    let line = '';
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(fontName, next) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      // Слово длиннее строки режется по буквам.
      while (textWidth(fontName, word) > maxWidth) {
        const chars = Array.from(word);
        let n = chars.length;
        while (n > 1 && textWidth(fontName, chars.slice(0, n).join('')) > maxWidth) n--;
        lines.push(chars.slice(0, n).join(''));
        word = chars.slice(n).join('');
      }
      line = word;
    }
    lines.push(line);
  }
  if (maxLines && lines.length > maxLines) {
    const rest = lines.slice(maxLines - 1).join(' ');
    return [...lines.slice(0, maxLines - 1), ellipsize(fontName, rest, maxWidth)];
  }
  return lines;
}

/**
 * Рисует строку; y — базовая линия.
 * options: align 'left' | 'center' | 'right', shadow — индекс цвета, spacing,
 * top — второй цвет: буквы получают двухтоновую «кованую» заливку.
 */
function drawText(surface, fontName, text, x, y, color, options) {
  const o = options || {};
  const font = FONTS[fontName];
  const glyphs = glyphsOf(font, text);
  const spacing = o.spacing || 0;
  if (o.align) {
    const w = textWidth(fontName, text, spacing);
    x = o.align === 'center' ? Math.round(x - w / 2) : x - w;
  }
  const mid = -Math.round(font.ascent * 0.45);
  const passes = o.shadow === undefined ? [0] : [1, 0];
  for (const pass of passes) {
    let cx = x + pass;
    for (const g of glyphs) {
      if (!g) {
        cx += font.space + spacing;
        continue;
      }
      for (let i = 0; i < g.dots.length; i += 2) {
        const dy = g.dots[i + 1] - g.rise;
        const c = pass ? o.shadow : o.top !== undefined && dy < mid ? o.top : color;
        surface.set(cx + g.left + g.dots[i], y + pass + dy, c);
      }
      cx += g.advance + spacing;
    }
  }
  return x;
}
