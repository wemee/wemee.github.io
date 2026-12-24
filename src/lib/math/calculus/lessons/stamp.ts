/** 甲上先蓋在圖上慶祝，幾秒後讓開：過關的人會繼續玩，章不可以壓在數字和抓點上。得分欄那一顆會留著 */
import { reducedMotion } from '@/lib/kit';
import type { Pt } from '@/lib/math/paper';

/** 章在圖上留多久（ms） */
export const STAY = 2400;

/** 過關的當下叫。at 是章的中心（px），挑一塊沒有東西的地方；地方小就用 scale 蓋小一點 */
export function liftStamp(stage: HTMLElement, [x, y]: Pt, scale = 1): void {
  const stamp = document.querySelector<HTMLElement>('.stage-stamp');
  if (!stamp) return;
  // 骨架把章蓋在第一張圖上，挑戰可能在第二張
  if (stamp.parentElement !== stage) stage.append(stamp);
  Object.assign(stamp.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto', translate: '-50% -50%', scale: `${scale}` });
  setTimeout(() => {
    if (reducedMotion()) return stamp.remove();
    stamp.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards' }).onfinish = () => stamp.remove();
  }, STAY);
}
