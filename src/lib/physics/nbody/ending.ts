/** 收工時說的話。說什麼要看真的發生了什麼，每一句都有測試對著模擬驗 */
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

/** 差這麼多度，畫面上才看得出是不同的方向 */
export const DIFFERENT = 25;

export function pairEnding(night: Night): Line {
  const [a, b] = [night.thrown(0), night.thrown(1)];
  const touched = night.tape.hands.length + night.tape.throws.length > 0;
  const more = touched ? '同一隻手，兩種結局。' : '同一個開場，兩種結局。';
  // 確定不回來才敢說甩掉；繞一大圈還會回來的，只能說甩遠
  const off = (...copies: number[]) => (copies.every((u) => night.fates[u] >= 0) ? '甩掉' : '甩遠');
  if (a >= 0 && b >= 0) {
    if (a !== b) return { main: `橘的${off(0)}${NAMES[a]}，藍的${off(1)}${NAMES[b]}。`, sub: more };
    const main = `兩邊都${off(0, 1)}${NAMES[a]}`;
    if (parting(night, a) >= DIFFERENT) return { main: `${main}。`, sub: '但是飛去不同的地方。' };
    // 還沒分家就甩掉、剩下兩顆在兩邊都還互繞的：只是一個快一個慢，不能說是亂
    return { main: `${main}，方向也差不多。`, sub: night.spent && paired(night, a) ? '剩下兩顆只是步調錯開，還不算亂。' : '亂的是剩下那幾顆。' };
  }
  if (a >= 0) return { main: `橘的${off(0)}${NAMES[a]}了，藍的還沒。`, sub: more };
  if (b >= 0) return { main: `藍的${off(1)}${NAMES[b]}了，橘的還沒。`, sub: more };
  return { main: '同一個開場，走成兩條路。', sub: '' };
}

/** 一百個宇宙裡，每顆星落單幾次 */
export function tally(night: Night, tick: number): number[] {
  const out = Array.from({ length: night.cast }, () => 0);
  for (let u = 0; u < night.copies; u++) out[night.lone(u, tick)]++;
  return out;
}

export function crowdEnding(night: Night): Line {
  const counts = tally(night, night.tick);
  const most = Math.max(...counts);
  if (most < 97) return { main: '沒有哪一個算錯。', sub: '它們只是開場差了一點點。' };
  const wild = night.spreads[night.spreads.length - 1] > 1.5;
  return {
    main: `一百個${most === 100 ? '' : '幾乎'}都是${NAMES[counts.indexOf(most)]}落單。`,
    sub: wild ? '可是沒有兩個走同一條路。' : '這次甩得太乾脆，沒亂起來。再戳一次，輕一點。',
  };
}
