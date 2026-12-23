/** 桌上的聲音：筆、立可帶、撕紙、插針。都是雜訊捏出來的，紙本來就沒有音高。 */
import { sound, type Voice } from '@/lib/kit/sound';

let hiss: Voice | null = null;
let squeak: Voice | null = null;

export const pen = {
  /** 筆尖碰到紙 */
  down() {
    pen.up();
    sound.noise({ id: 'nib', attack: 0.001, release: 0.03, gain: 0.16, filter: { freq: 900 } });
    hiss = sound.noise({ id: 'hiss', hold: Infinity, gain: 0.0002, filter: { type: 'bandpass', freq: 1700, q: 0.7 } });
    squeak = sound.noise({ id: 'squeak', hold: Infinity, gain: 0.0002, filter: { type: 'bandpass', freq: 4200, q: 9 } });
  },
  /** speed：每秒幾個字高。越快越亮、越大聲，停住就沒聲音 */
  move(speed: number) {
    const v = Math.min(speed / 30, 1);
    hiss?.volume(speed < 0.6 ? 0.0001 : 0.09 + 0.3 * v, 0.03);
    hiss?.glide(1300 + 2300 * v, 0.05);
    squeak?.volume(speed < 1.5 ? 0.0001 : 0.05 + 0.12 * v, 0.04);
    squeak?.glide(3100 + 2600 * v, 0.06);
  },
  up() {
    hiss?.stop(0.07);
    squeak?.stop(0.05);
    hiss = squeak = null;
  },
  /** 代筆劃一條，或手機第一次還沒解鎖、放手才補的那一聲 */
  swipe(seconds: number, gain = 0.34) {
    sound.noise({ id: 'swipe', gap: 40, attack: 0.02, hold: seconds * 0.5, release: seconds * 0.6, gain, filter: { type: 'bandpass', freq: 1500, to: 3600, q: 0.7 } });
  },
  /** 劃過七成：算數了 */
  sure() {
    sound.thud({ freq: 190, gain: 0.22, release: 0.07 });
  },
  /** 螢光筆，比簽字筆軟 */
  highlight(seconds: number) {
    sound.noise({ id: 'hl', delay: 0.02, attack: 0.05, hold: seconds * 0.5, release: seconds * 0.5, gain: 0.16, filter: { type: 'bandpass', freq: 900, to: 1500, q: 1.2 } });
  },
  /** 立可帶的滾輪：一格一格 */
  tape(seconds: number) {
    const clicks = Math.max(3, Math.round(seconds / 0.035));
    for (let i = 0; i < clicks; i++) sound.click({ id: `tape${i}`, delay: i * 0.035, freq: 2600 + (i % 2) * 500, gain: 0.16 });
    sound.noise({ id: 'tape', attack: 0.02, hold: seconds * 0.7, release: 0.06, gain: 0.16, filter: { type: 'bandpass', freq: 3200, q: 1.5 } });
  },
  /** 打孔線裂開一格 */
  hole(i: number) {
    sound.noise({ id: 'hole', gap: 14, attack: 0.001, release: 0.028, gain: 0.5 + (i % 3) * 0.12, filter: { type: 'bandpass', freq: 2100 + ((i * 7919) % 1900), q: 1.1 } });
  },
  /** 整張離開夾子 */
  rip() {
    sound.noise({ id: 'rip', attack: 0.004, hold: 0.03, release: 0.16, gain: 0.42, filter: { type: 'bandpass', freq: 3800, to: 1400, q: 0.8 } });
  },
  fly() {
    sound.noise({ id: 'fly', attack: 0.12, hold: 0.08, release: 0.3, gain: 0.22, filter: { type: 'bandpass', freq: 500, to: 1500, q: 0.9 } });
  },
  /** 插進去：紙「噗」、底座「咚」、針還在抖 */
  stab() {
    sound.noise({ id: 'pierce', attack: 0.001, release: 0.05, gain: 0.4, filter: { type: 'bandpass', freq: 1500, q: 0.9 } });
    sound.thud({ freq: 120, gain: 0.55, release: 0.16, delay: 0.07 });
    sound.tone({ freq: 2350, release: 0.7, gain: 0.035, delay: 0.07 });
    sound.tone({ freq: 3910, release: 0.4, gain: 0.018, delay: 0.07 });
  },
  /** 紙角翹起來 */
  curl() {
    sound.noise({ id: 'curl', attack: 0.05, release: 0.22, gain: 0.09, filter: { type: 'highpass', freq: 2600 } });
  },
};
