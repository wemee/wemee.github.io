/** 這張桌子上的聲音：紙、筆芯、橡皮擦。全部是摩擦聲，只有最後的腳踏車鈴有音高。 */
import { sound } from '@/lib/kit/sound';

/** 一筆劃過紙：越長的筆畫越低、尾巴越輕 */
export const scratch = (seconds: number, soft = false) =>
  sound.noise({
    attack: 0.012, hold: Math.max(0, seconds * 0.55), release: Math.max(0.05, seconds * 0.45), gain: soft ? 0.11 : 0.17,
    filter: { type: 'bandpass', freq: (soft ? 2500 : 3300) * (0.9 + Math.random() * 0.2), to: soft ? 1900 : 2400, q: 0.8 }, id: 'scratch', gap: 30,
  });

/** 你寫一個字：兩三下短筆，筆尖先碰到紙面 */
export function write(strokes = 2) {
  sound.click({ freq: 900, gain: 0.05 });
  for (let i = 0; i < strokes; i++) {
    sound.noise({ delay: i * 0.085, attack: 0.008, hold: 0.025, release: 0.06, gain: 0.2, filter: { type: 'bandpass', freq: 3000 + Math.random() * 900, to: 2300, q: 0.9 }, id: `w${i}` });
  }
}
export const small = () => sound.noise({ attack: 0.005, release: 0.05, gain: 0.12, filter: { type: 'bandpass', freq: 4200, q: 1 }, id: 'small' });

export function rub() {
  for (let i = 0; i < 4; i++) {
    sound.noise({ delay: i * 0.062, attack: 0.02, release: 0.045, gain: 0.3, filter: { type: 'lowpass', freq: i % 2 ? 620 : 880, q: 1.4 }, id: `rub${i}` });
  }
}

/** 整張報紙翻過去 */
export function paper() {
  sound.noise({ attack: 0.09, release: 0.26, gain: 0.26, filter: { type: 'bandpass', freq: 900, to: 4200, q: 0.6 }, id: 'paper1' });
  sound.noise({ delay: 0.24, attack: 0.03, release: 0.22, gain: 0.22, filter: { type: 'bandpass', freq: 3800, to: 1100, q: 0.7 }, id: 'paper2' });
  sound.thud({ delay: 0.42, freq: 95, gain: 0.22, release: 0.1 });
}

export const pick = () => sound.click({ freq: 1500, gain: 0.035 });
export const tap = () => sound.click({ freq: 520, gain: 0.12 });
export const nope = () => {
  sound.click({ freq: 300, gain: 0.14 });
  sound.click({ freq: 250, gain: 0.12, delay: 0.09, id: 'nope2' });
};

/** 一列、一行或一宮滿了：手指在桌上敲兩下 */
export const row = () => {
  sound.thud({ freq: 210, gain: 0.16, release: 0.07 });
  sound.thud({ freq: 250, gain: 0.14, release: 0.07, delay: 0.1, id: 'row2' });
};

/** 送報腳踏車的鈴：撞針在兩片鈴殼上連敲 */
export function bell(at = 0) {
  for (const [ring, start] of [[0, at], [1, at + 0.42]]) {
    for (let i = 0; i < 9; i++) {
      const delay = start + i * 0.034;
      const gain = 0.085 * (1 - i * 0.05);
      sound.tone({ freq: 2093 + ring * 6, delay, attack: 0.001, release: 0.42, gain, id: `b${ring}${i}` });
      sound.tone({ freq: 3322, delay, attack: 0.001, release: 0.16, gain: gain * 0.6, id: `c${ring}${i}` });
      sound.tone({ freq: 5587, delay, attack: 0.001, release: 0.06, gain: gain * 0.35, id: `d${ring}${i}` });
    }
  }
}
