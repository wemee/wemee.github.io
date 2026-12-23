/** 畫圖共用的小東西。光從左上來，影子一律往右下。 */
export type Ctx = CanvasRenderingContext2D;
export const TAU = Math.PI * 2;

export const INK = '#1d1430';
export const CREAM = '#fff3dc';
export const RED = '#d6322b';
export const NAVY = '#27325f';
export const FONT = "Iansui, 'Klee One', 'Kaiti TC', 'BiauKai', cursive";

export function sheet(width: number, height: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return [canvas, canvas.getContext('2d')!];
}

/** 固定的假亂數：同一個 n 永遠同一個值，紋理才不會每次重畫都跳 */
export function noise(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function oval(g: Ctx, x: number, y: number, rx: number, ry = rx, angle = 0) {
  g.beginPath();
  g.ellipse(x, y, Math.max(rx, 0), Math.max(ry, 0), angle, 0, TAU);
}

/** 穿過這些點的平滑封閉曲線 */
export function loop(g: Ctx, points: { x: number; y: number }[]) {
  g.beginPath();
  trace(g, points);
}

/** 同 loop，但接在現有的路徑後面，好幾塊可以一次填 */
export function trace(g: Ctx, points: { x: number; y: number }[]) {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (i === 0) {
      const z = points[n - 1];
      g.moveTo((z.x + a.x) / 2, (z.y + a.y) / 2);
    }
    g.quadraticCurveTo(a.x, a.y, mx, my);
  }
  g.closePath();
}

/** 不規則的一灘 */
export function blob(x: number, y: number, r: number, seed: number, rough = 0.12, n = 13) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    const k = r * (1 + (noise(seed * 7.3 + i) - 0.5) * 2 * rough);
    return { x: x + Math.cos(a) * k, y: y + Math.sin(a) * k };
  });
}

export function rounded(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const q = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + q, y);
  g.arcTo(x + w, y, x + w, y + h, q);
  g.arcTo(x + w, y + h, x, y + h, q);
  g.arcTo(x, y + h, x, y, q);
  g.arcTo(x, y, x + w, y, q);
  g.closePath();
}

/** 站在桌上的東西的影子：底部貼著東西，往右下拉長 */
export function cast(g: Ctx, x: number, y: number, r: number, height: number, alpha = 0.3) {
  const [dx, dy] = [height * 0.85, height * 0.5];
  g.save();
  g.fillStyle = `rgba(46,18,52,${alpha})`;
  const a = Math.atan2(dy, dx);
  g.beginPath();
  g.ellipse(x, y, r, r * 0.86, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.arc(x, y, r * 0.95, a + Math.PI / 2, a - Math.PI / 2 + TAU);
  g.arc(x + dx, y + dy, r * 0.82, a - Math.PI / 2, a + Math.PI / 2);
  g.closePath();
  g.fill();
  g.restore();
}

/** 剪紙字：奶油色外框＋墨色字 */
export function label(
  g: Ctx, text: string, x: number, y: number, size: number,
  { fill = INK, edge = CREAM, width = size * 0.26, align = 'center' as CanvasTextAlign, bold = size * 0.045 } = {},
) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (width) {
    g.strokeStyle = edge;
    g.lineWidth = width;
    g.strokeText(text, x, y);
  }
  g.strokeStyle = g.fillStyle = fill;
  g.lineWidth = bold;
  if (bold) g.strokeText(text, x, y);
  g.fillText(text, x, y);
}
