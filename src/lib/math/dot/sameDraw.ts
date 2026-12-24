/** 第二幕的畫面：兩枝箭頭不動，底下的圖換三張。只畫，不改狀態。 */
import { HAND, PAPER, YELLOW, brush, shade, write, type Pt } from '../paper/pen';
import { num, type Plot, type View } from '../paper/plot';
import { C, Crayon, TAU, flow, oval } from './crayon';
import { ARM, FIXED, cosOf, share, shareName, tell, type Costume } from './same';
import { FOODS, degrees, ranking } from './taste';
import { BLOB, isSmall } from './layout';
import { drawDish } from './tasteDraw';

export interface SameState {
  tip: Pt;
  costume: Costume;
  /** 上一張圖正在退場，0～1 是新的這張出現了多少 */
  before: Costume;
  shown: number;
}

/** 上面留一條給話和讀數，手臂怎麼轉都不會伸進去 */
export const samePad = (size: { w: number; h: number }) =>
  isSmall(size) ? (size.w < 600 ? { top: 92, bottom: 58, left: 6, right: 6 } : { top: 24, bottom: 8 }) : { top: 98, bottom: 24 };

export const sameView = (size: { w: number; h: number }): View =>
  isSmall(size) ? { x: [-4.42, 5.3], y: [-3.2, 4.65] } : { x: [-4.4, 5.2], y: [-2.75, 4.95] };

const B: Pt = [FIXED[0] / ARM, FIXED[1] / ARM];
/** 不動那枝的左手邊 */
const N: Pt = [-B[1], B[0]];
const along = (a: number, b: number): Pt => [B[0] * a + N[0] * b, B[1] * a + N[1] * b];
const TILT = Math.atan2(B[1], B[0]);

/** 在 at 開一個小座標系：一格 100，y 向下，轉 turn（數學方向） */
function local(p: Plot, at: Pt, turn: number, seed: number, draw: (c: Crayon) => void, size = 1): void {
  const { g } = p;
  g.save();
  g.translate(...p.px(at));
  g.rotate(-turn);
  g.scale((p.ux / 100) * size, (p.ux / 100) * size);
  draw(new Crayon(g, seed, Math.max((78 / p.ux) * 0.92, 0.8) / size));
  g.restore();
}

/* ------------------------------------------------ 拉行李 */

/** 行李箱的把手接在原點，所以箱子從原點往下掛 1.7 格才到坡面 */
const DROP = 1.72;

const beyond = ([x, y]: Pt): Pt => [x * 1.11, y * 1.11];

function drawPull(p: Plot, s: SameState): void {
  const { g } = p;
  // 坡頂的民宿
  local(p, along(4.05, -DROP), 0, 11, (c) => {
    c.shape([[-46, -96], [46, -96], [46, 40], [-46, 40]], C.orange, { alpha: 0.3, base: 0.12 });
    c.shape([[-62, -92], [0, -146], [62, -92]], C.red, { alpha: 0.8, base: 0.5 });
    c.shape([[-20, -62], [8, -62], [8, 40], [-20, 40]], C.brown, { alpha: 0.7, base: 0.4, width: 4 });
    c.dot(2, -14, 3);
    c.shape([[20, -58], [36, -58], [36, -38], [20, -38]], C.blue, { alpha: 0.5, base: 0.25, width: 3.6 });
  });

  // 坡
  const far = p.w / p.ux;
  const slope = [along(-far, -DROP), along(far, -DROP)].map((q) => p.px(q));
  const bottom = Math.max(slope[0][1], p.h) + 40;
  // 先蓋掉房子的下緣，它才像蓋在坡上
  g.save();
  g.fillStyle = PAPER;
  g.beginPath();
  for (const q of [...slope, [slope[1][0], bottom] as Pt, [slope[0][0], bottom] as Pt]) g.lineTo(...q);
  g.fill();
  g.clip();
  p.grid('square');
  g.restore();
  shade(g, [...slope, [slope[1][0], bottom], [slope[0][0], bottom]], C.grey, { alpha: 0.32, base: 0.05, gap: 13, width: 6, angle: -TILT - 1.1 });
  brush(g, slope, 'ink', { width: 3, seed: 3 });

  // 行李箱
  local(p, [0, 0], TILT, 21, (c) => {
    for (const x of [-40, 40]) {
      c.shape(oval(x, 160, 12), C.grey, { alpha: 0.9, base: 0.5 });
      c.dot(x, 160, 3);
    }
    c.shape(flow([[-52, 10], [-44, 2], [44, 2], [52, 10], [54, 78], [52, 142], [44, 150], [-44, 150], [-52, 142], [-54, 78]], true), C.red, { alpha: 0.75, base: 0.42 });
    for (const x of [-27, 0, 27]) c.line([[x, 18], [x, 134]], 4, '#a52a1a');
    c.line([[-15, 1], [-13, -8], [13, -8], [15, 1]], 6);
    // 貼紙
    c.shape(oval(24, 112, 19, 19), C.blue, { alpha: 0.4, base: 0.2, width: 3.4 });
    c.line(flow([[14, 114], [20, 106], [26, 114], [34, 106]]), 4);
  });

  // 拉桿跟著手的方向
  const turn = Math.atan2(s.tip[1], s.tip[0]);
  local(p, [0, 0], turn, 31, (c) => {
    for (const y of [-9, 9]) c.line([[8, y], [ARM * 100 + 26, y]], 4.5, C.grey);
  });
  // 手握在黃點再過去一點，點才看得到
  local(p, beyond(s.tip), turn, 41, (c) => {
    c.shape([[34, -30], [120, -38], [120, 38], [34, 30]], C.blue, { alpha: 0.55, base: 0.25 });
    c.line([[47, -31], [47, 31]], 4);
    c.line([[-2, -34], [-2, 34]], 13);
  });
}
/** 握住拉桿的手指，要蓋在箭頭和拉桿上面 */
function drawFist(p: Plot, s: SameState): void {
  local(p, beyond(s.tip), Math.atan2(s.tip[1], s.tip[0]), 51, (c) => {
    const skin = '#e6a37a';
    c.shape(flow([[34, -25], [22, -30], [-2, -28], [-8, 0], [-2, 28], [22, 30], [34, 25]], true), skin, { alpha: 0.6, base: 0.4 });
    for (const y of [-13, 1, 15]) c.line([[-8, y], [12, y - 1]], 4);
  });
}

/* ------------------------------------------------ 曬太陽 */

const PANEL = 1.35;

function drawSun(p: Plot, s: SameState): void {
  const { g } = p;
  const c = cosOf(s.tip);
  const u: Pt = [s.tip[0] / ARM, s.tip[1] / ARM];
  const m: Pt = [-u[1], u[0]];

  // 屋頂與腳架
  const floor = -2.35;
  const far = p.w / p.ux;
  const roof = [p.px([-far, floor]), p.px([far, floor])];
  shade(g, [...roof, [roof[1][0], p.h + 40], [roof[0][0], p.h + 40]], C.brown, { alpha: 0.3, base: 0.06, gap: 13, width: 6 });
  brush(g, roof, 'ink', { width: 3, seed: 4 });
  local(p, [0, floor], 0, 61, (k) => {
    k.shape([[-8, -236], [8, -236], [11, 0], [-11, 0]], C.grey, { alpha: 0.6, base: 0.3 });
    k.shape([[-40, -12], [40, -12], [46, 0], [-46, 0]], C.grey, { alpha: 0.7, base: 0.4 });
  });

  // 光：平行地照過來，撞到板子就停
  const reach = PANEL * Math.abs(c);
  for (let i = -7; i <= 7; i++) {
    const q = i * 0.27;
    const hit = Math.abs(q) <= reach + 1e-6 && reach > 0.02;
    const t = hit ? q / (m[0] * N[0] + m[1] * N[1]) : 0;
    const stop = hit ? t * (m[0] * B[0] + m[1] * B[1]) + (c > 0 ? 0.07 : 0.07) : -7;
    const from = p.px(along(3.85, q));
    const to = p.px(along(stop, q));
    brush(g, [from, to], 'pencil', { color: hit && c > 0 ? '#e0701c' : '#e9b98f', width: hit && c > 0 ? 3 : 1.6, seed: 200 + i, dash: hit && c > 0 ? undefined : [9, 9], alpha: hit && c > 0 ? 0.9 : 0.8 });
    if (hit && c > 0) {
      g.fillStyle = '#e0701c';
      g.beginPath();
      g.arc(...to, 4, 0, 7);
      g.fill();
    }
  }

  // 太陽
  local(p, along(4.5, 0), 0, 71, (k) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      k.line([[Math.cos(a) * 62, Math.sin(a) * 62], [Math.cos(a) * 80, Math.sin(a) * 80]], 6, C.red);
    }
    k.shape(oval(0, 0, 50), C.orange, { alpha: 0.85, base: 0.6 });
    k.line(oval(-16, -4, 7, 6, Math.PI, TAU), 4.5);
    k.line(oval(16, -4, 7, 6, Math.PI, TAU), 4.5);
    k.line(oval(0, 8, 14, 10, 0.3, 2.8), 4.5);
  });

  // 板子：側面看是一片，迎光面朝著箭頭
  local(p, [0, 0], Math.atan2(s.tip[1], s.tip[0]), 81, (k) => {
    const h = PANEL * 100;
    k.shape([[-13, -h], [0, -h], [0, h], [-13, h]], C.grey, { alpha: 0.8, base: 0.4 });
    k.shape([[0, -h], [11, -h], [11, h], [0, h]], C.blue, { alpha: 0.95, base: 0.7 });
    for (let i = -4; i <= 4; i++) k.line([[1, (i / 4.5) * h], [10, (i / 4.5) * h]], 3.4);
  });
}

/* ------------------------------------------------ 約吃飯 */

const TABLE: Pt = [1.15, -2.05];

/** 桌上那一盤：兩個人的箭頭加起來，三角板先碰到的 */
function drawTable(p: Plot, s: SameState): void {
  const small = isSmall(p);
  local(p, TABLE, 0, 101, (c) => {
    for (const x of [-1, 1]) c.shape([[x * 176, 12], [x * 192, 12], [x * 206, 130], [x * 196, 130]], C.brown, { alpha: 0.7, base: 0.4 });
    c.shape([[-240, 0], [240, 0], [236, 17], [-236, 17]], C.brown, { alpha: 0.8, base: 0.5 });
    for (const x of [-1, 1]) {
      c.shape(flow([[x * 150 - 34, -32], [x * 150 + 34, -32], [x * 150 + 20, -3], [x * 150 - 20, -3]]), C.blue, { alpha: 0.4, base: 0.16 });
      c.line([[x * 150 - 36, -33], [x * 150 + 36, -33]], 5);
      for (const d of [0, 11]) c.line([[x * 150 - x * 12 + d, -34], [x * 150 + x * 42 + d, -92]], 5, C.red);
    }
  });
  const r = small ? 25 : 46;
  const [x, y] = p.px(TABLE);
  drawDish(p, FOODS[share(s.tip)].id, [x, y - r - 3], r);
  write(p.g, `這桌點${shareName(s.tip)}`, x, y + p.ux * 0.62, { size: small ? 17 : 22, align: 'center' });
}

/** 一顆頭。mood 1 笑、0 沒表情、-1 臭臉 */
function drawHead(p: Plot, at: Pt, who: 'me' | 'pal', mood: number): void {
  local(p, at, 0, who === 'me' ? 91 : 95, (c) => {
    const skin = '#f0b48c';
    if (who === 'pal') c.shape(flow([[-58, 34], [-60, -10], [-44, -52], [0, -66], [44, -52], [60, -10], [58, 34], [40, 44], [-40, 44]], true), C.brown, { alpha: 0.95, base: 0.7 });
    c.shape(oval(0, 4, 46, 44), skin, { alpha: 0.45, base: 0.24 });
    if (who === 'me') {
      c.shape([[-48, -2], [-58, -26], [-40, -28], [-44, -54], [-20, -44], [-10, -68], [8, -46], [28, -62], [32, -36], [54, -36], [47, -4], [30, -22], [8, -26], [-16, -20], [-34, -24]], C.ink, { alpha: 0.9, base: 0.75 });
      for (const x of [-18, 18]) c.line(oval(x, 4, 13, 12), 4.4);
      c.line([[-5, 3], [5, 3]], 4.4);
    } else c.fill(flow([[-45, 0], [-40, -34], [0, -46], [40, -34], [45, 0], [22, -20], [-6, -16], [-26, -20]], true), C.brown, 0.95, 0.7);
    // 眼睛：開心瞇起來，不開心壓低
    for (const x of [-18, 18]) {
      if (mood > 0.7) c.line(oval(x, 7, 7, 7, Math.PI, TAU), 5);
      else c.dot(x, 5, 4.6);
      if (mood < -0.15) c.line([[x - 9 * Math.sign(x) * -1, -12 - mood * 2], [x + 9 * Math.sign(x) * -1, -12 - mood * -8]], 5);
    }
    // 嘴：一條拋物線
    const bend = mood * 11;
    c.line(flow([[-15, 28 - bend * 0.5], [0, 28 + bend * 0.6], [15, 28 - bend * 0.5]]), 5);
    if (mood > 0.5) for (const x of [-32, 32]) c.line([[x - 6, 17], [x + 6, 16]], 7, '#e2705a');
    if (mood < -0.8) c.line(flow([[42, -40], [54, -52], [44, -60], [56, -74]]), 5, C.red);
  }, p.ux < 60 ? 1.15 : 1);
}

function drawPal(p: Plot, s: SameState): void {
  drawTable(p, s);
  const mood = cosOf(s.tip);
  const r = p.ux < 60 ? 21 : 34;
  for (const [tip, who] of [[FIXED, 'pal'], [s.tip, 'me']] as const) {
    const dir: Pt = [tip[0] / ARM, tip[1] / ARM];
    drawHead(p, [dir[0] * (ARM + 0.72), dir[1] * (ARM + 0.72)], who, mood);
    // 腦袋裡想的那一盤：就是第一幕的第一名
    const wish = FOODS[ranking(tip)[0]];
    const [x, y] = p.px([dir[0] * (ARM + 0.72), dir[1] * (ARM + 0.72)]);
    // 擺在不會壓到箭頭的那一邊
    const [dx, dy] = who === 'pal' ? [0.86, -0.62] : dir[0] > 0.2 ? [-0.86, -0.62] : dir[1] > 0.3 ? [0.86, -0.62] : [-0.12, -1.12];
    const reach = p.ux * 0.62 + r;
    const at: Pt = [x + dx * reach, y + dy * reach];
    for (const [k, d] of [[0.52, 2.6], [0.64, 4]] as const) p.ink(oval(x + (at[0] - x) * k, y + (at[1] - y) * k - 4, d), { pen: 'pencil', width: 1.6, seed: 7 });
    drawDish(p, wish.id, at, r);
  }
}

/* ------------------------------------------------ 整張圖 */

const DRAW: Record<Costume, (p: Plot, s: SameState) => void> = { pull: drawPull, sun: drawSun, pal: drawPal };

export function drawSame(p: Plot, s: SameState): void {
  const { g } = p;
  const small = isSmall(p);
  const O: Pt = [0, 0];
  const layer = (costume: Costume, alpha: number) => {
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    DRAW[costume](p, s);
    g.restore();
  };
  if (s.before !== s.costume) layer(s.before, 1 - s.shown);
  layer(s.costume, s.before === s.costume ? 1 : s.shown);

  const c = cosOf(s.tip);
  const foot: Pt = [FIXED[0] * c, FIXED[1] * c];
  brush(g, [p.px(O), p.px(foot)], 'red', { width: small ? 11 : 17, alpha: 0.42, wobble: 0.4, taper: 0, seed: 40 });
  p.line(O, foot, { part: 'w', pen: 'red', width: p.lit === 'w' ? 3 : 0.01, seed: 41 });
  p.line(s.tip, foot, { pen: 'red', dash: [8, 6], width: 2.2, seed: 42 });
  if (Math.abs(c) < 0.985 && Math.abs(c) > 0.09) p.angle(foot, s.tip, O, { pen: 'red', r: small ? 11 : 15, width: 1.9, seed: 43 });

  p.arrow(O, FIXED, { width: small ? 4.4 : 6, head: small ? 16 : 22, seed: 51, part: 'b' });
  // 黃點壓在頭和行李上面，才看得出要抓哪裡
  g.fillStyle = YELLOW;
  g.beginPath();
  g.arc(...p.px(s.tip), BLOB, 0, 7);
  g.fill();
  p.arrow(O, s.tip, { width: small ? 4.4 : 6, head: small ? 16 : 22, seed: 50, part: 'a' });
  if (s.costume === 'pull') {
    g.save();
    g.globalAlpha = s.before === s.costume ? 1 : s.shown;
    drawFist(p, s);
    g.restore();
  }

  const deg = degrees(s.tip, FIXED);
  if (deg > 8) {
    const r = small ? 34 : 56;
    p.angle(O, FIXED, s.tip, { pen: 'pencil', r, width: 2.2, seed: 44, part: 't' });
    const half = (deg * Math.PI) / 360;
    const mid = TILT + half;
    const [x, y] = p.px(O);
    // 夾角很小的時候往外寫，才不會壓到兩枝箭頭
    const clear = Math.min((small ? 15 : 23) / Math.sin(half), p.ux * 1.9);
    const dx = Math.max(r + (small ? 18 : 26), clear);
    const dy = Math.max(r + (small ? 15 : 20), clear);
    write(g, `${Math.round(deg)}°`, x + Math.cos(mid) * dx, y - Math.sin(mid) * dy, { size: small ? 18 : 24, pen: 'pencil', align: 'center' });
  }

  // 一句話。桌機寫成一排，手臂轉上來才不會蓋到
  const { big, line } = tell(s.costume, s.tip);
  const read = `影子 ÷ 箭頭 = ${num(c)}`;
  const mark = (part: string, x: number, y: number, wide: number, high: number) => {
    p.hits.push({ part, points: [[x, y], [x + wide, y]], area: false });
    if (p.lit !== part) return;
    g.fillStyle = YELLOW;
    g.fillRect(x - 4, y - high / 2, wide + 8, high);
  };
  const [x, top, size, small1, small2] = small ? [14, 28, 30, 17, 16] : [30, 52, 50, 22, 20];
  g.font = `${size}px ${HAND}`;
  const wide = g.measureText(big).width;
  const [tx, lineY, readY] = small ? [x, 58, 82] : [x + wide + 24, 38, 68];
  g.save();
  g.globalAlpha = s.before === s.costume ? 1 : s.shown;
  mark('w', x, top, wide, size * 1.15);
  write(g, big, x, top, { size, pen: 'red' });
  write(g, line, tx, lineY, { size: small1 });
  g.restore();
  g.font = `${small2}px ${HAND}`;
  mark('t', tx, readY, g.measureText(read).width, small2 * 1.3);
  write(g, read, tx, readY, { size: small2, pen: 'pencil' });
}
