/** 第 5 課畫的東西：醉漢、鞋印、兩隻可以拉開的鞋。都直接用 px 畫，沒有狀態 */
import { PAPER, PENS, YELLOW, brush, noise, type Pt } from '@/lib/math/paper';

type Ctx = CanvasRenderingContext2D;

const INK = PENS.ink.color;
const RED = PENS.red.color;

/* ------------------------------------------------ 鞋印 */

/** 一隻右腳的鞋底，朝上，長度 1。左腳左右翻過來 */
let sole: Path2D[] | null = null;
const soles = (): Path2D[] => (sole ??= [
  new Path2D('M-.02 -.5C.13 -.5 .2 -.36 .19 -.2C.18 -.07 .12 0 .11 .1L-.12 .1C-.13 -.02 -.19 -.12 -.18 -.26C-.17 -.4 -.12 -.5 -.02 -.5Z'),
  new Path2D('M-.115 .19L.105 .19C.13 .3 .12 .5 0 .5C-.13 .5 -.14 .3 -.115 .19Z'),
]);

/** 踩一腳。heading 是走的方向（弧度，畫面座標），side 是哪一隻腳 */
export function stampPrint(g: Ctx, [x, y]: Pt, heading: number, side: 1 | -1, size: number, alpha: number, color = INK): void {
  g.save();
  g.translate(x, y);
  g.rotate(heading + Math.PI / 2 + side * 0.14);
  g.translate(side * size * 0.2, 0);
  g.scale(size * side, size);
  g.globalAlpha *= alpha;
  g.fillStyle = color;
  soles().forEach((p) => g.fill(p));
  g.restore();
}

/** 兩隻大鞋印，中間量著「一步」。右邊那隻是抓點 */
export function drawStride(g: Ctx, left: Pt, right: Pt, below: number, held: boolean): void {
  const size = 46;
  for (const [at, side] of [[left, -1], [right, 1]] as const) stampPrint(g, at, -Math.PI / 2, side, size, 0.92);
  const y = left[1] + below;
  const pen: PenName = held ? 'ink' : 'pencil';
  const [a, b] = [left[0], right[0]];
  brush(g, [[a, y - 6], [a, y + 6]], pen, { seed: 3 });
  brush(g, [[b, y - 6], [b, y + 6]], pen, { seed: 4 });
  if (b - a > 10) brush(g, [[a, y], [b, y]], pen, { seed: 5 });
}

/* ------------------------------------------------ 醉漢 */

/** blind：你在藏圖，他把領帶拉下來遮眼睛 */
export type Mood = 'walk' | 'held' | 'asleep' | 'blind';
export interface Man {
  /** 站著的腳、伸出去的腳，px */
  foot: Pt;
  free: Pt;
  /** 伸出去的腳離地多高 0～1 */
  lift: number;
  mood: Mood;
  /** 秒，晃動用 */
  t: number;
  /** 1 是原尺寸：從腳到頭頂約 118 px */
  scale: number;
  /** 1 面向右、-1 面向左 */
  face: 1 | -1;
}

/** 頭的中心在哪，給抓點用 */
export function headOf(m: Man): Pt {
  const { hip, lean } = pose(m);
  const s = m.scale;
  return [hip[0] + Math.sin(lean) * 62 * s, hip[1] - Math.cos(lean) * 62 * s];
}

function pose(m: Man) {
  const s = m.scale;
  const [ax, ay] = m.foot;
  const [bx, by] = m.free;
  const sway = m.mood === 'walk' ? noise(m.t * 1.7, 5) : 0;
  const spread = Math.hypot(bx - ax, by - ay);
  // 腳開得越大，屁股越低；整個人留在站著的那隻腳這邊
  const drop = Math.max(46 * s - spread * 0.1, 26 * s);
  const hip: Pt = [ax + (bx - ax) * 0.36 + sway * 4 * s, Math.min(ay + (by - ay) * 0.3, ay + 8 * s) - drop];
  return { hip, lean: m.mood === 'held' ? 0.12 * Math.sin(m.t * 5) : sway * 0.22 + (bx - ax) * 0.0006 };
}

/** 紙色底、墨水邊的一塊 */
function blob(g: Ctx, path: Path2D, fill = PAPER, line = INK, width = 2.4): void {
  g.fillStyle = fill;
  g.fill(path);
  g.strokeStyle = line;
  g.lineWidth = width;
  g.lineJoin = g.lineCap = 'round';
  g.stroke(path);
}

function leg(g: Ctx, hip: Pt, foot: Pt, s: number, bend: number): void {
  const [dx, dy] = [foot[0] - hip[0], foot[1] - hip[1]];
  const d = Math.hypot(dx, dy) || 1;
  // 腿夠長才有得彎；拉開之後就繃直
  const slack = Math.max(56 * s - d, 0) * 0.8 + 3;
  const knee: Pt = [(hip[0] + foot[0]) / 2 + (-dy / d) * slack * bend, (hip[1] + foot[1]) / 2 + (dx / d) * slack * bend];
  const p = new Path2D();
  p.moveTo(...hip);
  p.quadraticCurveTo(...knee, ...foot);
  g.lineCap = 'round';
  // 墨水的腿踩在墨水的腳印上會不見，外面先留一圈紙色
  g.strokeStyle = PAPER;
  g.lineWidth = 15 * s;
  g.stroke(p);
  g.strokeStyle = INK;
  g.lineWidth = 10.5 * s;
  g.stroke(p);
}

function shoe(g: Ctx, [x, y]: Pt, face: number, s: number, tilt = 0): void {
  g.save();
  g.translate(x, y);
  g.rotate(tilt * face);
  g.scale(s * face, s);
  const p = new Path2D('M-7 -8C-8 -2 -8 1 -7 2L14 2C16 -3 11 -6 5 -7L4 -9Z');
  blob(g, p, PAPER, PAPER, 6);
  blob(g, p, INK, INK, 1.5);
  g.strokeStyle = PAPER;
  g.lineWidth = 1.6;
  g.stroke(new Path2D('M-6 -1L13 -1'));
  g.restore();
}

/** 頭、頭髮、領帶的外圈，墊在底下 */
function aura(g: Ctx): void {
  g.strokeStyle = PAPER;
  g.lineWidth = 9;
  g.lineJoin = 'round';
  g.stroke(new Path2D('M-22 6C-26 -20 -18 -32 0 -34C18 -32 26 -20 21 0C18 14 11 24 1 24C-10 24 -19 16 -22 6Z'));
}

export function drawMan(g: Ctx, m: Man): void {
  if (m.mood === 'asleep') return drawAsleep(g, m);
  const s = m.scale;
  const { hip, lean } = pose(m);
  const free: Pt = [m.free[0], m.free[1] - m.lift * 14 * s];
  g.save();
  // 影子：人是站在紙上的，不是印在上面的
  g.fillStyle = INK;
  g.globalAlpha = 0.1;
  g.beginPath();
  g.ellipse((m.foot[0] + free[0]) / 2, Math.max(m.foot[1], m.free[1]) + 3 * s, 24 * s + Math.abs(free[0] - m.foot[0]) / 2, 6 * s, 0, 0, 7);
  g.fill();
  g.globalAlpha = 1;

  leg(g, [hip[0] - 4 * s, hip[1]], m.foot, s, m.face);
  leg(g, [hip[0] + 4 * s, hip[1]], free, s, -m.face);
  shoe(g, m.foot, m.face, s);
  shoe(g, free, m.face, s, m.mood === 'held' ? 0.6 : -0.3 * m.lift);

  g.translate(...hip);
  g.rotate(lean);
  g.scale(s * m.face, s);
  body(g, m);
  head(g, m);
  g.restore();
}

function body(g: Ctx, m: Man): void {
  const flap = noise(m.t * 2.2, 11);
  const up = m.mood === 'held';
  // 拿酒瓶的手在後面
  g.strokeStyle = INK;
  g.lineWidth = 2.4;
  const arm = (d: string) => {
    const p = new Path2D(d);
    g.lineCap = 'round';
    g.lineWidth = 15.5;
    g.strokeStyle = PAPER;
    g.stroke(p);
    g.lineWidth = 11;
    g.strokeStyle = INK;
    g.stroke(p);
    g.lineWidth = 6.4;
    g.strokeStyle = PAPER;
    g.stroke(p);
  };
  const hand = up ? [30, -46] : [31 + flap * 2, -27 + flap * 5];
  g.save();
  g.translate(hand[0], hand[1]);
  g.rotate(0.5 + flap * 0.25);
  // 高粱：瓶子朝上，剩半瓶
  const bottle = new Path2D('M-5 4L-5 -13C-5 -17 -2.4 -18 -2.4 -21L-2.4 -27L2.4 -27L2.4 -21C2.4 -18 5 -17 5 -13L5 4Z');
  blob(g, bottle, PAPER, INK, 2.2);
  g.fillStyle = INK;
  g.fillRect(-3.9, -5, 7.8, 8);
  g.fillRect(-2.4, -28, 4.8, 3);
  g.restore();
  arm(`M10 -33C20 -28 24 -26 ${hand[0]} ${hand[1]}`);

  // 襯衫：一邊紮進去，一邊跑出來
  const shirt = new Path2D('M-13 2C-15 -12 -15 -28 -9 -38C-3 -41 5 -41 10 -38C15 -28 15 -12 14 3C10 9 6 4 2 3C-3 1 -8 5 -13 2Z');
  blob(g, shirt, PAPER, PAPER, 7);
  blob(g, shirt);
  g.lineWidth = 1.8;
  g.stroke(new Path2D('M2 -38C3 -26 3 -12 2 2'));
  g.fillStyle = INK;
  for (const y of [-28, -18, -8]) {
    g.beginPath();
    g.arc(5.6, y, 1.2, 0, 7);
    g.fill();
  }
  arm(up ? 'M-10 -34C-20 -40 -24 -46 -22 -56' : `M-10 -33C-18 -26 -23 -18 ${-24 + flap * 4} ${-10 - flap * 5}`);
}

/** 頭的原點在脖子上方；face 向右 */
function head(g: Ctx, m: Man): void {
  const flap = noise(m.t * 2.6, 23);
  const wide = m.mood === 'held';
  g.save();
  g.translate(1, -60);
  g.rotate(noise(m.t * 1.3, 31) * 0.12);
  aura(g);
  // 領帶的尾巴在頭後面飄
  const tail = new Path2D(`M-17 -8C-27 ${-12 + flap * 5} -34 ${-4 + flap * 8} -44 ${2 + flap * 11}L-39 ${10 + flap * 11}L-31 ${8 + flap * 7}C-27 ${3 + flap * 5} -22 0 -17 -2Z`);
  blob(g, tail, YELLOW, INK, 2);

  const skull = new Path2D('M-19 -2C-20 -17 -10 -24 1 -24C13 -24 20 -15 19.5 -2C19 13 11 22 1 22C-10 22 -18 13 -19 -2Z');
  blob(g, skull, PAPER, INK, 2.6);
  // 耳朵
  blob(g, new Path2D('M-18 0C-25 -4 -27 6 -19 8'), PAPER, INK, 2.2);
  // 頭髮：幾撮亂翹的
  g.fillStyle = INK;
  g.fill(new Path2D('M-19 -9C-22 -22 -14 -31 -8 -29L-9 -34C-3 -33 0 -30 1 -28L4 -34C8 -31 9 -29 9 -27C17 -26 21 -17 19 -9C10 -14 -8 -15 -19 -9Z'));
  // 領帶綁在額頭
  // 臉紅
  g.save();
  g.globalAlpha = 0.85;
  for (const [x, y] of [[-8, 8], [14, 8]] as const) {
    g.strokeStyle = RED;
    g.lineWidth = 1.5;
    for (const d of [-3, 0, 3]) g.stroke(new Path2D(`M${x + d - 1.4} ${y + 2.6}L${x + d + 1.4} ${y - 2.6}`));
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  if (wide) {
    for (const x of [-3, 9]) {
      blob(g, circle(x, 1, 4.6), PAPER, INK, 1.9);
      g.fillStyle = INK;
      g.fill(circle(x, 1, 1.5));
    }
    blob(g, new Path2D('M1 11C5 9 9 11 8 15C6 18 1 17 1 11Z'), INK, INK, 1);
  } else {
    // 眼皮快撐不住
    for (const x of [-3.5, 9]) {
      g.stroke(new Path2D(`M${x - 4} 1L${x + 4} 1`));
      g.fillStyle = INK;
      g.fill(new Path2D(`M${x - 2.4} 1A2.6 2.8 0 0 0 ${x + 2.6} 1Z`));
    }
    g.stroke(new Path2D('M-2 14C0 11.6 2 16 4.5 13.6C7 11.4 8.4 15 11 13'));
  }
  const band = new Path2D('M-19.4 -9C-8 -14.5 9 -14.5 19.4 -9L19.6 -2.5C9 -8 -8 -8 -19.6 -2.5Z');
  g.save();
  if (m.mood === 'blind') {
    // 往下拉到遮住眼睛
    g.translate(0, 11.5);
    g.scale(1.02, 1.5);
  }
  blob(g, band, YELLOW, INK, 1.8);
  g.restore();
  // 紅鼻子
  blob(g, new Path2D('M4 4C8 3 9.5 8.6 5.5 9.4C2.4 9.8 1.4 5 4 4Z'), RED, INK, 1.4);
  g.restore();
}

const circle = (x: number, y: number, r: number) => {
  const p = new Path2D();
  p.arc(x, y, r, 0, 7);
  return p;
};

/** 走不動了，趴著睡 */
function drawAsleep(g: Ctx, m: Man): void {
  const s = m.scale;
  const breathe = Math.sin(m.t * 1.6) * 0.02;
  g.save();
  g.translate(m.foot[0], m.foot[1]);
  g.fillStyle = INK;
  g.globalAlpha = 0.1;
  g.beginPath();
  g.ellipse(4 * s * m.face, 5 * s, 62 * s, 8 * s, 0, 0, 7);
  g.fill();
  g.globalAlpha = 1;
  const f = m.face;
  leg(g, [-14 * s * f, -7 * s], [-52 * s * f, -2 * s], s, f * 0.4);
  leg(g, [-14 * s * f, -9 * s], [-44 * s * f, -13 * s], s, f);
  shoe(g, [-56 * s * f, -1 * s], -f, s * 0.95, -0.9);
  shoe(g, [-46 * s * f, -14 * s], -f, s * 0.95, -0.7);
  g.scale(s * f, s * (1 + breathe));
  g.save();
  g.translate(-14, -8);
  g.rotate(1.42);
  body(g, { ...m, t: 0, mood: 'walk' });
  g.restore();
  g.save();
  g.translate(44, -14);
  g.rotate(1.2);
  // 睡著的臉：眼睛一條線
  const flat = { ...m, t: 0, mood: 'walk' as const };
  g.translate(0, 60);
  head(g, flat);
  g.restore();
  g.restore();
}

