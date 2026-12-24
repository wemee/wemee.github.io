/**
 * 下樓梯的強化學習 AI（PPO，訓練程式在 ml-training/stairs-rl/）。
 *
 * 網路只有 54 → 64 → 64 → 3，自己乘一乘就好，不必為它下載整包 TensorFlow.js。
 * 和舊版 TF.js 的輸出逐步比對過，見 src/lib/games/stairs/legacy.test.ts。
 */
import type { StairsGameState, Action } from '@/lib/games/StairsGameCore';

interface Dense {
  /** [輸入][輸出] */
  kernel: number[][];
  bias: number[];
}

export interface StairsWeights {
  weights: { policy_layer1: Dense; policy_layer2: Dense; action_logits: Dense };
}

const ACTIONS: Action[] = ['left', 'right', 'none'];
const TYPE_CODE: Record<string, number> = { normal: 0, bounce: 1, fragile: 2, moving: 3 };

export class StairsWeightsAgent {
  private layers: Dense[] = [];

  constructor(private path = '/models/stairs/model_weights.json') {}

  async load(): Promise<void> {
    if (this.layers.length) return;
    const response = await fetch(this.path);
    if (!response.ok) throw new Error(`模型載入失敗：${response.status}`);
    this.use(await response.json());
  }

  use({ weights }: StairsWeights): void {
    this.layers = [weights.policy_layer1, weights.policy_layer2, weights.action_logits];
  }

  /** 機率最高的動作 */
  predict(state: StairsGameState): Action {
    const p = this.probabilities(state);
    return ACTIONS[p.indexOf(Math.max(...p))];
  }

  /** 左、右、不動各自的機率 */
  probabilities(state: StairsGameState): number[] {
    const [first, second, last] = this.layers;
    const hidden = dense(dense(this.observationToTensor(state), first).map(Math.tanh), second).map(Math.tanh);
    const logits = dense(hidden, last);
    const top = Math.max(...logits);
    const e = logits.map((v) => Math.exp(v - top));
    const sum = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / sum);
  }

  /** 54 維輸入。順序與縮放必須和 stairs_env.py 的 _get_obs() 一模一樣，不能改 */
  observationToTensor(state: StairsGameState): number[] {
    const { player } = state;
    // 訓練時用的是 float32
    const obs = new Float32Array(54);
    obs[0] = player.x / 400;
    obs[1] = player.y / 600;
    obs[2] = player.vx / 10;
    obs[3] = player.vy / 20;
    state.stairs
      .filter((s) => s.y >= player.y)
      .sort((a, b) => a.y - b.y)
      .slice(0, 10)
      .forEach((s, i) => {
        obs.set(
          [(s.x - player.x) / 400, (s.y - player.y) / 600, s.width / 120, s.broken ? 1 : 0, (TYPE_CODE[s.type] ?? 0) / 3],
          4 + i * 5,
        );
      });
    return Array.from(obs);
  }
}

function dense(input: number[], { kernel, bias }: Dense): number[] {
  const out = bias.slice();
  for (let i = 0; i < input.length; i++) {
    const row = kernel[i];
    const v = input[i];
    if (v !== 0) for (let j = 0; j < out.length; j++) out[j] += v * row[j];
  }
  return out;
}
