/** 第 n 波有誰、從哪來。只看種子和 n，所以下一波可以先講，同一個種子永遠一樣。 */
import { createRng } from '@/lib/kit/rng';
import { GUESTS } from './config';
import type { AntKind, Group, GuestKind, Wave } from './types';

const GAP: Record<AntKind, number> = { worker: 0.42, fire: 0.27, soldier: 0.95, roach: 1 };

export function composeWave(n: number, seed: string): Wave {
  const rng = createRng(`${seed}:wave:${n}`);
  const groups: Group[] = [];
  let guest: GuestKind | null = null;

  if (n >= GUESTS.first && (n - GUESTS.first) % GUESTS.every === 0) {
    const turn = (n - GUESTS.first) / GUESTS.every;
    // 前三位照順序介紹，之後才是意外
    guest = turn < GUESTS.order.length ? GUESTS.order[turn] : rng.pick(['hand', 'roach', 'roach', 'gecko']);
  }

  // 前六波是固定的，一次只多一件新事情；之後才隨機
  const fixed: Record<number, Group[]> = {
    1: [{ kind: 'worker', count: 12, gate: 0, at: 0, gap: 0.42 }],
    2: [
      { kind: 'worker', count: 8, gate: 0, at: 0, gap: 0.42 },
      { kind: 'worker', count: 8, gate: 0, at: 6.5, gap: 0.42 },
    ],
    3: [
      { kind: 'worker', count: 12, gate: 0, at: 0, gap: 0.42 },
      { kind: 'fire', count: 7, gate: 0, at: 7, gap: 0.27 },
    ],
    4: [
      { kind: 'worker', count: 10, gate: 0, at: 0, gap: 0.42 },
      { kind: 'fire', count: 8, gate: 0, at: 5, gap: 0.27 },
    ],
    5: [
      { kind: 'worker', count: 12, gate: 0, at: 0, gap: 0.42 },
      { kind: 'worker', count: 5, gate: 1, at: 6, gap: 0.42 },
    ],
    6: [
      { kind: 'worker', count: 8, gate: 1, at: 0, gap: 0.42 },
      { kind: 'soldier', count: 2, gate: 0, at: 2, gap: 1.6 },
      { kind: 'worker', count: 6, gate: 0, at: 6, gap: 0.42 },
    ],
  };
  if (fixed[n]) return { n, groups: fixed[n], guest };

  const open = n < 10 ? 2 : n < 14 ? 3 : 4;
  const gates = rng.shuffle([0, 1, 2, 3].slice(0, open));
  const using = n < 8 ? 1 + Number(rng.chance(0.6)) : n < 16 ? 2 : 2 + Number(rng.chance(0.6));

  // 用點數買螞蟻：工蟻 1、紅火蟻 1、兵蟻 5
  let budget = 6 + n * 2.7;
  let at = 0;
  let i = 0;
  while (budget > 3) {
    const roll = rng.next();
    const kind: AntKind = roll < 0.46 ? 'worker' : roll < 0.72 ? 'fire' : 'soldier';
    const cost = kind === 'soldier' ? 5 : 1;
    const count = Math.min(
      kind === 'soldier' ? rng.int(1, 2 + Math.floor(n / 7)) : rng.int(8, 13 + Math.floor(n / 2)),
      Math.floor(budget / cost),
    );
    if (count < 1) break;
    groups.push({ kind, count, gate: gates[i % using], at, gap: GAP[kind] * (n > 15 ? 0.85 : 1) });
    budget -= count * cost;
    at += rng.range(2.2, 4.6);
    i++;
  }
  return { n, groups, guest };
}
