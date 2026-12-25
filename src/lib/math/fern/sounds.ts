/** 灑墨的沙沙聲，和換一株的那一滴 */
import { sound } from '@/lib/kit';

/** 這一格灑了 n 點，紙上已經灑到幾成（fill 0～1）：灑得多就密、就響，快灑滿就稀下來 */
export function sandOf(n: number, fill: number) {
  const much = Math.min(Math.max(Math.sqrt(n / 300_000), 0.4), 1) * (1 - Math.min(Math.max(fill, 0), 1)) ** 0.7;
  return { gap: 45 + 120 * (1 - much), gain: 0.006 + 0.03 * much, release: 0.03 + 0.03 * much };
}

/** 每灑一次叫一次，自己限流。quiet：手正拖著，鉛筆聲已經在響，墨就小聲一點 */
export function sand(n: number, fill: number, quiet: boolean): void {
  if (fill >= 1) return;
  const { gap, gain, release } = sandOf(n, fill);
  sound.noise({
    id: 'sand', gap: gap * (0.7 + Math.random() * 0.6), attack: 0.006, release, gain: gain * (quiet ? 0.6 : 1), pan: Math.random() * 0.6 - 0.3,
    filter: { type: 'bandpass', freq: 4200 + Math.random() * 2600, q: 0.7 },
  });
}

/** 換一株：滴一滴墨 */
export const drip = () => sound.sweep(430, 760, 0.09, { id: 'drip', gap: 120, gain: 0.1 });
