/**
 * 對手的腦袋。只吃 look() 給的東西：看得見的人、烽火、自己的家當。
 * 三種難度的墨、朱砂、兵的強弱都和你一樣，差別只在反應多快、看不看得懂煙、會不會用朱筆、會不會騙人。
 */
import type { Rng } from '@/lib/kit/rng';
import { ANSWER, COST, FIRE, KEEP, KINDS, NIGHT, type Kind, type Look, type Order } from './core';

export type Level = 'rookie' | 'veteran' | 'wolf';
export const LEVELS: readonly Level[] = ['rookie', 'veteran', 'wolf'];

export interface Mind {
  /** 幾秒想一次 */
  every: number;
  /** 煙亮了幾秒之後才反應過來 */
  lag: number;
  /** 該出手卻發呆的機率 */
  idle: number;
  /** 看懂煙、選對兵的機率 */
  sharp: number;
  /** 想把墨磨到第幾級、多早磨 */
  grind: number;
  /** 攢幾滴墨才發動一波 */
  mass: number;
  /** 每次有機會時真的會用朱筆的機率 */
  brush: number;
  /** 一波開頭放假兵種騙煙的機率 */
  feint: number;
  /** 主將肯不肯在該賭的時候出城 */
  bold: boolean;
}

export const MINDS: Record<Level, Mind> = {
  rookie: { every: 2.6, idle: 0.62, lag: 3, sharp: 0.2, grind: 0, mass: 1, brush: 0.1, feint: 0, bold: false },
  veteran: { every: 1.1, idle: 0, lag: 1.8, sharp: 0.55, grind: 2, mass: 3, brush: 0.25, feint: 0.15, bold: true },
  wolf: { every: 0.45, idle: 0, lag: 0.8, sharp: 0.85, grind: 3, mass: 4, brush: 0.6, feint: 0.4, bold: true },
};

interface Guess { kind: Kind; p: number; weight: number }

export class Brain {
  private wait = 0;
  private queue: Kind[] = [];
  private opened = false;
  private gap = 0;
  private seen: Record<Kind, number> = { shield: 0, bow: 0, horse: 0 };
  private lastScout = -20;

  constructor(readonly mind: Mind, private rng: Rng) {}

  /** 開局那一隊別人已經替牠放了 */
  skipOpening(): void {
    this.opened = true;
  }

  /** 每一步都叫，回傳這一步要下的命令（多半是空的） */
  think(look: Look, dt: number): Order[] {
    const orders: Order[] = [];
    this.gap -= dt;
    // 一波裡的兵要緊接著蓋，才會一起到
    if (this.queue.length && this.gap <= 0 && look.ink >= 1 && !look.busy) {
      orders.push({ do: 'stamp', kind: this.queue.shift()! });
      this.gap = 0.45;
    }
    this.wait -= dt;
    if (this.wait > 0) return orders;
    this.wait = this.mind.every * this.rng.range(0.8, 1.2);

    const foes = this.guess(look);
    for (const f of foes) this.seen[f.kind] = Math.max(this.seen[f.kind] * 0.97, f.weight);

    const brush = this.useBrush(look, foes);
    if (brush) orders.push(brush);
    if (this.shouldRide(look)) orders.push({ do: 'general' });
    if (!this.queue.length && !look.busy && !this.rng.chance(this.mind.idle)) {
      const o = this.spend(look, foes);
      if (o) orders.push(o);
    }
    return orders;
  }

  /** 看得見的照實算；霧裡的只能從煙推：領頭是什麼、大概走到哪、後面可能還有幾隊同樣的 */
  private guess(look: Look): Guess[] {
    const out: Guess[] = [];
    for (const f of look.foes) if (f.kind !== 'general') out.push({ kind: f.kind, p: f.p, weight: f.hp / 150 > 1 ? 1 : 0.6 });
    const latest = new Map<number, Look['smokes'][number]>();
    for (const s of look.smokes) {
      if (s.kind === 'general' || s.age < this.mind.lag) continue;
      const old = latest.get(s.by);
      if (!old || s.p < old.p) latest.set(s.by, s);
    }
    for (const s of latest.values()) {
      const p = s.p - 52 * s.age;
      if (p < look.sight) continue;
      out.push({ kind: s.kind as Kind, p, weight: 1 + 0.6 * (s.count - 1) });
    }
    return out;
  }

  private pick(look: Look, foes: Guess[]): Kind {
    if (!this.rng.chance(this.mind.sharp)) return this.rng.pick(KINDS);
    const need: Record<Kind, number> = { shield: 0.25, bow: 0.2, horse: 0.15 };
    const list = foes.length ? foes : KINDS.map((kind) => ({ kind, p: 500, weight: this.seen[kind] * 0.5 }));
    for (const f of list) {
      const near = f.p < 400 ? 1.3 : 1;
      need[ANSWER[f.kind]] += f.weight * near;
      need[f.kind] += f.weight * 0.35;
    }
    for (const o of look.own) {
      if (o.kind === 'general') continue;
      need[o.kind] -= 0.45;
      // 弓後面沒有盾擋著就是送死
      if (o.kind === 'bow') need.shield += 0.3;
      if (o.kind === 'shield') need.bow += 0.25;
    }
    return KINDS.reduce((a, b) => (need[b] > need[a] ? b : a));
  }

  private spend(look: Look, foes: Guess[]): Order | null {
    const { mind, rng } = this;
    if (!this.opened) {
      // 開局先放一隊出去探路，對面才有煙可看
      this.opened = true;
      return { do: 'stamp', kind: rng.pick(KINDS) };
    }
    const near = foes.filter((f) => f.p < 430).reduce((n, f) => n + f.weight, 0);
    const mine = look.own.filter((o) => o.p < 520).reduce((n, o) => n + (o.kind === 'general' ? 2 : 1), 0);
    const pressed = near > mine;

    if (pressed) return look.ink >= 1 ? { do: 'stamp', kind: this.pick(look, foes) } : null;
    if (look.grindCost !== null && look.grind < mind.grind && look.t < NIGHT - 80) {
      if (look.ink >= look.grindCost) return { do: 'grind' };
      // 前線撐得住就攢著，等夠了再磨
      if (mine >= 2 + look.grind) return null;
    }
    const wave = Math.min(mind.mass, look.t > NIGHT - 20 ? 2 : 9);
    if (look.ink < wave) {
      // 前線正打著就別攢了，補一隊過去
      const fighting = look.own.filter((o) => o.fighting).length;
      if (fighting && look.ink >= 1 && rng.chance(0.35)) return { do: 'stamp', kind: this.pick(look, foes) };
      return null;
    }
    const first = this.pick(look, foes);
    this.queue = [first];
    while (this.queue.length < wave) {
      const mate = first === 'bow' ? rng.pick(['shield', 'bow'] as const) : rng.pick([first, 'bow'] as const);
      this.queue.push(rng.chance(mind.sharp) ? mate : rng.pick(KINDS));
    }
    // 煙只說領頭的是誰，所以最前面那一隊可以拿來騙人
    if (wave > 1 && rng.chance(mind.feint)) this.queue[0] = rng.pick(KINDS.filter((k) => k !== first));
    this.gap = 0.45;
    return { do: 'stamp', kind: this.queue.shift()! };
  }

  private useBrush(look: Look, foes: Guess[]): Order | null {
    if (!this.rng.chance(this.mind.brush)) return null;
    if (look.red >= COST.fire) {
      let best = 0;
      let at = 0;
      for (const f of look.foes) {
        const inside = (p: number) => Math.abs(p - f.p) <= FIRE.half;
        const gain = look.foes.filter((o) => inside(o.p)).reduce((n, o) => n + (o.kind === 'shield' ? 0.7 : 1), 0);
        const loss = look.own.filter((o) => inside(o.p)).length;
        if (look.fires.some((x) => inside(x.p))) continue;
        // 還在走的會走出火圈，站著打的才燒得到
        const score = (gain - loss * 1.1) * (f.fighting ? 1 : 0.75);
        if (score > best) {
          best = score;
          at = f.fighting ? f.p : f.p - 35;
        }
      }
      if (best >= (look.red >= 4 ? 0.9 : 1.5)) return { do: 'fire', at };
    }
    if (look.red >= COST.drum + 1) {
      const busy = look.own.filter((o) => o.fighting);
      if (busy.length >= 3) return { do: 'drum', at: busy[Math.floor(busy.length / 2)].p };
    }
    const dense = foes.some((f) => f.weight > 1.5 && f.p > look.sight);
    if (look.red >= COST.scout + 1 && dense && look.t - this.lastScout > 14) {
      this.lastScout = look.t;
      const far = foes.find((f) => f.weight > 1.5 && f.p > look.sight)!;
      return { do: 'scout', at: Math.min(900, far.p + 40) };
    }
    return null;
  }

  private shouldRide(look: Look): boolean {
    if (!this.mind.bold || look.general !== 'home') return false;
    const gate = look.foes.filter((f) => f.p < 230).length;
    const guards = look.own.filter((o) => o.p < 260).length;
    // 守：城快破了，身邊還有人，出去拚
    if (look.keep < KEEP.hp * 0.3 && gate > 0 && guards >= 1) return true;
    // 攻：大軍已經壓到對面城下，再推一把
    const push = look.own.filter((o) => o.p > 650).length;
    return push >= 4 && look.foeKeep < KEEP.hp * 0.45 && look.keep > KEEP.hp * 0.5;
  }
}
