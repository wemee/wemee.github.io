/** 四個框一株蕨：畫。墨水、四個框、把手、旁邊那四張矩陣 */
import { PAPER, PENS, YELLOW, write, type Pt } from '../paper/pen';
import { num, type Plot } from '../paper/plot';
import { after, apply, blend, cornersOf, sideOf, tipOf, type Affine, type Box, type Plant } from './ifs';
import type { Ink } from './ink';

export interface Scene {
  plant: Plant;
  ink: Ink;
  /** 畫布一個像素等於幾 CSS px */
  zoom: number;
  /** 現在講的是哪一個框，−1 是都沒有 */
  on: number;
  /** 滑鼠停在哪一個框上，−1 是沒有 */
  over?: number;
  /** 正在拉它：順便畫出它在每一片葉子上的分身 */
  held: boolean;
  /** 拉不動了 */
  stuck?: boolean;
  /** 整株縮進第 k 個框，走到 t */
  paste: { k: number; t: number } | null;
  /** 還沒有人碰過，把手呼吸到第幾秒 */
  beat?: number;
}

const { ink: INK, red: RED, pencil: PENCIL, green: GREEN } = PENS;
/** 這個寬度以下只寫一張矩陣，字也小一點 */
export const isSmall = (w: number): boolean => w < 620;
const ONE: Affine = [1, 0, 0, 1, 0, 0];

export function drawFern(p: Plot, s: Scene): void {
  const { plant, on, paste } = s;
  if (s.held && on >= 0) echoes(p, plant, on);
  p.g.save();
  // 貼的時候原來那株先退成淡的，不然分不出哪一株在動
  if (paste) p.g.globalAlpha = 0.22 + 0.78 * Math.max(paste.t * 4 - 3, 0);
  s.ink.paint(p.g, s.zoom);
  p.g.restore();
  plant.maps.forEach((m, k) => k !== on && frame(p, m, plant.box, k, k === s.over ? 1 : 0));
  if (on >= 0) frame(p, plant.maps[on], plant.box, on, 2);
  if (paste) pasting(p, s, paste);
  handles(p, s);
  numbers(p, s);
}

/** 框。選到的那個底邊綠、左邊紅，就是矩陣的第一欄和第二欄；看得出哪邊朝上、有沒有翻面 */
function frame(p: Plot, m: Affine, box: Box, k: number, loud: 0 | 1 | 2): void {
  let q = cornersOf(m, box).map((c) => p.px(c));
  q = padded(q) ?? q;
  const look = [{ width: 1.7, alpha: 0.6 }, { width: 2.3, alpha: 0.95 }, { width: 2.8, alpha: 1 }][loud];
  const edges: [number, number, string, string?][] = [[2, 1, INK.color], [3, 2, INK.color], [0, 3, RED.color, 'j'], [0, 1, GREEN.color, 'i']];
  edges.forEach(([a, b, color, part], i) =>
    p.ink([q[a], q[b]], { color: loud === 2 ? color : INK.color, part: loud === 2 ? part : undefined, ...look, taper: 0.1, seed: k * 31 + i * 7 + 3 }));
}

/** 壓成一條線的框：往兩邊撐開幾 px，才看得出是框，也抓得到 */
export function padded(q: readonly Pt[], least = 9): Pt[] | null {
  const [o, r, , u] = q;
  const long = Math.hypot(u[0] - o[0], u[1] - o[1]);
  if (long < 1e-6) return null;
  const [nx, ny] = [-(u[1] - o[1]) / long, (u[0] - o[0]) / long];
  const wide = (r[0] - o[0]) * nx + (r[1] - o[1]) * ny;
  if (Math.abs(wide) >= least) return null;
  const more = ((least - Math.abs(wide)) / 2) * (wide < 0 ? -1 : 1);
  const by = (c: Pt, d: number): Pt => [c[0] + nx * d, c[1] + ny * d];
  return [by(o, -more), by(r, more), by(q[2], more), by(u, -more)];
}

/** 你拉的那個框，在每一片葉子、葉子的葉子上都有一個 */
function echoes(p: Plot, { maps, box }: Plant, k: number): void {
  const { g } = p;
  const [w, h] = [box.x[1] - box.x[0], box.y[1] - box.y[0]];
  const size = (m: Affine) => Math.max(Math.hypot(m[0], m[2]) * w, Math.hypot(m[1], m[3]) * h) * p.ux;
  // 大框的分身一個套一個，最大的那幾個和它自己幾乎重疊，畫了只會糊成一團
  const most = Math.max(w, h) * p.ux * 0.55;
  let wave: Affine[] = [ONE];
  const all: { m: Affine; size: number }[] = [];
  for (let deep = 0; deep < 14 && wave.length && all.length < 160; deep++) {
    const next = wave.flatMap((m) => maps.map((f) => after(m, f))).map((m) => ({ m, echo: after(m, maps[k]) }))
      .map((e) => ({ ...e, size: size(e.echo) })).filter((e) => e.size > 13)
      .sort((a, b) => b.size - a.size).slice(0, 90);
    wave = next.map((e) => e.m);
    for (const e of next) if (e.size < most) all.push({ m: e.echo, size: e.size });
  }
  g.save();
  g.strokeStyle = INK.color;
  g.lineWidth = 1;
  for (const { m, size: long } of all) {
    g.globalAlpha = 0.14 + 0.26 * Math.min(long / 160, 1);
    g.beginPath();
    cornersOf(m, box).forEach((c) => g.lineTo(...p.px(c)));
    g.closePath();
    g.stroke();
  }
  g.restore();
}

/** 整株縮小、轉過去、貼進框裡。直接拿剛畫好的那張墨水來縮 */
function pasting(p: Plot, { plant, ink, zoom }: Scene, { k, t }: { k: number; t: number }): void {
  const part = blend(ONE, plant.maps[k], t, plant.root);
  const [a, b, c, d, e, f] = part;
  const { g } = p;
  g.save();
  // 數學座標的變換換成 px：y 是反的，原點在 (ox, oy)
  g.transform(a, -c, -b, d, p.ox + e * p.ux - a * p.ox + b * p.oy, p.oy - f * p.ux + c * p.ox - d * p.oy);
  ink.paint(g, zoom);
  g.restore();
  const flat = cornersOf(part, plant.box).map((v) => p.px(v));
  const q = padded(flat) ?? flat;
  for (let i = 0; i < 4; i++) p.ink([q[i], q[(i + 1) % 4]], { pen: 'red', width: 2.4, taper: 0.1, seed: 400 + i });
}

function handles(p: Plot, { plant, on, over = -1, stuck, beat }: Scene): void {
  const { g } = p;
  const swell = beat === undefined ? 1 : 1 + 0.12 * Math.sin(beat * 3.6);
  const dot = (at: Pt, r: number, core: string) => {
    const [x, y] = p.px(at);
    for (const [size, color] of [[r * swell, YELLOW], [3.6, core]] as const) {
      g.beginPath();
      g.arc(x, y, size, 0, 7);
      g.fillStyle = color;
      g.fill();
    }
  };
  const m = plant.maps[on];
  if (m) p.dot(apply(m, plant.root), { r: 3.4, part: 'at', seed: 5 });
  plant.maps.forEach((f, k) => {
    if (k === on) dot(apply(f, sideOf(plant, k)), 11, GREEN.color);
    dot(apply(f, tipOf(plant)), k === on ? 13 : k === over ? 12 : 10, INK.color);
  });
  if (stuck && m) {
    const [x, y] = p.px(apply(m, tipOf(plant)));
    const left = x > p.w * 0.7;
    write(g, '到頂了', Math.min(Math.max(x, 0), p.w) + (left ? -20 : 20), Math.min(Math.max(y - 16, 18), p.h - 18), { pen: 'red', size: 21, align: left ? 'right' : 'left' });
  }
}

/** 四個框寫成數字，就是四張矩陣，每張後面跟一個平移 */
function numbers(p: Plot, { plant, on }: Scene): void {
  if (isSmall(p.w)) {
    if (on < 0) return;
    // 手機上數字疊在圖上面，墊一塊紙才看得清楚
    p.g.save();
    p.g.globalAlpha = 0.85;
    p.g.fillStyle = PAPER;
    p.g.fillRect(8, p.h - 130, 162, 48);
    p.g.restore();
    matrix(p, plant.maps[on], 12, p.h - 116, 15, true);
    return;
  }
  const size = 18;
  const tall = Math.min((p.h - 200) / 4, 84);
  const x = p.w - 196;
  if (tall < 52) return void (on >= 0 && matrix(p, plant.maps[on], x, 78, size, true));
  plant.maps.forEach((m, k) => matrix(p, m, x, 84 + k * tall, size, k === on));
}

function matrix(p: Plot, [a, b, c, d, e, f]: Affine, x: number, y: number, size: number, on: boolean): void {
  const { g } = p;
  const [cell, row] = [size * 2.95, size * 1.22];
  const put = (v: number, col: number, line: number, color: string) =>
    write(g, num(v), x + size * 0.42 + cell * (col + 1) - 4 + (col === 2 ? size * 0.62 : 0), y + line * row, { size, align: 'right', color });
  const [c1, c2, c3] = on ? [GREEN.color, RED.textColor!, INK.color] : [PENCIL.color, PENCIL.color, PENCIL.color];
  [[a, 0, 0, c1], [c, 0, 1, c1], [b, 1, 0, c2], [d, 1, 1, c2], [e, 2, 0, c3], [f, 2, 1, c3]].forEach((v) => put(...(v as [number, number, number, string])));
  g.save();
  g.strokeStyle = on ? INK.color : PENCIL.color;
  g.lineWidth = on ? 1.7 : 1.2;
  const [top, bottom] = [y - row * 0.62, y + row * 1.62];
  for (const [at, dir] of [[x, 1], [x + cell * 2 + size * 0.5, -1], [x + cell * 2 + size * 0.85, 1], [x + cell * 3 + size * 1.15, -1]]) {
    g.beginPath();
    g.moveTo(at + dir * 5, top);
    g.lineTo(at, top);
    g.lineTo(at, bottom);
    g.lineTo(at + dir * 5, bottom);
    g.stroke();
  }
  g.restore();
}
