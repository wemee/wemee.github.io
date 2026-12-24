/** 量字在哪裡、把筆跡畫上去。清單和「做完的日子」共用 */
import { autoStroke, drawHighlight, drawMarker, drawTape, seedOf, unpack, type Dot } from './ink';
import type { Mark } from './list';

export interface Line {
  /** 左緣與中線，相對於 base 的左上角（px） */
  x: number;
  y: number;
  w: number;
}

/** 這段字排成幾行、每行在哪。el 裡只能有一個文字節點 */
export function linesOf(el: HTMLElement, base: DOMRect): Line[] {
  if (!el.firstChild) return [];
  const range = document.createRange();
  range.selectNodeContents(el);
  const lines: Line[] = [];
  for (const r of range.getClientRects()) {
    if (r.width < 1) continue;
    const y = r.top + r.height / 2 - base.top;
    const last = lines.at(-1);
    // 中英文混排時同一行會拆成好幾塊
    if (last && Math.abs(last.y - y) < r.height * 0.4) last.w = Math.max(last.x + last.w, r.right - base.left) - last.x;
    else lines.push({ x: r.left - base.left, y, w: r.width });
  }
  return lines;
}

type Ctx = CanvasRenderingContext2D;
const at = (ctx: Ctx, line: Line, draw: () => void) => {
  ctx.save();
  ctx.translate(line.x, line.y);
  draw();
  ctx.restore();
};
/** 整段進度 0～1 → 第 i 行自己的進度，一行畫完才換下一行 */
const share = (upto: number, lines: Line[], i: number) => {
  const all = lines.reduce((sum, l) => sum + l.w, 0);
  const before = lines.slice(0, i).reduce((sum, l) => sum + l.w, 0);
  return Math.min(1, Math.max(0, (upto * all - before) / lines[i].w));
};

/** 劃掉的線。使用者劃的那行照他的筆跡，其他行代筆 */
export function strike(ctx: Ctx, lines: Line[], em: number, key: string, stroke: Mark['s'] | 1, upto = 1): void {
  const own = typeof stroke === 'object' ? stroke : undefined;
  // 換了裝置行數變少，就算劃在最後一行
  const mine = own ? Math.min(own.l, lines.length - 1) : -1;
  const rest = lines.filter((_, i) => i !== mine);
  lines.forEach((line, i) => {
    const seed = seedOf(`${key}#${i}`);
    const span = line.w / em;
    const [dots, part]: [Dot[], number] = i === mine ? [unpack(own!, span), 1] : [autoStroke(seed, span), share(upto, rest, rest.indexOf(line))];
    if (part > 0) at(ctx, line, () => drawMarker(ctx, em, dots, { seed, upto: part }));
  });
}

export function tape(ctx: Ctx, lines: Line[], em: number, key: string, upto = 1): void {
  lines.forEach((line, i) => at(ctx, line, () => drawTape(ctx, em, 0, (line.w / em) * share(upto, lines, i), seedOf(`${key}!${i}`))));
}

export function highlight(ctx: Ctx, lines: Line[], em: number, key: string, upto = 1): void {
  lines.forEach((line, i) => {
    const part = share(upto, lines, i);
    if (part > 0) at(ctx, line, () => drawHighlight(ctx, em, line.w / em, { seed: seedOf(`${key}~${i}`), upto: part }));
  });
}

/** 把 canvas 調成剛好蓋住 box 外加 bleed 的大小，座標原點在 box 左上角 */
export function fitOver(canvas: HTMLCanvasElement, width: number, height: number, bleed: number): Ctx {
  const dpr = Math.min(devicePixelRatio || 1, 2.5);
  const [w, h] = [Math.ceil((width + bleed * 2) * dpr), Math.ceil((height + bleed * 2) * dpr)];
  const ctx = canvas.getContext('2d')!;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.cssText = `left:${-bleed}px;top:${-bleed}px;width:${w / dpr}px;height:${h / dpr}px`;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(dpr, 0, 0, dpr, bleed * dpr, bleed * dpr);
  return ctx;
}
