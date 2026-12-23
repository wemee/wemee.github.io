/** 模組的現場縮圖：一個會畫自己的函式。t 是秒，只會往前走；跳著給也要能畫 */
export type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void;

export interface Thumb {
  /** 寬 / 高，桌機與手機 */
  ratio: number;
  /** 這張圖是什麼，報讀器用 */
  alt: string;
  /** 從第幾秒開始播，讓第一眼就有東西看。預設 0 */
  start?: number;
  make(): Paint | Promise<Paint>;
}
