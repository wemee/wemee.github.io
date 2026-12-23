/**
 * 不會炸的 localStorage（JSON）。
 *   const todos = read('todos', [], Array.isArray);   write('todos', todos);
 *   const save = createStore({ key: 'farm', version: 2, fallback: {…}, migrate: (old, from) => … });
 *   const { value, isNew } = best('snakeBest', score);          // 越小越好：{ lower: true }
 * 舊站的 key 都是純 JSON（數字、陣列），read／write／best 可以直接接手，格式不變。
 */

/** 沒有、壞掉、check 不過都回 fallback */
export function read<T>(key: string, fallback: T, check?: (value: any) => boolean): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    return check && !check(value) ? fallback : value;
  } catch {
    return fallback;
  }
}

/** 寫不進去（無痕模式、空間滿了）回 false，不丟例外 */
export function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export interface StoreOptions<T> {
  key: string;
  version: number;
  fallback: T;
  /**
   * 把舊資料變成現在的格式。from 是舊版本號，0 代表導入版本之前的裸資料。
   * 丟例外就當作壞資料。
   */
  migrate?(old: any, from: number): T;
}

export interface Store<T> {
  load(): T;
  save(value: T): boolean;
}

/** 有版本的存檔，存成 { v, data }。讀不懂的舊資料會先備份到 `<key>:broken` 才回預設值 */
export function createStore<T>({ key, version, fallback, migrate }: StoreOptions<T>): Store<T> {
  const save = (data: T) => write(key, { v: version, data });
  return {
    save,
    load() {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(key);
        if (raw === null) return structuredClone(fallback);
        const saved = JSON.parse(raw);
        const wrapped = typeof saved?.v === 'number' && 'data' in saved;
        const from = wrapped ? saved.v : 0;
        const data = wrapped ? saved.data : saved;
        if (from === version) return data;
        // from 比較大：新版頁面存過、現在開到快取裡的舊版頁面
        if (!migrate || from > version) throw new Error(`${key} 沒辦法從 v${from} 轉成 v${version}`);
        const upgraded = migrate(data, from);
        save(upgraded);
        return upgraded;
      } catch {
        // 接下來的 save 會蓋掉它，先留一份，使用者的東西不能就這樣消失
        try {
          if (raw !== null) localStorage.setItem(`${key}:broken`, raw);
        } catch {
          // 連備份都寫不進去，代表 save 也寫不進去，原資料還在
        }
        return structuredClone(fallback);
      }
    },
  };
}

/**
 * 最佳紀錄，存成純數字。只給 key 就是讀；給 score 會比較，破紀錄才寫入。
 * value 是目前最佳（沒有紀錄是 null），isNew 是這次有沒有破。
 */
export function best(
  key: string,
  score?: number,
  { lower = false } = {},
): { value: number | null; isNew: boolean } {
  const value = read<number | null>(key, null, Number.isFinite);
  if (score === undefined || !Number.isFinite(score)) return { value, isNew: false };
  if (value !== null && (lower ? score >= value : score <= value)) return { value, isNew: false };
  write(key, score);
  return { value: score, isNew: true };
}
