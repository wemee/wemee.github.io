/** 停車場的聲音，全部合成 */
import { sound } from '@/lib/kit/sound';

/** 遙控鎖車 */
export const lock = () => {
  for (const delay of [0, 0.15]) sound.tone({ freq: 2150, type: 'square', attack: 0.004, hold: 0.055, release: 0.03, gain: 0.07, delay });
};
/** 倒車雷達 */
export const radar = (near: number) => void sound.tone({ freq: 1000 + near * 260, type: 'square', attack: 0.003, hold: 0.05, release: 0.03, gain: 0.07 });
export const press = () => void sound.click({ freq: 900, gain: 0.25 });
