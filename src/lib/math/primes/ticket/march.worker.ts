/** 世界紀錄那張：同一支檢驗，從 4 開始真的走。跑不完，所以每走一步就回報，外面決定什麼時候關掉 */
import { lucasLehmer } from '../../numbers/checks';

export type Pace = { step: number; /** 這一步花了幾毫秒 */ ms: number } | { full: true };

const post = (r: Pace) => (self as unknown as Worker).postMessage(r);

self.onmessage = ({ data: p }: MessageEvent<number>) => {
  try {
    let step = 0, from = performance.now();
    for (const s of lucasLehmer(p)) {
      void s;
      const now = performance.now();
      post({ step: step++, ms: now - from });
      from = now;
    }
  } catch (e) {
    // 有些瀏覽器的整數有上限，這麼大的裝不下
    if (!(e instanceof RangeError)) throw e;
    post({ full: true });
  }
};
