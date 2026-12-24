/** 四種鐘各自的聲音。都很短，連著撥也不會糊成一團 */
import { sound } from '@/lib/kit';
import type { Kind } from './eigen';

/** 齒輪一格。越靠近疊合聲音越高，閉著眼睛也知道快到了 */
export const cog = (near: number) =>
  sound.tone({ freq: 700 + 1100 * near * near, to: 420, type: 'triangle', attack: 0.001, release: 0.025, gain: 0.05 + 0.04 * near, id: 'cog', gap: 28 });

export function chime(kind: Kind, k = 1): void {
  if (kind === 'twin') {
    // 槌子在兩個鈴中間來回敲；倍率大的那條響得久
    const n = Math.abs(k) > 1.5 ? 13 : 8;
    for (let i = 0; i < n; i++) {
      const pan = i % 2 ? 0.35 : -0.35;
      sound.tone({ freq: i % 2 ? 2093 : 1760, type: 'square', attack: 0.001, release: 0.09, gain: 0.035, delay: i * 0.042, pan, id: `bell${i}`, gap: 200 });
      sound.tone({ freq: i % 2 ? 5270 : 4710, attack: 0.001, release: 0.13, gain: 0.03, delay: i * 0.042, pan, id: `bellhi${i}`, gap: 200 });
    }
  } else if (kind === 'cuckoo') {
    const low = k < 0 ? 0.84 : 1;
    for (const [i, f] of [784, 622].entries())
      sound.tone({ freq: f * low * 1.02, to: f * low, type: 'triangle', attack: 0.03, hold: 0.09, release: 0.12, gain: 0.2, delay: i * 0.26, id: `cuckoo${i}`, gap: 300 });
  } else {
    sound.tone({ freq: 1568, attack: 0.002, release: 0.9, gain: 0.12, id: 'ding', gap: 200 });
    sound.tone({ freq: 4186, attack: 0.001, release: 0.4, gain: 0.035, id: 'ding2', gap: 200 });
  }
}

/** 一個鐘走一格。一整面牆同時走，每個音高差一點點 */
export const tock = (i: number, pan: number, up: boolean) =>
  sound.tone({ freq: (up ? 1150 : 860) + ((i * 47) % 90), to: 500, type: 'triangle', attack: 0.001, release: 0.035, gain: 0.07, pan, id: `tock${i % 8}`, gap: 20 });

/** 落到桌上 */
export const land = () => {
  sound.thud({ freq: 120, gain: 0.35 });
  sound.tone({ freq: 2100, attack: 0.001, release: 0.16, gain: 0.03, delay: 0.02, id: 'rattle' });
};
