/** 旋鈕的數值 ↔ 角度。build 時畫刻度與瀏覽器裡轉動用同一份，刻度才不會和指針對不上。 */

export interface KnobRange {
  min: number;
  max: number;
  step: number;
  /** log：每轉一樣的角度，乘上一樣的倍數（min 要大於 0） */
  scale?: 'linear' | 'log';
}

/** 從 7 點半轉到 4 點半 */
export const SWEEP = 270;

export const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** 數值在行程的哪裡，0～1 */
export function ratioOf({ min, max, scale }: KnobRange, value: number): number {
  const v = clamp(value, min, max);
  return scale === 'log' ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min);
}

export function valueOf({ min, max, scale }: KnobRange, ratio: number): number {
  const r = clamp(ratio, 0, 1);
  return scale === 'log' ? min * (max / min) ** r : min + r * (max - min);
}

/** 0 度是正上方 */
export const angleOf = (range: KnobRange, value: number) => +((ratioOf(range, value) - 0.5) * SWEEP).toFixed(3);

/** 對齊到 step，並去掉 0.30000000000000004 這種尾巴 */
export function snap({ min, max, step }: KnobRange, value: number): number {
  const places = Math.min(10, (String(step).split('.')[1]?.length ?? 0) + (String(min).split('.')[1]?.length ?? 0));
  return clamp(+(min + Math.round((value - min) / step) * step).toFixed(places), min, max);
}

type Mark = number | { at: number; text: string };

/** 刻度線放哪。沒指定要標哪些字，就挑一組整齊的數字 */
export function ticksOf(range: KnobRange, marks?: Mark[]): { minor: number[]; major: { at: number; text: string }[] } {
  const major = (marks ?? niceMarks(range)).map((m) => (typeof m === 'number' ? { at: m, text: String(m) } : m));
  const count = Math.round((range.max - range.min) / range.step);
  const minor =
    range.scale !== 'log' && count <= 12
      ? Array.from({ length: count + 1 }, (_, i) => snap(range, range.min + i * range.step))
      : Array.from({ length: 31 }, (_, i) => valueOf(range, i / 30));
  return { minor, major };
}

function niceMarks({ min, max, scale }: KnobRange): number[] {
  if (scale === 'log') {
    const out: number[] = [];
    for (let p = Math.floor(Math.log10(min)); p <= Math.log10(max) + 1e-9; p++) {
      const v = +(10 ** p).toPrecision(1);
      if (v >= min * 0.999 && v <= max * 1.001) out.push(v);
    }
    return out.length > 1 ? out : [min, max];
  }
  const span = max - min;
  const unit = 10 ** Math.floor(Math.log10(span));
  // 五到九個數字最好讀，太多會擠在一起
  const gap = [0.1, 0.2, 0.5, 1, 2].map((m) => m * unit).find((g) => span / g <= 6.01)!;
  const out: number[] = [];
  for (let i = Math.ceil(min / gap - 1e-9); i * gap <= max + gap * 1e-6; i++) out.push(+(i * gap).toFixed(8));
  return out;
}
