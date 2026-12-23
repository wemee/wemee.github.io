/**
 * 蛇的長相：赤尾青竹絲。背是亮綠色、兩側各一條淡黃線、尾巴磚紅色——紅尾巴剛好就是玩家要找的活路。
 *
 * 位置用「走了幾格」D 表示，不用格子座標：第 i 格從進來的磚縫走到出去的磚縫，轉彎走四分之一圓。
 * D 是連續的，所以蛇是滑過去的；D 變小就是倒著滑，倒帶不用另外寫。
 */
import { DX, DY, SIZE, dirBetween, neighbor, xOf, yOf, type Board, type Dir } from './board';
import { layer, type Ctx, type Layer } from './floor';

export interface Pose {
  board: Board;
  /** 頭走到第幾格（小數＝格子裡走了多少） */
  d: number;
  /** 頭所在那格準備從哪邊出去（還沒踏出去之前，紀錄裡沒有下一格） */
  intent: Dir;
  /** 臨時改方向時，從直走慢慢彎過去的程度 0～1 */
  bend: number;
}

interface Point {
  x: number;
  y: number;
  /** 前進方向 */
  tx: number;
  ty: number;
}

/** 第 i 格走到 f（0 進來的邊、1 出去的邊）時的位置，單位是格 */
function along({ board, d, intent, bend }: Pose, i: number, f: number): Point {
  const { trail } = board;
  const cell = trail[i];
  const cx = xOf(cell) + 0.5;
  const cy = yOf(cell) + 0.5;
  const out = i < board.at ? dirBetween(cell, trail[i + 1]) : intent;
  const into = i > 0 ? dirBetween(trail[i - 1], cell) : out;
  const straight = { x: cx + DX[into] * (f - 0.5), y: cy + DY[into] * (f - 0.5), tx: DX[into], ty: DY[into] };
  if (into === out) return straight;
  const a = (f * Math.PI) / 2;
  const kx = cx + (DX[out] - DX[into]) * 0.5;
  const ky = cy + (DY[out] - DY[into]) * 0.5;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const turn = {
    x: kx + 0.5 * (DX[into] * s - DX[out] * c),
    y: ky + 0.5 * (DY[into] * s - DY[out] * c),
    tx: DX[into] * c + DX[out] * s,
    ty: DY[into] * c + DY[out] * s,
  };
  if (bend >= 1 || i < Math.floor(d)) return turn;
  return { x: mix(straight.x, turn.x, bend), y: mix(straight.y, turn.y, bend), tx: mix(straight.tx, turn.tx, bend), ty: mix(straight.ty, turn.ty, bend) };
}

export function pointAt(pose: Pose, d: number): Point {
  const i = Math.min(Math.floor(d), pose.board.at);
  return along(pose, Math.max(i, 0), d - i);
}

/** 尾巴尖在哪。吃到水果那一步尾巴停在原地，所以要在前後兩步之間內插 */
export function tailAt({ board, d, intent }: Pose): number {
  const end = (i: number) => {
    if (i <= board.at) return i - board.lens[i] + 1;
    const eats = neighbor(board.head, intent) === board.food && !board.full;
    return board.at + 1 - (board.length + (eats ? 1 : 0)) + 1;
  };
  const i = Math.floor(d);
  return end(i) + (end(i + 1) - end(i)) * (d - i);
}

const PER_CELL = 8;
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

interface Spine {
  n: number;
  x: Float32Array;
  y: Float32Array;
  /** 法線（指向前進方向的左邊） */
  nx: Float32Array;
  ny: Float32Array;
  r: Float32Array;
  /** 離頭幾格 */
  s: Float32Array;
  length: number;
}

const NECK = 1.7;
const NECK_R = 0.27;
const BODY_R = 0.355;
const taperOf = (length: number) => Math.min(5, length * 0.55);
/** 頭的後緣比脖子寬多少，往後多遠收回脖子 */
const JAW = 0.125;
const CHEEK = 0.68;

/**
 * 離頭 s 格的地方身體有多粗。頭的後半段也在這裡：它就是身體鼓出來的一段，才會跟著一起彎，不會像貼上去的。
 * 最寬的地方要留在頭前面硬的那一段：放在這裡的話，急彎時內側會折出一個角。
 */
function radiusAt(s: number, length: number, lumps: readonly number[]): number {
  let r = NECK_R + (BODY_R - NECK_R) * smooth(s / NECK);
  r *= 0.13 + 0.87 * Math.pow(Math.min(1, (length - s) / taperOf(length)), 0.72);
  // 尾尖要是尖的
  r *= 1 - 0.85 * Math.max(0, 1 - (length - s) / 0.9) ** 2;
  if (s < CHEEK) r += JAW * (1 - s / CHEEK) ** 2;
  // 剛吞下去的還在喉嚨裡，過了兩頰才鼓起來
  for (const lump of lumps) r += 0.13 * Math.exp(-(((s - lump) / 0.52) ** 2)) * Math.min(1, (length - s) / 2) * smooth(s / CHEEK);
  return r;
}

/** lumps：吞下去的水果現在離頭幾格。plain：粗細一致、沒有頭尾，做貼圖用 */
export function spineOf(pose: Pose, lumps: readonly number[], plain = false): Spine {
  const tail = tailAt(pose);
  const length = pose.d - tail;
  // 取樣點從頭開始每 1/8 格一個，鱗片才會跟著身體走，不會隨長度縮放
  const n = Math.max(8, Math.ceil(length * PER_CELL)) + 1;
  const spine: Spine = {
    n, length,
    x: new Float32Array(n), y: new Float32Array(n), nx: new Float32Array(n), ny: new Float32Array(n),
    r: new Float32Array(n), s: new Float32Array(n),
  };
  for (let k = 0; k < n; k++) {
    const s = Math.min(k / PER_CELL, length);
    const p = pointAt(pose, pose.d - s);
    const inv = 1 / (Math.hypot(p.tx, p.ty) || 1);
    spine.x[k] = p.x;
    spine.y[k] = p.y;
    spine.nx[k] = p.ty * inv;
    spine.ny[k] = -p.tx * inv;
    spine.r[k] = plain ? BODY_R : radiusAt(s, length, lumps);
    spine.s[k] = s;
  }
  return spine;
}

/** 身體的一條帶子：從 from 到 to 個取樣點，粗細是半徑的 k 倍 */
function band(ctx: Ctx, sp: Spine, k: number, from = 0, to = sp.n - 1) {
  ctx.beginPath();
  for (let i = from; i <= to; i++) ctx.lineTo(sp.x[i] + sp.nx[i] * sp.r[i] * k, sp.y[i] + sp.ny[i] * sp.r[i] * k);
  for (let i = to; i >= from; i--) ctx.lineTo(sp.x[i] - sp.nx[i] * sp.r[i] * k, sp.y[i] - sp.ny[i] * sp.r[i] * k);
  ctx.closePath();
}

function rail(ctx: Ctx, sp: Spine, k: number, from = 0, to = sp.n - 1) {
  ctx.beginPath();
  for (let i = from; i <= to; i++) ctx.lineTo(sp.x[i] + sp.nx[i] * sp.r[i] * k, sp.y[i] + sp.ny[i] * sp.r[i] * k);
}

/** 光從右上方來 */
const LX = 0.55;
const LY = -0.83;

export interface Look {
  /** 嘴張開的程度 */
  gape: number;
  /** 舌頭伸出的程度 */
  tongue: number;
  /** 眨眼（0 全開、1 閉上） */
  blink: number;
  /** 撞暈 */
  dizzy: boolean;
}

/** 一格的身體長相只跟「怎麼進、怎麼出、鱗片走到哪」有關，畫過的就存起來 */
export interface Skin {
  cellPx: number;
  dpr: number;
  tiles: Map<string, Layer>;
}
export const makeSkin = (cellPx: number, dpr: number): Skin => ({ cellPx, dpr, tiles: new Map() });

/** 鱗片每 1/4 格重複一次，再切成這麼多張 */
const PHASES = 6;

function skinTile(skin: Skin, into: Dir, out: Dir, phase: number): Layer {
  const key = `${into}${out}${phase}`;
  const cached = skin.tiles.get(key);
  if (cached) return cached;
  const l = layer(skin.cellPx, skin.cellPx, skin.dpr);
  // 借盤面中央的 9 格擺一段假的身體，只留中間那格
  const mid = 5 * SIZE + 5;
  const at = (d: Dir, k: number) => mid + (DX[d] + DY[d] * SIZE) * k;
  const trail = [at(into, -4), at(into, -3), at(into, -2), at(into, -1), mid, at(out, 1), at(out, 2), at(out, 3), at(out, 4)];
  const board = { trail, at: 8, lens: trail.map(() => 9), length: 9, food: -1, full: true } as unknown as Board;
  const d = 8 + (phase + 0.5) / PHASES / 4;
  l.ctx.scale(skin.cellPx, skin.cellPx);
  l.ctx.translate(-5, -5);
  l.ctx.lineJoin = 'round';
  paintBody(l.ctx, spineOf({ board, d, intent: out, bend: 1 }, [], true), 0, Infinity);
  skin.tiles.set(key, l);
  return l;
}

/** ctx 的座標要先換成「一格＝1」，原點在盤面左上角 */
export function drawSnake(ctx: Ctx, pose: Pose, lumps: readonly number[], look: Look, skin?: Skin) {
  const sp = spineOf(pose, lumps);
  const edge = headEdge(pose, lumps, look.gape);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 影子：先一層淡的大的，再一層深的。頭和身體是同一條輪廓，影子才不會在脖子疊出一塊
  for (const [grow, alpha, dx, dy] of [[0.06, 0.13, -0.09, 0.16], [0.008, 0.3, -0.05, 0.09]] as const) {
    ctx.fillStyle = `rgba(28,14,10,${alpha})`;
    ctx.beginPath();
    // 尾巴細的地方影子也要跟著收尖
    const reach = (i: number) => sp.r[i] + grow * Math.min(1, sp.r[i] / 0.2);
    for (let i = 0; i < sp.n; i++) ctx.lineTo(sp.x[i] + sp.nx[i] * reach(i) + dx, sp.y[i] + sp.ny[i] * reach(i) + dy);
    for (let i = sp.n - 1; i >= 0; i--) ctx.lineTo(sp.x[i] - sp.nx[i] * reach(i) + dx, sp.y[i] - sp.ny[i] * reach(i) + dy);
    for (const e of edge) if (e.u > 0) ctx.lineTo(e.x + e.nx * grow + dx, e.y + e.ny * grow + dy);
    ctx.fill();
  }

  // 中段用貼圖；頭、尾、正在鼓起來的地方才一筆一筆畫
  let from = 0;
  if (skin) {
    const { board, d } = pose;
    const phase = Math.floor((((d % 0.25) + 0.25) % 0.25) * 4 * PHASES) % PHASES;
    const calm = (i: number) => {
      const near = d - i - 1;
      return near > NECK && d - i < sp.length - taperOf(sp.length) && !lumps.some((l) => l > near - 1.9 && l < near + 2.9);
    };
    const drawn: number[] = [];
    for (let i = Math.min(Math.floor(d), board.at) - 1; i > 0 && d - i <= sp.length; i--) {
      if (!calm(i)) continue;
      const { trail } = board;
      const tile = skinTile(skin, dirBetween(trail[i - 1], trail[i]), dirBetween(trail[i], trail[i + 1]), phase);
      ctx.drawImage(tile.canvas, xOf(trail[i]), yOf(trail[i]), 1, 1);
      drawn.push(i);
    }
    // 貼圖之間剩下的段落，兩端各多畫一點蓋住接縫
    for (const i of drawn) {
      const near = d - i - 1;
      if (near > from + 0.1) paintBody(ctx, sp, from, near + 0.06);
      from = near + 1 - 0.06;
    }
  }
  paintBody(ctx, sp, from, Infinity);
  drawHead(ctx, pose, edge, look);
}

let alone: Layer | null = null;
/** 關燈時只看得到頭：身體往後淡進黑裡，不是一刀切平 */
export function drawLoneHead(ctx: Ctx, pose: Pose, look: Look) {
  const px = ctx.getTransform().a;
  const size = Math.ceil(px * 1.6);
  if (alone?.canvas.width !== size) alone = layer(size, size, 1);
  const l = alone;
  const { x, y, tx, ty } = pointAt(pose, pose.d);
  const inv = 0.08 / (Math.hypot(tx, ty) || 1);
  const [cx, cy] = [x + tx * inv, y + ty * inv];
  l.ctx.setTransform(1, 0, 0, 1, 0, 0);
  l.ctx.clearRect(0, 0, size, size);
  l.ctx.setTransform(px, 0, 0, px, size / 2 - cx * px, size / 2 - cy * px);
  drawSnake(l.ctx, pose, [], look);
  const g = l.ctx.createRadialGradient(cx, cy, 0.46, cx, cy, 0.68);
  g.addColorStop(0, '#000');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  l.ctx.globalCompositeOperation = 'destination-in';
  l.ctx.fillStyle = g;
  l.ctx.fillRect(cx - 1, cy - 1, 2, 2);
  l.ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(l.canvas, cx - size / 2 / px, cy - size / 2 / px, size / px, size / px);
}

/** 離頭 near 到 far 格的那一段身體 */
function paintBody(ctx: Ctx, sp: Spine, near: number, far: number) {
  const from = Math.max(0, Math.floor(near * PER_CELL));
  const to = Math.min(sp.n - 1, Math.ceil(far * PER_CELL));
  if (to <= from) return;
  ctx.lineCap = 'butt';
  for (const [k, color] of [[1, '#1b3a10'], [0.9, '#4c9a22'], [0.66, '#6dbb2e']] as const) {
    ctx.fillStyle = color;
    band(ctx, sp, k, from, to);
    ctx.fill();
  }
  tint(ctx, sp, from, to);
  // 背光側壓暗，身體才會是圓的
  shine(ctx, sp, from, to, -0.52, 0.56, 'rgba(14,50,10,.3)');
  scales(ctx, sp, from, to);

  // 兩側的淡黃線，到紅尾巴慢慢收細到沒有
  const end = sp.length - Math.min(1.4, sp.length * 0.35);
  const fade = Math.min(1.6, sp.length * 0.3);
  const whole = Math.min(to, Math.max(from, Math.floor((end - fade) * PER_CELL)));
  ctx.strokeStyle = '#eef0a8';
  for (const k of [0.78, -0.78]) {
    ctx.lineWidth = 0.04;
    rail(ctx, sp, k, from, whole);
    ctx.stroke();
    for (let i = whole; i < to && sp.s[i] < end; i++) {
      ctx.lineWidth = 0.04 * Math.min(1, (end - sp.s[i]) / fade);
      rail(ctx, sp, k, i, i + 1);
      ctx.stroke();
    }
  }
  shine(ctx, sp, from, to, 0.38, 0.56, 'rgba(206,246,110,.34)');
  glints(ctx, sp, from, to);
}

/** 尾巴從綠慢慢轉成磚紅 */
function tint(ctx: Ctx, sp: Spine, from: number, to: number) {
  const reach = Math.min(5, sp.length * 0.5);
  // 貼圖用的假身體沒有尾巴
  if (sp.r[sp.n - 1] > BODY_R * 0.9) return;
  const first = Math.max(from, Math.floor((sp.length - reach) * PER_CELL));
  // 短蛇的漸層只有一兩格長，要切細一點才看不出一段一段
  const step = sp.length < 12 ? 1 : 2;
  for (const [k, color] of [[0.9, '168,52,28'], [0.66, '222,92,48']] as const) {
    for (let i = first; i < to; i += step) {
      const t = smooth((sp.s[i] - (sp.length - reach)) / (reach * 0.7));
      ctx.fillStyle = `rgba(${color},${t.toFixed(3)})`;
      band(ctx, sp, k, i, Math.min(i + step, to));
      ctx.fill();
    }
  }
}

/** 鱗片：交錯的人字紋，全部放進同一條路徑一次畫完 */
function scales(ctx: Ctx, sp: Spine, from: number, to: number) {
  ctx.beginPath();
  for (let i = Math.max(1, from); i < Math.min(to + 1, sp.n - 3); i++) {
    const wide = sp.r[i] * 0.17;
    const back = 0.062;
    for (const k of i % 2 ? [-0.36, 0, 0.36] : [-0.54, -0.18, 0.18, 0.54]) {
      const x = sp.x[i] + sp.nx[i] * sp.r[i] * k;
      const y = sp.y[i] + sp.ny[i] * sp.r[i] * k;
      // 法線轉 90 度就是往尾巴的方向
      const bx = sp.ny[i] * back;
      const by = -sp.nx[i] * back;
      ctx.moveTo(x + sp.nx[i] * wide, y + sp.ny[i] * wide);
      ctx.lineTo(x + bx, y + by);
      ctx.lineTo(x - sp.nx[i] * wide, y - sp.ny[i] * wide);
    }
  }
  ctx.strokeStyle = 'rgba(20,62,10,.5)';
  ctx.lineWidth = 0.021;
  ctx.stroke();
}

/** 向光側離中線多遠：固定往光的方向偏，所以轉彎時亮帶會滑到另一側 */
const lit = (sp: Spine, i: number, k: number) => (sp.nx[i] * LX + sp.ny[i] * LY) * sp.r[i] * k;

/** 順著身體的一條亮帶或暗帶，寬度跟著身體粗細，到尾巴自然收掉 */
function shine(ctx: Ctx, sp: Spine, from: number, to: number, k: number, width: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  const at = (i: number, side: number) => {
    const o = lit(sp, i, k) + (side * width * sp.r[i]) / 2;
    ctx.lineTo(sp.x[i] + sp.nx[i] * o, sp.y[i] + sp.ny[i] * o);
  };
  for (let i = from; i <= to; i++) at(i, 1);
  for (let i = to; i >= from; i--) at(i, -1);
  ctx.fill();
}

/** 油亮的反光點：一片鱗一小段，越正對著光越長。連成一條線會像水管 */
function glints(ctx: Ctx, sp: Spine, from: number, to: number) {
  ctx.beginPath();
  ctx.lineCap = 'round';
  const last = Math.min(to, sp.n - 1 - PER_CELL * 1.5);
  for (let i = Math.max(3, from); i <= last; i++) {
    const face = Math.abs(sp.nx[i] * LX + sp.ny[i] * LY);
    if (face < 0.35) continue;
    const half = 0.018 + 0.04 * face * (i % 2 ? 1 : 0.55);
    const o = lit(sp, i, 0.47);
    const x = sp.x[i] + sp.nx[i] * o;
    const y = sp.y[i] + sp.ny[i] * o;
    ctx.moveTo(x - sp.ny[i] * half, y + sp.nx[i] * half);
    ctx.lineTo(x + sp.ny[i] * half, y - sp.nx[i] * half);
  }
  ctx.strokeStyle = 'rgba(255,255,240,.92)';
  ctx.lineWidth = 0.05;
  ctx.stroke();
}

/** 頭的輪廓上的一點。u 是離頭多遠（往前為正），nx、ny 朝外 */
interface EdgePoint { x: number; y: number; nx: number; ny: number; u: number; r: number }

/** 頭的座標（u 往前、v 往右）換成盤面座標。u<0 沿著身體彎，u>0 是硬的，往前直直伸出去 */
function place(pose: Pose, u: number, v: number): [number, number] {
  const p = pointAt(pose, pose.d + Math.min(u, 0));
  const inv = 1 / (Math.hypot(p.tx, p.ty) || 1);
  const ahead = Math.max(u, 0);
  return [p.x + (p.tx * ahead - p.ty * v) * inv, p.y + (p.ty * ahead + p.tx * v) * inv];
}

const quad = (a: number, b: number, c: number, t: number) => a * (1 - t) ** 2 + 2 * b * t * (1 - t) + c * t * t;
const cubic = (a: number, b: number, c: number, d: number, t: number) => a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + d * t ** 3;

/** 從右後方的脖子繞過嘴巴到左後方。脖子那一端沒有封口，剛好落在身體的邊上 */
export function headEdge(pose: Pose, lumps: readonly number[], gape: number): EdgePoint[] {
  const length = pose.d - tailAt(pose);
  const g = gape * 0.15;
  const half: (readonly [u: number, v: number, r: number])[] = [];
  for (let k = 0; k < 16; k++) {
    const s = CHEEK * (1 - k / 16);
    const r = radiusAt(s, length, lumps);
    half.push([-s, r, r]);
  }
  // 接著後半段的斜度繼續往外，到眼睛旁邊最寬，再收到鼻子
  const root = radiusAt(0, length, lumps);
  const wide = 0.418 + g * 0.35;
  for (let t = 0; t < 8; t++) half.push([cubic(0, 0.03, 0.055, 0.1, t / 8), cubic(root, root + (0.03 * 2 * JAW) / CHEEK, wide, wide, t / 8), root]);
  for (let t = 0; t <= 12; t++) half.push([cubic(0.1, 0.21, 0.4, 0.49, t / 12), cubic(wide, wide, 0.27 + g, 0.12 + g, t / 12), root]);
  if (gape > 0.02) {
    for (let t = 1; t <= 4; t++) half.push([quad(0.49, 0.52, 0.41, t / 4), quad(0.12 + g, 0.04 + g, 0.03 + g * 0.9, t / 4), root]);
    for (let t = 1; t <= 4; t++) half.push([quad(0.41, 0.14, 0.06, t / 4), quad(0.03 + g * 0.9, 0.03, 0, t / 4), root]);
  } else {
    for (let t = 1; t <= 4; t++) half.push([quad(0.49, 0.545, 0.49, t / 8), quad(0.12, 0, -0.12, t / 8), root]);
  }
  const all = [...half, ...half.slice(0, -1).reverse().map(([u, v, r]) => [u, -v, r] as const)];
  const at = all.map(([u, v]) => place(pose, u, v));
  return all.map(([u, , r], i) => {
    const [ax, ay] = at[Math.max(0, i - 1)];
    const [bx, by] = at[Math.min(at.length - 1, i + 1)];
    const inv = 1 / (Math.hypot(bx - ax, by - ay) || 1);
    return { x: at[i][0], y: at[i][1], nx: (ay - by) * inv, ny: (bx - ax) * inv, u, r };
  });
}

/** 沿著頭的輪廓描一條線。脖子那一端的粗細和離邊多遠要對上身體的線，往前才慢慢變成臉的樣子 */
function trim(ctx: Ctx, edge: EdgePoint[], color: string, neck: (r: number) => [inset: number, width: number], inset: number, width: number) {
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  const spot = (e: EdgePoint) => {
    const face = smooth((e.u + CHEEK) / (CHEEK * 0.8));
    const [in0, w0] = neck(e.r);
    const off = mix(in0, inset, face);
    return { x: e.x - e.nx * off, y: e.y - e.ny * off, w: mix(w0, width, face) };
  };
  let last = spot(edge[0]);
  for (let i = 1; i < edge.length; i++) {
    const next = spot(edge[i]);
    ctx.lineWidth = (last.w + next.w) / 2;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    last = next;
  }
}

function drawHead(ctx: Ctx, pose: Pose, edge: EdgePoint[], look: Look) {
  const p = pointAt(pose, pose.d);
  const angle = Math.atan2(p.ty, p.tx);
  const local = (paint: () => void) => {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    paint();
    ctx.restore();
  };
  const curve = (points: Iterable<[number, number]>) => {
    let first = true;
    for (const [u, v] of points) {
      const [x, y] = place(pose, u, v);
      if (first) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      first = false;
    }
  };
  const outline = () => {
    ctx.beginPath();
    for (const e of edge) ctx.lineTo(e.x, e.y);
    ctx.closePath();
  };
  /** 脖子上的鱗片慢慢被頭頂的顏色蓋過去，中間沒有一條界線 */
  const fade = (rgb: string, from: number, to: number) => {
    const g = ctx.createLinearGradient(...place(pose, from, 0), ...place(pose, to, 0));
    for (let k = 0; k <= 4; k++) g.addColorStop(k / 4, `rgba(${rgb},${smooth(k / 4)})`);
    return g;
  };

  local(() => {
    if (look.tongue > 0.02) {
      const t = look.tongue * 0.42;
      ctx.strokeStyle = '#d01f3c';
      ctx.lineWidth = 0.045;
      ctx.beginPath();
      ctx.moveTo(0.4, 0);
      ctx.lineTo(0.46 + t * 0.62, 0);
      ctx.moveTo(0.46 + t * 0.6, 0);
      ctx.quadraticCurveTo(0.46 + t * 0.8, -0.01, 0.46 + t, -0.085);
      ctx.moveTo(0.46 + t * 0.6, 0);
      ctx.quadraticCurveTo(0.46 + t * 0.8, 0.01, 0.46 + t, 0.085);
      ctx.stroke();
    }
    if (look.gape > 0.02) {
      ctx.fillStyle = '#8c2233';
      ctx.beginPath();
      ctx.moveTo(-0.02, 0);
      ctx.lineTo(0.42, -0.05 - look.gape * 0.17);
      ctx.quadraticCurveTo(0.46, 0, 0.42, 0.05 + look.gape * 0.17);
      ctx.fill();
    }
  });

  outline();
  ctx.fillStyle = fade('86,166,38', -CHEEK, -0.2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // 頭頂比較亮，往後收尖，壓在脖子的鱗片上
  ctx.fillStyle = fade('124,199,55', -CHEEK, -0.12);
  ctx.beginPath();
  curve(Array.from({ length: 33 }, (_, k) => {
    const a = (k / 32) * Math.PI * 2;
    return [-0.14 + Math.cos(a) * 0.46, Math.sin(a) * 0.235] as [number, number];
  }));
  ctx.fill();
  trim(ctx, edge, '#eef0a8', (r) => [r * 0.22, 0.04], 0.056, 0.08);
  ctx.restore();
  trim(ctx, edge, '#1b3a10', (r) => [r * 0.05, r * 0.1], 0, 0.05);

  // 頭頂的鱗片紋
  ctx.strokeStyle = 'rgba(20,56,12,.42)';
  ctx.lineWidth = 0.026;
  ctx.beginPath();
  for (const s of [1, -1]) {
    for (const [u, v] of [[[-0.32, -0.12, 0.08], [0.05, 0.16, 0.1]], [[-0.2, -0.06, 0.04], [0.2, 0.25, 0.2]]]) {
      curve(Array.from({ length: 9 }, (_, k) => [quad(u[0], u[1], u[2], k / 8), quad(v[0], v[1], v[2], k / 8) * s] as [number, number]));
    }
  }
  ctx.stroke();

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);

  // 反光：光的方向轉到頭的座標裡
  const lx = LX * Math.cos(-angle) - LY * Math.sin(-angle);
  const ly = LX * Math.sin(-angle) + LY * Math.cos(-angle);
  ctx.fillStyle = 'rgba(248,255,214,.55)';
  ctx.beginPath();
  ctx.ellipse(-0.1 + lx * 0.09, ly * 0.13, 0.15, 0.055, 0, 0, Math.PI * 2);
  ctx.fill();

  for (const s of [1, -1]) {
    ctx.save();
    ctx.translate(0.12, 0.25 * s);
    ctx.rotate(-0.42 * s);
    ctx.fillStyle = '#152609';
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.128, 0.104, 0, 0, Math.PI * 2);
    ctx.fill();
    if (look.dizzy) {
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(-0.045, -0.045);
      ctx.lineTo(0.045, 0.045);
      ctx.moveTo(0.045, -0.045);
      ctx.lineTo(-0.045, 0.045);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffc61a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.1, 0.079 * (1 - look.blink), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1b0d06';
      ctx.beginPath();
      ctx.ellipse(0.014, 0, 0.026, 0.07 * (1 - look.blink), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath();
      ctx.arc(0.04, -0.028, 0.016, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // 鼻孔
    ctx.fillStyle = 'rgba(16,36,8,.75)';
    ctx.beginPath();
    ctx.arc(0.385 - look.gape * 0.03, (0.055 + look.gape * 0.1) * s, 0.017, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 粉筆畫的路線：電腦知道、你不知道的那條路 */
export function drawChalk(ctx: Ctx, pose: Pose, path: readonly number[], alpha: number, color = '255,252,240') {
  if (alpha <= 0.01 || !path.length) return;
  const points = path.map((c) => [xOf(c) + 0.5, yOf(c) + 0.5]);
  const head = pointAt(pose, pose.d);
  const from = { x: head.x + head.tx * 0.55, y: head.y + head.ty * 0.55 };
  // 筆尖已經超過的點要跳過：往回折的 arcTo 會射到盤面外面去
  while (points.length > 1 && (points[0][0] - from.x) * head.tx + (points[0][1] - from.y) * head.ty < 0.1 && Math.hypot(points[0][0] - from.x, points[0][1] - from.y) < 0.9) points.shift();
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [w, a, dx] of [[0.13, 0.34, 0.015], [0.075, 0.95, 0]] as const) {
    ctx.strokeStyle = w > 0.1 ? `rgba(46,26,16,${alpha * a})` : `rgba(${color},${alpha * a})`;
    ctx.lineWidth = w;
    ctx.setLineDash([0.1, 0.19]);
    ctx.beginPath();
    ctx.moveTo(from.x + dx, from.y + dx);
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i];
      const next = points[i + 1];
      if (!next) ctx.lineTo(x + dx, y + dx);
      else ctx.arcTo(x + dx, y + dx, next[0] + dx, next[1] + dx, 0.42);
    }
    ctx.stroke();
  }
  ctx.restore();
}
