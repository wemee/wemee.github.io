/**
 * 窮舉求解器。推數很少、台子很小，全部試一遍就好，不需要聰明的剪枝。
 * 產生器拿它保證有解、估難度；遊戲裡的「提詞」也是問它下一步。
 */
import { DIRS, HERO, at, cell, perform, region, tryMove, type Dir, type Move, type Result, type State } from './core';

export interface Step {
  move: Move;
  id: number;
  dir: Dir;
}

export interface Solution {
  steps: Step[];
  /** 敲鑼前主角要站的地方 */
  stand: { x: number; y: number };
  result: Result;
  /** 推完、開演前的局面 */
  ready: State;
}

const NOWHERE = { x: -9, y: -9 };
const lowest = (mask: number) => 31 - Math.clz32(mask & -mask);

/** 推完之後，主角站哪裡演出來最好 */
export function bestEnding(s: State, zone = region(s)): { stand: { x: number; y: number }; result: Result } {
  // 先當主角不在台上演一次，沒被波及的位置站哪都一樣
  const dry = perform({ ...s, hero: NOWHERE }, false);
  const safe = zone & ~dry.touched;
  if (safe && dry.win) return { stand: cell(lowest(safe)), result: dry };
  let best = safe ? { stand: cell(lowest(safe)), result: dry } : null;
  // 主角也能當肉墊卡住別人，所以被波及的位置也要試
  for (let rest = zone & dry.touched; rest; rest &= rest - 1) {
    const stand = cell(lowest(rest));
    const result = perform({ ...s, hero: stand }, false);
    if (result.end.heroOut) continue;
    if (!best || result.left < best.result.left) best = { stand, result };
    if (result.win) break;
  }
  return best ?? { stand: s.hero, result: perform(s, false) };
}

/** 同樣的局面不重算。主角在同一塊走得到的區域裡，站哪都一樣 */
const key = (s: State, zone: number) => `${s.pushes}|${s.cards.join()}|${lowest(zone)}|${layout(s)}`;

function layout(s: State): string {
  let k = s.script.join('');
  for (const a of s.actors) k += a.out ? '|x' : `|${at(a) * 4 + a.dir}${a.mute ? 'm' : ''}${a.encore ? 'e' : ''}`;
  return k;
}

export function moves(s: State, zone = region(s)): { step: Step; next: State }[] {
  const out: { step: Step; next: State }[] = [];
  const kinds: Move[] = [...(s.pushes > 0 ? ['push' as const] : []), ...new Set(s.cards)];
  for (const move of kinds) {
    for (let id = 0; id < s.actors.length; id++) {
      if (s.actors[id].out) continue;
      for (const dir of DIRS) {
        const plan = tryMove(s, move, id, dir, zone);
        if (typeof plan !== 'string') out.push({ step: { move, id, dir }, next: plan.next });
        // 這三招跟方向無關
        if (move === 'mute' || move === 'rush' || move === 'encore') break;
      }
    }
  }
  return out;
}

export interface Analysis {
  /** 最少要花幾招才有解；沒解是 Infinity */
  min: number;
  /** 用 min 招能擺出幾種不同的必勝站位 */
  ways: number;
  /** 其中一條，優先挑連鎖最長的 */
  solution: Solution | null;
  /** 用完 min 招時總共有幾種局面 */
  leaves: number;
  /** 只差一尊的局面有幾種（越多越會讓人說「明明就快了」） */
  near: number;
}

/** 一層一層往下找，找到有解的那一層就停 */
export function solve(start: State, limit = start.pushes + start.cards.length): Analysis {
  type Node = { s: State; zone: number; steps: Step[] };
  let layer: Node[] = [{ s: start, zone: region(start), steps: [] }];
  for (let depth = 0; depth <= limit; depth++) {
    const wins = new Map<string, Solution>();
    let near = 0;
    for (const { s, zone, steps } of layer) {
      const { stand, result } = bestEnding(s, zone);
      if (result.win) {
        const id = layout(s);
        if (!wins.has(id)) wins.set(id, { steps, stand, result: perform({ ...s, hero: stand }), ready: s });
      } else if (result.left === 1) near++;
    }
    if (wins.size) {
      const solution = [...wins.values()].sort((a, b) => spice(b.result) - spice(a.result))[0];
      return { min: depth, ways: wins.size, solution, leaves: layer.length, near };
    }
    if (depth === limit) break;
    const seen = new Set<string>();
    const next: Node[] = [];
    for (const { s, zone, steps } of layer) {
      for (const m of moves(s, zone)) {
        const z = region(m.next);
        const k = key(m.next, z);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push({ s: m.next, zone: z, steps: [...steps, m.step] });
      }
    }
    layer = next;
  }
  return { min: Infinity, ways: 0, solution: null, leaves: layer.length, near: 0 };
}

/** 有多熱鬧：打到自己人最值錢，其次是自己摔下去 */
export function spice(r: Result): number {
  let n = 0;
  for (const e of r.events) {
    if (e.t === 'down' && e.id !== HERO) n += 3;
    if (e.t === 'boom') n += 2;
    if (e.t === 'fall') n += e.by === HERO ? 0 : e.by === e.id ? 2 : 3;
  }
  return n;
}

/** 走一步看一步的機器人：每一步都挑「現在敲鑼剩最少人」的那個。它解得掉就太簡單 */
export function greedy(start: State): boolean {
  let s = start;
  for (;;) {
    if (bestEnding(s).result.win) return true;
    let best: State | null = null;
    let least = Infinity;
    for (const m of moves(s)) {
      const { left } = bestEnding(m.next).result;
      if (left < least) {
        least = left;
        best = m.next;
      }
    }
    if (!best) return false;
    s = best;
  }
}

/** 只會把人推下台的機器人能不能清場（「直接硬打」） */
export function brute(start: State): boolean {
  const seen = new Set<string>();
  const dig = (s: State): boolean => {
    if (s.actors.every((a) => a.out)) return true;
    for (const m of moves(s)) {
      const k = key(m.next, region(m.next));
      if (seen.has(k)) continue;
      seen.add(k);
      if (dig(m.next)) return true;
    }
    return false;
  };
  return dig(start);
}

/** 提詞：從現在的局面，下一步該做什麼。已經沒救回 null */
export function hint(s: State): { step: Step | null; stand: { x: number; y: number } } | null {
  const { solution } = solve(s);
  if (!solution) return null;
  return { step: solution.steps[0] ?? null, stand: solution.stand };
}
