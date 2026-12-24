/**
 * 第 6 課梯度的地形與走法，不碰畫面。
 *
 * 地形是一張躺著睡的臉：幾塊鐘形疊起來。高度與兩個偏導都是照公式算的，不是數值差分。
 */
import type { Pt } from '../../paper/pen';

/** h · e^(−qᵏ)，q = u² + v²，u = (x − cx)/sx，v = (y − cy − bend·u²)/sy。k 越大頂越平、邊越陡；bend 讓它彎起來 */
interface Lump {
  x: number;
  y: number;
  sx: number;
  sy: number;
  h: number;
  k?: number;
  bend?: number;
}

const pair = (o: Lump): Lump[] => [o, { ...o, x: -o.x }];

const FACE: readonly Lump[] = [
  { x: 0, y: -0.15, sx: 3.85, sy: 4.95, h: 1.35, k: 6 }, // 頭
  { x: 0, y: -0.2, sx: 4.4, sy: 5.0, h: 1.0 }, // 整張臉微微鼓起來
  ...pair({ x: 4.02, y: 0.45, sx: 0.4, sy: 0.8, h: 1.2, k: 2 }), // 耳朵
  ...pair({ x: 4.08, y: 0.45, sx: 0.19, sy: 0.42, h: -0.7 }),
  { x: 0, y: 3.0, sx: 2.6, sy: 1.15, h: 0.55 }, // 額頭
  ...pair({ x: 1.85, y: 2.1, sx: 0.85, sy: 0.27, h: 0.6, bend: -0.2 }), // 眉毛
  ...pair({ x: 1.55, y: 0.95, sx: 1.02, sy: 0.5, h: -1.25, bend: 0.3 }), // 閉著的眼睛
  { x: 0, y: 0.45, sx: 0.46, sy: 0.75, h: 0.5 }, // 鼻樑
  { x: 0, y: -0.4, sx: 0.74, sy: 0.66, h: 1.4 }, // 鼻頭
  ...pair({ x: 0.74, y: -0.66, sx: 0.32, sy: 0.33, h: 0.5 }), // 鼻翼
  ...pair({ x: 0.31, y: -1.06, sx: 0.24, sy: 0.19, h: -1 }), // 鼻孔
  ...pair({ x: 2.35, y: -0.75, sx: 1.0, sy: 0.85, h: 0.7 }), // 臉頰
  { x: 0, y: -1.75, sx: 1.0, sy: 0.24, h: 0.1, bend: -0.2 }, // 上唇
  { x: 0, y: -2.5, sx: 0.86, sy: 0.66, h: -3.2, k: 1.5 }, // 打呼的嘴
  { x: 0, y: -3.32, sx: 0.85, sy: 0.24, h: 0.45, bend: 0.2 }, // 下唇
  { x: 0, y: -4.0, sx: 0.9, sy: 0.4, h: 0.4 }, // 下巴
];

/** 枕頭被頭壓凹：往外慢慢變高、變平。滾出去的人會停在頭旁邊那一圈 */
const SAG = { x: 4.5, y: 5.2, h: 1.5 };

/** 高度與梯度 [f, ∂f/∂x, ∂f/∂y] */
export function land(x: number, y: number): [number, number, number] {
  let [f, fx, fy] = [0, 0, 0];
  for (const { x: cx, y: cy, sx, sy, h, k = 1, bend = 0 } of FACE) {
    const u = (x - cx) / sx;
    const v = (y - cy - bend * u * u) / sy;
    const q = u * u + v * v;
    const qk = k === 1 ? q : q ** k;
    if (qk > 40) continue;
    const e = h * Math.exp(-qk);
    const d = k === 1 ? -e : q === 0 ? 0 : (-k * qk * e) / q;
    f += e;
    fx += (d * 2 * u * (1 - (2 * bend * v) / sy)) / sx;
    fy += (d * 2 * v) / sy;
  }
  const out = (x / SAG.x) ** 2 + (y / SAG.y) ** 2 - 1;
  if (out > 0) {
    const e = Math.exp(-out * out);
    f += SAG.h * (1 - e);
    fx += (4 * SAG.h * out * e * x) / SAG.x ** 2;
    fy += (4 * SAG.h * out * e * y) / SAG.y ** 2;
  }
  return [f, fx, fy];
}

export const height = ([x, y]: Pt): number => land(x, y)[0];
export const grad = ([x, y]: Pt): Pt => {
  const [, fx, fy] = land(x, y);
  return [fx, fy];
};

export const steep = (at: Pt): number => Math.hypot(...grad(at));

/** 往角度 t 踩一步，每走 1 會高多少：方向導數 ∇f · u */
export const slopeAlong = (at: Pt, t: number): number => {
  const [fx, fy] = grad(at);
  return fx * Math.cos(t) + fy * Math.sin(t);
};

/** 二階導數 [fxx, fxy, fyy]，拿一階的公式做中央差分 */
export function bend([x, y]: Pt): [number, number, number] {
  const e = 1e-4;
  const [a, b, c, d] = [grad([x + e, y]), grad([x - e, y]), grad([x, y + e]), grad([x, y - e])];
  return [(a[0] - b[0]) / (2 * e), (c[0] - d[0]) / (2 * e), (c[1] - d[1]) / (2 * e)];
}

export type Kind = 'pit' | 'peak' | 'saddle';
/** 梯度是 0 的地方有三種：看兩個主要方向各往哪邊彎 */
export function kindOf(at: Pt): Kind {
  const [a, b, d] = bend(at);
  if (a * d - b * b < 0) return 'saddle';
  return a + d > 0 ? 'pit' : 'peak';
}

/** 臉上所有平的地方（梯度剛好是 0）。大概的位置用牛頓法修到準 */
export interface Flat {
  at: Pt;
  name: string;
  kind: Kind;
}
const near = (at: Pt): Pt => {
  let [x, y] = at;
  for (let i = 0; i < 30; i++) {
    const [fx, fy] = grad([x, y]);
    const [a, b, d] = bend([x, y]);
    const det = a * d - b * b;
    x -= (d * fx - b * fy) / det;
    y -= (a * fy - b * fx) / det;
  }
  return [x, y];
};
const both = (name: string, x: number, y: number): [string, number, number][] => [[name, x, y], [name, -x, y]];
export const FLATS: readonly Flat[] = (
  [
    ['嘴巴', 0, -2.57], ...both('眼窩', 1.61, 0.96), ...both('鼻孔', 0.32, -1.09), ...both('耳朵', 4.11, 0.47),
    ['鼻尖', 0, -0.33], ['額頭', 0, 2.79], ...both('臉頰', 2.21, -0.73), ...both('眉毛', 1.71, 2.1), ['下巴', 0, -3.93],
    ['山根', 0, 1.65], ...both('鼻子旁邊', 1.35, -0.64), ...both('眼尾', 2.94, 1.45),
    ['鼻中隔', 0, -1.15], ['人中', 0, -1.29], ['下唇', 0, -3.47], ['下巴窩', 0, -3.65], ...both('鼻孔邊', 0.4, -1.39), ...both('眉頭', 0.96, 2.29),
    ...both('嘴角', 1.07, -3.12), ...both('耳朵前面', 3.52, 0.16), ...both('耳殼', 3.77, 0.35), ...both('耳窩邊', 4.26, 0.52),
  ] as [string, number, number][]
).map(([name, x, y]) => {
  const at = near([x, y]);
  return { name, at, kind: kindOf(at) };
});

/** 離 at 最近的平地，超過 far 就不算 */
export const flatNear = (at: Pt, far: number): Flat | undefined => {
  const d = (f: Flat) => Math.hypot(f.at[0] - at[0], f.at[1] - at[1]);
  const best = FLATS.reduce((a, b) => (d(b) < d(a) ? b : a));
  return d(best) < far ? best : undefined;
};

export const NOSE = FLATS.find((f) => f.name === '鼻尖')!.at;
export const MOUTH = FLATS.find((f) => f.name === '嘴巴')!.at;
/** 霧裡從這裡出發：額頭上，一路往下坡會走進眼窩 */
export const START: Pt = [-0.42, 2.5];
/** 每次起霧換一個地方出發，都在斜坡上，一路往下坡各自走到不一樣的地方 */
export const STARTS: readonly Pt[] = [START, [1.2, -0.8], [-2.2, -1.2], [1, 2]];

/** 規則走的一步：往下坡走，越陡走越遠 */
export const descend = ([x, y]: Pt, eta: number): Pt => {
  const [fx, fy] = grad([x, y]);
  return [x - eta * fx, y - eta * fy];
};

/** 平到這個程度就當作停下來了 */
export const REST = 0.05;

/** 枕頭只到這裡。再外面整片都是平的，步子太大飛出去會停在半空中 */
export const onBed = ([x, y]: Pt): Pt => {
  const k = Math.sqrt(2.8 / Math.max((x / SAG.x) ** 2 + (y / SAG.y) ** 2, 2.8));
  return [x * k, y * k];
};

/** 照規則一直走，直到停下來或走滿 most 步。keep 把跨出去的人拉回紙上 */
export function walk(from: Pt, eta: number, most = 60, keep: (at: Pt) => Pt = onBed): Pt[] {
  const path: Pt[] = [from];
  while (path.length <= most && steep(path[path.length - 1]) > REST) path.push(keep(descend(path[path.length - 1], eta)));
  return path;
}

/** 步子能調的範圍 */
export const ETA = { min: 0.01, max: 0.5 };
/** 自己走最多走幾步 */
export const MOST = 240;

/**
 * 從 from 出發走不進嘴巴，步子該往哪邊調：1 大一點、-1 小一點、0 怎麼調都沒用。
 * 每一種步子都真的走一次，紅筆才不會叫人往反方向改。
 */
export function advise(from: Pt, eta: number, keep = onBed): -1 | 0 | 1 {
  // 從現在這個步子往兩邊找，一次差一成，先碰到的就是最近的
  const works = (e: number) => e >= ETA.min && e <= ETA.max && placeOf(walk(from, e, MOST, keep).at(-1)!) === '嘴巴';
  for (let k = 1.1; k <= ETA.max / ETA.min; k *= 1.1) {
    if (works(eta * k)) return 1;
    if (works(eta / k)) return -1;
  }
  return 0;
}

export type Place = '嘴巴' | '眼窩' | '鼻孔' | '耳朵' | '枕頭' | '';
/** 停在哪個谷底。還沒停、或停在別的平地上，就是空字串 */
export function placeOf(at: Pt): Place {
  if (steep(at) > REST * 2) return '';
  for (const f of FLATS) if (f.kind === 'pit' && Math.hypot(f.at[0] - at[0], f.at[1] - at[1]) < 0.3) return f.name as Place;
  return (at[0] / 3.9) ** 2 + ((at[1] + 0.15) / 4.95) ** 2 > 1 ? '枕頭' : '';
}

/** 站在哪裡，接在「掉在」「你在」後面 */
export const inPlace = (place: Place): string => (place === '枕頭' ? '枕頭上' : place ? `${place}裡` : '一個小坑裡');

/** 霧散之後筆記的第一句 */
export const fell = (place: Place): string =>
  place === '嘴巴' ? '算你運氣好，掉進嘴巴，全臉最低的就是這裡。從別的地方出發可不一定。' : `你只是掉在${inPlace(place)}而已。`;

/** 沒走到谷底的人怎麼了：站在平的地方、在谷底兩邊跳、還沒走到 */
export function stuck(path: readonly Pt[]): 'flat' | 'bounce' | 'slow' {
  if (steep(path[path.length - 1]) <= REST) return 'flat';
  // 最後幾步還在上上下下，就是步子太大；一直往下只是還沒走完
  const tail = path.slice(-12).map(height);
  return tail.some((h, i) => i > 0 && h > tail[i - 1] + 1e-4) ? 'bounce' : 'slow';
}

/** 第三題沒做到的時候，紅筆怎麼說 */
export function verdict(path: readonly Pt[], eta: number, keep = onBed): string {
  const [from, end] = [path[0], path[path.length - 1]];
  if (Math.hypot(from[0] - NOSE[0], from[1] - NOSE[1]) < 0.05) return '站在鼻尖正上方，他以為到底了。往下偏一點';
  const place = placeOf(end);
  const what =
    place === '眼窩' ? '往上走掉了'
    : place === '枕頭' ? '滾到枕頭上了'
    : place ? `掉進${place}了`
    : { flat: `停在${flatNear(end, 0.25)?.name ?? '這裡'}，腳下是平的`, bounce: flatNear(end, 0.5)?.name === '鼻孔' ? '在鼻孔裡跳來跳去，出不來' : '跳來跳去，停不下來', slow: '還沒走到' }[stuck(path)];
  const way = advise(from, eta, keep);
  return `${what}。${way > 0 ? '步子再大一點' : way < 0 ? '步子太大，跳過頭了' : '放在鼻尖正下面一點點'}`;
}

/** 平走一步：照腳下的平方向直直踩出去，地會彎，會差一點點，落地前拉回一樣高的地方 */
export function levelStep(from: Pt, to: Pt): Pt {
  const h = height(from);
  let at = to;
  for (let i = 0; i < 6; i++) {
    const [fx, fy] = grad(at);
    const l = fx * fx + fy * fy;
    if (l < 1e-4) return to;
    const k = (height(at) - h) / l;
    at = [at[0] - k * fx, at[1] - k * fy];
  }
  return Math.hypot(at[0] - to[0], at[1] - to[1]) < 0.3 ? at : to;
}

/** 往平的方向 t 伸腳最遠伸多遠：等高線轉得急的地方，伸太遠就不在同一條線上了 */
export function levelReach(from: Pt, t: number, most: number): number {
  for (let d = most; d > 0.2; d *= 0.9) {
    const to: Pt = [from[0] + d * Math.cos(t), from[1] + d * Math.sin(t)];
    const at = levelStep(from, to);
    if (at !== to && Math.hypot(at[0] - to[0], at[1] - to[1]) < 0.14) return d;
  }
  return Math.min(most, 0.2);
}

/** 離谷底只剩一小段路就會自己滑下去。回傳滑下去的路，還太遠就是 null。枕頭是一整圈溝，要踩到溝邊才算 */
export function slide(from: Pt, near = 0.9): Pt[] | null {
  const path: Pt[] = [from];
  let long = 0;
  for (let i = 0; i < 400; i++) {
    const at = path[path.length - 1];
    const pit = FLATS.find((f) => f.kind === 'pit' && Math.hypot(f.at[0] - at[0], f.at[1] - at[1]) < 0.06);
    if (pit) return [...path, pit.at];
    const [fx, fy] = grad(at);
    const l = Math.hypot(fx, fy);
    // 每次固定走 0.03，方向永遠是最陡的下坡
    if (l <= REST && placeOf(at) === '枕頭') return long < near * 0.4 ? path : null;
    if (l < 1e-3 || (long += 0.03) > near) return null;
    path.push([at[0] - (fx / l) * 0.03, at[1] - (fy / l) * 0.03]);
  }
  return null;
}

/** 頭和枕頭中間最低的那一圈。滾出去的人都停在這上面，所以整圈都要看得到 */
export const GUTTER: readonly Pt[] = Array.from({ length: 120 }, (_, i) => {
  const t = (i / 120) * 2 * Math.PI;
  const at = (k: number): Pt => [(4.4 + 0.04 * k) * Math.cos(t), (4.4 + 0.04 * k) * Math.sin(t)];
  let low = 0;
  for (let k = 1; k < 45; k++) if (height(at(k)) < height(at(low))) low = k;
  return at(low);
});

/** 高度是 h 的那條等高線，切成一小段一小段（世界座標） */
const CELL = 0.09;
const [GX, GY] = [-5.4, -5.9];
const [NX, NY] = [121, 132];
let heights: Float32Array | undefined;
export function contour(h: number): [Pt, Pt][] {
  heights ??= Float32Array.from({ length: NX * NY }, (_, i) => land(GX + (i % NX) * CELL, GY + Math.floor(i / NX) * CELL)[0]);
  const out: [Pt, Pt][] = [];
  for (let j = 0; j < NY - 1; j++)
    for (let i = 0; i < NX - 1; i++) {
      const v = [heights[j * NX + i], heights[j * NX + i + 1], heights[(j + 1) * NX + i + 1], heights[(j + 1) * NX + i]];
      const cut: Pt[] = [];
      for (let k = 0; k < 4; k++) {
        const [a, b] = [v[k], v[(k + 1) % 4]];
        if (a < h === b < h) continue;
        const t = (h - a) / (b - a);
        const [dx, dy] = [[t, 0], [1, t], [1 - t, 1], [0, 1 - t]][k];
        cut.push([GX + (i + dx) * CELL, GY + (j + dy) * CELL]);
      }
      if (cut.length >= 2) out.push([cut[0], cut[1]]);
      if (cut.length === 4) out.push([cut[2], cut[3]]);
    }
  return out;
}
