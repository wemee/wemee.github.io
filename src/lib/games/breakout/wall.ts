/**
 * 文字 → 磚牆。除了 drawGlyph 要一張離屏 canvas，其他都是純函式，不碰畫面也不碰 DOM。
 *
 *   const text = cleanText('加班');                       // 去掉怪字元、最多 8 個字
 *   const glyphs = toGlyphs(text, BAKED, drawGlyph());     // 烤好的字直接用，沒有的現場描
 *   const { mask, cell } = fitText(glyphs, 1100, 360);     // 自動決定排幾行、一格幾 px
 *   const wall = buildWall(mask);
 *   for (const b of wall.bricks) ctx.fillRect(b.x * cell, b.y * cell, b.w * cell - 2, cell - 2);
 *
 * 只要一面會被打掉的牆，用 bricks 和 at（這一格是哪塊磚）就夠了；
 * nails、links 是「斷了支撐會垮」要用的。
 */

/** 一個字縮成幾格高。20 格是「看得懂又還像磚」的平衡點：18 以下筆畫會黏住，24 以上磚太碎 */
export const GLYPH_ROWS = 20;
export const MAX_CHARS = 8;
const CHAR_GAP = 1;
const LINE_GAP = 2;

/** 點陣：rows 裡 '#' 是有磚 */
export interface Mask {
  w: number;
  h: number;
  rows: string[];
}

export interface Brick {
  /** 左上角與長度，單位是格；高度永遠 1 格 */
  x: number;
  y: number;
  w: number;
}

export interface Wall {
  cols: number;
  rows: number;
  bricks: Brick[];
  /** cols × rows，這一格屬於哪塊磚，沒有是 -1 */
  at: Int16Array;
  /** 每塊磚上下左右黏著哪些磚 */
  links: number[][];
  /** 釘子磚。跟釘子斷了關係的磚就會掉下來 */
  nails: number[];
}

/** 使用者打的字會拿去畫圖、放進網址分享：只留看得見的字，最多 8 個 */
export const cleanText = (raw: unknown): string => [...visible(raw)].slice(0, MAX_CHARS).join('').trim();

/** 打超過 8 個字時，輸入框該停在哪。和 cleanText 數的是同一種「字」，牆上和框裡才會一樣 */
export function capText(raw: string): string {
  const chars = [...raw];
  while ([...visible(chars.join(''))].length > MAX_CHARS) chars.pop();
  return chars.join('');
}

function visible(raw: unknown): string {
  return String(raw ?? '')
    .slice(0, 200)
    .normalize('NFC')
    // 控制字元、零寬、雙向控制、私人造字：看不見或會弄亂排版
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ')
    // 疊在別的字上面的符號（亂碼文會疊幾十個）只留本體
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 把一個字描成點陣。font 換成自己的字體；字體要先載入好，否則會描到替代字型 */
export function drawGlyph({
  font = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif',
  weight = 700,
  rows = GLYPH_ROWS,
  canvas = () => document.createElement('canvas'),
}: { font?: string; weight?: number; rows?: number; canvas?: () => HTMLCanvasElement } = {}): (char: string) => Mask {
  const K = 10;
  const surface = canvas();
  const ctx = surface.getContext('2d', { willReadFrequently: true })!;
  return (char) => {
    const css = `${weight} ${rows * K * 1.04}px ${font}`;
    ctx.font = css;
    const wide = ctx.measureText(char);
    // 中文字是方的，拉丁字母照自己的寬度
    const w = Math.min(rows, Math.max(4, Math.round(wide.width / K)));
    surface.width = w * K;
    surface.height = rows * K;
    ctx.font = css;
    ctx.textAlign = 'center';
    // 中文上下置中；拉丁字母共用基線，不然 a 和 b 會對不齊
    const latin = /[\u0020-\u024f]/.test(char);
    const y = latin
      ? rows * K * 0.86
      : (rows * K + wide.actualBoundingBoxAscent - wide.actualBoundingBoxDescent) / 2;
    ctx.fillText(char, (w * K) / 2, y);
    const pixels = ctx.getImageData(0, 0, w * K, rows * K).data;
    const out: string[] = [];
    for (let r = 0; r < rows; r++) {
      let line = '';
      for (let c = 0; c < w; c++) {
        let ink = 0;
        for (let dy = 0; dy < K; dy += 2)
          for (let dx = 0; dx < K; dx += 2)
            if (pixels[((r * K + dy) * w * K + c * K + dx) * 4 + 3] > 127) ink++;
        line += ink >= 12 ? '#' : '.';
      }
      out.push(line);
    }
    return { w, h: rows, rows: out };
  };
}

/** 逐字查烤好的點陣，沒有才現場描 */
export function toGlyphs(text: string, baked: Record<string, Mask>, draw: (char: string) => Mask): Mask[] {
  return [...text].map((char) => baked[char] ?? (char === ' ' ? { w: 6, h: GLYPH_ROWS, rows: Array(GLYPH_ROWS).fill('......') } : draw(char)));
}

/** 點陣 ↔ 短字串，把字烤進程式碼用。每列一個十六進位數 */
export const packMask = (m: Mask): string =>
  `${m.w}:${m.rows.map((r) => parseInt(r.replaceAll('#', '1').replaceAll('.', '0'), 2).toString(36)).join(',')}`;
export function unpackMask(packed: string): Mask {
  const [w, rows] = packed.split(':');
  const lines = rows.split(',').map((r) => parseInt(r, 36).toString(2).padStart(+w, '0').replaceAll('1', '#').replaceAll('0', '.'));
  return { w: +w, h: lines.length, rows: lines };
}

/** 把字排成 lines 行，字與字隔 CHAR_GAP 格 */
export function composeText(glyphs: Mask[], lines = 1): Mask {
  const per = Math.ceil(glyphs.length / lines);
  const groups = Array.from({ length: lines }, (_, i) => glyphs.slice(i * per, (i + 1) * per)).filter((g) => g.length);
  const widthOf = (g: Mask[]) => g.reduce((n, m) => n + m.w, CHAR_GAP * (g.length - 1));
  const w = Math.max(...groups.map(widthOf));
  const rows: string[] = [];
  groups.forEach((group, i) => {
    if (i) for (let k = 0; k < LINE_GAP; k++) rows.push('.'.repeat(w));
    const left = Math.floor((w - widthOf(group)) / 2);
    for (let r = 0; r < group[0].h; r++) {
      const line = '.'.repeat(left) + group.map((m) => m.rows[r]).join('.'.repeat(CHAR_GAP));
      rows.push(line.padEnd(w, '.'));
    }
  });
  return { w, h: rows.length, rows };
}

/** 選一個讓字最大的行數；放不滿時寧可留白，不拆成更多行 */
export function fitText(glyphs: Mask[], width: number, height: number): { mask: Mask; cell: number } {
  let best = { mask: composeText(glyphs), cell: 0 };
  for (let lines = 1; lines <= Math.min(3, glyphs.length); lines++) {
    const mask = composeText(glyphs, lines);
    const cell = Math.min(width / mask.w, height / mask.h);
    // 多排一行要大很多才值得：詞被拆開就不像一個詞了
    if (cell > best.cell * 1.35) best = { mask, cell };
  }
  return best;
}

/** 點陣 → 一塊塊磚。磚長 2～4 格，上下排錯縫（真的磚牆就是這樣砌的） */
export function buildWall(mask: Mask): Wall {
  const { w: cols, h: rows } = mask;
  const bricks: Brick[] = [];
  const at = new Int16Array(cols * rows).fill(-1);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (mask.rows[y][x] !== '#') continue;
      const start = x;
      while (x < cols && mask.rows[y][x] === '#') x++;
      for (const [a, b] of cutRun(start, x, y)) {
        at.fill(bricks.length, y * cols + a, y * cols + b);
        bricks.push({ x: a, y, w: b - a });
      }
    }
  }
  const links = bricks.map((b, i) => {
    const near = new Set<number>();
    if (b.x > 0) near.add(at[b.y * cols + b.x - 1]);
    if (b.x + b.w < cols) near.add(at[b.y * cols + b.x + b.w]);
    for (let x = b.x; x < b.x + b.w; x++) {
      if (b.y > 0) near.add(at[(b.y - 1) * cols + x]);
      if (b.y < rows - 1) near.add(at[(b.y + 1) * cols + x]);
    }
    near.delete(-1);
    near.delete(i);
    return [...near];
  });
  return { cols, rows, bricks, at, links, nails: pickNails(bricks, links) };
}

/** 一段連續的格子切成磚：照錯縫的位置下刀，落單的一格併給鄰居 */
function cutRun(start: number, end: number, y: number): [number, number][] {
  const cuts = [start];
  for (let x = start + 1; x < end; x++) if ((x + (y % 2) * 2) % 3 === 0) cuts.push(x);
  cuts.push(end);
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] >= 2 || cuts.length === 2) continue;
    // 併掉落單的這一格：拿掉它左邊的刀口，除非它是第一塊
    cuts.splice(i === 1 ? 1 : i - 1, 1);
    i = Math.max(0, i - 2);
  }
  // 兩頭都併進來會變成五格，從中間再切一刀，刀口跟著上下排錯開
  return cuts.slice(1).flatMap((x, i): [number, number][] => {
    const a = cuts[i];
    return x - a < 5 ? [[a, x]] : [[a, a + 2 + (y % 2)], [a + 2 + (y % 2), x]];
  });
}

/** 每一團相連的磚挑幾塊當釘子：先挑最上面的，大團再從離得最遠的地方補 */
function pickNails(bricks: Brick[], links: number[][]): number[] {
  const nails: number[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < bricks.length; i++) {
    if (seen.has(i)) continue;
    const group = [i];
    seen.add(i);
    for (const k of group) for (const n of links[k]) if (!seen.has(n)) seen.add(n), group.push(n);
    const middle = (k: number) => bricks[k].x + bricks[k].w / 2;
    const top = Math.min(...group.map((k) => bricks[k].y));
    const bottom = Math.max(...group.map((k) => bricks[k].y));
    const center = group.reduce((n, k) => n + middle(k), 0) / group.length;
    // 釘子只釘在上半部：球要先鑽進去才打得到，這是整個遊戲的盼頭
    const upper = group.filter((k) => bricks[k].y <= top + (bottom - top) * 0.45);
    const chosen = [upper.reduce((a, b) => (cost(b) < cost(a) ? b : a))];
    function cost(k: number) {
      return (bricks[k].y - top) * 3 + Math.abs(middle(k) - center);
    }
    const want = group.length < 9 ? 1 : Math.min(3, 1 + Math.round(group.length / 75));
    while (chosen.length < want) {
      const far = (k: number) => Math.min(...chosen.map((c) => Math.hypot(middle(k) - middle(c), bricks[k].y - bricks[c].y)));
      chosen.push(upper.reduce((a, b) => (far(b) > far(a) ? b : a)));
    }
    nails.push(...chosen);
  }
  return nails;
}
