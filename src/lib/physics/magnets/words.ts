/** 頁面上會換的那些話 */
import { INKS } from './plate';

export type Who = 0 | 1 | 2;
const the = (who: Who) => `${INKS[who].name}的`;

export const ASK = '先押一顆，我就放手。';
export const WATCH = '它會停在哪一顆？';
export const again = (user: boolean) => `再放一次，只歪一根頭髮。${user ? '押哪顆？' : ''}`;
export const riding = (bet: Who | null, turn: 0 | 1) => (bet !== null ? `你押${INKS[bet].name}。它自己決定。` : turn ? '只歪一根頭髮，還會一樣嗎？' : WATCH);

/** 第一次 */
export function first(who: Who, bet: Who | null) {
  if (bet === null) return `停在${the(who)}。`;
  return bet === who ? `停在${the(who)}，你押中了。` : `停在${the(who)}，不是${the(bet)}。`;
}
/** 第二次，只歪一根頭髮 */
export function second(before: Who, who: Who, bet: Who | null) {
  if (bet === null) return `換成${the(who)}了。只差一根頭髮。`;
  if (bet === who) return `換成${the(who)}了，居然被你押中。`;
  return bet === before ? `換成${the(who)}了。押同一顆很合理，可惜。` : `這次停在${the(who)}。只差一根頭髮。`;
}
/** 自己拉去別的地方放 */
export const free = (who: Who) => `從你拉的地方放，停在${the(who)}。`;

export const READY = '那就每個地方都放一次。';
export const go = (count: number) => `${count} 顆，一起放手。`;
export const MAP = '顏色就是從那裡放手會停的那顆。點一格試試。';
export const told = (who: Who) => `圖說，這裡放手會停在${the(who)}。`;
export const landed = (who: Who, sec: number) => (sec < 0.05 ? `它就在${the(who)}旁邊，哪裡都去不了。` : `繞了 ${sec.toFixed(1)} 秒，真的停在${the(who)}。`);
/** 放大到同一個點旁邊，答案換人 */
export const swapped = (who: Who, sec: number) => `繞了 ${sec.toFixed(1)} 秒，這次停在${the(who)}。起點看起來沒動。`;

/** 倍率是 10 的幾次方 */
export const MAX_POWER = 5;
const TIMES = ['', '十倍', '一百倍', '一千倍', '一萬倍', '十萬倍'];
const WIDE = ['', '4.8 公分', '4.8 公釐', '0.48 公釐，六根頭髮', '0.048 公釐，比頭髮細', '0.0048 公釐'];
export const wide = (power: number) => `這一圈寬 ${WIDE[power]}`;
/** mixed：有幾成的格子跟隔壁停在不同顆；colors：圈裡有幾種顏色 */
export function closer(power: number, mixed: number, colors: number) {
  if (colors < 2) return '全是同一色，歪一點沒差。退回來，找亂的地方點。';
  if (mixed > 0.1) return `放大${TIMES[power]}，還是捲在一起。`;
  if (mixed > 0.025) return `放大${TIMES[power]}，剩下一條一條。`;
  return power < MAX_POWER ? '剩幾條乾淨的邊。點在邊上，再放大。' : `放大${TIMES[power]}，總算乾淨了。`;
}
