/**
 * 沒人用的時候自己演的那一段：打 12:34、種下去、時間快轉、冒出來。
 * 只算「第 t 秒的時候土裡有誰」，版面測試也照這份劇本走一遍；按鍵和動作在 _app.ts。
 */
import { depthOf, type Guest } from './layout';
import { EXTRA, HOT, parseDigits } from './time';

export const SCRIPT = { digits: '1234', plant: 1.7, rush: 3, hot: 5.6, pop: 7.1, end: 10.6 };
export const DEMO_ID = 1000;
/** 旁邊已經在睡的幾朵：第幾種、還有幾秒。手機只放得下第一朵，要睡得夠深，才不會頂到 5 分鐘那條線上的字 */
const SLEEPERS = [[2, 72 * 60 + 15], [3, 33 * 60 + 20], [6, 45 * 60 + 8]] as const;
/** 每一圈換一種菇來種。玫瑰菇不上場：太胖，最後一分鐘會擠到 5 分鐘那條線上的字 */
const KINDS = [0, 7, 4, 9, 10, 8];
const FIRST = parseDigits(SCRIPT.digits) + EXTRA;

const leftAt = (t: number): number => {
  if (t < SCRIPT.rush) return FIRST - Math.max(0, t - SCRIPT.plant);
  if (t < SCRIPT.hot) {
    // 在土裡等速往上爬，不是等速過時間，不然最後一段會一閃就沒了
    const from = depthOf(FIRST, 2400);
    const u = from + (depthOf(HOT, 2400) - from) * ((t - SCRIPT.rush) / (SCRIPT.hot - SCRIPT.rush));
    return 240 * (Math.exp(u * Math.log(1 + 2400 / 240)) - 1);
  }
  if (t < SCRIPT.pop) return HOT * (1 - (t - SCRIPT.hot) / (SCRIPT.pop - SCRIPT.hot));
  return SCRIPT.pop - t;
};

export const demoId = (round: number): number => DEMO_ID + 10 + round;

export function demoGuests(t: number, round: number, wide: boolean): Guest[] {
  const left = leftAt(t);
  const list: Guest[] = SLEEPERS.slice(0, wide ? 3 : 1).map(([kind, s], i) => ({ id: DEMO_ID + i, kind, left: s - (FIRST - left) }));
  if (t > SCRIPT.plant && t < SCRIPT.end) list.push({ id: demoId(round), kind: KINDS[round % KINDS.length], left });
  return list.sort((a, b) => a.left - b.left);
}
