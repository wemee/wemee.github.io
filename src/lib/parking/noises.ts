/** 停車場的聲音，全部合成 */
import { sound } from '@/lib/kit/sound';

/** 字模滑過一格：薄鐵片 */
export const slide = (up: boolean) => {
  sound.click({ freq: up ? 2300 : 1900, gain: 0.16, id: 'slide', gap: 28 });
  sound.noise({ release: 0.03, gain: 0.07, id: 'slide-n', gap: 28, filter: { type: 'bandpass', freq: 5200, q: 2 } });
};
/** 字模夾緊 */
export const clamp = () => {
  for (const [i, freq] of [1500, 1750, 2050].entries()) sound.click({ freq, gain: 0.3, delay: i * 0.045 });
};
/** 搖兩下，裡面的鋼珠 */
export const rattle = () => {
  for (let i = 0; i < 5; i++) sound.tone({ freq: 1250 + (i % 2) * 260 + Math.random() * 90, type: 'triangle', release: 0.03, gain: 0.13, delay: i * 0.042 });
};
/** 噴頭壓著的時候。放手叫回傳值的 stop */
export const spray = () => {
  const hiss = sound.noise({ attack: 0.03, hold: Infinity, release: 0.12, gain: 0.2, filter: { type: 'bandpass', freq: 5600, q: 0.7 } });
  const body = sound.noise({ attack: 0.03, hold: Infinity, release: 0.1, gain: 0.1, filter: { type: 'lowpass', freq: 900 } });
  return { stop() { hiss.stop(); body.stop(); } };
};
/** 整塊鐵板放到地上 */
export const drop = () => {
  sound.thud({ freq: 105, gain: 0.5 });
  for (const [freq, release] of [[423, 0.5], [871, 0.34], [1390, 0.22], [2210, 0.14]] as const) sound.tone({ freq, release, type: 'triangle', gain: 0.07 });
  sound.noise({ release: 0.12, gain: 0.2, filter: { type: 'highpass', freq: 2600 } });
};
/** 掀開 */
export const lift = () => {
  sound.noise({ release: 0.24, gain: 0.16, filter: { type: 'bandpass', freq: 1800, to: 5200, q: 1.2 } });
  for (const freq of [523, 1180, 1910]) sound.tone({ freq, to: freq * 1.05, release: 0.42, type: 'triangle', gain: 0.045 });
};
/** 遙控鎖車 */
export const lock = () => {
  for (const delay of [0, 0.15]) sound.tone({ freq: 2150, type: 'square', attack: 0.004, hold: 0.055, release: 0.03, gain: 0.07, delay });
};
/** 倒車雷達 */
export const radar = (near: number) => void sound.tone({ freq: 1000 + near * 260, type: 'square', attack: 0.003, hold: 0.05, release: 0.03, gain: 0.07 });
export const engine = () => {
  sound.tone({ freq: 62, to: 118, glide: 0.5, attack: 0.05, hold: 0.55, release: 0.4, type: 'sawtooth', gain: 0.12, filter: { freq: 420, to: 760 } });
  sound.noise({ attack: 0.1, hold: 0.5, release: 0.5, gain: 0.1, filter: { type: 'lowpass', freq: 500, to: 1100 } });
};
export const press = () => void sound.click({ freq: 900, gain: 0.25 });
