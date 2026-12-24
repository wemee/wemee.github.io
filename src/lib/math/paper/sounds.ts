/** 桌面上的聲音。都很短、很小聲；要別的聲音直接用 '@/lib/kit' 的 sound */
import { sound } from '@/lib/kit';

/** 筆尖點到紙 */
export const tap = () => sound.noise({ release: 0.035, gain: 0.12, filter: { type: 'bandpass', freq: 2600, q: 1.2 }, id: 'tap', gap: 60 });

/** 卡進對的位置：兩聲木頭，clear 給「找到了」用 */
export const snap = () => {
  sound.tone({ freq: 1250, to: 900, type: 'triangle', attack: 0.001, release: 0.06, gain: 0.16, id: 'snap', gap: 90 });
  sound.noise({ release: 0.02, gain: 0.1, filter: { type: 'highpass', freq: 3000 }, id: 'snap2', gap: 90 });
};

/** 鉛筆在紙上劃過去。拖曳時每次移動都可以叫，會自己限流；amount 0～1 是手有多快 */
export const scratch = (amount = 0.5) =>
  sound.noise({ attack: 0.01, release: 0.07, gain: 0.015 + 0.035 * Math.min(amount, 1), filter: { type: 'bandpass', freq: 3400 + 1200 * amount, q: 0.8 }, id: 'scratch', gap: 55 });

/** 紅筆打勾 */
export const tick = () => {
  sound.noise({ id: 'tick1', release: 0.05, gain: 0.1, filter: { type: 'bandpass', freq: 2200, to: 3800, q: 1 } });
  sound.noise({ id: 'tick2', delay: 0.07, release: 0.12, gain: 0.12, filter: { type: 'bandpass', freq: 2600, to: 5200, q: 1 } });
};

/** 蓋章：桌子悶一聲，然後印章離開紙 */
export const stampThud = () => {
  sound.thud({ freq: 95, gain: 0.7 });
  sound.noise({ id: 'stamp1', release: 0.09, gain: 0.3, filter: { freq: 900 } });
  sound.noise({ id: 'stamp2', delay: 0.2, release: 0.06, gain: 0.06, filter: { type: 'highpass', freq: 2500 } });
  sound.chord(['G4', 'B4', 'D5', 'G5'], { strum: 0.07, delay: 0.24, gain: 0.12 });
};

/** 翻一頁 */
export const flip = () => sound.noise({ attack: 0.05, release: 0.22, gain: 0.14, filter: { type: 'bandpass', freq: 900, to: 4200, q: 0.7 } });
