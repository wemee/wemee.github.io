/**
 * 下一波的紙條要貼在哪裡：先貼桌布外面那圈木頭，貼不下才上桌布。
 * 避開已經擺好的東西、螞蟻的路、頁面上的按鈕和別張紙條。純計算，沒有畫圖。
 */
import type { Layout } from '../config';
import type { AntKind, Item, ItemKind, Point } from '../types';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 紙條上的一格：一隻螞蟻加一個數字。x, y 是格子中心，從紙條中心量起 */
export interface TagCell {
  kind: AntKind;
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** x, y 是中心；column 是直的一條（貼在左右兩邊的木頭上） */
export interface Tag {
  gate: number;
  cells: TagCell[];
  x: number;
  y: number;
  w: number;
  h: number;
  column: boolean;
}

export interface TagInput {
  layout: Layout;
  /** 哪個門、來什麼、幾隻 */
  groups: { gate: number; counts: [AntKind, number][] }[];
  items: Pick<Item, 'x' | 'y' | 'kind' | 'level'>[];
  trails: Point[][];
  /** 螢幕上看得到、可以貼的範圍 */
  room: Box;
  /** 桌布的上緣和左右邊離桌子座標 0 多遠 */
  hem: { x: number; top: number };
  /** 被頁面上的按鈕佔走的地方 */
  taken: Box[];
  /** 紙條上的 1 px 等於桌子上多少，見 tagUnit */
  css: number;
}

/** 一格多大（css px）。兵蟻畫得比別人大一號，皮厚的一眼就看得出來 */
const CELL: Record<AntKind, { w: number; h: number }> = {
  worker: { w: 45, h: 27 }, fire: { w: 45, h: 27 }, soldier: { w: 59, h: 49 }, roach: { w: 59, h: 49 },
};
const CELL_GAP = 9;

/** 東西畫出來的樣子比佔的桌面高，紙條要避開的是看得到的部分 */
const LOOKS: Record<ItemKind, { side: number; up: number; down: number }> = {
  soy: { side: 26, up: 20, down: 18 }, zapper: { side: 27, up: 42, down: 34 }, salt: { side: 17, up: 44, down: 12 },
  chili: { side: 26, up: 26, down: 16 }, sugar: { side: 26, up: 26, down: 18 }, fan: { side: 20, up: 44, down: 15 },
};
export function itemBox({ x, y, kind, level }: TagInput['items'][number]): Box {
  const { side, up, down } = LOOKS[kind];
  const k = 1 + level * 0.15;
  return { x: x - side * k, y: y - up * k, width: side * 2 * k, height: (up + down) * k };
}

export function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
export const tagBox = (t: Tag): Box => ({ x: t.x - t.w / 2, y: t.y - t.h / 2, width: t.w, height: t.h });

/** 紙條在每種螢幕都差不多大；很小的手機縮一點，不然整張桌子都是紙條 */
export const tagUnit = (scale: number) => Math.min(1 / scale, 1.6);

const PAD = 8;
/** 離路線多遠 */
const GAP = 13;
const STEP = 12;

/** 一格一格排好，直的往下疊、橫的往右接 */
function arrange(counts: [AntKind, number][], column: boolean, css: number) {
  const sizes = counts.map(([kind, n]) => ({ kind, n, w: CELL[kind].w * css, h: CELL[kind].h * css }));
  const sum = (key: 'w' | 'h') => sizes.reduce((total, c) => total + c[key], 0);
  const max = (key: 'w' | 'h') => Math.max(...sizes.map((c) => c[key]));
  const gap = CELL_GAP * css;
  const w = column ? max('w') : sum('w') + gap * (sizes.length - 1);
  const h = column ? sum('h') : max('h');
  let at = column ? -h / 2 : -w / 2;
  const cells = sizes.map((c): TagCell => {
    const cell = column ? { ...c, x: 0, y: at + c.h / 2 } : { ...c, x: at + c.w / 2, y: 0 };
    at += column ? c.h : c.w + gap;
    return cell;
  });
  return { cells, w: w + PAD, h: h + PAD };
}

export function placeTags({ layout, groups, items, trails, room, hem, taken, css }: TagInput): Tag[] {
  const { gates, props, w: tableW } = layout;
  const { cup, remote } = props;
  const solid = [
    ...items.map(itemBox), ...taken,
    { x: cup.x - cup.r * 1.1, y: cup.y - cup.r * 1.5, width: cup.r * 2.2, height: cup.r * 2.5 },
    ...remote.map((r) => ({ x: r.x - r.r, y: r.y - r.r, width: r.r * 2, height: r.r * 2 })),
  ];
  const out: Tag[] = [];
  for (const { gate, counts } of groups) {
    const { x, y, n } = gates[gate];
    let best: Tag | null = null;
    let bestCost = Infinity;
    const offer = (t: Tag, cost: number) => {
      const b = tagBox(t);
      const area = b.width * b.height;
      if (overlap(b, room) < area * 0.999) return;
      // 只壓到一角也先罰一大筆，寧可貼遠一點
      const hit = (other: Box, rate: number) => {
        const part = overlap(b, other) / area;
        return part > 0 ? 100 + part * rate : 0;
      };
      for (const s of solid) cost += hit(s, 2000);
      for (const o of out) cost += hit(tagBox(o), 4000);
      const near = { x: b.x - 3, y: b.y - 3, width: b.width + 6, height: b.height + 6 };
      for (const trail of trails) {
        for (const p of trail) if (p.x > near.x && p.x < near.x + near.width && p.y > near.y && p.y < near.y + near.height) cost += 8;
      }
      if (cost < bestCost) [best, bestCost] = [t, cost];
    };
    for (const column of [true, false]) {
      const { cells, w, h } = arrange(counts, column, css);
      for (let k = 0; k < 26; k++) {
        for (const dir of [-1, 1]) {
          // 往桌布裡面挪是最後手段
          for (let deep = 0; deep < 5; deep++) {
            const cost = k * 3 + deep * 40 + (column === !!n.x ? 0 : 25);
            const at = { gate, cells, w, h, column };
            if (n.x) {
              const edge = n.x < 0 ? Math.max(hem.x - w / 2 - 2, room.x + w / 2) : Math.min(tableW - hem.x + w / 2 + 2, room.x + room.width - w / 2);
              offer({ ...at, x: edge - n.x * deep * w * 0.6, y: y + dir * (GAP + h / 2 + k * STEP) }, cost);
            } else {
              const edge = Math.max(hem.top - h / 2 - 2, room.y + h / 2);
              offer({ ...at, x: x + dir * (GAP + w / 2 + k * STEP), y: edge + deep * h * 0.6 }, cost);
            }
          }
        }
      }
    }
    if (best) out.push(best);
  }
  return out;
}
