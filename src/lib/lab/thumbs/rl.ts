import { createRng } from '@/lib/kit/rng';
import { linearPolicy, resetPole, stepPole, type Pole } from '../cartpole';
import { INK } from '../colors';
import { MONO } from '../plot';
import { drawPole, toppled } from '../rl/pole';
import type { Thumb } from './types';

const CAP = 500;

export interface Episode {
  states: Pole[];
  steps: number;
}

/** 爬山法：在目前最好的四個權重旁邊亂猜，撐得比較久就留下。撐滿 500 步就收工 */
export function climb(seed: number): Episode[] {
  const rng = createRng(seed);
  let best = { weights: [0, 0, 0, 0].map(() => rng.range(-1, 1)), steps: 0 };
  const out: Episode[] = [];
  for (let n = 0; n < 40 && best.steps < CAP; n++) {
    const weights = n ? best.weights.map((w) => w + rng.gauss(0, 0.5)) : best.weights;
    const act = linearPolicy(weights);
    let state = resetPole(rng);
    const states = [state];
    let over = false;
    while (!over && states.length < CAP) {
      const next = stepPole(state, act(state));
      state = next.state;
      over = next.over;
      states.push(state);
    }
    if (states.length > best.steps) best = { weights, steps: states.length };
    out.push({ states, steps: states.length });
  }
  return out;
}

/** 桿子一直倒，直到有一次它站住了。後面的長條是每一回撐了幾步 */
const thumb: Thumb = {
  ratio: 3.3,
  alt: '企鵝站在小車上，學著把頭上的桿子頂直：前幾回一下就倒，最後一回撐滿 500 步',
  make() {
    const episodes = climb(12);
    // 每回之間停一下，讓人看清楚倒了；最後一回只放前六秒
    const REST = 0.5;
    const spans = episodes.map((e) => Math.min(e.steps, 420) / 60 + REST);
    const total = spans.reduce((a, b) => a + b, 0) + 1.5;

    return (ctx, w, h, t) => {
      let at = t % total;
      let n = 0;
      while (n < episodes.length - 1 && at > spans[n]) at -= spans[n++];
      const e = episodes[n];
      const f = Math.min(e.states.length - 1, at * 60);
      const i = Math.floor(f);
      const a = e.states[i];
      const b = e.states[Math.min(e.states.length - 1, i + 1)];
      const s = a.map((v, k) => v + (b[k] - v) * (f - i)) as Pole;
      const fell = i >= e.states.length - 1 && e.steps < CAP;

      const u = Math.min(w / 5.3, h * 0.48);
      const floor = h * 0.86;

      // 每一回的成績，當成遠方的樓
      const slots = Math.max(episodes.length, 10);
      const bw = w / slots;
      episodes.forEach((ep, k) => {
        if (k > n) return;
        const steps = k === n ? Math.min(ep.steps, i + 1) : ep.steps;
        const bh = (steps / CAP) * h * 0.74;
        ctx.fillStyle = k === n ? '#0f5058' : '#083d49';
        ctx.fillRect(k * bw + 1, floor - bh, bw - 2, bh);
      });

      // 遊戲到 12 度就喊停，倒下去的那段自己補
      if (fell) s[2] = toppled(s[2], Math.max(0, at - e.states.length / 60));
      drawPole(ctx, s, {
        cx: w / 2,
        floor,
        u,
        pole: fell ? INK.red : i < 200 ? INK.orange : INK.green,
        pose: { wings: fell ? 0.2 : [0.95 - s[2] * 3, 0.95 + s[2] * 3], eyes: fell ? 'dizzy' : 'open', look: 0.6 },
      });

      const size = Math.max(13, h * 0.075);
      ctx.font = `700 ${size}px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = INK.white;
      ctx.fillText(`第 ${n + 1} 回　${Math.min(i + 1, CAP)} 步${fell ? '，倒了' : ''}`, size, size * 0.9);
    };
  },
};
export default thumb;
