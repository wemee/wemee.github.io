import { createRng } from '@/lib/kit/rng';
import { linearPolicy, resetPole, stepPole, X_LIMIT, type Pole } from '../cartpole';
import { INK } from '../colors';
import { MONO } from '../plot';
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
  alt: '一台小車學著把桿子頂直：前幾回一下就倒，最後一回撐滿 500 步',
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

      const u = Math.min(w / 5.1, h * 0.66);
      const floor = h * 0.84;
      const cx = w / 2;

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

      ctx.fillStyle = INK.faint;
      ctx.fillRect(0, floor, w, Math.max(2, h * 0.008));
      for (const side of [-1, 1]) ctx.fillRect(cx + side * X_LIMIT * u - 1.5, floor - h * 0.05, 3, h * 0.1);

      const x = cx + s[0] * u;
      const cartW = u * 0.5;
      const cartH = u * 0.2;
      const pivot = floor - cartH * 1.35;
      // 倒的時候補上後半段，遊戲到 12 度就喊停，但桿子還是會躺下去
      const angle = s[2] + (fell ? Math.sign(s[2]) * Math.min(1.3, Math.max(0, at - e.states.length / 60) ** 2 * 16) : 0);
      ctx.fillStyle = INK.white;
      ctx.fillRect(x - cartW / 2, pivot, cartW, cartH);
      ctx.fillStyle = INK.faint;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(x + side * cartW * 0.3, floor - cartH * 0.18, cartH * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(x, pivot + cartH * 0.2);
      ctx.rotate(angle);
      ctx.fillStyle = fell ? INK.red : i < 200 ? INK.orange : INK.green;
      ctx.beginPath();
      ctx.roundRect(-u * 0.045, -u, u * 0.09, u * 1.02, u * 0.045);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = INK.well;
      ctx.beginPath();
      ctx.arc(x, pivot + cartH * 0.2, u * 0.03, 0, Math.PI * 2);
      ctx.fill();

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
