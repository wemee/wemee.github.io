/**
 * 檢查碼的規矩：兩位店員怎麼加、除什麼、漏掉哪些錯。沒有 DOM。
 * 一串書號是一排 0～10 的數字（10 寫成 X，只會在舊書號最後一碼）。
 */
export type Kind = 10 | 13;
export type Code = number[];

/** 舊書號從左到右 ×10…×1；新書號 1、3、1、3… */
export const weights = (kind: Kind): number[] => Array.from({ length: kind }, (_, i) => (kind === 10 ? 10 - i : i % 2 ? 3 : 1));
export const total = (code: Code): number => { const w = weights(code.length as Kind); return code.reduce((s, d, i) => s + d * w[i]!, 0); };
/** 指針停在哪一格。0 才放行 */
export const rest = (code: Code, divisor: number): number => total(code) % divisor;

export const show = (d: number): string => (d === 10 ? 'X' : String(d));

/** 照除數重配最後一碼。配不出一碼寫得下的（只有 11 寫得下 X），就改倒數第二碼再試 */
export function reissue(code: Code, divisor: number): Code {
  const kind = code.length as Kind, body = code.slice(0, -1);
  for (let tries = 0; tries < 10; tries++) {
    const short = total([...body, 0]) % divisor;
    const last = (divisor - short) % divisor; // 最後一碼的輕重在兩種書號都是 1
    if (last <= (kind === 10 && divisor === 11 ? 10 : 9)) return [...body, last];
    body[body.length - 1] = (body[body.length - 1]! + 1) % 10;
  }
  return code;
}

/** 造一本假書。pin 指定某一碼非得是某個數字；random 回 0～1 */
export function makeBook(kind: Kind, divisor: number, random: () => number, pin?: { at: number; digit: number }): Code {
  const digit = () => Math.floor(random() * 10);
  for (let tries = 0; tries < 5000; tries++) {
    const code = kind === 13 ? [9, 7, 8, ...Array.from({ length: 10 }, digit)] : Array.from({ length: 10 }, digit);
    if (pin && pin.at < kind - 1) code[pin.at] = pin.digit;
    const done = reissue(code, divisor);
    if (pin && done[pin.at] !== pin.digit) continue;
    // 新店員那本一定要有騙得過他的地方
    if (kind === 13 && !blindSpots(done).length) continue;
    return done;
  }
  throw new Error('造不出這本書');
}

/** 相鄰兩碼對調了新店員也不知道的位置（回左邊那一碼）：剛好差 5 */
export const blindSpots = (code: Code): number[] => code.slice(0, -1).flatMap((d, i) => (Math.abs(d - code[i + 1]!) === 5 ? [i] : []));

/** 舊書號改一碼的漏網之魚：第 at 碼差了 diff，總和差的是除數的倍數 */
export const slips = (divisor: number, at: number, diff: number): boolean => (weights(10)[at]! * diff) % divisor === 0;
export interface Hole { at: number; diff: number }
export const holes = (divisor: number): Hole[] =>
  weights(10).flatMap((_, at) => Array.from({ length: 9 }, (_, k) => ({ at, diff: k + 1 })).filter((h) => slips(divisor, at, h.diff)));
/** 任兩碼對調漏掉幾種（45 對 × 差 1～9） */
export function swapHoles(divisor: number): number {
  const w = weights(10);
  let count = 0;
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) for (let d = 1; d <= 9; d++) if (((w[i]! - w[j]!) * d) % divisor === 0) count++;
  return count;
}

export type Edit =
  | { type: 'same' }
  | { type: 'one'; at: number; from: number; to: number }
  | { type: 'swap'; a: number; b: number }
  | { type: 'many'; count: number };

/** 現在這串跟原本差在哪 */
export function edit(original: Code, now: Code): Edit {
  const off = now.flatMap((d, i) => (d === original[i] ? [] : [i]));
  if (!off.length) return { type: 'same' };
  const [a, b] = off as [number, number];
  if (off.length === 1) return { type: 'one', at: a, from: original[a]!, to: now[a]! };
  if (off.length === 2 && now[a] === original[b] && now[b] === original[a]) return { type: 'swap', a, b };
  return { type: 'many', count: off.length };
}

/** 打進來的書號：收全形、連字號、空白；讀不懂回 null */
export function parse(input: string): Code | null {
  const s = input.normalize('NFKC').toUpperCase().replace(/^\s*ISBN(-1[03])?\s*:?/, '').replace(/[\s\-‐-―−]/g, '');
  if (!/^(\d{9}[\dX]|\d{13})$/.test(s)) return null;
  return [...s].map((c) => (c === 'X' ? 10 : Number(c)));
}
