/**
 * 練好的策略網路（4 → 64 → 64 → 2，剛好 4,610 個數字），存成一個數字一個 byte。
 *   const nets = await loadNets('/lab/data/rl-dqn.bin');
 *   nets[0].act(state)
 * 檔案由 notebooks/export_rl_nets.py 產生：每一層的權重、偏差各自是「一個 float32 倍率＋一串 int8」。
 */
import type { Pole } from '../cartpole';

export type Squash = 'relu' | 'tanh';
const SIZES = [4, 64, 64, 2];
export const NUMBERS = 4610;
const BYTES = NUMBERS + 6 * 4;

export class PoleNet {
  /** 一層的權重接著偏差，照順序排成一條 */
  readonly w = new Float32Array(NUMBERS);
  private readonly mid = SIZES.map((n) => new Float32Array(n));

  constructor(bytes: DataView, start: number, private readonly squash: Squash) {
    let i = 0;
    let at = start;
    for (let l = 0; l < 3; l++) {
      for (const n of [SIZES[l] * SIZES[l + 1], SIZES[l + 1]]) {
        const scale = bytes.getFloat32(at, true);
        at += 4;
        for (let k = 0; k < n; k++) this.w[i++] = bytes.getInt8(at++) * scale;
      }
    }
  }

  act(s: Pole): 0 | 1 {
    const { w, mid, squash } = this;
    mid[0].set(s);
    for (let l = 0, k = 0; l < 3; l++) {
      const [n, m] = [SIZES[l], SIZES[l + 1]];
      for (let j = 0; j < m; j++) {
        let sum = w[k + n * m + j];
        for (let i = 0; i < n; i++) sum += w[k + j * n + i] * mid[l][i];
        mid[l + 1][j] = l === 2 ? sum : squash === 'tanh' ? Math.tanh(sum) : Math.max(0, sum);
      }
      k += n * m + m;
    }
    return mid[3][1] > mid[3][0] ? 1 : 0;
  }
}

export function readNets(buffer: ArrayBuffer, squash: Squash): PoleNet[] {
  if (!buffer.byteLength || buffer.byteLength % BYTES) throw new Error('網路檔的長度不對');
  const view = new DataView(buffer);
  return Array.from({ length: buffer.byteLength / BYTES }, (_, i) => new PoleNet(view, i * BYTES, squash));
}

/** 沒抓到就回 null，格子自己說明；離開頁面被取消也是 null */
export async function loadNets(url: string, squash: Squash, signal: AbortSignal): Promise<PoleNet[] | null> {
  try {
    const res = await fetch(url, { signal });
    return res.ok ? readNets(await res.arrayBuffer(), squash) : null;
  } catch {
    return null;
  }
}
