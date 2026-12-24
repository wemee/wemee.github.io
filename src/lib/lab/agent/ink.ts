/**
 * 這一軌的共同語言：每個字都分得出是誰寫的。
 *   藍紫＝模型寫的　綠＝程式真的跑出來的　白＝你　紅＝編的、錯的
 * 八堂都照這個上色，看久了就會自己問「這行是誰寫的？」
 */
import { INK } from '../colors';
import type { Ctx } from '../plot';

export const WHO = { model: INK.violet, code: INK.green, you: INK.white, wrong: INK.red } as const;

const NO_START = '，。、；：？！）」』…%.,;:?!)';
const NO_END = '（「『(';

/** 斷行：中文字字可斷，英文數字整串走，標點不放行首。ctx.font 要先設好 */
export function wrap(ctx: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const bit of para.match(/\d+(?:\.\d+)?\s?[點時分秒年月日元個座族公]|[A-Za-z0-9_.,:'"%+\-*/=()[\]{}<>#@$~|]+|\s+|[^]/gu) ?? ['']) {
      if (!line || ctx.measureText(line + bit).width <= width || NO_START.includes(bit)) line += bit;
      else {
        // 開引號不要孤零零掛在行尾
        const tail = NO_END.includes(line.at(-1)!) ? line.at(-1)! : '';
        lines.push(tail ? line.slice(0, -1) : line.trimEnd());
        line = tail + bit.trimStart();
      }
      // 一整串塞不下的英數（長算式）只好硬切
      while (ctx.measureText(line).width > width * 1.12 && line.length > 4) {
        let n = line.length - 1;
        while (n > 1 && ctx.measureText(line.slice(0, n)).width > width) n--;
        lines.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** 字太多就縮小，直到放得下。最多幾行可以給數字，也可以給高度（行高 1.3 倍）。回傳用的字級和斷好的行 */
export function fit(ctx: Ctx, text: string, width: number, { size, min, lines, height, font }: { size: number; min: number; lines?: number; height?: number; font: (size: number) => string }) {
  for (let s = Math.max(size, min); ; s -= 1) {
    ctx.font = font(s);
    const most = lines ?? Math.max(1, Math.floor(height! / (s * 1.3)));
    const out = wrap(ctx, text, width);
    if (s <= min || (out.length <= most && out.every((l) => ctx.measureText(l).width <= width + 1))) return { size: s, lines: out };
  }
}

/** 轉角是圓的折線。只走水平和垂直，像配線圖 */
export function wire(ctx: Ctx, pts: [number, number][], part: number, r: number) {
  const len = pts.slice(1).map(([x, y], i) => Math.abs(x - pts[i][0]) + Math.abs(y - pts[i][1]));
  let left = len.reduce((a, b) => a + b, 0) * part;
  ctx.beginPath();
  ctx.moveTo(...pts[0]);
  let end = pts[0];
  for (let i = 1; i < pts.length && left > 0; i++) {
    const t = Math.min(1, left / (len[i - 1] || 1));
    left -= len[i - 1];
    const [ax, ay] = pts[i - 1];
    end = [ax + (pts[i][0] - ax) * t, ay + (pts[i][1] - ay) * t];
    if (t === 1 && i < pts.length - 1 && left > 0) ctx.arcTo(...pts[i], ...pts[i + 1], Math.min(r, len[i - 1] / 2, len[i] / 2));
    else ctx.lineTo(...end);
  }
  ctx.stroke();
  return end;
}
