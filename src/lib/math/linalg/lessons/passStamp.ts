/** 甲上蓋在哪：兩課都只蓋在圖的空地上，手一動就收，得分欄還有一顆 */
import type { Pt } from '../../paper/pen';

/** notes.ts 的 thump() 蓋的那顆，整張小畫布的邊長。章的圓比它再小一圈 */
export const stampSize = (stageWidth: number): number => Math.ceil(Math.min(stageWidth * 0.16, 84) * 2.4);

export const unstamp = (stage: HTMLElement): void => stage.querySelectorAll('.stage-stamp').forEach((el) => el.remove());

/** 四種鐘合起來，軸心以下佔到的地方：[左右各幾個半徑, 往下幾個半徑]。鐘殼、腳、咕咕鐘的松果 */
const BODY = [[1.26, 1.26], [0.98, 1.46], [0.54, 2.28]] as const;
const GAP = 4;

export interface Room {
  w: number;
  h: number;
  /** 紙邊的右緣 */
  left: number;
  /** 左下角的架子、右下角的按鈕，各從底下佔掉多高 */
  shelf: number;
  button: number;
  /** 鐘的軸心與錶面半徑 */
  o: Pt;
  r: number;
  /** 紅針尖 */
  red: Pt;
}

/** 特徵向量的章：右下或左下，不碰鐘、架子和按鈕；紅針剛好指著那邊就換一邊。地方小就蓋小一點 */
export function stampSpot({ w, h, left, shelf, button, o, r, red }: Room): { x: number; y: number; size: number } {
  const fit = (right: boolean) => {
    for (let size = stampSize(w); ; size--) {
      const R = size / 2;
      const c: Pt = [right ? w - GAP - R : left + GAP + R, h - (right ? button : shelf) - R];
      // 上面是算式和靜音鈕
      const clear = c[1] - R > 62 && BODY.every(([a, b]) => Math.hypot(Math.max(Math.abs(c[0] - o[0]) - a * r, 0), Math.max(c[1] - o[1] - b * r, 0)) > R + GAP);
      if (clear || size < 60) return { x: c[0] - R, y: c[1] - R, size, hit: Math.hypot(c[0] - red[0], c[1] - red[1]) < R + 14 };
    }
  };
  const [a, b] = [fit(true), fit(false)];
  const { x, y, size } = a.hit && !b.hit ? b : a;
  return { x, y, size };
}
