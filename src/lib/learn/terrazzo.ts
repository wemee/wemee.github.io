import { createRng } from '@/lib/kit/rng';

export const STONE = '#e3ddd0';
/** 大部分是和底色差不多的石子，偶爾幾顆是五個地方的顏色 */
const PALE = ['#f3efe4', '#cfc7b6', '#c2b9a5', '#ebe5d8', '#d6cfbf', '#b9b09c'];
const LOUD = ['#1f7a57', '#a8624a', '#e8641b', '#0c3a47', '#db7350', '#2b2a33', '#e0ad2a'];

/** 磨石子：每顆是敲碎的多邊形，彼此不重疊，跨過邊界的在對面補一份 */
export function terrazzo(size = 560, seed = 'corridor'): string {
  const rng = createRng(seed);
  const placed: { x: number; y: number; r: number }[] = [];
  const wrap = (d: number) => Math.min(Math.abs(d), size - Math.abs(d));
  const shapes = new Map<string, string>();
  const put = (r: number, colors: string[]) => {
    for (let tries = 0; tries < 30; tries++) {
      const [x, y] = [rng.next() * size, rng.next() * size];
      if (placed.some((p) => Math.hypot(wrap(p.x - x), wrap(p.y - y)) < p.r + r + 1.6)) continue;
      placed.push({ x, y, r });
      const n = rng.int(4, 7);
      const turn = rng.next() * 6.3;
      const squash = rng.range(0.6, 1);
      const pts = Array.from({ length: n }, (_, i) => {
        const a = turn + ((i + rng.range(-0.25, 0.25)) / n) * Math.PI * 2;
        const d = r * rng.range(0.72, 1.05);
        return [Math.cos(a) * d, Math.sin(a) * d * squash];
      });
      const color = rng.pick(colors);
      for (const ox of x < r ? [0, size] : x > size - r ? [0, -size] : [0])
        for (const oy of y < r ? [0, size] : y > size - r ? [0, -size] : [0])
          shapes.set(color, `${shapes.get(color) ?? ''}M${pts.map(([px, py]) => `${(x + ox + px).toFixed(1)} ${(y + oy + py).toFixed(1)}`).join('L')}Z`);
      return;
    }
  };
  for (let i = 0; i < 16; i++) put(rng.range(9, 15), PALE);
  for (let i = 0; i < 15; i++) put(rng.range(4, 9), LOUD);
  for (let i = 0; i < 90; i++) put(rng.range(3.5, 8), PALE);
  for (let i = 0; i < 34; i++) put(rng.range(1.2, 3), LOUD);
  for (let i = 0; i < 260; i++) put(rng.range(1, 3), PALE);
  const paths = [...shapes].map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${STONE}"/>${paths}</svg>`;
}
