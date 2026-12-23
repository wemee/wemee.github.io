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
  const mix = (p: number, q: number) => p + (q - p) * bend;
  return { x: mix(straight.x, turn.x), y: mix(straight.y, turn.y), tx: mix(straight.tx, turn.tx), ty: mix(straight.ty, turn.ty) };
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
const BODY_R = 0.355;
const taperOf = (length: number) => Math.min(5, length * 0.55);

/** lumps：吞下去的水果現在離頭幾格。plain：不要脖子和尾巴的粗細變化，做貼圖用 */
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
  const taper = taperOf(length);
  for (let k = 0; k < n; k++) {
    const s = Math.min(k / PER_CELL, length);
    const p = pointAt(pose, pose.d - s);
    const inv = 1 / (Math.hypot(p.tx, p.ty) || 1);
    let r = BODY_R;
    if (!plain) {
      r = 0.27 + (BODY_R - 0.27) * smooth(s / NECK);
      r *= 0.13 + 0.87 * Math.pow(Math.min(1, (length - s) / taper), 0.72);
    }
    for (const lump of lumps) r += 0.13 * Math.exp(-(((s - lump) / 0.52) ** 2)) * Math.min(1, (length - s) / 2);
    spine.x[k] = p.x;
    spine.y[k] = p.y;
    spine.nx[k] = p.ty * inv;
    spine.ny[k] = -p.tx * inv;
    spine.r[k] = r;
    spine.s[k] = s;
  }
  return spine;
}

/** 身體的一條帶子：從 from 到 to 個取樣點，粗細是半徑的 k 倍，往左右偏 shift 倍半徑 */
function band(ctx: Ctx, sp: Spine, k: number, from = 0, to = sp.n - 1, dx = 0, dy = 0) {
  ctx.beginPath();
  for (let i = from; i <= to; i++) ctx.lineTo(sp.x[i] + sp.nx[i] * sp.r[i] * k + dx, sp.y[i] + sp.ny[i] * sp.r[i] * k + dy);
  for (let i = to; i >= from; i--) ctx.lineTo(sp.x[i] - sp.nx[i] * sp.r[i] * k + dx, sp.y[i] - sp.ny[i] * sp.r[i] * k + dy);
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
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const head = pointAt(pose, pose.d);
  const angle = Math.atan2(head.ty, head.tx);

  // 影子：先一層淡的大的，再一層深的
  for (const [grow, alpha, dx, dy] of [[1.18, 0.13, -0.09, 0.16], [1.02, 0.3, -0.05, 0.09]] as const) {
    ctx.fillStyle = `rgba(28,14,10,${alpha})`;
    band(ctx, sp, grow, 0, sp.n - 1, dx, dy);
    ctx.fill();
    ctx.save();
    ctx.translate(head.x + dx, head.y + dy);
    ctx.rotate(angle);
    ctx.scale(grow, grow);
    headShape(ctx, look.gape);
    ctx.fill();
    ctx.restore();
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
  drawHead(ctx, head, angle, look);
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
  shine(ctx, sp, from, to, -0.52, 0.2, 'rgba(14,50,10,.3)');
  scales(ctx, sp, from, to);

  // 兩側的淡黃線，到紅尾巴就收掉
  const sideEnd = Math.min(to, sp.n - 1 - Math.round(PER_CELL * 1.6));
  ctx.strokeStyle = '#eef0a8';
  ctx.lineWidth = 0.04;
  if (sideEnd > from) {
    for (const k of [0.78, -0.78]) {
      rail(ctx, sp, k, from, sideEnd);
      ctx.stroke();
    }
  }
  shine(ctx, sp, from, to, 0.38, 0.2, 'rgba(206,246,110,.34)');
  glints(ctx, sp, from, to);
}

/** 尾巴從綠慢慢轉成磚紅 */
function tint(ctx: Ctx, sp: Spine, from: number, to: number) {
  const reach = Math.min(5, sp.length * 0.5);
  // 貼圖用的假身體沒有尾巴
  if (sp.r[sp.n - 1] > BODY_R * 0.9) return;
  const first = Math.max(from, Math.floor((sp.length - reach) * PER_CELL));
  for (const [k, color] of [[0.9, '168,52,28'], [0.66, '222,92,48']] as const) {
    for (let i = first; i < to; i += 2) {
      const t = smooth((sp.s[i] - (sp.length - reach)) / (reach * 0.6));
      ctx.fillStyle = `rgba(${color},${t.toFixed(3)})`;
      band(ctx, sp, k, i, Math.min(i + 2, to));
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

function shine(ctx: Ctx, sp: Spine, from: number, to: number, k: number, width: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  const last = Math.min(to, sp.n - 1 - PER_CELL);
  for (let i = from; i <= last; i++) ctx.lineTo(sp.x[i] + sp.nx[i] * lit(sp, i, k), sp.y[i] + sp.ny[i] * lit(sp, i, k));
  ctx.stroke();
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

/** 三角形的頭，朝 +x；後面沒有封口，描邊時脖子才不會多一條線。gape 是嘴巴往兩邊張開 */
function headShape(ctx: Ctx, gape: number) {
  const g = gape * 0.15;
  ctx.beginPath();
  ctx.moveTo(-0.52, 0.262);
  ctx.bezierCurveTo(-0.36, 0.29, -0.26, 0.45, 0, 0.42);
  ctx.bezierCurveTo(0.2, 0.37 + g, 0.38, 0.27 + g, 0.47, 0.13 + g);
  if (gape > 0.02) {
    ctx.quadraticCurveTo(0.5, 0.04 + g, 0.4, 0.03 + g * 0.9);
    ctx.quadraticCurveTo(0.14, 0.03, 0.06, 0);
    ctx.quadraticCurveTo(0.14, -0.03, 0.4, -0.03 - g * 0.9);
    ctx.quadraticCurveTo(0.5, -0.04 - g, 0.47, -0.13 - g);
  } else {
    ctx.quadraticCurveTo(0.525, 0, 0.47, -0.13);
  }
  ctx.bezierCurveTo(0.38, -0.27 - g, 0.2, -0.37 - g, 0, -0.42);
  ctx.bezierCurveTo(-0.26, -0.45, -0.36, -0.29, -0.52, -0.262);
}

function drawHead(ctx: Ctx, p: Point, angle: number, look: Look) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);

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

  headShape(ctx, look.gape);
  ctx.fillStyle = '#56a626';
  ctx.fill();
  ctx.save();
  ctx.clip();
  // 頭頂比較亮，往脖子接回背的顏色
  ctx.fillStyle = '#7cc737';
  ctx.beginPath();
  ctx.ellipse(-0.14, 0, 0.46, 0.225, 0, 0, Math.PI * 2);
  ctx.fill();
  headShape(ctx, look.gape);
  ctx.strokeStyle = '#eef0a8';
  ctx.lineWidth = 0.19;
  ctx.stroke();
  ctx.restore();
  headShape(ctx, look.gape);
  ctx.strokeStyle = '#1b3a10';
  ctx.lineWidth = 0.05;
  ctx.stroke();

  // 頭頂的鱗片紋
  ctx.strokeStyle = 'rgba(20,56,12,.42)';
  ctx.lineWidth = 0.026;
  ctx.beginPath();
  for (const s of [1, -1]) {
    ctx.moveTo(-0.32, 0.05 * s);
    ctx.quadraticCurveTo(-0.12, 0.16 * s, 0.08, 0.1 * s);
    ctx.moveTo(-0.2, 0.2 * s);
    ctx.quadraticCurveTo(-0.06, 0.25 * s, 0.04, 0.2 * s);
  }
  ctx.stroke();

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
