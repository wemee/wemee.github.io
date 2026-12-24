/** 頁面上會換來換去的字。字體只下載用得到的那幾個，所以全部集中在這裡 */
export interface Line {
  main: string;
  sub: string;
}

export const LINES = {
  /** 還沒有人碰 */
  start: { main: '地圖上每一點，都有自己的一張圖。', sub: '拿火柴在地圖上走走看。' },
  whole: { main: '黑色裡面，全都連成一塊。', sub: '往外走，越過邊緣試試。' },
  crack: { main: '它從正中間裂開了。', sub: '裂成兩半，每一半再裂成兩半。' },
  dust: { main: '碎成灰，沒有兩粒連在一起。', sub: '走回黑色裡，它會長回來。' },
  heal: { main: '又長回一整塊。', sub: '0 又跑不掉了，火也回來了。' },
  thread: { main: '連著，可是沒有肉，只剩一根線。', sub: '再歪一點點，多半就斷了。' },
  unsure: { main: '太靠近邊緣，看不準。', sub: '走了三千步還沒跑掉，先當它跑不掉。' },
} satisfies Record<string, Line>;

export type Say = keyof typeof LINES;

/** 裂到第幾層 → 右下角那個數字。k 是半途：0～1 是兩塊，1～2 是四塊 */
export function pieces(k: number): string {
  if (k < 0) return '1';
  const count = 2 ** (Math.floor(k) + 1);
  return count > 1e7 ? '' : count.toLocaleString('en-US');
}

export const COUNT = { unit: '塊', forever: '數不完', stays: '0 一直沒跑掉', leaves: (steps: number) => `0 走 ${steps} 步就跑掉` };

/** 地圖上的地名，都是大家真的在叫的：Douady's rabbit、seahorse valley、elephant valley、airplane、dendrite */
export const PLACES = [
  // at 是字寫在哪裡：找一塊沒燒到的紙，再拉一條線過去
  { name: '兔子', x: -0.1226, y: 0.7449, at: [-0.66, 0.99] },
  { name: '樹枝', x: 0, y: 1, at: [0.36, 1.13] },
  { name: '海馬谷', x: -0.7453, y: 0.1127, at: [-1.04, 0.63] },
  { name: '大象谷', x: 0.2925, y: 0.0149, at: [0.64, 0.24] },
  { name: '飛機', x: -1.7549, y: 0, at: [-1.76, 0.33] },
] as const;
