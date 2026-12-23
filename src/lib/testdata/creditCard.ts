/** 信用卡號：發卡組織的開頭與長度，加上最後一碼的 Luhn 檢查碼。 */
import type { Rng } from '@/lib/kit/rng';

export type CardBrand = 'visa' | 'mastercard' | 'jcb' | 'amex';

export interface Card {
  brand: CardBrand;
  number: string;
  cvv: string;
  /** MM/YY */
  exp: string;
}

interface BrandRule {
  label: string;
  /** 開頭的號段，頭尾都包含 */
  ranges: readonly (readonly [number, number])[];
  length: number;
  cvv: number;
  /** 卡面上怎麼分組 */
  groups: readonly number[];
}

const FOURS = [4, 4, 4, 4] as const;

export const CARD_BRANDS: Record<CardBrand, BrandRule> = {
  visa: { label: 'Visa', ranges: [[4, 4]], length: 16, cvv: 3, groups: FOURS },
  // 2 開頭是 2017 年起的新號段，很多舊表單的正規表達式還不認得
  mastercard: { label: 'Mastercard', ranges: [[51, 55], [2221, 2720]], length: 16, cvv: 3, groups: FOURS },
  jcb: { label: 'JCB', ranges: [[3528, 3589]], length: 16, cvv: 3, groups: FOURS },
  amex: { label: '美國運通', ranges: [[34, 34], [37, 37]], length: 15, cvv: 4, groups: [4, 6, 5] },
};

export const BRAND_IDS = Object.keys(CARD_BRANDS) as CardBrand[];

/** 最後一碼要是多少，整串才會通過 Luhn。payload 不含最後一碼 */
export function luhnCheckDigit(payload: string): string {
  let sum = 0;
  let double = true; // 檢查碼在 payload 右邊一格，所以從最右邊那碼開始乘 2
  for (let i = payload.length - 1; i >= 0; i--) {
    let n = Number(payload[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return String((10 - (sum % 10)) % 10);
}

export function isLuhnValid(number: string): boolean {
  return /^\d{2,}$/.test(number) && luhnCheckDigit(number.slice(0, -1)) === number.slice(-1);
}

/** 只看開頭，還沒打完也認得；都不是就回 null */
export function brandOf(number: string): CardBrand | null {
  return (
    BRAND_IDS.find((id) =>
      CARD_BRANDS[id].ranges.some(([from, to]) => {
        const digits = String(from).length;
        const head = Number(number.slice(0, digits));
        return number.length >= digits && head >= from && head <= to;
      }),
    ) ?? null
  );
}

/** 每一組從第幾碼開始，畫面上在那裡留空 */
export function groupStarts(number: string): number[] {
  const brand = brandOf(number);
  const groups = brand && CARD_BRANDS[brand].length === number.length ? CARD_BRANDS[brand].groups : [4, 4, 4, 4, 3];
  const starts: number[] = [];
  let at = 0;
  for (const size of groups) {
    if (at < number.length) starts.push(at);
    at += size;
  }
  return starts;
}

export function generateCard(rng: Rng, brands: readonly CardBrand[] = [], now = new Date()): Card {
  const brand = rng.pick(brands.length ? brands : BRAND_IDS);
  const rule = CARD_BRANDS[brand];
  const [from, to] = rng.pick(rule.ranges);
  let payload = String(rng.int(from, to));
  while (payload.length < rule.length - 1) payload += rng.int(0, 9);

  // 都是一到五年後，才不會產生已經過期的
  const exp = new Date(now.getFullYear() + 1, now.getMonth() + rng.int(0, 48), 1);
  let cvv = '';
  while (cvv.length < rule.cvv) cvv += rng.int(0, 9);
  return {
    brand,
    number: payload + luhnCheckDigit(payload),
    cvv,
    exp: `${String(exp.getMonth() + 1).padStart(2, '0')}/${String(exp.getFullYear()).slice(-2)}`,
  };
}
