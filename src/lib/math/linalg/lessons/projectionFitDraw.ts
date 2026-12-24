/** 投影第二幕的畫面：一枝拴滿橡皮筋的長鉛筆；右邊那張在空中的平面。純畫圖 */
import { lerp } from '@/lib/kit';
import { marker, PENS, write, YELLOW, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { drawBand, drawPin } from './projectionDraw';
import { best, dot3, heightAt, LIFT, onPlane, see, TILT, UP, type Camera, type Rod, type Vec3 } from './projectionFit';
import { chartBlocks, cornersOf, edgesFor, edgesNow, handleArc, handleBlocks, heightAway, list, middle, shadowOf, spaceWords, TINY, type Edges, type Keep } from './projectionSpace';
import { NEVER, type Box } from './spots';

export interface Fit {
  dots: readonly Pt[];
  /** 正在被擦掉的點，和擦到剩多少 */
  rubbed: readonly { at: Pt; alpha: number }[];
  rod: Rod;
  /** 橡皮筋橫向的抖動，px */
  hum: number;
  /** 0～1：停穩了 */
  still: number;
  bill: number;
  /** 帳條多長算滿 */
  full: number;
  least: number;
  /** 搗蛋的那個點 */
  odd: number | null;
  say?: string;
  left: number;
  /** 0～1：右邊的平面浮出來 */
  space: number;
  /** 0～1：三條橡皮筋飛過去接成一條 */
  flight: number;
  cam: Camera;
  /** 影子底下的黃色圓底多大（px），0 是現在不能抓。平面會蓋掉骨架墊在底下的那個，所以在平面上再畫一次 */
  grab: number;
  /** 轉平面的把手：0 沒有，1 在，2 手在上面 */
  handle: 0 | 1 | 2;
  /** 右邊的字上一格寫在哪 */
  keep: Keep;
  /** 疊在紙上的按鈕（px），字不要寫到底下去 */
  taken: readonly Box[];
}

const INK = PENS.ink.color;

/** 一枝六角鉛筆，從 a 躺到 b；筆芯剛好在 a、b 連成的線上 */
function drawPencil(p: Plot, a: Pt, b: Pt): void {
  const { g } = p;
  const [[x0, y0], [x1, y1]] = [p.px(a), p.px(b)];
  const len = Math.hypot(x1 - x0, y1 - y0);
  const r = Math.min(Math.max(p.ux * 0.075, 5), 7.5);
  const wood = r * 4.2;
  g.save();
  g.translate(x0, y0);
  g.rotate(Math.atan2(y1 - y0, x1 - x0));
  const outline = () => {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(wood, -r);
    g.lineTo(len, -r);
    g.lineTo(len, r);
    g.lineTo(wood, r);
    g.closePath();
  };
  g.save();
  g.translate(4, 8);
  g.fillStyle = 'rgba(31, 58, 110, 0.12)';
  outline();
  g.fill();
  g.restore();
  g.fillStyle = '#f0e4d2';
  outline();
  g.fill();
  // 筆身三個面
  const tail = r * 4.6;
  for (const [y, h, c] of [[-r, r * 0.66, '#5b83c9'], [-r * 0.36, r * 0.86, '#3763ad'], [r * 0.48, r * 0.52, '#274d92']] as const) {
    g.fillStyle = c;
    g.beginPath();
    // 削過的邊是波浪
    g.moveTo(wood + r * 0.9, y);
    g.quadraticCurveTo(wood - r * 0.2, y + h / 2, wood + r * 0.9, y + h);
    g.lineTo(len - tail, y + h);
    g.lineTo(len - tail, y);
    g.fill();
  }
  g.fillStyle = INK;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(wood * 0.34, -r * 0.34);
  g.lineTo(wood * 0.34, r * 0.34);
  g.fill();
  // 鐵箍和橡皮擦
  g.fillStyle = '#cdd6e4';
  g.fillRect(len - tail, -r, tail * 0.5, r * 2);
  g.fillStyle = '#e88f84';
  g.beginPath();
  g.roundRect(len - tail * 0.5, -r, tail * 0.5, r * 2, [0, r * 0.8, r * 0.8, 0]);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(wood, -r);
  g.lineTo(len - tail * 0.5, -r);
  g.roundRect(len - tail * 0.5, -r, tail * 0.5, r * 2, [0, r * 0.8, r * 0.8, 0]);
  g.moveTo(len - tail * 0.5, r);
  g.lineTo(wood, r);
  g.lineTo(0, 0);
  g.moveTo(len - tail, -r);
  g.lineTo(len - tail, r);
  g.stroke();
  g.restore();
}

/** 橡皮筋繞過鉛筆的那一圈 */
function drawLoop(p: Plot, at: Pt, wide: number): void {
  const { g } = p;
  const [x, y] = p.px(at);
  const r = Math.min(Math.max(p.ux * 0.075, 5), 7.5) + 1.5;
  g.save();
  g.strokeStyle = PENS.red.color;
  g.lineWidth = 2.6 * wide;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 1.5, y - r);
  g.quadraticCurveTo(x + 2.5, y, x - 0.5, y + r);
  g.stroke();
  g.restore();
}

/** 鉛筆很陡的時候，第一條橡皮筋會伸進左上角的評語，它的圈號要往下讓多少 px */
function dodge(p: Plot, f: Fit, [x, y]: Pt, size: number): number {
  if (!f.say) return 0;
  const [left, foot, each] = p.w < 600 ? [14, 86, 18] : [70, 125, 24];
  const right = f.left + left + f.say.length * each;
  return x - 9 - size < right ? Math.max(foot + size * 0.6 - y, 0) : 0;
}

/** 左上角的帳：誤差平方和，一條會伸縮的紅線，最短到哪裡用鉛筆記著 */
function drawBill(p: Plot, f: Fit): void {
  const small = p.w < 600;
  const [x, y] = [f.left + (small ? 14 : 70), small ? 28 : 44];
  // 手機三個點的時候，上面那張圖就在旁邊
  const long = small ? lerp(Math.min(p.w * 0.5, 190), 112, f.space) : 300;
  const { g } = p;
  p.text(`總帳 ${num(f.bill, 1)}`, p.inv([x, y]), { pen: 'red', size: small ? 23 : 32, part: 'r' });
  const top = y + (small ? 21 : 30);
  const at = (v: number) => x + Math.min(v / f.full, 1.08) * long;
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = PENS.red.color;
  g.lineWidth = small ? 6 : 8;
  g.beginPath();
  g.moveTo(x + 3, top);
  g.lineTo(Math.max(at(f.bill), x + 3), top);
  g.stroke();
  g.restore();
  if (f.still > 0.02) {
    const m = at(f.least);
    p.ink([[m, top - 11], [m, top + 11]], { pen: 'ink', width: 2.4, seed: 61, alpha: f.still });
  }
  if (f.say) p.text(f.say, p.inv([x, top + (small ? 26 : 38)]), { pen: 'red', size: small ? 18 : 24 });
}

const mix = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** 三條誤差依序沿著三個軸走：從影子走到懸空的那個點 */
export function legs(dots: readonly Pt[], r: Rod): Vec3[] {
  const q = [...shadowOf(dots, r)];
  const out: Vec3[] = [[q[0], q[1], q[2]]];
  dots.forEach(([, y], i) => {
    q[i] = y;
    out.push([q[0], q[1], q[2]]);
  });
  return out;
}

/** 線段在平面上面（side 是 1）或下面（−1）的那一截；都在另一邊就沒有 */
export function part(a: Vec3, b: Vec3, side: 1 | -1): [Vec3, Vec3] | null {
  const [h, k] = [dot3(a, UP) * side, dot3(b, UP) * side];
  // 整條躺在平面上的算上面
  if (h <= 1e-9 && k <= 1e-9) return side === 1 && h > -1e-9 && k > -1e-9 ? [a, b] : null;
  if (h >= -1e-9 && k >= -1e-9) return [a, b];
  const t = h / (h - k);
  const cut = a.map((v, i) => lerp(v, b[i], t)) as unknown as Vec3;
  return h > 0 ? [a, cut] : [cut, b];
}

/** 右前角外面的弧形雙箭頭：抓這裡是轉平面，不是搬點。黃色只留給可以搬的點 */
function drawHandle(p: Plot, f: Fit, edges: Edges): void {
  if (!f.handle) return;
  const on = f.handle === 2;
  const arc = handleArc(edges, 12).map((q) => p.px(see(f.cam, q)));
  const o = { pen: 'ink', width: on ? 4 : 2.8 } as const;
  p.ink(arc, { ...o, seed: 741, taper: 0 });
  const wing = p.w < 600 ? 9 : 12;
  for (const [tip, from, seed] of [[arc[0], arc[3], 742], [arc[12], arc[9], 744]] as const) {
    const t = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
    for (const side of [2.5, -2.5]) p.ink([[tip[0] + Math.cos(t + side) * wing, tip[1] + Math.sin(t + side) * wing], tip], { ...o, seed: seed + (side > 0 ? 0 : 1), taper: 0.1 });
  }
}

/** 隔著平面那張紙看，剩多少顏色 */
const VEIL = 0.6;

function drawSpace(p: Plot, f: Fit): void {
  const { g } = p;
  const { cam, dots } = f;
  const three = dots.length === 3;
  const small = p.w < 600;
  const edges = three ? edgesNow(dots, f.rod) : edgesFor([]);
  const rim = cornersOf(edges).map((q) => see(cam, q));
  const corners = rim.map((c) => p.px(c));
  const paper = () => {
    g.beginPath();
    corners.forEach((c) => g.lineTo(...c));
    g.closePath();
  };
  const path = three ? legs(dots, f.rod) : [];
  const [foot, , , y] = path;
  const whole = Math.min(Math.max(f.flight * 4 - 3, 0), 1);
  /** 第 i 條飛到了沒 */
  const landed = (i: number) => Math.min(Math.max(f.flight * 1.7 - i * 0.35, 0), 1);

  /** 平面上面、或下面的東西 */
  const things = (side: 1 | -1) => {
    if (!three) return;
    dots.forEach((_, i) => {
      const seg = landed(i) >= 1 && part(path[i], path[i + 1], side);
      if (seg) p.line(see(cam, seg[0]), see(cam, seg[1]), { pen: 'red', width: 3.2, seed: 760 + i, taper: 0 });
    });
    const mine = (dot3(y, UP) >= 0 ? 1 : -1) === side;
    if (!mine) return;
    if (whole > 0) {
      g.save();
      g.globalAlpha *= whole;
      drawBand(p, see(cam, y), see(cam, foot), f.hum, 0, { wide: 0.7, part: 'r' });
      g.restore();
    }
    drawPin(p, see(cam, y), { r: small ? 8 : 10 });
  };
  /** 直角記號。在平面底下也畫在紙面上（淡一點），不然隔著紙幾乎看不到 */
  const square = () => {
    if (whole <= 0 || f.still <= 0.5 || Math.hypot(...foot.map((v, i) => v - y[i])) <= 0.4) return;
    const side = Math.sign(dot3(y, UP)) || 1;
    // 兩個方向都是直角，才算真的垂直於整張平面
    g.save();
    g.globalAlpha *= whole * (f.still - 0.5) * 2 * (side > 0 ? 1 : 0.6);
    const s = 0.42;
    for (const [along, seed] of [[LIFT, 71], [TILT, 74]] as const) {
      const l = Math.hypot(...along);
      const step = (t: number, h: number): Pt => see(cam, foot.map((v, i) => v + (along[i] / l) * t * s + (side * UP[i] * h * s) / Math.sqrt(6)) as unknown as Vec3);
      p.curve([step(1, 0), step(1, 1), step(0, 1)], { pen: 'red', width: 2.2, seed, part: '90' });
    }
    g.restore();
  };

  g.save();
  g.globalAlpha *= f.space;
  // 影子底下那張紙
  g.save();
  g.translate(0, 9);
  g.fillStyle = 'rgba(31, 58, 110, 0.10)';
  paper();
  g.fill();
  g.restore();
  g.fillStyle = '#fbfcfe';
  paper();
  g.fill();
  // 在平面底下的：露在紙邊外面的照畫，被紙蓋住的隔著紙看
  g.save();
  g.beginPath();
  g.rect(0, 0, p.w, p.h);
  corners.forEach((c, i) => (i ? g.lineTo(...c) : g.moveTo(...c)));
  g.closePath();
  g.clip('evenodd');
  things(-1);
  g.restore();
  g.save();
  paper();
  g.clip();
  things(-1);
  g.fillStyle = `rgba(251, 252, 254, ${VEIL})`;
  paper();
  g.fill();
  g.restore();

  p.fillPx(corners, 'ink', { part: 'A', seed: 3, alpha: 0.22 });
  const on = (m: number, k: number) => see(cam, onPlane(m, k));
  const [m0, m1, k0, k1] = edges;
  for (let m = Math.ceil(m0); m < m1; m++) p.line(on(m, k0), on(m, k1), { pen: 'print', width: 1, seed: 700 + m });
  for (let k = Math.floor(k0) + 1; k < k1; k++) p.line(on(m0, k), on(m1, k), { pen: 'print', width: 1, seed: 720 + k });
  p.poly(rim, { width: 2, seed: 730 });
  drawHandle(p, f, edges);
  if (!three) return g.restore();

  // 最好的那枝鉛筆在哪：鉛筆還沒擺好的時候，它也一直在那裡
  const [sx, sy] = p.px(see(cam, shadowOf(dots, { x: f.rod.x, y: best(dots, f.rod.x), v: [0, 0] })));
  g.save();
  g.fillStyle = 'rgba(31, 58, 110, 0.3)';
  g.beginPath();
  g.ellipse(sx, sy, 13, Math.max(13 * cam.tip, 3), 0, 0, 7);
  g.fill();
  g.restore();

  square();
  if (f.grab) {
    const [x, y] = p.px(see(cam, foot));
    g.fillStyle = YELLOW;
    g.beginPath();
    g.arc(x, y, p.lit === 'q' ? Math.max(f.grab, 19) : f.grab, 0, 7);
    g.fill();
  }

  // 三條橡皮筋從左邊飛過來，頭尾相接
  dots.forEach(([x, high], i) => {
    const t = landed(i);
    if (t <= 0 || t >= 1) return;
    const e = t * t * (3 - 2 * t);
    p.line(mix([x, heightAt(f.rod, x)], see(cam, path[i]), e), mix([x, high], see(cam, path[i + 1]), e), { pen: 'red', width: lerp(5, 3.2, e), seed: 760 + i, taper: 0 });
  });
  // 黃底已經在了，再疊一層螢光筆會變成橘色
  p.dot(see(cam, foot), { r: small ? 6 : 7.5, part: f.grab ? undefined : 'q', seed: 751 });
  things(1);

  const words = spaceWords(
    p,
    {
      y: p.px(see(cam, y)),
      q: p.px(see(cam, foot)),
      legs: dots.map((_, i) => [p.px(see(cam, path[i])), p.px(see(cam, path[i + 1]))] as const),
      text: [list(y), list(foot)],
      grab: f.grab,
      taken: [...f.taken.map((box) => ({ box, cost: NEVER })), ...chartBlocks(p, dots, f.rod), ...(f.handle ? handleBlocks(p, cam, edges) : [])],
    },
    f.keep,
  );
  Object.assign(f.keep, { y: words.y.pick, q: words.q.pick, legs: words.legs.map((l) => l?.pick ?? -1) });
  words.legs.forEach((l, i) => l && landed(i) >= 1 && p.text('①②③'[i], p.inv([l.x, l.y]), { pen: 'red', size: small ? 17 : 21, align: 'center' }));
  const size = small ? 16 : 21;
  for (const [name, q, at] of [['y', y, words.y], ['q', foot, words.q]] as const) {
    // 螢光筆只畫到字那麼長，p.text 的會多出一截，蓋到旁邊的圈號
    const line: Pt[] = [[at.box[0] + 8, at.y], [at.box[2] - 8, at.y]];
    p.hits.push({ part: name, points: line, area: false });
    if (p.lit === name) marker(g, line, size * 1.1);
    write(g, list(q), at.x, at.y, { size, align: at.align });
  }
  g.restore();
}

export function drawFit(p: Plot, f: Fit): void {
  const { g } = p;
  const small = p.w < 600;
  const three = f.space;
  p.line([0, 0], [three > 0 ? lerp(40, 4, three) : 40, 0], { pen: 'pencil', width: 1.5, seed: 41 });
  p.line([0, 0], [0, three > 0 ? lerp(40, 6.2, three) : 40], { pen: 'pencil', width: 1.5, seed: 42 });

  for (const { at, alpha } of f.rubbed) p.dot(at, { r: 6, alpha: alpha * 0.8, seed: 9 });
  const wide = f.dots.length > 4 ? 0.62 : 0.8;
  const ends: Pt[] = [0, 1].map((i) => [f.rod.x[i], f.rod.y[i]]);
  f.dots.forEach(([x, y], i) => {
    const h = heightAt(f.rod, x);
    drawBand(p, [x, y], [x, h], f.hum * (i % 2 ? -0.5 : 0.5), 0, { wide, part: 'r' });
  });
  drawPencil(p, ends[0], ends[1]);
  f.dots.forEach(([x], i) => drawLoop(p, [x, heightAt(f.rod, x)], i === f.odd ? 1.2 : 1));
  for (const [i, d] of f.dots.entries()) drawPin(p, d, { r: f.odd === i || three > 0 ? 9 : small ? 5.5 : 7 });
  if (three > 0) {
    drawSpace(p, f);
    g.save();
    g.globalAlpha *= three;
    const slope = f.dots.length === 3 ? middle({ x: f.rod.x, y: best(f.dots, f.rod.x) })[1] : 0;
    f.dots.forEach(([x, y], i) => {
      const h = heightAt(f.rod, x);
      const above = y >= h;
      p.text(num(y, 1), [x, y], { size: small ? 18 : 24, align: 'center', dy: heightAway(above), part: 'y' });
      // 點和鉛筆各佔掉一截，剩下的看得見才標
      if (f.flight <= 0 || Math.abs(y - h) * p.uy < TINY + 8) return;
      // 鉛筆斜斜地擋在哪一邊，圈號就寫另一邊
      const side = above && slope > 0.3 ? -1 : !above && slope < -0.3 ? -1 : 1;
      const size = small ? 15 : 19;
      p.text('①②③'[i], [x, (y + h) / 2], { pen: 'red', size, dy: dodge(p, f, p.px([x, (y + h) / 2]), size), dx: 9 * side, align: side > 0 ? 'left' : 'right' });
    });
    g.restore();
  }
  if (f.dots.length) drawBill(p, f);
}
