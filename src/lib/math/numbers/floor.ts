/**
 * 兩個數的長相：一塊 a × b 的地板。
 *   往裡切：每次切最大的正方形，切到沒有剩，最後那種磚的邊長就是最大公因數。
 *   往外排：同一塊地板往右排、往上疊，右上角第一次踩到對角線，邊長就是最小公倍數。
 * 這個檔只有幾何與畫法，沒有 DOM；數字再大都畫得出來，因為只看比例。
 */
import { PAPER, PENS, grain, write } from '../paper/pen';
import { Plot } from '../paper/plot';
import { euclid, gcd } from './arith';

/** 色鉛筆，一種邊長一枝。最後一種永遠是紅的 */
export const PENCILS = ['#2b6cb8', '#1c9a78', '#7a4fa8', '#1f3a6e', '#6f8f1f', '#a8552a', '#b0478f'];
export const RED = PENS.red.color;
/** 一種邊長切太多塊的時候，動畫最多分成幾拍 */
const BEATS = 12;

export interface Strip {
  x: number;
  y: number;
  /** 正方形邊長 */
  s: number;
  /** 切了幾塊 */
  q: number;
  /** 往右切還是往上切 */
  along: 'x' | 'y';
  color: string;
  label: string;
  /** 從第幾拍開始、佔幾拍 */
  from: number;
  beats: number;
}

export interface Floor {
  w: number;
  h: number;
  strips: Strip[];
  /** 最後那種磚的邊長（圖上的單位） */
  tile: number;
  /** 橫的、直的各要幾塊紅磚。數字很大時只是近似，要精確請用 BigInt 算 */
  across: number;
  up: number;
  beats: number;
  /** 一個圖上的單位是不是剛好等於 1 */
  exact: boolean;
}

/** 超過這個數，圖上的單位就改成「長邊等於 1000」 */
const EXACT = 1e6;

export function floorOf(a: bigint, b: bigint): Floor {
  const big = a > b ? a : b;
  const exact = big <= EXACT;
  // 先在 BigInt 裡放大再除，幾百位的數也不會變成 Infinity
  const len = exact ? Number : (v: bigint) => Number((v * 10n ** 15n) / big) / 1e12;
  const steps = euclid(a, b);
  let [x, y, w, h] = [0n, 0n, a, b];
  let from = 0;
  /** 看得見的那幾種切完就算切完，後面小到看不見的不用等 */
  let seen = 0;
  const strips = steps.map(({ small, times }, i): Strip => {
    const along = w >= h ? 'x' : 'y';
    const q = Number(times);
    const strip: Strip = {
      x: len(x), y: len(y), s: len(small), q, along,
      color: i === steps.length - 1 ? RED : PENCILS[i % PENCILS.length],
      label: String(small), from, beats: Math.min(q, BEATS),
    };
    from += strip.beats;
    if (strip.s * 2000 > len(big)) seen = from;
    if (along === 'x') [x, w] = [x + small * times, w - small * times];
    else [y, h] = [y + small * times, h - small * times];
    return strip;
  });
  const g = gcd(a, b);
  return { w: len(a), h: len(b), strips, tile: len(g), across: Number(a / g), up: Number(b / g), beats: seen, exact };
}

/** 鏡頭要框多大。一邊有幾十位、一邊只有幾位的時候，短邊在圖上是 0，框成 0 就什麼都算不出來 */
export const frameOf = ({ w, h }: Pick<Floor, 'w' | 'h'>): { w: number; h: number } => ({ w: Math.max(w, h / 400), h: Math.max(h, w / 400) });

/**
 * 這種磚的音高。弦越短聲音越高：紅磚的音剛好是每一種磚共同的泛音；太高就降八度，才聽得見。
 * 幾十位的數切到後面，邊長小到變成 0，不能一直除下去。
 */
export function pitchOf(side: number, f: Pick<Floor, 'w' | 'h'>): number {
  const hz = (118 * Math.max(f.w, f.h)) / side;
  if (!Number.isFinite(hz)) return TOP;
  return hz > TOP ? hz / 2 ** Math.ceil(Math.log2(hz / TOP)) : hz;
}
const TOP = 1250;

export interface FloorState {
  /** 切到第幾拍（可以是小數）；不給就是切完 */
  cut?: number;
  /** 紅磚鋪回去：0 還沒，1 鋪滿 */
  wave?: number;
  /** 磚要不要能和輾轉相除的那一行互相點亮（part 叫 s0、s1……） */
  link?: boolean;
  /** 磚上不寫邊長 */
  bare?: boolean;
}

type Ctx = CanvasRenderingContext2D;

/** 色鉛筆塗的一塊磚。slant 換方向，隔壁兩塊才分得開，像拼花地板。k 是塗到哪 */
function brick(g: Ctx, x: number, y: number, w: number, h: number, color: string, slant: 1 | -1, k = 1): void {
  if (w < 0.6 || h < 0.6) return;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const rest = g.globalAlpha;
  g.fillStyle = color;
  const size = Math.min(w, h);
  if (size < 24) {
    // 小到看不出筆觸：平塗，濃淡和有筆觸的差不多
    g.globalAlpha = rest * 0.55;
    g.fillRect(x, y, w, h * k);
    return g.restore();
  }
  g.globalAlpha = rest * 0.2 * Math.min(k * 3, 1);
  g.fillRect(x, y, w, h);
  g.strokeStyle = grain(g, color);
  // 大塊的用比較粗的筆，不然會密到看起來像雜訊
  const gap = Math.min(Math.max(size / 26, 6), 11);
  const lean = 0.8;
  const run = h * lean;
  // 兩輪：先粗粗塗滿，再補幾筆重的
  for (const [pass, alpha, width] of [[0, 0.62, gap * 0.74], [1, 0.4, gap * 0.4]] as const) {
    g.globalAlpha = rest * alpha;
    g.lineWidth = width;
    g.beginPath();
    for (let d = gap * (0.4 + pass * 0.35), i = 0; d < (w + run) * k; d += gap * (pass ? 1.7 : 1), i++) {
      const wob = Math.sin(i * 12.9898 + x * 0.1 + pass) * gap * 0.2;
      const tilt = Math.sin(i * 7.233 + y * 0.1) * gap * 0.25;
      const at = slant > 0 ? x + d + wob : x + w - d - wob;
      g.moveTo(at, y - 2);
      g.lineTo(at - slant * run + tilt, y + h + 2);
    }
    g.stroke();
  }
  g.restore();
}

export function drawFloor(p: Plot, f: Floor, { cut = Infinity, wave = 0, link = false, bare = false }: FloorState = {}): void {
  const { g } = p;
  const k = p.ux;
  // 公式裡的 g 就是最後那種磚
  const lit = !link || !p.lit ? null : p.lit === 'g' ? f.strips.length - 1 : /^s\d+$/.test(p.lit) ? Number(p.lit.slice(1)) : null;
  /** 字最後才寫，紅線才不會從數字上面劃過去 */
  const labels: (() => void)[] = [];
  f.strips.forEach((strip, i) => {
    const done = Math.min(Math.max((cut - strip.from) / strip.beats, 0), 1) * strip.q;
    if (!done) return;
    const side = strip.s * k;
    if (side < 0.5) return;
    const dim = lit !== null && lit !== i ? 0.3 : 1;
    g.save();
    g.globalAlpha *= dim;
    if (link) {
      const [w, h] = strip.along === 'x' ? [strip.s * strip.q, strip.s] : [strip.s, strip.s * strip.q];
      p.hits.push({ part: `s${i}`, area: true, points: [p.px([strip.x, strip.y]), p.px([strip.x + w, strip.y]), p.px([strip.x + w, strip.y + h]), p.px([strip.x, strip.y + h])] });
    }
    // 塊數很多就整條一起塗，只畫分隔線
    const many = side < 5 || strip.q > 400;
    const n = many ? 1 : Math.ceil(done);
    for (let j = 0; j < n; j++) {
      const part = many ? 1 : Math.min(done - j, 1);
      const [bx, by] = strip.along === 'x' ? [strip.x + strip.s * j, strip.y] : [strip.x, strip.y + strip.s * j];
      const long = many ? done : 1;
      const [bw, bh] = strip.along === 'x' ? [strip.s * long, strip.s] : [strip.s, strip.s * long];
      const [sx, sy] = p.px([bx, by + bh]);
      brick(g, sx, sy, bw * k, bh * k, strip.color, (i + j) % 2 ? 1 : -1, part);
      if (part < 0.35) continue;
      const seed = i * 131 + j * 17 + 5;
      p.poly([[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], { color: strip.color, width: Math.min(2.6, Math.max(side / 26, 1)), seed });
      const size = Math.min(side * 0.34, 60);
      // 小於這個就看不清楚了，不如不寫
      if (!bare && !many && size > 12.5 && strip.label.length * size * 0.56 < side * 0.92)
        labels.push(() => write(g, strip.label, sx + side / 2, sy + side / 2, { size, align: 'center', color: strip.color, alpha: dim * Math.min((part - 0.35) * 2, 1) }));
    }
    g.restore();
  });
  if (wave > 0) drawWave(p, f, wave);
  labels.forEach((put) => put());
}

/** 紅磚從右上角那一塊往外一圈一圈鋪，鋪過的地方留下紅線 */
function drawWave(p: Plot, f: Floor, wave: number): void {
  const { g } = p;
  const side = f.tile * p.ux;
  if (side < 5) return;
  const [m, n] = [Math.round(f.across), Math.round(f.up)];
  const far = m + n;
  const front = wave * (far + 5);
  g.save();
  for (let i = 0; i < m; i++)
    for (let j = 0; j < n; j++) {
      const age = front - (m - 1 - i) - (n - 1 - j);
      if (age <= 0) continue;
      const [x, y] = p.px([i * f.tile, (j + 1) * f.tile]);
      const flash = Math.max(1 - age / 5, 0);
      if (flash) {
        g.globalAlpha = flash * 0.85;
        g.fillStyle = RED;
        g.fillRect(x + 1, y + 1, side - 2, side - 2);
      }
    }
  // 格子越密線越淡，不然會糊成一片紅
  g.globalAlpha = Math.min(Math.max(side / 26, 0.3), 0.8) * Math.min(wave * 3, 1);
  g.strokeStyle = RED;
  g.lineWidth = side < 12 ? 0.7 : 1.3;
  g.beginPath();
  const [x0, y0] = p.px([0, f.h]);
  // 線只畫到波走到的地方
  for (let i = 0; i <= m; i++) {
    const d = Math.min(Math.max(front - (m - i), 0), n);
    if (!d) continue;
    g.moveTo(x0 + i * side, y0);
    g.lineTo(x0 + i * side, y0 + d * side);
  }
  for (let j = 0; j <= n; j++) {
    const d = Math.min(Math.max(front - j, 0), m);
    if (!d) continue;
    g.moveTo(x0 + m * side, y0 + j * side);
    g.lineTo(x0 + (m - d) * side, y0 + j * side);
  }
  g.stroke();
  g.restore();
}

/**
 * 角旁邊那句「拉這個角」寫在角的哪一邊（-1 左、1 右）。平常寫左邊，地板窄、左邊寫不下就換右邊，兩邊都不夠就少寫幾個字。
 * x 是角的位置，from～to 是可以寫字的範圍，gap 是留給箭頭的，都是 px；wide 量一段字多寬。
 */
export function hintSpot(x: number, from: number, to: number, gap: number, wide: (text: string) => number): { text: string; side: -1 | 1 } {
  for (const text of ['拉這個角，換一塊地板', '拉這個角']) {
    if (x - gap - wide(text) >= from) return { text, side: -1 };
    if (x + gap + wide(text) <= to) return { text, side: 1 };
  }
  return { text: '拉我', side: x - from > to - x ? -1 : 1 };
}

/* ------------------------------------------------ 往外排 */

/**
 * 一塊地板往右排、往上疊：現在比較短的那一邊就加一塊，直到兩邊一樣長。
 * 一定停在最小公倍數，因為「橫的長度」和「直的長度」各自走過自己的每一個倍數，第一次相等就是它。
 * 回傳每一步是 [橫的幾塊, 直的幾塊]；超過 most 步（畫了也看不清楚）就回 null。
 */
export function stackOf(a: bigint, b: bigint, most = 260): [number, number][] | null {
  const g = gcd(a, b);
  const [across, up] = [b / g, a / g];
  if (across + up > BigInt(most)) return null;
  const [m, n] = [Number(across), Number(up)];
  // 約掉公因數之後 a/g = n、b/g = m，比大小用小的數就好
  const out: [number, number][] = [[1, 1]];
  let [i, j] = [1, 1];
  while (i !== m || j !== n) {
    if (i * n < j * m) i++;
    else j++;
    out.push([i, j]);
  }
  return out;
}

export interface StackState {
  steps: readonly [number, number][];
  /** 走到第幾步，可以是小數 */
  at: number;
  /** 正方形完成之後，紅框畫出來多少 0～1 */
  square: number;
  /** 花磚的圖，用 createTiles() 做一個，重複使用 */
  tiles: Tiles;
  /** 要數橫的有幾塊：最底下那一排換成淺色、不寫邊長，留位置給 1、2、3 */
  count?: boolean;
}

/** 走到第 at 步的時候，排出來的長方形有多大（圖上的單位） */
export function stackSize(f: Floor, steps: readonly [number, number][], at: number): { w: number; h: number } {
  const i = Math.min(Math.max(Math.floor(at), 0), steps.length - 1);
  const [m, n] = steps[i];
  const [m2, n2] = steps[Math.min(i + 1, steps.length - 1)];
  const k = at - i;
  return { w: (m + (m2 - m) * k) * f.w, h: (n + (n2 - n) * k) * f.h };
}

export interface Tiles {
  /** 把 m × n 塊地板鋪在 (x, y) 為左上角、每塊 w × h px 的地方 */
  lay(g: Ctx, f: Floor, x: number, y: number, w: number, h: number, m: number, n: number, bare?: boolean): void;
}

/** 整塊地板先畫在小畫布上，再一排、一片地蓋出去：幾千塊也只要畫幾十次 */
export function createTiles(make: () => HTMLCanvasElement = () => document.createElement('canvas'), dpr = 2): Tiles {
  const one = make();
  const row = make();
  return {
    lay(g, f, x, y, w, h, m, n, bare = false) {
      if (w < 0.3 || h < 0.3) return;
      const [pw, ph] = [Math.max(Math.round(w * dpr), 1), Math.max(Math.round(h * dpr), 1)];
      const p1 = one.getContext('2d')!;
      // 改大小會把上一格清掉
      one.width = pw;
      one.height = ph;
      p1.scale(pw / w, ph / h);
      const plot = new Plot(p1);
      plot.ux = w / f.w;
      plot.uy = h / f.h;
      plot.oy = h;
      [plot.w, plot.h] = [w, h];
      drawFloor(plot, f, { bare });
      p1.globalAlpha = Math.min(Math.max(w / 40, 0.18), 0.75);
      p1.strokeStyle = PENS.ink.color;
      p1.lineWidth = Math.min(Math.max(w / 60, 0.7), 2);
      p1.strokeRect(0, 0, w, h);
      if (m === 1 && n === 1) return void g.drawImage(one, x, y, w, h);
      row.width = pw * m;
      row.height = ph;
      const p2 = row.getContext('2d')!;
      for (let i = 0; i < m; i++) p2.drawImage(one, i * pw, 0);
      for (let j = 0; j < n; j++) g.drawImage(row, x, y + j * h, w * m, h);
    },
  };
}

export function drawStack(p: Plot, f: Floor, { steps, at, square, tiles, count = false }: StackState): void {
  const { g } = p;
  const i = Math.min(Math.floor(at), steps.length - 1);
  const [m, n] = steps[i];
  const { w, h } = stackSize(f, steps, at);
  const [cw, ch] = [f.w * p.ux, f.h * p.uy];
  const total = f.w * steps[steps.length - 1][0];

  // 新的一排從邊邊長出來
  const [x, y] = p.px([0, h]);
  g.save();
  g.beginPath();
  g.rect(x, y, w * p.ux, h * p.uy);
  g.clip();
  const [mm, nn] = [w > m * f.w ? m + 1 : m, h > n * f.h ? n + 1 : n];
  const [, bottom] = p.px([0, 0]);
  if (nn > 1 || !count) tiles.lay(g, f, x, bottom - nn * ch, cw, ch, mm, count ? nn - 1 : nn);
  if (count) {
    g.globalAlpha = 0.14;
    tiles.lay(g, f, x, bottom - ch, cw, ch, mm, 1, true);
    g.globalAlpha = 1;
  }
  g.restore();

  // 對角線，和右上角走過的路
  p.line([0, 0], [total * 1.5, total * 1.5], { pen: 'pencil', width: 1.8, dash: [9, 7], seed: 61 });
  const corners = steps.slice(0, i + 1).map(([a, b]) => [a * f.w, b * f.h] as const);
  corners.push([w, h]);
  if (corners.length > 1) {
    const px = corners.map((c) => p.px(c));
    for (const [color, width] of [[PAPER, 6], [RED, 2.4]] as const) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineJoin = 'round';
      g.beginPath();
      px.forEach((q, k) => (k ? g.lineTo(...q) : g.moveTo(...q)));
      g.stroke();
    }
  }
  if (square > 0) {
    // 紅筆從右上角兩邊同時往回畫，在原點碰頭
    const L = total;
    const d = Math.min(square, 1) * 2;
    const half = (one: Pt2, two: Pt2) => {
      p.line([L, L], [L + (one[0] - L) * Math.min(d, 1), L + (one[1] - L) * Math.min(d, 1)], { pen: 'red', width: 4.5, seed: 71 });
      if (d > 1) p.line(one, [one[0] + (two[0] - one[0]) * (d - 1), one[1] + (two[1] - one[1]) * (d - 1)], { pen: 'red', width: 4.5, seed: 72 });
    };
    half([0, L], [0, 0]);
    half([L, 0], [0, 0]);
  }
}
type Pt2 = readonly [number, number];
