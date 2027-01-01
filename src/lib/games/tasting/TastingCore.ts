/**
 * 《我看看就好》的規則：純邏輯，不碰畫面，一步固定 1/60 秒，同一個 seed 完全一樣。
 *
 * 店員只有在走到一格正中央時，才決定「下一格」要往哪轉；決定了就不改，也不准掉頭。
 * 被騙與四招都在做決定的那一刻判斷：同一個路口，如果瞄準的是你本人，他會不會走另一邊。
 */
import { GameCore, type StepResult } from '../core/GameCore';
import { createRng, type Rng } from '@/lib/kit/rng';
import { back, CLERKS, FLOORS, gridOf, type Grid } from './maps';
import { aim, forecast, pick, type Mate } from './orders';
import { DUTY, paceOf, RULES, TICKS, type Pace } from './rules';
import { STEP, type Clerk, type ClerkId, type Dir, type Floor, type GameEvent, type Order, type PlayFrame, type Scene, type Spot, type TrickId } from './types';

/** 正式關卡裡每個人的口令 */
export const ORDERS: Record<ClerkId, Order> = { jerky: 'chase', mochi: 'ahead', milk: 'flank', orange: 'shy' };

/** 換邊那一幕的派工單；沒寫到的人就是請假 */
export type Duty = Partial<Record<ClerkId, Order>>;

export interface TastingConfig {
  seed?: number;
  /** 從第幾層開始（0 起算）；樓管那一幕也用它選樓層 */
  level?: number;
  /** 給了就是「換你當樓管」：沒有折價券、沒有顧攤、客人只有一條命 */
  duty?: Duty;
}

/** 在場上的格子裡，還是在服務台裡（排隊、走下去、走上來） */
type Room = 'floor' | 'wait' | 'down' | 'up';

interface Staff extends Clerk {
  room: Room;
  /** 剛走過的那格，正往 dir 的下一格走，走了 go（0～1） */
  cell: number;
  go: number;
  /** 走到下一格之後要往哪轉，已經決定好了 */
  out: Dir;
  /** 在服務台還要等幾步 */
  wait: number;
  /** 這張折價券已經殺過他的價，不會再被嚇到 */
  dealt: boolean;
}

const SCENES: readonly Scene[] = ['day', 'sale', 'closing'];
const ticks = (seconds: number) => Math.round(seconds * TICKS);
/** 離你太遠的走錯路不算「被騙」，看的人感覺不到 */
const NOTICE = 10;
/** 迎面走向他，多近才算一招 */
const FACING = 6;
/** 同一招隔多久才再報一次 */
const TRICK_GAP = ticks(4);

export class TastingCore extends GameCore<PlayFrame, Dir | null> {
  readonly duty: Duty | null;
  /** 沒給就抽一個，之後 reset() 會重來同一局 */
  seed: number;
  floor!: Floor;
  /** 現在這層的節奏數字 */
  pace!: Pace;
  private readonly firstLevel: number;
  private rng!: Rng;
  private grid!: Grid;
  /** 活的狀態：每一步直接改。target／via／path 在這裡是舊的，要看請拿 getState() */
  private live!: Omit<PlayFrame, 'clerks'> & { clerks: Staff[] };
  /** 大家現在站哪一格，給口令看 */
  private mates: Mate[] = [];
  private events: GameEvent[] = [];
  private snap: PlayFrame | null = null;

  private ready = 0;
  private want: Dir | null = null;
  private wantLeft = 0;
  /** 站著等第一次按鍵 */
  private idle = true;
  private chew = 0;
  private bite = 0;
  private haggle = 0;
  private deals = 0;
  private shift = 0;
  private shiftLeft = 0;
  private specials = 0;
  private specialLeft = 0;
  /** 你最近踩過的格子，最後一個是現在 */
  private trail: number[] = [];
  private train = 0;
  private lastTrick: Partial<Record<TrickId, number>> = {};

  constructor(config: TastingConfig = {}) {
    super({ ...config });
    this.seed = config.seed ?? Math.floor(Math.random() * 2 ** 32);
    this.duty = config.duty ?? null;
    this.firstLevel = config.level ?? 0;
    this.reset();
  }

  /** 下一次 reset() 起生效 */
  override setSeed(seed: number): void {
    this.seed = seed;
  }

  reset(): PlayFrame {
    this.rng = createRng(this.seed);
    this.currentStep = 0;
    this.snap = null;
    this.live = {
      tick: 0, phase: 'ready', scene: 'day', food: new Uint8Array(0), left: 0, total: 0,
      shopper: { x: 0, y: 0, dir: 1, moving: false, chew: 0, full: 0, bags: 0 },
      clerks: [], haggle: 0, haggleFull: 0, caughtBy: null, special: null, resting: false, level: this.firstLevel, bills: RULES.bills, score: 0,
    };
    this.stock();
    return this.getState();
  }

  /** 走下一步，只回事件、不做快照；大量模擬用這個，畫面用 step() */
  tick(action: Dir | null): GameEvent[] {
    this.events = [];
    this.snap = null;
    const s = this.live;
    if (s.phase !== 'ready' && s.phase !== 'play') return this.events;
    this.currentStep = ++s.tick;
    if (action !== null) {
      this.want = action;
      this.wantLeft = ticks(RULES.memory);
    }
    if (s.phase === 'ready') {
      if (--this.ready <= 0) s.phase = 'play';
      return this.events;
    }
    this.keepTime();
    this.moveShopper();
    this.eat();
    if (this.live.phase === 'play') {
      for (const c of s.clerks) this.moveClerk(c);
      this.meet();
      if (!this.duty) this.watchTrain();
      else if (s.phase === 'play' && ++this.shiftLeft >= ticks(RULES.dutyFor)) {
        s.phase = 'cleared';
        this.events.push({ type: 'cleared' });
      }
    }
    return this.events;
  }

  step(action: Dir | null): StepResult<PlayFrame> {
    const before = this.live.score;
    const events = this.tick(action);
    const observation = this.getState();
    return { observation, reward: observation.score - before, terminated: this.done, truncated: false, info: { events } };
  }

  /** 這一局結束了：錢花完；樓管那一幕則是抓到（caught）或被吃光（cleared） */
  get done(): boolean {
    const { phase } = this.live;
    return phase === 'over' || (!!this.duty && (phase === 'caught' || phase === 'cleared'));
  }

  /** 演完「被攔下」或「清光了」之後叫它，接著站好（ready）或上樓；其他時候叫它沒事 */
  next(): PlayFrame {
    this.snap = null;
    if (!this.done) {
      if (this.live.phase === 'caught') this.lineUp();
      else if (this.live.phase === 'cleared') {
        this.live.level++;
        this.stock();
      }
    }
    return this.getState();
  }

  /** 這一刻的快照：之後不會再變，可以直接存起來回放。food 沒少就是同一個陣列 */
  getState(): PlayFrame {
    return (this.snap ??= {
      ...this.live,
      shopper: { ...this.live.shopper },
      clerks: this.live.clerks.map((c) => this.shoot(c)),
      special: this.live.special && { ...this.live.special },
    });
  }

  /** 活的狀態，不複製，給電腦客人在大量模擬裡看。不要改它，也不要存它 */
  peek(): PlayFrame {
    return this.live;
  }

  private shoot(c: Staff): Clerk {
    const walking = c.room === 'floor' && (c.mood === 'work' || c.mood === 'stall');
    const { target, via } = walking ? this.aimOf(c)
      : { target: c.mood === 'scared' || c.mood === 'counter' ? { x: c.x, y: c.y } : this.grid.spot(this.grid.door), via: null };
    return {
      id: c.id, order: c.order, mood: c.mood, x: c.x, y: c.y, dir: c.dir, target, via,
      path: walking ? forecast(this.grid, c.cell, c.dir, c.out, target) : [],
    };
  }

  // ---- 擺場 ----

  /** 換樓層：重新擺滿試吃 */
  private stock(): void {
    const s = this.live;
    this.floor = FLOORS[s.level % FLOORS.length];
    this.grid = gridOf(this.floor);
    this.pace = this.duty ? DUTY : paceOf(s.level);
    s.scene = SCENES[s.level % SCENES.length];
    s.food = Uint8Array.from(this.floor.rows.join(''), (c) => (c === '.' ? 1 : c === 'o' ? (this.duty ? 1 : 2) : 0));
    s.total = s.left = s.food.reduce((n, f) => n + Number(f > 0), 0);
    s.shopper.full = 0;
    this.specials = 0;
    this.lineUp();
  }

  /** 大家回到起點，吃掉的不會回來 */
  private lineUp(): void {
    const s = this.live;
    const { grid, pace } = this;
    s.phase = 'ready';
    this.ready = ticks(RULES.ready);
    Object.assign(s.shopper, { ...grid.spot(grid.start), dir: 1, moving: false, chew: 0 });
    this.want = null;
    this.idle = true;
    this.chew = this.bite = 0;
    this.haggle = this.deals = 0;
    s.haggle = s.haggleFull = 0;
    s.caughtBy = null;
    s.special = null;
    this.trail = [grid.start];
    this.train = 0;
    this.lastTrick = {};
    this.shift = 0;
    // 樓管那一幕沒有輪替，拿它來數已經逃了多久
    this.shiftLeft = ticks(pace.shifts[0] ?? 0);
    s.resting = pace.shifts.length > 0;

    const staff = CLERKS.filter((id) => !this.duty || this.duty[id]);
    s.clerks = staff.map((id, n) => {
      // 第一個人已經站在門口，其他人排在服務台裡。少了誰就往前遞補，才不會有人永遠比較晚出來
      const seat = grid.seats[(n - 1 + grid.seats.length) % grid.seats.length];
      return {
        id, order: this.duty?.[id] ?? ORDERS[id], mood: 'counter', ...(n ? seat : grid.spot(grid.door)), dir: 1,
        target: seat, via: null, path: [], room: n ? 'wait' : 'floor', cell: grid.door, go: 0, out: 1,
        wait: ticks(this.duty ? pace.out[CLERKS[n]] : pace.out[id]), dealt: false,
      } satisfies Staff;
    });
    this.mates = s.clerks.map((c) => ({ id: c.id, order: c.order, x: c.x, y: c.y }));
    if (s.clerks.length) this.enter(s.clerks[0]);
  }

  // ---- 時間 ----

  private keepTime(): void {
    const s = this.live;
    if (this.haggle > 0) {
      // 殺價時顧攤的時鐘停住
      s.haggle = --this.haggle / TICKS;
      if (this.haggle === ticks(RULES.hurry)) this.events.push({ type: 'hurry' });
      if (!this.haggle) for (const c of s.clerks) if (c.mood === 'scared') c.mood = this.duties();
    } else if (this.shift < this.pace.shifts.length && --this.shiftLeft <= 0) {
      this.shift++;
      this.shiftLeft = ticks(this.pace.shifts[this.shift] ?? 0);
      s.resting = this.shift < this.pace.shifts.length && this.shift % 2 === 0;
      this.events.push({ type: 'turn', to: this.duties() });
      for (const c of s.clerks) {
        if (c.room !== 'floor' || c.mood === 'ask') continue;
        c.mood = this.duties();
        this.turnBack(c);
      }
    }
    if (s.special) {
      s.special.left = --this.specialLeft / TICKS;
      if (this.specialLeft <= 0) {
        this.events.push({ type: 'special-out', at: { x: s.special.x, y: s.special.y }, kind: s.special.kind });
        s.special = null;
      }
    }
    if (this.chew) s.shopper.chew = --this.chew / ticks(RULES.chew);
    if (this.bite) this.bite--;
  }

  /** 沒事的時候該做什麼：出動，或回去顧攤 */
  private duties(): 'work' | 'stall' {
    return this.live.resting ? 'stall' : 'work';
  }

  // ---- 客人 ----

  private moveShopper(): void {
    const p = this.live.shopper;
    const { grid } = this;
    const cell = grid.at(p.x, p.y);
    const cx = Math.round(p.x);
    const cy = Math.round(p.y);
    if (this.want !== null) {
      const past = (p.x - cx) * STEP[p.dir].x + (p.y - cy) * STEP[p.dir].y;
      const turned = this.want === p.dir || this.want === back(p.dir)
        || (grid.next[cell * 4 + this.want] >= 0 && past >= -RULES.cutEarly && past <= RULES.cutLate);
      if (turned) {
        p.dir = this.want;
        this.want = null;
        this.idle = false;
      } else if (--this.wantLeft <= 0) this.want = null;
    }
    p.moving = false;
    if (this.idle) return;
    const step = (this.pace.shopper * (this.bite ? RULES.biteSpeed : 1)) / TICKS;
    const d = STEP[p.dir];
    // 切彎：往新方向走的同時，把歪掉的那一軸拉回走道中間
    const side = d.x ? p.y - cy : p.x - cx;
    if (side) {
      const rest = Math.abs(side) <= step ? 0 : side - Math.sign(side) * step;
      if (d.x) p.y = cy + rest;
      else p.x = cx + rest;
      p.moving = true;
    }
    const past = (p.x - cx) * d.x + (p.y - cy) * d.y;
    if (grid.next[cell * 4 + p.dir] >= 0 || past < -step) {
      p.x += d.x * step;
      p.y += d.y * step;
      p.moving = true;
    } else {
      if (d.x) p.x = cx;
      else p.y = cy;
      p.moving ||= past < 0;
    }
    p.x = this.wrap(p.x);
    const now = grid.at(p.x, p.y);
    if (now !== this.trail[this.trail.length - 1]) {
      this.trail.push(now);
      if (this.trail.length > 14) this.trail.shift();
    }
  }

  private wrap(x: number): number {
    if (x < -0.5) return x + this.grid.w;
    return x >= this.grid.w - 0.5 ? x - this.grid.w : x;
  }

  private eat(): void {
    const s = this.live;
    const p = s.shopper;
    const cell = this.grid.at(p.x, p.y);
    const at = this.grid.spot(cell);
    if (s.special && Math.hypot(p.x - s.special.x, p.y - s.special.y) < RULES.touch) {
      const { kind } = s.special;
      s.score += RULES.specials[kind];
      this.events.push({ type: 'special', at, kind, points: RULES.specials[kind] });
      s.special = null;
      this.munch();
    }
    const food = s.food[cell];
    if (!food) return;
    // 換一個新陣列，之前存下來的快照才不會跟著變
    s.food = s.food.slice();
    s.food[cell] = 0;
    s.left--;
    p.full = 1 - s.left / s.total;
    this.munch();
    if (food === 2) {
      s.score += RULES.coupon;
      this.events.push({ type: 'coupon', at });
      this.scare();
    } else {
      s.score += RULES.eat;
      this.events.push({ type: 'eat', at });
    }
    if (!s.left) {
      s.phase = 'cleared';
      p.moving = false;
      this.events.push({ type: 'cleared' });
    } else if (!this.duty && this.specials < RULES.specialAt.length && p.full >= RULES.specialAt[this.specials]) {
      this.specials++;
      this.specialLeft = ticks(RULES.specialFor);
      s.special = { ...this.grid.spot(this.grid.deal), kind: Math.min(s.level, RULES.specials.length - 1), left: RULES.specialFor };
    }
  }

  private munch(): void {
    this.chew = ticks(RULES.chew);
    this.bite = ticks(RULES.bite);
    this.live.shopper.chew = 1;
  }

  /** 「算便宜一點啦！」 */
  private scare(): void {
    this.haggle = ticks(this.pace.haggle);
    this.live.haggle = this.live.haggleFull = this.pace.haggle;
    this.deals = 0;
    this.events.push({ type: 'turn', to: 'scared' });
    for (const c of this.live.clerks) {
      c.dealt = c.mood === 'ask';
      if (c.room !== 'floor' || c.dealt) continue;
      c.mood = 'scared';
      this.turnBack(c);
    }
  }

  // ---- 店員 ----

  private moveClerk(c: Staff): void {
    const { grid } = this;
    if (c.room === 'floor') {
      c.go += this.speedOf(c) / TICKS;
      if (c.go >= 1) {
        c.go -= 1;
        c.cell = grid.next[c.cell * 4 + c.dir];
        if (c.mood === 'ask' && c.cell === grid.door) {
          c.room = 'down';
          Object.assign(c, grid.spot(c.cell), { dir: 2 });
          return this.stand(c);
        }
        c.dir = c.out;
        c.out = this.choose(c, grid.next[c.cell * 4 + c.dir], c.dir);
      }
      this.place(c);
    } else if (c.room === 'wait') {
      if (--c.wait <= 0) {
        c.room = 'up';
        c.mood = 'leaving';
      }
    } else {
      const door = grid.spot(grid.door);
      const down = c.room === 'down';
      const step = (down ? RULES.askSpeed : RULES.leaveSpeed) / TICKS;
      const goal = down ? grid.seats[0].y : door.y;
      if (c.x !== door.x) {
        c.dir = c.x < door.x ? 3 : 1;
        c.x = Math.abs(c.x - door.x) <= step ? door.x : c.x + Math.sign(door.x - c.x) * step;
      } else if (Math.abs(c.y - goal) > step) {
        c.dir = down ? 2 : 0;
        c.y += Math.sign(goal - c.y) * step;
      } else if (down) {
        c.y = goal;
        c.room = 'wait';
        c.mood = 'counter';
        c.wait = ticks(RULES.askTime);
      } else return this.enter(c);
      this.stand(c);
    }
  }

  private speedOf(c: Staff): number {
    if (c.mood === 'ask') return RULES.askSpeed;
    const slow = this.grid.lift[c.cell] || this.grid.lift[this.grid.next[c.cell * 4 + c.dir]] ? RULES.liftSpeed : 1;
    return this.pace.clerk * slow * (c.mood === 'scared' ? RULES.scaredSpeed : 1);
  }

  /** 從服務台走進賣場 */
  private enter(c: Staff): void {
    const { grid } = this;
    c.room = 'floor';
    c.mood = this.haggle > 0 && !c.dealt ? 'scared' : this.duties();
    c.cell = grid.door;
    c.go = 0;
    c.dir = this.choose(c, c.cell, 0);
    c.out = this.choose(c, grid.next[c.cell * 4 + c.dir], c.dir);
    this.place(c);
  }

  private place(c: Staff): void {
    c.x = this.wrap(this.grid.xs[c.cell] + STEP[c.dir].x * c.go);
    c.y = this.grid.ys[c.cell] + STEP[c.dir].y * c.go;
    this.stand(c);
  }

  /** 告訴大家他現在站哪一格 */
  private stand(c: Staff): void {
    const mate = this.mates[this.live.clerks.indexOf(c)];
    const cell = this.grid.at(c.x, c.y);
    mate.x = this.grid.xs[cell];
    mate.y = this.grid.ys[cell];
  }

  private turnBack(c: Staff): void {
    const to = this.grid.next[c.cell * 4 + c.dir];
    c.cell = to;
    c.dir = back(c.dir);
    c.go = 1 - c.go;
    c.out = this.choose(c, this.grid.next[to * 4 + c.dir], c.dir);
  }

  private aimOf(c: Staff) {
    const stall = this.floor.stalls[c.id];
    if (c.mood === 'stall') return { target: stall, via: null };
    const p = this.live.shopper;
    const here = this.grid.spot(this.grid.at(p.x, p.y));
    return aim(c.order, this.mates[this.live.clerks.indexOf(c)], { ...here, dir: p.dir }, this.mates, stall);
  }

  /** 走到 cell 之後要往哪轉 */
  private choose(c: Staff, cell: number, heading: Dir): Dir {
    const { grid } = this;
    if (c.mood === 'ask') {
      let best = heading;
      let least = Infinity;
      for (let d = 0; d < 4; d++) {
        const to = grid.next[cell * 4 + d];
        if (to < 0 || grid.walk(to, grid.door) >= least) continue;
        least = grid.walk(to, grid.door);
        best = d as Dir;
      }
      return best;
    }
    if (c.mood === 'scared') {
      const ways = ([0, 1, 2, 3] as Dir[]).filter((d) => d !== back(heading) && grid.next[cell * 4 + d] >= 0);
      return this.rng.pick(ways);
    }
    const dir = pick(grid, cell, heading, this.aimOf(c).target);
    if (c.mood === 'work' && grid.exits[cell] > 2) this.judge(c, cell, heading, dir);
    return dir;
  }

  /** 瞄準規則有沒有害他走錯？同一個路口，瞄準你本人的話會選另一邊，而且那邊真的比較近 */
  private judge(c: Staff, cell: number, heading: Dir, dir: Dir): void {
    const { grid } = this;
    const p = this.live.shopper;
    const me = grid.at(p.x, p.y);
    const now = grid.walk(cell, me);
    if (now > NOTICE) return;
    const honest = pick(grid, cell, heading, grid.spot(me));
    const to = grid.walk(grid.next[cell * 4 + dir], me);
    if (honest === dir || to <= grid.walk(grid.next[cell * 4 + honest], me)) return;
    this.events.push({ type: 'fooled', clerk: c.id, at: grid.spot(cell) });
    if (this.duty) return;
    const d = STEP[p.dir];
    const front = (grid.xs[cell] - p.x) * d.x + (grid.ys[cell] - p.y) * d.y;
    const aside = Math.abs((grid.xs[cell] - p.x) * d.y) + Math.abs((grid.ys[cell] - p.y) * d.x);
    // 你正朝著他走：他在你前方的扇形裡
    const facing = p.moving && front > 0 && front >= aside;
    if (c.order === 'ahead' && facing && now <= FACING) this.trick('yield', [c.id]);
    if (c.order === 'shy' && facing && to > now) this.trick('shoo', [c.id]);
    if (c.order === 'flank' && to > now) this.trick('lure', [c.id]);
  }

  private trick(id: TrickId, clerks: ClerkId[]): void {
    const last = this.lastTrick[id];
    if (last !== undefined && this.currentStep - last < TRICK_GAP) return;
    this.lastTrick[id] = this.currentStep;
    this.events.push({ type: 'trick', id, clerks });
  }

  // ---- 碰面 ----

  private meet(): void {
    const s = this.live;
    const p = s.shopper;
    for (const c of s.clerks) {
      if (c.room !== 'floor' || c.mood === 'ask' || Math.hypot(c.x - p.x, c.y - p.y) >= RULES.touch) continue;
      const at: Spot = { x: p.x, y: p.y };
      if (c.mood === 'scared') {
        s.score += RULES.deals[this.deals];
        this.events.push({ type: 'deal', at, clerk: c.id, count: ++this.deals });
        this.goAsk(c);
        continue;
      }
      p.moving = false;
      p.bags!++;
      if (!this.duty) s.bills--;
      s.phase = !this.duty && s.bills <= 0 ? 'over' : 'caught';
      s.caughtBy = c.id;
      this.events.push({ type: 'caught', at, clerk: c.id });
      return;
    }
  }

  /** 「我去問一下店長」：挑近的那頭回服務台 */
  private goAsk(c: Staff): void {
    const { grid } = this;
    const to = grid.next[c.cell * 4 + c.dir];
    c.mood = 'ask';
    c.dealt = true;
    if (c.go + grid.walk(c.cell, grid.door) < 1 - c.go + grid.walk(to, grid.door)) this.turnBack(c);
    else c.out = this.choose(c, to, c.dir);
  }

  /** 沿著你剛走過的路、朝同一個方向跟在後面的人，有兩個以上就在排隊了 */
  private watchTrain(): void {
    const { grid, trail } = this;
    const behind: [number, ClerkId][] = [];
    for (const c of this.live.clerks) {
      if (c.room !== 'floor' || c.mood !== 'work') continue;
      const to = grid.next[c.cell * 4 + c.dir];
      for (let i = trail.length - 1; i > 0; i--) {
        if (trail[i] !== to || trail[i - 1] !== c.cell) continue;
        behind.push([trail.length - i - c.go, c.id]);
        break;
      }
    }
    // 轉彎時偶爾斷一下不歸零，慢慢扣
    this.train = behind.length >= RULES.train ? this.train + 1 : Math.max(0, this.train - 4);
    if (this.train < ticks(RULES.trainFor)) return;
    this.train = 0;
    this.trick('train', behind.sort((a, b) => a[0] - b[0]).map(([, id]) => id));
  }
}
