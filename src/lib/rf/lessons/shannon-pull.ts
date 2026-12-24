/**
 * 拉直的手感，和沒人碰的時候自己演的那一段。
 * 第一次下手的時機沒辦法挑，所以寫成純函式，每一個時間點都測過（shannon-pull.test.ts）：
 * 提示說往左，就不管什麼時候往左拖都要拉得直。
 */
import { clamp, ease, lerp } from '@/lib/kit/juice';

/** 還沒人拉的時候歪成這樣。往左拖是加，1 是剛好對準 */
export const LEAN = 0.25;
/** 自己演一輪要幾秒，和每一刻從第幾秒開始：拉直、開始鬆手、鬆完 */
export const SHOW = { every: 10.6, straight: 1.9, slip: 5.3, loose: 7.2 };

/** 自己演到第幾秒，該有多歪。從同一邊滑回去，不越過 1：歪到另一邊的話，「往左拖」就變成叫人越拖越遠 */
export function showTilt(seconds: number): number {
  const t = seconds % SHOW.every;
  if (t < SHOW.slip) return lerp(LEAN, 1, ease.inOutCubic(clamp(t / SHOW.straight, 0, 1)));
  return lerp(1, LEAN, ease.inOutCubic(clamp((t - SHOW.slip) / (SHOW.loose - SHOW.slip), 0, 1)));
}
export const showsLine = (seconds: number): boolean => {
  const t = seconds % SHOW.every;
  return t > SHOW.straight && t < SHOW.slip;
};

export interface Pull {
  /** 手拉到哪 */
  raw: number;
  /** 卡進去了沒 */
  locked: boolean;
}

/**
 * 手往 to 拉。靠近 1 會卡住，要多拉一截才掙得開；拉太快，從 1 上面跳過去也算經過。
 * first 是還沒拉直過的人的那一拖：卡住之後再往左多拖也不放開，另一邊也去不了。
 */
export function pullTo(now: Pull, to: number, first: boolean): Pull {
  if (first && now.locked) return now;
  const raw = first ? clamp(to, 0, 1) : clamp(to, -0.6, 2.2);
  const passed = !now.locked && (now.raw - 1) * (raw - 1) <= 0;
  if (passed) return { raw: 1, locked: true };
  return { raw, locked: Math.abs(raw - 1) < (now.locked ? 0.2 : 0.11) };
}
