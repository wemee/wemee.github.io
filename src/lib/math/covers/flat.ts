/**
 * 微積分的封面：遠看是一座彎彎的山，一直放大，看到有人站在上面說「平的啊」。
 * 再放大，他腳邊的螞蟻也這麼說。這個檔案只算和畫，互動在 flatMount.ts。
 */
import { brush, write, type Pt } from '../paper/pen';
import { FACE } from '../figures/face';

/* ------------------------------------------------ 山 */

export const f = (x: number) => 1.15 * Math.sin(0.72 * x + 0.6) + 0.34 * Math.sin(1.9 * x + 0.4) + 0.05 * Math.sin(5.3 * x);
export const slopeAt = (x: number) => 0.828 * Math.cos(0.72 * x + 0.6) + 0.646 * Math.cos(1.9 * x + 0.4) + 0.265 * Math.cos(5.3 * x);
const d2 = (x: number) => -0.59616 * Math.sin(0.72 * x + 0.6) - 1.2274 * Math.sin(1.9 * x + 0.4) - 1.4045 * Math.sin(5.3 * x);

/** 站在 x0 的人看出去：往右 u（放大後的單位），線升高多少（放大後的單位） */
export function rel(x0: number, u: number, zoom: number): number {
  // 倍率大的時候 f(x0+dx)−f(x0) 會因為相減失去精度，畫面上就冒出假的鋸齒，改用展開
  if (zoom > 300) return slopeAt(x0) * u + (d2(x0) * u * u) / (2 * zoom);
  return (f(x0 + u / zoom) - f(x0)) * zoom;
}

/* ------------------------------------------------ 誰站在上面 */

/** side：站在焦點旁邊多遠（自己身高的幾倍）。放大到下一個角色時，上一個剛好只剩一隻腳在畫面邊邊 */
export const WHO = [
  { name: '人', zoom: 320, side: -0.238 },
  { name: '螞蟻', zoom: 9000, side: 0.4 },
  { name: '細菌', zoom: 260000, side: -0.1 },
] as const;
export const ZOOM_MAX = 260000;

/** 每秒放大幾倍（取對數）。經過每個角色時放慢，才來得及聽他說話 */
export function zoomRate(zoom: number): number {
  const near = WHO.some((c) => Math.abs(Math.log(zoom / c.zoom)) < 0.55);
  return near ? 0.75 : 3.1;
}

export interface FlatState {
  /** 站的位置 */
  x: number;
  zoom: number;
  /** 走路的節拍，0～1 循環 */
  step: number;
}
export interface FlatLook {
  sky: string;
  ground: string;
  mark: string;
}
/** 印在封面上的字。被山切到的地方換成另一個顏色，所以不管怎麼放大都讀得到 */
export interface FlatType {
  text: string;
  x: number;
  y: number;
  size: number;
  font: string;
  bold?: number;
}

/** 倍率 1 時，畫面寬是幾個單位；手機看的範圍窄一點，山才夠彎 */
export const spanOf = (w: number) => (w < 600 ? 7.5 : 12.5);

/** 腳站在畫面的哪裡：遠看時在山上原來的位置，越放大越靠近焦點 */
export function footOf({ x, zoom }: FlatState, w: number, h: number): Pt {
  const unit = w / spanOf(w);
  const far: Pt = [w * 0.5 + x * unit, h * (w < 600 ? 0.62 : 0.6) - f(x) * unit];
  const near: Pt = w < 600 ? [w * 0.5, h * 0.66] : [w * 0.6, h * 0.66];
  const s = Math.min(Math.log(zoom) / Math.log(60), 1);
  const k = s * s * (3 - 2 * s);
  return [far[0] + (near[0] - far[0]) * k, far[1] + (near[1] - far[1]) * k];
}

export function drawFlat(g: CanvasRenderingContext2D, w: number, h: number, s: FlatState, look: FlatLook, type: FlatType[] = []): void {
  const unit = w / spanOf(w);
  const [fx, fy] = footOf(s, w, h);
  const y = (sx: number) => fy - rel(s.x, (sx - fx) / unit, s.zoom) * unit;

  const ridge: Pt[] = [[-10, h + 10]];
  for (let sx = -10; sx <= w + 10; sx += 4) ridge.push([sx, Math.min(Math.max(y(sx), -h), h * 2)]);
  ridge.push([w + 10, h + 10]);

  g.clearRect(0, 0, w, h);
  g.fillStyle = look.ground;
  g.beginPath();
  ridge.forEach((v) => g.lineTo(...v));
  g.fill();

  const slope = slopeAt(s.x);
  const tilt = -Math.atan(slope);

  const seen: { n: number; at: Pt; size: number; scale: number }[] = [];
  for (const [n, who] of WHO.entries()) {
    const scale = s.zoom / who.zoom;
    if (scale < 0.02 || scale > 40) continue;
    const tall = scale * (w < 600 ? 1.9 : 1.35);
    const size = unit * tall;
    // 站在線上離焦點 side 遠的地方，放大時就會自然往旁邊滑出去
    const u = who.side * tall;
    const at: Pt = [fx + u * unit, fy - rel(s.x, u, s.zoom) * unit];
    g.save();
    g.translate(...at);
    g.rotate(tilt);
    [person, ant, germ][n](g, size, s.step, look);
    g.restore();
    seen.push({ n, at, size, scale });
  }

  // 兩色套印：字壓在山或人身上用天空色，露在天空裡用山的顏色。
  // 順序是反過來疊的，這樣不管前面畫了什麼形狀都不用再算一次輪廓
  const print = (color: string) => {
    for (const t of type) {
      g.font = `${t.size}px ${t.font}`;
      g.fillStyle = g.strokeStyle = color;
      g.lineJoin = 'round';
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      if (t.bold) {
        g.lineWidth = t.size * t.bold;
        g.strokeText(t.text, t.x, t.y);
      }
      g.fillText(t.text, t.x, t.y);
    }
  };
  g.save();
  g.globalCompositeOperation = 'source-atop';
  print(look.sky);
  g.globalCompositeOperation = 'destination-over';
  print(look.ground);
  g.fillStyle = look.sky;
  g.fillRect(0, 0, w, h);
  g.restore();

  // 還看不到人的時候，圈起來告訴你他在哪
  const hint = Math.min(Math.max(1.35 - Math.log10(s.zoom), 0), 1);
  if (hint > 0) {
    const r = 15;
    const size = w < 600 ? 24 : 26;
    const flip = fx + size * 7 + 60 > w ? -1 : 1;
    const from = fx + flip * 40;
    // 字要寫在天空裡：避開山頂，也避開標題
    let top = fy - 40;
    for (const [rx, ry] of ridge) if ((rx - from) * flip > -10 && (rx - from) * flip < size * 7.2) top = Math.min(top, ry);
    for (const t of type) if (t.bold && fx < t.x + t.size * 3.1) top = Math.min(top, t.y - t.size * 0.9);
    brush(g, Array.from({ length: 30 }, (_, i): Pt => {
      const t = -0.6 + (i / 29) * 6.9;
      return [fx + Math.cos(t) * r * (1 + i * 0.004), fy + Math.sin(t) * r];
    }), 'red', { color: look.mark, width: 3.2, alpha: hint, seed: 3 });
    g.save();
    g.globalAlpha = hint;
    brush(g, [[fx + flip * 12, fy - 20], [fx + flip * 22, (fy - 20 + top) / 2], [from, top - 14]], 'red', { color: look.mark, width: 3, seed: 4 });
    write(g, '這裡站了一個人', from, top - 30, { color: look.mark, size, halo: false, align: flip > 0 ? 'left' : 'right' });
    g.restore();
  }

  for (const { n, at, size, scale } of seen) {
    const say = Math.min(Math.max(1 - Math.abs(Math.log(scale)) / 0.95, 0) * 2.2, 1);
    if (say <= 0) continue;
    const font = w < 600 ? 32 : 44;
    // 坡往哪邊下去，哪邊才有天空可以寫字
    const side = slope < 0 ? 1 : -1;
    const head: Pt = [at[0] + Math.sin(tilt) * size * HEADS[n], at[1] - Math.cos(tilt) * size * HEADS[n]];
    g.save();
    g.globalAlpha = say;
    brush(g, [[head[0] + side * size * 0.24, head[1] - size * 0.08], [head[0] + side * size * 0.36, head[1] - size * 0.2]], 'red', { color: look.mark, width: 3.5, seed: 8 });
    const words = n === 2 ? '平的。' : '平的啊。';
    // 站得太靠邊的時候，話往裡面縮
    const room = words.length * font + 10;
    const sx = side > 0 ? Math.min(head[0] + size * 0.42, w - room) : Math.max(head[0] - size * 0.42, room);
    const squeezed = Math.abs(sx - head[0]) < size * 0.4;
    write(g, words, sx, head[1] - size * 0.28 - (squeezed ? font * 0.6 : 0), { color: look.mark, size: font, halo: false, align: side > 0 ? 'left' : 'right' });
    g.restore();
  }
}

/* ------------------------------------------------ 三個角色。腳在 (0,0)，y 向下，size 是身高 */

const HEADS = [1.0, 0.42, 0.5];
type Draw = (g: CanvasRenderingContext2D, size: number, step: number, look: FlatLook) => void;
const pen = (g: CanvasRenderingContext2D, size: number, color: string) => (pts: Pt[], w = 0.03, seed = 1) =>
  brush(g, pts.map(([x, y]): Pt => [x * size, y * size]), 'ink', { color, width: Math.max(size * w, 1), wobble: Math.min(size * 0.004, 1), taper: 0.1, seed });

const person: Draw = (g, size, step, look) => {
  const line = pen(g, size, look.ground);
  const a = Math.sin(step * 2 * Math.PI) * 0.13;
  line([[0, -0.36], [a * 0.5, -0.18], [a, 0]], 0.034, 1);
  line([[0, -0.36], [-a * 0.5 + 0.015, -0.18], [-a, 0]], 0.034, 2);
  line([[a, 0], [a + 0.065, 0]], 0.034, 3);
  line([[-a, 0], [-a + 0.065, 0]], 0.034, 4);
  line([[0, -0.36], [0, -0.66]], 0.034, 5);
  // 兩手一攤
  line([[0, -0.58], [0.13, -0.5], [0.2, -0.6 + a * 0.2]], 0.03, 6);
  line([[0, -0.58], [-0.13, -0.5], [-0.2, -0.6 - a * 0.2]], 0.03, 7);
  const r = 0.17;
  for (const [i, s] of FACE.entries()) {
    const pts = s.points.map(([x, y]): Pt => [x * r, -0.83 - y * r]);
    if (!s.fill) line(pts, 0.021, 20 + i);
    else {
      g.fillStyle = look.ground;
      g.beginPath();
      pts.forEach(([x, y]) => g.lineTo(x * size, y * size));
      g.fill();
    }
  }
};

const ant: Draw = (g, size, step, look) => {
  const line = pen(g, size, look.ground);
  g.fillStyle = look.ground;
  for (const [x, y, rx, ry] of [[-0.3, -0.2, 0.17, 0.12], [-0.05, -0.18, 0.08, 0.07], [0.17, -0.24, 0.12, 0.11]]) {
    g.beginPath();
    g.ellipse(x * size, y * size, rx * size, ry * size, 0, 0, 7);
    g.fill();
  }
  for (let i = 0; i < 3; i++) {
    const a = Math.sin(step * 2 * Math.PI + i * 2) * 0.04;
    const x = -0.12 + i * 0.07;
    line([[x, -0.16], [x - 0.09 + i * 0.09 + a, -0.13], [x - 0.13 + i * 0.13 + a, 0]], 0.02, i);
  }
  line([[0.2, -0.33], [0.26, -0.43], [0.35, -0.44]], 0.017, 7);
  line([[0.14, -0.34], [0.15, -0.46], [0.22, -0.52]], 0.017, 8);
  g.fillStyle = look.sky;
  for (const [x, y] of [[0.17, -0.26], [0.23, -0.25]]) {
    g.beginPath();
    g.arc(x * size, y * size, size * 0.017, 0, 7);
    g.fill();
  }
  brush(g, [[0.15 * size, -0.2 * size], [0.19 * size, -0.185 * size], [0.23 * size, -0.2 * size]], 'ink', { color: look.sky, width: size * 0.014, wobble: 0, seed: 2 });
};

const germ: Draw = (g, size, step, look) => {
  const line = pen(g, size, look.ground);
  g.fillStyle = look.ground;
  g.beginPath();
  g.roundRect(-0.36 * size, -0.44 * size, 0.72 * size, 0.38 * size, 0.19 * size);
  g.fill();
  for (let i = 0; i < 3; i++)
    line(Array.from({ length: 14 }, (_, n): Pt => [-0.34 - n * 0.024, -0.35 + i * 0.1 + Math.sin(n * 0.9 + step * 6.28 + i) * 0.025]), 0.018, i);
  for (let i = 0; i < 6; i++) line([[-0.24 + i * 0.09, -0.07], [-0.24 + i * 0.09 + Math.sin(step * 6.28 + i) * 0.015, 0]], 0.02, 9 + i);
  g.fillStyle = look.sky;
  for (const x of [0.1, 0.22]) {
    g.beginPath();
    g.arc(x * size, -0.29 * size, size * 0.028, 0, 7);
    g.fill();
  }
  brush(g, [[0.1 * size, -0.17 * size], [0.16 * size, -0.15 * size], [0.22 * size, -0.17 * size]], 'ink', { color: look.sky, width: size * 0.018, wobble: 0, seed: 2 });
};
