/** 紀錄存在 localStorage，key 與格式跟舊版一樣。每次都重新讀再寫：另一個分頁可能也開著 */
import { parseRecords, trimRecords, type ParkingRecord } from './geo';

export const STORAGE_KEY = 'wemee_parking_records';
/** 讀不懂的舊內容先搬來這裡，不要被新的一筆蓋掉 */
export const BROKEN_KEY = 'wemee_parking_records_broken';

export function loadRecords(): ParkingRecord[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    return raw ? trimRecords(parseRecords(JSON.parse(raw))) : [];
  } catch (error) {
    console.warn('停車紀錄讀不出來', error);
    try { if (raw) localStorage.setItem(BROKEN_KEY, raw); } catch { /* 空間滿了，沒有別的地方可以放 */ }
    return [];
  }
}

/** 回傳 null 表示寫不進去（無痕視窗、空間滿了） */
export function changeRecords(change: (records: ParkingRecord[]) => ParkingRecord[]): ParkingRecord[] | null {
  const next = trimRecords(change(loadRecords()));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
  } catch (error) {
    console.warn('停車紀錄寫不進去', error);
    return null;
  }
}

export const patchRecord = (id: string, patch: Partial<ParkingRecord>) =>
  changeRecords((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r)));
