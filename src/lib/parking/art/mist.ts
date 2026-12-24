/** 噴出來的漆：一團霧加幾顆粗的 */
import { createRng } from '@/lib/kit/rng';
import { canvas } from './letters';

/** 半徑 r（裝置像素）的一口漆。用同一種顏色，疊幾次就蓋滿 */
export function puff(r: number, color: string, seed = 1): HTMLCanvasElement {
  const c = canvas(r * 2.6, r * 2.6);
  const g = c.getContext('2d')!;
  const m = c.width / 2;
  g.fillStyle = color;
  g.globalAlpha = 1;
  const soft = g.createRadialGradient(m, m, 0, m, m, r);
  soft.addColorStop(0, color);
  soft.addColorStop(0.45, color);
  soft.addColorStop(1, 'rgba(246,243,234,0)');
  g.globalAlpha = 0.5;
  g.fillStyle = soft;
  g.beginPath(); g.arc(m, m, r, 0, 7); g.fill();
  const rng = createRng(seed);
  g.fillStyle = color;
  for (let i = 0; i < 90; i++) {
    const a = rng.next() * 7, d = Math.min(m, Math.abs(rng.gauss(0, r * 0.62)));
    g.globalAlpha = 0.35 + rng.next() * 0.6;
    g.beginPath();
    g.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, r * (0.006 + rng.next() ** 3 * 0.022), 0, 7);
    g.fill();
  }
  return c;
}
