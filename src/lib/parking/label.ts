/**
 * 「B2 C17」這行字：字模轉到哪裡 ⇄ 存進紀錄的 label。
 * 存的永遠是一行普通的字，跟舊版一樣；字模只是打這行字比較快的方法。
 */

/** 由上到下就是大樓由高到低，中間的空格是「沒有樓層」 */
export const FLOORS = [
  'RF', ...Array.from({ length: 12 }, (_, i) => `${12 - i}F`), '', ...Array.from({ length: 8 }, (_, i) => `B${i + 1}`),
];
export const ZONES = ['', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
export const DIGITS = ['', ...'0123456789'];

/** 舊版備註欄的上限，沿用 */
export const LABEL_MAX = 60;

export interface Dial {
  floor: string;
  zone: string;
  digits: [string, string, string];
  /** 字模拼不出來的（綠區 3-14、全聯對面），直接用打的；有它就不看 zone 和 digits */
  text: string;
}

export const emptyDial = (): Dial => ({ floor: '', zone: '', digits: ['', '', ''], text: '' });

export const cleanLabel = (raw: string) => raw.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX);

export const dialLabel = (d: Dial) => [d.floor, d.text || d.zone + d.digits.join('')].filter(Boolean).join(' ');

const HAN = '一二三四五六七八九十';
const FLOOR_AT_START: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^(?:RF|頂樓)(?![A-Z0-9])/i, () => 'RF'],
  [/^(?:地下|B)\s*(\d{1,2})(?:F|樓|層)?(?![A-Z0-9])/i, (m) => `B${+m[1]}`],
  [/^地下\s*([一二三四五六七八九十])(?:樓|層)/, (m) => `B${HAN.indexOf(m[1]) + 1}`],
  [/^(\d{1,2})\s*(?:F(?![A-Z0-9])|樓)/i, (m) => `${+m[1]}F`],
  [/^([一二三四五六七八九十])樓/, (m) => `${HAN.indexOf(m[1]) + 1}F`],
];

/** 把任何一行字轉回字模。轉不出來的部分原封不動放進 text */
export function parseDial(label: string): Dial {
  const dial = emptyDial();
  // 懶得按空白鍵的：B2C17
  let rest = cleanLabel(label).replace(/^(B\d|RF)(?=[A-Z]\d{1,3}$)/i, '$1 ');
  for (const [pattern, name] of FLOOR_AT_START) {
    const hit = rest.match(pattern);
    if (!hit || !FLOORS.includes(name(hit))) continue;
    dial.floor = name(hit);
    rest = rest.slice(hit[0].length).replace(/^[\s,、/-]+/, '');
    break;
  }
  const spot = rest.match(/^([A-Z]?)[ -]?(\d{0,3})$/i);
  if (!spot) return { ...dial, text: rest };
  dial.zone = spot[1].toUpperCase();
  dial.digits = [spot[2][0] ?? '', spot[2][1] ?? '', spot[2][2] ?? ''];
  return dial;
}
