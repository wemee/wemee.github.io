/** 03、04、07 共用的乳癌資料，箱子是 xgboost 切的。gen_data.py 產生 */
import { bytes } from './bytes';
import data from './data/cancer.json';
import type { Table } from './gbdt';

const table = (bin: string, y: string, sizes: number[]): Table => {
  const label = bytes(y);
  return { n: label.length, m: sizes.length, bin: bytes(bin), y: label, sizes };
};
/** 只留某幾欄 */
const only = (t: Table, cols: number[]): Table => {
  const bin = new Uint8Array(cols.length * t.n);
  cols.forEach((c, k) => bin.set(t.bin.subarray(c * t.n, (c + 1) * t.n), k * t.n));
  return { ...t, m: cols.length, bin, sizes: cols.map((c) => t.sizes[c]) };
};

export const NAMES: string[] = data.names;

/** 八成訓練、兩成測試（03、07） */
export const split80 = () => ({ train: table(data.a.train, data.a.yTrain, data.a.sizes), test: table(data.a.test, data.a.yTest, data.a.sizes) });
/** 六、二、二（04） */
export const split60 = () => ({
  train: table(data.b.train, data.b.yTrain, data.b.sizes),
  val: table(data.b.val, data.b.yVal, data.b.sizes),
  test: table(data.b.test, data.b.yTest, data.b.sizes),
});
/** 07 只留的三個特徵，和測試集每個人在這三欄的原始數值 */
export const THREE: number[] = data.three;
export const VALUES: number[][] = data.values;
export const three80 = () => {
  const { train, test } = split80();
  return { train: only(train, THREE), test: only(test, THREE) };
};
