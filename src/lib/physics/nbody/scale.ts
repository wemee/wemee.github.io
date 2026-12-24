/** 把差距講成人話。8 字放大到 170 公尺寬，一單位就是 79 公尺，百萬分之一剛好是一根頭髮 */
const METRES = 170 / 2.16;

/** [到幾公尺為止, 像什麼]。交界取前後兩樣東西的中間（對數） */
const THINGS: [number, string][] = [
  [0.0003, '一根頭髮'], // 0.08 公釐
  [0.0025, '一條鉛筆芯'], // 0.7 公釐
  [0.025, '一片指甲'], // 1 公分
  [0.25, '一個手掌'], // 8 公分
  [2.5, '一大步'], // 80 公分
  [15, '一台小巴'], // 7 公尺
  [60, '一座籃球場'], // 28 公尺
  [220, '整個 8 字'],
  [Infinity, '好幾個 8 字'],
];

export const likeness = (distance: number): string => THINGS.find(([limit]) => distance * METRES < limit)![1];

/** 0.000 001 → 前面的零和後面的數字分開，畫面上零是暗的，看得到數字往左爬 */
export function digits(distance: number): [zeros: string, rest: string] {
  const text = distance.toFixed(6).replace(/(\d{3})$/, ' $1');
  const at = text.search(/[1-9]/);
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at)];
}

/** 從伸手到分家，平均幾秒放大十倍；還沒分家回 null */
export function tenfold(spreads: readonly number[], from: number, to: number): number | null {
  const a = spreads[from];
  const b = spreads[to];
  if (!a || !b || b <= a || to <= from) return null;
  return (to - from) / 60 / Math.log10(b / a);
}
