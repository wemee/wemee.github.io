/** 收工時說的話。說什麼要看真的發生了什麼，每一句都有測試對著模擬驗 */
import type { Night } from './Night';
import { NAMES } from './ink';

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

/** 差這麼多度，畫面上才看得出是不同的方向 */
export const DIFFERENT = 25;

export function pairEnding(night: Night): Line {
  const [a, b] = [night.thrown(0), night.thrown(1)];
  const more = '同一隻手，兩種結局。';
  if (a >= 0 && b >= 0) {
    if (a !== b) return { main: `橘的甩掉${NAMES[a]}，藍的甩掉${NAMES[b]}。`, sub: more };
    if (parting(night, a) >= DIFFERENT) return { main: `兩邊都甩掉${NAMES[a]}。`, sub: '但是飛去不同的地方。' };
    return { main: `兩邊都甩掉${NAMES[a]}，方向也差不多。`, sub: '亂的是剩下那幾顆。' };
  }
  if (a >= 0) return { main: `橘的甩掉${NAMES[a]}了，藍的還沒。`, sub: more };
  if (b >= 0) return { main: `藍的甩掉${NAMES[b]}了，橘的還沒。`, sub: more };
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
