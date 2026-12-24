/**
 * 夜路的畫法：天空、路面、路燈、小人、字。全部是純函式，拿到什麼畫什麼，不記狀態。
 * 幾種玩法共用同一條路，長相要一樣，所以燈和人只畫在這裡。
 */
import { clamp } from '@/lib/kit';

export type G = CanvasRenderingContext2D;

export const NIGHT = {
  ink: '#1c1a2b', hill: '#25233a', road: '#12101d', wall: '#3a3757', wall2: '#4b4870', steel: '#6a6790',
  /** 路面上的字，和 road 的對比 5.6:1 */
  dim: '#8d8ab0',
  yellow: '#ffc61a', red: '#e2321f', cream: '#f4f0e2', wood: '#8a6a4a',
} as const;

export interface Scene {
  w: number;
  h: number;
  /** 東西的大小倍率：螢幕矮就縮小 */
  u: number;
  /** 路面的 y。上面是天空，下面放數字和按鈕 */
  ground: number;
  /** 一步幾 px */
  step: number;
  /** 小人站的 x，偏右，身後才留得出一串亮過的燈 */
  px: number;
}

export const layout = (w: number, h: number): Scene => ({
  w, h, u: clamp(h / 800, 0.72, 1.15), ground: Math.round(h * 0.67), step: 74, px: Math.round(w * 0.62),
});

/** 畫布還露出一半以上，鍵盤才歸它管 */
export function inView(el: Element): boolean {
  const { top, bottom, height } = el.getBoundingClientRect();
  return Math.min(bottom, innerHeight) - Math.max(top, 0) > Math.min(height, innerHeight) / 2;
}

const TAU = Math.PI * 2;

export const box = (g: G, x: number, y: number, w: number, h: number, fill: string) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
export const dot = (g: G, x: number, y: number, r: number, fill: string) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = fill; g.fill(); };
export function poly(g: G, points: readonly (readonly [number, number])[], fill: string) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}
/** 畫布上的字一律用圓體，(x, y) 是正中間 */
export function text(g: G, s: string | number, x: number, y: number, size: number, fill: string) {
  g.font = `${size}px Huninn, "PingFang TC", "Microsoft JhengHei", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = fill;
  g.fillText(String(s), x, y);
}

/** 天空、星星、遠山、路面。shift 是走了幾 px，遠的動得慢 */
export function backdrop(g: G, s: Scene, shift = 0, ground = s.ground) {
  box(g, 0, 0, s.w, s.h, NIGHT.ink);
  const span = s.w + 20;
  for (let i = 0; i < 46; i++) {
    g.globalAlpha = 0.25 + (i % 5) * 0.1;
    dot(g, (((i * 197.3 - shift * 0.02) % span) + span) % span, (i * 83.7) % (ground * 0.72), 1.2, NIGHT.cream);
  }
  g.globalAlpha = 1;
  g.beginPath();
  g.moveTo(0, ground);
  for (let x = 0; x <= s.w + 12; x += 12) {
    const far = x + shift * 0.12;
    g.lineTo(x, ground - (46 + Math.sin(far / 170) * 26 + Math.sin(far / 67) * 9) * s.u);
  }
  g.lineTo(s.w, ground);
  g.fillStyle = NIGHT.hill;
  g.fill();
  box(g, 0, ground, s.w, s.h - ground, NIGHT.road);
}

export interface LampLook {
  /** 0 還在地下 ～ 1 立好了 */
  up?: number;
  /** 亮度 0～1 */
  glow?: number;
  color?: string;
  /** 大小倍率 */
  size?: number;
  /** 光照在地上的半寬 px，預設 66。燈很密的時候縮小 */
  spread?: number;
  /** 1 往上長；-1 倒過來長（路的倒影、對摺的下半邊） */
  way?: 1 | -1;
}

/** 一盞路燈。燈泡正好在 x，桿子在左邊 */
export function lamp(g: G, x: number, ground: number, { up = 1, glow = 1, color = NIGHT.yellow, size = 1, spread = 66, way = 1 }: LampLook = {}) {
  if (up <= 0) return;
  const post = x - 20 * size;
  const top = -168 * size * up;
  const base = g.globalAlpha;
  g.save();
  g.translate(0, ground);
  g.scale(1, way);
  if (glow > 0) {
    g.globalAlpha = base * 0.15 * glow;
    poly(g, [[x - 9 * size, top + 6], [x + 9 * size, top + 6], [x + spread, 0], [x - spread, 0]], color);
    g.globalAlpha = base * 0.4 * glow;
    g.beginPath();
    g.ellipse(x, 3, spread, 7 * size, 0, 0, TAU);
    g.fillStyle = color;
    g.fill();
    g.globalAlpha = base * 0.2 * glow;
    dot(g, x, top + 4, 24 * size, color);
  }
  g.globalAlpha = base;
  g.strokeStyle = NIGHT.steel;
  g.lineWidth = 5 * size;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(post, 0);
  g.lineTo(post, top - 6 * size);
  g.lineTo(x, top - 6 * size);
  g.stroke();
  dot(g, x, top + 4 * size, 9 * size, NIGHT.steel);
  if (glow > 0) { g.globalAlpha = base * glow; dot(g, x, top + 4 * size, 9 * size, color); }
  g.restore();
}

export interface PersonLook {
  /** 走到第幾步，腳照這個擺；不給就站著 */
  stride?: number;
  face?: 1 | -1;
  size?: number;
  shirt?: string;
}

/** 戴紅帽子的小人，(x, ground) 是腳底 */
export function person(g: G, x: number, ground: number, { stride, face = 1, size = 1, shirt = NIGHT.red }: PersonLook = {}) {
  const swing = stride === undefined ? 0.12 : Math.sin(stride * Math.PI * 1.5) * 0.6;
  g.save();
  g.translate(x, ground);
  g.scale(size * face, size);
  g.lineCap = 'round';
  g.strokeStyle = NIGHT.cream;
  g.lineWidth = 6;
  for (const side of [-1, 1]) { g.beginPath(); g.moveTo(0, -24); g.lineTo(Math.sin(swing * side) * 22, -3); g.stroke(); }
  g.beginPath();
  g.roundRect(-11, -52, 22, 32, 9);
  g.fillStyle = shirt;
  g.fill();
  dot(g, 1, -63, 12, NIGHT.cream);
  box(g, -11, -73, 23, 7, shirt);
  box(g, 8, -69, 12, 4, shirt);
  g.restore();
}

/** 質數的個位數決定音高：1、3、7、9 四個音，聽得出誰接在誰後面。2 和 5 各只有一次 */
export const lampTone = (n: number): number => ({ 1: 392, 3: 494, 7: 587, 9: 784, 2: 330, 5: 440 })[n % 10] ?? 440;
