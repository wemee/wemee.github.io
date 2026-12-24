/** 第 3 課主圖的版面（px）：先扣掉一定要有的字、旗子和尺，剩下的高度再分給人群和隊伍。純函式，不碰畫面 */
import { CROWD } from './bayes';

export interface Field {
  /** 用小的那一套字 */
  s: boolean;
  /** 橫拿的手機：很寬、很矮，字排成一行，人群排成矮矮的長條 */
  flat: boolean;
  /** 兩排說明塞得進同一行 */
  oneRow: boolean;
  x0: number;
  x1: number;
  w: number;
  cols: number;
  rows: number;
  dx: number;
  dy: number;
  /** 人群裡的身高 */
  size: number;
  /** 旗桿多高 */
  pole: number;
  /** 第一排、最後一排的腳 */
  feet: number;
  last: number;
  facts: number;
  counts: number;
  lineTop: number;
  lineFeet: number;
  ruler: number;
}

/** 再矮也要有這麼高給人群和隊伍；紙不夠高就往下超出去，不會算出負的尺寸 */
const LEAST = 140;

/** 一開始三支旗子插在第幾個人後面：漏掉的、抓到的、冤枉的 */
const FLAGS = [1, 10, 99];
/** 一面旗子多寬。換行以後旗子可能剛好插到另一支上面，那就換個每排人數 */
const CLOTH = 34;
export const apart = (cols: number, wide: number): boolean => {
  const xs = FLAGS.map((n) => ((((n - 1) % cols) + 1) * wide) / cols);
  return Math.abs(xs[2] - xs[0]) >= CLOTH && Math.abs(xs[2] - xs[1]) >= CLOTH;
};

/** w、h 是整張紙，x0、x1 是尺的兩端 */
export function field(w: number, h: number, x0: number, x1: number): Field {
  const flat = h < 430 && w >= 540;
  const s = flat || w < 600;
  const wide = x1 - x0;
  // 桌機的字大一號，兩句最長的時候要 743px，中間還要留空
  const oneRow = wide >= (s ? 620 : 764);
  const pole = s ? 30 : 40;
  // 上到下：旗子、人群、說明、兩邊各幾個、隊伍、尺、答案
  const top = flat ? 34 : s ? 42 : 60;
  const toFacts = s ? 17 : 27;
  const toCounts = s ? (oneRow ? 23 : 43) : oneRow ? 36 : 62;
  const toLine = s ? 12 : 16;
  const toRuler = s ? 16 : 24;
  const below = s ? 60 : 84;
  const free = Math.max(h - top - toFacts - toCounts - toLine - toRuler - below, LEAST);
  const crowd = free * (flat ? 0.6 : 0.67);
  // 身高是欄寬的一倍半，人群剛好填滿這一塊
  const fill = Math.ceil(Math.sqrt((CROWD * 1.5 * wide) / crowd));
  const cols = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6, -7, 7].map((k) => fill + k).find((c) => apart(c, wide)) ?? fill;
  const rows = Math.ceil(CROWD / cols);
  const dx = wide / cols;
  const dy = Math.min(dx * 1.5, crowd / rows);
  const size = dy * 1.06;
  const feet = top + size;
  const last = feet + (rows - 1) * dy;
  const facts = last + toFacts;
  const counts = facts + toCounts;
  const lineTop = counts + toLine;
  const ruler = Math.max(h - below, lineTop + free - crowd + toRuler);
  return { s, flat, oneRow, x0, x1, w: wide, cols, rows, dx, dy, size, pole, feet, last, facts, counts, lineTop, lineFeet: ruler - toRuler, ruler };
}

/** 隊伍排幾列：人越少站得越大，左右剛好填滿尺，紅藍的交界就指著百分比 */
export function rank(n: number, { w, lineTop, lineFeet }: Pick<Field, 'w' | 'lineTop' | 'lineFeet'>): { rows: number; h: number } {
  const room = Math.max(lineFeet - lineTop, 24);
  let best = { rows: 1, h: 0 };
  for (let rows = 1; rows <= 14; rows++) {
    const h = Math.min((w * rows * 1.5) / Math.max(n, 1), room / (1 + (rows - 1) * 0.86));
    if (h > best.h) best = { rows, h };
  }
  return { ...best, h: Math.min(best.h, 112) };
}
