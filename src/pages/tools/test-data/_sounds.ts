/** 櫃台的聲音，都很小聲：旁邊可能坐著同事 */
import { sound } from '@/lib/kit/sound';

/** 影印機的燈從左掃到右 */
export function scan(seconds: number) {
  sound.noise({ attack: 0.08, hold: seconds * 0.6, release: 0.18, gain: 0.05, filter: { type: 'bandpass', freq: 480, to: 1100, q: 1.4 } });
  sound.tone({ freq: 118, to: 132, type: 'sawtooth', attack: 0.06, hold: seconds * 0.6, release: 0.15, gain: 0.025, filter: { freq: 420 } });
  sound.click({ freq: 700, gain: 0.08, delay: seconds });
}

export function stamp() {
  sound.thud({ freq: 150, gain: 0.32, release: 0.1 });
  sound.noise({ release: 0.05, gain: 0.05, delay: 0.09, filter: { freq: 2600 } }); // 橡皮離開紙
}

/** 改一格：鉛筆一撇 */
export const pencil = () =>
  sound.noise({ id: 'pencil', attack: 0.004, release: 0.05, gain: 0.07, filter: { type: 'bandpass', freq: 2600 + Math.random() * 900, q: 2 } });

/** 紅筆圈起來 */
export function redPen() {
  sound.noise({ id: 'red', attack: 0.03, hold: 0.12, release: 0.14, gain: 0.07, delay: 0.05, filter: { type: 'bandpass', freq: 1500, to: 2700, q: 3 } });
}

/** 它沒發現 */
export const slipped = () => sound.chord(['E5', 'B5'], { strum: 0.09, release: 0.28, gain: 0.13, type: 'triangle' });
export const allFound = () => sound.chord(['E5', 'G#5', 'B5', 'E6'], { strum: 0.08, release: 0.5, gain: 0.2, type: 'triangle' });

/** 沿虛線撕下來 */
export function tear() {
  for (let i = 0; i < 9; i++) {
    sound.noise({ id: `tear${i}`, delay: i * 0.028, attack: 0.002, release: 0.03, gain: 0.05 + i * 0.006, filter: { type: 'highpass', freq: 1500 + i * 220 } });
  }
}
