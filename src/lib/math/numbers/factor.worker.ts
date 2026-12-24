/** 大數的質因數分解。要停就整個 worker 關掉，所以這裡不用管中斷 */
import { factor } from './prime';

export type Report =
  | { type: 'found'; prime: bigint; sure: boolean }
  | { type: 'working'; rest: bigint; curves: number }
  | { type: 'done' };

const post = (r: Report) => (self as unknown as Worker).postMessage(r);

self.onmessage = (e: MessageEvent<bigint>) => {
  let last = 0;
  factor(e.data, {
    found: (prime, sure) => post({ type: 'found', prime, sure }),
    working: (rest, curves) => {
      // 一秒幾百條曲線，畫面不需要知道每一條
      const now = performance.now();
      if (curves && now - last < 150) return;
      last = now;
      post({ type: 'working', rest, curves });
    },
  });
  post({ type: 'done' });
};
