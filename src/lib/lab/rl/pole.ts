/** 平衡台：企鵝站在小車上，頭頂著桿子。01、03、04 都用。 */
import { X_LIMIT, type Pole } from '../cartpole';
import { INK } from '../colors';
import type { Ctx } from '../plot';
import { penguin, type Pose } from './penguin';

export interface PoleLook {
  /** 軌道中心與地板（px） */
  cx: number;
  floor: number;
  /** 一公尺幾 px */
  u: number;
  pose?: Pose;
  /** 車子的顏色：你在推的時候是黃的 */
  cart?: string;
  pole?: string;
  /** 這一步往哪邊推，畫在車子旁邊 */
  push?: -1 | 0 | 1;
  pushColor?: string;
  /** 省略軌道（一次畫很多隻時） */
  bare?: boolean;
}

/** 桿子倒平時，從車子中間往旁邊伸多遠（公尺，含半根桿子的粗細） */
export const REACH = 1.04;

/**
 * 車子在 x 公尺時，畫在離中間幾 px 的地方。half 是中間到邊緣幾 px，rate 是中間那一段照幾成的比例走。
 * 越靠近邊緣，鏡頭跟得越緊，車子、企鵝和倒下的桿子才不會被切掉。
 *   cx: middle + carAt(x, u, half) - x * u      // drawPole 的 cx 是軌道中心
 */
export function carAt(x: number, u: number, half: number, rate = 1): number {
  const most = half - REACH * u;
  return most * Math.tanh((x * u * rate) / most);
}

export const between = (a: Pole, b: Pole, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Pole;

export function drawPole(ctx: Ctx, s: Pole, { cx, floor, u, pose, cart = INK.dim, pole = INK.orange, push = 0, pushColor = INK.orange, bare }: PoleLook) {
  const x = cx + s[0] * u;
  const wheel = u * 0.075;
  const top = floor - wheel * 1.5 - u * 0.09;
  const tall = u * 0.42;

  if (!bare) {
    ctx.fillStyle = INK.line;
    ctx.fillRect(cx - X_LIMIT * u - u * 0.18, floor, X_LIMIT * u * 2 + u * 0.36, Math.max(2, u * 0.018));
    ctx.fillStyle = INK.faint;
    for (const side of [-1, 1]) ctx.fillRect(cx + side * X_LIMIT * u - 1, floor - u * 0.09, 2, u * 0.18);
  }

  if (push) {
    // 推的方向：車尾三條風
    ctx.strokeStyle = pushColor;
    ctx.lineWidth = Math.max(1.5, u * 0.022);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [dy, len] of [[-0.02, 0.17], [0.045, 0.26], [0.11, 0.14]]) {
      const from = x - push * u * 0.36;
      ctx.moveTo(from, top + dy * u);
      ctx.lineTo(from - push * len * u, top + dy * u);
    }
    ctx.stroke();
  }

  ctx.fillStyle = cart;
  ctx.beginPath();
  ctx.roundRect(x - u * 0.28, top, u * 0.56, u * 0.09, u * 0.02);
  ctx.fill();
  ctx.fillStyle = INK.faint;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + side * u * 0.17, floor - wheel, wheel, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = INK.bg;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + side * u * 0.17, floor - wheel, wheel * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  penguin(ctx, x, top + u * 0.004, tall, pose);

  ctx.save();
  ctx.translate(x, top - tall * 0.985);
  ctx.rotate(s[2]);
  ctx.fillStyle = pole;
  ctx.beginPath();
  ctx.roundRect(-u * 0.032, -u, u * 0.064, u, u * 0.032);
  ctx.fill();
  ctx.restore();
}

/** 遊戲在 12 度就喊停，但桿子還是會倒下去。t 是喊停後幾秒 */
export const toppled = (angle: number, t: number) => Math.sign(angle || 1) * Math.min(1.75, Math.abs(angle) + t * t * 9);
