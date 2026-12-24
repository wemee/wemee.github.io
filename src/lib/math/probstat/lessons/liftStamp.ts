import { reducedMotion } from '@/lib/kit';

/** 蓋在圖上的甲上讓開。過關後還有東西可以玩，章一直壓著就看不到圖；得分欄那顆會留著 */
export function liftStamp(stage: HTMLElement): void {
  for (const stamp of stage.querySelectorAll('.stage-stamp')) {
    const gone = () => stamp.remove();
    if (reducedMotion()) gone();
    else stamp.animate([{}, { opacity: 0 }], { duration: 260, fill: 'forwards' }).finished.then(gone, gone);
  }
}
