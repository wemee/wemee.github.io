import type { Pt } from './walk';

/** Douglas–Peucker：拿掉離直線不到 tolerance 的點。封閉的一圈先從離第 0 點最遠的地方對半剪開 */
export function simplify(ring: readonly Pt[], tolerance: number): Pt[] {
  let far = 0;
  let best = 0;
  ring.forEach(([x, y], i) => {
    const d = Math.hypot(x - ring[0][0], y - ring[0][1]);
    if (d > best) [best, far] = [d, i];
  });
  const line = [...ring, ring[0]];
  const keep = new Uint8Array(line.length);
  keep[0] = keep[far] = 1;
  const stack: [number, number][] = [[0, far], [far, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = tolerance;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = toSegment(line[i], line[a], line[b]);
      if (d > worst) [worst, at] = [d, i];
    }
    if (at < 0) continue;
    keep[at] = 1;
    stack.push([a, at], [at, b]);
  }
  return ring.filter((_, i) => keep[i]);
}

function toSegment([x, y]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
