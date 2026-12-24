/**
 * 看懂朱筆畫了什麼。不必先選技能，畫在哪裡、畫成什麼就是什麼：
 *   圈起來＝擂鼓；劃在看得見的地方＝放火；抹在白的地方＝偵查。
 */
export type Point = readonly [number, number];
export type Mark = { shape: 'dot' | 'line' | 'circle'; x: number; y: number };

/** unit 是一個兵的高度（px），用來分辨手抖和真的一筆 */
export function readStroke(points: readonly Point[], unit: number): Mark {
  let length = 0;
  let turn = 0;
  let sx = 0;
  let sy = 0;
  let last: Point | null = null;
  let heading: number | null = null;
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) {
    sx += p[0];
    sy += p[1];
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
    if (!last) {
      last = p;
      continue;
    }
    const dx = p[0] - last[0];
    const dy = p[1] - last[1];
    const step = Math.hypot(dx, dy);
    // 太短的位移方向都是雜訊，累積夠了再算轉了多少
    if (step < unit * 0.12) continue;
    length += step;
    const now = Math.atan2(dy, dx);
    if (heading !== null) {
      let d = now - heading;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      turn += d;
    }
    heading = now;
    last = p;
  }
  const n = points.length || 1;
  const center = { x: sx / n, y: sy / n };
  if (length < unit * 0.6) return { shape: 'dot', ...center };
  const round = Math.min(maxX - minX, maxY - minY) > unit * 0.5;
  const gap = Math.hypot(points[0][0] - points[n - 1][0], points[0][1] - points[n - 1][1]);
  const closed = Math.abs(turn) > 4.4 || (Math.abs(turn) > 3.4 && gap < length * 0.25);
  if (round && closed) return { shape: 'circle', x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  return { shape: 'line', ...center };
}
