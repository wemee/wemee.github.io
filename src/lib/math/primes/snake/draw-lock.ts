/** 第二間的畫面：一把密碼鎖，前面一條路記著走過的數；換成 294001 就改成一格一格塗掉。不記狀態 */
import { clamp, ease, lerp } from '@/lib/kit/juice';
import { NIGHT, backdrop, box, dot, lamp, text, type G } from '../night';
import { RED } from './draw';

export interface Wheel {
  /** 視窗的位置，照 DOM 的位置擺 */
  x: number; y: number; w: number; h: number;
  /** 轉到哪裡：3.5 是 3 和 4 中間 */
  pos: number;
  own: number;
  goal: number | null;
  /** 這一輪試過、不行的數字 */
  tried: ReadonlySet<number>;
  /** 這個輪子正被抓著，或還沒停好 */
  busy: boolean;
}

export interface LockLook {
  w: number;
  h: number;
  /** 標題下緣 */
  top: number;
  ground: number;
  now: number;
  wheels: Wheel[];
  /** 停在質數上，中間那一排亮著 */
  lit: number;
  /** 不是質數，紅一下 */
  no: number;
  open: number;
  hard: boolean;
  path: number[];
  goal: number;
  /** 路往左捲了幾格 */
  slide: number;
  /** 剛剛試錯的數 */
  trial: { n: string; note: string; k: number } | null;
  count: number;
}

const TAU = Math.PI * 2;
const mod = (d: number) => ((Math.round(d) % 10) + 10) % 10;
/** 滾筒上隔一格轉幾弧度；一格在畫面上有幾 px */
const TURN = 0.62;
export const notch = (h: number) => h * 0.62 * Math.sin(TURN);

export function drawLock(g: G, v: LockLook): void {
  const { w, h, ground, wheels } = v;
  backdrop(g, { w, h, u: clamp(h / 800, 0.72, 1.15), ground, step: 74, px: w / 2 }, 900);
  const a = wheels[0]!, z = wheels[wheels.length - 1]!, pad = a.x < 24 ? 10 : 18;
  const x = a.x - pad, y = a.y - 16, wide = z.x + z.w - a.x + pad * 2, base = v.hard ? 16 : 46, high = a.h + 16 + base;
  const shake = v.no ? Math.sin(v.now * 60) * v.no * 5 : 0;
  g.save();
  g.translate(shake, 0);
  shackle(g, x + wide / 2, y + 8, clamp(y - v.top - 22, 30, 64), v.open);
  g.beginPath();
  g.roundRect(x, y, wide, high, 16);
  g.fillStyle = v.lit > 0.5 && v.open > 0.5 ? NIGHT.wood : NIGHT.wall2;
  g.fill();
  for (const d of wheels) drum(g, d, v);
  // 要轉到的數字刻在輪子下面，對上的亮起來
  if (!v.hard) for (const d of wheels) text(g, d.goal!, d.x + d.w / 2, y + high - 22, 25, d.own === d.goal ? NIGHT.yellow : NIGHT.cream);
  g.restore();
  if (v.hard) cells(g, v, y + high + 8);
  else road(g, v);
}

function shackle(g: G, x: number, y: number, half: number, open: number) {
  const k = ease.outBack(clamp(open, 0, 1)), thick = 17;
  g.save();
  // 開了就往上彈，繞著右腳轉開。轉太多會撞到標題
  g.translate(x + half, y - k * 8);
  g.rotate(k * 0.3);
  g.strokeStyle = NIGHT.steel;
  g.lineWidth = thick;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(0, k * 20);
  g.arc(-half, 0, half, 0, Math.PI, true);
  g.stroke();
  g.restore();
}

function drum(g: G, d: Wheel, v: LockLook) {
  const cx = d.x + d.w / 2, cy = d.y + d.h / 2, R = d.h * 0.62, size = Math.min(d.w * 0.86, d.h * 0.42);
  g.save();
  g.beginPath();
  g.roundRect(d.x, d.y, d.w, d.h, 9);
  g.clip();
  box(g, d.x, d.y, d.w, d.h, NIGHT.cream);
  const band = notch(d.h) * 0.98, still = Math.abs(d.pos - Math.round(d.pos)) < 0.12;
  if (v.no > 0.02) { g.globalAlpha = clamp(v.no * 2, 0, 1); box(g, d.x, cy - band / 2, d.w, band, NIGHT.red); }
  else if (v.lit > 0 && !d.busy) { g.globalAlpha = v.lit; box(g, d.x, cy - band / 2, d.w, band, NIGHT.yellow); }
  g.globalAlpha = 1;
  const mid = Math.round(d.pos);
  for (let k = mid - 2; k <= mid + 2; k++) {
    const a = (k - d.pos) * TURN;
    if (Math.abs(a) > 1.4) continue;
    const y = cy + Math.sin(a) * R, n = mod(k), bad = d.tried.has(n) && n !== d.own;
    g.save();
    g.translate(cx, y);
    g.scale(1, Math.cos(a));
    text(g, n, 0, 2, size, v.no > 0.4 && k === mid && still ? NIGHT.cream : bad ? '#aaa396' : NIGHT.ink);
    if (bad && !(k === mid && v.no > 0.02)) box(g, -size * 0.36, -2, size * 0.72, 4, RED);
    g.restore();
    const e = (k + 0.5 - d.pos) * TURN;
    if (Math.abs(e) < 1.3) { g.globalAlpha = 0.22; box(g, d.x, cy + Math.sin(e) * R - 1, d.w, 2, NIGHT.ink); g.globalAlpha = 1; }
  }
  // 上下兩頭暗下去，看起來才是圓的
  const dark = g.createLinearGradient(0, d.y, 0, d.y + d.h);
  for (const [at, alpha] of [[0, 0.82], [0.28, 0.1], [0.5, 0], [0.72, 0.1], [1, 0.82]] as const) dark.addColorStop(at, `rgba(28,26,43,${alpha})`);
  g.fillStyle = dark;
  g.fillRect(d.x, d.y, d.w, d.h);
  g.restore();
  if (d.busy) { g.strokeStyle = NIGHT.yellow; g.lineWidth = 3; g.beginPath(); g.roundRect(d.x, d.y, d.w, d.h, 9); g.stroke(); }
}

/** 走過的數一盞一盞留在路上，終點那盞還沒亮 */
export const gapFor = (w: number) => (w < 700 ? 60 : 84);
function road(g: G, v: LockLook) {
  const { w, ground, path } = v, gap = gapFor(w), size = w < 700 ? 0.3 : 0.4, end = w - (w < 700 ? 34 : Math.max(80, w / 2 - 420)), x0 = w < 700 ? 34 : Math.max(80, w / 2 - 420);
  const x = (i: number) => x0 + (i - v.slide) * gap, won = path[path.length - 1] === v.goal, font = w < 700 ? 18 : 22;
  g.save();
  g.beginPath();
  g.rect(0, 0, end - gap * 0.55, v.h);
  g.clip();
  path.forEach((n, i) => {
    if ((won && i === path.length - 1) || x(i) < -40) return;
    const now = i === path.length - 1;
    lamp(g, x(i), ground, { size, spread: gap * 0.36, glow: now ? 1 : 0.75 });
    text(g, n, x(i), ground + 21, font, now ? NIGHT.yellow : NIGHT.cream);
  });
  g.restore();
  const next = x(path.length);
  if (!won) for (let q = next - gap * 0.2; q < end - gap * 0.4; q += 13) dot(g, q, ground + 21, 1.8, NIGHT.dim);
  if (v.trial) {
    const t = v.trial, up = clamp(t.k * 6, 0, 1);
    lamp(g, next, ground, { size, spread: gap * 0.36, up, glow: up, color: NIGHT.red });
    g.globalAlpha = clamp(t.k * 3, 0, 1);
    box(g, next - gap * 0.45, ground + 8, gap * 0.9, 26, NIGHT.road);
    text(g, t.n, next, ground + 21, font, RED);
    g.globalAlpha = 1;
  }
  lamp(g, end, ground, { size: size * 1.35, spread: gap * 0.4, glow: won ? 1 : 0 });
  text(g, v.goal, end, ground + 21, font, won ? NIGHT.yellow : NIGHT.cream);
  if (v.trial) { g.globalAlpha = clamp(v.trial.k * 3, 0, 1); text(g, v.trial.note, clamp(next, 80, w - 80), ground + 46, 16, RED); g.globalAlpha = 1; }
}

/** 六個輪子各攤開成十格：自己那格是黃的，試過的塗掉 */
function cells(g: G, v: LockLook, y0: number) {
  const row = Math.min(27, (v.ground - 6 - y0) / 10), size = Math.min(18, row * 0.92);
  for (const d of v.wheels) {
    const cx = d.x + d.w / 2, half = Math.min(d.w * 0.44, 30);
    for (let n = 0; n < 10; n++) {
      const y = y0 + (n + 0.5) * row, own = n === d.own, gone = d.tried.has(n);
      box(g, cx - half, y - row * 0.43, half * 2, row * 0.86, own ? NIGHT.yellow : gone ? NIGHT.road : NIGHT.wall);
      text(g, n, cx, y + 1, size, own ? NIGHT.ink : gone ? '#77748f' : NIGHT.cream);
      if (gone) box(g, cx - half * 0.7, y - 1.5, half * 1.4, 3, NIGHT.red);
    }
  }
  const t = v.trial, x = v.w / 2;
  text(g, t ? t.n + t.note : '294001', x, v.ground + 22, 24, t ? RED : NIGHT.yellow);
  text(g, `塗掉 ${v.count} 格，一共 54 格`, x, v.ground + 49, 17, NIGHT.cream);
}
