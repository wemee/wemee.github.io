/** 成品：PNG 用的像素、SVG。兩種都含 4 格白邊，貼到深色背景上才掃得到 */
import { QUIET, type Qr } from './encode';

/** 至少 1024 px、每格都是整數像素，放大列印邊緣才是利的 */
export const pixelsPerModule = ({ size }: Qr, min = 1024) => Math.ceil(min / (size + QUIET * 2));

/** 一列一列把連續的黑格併成橫條：省空間，格子之間也不會有細縫 */
export function runs({ size, dark }: Qr): [x: number, y: number, length: number][] {
  const list: [number, number, number][] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!dark[y * size + x]) continue;
      const from = x;
      while (x < size && dark[y * size + x]) x++;
      list.push([from, y, x - from]);
    }
  }
  return list;
}

export function toSvg(qr: Qr): string {
  const full = qr.size + QUIET * 2;
  const path = runs(qr).map(([x, y, n]) => `M${x + QUIET} ${y + QUIET}h${n}v1h-${n}z`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" width="${full * 10}" height="${full * 10}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${full}v${full}H0z"/><path d="${path}"/></svg>`;
}

export function toCanvas(qr: Qr): HTMLCanvasElement {
  const px = pixelsPerModule(qr);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (qr.size + QUIET * 2) * px;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (const [x, y, n] of runs(qr)) ctx.fillRect((x + QUIET) * px, (y + QUIET) * px, n * px, px);
  return canvas;
}
