/** 第 4 課的畫：記錄紙、水龍頭、玻璃缸、鴨子。只畫，不改狀態；全部是 px */
import { PENS, RULE, YELLOW, shade, write, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { CAP, DT, FLOW, type Exam, type Slip, type Tank } from './ftc';

export const WATER = '#a5d2e8';
const DEEP = '#2b7fa8';
/** 同一個藍，寫小字要深一點才有 4.5:1 */
const DEEP_TEXT = '#1f6a90';
/** 小鴨的嘴 */
const BEAK = '#ef8a2b';

/** 每樣東西擺在哪 */
export interface Rig {
  small: boolean;
  /** 記錄紙的左右 */
  left: number;
  right: number;
  /** 筆尖停在這裡，紙往左走 */
  pen: number;
  /** 水龍頭是 0 的高度；缸底的高度 */
  zero: number;
  floor: number;
  /** 一公升（和一公升／秒）幾 px。兩張圖用同一把尺，上面多高，下面就多陡 */
  unit: number;
  /** 一秒幾 px。跟缸的寬度一樣，紙上塗掉多少藍色，缸裡就多多少藍色 */
  second: number;
  /** 缸多寬、缸的中心 */
  glass: number;
  tank: number;
}

export function rigOf(w: number, h: number, covered: number): Rig {
  const small = w < 700;
  // 每張紙的上面都留一條寫字的地方，曲線和筆到不了
  const [top, gap, bottom] = small ? [34, 40, 90] : [58, 66, 92];
  const unit = (h - top - gap - bottom) / (2 * FLOW + CAP);
  const second = small ? 56 : Math.min(Math.max((w - covered) * 0.11, 76), 104);
  const tank = w - (small ? 14 : 62) - second / 2;
  const right = tank - second / 2 - (small ? 8 : 26);
  const left = covered;
  return {
    small, left, right, unit, second, tank, glass: second,
    pen: left + (right - left) * (small ? 0.62 : 0.66),
    zero: top + FLOW * unit,
    floor: h - bottom,
  };
}

export const yOf = {
  flow: (r: Rig, f: number) => r.zero - f * r.unit,
  level: (r: Rig, F: number) => r.floor - F * r.unit,
};

/** 批改過的考卷 */
export interface Graded {
  passed: boolean;
  /** 寫在紙上面的分數 */
  score: string;
  slip: Slip;
}

export interface FtcLook {
  tank: Tank;
  exam: Exam | null;
  /** 水波、泡泡用的時鐘 */
  clock: number;
  /** 考完：把差的地方塗紅、圈起來 */
  graded: Graded | null;
  /** 0～1：整題縮進紙裡，水龍頭和鴨子回到起點，等下一次 */
  mark: number;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** 批改的時候整題縮進來看：筆停在紙的右邊，一秒只剩幾 px */
function zoomed(r: Rig, { exam, mark }: FtcLook): Rig {
  if (!exam || !mark) return r;
  const pad = r.small ? 14 : 34;
  const second = (r.right - r.left - 2 * pad) / exam.seconds;
  return { ...r, second: mix(r.second, second, mark), pen: mix(r.pen, r.right - pad, mark) };
}

/** 把手開多大、鴨子多高。批改完就慢慢回到這一題的起點 */
export const poseOf = ({ tank, exam, mark }: FtcLook) => ({
  flow: exam ? mix(tank.flow, 0, mark) : tank.flow,
  level: exam ? mix(tank.level, exam.start, mark) : tank.level,
});

/* ------------------------------------------------ 整張 */

export function drawFtc(p: Plot, r: Rig, look: FtcLook): void {
  const { tank, exam, graded } = look;
  const paper = zoomed(r, look);
  bands(p, paper, tank.time);
  if (exam) target(p, paper, look);
  records(p, paper, look);
  // 考試的時候不給看坡度，除非他自己去點公式
  if (!exam || (!graded && (p.lit === 'f' || p.lit === 'slope'))) steep(p, r, tank);
  machine(p, r, look);
  labels(p, r, look);
}

/** 兩條紙各記什麼，寫在紙的上緣外面。批改之後，考的那一條改寫分數 */
function labels(p: Plot, r: Rig, { tank, exam, graded }: FtcLook): void {
  const f = Math.abs(tank.flow) < 0.005 ? 0 : tank.flow;
  const rows: [string, string, number, string][] = [
    ['水龍頭', f === 0 ? '關著' : `每秒${f > 0 ? '進' : '放'} ${Math.abs(f).toFixed(2)} 公升`, r.small ? 11.5 : yOf.flow(r, FLOW) - 38, PENS.ink.color],
    ['缸裡', `${tank.level.toFixed(2)} 公升`, r.small ? yOf.flow(r, -FLOW) + 22 : yOf.level(r, CAP) - 31, DEEP_TEXT],
  ];
  const size = r.small ? 16 : 22;
  const x = r.left + (r.small ? 8 : 26);
  const gap = r.small ? 6 : 14;
  // 很窄的手機，字寫長了會碰到筆
  const brief = r.small && r.pen < 185;
  rows.forEach(([name, value, y, color], i) => {
    const judged = graded && (exam?.driver === 'valve') === (i === 1);
    const text = graded ? (judged ? graded.score : '') : value;
    const named = !(brief && (i === 0 ? text : judged));
    const x1 = named ? x + name.length * size + gap : x;
    if (named) write(p.g, name, x, y, { size, color });
    if (text) write(p.g, text, x1, y, { size, color: judged ? PENS.red.textColor : color });
  });
}

/** 第 i 格在畫面的哪裡 */
const at = (r: Rig, tank: Tank, i: number) => r.pen - (tank.time - i * DT) * r.second;

/** 兩條記錄紙，邊邊有齒孔，跟著時間往左走 */
function bands(p: Plot, r: Rig, time: number): void {
  const { g } = p;
  const pad = r.small ? 11 : 20;
  // 縮起來看的時候，齒孔不要擠成一條線
  const every = r.second / (r.second > 45 ? 4 : 2);
  const hole = Math.min(r.small ? 1.8 : 3, every / 5);
  g.save();
  g.beginPath();
  g.rect(r.left, 0, r.right - r.left, p.h);
  g.clip();
  for (const [y0, y1] of [[yOf.flow(r, FLOW) - pad, yOf.flow(r, -FLOW) + pad], [yOf.level(r, CAP) - pad * 0.6, r.floor + pad]]) {
    g.fillStyle = '#fff';
    g.fillRect(r.left, y0, r.right - r.left, y1 - y0);
    g.strokeStyle = PENS.print.color;
    g.lineWidth = 1.3;
    g.beginPath();
    for (const y of [y0, y1]) {
      g.moveTo(r.left, y);
      g.lineTo(r.right, y);
    }
    g.stroke();
    // 齒孔
    g.fillStyle = RULE;
    g.beginPath();
    for (let x = r.pen - ((time * r.second) % every) - Math.ceil((r.pen - r.left) / every) * every; x < r.right; x += every) {
      for (const y of [y0 + pad * 0.32, y1 - pad * 0.32]) {
        g.moveTo(x + hole, y);
        g.arc(x, y, hole, 0, 7);
      }
    }
    g.fill();
    // 每秒一條
    g.strokeStyle = RULE;
    g.lineWidth = 1;
    g.beginPath();
    for (let s = Math.floor(time) - 12; s < time + 8; s++) {
      const x = r.pen - (time - s) * r.second;
      g.moveTo(x, y0 + pad * 0.62);
      g.lineTo(x, y1 - pad * 0.62);
    }
    g.stroke();
  }
  g.restore();
  g.strokeStyle = PENS.print.color;
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(r.right, yOf.flow(r, FLOW) - pad);
  g.lineTo(r.right, yOf.flow(r, -FLOW) + pad);
  g.moveTo(r.right, yOf.level(r, CAP) - pad * 0.6);
  g.lineTo(r.right, r.floor + pad);
  g.stroke();
  // 關水的那條線
  p.ink([[r.left, r.zero], [r.right, r.zero]], { pen: 'pencil', width: 1.6, seed: 11 });
  p.ink([[r.left, r.floor], [r.right, r.floor]], { pen: 'pencil', width: 1.6, seed: 12 });
}

/** 筆畫過的地方：上面塗掉的面積，下面的水位 */
function records(p: Plot, r: Rig, { tank, exam, graded, mark }: FtcLook): void {
  const { g } = p;
  const n = tank.f.length;
  const from = Math.max(0, Math.floor(n - (r.pen - r.left) / r.second / DT) - 2);
  g.save();
  g.beginPath();
  g.rect(r.left, 0, r.pen - r.left + 1, p.h);
  g.clip();
  // 面積：往上的是進來的水，往下的是流掉的
  const lit = p.lit === 'area';
  const top: Pt[] = [];
  for (let i = from; i < n; i++) top.push([at(r, tank, i), yOf.flow(r, tank.f[i])]);
  if (n) top.push([r.pen, yOf.flow(r, tank.flow)]);
  if (top.length > 1) {
    const area: Pt[] = [[top[0][0], r.zero], ...top, [r.pen, r.zero]];
    for (const up of [true, false]) {
      g.save();
      g.beginPath();
      g.rect(0, up ? 0 : r.zero, p.w, up ? r.zero : p.h);
      g.clip();
      if (up) {
        g.beginPath();
        area.forEach((q) => g.lineTo(...q));
        g.fillStyle = lit ? YELLOW : WATER;
        g.fill();
      } else shade(g, area, lit ? YELLOW : PENS.pencil.color, { alpha: lit ? 0.9 : 0.35, base: 0.06, gap: 7, width: 2.4, seed: 2 });
      g.restore();
    }
    p.hits.push({ part: 'area', points: area, area: true });
  }
  const line: Pt[] = [];
  for (let i = from; i <= n; i++) line.push([at(r, tank, i), yOf.level(r, tank.F[i])]);
  if (graded && exam) misses(p, r, tank, exam, from);
  if (top.length > 1) p.ink(top, { part: 'f', width: r.small ? 2.6 : 3.4, seed: 21, wobble: 0 });
  if (line.length > 1) p.ink(line, { part: 'F', color: DEEP, width: r.small ? 2.8 : 3.8, seed: 22, wobble: 0 });
  // 起跑線
  const x0 = at(r, tank, 0);
  if (x0 > r.left) {
    for (const y of [r.zero, yOf.level(r, tank.F[0])]) {
      g.fillStyle = PENS.pencil.color;
      g.beginPath();
      g.arc(x0, y, 3.4, 0, 7);
      g.fill();
    }
  }
  g.restore();
  if (graded && exam && !graded.passed && mark > 0.6) ring(p, r, tank, exam, graded.slip, (mark - 0.6) / 0.4);
}

/** 紅筆圈出錯在哪一段 */
function ring(p: Plot, r: Rig, tank: Tank, exam: Exam, { i }: Slip, k: number): void {
  const valve = exam.driver === 'valve';
  const [a, b] = valve ? [tank.F[i], exam.F[i]].map((v) => yOf.level(r, v)) : [tank.f[i], exam.f[i]].map((v) => yOf.flow(r, v));
  // 圈不要畫到紙外面，上面那一條寫著分數
  const [y0, y1] = valve ? [yOf.level(r, CAP), r.floor] : [yOf.flow(r, FLOW), yOf.flow(r, -FLOW)];
  const slack = r.small ? 13 : 22;
  const [low, high] = [Math.max(Math.min(a, b) - slack, y0), Math.min(Math.max(a, b) + slack, y1)];
  const c: Pt = [at(r, tank, i), (low + high) / 2];
  const [rx, ry] = [0.5 * r.second + (r.small ? 9 : 16), (high - low) / 2];
  const n = Math.max(Math.round(44 * k), 2);
  p.ink(Array.from({ length: n + 1 }, (_, j): Pt => {
    const t = -2 + (j / 40) * 2 * Math.PI;
    const spread = 1 + (j / 40) * 0.06;
    return [c[0] + Math.cos(t) * rx * spread, c[1] + Math.sin(t) * ry * spread];
  }), { pen: 'red', width: r.small ? 2.6 : 3.4, seed: 61 });
}

/** 考題：印在紙上的虛線，會從右邊慢慢走過來 */
function target(p: Plot, r: Rig, { tank, exam }: FtcLook): void {
  if (!exam) return;
  const { g } = p;
  const valve = exam.driver === 'valve';
  const list = valve ? exam.F : exam.f;
  const y = (v: number) => (valve ? yOf.level(r, v) : yOf.flow(r, v));
  const pts: Pt[] = [];
  for (let i = 0; i < list.length; i += 3) {
    const x = at(r, tank, i);
    if (x > r.left - 20 && x < r.right + 20) pts.push([x, y(list[i])]);
  }
  if (pts.length < 2) return;
  g.save();
  g.beginPath();
  g.rect(r.left, 0, r.right - r.left, p.h);
  g.clip();
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  g.strokeStyle = '#ffe7a3';
  g.lineWidth = (r.small ? 0.5 : 0.42) * r.unit;
  g.beginPath();
  pts.forEach((q) => g.lineTo(...q));
  g.stroke();
  g.strokeStyle = PENS.pencil.color;
  g.lineWidth = r.small ? 1.8 : 2.4;
  g.setLineDash(r.small ? [7, 6] : [11, 8]);
  // 虛線黏在紙上，不要跟著畫面跳
  g.lineDashOffset = (r.left - at(r, tank, 0)) % 19;
  g.beginPath();
  pts.forEach((q) => g.lineTo(...q));
  g.stroke();
  g.restore();
}

/** 考完，差的地方塗紅 */
function misses(p: Plot, r: Rig, tank: Tank, exam: Exam, from: number): void {
  const valve = exam.driver === 'valve';
  const [mine, right] = valve ? [tank.F, exam.F] : [tank.f, exam.f];
  const y = (v: number) => (valve ? yOf.level(r, v) : yOf.flow(r, v));
  const n = Math.min(mine.length, right.length);
  const [a, b]: Pt[][] = [[], []];
  for (let i = from; i < n; i++) {
    a.push([at(r, tank, i), y(mine[i])]);
    b.push([at(r, tank, i), y(right[i])]);
  }
  if (a.length > 1) shade(p.g, [...a, ...b.reverse()], PENS.red.color, { alpha: 0.6, base: 0.16, gap: 6, width: 3 });
}

/** 上面的高度，就是下面的坡度：往右一秒，往上剛好 f 那麼多 */
function steep(p: Plot, r: Rig, tank: Tank): void {
  const f = tank.flow;
  const [x, y] = [r.pen, yOf.level(r, tank.level)];
  const rise = f * r.unit;
  p.ink([[x, r.zero], [x, r.zero - rise]], { pen: 'red', part: 'f', width: r.small ? 3 : 4, seed: 31, wobble: 0.3 });
  p.ink([[x, y], [x + r.second, y]], { pen: 'pencil', width: 1.8, dash: [6, 5], seed: 32 });
  p.ink([[x, y], [x + r.second, y - rise]], { pen: 'pencil', part: 'slope', width: 2.2, seed: 33, wobble: 0.3 });
  if (Math.abs(rise) > 2) p.ink([[x + r.second, y], [x + r.second, y - rise]], { pen: 'red', part: 'slope', width: r.small ? 3 : 4, seed: 34, wobble: 0.3 });
  // 水龍頭關著：沒有紅線可以量，就把 0 寫出來
  const asked = p.lit === 'f' || p.lit === 'slope';
  if (Math.abs(f) < 0.05 && asked) {
    write(p.g, '0', x - (r.small ? 10 : 14), r.zero - (r.small ? 13 : 18), { pen: 'red', size: r.small ? 18 : 22, align: 'right' });
    write(p.g, '0', x + r.second + (r.small ? 8 : 12), y - (r.small ? 13 : 18), { pen: 'red', size: r.small ? 18 : 22 });
  }
  if (r.small) return;
  // 水快見底的時候，線的下面就是缸底和齒孔：改寫到斜線上面
  const above = f < 0 || r.floor - y < 25;
  write(p.g, '1 秒', x + r.second * (above ? 0.66 : 0.5), above ? y - Math.max(rise, 0) * 0.8 - 13 : y + 15, { pen: 'pencil', size: 17, align: 'center' });
  // 兩條紅線一樣長，數字也寫同一個，都寫在右邊還沒畫到的白紙上（放水的時候再讓開筆桿）。紅線比字還矮就先不寫
  if (Math.abs(f) < (asked ? 0.05 : 0.5)) return;
  const text = num(Math.abs(f), 1);
  write(p.g, text, x + (f < 0 ? 46 : 12), r.zero - rise / 2, { pen: 'red', size: 22 });
  write(p.g, text, x + r.second + 10, y - rise / 2, { pen: 'red', size: 22 });
}

/* ------------------------------------------------ 水龍頭、缸、鴨子 */

function machine(p: Plot, r: Rig, look: FtcLook): void {
  const { g } = p;
  const { clock } = look;
  const { flow: f, level } = poseOf(look);
  const s = r.glass / 96;
  const cx = r.tank;
  const half = r.glass / 2;
  const knob = yOf.flow(r, f);
  const body = yOf.flow(r, -FLOW) + (r.small ? 12 : 22);
  const rim = yOf.level(r, CAP) - 6;
  const water = yOf.level(r, level);
  const w = r.small ? 2.2 : 3;

  // 批改的時候筆收起來，紙才看得清楚
  const pens = Math.max(1 - look.mark * 2.5, 0);
  // 兩支筆的手臂：一支接把手，一支接鴨子
  if (pens) arm(p, [cx, knob], r.pen, r, 'f', pens);
  // 進水管：從紙的右邊進來
  g.save();
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = w;
  g.fillStyle = '#dfe7f2';
  const pipe = 15 * s;
  g.beginPath();
  g.rect(cx, body - pipe / 2, p.w - cx + 20, pipe);
  g.fill();
  g.stroke();
  // 閥身與出水口
  g.beginPath();
  g.moveTo(cx - 13 * s, body - 13 * s);
  g.lineTo(cx + 15 * s, body - 13 * s);
  g.lineTo(cx + 15 * s, body + 10 * s);
  g.lineTo(cx + 9 * s, body + 14 * s);
  g.lineTo(cx + 9 * s, body + 22 * s);
  g.lineTo(cx - 9 * s, body + 22 * s);
  g.lineTo(cx - 9 * s, body + 14 * s);
  g.lineTo(cx - 13 * s, body + 10 * s);
  g.closePath();
  g.fill();
  g.stroke();
  // 閥桿：拉多高就開多大
  g.lineWidth = 5 * s + 1.5;
  g.beginPath();
  g.moveTo(cx, body - 13 * s);
  g.lineTo(cx, knob);
  g.stroke();
  g.restore();
  // 「關」的記號
  p.ink([[cx - 26 * s, r.zero], [cx + 26 * s, r.zero]], { pen: 'print', width: 1.6, seed: 41 });
  write(g, '關', cx + (r.small ? 24 : 40 * s), r.zero, { pen: 'pencil', size: r.small ? 14 : 18, halo: '#fbfcfe' });

  // 流下來的水
  if (f > 0.02) {
    const thick = (f / FLOW) * 13 * s + 1.5;
    g.save();
    g.fillStyle = WATER;
    g.strokeStyle = DEEP;
    g.lineWidth = 1.4;
    g.beginPath();
    const y0 = body + 22 * s;
    const n = 14;
    const wob = (k: number, side: number) => Math.sin(k * 9 - clock * 16 + side) * thick * 0.1;
    for (let i = 0; i <= n; i++) g.lineTo(cx - thick / 2 + wob(i / n, 0), y0 + ((water - y0) * i) / n);
    for (let i = n; i >= 0; i--) g.lineTo(cx + thick / 2 + wob(i / n, 1.4), y0 + ((water - y0) * i) / n);
    g.fill();
    g.stroke();
    g.restore();
  }

  // 缸裡的水
  g.save();
  const wave = (x: number) => Math.sin(x * 0.11 - clock * 7) * Math.min(Math.abs(f), 1) * 2.6 * s + Math.sin(x * 0.05 + clock * 2) * 0.8;
  g.beginPath();
  g.moveTo(cx - half, r.floor);
  for (let x = -half; x <= half; x += 4) g.lineTo(cx + x, water + wave(x));
  g.lineTo(cx + half, r.floor);
  g.closePath();
  g.fillStyle = p.lit === 'F' || p.lit === 'area' ? YELLOW : WATER;
  g.fill();
  g.beginPath();
  for (let x = -half; x <= half; x += 4) g.lineTo(cx + x, water + wave(x));
  g.strokeStyle = DEEP;
  g.lineWidth = w;
  g.stroke();
  // 沖下去的泡泡
  if (f > 0.05) {
    g.strokeStyle = '#fff';
    g.lineWidth = 1.6;
    for (let i = 0; i < 7; i++) {
      const k = (clock * (0.9 + i * 0.07) + i * 0.37) % 1;
      const depth = Math.min((r.floor - water) * 0.7, 70 * s) * k;
      g.globalAlpha = 1 - k;
      g.beginPath();
      g.arc(cx + Math.sin(i * 2.4 + k * 3) * 15 * s, water + 6 + depth, (2 + (i % 3)) * s + 0.6, 0, 7);
      g.stroke();
    }
  }
  g.restore();

  // 放水：缸底右邊的小管子
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = w;
  g.fillStyle = '#dfe7f2';
  const [px, py] = [cx + half, r.floor - 11 * s];
  if (f < -0.02) {
    const thick = (-f / FLOW) * 11 * s + 2;
    g.fillStyle = WATER;
    g.strokeStyle = DEEP;
    g.lineWidth = 1.4;
    g.beginPath();
    const bend = r.small ? 8 : 22 * s;
    g.moveTo(px + bend - 1, py - thick / 2);
    g.quadraticCurveTo(px + bend + 10 * s, py - thick / 2, px + bend + 10 * s + thick / 2, p.h);
    g.lineTo(px + bend + 10 * s - thick / 2, p.h);
    g.quadraticCurveTo(px + bend + 4 * s, py + thick / 2, px + bend - 1, py + thick / 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#dfe7f2';
    g.strokeStyle = PENS.ink.color;
    g.lineWidth = w;
  }
  g.beginPath();
  g.rect(px, py - 8 * s, r.small ? 8 : 22 * s, 16 * s);
  g.fill();
  g.stroke();
  g.restore();

  // 玻璃
  for (const [i, q] of [[[cx - half, rim], [cx - half, r.floor]], [[cx + half, rim], [cx + half, r.floor]], [[cx - half - 5, r.floor], [cx + half + 5, r.floor]]].entries()) p.ink(q as unknown as Pt[], { width: w + 0.4, seed: 50 + i });
  for (let l = 1; l <= CAP; l++) {
    const y = yOf.level(r, l);
    p.ink([[cx + half - (l % 2 ? 9 : 14) * s, y], [cx + half, y]], { width: 1.8, seed: 60 + l });
    if (!r.small && l < CAP + 1) write(g, String(l), cx + half + 9, y, { pen: 'pencil', size: 16 });
  }

  if (pens) arm(p, [cx - 20 * s, water], r.pen, r, 'F', pens);
  drawDuck(g, [cx, water + wave(0) * 0.8], 60 * s + (r.small ? 9 : 0), Math.sin(clock * 3) * 0.05 - f * 0.12);
  drawHandle(p, [cx, knob], s, r.small);
  if (!pens) return;
  g.save();
  g.globalAlpha *= pens;
  nib(p, [r.pen, knob], PENS.ink.color, r.small);
  nib(p, [r.pen, water], DEEP, r.small);
  g.restore();
}

/** 從手上的東西水平伸到筆的那支臂。它的高度就是 f（或 F），公式亮的時候跟著亮：水龍頭關著也看得到 */
function arm(p: Plot, from: Pt, pen: number, r: Rig, part: string, alpha: number): void {
  p.ink([from, [pen, from[1]]], { part, pen: 'pencil', width: r.small ? 1.8 : 2.4, seed: 44, wobble: 0.4, grain: false, color: '#8a93a6', alpha });
}

/** T 字把手。黃色的地方可以抓 */
function drawHandle(p: Plot, [x, y]: Pt, s: number, small: boolean): void {
  const { g } = p;
  const w = small ? 21 : 33 * s;
  const h = small ? 8 : 10.5 * s;
  g.save();
  g.fillStyle = YELLOW;
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = small ? 2.2 : 3;
  g.beginPath();
  g.roundRect(x - w, y - h, w * 2, h * 2, h);
  g.fill();
  g.stroke();
  g.beginPath();
  for (const d of [-0.35, 0, 0.35]) {
    g.moveTo(x + w * d, y - h * 0.42);
    g.lineTo(x + w * d, y + h * 0.42);
  }
  g.lineWidth = 1.6;
  g.stroke();
  g.restore();
}

/** 記錄筆：筆尖剛好在 at */
function nib(p: Plot, [x, y]: Pt, color: string, small: boolean): void {
  const { g } = p;
  const k = small ? 0.62 : 1;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.rotate(0.62);
  g.lineJoin = 'round';
  g.lineWidth = 2.6;
  g.strokeStyle = PENS.ink.color;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-6.5, -17);
  g.lineTo(6.5, -17);
  g.closePath();
  g.fillStyle = '#f3dfc0';
  g.fill();
  g.stroke();
  g.beginPath();
  g.rect(-6.5, -58, 13, 41);
  g.fillStyle = color;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-2.4, -6.2);
  g.lineTo(2.4, -6.2);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

/** 黃色小鴨，臉朝左（看著記錄紙）。at 是水線的中間，size 是身長 */
export function drawDuck(g: CanvasRenderingContext2D, [x, y]: Pt, size: number, tilt = 0): void {
  const k = size / 60;
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.scale(k, k);
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = 2.6 / Math.max(k, 0.75);
  // 身體：尾巴在右邊翹起來，水線以下留一點
  g.beginPath();
  g.moveTo(-26, -2);
  g.bezierCurveTo(-27, 12, -14, 15, 2, 15);
  g.bezierCurveTo(20, 15, 27, 6, 30, -17);
  g.bezierCurveTo(22, -12, 15, -11, 8, -11);
  g.bezierCurveTo(-2, -11, -4, -13, -5, -17);
  g.lineTo(-22, -15);
  g.closePath();
  g.fillStyle = YELLOW;
  g.fill();
  g.stroke();
  // 頭
  g.beginPath();
  g.arc(-14, -26, 14.5, 0, 7);
  g.fill();
  g.stroke();
  // 蓋掉頭和身體之間的線
  g.beginPath();
  g.ellipse(-14, -14, 8.5, 5.5, 0, 0, 7);
  g.fill();
  // 嘴
  g.beginPath();
  g.moveTo(-27, -27);
  g.quadraticCurveTo(-37, -27, -39, -22);
  g.quadraticCurveTo(-34, -18.5, -25.5, -20);
  g.closePath();
  g.fillStyle = BEAK;
  g.fill();
  g.stroke();
  // 眼睛、翅膀
  g.fillStyle = PENS.ink.color;
  g.beginPath();
  g.ellipse(-17.5, -29.5, 2.2, 2.9, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(-3, -2);
  g.bezierCurveTo(2, 8, 14, 7, 17, -4);
  g.stroke();
  g.restore();
}
