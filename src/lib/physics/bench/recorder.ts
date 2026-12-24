/** 記錄紙：一行一行印，新的在最下面；訪客往回捲著看時不會被拉走。畫面在 Recorder.astro。 */
import { sound } from '@/lib/kit/sound';
import { find } from './dom';
import { writeNumber } from './numeral';

export interface Recorder {
  /** 印一行數字：左邊是條件，右邊（粗體）是量到的 */
  print(left: string, right?: string): void;
  /** 紅字，值得注意的現象。一次實驗最多一兩句，不要變成說明書 */
  note(text: string): void;
  /** 一小段曲線，高度自動撐滿 */
  chart(values: ArrayLike<number>, options?: { label?: string }): void;
  clear(): void;
}

/** 訪客可以一直轉旋鈕，紙不能無限長 */
const MAX_LINES = 120;

export function recorder(target: string | HTMLElement): Recorder {
  const el = find(target);
  const feed = (className: string, ...children: (string | Element)[]) => {
    const following = el.scrollTop + el.clientHeight > el.scrollHeight - 30;
    const li = document.createElement('li');
    li.className = className;
    li.append(...children);
    el.append(li);
    while (el.childElementCount > MAX_LINES) el.firstElementChild!.remove();
    if (following) el.scrollTop = el.scrollHeight;
    sound.noise({ id: 'ph-print', gap: 70, release: 0.05, hold: 0.03, gain: 0.05, filter: { type: 'bandpass', freq: 3400, q: 3 } });
  };
  const span = (text: string, tag = 'span') => {
    const el = document.createElement(tag);
    writeNumber(el, text);
    return el;
  };

  return {
    print: (left, right) => feed('', span(left), ...(right === undefined ? [] : [span(right, 'b')])),
    note: (text) => feed('note', span(text)),
    chart(values, { label } = {}) {
      const n = values.length;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < n; i++) {
        lo = Math.min(lo, values[i]);
        hi = Math.max(hi, values[i]);
      }
      const points = Array.from({ length: n }, (_, i) => `${((i / (n - 1)) * 200).toFixed(1)} ${(48 - ((values[i] - lo) / (hi - lo || 1)) * 44).toFixed(1)}`);
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 200 52');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', label ?? '曲線');
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', `M${points.join('L')}`);
      svg.append(path);
      feed('chart', ...(label ? [span(label)] : []), svg);
    },
    clear: () => el.replaceChildren(),
  };
}
