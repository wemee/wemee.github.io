import type { CardBrand } from '@/lib/testdata/creditCard';
import type { TaxRule } from '@/lib/testdata/taxId';
import type { Holder } from '@/lib/testdata/twId';

export interface Wishes {
  sexes: string[];
  resident: boolean;
  region: string;
  brands: CardBrand[];
  taxRules: string[];
}

/** 表格上的勾選 → 產生的條件。沒勾就是都可以 */
export function optionsOf(w: Wishes) {
  const sexes = w.sexes.length ? w.sexes : ['male', 'female'];
  const holders = sexes.map((s) => (w.resident ? (s === 'male' ? 'foreignMale' : 'foreignFemale') : s)) as Holder[];
  const taxRule: TaxRule = w.taxRules.length === 1 ? (w.taxRules[0] as TaxRule) : 'any';
  return { holders, region: w.region, brands: w.brands, taxRule };
}
