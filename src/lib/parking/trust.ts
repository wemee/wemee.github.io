/** 找車的工具記錯比沒記更糟。「能不能說得這麼肯定」都在這裡決定 */
import { POOR_ACCURACY_M } from './geo';
import { arrivedWithin, type Fix } from './wayfind';

/** 停好這麼久以後才量到的座標，不能再當作車的位置 */
export const FIX_LIVES_MS = 45_000;
/** 停好以後大概幾秒開始走；之後每一秒，人離車可能多這麼多公尺 */
const LEAVING_S = 5, WALKING = 1.5;

/** 拿 moment 之後量到的座標當作車的位置，誤差有多大。隔太久回 null */
export function fixAt(fix: Fix, moment: number): Fix | null {
  const late = (fix.at - moment) / 1000;
  if (late * 1000 > FIX_LIVES_MS) return null;
  return { ...fix, accuracy: fix.accuracy + Math.max(0, late - LEAVING_S) * WALKING };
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
