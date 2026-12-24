/**
 * 第 05、06 課共用的那隻縮小版迷你 GPT：n_embd=32、4 個頭、2 層，55,000 個參數，手機也跑得動。
 * 權重由 notebooks/train_llm_live.py 訓練，每個時間點一個檔，int8。第 0 步還沒訓練，直接照 seed 0 建出來。
 */
import { VOCAB } from './corpus';
import { initGPT, unpack, type GPT, type Shape } from './minigpt';

export const POET: Shape = { vocab: VOCAB.length, embd: 32, head: 4, layer: 2, block: 256 };
export const POET_STEPS = [0, 100, 200, 300, 600, 1000, 3000];
/** [第幾步, 最近 20 步的平均 loss]，train_llm_live.py 印出來的 */
export const POET_LOSS: [step: number, loss: number][] = [[0, 5.941], [50, 4.476], [100, 2.974], [150, 1.886], [200, 1.336], [300, 0.752], [400, 0.469], [500, 0.294], [600, 0.189], [800, 0.097], [1000, 0.061], [1500, 0.033], [2000, 0.019], [2500, 0.015], [3000, 0.013]];

const loaded = new Map<number, Promise<GPT>>();
export function loadPoet(steps: number): Promise<GPT> {
  let got = loaded.get(steps);
  if (!got) {
    got = steps
      ? fetch(`/lab/data/poet-${steps}.bin`).then(async (r) => {
          if (!r.ok) throw new Error(`poet-${steps}.bin 載入失敗：${r.status}`);
          return unpack(POET, await r.arrayBuffer());
        })
      : Promise.resolve(initGPT(POET, 0));
    got.catch(() => loaded.delete(steps)); // 斷線了下次再試
    loaded.set(steps, got);
  }
  return got;
}
