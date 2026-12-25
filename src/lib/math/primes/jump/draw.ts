/** 跳法的畫面。拿到什麼畫什麼，不記狀態 */
import { clamp } from '@/lib/kit';
import { NIGHT, backdrop, box, dot, lamp, person, text, type G, type Scene } from '../night';
import { isPrime } from '../numbers';

/** 世界座標就是路上的數：x = left + (n − lo) × scale */
export interface Cam { lo: number; scale: number; left: number }
export const screenX = (cam: Cam, n: number) => cam.left + (n - cam.lo) * cam.scale;

/** 從這個比例尺起，路上每個數都寫得下 */
export const EVERY = 22;

export interface View {
  cam: Cam;
  ground: number;
  /** 大數字的中心 */
  head: number;
  /** 最高的弧可以多高 */
  sky: number;
  /** 弧高的分母：目前最長的一跳 */
  tall: number;
  /** 往前跳：踩亮的燈 */
  spots: number[];
  /** 下一個落點（還沒亮的桿子） */
  next: number | null;
  /** 踩空的那一盞：flash 是閃爍的亮度，stone 是石頭上的字 */
  dead: { n: number; flash: number; stone: string | null; rise: number } | null;
  /** 往回找燈：從 n 射出去的弧，shown 是畫到第幾條（含小數） */
  back: { n: number; shown: number; hit: number | null } | null;
  /** 挑起點：路上的燈全亮，點得到 */
  pick: boolean;
  hopper: { n: number; y: number; squash: number; tilt: number; face: 1 | -1; stride?: number };
  big: { value: string; unit: string; color: string; pop: number; note: string } | null;
  now: number;
}

export const arcHeight = (v: { sky: number; tall: number }, d: number) => v.sky * clamp(d / v.tall, 0, 1);

function arc(g: G, x0: number, x1: number, ground: number, h: number, color: string, width: number, part = 1) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x0, ground);
  // 二次曲線的前 part 段
  const mx = (x0 + x1) / 2;
  g.quadraticCurveTo(x0 + (mx - x0) * part, ground - 2 * h * part,
    x0 + (x1 - x0) * part, ground - 4 * h * part * (1 - part));
  g.stroke();
}

/** 路上的燈有多大：旁邊的燈越近就越小，擠到剩一個點 */
function mark(g: G, x: number, ground: number, gap: number, u: number, on: boolean, color: string = NIGHT.yellow) {
  const size = u * 0.6 * clamp(gap / 62, 0, 1);
  if (size < 0.2) {
    if (on) { g.globalAlpha = 0.3; dot(g, x, ground - 3, 6, color); g.globalAlpha = 1; }
    dot(g, x, ground - 3, 2.6, on ? color : NIGHT.steel);
    return;
  }
  lamp(g, x, ground, { size, glow: on ? 1 : 0, color, spread: 66 * size });
}

export function paint(g: G, s: Scene, v: View) {
  const { cam, ground } = v;
  const { u, w } = s;
  const X = (n: number) => screenX(cam, n);
  backdrop(g, s, cam.lo * Math.min(cam.scale, 30), ground);
  const every = cam.scale >= EVERY;
  const labelY = ground + 22;

  if (every) {
    for (let n = Math.max(1, Math.floor(cam.lo - cam.left / cam.scale)); X(n) < w + 30; n++) {
      if (v.pick && isPrime(n)) mark(g, X(n), ground, 2 * cam.scale + 14, u, true);
      text(g, n, X(n), labelY, n > 999 ? 13 : 17, v.pick && isPrime(n) ? NIGHT.yellow : NIGHT.dim);
    }
  }

  // 天上留下來的弧，越舊越淡
  const spots = v.spots;
  for (let i = 1; i < spots.length; i++) {
    const age = spots.length - 1 - i;
    g.globalAlpha = Math.max(0.35, 0.9 - age * 0.04);
    arc(g, X(spots[i - 1]!), X(spots[i]!), ground, arcHeight(v, spots[i]! - spots[i - 1]!), NIGHT.cream, 2);
  }
  g.globalAlpha = 1;

  if (v.back) {
    const { n, shown, hit } = v.back;
    const many = Math.floor(shown);
    for (let k = 1; k <= Math.ceil(shown); k++) {
      const part = k <= many ? 1 : shown - many;
      if (part <= 0) continue;
      const to = n - 2 * k * k, ok = k === hit;
      g.globalAlpha = ok ? 1 : 0.55;
      arc(g, X(n), X(to), ground, arcHeight(v, 2 * k * k), ok ? NIGHT.yellow : NIGHT.red, ok ? 3 : 1.5, part);
      g.globalAlpha = 1;
      if (part < 1) continue;
      if (ok) mark(g, X(to), ground, 90, u, true);
      else dot(g, X(to), ground - 3, 3, NIGHT.red);
      // 少的時候每一個落點都寫出來，看得出是跳到哪裡沒燈
      const wide = String(to).length * 9 + 8;
      if (!every && (ok || (hit !== null && hit < 6) || k === 1) && Math.abs(X(to) - X(n)) > wide) text(g, to, X(to), labelY, 15, ok ? NIGHT.yellow : NIGHT.dim);
    }
    if (hit === 0 && shown >= 0) mark(g, X(n), ground, 90, u, true);
    else if (v.dead) mark(g, X(n), ground, 90, u, false);
    if (!every && !v.dead) text(g, n, X(n), labelY, 18, NIGHT.cream);
  }

  // 踩亮的燈，和燈下的數字（從最新的往回排，擠不下就不寫）
  let free = Infinity;
  // 起點那個數一定寫，其他的讓它
  const first = spots.length ? X(spots[0]!) + String(spots[0]).length * 4.5 + 9 : -Infinity;
  for (let i = spots.length - 1; i >= 0; i--) {
    const x = X(spots[i]!);
    const gap = i > 0 ? x - X(spots[i - 1]!) : spots.length > 1 ? X(spots[1]!) - x : 90;
    mark(g, x, ground, Math.max(gap, spots.length === 1 ? 90 : 0), u, true);
    const half = String(spots[i]).length * 4.5 + 3;
    if (!every && x + half <= free && (i === 0 || x - half >= first)) { text(g, spots[i]!, x, labelY, 16, NIGHT.yellow); free = x - half - 6; }
  }

  if (v.next !== null) {
    const x = X(v.next);
    mark(g, x, ground, 70, u, false);
    const last = spots.length ? X(spots[spots.length - 1]!) : -99;
    if (!every && x - last > String(v.next).length * 9 + 10) text(g, v.next, x, labelY, 16, NIGHT.cream);
  }

  if (v.dead) {
    const x = X(v.dead.n);
    mark(g, x, ground, 70, u, v.dead.flash > 0.5, NIGHT.yellow);
    if (v.dead.flash <= 0.5) dot(g, x, ground - 168 * u * 0.6 + 2.4 * u, 5.4 * u, NIGHT.red);
  }

  const h = v.hopper;
  g.save();
  g.translate(X(h.n), ground - h.y);
  g.rotate(h.tilt);
  g.scale(1 + h.squash * 0.3, 1 - h.squash * 0.35);
  person(g, 0, 0, { size: u * 0.95, face: h.face, stride: h.stride });
  g.restore();

  if (v.dead?.stone) {
    const tw = v.dead.stone.length * 13 + 34;
    // 石頭從路面冒上來，摔下來的人正好躺在上面
    const x = clamp(X(v.dead.n) - 30, tw / 2 + 8, w - tw / 2 - 8);
    const y = ground + 14 - 34 * v.dead.rise;
    g.globalAlpha = v.dead.rise;
    g.beginPath();
    g.roundRect(x - tw / 2, y - 26, tw, 52, [22, 22, 4, 4]);
    g.fillStyle = NIGHT.wall2;
    g.fill();
    box(g, x - tw / 2 - 6, y + 24, tw + 12, 6, NIGHT.wall);
    text(g, v.dead.stone, x, y + 2, 22, NIGHT.cream);
    g.globalAlpha = 1;
  }

  if (v.big) {
    const { value, unit, color, pop, note } = v.big;
    const size = (w < 640 ? 46 : 60) * (1 + pop * 0.25);
    g.font = `${size}px Huninn, sans-serif`;
    const vw = g.measureText(value).width;
    const uw = unit ? 30 : 0;
    text(g, value, w / 2 - uw / 2, v.head, size, color);
    if (unit) text(g, unit, w / 2 + vw / 2 + 2, v.head + 10, 20, color);
    if (note) text(g, note, w / 2, v.head + 40, 15, NIGHT.dim);
  }
}
