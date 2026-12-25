/**
 * 捲的畫面，全部是純函式。
 * 鏡頭是平行投影：一開始從側面看，路是一條線、燈站著；捲的時候慢慢抬到正上方，燈就變成一個點。
 */
import { clamp, lerp } from '@/lib/kit';
import { NIGHT, backdrop, dot, lamp, person, text, type G, type Scene } from '../night';
import { END, isPrime, spell } from '../numbers';
import { LAMPS, along, bend, cellAt, columns, put, spot, turnAt, type Bend } from './path';

const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const TAU = Math.PI * 2;
/** 寫在路面上的數字，和 NIGHT.wall 的對比 5:1，同 primes.css 的 --dim */
const PALE = '#b3b0cf';

export interface Plan {
  /** 螺旋可以用的範圍，下面留給一句話和兩排按鈕 */
  top: number;
  bottom: number;
  /** 直路上 1 站在哪裡、一步多寬 */
  startX: number;
  startY: number;
  step: number;
  midX: number;
  midY: number;
  /** 65,640 格全部看得到時，一格幾 px */
  full: number;
  /** 一圈幾格那邊，第一圈從哪裡開始 */
  rowsTop: number;
}

export function plan({ w, h }: Scene): Plan {
  const small = w <= 640;
  // 76 是「換玩法」那排，其他是 Coil.astro 的 .foot：一句話、拉桿、按鈕（桌機排成一排）
  const bottom = h - 76 - (small ? 156 : 122), top = small ? 122 : 62;
  return {
    top, bottom, startX: small ? 84 : Math.round(w * 0.16), startY: Math.round(Math.min(h * 0.67, bottom - 58)), step: small ? 62 : 74,
    midX: w / 2, midY: (top + bottom) / 2, full: Math.min(w - 4, bottom - top) / 257, rowsTop: small ? 152 : 146,
  };
}

/** 捲了 t 時一格幾 px：先看得到數字，最後整條路都在畫面裡 */
export const cellFor = (p: Plan, t: number): number => p.step * (p.full / p.step) ** t;
/** 放大到這麼多格寬 */
export const cellAcross = (p: Plan, cells: number): number => (p.full * 257) / cells;
/** 一圈 w 格時一格幾 px */
export const cellRows = (s: Scene, w: number): number => Math.min(28, (s.w - 32) / w);

export interface View {
  /** 捲了多少，0～1 */
  t: number;
  /** 中間那格的數，換的時候有小數，燈就順著路流 */
  c: number;
  cell: number;
  /** 鏡頭離中心幾格 */
  panX: number;
  panY: number;
  /** 0 真燈 ～ 1 假燈 */
  fake: number;
  fakes: Uint32Array;
  /** 0 螺旋 ～ 1 一圈 w 格 */
  rows: number;
  w: number;
  /** 描對角線：這條要描幾格、描到第幾格（多出來的一格是熄掉的那格）、旁邊暗下去多少 */
  line: { c: number; long: number; on: (n: number) => boolean } | null;
  drawn: number;
  dim: number;
  /** 圈起來的那個數，和它要不要寫字 */
  mark: { n: number; label: boolean } | null;
}

/** 有底色的小標，壓在燈上才讀得到 */
function tag(g: G, s: Scene, str: string, x: number, y: number, color: string, size = 17) {
  g.font = `${size}px Huninn, "PingFang TC", "Microsoft JhengHei", sans-serif`;
  const half = g.measureText(str).width / 2 + 8;
  x = clamp(x, half + 6, s.w - half - 6);
  g.globalAlpha = 0.92;
  g.fillStyle = NIGHT.ink;
  g.fillRect(x - half, y - size * 0.78, half * 2, size * 1.56);
  g.globalAlpha = 1;
  text(g, str, x, y + 1, size, color);
}

const shape: Bend = bend(0);
const o = { x: 0, y: 0 };

export function paint(g: G, s: Scene, v: View) {
  const p = plan(s);
  bend(turnAt(v.t), shape);
  // 滾筒一律從正上方看
  const tilt = (Math.PI / 2) * lerp(smooth(0.01, 0.3, v.t), 1, smooth(0, 0.6, v.rows)), flat = Math.sin(tilt), stand = Math.cos(tilt);
  const go = smooth(0, 0.42, v.t), ax = lerp(p.startX, p.midX, go), ay = lerp(p.startY, p.midY, go);
  const { cell, rows } = v;
  const rc = cellRows(s, v.w), rx = s.w / 2 - (v.w * rc) / 2, ry = p.rowsTop;
  const unit = lerp(cell, rc, rows);

  g.fillStyle = NIGHT.road;
  g.fillRect(0, 0, s.w, s.h);
  // 鏡頭抬起來，地平線就往上跑出畫面
  const horizon = lerp(ay, -40, smooth(0, 0.055, v.t));
  if (horizon > 8 && rows < 1) { g.globalAlpha = 1 - rows; backdrop(g, s, 0, horizon); g.globalAlpha = 1; }

  // 路面
  if (rows < 1 && cell > 5 && flat > 0.02) {
    g.save();
    g.globalAlpha = clamp((cell - 5) / 24, 0, 1) * (1 - rows);
    g.translate(ax, ay);
    g.scale(cell, -cell * flat);
    g.translate(-v.panX, -v.panY);
    g.beginPath();
    g.moveTo(-0.36, 0);
    for (let j = 1; j < shape.x.length; j++) g.lineTo(shape.x[j]!, shape.y[j]!);
    g.strokeStyle = NIGHT.wall;
    g.lineWidth = 0.74;
    g.lineJoin = 'round';
    g.stroke();
    g.restore();
  }
  const rowsShown = Math.floor((p.bottom - ry) / rc);
  if (rows > 0) {
    g.fillStyle = NIGHT.wall;
    g.globalAlpha = rows * clamp((rc - 5) / 9, 0, 1);
    for (let r = 0; r < rowsShown; r++) g.fillRect(rx, ry + (r + 0.13) * rc, v.w * rc, rc * 0.74);
    // 燈排得成直行的時候才有光柱，一圈不是整數格就散掉
    const w = Math.round(v.w), sharp = 1 - clamp(Math.abs(v.w - w) * 5, 0, 1);
    g.fillStyle = NIGHT.yellow;
    g.globalAlpha = 0.17 * rows ** 3 * sharp;
    if (sharp) busyOf(w).forEach((on, i) => { if (on) g.fillRect(rx + i * rc, ry - 14, rc, rowsShown * rc + 14); });
    g.globalAlpha = 1;
  }

  /** 路上的數 n（可以有小數）在畫面的哪裡，放進 o。還沒走到的回 false */
  const place = (n: number): boolean => {
    const at = n - v.c;
    if (at <= -1 && rows === 0) return false;
    if (rows < 1) {
      put(shape, Math.max(0, at), o);
      o.x = ax + (o.x - v.panX) * cell;
      o.y = ay - (o.y - v.panY) * cell * flat;
    }
    if (rows > 0) {
      // 前面的先走，看起來才是一格一格繞上去的
      const k = smooth(0, 1, rows * 1.5 - 0.5 * Math.min(1, n / 600)), r = Math.floor((n - 1) / v.w);
      const x = rx + (n - 1 - r * v.w + 0.5) * rc, y = ry + (r + 0.5) * rc;
      o.x = rows < 1 ? lerp(o.x, x, k) : x;
      o.y = rows < 1 ? lerp(o.y, y, k) : y;
    }
    return o.x > -unit && o.x < s.w + unit && o.y > -unit && o.y < (rows === 1 ? ry + rowsShown * rc : p.bottom + unit + 170 * stand);
  };

  // 燈
  const seen: number[] = []; // x, y 輪流放
  for (let i = 0; i < LAMPS.length; i++) {
    const real = LAMPS[i]!;
    if (place(v.fake ? lerp(real, v.fakes[i]!, v.fake) : real)) seen.push(o.x, o.y);
    else if (rows === 1 && v.fake === 0 && real > v.w * rowsShown + 60) break;
  }
  // 假燈不是黃的，但也不能比較暗，不然斜線看不清楚會怪到顏色頭上
  const color = v.fake > 0.5 ? NIGHT.cream : NIGHT.yellow, base = 1 - 0.62 * v.dim;
  if (stand > 0.03 && rows < 0.5) {
    const size = s.u * clamp(cell / p.step, 0, 1), order: [number, number][] = [];
    for (let i = 0; i < seen.length; i += 2) order.push([seen[i]!, seen[i + 1]!]);
    order.sort((a, b) => a[1] - b[1]);
    for (const [x, y] of order) {
      g.globalAlpha = clamp(stand * 2.5, 0, 1) * (1 - rows * 2);
      lamp(g, x, y, { size, up: stand, color, spread: Math.min(66 * size, cell * 0.9) });
    }
  }
  if (flat > 0.02) {
    g.fillStyle = color;
    const r = unit * 0.42;
    if (unit < 6) {
      const side = Math.max(1.6, unit * 0.92);
      g.globalAlpha = base;
      for (let i = 0; i < seen.length; i += 2) g.fillRect(seen[i]! - side / 2, seen[i + 1]! - side / 2, side, side);
    } else {
      for (const [k, a] of [[1.7, 0.16], [1, 1]] as const) {
        g.globalAlpha = a * flat * base;
        g.beginPath();
        for (let i = 0; i < seen.length; i += 2) { g.moveTo(seen[i]! + r * k, seen[i + 1]!); g.ellipse(seen[i]!, seen[i + 1]!, r * k, r * k * flat, 0, 0, TAU); }
        g.fill();
      }
    }
  }
  g.globalAlpha = 1;

  // 數字。夠大才寫
  const legible = clamp((unit - 17) / 4, 0, 1) * (rows < 0.5 ? 1 - rows * 4 : rows * 4 - 3) * (v.fake > 0 && v.fake < 1 ? 0 : 1);
  if (legible > 0) {
    const real = v.fake < 0.5, lit = (n: number) => (real ? isPrime(n) : fakeSet(v.fakes).has(n));
    const write = (n: number) => {
      if (n < 1 || n > END || !place(n) || n - v.c < -0.5) return;
      const on = lit(n), size = Math.min(21, unit * (n > 9999 ? 0.29 : n > 999 ? 0.34 : 0.42) + 6 * stand);
      g.globalAlpha = legible;
      text(g, n, o.x, o.y + 32 * s.u * stand + 0.5, size, !on ? (flat > 0.3 ? PALE : NIGHT.dim) : flat > 0.6 ? NIGHT.ink : NIGHT.yellow);
    };
    if (rows > 0.5) for (let n = 1; n <= v.w * rowsShown; n++) write(n);
    else if (v.t === 1) {
      const rw = Math.ceil(s.w / 2 / cell) + 1, rh = Math.ceil((p.bottom - ay) / cell) + 3, cx = Math.round(v.panX), cy = Math.round(v.panY), c = Math.ceil(v.c - 1e-6);
      for (let y = cy - rh; y <= cy + rh; y++) for (let x = cx - rw; x <= cx + rw; x++) write(cellAt(x, y) + c);
    } else for (let n = Math.ceil(v.c), last = n + 1200; n < last; n++) write(n);
    g.globalAlpha = 1;
  }

  if (stand > 0.7 && rows === 0) { g.globalAlpha = clamp((stand - 0.7) / 0.2, 0, 1); person(g, ax - 48 * s.u, ay, { size: s.u * 1.12 }); g.globalAlpha = 1; }

  const at = (x: number, y: number): [number, number] => [ax + (x - v.panX) * cell, ay - (y - v.panY) * cell];
  if (v.line && v.drawn > 0 && rows === 0) diagonal(g, s, v, at, color);
  if (v.mark && rows === 0) {
    const n = v.mark.n;
    put(shape, n - Math.round(v.c), o);
    const [x, y] = at(o.x, o.y), r = Math.max(7, cell * 0.52);
    g.strokeStyle = NIGHT.cream;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.stroke();
    if (v.mark.label) tag(g, s, n.toLocaleString('en-US'), x, y - r - 18 < p.top ? y + r + 18 : y - r - 18, isPrime(n) ? NIGHT.yellow : NIGHT.cream);
  }

  // 放大時燈會鋪滿整張畫布，標題和按鈕後面要暗下來才讀得到字
  const veil = smooth(0.1, 0.3, v.t) * (1 - rows);
  if (veil && s.w <= 640) {
    // 手機放大後燈鋪到標題後面：整條暗下來
    const sky = g.createLinearGradient(0, p.top - 24, 0, p.top + 10);
    sky.addColorStop(0, `${NIGHT.road}e8`);
    sky.addColorStop(1, `${NIGHT.road}00`);
    g.globalAlpha = veil * (1 - rows);
    g.fillStyle = sky;
    g.fillRect(0, 0, s.w, p.top + 10);
    g.globalAlpha = 1;
  }
  if (veil) {
    const small = s.w <= 640, glow = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, NIGHT.road);
    glow.addColorStop(0.55, `${NIGHT.road}d0`);
    glow.addColorStop(1, `${NIGHT.road}00`);
    g.save();
    g.globalAlpha = veil;
    g.translate(small ? 110 : 140, 80);
    g.scale(300, small ? 64 : 88);
    g.fillStyle = glow;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  const fade = g.createLinearGradient(0, p.bottom - 6, 0, p.bottom + 14);
  fade.addColorStop(0, `${NIGHT.road}00`);
  fade.addColorStop(1, NIGHT.road);
  g.fillStyle = fade;
  // 直路的時候字就寫在這個位置，不能遮
  g.globalAlpha = Math.max(smooth(0.05, 0.2, v.t), rows);
  g.fillRect(0, p.bottom - 6, s.w, s.h);
  g.globalAlpha = 1;
}

/** 從中心往兩頭描，亮一盞描一格；最後那格不亮，圈起來 */
function diagonal(g: G, s: Scene, v: View, at: (x: number, y: number) => [number, number], color: string) {
  const { c, long, on } = v.line!, n = Math.min(long, Math.floor(v.drawn)), { cell } = v;
  if (!n) return;
  const [x0, y0] = at(...spot(n - 1)), [x1, y1] = at(...spot(Math.max(0, n - 2)));
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.globalAlpha = 0.34;
  g.lineWidth = cell * 0.95;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  const big = cell > 20 ? 0.44 : 0.56;
  for (let k = 0; k < n; k++) {
    const [x, y] = at(...spot(k)), fresh = clamp(1 - (v.drawn - k) / 5, 0, 1);
    if (!on(along(c, k))) continue;
    g.globalAlpha = 0.25;
    dot(g, x, y, cell * (0.95 + fresh * 0.9), color);
    g.globalAlpha = 1;
    dot(g, x, y, cell * (big + fresh * 0.35), color);
    if (cell > 20) text(g, along(c, k), x, y + 0.5, Math.min(21, cell * (along(c, k) > 999 ? 0.34 : 0.42)), NIGHT.ink);
  }
  g.globalAlpha = 1;
  if (v.drawn < long + 1 || long < 2) return;
  const end = along(c, long), [ex, ey] = at(...spot(long));
  if (on === isPrime) {
    g.strokeStyle = NIGHT.red;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(ex, ey, Math.max(7, cell * 0.62), 0, TAU);
    g.stroke();
    tag(g, s, `${end} = ${spell(end)}`, ex + (long % 2 ? 0 : 30), ey + (long % 2 ? -1 : 1) * (cell * 0.62 + 20), NIGHT.cream);
  }
  // 小到看不見數字時，補兩個路標
  if (cell > 20) return;
  const [mx, my] = at(0, 0);
  tag(g, s, `${c}`, mx + cell * 1.6 + 14, my + cell * 1.2 + 8, NIGHT.yellow);
  if (on(along(c, long - 1))) tag(g, s, `${along(c, long - 1)}`, x0 + (long % 2 ? -1 : 1) * (cell + 28), y0, NIGHT.yellow);
}

const busy = new Map<number, boolean[]>();
const busyOf = (w: number) => busy.get(w) ?? busy.set(w, columns(w).busy).get(w)!;
const sets = new WeakMap<Uint32Array, Set<number>>();
/** 假燈的集合，算一次就留著 */
export const fakeSet = (f: Uint32Array) => sets.get(f) ?? sets.set(f, new Set(f)).get(f)!;
