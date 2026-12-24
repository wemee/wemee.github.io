/** 時刻與輸入。秒數一律是整數，時刻一律是 epoch 毫秒 */

/** 舊的打完，同一個地方 5 分鐘後長新的 */
export const EXTRA = 5 * 60;
/** 最後一分鐘：天空變黃、開始敲門、發通知 */
export const HOT = 60;
export const MAX_DIGITS = 6;

/** 像微波爐：從右邊推進來，後兩碼是秒、再兩碼是分。90 就是 90 秒，不擋 */
export function parseDigits(digits: string): number {
  const d = digits.padStart(6, '0');
  return Number(d.slice(0, 2)) * 3600 + Number(d.slice(2, 4)) * 60 + Number(d.slice(4, 6));
}

/** 貼上「1:23:45」「01時23分45秒」「12345」都認得；不是時間就回 null */
export function digitsFrom(text: string): string | null {
  const t = text.trim();
  if (/^\d{1,6}$/.test(t)) return t.replace(/^0+/, '');
  const parts = /^(?:(\d{1,2})\s*[:：時]\s*)?(\d{1,2})\s*[:：分]\s*(\d{1,2})\s*秒?$/.exec(t);
  if (!parts) return null;
  const [, h = '', m, s] = parts;
  return (h + m.padStart(2, '0') + s.padStart(2, '0')).replace(/^0+/, '');
}

const two = (n: number) => String(n).padStart(2, '0');

/** 倒數：3 小時內看得出時分秒，一小時內不寫 0:，最後一分鐘只剩秒 */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < HOT) return String(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** 給人念的：1 小時 5 分、12 分 30 秒、8 秒 */
export function spoken(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return m ? `${h} 小時 ${m} 分` : `${h} 小時`;
  if (m) return s % 60 && m < 20 ? `${m} 分 ${s % 60} 秒` : `${m} 分`;
  return `${s} 秒`;
}

/** 14:32:10；不是今天就在前面寫「明天」 */
export function clock(at: number, now: number): string {
  const d = new Date(at);
  const days = Math.round((midnight(at) - midnight(now)) / 86_400_000);
  const day = days === 0 ? '' : days === 1 ? '明天 ' : days === -1 ? '昨天 ' : `${d.getMonth() + 1}/${d.getDate()} `;
  return `${day}${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

export function midnight(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** 遊戲裡寫還剩 remaining 秒，在 seenAt 那一刻看到的 → 新的什麼時候冒 */
export const popAt = (remaining: number, seenAt: number): number => Math.round(seenAt / 1000) * 1000 + (remaining + EXTRA) * 1000;

/** 還有幾秒；已經冒了是負的 */
export const left = (at: number, now: number): number => (at - now) / 1000;
