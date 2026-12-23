/** 鋼撞鋼的聲音，三個地方共用。鋼塊的泛音不是整數倍，所以聽起來是「喀」不是「噹」 */
import { sound } from '../../kit/sound';

const PARTIALS = [1, 2.76, 5.4];

export interface Clank {
  /** 基音，越大塊越低 */
  freq: number;
  gain?: number;
  pan?: number;
  delay?: number;
  /** 1 是整個響完，密的時候給小一點，才不會糊成一片 */
  ring?: number;
}

export function clank({ freq, gain = 0.3, pan = 0, delay = 0, ring = 1 }: Clank) {
  const count = ring < 0.5 ? 2 : 3;
  for (let i = 0; i < count; i++) {
    sound.tone({
      freq: freq * PARTIALS[i],
      type: i ? 'sine' : 'triangle',
      attack: 0.001,
      release: (0.16 * ring) / (i + 1) + 0.02,
      gain: (gain * 0.6) / (i + 1),
      pan,
      delay,
      id: `clank${i}`,
      gap: 14,
    });
  }
  sound.noise({ release: 0.018, gain: gain * 0.5, pan, delay, filter: { type: 'bandpass', freq: freq * 4, q: 0.8 }, id: 'clank-tick', gap: 14 });
}
