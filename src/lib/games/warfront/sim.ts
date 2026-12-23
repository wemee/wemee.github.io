/** 不開畫面把一局打完，給平衡測試用。policy 可以是電腦的腦袋，也可以是照劇本打的假人。 */
import { createRng } from '@/lib/kit/rng';
import { Brain, type Mind } from './ai';
import { ANSWER, BEATS, COST, DT, GENERAL_READY, INK, KINDS, WarCore, type Kind, type Look, type Order, type Side } from './core';

export type Policy = (look: Look, dt: number) => Order[];
export type MakePolicy = (seed: number) => Policy;

export const brain = (mind: Mind): MakePolicy => (seed) => {
  const b = new Brain(mind, createRng(seed));
  return (look, dt) => b.think(look, dt);
};

export function play(left: MakePolicy, right: MakePolicy, seed: number): { winner: Side; t: number; core: WarCore } {
  const core = new WarCore();
  const policies = [left(seed * 2 + 1), right(seed * 2 + 2)];
  // 每 3 步想一次就夠了（0.1 秒），模擬快三倍
  let n = 0;
  while (core.winner === null && core.t < 400) {
    if (n++ % 3 === 0) {
      const looks = [core.look(0), core.look(1)];
      policies.forEach((p, side) => p(looks[side], DT * 3).forEach((o) => core.order(side as Side, o)));
    }
    core.step();
    core.events.length = 0;
  }
  return { winner: core.winner!, t: core.t, core };
}

export function duel(a: MakePolicy, b: MakePolicy, games: number) {
  let wins = 0;
  const times: number[] = [];
  for (let i = 0; i < games; i++) {
    // 輪流換邊，先後手的差別才不會算進去
    const swap = i % 2 === 1;
    const r = swap ? play(b, a, i) : play(a, b, i);
    if ((r.winner === 0) !== swap) wins++;
    times.push(r.t);
  }
  times.sort((x, y) => x - y);
  return { rate: wins / games, median: times[games >> 1], p95: times[Math.floor(games * 0.95)], longest: times[games - 1] };
}

/** 只出一種兵的人；grind 是先磨幾次墨 */
export const mono = (kind: Kind, grind = 0): MakePolicy => () => (look) => {
  if (look.grind < grind) return look.grindCost !== null && look.ink >= look.grindCost ? [{ do: 'grind' }] : [];
  return look.ink >= 1 ? [{ do: 'stamp', kind }] : [];
};

/** 站在那裡什麼都不做的人 */
export const idle: MakePolicy = () => () => [];

export interface Habit {
  /** 看到煙之後幾秒才蓋印 */
  lag: number;
  /** 蓋對的機率 */
  sharp: number;
  grind: number;
  brush: boolean;
  /** 兩次動作至少隔幾秒 */
  clicks: number;
}

/** 有反應時間、會看錯的假人，拿來估難度 */
export const human = ({ lag, sharp, grind, brush, clicks }: Habit): MakePolicy => (seed) => {
  const rng = createRng(seed * 7 + 5);
  const calls = new Map<number, { due: number; kind: Kind | null }>();
  let wait = 0;
  return (look, dt) => {
    wait -= dt;
    for (const s of look.smokes) {
      if (calls.has(s.by) || s.kind === 'general') continue;
      calls.set(s.by, { due: look.t + lag, kind: rng.chance(sharp) ? ANSWER[s.kind] : rng.pick(KINDS) });
    }
    if (wait > 0) return [];
    const act = (o: Order): Order[] => {
      wait = clicks;
      return [o];
    };
    for (const call of calls.values()) {
      if (!call.kind || call.due > look.t) continue;
      if (look.t - call.due > 6) {
        call.kind = null;
        continue;
      }
      if (look.ink < 1) return [];
      const { kind } = call;
      call.kind = null;
      return act({ do: 'stamp', kind });
    }
    if (look.grind < grind && look.grindCost !== null && look.ink >= look.grindCost + (look.grind ? 1 : 0)) return act({ do: 'grind' });
    if (brush && look.red >= COST.fire) {
      const target = look.foes.find((f) => f.fighting && f.kind !== 'shield' && look.own.every((o) => Math.abs(o.p - f.p) > 45));
      if (target) return act({ do: 'fire', at: target.p });
      const busy = look.own.filter((o) => o.fighting);
      if (look.red >= 4 && busy.length >= 3) return act({ do: 'drum', at: busy[0].p });
    }
    if (look.ink < (look.grind < grind ? 3 : 2)) return [];
    const seen = look.foes.filter((f) => f.kind !== 'general');
    return act({ do: 'stamp', kind: seen.length && rng.chance(sharp) ? ANSWER[rng.pick(seen).kind as Kind] : rng.pick(KINDS) });
  };
};

/**
 * 三種開局：greed 是「先不管，拚命磨到第幾級」。0 是從頭搶攻，磨墨期間只有被壓到家門口才補兵。
 * 開局之後交給同一顆腦袋，量到的就只有開局的差別。
 */
export const opening = (mind: Mind, greed: number): MakePolicy => (seed) => {
  const b = new Brain(greed ? mind : { ...mind, grind: 0, mass: 1 }, createRng(seed));
  return (look, dt) => {
    if (look.grind >= greed || look.grindCost === null || look.t > 100) return b.think(look, dt);
    const near = look.foes.filter((f) => f.p < 430).length;
    const guards = look.own.filter((o) => o.p < 520).length;
    if (near > guards) return b.think(look, dt);
    return look.ink >= look.grindCost && !look.busy ? [{ do: 'grind' }] : [];
  };
};

/**
 * 手速、攢墨、磨墨的習慣都一樣，只差蓋哪一方印：看對煙、亂蓋、專挑被剋的。
 * 量的就是「看煙」這件事本身值多少。
 */
export const reader = (pick: 'right' | 'random' | 'wrong', o: { lag: number; clicks: number; reserve: number; grind: number }): MakePolicy => (seed) => {
  const rng = createRng(seed * 13 + 1);
  const seen = new Map<number, { due: number; kind: Kind; done: boolean }>();
  const choose = (k: Kind): Kind => (pick === 'right' ? ANSWER[k] : pick === 'wrong' ? BEATS[k] : rng.pick(KINDS));
  let wait = 0;
  let turn = 0;
  return (look, dt) => {
    wait -= dt;
    for (const s of look.smokes) if (!seen.has(s.by) && s.kind !== 'general') seen.set(s.by, { due: look.t + o.lag, kind: s.kind, done: false });
    if (wait > 0 || look.busy || look.ink < 1) return [];
    const act = (order: Order): Order[] => {
      wait = o.clicks;
      return [order];
    };
    for (const c of seen.values()) {
      if (c.done || look.t < c.due) continue;
      c.done = true;
      if (look.t - c.due <= 6) return act({ do: 'stamp', kind: choose(c.kind) });
    }
    if (look.grind < o.grind && look.grindCost !== null) {
      if (look.ink >= look.grindCost) return act({ do: 'grind' });
      if (!look.foes.length) return [];
    }
    if (look.ink < o.reserve) return [];
    const near = look.foes.filter((f) => f.kind !== 'general').sort((a, b) => a.p - b.p)[0];
    return act({ do: 'stamp', kind: near ? choose(near.kind as Kind) : KINDS[turn++ % 3] });
  };
};

/** 同一個人，多一個習慣：when 成立就派主將出城 */
export const riding = (who: MakePolicy, when: (look: Look) => boolean): MakePolicy => (seed) => {
  const base = who(seed);
  return (look, dt) => (look.general === 'home' && look.t > GENERAL_READY && when(look) ? [{ do: 'general' }, ...base(look, dt)] : base(look, dt));
};

/** 同一個人，多一個習慣：前面沒敵人又攢到第一次磨墨的份量，就照提示去磨 */
export const grinding = (who: MakePolicy): MakePolicy => (seed) => {
  const base = who(seed);
  return (look, dt) => (look.t > 14 && look.grind === 0 && !look.busy && look.ink >= INK.costs[0] && !look.foes.length ? [{ do: 'grind' }] : base(look, dt));
};
