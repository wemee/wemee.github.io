/** 黑板、木框、粉筆溝，還有上面會動的小東西：手臂、粉筆、板擦。純繪圖 */
import { trim, WRIST, type Reach } from '@/lib/digits/reach';
import { createRng } from '@/lib/kit';
import { INK, YELLOW } from './_crew';
import { CHALK } from './_chalk';

type Ctx = CanvasRenderingContext2D;
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Plan {
  /** 整塊板含木框 */
  board: Rect;
  /** 木框多寬、下面粉筆溝多高 */
  frame: number;
  ledge: number;
  /** 寫字的那一格，四個角會畫記號 */
  slate: Rect | null;
  /** 三片板子接起來的縫（x），手機沒有 */
  seams: number[];
}

const WOOD = '#dba362';
const WOOD_LIGHT = '#eec185';
const WOOD_DARK = '#b0743a';
const SLATE = '#24362f';

export function drawBoard(ctx: Ctx, { board, frame, ledge, slate, seams }: Plan) {
  const { x, y, w, h } = board;
  const inner = { x: x + frame, y: y + frame, w: w - frame * 2, h: h - frame - ledge };
  // 影子硬硬地落在右下，和工具牆上的東西同一個太陽
  ctx.fillStyle = 'rgba(28,26,43,.13)';
  ctx.fillRect(x + 9, y + 9, w, h);

  ctx.fillStyle = WOOD;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = WOOD_LIGHT;
  ctx.fillRect(x, y, w, Math.max(2, frame * 0.2));
  ctx.fillStyle = WOOD_DARK;
  ctx.fillRect(x, y + frame * 0.2, frame * 0.18, h - frame * 0.2);
  ctx.fillRect(x + w - frame * 0.18, y, frame * 0.18, h);
  // 木紋，隨便幾條就夠
  const rng = createRng(3);
  ctx.strokeStyle = WOOD_DARK;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1;
  for (let i = 0; i < w / 60; i++) {
    const gx = x + rng.next() * w;
    const gy = y + frame * (0.35 + rng.next() * 0.5);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(Math.min(x + w, gx + 30 + rng.next() * 90), gy + 0.5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#16231e';
  ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
  ctx.fillStyle = SLATE;
  ctx.fillRect(inner.x + 3, inner.y + 4, inner.w - 3, inner.h - 4);

  ctx.save();
  ctx.beginPath();
  ctx.rect(inner.x + 3, inner.y + 4, inner.w - 3, inner.h - 4);
  ctx.clip();
  // 沒擦乾淨的粉筆灰。一層一層變窄的弧疊起來，邊緣才是糊的
  ctx.lineCap = 'round';
  ctx.strokeStyle = CHALK;
  for (let i = 0; i < 16; i++) {
    const cx = inner.x + rng.next() * inner.w;
    const cy = inner.y + rng.next() * inner.h;
    const r = 90 + rng.next() * 190;
    const from = rng.next() * 6;
    const sweep = 0.4 + rng.next() * 0.9;
    const wide = 40 + rng.next() * 60;
    ctx.globalAlpha = 0.004 + rng.next() * 0.0045;
    for (let k = 0; k < 9; k++) {
      ctx.lineWidth = wide * (1 - k / 10);
      ctx.beginPath();
      ctx.arc(cx, cy, r, from + k * 0.01, from + sweep - k * 0.02);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  for (const sx of seams) {
    ctx.fillStyle = 'rgba(0,0,0,.42)';
    ctx.fillRect(sx - 1.5, inner.y, 3, inner.h);
    ctx.fillStyle = 'rgba(246,244,234,.13)';
    ctx.fillRect(sx + 1.5, inner.y, 1.5, inner.h);
  }
  ctx.restore();

  // 寫字的四個角
  if (slate) corners(ctx, slate);

  // 粉筆溝：上面是平台，前面是木板
  const top = y + h - ledge;
  if (ledge <= frame) {
    ctx.fillStyle = WOOD_DARK;
    ctx.fillRect(x, y + h - frame * 0.2, w, frame * 0.2);
    return;
  }
  ctx.fillStyle = '#8a5626';
  ctx.fillRect(x, top, w, 3);
  ctx.fillStyle = WOOD_LIGHT;
  ctx.fillRect(x - frame * 0.35, top + 3, w + frame * 0.7, ledge * 0.24);
  ctx.fillStyle = WOOD;
  ctx.fillRect(x - frame * 0.35, top + 3 + ledge * 0.24, w + frame * 0.7, ledge * 0.76 - 3);
  ctx.fillStyle = WOOD_DARK;
  ctx.fillRect(x - frame * 0.35, y + h - 4, w + frame * 0.7, 4);
}

function corners(ctx: Ctx, slate: Rect) {
  const arm = slate.w * 0.055;
  const pad = slate.w * 0.035;
  ctx.strokeStyle = CHALK;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const cx = slate.x + (sx ? slate.w - pad : pad);
    const cy = slate.y + (sy ? slate.h - pad : pad);
    ctx.moveTo(cx + (sx ? -arm : arm), cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + (sy ? -arm : arm));
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * 橡皮手臂，照著 reach() 給的路走，grown 是伸出去多少（0–1）。
 * 平常是一根食指往下指；grip 是抓著東西，不伸指頭。
 */
export function drawArm(ctx: Ctx, { curve, tilt }: Reach, size: number, grown = 1, grip = false) {
  const points = trim(curve, grown);
  const line = () => {
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](points[i], points[i + 1]);
    ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = size * 0.72;
  line();
  ctx.strokeStyle = YELLOW;
  ctx.lineWidth = size * 0.42;
  line();
  // 手：袖口、拳頭、一根食指往下指
  const [x, y] = points.slice(-2);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.translate(0, size * WRIST);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = INK;
  ctx.lineWidth = size * 0.14;
  const part = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x * size, y * size, w * size, h * size, r * size);
    ctx.fill();
    ctx.stroke();
  };
  part(0.3, -1.42, 0.34, 0.6, 0.17); // 大拇指
  part(-0.52, -1.72, 1, 1.02, 0.4);
  if (grip) for (const i of [0, 1, 2]) part(-0.46 + i * 0.3, -1.12, 0.29, 0.5, 0.13);
  else {
    part(-0.42, -1.1, 0.42, 1.12, 0.21); // 食指
    part(-0.02, -1.05, 0.27, 0.42, 0.13);
    part(0.22, -1.08, 0.25, 0.38, 0.12);
  }
  part(-0.42, -1.92, 0.84, 0.32, 0.12); // 袖口
  ctx.restore();
}

/** 要補的那一筆：虛線框出來，裡面淡淡的黃 */
export function drawGhost(ctx: Ctx, ax: number, ay: number, bx: number, by: number, width: number, phase: number) {
  ctx.save();
  ctx.lineCap = 'round';
  const angle = Math.atan2(by - ay, bx - ax);
  const r = width / 2;
  ctx.beginPath();
  ctx.arc(bx, by, r, angle - Math.PI / 2, angle + Math.PI / 2);
  ctx.arc(ax, ay, r, angle + Math.PI / 2, angle + Math.PI * 1.5);
  ctx.closePath();
  ctx.fillStyle = YELLOW;
  ctx.globalAlpha = 0.24;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = YELLOW;
  ctx.lineWidth = Math.max(2, width * 0.12);
  ctx.setLineDash([width * 0.32, width * 0.36]);
  ctx.lineDashOffset = -phase * width;
  ctx.stroke();
  ctx.restore();
}

/** 粉筆。尖端在 (x, y)，往右下躺 */
export function drawStick(ctx: Ctx, x: number, y: number, size: number, down: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.62 + (down ? 0.06 : 0));
  if (!down) ctx.translate(0, size * 0.12);
  const w = size * 0.26;
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.beginPath();
  ctx.roundRect(-w * 0.3, 3, w, size * 0.96, w * 0.2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(-w * 0.28, 0);
  ctx.lineTo(w * 0.28, 0);
  ctx.lineTo(w / 2, w * 0.34);
  ctx.lineTo(w / 2, size);
  ctx.lineTo(-w / 2, size);
  ctx.lineTo(-w / 2, w * 0.34);
  ctx.fill();
  ctx.fillStyle = '#cfccc0';
  ctx.fillRect(w * 0.18, w * 0.4, w * 0.32, size - w * 0.4);
  ctx.fillStyle = YELLOW;
  ctx.fillRect(-w * 0.56, size * 0.46, w * 1.12, size * 0.58);
  ctx.fillStyle = 'rgba(28,26,43,.2)';
  ctx.fillRect(w * 0.2, size * 0.46, w * 0.36, size * 0.58);
  ctx.restore();
}

/** 板擦，中心在 (x, y) */
export function drawEraser(ctx: Ctx, x: number, y: number, size: number, tilt = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const w = size;
  const h = size * 0.44;
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.fillRect(-w / 2 + 5, -h / 2 + 6, w, h);
  ctx.fillStyle = '#cfccc0';
  ctx.fillRect(-w / 2 + 2, h * 0.1, w - 4, h * 0.42);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h * 0.68, 4);
  ctx.fill();
  ctx.fillStyle = YELLOW;
  ctx.fillRect(-w / 2, -h * 0.02, w, h * 0.12);
  ctx.restore();
}
