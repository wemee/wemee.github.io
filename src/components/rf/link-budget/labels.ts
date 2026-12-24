/**
 * 帳本世界裡的字和票根放哪裡。純計算，不碰 DOM。
 * 收費站的名字、「−6」票根、錢花光的弧形字、指著登山口的箭頭都搶同一塊地方，
 * 所以由這裡統一排：先放的先贏，每樣有幾個候補位置，都不行就少印一個，不要疊在一起。
 */
import { distanceText } from '@/lib/rf/lessons/link-budget';
import type { Spot } from '@/lib/rf/map/terrain';
import { touches, toX, toY, type Box, type View } from '@/lib/rf/map/view';

export interface Ring {
  km: number;
  /** 踩過之後過了幾秒；沒踩過是 null。票根用它彈出來 */
  paid: number | null;
  /** 從哪個方位踩過去的（弧度，正東 0、順時針） */
  angle: number;
  /** 票根上次放在哪；還放得下就不要換地方 */
  spot?: StubSpot;
}
/** 沿著圈走幾 px、往回退幾 px */
export type StubSpot = readonly [px: number, back: number];

export interface Seat {
  x: number;
  y: number;
  box: Box;
}

export interface Labels {
  /** 指著登山口的箭頭：箭頭在哪、字靠哪一邊、寫成幾行 */
  pointer: (Seat & { angle: number; lines: string[]; side: Side }) | null;
  /** 「錢花光」那行弧形字的中點在哪個方位 */
  edge: number | null;
  stubs: (Seat & { km: number; paid: number; spot: StubSpot })[];
  names: (Seat & { text: string; paid: boolean })[];
}

interface Input {
  view: View;
  from: Spot;
  to: Spot;
  /** 往登山口的方位 */
  toward: number;
  rings: Ring[];
  /** 錢花光的那一圈，公里，和要寫的字 */
  reach: number;
  edgeText: string;
  /** 箭頭旁邊的字，放不下一行就照這裡拆；null 是不用箭頭了 */
  pointer: string[] | null;
  /** 已經有東西的地方：面板、站著的人、蓋章的位置 */
  taken: Box[];
  /** 會走動的人。票根放下去那一刻要避開他，放好就不再跟著他跑 */
  people: Box[];
  width(text: string, size: number): number;
}

/** 半徑比這個小的圈擠在一起，不放站名和票根，px */
const NEAR = 58;
export const isSmall = (v: View): boolean => v.width < 600;
export const edgeSize = (r: number): number => (r < 130 ? 13 : 15);
/** 票根在手機上小一號 */
export const stubSize = (v: View): number => (isSmall(v) ? 0.84 : 1);

const around = (x: number, y: number, w: number, h: number): Box => ({ left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 });
const inside = (b: Box, v: View, by = 3): boolean => b.left >= by && b.top >= by && b.right <= v.width - by && b.bottom <= v.height - by;

/** 兩塊東西隔多遠，疊到是負的，px */
export const gapOf = (a: Box, b: Box): number => Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom);

export function arrange(o: Input): Labels {
  const { view: v, from, to, toward, rings, taken } = o;
  const [ox, oy] = [toX(v, from.x), toY(v, from.y)];
  const used: Box[] = [...taken];
  const free = (b: Box) => inside(b, v) && !used.some((u) => touches(u, b));
  const on = (r: number, a: number): [number, number] => [ox + Math.cos(a) * r, oy + Math.sin(a) * r];

  // 箭頭：釘在畫面邊上，字有兩邊可以選
  let pointer: Labels['pointer'] = null;
  if (o.pointer) {
    const [dx, dy] = [toX(v, to.x) - ox, toY(v, to.y) - oy];
    const t = Math.min((dx > 0 ? v.width - 40 - ox : 40 - ox) / dx, (v.height - 30 - oy) / dy);
    if (t < 1) {
      const [x, y] = [ox + dx * t, oy + dy * t];
      const put = (side: Side, lines: string[]) => {
        const w = Math.max(...lines.map((line) => o.width(line, 14))) + 2;
        return { side, lines, box: around(x + (side === 'left' ? -1 : 1) * (16 + w / 2), y, w, 16 * lines.length) };
      };
      const one = [o.pointer.join(' ')];
      const best = [put('right', one), put('right', o.pointer)].find((it) => free(it.box)) ?? put('left', one);
      pointer = { x, y, angle: Math.atan2(dy, dx), ...best };
      used.push(pointer.box, around(x, y, 26, 26));
    }
  }

  // 錢花光的弧形字：很長，先挑一段沒有東西的弧
  let edge: number | null = null;
  const r = o.reach * v.scale;
  if (r < v.width * 3) {
    const size = edgeSize(r);
    const length = o.width(o.edgeText, size) + o.edgeText.length * 1.5;
    const trail = (middle: number): Box[] =>
      Array.from({ length: 9 }, (_, i) => around(...on(r - 14, middle + ((i / 8 - 0.5) * length) / r), size + 5, size + 5));
    // 走的人在正中間，字放旁邊
    let least = Infinity;
    for (const px of [240, -112, -124, -136, -150, -180, 180, 300, -230]) {
      const a = toward + Math.sign(px) * Math.min(1.25, Math.abs(px) / r);
      const bad = trail(a).filter((b) => !free(b)).length;
      if (bad < least) [edge, least] = [a, bad];
      if (!bad) break;
    }
    if (edge !== null) used.push(...trail(edge));
  }

  // 票根：掉在走過的路旁邊。由裡往外放，走過去的才不會被後來的擠走
  const stubs: Labels['stubs'] = [];
  const k = stubSize(v);
  const first = isSmall(v) ? 50 : 58;
  /** 最好就在那一圈上，離走過的路近一點。登山口旁邊人多，就退回來的路上放 */
  const spots: StubSpot[] = [0, 60, 100].flatMap((back) => [
    ...Array.from({ length: 34 }, (_, i): StubSpot => [first + i * 4, back]),
    ...Array.from({ length: 26 }, (_, i): StubSpot => [-96 - i * 4, back]),
  ]);
  for (const { km, paid, angle, spot } of rings) {
    const r = km * v.scale;
    if (paid === null || r < NEAR) continue;
    const seat = ([px, back]: StubSpot): Seat => {
      const [x, y] = on(r - back, angle + Math.sign(px) * Math.min(1.1, Math.abs(px) / (r - back)));
      return { x, y, box: around(x, y, 70 * k, 40 * k) };
    };
    const kept = spot && r - spot[1] > NEAR && free(seat(spot).box) ? spot : undefined;
    const found = kept ?? spots.find((it) => r - it[1] > NEAR && free(seat(it).box) && !o.people.some((q) => gapOf(q, seat(it).box) < 6));
    if (!found) continue;
    const put = seat(found);
    stubs.push({ km, paid, spot: found, ...put });
    used.push(put.box);
  }

  // 站名：印在往登山口的方向
  const names: Labels['names'] = [];
  for (const { km, paid } of rings) {
    const r = km * v.scale;
    // 最後一圈剛好踩在登山口上，那裡已經有地名了
    if (r < NEAR || km > 6) continue;
    const text = distanceText(km);
    const w = o.width(text, 13) + 6;
    for (const px of [-66, -104, -146, 66, 104]) {
      const [x, y] = on(r, toward + Math.sign(px) * Math.min(1.1, Math.abs(px) / r));
      const box = around(x, y, w, 20);
      if (!free(box)) continue;
      names.push({ text, paid: paid !== null, x, y, box });
      used.push(box);
      break;
    }
  }
  return { pointer, edge, stubs, names };
}

export type Side = 'left' | 'right';
/** 站在 (x, y)、高 size 的人，身上寬 wide 的標籤占了哪裡。和 rf.css 的 .rf-tag 是同一組數字 */
export function tagBox(x: number, y: number, size: number, wide: number, side: Side): Box {
  const [near, low] = [size * 0.36, y - size * 0.52];
  return { left: side === 'left' ? x - near - wide : x + near, right: side === 'left' ? x - near : x + near + wide, top: low - 24, bottom: low };
}
/** 標籤靠哪一邊才不會被走過來的人蓋住：能不換就不換；兩邊都被蓋住是 null，先不印 */
export function tagSide(now: Side, seat: Record<Side, Box>, taken: Box[], v: View): Side | null {
  const free = (side: Side) => inside(seat[side], v, 2) && !taken.some((t) => touches(t, seat[side]));
  const other = now === 'left' ? 'right' : 'left';
  return free(now) ? now : free(other) ? other : null;
}

/** 留守人站在登山口右邊幾 px、地名印在右邊幾 px，走到的人才不會和他們疊在一起 */
export const KEEPER_PX = 42;
export const NAME_PX = 20;

/**
 * 腳踩在 p 算不算走到登山口。用手指量，不用公里量：鏡頭拉遠之後兩百公尺只有十幾 px，
 * 而且畫面上的登山口是留守人加上那行地名，放在他們身上就該算到。reach 是再往外放寬幾 px。
 */
export function atGate(v: View, gate: Spot, p: Spot, reach: number): boolean {
  const [dx, dy] = [(p.x - gate.x) * v.scale, (p.y - gate.y) * v.scale];
  return Math.hypot(Math.max(-12 - dx, 0, dx - (KEEPER_PX + 16)), Math.max(-28 - dy, 0, dy - 30)) <= reach;
}
