/** 電波石頭上的等高線：真的是歸零山那張圖切下來的一塊。build 時產生成 /learn/contour.svg */
import type { APIRoute } from 'astro';
import { contours } from '@/lib/rf/map/contour';

const SIZE = 460;
const SCALE = 118;
const [LEFT, TOP] = [4.6, 2.2];

export const GET: APIRoute = () => {
  let thin = '';
  let bold = '';
  for (const { level, points } of contours(50)) {
    let d = '';
    let pen = false;
    for (let i = 0; i < points.length; i += 4) {
      const x = (points[i]! - LEFT) * SCALE;
      const y = (points[i + 1]! - TOP) * SCALE;
      const inside = x > -8 && y > -8 && x < SIZE + 8 && y < SIZE + 8;
      if (inside) d += `${pen ? 'L' : 'M'}${x.toFixed(0)} ${y.toFixed(0)}`;
      pen = inside;
    }
    if (level % 250) thin += d;
    else bold += d;
  }
  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><g fill="none" stroke="#7e5430"><path stroke-opacity=".26" stroke-width=".8" d="${thin}"/><path stroke-opacity=".42" stroke-width="1.2" d="${bold}"/></g></svg>`,
    { headers: { 'Content-Type': 'image/svg+xml' } },
  );
};
