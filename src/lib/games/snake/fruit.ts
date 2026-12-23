/** 水果：芒果、蓮霧、剖開的紅心芭樂。原點在一格的中心，一格＝1 */
import type { Ctx } from './floor';

const TAU = Math.PI * 2;
export type Fruit = 0 | 1 | 2;

function ball(ctx: Ctx, stops: [number, string][], r: number, hx = 0.12, hy = -0.14) {
  const g = ctx.createRadialGradient(hx, hy, 0.02, 0, 0, r);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

function gloss(ctx: Ctx, x: number, y: number, rx: number, ry: number, turn: number, alpha = 0.75) {
  ctx.fillStyle = `rgba(255,255,248,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turn, 0, TAU);
  ctx.fill();
}

const SHAPES: ((ctx: Ctx) => void)[] = [
  // 愛文芒果
  (ctx) => {
    ctx.beginPath();
    ctx.moveTo(0.02, -0.39);
    ctx.bezierCurveTo(0.27, -0.42, 0.39, -0.16, 0.33, 0.1);
    ctx.bezierCurveTo(0.28, 0.34, 0.04, 0.45, -0.13, 0.38);
    ctx.bezierCurveTo(-0.34, 0.29, -0.37, 0.05, -0.29, -0.12);
    ctx.bezierCurveTo(-0.21, -0.29, -0.13, -0.38, 0.02, -0.39);
  },
  // 蓮霧：上窄下寬的鈴鐺
  (ctx) => {
    ctx.beginPath();
    ctx.moveTo(0, -0.37);
    ctx.bezierCurveTo(0.15, -0.37, 0.19, -0.2, 0.27, -0.05);
    ctx.bezierCurveTo(0.42, 0.18, 0.38, 0.36, 0.2, 0.38);
    ctx.bezierCurveTo(0.1, 0.4, 0.06, 0.34, 0, 0.34);
    ctx.bezierCurveTo(-0.06, 0.34, -0.1, 0.4, -0.2, 0.38);
    ctx.bezierCurveTo(-0.38, 0.36, -0.42, 0.18, -0.27, -0.05);
    ctx.bezierCurveTo(-0.19, -0.2, -0.15, -0.37, 0, -0.37);
  },
  // 芭樂切面
  (ctx) => {
    ctx.beginPath();
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * TAU;
      const r = 0.385 + 0.012 * Math.cos(a * 7);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  },
];

export function drawFruit(ctx: Ctx, kind: Fruit, scale = 1, lift = 0) {
  ctx.save();
  // 影子留在地上，水果掉下來時會離開它
  ctx.save();
  ctx.translate(-0.06 - lift * 0.35, 0.1 + lift * 0.55);
  ctx.scale(scale * 1.03, scale * 1.03);
  ctx.fillStyle = `rgba(26,12,8,${0.42 / (1 + lift * 1.6)})`;
  SHAPES[kind](ctx);
  ctx.fill();
  ctx.restore();

  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  SHAPES[kind](ctx);
  if (kind === 0) {
    ctx.fillStyle = ball(ctx, [[0, '#ffd75a'], [0.4, '#fb9a27'], [0.78, '#e4502a'], [1, '#a82a26']], 0.52, -0.02, 0.1);
    ctx.fill();
    ctx.strokeStyle = '#6e1a16';
    ctx.lineWidth = 0.035;
    ctx.stroke();
    gloss(ctx, 0.14, -0.14, 0.1, 0.045, 1.0);
    ctx.fillStyle = 'rgba(255,226,130,.7)';
    for (const [x, y] of [[-0.1, 0.12], [-0.17, 0], [0.04, 0.22], [-0.02, 0.06], [0.14, 0.1], [-0.12, 0.25]]) {
      ctx.beginPath();
      ctx.arc(x, y, 0.013, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = '#4a3219';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(0.02, -0.37);
    ctx.lineTo(0.05, -0.45);
    ctx.stroke();
    ctx.fillStyle = '#2f6a2b';
    ctx.strokeStyle = '#173a15';
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.moveTo(0.05, -0.43);
    ctx.bezierCurveTo(0.12, -0.52, 0.32, -0.5, 0.4, -0.36);
    ctx.bezierCurveTo(0.26, -0.33, 0.12, -0.34, 0.05, -0.43);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 1) {
    ctx.fillStyle = ball(ctx, [[0, '#ff8f8a'], [0.45, '#dd3350'], [1, '#8b1333']], 0.52, 0.08, -0.02);
    ctx.fill();
    ctx.strokeStyle = '#560a20';
    ctx.lineWidth = 0.035;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,190,190,.35)';
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    for (const x of [-0.17, 0, 0.17]) {
      ctx.moveTo(x * 0.35, -0.28);
      ctx.quadraticCurveTo(x * 0.8, 0, x * 1.25, 0.28);
    }
    ctx.stroke();
    // 底下的蒂
    ctx.fillStyle = '#4e0b1d';
    ctx.beginPath();
    ctx.ellipse(0, 0.33, 0.1, 0.045, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#c9d29a';
    for (const x of [-0.06, 0, 0.06]) {
      ctx.beginPath();
      ctx.ellipse(x, 0.325, 0.022, 0.03, 0, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = '#3d2a16';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(0, -0.36);
    ctx.lineTo(-0.03, -0.45);
    ctx.stroke();
    gloss(ctx, 0.13, -0.05, 0.13, 0.042, 1.15);
  } else {
    ctx.fillStyle = '#7fae3d';
    ctx.fill();
    ctx.strokeStyle = '#2f5416';
    ctx.lineWidth = 0.035;
    ctx.stroke();
    ctx.fillStyle = '#f7edd2';
    ctx.beginPath();
    ctx.arc(0, 0, 0.325, 0, TAU);
    ctx.fill();
    ctx.fillStyle = ball(ctx, [[0, '#ff9f98'], [0.7, '#f0686c'], [1, '#f4a69a']], 0.27, 0.05, -0.05);
    ctx.beginPath();
    ctx.arc(0, 0, 0.255, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f9dfa9';
    ctx.strokeStyle = 'rgba(120,40,40,.6)';
    ctx.lineWidth = 0.012;
    for (let k = 0; k < 15; k++) {
      const a = k * 2.4;
      const r = 0.045 + 0.047 * Math.sqrt(k) ;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r, Math.sin(a) * r, 0.025, 0.018, a, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    gloss(ctx, 0.13, -0.2, 0.09, 0.03, 0.55, 0.6);
  }
  ctx.restore();
}
