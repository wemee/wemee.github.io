/** 這個模組八堂共用的語言：往前算是藍的往右流，倒著算梯度是橘的往左流。 */
import { INK } from '../colors';
import type { Ctx } from '../plot';

export const FORWARD = INK.blue;
export const BACKWARD = INK.orange;

/** 梯度那顆亮點，拖一條尾巴。at(0) 是尾巴尖端、at(1) 是頭 */
export function comet(ctx: Ctx, at: (t: number) => readonly [number, number], r: number, color: string = BACKWARD) {
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const [x, y] = at(t);
    ctx.globalAlpha = i === 14 ? 1 : t * t * 0.45;
    ctx.beginPath();
    ctx.arc(x, y, r * (0.25 + 0.75 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 印數字：整數就不帶小數點，負號用真的負號 */
export const show = (v: number, digits = 2): string => {
  const s = Number(v.toFixed(digits)).toString();
  return s.replace('-', '−');
};
