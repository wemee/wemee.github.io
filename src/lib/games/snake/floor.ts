/**
 * 地板：磨石子、銅條、水泥花磚、鐵窗花的影子、灰塵。全部畫在離屏畫布上，改大小才重畫。
 * 座標都是 CSS px，離屏畫布自己乘 dpr。
 */
import { createRng, type Rng } from '@/lib/kit/rng';
import { CELLS, SIZE, xOf, yOf } from './board';

export type Ctx = CanvasRenderingContext2D;
export type Layer = { canvas: HTMLCanvasElement; ctx: Ctx; width: number; height: number };

export interface Layout {
  width: number;
  height: number;
  /** 盤面（不含花磚邊框）左上角與一格的大小 */
  x: number;
  y: number;
  cell: number;
  /** 花磚邊框寬度 */
  ring: number;
  /** 銅條：直的 x 與橫的 y，由畫面排版決定 */
  bars: { x1: number; y1: number; x2: number; y2: number }[];
  /** 染成深綠或磚紅的磨石子格 */
  panels: { x: number; y: number; w: number; h: number; tone: 'green' | 'red' }[];
}

export const INK = '#241b17';
export const CREAM = '#ead9b2';
export const OXBLOOD = '#8e3026';
export const BLUE = '#46626f';
export const MUSTARD = '#d59b32';

export function layer(width: number, height: number, dpr: number): Layer {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  return { canvas, ctx, width, height };
}

export const put = (ctx: Ctx, l: Layer, x = 0, y = 0) => ctx.drawImage(l.canvas, x, y, l.width, l.height);

/* ───────── 磨石子 ───────── */

const STONES = {
  cream: { ground: '#e3d8c1', chips: ['#efe6d2', '#e9dfca', '#d3c7af', '#c9c3b2', '#bcbcae', '#dcb9a0', '#f4edde', '#b1ab9b', '#d8ccb4', '#e8dcc4'] },
  green: { ground: '#2b4338', chips: ['#36523f', '#223a30', '#44604f', '#547060', '#2f4a3d', '#3a5747', '#1c3027', '#6b8272'] },
  red: { ground: '#7a3528', chips: ['#8b4333', '#6a2b20', '#9a5442', '#a9705a', '#83402f', '#5e251b'] },
};

/** 可以無縫拼接的一塊磨石子；石子超出邊就從對面補回來 */
function terrazzo(tone: keyof typeof STONES, dpr: number, rng: Rng): Layer {
  const size = 420;
  const l = layer(size, size, dpr);
  const { ctx } = l;
  const { ground, chips } = STONES[tone];
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3400; i++) {
    const r = i < 260 ? rng.range(5, 9.5) : i < 1200 ? rng.range(2.4, 5) : rng.range(0.7, 2.2);
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const sides = rng.int(4, 7);
    const turn = rng.range(0, 6.3);
    const points = Array.from({ length: sides }, (_, k) => {
      const a = turn + (k / sides) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const rr = r * rng.range(0.6, 1.1);
      return [Math.cos(a) * rr, Math.sin(a) * rr * 0.86];
    });
    ctx.fillStyle = rng.pick(chips);
    for (const ox of x < r ? [0, size] : x > size - r ? [0, -size] : [0]) {
      for (const oy of y < r ? [0, size] : y > size - r ? [0, -size] : [0]) {
        ctx.beginPath();
        for (const [px, py] of points) ctx.lineTo(x + px + ox, y + py + oy);
        ctx.fill();
      }
    }
  }
  return l;
}

/** 嵌在地上的銅條：兩側有一點磨石子的陰影，中間反光 */
export function brass(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, width = 3) {
  ctx.lineCap = 'butt';
  for (const [w, color, shift] of [
    [width + 2, 'rgba(40,28,18,.45)', 0],
    [width, '#a97a2f', 0],
    [width * 0.42, '#f3dc97', -width * 0.18],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1 + shift, y1 + shift);
    ctx.lineTo(x2 + shift, y2 + shift);
    ctx.stroke();
  }
}

/* ───────── 花磚 ───────── */

const TAU = Math.PI * 2;

/** 一塊花磚（單位正方形）。左上角是圓花的中心、右下角是星星的中心，四塊轉著拼就是完整的圖案 */
function fieldTile(ctx: Ctx) {
  const disc = (x: number, y: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  };
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, 1, 1);

  // 星星：四個尖角沿著磚縫伸出去
  const star = (r: number, waist: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      const rr = k % 2 ? waist : r;
      ctx.lineTo(1 + Math.cos(a) * rr, 1 + Math.sin(a) * rr);
    }
    ctx.fill();
  };
  star(0.5, 0.235, OXBLOOD);
  star(0.36, 0.165, CREAM);
  star(0.25, 0.12, MUSTARD);
  disc(1, 1, 0.055, OXBLOOD);

  // 圓花
  disc(0, 0, 0.64, INK);
  disc(0, 0, 0.615, CREAM);
  disc(0, 0, 0.565, BLUE);
  for (let k = 0; k < 8; k++) {
    ctx.save();
    ctx.rotate((k / 8) * TAU);
    ctx.fillStyle = CREAM;
    ctx.beginPath();
    ctx.moveTo(0.14, 0);
    ctx.bezierCurveTo(0.24, -0.15, 0.4, -0.12, 0.52, 0);
    ctx.bezierCurveTo(0.4, 0.12, 0.24, 0.15, 0.14, 0);
    ctx.fill();
    ctx.fillStyle = OXBLOOD;
    ctx.beginPath();
    ctx.moveTo(0.2, 0);
    ctx.bezierCurveTo(0.27, -0.065, 0.36, -0.05, 0.42, 0);
    ctx.bezierCurveTo(0.36, 0.05, 0.27, 0.065, 0.2, 0);
    ctx.fill();
    ctx.restore();
  }
  disc(0, 0, 0.19, INK);
  disc(0, 0, 0.165, MUSTARD);
  disc(0, 0, 0.07, OXBLOOD);
}

/** 邊框磚：外側深色帶、中間一排菱形 */
function borderTile(ctx: Ctx, depth: number) {
  ctx.fillStyle = OXBLOOD;
  ctx.fillRect(0, 0, 1, depth);
  ctx.fillStyle = INK;
  ctx.fillRect(0, depth * 0.84, 1, depth * 0.16);
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, depth * 0.76, 1, depth * 0.08);
  ctx.fillRect(0, depth * 0.08, 1, depth * 0.07);
  for (let k = 0; k <= 2; k++) {
    const x = k / 2;
    const mid = depth * 0.455;
    const r = depth * 0.24;
    for (const [s, color] of [[1, CREAM], [0.55, BLUE]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - r * s * 1.05, mid);
      ctx.lineTo(x, mid - r * s);
      ctx.lineTo(x + r * s * 1.05, mid);
      ctx.lineTo(x, mid + r * s);
      ctx.fill();
    }
    ctx.fillStyle = MUSTARD;
    ctx.beginPath();
    ctx.arc(x + 0.25, mid, depth * 0.075, 0, TAU);
    ctx.fill();
  }
}

function cornerTile(ctx: Ctx, depth: number) {
  ctx.fillStyle = OXBLOOD;
  ctx.fillRect(0, 0, depth, depth);
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = depth * 0.07;
  ctx.strokeRect(depth * 0.115, depth * 0.115, depth * 0.77, depth * 0.77);
  ctx.fillStyle = MUSTARD;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    const r = depth * (k % 2 ? 0.12 : 0.29);
    ctx.lineTo(depth / 2 + Math.cos(a) * r, depth / 2 + Math.sin(a) * r);
  }
  ctx.fill();
}

/** 水泥花磚的顏料是一格一格灌的，會有細小的砂點和深淺，不然看起來像貼紙 */
function wear(ctx: Ctx, w: number, h: number, rng: Rng) {
  for (let i = 0; i < (w * h) / 26; i++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(255,246,222,.16)' : 'rgba(30,18,10,.17)';
    const r = rng.range(0.3, 1.15);
    ctx.fillRect(rng.range(0, w), rng.range(0, h), r, r);
  }
}

function drawCarpet(ctx: Ctx, o: Layout, dpr: number, rng: Rng) {
  const { cell: u, ring, x, y } = o;
  const stamp = layer(u, u, dpr);
  stamp.ctx.scale(u, u);
  fieldTile(stamp.ctx);
  stamp.ctx.scale(1 / u, 1 / u);
  wear(stamp.ctx, u, u, rng);

  // 邊框外緣貼著磨石子的一圈暗縫
  ctx.fillStyle = 'rgba(30,20,14,.55)';
  ctx.fillRect(x - ring - 2, y - ring - 2, u * SIZE + ring * 2 + 4, u * SIZE + ring * 2 + 4);

  const depth = ring / u;
  for (let side = 0; side < 4; side++) {
    ctx.save();
    ctx.translate(x + (u * SIZE) / 2, y + (u * SIZE) / 2);
    ctx.rotate((side * Math.PI) / 2);
    ctx.scale(u, u);
    ctx.translate(-SIZE / 2, -SIZE / 2 - depth);
    for (let i = 0; i < SIZE; i++) {
      ctx.save();
      ctx.translate(i, 0);
      ctx.beginPath();
      ctx.rect(0, 0, 1, depth);
      ctx.clip();
      borderTile(ctx, depth);
      ctx.fillStyle = `rgba(20,10,5,${rng.range(0, 0.14)})`;
      ctx.fillRect(0, 0, 1, depth);
      ctx.restore();
      ctx.fillStyle = 'rgba(30,18,12,.6)';
      ctx.fillRect(i - 0.008, 0, 0.016, depth);
    }
    ctx.translate(-depth, 0);
    cornerTile(ctx, depth);
    ctx.restore();
  }

  for (let c = 0; c < CELLS; c++) {
    const cx = xOf(c);
    const cy = yOf(c);
    ctx.save();
    ctx.translate(x + (cx + 0.5) * u, y + (cy + 0.5) * u);
    ctx.scale(cx % 2 ? 1 : -1, cy % 2 ? 1 : -1);
    ctx.drawImage(stamp.canvas, -u / 2, -u / 2, u, u);
    // 每一塊燒出來深淺都差一點
    ctx.fillStyle = rng.chance(0.5) ? `rgba(255,240,205,${rng.range(0, 0.13)})` : `rgba(45,22,10,${rng.range(0, 0.15)})`;
    ctx.fillRect(-u / 2, -u / 2, u, u);
    ctx.restore();
  }

  // 磚縫：一條暗線、一條亮邊，讓每塊磚有一點厚度
  for (let i = 0; i <= SIZE; i++) {
    ctx.fillStyle = 'rgba(40,24,14,.62)';
    ctx.fillRect(x + i * u - 0.9, y, 1.8, u * SIZE);
    ctx.fillRect(x, y + i * u - 0.9, u * SIZE, 1.8);
    ctx.fillStyle = 'rgba(255,248,226,.3)';
    ctx.fillRect(x + i * u + 0.9, y, 0.8, u * SIZE);
    ctx.fillRect(x, y + i * u + 0.9, u * SIZE, 0.8);
  }
  // 盤面邊緣有框的影子，看得出來那是牆
  const edge = Math.min(u * 0.16, 11);
  for (let side = 0; side < 4; side++) {
    ctx.save();
    ctx.translate(x + (u * SIZE) / 2, y + (u * SIZE) / 2);
    ctx.rotate((side * Math.PI) / 2);
    const half = (u * SIZE) / 2;
    const g = ctx.createLinearGradient(0, -half, 0, -half + edge);
    g.addColorStop(0, 'rgba(25,12,6,.5)');
    g.addColorStop(1, 'rgba(25,12,6,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-half, -half, half * 2, edge);
    ctx.restore();
  }
}

export function makeFloor(o: Layout, dpr: number, seed = 7): Layer {
  const rng = createRng(seed);
  const l = layer(o.width, o.height, dpr);
  const { ctx } = l;
  const stone = (tone: keyof typeof STONES) => {
    const p = ctx.createPattern(terrazzo(tone, dpr, rng).canvas, 'repeat')!;
    // pattern 是用實際像素拼的，要縮回 CSS px
    p.setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, 0, 0]));
    return p;
  };
  ctx.fillStyle = stone('cream');
  ctx.fillRect(0, 0, o.width, o.height);
  for (const tone of ['green', 'red'] as const) {
    const cells = o.panels.filter((p) => p.tone === tone);
    if (!cells.length) continue;
    ctx.fillStyle = stone(tone);
    for (const c of cells) ctx.fillRect(c.x, c.y, c.w, c.h);
  }
  for (const b of o.bars) brass(ctx, b.x1, b.y1, b.x2, b.y2);
  drawCarpet(ctx, o, dpr, rng);
  return l;
}

/** 門口那雙藍白拖。(x, y) 是中心，h 是一隻的長度 */
export function drawSlippers(ctx: Ctx, x: number, y: number, h: number) {
  const rng = createRng(4);
  slipper(ctx, x - h * 0.23, y + h * 0.02, h * 0.94, -0.12, 1, rng);
  slipper(ctx, x + h * 0.24, y - h * 0.02, h * 0.94, 0.1, -1, rng);
}

/** 一隻，腳尖朝上。side：1 左腳、-1 右腳 */
function slipper(ctx: Ctx, x: number, y: number, h: number, turn: number, side: number, rng: Rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(h * side, h);
  const sole = () => {
    ctx.beginPath();
    ctx.moveTo(0.02, -0.5);
    ctx.bezierCurveTo(0.17, -0.5, 0.215, -0.36, 0.2, -0.2);
    ctx.bezierCurveTo(0.19, -0.06, 0.155, 0.03, 0.165, 0.2);
    ctx.bezierCurveTo(0.175, 0.42, 0.11, 0.5, 0, 0.5);
    ctx.bezierCurveTo(-0.12, 0.5, -0.165, 0.4, -0.155, 0.22);
    ctx.bezierCurveTo(-0.145, 0.08, -0.185, -0.06, -0.2, -0.2);
    ctx.bezierCurveTo(-0.215, -0.38, -0.12, -0.5, 0.02, -0.5);
  };
  ctx.save();
  ctx.translate(-0.05 * side, 0.055);
  sole();
  ctx.fillStyle = 'rgba(28,16,14,.38)';
  ctx.fill();
  ctx.restore();
  sole();
  ctx.fillStyle = '#23508f';
  ctx.fill();
  ctx.save();
  ctx.scale(0.89, 0.945);
  sole();
  ctx.fillStyle = '#f4f0e4';
  ctx.fill();
  ctx.clip();
  // 止滑的小點，踩久的地方磨平了
  for (let gy = -0.48; gy < 0.5; gy += 0.036) {
    for (let gx = -0.2; gx < 0.22; gx += 0.036) {
      const worn = Math.hypot(gx * 1.5, gy - 0.33) < 0.14 || Math.hypot(gx * 1.3, gy + 0.3) < 0.14;
      ctx.fillStyle = worn ? 'rgba(120,108,88,.13)' : 'rgba(110,104,92,.4)';
      ctx.fillRect(gx + rng.range(-0.002, 0.002), gy, 0.013, 0.013);
    }
  }
  ctx.restore();
  // 鞋面：兩側往前收的寬帶子
  const strap = () => {
    ctx.beginPath();
    ctx.moveTo(-0.225, -0.13);
    ctx.bezierCurveTo(-0.2, -0.27, -0.09, -0.335, 0.015, -0.335);
    ctx.bezierCurveTo(0.12, -0.335, 0.2, -0.27, 0.225, -0.13);
    ctx.lineTo(0.205, 0.045);
    ctx.bezierCurveTo(0.14, -0.045, 0.08, -0.085, 0.005, -0.085);
    ctx.bezierCurveTo(-0.08, -0.085, -0.14, -0.045, -0.195, 0.045);
    ctx.closePath();
  };
  ctx.save();
  ctx.translate(-0.012 * side, 0.026);
  strap();
  ctx.fillStyle = 'rgba(20,24,40,.35)';
  ctx.fill();
  ctx.restore();
  strap();
  const g = ctx.createLinearGradient(-0.2, -0.3, 0.2, 0);
  g.addColorStop(0, '#2f67b4');
  g.addColorStop(0.55, '#4b8ad6');
  g.addColorStop(1, '#2a5ca4');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#1b3f75';
  ctx.lineWidth = 0.012;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(214,232,255,.65)';
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  ctx.moveTo(-0.15, -0.245);
  ctx.bezierCurveTo(-0.09, -0.3, 0.09, -0.305, 0.155, -0.24);
  ctx.stroke();
  ctx.restore();
}

/* ───────── 灰塵 ───────── */

/** 一層薄灰，只蓋盤面；蛇爬過的地方用 wipe 擦掉 */
export function makeDust(o: Layout, dpr: number, seed = 3): Layer {
  const rng = createRng(seed);
  const size = o.cell * SIZE;
  const l = layer(size, size, dpr);
  const { ctx } = l;
  ctx.fillStyle = 'rgba(178,165,140,.62)';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const r = rng.range(0.25, 1.1) * o.cell;
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = rng.chance(0.5) ? '205,194,170' : '140,126,104';
    g.addColorStop(0, `rgba(${tone},.16)`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < size * 5; i++) {
    ctx.fillStyle = rng.chance(0.6) ? 'rgba(240,232,212,.4)' : 'rgba(80,66,48,.32)';
    ctx.fillRect(rng.range(0, size), rng.range(0, size), 1, 1);
  }
  return l;
}

/* ───────── 陽光 ───────── */

/**
 * 從右上方斜進來的午後陽光，中間是鐵窗花的影子。整張用 multiply 疊在最上面，蛇也會被影子蓋到。
 * 白色＝有太陽；其他地方是室內的陰影，不能壓太暗，遊戲要看得清楚。
 */
export function makeLight(o: Layout, dpr: number): Layer {
  // 光影邊緣本來就是糊的，用低解析度畫再放大，省記憶體也剛好柔一點
  const scale = Math.min(0.5, dpr / 4);
  const l = layer(o.width, o.height, scale);
  const { ctx } = l;
  ctx.fillStyle = '#c5b9b1';
  ctx.fillRect(0, 0, o.width, o.height);

  const s = o.cell;
  const cx = o.x + s * 5;
  const cy = o.y + s * 5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.transform(1, 0.1, -0.52, 1, 0, 0);

  const pane = (x: number, y: number, w: number, h: number) => {
    ctx.save();
    ctx.translate(x, y);
    // 亮塊往外暈開
    for (const [grow, color] of [[0.34, 'rgba(255,238,206,.28)'], [0.16, 'rgba(255,240,212,.45)'], [0, '#fffaf0']] as const) {
      ctx.fillStyle = color;
      ctx.fillRect(-grow * s, -grow * s, w + grow * 2 * s, h + grow * 2 * s);
    }
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    grille(ctx, w, h, s);
    ctx.restore();
  };
  const w = s * 4.3;
  const h = s * 7.2;
  pane(-w - s * 0.35, -h * 0.5, w, h);
  pane(s * 0.35, -h * 0.5, w, h);
  // 左邊另一扇窗，照在寫字的磨石子上
  pane(-w * 2 - s * 5.4, -h * 0.5, w, h);
  pane(-w * 3 - s * 6.1, -h * 0.5, w, h);
  // 直的螢幕，盤面下面還有一大片地
  if (o.height - o.y > s * 13) {
    pane(-w - s * 0.35, h * 0.5 + s * 2, w, h);
    pane(s * 0.35, h * 0.5 + s * 2, w, h);
  }
  ctx.restore();
  return l;
}

/** 鐵窗花：直條、上下橫條，中間一朵海棠 */
function grille(ctx: Ctx, w: number, h: number, s: number) {
  ctx.strokeStyle = '#c9bdb2';
  ctx.lineCap = 'round';
  const line = (width: number, draw: () => void) => {
    ctx.lineWidth = width * s;
    ctx.beginPath();
    draw();
    ctx.stroke();
  };
  const mid = h / 2;
  const r = w * 0.34;
  line(0.13, () => {
    ctx.rect(0, 0, w, h);
    ctx.moveTo(0, h * 0.13);
    ctx.lineTo(w, h * 0.13);
    ctx.moveTo(0, h * 0.87);
    ctx.lineTo(w, h * 0.87);
  });
  line(0.075, () => {
    for (let i = 1; i < 6; i++) {
      const x = (w * i) / 6;
      const cut = Math.sqrt(Math.max(0, (r * 1.18) ** 2 - (x - w / 2) ** 2));
      ctx.moveTo(x, 0);
      ctx.lineTo(x, mid - cut);
      ctx.moveTo(x, mid + cut);
      ctx.lineTo(x, h);
    }
    // 海棠花：四片圓瓣
    ctx.moveTo(w / 2 + r * 1.18, mid);
    ctx.arc(w / 2, mid, r * 1.18, 0, TAU);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + TAU / 8;
      const px = w / 2 + Math.cos(a) * r * 0.5;
      const py = mid + Math.sin(a) * r * 0.5;
      ctx.moveTo(px + r * 0.5, py);
      ctx.arc(px, py, r * 0.5, 0, TAU);
    }
    // 橫條中間的捲花
    for (const y of [h * 0.065, h * 0.935]) {
      for (let i = 0; i < 6; i++) {
        const x = (w * (i + 0.5)) / 6;
        ctx.moveTo(x + h * 0.04, y);
        ctx.arc(x, y, h * 0.04, 0, TAU);
      }
    }
  });
}
