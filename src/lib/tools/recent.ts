/** 最近用過哪些工具。ToolLayout 會自動記；洞洞板拿來貼「昨天用過」。 */
import { read, write } from '@/lib/kit/store';

const KEY = 'wemee:tools:recent';

const load = () =>
  read<Record<string, number>>(KEY, {}, (v) => v !== null && typeof v === 'object' && !Array.isArray(v));

export function touch(id: string, now = Date.now()): void {
  write(KEY, { ...load(), [id]: now });
}

/** 新到舊 */
export function recent(): { id: string; at: number }[] {
  return Object.entries(load())
    .filter(([, at]) => Number.isFinite(at))
    .map(([id, at]) => ({ id, at }))
    .sort((a, b) => b.at - a.at);
}

const DAY = 86_400_000;

/** 「剛剛」「20 分鐘前」「昨天」。日子照使用者的日曆算，不是滿 24 小時才叫昨天 */
export function ago(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return '剛剛';
  if (minutes < 60) return `${minutes} 分鐘前`;
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(at)) / DAY);
  if (days <= 0) return `${Math.floor(minutes / 60)} 小時前`;
  return days === 1 ? '昨天' : `${days} 天前`;
}
