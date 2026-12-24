/** 05 那隻表演的企鵝：四個把戲，和一張只有四個數字的策略 */
import { ease } from '@/lib/kit/juice';
import type { Pose } from './penguin';

export const TRICKS = ['跳', '轉圈', '趴下', '拍翅膀'];

/** softmax：四個分數 → 四個機率 */
export function probs(theta: readonly number[]): number[] {
  const top = Math.max(...theta);
  const e = theta.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b);
  return e.map((v) => v / sum);
}

/**
 * 一次 loss.backward(); opt.step()。
 * loss = −Σ log π(a)·r，對分數的導數是 r·(做了的那個 1、其他 0，再減掉各自的機率)。
 */
export function reinforce(theta: readonly number[], done: readonly number[], reward: number, lr: number): number[] {
  const p = probs(theta);
  return theta.map((v, k) => v + lr * reward * done.reduce((g, a) => g + (a === k ? 1 : 0) - p[k], 0));
}

/** 光按「不要」要幾下，才會把第 k 個動作從現在壓到 goal 以下 */
export function scoldings(now: readonly number[], k: number, goal: number, lr: number): number {
  let theta = now.map(Math.log);
  let n = 0;
  for (; n < 999 && probs(theta)[k] > goal; n++) theta = reinforce(theta, [k], -1, lr);
  return n;
}

/** 你一路上是怎麼按的。重來就換一本新的 */
export interface Diary {
  given: number;
  /** 誇過哪幾種 */
  liked: Set<number>;
  /** 已經養成只會做 k：養成時按了幾下、那時幾成；之後想改掉又按了幾下，其中幾下是連別的動作也說不要 */
  hooked: { k: number; taught: number; top: number; undo: number; others: number } | null;
}
export const diary = (): Diary => ({ given: 0, liked: new Set(), hooked: null });

/** 按一下：剛做了哪幾個、給幾分、按之前與之後的機率 */
export interface Press {
  done: readonly number[];
  reward: number;
  lr: number;
  before: readonly number[];
  after: readonly number[];
}

/** 超過這個機率，就算「只會做這個」 */
export const HOOKED = 0.92;
const pct = (p: number) => `${p > 0.8 ? (p * 100).toFixed(1) : Math.round(p * 100)}%`;
/** 升還是掉只看數字，不從「按了哪一顆」猜：按「不要」也可能讓它升上去 */
const shift = (from: number, to: number, only = '') => {
  const [a, b] = [pct(from), pct(to)];
  if (parseFloat(a) === parseFloat(b)) return `還是 ${b}`;
  return to > from ? `從 ${a} 升到 ${b}` : `從 ${a} ${only}掉到 ${b}`;
};

/** 記下這一下，回傳圖上面那句話。手機只留了兩行，一句最多 34 個字寬 */
export function remark(d: Diary, { done, reward, lr, before, after }: Press): string {
  d.given++;
  if (reward > 0) done.forEach((a) => d.liked.add(a));
  const act = TRICKS[done[0]];
  const h = d.hooked;

  if (h) {
    const its = TRICKS[h.k];
    const [was, now] = [before[h.k], after[h.k]];
    const other = done.some((a) => a !== h.k);
    if (reward > 0 && !other && done.length === 1) {
      if (now < 0.9) return `又誇${its}？它回到 ${pct(now)} 了。`;
      Object.assign(h, { top: now, undo: 0, others: 0 });
      return `又誇${its}，${pct(now)} 了。想改掉：${its}就「不要」，別的都誇。`;
    }
    h.undo++;
    if (reward < 0 && other) h.others++;
    if (now < 0.5) {
      const { taught, undo } = h;
      Object.assign(d, diary());
      return `救回來了！教會它${its}按了 ${taught} 下，改掉花了 ${undo} 下。`;
    }
    if (done.length > 1) return `${done.length} 個動作一起算，${its}${shift(was, now)}。`;
    if (other && reward < 0) return `連${act}你也說不要？${its}${shift(was, now)}。下次誇它。`;
    if (other && was > 0.8) return `難得${act}，誇對了：${its}${shift(was, now)}，抵 ${scoldings(before, h.k, now, lr)} 下「不要」。`;
    if (h.top - now >= 0.05) return `第 ${h.undo} 下，${its}${shift(h.top, now)}。鬆動了，再按。`;
    const slow = `按了 ${h.undo} 下，`;
    if (!h.others) return `${slow}${its}${shift(h.top, now, '才')}。它太確定了，很難推動。`;
    if (parseFloat(pct(now)) > parseFloat(pct(h.top))) return `${slow}反而${shift(h.top, now)}：連別的也說不要，就推回來了。`;
    return `${slow}${shift(h.top, now, '才')}。連別的也說不要，前面就白按了。`;
  }

  const top = after.indexOf(Math.max(...after));
  const name = TRICKS[top];
  if (after[top] > HOOKED) {
    d.hooked = { k: top, taught: d.given, top: after[top], undo: 0, others: 0 };
    return `${d.given} 下，它幾乎只會${name}了。換你救它：${name}就「不要」，別的都誇。`;
  }
  if (done.length > 1) return `${done.length} 個動作只有一個分數，它分不出你在說哪一個，所以全部一起改。`;
  if (d.given <= 3) {
    const rest = after.every((p, k) => k === done[0] || (reward > 0 ? p < before[k] : p > before[k]));
    return `${act}的機率 ${pct(before[done[0]])} → ${pct(after[done[0]])}${rest ? `，其他三個一起${reward > 0 ? '讓位' : '變多'}` : ''}。`;
  }
  if (!d.liked.size) return '只按「不要」，它不知道你要什麼。挑一個動作誇它。';
  if (d.liked.size > 1) {
    return after[top] < 0.6
      ? `你誇了 ${d.liked.size} 種動作，它們互相搶，最高才 ${pct(after[top])}。只誇一種試試。`
      : `你誇了 ${d.liked.size} 種，誰贏看運氣，這次是${name} ${pct(after[top])}。只誇一種試試。`;
  }
  const [pet] = d.liked;
  if (reward < 0 && done[0] === pet) return `剛才誇${act}，現在又不要？它${shift(before[pet], after[pet])}。`;
  if (after[pet] < 0.6) return `只誇${TRICKS[pet]}，按了 ${d.given} 下，現在 ${pct(after[pet])}。再來。`;
  if (after[pet] < 0.8 || done[0] !== pet) return `${TRICKS[pet]} ${pct(after[pet])} 了。它不懂你要什麼，只是照分數推。`;
  return `${TRICKS[pet]} ${pct(before[pet])} → ${pct(after[pet])}。它越確定，一下推得越少。再按幾下。`;
}

export interface Act {
  pose: Pose;
  /** 位移，單位是身高 */
  dx: number;
  dy: number;
}

/** 第 k 個把戲演到 t（0～1）的樣子 */
export function perform(k: number, t: number): Act {
  const wave = Math.sin(t * Math.PI);
  switch (k) {
    case 0: {
      const crouch = t < 0.18 ? Math.sin((t / 0.18) * Math.PI) : t > 0.82 ? Math.sin(((t - 0.82) / 0.18) * Math.PI) : 0;
      const air = t > 0.12 && t < 0.88 ? Math.sin(((t - 0.12) / 0.76) * Math.PI) : 0;
      return { pose: { squash: crouch * 0.9, wings: 0.2 + air * 1.4, eyes: air > 0.3 ? 'happy' : 'open', steps: [air, air * 0.6] }, dx: 0, dy: -air * 0.62 };
    }
    case 1: {
      const a = ease.inOutQuad(t) * Math.PI * 4;
      return { pose: { turn: Math.sin(a), back: Math.cos(a) < -0.35, wings: 0.5 + wave * 0.6 }, dx: 0, dy: -Math.abs(Math.sin(a)) * 0.03 };
    }
    case 2: {
      const down = t < 0.25 ? ease.inOutQuad(t / 0.25) : t > 0.78 ? 1 - ease.inOutQuad((t - 0.78) / 0.22) : 1;
      return { pose: { turn: 0.95 * down, lean: 1.42 * down, wings: 0.2 + 0.5 * down, eyes: down > 0.9 ? 'happy' : 'open' }, dx: -0.42 * down, dy: -0.27 * down };
    }
    default: {
      const flap = Math.sin(t * Math.PI * 12);
      return { pose: { wings: 0.25 + wave * (0.75 + 0.65 * flap), beak: wave > 0.35 ? 0.6 + 0.4 * flap : 0, eyes: 'wide', look: 0.4 }, dx: 0, dy: -wave * 0.04 * (1 + flap) };
    }
  }
}
