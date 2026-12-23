/**
 * 把手上的東西從這一頁交給下一頁，只能領一次。
 *
 * 內容放 IndexedDB，領取的鑰匙放 sessionStorage：只有「這個分頁的下一頁」拿得到，
 * 同時開著的其他分頁不會搶走。領到就刪；沒人領的 5 分鐘後過期，任何工具頁打開都會順手清掉
 * （可能是證件照，不能一直留在硬碟裡）。全程不經過網路。
 */
export interface Handed {
  files: File[];
  text: string;
}

const DB = 'wemee-tools-handoff';
const STORE = 'items';
const TICKET = 'wemee:tools:handoff';
const TTL = 5 * 60_000;

export interface Parcel {
  key: string;
  tool: string;
  at: number;
  text: string;
  /** 存 ArrayBuffer 而不是 File：Safari 無痕視窗不能把 Blob 放進 IndexedDB */
  files: { name: string; type: string; lastModified: number; data: ArrayBuffer }[];
}

export async function pack(key: string, tool: string, item: Partial<Handed>, at: number): Promise<Parcel> {
  const files = await Promise.all(
    (item.files ?? []).map(async (f) => ({
      name: f.name,
      type: f.type,
      lastModified: f.lastModified,
      data: await f.arrayBuffer(),
    })),
  );
  return { key, tool, at, text: item.text ?? '', files };
}

export const unpack = (p: Parcel): Handed => ({
  text: p.text,
  files: p.files.map((f) => new File([f.data], f.name, { type: f.type, lastModified: f.lastModified })),
});

export const isStale = (p: Pick<Parcel, 'at'>, now: number): boolean => !(now - p.at < TTL);

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    // Safari 偶爾打開後兩個事件都不來，不能讓使用者一直等
    const giveUp = setTimeout(() => reject(new Error('IndexedDB 沒有回應')), 4000);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'key' });
    request.onsuccess = () => (clearTimeout(giveUp), resolve(request.result));
    request.onerror = () => (clearTimeout(giveUp), reject(request.error));
  });
}

/** 開一次交易，等它真的寫完才回來（寫完才能換頁） */
async function withStore<T>(work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** 交出去。回 true 才代表下一頁拿得到；false 就請使用者到那一頁再選一次 */
export async function putHandoff(tool: string, item: Partial<Handed>): Promise<boolean> {
  try {
    const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const parcel = await pack(key, tool, item, Date.now());
    await withStore((store) => store.put(parcel));
    sessionStorage.setItem(TICKET, JSON.stringify({ key, tool }));
    return true;
  } catch (error) {
    console.warn('[handoff] 暫存失敗', error);
    return false;
  }
}

/**
 * 領東西，領完就刪。沒有鑰匙時連資料庫都不會打開，平常進站不花時間。
 * 鑰匙是給別的工具的（使用者中途改去別頁）就當作廢棄，一樣刪掉。
 */
export async function takeHandoff(tool: string): Promise<Handed | null> {
  try {
    const ticket = JSON.parse(sessionStorage.getItem(TICKET) ?? 'null') as { key: string; tool: string } | null;
    if (!ticket) return null;
    sessionStorage.removeItem(TICKET);
    let parcel: Parcel | undefined;
    await withStore((store) => {
      const request = store.get(ticket.key) as IDBRequest<Parcel | undefined>;
      request.onsuccess = () => {
        parcel = request.result;
        store.delete(ticket.key);
      };
      return request;
    });
    if (!parcel || ticket.tool !== tool || isStale(parcel, Date.now())) return null;
    return unpack(parcel);
  } catch (error) {
    console.warn('[handoff] 領取失敗', error);
    return null;
  }
}

/** 清掉沒人領的 */
export async function sweepHandoff(): Promise<void> {
  try {
    // 還沒用過交接的人，不要替他建一個空資料庫（Firefox 舊版沒有 databases()，那就照常打開）
    const known = await indexedDB.databases?.();
    if (known && !known.some((d) => d.name === DB)) return;
    await withStore((store) => {
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (isStale(cursor.value, Date.now())) cursor.delete();
        cursor.continue();
      };
      return request;
    });
  } catch (error) {
    console.warn('[handoff] 清理失敗', error);
  }
}
