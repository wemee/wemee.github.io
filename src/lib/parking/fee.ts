/** 停車費大概多少。只算最常見的收法：第一個小時收整個小時，之後每 step 分鐘跳一次 */
const MINUTE = 60_000;

export interface Fee {
  now: number;
  /** 下一次跳錶還有幾毫秒、跳到多少 */
  left: number;
  next: number;
}

export function parkingFee(elapsed: number, rate: number, step: 30 | 60): Fee {
  const perStep = (rate * step) / 60;
  const first = 60 / step;
  // 剛好滿一小時還算一小時，超過才跳
  const steps = Math.max(first, Math.ceil(Math.max(0, elapsed) / (step * MINUTE)));
  return {
    now: Math.round(steps * perStep),
    left: steps * step * MINUTE - Math.max(0, elapsed),
    next: Math.round((steps + 1) * perStep),
  };
}

/** 停了多久：[3, '小時'], [12, '分'] */
export function stayParts(elapsed: number): [number, string][] {
  const minutes = Math.max(0, Math.floor(elapsed / MINUTE));
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), rest = minutes % 60;
  if (days) return hours ? [[days, '天'], [hours, '小時']] : [[days, '天']];
  if (hours) return rest ? [[hours, '小時'], [rest, '分']] : [[hours, '小時']];
  return [[rest, '分鐘']];
}

export const stayText = (elapsed: number) =>
  elapsed < MINUTE ? '不到 1 分鐘' : stayParts(elapsed).map(([n, unit]) => `${n} ${unit}`).join(' ');
