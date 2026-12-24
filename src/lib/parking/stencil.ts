/**
 * 字模的「橋」。鐵板上挖一個 B，中間兩塊會掉下來，所以真的字模都留幾條細的不挖。
 * 這裡對任何字（中文也行）找出會掉下來的那幾塊，從它們往上、往下各切一條橋接到外面。
 */
export interface Cut { x: number; y: number; w: number; h: number }
export interface Piece { area: number; x: number; top: number; bottom: number }

const INK = 128;

/** 從外面淹不到的空白就是會掉下來的鐵片。x、top、bottom 是最靠近它中心的那一直條 */
export function loosePieces(alpha: Uint8Array, w: number, h: number, smallest = 0): Piece[] {
  const seen = new Uint8Array(w * h);
  const pieces: Piece[] = [];
  const stack: number[] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || alpha[start] >= INK) continue;
    const top = new Map<number, number>();
    const bottom = new Map<number, number>();
    let area = 0, sumX = 0, outside = false;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      area++; sumX += x;
      if (!(top.get(x)! <= y)) top.set(x, y);
      if (!(bottom.get(x)! >= y)) bottom.set(x, y);
      if (!x || !y || x === w - 1 || y === h - 1) outside = true;
      const visit = (j: number) => { if (!seen[j] && alpha[j] < INK) { seen[j] = 1; stack.push(j); } };
      if (x) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    if (outside || area <= smallest) continue;
    const middle = sumX / area;
    const x = [...top.keys()].reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
    pieces.push({ area, x, top: top.get(x)!, bottom: bottom.get(x)! });
  }
  return pieces;
}

/**
 * 回傳要留著不挖的橋（像素座標）。bar 是橋的寬度。
 * 英數字上下各一條比較像樣；中文筆畫多，只切比較短的那邊，不然會切到看不懂
 */
export function bridges(alpha: Uint8Array, w: number, h: number, bar: number, both = true): Cut[] {
  const work = alpha.slice();
  const cuts: Cut[] = [];
  const keep = (x: number, from: number, to: number) => {
    const left = Math.max(0, Math.round(x - bar / 2));
    const wide = Math.min(w - left, Math.max(1, Math.round(bar)));
    cuts.push({ x: left, y: from, w: wide, h: to - from });
    for (let y = from; y < to; y++) work.fill(0, y * w + left, y * w + left + wide);
  };
  // 往上可能只接到另一個洞（回、圖），所以一輪一輪做到沒有東西會掉
  for (let round = 0; round < 6; round++) {
    const pieces = loosePieces(work, w, h, bar * bar * 0.5);
    if (!pieces.length) break;
    for (const { x, top, bottom } of pieces) {
      let up = top;
      while (up > 0 && alpha[(up - 1) * w + x] >= INK) up--;
      let down = bottom + 1;
      while (down < h && alpha[down * w + x] >= INK) down++;
      const shortUp = top - up <= down - bottom - 1;
      if (both || shortUp) keep(x, up, top);
      if (both || !shortUp) keep(x, bottom + 1, down);
    }
  }
  return cuts;
}
