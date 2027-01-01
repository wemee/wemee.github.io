/** 所有貼圖都現畫：一張 atlas 給食物與招牌，一張給五個人的表情。 */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type Texture } from 'three';
import { createRng } from '@/lib/kit';
import signUrl from './sign.woff2?url';
import { BAG_WORD, BANNER_WORDS, COUPON_WORD, DEAL_WORDS, FEST_WORDS, FLAG_WORDS, PRICE_WORDS, SPECIAL_WORD, STALL_WORDS } from './words';

export interface Tile { x: number; y: number; w: number; h: number }
const S = 2048, T = 512, H = T * 5, PAD = 6;
/** 第幾欄第幾列；後面四個是只取這一格裡的哪一塊（0～1） */
const tile = (cx: number, cy: number, x0 = 0, y0 = 0, x1 = 1, y1 = 1): Tile => ({ x: ((cx + x0) * T + PAD) / S, y: ((cy + y0) * T + PAD) / H, w: ((x1 - x0) * T - PAD * 2) / S, h: ((y1 - y0) * T - PAD * 2) / H });

export const WHITE: Tile = { x: 3.5 * T / S, y: 3.5 * T / H, w: 0, h: 0 };
export const ORANGE = tile(0, 0), JERKY = tile(1, 0), DAIFUKU = tile(2, 0), POWDER = tile(3, 0);
/** 小塊肉乾只取貼圖的一角，芝麻才不會小到變雜點 */
export const JERKY_BIT = tile(1, 0, 0.3, 0.3, 0.6, 0.6);
export const CARTON = tile(0, 1), COW = tile(1, 1), FLAG = tile(2, 1), COUPON = tile(3, 1);
export const PEEL = tile(0, 2), ARROW = tile(1, 2), SALE = tile(2, 2), BAG = tile(3, 2);
export const ROOF = tile(0, 3), CUP = tile(1, 3), MELON = tile(2, 3);
/** 四張成交價格標 */
export const TAGS = [0, 1, 2, 3].map((i) => tile(0, 4, (i % 2) / 2, (i >> 1) / 2, (i % 2) / 2 + 0.5, (i >> 1) / 2 + 0.5));
/** 週年慶垂下來的直布條三款，與橫的一條 */
export const BANNERS = [0, 1, 2].map((i) => tile(1, 4, i / 3, 0, (i + 1) / 3, 1)), STRIP = tile(2, 4, 0, 0, 1, 1 / 3), PRICE = tile(2, 4, 0, 0.4, 1, 1);

const SIGN = 'Tasting Sign';
/** 子集裡沒有的字先用系統字頂著 */
export const SIGN_FONT = `"${SIGN}", "PingFang TC", "Noto Sans TC", sans-serif`;
let font: Promise<unknown> | null = null;
/** 招牌字要先到：立體字是拿它的外形灌出來的 */
export const signFont = () => (font ??= (async () => { const f = new FontFace(SIGN, `url(${signUrl})`); document.fonts.add(await f.load()); })());

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const circle = (c: Ctx, x: number, y: number, r: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };

function orange(c: Ctx) {
  const rng = createRng(7), R = 250;
  circle(c, 256, 256, 262, '#ff7a06'); circle(c, 256, 256, R - 9, '#ffe08a'); circle(c, 256, 256, R - 18, '#ffeebb');
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU + rng.range(-0.03, 0.03), half = TAU / n / 2 - 0.024;
    c.save(); c.translate(256, 256); c.rotate(a);
    // 一瓣：圓角扇形
    c.beginPath(); c.moveTo(20, 0);
    c.quadraticCurveTo(110, -110 * Math.tan(half) * 1.06, 196, -196 * Math.sin(half) * 1.0);
    c.quadraticCurveTo(222, -222 * Math.sin(half) * 0.95, 224, 0);
    c.quadraticCurveTo(222, 222 * Math.sin(half) * 0.95, 196, 196 * Math.sin(half));
    c.quadraticCurveTo(110, 110 * Math.tan(half) * 1.06, 20, 0);
    const g = c.createRadialGradient(0, 0, 10, 0, 0, 226); g.addColorStop(0, '#ffb01c'); g.addColorStop(0.45, '#ff8c00'); g.addColorStop(1, '#ff6d00');
    c.fillStyle = g; c.fill(); c.clip();
    // 果肉一粒一粒的水袋，朝外變大
    for (let k = 0; k < 130; k++) {
      const d = 30 + 190 * Math.sqrt(rng.next()), t = rng.range(-half, half) * 0.98, len = 14 + d * 0.2, w = 3 + d * 0.028;
      c.save(); c.rotate(t); c.translate(d, 0); c.rotate(rng.range(-0.16, 0.16));
      c.globalAlpha = 0.5; c.fillStyle = rng.pick(['#ffb31f', '#ff6a00', '#ffa000', '#ff8200', '#ffc846']);
      c.beginPath(); c.ellipse(0, 0, len / 2, w, 0, 0, TAU); c.fill();
      c.globalAlpha = 0.6; c.fillStyle = '#ffe07a'; c.beginPath(); c.ellipse(len * 0.16, -w * 0.35, len * 0.16, w * 0.24, 0, 0, TAU); c.fill();
      c.restore();
    }
    c.restore();
  }
  circle(c, 256, 256, 19, '#fff3d2');
}

function jerky(c: Ctx) {
  const rng = createRng(21);
  c.fillStyle = '#b5311a'; c.fillRect(-10, -10, 532, 532);
  for (let i = 0; i < 90; i++) {
    c.globalAlpha = 0.35; c.strokeStyle = rng.pick(['#8c160c', '#e0531f', '#a8230f', '#ee7030']); c.lineWidth = rng.range(5, 26); c.lineCap = 'round';
    const y = rng.range(-20, 540), x = rng.range(-60, 460), l = rng.range(60, 260), b = rng.range(-26, 26);
    c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + l * 0.3, y + b, x + l * 0.7, y - b, x + l, y + b * 0.4); c.stroke();
  }
  for (let i = 0; i < 18; i++) {
    c.globalAlpha = 0.7; c.strokeStyle = '#f09a4c'; c.lineWidth = rng.range(2, 6);
    const y = rng.range(0, 512), x = rng.range(-40, 400), l = rng.range(60, 200), b = rng.range(-30, 30);
    c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + l * 0.3, y + b, x + l * 0.7, y - b, x + l, y); c.stroke();
  }
  for (let i = 0; i < 46; i++) {
    c.save(); c.translate(rng.range(10, 502), rng.range(10, 502)); c.rotate(rng.range(0, TAU));
    c.globalAlpha = 0.5; c.fillStyle = '#57100a'; c.beginPath(); c.ellipse(3, 4, 13, 8, 0, 0, TAU); c.fill();
    c.globalAlpha = 1; c.fillStyle = rng.pick(['#fff0c8', '#ffe2a6']); c.beginPath(); c.ellipse(0, 0, 11, 6.5, 0, 0, TAU); c.fill();
    c.restore();
  }
  c.globalAlpha = 1;
}

function daifuku(c: Ctx) {
  const rng = createRng(5);
  c.fillStyle = '#fff3ee'; c.fillRect(0, 0, 512, 512);
  circle(c, 256, 256, 262, '#fff1ea'); circle(c, 256, 256, 214, '#f7cdd0'); circle(c, 256, 256, 206, '#6b1f2b');
  for (let i = 0; i < 420; i++) { const a = rng.range(0, TAU), d = 200 * Math.sqrt(rng.next()); c.globalAlpha = 0.5; circle(c, 256 + Math.cos(a) * d, 256 + Math.sin(a) * d, rng.range(3, 10), rng.pick(['#7f2a35', '#571622', '#8f3843', '#4b111b'])); }
  c.globalAlpha = 1;
  const berry = (k: number, fill: string | CanvasGradient) => { c.fillStyle = fill; c.beginPath(); c.moveTo(256, 256 - 128 * k); c.bezierCurveTo(256 + 150 * k, 256 - 140 * k, 256 + 130 * k, 256 + 70 * k, 256, 256 + 138 * k); c.bezierCurveTo(256 - 130 * k, 256 + 70 * k, 256 - 150 * k, 256 - 140 * k, 256, 256 - 128 * k); c.fill(); };
  berry(1, '#e0102c');
  const g = c.createRadialGradient(256, 240, 10, 256, 250, 120); g.addColorStop(0, '#fff2ec'); g.addColorStop(0.35, '#ffb7ab'); g.addColorStop(1, '#ff3c46'); berry(0.84, g);
  c.globalAlpha = 0.6; c.strokeStyle = '#fff1ea'; c.lineWidth = 4; c.lineCap = 'round';
  for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU; c.beginPath(); c.moveTo(256 + Math.cos(a) * 42, 246 + Math.sin(a) * 46); c.lineTo(256 + Math.cos(a) * 82, 248 + Math.sin(a) * 86); c.stroke(); }
  c.globalAlpha = 1; c.fillStyle = '#ffe3da'; c.beginPath(); c.ellipse(256, 246, 20, 40, 0, 0, TAU); c.fill();
}

function powder(c: Ctx) {
  const rng = createRng(9);
  c.fillStyle = '#f2eeee'; c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { c.globalAlpha = rng.range(0.1, 0.5); circle(c, rng.range(0, 512), rng.range(0, 512), rng.range(1, 7), rng.chance(0.62) ? '#ffffff' : '#e3d6dc'); }
  c.globalAlpha = 1;
}

/** 招牌字的共用寫法：粗字、外面一圈厚邊 */
function word(c: Ctx, text: string, x: number, y: number, size: number, fill: string, edge?: string, width = 0) {
  c.font = `${size}px ${SIGN_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  const m = c.measureText(text), dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  if (edge) { c.strokeStyle = edge; c.lineWidth = width; c.strokeText(text, x, y + dy); }
  c.fillStyle = fill; c.fillText(text, x, y + dy);
}

function carton(c: Ctx) {
  c.fillStyle = '#fffaf0'; c.fillRect(0, 0, 512, 512);
  c.fillStyle = '#1f5be0'; c.beginPath(); c.moveTo(0, 0); c.lineTo(512, 0); c.lineTo(512, 120); c.bezierCurveTo(400, 210, 330, 70, 210, 140); c.bezierCurveTo(130, 190, 60, 120, 0, 170); c.fill();
  word(c, STALL_WORDS.milk[0], 256, 268, 236, '#1f5be0'); word(c, STALL_WORDS.milk[1], 256, 434, 140, '#1f5be0');
}
function cow(c: Ctx) {
  c.fillStyle = '#fffaf0'; c.fillRect(0, 0, 512, 512); c.fillStyle = '#1f5be0';
  for (const [x, y, a, b, r] of [[120, 130, 110, 74, 0.5], [390, 90, 86, 60, -0.4], [330, 330, 130, 88, 0.3], [70, 400, 84, 66, -0.3], [480, 470, 90, 60, 0.2]]) { c.beginPath(); c.ellipse(x, y, a, b, r, 0, TAU); c.fill(); c.beginPath(); c.ellipse(x + a * 0.55, y + b * 0.5, a * 0.5, b * 0.55, r + 0.6, 0, TAU); c.fill(); }
}
function flag(c: Ctx) {
  c.fillStyle = '#e2231f'; c.fillRect(0, 0, 512, 512); c.fillStyle = '#fff3d8'; c.fillRect(0, 42, 512, 428); c.fillStyle = '#e2231f'; c.fillRect(0, 58, 512, 396);
  word(c, FLAG_WORDS, 256, 258, 232, '#fff3d8');
}
function coupon(c: Ctx) {
  c.fillStyle = '#ffd21f'; c.fillRect(0, 0, 512, 512);
  c.strokeStyle = '#e2231f'; c.lineWidth = 26; c.strokeRect(36, 36, 440, 440);
  word(c, COUPON_WORD, 256, 260, 372, '#e2231f');
}
function peel(c: Ctx) {
  const rng = createRng(3);
  c.fillStyle = '#e9e2dc'; c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) { const x = rng.range(0, 512), y = rng.range(0, 512), r = rng.range(3, 7); c.globalAlpha = 0.5; circle(c, x, y, r, '#b9a89c'); circle(c, x - 1.5, y - 1.5, r * 0.6, '#ffffff'); }
  c.globalAlpha = 1;
}
function arrow(c: Ctx) {
  c.fillStyle = '#12a594'; c.fillRect(0, 0, 512, 512); c.fillStyle = '#eafff4';
  for (const x of [70, 230]) { c.beginPath(); c.moveTo(x, 256); c.lineTo(x + 130, 110); c.lineTo(x + 210, 110); c.lineTo(x + 80, 256); c.lineTo(x + 210, 402); c.lineTo(x + 130, 402); c.fill(); }
}
function sale(c: Ctx) {
  c.fillStyle = '#e2231f'; c.fillRect(0, 0, 512, 512);
  c.fillStyle = '#ffd21f'; c.beginPath();
  for (let i = 0; i < 32; i++) { const a = (i / 32) * TAU, r = i % 2 ? 236 : 196; c.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); }
  c.fill(); word(c, SPECIAL_WORD, 256, 262, 250, '#e2231f');
}
function bag(c: Ctx) {
  c.fillStyle = '#e0a45e'; c.fillRect(0, 0, 512, 512); c.globalAlpha = 0.35; c.fillStyle = '#c98a45'; for (let x = 0; x < 512; x += 26) c.fillRect(x, 0, 6, 512);
  c.globalAlpha = 1; circle(c, 256, 270, 170, '#e2231f'); word(c, BAG_WORD, 256, 272, 210, '#ffe9c6');
}

/** 盒頂：乳牛斑，靠屋簷一道白浪 */
function roof(c: Ctx) {
  cow(c); c.fillStyle = '#1f5be0'; c.fillRect(0, 400, 512, 112); c.fillStyle = '#fffaf0'; c.beginPath(); c.moveTo(0, 430); for (let x = 0; x <= 512; x += 32) c.lineTo(x, 420 + Math.sin(x / 41) * 16); c.lineTo(512, 400); c.lineTo(0, 400); c.fill();
}
/** 試飲杯的外圈，左右要接得起來 */
function cup(c: Ctx) {
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, 512, 512); c.fillStyle = '#1f5be0';
  for (const [x, y, a, b] of [[70, 190, 62, 120], [236, 330, 70, 130], [400, 160, 66, 110], [512, 400, 40, 90], [0, 400, 40, 90]]) { c.beginPath(); c.ellipse(x, y, a, b, 0.3, 0, TAU); c.fill(); }
}
function melon(c: Ctx) {
  const rng = createRng(17);
  c.fillStyle = '#9cc255'; c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 300; i++) { c.globalAlpha = 0.25; circle(c, rng.range(0, 512), rng.range(0, 512), rng.range(6, 26), rng.pick(['#86b043', '#b2d46c'])); }
  // 網紋：亂點連到最近的鄰居，粗細不一
  c.globalAlpha = 1; c.strokeStyle = '#f1edc4'; c.lineCap = 'round';
  const dots = Array.from({ length: 150 }, (_, i) => [((i % 15) + rng.range(0.1, 0.9)) * 34.2, (((i / 15) | 0) + rng.range(0.1, 0.9)) * 51.2]);
  for (const [x, y] of dots) for (const [u, v] of [...dots].sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y)).slice(1, 4)) { c.lineWidth = rng.range(3, 8); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + u) / 2 + rng.range(-8, 8), (y + v) / 2 + rng.range(-8, 8), u, v); c.stroke(); }
}
/** 成交價格標：一張比一張大聲。字直接壓到邊 */
function tags(c: Ctx) {
  const look = [['#ffe100', '#e5281f'], ['#ff7a14', '#ffffff'], ['#ff4f8f', '#ffe100'], ['#e5141f', '#ffe100']];
  DEAL_WORDS.forEach((text, i) => {
    c.save(); c.translate((i % 2) * 256, (i >> 1) * 256); c.beginPath(); c.rect(0, 0, 256, 256); c.clip();
    c.fillStyle = look[i][0]; c.fillRect(0, 0, 256, 256);
    if (i > 1) { c.fillStyle = i > 2 ? '#ff5a1f' : '#ff74a8'; for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.cos(a) * 240, 128 + Math.sin(a) * 240); c.lineTo(128 + Math.cos(a + 0.26) * 240, 128 + Math.sin(a + 0.26) * 240); c.fill(); } }
    if (text.length > 2) { word(c, text.slice(0, 2), 128, 82, 94, look[i][1], '#7a0410', 16); word(c, text.slice(2), 128, 176, 94, look[i][1], '#7a0410', 16); } else word(c, text, 128, 130, 112, look[i][1], i === 0 ? '#ffffff' : '#a3102a', 18);
    c.restore();
  });
}
const RED = '#e0141d', GOLD = '#ffe14a';
function banners(c: Ctx) {
  BANNER_WORDS.forEach((text, i) => {
    const x = (i * 512) / 3, w = 512 / 3, n = text.length, size = Math.min(132, 440 / n);
    c.fillStyle = i === 1 ? '#ffd21f' : RED; c.fillRect(x, 0, w, 512); c.fillStyle = i === 1 ? RED : GOLD; c.fillRect(x, 0, w, 20); c.fillRect(x, 492, w, 20);
    [...text].forEach((ch, k) => word(c, ch, x + w / 2, 40 + (432 * (k + 0.5)) / n, size, i === 1 ? RED : k === 2 && n === 5 ? GOLD : '#fff6e0'));
  });
}
function strips(c: Ctx) {
  c.fillStyle = RED; c.fillRect(0, 0, 512, 171); c.fillStyle = GOLD; c.fillRect(0, 0, 512, 10); c.fillRect(0, 161, 512, 10);
  [...FEST_WORDS].forEach((ch, i) => word(c, ch, 256 + (i - 1) * 150, 87, 128, '#fff6e0')); for (const x of [46, 466]) circle(c, x, 86, 20, GOLD);
  c.fillStyle = '#ffffff'; c.fillRect(0, 200, 512, 312); c.strokeStyle = RED; c.lineWidth = 20; c.strokeRect(24, 226, 464, 262); word(c, PRICE_WORDS, 256, 358, 156, RED);
}

const texture = (canvas: HTMLCanvasElement): Texture => {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
  return t;
};
const sheet = (w: number, h: number) => { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; return [canvas, canvas.getContext('2d')!] as const; };

export function paintAtlas(): Texture {
  const [canvas, c] = sheet(S, H);
  c.fillStyle = '#fff'; c.fillRect(0, 0, S, H);
  [[orange, 0, 0], [jerky, 1, 0], [daifuku, 2, 0], [powder, 3, 0], [carton, 0, 1], [cow, 1, 1], [flag, 2, 1], [coupon, 3, 1], [peel, 0, 2], [arrow, 1, 2], [sale, 2, 2], [bag, 3, 2], [roof, 0, 3], [cup, 1, 3], [melon, 2, 3], [tags, 0, 4], [banners, 1, 4], [strips, 2, 4]].forEach(([draw, x, y]) => {
    c.save(); c.beginPath(); c.rect((x as number) * T, (y as number) * T, T, T); c.clip(); c.translate((x as number) * T, (y as number) * T); (draw as (c: Ctx) => void)(c); c.restore();
  });
  return texture(canvas);
}

/* ---------- 臉 ---------- */

export const FACE = { look: 0, blink: 1, yum: 2, scared: 3, shout: 4, sorry: 5 } as const;
export type Who = 'shopper' | 'jerky' | 'mochi' | 'milk' | 'orange';
export const WHO: readonly Who[] = ['shopper', 'jerky', 'mochi', 'milk', 'orange'];
export const FLESH: Record<Who, string> = { shopper: '#ffcfa8', jerky: '#f9bd8f', mochi: '#ffdcc9', milk: '#ffcfa6', orange: '#f5b583' };
const F = 256;
export const faceTile = (who: Who): Tile => ({ x: 4 / (F * 6), y: (WHO.indexOf(who) * F + 4) / (F * 5), w: (F - 8) / (F * 6), h: (F - 8) / (F * 5) });

export function paintFaces(): Texture {
  const [canvas, c] = sheet(F * 6, F * 5);
  WHO.forEach((who, row) => { for (let e = 0; e < 6; e++) { c.save(); c.beginPath(); c.rect(e * F, row * F, F, F); c.clip(); c.translate(e * F, row * F); face(c, who, e); c.restore(); } });
  return texture(canvas);
}

function face(c: Ctx, who: Who, e: number) {
  const INK = '#2a1420', wide = who === 'orange' ? 52 : who === 'milk' ? 50 : 50, y = 138;
  c.fillStyle = FLESH[who]; c.fillRect(0, 0, F, F);
  c.lineCap = 'round'; c.lineJoin = 'round';
  // 腮紅：柔邊，像噴上去的漆
  for (const s of [-1, 1]) {
    const x = 128 + s * (wide + 26), g = c.createRadialGradient(x, y + 36, 2, x, y + 36, 28);
    g.addColorStop(0, who === 'jerky' ? 'rgba(232,60,50,.7)' : 'rgba(255,92,92,.75)'); g.addColorStop(1, 'rgba(255,110,110,0)');
    if (e !== FACE.scared) { c.fillStyle = g; c.fillRect(0, 0, F, F); }
  }
  if (who === 'orange') for (const s of [-1, 1]) for (const [dx, dy] of [[18, 26], [30, 32], [20, 40]]) circle(c, 128 + s * (wide + dx - 8), y + dy, 3.4, '#c9733d');

  const line = (w: number, color: string, draw: () => void) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); draw(); c.stroke(); };
  for (const s of [-1, 1]) {
    const x = 128 + s * wide;
    if (e === FACE.blink) line(9, INK, () => c.arc(x, y - 6, 15, 0.15 * Math.PI, 0.85 * Math.PI));
    else if (e === FACE.yum) line(9, INK, () => c.arc(x, y + 10, 17, 1.12 * Math.PI, 1.88 * Math.PI));
    else if (e === FACE.scared) {
      circle(c, x, y - 2, 30, INK); circle(c, x, y - 2, 25, '#ffffff'); circle(c, x, y + 2, 8, INK);
    } else {
      c.fillStyle = INK; c.beginPath(); c.ellipse(x, y, 17, 24, 0, 0, TAU); c.fill();
      c.fillStyle = who === 'milk' ? '#2b57b8' : who === 'mochi' ? '#8a3050' : '#6d3420'; c.beginPath(); c.ellipse(x, y + 9, 11, 11, 0, 0, TAU); c.fill();
      circle(c, x - 5, y - 9, 7, '#fff'); circle(c, x + 6, y + 8, 3.4, '#fff');
      if (who === 'jerky') { line(7, INK, () => { c.moveTo(x - 16, y - 18); c.quadraticCurveTo(x + s * 6, y - 32, x + s * 27, y - 26); }); }
      if (who === 'mochi') { c.fillStyle = FLESH[who]; c.fillRect(x - 22, y - 30, 44, 17); line(7, INK, () => { c.moveTo(x - 19, y - 12); c.quadraticCurveTo(x, y - 18, x + 19, y - 12); }); }
    }
    // 眉毛就是個性：肉乾姐往內壓、柳丁弟往上吊
    const tilt = { shopper: -0.05, jerky: 0.32, mochi: -0.1, milk: 0.08, orange: -0.34 }[who] * (e === FACE.scared || e === FACE.sorry ? 0 : 1) + (e === FACE.scared || e === FACE.sorry ? -0.42 : 0);
    line(who === 'jerky' || who === 'milk' ? 11 : 8, who === 'mochi' ? '#a5564f' : '#3a1b1c', () => { const by = y - 44 - (e === FACE.scared ? 8 : 0); c.moveTo(x - 15, by - s * tilt * -24); c.lineTo(x + 15, by + s * tilt * -24); });
  }
  const m = y + 38;
  if (e === FACE.shout) {
    c.fillStyle = '#7c1426'; c.beginPath(); c.moveTo(102, m - 6); c.quadraticCurveTo(128, m - 12, 154, m - 6); c.quadraticCurveTo(154, m + 30, 128, m + 32); c.quadraticCurveTo(102, m + 30, 102, m - 6); c.fill();
    c.fillStyle = '#ff6f76'; c.beginPath(); c.ellipse(128, m + 23, 15, 8, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.fillRect(110, m - 7, 36, 7);
  } else if (e === FACE.scared) {
    line(8, '#7c1426', () => { c.moveTo(96, m + 12); for (let i = 1; i <= 8; i++) c.lineTo(96 + i * 8, m + 12 + (i % 2 ? -11 : 3)); });
  } else if (e === FACE.sorry) line(8, '#7c1426', () => c.arc(128, m + 20, 15, 1.2 * Math.PI, 1.8 * Math.PI));
  else if (e === FACE.yum) { c.fillStyle = '#d93a45'; c.beginPath(); c.ellipse(128, m + 2, 13, 9, 0, 0, TAU); c.fill(); }
  else if (who === 'jerky') { c.fillStyle = '#d5141f'; c.beginPath(); c.moveTo(106, m); c.quadraticCurveTo(128, m - 7, 150, m); c.quadraticCurveTo(128, m + 25, 106, m); c.fill(); }
  else if (who === 'mochi') line(7, '#d8486a', () => { c.arc(120, m - 3, 8, 0.1 * Math.PI, 0.9 * Math.PI); c.moveTo(144, m - 1); c.arc(136, m - 3, 8, 0.1 * Math.PI, 0.9 * Math.PI); });
  else if (who === 'orange') line(7, '#9c2f2c', () => { c.moveTo(112, m + 4); c.quadraticCurveTo(122, m - 4, 130, m + 4); c.quadraticCurveTo(138, m + 10, 146, m + 2); });
  else line(7, '#9c2f2c', () => c.arc(128, m - 8, 15, 0.15 * Math.PI, 0.85 * Math.PI));
}
