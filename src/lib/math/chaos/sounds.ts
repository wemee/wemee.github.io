/** 骰子和三個角的聲音 */
import { sound } from '@/lib/kit';
import type { Corner } from './chaos';

/** 骰子敲到紙一下。loud 0～1 */
function knock(loud: number, delay = 0): void {
  const freq = 300 + Math.random() * 90;
  sound.tone({ id: 'die', gap: 40, delay, type: 'triangle', freq, to: freq * 0.6, attack: 0.001, release: 0.05, gain: 0.17 * loud });
  sound.noise({ id: 'die-paper', gap: 40, delay, attack: 0.001, release: 0.035, gain: 0.13 * loud, filter: { type: 'bandpass', freq: 1400 + Math.random() * 900, q: 1.6 } });
}

/** 一秒擲 rate 次，每一下多大聲：越快越輕 */
export const softOf = (rate: number) => Math.min((3 / Math.max(rate, 3)) ** 0.3, 1);
/** 一秒擲 rate 次，聽得到幾下：再快就併在一起，一秒最多十幾下 */
export const heardOf = (rate: number) => Math.min(rate, 6 + 1.2 * Math.log2(Math.max(rate / 6, 1)));

/** 落地。慢慢擲的那種會再彈兩下 */
export function dieLands(rate: number, bounce = false): void {
  knock(softOf(rate));
  if (!bounce) return;
  knock(0.42, 0.075);
  knock(0.18, 0.125);
}

/** 按住一直擲：每一格叫一次。間隔有長有短，才像骰子不像馬達 */
export function createRattle(): (dt: number, rate: number) => void {
  let wait = 0;
  return (dt, rate) => {
    wait -= dt * heardOf(rate);
    if (wait > 0) return;
    wait = 0.6 + Math.random() * 0.8;
    knock(softOf(rate));
  };
}

/** 上、左、右三個角 */
const PADS = [
  { note: 'G4', pan: 0 },
  { note: 'C4', pan: -0.35 },
  { note: 'E4', pan: 0.35 },
];
export function padSound(corner: Corner): void {
  const { note, pan } = PADS[corner];
  sound.pluck(note, { id: `pad${corner}`, gap: 40, release: 0.35, gain: 0.17, pan });
}
