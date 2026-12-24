import type { Ctx } from './letters';

/** 兩盞車燈照在地上。原點在車頭正中央，燈往下照；width 是車寬 */
export function drawBeams(g: Ctx, width: number, reach: number) {
  g.save();
  for (const side of [-1, 1]) {
    const x = side * width * 0.36, y = -width * 0.06;
    // 一層層疊出柔邊
    for (let i = 0; i < 9; i++) {
      const spread = width * (0.06 + i * 0.045);
      const cone = g.createLinearGradient(0, y, 0, reach);
      cone.addColorStop(0, 'rgba(255,242,196,.16)');
      cone.addColorStop(0.35, 'rgba(255,238,184,.075)');
      cone.addColorStop(1, 'rgba(255,232,160,0)');
      g.fillStyle = cone;
      g.beginPath();
      g.moveTo(x - width * 0.045, y);
      g.lineTo(x + width * 0.045, y);
      g.lineTo(x + side * width * 0.16 + spread, reach);
      g.lineTo(x + side * width * 0.16 - spread, reach);
      g.fill();
    }
    // 燈本身的光暈，蓋在車頭上
    const glow = g.createRadialGradient(x, y, 0, x, y, width * 0.24);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.2, 'rgba(255,248,220,.8)');
    glow.addColorStop(0.5, 'rgba(255,242,200,.26)');
    glow.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = glow;
    g.fillRect(x - width * 0.3, y - width * 0.3, width * 0.6, width * 0.6);
  }
  g.restore();
}

/** 畫在地上的直行箭頭，朝上，填滿 w×h */
export function arrowPath(w: number, h: number): Path2D {
  const p = new Path2D();
  const head = h * 0.46, stem = w * 0.15;
  p.moveTo(w / 2, 0);
  p.lineTo(w, head);
  p.lineTo(w / 2 + stem, head * 0.86);
  p.lineTo(w / 2 + stem * 0.86, h);
  p.lineTo(w / 2 - stem * 0.86, h);
  p.lineTo(w / 2 - stem, head * 0.86);
  p.lineTo(0, head);
  p.closePath();
  return p;
}
