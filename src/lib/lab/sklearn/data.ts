/** scikit-learn 內建的資料集與 notebook 的切分。data.json 由 data.py 產生 */
import json from './data.json';
import type { Pt } from './models';

const pairs = (flat: number[], n: number, a: number, by = 1): Pt[] => Array.from({ length: flat.length / n }, (_, i) => [flat[i * n + a] / by, flat[i * n + a + 1] / by] as const);

/** 150 朵鳶尾花，單位公分；每 50 朵一種 */
export const IRIS = {
  sepal: pairs(json.iris.mm, 4, 0, 10),
  petal: pairs(json.iris.mm, 4, 2, 10),
  /** 標準化後的四個特徵用 PCA 壓成兩維 */
  pca: pairs(json.iris.pca, 2, 0),
  y: Array.from({ length: 150 }, (_, i) => Math.floor(i / 50)),
  train: json.iris.train,
  test: json.iris.test,
  /** 01 那棵樹的每一刀 */
  tree: json.iris.tree as (0 | number[])[],
};

/** 178 瓶酒，三個品種 */
export const WINE = {
  ...json.wine,
  y: [...json.wine.y].map(Number),
  /** 07 的樹，最多切 1～8 層各一棵 */
  trees: json.wine.trees as (0 | number[])[][],
};

/** 03 的 80 筆，x 從 0 到 10；只有 train 那 10 筆給模型看 */
export const CURVE = { x: json.curve.y.map((_, i) => (i * 10) / 79), y: json.curve.y, train: json.curve.train };

/** 05 的 100 個人：模型說每個人是惡性的機率。前 sick 個真的是 */
export const EXAM = json.exam;
