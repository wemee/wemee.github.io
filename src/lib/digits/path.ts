/** 小路徑：只認絕對座標的 M、L、C，取樣成折線。示範用的筆跡和十個數字的骨架都寫成這種字串 */
import type { Stroke } from './ink';

export function polylines(path: string, steps = 14): Stroke[] {
  const strokes: Stroke[] = [];
  let pen: Stroke = [];
  for (const [, letter, body] of path.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = (body.match(/-?[\d.]+/g) ?? []).map(Number);
    if (letter === 'M') strokes.push((pen = n.slice(0, 2)));
    if (letter === 'L') pen.push(...n);
    if (letter === 'C')
      for (let i = 0; i < n.length; i += 6) {
        const [ax, ay] = pen.slice(-2);
        const [bx, by, cx, cy, dx, dy] = n.slice(i, i + 6);
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const u = 1 - t;
          pen.push(
            u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * dx,
            u * u * u * ay + 3 * u * u * t * by + 3 * u * t * t * cy + t * t * t * dy,
          );
        }
      }
  }
  return strokes;
}

/** 每隔 step 補一個點，讓示範的粉筆等速走，也讓直線有點可以抖 */
export function resample(stroke: Stroke, step: number): Stroke {
  const out = stroke.slice(0, 2);
  let left = step;
  for (let i = 2; i < stroke.length; i += 2) {
    let [ax, ay] = [stroke[i - 2], stroke[i - 1]];
    const [bx, by] = [stroke[i], stroke[i + 1]];
    let d = Math.hypot(bx - ax, by - ay);
    while (d >= left) {
      ax += ((bx - ax) * left) / d;
      ay += ((by - ay) * left) / d;
      out.push(ax, ay);
      d = Math.hypot(bx - ax, by - ay);
      left = step;
    }
    left -= d;
  }
  if (stroke.length > 2) out.push(...stroke.slice(-2));
  return out;
}
