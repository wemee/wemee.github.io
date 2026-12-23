/** 挖土、倒水、蟋蟀。全部合成，水聲跟著水頭寬度走：DFS 是細細一條，Prim 是嘩一聲。 */
import { clamp, sound } from '@/lib/kit';

let stream: ReturnType<typeof sound.noise> | null = null;

export const noises = {
  /** 挖一下；busy 0～1 是挖得多熱鬧 */
  dig(busy = 0.5) {
    const freq = 500 + Math.random() * 900;
    sound.noise({ id: 'dig', gap: 42, release: 0.035, gain: 0.05 + busy * 0.05, pan: Math.random() - 0.5, filter: { type: 'bandpass', freq, to: freq * 0.6, q: 1.4 } });
  },
  splash() {
    sound.noise({ release: 0.22, gain: 0.16, filter: { type: 'bandpass', freq: 1400, to: 380, q: 0.8 } });
    sound.sweep(420, 980, 0.09, { gain: 0.14 });
  },
  /** 每一幀告訴它：同時有幾格在進水、滿了幾成。沒有水在流就給 0 */
  flow(width: number, filled: number) {
    if (width <= 0) {
      stream?.stop(0.5);
      stream = null;
      return;
    }
    if (!stream) {
      if (!sound.ctx) return;
      stream = sound.noise({ hold: Infinity, attack: 0.05, gain: 0.001, filter: { type: 'bandpass', freq: 480, q: 1.1 } });
    }
    // 瓶子快裝滿時聲音會越來越高
    stream.glide(420 + filled * 1500, 0.15);
    stream.volume(clamp(0.012 + Math.sqrt(width) * 0.012, 0, 0.11), 0.12);
    if (Math.random() < 0.05 + width * 0.004) {
      const f = 380 + filled * 700 + Math.random() * 500;
      sound.sweep(f, f * 1.9, 0.05, { id: 'bubble', gap: 60, gain: 0.05, pan: Math.random() - 0.5 });
    }
  },
  step() {
    sound.click({ id: 'step', gap: 30, freq: 2300 + Math.random() * 500, gain: 0.045 });
  },
  chirp(times = 3) {
    for (let i = 0; i < times; i++)
      for (let j = 0; j < 4; j++)
        sound.tone({ id: `chirp${i}${j}`, freq: 4650 - i * 60, attack: 0.004, hold: 0.011, release: 0.012, gain: 0.1, delay: i * 0.19 + j * 0.03 });
  },
  drown() {
    sound.sweep(640, 110, 0.8, { gain: 0.2 });
    for (let i = 0; i < 5; i++) sound.sweep(260 + i * 90, 700 + i * 160, 0.07, { delay: 0.25 + i * 0.12, gain: 0.1 });
  },
  right() {
    sound.pluck('E5', { gain: 0.3 });
    sound.pluck('B5', { delay: 0.09, gain: 0.3 });
  },
  wrong() {
    sound.thud({ freq: 110, gain: 0.35 });
  },
  zoom() {
    sound.noise({ id: 'zoom', attack: 0.25, release: 0.35, gain: 0.05, filter: { freq: 200, to: 900 } });
  },
};
