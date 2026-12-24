/**
 * 任何一行字都塞滿一塊地：自己決定斷成幾行，每行撐到一樣寬，再整塊拉高。
 * 路面標字本來就是拉長的，所以高瘦的字在這裡不奇怪；壓扁才奇怪。
 */
export interface Cell { ch: string; x: number; y: number; w: number; h: number; line: number }
export interface Box { x: number; y: number; w: number; h: number }

/** 字身寬度，以大寫字高為 1 */
export type Advance = (ch: string) => number;

const SPACE = 0.32;
/** 行距，占整塊高度 */
const GAP = 0.05;
/** 高度可以是自然比例的幾倍 */
const SQUASH = 0.86;
const STRETCH = 2.05;
/** 最高的一行最多是最矮的幾倍 */
const LEAD = 2.3;
const MAX_LINES = 8;

const isWide = (ch: string) => /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u30ff]/.test(ch);

interface Atom { text: string[]; w: number; space: boolean }

/** 英數字連在一起不拆，中文每個字都能換行 */
function atoms(text: string, advance: Advance): Atom[] {
  const out: Atom[] = [];
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    let fresh = true;
    let open = false;
    for (const ch of word) {
      if (isWide(ch) || !open) out.push({ text: [], w: 0, space: fresh && out.length > 0 });
      const last = out[out.length - 1];
      last.text.push(ch);
      last.w += advance(ch);
      open = !isWide(ch);
      fresh = false;
    }
  }
  return out;
}

const widthOf = (list: Atom[]) => list.reduce((sum, a, i) => sum + a.w + (a.space && i ? SPACE : 0), 0);

/** 切成 n 行，讓最寬的那行最窄 */
function split(list: Atom[], n: number): Atom[][] {
  const best: number[][] = [];
  const cut: number[][] = [];
  for (let k = 0; k < n; k++) {
    best.push([]); cut.push([]);
    for (let end = 1; end <= list.length; end++) {
      best[k][end] = Infinity;
      if (k === 0) { best[0][end] = widthOf(list.slice(0, end)); cut[0][end] = 0; continue; }
      for (let at = k; at < end; at++) {
        // 在空格以外的地方斷行要付一點代價，「綠區」才不會被拆成兩行
        const cost = Math.max(best[k - 1][at], widthOf(list.slice(at, end))) + (list[at].space ? 0 : 0.6);
        if (cost < best[k][end]) { best[k][end] = cost; cut[k][end] = at; }
      }
    }
  }
  const lines: Atom[][] = [];
  for (let k = n - 1, end = list.length; k >= 0; k--) { lines.unshift(list.slice(cut[k][end], end)); end = cut[k][end]; }
  return lines;
}

function place(lines: Atom[][], box: Box, advance: Advance) {
  const widths = lines.map(widthOf);
  const lowest = Math.min(...widths.map((w) => box.w / w));
  const natural = widths.map((w) => Math.min(box.w / w, lowest * LEAD));
  const gap = box.h * GAP;
  const room = box.h - gap * (lines.length - 1);
  const stretch = room / natural.reduce((a, b) => a + b, 0);
  const narrow = Math.min(1, stretch / SQUASH);
  const tall = Math.min(STRETCH, Math.max(SQUASH, stretch));
  const heights = natural.map((h) => h * narrow * tall);
  const total = heights.reduce((a, b) => a + b, 0) + gap * (lines.length - 1);

  const cells: Cell[] = [];
  let y = box.y + (box.h - total) / 2;
  lines.forEach((atomsInLine, line) => {
    const unit = natural[line] * narrow;
    let x = box.x + (box.w - widths[line] * unit) / 2;
    atomsInLine.forEach((atom, i) => {
      if (atom.space && i) x += SPACE * unit;
      for (const ch of atom.text) {
        const w = advance(ch) * unit;
        cells.push({ ch, x, y, w, h: heights[line], line });
        x += w;
      }
    });
    y += heights[line] + gap;
  });
  const covered = cells.reduce((sum, c) => sum + c.w * c.h, 0) / (box.w * box.h);
  // 蓋得越滿越好，但最小的那行也要看得清楚
  return { cells, narrow, score: covered + 1.1 * Math.min(...heights) / box.h };
}

/** floor：開頭那個樓層（B2），盡量讓它自己一行 */
export function layoutLabel(text: string, box: Box, advance: Advance, floor = ''): Cell[] {
  const list = atoms(text.toUpperCase(), advance);
  if (!list.length || box.w <= 0 || box.h <= 0) return [];
  let best = place([list], box, advance);
  const consider = (lines: Atom[][], bonus: number) => {
    const tried = place(lines, box, advance);
    // 樓層自己一行很好，但不值得為了它把整塊字縮小
    tried.score += bonus * tried.narrow ** 2;
    if (tried.score > best.score) best = tried;
  };
  const rest = floor && list[0].text.join('') === floor.toUpperCase() ? list.slice(1) : [];
  for (let n = 1; n <= Math.min(MAX_LINES, list.length); n++) {
    consider(split(list, n), 0);
    if (n <= rest.length) consider([[list[0]], ...split(rest, n)], 0.35);
  }
  return best.cells;
}
