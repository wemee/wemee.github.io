/**
 * 九宮格的地圖與位元工具。格子 0～80；候選數用 9 個位元，1 在最低位。
 * 單位編號：0～8 橫的「列」、9～17 直的「行」、18～26 九宮格的「宮」。
 */
export const ALL = 511;
export const bit = (digit: number) => 1 << (digit - 1);
export const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export const rowOf = (cell: number) => Math.floor(cell / 9);
export const colOf = (cell: number) => cell % 9;
export const boxOf = (cell: number) => Math.floor(cell / 27) * 3 + Math.floor((cell % 9) / 3);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const CELLS = range(81);

export const UNITS: number[][] = [
  ...range(9).map((r) => CELLS.filter((c) => rowOf(c) === r)),
  ...range(9).map((k) => CELLS.filter((c) => colOf(c) === k)),
  ...range(9).map((b) => CELLS.filter((c) => boxOf(c) === b)),
];
export const unitsOf = (cell: number) => [rowOf(cell), 9 + colOf(cell), 18 + boxOf(cell)];
/** 同列、同行或同宮的 20 格 */
export const PEERS: number[][] = CELLS.map((c) => CELLS.filter((o) => o !== c && unitsOf(o).some((u) => unitsOf(c).includes(u))));
export const sees = (a: number, b: number) =>
  a !== b && (rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b));

const COUNT = Uint8Array.from({ length: 512 }, (_, m) => m.toString(2).replaceAll('0', '').length);
export const count = (mask: number) => COUNT[mask];
export const digitsIn = (mask: number) => DIGITS.filter((d) => mask & bit(d));

/** 81 個字的題目，0 或 . 都是空格 */
export const parse = (text: string) => Array.from(text, (ch) => Number(ch) || 0);
export const stringify = (values: readonly number[]) => values.join('');

/** 每格還可能是什麼。crossed 是已經證明不可能、劃掉的 */
export function candidates(values: readonly number[], crossed?: readonly number[]): number[] {
  return values.map((v, cell) => {
    if (v) return 0;
    let mask = ALL & ~(crossed?.[cell] ?? 0);
    for (const p of PEERS[cell]) if (values[p]) mask &= ~bit(values[p]);
    return mask;
  });
}

/** 看得見的衝突：同列、同行、同宮有一樣的數字 */
export const conflicts = (values: readonly number[]) =>
  CELLS.filter((c) => values[c] && PEERS[c].some((p) => values[p] === values[c]));
