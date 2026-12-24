/**
 * 每一朵站在哪裡。純函式：給「誰、還剩幾秒、畫面多大」，回傳位置；動畫由 _stage.ts 追著它跑。
 *
 * 三件事永遠成立（layout.test.ts 守著）：
 * 1. 剩多久就落在那條線上。擠的時候不是把菇推離刻度，而是讓那一層土變厚，線跟著走。
 * 2. 越早冒的越高，跨欄也一樣，所以最上面那朵就是下一朵。
 * 3. 名字和時間不互疊。放不下就換小一號，再放不下，深的留在畫面下面並說還有幾朵。
 */
import { LAYERS, noise } from './ground';
import { halfOf, heightOf } from './mushrooms';
import { HOT } from './time';

const TAU = 4 * 60;
/** 土不到這麼厚，5 分鐘那條線上的整句會被睡在下面的那朵撞到，只寫「5 分」 */
const THICK = 132;
/** 鍵盤上面剩不到這麼高，就不分給土了，整塊給天空的字 */
const SLIVER = 176;
/** 0 是地面，1 是最深（deepest 秒）。越靠近地面拉得越開，最後幾分鐘才看得出在動 */
export const depthOf = (left: number, deepest: number): number =>
  left <= 0 ? 0 : Math.log(1 + left / TAU) / Math.log(1 + deepest / TAU);

/** 最深要畫到幾秒：至少 40 分鐘，最遠那朵下面留一點土 */
export const deepestFor = (lefts: number[]): number => Math.max(40 * 60, ...lefts.map((s) => s * 1.25));

/** 一小時以上是小菇蕾，越靠近地面越大 */
export const opennessOf = (left: number): number =>
  left <= 0 ? 1 : Math.max(0, 1 - Math.log(1 + left / TAU) / Math.log(1 + 3600 / TAU)) * 0.8;

/** 前後差不到這麼多秒的，一起在地面上推，不要等前一朵讓位 */
export const CHAIN = 6;

export interface Guest {
  id: number;
  kind: number;
  /** 還有幾秒，負的是冒出來多久了 */
  left: number;
}

export interface Room {
  width: number;
  height: number;
  /** 底下被鍵盤、按鈕、提示蓋住幾 px */
  covered: number;
  wide: boolean;
  /** 天空正在喊「冒出來了」的那幾朵 */
  stars: number[];
  /** 天空的字占到哪裡 */
  words: { right: number; bottom: number };
  /** 右上角那排按鈕占到哪裡 */
  tools: { left: number; bottom: number };
  /** 想在 5 分鐘那條線上寫整句規則 */
  rule: boolean;
  /** 上次分到第幾欄。沒必要就不換欄 */
  columns: Map<number, number>;
}

export interface Spot {
  /** soil 埋著、rise 正在頂地面、stand 站在地上、below 太深了，在看得到的範圍下面 */
  zone: 'soil' | 'rise' | 'stand' | 'below';
  x: number;
  /** 身體的中心，也是「幾分幾秒」的中心；站著的是腳底 */
  y: number;
  size: number;
  tall: number;
  /** 中心到身體邊緣 */
  half: number;
  /** 衝出來那一下可以多大，不會撞到天空的字 */
  hero: number;
  /** 字在旁邊、在腳下、或天空已經寫了就不用 */
  label: 'side' | 'under' | 'none';
  /** 字從哪裡開始、最多多寬 */
  text: number;
  room: number;
  column?: number;
}

export interface Type {
  name: number;
  num: number;
  lead: number;
}

export interface Plan {
  ground: number;
  /** 天空的字下面要空多高，給站著的菇 */
  row: number;
  /** LAYERS 每條線的 y */
  lines: number[];
  /** 看得到的土到這裡為止 */
  limit: number;
  type: Type;
  /** 有幾朵太深看不到 */
  below: number;
  /** 5 分鐘那條線夠空，寫得下整句 */
  rule: boolean;
  /** 右下角有沒有空位寫「下面還有幾朵」 */
  note: boolean;
  spots: Map<number, Spot>;
}

interface Density extends Type {
  size: number;
  /** 同一欄上下兩朵至少差多少，手指才點得準 */
  touch: number;
}

/** 從最舒服的開始試，放不下再換下一個 */
function densities({ width, height, wide }: Room): Density[] {
  const at = (size: number, name: number, num: number, lead: number, touch: number): Density => ({ size, name, num, lead, touch });
  if (wide) {
    const s = Math.min(Math.max(height * 0.125, 76), 118);
    return [at(s, 17, 34, 42, 58), at(s * 0.8, 16, 29, 36, 52), at(s * 0.64, 15, 25, 31, 46), at(s * 0.52, 14, 21, 26, 40)];
  }
  if (height < 440) return [at(48, 14, 24, 28, 48), at(42, 13, 21, 25, 44), at(36, 13, 19, 23, 40)];
  const small = [at(42, 14, 23, 27, 44), at(36, 13, 20, 23, 39)];
  if (width < 350) return [at(48, 14, 23, 26, 48), ...small];
  const normal = [at(60, 15, 27, 31, 50), at(50, 15, 26, 30, 48), ...small];
  return width > 600 ? [at(78, 17, 32, 40, 58), ...normal] : normal;
}

interface Row extends Guest {
  open: number;
  size: number;
  tall: number;
  half: number;
  x: number;
  column: number;
  base: number;
  least: number;
  y: number;
}

/** 倒數幾個字寬（em）：時間不能像名字那樣截掉 */
const wideOf = (left: number): number => (left >= 36_000 ? 4.2 : left >= 3600 ? 3.6 : left >= 600 ? 2.7 : 2.1);

/** 名字和時間從身體右邊的哪裡開始 */
const textOf = (r: Row): number => r.x + r.half + (r.size > 70 ? 10 : 7);

export function layout(guests: Guest[], room: Room): Plan {
  const { width, height, covered, wide, stars, words, tools } = room;
  const steps = densities(room);
  const big = steps[0].size;
  const low = !wide && height < 440;
  const cramped = !wide && covered > 200;
  const gutter = wide ? 116 : width < 350 ? 46 : 54;
  const under = wide ? 60 : 52;

  const buried = guests.filter((g) => g.left > 0).sort((a, b) => a.left - b.left || a.id - b.id);
  const standing = guests.filter((g) => g.left <= 0).sort((a, b) => b.left - a.left || a.id - b.id);

  // 誰在頂地面：天空正在倒數的那朵，和緊跟著它的。天空還在喊別朵的時候，最後幾秒也得上來
  const next = buried[0];
  const rising: Guest[] = [];
  if (next && (next.left < CHAIN || (next.left < HOT && !stars.length))) {
    rising.push(next);
    for (const g of buried.slice(1)) {
      if (g.left - rising.at(-1)!.left >= CHAIN || rising.length >= (wide ? 4 : 3)) break;
      rising.push(g);
    }
  }
  const soil = buried.slice(rising.length);

  // ── 地面 ──
  const waiting = standing.filter((g) => !stars.includes(g.id));
  const stander = wide ? big * 0.95 : low ? 42 : cramped ? 48 : Math.min(big, 58);
  const row = waiting.length || rising.length > 2 ? stander + 12 : 0;
  const usual =
    (wide ? Math.min(Math.max(height * 0.42, 280), 470) : low ? height * 0.47 : Math.min(Math.max(height * 0.3, 200), 236) - (cramped ? 18 : 0)) +
    (row && !cramped ? (wide ? row * 0.5 : low ? 16 : 34) : 0);
  // 開著鍵盤，剩下的高度天空和土分著用，小手機也看得到菇在土裡爬。
  // 有人站在地上就不一樣了：土只留一行名字，其他都讓給它站
  const visible = height - covered;
  const soilMin = row || stars.length ? under + 4 : visible * 0.42;
  const ground = cramped && visible >= SLIVER ? Math.max(116, Math.min(usual, visible - soilMin)) : usual;
  const limit = height - covered - 4;
  const spots = new Map<number, Spot>();

  // 從右邊排過來：最晚冒的在最右邊，早就冒了的往左讓
  const surface = [
    ...[...rising].reverse().map((g) => {
      const open = opennessOf(g.left);
      const size = big * (0.62 + 0.38 * open) * (g === next ? 1.32 : 1.1);
      const tall = (heightOf(g.kind, open) * size) / 100;
      const half = (halfOf(g.kind, open) * size) / 100;
      const label: Spot['label'] = g === next && !stars.length ? 'none' : 'under';
      const deep = (tall / 2 + 8) * Math.min(g.left / HOT, 1);
      return { g, zone: 'rise' as const, size, tall, half, label, wide: Math.max(half * 2 + 10, label === 'none' ? 0 : wide ? 96 : 74), y: ground + deep, bottom: ground + deep + tall / 2 + (label === 'none' ? 6 : 46) };
    }),
    ...standing.map((g) => {
      const star = stars.includes(g.id);
      const size = star ? (stars.length > 1 || cramped ? big * 1.3 : big * (wide ? 1.75 : 1.8)) : stander;
      const half = (halfOf(g.kind, 1) * size) / 100;
      return { g, zone: 'stand' as const, size, tall: (heightOf(g.kind, 1) * size) / 100, half, label: 'under' as const, wide: Math.max(half * 2 + 8, wide ? 108 : 76), y: ground + 5, bottom: ground + under };
    }),
  ];
  const total = surface.reduce((sum, s) => sum + s.wide, 0);
  // 天空矮到字的下面站不了人，就站到字的右邊
  const from = cramped && ground - stander - 5 < words.bottom ? Math.max(gutter - 8, words.right + 6) : gutter - 8;
  let edge = surface.length ? Math.min(width * 0.76 + surface[0].wide / 2, width - 6) : 0;
  if (edge - total < from) edge = width - 6;
  const squeeze = Math.min(1, (edge - from) / Math.max(total, 1));
  const walls: { from: number; to: number; bottom: number }[] = [];
  for (const s of surface) {
    const w = s.wide * squeeze;
    const x = edge - w / 2;
    edge -= w;
    const k = Math.max(squeeze, 0.5);
    // 衝出來的時候，盡量大：到旁邊的字、頭上的字或右上角的按鈕為止，旁邊有人就不要壓到
    const alone = Math.min(ground * 0.82, wide ? 300 : 152);
    const full = surface.length > 1 ? Math.min(alone, s.size * k * 1.25) : alone;
    const upTo = (y: number) => ((ground - y - 8) * 100) / heightOf(s.g.kind, 1);
    const reach = (px: number) => (px * 100) / halfOf(s.g.kind, 1);
    const clear = (size: number) => {
      const most = x + (halfOf(s.g.kind, 1) * size) / 100 > tools.left ? Math.min(size, upTo(tools.bottom)) : size;
      return Math.min(most, Math.max(reach(x - words.right - 4), upTo(words.bottom), stander * k));
    };
    const now = s.zone === 'stand' ? clear(s.size * k) / s.size : k;
    spots.set(s.g.id, { zone: s.zone, x, y: s.y, size: s.size * now, tall: s.tall * now, half: s.half * now, hero: clear(full), label: s.label, text: x, room: w - 4 });
    walls.push({ from: x - w / 2, to: x + w / 2, bottom: s.bottom });
  }

  // ── 土裡 ──
  const count = Math.max(2, Math.floor((width - gutter) / 240));
  const columnWidth = (width - gutter) / count;
  const base = (left: number, deepest: number, floor: number) => ground + depthOf(left, deepest) * (floor - ground);

  const attempt = (shown: Guest[], d: Density, spread: boolean, end: number) => {
    const deepest = deepestFor(shown.map((g) => g.left));
    const floor = Math.max(ground + 60, end - d.size * 0.5 - 4);
    const nameUp = d.name * 1.3 + d.num / 2;
    const taken: number[][] = Array.from({ length: count }, () => []);
    const kept = (g: Guest) => {
      const c = spread ? undefined : room.columns.get(g.id);
      return c !== undefined && c < count ? c : undefined;
    };
    for (const g of shown) if (kept(g) !== undefined) taken[kept(g)!].push(base(g.left, deepest, floor));

    const rows: Row[] = shown.map((g, i) => {
      const open = opennessOf(g.left);
      const size = d.size * (0.62 + 0.38 * open) * (g === next ? 1.32 : 1);
      const tall = (heightOf(g.kind, open) * size) / 100;
      const half = (halfOf(g.kind, open) * size) / 100;
      const y = base(g.left, deepest, floor);
      let column = spread ? i % count : kept(g);
      if (column === undefined) {
        // 新來的挑最空的那一欄，不要去擠別人
        const space = taken.map((ys) => Math.min(9999, ...ys.map((other) => Math.abs(other - y))));
        column = space.indexOf(Math.max(...space));
        taken[column].push(y);
      }
      const x = gutter + column * columnWidth + d.size * 0.56 + (noise(g.id * 5.1) - 0.5) * Math.min(16, columnWidth * 0.06);
      // 頭和名字都要在土裡，而且在站著的那幾朵的名字下面
      let least = ground + Math.max(tall / 2 + 7, nameUp + 9);
      for (const wall of walls) {
        if (wall.to > x - half && wall.from < gutter + (column + 1) * columnWidth - 8) least = Math.max(least, wall.bottom + Math.max(tall / 2, nameUp));
      }
      return { ...g, open, size, tall, half, x, column, base: y, least, y };
    });

    const gap = (upper: Row, lower: Row) =>
      Math.max(
        d.touch,
        upper.tall / 2 + lower.tall / 2 + 3,
        // 上面那朵比較胖，下面那朵的名字會碰到它的身體
        (textOf(lower) < upper.x + upper.half ? Math.max(upper.tall, d.num) : d.num) / 2 + (upper.id === next?.id ? 3 : 1) + nameUp,
      );
    const step = (i: number) => (rows[i].left - rows[i - 1].left < 0.5 ? 0 : i === 1 ? 8 : 4);
    const above = (i: number) => rows.slice(0, i).filter((r) => r.column === rows[i].column).pop();
    const beneath = (i: number) => rows.slice(i + 1).find((r) => r.column === rows[i].column);
    const top = Math.max(-Infinity, ...rising.map((g) => spots.get(g.id)!.y + 4));
    const down = (from: (r: Row) => number) =>
      rows.forEach((r, i) => {
        const over = above(i);
        r.y = Math.max(from(r), r.least, i ? rows[i - 1].y + step(i) : top, over ? over.y + gap(over, r) : -Infinity);
      });

    down((r) => r.base);
    // 超出畫面就從最底下往上擠回來，再確認上面沒有被擠出地面
    for (let i = rows.length - 1; i >= 0; i--) {
      const lower = beneath(i);
      rows[i].y = Math.min(
        rows[i].y,
        end - Math.max(rows[i].tall / 2, d.num / 2) - 2,
        i < rows.length - 1 ? rows[i + 1].y - step(i + 1) : Infinity,
        lower ? lower.y - gap(rows[i], lower) : Infinity,
      );
    }
    down((r) => r.y);
    // 右邊那欄的菇太胖，會壓到這朵的倒數
    const squashed = (r: Row) => rows.some((o) => o.x > r.x + 40 && Math.abs(o.y - r.y) < (o.tall + d.num) / 2 && textOf(r) + wideOf(r.left) * d.num > o.x - o.half);
    const fits = rows.every((r) => r.y <= end - Math.max(r.tall / 2, d.num / 2) - 1 && !squashed(r));
    return { rows, fits, floor, deepest, d };
  };

  let best = attempt([], steps[0], false, limit);
  search: for (let n = soil.length; n > 0; n--) {
    const all = n === soil.length;
    for (const d of all ? steps : steps.slice(-2, -1)) {
      for (const spread of [false, true]) {
        const got = attempt(soil.slice(0, n), d, spread, all ? limit : limit - 20);
        if (!got.fits) continue;
        best = got;
        break search;
      }
    }
  }
  const { rows, floor, deepest, d } = best;

  // ── 刻度跟著菇走 ──
  const knots: [number, number][] = [[0, ground]];
  const pin = (left: number, y: number) => {
    const u = depthOf(left, deepest);
    if (u > knots.at(-1)![0] + 1e-6 && y > knots.at(-1)![1]) knots.push([u, y]);
  };
  for (const g of rising) pin(g.left, spots.get(g.id)!.y);
  for (const r of rows) pin(r.left, r.y);
  pin(deepest, Math.max(floor, knots.at(-1)![1] + 6));
  const scale = (left: number): number => {
    const u = depthOf(left, deepest);
    const i = Math.max(1, knots.findIndex(([at]) => at >= u));
    const [[u0, y0], [u1, y1]] = u > knots.at(-1)![0] ? [knots.at(-2)!, knots.at(-1)!] : [knots[i - 1], knots[i]];
    return y0 + ((u - u0) / (u1 - u0)) * (y1 - y0);
  };

  for (const r of rows) {
    const text = textOf(r);
    // 右邊那一欄剛好有人在同樣高的地方，字就到它前面為止
    const wall = Math.min(
      width - 6,
      ...rows.filter((o) => o.x > r.x + 40 && o.y + o.tall / 2 > r.y - d.name * 1.3 - d.num / 2 && o.y - o.tall / 2 < r.y + d.num / 2).map((o) => o.x - o.half - 5),
    );
    spots.set(r.id, { zone: 'soil', x: r.x, y: r.y, size: r.size, tall: r.tall, half: r.half, hero: 0, label: 'side', text, room: wall - text, column: r.column });
  }
  soil.slice(rows.length).forEach((g, i) => {
    const size = d.size * (0.62 + 0.38 * opennessOf(g.left));
    const tall = (heightOf(g.kind, opennessOf(g.left)) * size) / 100;
    const column = room.columns.get(g.id) ?? (rows.length + i) % count;
    const x = gutter + column * columnWidth + d.size * 0.56;
    spots.set(g.id, { zone: 'below', x, y: Math.max(scale(g.left), limit + tall / 2 + 14), size, tall, half: tall / 2, hero: 0, label: 'none', text: x, room: 80, column });
  });

  return { ground, row, lines: LAYERS.map(({ at }) => scale(at)), limit, type: { name: d.name, num: d.num, lead: d.lead }, below: soil.length - rows.length, rule: room.rule && !low && limit - ground >= THICK, note: limit - 24 > Math.max(ground + 8, ...walls.filter((wall) => wall.to > width - 110).map((wall) => wall.bottom)), spots };
}
