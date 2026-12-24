/** 兩腳規走到一半的樣子。k 是走了幾步（可以有小數），0 和走完都是兩隻腳站在第一步上 */
import type { Pt, Walk } from './walk';

/** 走一圈踩過的地方：最後回到起點，再接第一步，頭尾才接得起來 */
export const trackOf = (w: Walk): Pt[] => {
  const feet = w.feet.length > 1 ? w.feet : [w.feet[0], w.feet[0]];
  return [...feet, feet[0], feet[1]];
};
/** 走完一圈要換幾次腳 */
export const lastStep = (w: Walk): number => Math.max(w.feet.length, 2);

export interface Pose {
  /** 踩著不動的腳、正在往前跨的腳 */
  stay: Pt;
  swing: Pt;
  /** 往陸地那一側的單位向量：兩腳規倒向那邊 */
  lean: Pt;
}

const leftOf = (a: Pt, b: Pt): number => Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;

/** reach：往前看幾步來決定倒向哪邊。一步在畫面上只有幾 px 的時候要看遠一點，不然會跟著小碼頭亂轉 */
export function poseAt(track: readonly Pt[], k: number, reach = 1): Pose {
  const n = track.length - 2;
  const ahead = (j: number) => (reach < 2 ? leftOf(track[j], track[j + 1]) : leftOf(track[j], track[(j + Math.min(reach, n >> 2 || 1)) % n]));
  const i = Math.min(Math.floor(k), track.length - 2);
  const f = i + 1 >= track.length - 1 ? 0 : k - i;
  const [a, b] = [track[i], track[i + 1]];
  const from = ahead(i);
  if (!f) return { stay: a, swing: b, lean: [Math.cos(from), Math.sin(from)] };
  const c = track[i + 2];
  const e = f * f * (3 - 2 * f);
  let turn = ahead(i + 1) - from;
  turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
  const t = from + turn * e;
  const lean: Pt = [Math.cos(t), Math.sin(t)];
  // 後腳往陸地那邊提起來、繞過前腳，像人走路
  const lift = Math.sin(Math.PI * f) * 0.35 * Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { stay: b, swing: [a[0] + (c[0] - a[0]) * e + lean[0] * lift, a[1] + (c[1] - a[1]) * e + lean[1] * lift], lean };
}

/** 兩個姿勢中間（把腳收短一半的時候） */
export function blend(a: Pose, b: Pose, s: number): Pose {
  const mix = (p: Pt, q: Pt): Pt => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
  const from = Math.atan2(a.lean[1], a.lean[0]);
  let turn = Math.atan2(b.lean[1], b.lean[0]) - from;
  turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
  return { stay: mix(a.stay, b.stay), swing: mix(a.swing, b.swing), lean: [Math.cos(from + turn * s), Math.sin(from + turn * s)] };
}

/** 走到第幾步：頭尾一步一步看得清楚，中間用跑的。s 從 0 到 1 */
export function pace(steps: number, s: number): number {
  const [head, tail] = [Math.min(5, steps * 0.4), Math.min(3, steps * 0.25)];
  if (s <= 0.36) return (s / 0.36) * head;
  if (s >= 0.82) return steps - tail + ((s - 0.82) / 0.18) * tail;
  const u = (s - 0.36) / 0.46;
  return head + (steps - head - tail) * u * u * (3 - 2 * u);
}

/** 走到第 k 步時，尺量到多長了 */
export const soFar = (w: Walk, k: number): number => (k >= lastStep(w) - 1 ? w.total : Math.min(Math.floor(k) + 1, w.steps) * w.ruler);
