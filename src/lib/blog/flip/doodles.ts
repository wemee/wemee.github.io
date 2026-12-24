/**
 * 頁角的塗鴉。每一篇文章配一張，演的就是那篇在講的事。
 * draw(p, i, v)：畫第 i 格。只由 i 決定，不能有別的狀態，才能往回翻。
 * 每張都有一樣東西是紅的，眼睛就看那裡。
 */
import { between, clamp, H, mix, ramp, TAU, W, walk, type Pen, type Pose, type Pt } from './pen';
import { along, breakout, CALM_FROM, CARS, COLS, digMaze, elastic, lossy, MAZE_H, MAZE_W, siege, snake, STACK, TOWERS, traffic } from './sims';

export interface Doodle {
  /** 一輪幾格 */
  n(variant: number): number;
  draw(p: Pen, i: number, variant: number): void;
  /** 整篇只演一輪（分成好幾篇接著演的） */
  once?: boolean;
}

const fixed = (n: number) => () => n;
const { sin, cos, PI, abs, floor, min, max } = Math;

/* ------------------------------------------------ 共用的小東西 */

/** 拋物線：從 a 丟到 b，最高多 h */
const toss = (a: Pt, b: Pt, h: number, t: number): Pt => [mix(a[0], b[0], t), mix(a[1], b[1], t) - sin(t * PI) * h];

function flag(p: Pen, x: number, y: number, h: number, i: number, c = p.red) {
  p.line(x, y, x, y - h, { w: 1.4 });
  const f = sin(i * 0.5) * 1.4;
  p.path([[x, y - h], [x + 7, y - h + 2 + f], [x + 13, y - h + 1 - f], [x + 13, y - h + 8 - f], [x + 7, y - h + 9 + f], [x, y - h + 8]], { close: true, fill: c, c, w: 1 });
}
const cloud = (p: Pen, x: number, y: number, s: number) =>
  p.curve([[x - 9 * s, y], [x - 9 * s, y - 5 * s], [x - 3 * s, y - 5 * s], [x - 1 * s, y - 9 * s], [x + 5 * s, y - 7 * s], [x + 6 * s, y - 3 * s], [x + 11 * s, y - 3 * s], [x + 10 * s, y + 1 * s], [x - 9 * s, y]], { w: 0.9 });

/** 一道一道往外擴的電波 */
function ripple(p: Pen, x: number, y: number, t: number, reach: number, c = p.red) {
  for (const lag of [0, 0.28]) {
    const u = t - lag;
    if (u > 0 && u < 1) p.circle(x, y, 3 + u * reach, { c, w: 1.3 * (1 - u) + 0.25, j: 0.3 });
  }
}


/* ------------------------------------------------ 遊戲 */

const bricks: Doodle = {
  n: () => breakout().frames.length + 26,
  draw(p, i) {
    const { bricks: all, frames, PADDLE } = breakout();
    const end = frames.length - 1;
    const f = frames[min(i, end)]!;
    for (const b of all) {
      if (i < b.dead) {
        p.rect(b.x, b.y, b.w, b.h, { w: 1.1, j: 0.35 });
        p.hatch(b.x, b.y, b.w, b.h, 4.4);
      } else if (i < b.dead + 7) {
        const t = i - b.dead;
        for (const [dx, dy] of [[-1, -0.6], [1, -0.7], [-0.6, 0.6], [0.8, 0.5]] as const) {
          const x = b.x + 8 + dx * (4 + t * 2.4), y = b.y + 3 + dy * (3 + t * 1.6) + t * t * 0.22;
          p.line(x, y, x + 3 - t * 0.35, y + 1.5, { w: 1 });
        }
      }
    }
    for (let k = 6; k > 0; k--) {
      const q = frames[min(i, end) - k];
      if (q && i <= end) p.dot(q.x, q.y, 0.95 - k * 0.11, p.red);
    }
    const done = max(0, i - end);
    if (!done) p.circle(f.x, f.y, 2.7, { c: p.red, fill: p.red, w: 0.8 });
    const hop = done ? abs(sin(done * 0.42)) * 9 : 0;
    p.rect(f.paddle - 13, PADDLE - hop, 26, 4.4, { w: 1.5, fill: true });
    if (done) {
      p.path([[f.paddle - 4, PADDLE + 9 - hop + 1], [f.paddle, PADDLE + 11 - hop], [f.paddle + 4, PADDLE + 9 - hop + 1]], { w: 1.1 });
      p.burst(f.paddle, PADDLE - hop + 2, 19, 25, 10, { c: p.red, w: 1.1 });
    }
    p.line(2, 98, 158, 98, { w: 0.8 });
  },
};

const CELL = W / COLS;
const serpent: Doodle = {
  n: fixed(436),
  draw(p, i) {
    const { order, frames } = snake();
    const spin = 56;
    const at = (k: number): Pt => [order[k]![0] * CELL + CELL / 2, order[k]![1] * CELL + CELL / 2];
    let pts: Pt[];
    let apple: Pt | undefined;
    let full = false;
    if (i < spin) {
      // 溫室裡的花朵：蘋果在另一頭，牠只會在角落轉圈
      const ring: Pt[] = [[25, 65], [35, 65], [35, 75], [35, 85], [25, 85], [15, 85], [15, 75], [15, 65]];
      pts = [0, 1, 2, 3, 4].map((k) => ring[(((floor(i / 1.5) - k) % 8) + 8) % 8]!);
      apple = [125, 25];
      for (const k of [0, 1, 2]) p.arc(25, 52 - k * 4, 3 + k, i * 0.6 + k * 2, i * 0.6 + k * 2 + 4, { w: 0.8 });
    } else {
      const f = frames[floor(((i - spin) / 379) * (frames.length - 1))]!;
      pts = f.body.map(at);
      full = f.body.length > 145;
      if (!full) apple = at(f.apple);
    }
    if (apple) {
      p.circle(apple[0], apple[1] + 0.6, 3.4, { c: p.red, fill: p.red, w: 0.8 });
      p.line(apple[0], apple[1] - 3, apple[0] + 1.8, apple[1] - 6, { w: 1.1 });
    }
    const g = p.g;
    const tube = (w: number, c: string) => {
      g.beginPath();
      g.moveTo(...pts[0]!);
      for (const q of pts.slice(1)) g.lineTo(...q);
      g.lineWidth = w;
      g.strokeStyle = c;
      g.stroke();
    };
    tube(7.4, p.ink);
    tube(5, p.paper);
    pts.forEach((q, k) => k % 3 === 1 && p.dot(q[0], q[1], 0.75));
    const [hx, hy] = pts[0]!;
    const [nx, ny] = pts[1]!;
    const dx = Math.sign(hx - nx), dy = Math.sign(hy - ny);
    if (!full && i % 9 < 3) p.path([[hx + dx * 5, hy + dy * 5], [hx + dx * 9, hy + dy * 9]], { c: p.red, w: 1.1 });
    p.circle(hx, hy, 5, { fill: true, w: 1.3 });
    for (const s of [-1, 1]) {
      const ex = hx + dx * 1.2 + dy * 2 * s, ey = hy + dy * 1.2 + dx * 2 * s;
      // 填滿整張紙之後閉上眼睛
      if (full) p.line(ex - 1, ey, ex + 1, ey, { w: 1 });
      else p.dot(ex, ey, 0.9);
    }
  },
};

const descend: Doodle = {
  n: fixed(168),
  draw(p, i) {
    for (let x = 4; x < 156; x += 9.5) p.path([[x, 3], [x + 4.7, 11], [x + 9.5, 3]], { w: 1.1 });
    p.line(3, 3, 3, 98, { w: 0.9 });
    p.line(157, 3, 157, 98, { w: 0.9 });
    const plat = (x: number, y: number) => {
      if (y < 10 || y > 99) return;
      p.line(x - 18, y, x + 18, y, { w: 1.6 });
      p.hatch(x - 18, y, 36, 3.6, 4);
    };
    // 站在第一階上左想右想，越想越快，直到被頂到天花板
    const y = 88 - min(i, 122) * 0.4;
    plat(80, y);
    plat(34, y + 34);
    plat(124, y + 52);
    if (i < 122) {
      const pace = 0.12 + i * 0.0042;
      const x = 80 + sin(i * pace) * 13;
      const d = cos(i * pace) > 0 ? 1 : -1;
      const { head } = p.man(x, y, walk(i / 6, { d, h: 26, arms: [2.4, -0.4] }));
      if (i > 44) for (const s of [0, 1, 2]) p.line(head[0] + (s - 1) * 6, head[1] - 7, head[0] + (s - 1) * 8, head[1] - 10, { c: p.red, w: 1.2 });
    } else {
      const u = (i - 122) / 46;
      const bump = i < 128;
      p.g.save();
      p.g.translate(96 + u * 16, y - 6 + u * u * 90);
      p.g.rotate(bump ? 0 : u * 5);
      p.man(0, 14, { h: 26, legs: [0.7, -0.6], arms: [2.6, -2.6], knees: [0.4, 0.6] });
      p.g.restore();
      if (i < 134) p.burst(94, 16, 5, 13, 9, { c: p.red, w: 1.5 });
    }
  },
};

const PINS: Pt[] = Array.from({ length: 6 }, (_, r) => Array.from({ length: r % 2 ? 8 : 9 }, (_, c): Pt => [(r % 2 ? 24 : 16) + c * 16, 20 + r * 10])).flat();
/** 每顆珠子一路往左或往右彈；最後一顆進洞 */
const DROPS = [[1, 1, 0, 1, 0, 0], [0, 0, 1, 0, 0, 1], [1, 0, 1, 1, 1, 0], [0, 1, 0, 0, 1, 1], [0, 0, 0, 1, 0, 1], [1, 0, 1, 0, 1, 0]];
const pachinko: Doodle = {
  n: fixed(250),
  draw(p, i) {
    p.curve([[4, 98], [4, 30], [20, 5], [80, 2], [140, 5], [156, 30], [156, 98]], { w: 1.5 });
    for (const [x, y] of PINS) p.dot(x, y, 1);
    const win = i > 196;
    p.path([[70, 86], [72, 97], [88, 97], [90, 86]], { w: 1.6 });
    // 三個轉輪
    for (const k of [0, 1, 2]) {
      const x = 108 + k * 14;
      p.rect(x, 82, 11, 14, { w: 1, fill: true });
      const stop = win && i > 204 + k * 9;
      if (stop) p.path([[x + 2.5, 85.5], [x + 8.5, 85.5], [x + 4.5, 93.5]], { c: p.red, w: 1.9 });
      else for (const q of [0, 1]) p.line(x + 3, 85 + ((i * 3 + k * 5 + q * 6) % 9), x + 8, 85 + ((i * 3 + k * 5 + q * 6) % 9), { w: 1 });
    }
    DROPS.forEach((turns, k) => {
      const f = i - k * 30;
      const last = k === DROPS.length - 1;
      if (f < 0 || f > 62) return;
      let x = 80 + (last ? 0 : (k % 3) - 1) * 16;
      let y = 6;
      const s = f / 7.6;
      const r = floor(s), u = s - r;
      for (let q = 0; q < min(r, 6); q++) x += (turns[q] ? 1 : -1) * 8;
      if (r < 6) {
        const next = x + (turns[r] ? 1 : -1) * 8;
        y = 15 + (r - 1) * 10 + u * 10 - sin(u * PI) * 3.4;
        x = mix(x, next, u);
      } else y = 65 + (s - 6) * 14;
      if (last && y > 90) return;
      if (y < 100) p.circle(x, y, 2.7, { c: p.red, fill: p.red, w: 0.7 });
    });
    if (win) {
      p.burst(80, 90, 13, 17 + ((i * 2) % 8), 12, { c: p.red, w: 1.3 });
      for (let k = 0; k < 14; k++) {
        const t = ((i - 200) * 0.05 + k * 0.17) % 1;
        if (i > 200 + k * 2) p.circle(80 + sin(k * 2.4) * 34 * t, 86 - sin(t * PI) * (24 + (k % 4) * 9), 2, { w: 0.9, fill: true });
      }
    }
  },
};

const ring: Doodle = {
  n: () => traffic().length,
  draw(p, i) {
    const f = traffic()[i]!;
    p.oval(80, 50, 76, 46, { w: 1.1 });
    p.oval(80, 50, 54, 28, { w: 1.1 });
    const g = p.g;
    const at = (a: number): Pt => [80 + cos(a) * 65, 50 + sin(a) * 37];
    for (let k = 0; k < CARS; k++) {
      const a = f.a[k]!;
      const [x, y] = at(a);
      const [x2, y2] = at(a + 0.05);
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(y2 - y, x2 - x));
      const slow = f.slow[k]!;
      const odd = k === 0 && i > CALM_FROM;
      p.rect(-5.2, -2.9, 10.4, 5.8, { w: 1.2, j: 0.35, fill: slow ? p.red : odd ? p.ink : true, c: slow ? p.red : p.ink });
      if (!odd) p.line(1.6, -2.4, 1.6, 2.4, { w: 0.8, j: 0.2, c: slow ? p.paper : p.ink });
      g.restore();
    }
    // 中間的時速表
    const t = clamp(f.v / 7);
    p.arc(80, 58, 14, PI, TAU, { w: 1.1 });
    const a = PI + t * PI;
    p.line(80, 58, 80 + cos(a) * 11, 58 + sin(a) * 11, { c: p.red, w: 1.6 });
    p.dot(80, 58, 1.4);
  },
};

const collide: Doodle = {
  n: fixed(240),
  draw(p, i, v) {
    const sim = (v ? lossy : elastic)();
    const f = sim[i]!;
    p.rect(2, 2, 156, 96, { w: 1.2 });
    f.b.forEach((b, k) => {
      const speed = Math.hypot(b.vx, b.vy);
      const red = k === 2;
      if (speed > 0.6) for (const q of [-0.5, 0, 0.5]) {
        const a = Math.atan2(-b.vy, -b.vx) + q;
        p.line(b.x + cos(a) * (b.r + 2), b.y + sin(a) * (b.r + 2), b.x + cos(a) * (b.r + 2 + speed * 2.6), b.y + sin(a) * (b.r + 2 + speed * 2.6), { w: 0.8 });
      }
      p.circle(b.x, b.y, b.r, { w: 1.4, fill: red ? p.red : true, c: red ? p.red : p.ink });
      if (!red) p.arc(b.x, b.y, b.r * 0.68, 0.3, 1.3, { w: 0.9 });
      // 沒力氣的球會睡著
      if (v && speed < 0.12 && b.r > 8) for (const s of [-1, 1]) p.line(b.x + s * b.r * 0.35 - 1.5, b.y - 1, b.x + s * b.r * 0.35 + 1.5, b.y - 1, { w: 1 });
    });
    for (let k = 0; k < 4; k++) {
      const h = sim[i - k]?.hit;
      if (h) p.burst(h[0], h[1], 2 + k * 1.5, 6 + k * 2, 7, { w: 1.1, c: p.red });
    }
  },
};

const fighter: Doodle = {
  n: fixed(176),
  draw(p, i) {
    const y = 90;
    p.line(4, y, 156, y, { w: 1.1 });
    for (const x of [18, 60, 97, 140]) p.line(x, y + 4, x + 8, y + 4, { w: 0.8 });
    const run = ramp(i, 0, 46);
    const x = mix(8, 78, run);
    const jab = i > 48 && i < 104 ? floor((i - 48) / 7) : -1;
    const ext = jab >= 0 ? sin((((i - 48) % 7) / 7) * PI) : 0;
    const upper = between(i, 108, 124);
    const pose: Pose = i < 46
      ? walk(i / 8, { h: 38, lean: 0.25 })
      : upper
        ? { h: 38, lean: -0.15, legs: [0.3, -0.4], arms: [2.7, -0.5], elbows: [0.2, 1.2], up: sin(((i - 108) / 16) * PI) * 12 }
        : i > 140
          ? { h: 38, legs: [0.25, -0.25], arms: [2.45, -0.7], elbows: [0.3, 1.5], up: abs(sin(i * 0.35)) * 3 }
          : { h: 38, lean: 0.12, legs: [0.5, -0.45], knees: [0.2, 0.1], arms: jab % 2 ? [1.5 * ext + 0.7, 0.9] : [0.9, 1.5 * ext + 0.7], elbows: jab % 2 ? [1.6 * (1 - ext), 1.5] : [1.5, 1.6 * (1 - ext)] };
    const me = p.man(x, y, pose);
    // 紅頭帶
    p.line(me.head[0] - 4.4, me.head[1] - 1, me.head[0] + 4.4, me.head[1] - 1, { c: p.red, w: 2.2 });
    const wave = sin(i * 0.8) * 2;
    p.curve([[me.head[0] - 4, me.head[1] - 1], [me.head[0] - 9, me.head[1] + wave], [me.head[0] - 14, me.head[1] - 1 - wave]], { c: p.red, w: 1.5 });
    const fly = i < 116 ? 0 : (i - 116) / 34;
    if (fly < 1) {
      const back = jab >= 0 && ext > 0.6 ? 4 : 0;
      p.g.save();
      p.g.translate(104 + back + fly * 62, y - sin(min(fly * 1.1, 1) * PI) * 46);
      p.g.rotate(fly * 7);
      p.man(0, fly ? 19 : 0, fly ? { d: -1, h: 38, legs: [0.8, -0.5], arms: [2.2, -2], knees: [0.5, 0.9] } : { d: -1, h: 38, lean: back ? -0.35 : 0.1, legs: [0.4, -0.4], arms: [1, 0.8], elbows: [1.4, 1.5] });
      p.g.restore();
    }
    if (ext > 0.7) p.burst(98, 60 - (jab % 3) * 6, 3, 9, 7, { w: 1.3 });
    if (between(i, 114, 121)) p.burst(103, 46, 5, 16, 10, { c: p.red, w: 1.7 });
  },
};

const defence: Doodle = {
  n: () => siege().length,
  draw(p, i) {
    const f = siege()[i]!;
    p.path([[-6, 20], [60, 20], [60, 66], [100, 66], [100, 28], [148, 28]], { w: 0.9 });
    p.path([[-6, 32], [48, 32], [48, 78], [112, 78], [112, 40], [148, 40]], { w: 0.9 });
    TOWERS.forEach(([x, y]) => {
      const hot = f.shots.some((s) => s[0] === x && s[1] === y);
      p.path([[x - 7, y + 10], [x - 5, y - 4], [x - 8, y - 4], [x - 8, y - 9], [x - 3, y - 9], [x - 3, y - 6], [x + 3, y - 6], [x + 3, y - 9], [x + 8, y - 9], [x + 8, y - 4], [x + 5, y - 4], [x + 7, y + 10]], { close: true, w: 1.4, fill: true });
      p.line(x, y + 9, x, y + 4, { w: 1.6 });
      if (hot) p.burst(x, y - 9, 3, 7, 6, { c: p.red, w: 1 });
    });
    for (const [x1, y1, x2, y2] of f.shots) {
      p.line(x1, y1 - 9, x2, y2, { c: p.red, w: 1.5 });
      p.burst(x2, y2, 2, 5, 6, { c: p.red, w: 1 });
    }
    for (const e of f.foes) {
      const [x, y] = along(e.s);
      if (e.dead) {
        for (const a of [0.4, 2, 3.6, 5.2]) p.dot(x + cos(a) * (2 + e.dead * 1.1), y + sin(a) * (2 + e.dead * 1.1), 0.9);
        continue;
      }
      const hop = abs(sin(e.s * 0.32)) * 2.2;
      p.path([[x - 4, y + 4 - hop], [x - 3.6, y - 2.5 - hop], [x, y - 4.6 - hop], [x + 3.6, y - 2.5 - hop], [x + 4, y + 4 - hop]], { close: true, w: 1.2, fill: true });
      p.dot(x - 0.2, y - 1 - hop, 0.7);
      p.dot(x + 2.2, y - 1 - hop, 0.7);
    }
    // 城門：被撞越多次越歪
    const tilt = min(f.gate, 6) / 6;
    p.g.save();
    p.g.translate(150, 42);
    p.g.rotate(tilt * 1.25);
    p.rect(-3, -20, 7, 20, { w: 1.5, fill: true });
    p.line(-3, -13, 4, -13, { w: 1 });
    p.line(-3, -7, 4, -7, { w: 1 });
    flag(p, 0.5, -20, 12, i);
    p.g.restore();
  },
};

const tactics: Doodle = {
  n: fixed(176),
  draw(p, i) {
    const S = 21, X0 = 28, Y0 = 10;
    const at = (c: number, r: number): Pt => [X0 + (c + 0.5) * S, Y0 + (r + 0.5) * S];
    for (let c = 0; c <= 5; c++) p.line(X0 + c * S, Y0, X0 + c * S, Y0 + 4 * S, { w: 0.8 });
    for (let r = 0; r <= 4; r++) p.line(X0, Y0 + r * S, X0 + 5 * S, Y0 + r * S, { w: 0.8 });
    // 坑
    const pit = at(4, 3);
    p.circle(pit[0], pit[1], 7.5, { w: 1.2 });
    p.hatch(pit[0] - 5, pit[1] - 5, 10, 10, 2.6);
    const hero: Pt = (() => {
      const stops: [number, Pt][] = [[0, at(1, 1)], [34, at(1, 1)], [48, at(1, 2)], [96, at(1, 2)], [112, at(2, 3)], [176, at(2, 3)]];
      const k = stops.findIndex(([f], q) => i >= f && i <= (stops[q + 1]?.[0] ?? Infinity));
      const [f0, a] = stops[k]!, [f1, b] = stops[k + 1] ?? [f0 + 1, a];
      const t = ramp(i, f0, f1);
      return [mix(a[0], b[0], t), mix(a[1], b[1], t)];
    })();
    const foe = (x: number, y: number) => {
      p.path([[x, y - 7], [x + 6.5, y + 5], [x - 6.5, y + 5]], { close: true, w: 1.4, fill: true });
      p.dot(x - 1.8, y + 0.8, 0.9);
      p.dot(x + 1.8, y + 0.8, 0.9);
    };
    const aim = (a: Pt, b: Pt, solid: boolean) => {
      const n = 8;
      for (let k = 0; k < n; k++) if (solid || (k + floor(i / 4)) % 2) p.line(mix(a[0], b[0], k / n), mix(a[1], b[1], k / n), mix(a[0], b[0], (k + 1) / n), mix(a[1], b[1], (k + 1) / n), { c: p.red, w: solid ? 2.4 : 1.5 });
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (const s of [2.6, -2.6]) p.line(b[0], b[1], b[0] + cos(ang + s) * 5, b[1] + sin(ang + s) * 5, { c: p.red, w: solid ? 2.4 : 1.5 });
    };
    // 第一回合：敵人瞄你，你走開，它打到自己人
    const A = at(4, 1), B = at(0, 1);
    if (between(i, 8, 62)) aim([A[0] - 9, A[1]], [B[0] + (i < 52 ? 21 : 8), B[1]], i >= 54);
    if (i < 56) foe(...B);
    else if (i < 64) p.burst(B[0], B[1], 3 + (i - 56), 9 + (i - 56) * 1.6, 9, { w: 1.4 });
    // 第二回合：把剩下那個推進坑裡
    const C = at(3, 3);
    const walkIn = ramp(i, 66, 92);
    const shove = ramp(i, 116, 126);
    const e: Pt = i < 92 ? [mix(A[0], C[0], ramp(i, 78, 92)), mix(A[1], C[1], walkIn)] : [mix(C[0], pit[0], shove), C[1]];
    const sink = ramp(i, 126, 138);
    if (between(i, 96, 116)) aim([e[0] - 9, e[1]], [at(1, 3)[0] + 4, e[1]], false);
    if (sink < 1) {
      p.g.save();
      p.g.translate(...e);
      p.g.scale(1 - sink, 1 - sink);
      p.g.rotate(sink * 4);
      foe(0, 0);
      p.g.restore();
    }
    const punch = between(i, 112, 122) ? sin(((i - 112) / 10) * PI) * 9 : 0;
    const cheer = i > 140;
    p.man(hero[0] + punch, hero[1] + 9, cheer ? { h: 21, arms: [2.25, -2.25], up: abs(sin(i * 0.4)) * 4 } : { h: 21, legs: [0.25, -0.25], arms: punch ? [1.6, -0.6] : [0.3, -0.3] });
    if (between(i, 116, 121)) p.burst(at(3, 3)[0] - 8, C[1], 3, 9, 7, { w: 1.3 });
  },
};

const front: Doodle = {
  n: fixed(240),
  draw(p, i, v) {
    const y = 88;
    p.line(2, y, 158, y, { w: 1.1 });
    const jam = v ? 96 : 0;
    const t = max(0, i - jam);
    // 戰線拉過來拉過去，最後推到底
    const line = 80 + (i < jam ? 0 : sin(t * 0.045) * 14 + ramp(t, v ? 60 : 130, v ? 140 : 226) * 38);
    const castle = (x: number, d: number, down: number) => {
      p.g.save();
      p.g.translate(x, y);
      p.g.scale(d, 1);
      const h = 38 - down * 14;
      p.path([[-13, 0], [-13, -h], [-8, -h], [-8, -h + 5], [-3, -h + 5], [-3, -h], [3, -h], [3, -h + 5], [8, -h + 5], [8, -h], [13, -h], [13, 0]], { w: 1.4, fill: true });
      p.path([[-4, 0], [-4, -10], [0, -14], [4, -10], [4, 0]], { w: 1.2 });
      p.g.restore();
    };
    castle(14, 1, 0);
    const fallen = ramp(i, 212, 234);
    castle(146, -1, fallen);
    flag(p, 14, y - 38, 13, i);
    if (fallen > 0.6) flag(p, 146, y - 25, 15, i);
    const soldier = (x: number, d: 1 | -1, k: number) => {
      const fighting = abs(x - line) < 12;
      const swing = fighting ? sin(i * 0.7 + k) : 0;
      const m = p.man(x, y, fighting ? { d, h: 21, lean: 0.15, legs: [0.4, -0.4], arms: [1.3 + swing * 0.8, -0.3], elbows: [0.1, 0.4] } : walk(i / 9 + k * 0.3, { d, h: 21, arms: [1, -0.4] }));
      const [hx, hy] = m.hands[0];
      if (k % 3 === 0) p.oval(hx + d * 1.5, hy + 1, 2.4, 5, { w: 1.3, fill: true });
      else if (k % 3 === 1) p.arc(hx, hy, 5.5, d > 0 ? -1.2 : PI - 1.2, d > 0 ? 1.2 : PI + 1.2, { w: 1.2 });
      else p.line(hx, hy, hx + d * 9, hy - 6 - swing * 4, { w: 1.4 });
      return m;
    };
    if (v && i < jam) {
      // 盾兵卡在弓兵後面，動彈不得
      const shuffle = sin(i * 0.5) * 1.8;
      soldier(74, 1, 1);
      const m = p.man(60 + shuffle, y, walk(i / 5, { h: 21, arms: [1.4, 1.2] }));
      p.oval(m.hands[0][0] + 2, m.hands[0][1], 2.8, 5.6, { w: 1.5, fill: p.red, c: p.red });
      p.man(48 + shuffle * 0.7, y, walk(i / 5 + 0.4, { h: 21, arms: [1.4, 1.2] }));
      if (i % 24 < 14) for (const s of [-1, 0, 1]) p.line(m.head[0] + s * 4, m.head[1] - 5, m.head[0] + s * 6, m.head[1] - 9, { w: 1.1, c: p.red });
      soldier(120 - ramp(i, 0, 90) * 28, -1, 2);
      return;
    }
    for (let k = 0; k < 4; k++) soldier(max(31, line - 7 - k * 14), 1, k);
    for (let k = 0; k < 4; k++) {
      const x = line + 8 + k * 14;
      if (x < 131) soldier(x, -1, k + 1);
    }
    if (i % 8 < 4 && fallen < 0.2) p.burst(line, y - 13, 2, 7, 7, { c: p.red, w: 1.2 });
    // 被打飛的
    for (const k of [0, 1, 2]) {
      const u = ((t + k * 27) % 80) / 26;
      if (u >= 1 || fallen > 0.2) continue;
      const d = k % 2 ? 1 : -1;
      p.g.save();
      p.g.translate(line + d * u * 30, y - 14 - sin(u * PI) * 34);
      p.g.rotate(d * u * 6);
      p.man(0, 9, { h: 18, legs: [0.6, -0.6], arms: [2.2, -2.2] });
      p.g.restore();
    }
  },
};

/** 神諭：[眉毛高度, 眉心下壓, 眼睛張開, 嘴角, 嘴巴張開, 嘴寬] */
const MOODS = [
  [0, 0, 1, 0, 0, 14], [3, -1, 1.1, 7, 4, 20], [-3, 7, 0.75, -6, 2, 16], [7, -2, 1.7, 0, 13, 9], [1, 2, 0.35, 5, 0, 17], [0, 0, 1, 0, 0, 14],
];
const stone: Doodle = {
  n: fixed(230),
  draw(p, i) {
    const s = (i / 230) * (MOODS.length - 1);
    const k = floor(s), t = ramp(s - k, 0.35, 0.85);
    const [brow, knit, open, smile, gape, wide] = MOODS[k]!.map((a, q) => mix(a, MOODS[min(k + 1, MOODS.length - 1)]![q]!, t)) as [number, number, number, number, number, number];
    const mad = knit > 4;
    // 有隻蒼蠅，祂的眼睛一直跟著
    const fly: Pt = [80 + cos(i * 0.085) * 62, 34 + sin(i * 0.17) * 24];
    p.path([[48, 98], [44, 62], [47, 26], [56, 8], [80, 3], [104, 8], [113, 26], [116, 62], [112, 98]], { w: 1.7, fill: true });
    p.path([[50, 20], [57, 28], [54, 35]], { w: 0.9 });
    p.path([[109, 60], [103, 66], [106, 74]], { w: 0.9 });
    for (const k of [0, 1, 2, 3]) p.path([[109 - k * 0.6, 77 + k * 5], [101 + k * 0.8, 82 + k * 4]], { w: 0.8 });
    p.path([[77, 36], [74, 58], [80, 62], [87, 58], [84, 36]], { w: 1.3 });
    for (const d of [-1, 1]) {
      const x = 80 + d * 17;
      p.path([[x - d * 9, 30 - brow + knit], [x + d * 11, 29 - brow - knit * 0.4]], { w: 3.2 });
      p.oval(x, 41, 8, 5.4 * open + 0.4, { w: 1.3, fill: mad ? p.red : true });
      if (open > 0.5) {
        const a = Math.atan2(fly[1] - 41, fly[0] - x);
        p.dot(x + cos(a) * 4, 41 + sin(a) * 2.6 * open, 2.3);
      }
    }
    const my = 78;
    p.path([[80 - wide, my - smile], [80 - wide * 0.4, my - gape * 0.4], [80 + wide * 0.4, my - gape * 0.4], [80 + wide, my - smile], [80 + wide * 0.5, my + gape + smile * 0.5], [80 - wide * 0.5, my + gape + smile * 0.5]], { close: true, w: 1.6, fill: gape > 5 ? p.ink : true });
    const flap = i % 2 ? 2.6 : 0.6;
    p.dot(...fly, 1.4, p.red);
    for (const d of [-1, 1]) p.line(fly[0], fly[1], fly[0] + d * 3, fly[1] - flap, { w: 1, c: p.red });
  },
};

/* ------------------------------------------------ 工具 */

const scribble = (p: Pen, x: number, y: number, w: number, t: number) => {
  const n = floor(w / 2.4);
  const pts: Pt[] = [];
  for (let k = 0; k <= n * t; k++) pts.push([x + k * 2.4, y + (k % 2 ? -1.7 : 1.5) * (0.6 + ((k * 7) % 5) / 6)]);
  if (pts.length > 2) p.curve(pts, { w: 1.1, j: 0.2 });
  return pts.at(-1);
};
const pencil = (p: Pen, x: number, y: number) => {
  p.path([[x, y], [x + 3, y - 6], [x + 16, y - 24], [x + 21, y - 21], [x + 7, y - 3]], { close: true, fill: p.red, c: p.red, w: 1 });
  p.path([[x, y], [x + 3, y - 6], [x + 7, y - 3]], { close: true, fill: true, w: 1 });
};
const sheet = (p: Pen, x: number, y: number, w: number, h: number) =>
  p.path([[x, y], [x + w - 9, y], [x + w, y + 9], [x + w, y + h], [x, y + h]], { close: true, w: 1.4, fill: true });

const note: Doodle = {
  n: (v) => (v ? 236 : 210),
  draw(p, i, v) {
    if (!v) {
      // 三條軌道：寫好的一張，複製出去變三種樣子
      const out = ramp(i, 96, 130);
      const kinds: ((x: number, y: number) => void)[] = [
        (x, y) => [0, 1, 2, 3].forEach((k) => scribble(p, x + 5, y + 14 + k * 9, 25, 1)),
        (x, y) => [0, 1, 2, 3].forEach((k) => p.line(x + 5, y + 14 + k * 9, x + (k % 2 ? 22 : 30), y + 14 + k * 9, { w: k ? 1.1 : 3 })),
        (x, y) => { p.path([[x + 4, y + 42], [x + 14, y + 24], [x + 20, y + 33], [x + 25, y + 27], [x + 32, y + 42]], { w: 1.2 }); p.circle(x + 25, y + 15, 3.6, { c: p.red, fill: p.red, w: 0.8 }); },
      ];
      [2, 1, 0].forEach((k) => {
        if (k && out <= 0) return;
        const x = 60 + (k - 1) * 52 * out, y = 20 + abs(k - 1) * 4 * out;
        sheet(p, x, y, 38, 54);
        if (out > 0) kinds[k]!(x, y);
      });
      if (out <= 0) {
        let tip: Pt = [66, 30];
        for (let k = 0; k < 4; k++) tip = scribble(p, 65, 34 + k * 9, 25, ramp(i, 4 + k * 17, 20 + k * 17)) ?? tip;
        // 選起來
        if (i > 76) { p.g.globalAlpha = 0.28; p.g.fillStyle = p.red; p.g.fillRect(63, 28, 30 * ramp(i, 76, 88), 38); p.g.globalAlpha = 1; } else pencil(p, tip[0] + 1, tip[1]);
      } else if (i > 136) for (const k of [0, 1, 2]) if (i > 136 + k * 12) p.path([[24 + k * 52, 88], [28 + k * 52, 93], [36 + k * 52, 83]], { c: p.red, w: 2 });
      return;
    }
    // 筆記被丟掉，一秒後自己從垃圾桶爬回來
    const bin = (lid: number) => {
      p.path([[116, 62], [120, 95], [142, 95], [146, 62]], { w: 1.5, close: true, fill: true });
      for (const x of [125, 131, 137]) p.line(x, 67, x + (131 - x) * -0.05, 91, { w: 0.9 });
      p.g.save();
      p.g.translate(147, 61);
      p.g.rotate(lid);
      p.line(-34, 0, 1, 0, { w: 1.8 });
      p.path([[-20, 0], [-19, -4], [-13, -4], [-12, 0]], { w: 1.2 });
      p.g.restore();
    };
    p.line(4, 95, 156, 95, { w: 0.9 });
    const hole: Pt = [131, 62];
    if (i < 66) {
      sheet(p, 14, 28, 42, 58);
      let tip: Pt = [20, 40];
      for (let k = 0; k < 4; k++) tip = scribble(p, 20, 42 + k * 10, 29, ramp(i, 2 + k * 13, 14 + k * 13)) ?? tip;
      if (i < 58) pencil(p, tip[0] + 1, tip[1]);
      bin(0);
      return;
    }
    if (i < 96) {
      const t = ramp(i, 66, 74);
      const u = clamp((i - 74) / 22);
      const [x, y] = toss([35, 56], hole, 42, u);
      if (u < 1) {
        const r = mix(24, 7.5, t);
        p.path(Array.from({ length: 9 }, (_, k): Pt => { const a = (k / 9) * TAU + i * 0.3 * u; const q = r * (k % 2 ? 0.78 : 1.05); return [x + cos(a) * q, y + sin(a) * q]; }), { close: true, w: 1.4, fill: true });
        p.path([[x - r * 0.4, y - r * 0.3], [x + r * 0.2, y + r * 0.1], [x - r * 0.1, y + r * 0.5]], { w: 0.9 });
      }
      bin(u > 0.5 ? 0.9 * (1 - ramp(u, 0.92, 1)) : ramp(u, 0, 0.4) * 0.9);
      return;
    }
    if (i < 150) {
      // 安靜……然後蓋子開始抖
      const shake = i > 116 ? sin(i * 2.6) * ramp(i, 116, 146) * 0.16 + ramp(i, 116, 146) * 0.12 : 0;
      bin(max(0, shake));
      if (i > 116) for (const s of [-1, 0, 1]) p.line(131 + s * 9, 52, 131 + s * 13, 45, { c: p.red, w: 1.3 });
      if (i > 132) for (const s of [-3, 3]) p.dot(128 + s, 59, 1.2, p.red);
      return;
    }
    const u = ramp(i, 150, 172);
    const back = ramp(i, 172, 226);
    const [jx, jy] = u < 1 ? toss([131, 66], [100, 84], 34, u) : [mix(100, 35, back), 84 - abs(sin(i * 0.38)) * 3];
    bin(0.95 * (1 - ramp(i, 176, 188)));
    p.g.save();
    p.g.translate(jx, jy);
    p.g.rotate(u < 1 ? (1 - u) * 1.4 : sin(i * 0.38) * 0.1);
    const s = i * 0.38;
    for (const q of [0, 1]) p.path([[(q ? 5 : -5), 0], [(q ? 5 : -5) + sin(s + q * PI) * 4, 6], [(q ? 5 : -5) + sin(s + q * PI) * 7 - 3, 11]], { w: 1.5 });
    sheet(p, -14, -38, 28, 38);
    p.path([[-12, -22], [-6, -27], [2, -20], [12, -26]], { w: 0.8 });
    for (const q of [-1, 1]) { p.circle(q * 5 - 2, -17, 3, { w: 1.2, fill: true }); p.dot(q * 5 - 3, -16.6, 1.3, p.red); }
    p.arc(-2, -12, 5, 0.3, PI - 0.3, { w: 1.3 });
    p.g.restore();
  },
};

const todo: Doodle = {
  n: fixed(220),
  draw(p, i) {
    // 勾完一輪，單子往上捲，又冒出新的
    const scroll = ramp(i, 118, 140) * 66 + ramp(i, 188, 206) * 22;
    p.g.save();
    p.g.beginPath();
    p.g.rect(0, 3, W, 94);
    p.g.clip();
    for (let k = 0; k < 9; k++) {
      const y = 20 + k * 22 - scroll;
      if (y < -8 || y > 112) continue;
      const at = k < 4 ? 14 + k * 26 : 150 + (k - 4) * 30;
      const w = [78, 52, 90, 64, 84, 58, 96, 70, 80][k]!;
      p.rect(22, y - 6, 12, 12, { w: 1.5 });
      scribble(p, 46, y, w, 1);
      const t = ramp(i, at, at + 6);
      if (t > 0) p.path([[24, y], [27, y + 4], ...(t > 0.4 ? [[mix(27, 38, (t - 0.4) / 0.6), mix(y + 4, y - 9, (t - 0.4) / 0.6)] as Pt] : [])], { c: p.red, w: 2.4 });
      const cross = ramp(i, at + 6, at + 14);
      if (cross > 0) p.line(44, y, 44 + (w + 4) * cross, y, { c: p.red, w: 1.5 });
    }
    p.g.restore();
  },
};

const QR = 'jvm2n a7rcx eiyql ej4v1 el4kd a6qf5 jvfy7 21hc i0vlf 86wrv eljyl 6b4x4 9kz0h 3gmzn iq619 3rnp4 i11wy 2rrl jtwlt a7itu eitio ejwra ekh4r a6wts jvfwp'
  .split(' ').map((row) => parseInt(row, 36));
const QN = QR.length;
export const qrDark = (r: number, c: number) => ((QR[r]! >> (QN - 1 - c)) & 1) === 1;
const qr: Doodle = {
  n: fixed(190),
  draw(p, i) {
    // 翻到最後一格是真的掃得到的，所以格子不抖、留四格白邊
    const S = 3.4, X = (W - QN * S) / 2, Y = (H - QN * S) / 2;
    const g = p.g;
    const finder = (r: number, c: number) => (r < 8 && c < 8) || (r < 8 && c > QN - 9) || (r > QN - 9 && c < 8);
    for (let r = 0; r < QN; r++) for (let c = 0; c < QN; c++) {
      if (!qrDark(r, c)) continue;
      const order = finder(r, c) ? ((r + c) % 9) * 2 - 16 : 34 + ((r * 31 + c * 17 + r * c * 7) % 118);
      const t = clamp((i - order) / 9);
      if (t <= 0) continue;
      // 一格一格從外面飛進來
      const a = r * 5.3 + c * 2.1;
      const x = X + c * S + (1 - t) ** 2 * cos(a) * 70, y = Y + r * S + (1 - t) ** 2 * sin(a) * 50;
      g.fillStyle = t < 1 ? p.red : p.ink;
      g.fillRect(x, y, S + 0.06, S + 0.06);
    }
    if (i < 176) {
      const y = 50 - cos(i * 0.09) * 40;
      p.line(26, y, 134, y, { c: p.red, w: 1.4 });
    } else for (const [x, y, a, b] of [[30, 6, 1, 1], [130, 6, -1, 1], [30, 94, 1, -1], [130, 94, -1, -1]] as const) p.path([[x, y + b * 11], [x, y], [x + a * 11, y]], { w: 2, c: p.red });
  },
};

const view = (p: Pen) => {
  p.path([[6, 88], [44, 38], [62, 58], [90, 22], [130, 70], [154, 52]], { w: 1.4 });
  p.path([[82, 32], [88, 37], [93, 31], [99, 34]], { w: 1 });
  p.circle(126, 26, 8, { w: 1.3, fill: p.red, c: p.red });
  p.line(6, 88, 154, 88, { w: 1.2 });
  p.path([[24, 88], [24, 76]], { w: 1.4 });
  p.circle(24, 71, 6, { w: 1.2, fill: true });
};
const crop: Doodle = {
  n: fixed(190),
  draw(p, i) {
    const done = ramp(i, 112, 128);
    const small = ramp(i, 134, 172);
    // 裁切框四處試，最後框住太陽那塊
    const a = ramp(i, 14, 44), b = ramp(i, 58, 92);
    const x = mix(mix(6, 20, a), 84, b), y = mix(mix(6, 18, a), 10, b), w = mix(mix(148, 86, a), 64, b), h = mix(mix(88, 70, a), 64, b);
    p.g.save();
    if (done >= 1) {
      const s = mix(1, 0.5, small);
      p.g.translate(80, 52);
      p.g.scale(s, s);
      p.g.translate(-(x + w / 2), -(y + h / 2));
    }
    p.g.save();
    if (done > 0) { p.g.beginPath(); p.g.rect(x - (1 - done) * 90, y - (1 - done) * 60, w + (1 - done) * 180, h + (1 - done) * 120); p.g.clip(); }
    view(p);
    p.g.restore();
    p.rect(x, y, w, h, { w: done >= 1 ? 2 : 1.3 });
    if (done < 1) {
      for (const k of [1, 2]) { p.line(x + (w * k) / 3, y, x + (w * k) / 3, y + h, { w: 0.6 }); p.line(x, y + (h * k) / 3, x + w, y + (h * k) / 3, { w: 0.6 }); }
      for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) p.path([[cx, cy + sy * 11], [cx, cy], [cx + sx * 11, cy]], { w: 3 });
    }
    p.g.restore();
    if (small > 0) for (const s of [-1, 1]) p.path([[80 + s * mix(64, 38, small), 45], [80 + s * mix(54, 29, small), 52], [80 + s * mix(64, 38, small), 59]], { c: p.red, w: 1.8 });
  },
};

const bust = (p: Pen, x: number, y: number, s: number, lines = 1) => {
  p.curve([[x - 11 * s, y + 17 * s], [x - 10 * s, y + 8 * s], [x - 3 * s, y + 6 * s], [x, y + 7 * s], [x + 3 * s, y + 6 * s], [x + 10 * s, y + 8 * s], [x + 11 * s, y + 17 * s]], { w: 1.3 * lines });
  p.oval(x, y - 3 * s, 6.2 * s, 7.6 * s, { w: 1.3 * lines, fill: true });
  p.curve([[x - 6.4 * s, y - 4 * s], [x - 5 * s, y - 10 * s], [x + 1 * s, y - 12 * s], [x + 6 * s, y - 9 * s], [x + 6.4 * s, y - 4 * s]], { w: 2.1 * lines });
  if (s > 0.8) {
    for (const d of [-1, 1]) p.dot(x + d * 2.4 * s, y - 3.4 * s, 0.7 * s);
    p.arc(x, y - 1.4 * s, 2.6 * s, 0.5, PI - 0.5, { w: 1 * lines });
  }
};
const photo: Doodle = {
  n: fixed(196),
  draw(p, i) {
    if (i < 58) {
      // 「笑一個」：閃光燈
      p.rect(46, 8, 68, 84, { w: 1.4 });
      bust(p, 80, 50, 2.1);
      if (between(i, 26, 34)) { p.burst(80, 50, 46, 62, 16, { c: p.red, w: 1.8 }); p.rect(42, 4, 76, 92, { c: p.red, w: 1.8 }); }
      return;
    }
    // 排進一張 4×6：兩排各四張
    p.rect(20, 10, 120, 76, { w: 1.5 });
    for (let k = 0; k < 8; k++) {
      const c = k % 4, r = floor(k / 4);
      const t = ramp(i, 62 + k * 8, 74 + k * 8);
      if (t <= 0) continue;
      const x = mix(80, 37 + c * 29, t), y = mix(50, 30 + r * 37, t), s = mix(2.1, 0.92, t);
      const drop = k === 7 ? ramp(i, 170, 188) : 0;
      p.g.save();
      p.g.translate(x + drop * 9, y + drop * 14);
      p.g.rotate(drop * 0.5);
      p.rect(-12.5, -16, 25, 33, { w: 1.1, fill: true });
      bust(p, 0, 1, s, 0.85);
      p.g.restore();
    }
    // 剪刀沿著最後一張的邊剪過去
    const cut = ramp(i, 140, 172);
    if (i > 138) {
      const sx = 109, sy = mix(98, 50, cut), a = 0.28 + abs(sin(i * 0.6)) * 0.3;
      p.g.save();
      p.g.translate(sx, sy);
      for (const d of [-1, 1]) { p.line(0, 0, sin(a) * 13 * d, -cos(a) * 13, { w: 2, c: p.red }); p.line(0, 0, -sin(a) * 9 * d, cos(a) * 9, { w: 1.6, c: p.red }); p.circle(-sin(a) * 12 * d, cos(a) * 12, 3.4, { w: 1.6, c: p.red }); }
      p.g.restore();
    }
  },
};

const DIGITS: Pt[][] = [
  [[5, 0], [1, 2], [0, 7], [1, 12], [5, 14], [9, 12], [10, 7], [9, 2], [5, 0]],
  [[2, 3], [5, 0], [5, 7], [5, 14]],
  [[0, 3], [3, 0], [8, 0], [10, 4], [6, 8], [0, 14], [5, 14], [10, 14]],
  [[1, 1], [6, 0], [9, 3], [5, 6], [9, 9], [8, 13], [4, 14], [0, 12]],
  [[8, 14], [8, 5], [8, 0], [4, 5], [0, 10], [5, 10], [11, 10]],
  [[9, 0], [2, 0], [1, 6], [6, 5], [10, 9], [8, 13], [4, 14], [0, 12]],
  [[8, 0], [3, 3], [0, 9], [3, 14], [8, 13], [9, 9], [6, 7], [1, 9]],
  [[0, 0], [5, 0], [10, 0], [7, 6], [4, 14]],
  [[5, 6], [1, 3], [5, 0], [9, 3], [5, 6], [0, 10], [4, 14], [9, 12], [9, 8], [5, 6]],
  [[9, 4], [5, 7], [1, 4], [4, 0], [9, 1], [9, 5], [7, 14]],
];
const digits: Doodle = {
  n: fixed(300),
  draw(p, i) {
    const d = floor(i / 30), f = i % 30;
    const path = DIGITS[d]!;
    const t = clamp((f + 1) / 14) * (path.length - 1);
    const pts = path.slice(0, floor(t) + 1).map(([x, y]): Pt => [18 + x * 4.6, 16 + y * 4.7]);
    const k = floor(t);
    if (k < path.length - 1) pts.push([18 + mix(path[k]![0], path[k + 1]![0], t - k) * 4.6, 16 + mix(path[k]![1], path[k + 1]![1], t - k) * 4.7]);
    p.rect(6, 6, 70, 86, { w: 1.2 });
    if (pts.length > 2) p.curve(pts, { w: 5, j: 0.5 });
    else if (pts.length === 2) p.line(...pts[0]!, ...pts[1]!, { w: 5 });
    if (f < 14) pencil(p, pts.at(-1)![0] + 1, pts.at(-1)![1] + 1);
    // 十條機率，邊寫邊猶豫
    const sure = ramp(f, 8, 20);
    for (let q = 0; q < 10; q++) {
      const y = 10 + q * 8.6;
      const doubt = (0.16 + 0.16 * sin(q * 3.1 + f * 0.7 + d * 5)) * (1 - sure) + 0.03;
      const w = (q === d ? mix(doubt, 0.97, sure) : doubt) * 58;
      p.line(90, y - 2.6, 90, y + 2.6, { w: 1 });
      const hot = q === d && sure > 0.5;
      if (w > 1.5) p.rect(92, y - 2.4, w, 4.8, { w: 1, fill: hot ? p.red : undefined, c: hot ? p.red : p.ink, j: 0.3 });
    }
  },
};

/* ------------------------------------------------ 無線電 */

const mast = (p: Pen, x: number, y: number, h = 13, on = false) => {
  p.line(x, y, x, y - h, { w: 1.4 });
  p.path([[x - 4, y], [x, y - h * 0.55], [x + 4, y]], { w: 1.1 });
  p.circle(x, y - h - 1.8, 2.2, { w: 1.2, fill: on ? p.red : true, c: on ? p.red : p.ink });
};
const RELAY: Pt[] = [[24, 82], [46, 52], [80, 23], [114, 50], [137, 82]];
const relay: Doodle = {
  n: fixed(200),
  draw(p, i) {
    p.path([[2, 86], [34, 78], [46, 52], [62, 46], [80, 23], [96, 40], [114, 50], [126, 78], [158, 86]], { w: 1.4 });
    p.path([[74, 33], [79, 38], [84, 31], [89, 37]], { w: 0.9 });
    p.path([[112, 58], [118, 72], [116, 80]], { w: 0.9 });
    p.path([[44, 62], [38, 74]], { w: 0.9 });
    p.path([[90, 48], [97, 62], [94, 74]], { w: 0.9 });
    const hop = clamp((i - 26) / 28, 0, 4);
    const k = min(3, floor(hop)), u = hop - k;
    const arrived = i > 140;
    p.man(12, 86, i < 26 ? { h: 24, arms: [2.4 + sin(i * 0.5) * 0.4, -0.3] } : { h: 24, arms: [1.2, -0.2], elbows: [1.2, 0.2] });
    RELAY.forEach(([x, y], q) => mast(p, x, y, 13, hop >= q && i > 26));
    const a = RELAY[k]!, b = RELAY[k + 1]!;
    if (i > 26 && !arrived) {
      ripple(p, a[0], a[1] - 15, u, 40);
      const [x, y] = toss([a[0], a[1] - 15], [b[0], b[1] - 15], 10, u);
      p.g.save();
      p.g.translate(x, y);
      p.rect(-4.5, -3, 9, 6, { w: 1.2, fill: true, c: p.red });
      p.path([[-4.5, -3], [0, 1], [4.5, -3]], { w: 1, c: p.red });
      p.g.restore();
    }
    const joy = arrived ? abs(sin(i * 0.34)) * 7 : 0;
    p.man(150, 86, arrived ? { d: -1, h: 24, arms: [2.25, -2.25], up: joy } : { d: -1, h: 24, arms: [1.3, -0.2], elbows: [1.3, 0.2] });
    if (arrived) p.burst(150, 50 - joy, 3, 8, 7, { c: p.red, w: 1.3 });
  },
};

const NODES: Pt[] = [[14, 50], [36, 24], [38, 74], [58, 48], [66, 14], [70, 84], [88, 34], [92, 64], [112, 14], [114, 88], [118, 48], [140, 28], [142, 70]];
const LINKS: [number, number][] = NODES.flatMap((a, i) => NODES.map((b, k): [number, number] => [i, k]).filter(([, k]) => k > i && Math.hypot(a[0] - NODES[k]![0], a[1] - NODES[k]![1]) < 38));
/** 洪水式廣播：聽到就再喊一次。第幾輪輪到誰喊 */
const ROUND = (() => {
  const at = NODES.map(() => -1);
  at[0] = 0;
  for (let r = 0; r < 9; r++) for (const [a, b] of LINKS) {
    if (at[a] === r && at[b] === -1) at[b] = r + 1;
    if (at[b] === r && at[a] === -1) at[a] = r + 1;
  }
  return at;
})();
const storm: Doodle = {
  n: fixed(170),
  draw(p, i) {
    for (const [a, b] of LINKS) p.line(...NODES[a]!, ...NODES[b]!, { w: 0.6 });
    const BEAT = 19;
    NODES.forEach(([x, y], k) => {
      const t = i - 8 - ROUND[k]! * BEAT - (k % 3) * 3;
      if (t > 0) ripple(p, x, y, t / 30, 30);
      // 每個人都再喊一次，喊完還有回音
      if (t > 40) ripple(p, x, y, (t - 40) / 26, 22);
    });
    NODES.forEach(([x, y], k) => {
      const t = i - 8 - ROUND[k]! * BEAT - (k % 3) * 3;
      p.circle(x, y, 4.2, { w: 1.4, fill: t > 0 ? p.red : true, c: t > 0 ? p.red : p.ink });
      if (t > 0 && t < 10) p.burst(x, y, 6, 10, 7, { c: p.red, w: 1.2 });
    });
    // 撞在一起的地方
    for (const [a, b] of LINKS) if (ROUND[a] === ROUND[b] && ROUND[a]! > 0) {
      const t = i - 8 - ROUND[a]! * BEAT;
      const x = (NODES[a]![0] + NODES[b]![0]) / 2, y = (NODES[a]![1] + NODES[b]![1]) / 2;
      if (between(t, 9, 26)) { p.line(x - 4, y - 4, x + 4, y + 4, { w: 2 }); p.line(x + 4, y - 4, x - 4, y + 4, { w: 2 }); }
    }
  },
};

/* ------------------------------------------------ AI */

/** 一人一機疊磚：8 欄 × 8 塊，分成四段疊完，每篇演其中一段。最後一篇留一點時間給他們高興 */
const PER = 16.6;
const BUILD = 400;
const build: Doodle = {
  n: fixed(BUILD),
  once: true,
  draw(p, i, part) {
    const G = 94, BW = 8.2, BH = 8, X0 = 80 - BW * 4;
    p.line(2, G, 158, G, { w: 1.1 });
    const total = min(64, (part + i / BUILD) * PER);
    const placed = floor(total), u = total - placed;
    const spot = (k: number): Pt => [X0 + (k % 8) * BW, G - (floor(k / 8) + 1) * BH];
    const block = (x: number, y: number, k: number) => p.rect(x, y, BW, BH, { w: 1.1, j: 0.3, fill: k % 8 === 7 ? p.red : true, c: k % 8 === 7 ? p.red : p.ink });
    for (let k = 0; k < placed; k++) block(...spot(k), k);
    const done = placed >= 64;
    const human = placed % 2 === 0;
    const working = (mine: boolean): Pose => {
      if (done) return { h: 30, arms: [2.25, -2.25], up: abs(sin(i * 0.32 + (mine ? 0 : 1.4))) * 5 };
      if (!mine) return { h: 30, arms: [0.4, -0.2], elbows: [0.5, 0.3], legs: [0.18, -0.18] };
      return u < 0.55 ? walk(i / 9, { h: 30, arms: [1.5, 1.7], elbows: [0.2, 0.1] }) : { h: 30, lean: -0.1, arms: [mix(1.5, 2.6, ramp(u, 0.55, 0.68)), 2.2], legs: [0.35, -0.35] };
    };
    const hx = mix(10, 28, human && !done ? ramp(u, 0, 0.5) : human ? 0 : 1 - ramp(u, 0, 0.6));
    const rx = mix(150, 132, !human && !done ? ramp(u, 0, 0.5) : human ? 1 - ramp(u, 0, 0.6) : 0);
    const m = p.man(done ? 24 : hx, G, working(human));
    const r = p.man(done ? 136 : rx, G, { ...working(!human), d: -1, robot: true });
    if (!done) {
      const who = human ? m : r;
      const held: Pt = [(who.hands[0][0] + who.hands[1][0]) / 2 - BW / 2 + (human ? 2 : -2), min(who.hands[0][1], who.hands[1][1]) - BH + 1];
      const t = clamp((u - 0.6) / 0.38);
      const [x, y] = t > 0 ? toss(held, spot(placed), 16, t) : held;
      block(x, y, placed);
    } else {
      flag(p, 80, G - 64, 17, i);
      p.burst(80, G - 74, 24, 31, 14, { c: p.red, w: 1.2 });
    }
  },
};

const DOTS = Array.from({ length: 26 }, (_, k) => {
  const a = k * 2.39996 * 1.7, r = 5.4 * Math.sqrt(k + 0.6);
  const side = k % 2 ? 1 : -1;
  return { x: 80 + side * 38 + cos(a) * r, y: 49 + side * 15 + sin(a) * r * 0.9, side };
});
const svm: Doodle = {
  n: fixed(200),
  draw(p, i) {
    p.path([[6, 4], [6, 94], [154, 94]], { w: 1.2 });
    DOTS.forEach((d, k) => {
      const t = ramp(i, k * 1.7 - 20, k * 1.7 - 12);
      if (t <= 0) return;
      if (d.side > 0) p.circle(d.x, d.y, 3 * t, { w: 1.3 });
      else { p.line(d.x - 2.6, d.y - 2.6, d.x + 2.6, d.y + 2.6, { w: 1.5 }); p.line(d.x + 2.6, d.y - 2.6, d.x - 2.6, d.y + 2.6, { w: 1.5 }); }
    });
    if (i < 46) return;
    // 線轉來轉去，找到兩邊空得最開的角度
    const settle = ramp(i, 60, 140);
    const a = mix(-0.15, -1.0, settle) + sin(i * 0.22) * 0.5 * (1 - settle);
    const cx = 80 + sin(i * 0.13) * 12 * (1 - settle), gap = 11 * ramp(i, 136, 158);
    const L = 74;
    const at = (o: number): [number, number, number, number] => {
      const nx = -sin(a) * o, ny = cos(a) * o;
      return [cx - cos(a) * L + nx, 50 - sin(a) * L + ny, cx + cos(a) * L + nx, 50 + sin(a) * L + ny];
    };
    p.g.save();
    p.g.beginPath();
    p.g.rect(8, 3, 148, 89);
    p.g.clip();
    p.line(...at(0), { c: p.red, w: 2 });
    if (gap > 1) for (const s of [-1, 1]) {
      const [x1, y1, x2, y2] = at(gap * s);
      for (let k = 0; k < 14; k += 2) p.line(mix(x1, x2, k / 14), mix(y1, y2, k / 14), mix(x1, x2, (k + 1) / 14), mix(y1, y2, (k + 1) / 14), { w: 1 });
    }
    p.g.restore();
  },
};

const typist: Doodle = {
  n: fixed(260),
  draw(p, i) {
    const G = 92;
    p.line(2, G, 158, G, { w: 1.1 });
    p.path([[70, 62], [146, 62]], { w: 1.7 });
    p.line(76, 62, 76, G, { w: 1.4 });
    p.line(140, 62, 140, G, { w: 1.4 });
    const era = i < 90 ? 0 : i < 176 ? 1 : 2;
    const poof = between(i, 88, 96) || between(i, 174, 182);
    // 三個年代：映像管、筆電、換機器人打
    if (era === 0) {
      p.path([[92, 58], [90, 26], [122, 24], [124, 58]], { close: true, w: 1.5, fill: true });
      p.path([[122, 26], [138, 32], [138, 54], [124, 57]], { w: 1.4 });
      p.rect(95, 31, 22, 19, { w: 1.1 });
      for (let k = 0; k < 4; k++) p.line(97, 35 + k * 4, 97 + ((i * 2 + k * 9) % 17), 35 + k * 4, { w: 0.9 });
      // 又是指標錯
      if (i % 40 > 30) p.burst(106, 40, 4, 12, 8, { c: p.red, w: 1.6 });
    } else {
      p.path([[96, 61], [122, 61]], { w: 2.2 });
      p.path([[122, 61], [130, 34]], { w: 1.8 });
      for (let k = 0; k < 3; k++) p.line(121 + k * 2.4, 54 - k * 6, 116 + k * 2.4 - ((i + k * 5) % 7), 53 - k * 6, { w: 0.9 });
    }
    if (poof) p.burst(110, 44, 8, 26, 12, { c: p.red, w: 1.4 });
    const tap = (d: number) => sin(i * 1.3 + d) * 0.13;
    const chair = (x: number) => { p.path([[x - 12, 74], [x + 10, 74]], { w: 1.5 }); p.line(x - 12, 74, x - 16, 48, { w: 1.5 }); p.line(x - 1, 74, x - 1, G, { w: 1.3 }); p.line(x - 9, G, x + 7, G, { w: 1.6 }); };
    if (era < 2) {
      chair(58);
      const m = p.man(58, G, { h: 46, lean: era ? 0.3 : 0.1, legs: [1.35, 1.2], knees: [1.3, 1.1], arms: [1.15 + tap(0), 1.05 + tap(2)], elbows: [0.45, 0.5], up: 0 });
      if (era === 0) p.path([[m.head[0] - 5, m.head[1] - 2], [m.head[0] - 3, m.head[1] - 7], [m.head[0] + 3, m.head[1] - 7], [m.head[0] + 5, m.head[1] - 3]], { w: 1.9 });
      else for (const k of [-3, 0, 3]) p.line(m.head[0] + k + 1, m.head[1] + 4, m.head[0] + k + 2, m.head[1] + 9, { w: 1 });
    } else {
      chair(66);
      p.man(68, G, { h: 44, robot: true, lean: 0.1, legs: [1.35, 1.2], knees: [1.3, 1.1], arms: [1.15 + tap(0) * 2, 1.05 + tap(2) * 2], elbows: [0.45, 0.5] });
      // 老工程師退到旁邊泡茶，鬍子更長了
      const m = p.man(24, G, { h: 44, legs: [0.12, -0.1], arms: [1.2 + sin(i * 0.12) * 0.25, 0.5], elbows: [1.3, 1.1] });
      for (const k of [-3, 0, 3]) p.line(m.head[0] + k + 1, m.head[1] + 4, m.head[0] + k * 0.7 + 1, m.head[1] + 14, { w: 1 });
      const [cx, cy] = m.hands[0];
      p.path([[cx - 1, cy - 3], [cx, cy + 3], [cx + 6, cy + 3], [cx + 7, cy - 3]], { close: true, w: 1.3, fill: p.red, c: p.red });
      p.curve([[cx + 3, cy - 6], [cx + 1, cy - 9], [cx + 5, cy - 12], [cx + 3, cy - 16]], { w: 0.8 });
    }
  },
};

const couch: Doodle = {
  n: fixed(220),
  draw(p, i) {
    p.path([[2, 78], [92, 78], [100, 88]], { w: 1.4 });
    for (let k = 0; k < 3; k++) {
      const y = 86 + k * 5;
      p.curve(Array.from({ length: 9 }, (_, q): Pt => [100 + k * 3 + q * 7, y + sin(q * 1.6 + i * 0.16 + k) * 1.2]), { w: 0.9 });
    }
    // 你躺著，機器人替你釣魚
    p.path([[4, 78], [6, 60], [14, 60], [14, 68], [44, 68], [46, 62], [52, 62], [52, 78]], { w: 1.5, fill: true });
    // 肚子跟著呼吸起伏，一條腿翹著，一隻手垂到地上
    const breath = sin(i * 0.09) * 0.8;
    p.circle(19, 62, 4.6, { w: 1.5, fill: true });
    p.curve([[24, 65], [31, 61.5 - breath], [38, 66.5]], { w: 1.5 });
    p.path([[38, 66.5], [45, 57], [51, 65], [53.5, 64]], { w: 1.5 });
    p.path([[38, 66.5], [47, 66.5], [57, 64], [58, 61.5]], { w: 1.5 });
    p.path([[26, 65], [30, 71], [29, 77]], { w: 1.5 });
    for (let k = 0; k < 3; k++) {
      const t = ((i * 0.018 + k / 3) % 1);
      const s = 2 + t * 3.4, x = 22 + t * 13 + sin(t * 7) * 2, y = 50 - t * 36;
      p.path([[x - s, y - s], [x + s, y - s], [x - s, y + s], [x + s, y + s]], { w: 1.2 });
    }
    const pull = ramp(i, 104, 118) * (1 - ramp(i, 168, 184));
    const m = p.man(82, 78, { h: 40, robot: true, lean: -pull * 0.35, legs: [0.25, -0.2], arms: [mix(1.25, 2.1, pull), mix(1.1, 1.9, pull)], elbows: [0.2, 0.2] });
    const [hx, hy] = m.hands[0];
    const tip: Pt = [hx + mix(34, 22, pull), hy + mix(-20, -34, pull)];
    p.curve([[hx - 3, hy + 4], [mix(hx, tip[0], 0.6), mix(hy, tip[1], 0.7)], tip], { w: 1.5 });
    const bob = sin(i * 0.2) * 1.2 + (between(i, 84, 104) ? sin(i * 1.7) * 3 : 0);
    const fish: Pt = [mix(134, 126, pull), mix(86 + bob, 50, pull)];
    p.line(...tip, ...fish, { w: 0.7 });
    if (pull > 0.05) {
      const w = sin(i * 1.1) * 2.4;
      const [fx, fy] = fish;
      p.path([[fx, fy], [fx - 5, fy + 6], [fx - 3, fy + 14], [fx - 5 + w, fy + 21], [fx + 5 + w, fy + 21], [fx + 3, fy + 14], [fx + 5, fy + 6]], { close: true, w: 1.3, fill: p.red, c: p.red });
      p.dot(fx - 1, fy + 5, 1, p.paper);
    } else p.circle(fish[0], fish[1], 2.6, { fill: p.red, c: p.red, w: 0.8 });
  },
};

const moon: Doodle = {
  n: fixed(210),
  draw(p, i) {
    p.arc(142, 16, 13, 0.6, TAU + 0.5, { w: 1.4 });
    p.circle(138, 13, 2.4, { w: 0.9 });
    p.circle(146, 20, 1.7, { w: 0.9 });
    for (const [x, y] of [[22, 14], [54, 26], [88, 10], [108, 38], [30, 48]] as const) p.burst(x, y, 0.4, 2.2, 4, { w: 0.8 });
    p.line(2, 94, 158, 94, { w: 1.2 });
    // 「明天就能讓你躺著登月」的火箭（有兩隻鉗子）：飛一半，沒油，掉回來
    const up = i < 40 ? 0 : i < 108 ? ramp(i, 40, 112) * 58 : 58 * (1 - clamp((i - 116) / 34) ** 2);
    const crashed = i > 150;
    const shake = between(i, 24, 40) ? sin(i * 2.7) * 1.4 : 0;
    const spin = i > 112 ? ramp(i, 112, 150) * 2.9 : 0;
    const x = 62 + ramp(i, 40, 112) * 22 + shake;
    if (crashed) {
      const t = min(1, (i - 150) / 10);
      p.path([[70, 94], [74, 78], [84, 72], [98, 80], [102, 94]], { w: 1.4, fill: true });
      for (const q of [-1, 1]) p.path([[86 + q * 13, 82], [86 + q * 21, 74], [86 + q * 19, 66], [86 + q * 24, 70]], { w: 2, c: p.red });
      if (i < 164) p.burst(86, 84, 8 + t * 10, 18 + t * 16, 12, { c: p.red, w: 1.6 });
      for (let k = 0; k < 3; k++) { const s = ((i - 150) * 0.02 + k / 3) % 1; p.circle(86 + sin(s * 6 + k) * 5, 66 - s * 44, 3 + s * 5, { w: 1 - s * 0.6 }); }
      p.man(30, 94, { h: 26, arms: [2.4, -0.3], elbows: [1.7, 0.2], lean: -0.05 });
      return;
    }
    p.g.save();
    p.g.translate(x, 74 - up);
    p.g.rotate(spin);
    p.path([[-8, 14], [-15, 21], [-14, 8]], { w: 1.4 });
    p.path([[8, 14], [15, 21], [14, 8]], { w: 1.4 });
    p.curve([[-8, 15], [-10, -2], [-6, -14], [0, -22], [6, -14], [10, -2], [8, 15]], { w: 1.6, fill: true });
    p.line(-8, 15, 8, 15, { w: 1.5 });
    p.circle(0, -5, 4.2, { w: 1.4 });
    for (const q of [-1, 1]) p.path([[q * 10, 0], [q * 18, -6], [q * 16, -15], [q * 20, -11], [q * 23, -16], [q * 21, -5]], { w: 1.8, c: p.red });
    if (between(i, 24, 104)) for (let k = -1; k <= 1; k++) p.path([[k * 5 - 2, 17], [k * 5 + (i % 3) - 1, 27 + ((i * 5 + k * 3) % 8)], [k * 5 + 2, 17]], { c: p.red, w: 1.5 });
    else if (i > 104) p.circle(0, 21 + (i % 6), 2 + (i % 6) * 0.5, { w: 0.9 });
    p.g.restore();
    p.man(30, 94, { h: 26, arms: [2.6 + sin(i * 0.5) * 0.2, i < 104 ? -2.6 : 2.2], elbows: [0.2, i < 104 ? 0.2 : 1.4], up: i < 104 ? abs(sin(i * 0.4)) * 2 : 0 });
  },
};

const HEADS: Pt[] = Array.from({ length: 17 }, (_, k): Pt => [k < 6 ? 20 + k * 24 : k < 11 ? 32 + (k - 6) * 24 : 20 + (k - 11) * 24, 26 + (k < 6 ? 0 : k < 11 ? 26 : 52)]);
const masks: Doodle = {
  n: fixed(200),
  draw(p, i) {
    // 只有一個人戴面具，全場都在看他；等大家都戴上，就找不到他了
    const me = 8;
    HEADS.forEach(([x, y], k) => {
      const at = k === me ? 24 : 96 + ((k * 7) % 17) * 5;
      const t = ramp(i, at, at + 8);
      const [mx, my] = HEADS[me]!;
      p.circle(x, y, 9.5, { w: 1.4, fill: true });
      if (t > 0) {
        const top = mix(-26, -6, t);
        p.path([[x - 9, y + top], [x + 9, y + top], [x + 8, y + top + 9], [x, y + top + 12], [x - 8, y + top + 9]], { close: true, w: 1.3, fill: k === me && i < 180 ? p.red : p.ink, c: k === me && i < 180 ? p.red : p.ink });
        if (t >= 1) for (const s of [-1, 1]) p.oval(x + s * 4, y - 1.4, 2, 1.2, { fill: p.paper, w: 0, j: 0.2 });
      } else {
        const stare = k !== me && i > 34 ? 1 : 0;
        const a = Math.atan2(my - y, mx - x);
        for (const s of [-1, 1]) p.dot(x + s * 3.4 + cos(a) * 2 * stare, y - 1.4 + sin(a) * 2 * stare, 1.15);
        p.line(x - 2, y + 4.4, x + 2, y + 4.4, { w: 1.1 });
      }
      if (k === me && between(i, 36, 96)) for (const s of [0, 1, 2]) { const q = ((i * 0.05 + s / 3) % 1); p.line(x + 12 + s, y - 8 + q * 14, x + 12 + s, y - 5 + q * 14, { w: 1.2 }); }
    });
  },
};

/* ------------------------------------------------ 寫網頁 */

const moving: Doodle = {
  n: fixed(230),
  draw(p, i) {
    const G = 88;
    p.line(2, G, 158, G, { w: 1.1 });
    // 舊家
    p.path([[8, G], [9, 62], [6, 62], [22, 46], [39, 60], [35, 61], [36, G]], { w: 1.5 });
    p.path([[18, G], [18, 74], [27, 74], [27, G]], { w: 1.2 });
    p.path([[12, 66], [17, 71], [14, 76]], { w: 0.8 });
    const trip = i < 150 ? floor(i / 50) : 3;
    const t = i < 150 ? (i % 50) / 50 : 1;
    const loaded = min(3, trip + (t > 0.62 ? 1 : 0));
    const lift = i > 172 ? ramp(i, 172, 226) * 110 : 0;
    const shake = between(i, 160, 174) ? sin(i * 2.6) * 1.2 : 0;
    // 火箭：新家
    p.g.save();
    p.g.translate(134 + shake, G - lift);
    p.path([[-11, 0], [-17, 8 - 8], [-11, -16]], { w: 1.4 });
    p.path([[11, 0], [17, 0], [11, -16]], { w: 1.4 });
    p.path([[-11, 0], [-11, -44], [0, -64], [11, -44], [11, 0]], { close: true, w: 1.6, fill: true });
    p.circle(0, -44, 4.6, { w: 1.3 });
    for (let k = 0; k < loaded; k++) p.rect(-7, -9 - k * 10, 14, 8.5, { w: 1.2, c: p.red });
    if (i > 158) for (let k = -1; k <= 1; k++) p.path([[k * 6 - 3, 2], [k * 6 + (i % 3) - 1, 14 + ((i * 7 + k * 5) % 12)], [k * 6 + 3, 2]], { c: p.red, w: 1.7 });
    p.g.restore();
    if (i < 150) {
      const go = t < 0.62;
      const x = go ? mix(38, 108, t / 0.62) : mix(108, 38, (t - 0.62) / 0.38);
      const m = p.man(x, G, walk(i / 8, { d: go ? 1 : -1, h: 32, ...(go ? { arms: [1.5, 1.7], elbows: [0.1, 0], lean: 0.18 } : {}) }));
      if (go) p.rect(m.hands[0][0] - 3, m.hands[0][1] - 9, 14, 10, { w: 1.4, fill: true, c: p.red });
    } else if (i > 158) for (let k = 0; k < 5; k++) p.circle(134 + (k - 2) * 11, G - 2 - (k % 2) * 3, 4 + ((i + k * 3) % 5), { w: 1 });
  },
};

const viewport: Doodle = {
  n: fixed(200),
  draw(p, i) {
    // 視窗怎麼拉，裡面那塊永遠是一半寬、一半高
    const a = (i / 200) * TAU;
    const w = 98 + sin(a * 2) * 44, h = 66 + sin(a * 3 + 0.8) * 24;
    const x = 80 - w / 2, y = 50 - h / 2;
    p.rect(x, y, w, h, { w: 1.6 });
    p.line(x, y + 7, x + w, y + 7, { w: 1 });
    for (const k of [0, 1, 2]) p.circle(x + 4 + k * 4, y + 3.6, 1.2, { w: 0.8 });
    const ih = h - 7, bw = w / 2, bh = ih / 2, bx = 80 - bw / 2, by = y + 7 + ih / 4;
    p.rect(bx, by, bw, bh, { w: 1.4, c: p.red });
    p.hatch(bx, by, bw, bh, 4.5, { c: p.red });
    const tick = (x1: number, y1: number, x2: number, y2: number) => {
      p.line(x1, y1, x2, y2, { w: 0.9 });
      const v = x1 === x2;
      for (const [q, r] of [[x1, y1], [x2, y2]] as const) p.line(q - (v ? 2.4 : 0), r - (v ? 0 : 2.4), q + (v ? 2.4 : 0), r + (v ? 0 : 2.4), { w: 0.9 });
    };
    tick(bx, by + bh + 5, bx + bw, by + bh + 5);
    tick(bx - 5, by, bx - 5, by + bh);
    // 抓著角落拉的手
    const cx = x + w, cy = y + h;
    p.path([[cx, cy], [cx + 3, cy + 11], [cx + 5.4, cy + 7.6], [cx + 9.6, cy + 9]], { close: true, w: 1.4, fill: p.ink });
  },
};

/* ------------------------------------------------ Claude 自己寫的那幾篇 */

const numeral = (p: Pen, d: number, x: number, y: number, s: number, c = p.ink, w = 1.7) =>
  p.curve(DIGITS[d]!.map(([a, b]): Pt => [x + a * s, y + b * s]), { w, c, j: 0.2 });

/** 俄羅斯方塊：右邊留一條縫，別的方塊都先疊，等到長條來才一次消四行 */
const patience: Doodle = {
  n: fixed(262),
  draw(p, i) {
    const S = 6.8, X = 16, FLOOR = 95, BEAT = 15;
    const top = (row: number) => FLOOR - (row + 1) * S;
    const cell = (c: number, y: number, red = false) => p.rect(X + c * S, y, S, S, { w: 1.1, j: 0.25, fill: red ? p.red : true, c: red ? p.red : p.ink });
    p.path([[X - 1.5, 6], [X - 1.5, FLOOR + 1], [X + S * 10 + 1.5, FLOOR + 1], [X + S * 10 + 1.5, 6]], { w: 1.4 });
    const bar = STACK.length * BEAT + 22;
    const landed = bar + 9, gone = landed + 12;
    const sunk = ramp(i, gone, gone + 8) * 4;
    STACK.forEach((cells, k) => {
      const t = i - k * BEAT;
      if (t < 0) return;
      const lift = max(0, floor((1 - t / 11) * 12));
      for (const [c, r] of cells) {
        if (r < 4 && i >= gone) continue;
        const y = top(r + lift) + (r >= 4 ? sunk * S : 0);
        if (y > 5) cell(c, y);
      }
    });
    if (between(i, bar, gone)) for (let r = 0; r < 4; r++) {
      const y = top(r + max(0, floor((1 - (i - bar) / 9) * 9)));
      if (y > 5) cell(9, y, true);
    }
    // 四行一起亮
    if (between(i, landed, gone)) for (let r = 0; r < 4; r++) p.line(X, top(r) + S / 2, X + S * 10, top(r) + S / 2, { c: p.red, w: 2.6 });
    if (between(i, gone, gone + 9)) p.burst(X + S * 5, top(1), 14 + (i - gone) * 2.4, 24 + (i - gone) * 3.2, 14, { c: p.red, w: 1.4 });
    // 機器人在旁邊等，腳一直點
    const joy = i >= landed;
    const tap = i % 16 < 8 ? 0.2 : 0.42;
    const worry = i > 9 * BEAT && !joy;
    const { head } = p.man(118, FLOOR, joy
      ? { d: -1, h: 38, robot: true, arms: [2.3, -2.3], up: abs(sin((i - landed) * 0.32)) * 8 }
      : { d: -1, h: 38, robot: true, legs: [tap, -0.12], arms: [0.9, 0.75], elbows: [1.7, 1.9], lean: worry ? 0.12 : 0 });
    if (worry && i % 12 < 7) for (const s of [0, 1]) p.line(head[0] + 9 + s * 4, head[1] - 2 + s * 3, head[0] + 10.5 + s * 4, head[1] + 2 + s * 3, { w: 1.1 });
    if (joy) return;
    // 心裡想的那一根
    p.circle(126, 43, 1.3, { w: 1 });
    p.circle(130, 37, 2.1, { w: 1 });
    p.oval(138, 19, 15, 15.5, { w: 1.2 });
    for (let k = 0; k < 4; k++) p.rect(135.6, 8.6 + k * 5.2, 5.2, 5.2, { w: 1.1, j: 0.2, c: p.red });
  },
};

/** 迷宮：一格一格挖到沒地方去，退回來再挖；挖完畫出最長的那條路 */
const maze: Doodle = {
  n: fixed(300),
  draw(p, i) {
    const { moves, dugAt, walls, longest } = digMaze();
    const S = 9.6, X = (W - MAZE_W * S) / 2, Y = (H - MAZE_H * S) / 2;
    const at = (k: number): Pt => [X + ((k % MAZE_W) + 0.5) * S, Y + (floor(k / MAZE_W) + 0.5) * S];
    const DIG = 210;
    const now = min(moves.length - 1, floor((i / DIG) * moves.length));
    p.rect(X, Y, MAZE_W * S, MAZE_H * S, { w: 1.5 });
    p.g.save();
    p.g.fillStyle = p.ink;
    p.g.globalAlpha = 0.2;
    dugAt.forEach((t, k) => t > now && p.g.fillRect(at(k)[0] - S / 2, at(k)[1] - S / 2, S, S));
    p.g.restore();
    // 兩邊都挖過了，中間還隔著的才是牆
    for (const [a, b] of walls) {
      if (dugAt[a]! > now || dugAt[b]! > now) continue;
      const [x, y] = at(b);
      if (b - a === 1) p.line(x - S / 2, y - S / 2, x - S / 2, y + S / 2, { w: 1.3, j: 0.2 });
      else p.line(x - S / 2, y - S / 2, x + S / 2, y - S / 2, { w: 1.3, j: 0.2 });
    }
    if (i < DIG) return p.dot(...at(moves[now]!), 2.7, p.red);
    const walked = 1 + ramp(i, DIG + 4, 286) * (longest.length - 1);
    const pts = longest.slice(0, floor(walked)).map(at);
    if (pts.length > 1) p.path(pts, { c: p.red, w: 2.3, j: 0.3 });
    p.dot(...at(longest[0]!), 2.7, p.red);
    p.dot(...pts.at(-1)!, 2.7, p.red);
  },
};

/** 一片筊。平面朝上是紙色，凸面朝上是紅的；turn 是翻到哪裡 */
function crescent(p: Pen, x: number, y: number, turn: number, spin: number) {
  const flat = cos(turn) > 0;
  const k = max(0.14, abs(cos(turn)));
  p.g.save();
  p.g.translate(x, y);
  p.g.rotate(spin);
  const pts = ([[-12, -4], [-10, 2.5], [-5, 6.5], [0, 7.6], [5, 6.5], [10, 2.5], [12, -4], [6, -1], [0, 0.4], [-6, -1]] as Pt[]).map(([a, b]): Pt => [a, b * k]);
  p.path(pts, { close: true, w: 1.6, j: 0.3, c: p.red, fill: flat ? true : p.red });
  if (!flat && k > 0.5) p.curve([[-7, 2.6 * k], [0, 4.6 * k], [7, 2.6 * k]], { w: 0.9, c: p.paper, j: 0.2 });
  p.g.restore();
}
/** 擲三次：前兩次都是笑筊，第三次才是聖筊。[左邊那片平面朝上嗎, 右邊那片] */
const TOSSES = [[true, true], [true, true], [true, false]] as const;
const blocks: Doodle = {
  n: fixed(258),
  draw(p, i) {
    const EACH = 86, k = min(2, floor(i / EACH)), f = i - k * EACH;
    const sides = TOSSES[k]!;
    const holy = sides[0] !== sides[1];
    const shown = f > 48;
    p.line(2, 92, 158, 92, { w: 1.1 });
    // 神明：看到笑筊就忍不住
    const laugh = shown && !holy;
    const shake = laugh ? sin(f * 1.5) * 1.3 : 0;
    const gx = 128, gy = 30 + shake;
    p.path([[gx - 20, gy + 26], [gx - 22, gy - 4], [gx - 14, gy - 21], [gx, gy - 25], [gx + 14, gy - 21], [gx + 22, gy - 4], [gx + 20, gy + 26]], { close: true, w: 1.6, fill: true });
    for (const d of [-1, 1]) {
      p.line(gx + d * 14, gy - 11 - (laugh ? 2 : 0), gx + d * 4, gy - 10, { w: 2.4 });
      if (laugh) p.path([[gx + d * 13, gy - 1], [gx + d * 8.5, gy - 5], [gx + d * 4, gy - 1]], { w: 1.5 });
      else {
        p.oval(gx + d * 8.5, gy - 3, 4.4, 2.8, { w: 1.2 });
        p.dot(gx + d * 8.5 - (shown ? 1.6 : 2.4), gy - 2.4, 1.4);
      }
    }
    if (laugh) p.path([[gx - 10, gy + 7], [gx + 10, gy + 7], [gx + 5, gy + 17], [gx - 5, gy + 17]], { close: true, w: 1.5, fill: p.ink });
    else p.arc(gx, gy + (shown ? 4 : 1), 9, shown ? 0.5 : 0.9, shown ? PI - 0.5 : PI - 0.9, { w: 1.6 });
    if (laugh) for (const s of [0, 1, 2]) {
      const u = ((f - 48) * 0.035 + s / 3) % 1;
      p.line(gx - 26 - u * 9, gy - 8 + s * 8, gx - 30 - u * 9, gy - 9 + s * 8, { w: 1.2 * (1 - u) + 0.3 });
    }
    // 丟的人
    const wind = ramp(f, 0, 9), out = ramp(f, 9, 15);
    const man: Pose = shown
      ? holy ? { h: 34, arms: [2.25, -2.25], up: abs(sin(f * 0.34)) * 7 } : { h: 34, lean: 0.16, arms: [0.12, 0.05], elbows: [0.1, 0.1] }
      : { h: 34, legs: [0.2, -0.2], arms: [mix(mix(0.9, 0.3, wind), 2, out), mix(mix(0.8, 0.2, wind), 1.8, out)], elbows: [0.5, 0.5] };
    const { hands } = p.man(20, 92, man);
    for (const q of [0, 1] as const) {
      const flat = sides[q];
      const rest: Pt = [q ? 92 : 62, 84 + q * 2];
      const from: Pt = [28 + q * 3, 62];
      const end = flat ? 0 : PI;
      if (f < 12) { crescent(p, hands[0][0] + 4 + q * 5, hands[0][1] - 4 - q * 9, end + 0.9, 0.3); continue; }
      // 落地之後再彈一下，凸面朝下的多搖兩下
      const air = clamp((f - 12) / 20), hop = clamp((f - 32) / 10);
      const land: Pt = [rest[0] - 9, rest[1]];
      const [x, y] = air < 1 ? toss(from, land, 44 + q * 10, air) : toss(land, rest, 9, hop);
      const left = (1 - air) * (q ? 5 : 6) * PI + (1 - hop) * TAU * 0.5;
      const rock = flat && f > 42 ? sin((f - 42) * 0.8) * 0.3 * max(0, 1 - (f - 42) / 22) : 0;
      crescent(p, x, y, end + left, (1 - air) * (q ? -2.2 : 2.6) + rock + (q ? 0.16 : -0.12));
    }
    if (shown && holy && f < 66) p.burst(77, 85, 26, 33, 12, { c: p.red, w: 1.3 });
  },
};

/** 身分證字號：中間兩碼對調，警報馬上響；最後兩碼對調，守門的連眼睛都沒睜開 */
const swapped: Doodle = {
  n: fixed(250),
  draw(p, i) {
    const G = 90;
    p.line(2, G, 158, G, { w: 1.1 });
    const PITCH = 12.4, X = 7;
    const caught = between(i, 44, 100);
    const slipped = i > 178;
    /** 兩碼互換：0 是原位，1 是換好了 */
    const early = ramp(i, 22, 44) - ramp(i, 88, 108), late = ramp(i, 146, 174);
    p.path([[X, G - 3], [X + 4.6, G - 17], [X + 9.2, G - 3]], { w: 1.8, j: 0.25 });
    p.line(X + 2, G - 8, X + 7.2, G - 8, { w: 1.6, j: 0.2 });
    for (let d = 1; d <= 9; d++) {
      const [t, a] = d === 3 || d === 4 ? [early, 3] : d === 8 || d === 9 ? [late, 8] : [0, 0];
      const dir = d === a ? 1 : -1;
      const x = X + (d + (a ? dir * t : 0)) * PITCH;
      const hop = sin(clamp(t) * PI) * (dir > 0 ? 32 : 12);
      const culprit = (caught && a === 3) || (slipped && a === 8);
      const giggle = slipped && a === 8 ? abs(sin(i * 0.5 + d)) * 2.4 : 0;
      numeral(p, d, x, G - 17 - hop - giggle, 0.98, culprit ? p.red : p.ink, 1.8);
    }
    // 警報燈
    const lit = caught && i % 14 < 9;
    p.path([[132, 26], [132, 17], [136, 12], [142, 12], [146, 17], [146, 26]], { close: true, w: 1.5, fill: caught ? p.red : true, c: caught ? p.red : p.ink });
    p.rect(129, 26, 20, 4.5, { w: 1.4, fill: true });
    p.line(139, 30.5, 139, G, { w: 1.2 });
    if (lit) p.burst(139, 20, 12, 21, 11, { c: p.red, w: 1.7 });
    // 守門的：平常打瞌睡，燈亮才跳起來
    const { head } = p.man(151, G, caught
      ? { d: -1, h: 34, arms: [1.7, 2.4], elbows: [0.1, 0.1], up: max(0, sin((i - 44) * 0.3)) * 4 * (i < 66 ? 1 : 0) }
      : { d: -1, h: 34, lean: 0.12 + sin(i * 0.08) * 0.05, arms: [0.2, 0.1], elbows: [0.3, 0.2] });
    p.path([[head[0] - 6, head[1] - 2.4], [head[0] + 4, head[1] - 2.4], [head[0] + 3.4, head[1] - 6.4], [head[0] - 3.4, head[1] - 6.4]], { close: true, w: 1.2, fill: p.ink });
    if (!caught) for (const s of [0, 1]) {
      const u = ((i * 0.014 + s / 2) % 1), z = 1.4 + u * 1.8, x = head[0] + 3 + sin(u * 5) * 1.6, y = head[1] - 11 - u * 15;
      p.path([[x - z, y - z], [x + z, y - z], [x - z, y + z], [x + z, y + z]], { w: 1.1 });
    }
    if (slipped) p.path([[96, 56], [101, 62], [112, 47]], { c: p.red, w: 2.6 });
  },
};

/** 名單上長得一樣的，只留最前面那一個 */
const doubles: Doodle = {
  n: fixed(236),
  draw(p, i) {
    const X = [18, 42, 66, 90];
    const brother = (x: number, y: number, o: Pose = {}) => {
      const { head } = p.man(x, y, { h: 34, ...o });
      p.path([[head[0] - 4.4, head[1] - 1.4], [head[0] - 2, head[1] - 4.8], [head[0] + 3, head[1] - 4.6], [head[0] + 4.4, head[1] - 1.8]], { w: 2 });
    };
    const sister = (x: number, y: number, o: Pose = {}) => {
      const { head, hip } = p.man(x, y, { h: 32, ...o });
      p.path([[hip[0], hip[1] - 7], [hip[0] + 6, hip[1] + 8], [hip[0] - 6, hip[1] + 8]], { close: true, w: 1.3, fill: true });
      for (const d of [-1, 1]) p.line(head[0] + d * 3.4, head[1] - 1, head[0] + d * 5, head[1] + 5, { w: 1.4 });
    };
    const rows = [{ y: 47, who: brother, n: 4 }, { y: 95, who: sister, n: 3 }];
    let turn = 0;
    // 剩下的那一個轉頭找人
    const after = i > 162;
    const look = after ? (floor((i - 162) / 18) % 2 ? -1 : 1) : 1;
    for (const { y, who, n } of rows) {
      p.line(6, y, 154, y, { w: 0.9 });
      for (let k = 0; k < n; k++) {
        const x = X[k]!;
        if (!k) { who(x, y, after ? { d: look as 1 | -1, lean: 0.06, arms: [0.5, -0.2] } : {}); continue; }
        const at = 52 + turn++ * 20;
        if (i < at + 12) who(x, y);
        const cut = ramp(i, at, at + 7), fade = 1 - ramp(i, at + 12, at + 22) * 0.55;
        if (cut > 0) p.line(x - 9 * fade, y - 4 - 6 * (1 - fade), x + mix(-9, 9, cut) * fade, y - 4 - mix(0, 28, cut) * fade, { c: p.red, w: 2.2 });
      }
    }
    // 旁邊那幾個只有自己一個樣子，沒事
    const tall = p.man(116, 47, { h: 39, arms: [0.3, -0.25] }).head;
    p.path([[tall[0] - 7, tall[1] - 3.6], [tall[0] + 7, tall[1] - 3.6]], { w: 1.6 });
    p.path([[tall[0] - 4, tall[1] - 3.6], [tall[0] - 4, tall[1] - 10], [tall[0] + 4, tall[1] - 10], [tall[0] + 4, tall[1] - 3.6]], { w: 1.3, fill: p.ink });
    p.man(142, 47, { d: -1, h: 24, arms: [0.4, -0.4] });
    const old = p.man(112, 95, { h: 31, lean: 0.24, arms: [0.8, 0.3], elbows: [0.2, 0.2] });
    p.line(old.hands[0][0], old.hands[0][1], old.hands[0][0] + 3, 95, { w: 1.5 });
    const band = p.man(140, 95, { d: -1, h: 36, arms: [1.1, -0.3], elbows: [0.8, 0.2] }).head;
    p.circle(band[0], band[1] - 6.6, 2.6, { w: 1.3 });
  },
};

/** 像中文字的一團筆畫，k 一樣就長得一樣 */
function glyph(p: Pen, k: number, x: number, y: number) {
  const bits = ((k + 3) * 2654435761) >>> 0;
  const on = (q: number) => (bits >>> (q + 4)) & 1;
  const s = { w: 0.95, j: 0.15 };
  p.line(x - 2.9, y - (on(0) ? 3 : 1.4), x + 2.9, y - (on(0) ? 3 : 1.4), s);
  if (on(1)) p.line(x, y - 3.8, x, y + (on(2) ? 3.4 : 0.4), s);
  else p.path([[x - 2.2, y - 1], [x + 2.2, y - 1], [x + 2.2, y + 1.8], [x - 2.2, y + 1.8]], { ...s, close: true });
  if (on(3)) p.line(x - 0.2, y, x - 3, y + 3.4, s);
  if (on(4) || !on(3)) p.line(x + 0.2, y, x + 3, y + 3.4, s);
  if (on(5)) p.line(x - 2.4, y + 3.3, x + 2.4, y + 3.3, s);
}
/** 迷你 GPT 寫詩：看一眼書，寫一行；寫完一對，每個字書上都有 */
const copyist: Doodle = {
  n: fixed(256),
  draw(p, i) {
    const G = 95, LINE = 42;
    p.line(2, G, 158, G, { w: 1.1 });
    /** 直行，由右往左 */
    const spot = (right: number, k: number): Pt => [right - floor(k / 5) * 11, 20 + (k % 5) * 10.4];
    // 攤開的書立在左邊，稿紙貼在右邊
    p.path([[4, 11], [51, 9], [51, 71], [4, 73]], { close: true, w: 1.5, fill: true });
    p.line(28, 73, 28, G, { w: 1.2 });
    p.path([[20, G], [28, 82], [36, G]], { w: 1.2 });
    p.rect(108, 9, 47, 63, { w: 1.5, fill: true });
    p.line(131, 72, 131, G, { w: 1.2 });
    p.path([[123, G], [131, 82], [139, G]], { w: 1.2 });
    const line = floor(i / LINE), t = i % LINE;
    const writing = i < LINE * 4 && t >= 14;
    const count = i >= LINE * 4 ? 20 : line * 5 + (writing ? min(5, floor((t - 14) / 5.4) + 1) : 0);
    for (let k = 0; k < 20; k++) glyph(p, k, ...spot(44, k));
    for (let k = 0; k < count; k++) glyph(p, k, ...spot(148, k));
    // 對答案：同樣的地方畫紅線
    for (let q = 0; q < 4; q++) {
      const u = ramp(i, 176 + q * 13, 188 + q * 13);
      if (u > 0) for (const right of [44, 148]) p.line(right - q * 11 + 5.3, 15.5, right - q * 11 + 5.3, 15.5 + 50.5 * u, { c: p.red, w: 1.9 });
    }
    const done = i >= LINE * 4;
    const tip = writing ? spot(148, count - 1) : undefined;
    // 寫一行就走回去看一眼。站在還沒寫的那一邊，不擋字
    const desk = (q: number) => 126 - q * 11;
    const back = ramp(t, 0, 5), go = ramp(t, 8, 14);
    const x = done ? mix(desk(3), 80, ramp(i, LINE * 4, LINE * 4 + 8)) : go ? mix(70, desk(line), go) : line ? mix(desk(line - 1), 70, back) : 70;
    const reach = tip ? clamp((78 - tip[1]) / 58) : 0;
    const r = p.man(x, G, done
      ? { h: 42, robot: true, arms: i > 232 ? [0.2, -0.2] : [1, 0.8], elbows: i > 232 ? [0.1, 0.1] : [2, 2.2] }
      : writing
        ? { h: 42, robot: true, lean: 0.08, arms: [1.3 + reach * 1.2, -0.2], elbows: [0.2, 0.2] }
        : walk(i / 9, { d: t < 8 ? -1 : 1, h: 42, robot: true, ...(back === 1 && t < 9 ? { legs: [0.16, -0.16], knees: [0, 0], lean: 0.2 } : {}) }));
    // 筆，寫的時候尖端就在字上
    if (tip) {
      const [hx, hy] = r.hands[0];
      p.line(hx, hy, tip[0] - 2, tip[1] + 2, { w: 1.7 });
      p.dot(tip[0] - 2, tip[1] + 2, 1.7, p.red);
    }
  },
};

/** 時鐘上掛著什麼，它就唸什麼。[牌子上的字, 它唸不唸] */
const PLATES = [[14, true], [42, true], [62, false], [96, true]] as const;
const clock: Doodle = {
  n: fixed(260),
  draw(p, i) {
    const G = 94, EACH = 65, k = min(3, floor(i / EACH)), f = i - k * EACH;
    const [value, reads] = PLATES[k]!;
    const wrong = value > 24;
    p.line(2, G, 158, G, { w: 1.1 });
    const two = (v: number, x: number, y: number, s: number, c: string, w: number) => {
      numeral(p, floor(v / 10), x - 11.5 * s, y - 7 * s, s, c, w);
      numeral(p, v % 10, x + 1.5 * s, y - 7 * s, s, c, w);
    };
    // 牆上的鐘，指針的位置換成一塊可以翻的牌子
    const X = 47, Y = 36;
    p.circle(X, Y, 28, { w: 1.8 });
    for (let q = 0; q < 12; q++) p.line(X + cos((q * TAU) / 12) * 24, Y + sin((q * TAU) / 12) * 24, X + cos((q * TAU) / 12) * 26.4, Y + sin((q * TAU) / 12) * 26.4, { w: 1.1, j: 0.2 });
    const flip = k ? clamp(f / 14) : 1;
    const open = abs(cos(flip * PI));
    p.g.save();
    p.g.translate(X, Y);
    p.g.scale(1, max(0.05, open));
    p.rect(-19, -13, 38, 26, { w: 1.5, fill: true });
    two(flip < 0.5 ? PLATES[k - 1]![0] : value, 0, 0, 1.25, p.ink, 2.2);
    p.g.restore();
    // 換牌子的人
    const reach = k ? ramp(f, 0, 6) * (1 - ramp(f, 14, 24)) : 0;
    p.man(14, G, { h: 40, arms: [mix(0.25, 2.35, reach), -0.2], elbows: [0.1, 0.2] });
    // 機器人抬頭看，看完就講
    const puzzled = !reads && f > 20;
    const near = puzzled ? abs(sin((f - 20) * 0.14)) * 13 : 0;
    p.man(122 - near, G, { d: -1, h: 44, robot: true, lean: puzzled ? 0.22 : -0.05, arms: [puzzled ? 1 : 0.4, -0.2], elbows: [0.4, 0.2], legs: puzzled ? [0.3, -0.3] : [0.14, -0.14] });
    if (f < 24) return;
    const c = wrong && reads ? p.red : p.ink;
    if (reads) {
      p.path([[96, 5], [150, 5], [150, 36], [130, 36], [123, 43], [122, 36], [96, 36]], { close: true, w: 1.5, c });
      two(value, 123, 20.5, 1.35, c, 2.6);
    } else {
      // 不收這一個，走過去再看一次
      const x = 112 - near * 0.8;
      p.curve([[x, 16], [x + 2, 9], [x + 9, 9], [x + 10, 16], [x + 5, 21], [x + 5, 27]], { w: 2.4 });
      p.dot(x + 5, 32.5, 1.7);
    }
  },
};

/* ------------------------------------------------ 還沒配到塗鴉的新文章：一個邊走邊看書的人 */

const reader: Doodle = {
  n: fixed(160),
  draw(p, i) {
    p.line(2, 88, 158, 88, { w: 1.1 });
    for (let k = 0; k < 4; k++) { const x = ((k * 48 - i * 1.2) % 192 + 192) % 192 - 16; p.line(x, 92, x + 9, 92, { w: 0.9 }); }
    cloud(p, ((150 - i * 0.5) % 190 + 190) % 190 - 10, 24, 1);
    const m = p.man(76, 88, walk(i / 13, { h: 52, lean: 0.06, arms: [1.05, 1.0], elbows: [1.0, 1.05] }));
    const [x, y] = m.hands[0];
    const turn = (i % 40) / 40;
    // 攤開的書，每走幾步翻一頁
    p.path([[x + 1, y], [x - 9, y - 5], [x - 10, y - 17], [x, y - 12], [x + 11, y - 16], [x + 12, y - 4]], { close: true, w: 1.5, fill: p.red, c: p.red });
    p.line(x + 1, y, x, y - 12, { w: 1, c: p.paper });
    if (turn < 0.4) {
      const a = mix(-0.35, -2.7, turn / 0.4), k = [cos(a) * 10, sin(a) * 5] as const;
      p.path([[x + 1, y], [x + 1 + k[0], y + k[1]], [x + k[0], y + k[1] - 12], [x, y - 12]], { close: true, w: 1, fill: true });
    }
  },
};

/* ------------------------------------------------ 哪一篇配哪一張 */

const CAST: Record<string, [Doodle, number?]> = {
  'breakout-ai': [bricks],
  'snake-rl-evolution-zen': [serpent],
  'stairs-rl-success': [descend],
  'pachinko-state-machine': [pachinko],
  'traffic-flow-simulation': [ring],
  'phaser-tech-selection': [fighter],
  'phaser-physics-gotcha': [collide, 1],
  'tower-defense-dev-notes': [defence],
  'tactics-roguelike-dev-notes': [tactics],
  'warfront-dev-notes-1-design': [front],
  'warfront-dev-notes-2-feel': [front, 1],
  'oracle-face-rig': [stone],
  'notepad-contenteditable-clipboard': [note],
  'notepad-indexeddb-races': [note, 1],
  'todo-localstorage': [todo],
  'qrcode-tabs-paste': [qr],
  'image-lab-heic-tiff': [crop],
  'id-photo-cm-dpi': [photo],
  'mnist-browser-ml': [digits],
  'lora-meshtastic-intro': [relay],
  'meshtastic-broadcast-storm': [storm],
  'collaborating-with-ai-3-guiding': [build, 0],
  'collaborating-with-ai-5-trust': [build, 1],
  'collaborating-with-ai-7-casestudy': [build, 2],
  'nineteen-identical-notes': [build, 3],
  'ai-evolution-part1-awakening': [svm],
  'coding-evolution-from-pointers-to-prompts': [typist],
  'age-of-delegated-living': [couch],
  'clawdbot-hype-vs-reality': [moon],
  'paradox-of-capability': [masks],
  'astro-migration': [moving],
  'html-css-viewport-units': [viewport],
  'tetris-ai-learns-to-wait': [patience],
  'ten-ways-to-dig-a-maze': [maze],
  'fair-moon-blocks': [blocks],
  'taiwan-id-check-digit-holes': [swapped],
  'drop-duplicates-116-people': [doubles],
  'tiny-gpt-memorized-tang-poems': [copyist],
  'the-clock-says-42': [clock],
};

export function castOf(slug: string): { doodle: Doodle; variant: number } {
  const [doodle, variant = 0] = CAST[slug] ?? [reader];
  return { doodle, variant };
}
export const castList = Object.keys(CAST);
