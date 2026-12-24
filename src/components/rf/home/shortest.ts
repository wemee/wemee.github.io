/** 首頁那一題的答案：從稜線出發，最少走多久就能把話送到登山口 */
import { coverage } from '@/lib/rf/map/coverage';
import { distanceKm, link } from '@/lib/rf/map/sight';
import type { Spot } from '@/lib/rf/map/terrain';
import type { WalkField } from '@/lib/rf/map/walk';

/** 站到這麼近，用喊的就好，不算解出來 */
export const TOO_CLOSE_KM = 0.3;

export function shortestWalk(walk: WalkField, gate: Spot): { at: Spot; hours: number } {
  // 電波來回走同一條路，所以從登山口發射一次，就知道哪些地方可能通；再從最好走的開始精算
  const back = coverage(gate);
  const maybe: { at: Spot; hours: number }[] = [];
  for (let y = 0.2; y < 7.8; y += 0.06) {
    for (let x = 0.2; x < 13.8; x += 0.06) {
      const at = { x, y };
      if (back.at(at) > -4 && distanceKm(at, gate) > TOO_CLOSE_KM) maybe.push({ at, hours: walk.hoursTo(at) });
    }
  }
  maybe.sort((a, b) => a.hours - b.hours);
  return maybe.find((m) => link(m.at, gate).ok) ?? { at: gate, hours: Infinity };
}
