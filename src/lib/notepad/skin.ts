/**
 * 把正在看的那張紙照著畫面抄到 canvas 上，好拿去揉。
 * 一個字一個字照瀏覽器排好的位置畫，所以揉起來的就是剛剛那張，不是示意圖。
 */
import { PAPER } from './crumple';

export interface SkinParts {
  head: HTMLElement;
  ink: HTMLElement;
  folds: HTMLCanvasElement;
  /** 要抄的範圍，視窗座標 */
  box: { left: number; top: number; width: number; height: number };
}

export function skinOf({ head, ink, folds, box }: SkinParts): HTMLCanvasElement {
  const k = Math.min(devicePixelRatio, 1.5);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(box.width * k);
  canvas.height = Math.ceil(box.height * k);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(k, k);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, box.width, box.height);
  ctx.translate(-box.left, -box.top);

  const style = getComputedStyle(ink);
  const area = ink.getBoundingClientRect();
  const num = (name: string) => parseFloat(style.getPropertyValue(name));
  const [rule, off, gap] = [num('--rule'), num('--off'), num('--gap')];
  if (!folds.hidden) {
    const f = folds.getBoundingClientRect();
    ctx.drawImage(folds, f.left, f.top, f.width, f.height);
  }
  ctx.fillStyle = style.getPropertyValue('--line');
  const first = area.top + off;
  for (let y = first + Math.max(0, Math.ceil((box.top - first) / rule)) * rule; y < box.top + box.height; y += rule) ctx.fillRect(box.left, y, box.width, 1.25);
  ctx.fillStyle = style.getPropertyValue('--margin');
  for (const x of [gap - 20, gap - 15]) ctx.fillRect(area.left + x, box.top, 1.5, box.height);

  const seen = (r: DOMRect) => r.bottom > box.top && r.top < box.top + box.height && r.width > 0;

  for (const img of ink.querySelectorAll('img')) {
    const r = img.getBoundingClientRect();
    if (!seen(r) || !img.complete || !img.naturalWidth) continue;
    ctx.fillStyle = '#fff';
    ctx.fillRect(r.left, r.top, r.width, r.height);
    ctx.drawImage(img, r.left + 5, r.top + 5, r.width - 10, r.height - 10);
  }

  ctx.textBaseline = 'alphabetic';
  const range = document.createRange();
  // 標題是 ::first-line 放大的，字級問元素問不到，只能看它在不在第一行
  const big = num('--title');
  const firstLine = ink.classList.contains('plain') ? -Infinity : area.top + parseFloat(style.paddingTop) + num('--lead');
  const words = [head, ink].flatMap((root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    return nodes;
  });
  for (const node of words) {
    range.selectNodeContents(node);
    if (!seen(range.getBoundingClientRect())) continue;
    const own = getComputedStyle(node.parentElement!);
    ctx.fillStyle = own.color;
    const titled = ink.contains(node);
    const font = (size: string, weight: string) => `${own.fontStyle} ${weight} ${size} ${own.fontFamily}`;
    let at = 0;
    for (const ch of node.data) {
      range.setStart(node, at);
      range.setEnd(node, (at += ch.length));
      if (!ch.trim()) continue;
      const r = range.getBoundingClientRect();
      if (r.top > box.top + box.height) break;
      if (!seen(r)) continue;
      ctx.font = titled && r.top + r.height / 2 < firstLine ? font(`${big}px`, '800') : font(own.fontSize, own.fontWeight);
      const m = ctx.measureText(ch);
      const tall = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
      ctx.fillText(ch, r.left, r.top + (r.height - tall) / 2 + m.fontBoundingBoxAscent);
    }
  }
  return canvas;
}
