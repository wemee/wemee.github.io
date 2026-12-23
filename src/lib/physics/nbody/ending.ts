/** 收工時說的話。先從模擬看真的發生了什麼（*Ending），再決定怎麼說（*Line）；每一句都有測試對著模擬驗 */
import type { Night } from './Night';
import { NAMES } from './ink';
import { G } from './NBodyCore';

export interface Line {
  main: string;
  sub: string;
}

/** 同一顆星，在頭尾兩個宇宙裡飛的方向差幾度 */
export function parting(night: Night, i: number): number {
  const [a, b] = [night.universes[0], night.universes[night.copies - 1]].map((u) => Math.atan2(u.vy[i], u.vx[i]));
  const turn = (Math.abs(a - b) * 180) / Math.PI;
  return Math.min(turn, 360 - turn);
}

/** 甩掉 `gone` 以後，剩下那兩顆在每個宇宙裡都還綁著互繞：相對速度不夠快，逃不開 */
export function paired(night: Night, gone: number): boolean {
  const left = Array.from({ length: night.count }, (_, i) => i).filter((i) => i !== gone);
  if (left.length !== 2) return false;
  const [i, j] = left;
  return night.universes.every(({ m, px, py, vx, vy }) => {
    const speed = Math.hypot(vx[i] - vx[j], vy[i] - vy[j]);
    return (speed * speed) / 2 < (G * (m[i] + m[j])) / Math.hypot(px[i] - px[j], py[i] - py[j]);
  });
}

/**
 * 兩個宇宙的路線隔多遠：同一顆星在這邊的位置，離它在那邊走過的路最近有多近。
 * 差在一前一後的不算，那還是同一條路。
 */
export function detour(night: Night): number {
  const oldest = Math.max(night.tick - 300, night.oldest);
  const off = (me: number, other: number, i: number) => {
    const [x, y] = night.at(me, i, night.tick);
    let near = Infinity;
    for (let t = night.tick; t >= Math.max(oldest, night.births[i]); t -= 2) {
      const [px, py] = night.at(other, i, t);
      near = Math.min(near, Math.hypot(px - x, py - y));
    }
    return near;
  };
  // 跑在前面的那一個，前面當然沒有路；看落後的那一個離得多遠
  return Math.max(...night.births.map((_, i) => Math.min(off(0, night.copies - 1, i), off(night.copies - 1, 0, i))));
}

/** 差這麼多度，畫面上才看得出是不同的方向。至於走的是不是兩條路，要由鏡頭說（Lookout.parted），退得多遠它才知道 */
export const DIFFERENT = 25;

/** 收工那一刻發生了什麼 */
export interface Facts {
  /** 橘的、藍的甩掉了誰；沒有是 −1 */
  threw: [number, number];
  /** 確定不回來了。繞一大圈還會回來的，只能說甩遠 */
  sure: [boolean, boolean];
  touched: boolean;
  /** 畫面上看得出是兩條路 */
  parted: boolean;
  /** 甩掉的那顆，兩邊飛往不同的方向 */
  fanned: boolean;
  /** 還沒分家就甩掉了，剩下兩顆在兩邊都還互繞：只是一個快一個慢，不能說是亂 */
  lagging: boolean;
}

export function pairLine({ threw: [a, b], sure, touched, parted, fanned, lagging }: Facts): Line {
  const more = touched ? '同一隻手，兩種結局。' : '開場一樣，結局兩種。';
  const off = (...copies: (0 | 1)[]) => (copies.every((u) => sure[u]) ? '甩掉' : '甩遠');
  const both = `兩邊都${off(0, 1)}${NAMES[a]}`;
  if (a >= 0 && a === b && lagging && !fanned) return { main: `${both}，方向差不多。`, sub: '剩下兩顆只是步調錯開。' };
  // 畫面上還是同一條線：誰甩掉誰、走成幾條路，都還不能說
  if (!parted) return { main: '這次沒分成兩條路。', sub: '' };
  if (a >= 0 && b >= 0) {
    if (a !== b) return { main: `橘的${off(0)}${NAMES[a]}，藍的${off(1)}${NAMES[b]}。`, sub: more };
    return fanned ? { main: `${both}。`, sub: '但是飛去不同的地方。' } : { main: `${both}，方向差不多。`, sub: '亂的是剩下那幾顆。' };
  }
  if (a >= 0) return { main: `橘的${off(0)}${NAMES[a]}了，藍的還沒。`, sub: more };
  if (b >= 0) return { main: `藍的${off(1)}${NAMES[b]}了，橘的還沒。`, sub: more };
  return { main: '同一個開場，走成兩條路。', sub: '' };
}

export function pairEnding(night: Night, parted: boolean): Line {
  const threw: [number, number] = [night.thrown(0), night.thrown(1)];
  const same = threw[0] >= 0 && threw[0] === threw[1];
  return pairLine({
    threw,
    sure: [night.fates[0] >= 0, night.fates[1] >= 0],
    touched: night.tape.hands.length + night.tape.throws.length > 0,
    parted,
    fanned: same && parting(night, threw[0]) >= DIFFERENT,
    lagging: same && night.spent && paired(night, threw[0]),
  });
}

/** 一百個宇宙裡，每顆星落單幾次 */
export function tally(night: Night, tick: number): number[] {
  const out = Array.from({ length: night.cast }, () => 0);
  for (let u = 0; u < night.copies; u++) out[night.lone(u, tick)]++;
  return out;
}

/** 一百個裡最多的那種落單有幾個、是誰；parted 是第一個和最後一個在畫面上看得出是兩條路 */
export function crowdLine(most: number, who: number, parted: boolean): Line {
  if (most < 97) return { main: '沒有哪一個算錯。', sub: '它們只是開場差了一點點。' };
  return {
    main: `一百個${most === 100 ? '' : '幾乎'}都是${NAMES[who]}落單。`,
    sub: parted ? '可是沒有兩個走同一條路。' : '這次還黏在一起，沒有散開。',
  };
}

export function crowdEnding(night: Night, parted: boolean): Line {
  const counts = tally(night, night.tick);
  const most = Math.max(...counts);
  return crowdLine(most, counts.indexOf(most), parted);
}
