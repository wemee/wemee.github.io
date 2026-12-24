/**
 * 高速公路的 LED 路況看板：兩行、每行最多七個字，一點一點的燈。
 * 字用系統字體縮到 22 點高，再把每一點的濃淡換成燈的亮度，所以不用附點陣字型。
 */
export type SignColor = 'green' | 'amber' | 'red' | 'teal';
export interface SignLine {
  text: string;
  color: SignColor;
}

const DOT = 22;
const TOP = 3;
const GAP = 3;
const COLUMNS = 7 * DOT + 4;
const ROWS = 2 * DOT + 9;
export const SIGN_RATIO = COLUMNS / ROWS;

const COLORS: Record<SignColor, [number, number, number]> = {
  green: [70, 235, 105],
  amber: [255, 176, 32],
  red: [255, 48, 26],
  teal: [40, 232, 204],
};
const FONT = `500 ${DOT}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif`;

type Ctx = CanvasRenderingContext2D;

/** 每一點的亮度 0～1 */
function rasterize(lines: SignLine[], scratch: HTMLCanvasElement): Float32Array {
  scratch.width = COLUMNS;
  scratch.height = ROWS;
  const g = scratch.getContext('2d', { willReadFrequently: true }) as Ctx;
  g.clearRect(0, 0, COLUMNS, ROWS);
  g.font = FONT;
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  lines.forEach(({ text }, i) => {
    const y = TOP + i * (DOT + GAP) + DOT / 2;
    // 一字一格，才像看板；數字佔半格
    const wide = (ch: string) => (ch.charCodeAt(0) < 256 ? 0.56 : 1) * DOT;
    let x = Math.round((COLUMNS - [...text].reduce((sum, ch) => sum + wide(ch), 0)) / 2);
    g.textAlign = 'center';
    for (const ch of text) {
      g.fillText(ch, x + wide(ch) / 2, y);
      x += wide(ch);
    }
  });
  const { data } = g.getImageData(0, 0, COLUMNS, ROWS);
  return Float32Array.from({ length: COLUMNS * ROWS }, (_, i) => data[i * 4 + 3] / 255);
}

/** 畫一塊看板。shown 0～1 是從左邊掃出來多少 */
export function drawSign(ctx: Ctx, width: number, lines: SignLine[], shown: number, scratch: HTMLCanvasElement): void {
  const pitch = width / COLUMNS;
  const height = pitch * ROWS;
  ctx.fillStyle = '#0a0a09';
  ctx.fillRect(0, 0, width, height);
  const level = rasterize(lines, scratch);
  const edge = shown * COLUMNS;

  // 先把整張字縮回去當光暈，再點燈
  const g = scratch.getContext('2d') as Ctx;
  const glow = g.createImageData(COLUMNS, ROWS);
  const r = pitch * 0.41;
  for (let y = 0; y < ROWS; y++) {
    const line = lines[y < TOP + DOT + 1 ? 0 : 1];
    const [cr, cg, cb] = COLORS[line?.color ?? 'amber'];
    for (let x = 0; x < COLUMNS; x++) {
      const on = x < edge ? Math.min(1, level[y * COLUMNS + x] * 1.25) : 0;
      const bright = on > 0.12 ? 0.22 + 0.78 * on : 0;
      const i = (y * COLUMNS + x) * 4;
      glow.data[i] = cr;
      glow.data[i + 1] = cg;
      glow.data[i + 2] = cb;
      glow.data[i + 3] = bright * 78;
      ctx.fillStyle = bright
        ? `rgb(${(cr * bright) | 0},${(cg * bright) | 0},${(cb * bright) | 0})`
        : 'rgb(24,23,21)';
      ctx.beginPath();
      ctx.arc((x + 0.5) * pitch, (y + 0.5) * pitch, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  g.putImageData(glow, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(scratch, 0, 0, width, height);
  ctx.restore();
}

/** 掛在頁面上的看板：換字時像真的看板一樣先黑一下再掃出來 */
export function createSign(canvas: HTMLCanvasElement, options: { still?: boolean } = {}) {
  const ctx = canvas.getContext('2d') as Ctx;
  const scratch = document.createElement('canvas');
  let lines: SignLine[] = [];
  let shown = 1;
  let width = 0;

  const paint = () => {
    if (!width) return;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.width / width, 0, 0);
    drawSign(ctx, width, lines, shown, scratch);
  };
  const fit = () => {
    const w = canvas.clientWidth;
    if (!w) return;
    width = w;
    const dpr = Math.max(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round((w / SIGN_RATIO) * dpr);
    paint();
  };
  new ResizeObserver(fit).observe(canvas);

  return {
    /** wipe 給 false 就直接換字（跳動的數字用） */
    set(next: SignLine[], wipe = true): void {
      if (next.length === lines.length && next.every((l, i) => l.text === lines[i].text && l.color === lines[i].color)) return;
      lines = next;
      if (wipe && !options.still) shown = -0.12;
      paint();
    },
    /** 每一幀叫一次，seconds 是真實秒數 */
    update(seconds: number): void {
      if (shown >= 1) return;
      shown = Math.min(1, shown + seconds * 3.2);
      paint();
    },
    get lines() {
      return lines;
    },
  };
}
