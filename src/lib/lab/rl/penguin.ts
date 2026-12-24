/**
 * 這一軌的主角：八堂課裡的 agent 都是這隻企鵝。
 *   penguin(ctx, x, y, 80, { turn: 1, wings: 0.6, t });     // (x, y) 是兩腳中間的地面，80 是身高 px
 * 純函式，姿勢都從參數來；動畫自己把參數隨時間改。
 */
import { INK } from '../colors';
import type { Ctx } from '../plot';

export interface Pose {
  /** 臉朝哪邊：-1 左、0 正面、1 右。中間值會慢慢轉過去 */
  turn?: number;
  /** 背對我們（往上走） */
  back?: boolean;
  /** 翅膀張多開，0 貼著身體、1 平舉、1.6 舉高。給兩個數字就左右分開 */
  wings?: number | [number, number];
  /** 身體歪幾度（弧度），繞著腳 */
  lean?: number;
  /** 蹲下去多少（0～1），配合跳起來用 */
  squash?: number;
  /** 兩隻腳各抬多高（px 的比例，0～1） */
  steps?: [number, number];
  eyes?: 'open' | 'shut' | 'dizzy' | 'happy' | 'wide' | 'covered';
  beak?: number;
  /** 眼睛往上看多少（-1～1） */
  look?: number;
}

export const COAT = '#4b8296';
const COAT_DARK = '#366677';
const BELLY = '#fdf6e3';
const BEAK = INK.orange;
const PUPIL = '#04222b';

export function penguin(ctx: Ctx, x: number, y: number, size: number, pose: Pose = {}) {
  const { turn = 0, back = false, wings = 0, lean = 0, squash = 0, steps = [0, 0], eyes = 'open', beak = 0, look = 0 } = pose;
  const [wl, wr] = Array.isArray(wings) ? wings : [wings, wings];
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean);
  ctx.scale(u * (1 + squash * 0.18), u * (1 - squash * 0.2));
  ctx.lineJoin = ctx.lineCap = 'round';

  // 腳
  ctx.fillStyle = BEAK;
  for (const [side, lift] of [[-1, steps[0]], [1, steps[1]]]) {
    ctx.beginPath();
    ctx.ellipse(side * 15 + turn * 5, -3 - lift * 9, 13, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 尾巴
  ctx.fillStyle = COAT_DARK;
  ctx.beginPath();
  ctx.moveTo(-turn * 24 - 8, -18);
  ctx.quadraticCurveTo(-turn * 46, -8, -turn * 40, -5);
  ctx.quadraticCurveTo(-turn * 20, -4, -turn * 12 + 8, -12);
  if (Math.abs(turn) > 0.25) ctx.fill(); // 正面看不到尾巴

  const flipper = (side: number, open: number) => {
    ctx.save();
    ctx.translate(side * (31 - Math.abs(turn) * 5) - turn * 4, -56);
    ctx.rotate(-side * (0.12 + open * 1.35));
    ctx.fillStyle = COAT_DARK;
    ctx.beginPath();
    ctx.moveTo(-side * 4, -7);
    ctx.bezierCurveTo(side * 12, -6, side * 13, 20, side * 4, 34);
    ctx.bezierCurveTo(-side * 3, 32, -side * 8, 12, -side * 4, -7);
    ctx.fill();
    ctx.restore();
  };
  flipper(-1, wl);
  flipper(1, wr);

  // 身體和頭是同一顆蛋
  ctx.fillStyle = COAT;
  ctx.beginPath();
  ctx.moveTo(0, -100);
  ctx.bezierCurveTo(22, -100, 26, -84, 29, -67);
  ctx.bezierCurveTo(33, -45, 44, -4, 18, -3);
  ctx.lineTo(-18, -3);
  ctx.bezierCurveTo(-44, -4, -33, -45, -29, -67);
  ctx.bezierCurveTo(-26, -84, -22, -100, 0, -100);
  ctx.fill();
  if (back) return void ctx.restore();

  // 白肚子和臉：跟著轉頭往旁邊移
  const shift = turn * 9;
  ctx.fillStyle = BELLY;
  ctx.beginPath();
  ctx.moveTo(shift, -84);
  ctx.bezierCurveTo(shift + 6, -92, shift + 21, -90, shift + 19 - Math.max(0, turn) * 3, -74);
  ctx.bezierCurveTo(shift + 18, -64, shift + 14, -61, shift + 17 - Math.max(0, turn) * 3, -52);
  ctx.bezierCurveTo(28 + shift * 0.3, -30, 26 + shift * 0.3, -6, shift * 0.6, -6);
  ctx.bezierCurveTo(-26 + shift * 0.3, -6, -28 + shift * 0.3, -30, shift - 17 - Math.min(0, turn) * 3, -52);
  ctx.bezierCurveTo(shift - 14, -61, shift - 18, -64, shift - 19 - Math.min(0, turn) * 3, -74);
  ctx.bezierCurveTo(shift - 21, -90, shift - 6, -92, shift, -84);
  ctx.fill();

  const side = Math.abs(turn);
  const fx = turn * 15;
  const fy = -76 - look * 3;
  ctx.fillStyle = ctx.strokeStyle = PUPIL;
  ctx.lineWidth = 2.8;
  for (const eye of [-1, 1]) {
    // 幾乎全側面時，遠的那隻眼睛就看不到了
    if (side > 0.8 && eye * turn > 0) continue;
    const ex = fx + eye * (9.5 - side * 1.5);
    ctx.beginPath();
    if (eyes === 'open' || eyes === 'wide') {
      ctx.arc(ex, fy, eyes === 'wide' ? 4.4 : 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(ex + 1 + turn * 0.6, fy - 1.2, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PUPIL;
    } else if (eyes === 'shut') {
      ctx.moveTo(ex - 3.6, fy);
      ctx.lineTo(ex + 3.6, fy);
      ctx.stroke();
    } else if (eyes === 'happy') {
      ctx.arc(ex, fy + 2, 3.8, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (eyes === 'dizzy') {
      ctx.moveTo(ex - 3, fy - 3);
      ctx.lineTo(ex + 3, fy + 3);
      ctx.moveTo(ex + 3, fy - 3);
      ctx.lineTo(ex - 3, fy + 3);
      ctx.stroke();
    }
  }
  // 嘴：側面時伸出臉外面
  ctx.save();
  if (turn < 0) ctx.scale(-1, 1);
  const bx = side * 26;
  ctx.fillStyle = BEAK;
  ctx.beginPath();
  ctx.moveTo(bx - 6.5, fy + 5);
  ctx.quadraticCurveTo(bx + side * 4, fy + 1.5, bx + 6.5, fy + 5);
  ctx.quadraticCurveTo(bx + side * 14, fy + 9, bx + side * 13, fy + 11);
  ctx.quadraticCurveTo(bx - side * 2, fy + 11 - side, bx - 6.5, fy + 5);
  ctx.fill();
  if (beak > 0) {
    ctx.fillStyle = '#b8481c';
    ctx.beginPath();
    ctx.moveTo(bx - 4, fy + 8.5);
    ctx.quadraticCurveTo(bx + side * 5, fy + 10 + beak * 9, bx + 4, fy + 8.5);
    ctx.fill();
  }
  ctx.restore();

  if (eyes === 'covered') {
    // 蒙著眼：亂按的那隻
    ctx.fillStyle = INK.red;
    ctx.beginPath();
    ctx.moveTo(-27, fy - 6);
    ctx.quadraticCurveTo(fx, fy - 9, 27, fy - 6);
    ctx.lineTo(28, fy + 4);
    ctx.quadraticCurveTo(fx, fy + 2, -28, fy + 4);
    ctx.fill();
  }
  ctx.restore();
}
