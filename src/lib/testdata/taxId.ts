/**
 * 公司統一編號。每一碼乘 1 2 1 2 1 2 4 1，乘出來的十位數和個位數拆開，全部加起來。
 * 原本要能被 10 整除；號碼快用完了，財政部請大家在 2023-03-31 前改成被 5 整除。
 * 說明與範例：https://www.fia.gov.tw/singlehtml/3?cntId=c4d9cff38c8642ef8872774ee9987283
 */
import type { Rng } from '@/lib/kit/rng';

export const TAX_WEIGHTS = [1, 2, 1, 2, 1, 2, 4, 1] as const;

/** 第 7 碼是 7 的時候 7×4=28 → 2+8=10，1 和 0 都可以算，所以會有兩個總和，過一個就好 */
export function taxIdSums(id: string): number[] {
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const product = Number(id[i]) * TAX_WEIGHTS[i];
    sum += i === 6 && id[i] === '7' ? 1 : Math.floor(product / 10) + (product % 10);
  }
  return id[6] === '7' ? [sum, sum - 1] : [sum];
}

/** divisor 給 10 就是舊規則 */
export function isValidTaxId(id: string, divisor: 5 | 10 = 5): boolean {
  return /^\d{8}$/.test(id) && taxIdSums(id).some((sum) => sum % divisor === 0);
}

/** any：新規則會過就好；old：舊規則也過；new：只有新規則會過，拿來測系統改了沒 */
export type TaxRule = 'any' | 'old' | 'new';

export function generateTaxId(rng: Rng, rule: TaxRule = 'any'): string {
  for (;;) {
    const id = String(rng.int(0, 99_999_999)).padStart(8, '0');
    if (!isValidTaxId(id)) continue;
    if (rule === 'any' || isValidTaxId(id, 10) === (rule === 'old')) return id;
  }
}
