/** 圖上的字放哪裡（px）：給幾個候選位置，挑不壓到東西、也不出紙的。純計算 */
import { clamp } from '@/lib/kit/juice';
import type { Pt } from '../../paper/pen';

/** 一塊長方形，x、y 是正中間 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Label {
  w: number;
  h: number;
  /** 候選的正中間，越前面越想要 */
  spots: readonly Pt[];
}

export const overlap = (a: Box, b: Box): number =>
  Math.max(0, (a.w + b.w) / 2 - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 - Math.abs(a.y - b.y));

/** 一條線切成一串小方塊，字才知道要閃 */
export function along([ax, ay]: Pt, [bx, by]: Pt, thick = 6): Box[] {
  const n = Math.max(Math.ceil(Math.hypot(bx - ax, by - ay) / 8), 1);
  return Array.from({ length: n + 1 }, (_, k) => ({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n, w: thick, h: thick }));
}

/** 手寫字大約多寬：中文一格，數字和符號半格多一點 */
export const inkWidth = (text: string, size: number): number => [...text].reduce((s, c) => s + (c.charCodeAt(0) > 0x2e80 ? size : size * 0.55), 0);

/** 線的旁邊：a 到 b 之間 t 的地方，往 side 那邊讓開，字框剛好離線 gap px */
export function beside(a: Pt, b: Pt, t: number, side: 1 | -1, w: number, h: number, gap: number): Pt {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [(-dy / l) * side, (dx / l) * side];
  const far = (Math.abs(nx) * w + Math.abs(ny) * h) / 2 + gap;
  return [a[0] + dx * t + nx * far, a[1] + dy * t + ny * far];
}

/** 幾個標籤一起挑，壓到的面積加起來最小。都差不多就照候選的順序；最後一定夾在 paper 裡面 */
export function arrange(labels: readonly Label[], avoid: readonly Box[], paper: Box): Box[] {
  const inside = (l: Label, [x, y]: Pt): Box => ({
    w: l.w,
    h: l.h,
    x: clamp(x, paper.x - (paper.w - l.w) / 2, paper.x + (paper.w - l.w) / 2),
    y: clamp(y, paper.y - (paper.h - l.h) / 2, paper.y + (paper.h - l.h) / 2),
  });
  const choices = labels.map((l) =>
    l.spots.map((at, n) => {
      const box = inside(l, at);
      // 夾進來就會離開原本要標的地方，也算代價
      const moved = Math.hypot(box.x - at[0], box.y - at[1]) * l.h;
      return { box, cost: n * 4 + moved + avoid.reduce((s, b) => s + overlap(box, b), 0) };
    }));
  let best: Box[] = [];
  let least = Infinity;
  const pick = (n: number, got: Box[], cost: number) => {
    if (cost >= least) return;
    if (n === labels.length) return void ([best, least] = [got, cost]);
    for (const c of choices[n]) pick(n + 1, [...got, c.box], cost + c.cost + got.reduce((s, b) => s + 3 * overlap(b, c.box), 0));
  };
  pick(0, [], 0);
  return best;
}
