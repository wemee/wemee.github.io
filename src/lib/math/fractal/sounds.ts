/** 換代的聲音：第一代是一份一份貼上紙，之後每一代都更碎、更短、更高、更輕 */
import { sound } from '@/lib/kit';
import type { Show } from './show';

/** 換第 times 次的時候，一粒長什麼樣、總共幾粒 */
export function grainOf(times: number, pieces: number) {
  const n = Math.max(times - 2, 0);
  return { count: Math.min(pieces + 3 * n, 14), release: 0.05 * 0.76 ** n, freq: Math.min(1600 * 1.22 ** n, 7000), gain: 0.12 * 0.82 ** n };
}

/** 現在該響到這一代的第幾粒，還沒有就是 0。貼的時候一份貼好響一粒；換的時候從頭掃到尾 */
export function beatOf(show: Show): number {
  if (show.phase === 'copy') return Array.from({ length: show.pieces }, (_, i) => show.flight(i)).filter((k) => k > 0.97).length;
  if (show.phase === 'grow') return Math.min(Math.floor(show.k * grainOf(show.times, show.pieces).count) + 1, 14);
  return 0;
}

/** 每一格叫一次，走到下一粒才響。一格最多一粒，越換越快也不會疊起來 */
export function createCrumble(): (show: Show) => void {
  let last = '';
  return (show) => {
    const beat = beatOf(show);
    const now = `${show.times} ${beat}`;
    if (now === last) return;
    last = now;
    if (!beat) return;
    const { count, release, freq, gain } = grainOf(show.times, show.pieces);
    const along = Math.min(beat / count, 1) - 0.5;
    sound.noise({ id: 'crumble', gap: 14, attack: 0.002, release, gain, pan: along * 0.6, filter: { type: 'bandpass', freq: freq * (0.85 + Math.random() * 0.3), q: 1.4 } });
  };
}
