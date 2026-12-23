/** 沒有 WebGL2 時的替代畫法：同樣的介面，只有平塗的顏色，沒有光影。 */
import type { Ground, Soil } from './ground';
import { wetColor } from './soils';

const css = (c: Soil['top']) => `rgb(${c.map((v) => Math.round(v * 255)).join()})`;

export function createFlatGround(canvas: HTMLCanvasElement): Ground {
  const g = canvas.getContext('2d')!;
  let soil: Soil;
  return {
    begin(next) {
      soil = next;
      const dpr = canvas.width / canvas.clientWidth;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = css(soil.top);
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    patch(p, x, y, size, deepest, bury = 0) {
      if (bury >= 1) return;
      const cell = size / p.w;
      const bore = cell * 0.67;
      const pad = (cell - bore) / 2;
      const dry = css(soil.floor);
      g.globalAlpha = 1 - bury;
      for (let c = 0; c < p.w * p.h; c++) {
        const [born, east, south] = p.cell.subarray(c * 4, c * 4 + 3);
        if (!born) continue;
        const d = p.flow[c * 4], old = p.flow[c * 4 + 2];
        g.fillStyle = d >= 0 && d <= p.front ? wetColor(soil, d, deepest) : p.old && old >= 0 ? wetColor(soil, old, deepest) : dry;
        g.fillRect(x + (c % p.w) * cell + pad, y + Math.floor(c / p.w) * cell + pad, bore + (east > 0 ? pad * 2 : 0), bore + (south > 0 ? pad * 2 : 0));
        // 上面那塊往東和往南一起開時會多填一個角，補回土
        if (east > 0 && south > 0) {
          g.fillStyle = css(soil.top);
          g.fillRect(x + (c % p.w) * cell + pad + bore, y + Math.floor(c / p.w) * cell + pad + bore, pad * 2, pad * 2);
        }
      }
      g.globalAlpha = 1;
    },
    word() {},
  };
}

