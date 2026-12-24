/**
 * 墨筆小人。每種兵先畫成一排動作貼圖，遊戲裡只貼圖。
 * 你的兵是濃墨，對面是淡墨、戴皮帽；全隊只有你的主將穿紅。
 * 座標：腳在 (0,0)，一個人高 1，臉朝右。
 */
import { createRng } from '@/lib/kit/rng';
import type { Body, Side } from '../core';
import { CINNABAR, INK, PAPER, pen, sheet, tex, wash, type G } from './ink';

export const WALK = 8;
export const HIT = 4;
type Pose = { step: number; strike: number };

const TAU = Math.PI * 2;
/** 貼圖範圍（以人高為單位）：左右各留多少、頭上留多少、腳下留多少 */
const BOX = { side: 1.8, up: 2.5, down: 0.22 };

interface Tone { ink: string }

function limb(g: G, pts: [number, number][], w0: number, w1: number): void {
  // 由粗到細的一筆：用兩側偏移圍成多邊形
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = (w0 + (w1 - w0) * (i / (n - 1))) / 2;
    const nx = (-(b[1] - a[1]) / len) * w;
    const ny = ((b[0] - a[0]) / len) * w;
    left.push([pts[i][0] + nx, pts[i][1] + ny]);
    right.unshift([pts[i][0] - nx, pts[i][1] - ny]);
  }
  g.beginPath();
  [...left, ...right].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
  for (const [p, w] of [[pts[0], w0], [pts[n - 1], w1]] as const) {
    g.beginPath();
    g.arc(p[0], p[1], w / 2, 0, TAU);
    g.fill();
  }
}

function line(g: G, x0: number, y0: number, x1: number, y1: number, w: number): void {
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

function shape(g: G, d: string): void {
  g.fill(new Path2D(d));
}

function head(g: G, x: number, y: number, side: Side, hat: 'helmet' | 'straw'): void {
  g.beginPath();
  g.ellipse(x, y, 0.07, 0.085, 0, 0, TAU);
  g.fill();
  if (side === 1) {
    // 皮帽：一圈蓬的毛
    shape(g, `M${x - 0.15} ${y + 0.01} Q${x - 0.16} ${y - 0.14} ${x} ${y - 0.17} Q${x + 0.15} ${y - 0.14} ${x + 0.14} ${y - 0.02} Q${x} ${y - 0.07} ${x - 0.15} ${y + 0.01} Z`);
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * (1.02 + (i / 7) * 0.96);
      line(g, x + Math.cos(a) * 0.12, y - 0.04 + Math.sin(a) * 0.1, x + Math.cos(a) * 0.17, y - 0.03 + Math.sin(a) * 0.145, 0.035);
    }
    line(g, x - 0.1, y, x - 0.2, y + 0.12, 0.05);
  } else if (hat === 'straw') {
    shape(g, `M${x - 0.21} ${y - 0.02} Q${x} ${y - 0.09} ${x + 0.21} ${y - 0.02} L${x + 0.01} ${y - 0.2} Z`);
  } else {
    shape(g, `M${x - 0.095} ${y + 0.02} Q${x - 0.1} ${y - 0.13} ${x} ${y - 0.14} Q${x + 0.1} ${y - 0.13} ${x + 0.095} ${y - 0.01} Z`);
    line(g, x, y - 0.12, x - 0.01, y - 0.22, 0.03);
    line(g, x - 0.01, y - 0.21, x - 0.12, y - 0.16, 0.04);
  }
}

function legs(g: G, step: number, stand: number): void {
  const swing = Math.sin(step * TAU) * 0.2 * (1 - stand);
  for (const s of [1, -1]) {
    const foot = s * (swing + stand * 0.15);
    const lift = Math.max(0, Math.cos(step * TAU) * s) * 0.07 * (1 - stand);
    limb(g, [[0, -0.44], [foot * 0.6 + 0.045, -0.22 - lift], [foot, -0.03 - lift]], 0.13, 0.065);
    line(g, foot - 0.02, -0.02 - lift, foot + 0.075, -0.015 - lift, 0.05);
  }
}

function torso(g: G, lean: number): void {
  shape(g, `M${-0.1 + lean} -0.79 Q${0.02 + lean} -0.84 ${0.12 + lean} -0.77 L0.13 -0.48 Q0.19 -0.36 0.16 -0.31 Q0 -0.27 -0.17 -0.31 Q-0.18 -0.38 -0.12 -0.48 Z`);
}

function shield(g: G, side: Side, t: Tone, pose: Pose): void {
  const stand = pose.strike > 0 ? 1 : 0;
  const push = [0, 0.02, 0.16, 0.07][pose.strike];
  legs(g, pose.step, stand);
  torso(g, 0.03 + push * 0.3);
  head(g, 0.05 + push * 0.4, -0.9, side, 'helmet');
  // 槍從盾後面斜出來
  const sx = push * 1.2;
  line(g, -0.3 + sx, -0.6, 0.62 + sx, -0.86, 0.032);
  shape(g, `M${0.6 + sx} -0.9 L${0.82 + sx} -0.92 L${0.62 + sx} -0.81 Z`);
  // 大盾：蓋住大半個人，這是遠遠看也認得出來的地方
  const x = 0.17 + push;
  g.fillStyle = t.ink;
  shape(g, `M${x - 0.13} -0.74 Q${x + 0.05} -0.82 ${x + 0.15} -0.72 L${x + 0.14} -0.2 Q${x + 0.03} -0.07 ${x - 0.12} -0.17 Z`);
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.globalAlpha = 0.75;
  g.lineWidth = 0.022;
  g.beginPath();
  g.ellipse(x + 0.01, -0.46, 0.075, 0.12, 0, 0, TAU);
  g.stroke();
  line(g, x - 0.1, -0.66, x + 0.12, -0.67, 0.018);
  line(g, x - 0.09, -0.24, x + 0.11, -0.25, 0.018);
  g.restore();
}

function bow(g: G, side: Side, t: Tone, pose: Pose): void {
  void t;
  const stand = pose.strike > 0 ? 1 : 0;
  const pull = [0.1, 0.3, 0.36, 0][pose.strike];
  legs(g, pose.step, stand);
  torso(g, -0.02);
  head(g, 0.02, -0.9, side, 'straw');
  // 箭袋
  g.save();
  g.translate(-0.13, -0.62);
  g.rotate(-0.4);
  g.fillRect(-0.045, -0.14, 0.09, 0.3);
  for (const k of [-0.03, 0.01, 0.045]) line(g, k, -0.12, k - 0.015, -0.27, 0.018);
  g.restore();
  const bx = 0.34;
  const by = -0.72;
  limb(g, [[0.05, -0.73], [0.2, -0.73], [bx, by]], 0.075, 0.045);
  limb(g, [[0.02, -0.74], [0.02 - pull * 0.25, -0.79], [bx - 0.09 - pull * 0.6, by]], 0.075, 0.045);
  g.lineWidth = 0.045;
  g.beginPath();
  g.moveTo(bx - 0.1, by - 0.4);
  g.quadraticCurveTo(bx + 0.13, by - 0.22, bx + 0.02, by);
  g.quadraticCurveTo(bx + 0.13, by + 0.22, bx - 0.1, by + 0.4);
  g.stroke();
  g.lineWidth = 0.013;
  g.beginPath();
  g.moveTo(bx - 0.1, by - 0.4);
  g.lineTo(bx - 0.09 - pull * 0.6, by);
  g.lineTo(bx - 0.1, by + 0.4);
  g.stroke();
  if (pull > 0.05) line(g, bx - 0.09 - pull * 0.6, by, bx + 0.22, by, 0.022);
}

function horse(g: G, phase: number, gallop: number): void {
  const rock = Math.sin(phase * TAU) * 0.07 * gallop;
  g.save();
  g.translate(0, -Math.abs(Math.sin(phase * TAU + 0.6)) * 0.07 * gallop);
  g.save();
  g.translate(0, -0.6);
  g.rotate(-rock);
  g.translate(0, 0.6);
  shape(g, 'M.44 -.6 Q.4 -.8 .24 -.85 Q.02 -.76 -.22 -.83 Q-.42 -.9 -.53 -.72 Q-.57 -.55 -.42 -.5 Q-.2 -.5 -.05 -.43 Q.2 -.38 .38 -.44 Z');
  shape(g, 'M.16 -.82 Q.36 -.98 .5 -1.2 Q.55 -1.27 .6 -1.24 L.64 -1.31 L.67 -1.21 Q.78 -1.15 .87 -1.0 Q.9 -.93 .82 -.92 Q.72 -.96 .66 -.97 Q.56 -.8 .46 -.54 Q.3 -.5 .2 -.6 Z');
  // 鬃與尾：幾筆甩開的毛
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const x = 0.24 + t * 0.32;
    const y = -0.88 - t * 0.35;
    limb(g, [[x, y], [x - 0.12, y - 0.05 + rock], [x - 0.25 - gallop * 0.05, y + 0.02 + rock * 2]], 0.06, 0.01);
  }
  for (let i = 0; i < 5; i++) {
    limb(g, [[-0.5, -0.76], [-0.68, -0.82 + i * 0.03 - gallop * 0.06], [-0.84 - i * 0.025, -0.72 + i * 0.08 - gallop * 0.14 + rock]], 0.07, 0.01);
  }
  g.restore();
  const leg = (x: number, y: number, a: number, bend: number, front: boolean) => {
    const kx = x + Math.sin(a) * 0.27;
    const ky = y + Math.cos(a) * 0.27;
    const b = front ? a - bend : a + bend * 0.75 - 0.25;
    const fx = kx + Math.sin(b) * 0.28;
    const fy = ky + Math.cos(b) * 0.28;
    limb(g, [[x, y], [kx, ky]], 0.15, 0.07);
    limb(g, [[kx, ky], [fx, fy]], 0.065, 0.045);
    line(g, fx, fy, fx + 0.05, fy + 0.015, 0.055);
  };
  const p = phase * TAU;
  const s = gallop;
  leg(0.33, -0.53, (0.15 + Math.sin(p) * 0.85) * s, Math.max(0, -Math.cos(p)) * 1.5 * s, true);
  leg(0.27, -0.53, (0.15 + Math.sin(p - 0.7) * 0.85) * s, Math.max(0, -Math.cos(p - 0.7)) * 1.5 * s, true);
  leg(-0.38, -0.58, (-0.05 + Math.sin(p + 2.5) * 0.75) * s, Math.max(0, Math.cos(p + 2.5)) * 1.1 * s, false);
  leg(-0.32, -0.58, (-0.05 + Math.sin(p + 1.9) * 0.75) * s, Math.max(0, Math.cos(p + 1.9)) * 1.1 * s, false);
  g.restore();
}

function rider(g: G, side: Side, t: Tone, pose: Pose): void {
  const stand = pose.strike > 0;
  horse(g, pose.step, stand ? 0.25 : 1);
  const bob = Math.sin(pose.step * TAU + 0.8) * 0.03;
  const thrust = [0, -0.12, 0.3, 0.12][pose.strike];
  g.save();
  g.translate(0, bob);
  limb(g, [[-0.04, -0.86], [0.13, -0.68], [0.08, -0.5]], 0.15, 0.07);
  shape(g, 'M-.15 -.84 L-.02 -1.26 Q.1 -1.32 .18 -1.22 L.13 -.84 Z');
  head(g, 0.13, -1.36, side, 'helmet');
  limb(g, [[-0.03, -1.2], [-0.2, -1.12 ], [-0.38, -1.02 + bob]], 0.13, 0.02);
  limb(g, [[0.08, -1.18], [0.2 + thrust * 0.4, -1.08], [0.32 + thrust, -1.08]], 0.09, 0.06);
  line(g, -0.42 + thrust, -1.0, 1.1 + thrust, -1.14, 0.034);
  shape(g, `M${1.06 + thrust} -1.18 L${1.32 + thrust} -1.165 L${1.07 + thrust} -1.09 Z`);
  line(g, 1.0 + thrust, -1.13, 0.95 + thrust, -1.0, 0.045);
  g.restore();
  void t;
}

function general(g: G, side: Side, t: Tone, pose: Pose): void {
  const stand = pose.strike > 0;
  g.save();
  g.scale(1.12, 1.12);
  horse(g, pose.step, stand ? 0.2 : 0.75);
  const flap = Math.sin(pose.step * TAU) * 0.07;
  const swing = [0, -0.9, 0.75, 0.35][pose.strike];
  // 大氅：你的是朱紅，對面的是狼皮
  g.fillStyle = side === 0 ? CINNABAR : t.ink;
  g.strokeStyle = g.fillStyle;
  shape(g, `M.02 -1.34 Q.16 -1.38 .2 -1.24 L.17 -.84 L.1 -.6 L-.12 -.62 Q-.3 -.7 -.52 -.62 Q-.72 ${-0.66 + flap} -.86 ${-0.78 + flap} Q-.6 -.86 -.44 -1.0 Q-.2 -1.2 .02 -1.34 Z`);
  if (side === 1) for (let i = 0; i < 10; i++) line(g, -0.8 + i * 0.07, -0.74 + flap * (1 - i / 10), -0.86 + i * 0.07, -0.62 + flap * (1 - i / 10), 0.04);
  g.fillStyle = t.ink;
  g.strokeStyle = t.ink;
  limb(g, [[0.02, -0.84], [0.17, -0.68], [0.12, -0.46]], 0.12, 0.07);
  line(g, -0.1, -0.86, 0.17, -0.88, 0.04);
  head(g, 0.12, -1.44, side, 'helmet');
  if (side === 0) {
    g.fillStyle = CINNABAR;
    limb(g, [[0.12, -1.58], [0.06, -1.7], [-0.06, -1.74], [-0.2, -1.68 + flap], [-0.32, -1.58 + flap]], 0.055, 0.012);
    g.fillStyle = t.ink;
    g.strokeStyle = t.ink;
  } else {
    for (const k of [-0.05, 0.04]) limb(g, [[0.12 + k, -1.52], [0.12 + k * 2.2, -1.66]], 0.06, 0.01);
  }
  // 關刀
  g.save();
  g.translate(0.2, -1.12);
  g.rotate(swing);
  line(g, -0.62, 0.24, 0.85, -0.34, 0.038);
  shape(g, 'M.8 -.36 Q1 -.52 1.26 -.5 Q1.16 -.36 .9 -.28 Z');
  g.restore();
  g.restore();
}

/** 還沒出城的主將：站在城牆上，刀柄拄地 */
function waiting(g: G, side: Side, t: Tone, pose: Pose): void {
  const flap = Math.sin(pose.step * TAU) * 0.05;
  g.fillStyle = side === 0 ? CINNABAR : t.ink;
  shape(g, `M-.02 -.84 Q.13 -.88 .16 -.74 L.2 -.02 L-.24 -.02 Q${-0.42 + flap} -.06 ${-0.55 + flap} ${-0.16 + flap} Q-.24 -.5 -.02 -.84 Z`);
  g.fillStyle = t.ink;
  head(g, 0.07, -0.95, side, 'helmet');
  if (side === 0) {
    g.fillStyle = CINNABAR;
    limb(g, [[0.07, -1.09], [0.01, -1.19], [-0.1, -1.2], [-0.24, -1.12 + flap]], 0.05, 0.012);
    g.fillStyle = t.ink;
  }
  limb(g, [[0.1, -0.74], [0.24, -0.62], [0.33, -0.66]], 0.09, 0.05);
  line(g, 0.34, 0, 0.34, -1.3, 0.036);
  shape(g, 'M.32 -1.26 Q.5 -1.36 .46 -1.62 Q.34 -1.5 .31 -1.3 Z');
}

type Part = Body | 'waiting';
const DRAW: Record<Part, (g: G, side: Side, t: Tone, pose: Pose) => void> = { shield, bow, horse: rider, general, waiting };

export interface Sheet {
  /** 貼圖一格的大小（px，未乘 dpr）與腳在格子裡的位置 */
  w: number;
  h: number;
  footX: number;
  footY: number;
  /** [WALK 格走路, HIT 格出手] */
  frames: HTMLCanvasElement[];
}

export type Figures = Record<Part, [Sheet, Sheet]>;

export function makeFigures(man: number, dpr: number): Figures {
  const out = {} as Figures;
  for (const kind of ['shield', 'bow', 'horse', 'general', 'waiting'] as Part[]) out[kind] = [make(kind, 0, man, dpr), make(kind, 1, man, dpr)];
  return out;
}

/** 墨色不勻：同一套深淺貼在每一格上，走動時墨看起來會流 */
function mottle(size: number, seed: number, light: boolean): HTMLCanvasElement {
  const rng = createRng(seed);
  const ox = rng.int(0, 511);
  return wash(size, size, 1, light ? [214, 208, 196] : [92, 98, 110], (x, y) => Math.max(0, tex(x * 5 + ox, y * 9 + ox) - 0.5) * 1.5);
}

function make(kind: Part, side: Side, man: number, dpr: number): Sheet {
  const w = man * BOX.side * 2;
  const h = man * (BOX.up + BOX.down);
  const t: Tone = side === 0 ? { ink: INK } : { ink: kind === 'general' ? '#22242a' : '#4b505b' };
  const grain = mottle(Math.ceil(Math.max(w, h) * dpr), side * 7 + kind.length, side === 1);
  const frames: HTMLCanvasElement[] = [];
  for (let i = 0; i < WALK + HIT; i++) {
    const c = sheet(w * dpr, h * dpr);
    const g = pen(c);
    g.save();
    g.scale(dpr * man, dpr * man);
    g.translate(BOX.side, BOX.up);
    g.fillStyle = t.ink;
    g.strokeStyle = t.ink;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    DRAW[kind](g, side, t, i < WALK ? { step: i / WALK, strike: 0 } : { step: 0.12, strike: i - WALK });
    g.restore();
    if ((kind !== 'general' && kind !== 'waiting') || side === 1) {
      g.globalCompositeOperation = 'source-atop';
      g.drawImage(grain, 0, 0);
      g.globalCompositeOperation = 'source-over';
    }
    frames.push(halo(c, dpr));
  }
  return { w, h, footX: man * BOX.side, footY: man * BOX.up, frames };
}

/** 外圈留一線紙色，疊在深色山壁或夜色上才看得清楚 */
function halo(c: HTMLCanvasElement, dpr: number): HTMLCanvasElement {
  const tint = sheet(c.width, c.height);
  const q = pen(tint);
  q.drawImage(c, 0, 0);
  q.globalCompositeOperation = 'source-in';
  q.fillStyle = PAPER;
  q.fillRect(0, 0, c.width, c.height);
  const out = sheet(c.width, c.height);
  const g = pen(out);
  const r = 1.1 * dpr;
  g.globalAlpha = 0.55;
  for (let i = 0; i < 8; i++) g.drawImage(tint, Math.cos((i / 8) * TAU) * r, Math.sin((i / 8) * TAU) * r);
  g.globalAlpha = 1;
  g.drawImage(c, 0, 0);
  return out;
}
