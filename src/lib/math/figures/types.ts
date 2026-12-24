import type { Pt } from '../paper/pen';
import type { Plot, View } from '../paper/plot';

/** 一格會動的小圖。純畫圖，沒有狀態：同樣的 k、at 永遠畫出同一張 */
export interface Figure {
  view: View;
  /** 沒人碰的時候，演一趟幾秒 */
  seconds: number;
  /** 預設來回；again 是演完從頭來 */
  loop?: 'back' | 'again';
  /** 沒人碰的時候，「手」在哪裡（數學座標）。沒寫就只有 k 會動 */
  rest?(k: number): Pt;
  /** k：0～1 演到哪，滑鼠左右移就是改它　at：手的位置，沒寫 rest 的圖不要用 */
  draw(p: Plot, k: number, at: Pt): void;
}
