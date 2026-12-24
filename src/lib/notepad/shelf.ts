/**
 * 放紙的櫃子：IndexedDB `WemeeQuickMemo`。名稱、版本、結構和舊版完全一樣，舊筆記直接讀得到。
 * 契約在 docs/redesign/invariants.md 1.1。
 */
import type { Note } from './note';

const DB = 'WemeeQuickMemo';
const VERSION = 1;
const STORE = 'notes';

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB, VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (db.objectStoreNames.contains(STORE)) return;
    db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt', { unique: false });
  };
  // Safari 偶爾打開後兩個事件都不來，不能讓人一直對著空白的紙
  const giveUp = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('IndexedDB 沒有回應')), 5000));
  return Promise.race([done(request), giveUp]);
}

export type Shelf = Awaited<ReturnType<typeof openShelf>>;

export async function openShelf() {
  let db = await open();
  // 別的分頁要升級或刪除資料庫時讓開；手機切走很久，連線也可能被系統關掉
  const watch = () => {
    db.onversionchange = () => db.close();
  };
  watch();

  const tx = async (mode: IDBTransactionMode) => {
    try {
      return db.transaction(STORE, mode);
    } catch {
      db = await open();
      watch();
      return db.transaction(STORE, mode);
    }
  };
  /** 等整個交易寫完才算數，只等 request 的話，之後還可能因為空間不足整筆退回 */
  const write = async (work: (store: IDBObjectStore) => void) => {
    const t = await tx('readwrite');
    return new Promise<void>((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = t.onabort = () => reject(t.error ?? new Error('寫入被取消'));
      work(t.objectStore(STORE));
    });
  };

  return {
    get: async (id: string) => done<Note | undefined>((await tx('readonly')).objectStore(STORE).get(id)),
    all: async () => done<Note[]>((await tx('readonly')).objectStore(STORE).getAll()),
    /** 從最近寫的開始，一次一張。visit 回 false 就停。不一次全拿，圖多的時候會佔很多記憶體 */
    each: async (visit: (note: Note) => boolean | void) => {
      const request = (await tx('readonly')).objectStore(STORE).index('updatedAt').openCursor(null, 'prev');
      return new Promise<void>((resolve, reject) => {
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor || visit(cursor.value) === false) return resolve();
          cursor.continue();
        };
      });
    },
    put: (note: Note) => write((store) => store.put(note)),
    remove: (id: string) => write((store) => store.delete(id)),
  };
}
