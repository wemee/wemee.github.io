/**
 * 口味地圖：每一盤小吃是一枝從白開水（原點）出發的箭頭，[鹹, 重口味]，負的是甜、清爽。
 * 內積、餘弦、名次都在這裡算，不碰畫面。
 *
 * 位置是示意，不是調查資料。但擺法是算過的（taste.test.ts 守著）：
 * 茶葉蛋在別盤圍起來的圈子裡，用內積永遠不會第一；任兩盤的方向至少差 18 度，拉到同一個圓上才不會疊在一起。
 */
import type { Pt } from '../paper/pen';

export type FoodId =
  | 'tofu' | 'hotpot' | 'oyster' | 'balls' | 'boba' | 'tanghulu' | 'wheel' | 'ice'
  | 'douhua' | 'melon' | 'clam' | 'cuke' | 'egg' | 'rice' | 'chicken' | 'water';

export interface Food {
  id: FoodId;
  name: string;
  at: Pt;
}

export const WATER = 0;
export const FOODS: readonly Food[] = [
  { id: 'water', name: '白開水', at: [0, 0] },
  { id: 'tofu', name: '臭豆腐', at: [3, 3.5] },
  { id: 'hotpot', name: '麻辣鍋', at: [1.5, 4] },
  { id: 'oyster', name: '蚵仔煎', at: [0, 2] },
  { id: 'balls', name: '地瓜球', at: [-1.5, 3.5] },
  { id: 'boba', name: '珍奶', at: [-3, 3] },
  { id: 'tanghulu', name: '糖葫蘆', at: [-4.5, 1.5] },
  { id: 'wheel', name: '車輪餅', at: [-2.5, 0] },
  { id: 'ice', name: '芒果冰', at: [-4, -2] },
  { id: 'douhua', name: '豆花', at: [-2, -2] },
  { id: 'melon', name: '西瓜', at: [-1.5, -4] },
  { id: 'clam', name: '蛤蜊湯', at: [1.5, -3.5] },
  { id: 'cuke', name: '小黃瓜', at: [3, -3] },
  { id: 'egg', name: '茶葉蛋', at: [1.5, -0.5] },
  { id: 'rice', name: '滷肉飯', at: [3, 0] },
  { id: 'chicken', name: '鹹酥雞', at: [4, 2] },
];

export const dot = (a: Pt, b: Pt): number => a[0] * b[0] + a[1] * b[1];
export const long = (a: Pt): number => Math.hypot(a[0], a[1]);

/** 餘弦相似度。零向量沒有方向，所以也沒有這個分數，不要硬給一個 0 */
export function cosine(a: Pt, b: Pt): number | null {
  const size = long(a) * long(b);
  return size < 1e-9 ? null : Math.min(Math.max(dot(a, b) / size, -1), 1);
}

/** b 落在 a 這個方向上的影子有多長，在背後就是負的 */
export const shadow = (a: Pt, b: Pt): number => dot(a, b) / long(a);

/** 大家都拉到這麼遠（口味地圖的格子數） */
export const RING = 3.6;

/** 拉到一半的位置：每一盤沿著自己的方向滑，方向不變。白開水沒有方向，留在原地 */
export function placed(at: Pt, pull: number): Pt {
  const r = long(at);
  if (!r) return at;
  const k = (r + (RING - r) * pull) / r;
  return [at[0] * k, at[1] * k];
}

/**
 * 三角板從遠處沿著箭頭的反方向推進來，依序碰到誰。
 * 每一盤一樣大，盤緣碰到的先後就是圓心影子的大小；箭頭的長度大家都乘一樣，所以也就是內積的大小。
 */
export function ranking(a: Pt, pull = 0): number[] {
  return FOODS.map((_, i) => i)
    // 大家都站到圓上以後，沒有方向的不能比
    .filter((i) => pull < 1 || i !== WATER)
    .sort((i, j) => dot(a, placed(FOODS[j].at, pull)) - dot(a, placed(FOODS[i].at, pull)) || i - j);
}

/** 和 b 垂直的兩個方向裡，離 a 近的那個，長度不變 */
export function square(a: Pt, b: Pt): Pt {
  const k = long(a) / long(b);
  const turn: Pt = [-b[1] * k, b[0] * k];
  return dot(turn, a) >= 0 ? turn : [-turn[0], -turn[1]];
}

/** 兩枝箭頭夾幾度，0～180 */
export const degrees = (a: Pt, b: Pt): number => (Math.acos(cosine(a, b) ?? 1) * 180) / Math.PI;

/** 方向差在這麼多度以內，都還算同一個方向 */
const SAME_WAY = 20;
/** 長度差到這麼多倍，才看得出分數變大變小 */
const PULLED = 1.2;

/**
 * 箭頭拉長或縮短了沒。看的是手，不是箭頭：已經拉到最長還往外拉，也算拉過。
 * 一次只挪一點點會累積；轉到別的方向就重新算，那是換口味，不是變餓。
 */
export function createStretch(at: Pt) {
  let from = at;
  let low = long(at);
  let high = low;
  let turned = false;
  return {
    /** 抓起箭頭的時候叫，tip 是箭頭現在的尖端 */
    grab(tip: Pt): void {
      turned = false;
      if (degrees(from, tip) <= SAME_WAY) return;
      from = tip;
      low = high = long(tip);
    },
    /** 手到了 hand。拉得夠多就回傳 true */
    move(hand: Pt): boolean {
      turned ||= degrees(from, hand) > SAME_WAY;
      if (turned) return false;
      low = Math.min(low, long(hand));
      high = Math.max(high, long(hand));
      return high >= low * PULLED;
    },
  };
}
