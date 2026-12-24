/** 亭子的聲音，全部合成。 */
import { sound } from '@/lib/kit/sound';

/** 布簾環一個個滑過鐵桿 */
export function curtain(open: boolean): void {
  for (let i = 0; i < 9; i++) sound.tone({ freq: 2500 + (i % 3) * 380 + (open ? i : 8 - i) * 60, type: 'triangle', release: 0.045, gain: 0.05, delay: i * 0.028 });
  sound.noise({ release: 0.3, gain: 0.07, filter: { type: 'bandpass', freq: open ? 900 : 1800, to: open ? 2400 : 700, q: 0.8 } });
}
/** 閃光燈充電的高音 */
export function charge(): void {
  sound.tone({ freq: 1900, to: 6800, glide: 0.42, release: 0.44, type: 'sine', gain: 0.03 });
}
export function flash(): void {
  sound.noise({ release: 0.14, gain: 0.4, filter: { type: 'lowpass', freq: 6000, to: 500 } });
  sound.thud({ freq: 120, gain: 0.5 });
}
/** 出紙馬達，跟動畫一樣長 */
export function motor(seconds: number): void {
  for (let t = 0; t < seconds; t += 0.075) {
    sound.noise({ release: 0.045, gain: 0.09, delay: t, filter: { type: 'bandpass', freq: 520 + ((t * 100) % 7) * 24, q: 3 } });
    sound.tone({ freq: 92, type: 'square', release: 0.04, gain: 0.03, delay: t });
  }
  sound.thud({ freq: 210, gain: 0.25, delay: seconds });
}
export function aligned(): void {
  sound.tone({ freq: 1568, release: 0.5, gain: 0.12 });
  sound.tone({ freq: 2349, release: 0.7, gain: 0.08, delay: 0.09 });
}
export function rejected(): void {
  sound.tone({ freq: 196, type: 'square', release: 0.09, gain: 0.05 });
  sound.tone({ freq: 155, type: 'square', release: 0.16, gain: 0.05, delay: 0.12 });
}
export const beep = (last = false): void => void sound.tone({ freq: last ? 1760 : 880, release: 0.12, gain: 0.12 });
export const tick = (): void => void sound.click({ freq: 1700, gain: 0.16 });
export const knob = (): void => void sound.click({ freq: 700, gain: 0.3 });
/** 把相紙抽走 */
export const pull = (): void => void sound.noise({ release: 0.22, gain: 0.18, filter: { type: 'highpass', freq: 1200, to: 4200 } });
