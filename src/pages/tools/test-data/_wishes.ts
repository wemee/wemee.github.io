import type { FieldId } from '@/lib/testdata/batch';
import { BRAND_IDS, CARD_BRANDS, type CardBrand } from '@/lib/testdata/creditCard';
import type { TaxRule } from '@/lib/testdata/taxId';
import { type Holder, REGION_NAMES } from '@/lib/testdata/twId';

export interface Wishes {
  sexes: string[];
  resident: boolean;
  region: string;
  brands: CardBrand[];
  taxRules: string[];
}

export const NO_WISHES: Wishes = { sexes: [], resident: false, region: '', brands: [], taxRules: [] };

/** 表格上的勾選 → 產生的條件。沒勾就是都可以 */
export function optionsOf(w: Wishes) {
  const sexes = w.sexes.length ? w.sexes : ['male', 'female'];
  const holders = sexes.map((s) => (w.resident ? (s === 'male' ? 'foreignMale' : 'foreignFemale') : s)) as Holder[];
  const taxRule: TaxRule = w.taxRules.length === 1 ? (w.taxRules[0] as TaxRule) : 'any';
  return { holders, region: w.region, brands: w.brands, taxRule };
}

/** 真的有在限制什麼的條件，寫給領整批的人看。男女都勾等於沒勾；沒要匯出的欄位也不提 */
export function wordsOf(w: Wishes, fields: readonly FieldId[]): string[] {
  const words: string[] = [];
  if (fields.includes('id')) {
    if (w.sexes.length === 1) words.push(w.sexes[0] === 'male' ? '男' : '女');
    if (w.resident) words.push('居留證');
    if (w.region) words.push(REGION_NAMES[w.region]);
  }
  if (fields.includes('tax') && w.taxRules.length === 1) words.push(w.taxRules[0] === 'old' ? '舊規則也過的統編' : '只有新規則過的統編');
  if (fields.includes('card') && w.brands.length < BRAND_IDS.length) words.push(...BRAND_IDS.filter((id) => w.brands.includes(id)).map((id) => CARD_BRANDS[id].label));
  return words;
}
