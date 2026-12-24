/**
 * 測試用的迷你畫布：jsdom 沒有 2D canvas。只做黑板用得到的四件事——塗滿、圓頭線段、縮放貼圖、讀像素。
 * 線的邊緣有抗鋸齒，縮小用雙線性取樣，和 Chrome 的做法一樣，數字認不認得出來才有參考價值。
 */
export function fakeContext(side: number): CanvasRenderingContext2D {
  let red = new Float32Array(side * side);
  let path: [number, number][] = [];
  const canvas = { width: side, height: side, get red() { return red; } };
  const ctx = {
    canvas, fillStyle: '#000', strokeStyle: '#fff', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    fillRect: () => red.fill(ctx.fillStyle === '#000' ? 0 : 1),
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => path.push([x, y]),
    lineTo: (x: number, y: number) => path.push([x, y]),
    stroke() {
      const r = ctx.lineWidth / 2;
      for (let i = 1; i < path.length; i++) {
        const [[ax, ay], [bx, by]] = [path[i - 1], path[i]];
        const [dx, dy] = [bx - ax, by - ay];
        const long = dx * dx + dy * dy || 1;
        for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r - 1)); y <= Math.min(side - 1, Math.max(ay, by) + r + 1); y++)
          for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1)); x <= Math.min(side - 1, Math.max(ax, bx) + r + 1); x++) {
            const t = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / long));
            const cover = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x + 0.5 - ax - dx * t, y + 0.5 - ay - dy * t)));
            red[y * side + x] = Math.max(red[y * side + x], cover);
          }
      }
    },
    drawImage(from: { width: number; red: Float32Array }, ...n: number[]) {
      const [sx, sy, sw, sh, dx, dy, dw, dh] = n.length === 8 ? n : [0, 0, from.width, from.width, n[0], n[1], from.width, from.width];
      const at = (x: number, y: number) => (x < 0 || y < 0 || x >= from.width || y >= from.width ? 0 : from.red[y * from.width + x]);
      if (sw === dw && dw === side) return void (red = from.red.slice());
      for (let y = 0; y < dh; y++)
        for (let x = 0; x < dw; x++) {
          const px = sx + ((x + 0.5) / dw) * sw - 0.5;
          const py = sy + ((y + 0.5) / dh) * sh - 0.5;
          const [x0, y0] = [Math.floor(px), Math.floor(py)];
          const [fx, fy] = [px - x0, py - y0];
          red[(dy + y) * side + dx + x] =
            (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
        }
    },
    getImageData() {
      const data = new Uint8ClampedArray(side * side * 4);
      for (let i = 0; i < red.length; i++) data[i * 4] = red[i] * 255; // 只有紅色通道有人看
      return { width: side, height: side, data };
    },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}
