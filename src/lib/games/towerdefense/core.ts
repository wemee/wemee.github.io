/**
 * 防線的規則，沒有畫面、沒有聲音、沒有 DOM，可以在 node 裡一秒跑完一局。
 *   const game = new TowerDefense({ aspect: 1.9, seed: 'x' });
 *   game.place('soy', 200, 180);  game.step();  game.drain();  // 這一步發生的事
 */
import { createRng, type Rng } from '@/lib/kit/rng';
import {
  ANTS, ARC, BELLOWS, BREAK_SECONDS, BURN, CHAIN_SECONDS, EDGE, FALL_SECONDS, FAN_HALF_ANGLE, FEAST, FIRST_BREAK_SECONDS,
  GECKO, HAND, HOP_SECONDS, ITEMS, NIBBLE_SECONDS, PATIENCE, SALT_SPLASH, SELL_RATE, SERVING, SETTLE_SECONDS, SLIPPER,
  SOY_SLOW, START_COINS, WET_BONUS, WET_SECONDS, makeLayout, toughness, type Layout,
} from './config';
import { Nav, turn } from './nav';
import type {
  Ant, AntKind, Cause, Crumb, Disc, GameEvent, Gecko, GuestKind, Hand, Item, ItemKind, Piece, Point,
  RecipeId, Wave,
} from './types';
import { composeWave } from './waves';

export const STEP = 1 / 60;
const TAU = Math.PI * 2;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export type Refusal = 'edge' | 'cake' | 'busy' | 'gate' | 'blocked' | 'coins';

interface Hit {
  at: number;
  run(): void;
}

export class TowerDefense {
  readonly layout: Layout;
  readonly seed: string;
  time = 0;
  phase: 'break' | 'wave' | 'over' = 'break';
  /** 現在（或剛結束）是第幾波 */
  wave = 0;
  countdown = FIRST_BREAK_SECONDS;
  /** 還沒擺任何東西之前不倒數，讓人慢慢看 */
  waiting = true;
  coins = START_COINS;
  slippers = 0;
  items: Item[] = [];
  ants: Ant[] = [];
  cake: Piece[];
  crumbs: Crumb[] = [];
  hand: Hand | null = null;
  gecko: Gecko | null = null;
  nav: Nav;
  /** 每次有螞蟻吃到一道菜就叫，by 是哪兩樣東西的功勞 */
  onServe?: (id: RecipeId, ant: Ant, by: [number, number]) => void;
  stats = { kills: 0, bestChain: 0, rescued: 0, recipes: new Set<RecipeId>() };

  private rng: Rng;
  private ids = 1;
  private events: GameEvent[] = [];
  private hits: Hit[] = [];
  private spawns: { at: number; kind: AntKind; gate: number; fallen?: Ant }[] = [];
  private chain = { n: 0, until: -1 };
  private recipeAt = new Map<RecipeId, number>();
  /** 這一波吃到每道菜的螞蟻 */
  private diners = new Map<RecipeId, Set<number>>();
  /** 醬油連成一片的分組：item id → 組別 */
  private puddles = new Map<number, number>();
  private plans = new Map<number, Wave>();
  private guestAt = Infinity;

  constructor({ aspect = 1.9, seed = 'cake', layout = makeLayout(aspect) }: { aspect?: number; seed?: string; layout?: Layout } = {}) {
    this.layout = layout;
    this.seed = seed;
    this.rng = createRng(`${seed}:run`);
    this.cake = bakeCake(layout.cake);
    this.nav = this.navWith(this.items);
  }

  // ── 給畫面問的 ──

  /** 第 n 波的內容（下一波是 wave + 1） */
  plan(n: number): Wave {
    let w = this.plans.get(n);
    if (!w) this.plans.set(n, (w = composeWave(n, this.seed)));
    return w;
  }
  /** 現在該畫出來的路線：這一波還沒出完的，或下一波要來的 */
  activeGates(): number[] {
    const w = this.phase === 'wave' ? this.plan(this.wave) : this.plan(this.wave + 1);
    return [...new Set(w.groups.map((g) => g.gate))];
  }
  get cakeLeft(): number {
    return this.cake.reduce((n, p) => n + Number(p.state === 'cake'), 0);
  }
  /** 還會冒出來的加上桌上的 */
  get antsLeft(): number {
    return this.ants.length + this.spawns.length;
  }
  tier(item: Item) {
    return ITEMS[item.kind].tiers[item.level];
  }
  upgradeCost(item: Item): number | null {
    return ITEMS[item.kind].tiers[item.level + 1]?.cost ?? null;
  }
  sellValue(item: Item): number {
    return Math.round(item.spent * SELL_RATE);
  }

  // ── 玩家做的事 ──

  /** 能不能放這裡；不行就說為什麼。ignore 給搬動用（自己不擋自己） */
  refuse(kind: ItemKind, x: number, y: number, ignore = 0): Refusal | null {
    const { layout } = this;
    const body = ITEMS[kind].body;
    if (x < body + 2 || y < body + 2 || x > layout.w - body - 2 || y > layout.h - body - 2) return 'edge';
    const at = { x, y };
    if (dist(at, layout.cake) < layout.plate + body * 0.6) return 'cake';
    if (layout.gates.some((g) => dist(at, g) < 34 + body)) return 'gate';
    if (this.props().some((p) => dist(at, p) < p.r + body)) return 'busy';
    if (this.items.some((o) => o.id !== ignore && dist(at, o) < ITEMS[o.kind].body + body)) return 'busy';
    if (!ignore && this.coins < ITEMS[kind].tiers[0].cost) return 'coins';
    if (!this.preview(kind, x, y, ignore).connects(0, layout.gates)) return 'blocked';
    return null;
  }

  /** 假如放在這裡，螞蟻會怎麼走 */
  preview(kind: ItemKind, x: number, y: number, ignore = 0): Nav {
    return this.navWith([...this.items.filter((o) => o.id !== ignore), { x, y, kind }]);
  }

  /** 另開一局，桌上擺成 items，把這一波（休息時是下一波）從頭演起。給 recipes.ts 在背後預演 */
  rehearsal(items: Item[]): TowerDefense {
    const copy = new TowerDefense({ layout: this.layout, seed: this.seed });
    copy.plan = (n) => this.plan(n);
    copy.items = items.map((i) => ({ ...i, cool: 0, offUntil: 0, toppled: false, eager: -1 }));
    copy.wave = this.phase === 'break' ? this.wave : this.wave - 1;
    copy.rearranged();
    copy.startWave();
    return copy;
  }

  place(kind: ItemKind, x: number, y: number): Item | null {
    if (this.phase === 'over' || this.refuse(kind, x, y)) return null;
    const cost = ITEMS[kind].tiers[0].cost;
    this.coins -= cost;
    const item: Item = {
      id: this.ids++, kind, x, y, level: 0, cool: 0, offUntil: this.time + 0.35, toppled: false, spent: cost,
      angle: this.away(x, y), bites: ITEMS[kind].tiers[0].damage ?? 0, eager: -1,
    };
    this.items.push(item);
    this.rearranged();
    if (this.waiting) {
      this.waiting = false;
      this.countdown = Math.min(this.countdown, 7);
    }
    this.emit({ type: 'place', item });
    return item;
  }

  move(id: number, x: number, y: number): boolean {
    const item = this.item(id);
    if (!item || this.refuse(item.kind, x, y, id)) return false;
    item.x = x;
    item.y = y;
    item.angle = this.away(x, y);
    item.offUntil = this.time + SETTLE_SECONDS;
    this.rearranged();
    this.emit({ type: 'move', item });
    return true;
  }

  upgrade(id: number): boolean {
    const item = this.item(id);
    const cost = item && this.upgradeCost(item);
    if (!item || !cost || this.coins < cost) return false;
    this.coins -= cost;
    item.spent += cost;
    item.level++;
    if (item.kind === 'sugar') item.bites = ITEMS.sugar.tiers[item.level].damage!;
    this.rearranged();
    this.emit({ type: 'upgrade', item });
    return true;
  }

  sell(id: number): boolean {
    const item = this.item(id);
    if (!item) return false;
    this.coins += this.sellValue(item);
    this.items = this.items.filter((o) => o !== item);
    this.rearranged();
    this.emit({ type: 'sell', item });
    return true;
  }

  /** 不等了，叫牠們現在就來；省下的時間換成錢 */
  callWave(): void {
    if (this.phase !== 'break') return;
    this.coins += Math.ceil(Math.max(this.countdown, 0) / 2);
    this.startWave();
  }

  /** 把掉在桌上的蛋糕屑放回去。r 是手指有多粗 */
  rescue(x: number, y: number, r = 26): boolean {
    let best: Crumb | null = null;
    for (const c of this.crumbs) if (dist(c, { x, y }) < (best ? dist(best, { x, y }) : r)) best = c;
    if (!best) return false;
    this.stats.rescued++;
    this.putBack(best, false);
    return true;
  }

  /** 打小孩的手背 */
  slap(x: number, y: number, power = 1): boolean {
    const h = this.hand;
    if (!h || h.state === 'warn' || h.state === 'back') return false;
    if (toSegment({ x, y }, h.from, h) > 40) return false;
    h.hp -= power;
    h.reach = Math.max(h.reach - 0.1, 0);
    this.emit({ type: 'slap', hand: h, left: Math.max(h.hp, 0) });
    if (h.hp <= 0) {
      for (const id of h.carry) this.drop(id, h.x + this.rng.range(-20, 20), h.y + this.rng.range(-20, 20));
      h.carry = [];
      h.state = 'back';
      h.timer = HAND.back;
      this.coins += 8;
    }
    return true;
  }

  /** 藍白拖。打到蛋糕，蛋糕也會扁 */
  slam(x: number, y: number): boolean {
    if (this.slippers < 1 || this.phase === 'over') return false;
    this.slippers--;
    const at = { x, y };
    this.hits.push({
      at: this.time + SLIPPER.delay,
      run: () => {
        let hits = 0;
        for (const ant of [...this.ants]) {
          if (dist(ant, at) > SLIPPER.r + ANTS[ant.kind].r) continue;
          hits++;
          this.hurt(ant, ant.kind === 'roach' ? ant.max * 0.65 : Math.max(SLIPPER.damage, ant.max), 'slam', false);
        }
        const flat = this.cake.filter((p) => p.state === 'cake' && dist(p, at) < SLIPPER.r * 0.7).slice(0, 3);
        for (const p of flat) p.state = 'gone';
        this.emit({ type: 'slam', at, hits, cake: flat.length });
        this.checkOver();
      },
    });
    return true;
  }

  /** 拿走上一步以來發生的事 */
  drain(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  // ── 一步 ──

  step(dt = STEP): void {
    if (this.phase === 'over') return;
    this.time += dt;
    this.runWave(dt);
    this.moveAnts(dt);
    this.spread();
    this.burn(dt);
    for (const item of this.items) this.act(item, dt);
    if (this.hits.length) {
      const due = this.hits.filter((h) => h.at <= this.time);
      this.hits = this.hits.filter((h) => h.at > this.time);
      for (const h of due.sort((a, b) => a.at - b.at)) h.run();
    }
    this.moveHand(dt);
    this.moveGecko(dt);
    if (this.chain.n && this.time > this.chain.until) {
      if (this.chain.n >= 4) this.emit({ type: 'chainEnd', n: this.chain.n });
      this.chain.n = 0;
    }
  }

  private runWave(dt: number) {
    if (this.phase === 'break') {
      if (this.waiting) return;
      this.countdown -= dt;
      if (this.countdown <= 0) this.startWave();
      return;
    }
    while (this.spawns.length && this.spawns[0].at <= this.time) {
      const s = this.spawns.shift()!;
      this.spawn(s.kind, s.gate, s.fallen);
    }
    if (this.time >= this.guestAt) {
      this.guestAt = Infinity;
      this.invite(this.plan(this.wave).guest!);
    }
    if (!this.spawns.length && !this.ants.length && !this.hand && this.guestAt === Infinity) this.endWave();
  }

  private startWave() {
    this.phase = 'wave';
    this.waiting = false;
    this.wave++;
    const plan = this.plan(this.wave);
    for (const g of plan.groups) {
      for (let i = 0; i < g.count; i++) this.spawns.push({ at: this.time + g.at + i * g.gap, kind: g.kind, gate: g.gate });
    }
    this.spawns.sort((a, b) => a.at - b.at);
    this.guestAt = plan.guest ? this.time + 4 : Infinity;
    this.diners.clear();
    for (const item of this.items) if (item.kind === 'sugar') item.bites = this.tier(item).damage!;
    this.emit({ type: 'wave', n: this.wave, guest: plan.guest });
  }

  private endWave() {
    const bonus = 10 + this.wave * 2;
    this.coins += bonus;
    // 沒有螞蟻了，掉在桌上的自己收回來
    for (const c of [...this.crumbs]) this.putBack(c, true);
    this.phase = 'break';
    this.countdown = BREAK_SECONDS;
    if (this.gecko && this.gecko.state !== 'leave') this.gecko.state = 'leave';
    this.emit({ type: 'clear', n: this.wave, bonus });
  }

  // ── 螞蟻 ──

  spawn(kind: AntKind, gate: number, fallen?: Ant): Ant {
    const g = this.layout.gates[gate];
    const def = ANTS[kind];
    const side = this.rng.range(-9, 9);
    const max = fallen?.max ?? def.hp * toughness(Math.max(this.wave, 1));
    const ant: Ant = {
      id: this.ids++, kind, gate, state: 'in', hp: fallen?.hp ?? max, max,
      x: g.x - g.n.y * side, y: g.y + g.n.x * side, px: 0, py: 0,
      a: Math.atan2(-g.n.y, -g.n.x), vx: 0, vy: 0, wetUntil: 0, puddle: 0, burnUntil: 0, burnDps: 0, wetBy: 0, litBy: 0, fannedBy: 0,
      timer: 0, target: -1, fedUntil: 0, carry: [], walked: this.rng.range(0, 40), flying: false,
      // 每摔一次就更吹不動，不然一隻螞蟻配一台電風扇可以玩到天荒地老
      helmet: !!fallen, loose: fallen ? fallen.loose * 0.5 : 1,
    };
    ant.px = ant.x;
    ant.py = ant.y;
    this.ants.push(ant);
    return ant;
  }

  private moveAnts(dt: number) {
    const { w, h, gates } = this.layout;
    const soys = this.items.filter((i) => i.kind === 'soy' && this.time >= i.offUntil);
    const solids = [...this.props(), ...this.items.map((i) => ({ x: i.x, y: i.y, r: ITEMS[i.kind].body }))];
    for (const ant of [...this.ants]) {
      const def = ANTS[ant.kind];
      ant.px = ant.x;
      ant.py = ant.y;

      // 腳下
      let slow = 1;
      ant.puddle = 0;
      if (!ant.flying) {
        for (const s of soys) {
          if (dist(ant, s) > this.tier(s).range) continue;
          const f = SOY_SLOW[s.level];
          if (f < slow) {
            slow = f;
            ant.puddle = s.id;
          }
        }
        if (ant.puddle) {
          ant.wetUntil = this.time + WET_SECONDS;
          ant.wetBy = ant.puddle;
        }
        if (ant.kind === 'roach') slow = (1 + slow) / 2;
      }

      let speed = def.speed * slow;
      if (this.time < ant.burnUntil && !ant.puddle) speed *= BURN.panic;
      if (ant.carry.length) speed *= 0.82;
      if (ant.kind === 'roach' && !ant.flying) {
        // 跑一下、停一下，停的時候最好打
        speed = (this.time * 0.85 + ant.id * 0.37) % 1 < 0.5 ? speed : 0;
      }

      const goal = this.decide(ant, dt);
      if (goal && speed > 0) {
        const want = Math.atan2(goal.y - ant.y, goal.x - ant.x);
        ant.a += turn(ant.a, want) * Math.min(1, dt * (ant.kind === 'roach' ? 12 : 8));
        // 轉彎還沒轉過去就先走慢一點，才不會繞圈圈追不到
        const facing = Math.max(Math.cos(turn(ant.a, want)), 0.15);
        ant.x += Math.cos(ant.a) * speed * facing * dt;
        ant.y += Math.sin(ant.a) * speed * facing * dt;
        ant.walked += speed * dt;
      }

      if (ant.vx || ant.vy) {
        ant.x += ant.vx * dt;
        ant.y += ant.vy * dt;
        const keep = Math.exp(-5 * dt);
        ant.vx *= keep;
        ant.vy *= keep;
        if (Math.hypot(ant.vx, ant.vy) < 12) ant.vx = ant.vy = 0;
      }
      if (ant.state === 'out' && dist(ant, gates[ant.gate]) < 16) {
        this.leave(ant);
        continue;
      }
      if (ant.flying) continue;
      if (ant.kind === 'roach') this.bump(ant);

      for (const s of solids) {
        const r = s.r + def.r * 0.7;
        const dx = ant.x - s.x;
        const dy = ant.y - s.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r || d2 === 0) continue;
        const d = Math.sqrt(d2);
        ant.x = s.x + (dx / d) * r;
        ant.y = s.y + (dy / d) * r;
      }
      // 靠近你的這一側沒有桌邊，桌子一直延伸到放東西的地方
      if ((ant.vx || ant.vy) && (ant.x < -EDGE || ant.y < -EDGE || ant.x > w + EDGE)) {
        this.fall(ant);
        continue;
      }
      if (!ant.vx && !ant.vy) {
        ant.x = Math.min(Math.max(ant.x, 0), w);
        ant.y = Math.max(ant.y, 0);
      }
      ant.y = Math.min(ant.y, h);
    }
  }

  /** 蟑螂擦過去，站著的東西就倒了 */
  private bump(roach: Ant) {
    for (const item of this.items) {
      if (item.kind === 'soy' || item.kind === 'sugar' || item.kind === 'chili' || this.time < item.offUntil) continue;
      if (dist(item, roach) > ITEMS[item.kind].body + ANTS.roach.r + 6) continue;
      item.toppled = true;
      item.offUntil = this.time + 4;
      this.emit({ type: 'topple', item });
    }
  }

  /** 決定這一步要走去哪；null 是站著不動 */
  private decide(ant: Ant, dt: number): Point | null {
    const { cake } = this.layout;
    const greedy = ANTS[ant.kind].bite;

    if (ant.state === 'bite') {
      ant.timer -= dt;
      if (ant.timer > 0) return null;
      const piece = this.cake[ant.target];
      if (piece?.state === 'cake') {
        piece.state = 'carried';
        ant.carry.push(piece.id);
        this.emit({ type: 'bite', at: { x: ant.x, y: ant.y }, piece });
        this.checkOver();
      }
      const more = ant.carry.length < greedy ? this.nearestPiece(ant) : null;
      if (more) {
        ant.target = more.id;
        ant.timer = ANTS[ant.kind].biteSeconds * 0.4;
        return null;
      }
      ant.state = ant.carry.length ? 'out' : 'in';
      ant.flying = false;
    }

    if (ant.state === 'nibble') {
      ant.timer -= dt;
      const sugar = this.item(ant.target);
      if (sugar && sugar.bites > 0 && ant.timer > 0) return null;
      if (sugar && sugar.bites > 0) {
        sugar.bites--;
        this.emit({ type: 'nibble', ant, item: sugar });
      }
      ant.state = 'in';
      ant.fedUntil = this.time + 25;
    }

    if (ant.state === 'lured') {
      const sugar = this.item(ant.target);
      ant.timer -= dt;
      if (sugar && sugar.bites > 0 && ant.timer > 0) {
        if (dist(ant, sugar) > ITEMS.sugar.body + 11) return sugar;
        ant.state = 'nibble';
        ant.timer = NIBBLE_SECONDS;
        return null;
      }
      ant.state = 'in';
      ant.fedUntil = this.time + 3;
    }

    if (ant.state === 'fetch') {
      const crumb = this.crumbs.find((c) => c.id === ant.target);
      if (crumb) {
        if (dist(ant, crumb) > 9) return crumb;
        this.crumbs = this.crumbs.filter((c) => c !== crumb);
        this.cake[crumb.id].state = 'carried';
        ant.carry.push(crumb.id);
        this.emit({ type: 'pickup', ant });
        ant.state = 'out';
      } else ant.state = ant.carry.length ? 'out' : 'in';
    }

    if (ant.state === 'out') {
      if (ant.flying) return this.layout.gates[ant.gate];
      return this.nav.next(ant.gate + 1, ant.x, ant.y);
    }

    // 往蛋糕走的路上：先看有沒有掉在桌上的屑，再看有沒有糖
    if (!ant.flying) {
      const near = this.nearestCrumb(ant, this.cakeLeft ? 46 : Infinity);
      if (near) {
        ant.state = 'fetch';
        ant.target = near.id;
        return near;
      }
      if (this.time >= ant.fedUntil && (ant.kind === 'worker' || ant.kind === 'fire')) {
        for (const s of this.items) {
          if (s.kind !== 'sugar' || s.bites <= 0 || this.time < s.offUntil || dist(ant, s) > this.tier(s).range) continue;
          let eating = 0;
          for (const o of this.ants) if ((o.state === 'lured' || o.state === 'nibble') && o.target === s.id) eating++;
          if (eating >= Math.min(s.bites, 14)) continue;
          ant.state = 'lured';
          ant.target = s.id;
          ant.timer = 5;
          return s;
        }
      }
    }
    const away = dist(ant, cake);
    if (away > cake.r + 26) return ant.flying ? cake : this.nav.next(0, ant.x, ant.y);
    const piece = this.nearestPiece(ant);
    if (!piece) {
      // 盤子空了
      if (away > cake.r) return cake;
      ant.state = 'out';
      return this.nav.next(ant.gate + 1, ant.x, ant.y);
    }
    if (dist(ant, piece) > 15 + ANTS[ant.kind].r * 0.6) return piece;
    ant.state = 'bite';
    ant.target = piece.id;
    ant.timer = ANTS[ant.kind].biteSeconds;
    return null;
  }

  private nearestPiece(at: Point): Piece | null {
    let best: Piece | null = null;
    let bestD = Infinity;
    for (const p of this.cake) {
      if (p.state !== 'cake') continue;
      const d = dist(p, at);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  private nearestCrumb(at: Point, within: number): Crumb | null {
    let best: Crumb | null = null;
    for (const c of this.crumbs) if (dist(c, at) < (best ? dist(best, at) : within)) best = c;
    return best;
  }

  /** 擠在一起時互相推開，黏住的那一灘才會鋪滿而不是疊成一點 */
  private spread() {
    const ants = this.ants;
    const cell = 18;
    const grid = new Map<number, Ant[]>();
    for (const a of ants) {
      if (a.flying || a.kind === 'roach') continue;
      const key = Math.floor(a.x / cell) * 997 + Math.floor(a.y / cell);
      const list = grid.get(key);
      if (list) list.push(a);
      else grid.set(key, [a]);
    }
    const push = (a: Ant, b: Ant) => {
      const min = (ANTS[a.kind].r + ANTS[b.kind].r) * 0.92;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) return;
      const d = Math.sqrt(d2) || 0.01;
      const f = ((min - d) / d) * 0.08;
      const still = (s: Ant) => s.state === 'bite' || s.state === 'nibble';
      if (!still(a)) {
        a.x -= dx * f;
        a.y -= dy * f;
      }
      if (!still(b)) {
        b.x += dx * f;
        b.y += dy * f;
      }
    };
    for (const [key, list] of grid) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) push(list[i], list[j]);
      for (const other of [1, 997, 998, 996]) {
        const next = grid.get(key + other);
        if (next) for (const a of list) for (const b of next) push(a, b);
      }
    }
  }

  private burn(dt: number) {
    for (const ant of [...this.ants]) {
      if (this.time >= ant.burnUntil) continue;
      const wet = this.time < ant.wetUntil;
      const sugar = this.seat(ant);
      if (wet) this.serve('sizzle', ant, ant.litBy, ant.wetBy);
      if (sugar) this.serve('hotpot', ant, ant.litBy, sugar);
      if (ant.fannedBy) this.serve('bellows', ant, ant.litBy, ant.fannedBy);
      this.hurt(ant, ant.burnDps * (wet ? WET_BONUS.burn : 1) * (ant.fannedBy ? BELLOWS.heat : 1) * (sugar ? FEAST.burn : 1) * dt, 'burn', false);
      if (ant.hp <= 0) continue;
      // 一隻傳一隻
      for (const other of this.ants) {
        if (other.burnUntil > 0 && this.time < other.burnUntil + 1.5) continue;
        if (dist(ant, other) < (ant.fannedBy ? BELLOWS.reach : BURN.reach) + ANTS[other.kind].r * 0.5) this.ignite(other, ant.burnDps, BURN.seconds * 0.8, ant.litBy, ant.fannedBy);
      }
    }
  }

  private ignite(ant: Ant, dps: number, seconds: number, litBy: number, fannedBy = 0) {
    if (ant.kind === 'fire' || ant.flying) return;
    ant.burnUntil = this.time + seconds;
    ant.burnDps = dps;
    ant.litBy = litBy;
    ant.fannedBy = fannedBy;
    this.emit({ type: 'ignite', ant });
  }

  private hurt(ant: Ant, damage: number, cause: Cause, armored = true) {
    if (ant.hp <= 0) return;
    ant.hp -= armored ? Math.max(damage - ANTS[ant.kind].armor, damage * 0.3) : damage;
    if (ant.hp <= 0) this.kill(ant, cause);
    else if (ant.kind === 'roach' && !ant.flying && ant.hp < ant.max * 0.4 && ant.state !== 'bite') {
      // 每個人都知道這件事會發生
      ant.flying = true;
      ant.state = ant.carry.length ? 'out' : 'in';
      ant.burnUntil = 0;
      this.emit({ type: 'takeoff', ant });
    }
  }

  private kill(ant: Ant, cause: Cause) {
    this.ants = this.ants.filter((a) => a !== ant);
    ant.carry.forEach((id, i) => this.drop(id, ant.x + (i ? this.rng.range(-14, 14) : 0), ant.y + (i ? this.rng.range(-14, 14) : 0)));
    ant.carry = [];
    this.stats.kills++;
    const coins = cause === 'gecko' ? 0 : ANTS[ant.kind].coins;
    this.coins += coins;
    this.emit({ type: 'die', ant, cause, coins });
    if (cause === 'gecko') return;
    const c = this.chain;
    c.n = this.time <= c.until ? c.n + 1 : 1;
    c.until = this.time + CHAIN_SECONDS;
    this.stats.bestChain = Math.max(this.stats.bestChain, c.n);
    if (c.n >= 4) {
      const bonus = c.n >= 6 && c.n % 3 === 0 ? 1 : 0;
      this.coins += bonus;
      this.emit({ type: 'chain', n: c.n, at: { x: ant.x, y: ant.y }, bonus });
    }
  }

  private fall(ant: Ant) {
    this.ants = this.ants.filter((a) => a !== ant);
    const { w, h } = this.layout;
    for (const id of ant.carry) this.drop(id, Math.min(Math.max(ant.x, 14), w - 14), Math.min(Math.max(ant.y, 14), h - 14));
    ant.carry = [];
    // 螞蟻從多高掉下去都摔不死，只是下次會戴安全帽
    this.spawns.push({ at: this.time + FALL_SECONDS, kind: ant.kind, gate: ant.gate, fallen: ant });
    this.spawns.sort((a, b) => a.at - b.at);
    this.emit({ type: 'fall', ant });
  }

  private leave(ant: Ant) {
    this.ants = this.ants.filter((a) => a !== ant);
    for (const id of ant.carry) this.cake[id].state = 'gone';
    if (ant.carry.length) this.emit({ type: 'steal', at: { x: ant.x, y: ant.y }, count: ant.carry.length });
    this.checkOver();
  }

  private drop(id: number, x: number, y: number) {
    this.cake[id].state = 'table';
    this.crumbs.push({ id, x, y });
    this.emit({ type: 'drop', at: { x, y }, piece: id });
  }

  private putBack(c: Crumb, auto: boolean) {
    this.crumbs = this.crumbs.filter((o) => o !== c);
    this.cake[c.id].state = 'cake';
    this.emit({ type: 'rescue', at: { x: c.x, y: c.y }, piece: this.cake[c.id], auto });
  }

  private checkOver() {
    if (this.phase !== 'over' && this.cake.every((p) => p.state === 'gone')) {
      this.phase = 'over';
      this.emit({ type: 'over', wave: this.wave });
    }
  }

  // ── 桌上的東西 ──

  private act(item: Item, dt: number) {
    if (this.time < item.offUntil) return;
    if (item.toppled) {
      item.toppled = false;
      this.emit({ type: 'ready', item });
    }
    if (item.kind === 'soy' || item.kind === 'sugar') return;
    const tier = this.tier(item);
    if (item.kind === 'chili') {
      for (const ant of this.ants) {
        if (this.time < ant.burnUntil - 0.5 || dist(ant, item) > tier.range + ANTS[ant.kind].r * 0.5) continue;
        this.ignite(ant, tier.damage!, BURN.seconds, item.id);
      }
      return;
    }

    if (item.cool > 0) {
      item.cool -= dt;
      if (item.cool > 0) return;
      if (item.kind === 'zapper') this.emit({ type: 'charge', item });
    }
    if (item.kind === 'salt') this.shakeSalt(item);
    else if (item.kind === 'fan') this.blow(item);
    else this.zap(item);
  }

  private shakeSalt(item: Item) {
    const { range, damage, every } = this.tier(item);
    let target: Ant | null = null;
    let best = Infinity;
    for (const ant of this.ants) {
      if (dist(ant, item) > range) continue;
      // 先打扛著蛋糕的，再打最靠近蛋糕的
      const score = dist(ant, this.layout.cake) - (ant.carry.length ? 2000 : 0);
      if (score < best) {
        best = score;
        target = ant;
      }
    }
    if (!target) return;
    item.cool = every!;
    // 抓一點提前量，不然永遠灑在牠屁股後面
    const lead = 0.24;
    const at = {
      x: target.x + ((target.x - target.px) / STEP) * lead,
      y: target.y + ((target.y - target.py) / STEP) * lead,
    };
    this.emit({ type: 'salt', item, to: at });
    this.hits.push({
      at: this.time + lead,
      run: () => {
        const splash = SALT_SPLASH + item.level * 4;
        for (const ant of [...this.ants]) {
          if (dist(ant, at) > splash + ANTS[ant.kind].r) continue;
          const soaked = this.time < ant.wetUntil;
          if (soaked) this.serve('pickle', ant, item.id, ant.wetBy);
          this.hurt(ant, damage! * (soaked ? WET_BONUS.salt : 1), 'salt');
        }
        this.emit({ type: 'saltHit', at, r: splash });
      },
    });
  }

  private zap(item: Item) {
    const { range, damage, every } = this.tier(item);
    const reach = this.ants.filter((a) => dist(a, item) < range + ANTS[a.kind].r);
    const h = this.hand;
    if (h && h.state !== 'warn' && h.state !== 'back' && toSegment(item, h.from, h) < range) {
      item.cool = every!;
      this.emit({ type: 'zap', from: item, to: { x: h.x, y: h.y }, n: 0, total: 1, wet: false, item, ant: 0 });
      this.slap(h.x, h.y, 3);
      return;
    }
    if (!reach.length) {
      item.eager = -1;
      return;
    }
    if (!this.patient(item, reach.length, PATIENCE.zapper)) return;
    item.cool = every!;

    const group = (a: Ant) => (a.puddle ? this.puddles.get(a.puddle)! : 0);
    const wet = (a: Ant) => this.time < a.wetUntil;
    // 誰圍著哪一份糖
    const seat = new Map<Ant, number>();
    for (const a of this.ants) {
      const at = this.seat(a);
      if (at) seat.set(a, at);
    }
    const tied = (a: Ant, b: Ant) => (!!a.puddle && group(a) === group(b)) || (seat.has(a) && seat.get(a) === seat.get(b));
    let first = reach[0];
    let bestScore = -1;
    for (const a of reach) {
      let score = 0;
      for (const o of this.ants) if (tied(a, o) || dist(a, o) < ARC.reach) score++;
      if (score > bestScore || (score === bestScore && dist(a, item) < dist(first, item))) {
        bestScore = score;
        first = a;
      }
    }

    // 從第一隻開始往外長：同一灘醬油整灘都通，濕的跳得遠，乾的只能跳幾次
    const links: { ant: Ant; from: Point }[] = [{ ant: first, from: item }];
    const left = new Set(this.ants.filter((a) => a !== first));
    let jumps = ARC.jumps[item.level];
    const near = new Map<Ant, { d: number; from: Ant }>();
    const offer = (from: Ant) => {
      for (const a of left) {
        const d = dist(a, from);
        const free = tied(a, from) || (wet(a) && wet(from) && d < ARC.reach * 1.8);
        if (!free && d > ARC.reach) continue;
        const cost = free ? d : d + 1000;
        const seen = near.get(a);
        if (!seen || cost < seen.d) near.set(a, { d: cost, from });
      }
    };
    offer(first);
    while (near.size) {
      let pick: Ant | null = null;
      for (const [a, o] of near) if (!pick || o.d < near.get(pick)!.d) pick = a;
      const o = near.get(pick!)!;
      near.delete(pick!);
      if (o.d >= 1000 && jumps-- <= 0) break;
      left.delete(pick!);
      links.push({ ant: pick!, from: o.from });
      offer(pick!);
    }

    const hop = Math.min(HOP_SECONDS, 1.1 / links.length);
    const guests = links.filter((l) => seat.has(l.ant)).length;
    links.forEach(({ ant, from }, n) => {
      const start = { x: from.x, y: from.y };
      this.hits.push({
        at: this.time + n * hop,
        run: () => {
          if (ant.hp <= 0 || !this.ants.includes(ant)) return;
          const isWet = wet(ant);
          this.emit({ type: 'zap', from: n ? start : item, to: { x: ant.x, y: ant.y }, n, total: links.length, wet: isWet, item, ant: ant.id });
          if (ant.puddle) this.serve('conduct', ant, item.id, ant.puddle);
          if (seat.has(ant)) this.serve('trap', ant, item.id, seat.get(ant)!);
          this.hurt(ant, damage! * Math.max(isWet ? WET_BONUS.zap : 1, seat.has(ant) ? FEAST.zap : 1), 'zap');
        },
      });
    });
    const lit = links.flatMap(({ ant }) => [ant.puddle, guests >= 3 ? (seat.get(ant) ?? 0) : 0]).filter(Boolean);
    if (lit.length) this.emit({ type: 'live', items: [...new Set(lit)], total: links.length });
  }

  /** 圍著哪一份糖，0 是沒有 */
  private seat(ant: Ant): number {
    if (ant.state !== 'nibble' && ant.state !== 'lured') return 0;
    const sugar = this.item(ant.target);
    return sugar && dist(ant, sugar) < ITEMS.sugar.body + FEAST.near ? sugar.id : 0;
  }

  /** 範圍裡有 n 隻了，該出手了嗎 */
  private patient(item: Item, n: number, limit: number): boolean {
    if (item.eager < 0) item.eager = this.time;
    const waited = this.time - item.eager;
    if (waited < limit && !(n >= PATIENCE.crowd && waited > 0.35)) return false;
    item.eager = -1;
    return true;
  }

  private blow(item: Item) {
    const { range, damage, every } = this.tier(item);
    const inside = this.ants.filter((a) => !a.flying && inCone(item, a, range));
    if (!inside.length) {
      // 風口空一下不重算，不然螞蟻零零星星走過去，永遠等不到出手
      if (this.time - item.eager > PATIENCE.fan * 2) item.eager = -1;
      return;
    }
    const source = this.items.find((o) => o.kind === 'chili' && this.time >= o.offUntil && (dist(item, o) < BELLOWS.near || inCone(item, o, range)));
    // 有火可以搧才等人多；沒有火就是把牠們吹走，越早越好
    if (source && !this.patient(item, inside.length, PATIENCE.fan)) return;
    item.cool = every!;
    // 沒有辣椒，但有螞蟻已經著火，一樣吹得旺
    const torch = source ? undefined : inside.find((a) => this.time < a.burnUntil);
    const [dps, litBy] = source ? [this.tier(source).damage!, source.id] : torch ? [torch.burnDps, torch.litBy] : [0, 0];
    for (const ant of inside) {
      const d = dist(ant, item);
      const push = damage! * ANTS[ant.kind].light * (ant.puddle ? 0.4 : 1) * ant.loose * (1 - (d / range) * 0.45) * 5;
      ant.loose *= 0.8;
      ant.vx += Math.cos(item.angle) * push;
      ant.vy += Math.sin(item.angle) * push;
      if (ant.state !== 'bite' || ant.carry.length) {
        for (const id of ant.carry) this.drop(id, ant.x, ant.y);
        ant.carry = [];
      }
      ant.state = 'in';
      if (litBy) this.ignite(ant, dps, BURN.seconds, litBy, item.id);
    }
    this.emit({ type: 'gust', item, fire: !!litBy });
  }

  /**
   * 這隻螞蟻吃到了一道菜（真的多受了傷）。同一波累計到 SERVING 隻就蓋章。
   * 不要求同時：東西擺得越好牠們死得越快，桌上反而湊不到三隻活的。
   */
  private serve(id: RecipeId, ant: Ant, a: number, b: number) {
    this.onServe?.(id, ant, [a, b]);
    let diners = this.diners.get(id);
    if (!diners) this.diners.set(id, (diners = new Set()));
    diners.add(ant.id);
    if (diners.size < SERVING || this.time < (this.recipeAt.get(id) ?? -Infinity)) return;
    diners.clear();
    this.recipeAt.set(id, this.time + 8);
    this.stats.recipes.add(id);
    this.emit({ type: 'recipe', id, at: { x: ant.x, y: ant.y } });
  }

  // ── 客人 ──

  invite(kind: GuestKind) {
    const { w, h, cake, gates } = this.layout;
    if (kind === 'roach') {
      this.slippers++;
      const gate = this.rng.pick(this.activeGates());
      const ant = this.spawn('roach', gate);
      this.emit({ type: 'guest', kind, at: { x: ant.x, y: ant.y } });
      if (this.wave > 15) this.spawn('roach', this.rng.pick(this.activeGates()));
    } else if (kind === 'hand') {
      // 從離蛋糕最近的那個側邊伸進來（下面是你自己坐的位置）
      const sides = [
        { x: w + 30, y: cake.y - 40 },
        { x: -30, y: cake.y - 40 },
        { x: cake.x + 60, y: -30 },
      ];
      const from = sides.reduce((a, b) => (dist(b, cake) < dist(a, cake) ? b : a));
      this.hand = { ...from, from, state: 'warn', timer: HAND.warn, reach: 0, hp: HAND.hp + Math.floor(this.wave / 6), carry: [] };
      this.emit({ type: 'guest', kind, at: from });
    } else {
      const gate = gates[this.activeGates()[0]];
      const trail = this.nav.trail(0, gate, 10, cake.r);
      const mid = trail[Math.floor(trail.length * 0.5)];
      const side = cake.y > h / 2 ? -1 : 1;
      const spot = { x: Math.min(Math.max(mid.x + 10, 60), w - 60), y: Math.min(Math.max(mid.y + side * 62, 40), h - 40) };
      const from = spot.x < w / 2 ? { x: -60, y: spot.y + 40 } : { x: w + 60, y: spot.y - 40 };
      this.gecko = { ...from, from, spot, a: Math.atan2(spot.y - from.y, spot.x - from.x), state: 'enter', timer: GECKO.sit, cool: 1, walked: 0, eaten: 0 };
      this.emit({ type: 'guest', kind, at: from });
    }
  }

  private moveHand(dt: number) {
    const h = this.hand;
    if (!h) return;
    h.timer -= dt;
    const goal = this.nearestPiece(h) ?? this.layout.cake;
    if (h.state === 'warn' && h.timer <= 0) h.state = 'reach';
    else if (h.state === 'reach') {
      h.reach = Math.min(h.reach + dt / HAND.reach, 1);
      if (h.reach >= 1) {
        h.state = 'grab';
        h.timer = HAND.grab;
      }
    } else if (h.state === 'grab' && h.timer <= 0) {
      for (let i = 0; i < HAND.take; i++) {
        const p = this.nearestPiece(h);
        if (!p) break;
        p.state = 'carried';
        h.carry.push(p.id);
        this.emit({ type: 'bite', at: { x: p.x, y: p.y }, piece: p });
      }
      h.state = 'back';
      h.timer = HAND.back;
    } else if (h.state === 'back') {
      h.reach = Math.max(h.reach - dt / HAND.back, 0);
      if (h.reach <= 0) {
        for (const id of h.carry) this.cake[id].state = 'gone';
        if (h.carry.length) this.emit({ type: 'steal', at: h.from, count: h.carry.length });
        this.hand = null;
        this.checkOver();
        return;
      }
    }
    const t = h.reach * h.reach * (3 - 2 * h.reach);
    const aim = h.state === 'back' ? this.layout.cake : goal;
    h.x = h.from.x + (aim.x - h.from.x) * t;
    h.y = h.from.y + (aim.y - h.from.y) * t;
  }

  private moveGecko(dt: number) {
    const g = this.gecko;
    if (!g) return;
    if (g.state === 'sit') {
      g.timer -= dt;
      g.cool -= dt;
      if (g.cool <= 0) {
        const prey = this.ants
          .filter((a) => dist(a, g) < GECKO.range + 20 * Number(a.kind === 'roach'))
          .sort((a, b) => dist(a, g) - dist(b, g))[0];
        if (prey) {
          g.cool = GECKO.every;
          g.a += turn(g.a, Math.atan2(prey.y - g.y, prey.x - g.x)) * 0.7;
          g.eaten++;
          this.emit({ type: 'tongue', gecko: g, to: { x: prey.x, y: prey.y } });
          this.hurt(prey, prey.kind === 'roach' ? prey.max * 0.3 : prey.max, 'gecko', false);
        }
      }
      if (g.timer <= 0) g.state = 'leave';
      return;
    }
    const goal = g.state === 'enter' ? g.spot : g.from;
    const d = dist(g, goal);
    if (d < 4) {
      if (g.state === 'leave') this.gecko = null;
      else g.state = 'sit';
      return;
    }
    // 壁虎也是衝一下停一下
    const speed = GECKO.speed * ((this.time * 1.6) % 1 < 0.6 ? 1.5 : 0.1);
    g.a += turn(g.a, Math.atan2(goal.y - g.y, goal.x - g.x)) * Math.min(1, dt * 10);
    g.x += ((goal.x - g.x) / d) * Math.min(speed * dt, d);
    g.y += ((goal.y - g.y) / d) * Math.min(speed * dt, d);
    g.walked += speed * dt;
  }

  // ── 內部 ──

  item(id: number): Item | undefined {
    return this.items.find((i) => i.id === id);
  }

  props(): Disc[] {
    return [this.layout.props.cup, ...this.layout.props.remote];
  }

  private navWith(items: (Point & { kind: ItemKind })[]): Nav {
    const { w, h, cake, gates } = this.layout;
    return new Nav(w, h, [cake, ...gates], [...this.props(), ...items.map((i) => ({ x: i.x, y: i.y, r: ITEMS[i.kind].body }))]);
  }

  private rearranged() {
    this.nav = this.navWith(this.items);
    const soys = this.items.filter((i) => i.kind === 'soy');
    this.puddles.clear();
    for (const s of soys) this.puddles.set(s.id, s.id);
    for (const a of soys) {
      for (const b of soys) {
        if (a.id >= b.id || dist(a, b) > this.tier(a).range + this.tier(b).range - 10) continue;
        const [from, to] = [this.puddles.get(b.id)!, this.puddles.get(a.id)!];
        if (from !== to) for (const [id, g] of this.puddles) if (g === from) this.puddles.set(id, to);
      }
    }
  }

  private away(x: number, y: number): number {
    return Math.atan2(y - this.layout.cake.y, x - this.layout.cake.x);
  }

  private emit(e: GameEvent) {
    this.events.push(e);
  }
}

function inCone(item: Item, at: Point, range: number): boolean {
  const d = dist(item, at);
  return d < range && d > 1 && Math.abs(turn(item.angle, Math.atan2(at.y - item.y, at.x - item.x))) < FAN_HALF_ANGLE + 14 / d;
}

/** 點到線段的距離 */
function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0), 1);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** 切成 30 塊：外圈 16、中圈 10、中間 4 */
export function bakeCake({ x, y, r }: Disc): Piece[] {
  const rings = [
    { n: 16, r0: 0.66, r1: 1, turn: 0 },
    { n: 10, r0: 0.32, r1: 0.66, turn: 0.2 },
    { n: 4, r0: 0, r1: 0.32, turn: 0.5 },
  ];
  const out: Piece[] = [];
  rings.forEach((ring, i) => {
    for (let k = 0; k < ring.n; k++) {
      const a0 = (k / ring.n) * TAU + ring.turn;
      const a1 = ((k + 1) / ring.n) * TAU + ring.turn;
      const mid = (a0 + a1) / 2;
      const rm = ((ring.r0 + ring.r1) / 2) * r;
      out.push({
        id: out.length, ring: i, a0, a1, r0: ring.r0 * r, r1: ring.r1 * r,
        x: x + Math.cos(mid) * rm, y: y + Math.sin(mid) * rm, state: 'cake',
      });
    }
  });
  return out;
}
