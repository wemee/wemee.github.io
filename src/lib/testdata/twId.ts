/**
 * 身分證字號與新式外來人口統一證號（居留證，2021 起也是一個字母加九個數字）。
 * 字母換成兩位數，和後面的數字分別乘 1 9 8 7 6 5 4 3 2 1 1，加起來要能被 10 整除。
 */
import type { Rng } from '@/lib/kit/rng';

export type Holder = 'male' | 'female' | 'foreignMale' | 'foreignFemale';

/** 第二碼：1、2 是國民男女，8、9 是居留證男女 */
export const HOLDER_DIGIT: Record<Holder, string> = { male: '1', female: '2', foreignMale: '8', foreignFemale: '9' };

export const LETTER_VALUE: Record<string, number> = {
  A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34, J: 18,
  K: 19, L: 20, M: 21, N: 22, O: 35, P: 23, Q: 24, R: 25, S: 26, T: 27,
  U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33,
};

/** 第一次登記的地方。臺中縣、臺南縣、高雄縣、陽明山已經沒有了，但老號碼還在用 */
export const REGION_NAMES: Record<string, string> = {
  A: '臺北市', B: '臺中市', C: '基隆市', D: '臺南市', E: '高雄市',
  F: '新北市', G: '宜蘭縣', H: '桃園市', I: '嘉義市', J: '新竹縣',
  K: '苗栗縣', L: '臺中縣', M: '南投縣', N: '彰化縣', O: '新竹市',
  P: '雲林縣', Q: '嘉義縣', R: '臺南縣', S: '高雄縣', T: '屏東縣',
  U: '花蓮縣', V: '臺東縣', W: '金門縣', X: '澎湖縣', Y: '陽明山',
  Z: '連江縣',
};

export const REGION_LETTERS = Object.keys(LETTER_VALUE);

/** body 是字母後面的八碼（不含檢查碼） */
export function twIdCheckDigit(region: string, body: string): number {
  const value = LETTER_VALUE[region.toUpperCase()];
  if (value === undefined) throw new Error(`沒有這個字母：${region}`);
  if (!/^\d{8}$/.test(body)) throw new Error(`要八個數字，拿到的是：${body}`);
  let sum = Math.floor(value / 10) + (value % 10) * 9;
  for (let i = 0; i < 8; i++) sum += Number(body[i]) * (8 - i);
  return (10 - (sum % 10)) % 10;
}

export function isValidTwId(id: string): boolean {
  return /^[A-Z][1289]\d{8}$/.test(id) && twIdCheckDigit(id[0], id.slice(1, 9)) === Number(id[9]);
}

export function holderOf(id: string): Holder | null {
  return (Object.keys(HOLDER_DIGIT) as Holder[]).find((h) => HOLDER_DIGIT[h] === id[1]) ?? null;
}

export interface IdOptions {
  /** 空的就是男女都可以（只有國民） */
  holders?: readonly Holder[];
  /** 字母，不給就隨便 */
  region?: string;
}

export function generateTwId(rng: Rng, { holders = [], region }: IdOptions = {}): string {
  const letter = region || rng.pick(REGION_LETTERS);
  let body = HOLDER_DIGIT[rng.pick(holders.length ? holders : (['male', 'female'] as const))];
  while (body.length < 8) body += rng.int(0, 9);
  return letter + body + twIdCheckDigit(letter, body);
}
