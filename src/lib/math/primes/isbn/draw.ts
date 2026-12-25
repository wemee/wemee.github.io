/** 書店的畫法：櫃檯、兩位店員、數格子的圓盤、洞洞牆。拿到什麼畫什麼 */
import { box, dot, NIGHT, person, poly, text, type G } from '../night';
import { slips } from './check';

export interface Box { x: number; y: number; w: number; h: number }
export interface View {
  stage: Box;
  /** 圓盤幾格 */
  divisor: number;
  /** 指針在第幾格（可以是小數） */
  needle: number;
  /** 加到多少 */
  sum: number;
  /** null 還在數；true 抓到；false 放行 */
  caught: boolean | null;
  /** 改過了沒，原樣放行不算漏 */
  edited: boolean;
  /** 蓋章蓋了幾秒 */
  since: number;
  newClerk: boolean;
  /** 換過除數了沒。還沒換就不先講除以 11 沒有洞 */
  tried: boolean;
  /** 牆上這次試的那一格 */
  mark?: { at: number; diff: number };
  time: number;
  calm: boolean;
}

const TAU = Math.PI * 2;

export interface Layout {
  dial: { x: number; y: number; r: number };
  wall: { x: number; y: number; cw: number; ch: number };
  floor: number;
  clerk: { x: number; size: number };
}
export function plan({ x, y, w, h }: Box): Layout {
  const wide = Math.min(w, 960), left = x + (w - wide) / 2;
  const narrow = wide < 600;
  const r = Math.min(h * 0.4, wide * (narrow ? 0.17 : 0.16), 150);
  const cw = Math.min(narrow ? wide * 0.038 : 28, (h - 52) / 9);
  return {
    dial: { x: left + wide * (narrow ? 0.35 : 0.42), y: y + h / 2, r },
    wall: { x: left + wide - cw * 10 - (narrow ? 8 : 30), y: y + (h - cw * 9) / 2 + 4, cw, ch: cw },
    floor: y + h - 6,
    clerk: { x: left + wide * (narrow ? 0.085 : 0.15), size: Math.min(narrow ? 0.9 : 1.7, h / 130) },
  };
}

/** 白頭髮戴眼鏡是老店員；黃衣服是新店員 */
function clerk(g: G, x: number, floor: number, size: number, old: boolean, shake = 0) {
  person(g, x, floor - 14 * size, { size, shirt: old ? NIGHT.wood : NIGHT.steel });
  const hy = floor - (14 + 63) * size, hx = x + shake * size;
  dot(g, hx + size, hy, 12.5 * size, NIGHT.cream);
  box(g, hx - 12 * size, hy - 13 * size, 26 * size, 7 * size, old ? '#b9b6c9' : NIGHT.yellow);
  if (old) for (const s of [-3, 7]) { g.beginPath(); g.arc(hx + s * size, hy, 3.6 * size, 0, TAU); g.lineWidth = 1.6 * size; g.strokeStyle = NIGHT.ink; g.stroke(); }
  else for (const s of [-2, 7]) dot(g, hx + s * size, hy, 1.8 * size, NIGHT.ink);
  // 櫃檯擋住下半身
  box(g, x - 30 * size, floor - 40 * size, 60 * size, 40 * size, NIGHT.wall);
  box(g, x - 34 * size, floor - 44 * size, 68 * size, 6 * size, NIGHT.wall2);
  text(g, old ? '老店員' : '新店員', x, floor - 20 * size, Math.max(12, 12 * size), NIGHT.cream);
}

function dial(g: G, v: View, { x, y, r }: Layout['dial']) {
  const m = v.divisor, stopped = v.caught !== null;
  const bad = v.caught === true;
  dot(g, x, y, r + 6, NIGHT.wall);
  dot(g, x, y, r, NIGHT.road);
  const at = (k: number, d: number): [number, number] => [x + Math.sin((k / m) * TAU) * d, y - Math.cos((k / m) * TAU) * d];
  const size = Math.max(11, r * 0.17);
  for (let k = 0; k < m; k++) {
    const here = stopped && Math.round(v.needle) % m === k;
    const [px, py] = at(k, r - size * 0.9);
    if (k === 0 || here) dot(g, px, py, size * 0.85, here && bad ? NIGHT.red : here ? NIGHT.yellow : NIGHT.wall2);
    text(g, k, px, py + 1, size, here && !bad ? NIGHT.ink : NIGHT.cream);
  }
  const [tx, ty] = at(v.needle, r - size * 2);
  const [ax, ay] = at(v.needle + m / 4, 5), [bx, by] = at(v.needle - m / 4, 5);
  poly(g, [[tx, ty], [ax, ay], [bx, by]], bad ? NIGHT.red : NIGHT.yellow);
  dot(g, x, y, 6, NIGHT.cream);
  text(g, `加起來 ${v.sum}`, x, y + r * 0.48, Math.max(12, r * 0.15), NIGHT.dim);
  // 章和結果同一瞬間出現
  if (!stopped) return;
  const k = v.calm ? 1 : Math.min(1, v.since / 0.16);
  g.save();
  g.translate(x, y - r * 0.08);
  g.rotate(-0.16);
  g.scale(2 - k, 2 - k);
  g.globalAlpha = k;
  const s = Math.max(20, r * 0.34), w = s * 3.4;
  const color = bad ? NIGHT.red : v.edited ? NIGHT.yellow : NIGHT.cream;
  box(g, -w / 2, -s * 0.8, w, s * 1.6, color);
  text(g, bad ? '抓到！' : '放行', 0, 1, s, bad ? '#fff' : NIGHT.ink);
  g.restore();
}

function wall(g: G, v: View, { x, y, cw, ch }: Layout['wall']) {
  let n = 0;
  for (let at = 0; at < 10; at++) for (let diff = 1; diff <= 9; diff++) {
    const px = x + at * cw, py = y + (diff - 1) * ch;
    const hole = slips(v.divisor, at, diff);
    if (hole) { n++; box(g, px, py, cw - 1, ch - 1, NIGHT.red); box(g, px + 2.5, py + 2.5, cw - 6, ch - 6, '#000'); }
    else box(g, px, py, cw - 2, ch - 2, NIGHT.wall);
    if (v.mark && v.mark.at === at && v.mark.diff === diff && v.caught !== null) dot(g, px + cw / 2 - 1, py + ch / 2 - 1, cw * 0.26, v.caught ? NIGHT.yellow : NIGHT.cream);
  }
  const mid = x + cw * 5, size = Math.max(12, cw * 0.6);
  text(g, n ? `改一碼的洞：${n} 個` : v.tried ? '改一碼：沒有洞' : '紅洞：抓不到的抄錯', mid, y - size, size, n || !v.tried ? NIGHT.cream : NIGHT.yellow);
  text(g, '橫：第幾碼　直：差多少', mid, y + ch * 9 + size * 0.8, size * 0.85, NIGHT.dim);
}

export function draw(g: G, w: number, h: number, v: View): void {
  box(g, 0, 0, w, h, NIGHT.ink);
  const p = plan(v.stage);
  box(g, 0, p.floor, w, h - p.floor, NIGHT.road);
  dial(g, v, p.dial);
  clerk(g, p.clerk.x, p.floor, p.clerk.size, !v.newClerk);
  if (!v.newClerk) return wall(g, v, p.wall);
  // 新店員值班的時候，老的在旁邊看。放錯了就搖頭
  const fooled = v.caught === false && v.edited;
  const x = p.wall.x + p.wall.cw * 6;
  clerk(g, x, p.floor, p.clerk.size, true, fooled && !v.calm ? Math.sin(v.time * 11) * 7 : 0);
  if (fooled) text(g, '唉……', x, p.floor - 108 * p.clerk.size, Math.max(16, 16 * p.clerk.size), NIGHT.cream);
}
