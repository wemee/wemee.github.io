/** 夾子的聲音 */
import { sound } from '@/lib/kit/sound';

/** 棘輪：越緊越尖 */
export const ratchet = (gap: number) => {
  sound.click({ freq: 900 + (1 - Math.min(gap, 1)) * 1900, gain: 0.16, id: 'ratchet', gap: 26 });
};

/** 夾頭落在照片上 */
export const slam = () => {
  sound.thud({ freq: 74, gain: 0.5 });
  sound.noise({ release: 0.05, gain: 0.16, filter: { type: 'bandpass', freq: 2600, q: 0.8 } });
  sound.tone({ freq: 1244, type: 'triangle', release: 0.42, gain: 0.05 });
  sound.tone({ freq: 1987, type: 'sine', release: 0.24, gain: 0.03 });
};

/** 過了極限，照片裂開 */
export const crack = () => {
  sound.thud({ freq: 120, gain: 0.25 });
  for (let i = 0; i < 6; i++)
    sound.noise({ delay: i * 0.021 + Math.random() * 0.02, release: 0.018 + Math.random() * 0.03, gain: 0.26 - i * 0.03, filter: { type: 'highpass', freq: 1400 + Math.random() * 3200 } });
};

/** 夾不下去了 */
export const stuck = () => {
  sound.thud({ freq: 58, gain: 0.35, id: 'stuck', gap: 260 });
  sound.tone({ freq: 210, to: 170, type: 'square', release: 0.07, gain: 0.05, id: 'stuck2', gap: 260 });
};

/** 輸送帶上的小夾頭 */
export const stamp = () => {
  sound.thud({ freq: 104, gain: 0.32 });
  sound.click({ freq: 1500, gain: 0.12 });
};

export const saved = () => {
  sound.click({ freq: 1900, gain: 0.2 });
  sound.pluck('G4', { gain: 0.22, delay: 0.05 });
  sound.pluck('D5', { gain: 0.2, delay: 0.13 });
};
