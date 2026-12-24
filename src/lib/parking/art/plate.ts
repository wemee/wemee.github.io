/** 鋅製字模：外面一個框，裡面幾串鐵片可以上下滑，每片挖了一個字。單位都是裝置像素 */
import { createRng } from '@/lib/kit/rng';
import { layoutLabel, type Box } from '../layout';
import { advance, canvas, letterMask, type Ctx } from './letters';

export interface Glyph extends Box { ch: string }

const sheets = new Map<string, HTMLCanvasElement>();

/** 用過很多次的鋅板：髮絲紋、刮痕 */
function sheet(w: number, h: number, scale: number): HTMLCanvasElement {
  const key = `${Math.round(w)}/${Math.round(h)}`;
  let made = sheets.get(key);
  if (made) return made;
  if (sheets.size > 24) sheets.clear();
  made = canvas(w, h);
  const g = made.getContext('2d')!;
  const rng = createRng(key);
  const base = g.createLinearGradient(0, 0, w * 0.6, h);
  base.addColorStop(0, '#dcdbd6');
  base.addColorStop(0.5, '#cbcac6');
  base.addColorStop(1, '#b9b8b7');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / (190 * scale * scale); i++) {
    g.fillStyle = rng.chance(0.55) ? `rgba(255,255,255,${rng.next() * 0.16})` : `rgba(52,50,68,${rng.next() * 0.07})`;
    g.fillRect(rng.next() * w - 20 * scale, rng.next() * h, (10 + rng.next() * 70) * scale, 0.7 * scale);
  }
  // 沒擦乾淨的舊漆，白的和黃的
  for (let i = 0; i < 26; i++) {
    g.fillStyle = rng.chance(0.75) ? `rgba(250,248,240,${0.25 + rng.next() * 0.5})` : `rgba(255,198,26,${0.25 + rng.next() * 0.5})`;
    g.beginPath();
    g.arc(rng.next() * w, rng.next() * h, (0.5 + rng.next() ** 3 * 2.4) * scale, 0, 7);
    g.fill();
  }
  sheets.set(key, made);
  return made;
}

/** 一片字模裡的字放哪：單行、置中、留邊 */
export function glyphsIn(text: string, w: number, h: number): Glyph[] {
  const px = Math.min(w * 0.09, h * 0.07), py = h * 0.07;
  if (text.length === 1) {
    // 並排的四串要一樣高，胖的字自己縮窄
    const high = Math.min(h - py * 2, (2.3 * (w - px * 2)) / advance('0')), wide = Math.min(w - px * 2, advance(text) * high);
    return [{ ch: text, x: (w - wide) / 2, y: (h - high) / 2, w: wide, h: high }];
  }
  return layoutLabel(text, { x: px, y: py, w: w - px * 2, h: h - py * 2 }, advance).map(({ ch, x, y, w: cw, h: chh }) => ({ ch, x, y, w: cw, h: chh }));
}

const tiles = new Map<string, HTMLCanvasElement>();
export const forgetTiles = () => tiles.clear();

/** 一片字模。沒有字的那片用油性筆寫著它是什麼（樓、區、號） */
export function tile(id: string, w: number, h: number, scale: number, glyphs: Glyph[], hint = ''): HTMLCanvasElement {
  const key = `${id}/${Math.round(w)}/${Math.round(h)}/${hint}`;
  let made = tiles.get(key);
  if (made) return made;
  if (tiles.size > 160) tiles.clear();
  made = canvas(w, h);
  const g = made.getContext('2d')!;
  g.drawImage(sheet(w, h, scale), 0, 0);

  const letters = (dx: number, dy: number, color?: string) => {
    const layer = canvas(w, h);
    const l = layer.getContext('2d')!;
    for (const c of glyphs) {
      const { mask, pad } = letterMask(c.ch, c.w, c.h);
      l.drawImage(mask, Math.round(c.x) - pad + dx, Math.round(c.y) - pad + dy);
    }
    if (color) { l.globalCompositeOperation = 'source-in'; l.fillStyle = color; l.fillRect(0, 0, w, h); }
    return layer;
  };
  if (glyphs.length) {
    // 切口有厚度：左上暗、右下亮
    g.drawImage(letters(-1.1 * scale, -1.2 * scale, 'rgba(70,68,86,.75)'), 0, 0);
    g.drawImage(letters(1.5 * scale, 1.7 * scale, 'rgba(255,255,255,.95)'), 0, 0);
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(letters(0, 0), 0, 0);
    g.globalCompositeOperation = 'source-over';
  } else if (hint) {
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(-0.05);
    g.fillStyle = 'rgba(44,42,60,.82)';
    g.font = `900 ${Math.min(w * 0.46, h * 0.3, 46 * scale)}px 'Tool Black', 'PingFang TC', 'Noto Sans TC', sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(hint, 0, 0);
    g.restore();
  }
  // 片與片之間的縫
  g.lineWidth = 1.4 * scale;
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.strokeRect(0.7 * scale, 0.7 * scale, w + scale, h + scale);
  g.strokeStyle = 'rgba(34,32,48,.6)';
  g.strokeRect(-0.7 * scale, -0.7 * scale, w + 0.4 * scale, h + 0.4 * scale);
  tiles.set(key, made);
  return made;
}

/** 框：中間是空的，四角有鉚釘，連影子一起。windows 是每一串的開口，座標相對於框的左上角 */
export function drawFrame(g: Ctx, w: number, h: number, rim: number, windows: Box[], scale: number, arrows: boolean) {
  g.save();
  g.shadowColor = 'rgba(6,5,12,.75)';
  g.shadowBlur = 20 * scale;
  g.shadowOffsetX = 5 * scale;
  g.shadowOffsetY = 9 * scale;
  const metal = g.createLinearGradient(0, 0, w * 0.5, h);
  metal.addColorStop(0, '#a9a8ad');
  metal.addColorStop(0.5, '#8d8c93');
  metal.addColorStop(1, '#77767f');
  g.fillStyle = metal;
  g.beginPath();
  g.roundRect(0, 0, w, h, 7 * scale);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 1.3 * scale;
  g.beginPath();
  g.roundRect(0.8 * scale, 0.8 * scale, w - 1.6 * scale, h - 1.6 * scale, 6.4 * scale);
  g.stroke();

  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const cx = x ? w - rim * 0.52 : rim * 0.52, cy = y ? h - rim * 0.52 : rim * 0.52, r = Math.min(rim * 0.24, 5 * scale);
    g.fillStyle = 'rgba(20,18,30,.5)';
    g.beginPath(); g.arc(cx + 0.8 * scale, cy + scale, r, 0, 7); g.fill();
    g.fillStyle = '#d0cfd2';
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
  }
  for (const b of windows) {
    // 往下、往右的厚度
    g.fillStyle = 'rgba(24,22,36,.85)';
    g.fillRect(b.x - 1.6 * scale, b.y - 1.6 * scale, b.w + 2.4 * scale, b.h + 2.4 * scale);
    g.clearRect(b.x, b.y, b.w, b.h);
    if (!arrows) continue;
    const s = Math.min(6 * scale, rim * 0.3);
    g.fillStyle = '#1c1a2b';
    for (const up of [true, false]) {
      const cx = b.x + b.w / 2, cy = up ? b.y - rim * 0.5 : b.y + b.h + rim * 0.5, d = up ? -1 : 1;
      g.beginPath();
      g.moveTo(cx - s, cy - d * s * 0.5);
      g.lineTo(cx + s, cy - d * s * 0.5);
      g.lineTo(cx, cy + d * s * 0.62);
      g.fill();
    }
  }
}

/** 一串鐵片捲進框裡的地方比較暗 */
export function drawLips(g: Ctx, b: Box, depth: number) {
  if (depth <= 0.5) return;
  for (const top of [true, false]) {
    const y0 = top ? b.y : b.y + b.h, y1 = top ? b.y + depth : b.y + b.h - depth;
    const shade = g.createLinearGradient(0, y0, 0, y1);
    shade.addColorStop(0, 'rgba(18,16,28,.78)');
    shade.addColorStop(0.55, 'rgba(18,16,28,.32)');
    shade.addColorStop(1, 'rgba(18,16,28,0)');
    g.fillStyle = shade;
    g.fillRect(b.x, Math.min(y0, y1), b.w, depth);
  }
}
