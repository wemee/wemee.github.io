/**
 * 走到哪了。存在 localStorage `wemee:rf:trek`，每一課沒有前一課的紀錄也要能玩。
 *   trek.finish('fresnel');                 // 解開了：綁布條、訊息往下走一段
 *   trek.keep('mast', 6);                   // 帶到後面的課用的東西
 *   const mast = trek.recall('mast', 1.5);  // 沒有就用預設值
 *   trek.legs                               // 訊息已經走完幾段山徑（0～5）
 */
import { createStore } from '@/lib/kit/store';
import { taipeiDate } from '@/lib/kit/rng';
import { LESSONS, type LessonSlug } from './story';

interface Trek {
  /** 課 → 解開的日期 */
  done: Partial<Record<LessonSlug, string>>;
  /** 帶著走的東西，名字由各課自己取，寫在 README */
  pack: Record<string, unknown>;
}

const store = createStore<Trek>({ key: 'wemee:rf:trek', version: 1, fallback: { done: {}, pack: {} } });
/** 欄位壞掉就當作還沒走過，不要讓頁面跟著掛 */
const load = (): Trek => {
  const { done, pack } = store.load() ?? {};
  return { done: done && typeof done === 'object' ? done : {}, pack: pack && typeof pack === 'object' ? pack : {} };
};
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => e.key === 'wemee:rf:trek' && changed());

export const trek = {
  /** 解開的日期（YYYY-MM-DD），還沒解開是 undefined */
  done: (slug: LessonSlug): string | undefined => load().done[slug],

  /** 回傳是不是第一次解開 */
  finish(slug: LessonSlug): boolean {
    const now = load();
    if (now.done[slug]) return false;
    now.done[slug] = taipeiDate();
    store.save(now);
    changed();
    return true;
  },

  /** 訊息一定要一段一段走：從第一課開始連續解開幾課 */
  get streak(): number {
    const { done } = load();
    const stop = LESSONS.findIndex((l) => !done[l.slug]);
    return stop < 0 ? LESSONS.length : stop;
  },

  /** 訊息走完幾段山徑。解開 link-budget 只是知道錢夠，還沒動；全部解開才到登山口 */
  get legs(): number {
    return Math.max(0, this.streak - 1);
  },

  keep(name: string, value: unknown): void {
    const now = load();
    now.pack[name] = value;
    store.save(now);
  },

  /** 型別和預設值不同就當作沒有，壞資料不會流進課裡 */
  recall<T>(name: string, fallback: T): T {
    const value = load().pack[name];
    return typeof value === typeof fallback ? (value as T) : fallback;
  },

  onChange(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
