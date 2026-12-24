/** 頁面上那張成績單：建置時從資料現算，測試也拿它對文章裡的說法 */
import { COAST } from './coast.data';
import { decode } from './codec';
import { dimension, measure, ringOf, type Pt, type Reading } from './walk';

const KM = ([x, y]: Pt): Pt => [x / 1000, y / 1000];
const RULERS = [64, 32, 16, 8, 4, 2, 1, 0.5, 0.25, 0.125];

export function report() {
  const [taiwan, penghu] = (['taiwan', 'penghu'] as const).map((id) => {
    const ring = ringOf(decode(COAST[id].main).map(KM));
    // 澎湖本島東西不到 16 公里，8 公里的尺跨兩步就過頭了
    return RULERS.filter((r) => id === 'taiwan' || r <= 4).map((r) => measure(ring, r));
  });
  const within = (rows: Reading[], short: number, long: number) => rows.filter((r) => r.ruler >= short && r.ruler <= long);
  const grow = (rows: Reading[]) => {
    const part = within(rows, 0.125, 2);
    return Math.round((part[part.length - 1].mean / part[0].mean - 1) * 100);
  };
  return {
    taiwan, penghu,
    /** 尺從 2 公里剪到 125 公尺，多了幾 % */
    more: { taiwan: grow(taiwan), penghu: grow(penghu) },
    D: {
      taiwan: dimension(within(taiwan, 0.125, 2)).D,
      penghu: dimension(within(penghu, 0.125, 2)).D,
      long: dimension(within(taiwan, 4, 64)).D,
    },
  };
}
