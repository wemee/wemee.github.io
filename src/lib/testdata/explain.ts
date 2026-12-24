/** 把檢查碼的算式攤開，讓畫面一格一格對著號碼寫出來；也負責找出它抓不到的地方。 */
import { isLuhnValid } from './creditCard';
import { TAX_WEIGHTS, isValidTaxId, taxIdSums } from './taxId';
import { LETTER_VALUE, REGION_LETTERS, isValidTwId } from './twId';

export type Kind = 'id' | 'tax' | 'card';

export interface Column {
  char: string;
  /** 乘多少。字母要拆成兩位數，寫的是它換成的數字 */
  times: string;
  /** 乘完變多少，十位和個位要拆開加的會寫成 1+4 */
  gives: string;
}

export interface Working {
  columns: Column[];
  /** 通常只有一個；統編第 7 碼是 7 時有兩個，過一個就好 */
  sums: number[];
  divisor: 5 | 10;
  /** 照規則算，過不過 */
  pass: boolean;
  /** 不用算就知道錯的地方 */
  broken: string | null;
  /** 最後一碼改成哪些會過 */
  fixes: string[];
}

export function isValid(kind: Kind, number: string): boolean {
  if (kind === 'card') return isLuhnValid(number);
  return kind === 'id' ? isValidTwId(number) : isValidTaxId(number);
}

const split = (product: number) => (product > 9 ? `1+${product - 10}` : String(product));

function columnsOf(kind: Kind, number: string): { columns: Column[]; sums: number[] } {
  const chars = [...number];
  if (kind === 'card') {
    let sum = 0;
    const columns = chars.map((char, i) => {
      const n = Number(char);
      const doubled = (chars.length - i) % 2 === 0;
      const product = doubled ? n * 2 : n;
      sum += product > 9 ? product - 9 : product;
      return { char, times: doubled ? '×2' : '×1', gives: split(product) };
    });
    return { columns, sums: [sum] };
  }
  if (kind === 'tax') {
    const columns = chars.map((char, i) => {
      const product = Number(char) * TAX_WEIGHTS[i];
      const tens = Math.floor(product / 10);
      const gives = i === 6 && char === '7' ? '1/0' : tens ? `${tens}+${product % 10}` : String(product);
      return { char, times: `×${TAX_WEIGHTS[i]}`, gives };
    });
    return { columns, sums: taxIdSums(number) };
  }
  let sum = 0;
  const columns = chars.map((char, i) => {
    if (i === 0) {
      const value = LETTER_VALUE[char];
      sum += Math.floor(value / 10) + (value % 10) * 9;
      return { char, times: `→${value}`, gives: `${Math.floor(value / 10)}+${(value % 10) * 9}` };
    }
    const weight = i === 9 ? 1 : 9 - i;
    sum += Number(char) * weight;
    return { char, times: `×${weight}`, gives: String(Number(char) * weight) };
  });
  return { columns, sums: [sum] };
}

export function explain(kind: Kind, number: string): Working {
  const last = number.length - 1;
  return {
    ...columnsOf(kind, number),
    divisor: kind === 'tax' ? 5 : 10,
    pass: isValid(kind, number),
    broken: kind === 'id' && !'1289'.includes(number[1]) ? '第 2 碼只會是 1、2、8、9' : null,
    fixes: digits.filter((d) => isValid(kind, number.slice(0, last) + d)),
  };
}

const digits = [...'0123456789'];

/** 這一格可以改成哪些字。畫面上改得到的和漏洞清單算的是同一份，計數才不會對不起來 */
export const choicesAt = (kind: Kind, at: number): readonly string[] => (kind === 'id' && at === 0 ? REGION_LETTERS : digits);

export interface Hole {
  at: number;
  to: string;
}

/** 只改一格，它還是說對的改法。身分證的字母也算：有些字母換過去，總和的個位數一樣 */
export function holes(kind: Kind, number: string): Hole[] {
  return [...number].flatMap((char, at) =>
    choicesAt(kind, at)
      .filter((to) => to !== char && isValid(kind, replaceAt(number, at, to)))
      .map((to) => ({ at, to })),
  );
}

/** 改一格總共有幾種改法 */
export const waysToChange = (kind: Kind, number: string) => [...number].reduce((sum, _, at) => sum + choicesAt(kind, at).length - 1, 0);

export const holeKey = (hole: Hole) => `${hole.at}${hole.to}`;

/** 現在這個改法騙過它了，就記進找到的清單。記得進去的一定在 holes() 裡，所以不會比總數多 */
export function noteHole(kind: Kind, original: string, now: string, found: readonly string[]): readonly string[] {
  const change = changeOf(original, now);
  if (change.type !== 'one' || !isValid(kind, original) || !isValid(kind, now)) return found;
  const key = holeKey(change);
  return found.includes(key) ? found : [...found, key];
}

export const replaceAt = (text: string, at: number, char: string) => text.slice(0, at) + char + text.slice(at + 1);

export const swapAt = (text: string, at: number) =>
  text.slice(0, at) + text[at + 1] + text[at] + text.slice(at + 2);

export type Change =
  | { type: 'none' }
  | { type: 'one'; at: number; from: string; to: string }
  /** 隔壁兩碼對調，at 是左邊那碼 */
  | { type: 'swap'; at: number }
  | { type: 'many' };

/** 跟原本的號碼比，動了什麼 */
export function changeOf(before: string, after: string): Change {
  const at = [...before].flatMap((char, i) => (char === after[i] ? [] : [i]));
  if (!at.length) return { type: 'none' };
  if (at.length === 1) return { type: 'one', at: at[0], from: before[at[0]], to: after[at[0]] };
  if (at.length === 2 && at[1] === at[0] + 1 && swapAt(before, at[0]) === after) return { type: 'swap', at: at[0] };
  return { type: 'many' };
}

const recognise = (text: string): { kind: Kind; number: string } | null => {
  const number = text.replace(/[ -]/g, '');
  if (/^[A-Z]\d{9}$/.test(number)) return { kind: 'id', number };
  if (/^\d{8}$/.test(number)) return { kind: 'tax', number };
  if (/^\d{12,19}$/.test(number)) return { kind: 'card', number };
  return null;
};

/** 全形轉半形、拿掉看不見的字（手機複製號碼常常夾著），一律大寫 */
const tidy = (text: string) =>
  text
    .slice(0, 500)
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .trim()
    .toUpperCase();

/** 一段文字裡每一組認得的號碼 */
const within = (clean: string) =>
  (clean.match(/\b[A-Z]?\d(?:[ -]?\d)+\b/g) ?? []).map(recognise).filter((hit) => hit !== null);

/** 貼上來的是哪一種號碼。認不得回 null */
export function sniff(text: string): { kind: Kind; number: string } | null {
  const clean = tidy(text);
  const whole = recognise(clean);
  if (whole) return whole;
  // 連著旁邊的字一起複製來的，像「統一編號：04595257」。剛好只有一組才算
  const hits = within(clean);
  return new Set(hits.map((hit) => hit.number)).size === 1 ? hits[0] : null;
}

/** 認不得的時候要跟人說為什麼 */
export function whyNot(text: string): string {
  const clean = tidy(text);
  if (!clean) return '剪貼簿是空的。先去複製一組，或直接打在這一格。';
  if (/^[A-Z]{2}\d{8}$/.test(clean)) return '這是舊式的居留證號（兩個英文字母），2021 年起換成新的格式了，這裡只驗新的。';
  if (new Set(within(clean).map((hit) => hit.number)).size > 1) return '這裡面不只一組號碼。一次貼一組，才知道你要驗哪一組。';
  return '看不出是哪一種。身分證字號是 1 個英文字母加 9 個數字，統編 8 碼，卡號 12 到 19 碼。';
}
