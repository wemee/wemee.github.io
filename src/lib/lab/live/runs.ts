/**
 * 執行編號。整個實驗室共用一個計數器，跟真的 notebook 一樣：
 * 哪一格最後跑、號碼就最大。存在 localStorage 的 wemee:lab:runs。
 */
import { createStore } from '@/lib/kit';

interface Runs {
  n: number;
  /** 課程 id → 最後一次執行的編號 */
  at: Record<string, number>;
}

const store = createStore<Runs>({ key: 'wemee:lab:runs', version: 1, fallback: { n: 0, at: {} } });

export const runsOf = (): Record<string, number> => store.load().at;

export function run(id: string): number {
  const runs = store.load();
  runs.n += 1;
  runs.at[id] = runs.n;
  store.save(runs);
  return runs.n;
}

/** 還沒走過的課才記（沒有互動格的課，讀完或打開 Colab 就算走過） */
export const visit = (id: string): number => runsOf()[id] ?? run(id);
