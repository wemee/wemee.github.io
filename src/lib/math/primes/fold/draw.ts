/**
 * 對摺的畫法。路是一條長紙帶：上面一層從左往右走，到摺痕繞一圈，底下那層往回走。
 * 摺痕在 sum / 2，所以每一直行上下相加都是 sum；拉底下那層，摺痕就跟著跑。
 */
import { clamp, lerp } from '@/lib/kit';
import { NIGHT, box, dot, lamp, person, poly, text, type G, type Scene } from '../night';
import { END, isPrime } from '../numbers';

export interface Frame {
  /** 0 這個數的 x。上面那層永遠釘在這裡 */
  x0: number;
  /** 摺痕最遠停在這裡，再過去就要把鏡頭拉遠 */
  right: number;
  /** 上面那層的路面 */
  top: number;
  /** 兩層加起來的厚度 */
  band: number;
  /** 星星最高可以到哪 */
  sky: number;
}

/** 面板的字和按鈕由下往上排，路就貼在它們上面 */
export function frameOf({ w, h, u }: Scene): Frame {
  const phone = w <= 640;
  const band = Math.round(Math.max(48, 60 * u));
  return {
    x0: phone ? 30 : 88, right: w - (phone ? 46 : 128), band,
    top: Math.round(h - (phone ? 196 : 176) - band - 168 * lampSize(99, u)),
    // 平板寬度的大數字排在標題下面（Fold.astro），星星要再讓下來一點
    sky: phone ? 214 : w <= 1180 ? Math.round(138 + clamp(h * 0.11, 60, 104)) : Math.min(186, Math.round(h * 0.24)),
  };
}

/** 一步越窄，燈越小：像是退遠了看 */
export const lampSize = (step: number, u: number): number =>
  u * lerp(0.13, 0.62, clamp(Math.log(step / 0.4) / Math.log(22 / 0.4), 0, 1) ** 1.25);

/** 0 組的那條線，在燈的上面 */
export const zeroLine = (f: Frame, step: number, u: number): number => f.top - 190 * lampSize(step, u) - 8;

export interface Look {
  frame: Frame;
  /** 一步幾 px */
  step: number;
  /** 上下相加是多少。拉到一半會是小數 */
  sum: number;
  /** 底下那層最後一個數。還沒摺好才看得到尾巴 */
  tail: number;
  /** 上下都亮的那幾行，放上面的數和亮到幾成 */
  lit: { p: number; glow: number }[];
  /** 沒湊成對的燈多亮 */
  rest: number;
  /** 拉太快時整排燈一直換，調暗才不會閃 */
  calm: number;
  /** 小人站在上面的哪個數；底下是他的倒影 */
  man?: { k: number; stride?: number; face: 1 | -1 };
  /** 拉過的偶數。回 0 表示還沒拉過 */
  star(n: number): number;
  /** 一組有多高，px */
  unit: number;
  /** 正在飛上去的那顆：第幾個偶數、飛到幾成 */
  fresh?: { n: number; t: number };
  /** 尾巴的把手往左探出來幾 px；摺好之後是 0 */
  tug?: number;
  /** 天上那條線要不要標出來，0～1 */
  mark: number;
  /** 最右邊那一段最少有幾組，標在彗星底下 */
  floor?: { from: number; to: number; ways: number };
}

const TAU = Math.PI * 2;

function hills(g: G, w: number, mid: number, u: number) {
  for (const way of [1, -1]) {
    g.beginPath();
    g.moveTo(0, mid);
    for (let x = 0; x <= w + 12; x += 12) g.lineTo(x, mid - way * (54 + Math.sin(x / 170) * 24 + Math.sin(x / 67) * 8) * u);
    g.lineTo(w, mid);
    g.globalAlpha = way === 1 ? 1 : 0.55;
    g.fillStyle = NIGHT.hill;
    g.fill();
  }
  g.globalAlpha = 1;
}

function spark(g: G, x: number, y: number, r: number, fill: string) {
  const points: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2, d = i % 2 ? r * 0.34 : r;
    points.push([x + Math.cos(a) * d, y + Math.sin(a) * d]);
  }
  poly(g, points, fill);
}

function stars(g: G, s: Scene, k: Look, zero: number) {
  const { step, unit, frame: { x0 } } = k;
  if (k.mark > 0) {
    g.globalAlpha = k.mark;
    g.strokeStyle = NIGHT.red;
    g.lineWidth = 1.5;
    g.setLineDash([5, 6]);
    g.beginPath(); g.moveTo(x0, zero); g.lineTo(s.w, zero); g.stroke();
    g.setLineDash([]);
    text(g, '0 組', x0 - (s.w > 640 ? 26 : 14), zero, s.w > 640 ? 15 : 12, '#ff8f80');
  }
  g.globalAlpha = 0.85;
  // 太密的時候每 2、4、8 個留一個。只跳 2 的倍數，分岔的樣子不會被抽掉
  let skip = 1;
  while (step * skip < 0.16) skip *= 2;
  const r = clamp(step * 0.35 + 0.6, 0.75, 2.6), last = Math.min(END / 2, Math.ceil((s.w - x0) / step));
  g.fillStyle = NIGHT.cream;
  for (let i = 2 + (skip > 2 ? skip - 2 : 0); i <= last; i += skip) {
    const n = i * 2, ways = n === k.fresh?.n ? 0 : k.star(n);
    if (!ways) continue;
    const x = x0 + i * step, y = zero - ways * unit;
    if (r > 1.4) dot(g, x, y, r, NIGHT.cream); else g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
  if (k.fresh) {
    const { n, t } = k.fresh, x = x0 + (n / 2) * step, y = zero - k.star(n) * unit;
    const from = k.frame.top;
    const e = 1 - (1 - t) ** 3;
    if (t < 1) {
      g.globalAlpha = 1 - t;
      g.strokeStyle = NIGHT.yellow;
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(x, lerp(from, y, Math.max(0, e - 0.3))); g.lineTo(x, lerp(from, y, e)); g.stroke();
      g.globalAlpha = 1;
    }
    spark(g, x, lerp(from, y, e), clamp(step * 0.5 + 6, 7, 10), NIGHT.yellow);
  }
  if (k.floor) {
    const { from, to, ways } = k.floor, a = x0 + (from / 2) * step, b = x0 + (to / 2) * step, y = zero - ways * unit, mid = (a + b) / 2;
    g.strokeStyle = NIGHT.yellow;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(a, y + 4); g.lineTo(b, y + 4);
    g.moveTo(mid, y + 6); g.lineTo(mid, zero - 3);
    g.stroke();
    poly(g, [[mid - 5, zero - 10], [mid + 5, zero - 10], [mid, zero - 2]], NIGHT.yellow);
    const label = `最少 ${ways} 組`, size = s.w > 640 ? 17 : 13;
    text(g, label, mid - 10 - label.length * size * 0.42, zero - size * 0.75, size, NIGHT.yellow);
  }
}

export function drawFold(g: G, s: Scene, k: Look): void {
  const { frame: { x0, top, band }, step, sum } = k;
  const crease = sum / 2, cx = x0 + crease * step, r = band / 2, mid = top + r;
  const size = lampSize(step, s.u), dense = step < 2.4;
  const bottom = top + band;
  const xOf = (n: number) => x0 + n * step;
  const under = (n: number) => x0 + (sum - n) * step;

  box(g, 0, 0, s.w, s.h, NIGHT.ink);
  hills(g, s.w, mid, s.u);
  stars(g, s, k, zeroLine(k.frame, step, s.u));

  /* 紙帶 */
  const end = Math.max(-20, under(k.tail) - step / 2);
  g.fillStyle = NIGHT.road;
  g.beginPath();
  g.moveTo(x0, top); g.lineTo(cx, top); g.arc(cx, mid, r, -Math.PI / 2, 0); g.lineTo(cx, mid); g.lineTo(x0, mid);
  g.fill();
  g.beginPath();
  g.moveTo(end, mid); g.lineTo(cx, mid); g.lineTo(cx + r, mid); g.arc(cx, mid, r, 0, Math.PI / 2); g.lineTo(end, bottom);
  g.fill();
  g.strokeStyle = NIGHT.wall2;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x0, mid); g.lineTo(x0, top); g.lineTo(cx, top); g.arc(cx, mid, r, -Math.PI / 2, Math.PI / 2); g.lineTo(end, bottom);
  g.stroke();
  box(g, Math.min(x0, end), mid - 1, cx - Math.min(x0, end) - 2, 2, NIGHT.wall);

  /* 燈 */
  const lit = new Map(k.lit.map((c) => [c.p, c.glow * k.calm]));
  const spread = clamp(step * 1.3, 5, 66 * size);
  const one = (n: number, glow: number) => {
    const d = n - crease;
    const look = { glow, size, spread };
    if (Math.abs(d) >= 0.5) return d < 0 ? lamp(g, xOf(n), top, look) : lamp(g, under(n), bottom, { ...look, way: -1 });
    // 正在過彎：繞著摺痕轉過去
    const a = (d + 0.5) * Math.PI;
    g.save();
    g.translate(cx + r * Math.sin(a), mid - r * Math.cos(a));
    g.rotate(a);
    if (a > Math.PI / 2) g.scale(-1, 1);
    lamp(g, 0, 0, look);
    g.restore();
  };
  const last = Math.min(k.tail, END + 200, Math.floor(sum + (x0 + 30) / step));
  if (dense) {
    // 燈小到只剩一條線：湊成對的往上下亮出去
    const tall = 168 * size;
    g.fillStyle = NIGHT.steel;
    g.globalAlpha = 0.5 * clamp(step + 0.12, 0, 1);
    for (let n = 2; n <= last; n++) if (isPrime(n)) {
      if (n <= crease) g.fillRect(xOf(n) - 0.5, top - tall * 0.5, 1, tall * 0.5);
      else g.fillRect(under(n) - 0.5, bottom, 1, tall * 0.5);
    }
    g.fillStyle = NIGHT.yellow;
    const w = clamp(step, 1, 2);
    // 幾千組擠在幾百 px 裡，一條一條疊上去會變成一塊黃磚
    const each = clamp((0.4 * crease * step) / Math.max(1, lit.size), 0.05, 0.9);
    for (const [p, glow] of lit) {
      g.globalAlpha = glow * each;
      g.fillRect(xOf(p) - w / 2, top - tall, w, tall);
      g.fillRect(xOf(p) - w / 2, bottom, w, tall);
      // 穿過路面的這段要讓得出數字
      g.globalAlpha *= 0.2;
      g.fillRect(xOf(p) - w / 2, top, w, band);
    }
    g.globalAlpha = 1;
  } else {
    g.globalAlpha = lerp(0.6, 1, k.rest);
    for (let n = 2; n <= last; n++) if (isPrime(n) && !lit.has(n) && !lit.has(sum - n)) one(n, k.rest);
    g.globalAlpha = 1;
    for (const [p, glow] of lit) {
      const w = clamp(step * 0.8, 6, 34);
      if (p < crease) {
        g.globalAlpha = 0.28 * glow;
        box(g, xOf(p) - w / 2, top, w, band, NIGHT.yellow);
        g.globalAlpha = 1;
        one(sum - p, lerp(k.rest, 1, glow));
      }
      one(p, lerp(k.rest, 1, glow));
    }
  }

  /* 小人和他的倒影 */
  const small = size * 1.25;
  if (k.man && small > 0.3 * s.u && k.man.k <= crease) {
    const x = xOf(k.man.k), look = { stride: k.man.stride, face: k.man.face, size: small };
    person(g, x, top, look);
    if (k.tail === Infinity) {
      g.save();
      g.translate(0, bottom);
      g.scale(1, -1);
      g.globalAlpha = 0.5;
      person(g, x, 0, look);
      g.restore();
    }
  }

  /* 數字：放得下就全寫，放不下先寫亮的那幾行，再補整十的 */
  const font = clamp(step * 0.62, 13, 17);
  const wide = (n: number) => String(Math.round(n)).length * font * 0.62 + 5;
  const taken: [number, number][] = [];
  const upper = top + r / 2 + 1, lower = bottom - r / 2;
  const column = (n: number, fill: string, both = true) => {
    const x = xOf(n), half = Math.max(wide(n), both ? wide(sum - n) : 0) / 2;
    if (n > crease - 0.5 && n !== crease) return;
    if (taken.some(([a, b]) => x + half > a && x - half < b)) return;
    taken.push([x - half, x + half]);
    if (n === crease) return text(g, n, x + r * 0.35, mid, font, fill);
    text(g, n, x, upper, font, fill);
    if (both) text(g, sum - n, x, lower, font, fill);
  };
  const whole = Math.abs(sum - Math.round(sum)) < 0.02 && k.tail === Infinity;
  const man = Math.round(k.man?.k ?? 0);
  g.globalAlpha = k.calm;
  if (whole && k.man && small > 0.3 * s.u) column(man, lit.has(man) ? NIGHT.yellow : NIGHT.cream);
  if (!dense) for (const { p } of k.lit) column(p, NIGHT.yellow);
  if (k.calm > 0.05) {
    const every = step >= 19 ? 1 : [2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find((n) => n * step > wide(sum) * 1.5) ?? 20000;
    for (let n = every; n <= crease; n += every) column(n, NIGHT.dim, whole);
    // 拉到一半上下沒對齊，底下那層的數字自己走自己的
    if (!whole) for (let m = Math.ceil(crease / every) * every; m <= last; m += every) if (m > crease + 0.5 && under(m) - wide(m) / 2 > end + 6) text(g, m, under(m), lower, font, NIGHT.dim);
  }
  g.globalAlpha = 1;

  /* 尾巴的把手 */
  if (k.tug !== undefined) {
    const y = bottom - r / 2;
    box(g, end - 4, mid, 8, r, NIGHT.yellow);
    g.strokeStyle = NIGHT.yellow;
    g.lineWidth = 3;
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const x = end - 22 - i * 16 - k.tug * 0.35;
      g.globalAlpha = 1 - i * 0.3;
      g.beginPath(); g.moveTo(x + 5, y - 7); g.lineTo(x - 2, y); g.lineTo(x + 5, y + 7); g.stroke();
    }
    g.globalAlpha = 1;
  }
}
