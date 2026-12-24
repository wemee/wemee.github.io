/**
 * 找車的工具記錯比沒記更糟。「能不能說得這麼肯定」都在這裡決定：
 * 座標放多久就不算、誤差多大就不能說到了、什麼時候該懷疑車早就不在那裡。
 */
import { haversineDistance, placeOf, POOR_ACCURACY_M, SAMPLE_DURATION_MS, type ParkingRecord } from './geo';
import { arrivedWithin, type Fix } from './wayfind';

/** 座標離停車那一刻超過這麼久，就當作沒抓過 */
export const FIX_LIVES_MS = 30_000;
/** 每隔一秒可能多差幾公尺：停好之前車還在開（時速 30），停好之後人用走的 */
const DRIVING = 8, WALKING = 1.5;

/** 用這個座標說「moment 那一刻在這裡」有多準。隔太久回 null */
export function fixAt(fix: Fix | null, moment: number): Fix | null {
  if (!fix || Math.abs(moment - fix.at) > FIX_LIVES_MS) return null;
  const early = (moment - fix.at) / 1000;
  const drift = early > 0 ? early * DRIVING : Math.max(0, -early - SAMPLE_DURATION_MS / 1000) * WALKING;
  return { ...fix, accuracy: fix.accuracy + drift };
}

/**
 * here＝就在旁邊；around＝在誤差圈裡面，方向和距離都沒有意義；away＝箭頭可以用。
 * 誤差 1500 公尺的紀錄，人剛好站在那個點上也不能說到了。
 */
export function closeness(meters: number, carAccuracy: number, myAccuracy: number): 'here' | 'around' | 'away' {
  const blur = Math.max(carAccuracy, myAccuracy);
  if (blur > POOR_ACCURACY_M) return meters <= blur ? 'around' : 'away';
  return meters <= arrivedWithin(carAccuracy, myAccuracy) ? 'here' : 'away';
}

const FAR_M = 1000;
const LONG_MS = 12 * 3_600_000;

/** 紀錄說還停著，但多半是忘了按「開走了」。far 比 long 確定：人在一公里外，不可能現在才要開走 */
export function maybeMoved(r: ParkingRecord, me: Fix | null, now: number): 'far' | 'long' | null {
  const car = placeOf(r);
  if (car && me && haversineDistance(me, car) - me.accuracy - car.accuracy > FAR_M) return 'far';
  return now - r.timestamp > LONG_MS ? 'long' : null;
}

/** 「跟上次一樣」是哪個上次：知道人在哪，就找這附近停過的；不知道或沒停過，就是最近那次 */
export function lastLabel(records: ParkingRecord[], me: Fix | null): string {
  const named = records.filter((r) => r.label);
  const near = me && me.accuracy <= POOR_ACCURACY_M && named.find((r) => {
    const car = placeOf(r);
    return car && car.accuracy <= POOR_ACCURACY_M && haversineDistance(me, car) < 200;
  });
  return (near || named[0])?.label ?? '';
}
