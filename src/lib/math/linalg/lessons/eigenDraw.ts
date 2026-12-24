/** 特徵向量這一課的畫：四種鬧鐘、藍針、會伸縮的彈簧紅針。座標都是 px，y 向下 */
import { PAPER, PENS, YELLOW, brush, shade, write, type PenName, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { BINS, apply, split, unit, type Clock, type Kind, type Seen } from './eigen';

type Ctx = CanvasRenderingContext2D;
const INK = PENS.ink.color;

/** 手機直拿或橫拿：字和線細一點，邊界留少一點 */
export const compact = (w: number, h: number): boolean => w < 620 || h < 440;

export interface Face {
  x: number;
  y: number;
  /** 錶面半徑，藍針尖端剛好走在這個圓上 */
  r: number;
  kind: Kind;
  /** 正在響：1 剛敲下去，0 安靜 */
  ring?: number;
  /** 響的時候用來晃的時間（秒） */
  time?: number;
  /** 還在架子上的：線細一點、不寫數字 */
  small?: boolean;
}

const polar = (x: number, y: number, r: number, t: number): Pt => [x + Math.cos(t) * r, y - Math.sin(t) * r];
const arc = (x: number, y: number, r: number, from = 0, to = 2 * Math.PI): Pt[] => {
  const n = Math.max(Math.ceil((r * Math.abs(to - from)) / 5), 10);
  return Array.from({ length: n + 1 }, (_, i) => polar(x, y, r, from + ((to - from) * i) / n));
};

function fill(g: Ctx, pts: readonly Pt[], color: string): void {
  g.save();
  g.fillStyle = color;
  g.beginPath();
  pts.forEach((p) => g.lineTo(...p));
  g.fill();
  g.restore();
}

/** 先鋪紙色再塗色鉛筆，後面的東西才不會透上來 */
function solid(g: Ctx, pts: readonly Pt[], o: { alpha?: number; angle?: number; gap?: number; seed?: number; color?: string } = {}): void {
  fill(g, pts, PAPER);
  shade(g, pts, o.color ?? INK, { alpha: o.alpha ?? 0.4, base: (o.alpha ?? 0.4) * 0.4, angle: o.angle ?? -0.9, gap: o.gap ?? 4.5, seed: o.seed ?? 2 });
}

/** 鐘殼與錶面，不含針。回傳敲的時候整個鐘晃到哪裡，針要跟著晃 */
export function drawCase(g: Ctx, o: Face): Pt {
  const { kind, small = false, ring = 0, time = 0 } = o;
  const { r } = o;
  const jolt = ring > 0 ? r * 0.035 * ring : 0;
  const [x, y] = [o.x + Math.sin(time * 95) * jolt, o.y - Math.abs(Math.sin(time * 58)) * jolt * 1.6];
  const w = small ? Math.max(r * 0.05, 1.1) : 2.6;
  const line = (pts: readonly Pt[], seed: number, width = w, pen: PenName = 'ink') => brush(g, pts, pen, { width, seed, taper: 0.1, wobble: small ? 0.3 : 0.8 });
  const at = (dx: number, dy: number): Pt => [x + dx * r, y - dy * r];

  if (kind === 'twin') {
    for (const s of [-1, 1]) {
      // 腳
      line([polar(x, y, r * 1.1, -Math.PI / 2 + s * 0.6), polar(x, y, r * 1.42, -Math.PI / 2 + s * 0.6)], 60 + s, w * 1.7);
      // 鈴鐺：半個碗，扣在鐘的肩膀上
      const t = Math.PI / 2 - s * (0.62 + 0.02 * ring * Math.sin(time * 80));
      const c = polar(x, y, r * 1.21, t);
      const bowl = arc(...c, r * 0.36, t - Math.PI / 2, t + Math.PI / 2);
      line([polar(x, y, r * 1.1, t), c], 63 + s, w * 1.4);
      solid(g, bowl, { alpha: 0.75, angle: -t + 1.2, seed: 5 + s });
      line([...bowl, bowl[0]], 66 + s, w);
      line([polar(...c, r * 0.36, t), polar(...c, r * 0.45, t)], 68 + s, w * 1.8);
      if (!small) brush(g, arc(...c, r * 0.24, t + 0.25, t + 1.05), 'print', { color: PAPER, width: 3.4, seed: 1 });
    }
    // 槌子左右敲
    const swing = ring > 0 ? Math.sin(time * 110) * 0.2 * Math.min(ring * 3, 1) : 0;
    const tip = polar(x, y, r * 1.5, Math.PI / 2 + swing);
    line([polar(x, y, r * 1.1, Math.PI / 2), tip], 71, w);
    fill(g, arc(...tip, r * 0.075), INK);
    // 鈴鈴鈴：兩邊各兩道
    if (ring > 0.1) for (const s of [-1, 1]) for (let n = 0; n < 2; n++) {
      const t = Math.PI / 2 - s * (0.36 + n * 0.3);
      const far = 1.74 + 0.1 * Math.sin(time * 60 + n * 2);
      brush(g, [polar(x, y, r * far, t), polar(x, y, r * (far + 0.2), t)], 'ink', { width: w * 1.1, seed: 170 + n, alpha: Math.min(ring * 2, 1) });
    }
    band(g, x, y, r, line);
  } else if (kind === 'cuckoo') {
    const body: Pt[] = [at(-1.18, -1.24), at(1.18, -1.24), at(1.18, 0.86), at(0, 1.72), at(-1.18, 0.86)];
    // 兩條鍊子吊著松果
    for (const s of [-1, 1]) {
      const end = at(s * 0.42, s > 0 ? -1.98 : -1.78);
      brush(g, [at(s * 0.42, -1.24), end], 'ink', { width: w * 0.8, dash: small ? undefined : [4, 3], seed: 80 + s });
      const cone = arc(end[0], end[1] + r * 0.1, r * 0.1).map(([a, b]): Pt => [a, end[1] + (b - end[1]) * 1.5]);
      solid(g, cone, { alpha: 0.9, gap: 3 });
      line(cone, 83 + s, w * 0.8);
    }
    solid(g, body, { alpha: 0.34, angle: 1.45, gap: small ? 4 : 8, seed: 11 });
    body.forEach((p, n) => line([p, body[(n + 1) % 5]], 84 + n, w));
    // 屋頂
    for (const s of [-1, 1]) {
      const roof: Pt[] = [at(0, 1.98), at(s * 1.46, 0.92), at(s * 1.46, 0.7), at(0, 1.74)];
      solid(g, roof, { alpha: 0.8, angle: s * 0.62, seed: 14 });
      roof.forEach((p, n) => line([p, roof[(n + 1) % 4]], 92 + n + s * 5, w));
    }
    bird(g, at, r, ring, w, small);
    band(g, x, y, r, line, 1.07);
  } else if (kind === 'pocket') {
    // 錶鍊從環上垂下去
    const c = at(0, 1.52);
    if (!small) for (let n = 0; n < 9; n++) {
      const t = n / 8;
      const p: Pt = [c[0] + r * (0.24 + t * 1.15), c[1] + r * (-0.05 + 0.62 * t * t)];
      const tilt = 0.25 + t * 0.75;
      line(arc(0, 0, r * 0.075, 0, 6.28).map(([a, b]): Pt => [p[0] + a * Math.cos(tilt) - b * 0.55 * Math.sin(tilt), p[1] + a * Math.sin(tilt) + b * 0.55 * Math.cos(tilt)]), 110 + n, 1.8);
    }
    line(arc(...c, r * 0.2), 104, w * 1.3);
    const crown = [at(-0.13, 1.08), at(0.13, 1.08), at(0.16, 1.34), at(-0.16, 1.34)];
    solid(g, crown, { alpha: 0.85, angle: 1.55, gap: 3.5 });
    crown.forEach((p, n) => line([p, crown[(n + 1) % 4]], 106 + n, w));
    band(g, x, y, r, line);
  } else {
    // 提把
    const top = at(0, 1.24);
    line(arc(top[0], top[1], r * 0.5, 0.12, Math.PI - 0.12).map(([a, b]): Pt => [a, top[1] + (b - top[1]) * 0.7]), 120, w * 1.8);
    for (const s of [-1, 1]) solid(g, [at(s * 0.96, -1.2), at(s * 0.7, -1.2), at(s * 0.76, -1.42), at(s * 0.96, -1.42)], { alpha: 1 });
    const c = 0.2;
    const e = 1.24;
    const body: Pt[] = [at(-e + c, -e), at(e - c, -e), at(e, -e + c), at(e, e - c), at(e - c, e), at(-e + c, e), at(-e, e - c), at(-e, -e + c)];
    solid(g, body, { alpha: 0.34, angle: 0.78, gap: small ? 4 : 7, seed: 21 });
    body.forEach((p, n) => line([p, body[(n + 1) % 8]], 124 + n, w));
    band(g, x, y, r, line, 1.07);
  }
  return [x - o.x, y - o.y];
}

/** 只有錶面，沒有鐘殼。可以先在 g 上套變形，連數字一起歪 */
export function drawDial(g: Ctx, x: number, y: number, r: number): void {
  band(g, x, y, r, (pts, seed, width = 2.6, pen = 'ink') => brush(g, pts, pen, { width, seed, taper: 0.1 }), 1.07);
}

/** 錶框、白色錶面、刻度 */
function band(g: Ctx, x: number, y: number, r: number, line: (pts: readonly Pt[], seed: number, width?: number, pen?: PenName) => void, out = 1.15): void {
  const small = r < 60;
  const outer = arc(x, y, r * out, -1.9, 4.4);
  solid(g, outer, { alpha: 0.5, seed: 31 });
  line(outer, 41);
  const inner = arc(x, y, r, -2.2, 4.1);
  fill(g, inner, '#ffffff');
  line(inner, 42);
  for (let n = 0; n < (small ? 12 : 60); n++) {
    const main = small ? n % 3 === 0 : n % 5 === 0;
    if (small && !main && r < 26) continue;
    const t = (n / (small ? 12 : 60)) * 2 * Math.PI;
    line([polar(x, y, r * 0.965, t), polar(x, y, r * (main ? 0.86 : 0.925), t)], 200 + n, main ? (small ? 1.2 : 2.4) : small ? 0.8 : 1, main ? 'ink' : 'print');
  }
  if (small) return;
  const size = Math.max(r * 0.17, 15);
  for (let n = 1; n <= 12; n++) {
    const p = polar(x, y, r * 0.73, Math.PI / 2 - (n / 12) * 2 * Math.PI);
    write(g, String(n), p[0], p[1] + 1, { size, align: 'center', halo: false, color: '#5b73a3' });
  }
}

/** 咕咕鐘的小門：響的時候彈開，鳥探出來 */
function bird(g: Ctx, at: (dx: number, dy: number) => Pt, r: number, ring: number, w: number, small: boolean): void {
  const door: Pt[] = [at(-0.19, 1.15), at(0.19, 1.15), at(0.19, 1.42), at(0.1, 1.54), at(-0.1, 1.54), at(-0.19, 1.42)];
  const open = ring > 0 && !small;
  fill(g, door, open ? '#1c2f57' : PAPER);
  door.forEach((p, n) => brush(g, [p, door[(n + 1) % 6]], 'ink', { width: w * 0.8, seed: 140 + n }));
  if (!open) return brush(g, [at(0, 1.15), at(0, 1.54)], 'ink', { width: w * 0.6, seed: 146 });
  const out = Math.min(ring * 4, 1);
  // 兩片門往外掀
  for (const s of [-1, 1]) {
    const leaf: Pt[] = [at(s * 0.19, 1.15), at(s * 0.19, 1.42), at(s * (0.19 + 0.14 * out), 1.39), at(s * (0.19 + 0.14 * out), 1.08)];
    fill(g, leaf, PAPER);
    leaf.forEach((p, n) => brush(g, [p, leaf[(n + 1) % 4]], 'ink', { width: w * 0.7, seed: 160 + n }));
  }
  const s = r * 0.24 * (0.55 + 0.6 * out);
  const [cx, cy] = at(0, 1.31);
  // 頭、張開的嘴、翹起來的毛
  brush(g, [[cx - s * 0.3, cy - s * 0.7], [cx - s * 0.7, cy - s * 1.35]], 'ink', { width: 2.2, seed: 152 });
  brush(g, [[cx, cy - s * 0.75], [cx - s * 0.12, cy - s * 1.45]], 'ink', { width: 2.2, seed: 153 });
  const head = arc(cx, cy, s * 0.82);
  fill(g, head, '#ffffff');
  shade(g, head, INK, { alpha: 0.35, gap: 4 });
  brush(g, head, 'ink', { width: 2.2, seed: 150 });
  for (const up of [-1, 1]) {
    const beak: Pt[] = [[cx + s * 0.62, cy + up * s * 0.06], [cx + s * 0.62, cy + up * s * 0.4], [cx + s * 1.65, cy + up * s * 0.42 * out]];
    fill(g, beak, INK);
  }
  fill(g, arc(cx + s * 0.22, cy - s * 0.22, s * 0.15), INK);
}

/* ------------------------------------------------ 針 */

/** 藍針：你撥的那根。尖端剛好在 tip */
export function drawHand(g: Ctx, [x, y]: Pt, tip: Pt, o: { width?: number } = {}): void {
  const len = Math.hypot(tip[0] - x, tip[1] - y) || 1;
  const [ux, uy] = [(tip[0] - x) / len, (tip[1] - y) / len];
  const w = o.width ?? 7;
  const p = (along: number, side: number): Pt => [x + ux * along - uy * side, y + uy * along + ux * side];
  const head = Math.min(w * 3.4, len * 0.45);
  const shape: Pt[] = [p(-len * 0.16, -w * 0.62), p(0, -w * 0.42), p(len - head, -w * 0.5), p(len - head, -w * 1.35), p(len, 0), p(len - head, w * 1.35), p(len - head, w * 0.5), p(0, w * 0.42), p(-len * 0.16, w * 0.62)];
  fill(g, shape, INK);
}

/** 紅針：彈簧。len 越長圈數不變、越細 */
export function drawSpring(g: Ctx, [x, y]: Pt, tip: Pt, o: { width?: number; unit: number; lit?: boolean }): void {
  const len = Math.hypot(tip[0] - x, tip[1] - y);
  if (len < 2) return;
  const [ux, uy] = [(tip[0] - x) / len, (tip[1] - y) / len];
  const w = o.width ?? 3.4;
  const p = (along: number, side: number): Pt => [x + ux * along - uy * side, y + uy * along + ux * side];
  const stretch = len / o.unit;
  // 拉長了線圈就變扁，看起來才像真的在用力
  const amp = (o.unit * 0.105) / Math.max(Math.sqrt(stretch), 0.75);
  const head = Math.min(w * 5, len * 0.4);
  const [from, to] = [len * 0.2, len * 0.74];
  const coils = 9;
  const pts: Pt[] = [p(0, 0), p(from, 0)];
  for (let i = 1; i < coils * 12; i++) {
    const k = i / (coils * 12);
    const swell = Math.min(k * 9, (1 - k) * 9, 1);
    pts.push(p(from + (to - from) * k + Math.cos(k * coils * 2 * Math.PI) * amp * 0.5 * swell - amp * 0.5 * swell, Math.sin(k * coils * 2 * Math.PI) * amp * swell));
  }
  pts.push(p(to, 0), p(len - head * 0.6, 0));
  g.save();
  if (o.lit) glow(g, [[x, y], tip], w * 6);
  g.strokeStyle = PENS.red.color;
  g.lineWidth = w;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  pts.forEach((q) => g.lineTo(...q));
  g.stroke();
  fill(g, [p(len, 0), p(len - head, -head * 0.42), p(len - head * 0.78, 0), p(len - head, head * 0.42)], PENS.red.color);
  g.restore();
}

function glow(g: Ctx, pts: readonly Pt[], width: number): void {
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.strokeStyle = YELLOW;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  pts.forEach((q) => g.lineTo(...q));
  g.stroke();
  g.restore();
}

/** 軸心：螺絲 */
export function drawHub(g: Ctx, [x, y]: Pt, r: number): void {
  fill(g, arc(x, y, r), INK);
  fill(g, arc(x, y, r * 0.55), '#8fa6d0');
  brush(g, [polar(x, y, r * 0.5, 0.6), polar(x, y, r * 0.5, 0.6 + Math.PI)], 'ink', { width: r * 0.22, wobble: 0 });
}

/* ------------------------------------------------ 第一張紙 */

export interface Scene {
  clock: Clock;
  /** 藍針的角度 */
  t: number;
  seen: Seen;
  /** 找到的線 → 畫到多長了（0～1） */
  found: ReadonlyMap<number, number>;
  ring: number;
  time: number;
  /** 換鐘的時候從上面落下來：0 還在外面，1 到了 */
  land: number;
  /** 紙邊的右緣，算式寫在它旁邊（px） */
  left: number;
  /** 上一條找到的是第幾條，剛找到時數字會彈一下 */
  latest: number;
  pop: number;
  /** 藍針尖端那塊黃色（可以抓）的半徑，px */
  grab: number;
  /** 老師在紙的右下角用紅筆寫的話 */
  remark: string;
}

/** 右邊那一撇：藍針要拆成兩半的時候才畫 */
const PARTS = ['split', 'stretch', 'P'];

export function drawScene(p: Plot, s: Scene): void {
  const { g } = p;
  const { m, lines } = s.clock;
  const o = p.px([0, 0]);
  const small = compact(p.w, p.h);
  const v = unit(s.t);
  const red = apply(m, v);

  // 找到的線：從軸心往兩頭畫過整張紙。墊在鐘下面，鐘外面才看得到
  const far = Math.hypot(p.w, p.h) / p.ux;
  lines.forEach((l, n) => {
    const grow = s.found.get(n) ?? 0;
    if (!grow) return;
    const e = unit(l.t);
    for (const side of [1, -1]) p.line([0, 0], [e[0] * far * grow * side, e[1] * far * grow * side], { pen: 'red', width: small ? 2 : 2.6, part: 'P', seed: 500 + n * 2 + side, taper: 0 });
  });

  const y = o[1] - (1 - s.land) * p.h * 0.75;
  const [jx, jy] = drawCase(g, { x: o[0], y, r: p.ux, kind: s.clock.kind, ring: s.ring, time: s.time });
  const at = (q: Pt): Pt => {
    const [x, b] = p.px(q);
    return [x + jx, b + jy + y - o[1]];
  };
  strings(p, m, s.seen, at);

  // 錶面上再描一次，淡一點，線才不會斷在錶框
  lines.forEach((l, n) => {
    const grow = s.found.get(n) ?? 0;
    if (!grow) return;
    const e = unit(l.t);
    brush(g, [at([-e[0] * grow, -e[1] * grow]), at([e[0] * grow, e[1] * grow])], 'red', { width: small ? 1.6 : 2, seed: 520 + n, alpha: 0.75 });
  });

  if (s.found.size === 2 && lines.length === 2 && PARTS.includes(p.lit ?? '')) halves(p, s.clock, v, at, p.lit!);

  const w = small ? 4.6 : 6.5;
  // 紙自己的黃色圓底在畫布底下，會被白色錶面蓋住，所以畫在這裡
  if (p.lit === 'v') glow(g, [at([0, 0]), at(v)], w * 3.4);
  if (s.land === 1) fill(g, arc(...at(v), s.grab), YELLOW);
  p.hits.push({ part: 'Av', points: [at([0, 0]), at(red)], area: false }, { part: 'v', points: [at([0, 0]), at(v)], area: false });
  drawSpring(g, at([0, 0]), at(red), { unit: p.ux, width: small ? 2.4 : 3.4, lit: p.lit === 'Av' });
  drawHand(g, at([0, 0]), at(v), { width: w });
  drawHub(g, at([0, 0]), small ? 6 : 9);

  // 倍率寫在線的旁邊
  const { box } = p;
  lines.forEach((l, n) => {
    const grow = s.found.get(n) ?? 0;
    if (grow < 0.3) return;
    const size = small ? 24 : 34;
    const e = unit(l.t);
    const side = e[0] >= 0 ? 1 : -1;
    // 留在紙裡面：左邊被紙邊蓋住的不算
    const wide = side > 0 ? box.x[1] : (p.ox - s.left) / p.ux;
    const room = (size * 1.5) / p.ux;
    const edge = Math.min((wide - room) / Math.abs(e[0] || 1e-9), (box.y[1] - room * 0.5) / Math.abs(e[1] || 1e-9));
    let d = Math.min(Math.max(Math.abs(l.k), s.clock.kind === 'cuckoo' ? 1.75 : 1.3) + 0.42, edge);
    const [dx, dy] = [e[1] * size * 0.95 * side, e[0] * size * 0.75 * side];
    // 右上角是靜音鈕，寫不下就沿著線往裡面退
    for (let [x, y] = p.px([e[0] * d, e[1] * d]); d > 1 && x + dx > p.w - 56 - size * 0.8 && y + dy < 56 + size * 0.7; [x, y] = p.px([e[0] * d, e[1] * d])) d -= 0.05;
    const bump = n === s.latest ? 1 + 0.7 * s.pop : 1;
    p.text(`×${num(l.k)}`, [e[0] * d, e[1] * d], { pen: 'red', size: size * bump, align: 'center', part: 'k', dx, dy });
  });

  if (s.remark) {
    // 手機上寫成一長條會壓到鐘，照標點拆成幾行
    const lines = small ? fold(s.remark, 9) : [s.remark];
    lines.forEach((line, n) => write(g, line, p.w - (small ? 12 : 20), p.h - (small ? 82 : 92) - (lines.length - 1 - n) * 23, { size: small ? 19 : 25, align: 'right', pen: 'red' }));
  }

  const size = small ? 16 : 23;
  sum(g, s.left + (small ? 14 : 30), small ? 32 : 54, size, m, v, red, p.lit);
}

/** 只在標點後面換行，一行盡量不超過 max 個字 */
export function fold(text: string, max: number): string[] {
  const lines = [''];
  for (const part of text.match(/[^，。？]*[，。？]*/g)!) {
    const last = lines[lines.length - 1];
    if (last && last.length + part.length > max) lines.push(part);
    else lines[lines.length - 1] = last + part;
  }
  return lines;
}

/** 轉過的地方留下痕跡：紅針尖端走過的路，和一根根從藍尖端拉到紅尖端的鉛筆線 */
export function strings(p: Plot, m: Clock['m'], seen: Seen, at: (q: Pt) => Pt): void {
  const { g } = p;
  const step = (2 * Math.PI) / BINS;
  g.save();
  g.strokeStyle = PENS.pencil.color;
  g.lineWidth = compact(p.w, p.h) ? 0.8 : 1;
  g.globalAlpha = 0.5;
  g.beginPath();
  for (let i = 0; i < BINS; i += 2) {
    if (!seen[i]) continue;
    const v = unit(i * step);
    g.moveTo(...at(v));
    g.lineTo(...at(apply(m, v)));
  }
  g.stroke();
  g.restore();
  // 連著轉過的一段畫成一筆
  let run: Pt[] = [];
  const flush = (n: number) => {
    if (run.length > 1) brush(g, run, 'red', { width: 2.2, seed: 600 + n, alpha: 0.8, taper: 0 });
    run = [];
  };
  for (let i = 0; i <= BINS; i++) {
    if (seen[i % BINS]) {
      if (!run.length) run.push(at(apply(m, unit(i * step))));
      run.push(at(apply(m, unit((i + 0.5) * step))), at(apply(m, unit((i + 1) * step))));
      if (i === BINS) run.length = Math.min(run.length, 1);
    } else flush(i);
  }
  flush(BINS);
}

/** 把藍針拆成沿著兩條線的兩半，各自拉長，再拼回紅針 */
function halves(p: Plot, c: Clock, v: Pt, at: (q: Pt) => Pt, lit: string): void {
  const two = split(c.lines, v);
  if (!two) return;
  const { g } = p;
  two.forEach((q, n) => {
    const { k } = c.lines[n];
    const long: Pt = [q[0] * k, q[1] * k];
    if (lit !== 'split') brush(g, [at([0, 0]), at(long)], 'red', { width: 6, seed: 700 + n, alpha: 0.85 });
    if (lit !== 'split') brush(g, [at(long), at(apply(c.m, v))], 'red', { width: 1.8, dash: [7, 6], seed: 710 + n });
    brush(g, [at([0, 0]), at(q)], 'ink', { width: lit === 'split' ? 7 : 3.4, seed: 704 + n });
    brush(g, [at(q), at(v)], 'pencil', { width: 1.8, dash: [6, 5], seed: 714 + n });
  });
}

/** 紅的 ＝ 矩陣 × 藍的，數字跟著針一直變 */
function sum(g: Ctx, x: number, y: number, size: number, m: readonly number[], v: Pt, red: Pt, lit: string | null): void {
  const h = size * 1.24;
  // 墊一塊紙色，紅線從後面穿過去時數字還讀得到
  fill(g, [[x - 8, y - h - 6], [x + size * 10.55 + 8, y - h - 6], [x + size * 10.55 + 8, y + h + 6], [x - 8, y + h + 6]], PAPER);
  const column = (left: number, q: Pt, pen: PenName, part: string): number => {
    const w = size * 3.1;
    if (lit === part) fill(g, [[left, y - h], [left + w, y - h], [left + w, y + h], [left, y + h]], YELLOW);
    bracket(g, left, y, w, h, pen);
    q.forEach((n, i) => write(g, n.toFixed(2).replace('-', '−'), left + w - size * 0.36, y + (i ? 1 : -1) * size * 0.56 + 1, { size, align: 'right', pen: lit === part ? 'ink' : pen, halo: false }));
    return left + w;
  };
  let at = column(x, red, 'red', 'Av');
  write(g, '=', at + size * 0.52, y, { size, align: 'center', halo: false });
  at += size * 1.05;
  const w = size * 3;
  if (lit === 'A') fill(g, [[at, y - h], [at + w, y - h], [at + w, y + h], [at, y + h]], YELLOW);
  bracket(g, at, y, w, h, 'ink');
  m.forEach((n, i) => write(g, String(n).replace('-', '−'), at + w / 2 + (i % 2 ? 1 : -1) * size * 0.68, y + (i < 2 ? -1 : 1) * size * 0.56 + 1, { size, align: 'center', halo: false }));
  column(at + w + size * 0.25, v, 'ink', 'v');
}

function bracket(g: Ctx, x: number, y: number, w: number, h: number, pen: PenName): void {
  for (const s of [0, 1]) {
    const a = x + s * w;
    const lip = (s ? -1 : 1) * h * 0.22;
    brush(g, [[a + lip, y - h], [a, y - h], [a, y + h], [a + lip, y + h]], pen, { width: 1.8, seed: 800 + s, wobble: 0.4 });
  }
}
