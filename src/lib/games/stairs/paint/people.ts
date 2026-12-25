/** 你、張太太、主委、小孩。每一段肢體先描一圈深色再填色，疊起來就是一圈完整的邊 */
import { INK, type Pen, mix } from './pen';

export type Mood = 'run' | 'stand' | 'fall' | 'rise' | 'hurt';

export interface Look {
  mood: Mood;
  /** 1 往右、-1 往左 */
  face: number;
  /** 跑步走到哪一步（弧度） */
  stride: number;
  /** 垃圾袋晃到哪（弧度，0 是垂直往下） */
  swing: number;
  /** 上下壓扁：1 正常，小於 1 扁 */
  squash: number;
  /** 還有沒有垃圾袋 */
  bag: boolean;
  t: number;
}

type Part = (c: (color: string) => string, extra: number) => void;

export const SKIN = '#f3bd90';

/** 原點在腳底中間，往上是負的，身高約 44 */
export function you(p: Pen, look: Look): void {
  figure(p, look, (k, e) => {
    const pose = limbs(look);
    // 後面的手
    p.line(k(mix(SKIN, INK, 0.2)), 4.6 + e, 0, -25, ...pose.backArm);
    if (look.bag) trash(p, pose.backArm[2], pose.backArm[3], look.swing, '#ff9db5', k, e);
    for (const leg of [pose.backLeg, pose.frontLeg]) {
      p.line(k(leg === pose.backLeg ? mix(SKIN, INK, 0.2) : SKIN), 4.8 + e, ...leg);
      slipper(p, leg[4], leg[5], k, e, '#2f6fd0', leg[6]);
    }
    // 紅短褲、吊嘎
    p.line(k('#e2321f'), 8.6 + e, -2.4, -16, pose.backLeg[0] + (pose.backLeg[2] - pose.backLeg[0]) * 0.55, -15 + (pose.backLeg[3] + 15) * 0.5);
    p.line(k('#e2321f'), 8.6 + e, 2.4, -16, pose.frontLeg[0] + (pose.frontLeg[2] - pose.frontLeg[0]) * 0.55, -15 + (pose.frontLeg[3] + 15) * 0.5);
    p.line(k('#ffffff'), 11.5 + e, 0, -25, 0, -18);
    p.line(k(SKIN), 5 + e, 0.6, -29, 0.6, -26);
    // 頭
    p.disc(1.2, -36, 8.2 + e / 2, k(SKIN), 8.4 + e / 2);
    p.path('M-7.6 -34Q-10 -47 1 -46.5Q3 -49 5 -46Q12 -45 9.6 -37.6Q6 -42 0 -40.4Q-3 -39.6 -4 -34Q-6 -31.6 -7.6 -34Z', k('#2a2033'), e ? INK : undefined, e);
    if (!e) {
      p.path('M-6 -40Q-3 -45.4 3 -45', null, '#5d4a72', 1.8).line(INK, 1.2, 2, -39.4, 4.8, -39.8);
      p.disc(7.4, -33, 1.7, 'rgba(226,80,60,.35)', 1.2);
      face(p, look);
    }
    p.line(k(SKIN), 4.6 + e, 1, -25, ...pose.frontArm);
  });
}

export function mrsChang(p: Pen, look: Look): void {
  figure(p, look, (k, e) => {
    const pose = limbs(look);
    p.line(k(mix(SKIN, INK, 0.2)), 4.6 + e, 0, -25, ...pose.backArm);
    if (look.bag) trash(p, pose.backArm[2], pose.backArm[3], look.swing, '#7cc4e8', k, e);
    for (const leg of [pose.backLeg, pose.frontLeg]) {
      p.line(k(SKIN), 4.8 + e, ...leg);
      slipper(p, leg[4], leg[5], k, e, '#e8508f', leg[6]);
    }
    p.path('M-6 -27H6L10.5 -10Q0 -6.5 -10.5 -10Z', k('#8a4fc0'), e ? INK : undefined, e);
    if (!e) for (const [fx, fy] of [[-4, -22], [3, -19], [-6, -13], [6, -12], [0, -14], [1, -25]]) p.disc(fx, fy, 1.5, '#ffd27a');
    p.line(k(SKIN), 5 + e, 0.6, -29, 0.6, -26);
    p.disc(1.2, -36, 8.2 + e / 2, k(SKIN), 8.4 + e / 2);
    // 髮捲
    for (const [hx, hy] of [[-7, -36], [-5.5, -42], [0, -45.5], [6, -44], [9, -39.5]]) p.disc(hx, hy, 4 + e / 2, k('#ff7fae'));
    if (!e) {
      for (const [hx, hy] of [[-7, -36], [-5.5, -42], [0, -45.5], [6, -44], [9, -39.5]]) p.ring(hx, hy, 1.8, '#c93f78', 1);
      face(p, look);
      p.ring(3, -36, 2.5, INK, 0.9).ring(8.4, -36, 2.4, INK, 0.9);
    }
    p.line(k(SKIN), 4.6 + e, 1, -25, ...pose.frontArm);
  });
}

/** 規則 AI。管委會主委：背心、西裝褲、梳過去的頭髮，樓上幾點跺腳都知道 */
export function chairman(p: Pen, look: Look): void {
  figure(p, look, (k, e) => {
    const pose = limbs(look);
    p.line(k(mix('#dfe6ea', INK, 0.2)), 5 + e, 0, -25, ...pose.backArm);
    if (look.bag) trash(p, pose.backArm[2], pose.backArm[3], look.swing, '#a9d27c', k, e);
    for (const leg of [pose.backLeg, pose.frontLeg]) {
      p.line(k(leg === pose.backLeg ? '#3a4152' : '#4d566b'), 6 + e, ...leg);
      p.at(leg[4], leg[5], () => p.box(-4.5 - e / 2, -1 - e / 2, 12 + e, 4.6 + e, k('#2a2033'), 2), { angle: leg[6] });
    }
    p.line(k('#dfe6ea'), 12 + e, 0, -25, 0, -18);
    p.path('M-6.4 -28L-1 -28L0 -14.5L-6.6 -14.5ZM3 -28L6.4 -28L6.6 -14.5L4 -14.5Z', k('#e8781e'), e ? INK : undefined, e);
    p.line(k(SKIN), 5 + e, 0.6, -29, 0.6, -26);
    p.disc(1.2, -36, 8.2 + e / 2, k(SKIN), 8.4 + e / 2);
    // 頭頂沒有了，旁邊留長梳過去
    p.path('M-7.4 -33Q-9.4 -38 -6.4 -41.4Q-5 -38 -4.6 -33ZM-6.6 -41Q0 -47 8 -42Q1 -44 -5.6 -39.6Z', k('#6b6470'), e ? INK : undefined, e);
    if (!e) {
      p.line('#fffbe9', 1.4, -5.6, -21, -1.4, -21).line('#fffbe9', 1.4, 4.2, -21, 6, -21);
      face(p, look);
      p.line(INK, 1.6, 1.8, -39.4, 5, -39.8).line(INK, 1.6, 7, -39.8, 9.4, -39.2).line('#6b6470', 1.8, 3.6, -33.4, 8.2, -33.6);
    }
    p.line(k('#dfe6ea'), 5 + e, 1, -25, ...pose.frontArm);
    p.disc(pose.frontArm[2], pose.frontArm[3], 2.5 + e / 2, k(SKIN));
  });
}

/** 強化學習 AI。新搬來的小孩：黃帽子、條紋衣，沒人教，自己摔出來的 */
export function kid(p: Pen, look: Look): void {
  p.at(0, 0, () =>
    figure(p, look, (k, e) => {
      const pose = limbs(look);
      p.line(k(mix(SKIN, INK, 0.2)), 4.6 + e, 0, -25, ...pose.backArm);
      if (look.bag) trash(p, pose.backArm[2], pose.backArm[3], look.swing, '#fff2a8', k, e);
      for (const leg of [pose.backLeg, pose.frontLeg]) {
        p.line(k(leg === pose.backLeg ? mix(SKIN, INK, 0.2) : SKIN), 4.8 + e, ...leg);
        slipper(p, leg[4], leg[5], k, e, '#1f9d6b', leg[6]);
      }
      for (const leg of [pose.backLeg, pose.frontLeg]) p.line(k('#2c5fb3'), 8 + e, leg[0] * 1.6, -16, leg[2] * 0.5, -15 + (leg[3] + 15) * 0.5);
      p.line(k('#ffffff'), 11.5 + e, 0, -25, 0, -18);
      if (!e) p.line('#1f9d6b', 2.2, -5, -25.5, 5, -25.5).line('#1f9d6b', 2.2, -5.4, -20.5, 5.4, -20.5);
      p.line(k(SKIN), 5 + e, 0.6, -29, 0.6, -26);
      // 頭比大人大一點
      p.disc(1.2, -36.5, 9.2 + e / 2, k(SKIN), 9 + e / 2);
      if (!e) {
        p.disc(8.2, -32.6, 1.8, 'rgba(226,80,60,.4)', 1.3);
        face(p, look);
      }
      p.path('M-9 -38.5Q-9 -49.5 1 -49.5Q10.4 -49.5 10.8 -40.6L16.6 -39.4Q16.8 -37.4 14 -37.6Q2 -40.4 -9 -38.5Z', k('#ffc61a'), e ? INK : undefined, e);
      if (!e) p.disc(1, -49.4, 1.5, '#d42a18');
      p.line(k(SKIN), 4.6 + e, 1, -25, ...pose.frontArm);
    }),
  { scale: 0.86 });
}

function figure(p: Pen, look: Look, part: Part) {
  p.g.save();
  p.g.scale(look.face * (2 - look.squash), look.squash);
  part(() => INK, 3.2);
  part((c) => c, 0);
  p.g.restore();
}

/** 腿是 [髖, 膝, 腳踝, 腳掌角度]，手是 [肘, 手] */
function limbs({ mood, stride, t }: Look) {
  const s = Math.sin(stride);
  const c = Math.cos(stride);
  if (mood === 'run') {
    const leg = (a: number, b: number) => [0, -16, a * 6.5 + 2, -9 - Math.max(0, b) * 2, a * 8.5 - (b > 0 ? 3.5 : 0), -3 - Math.max(0, b) * 6.5, b > 0 ? 0.7 : 0];
    return { frontLeg: leg(s, c), backLeg: leg(-s, -c), frontArm: [-s * 5 + 1, -19, -s * 8 + 5, -20], backArm: [s * 4 - 2, -20, s * 5 - 5, -15] };
  }
  if (mood === 'fall' || mood === 'hurt') {
    const w = Math.sin(t * 26) * 2.4;
    return { frontLeg: [0, -16, 6, -12, 7 + w, -5, 0.5], backLeg: [0, -16, -5, -11, -8 - w, -6, 0.9], frontArm: [7, -30, 11, -38 + w], backArm: [-7, -30, -11, -38 - w] };
  }
  if (mood === 'rise') return { frontLeg: [0, -16, 3, -9, 2, -2, 0.9], backLeg: [0, -16, -3, -9, -4, -1, 0.9], frontArm: [5, -21, 8, -16], backArm: [-5, -21, -8, -15] };
  const b = Math.sin(t * 3) * 0.5;
  return { frontLeg: [1, -16, 3, -9, 3, -2.6, 0], backLeg: [-1, -16, -3, -9, -3, -2.6, 0], frontArm: [5, -20 + b, 4, -14 + b], backArm: [-5, -20 + b, -6, -14 + b] };
}

/** 藍白拖 */
function slipper(p: Pen, x: number, y: number, k: (c: string) => string, e: number, c: string, angle: number) {
  p.at(x, y, () => {
    p.box(-4.5 - e / 2, 0.6 - e / 2, 12 + e, 3 + e, k('#ffffff'), 1.5);
    p.line(k(c), 2.6 + e, 0, 0.8, 4, -1.4);
  }, { angle });
}

function trash(p: Pen, x: number, y: number, swing: number, c: string, k: (c: string) => string, e: number) {
  p.at(x, y, () => {
    p.path('M-7.5 16Q-10 6 -3 3.4L-1 0L1 0L3 3.4Q10 6 7.5 16Q0 18.5 -7.5 16Z', k(c), e ? INK : undefined, e);
    if (!e) p.path('M-3 4Q-6 9 -5 15M3 4Q6 9 4 15', null, mix(c, INK, 0.25), 1).path('M-6 8Q-7 11 -6 13', null, '#ffffff', 1.5);
  }, { angle: swing });
}

function face(p: Pen, { mood, t }: Look) {
  const blink = mood === 'stand' && (t % 3.1) < 0.12;
  if (mood === 'hurt') p.line(INK, 1.3, 2, -38, 4.4, -36.4, 2, -35).line(INK, 1.3, 9, -38, 6.8, -36.4, 9, -35);
  else if (blink) p.line(INK, 1.3, 2, -36, 4.4, -36).line(INK, 1.3, 7, -36, 9, -36);
  else p.disc(3.4, -36.4, 1.25, INK, 1.7).disc(8, -36.4, 1.15, INK, 1.7);
  if (mood === 'fall' || mood === 'hurt') p.disc(5.4, -31.4, 2, '#7d2320', 2.4);
  else if (mood === 'run') p.path('M3.6 -32.6Q6 -30 8 -33Z', '#7d2320');
  else p.line(INK, 1.1, 4, -31.8, 7.4, -32.2);
}

/** 掉在現場的那一隻 */
export function lostSlipper(p: Pen, x: number, y: number, angle: number, s = 1): void {
  p.at(x, y, () => {
    p.box(-11, -4, 22, 9, INK, 4).box(-9, -2, 18, 5, '#ffffff', 2.5).line(INK, 6.4, -1, 0, 6, -5.5).line('#2f6fd0', 3.6, -1, 0, 6, -5.5);
  }, { angle, scale: s });
}
