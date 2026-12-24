/** 桌上的東西：印面和硯台。畫一次貼在按鈕裡。 */
import { createRng } from '@/lib/kit/rng';
import { FONT } from './stage';
import { INK, PAPER, blot, brush, curve, pen, sheet, smooth, tex, wash, type Pt } from './ink';

/** 一方印：滿墨的方塊挖出字，邊角有崩口，墨沒吃滿的地方透出紙 */
export function sealFace(glyph: string, size: number, color: string, dpr: number, seed = 1): HTMLCanvasElement {
  const n = Math.round(size * dpr);
  const c = sheet(n, n);
  const g = pen(c);
  const rng = createRng(seed * 7919);
  const pad = n * 0.035;
  const corner = n * 0.09;
  // 四邊各走一趟，每一步都抖一點，偶爾崩一塊
  g.beginPath();
  const steps = 22;
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const inset = pad + rng.range(0, n * 0.012) + (rng.chance(0.06) ? n * rng.range(0.012, 0.035) : 0) + corner * 0.55 * (smooth(0.12, 0, t) + smooth(0.88, 1, t));
      const along = pad + corner * 0.35 + t * (n - 2 * pad - corner * 0.7);
      const [x, y] = side === 0 ? [along, inset] : side === 1 ? [n - inset, along] : side === 2 ? [n - along, n - inset] : [inset, n - along];
      if (side === 0 && i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = n * 0.018;
  g.strokeRect(n * 0.1, n * 0.1, n * 0.8, n * 0.8);
  g.font = `${Math.round(n * 0.72)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(glyph, n / 2, n * 0.525);
  g.drawImage(wash(n, n, 1, [0, 0, 0], (x, y) => 0.75 * smooth(0.6, 0.78, tex(x * 3 + seed * 61, y * 3 + seed * 37)) + 0.5 * smooth(0.72, 0.8, tex(x * 9 + seed * 11, y * 9))), 0, 0);
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = PAPER;
  g.globalAlpha = 0.9;
  g.fillRect(n * 0.05, n * 0.05, n * 0.9, n * 0.9);
  return c;
}

/** 硯台：一塊石頭、一池墨 */
export function inkstone(width: number, height: number, dpr: number): HTMLCanvasElement {
  const c = sheet(width * dpr, height * dpr);
  const g = pen(c);
  g.scale(dpr, dpr);
  const rng = createRng(77);
  const x = width * 0.06;
  const y = height * 0.2;
  const w = width * 0.88;
  const h = height * 0.7;
  const outline = (dx: number, dy: number, dw: number, dh: number): Pt[] => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2 - Math.PI / 2;
      // 超橢圓：介於方和圓之間，像磨舊的石頭
      const k = 0.42;
      pts.push([dx + dw / 2 + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** k * (dw / 2), dy + dh / 2 + Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** k * (dh / 2)]);
    }
    return pts;
  };
  const trace = (pts: Pt[]) => {
    g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
  };
  const body = outline(x, y, w, h);
  trace(body.map(([a, b]): Pt => [a + 2, b + height * 0.07]));
  g.fillStyle = 'rgba(25,26,30,.28)';
  g.fill();
  trace(body);
  g.fillStyle = '#5b5f69';
  g.fill();
  g.save();
  g.clip();
  g.drawImage(wash(width, height, 1, [25, 26, 30], (a, b) => 0.55 * tex(a * 3, b * 5) + 0.35 * smooth(y, y + h, b)), 0, 0, width, height);
  g.restore();
  brush(g, curve(body, 3), { width: height * 0.045, dry: 0.45, taper: 0.04, rng });
  const pool = outline(x + w * 0.1, y + h * 0.17, w * 0.8, h * 0.66);
  trace(pool);
  g.fillStyle = INK;
  g.fill();
  g.save();
  g.clip();
  g.drawImage(blot(64, 3, [120, 128, 145], 0.6), x + w * 0.16, y + h * 0.1, w * 0.42, h * 0.45);
  g.restore();
  brush(g, curve(pool, 3), { width: height * 0.03, color: '#a9a89f', dry: 0.7, taper: 0.04, rng, alpha: 0.6 });
  return c;
}
