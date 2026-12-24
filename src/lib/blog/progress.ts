/**
 * 讀到哪裡，只記在讀者自己的瀏覽器。
 * wemee:read ＝ { [slug]: [讀到最遠的比例 0–1, 那一節的 id] }
 */
import { read, write } from '@/lib/kit/store';

const KEY = 'wemee:read';
type Saved = Record<string, [number, string]>;
const valid = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);

export const allProgress = (): Saved => read<Saved>(KEY, {}, valid);
export const progressOf = (slug: string): number => allProgress()[slug]?.[0] ?? 0;
export function saveProgress(slug: string, ratio: number, section: string): void {
  write(KEY, { ...allProgress(), [slug]: [Math.round(ratio * 1000) / 1000, section] });
}
/** 讀到這裡就算讀完，剩下的是參考資料與標籤 */
export const DONE = 0.97;
