/**
 * 十二個坑。存在 localStorage `t3calc`，固定 12 筆，順序就是坑的編號。
 *
 * 舊版每筆是 { title, t3 }，t3 是「那天午夜起算的秒數」，沒寫是哪一天。
 * 現在多寫 at（真正的時刻）和 kind（哪一種菇），title、t3 照舊寫，
 * 所以快取裡的舊頁面打開也讀得懂。
 */
import { EXTRA, midnight } from './time';

export const KEY = 't3calc';
export const BEDS = 12;
/** 冒出來沒人拔，留半小時就收掉（地點留著） */
export const LINGER = 30 * 60;
/** 舊版最多打 5 碼，9:99:99 加 5 分鐘 */
const OLD_MAX = 9 * 3600 + 99 * 60 + 99 + EXTRA;

export interface Bed {
  title: string;
  /** 什麼時候冒，epoch 毫秒。null 是空的坑（地點可能還在） */
  at: number | null;
  /** 哪一種菇，0～11 */
  kind: number;
}

export const emptyBeds = (): Bed[] => Array.from({ length: BEDS }, (_, i) => ({ title: '', at: null, kind: i }));

/** guessed：有幾朵是舊版存的、日期是猜的 */
export function readBeds(raw: string | null, now: number): { beds: Bed[]; guessed: number } {
  const beds = emptyBeds();
  let guessed = 0;
  let data: unknown;
  try {
    data = JSON.parse(raw ?? '[]');
  } catch {
    return { beds, guessed };
  }
  if (!Array.isArray(data)) return { beds, guessed };

  data.slice(0, BEDS).forEach((item, i) => {
    if (!item || typeof item !== 'object') return;
    const bed = beds[i];
    if (typeof item.title === 'string') bed.title = item.title;
    if (Number.isInteger(item.kind) && item.kind >= 0 && item.kind < BEDS) bed.kind = item.kind;
    if (Number.isFinite(item.at)) bed.at = item.at;
    else if (Number.isFinite(item.t3)) {
      bed.at = guessDay(item.t3, now);
      if (bed.at !== null) guessed++;
    }
    if (bed.at !== null && now - bed.at > LINGER * 1000) bed.at = null;
  });
  return { beds, guessed };
}

/**
 * 舊資料沒有日期。當成今天；今天的話太久以後才會冒（舊版打不出來），就是昨天跨夜的。
 * 已經過了 LINGER 的由上面收掉。
 */
function guessDay(t3: number, now: number): number | null {
  const today = midnight(now);
  const yesterday = midnight(today - 1);
  for (const day of [today, yesterday]) {
    const at = day + t3 * 1000;
    if (at - now <= OLD_MAX * 1000) return at;
  }
  return null;
}

export function writeBeds(beds: Bed[], now: number): string {
  return JSON.stringify(
    beds.map(({ title, at, kind }) => ({ title, t3: at === null ? null : Math.round((at - midnight(now)) / 1000), at, kind })),
  );
}

/** 還沒取名字、也沒在用的坑；都滿了回 -1 */
export const freeBed = (beds: Bed[]): number => beds.findIndex((b) => b.at === null && !b.title.trim());

/** 挑一種現在沒人用的菇，從這個坑原本的開始找 */
export function freeKind(beds: Bed[], from: number): number {
  const used = new Set(beds.filter((b) => b.at !== null).map((b) => b.kind));
  for (let i = 0; i < BEDS; i++) if (!used.has((from + i) % BEDS)) return (from + i) % BEDS;
  return from;
}
