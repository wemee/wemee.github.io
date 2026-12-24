/** 兩腳規的聲音：一步一聲「喀」，尺越短越輕。快到耳朵分不出一步一步，就合成一段沙沙聲。剪尺是一聲剪刀 */
import { clamp, sound, type Sound, type Voice } from '@/lib/kit';

/** 一秒超過這麼多步，就不再一聲一聲響 */
export const BLUR = 26;
/** 這麼久沒有走下一格（捲出畫面、被打斷），那一段聲音自己收掉，毫秒 */
const LOST = 120;

/** 這把尺落腳有多重：125 公尺是 0，64 公里是 1 */
const heft = (ruler: number) => clamp((Math.log2(ruler) + 3) / 9, 0, 1);

export function createSteps(out: Sound = sound) {
  let last = 0;
  let blur: Voice | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hush = () => {
    clearTimeout(timer);
    blur?.stop(0.08);
    blur = null;
  };
  /** 一隻腳踩下去。other 是另一隻腳，聲音差一點點 */
  const tap = (ruler: number, other = false, gap = 35) => {
    const h = heft(ruler);
    out.click({ freq: (2700 - 1400 * h) * (other ? 0.92 : 1), gain: 0.05 + 0.12 * h, id: 'co-step', gap });
    out.noise({ release: 0.012 + 0.018 * h, gain: 0.03 + 0.06 * h, filter: { type: 'highpass', freq: 2800 }, id: 'co-grit', gap });
  };

  return {
    tap,
    /** 每一格叫一次：走到第幾步（有小數）、離上一格幾秒 */
    walk(k: number, dt: number, ruler: number) {
      const before = last;
      last = k;
      const rate = (k - before) / dt;
      if (rate > BLUR) {
        const freq = 1800 + 420 * Math.log2(rate / BLUR);
        blur ??= out.noise({ attack: 0.06, hold: 2, release: 0.1, gain: 0.02 + 0.04 * heft(ruler), filter: { type: 'bandpass', freq, q: 0.9 }, id: 'co-blur' });
        blur.glide(freq);
        clearTimeout(timer);
        timer = setTimeout(hush, LOST);
        return;
      }
      hush();
      // 最後一步算出來可能是 10.9999…
      const foot = Math.floor(k + 1e-6);
      if (foot > Math.floor(before + 1e-6)) tap(ruler, foot % 2 === 1);
    },
    /** 走完了，或中途被打斷 */
    rest() {
      last = 0;
      hush();
    },
    /** 剪刀：刀刃滑過去越來越響，喀一聲合起來。只有「喀」是排在後面的，沙沙聲排後面偶爾會爆一下 */
    snip() {
      out.noise({ attack: 0.1, release: 0.035, gain: 0.11, filter: { type: 'bandpass', freq: 2600, to: 6200, q: 1.2 }, id: 'co-blade', gap: 180 });
      out.click({ delay: 0.1, freq: 3200, gain: 0.14, id: 'co-shut', gap: 180 });
    },
  };
}
