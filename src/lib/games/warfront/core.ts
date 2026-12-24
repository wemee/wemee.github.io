/**
 * 《狼煙》的規則。純邏輯、無 DOM，固定步長 DT。
 *
 * 一條路長 1000，兩端各一座城。side 0 在 0 那端（你），side 1 在 1000 那端。
 * 內部一律用「從自己這端走了多遠」（p）算，兩邊的規則才會一模一樣；at() 換成路上的絕對位置。
 *
 * 兩邊都只能透過 look() 知道戰況。AI 拿到的就是這一份，看不到你看不到的東西。
 */
export type Side = 0 | 1;
export type Kind = 'shield' | 'bow' | 'horse';
export type Body = Kind | 'general';

export const KINDS: readonly Kind[] = ['shield', 'bow', 'horse'];
/** 每種兵剋誰：盾擋騎、騎衝弓、弓磨盾 */
export const BEATS: Record<Kind, Kind> = { shield: 'horse', horse: 'bow', bow: 'shield' };
/** 看到什麼該出什麼 */
export const ANSWER: Record<Kind, Kind> = { horse: 'shield', bow: 'horse', shield: 'bow' };

export const DT = 1 / 30;
export const ROAD = 1000;
export const KEEP_AT = 70;
/** 從城後出兵，新兵永遠在貼城敵軍的後方，索敵只要往前看就不會互相穿過 */
export const SPAWN_AT = 22;
export const BEACONS = [260, 380, 500, 620, 740] as const;

export const HOME = { range: 230, attack: 0.35, defense: 0.25 };
/** 看得多遠：城牆上、部隊前方、偵查一筆的半徑 */
export const SIGHT = { home: 235, squad: 105, scout: 135 };

/** 天色。DUSK 起主場加成漸漸歸零；NIGHT 主將出城、開始掉血；DAWN 之前一定分出勝負 */
export const DUSK = 100;
export const NIGHT = 210;
export const DAWN = 270;

/** 一隊兵就是一滴墨，不比價錢。磨墨要花墨，還要花時間：磨的時候手沒空，蓋不了印 */
export const INK = { start: 3, cap: 6, rate: 0.17, step: 0.045, costs: [4, 5, 6, 6], busy: 8 };
export const RED = { start: 2, cap: 5, rate: 1 / 7 };
export const COST = { fire: 2, drum: 2, scout: 1 };

export const FIRE = { half: 52, delay: 0.8, lasts: 4, dps: 27 };
export const DRUM = { radius: 150, lasts: 5, attack: 0.35, speed: 0.4 };
export const SCOUT = { lasts: 7 };
/** 烽火燒多久。燒著的時候又有人經過，只會變濃，不會改字 */
export const SMOKE = { lasts: 8 };
/** 橋在正中間。壓過橋，對面就斷糧，城每秒掉 drain（剛過橋的 full 這段路是漸漸加上去的） */
export const BRIDGE = 500;
export const SIEGE = { drain: 9, full: 80 };
/** 主將披甲要時間，開局就衝出去不算數 */
export const GENERAL_READY = 45;

/**
 * 衝到城門口的隊伍會撞門：滿編一隊扣 ram，人越少撞得越輕，撞完那一隊就散了。十隊滿編的就破城。
 * 主將不在城裡的時候沒人守門，城掉血要乘上 open
 */
export const KEEP = { hp: 800, ram: 80, range: 165, dps: 20, period: 0.9, open: 2.4 };

export interface Def {
  hp: number;
  dps: number;
  range: number;
  speed: number;
  period: number;
  /** 一隊幾個人，只影響畫面 */
  men: number;
}

export const DEFS: Record<Body, Def> = {
  shield: { hp: 300, dps: 14, range: 24, speed: 43, period: 1, men: 6 },
  bow: { hp: 125, dps: 19, range: 150, speed: 52, period: 1.3, men: 6 },
  horse: { hp: 190, dps: 26, range: 24, speed: 108, period: 0.7, men: 5 },
  general: { hp: 620, dps: 34, range: 28, speed: 56, period: 0.8, men: 1 },
};

/** 剋與被剋的倍率 */
export const EDGE = { strong: 1.6, weak: 0.7 };
/**
 * 識破：煙一亮，window 秒內蓋下剋它的那方印，墨就還你。看錯照付。
 * 煙先冒出來，字過 clear 秒才看得到，在那之前蓋的印不可能是在回它。
 * 看到字到按下去至少還要零點幾秒，所以 fair 秒之前蓋了別的印也不算看錯，那是煙亮之前就決定要出的兵。
 */
export const READ = { window: 8, ink: 1, clear: 0.5, fair: 0.9 };
/** 騎兵跑滿一段距離後的第一下；撞在盾上不算數，還會撞傷自己 */
export const CHARGE = { run: 110, multiplier: 2.2, onShield: 24, push: 16 };
/** 主將身邊的人打得更兇 */
export const AURA = { radius: 130, attack: 0.3 };
/**
 * 主將不會一個人往前衝：前方 danger 內有敵人、又沒有自己人擋在前面，就退回自己人後面，最多退到 post。
 * 血剩 hurt 成就脫身回城，但傷了的主將不能再出城、也不能指揮放箭。天黑以後是單挑，都不算數
 */
export const CAUTION = { danger: 260, post: 120, hurt: 0.15 };

export function counter(attacker: Body, defender: Body): number {
  if (attacker === 'general' || defender === 'general') return 1;
  if (BEATS[attacker] === defender) return EDGE.strong;
  if (BEATS[defender] === attacker) return EDGE.weak;
  return 1;
}

export interface Squad {
  id: number;
  side: Side;
  kind: Body;
  /** 從自己那端走了多遠 */
  p: number;
  /** 上一步的位置，給畫面插值 */
  was: number;
  /** 這一步要走到哪、會少多少血、被撞退多少：全部算完再一起生效 */
  to: number;
  hurt: number;
  shove: number;
  hp: number;
  cd: number;
  /** 連續跑了多遠 */
  run: number;
  drum: number;
  fighting: boolean;
  burning: boolean;
  born: number;
}

export interface Smoke {
  /** 領頭那一隊是什麼 */
  kind: Body;
  /** 燒著的時候經過幾隊 */
  count: number;
  since: number;
  until: number;
  /** 引燃它的那一隊，同一隊一路點過去時畫面可以串起來 */
  by: number;
}

/**
 * 一股煙說了一次話。
 * took、dry、tied 是字浮出來以後、回它之前，時間花在哪裡。檢討只看這三個，不看煙亮了多久：沒墨的人不是手慢。
 */
export interface Call {
  t: number;
  kind: Kind;
  by: number;
  /** 回它的第一方印；null 是沒回 */
  answer: Kind | null;
  /** 有墨、手也空著，卻還沒蓋：這才是反應 */
  took: number;
  /** 墨不到一滴，想蓋也蓋不了 */
  dry: number;
  /** 正在磨墨，手沒空 */
  tied: number;
  /** 回完領頭之後，手上還有墨可以再蓋的秒數 */
  spare: number;
  /** 後來看出是幾隊一起來的 */
  size: number;
  /** 煙亮後的 window 秒內一共蓋了幾隊 */
  sent: number;
}

export interface Fire { side: Side; at: number; from: number; until: number }
export interface Arrow { side: Side; from: number; to: number; target: number; leave: number; land: number; damage: number }

export interface Army {
  ink: number;
  grind: number;
  /** 磨墨磨到什麼時候；磨完才升級 */
  busyUntil: number;
  red: number;
  keep: number;
  /** hurt 是帶傷退回城裡 */
  general: 'home' | 'out' | 'hurt' | 'dead';
  /** 主將在城裡的時候有多少血 */
  health: number;
  scoutAt: number;
  scoutUntil: number;
  /** 索引對應 BEACONS（從自己這端數起）；看到的是對方的動靜 */
  smokes: (Smoke | null)[];
  keepCd: number;
  stamped: Record<Kind, number>;
  /** 每一股新的煙，和回它的那一印 */
  calls: Call[];
  /** 結算檢討用的帳：墨和朱砂滿了白白流掉幾份、自己的火燒掉自己人多少血、主將自己走出城的時間 */
  spilt: number;
  redSpilt: number;
  burnt: number;
  rode: number | null;
}

export type Order =
  | { do: 'stamp'; kind: Kind }
  | { do: 'grind' }
  | { do: 'general' }
  /** at 是從自己這端算的距離 */
  | { do: 'fire' | 'drum' | 'scout'; at: number };

export type Event =
  | { type: 'stamp'; side: Side; kind: Kind; id: number }
  | { type: 'read'; side: Side; by: number; kind: Kind; ok: boolean }
  | { type: 'grind'; side: Side; done: boolean }
  | { type: 'general'; side: Side; id: number; forced: boolean }
  /** 主將帶傷退回城裡 */
  | { type: 'back'; side: Side; id: number }
  | { type: 'smoke'; viewer: Side; beacon: number; smoke: Smoke; fresh: boolean }
  | { type: 'hit'; id: number; by: number; kind: Body; at: number; strong: boolean }
  | { type: 'charge'; id: number; by: number; at: number; blocked: boolean }
  | { type: 'shoot'; side: Side; at: number }
  | { type: 'fall'; id: number; side: Side; kind: Body; at: number }
  | { type: 'ram'; side: Side; damage: number; kind: Body; id: number }
  | { type: 'fire'; side: Side; at: number }
  | { type: 'drum'; side: Side; at: number; count: number }
  | { type: 'scout'; side: Side; at: number }
  | { type: 'dusk' }
  | { type: 'night' }
  | { type: 'over'; winner: Side; why: 'keep' | 'general' };

/** 一方看得到的全部資訊，位置都是從自己這端算 */
export interface Look {
  t: number;
  ink: number;
  grind: number;
  grindCost: number | null;
  /** 還要磨幾秒，0 是沒在磨 */
  busy: number;
  red: number;
  keep: number;
  foeKeep: number;
  general: Army['general'];
  /** 看到多遠為止（不含偵查窗） */
  sight: number;
  scout: { at: number; left: number } | null;
  own: { kind: Body; p: number; hp: number; fighting: boolean }[];
  foes: { kind: Body; p: number; hp: number; fighting: boolean }[];
  smokes: { beacon: number; p: number; kind: Body; count: number; age: number; by: number }[];
  fires: { p: number; left: number }[];
}

const other = (side: Side): Side => (side === 0 ? 1 : 0);
const flip = (side: Side, p: number) => (side === 0 ? p : ROAD - p);

const newArmy = (): Army => ({
  ink: INK.start, grind: 0, busyUntil: 0, red: RED.start, keep: KEEP.hp, general: 'home', health: DEFS.general.hp,
  scoutAt: 0, scoutUntil: -1, smokes: BEACONS.map(() => null), keepCd: 0,
  stamped: { shield: 0, bow: 0, horse: 0 }, calls: [], spilt: 0, redSpilt: 0, burnt: 0, rode: null,
});

export class WarCore {
  t = 0;
  armies: [Army, Army] = [newArmy(), newArmy()];
  squads: Squad[] = [];
  arrows: Arrow[] = [];
  fires: Fire[] = [];
  winner: Side | null = null;
  why: 'keep' | 'general' = 'keep';
  /** 畫面每步讀完自己清空；沒人讀（模擬）也只留最近的 */
  events: Event[] = [];
  private ids = 0;

  /** 路上的絕對位置，0 是 side 0 那端 */
  static at(s: { side: Side; p: number }): number {
    return flip(s.side, s.p);
  }

  static inkRate(grind: number): number {
    return INK.rate + INK.step * grind;
  }

  /** 主場加成還剩幾成 */
  get homeStrength(): number {
    return Math.min(1, Math.max(0, (NIGHT - this.t) / (NIGHT - DUSK)));
  }

  order(side: Side, o: Order): boolean {
    if (this.winner !== null) return false;
    const a = this.armies[side];
    switch (o.do) {
      case 'stamp': {
        if (a.ink < 1 || this.t < a.busyUntil) return false;
        a.ink -= 1;
        a.stamped[o.kind]++;
        const s = this.spawn(side, o.kind);
        this.emit({ type: 'stamp', side, kind: o.kind, id: s.id });
        const live = a.calls.filter((c) => this.t - c.t <= READ.window);
        for (const c of live) c.sent++;
        const open = (since: number) => live.filter((c) => !c.answer && this.t - c.t >= since);
        // 還沒回的煙裡有剋得到的就算那一股。沒有的話，剋得到眼前看得見的人，就是出給那個人的；都不是才叫看錯
        const call = open(READ.clear).find((c) => ANSWER[c.kind] === o.kind) ?? (this.aimed(side, o.kind) ? undefined : open(READ.fair).at(-1));
        if (call) {
          const ok = ANSWER[call.kind] === o.kind;
          call.answer = o.kind;
          if (ok) a.ink = Math.min(INK.cap, a.ink + READ.ink);
          this.emit({ type: 'read', side, by: call.by, kind: call.kind, ok });
        }
        return true;
      }
      case 'grind': {
        const cost = INK.costs[a.grind];
        if (cost === undefined || a.ink < cost || this.t < a.busyUntil) return false;
        a.ink -= cost;
        a.busyUntil = this.t + INK.busy;
        this.emit({ type: 'grind', side, done: false });
        return true;
      }
      case 'general':
        if (a.general !== 'home' || this.t < GENERAL_READY) return false;
        this.ride(side, false);
        a.rode = this.t;
        return true;
      case 'fire': {
        if (a.red < COST.fire || !this.canSee(side, o.at)) return false;
        a.red -= COST.fire;
        const from = this.t + FIRE.delay;
        const at = flip(side, o.at);
        this.fires.push({ side, at, from, until: from + FIRE.lasts });
        this.emit({ type: 'fire', side, at });
        return true;
      }
      case 'drum': {
        if (a.red < COST.drum) return false;
        const near = this.squads.filter((s) => s.side === side && Math.abs(s.p - o.at) <= DRUM.radius);
        if (!near.length) return false;
        a.red -= COST.drum;
        for (const s of near) s.drum = DRUM.lasts;
        this.emit({ type: 'drum', side, at: flip(side, o.at), count: near.length });
        return true;
      }
      case 'scout':
        if (a.red < COST.scout) return false;
        a.red -= COST.scout;
        a.scoutAt = o.at;
        a.scoutUntil = this.t + SCOUT.lasts;
        this.emit({ type: 'scout', side, at: flip(side, o.at) });
        return true;
    }
  }

  /** 這一方看到多遠（從自己這端算） */
  sight(side: Side): number {
    let far = SIGHT.home;
    for (const s of this.squads) if (s.side === side) far = Math.max(far, s.p + SIGHT.squad);
    return Math.min(far, ROAD);
  }

  /** 這一方最前面的人走到哪 */
  front(side: Side): number {
    let far = 0;
    for (const s of this.squads) if (s.side === side) far = Math.max(far, s.p);
    return far;
  }

  canSee(side: Side, p: number): boolean {
    const a = this.armies[side];
    return p <= this.sight(side) || (this.t < a.scoutUntil && Math.abs(p - a.scoutAt) <= SIGHT.scout);
  }

  /** 看得見的敵人裡，有這種兵剋得到的 */
  private aimed(side: Side, kind: Kind): boolean {
    return this.squads.some((s) => s.side !== side && s.kind === BEATS[kind] && this.canSee(side, ROAD - s.p));
  }

  look(side: Side): Look {
    const a = this.armies[side];
    const own: Look['own'] = [];
    const foes: Look['foes'] = [];
    for (const s of this.squads) {
      if (s.side === side) own.push({ kind: s.kind, p: s.p, hp: s.hp, fighting: s.fighting });
      else if (this.canSee(side, ROAD - s.p)) foes.push({ kind: s.kind, p: ROAD - s.p, hp: s.hp, fighting: s.fighting });
    }
    const smokes: Look['smokes'] = [];
    a.smokes.forEach((m, i) => {
      if (m && this.t < m.until) smokes.push({ beacon: i, p: BEACONS[i], kind: m.kind, count: m.count, age: this.t - m.since, by: m.by });
    });
    return {
      t: this.t, ink: a.ink, grind: a.grind, grindCost: INK.costs[a.grind] ?? null,
      busy: Math.max(0, a.busyUntil - this.t), red: a.red,
      keep: a.keep, foeKeep: this.armies[other(side)].keep, general: a.general,
      sight: this.sight(side),
      scout: this.t < a.scoutUntil ? { at: a.scoutAt, left: a.scoutUntil - this.t } : null,
      own, foes, smokes,
      fires: this.fires.map((f) => ({ p: flip(side, f.at), left: f.until - this.t })),
    };
  }

  step(dt = DT): void {
    if (this.winner !== null) return;
    const before = this.t;
    this.t += dt;
    if (before < DUSK && this.t >= DUSK) this.emit({ type: 'dusk' });
    if (before < NIGHT && this.t >= NIGHT) {
      this.emit({ type: 'night' });
      for (const side of [0, 1] as Side[]) if (this.armies[side].general === 'home' || this.armies[side].general === 'hurt') this.ride(side, true);
    }

    for (const side of [0, 1] as Side[]) {
      const a = this.armies[side];
      if (before < a.busyUntil && this.t >= a.busyUntil) {
        a.grind++;
        this.emit({ type: 'grind', side, done: true });
      }
      a.ink += WarCore.inkRate(a.grind) * dt;
      if (a.ink > INK.cap) {
        a.spilt += a.ink - INK.cap;
        a.ink = INK.cap;
      }
      a.red += RED.rate * dt;
      if (a.red > RED.cap) {
        a.redSpilt += a.red - RED.cap;
        a.red = RED.cap;
      }
      this.clock(a, dt);
    }

    this.burn(dt);
    this.land();
    // 傷害先記帳再一起扣，先後順序才不會讓 side 0 占便宜
    for (const s of this.squads) this.act(s, dt);
    for (const s of this.squads) {
      s.was = s.p;
      s.run = s.to > s.p ? s.run + s.to - s.p : 0;
      s.p = s.shove ? Math.max(SPAWN_AT, s.to - s.shove) : s.to;
      s.hp -= s.hurt;
      s.hurt = s.shove = 0;
    }
    this.shootFromKeeps(dt);
    this.light();
    this.bury();
    this.starve(dt);
    if (this.t >= NIGHT) this.nightfall(dt);
    this.judge();
    if (this.events.length > 400) this.events.splice(0, 200);
  }

  // ── 以下是一步裡面的各段 ──

  private emit(e: Event): void {
    this.events.push(e);
  }

  /** 每一股還燒著的煙，這一步的時間記在誰頭上 */
  private clock(a: Army, dt: number): void {
    for (let i = a.calls.length - 1; i >= 0; i--) {
      const c = a.calls[i];
      const age = this.t - c.t;
      if (age > READ.window) break;
      if (age < READ.clear) continue;
      const free = this.t >= a.busyUntil;
      if (c.answer) c.spare += free && a.ink >= 1 ? dt : 0;
      else if (!free) c.tied += dt;
      else if (a.ink < 1) c.dry += dt;
      else c.took += dt;
    }
  }

  private spawn(side: Side, kind: Body): Squad {
    const s: Squad = {
      id: ++this.ids, side, kind, p: SPAWN_AT, was: SPAWN_AT, to: SPAWN_AT, hurt: 0, shove: 0, hp: DEFS[kind].hp,
      cd: 0, run: 0, drum: 0, fighting: false, burning: false, born: this.t,
    };
    this.squads.push(s);
    return s;
  }

  private ride(side: Side, forced: boolean): void {
    this.armies[side].general = 'out';
    const s = this.spawn(side, 'general');
    s.hp = this.armies[side].health;
    this.emit({ type: 'general', side, id: s.id, forced });
  }

  private act(s: Squad, dt: number): void {
    const def = DEFS[s.kind];
    s.to = s.p;
    s.cd -= dt;
    s.drum = Math.max(0, s.drum - dt);
    const speed = def.speed * (s.drum > 0 ? 1 + DRUM.speed : 1);
    if (s.kind === 'general' && this.t < NIGHT && s.hp < def.hp * CAUTION.hurt) {
      // 帶傷脫身，不戀戰
      s.fighting = false;
      s.to = Math.max(SPAWN_AT, s.p - speed * dt);
      return;
    }
    const foe = this.ahead(s, def.range);
    const gate = ROAD - KEEP_AT - 16 - s.p;
    if (!foe && gate <= 0 && s.kind !== 'general') {
      const damage = this.breach(other(s.side), KEEP.ram * Math.max(0.15, s.hp / def.hp));
      s.hurt = Infinity;
      this.emit({ type: 'ram', side: other(s.side), damage, kind: s.kind, id: s.id });
      return;
    }
    s.fighting = !!foe || gate <= 0;

    if (!s.fighting) {
      if (s.kind === 'general' && this.exposed(s)) s.to = Math.max(Math.min(s.p, CAUTION.post), s.p - speed * dt);
      else s.to = Math.min(s.p + speed * dt, ROAD - KEEP_AT - 16);
      return;
    }
    if (s.cd > 0) return;
    s.cd = def.period;

    let damage = def.dps * def.period * this.might(s);
    if (!foe) {
      damage = this.breach(other(s.side), damage);
      this.emit({ type: 'ram', side: other(s.side), damage, kind: s.kind, id: s.id });
      return;
    }
    damage *= counter(s.kind, foe.kind) * this.guard(foe);
    if (s.kind === 'bow') {
      const from = WarCore.at(s);
      const to = WarCore.at(foe);
      this.arrows.push({ side: s.side, from, to, target: foe.id, leave: this.t, land: this.t + 0.25 + Math.abs(from - to) / 500, damage });
      this.emit({ type: 'shoot', side: s.side, at: from });
      return;
    }
    if (s.kind === 'horse' && s.run >= CHARGE.run) {
      const blocked = foe.kind === 'shield';
      if (blocked) s.hurt += CHARGE.onShield;
      else {
        damage *= CHARGE.multiplier;
        if (foe.kind !== 'general') foe.shove = CHARGE.push;
      }
      this.emit({ type: 'charge', id: foe.id, by: s.id, at: WarCore.at(foe), blocked });
    }
    foe.hurt += damage;
    this.emit({ type: 'hit', id: foe.id, by: s.id, kind: s.kind, at: WarCore.at(foe), strong: counter(s.kind, foe.kind) > 1 });
  }

  /** 城掉血，回傳實際掉多少 */
  private breach(side: Side, damage: number): number {
    const a = this.armies[side];
    const real = damage * (a.general === 'home' ? 1 : KEEP.open);
    a.keep -= real;
    return real;
  }

  /** 主將前面有敵人、卻沒有自己人擋著。天黑以後是單挑，不退 */
  private exposed(s: Squad): boolean {
    if (this.t >= NIGHT) return false;
    let danger = false;
    for (const o of this.squads) {
      if (o === s) continue;
      if (o.side === s.side) {
        if (o.p > s.p + 6 && o.p < s.p + CAUTION.danger) return false;
      } else {
        const gap = ROAD - o.p - s.p;
        if (gap > 0 && gap < CAUTION.danger) danger = true;
      }
    }
    return danger;
  }

  /** 只往前看，找最近的敵人。略過身後太遠的，那是別人的事 */
  private ahead(s: Squad, range: number): Squad | null {
    let best: Squad | null = null;
    let gap = range;
    for (const o of this.squads) {
      if (o.side === s.side) continue;
      const d = ROAD - o.p - s.p;
      if (d < -20 || d > gap) continue;
      gap = d;
      best = o;
    }
    return best;
  }

  /** 這一隊現在打得多兇：人越少越沒力，再加主場、鼓聲、主將 */
  private might(s: Squad): number {
    let m = s.kind === 'general' ? 1 : 0.35 + 0.65 * Math.max(0, s.hp / DEFS[s.kind].hp);
    if (s.p <= HOME.range) m *= 1 + HOME.attack * this.homeStrength;
    if (s.drum > 0) m *= 1 + DRUM.attack;
    if (s.kind !== 'general' && this.armies[s.side].general === 'out') {
      const g = this.squads.find((o) => o.side === s.side && o.kind === 'general');
      if (g && Math.abs(g.p - s.p) <= AURA.radius) m *= 1 + AURA.attack;
    }
    return m;
  }

  private guard(s: Squad): number {
    return s.p <= HOME.range ? 1 - HOME.defense * this.homeStrength : 1;
  }

  private burn(dt: number): void {
    if (this.fires.length) this.fires = this.fires.filter((f) => this.t < f.until);
    for (const s of this.squads) {
      s.burning = false;
      if (!this.fires.length) continue;
      const at = WarCore.at(s);
      for (const f of this.fires) {
        if (this.t < f.from || Math.abs(at - f.at) > FIRE.half) continue;
        s.burning = true;
        const damage = FIRE.dps * dt * (s.kind === 'general' ? 0.6 : 1);
        s.hp -= damage;
        if (f.side === s.side) this.armies[s.side].burnt += damage;
      }
    }
  }

  private land(): void {
    if (!this.arrows.length) return;
    this.arrows = this.arrows.filter((a) => {
      if (this.t < a.land) return true;
      const target = this.squads.find((s) => s.id === a.target);
      if (target) {
        target.hp -= a.damage;
        this.emit({ type: 'hit', id: target.id, by: 0, kind: 'bow', at: a.to, strong: target.kind === 'shield' });
      }
      return false;
    });
  }

  /** 主將在城上時會指揮放箭；他一出城就沒人管了 */
  private shootFromKeeps(dt: number): void {
    for (const side of [0, 1] as Side[]) {
      const a = this.armies[side];
      a.keepCd -= dt;
      if (a.general !== 'home' || a.keepCd > 0) continue;
      let target: Squad | null = null;
      let gap = KEEP.range;
      for (const s of this.squads) {
        if (s.side === side) continue;
        const d = ROAD - s.p - KEEP_AT;
        if (d <= gap) {
          gap = d;
          target = s;
        }
      }
      if (!target) continue;
      a.keepCd = KEEP.period;
      const from = flip(side, KEEP_AT);
      const to = WarCore.at(target);
      this.arrows.push({ side, from, to, target: target.id, leave: this.t, land: this.t + 0.3, damage: KEEP.dps * KEEP.period });
      this.emit({ type: 'shoot', side, at: from });
    }
  }

  /** 誰走過烽火台，對面就看到煙 */
  private light(): void {
    for (const s of this.squads) {
      if (s.p === s.was) continue;
      const viewer = other(s.side);
      const now = ROAD - s.p;
      const was = ROAD - s.was;
      const a = this.armies[viewer];
      for (let i = 0; i < BEACONS.length; i++) {
        if (!(was > BEACONS[i] && now <= BEACONS[i])) continue;
        const old = a.smokes[i];
        const burning = old && this.t < old.until;
        const smoke: Smoke = burning
          ? { ...old, count: old.count + 1, until: this.t + SMOKE.lasts * 0.75 }
          : { kind: s.kind, count: 1, since: this.t, until: this.t + SMOKE.lasts, by: s.id };
        a.smokes[i] = smoke;
        const call = a.calls.find((c) => c.by === smoke.by);
        if (call) call.size = Math.max(call.size, smoke.count);
        else if (!burning && s.kind !== 'general') a.calls.push({ t: this.t, kind: s.kind, by: s.id, answer: null, took: 0, dry: 0, tied: 0, spare: 0, size: 1, sent: 0 });
        this.emit({ type: 'smoke', viewer, beacon: i, smoke, fresh: !burning });
      }
    }
  }

  private bury(): void {
    if (this.squads.every((s) => s.hp > 0 && s.kind !== 'general')) return;
    this.squads = this.squads.filter((s) => {
      if (s.hp > 0) {
        if (s.kind !== 'general' || s.p >= KEEP_AT || s.p >= s.was) return true;
        this.armies[s.side].general = 'hurt';
        this.armies[s.side].health = s.hp;
        this.emit({ type: 'back', side: s.side, id: s.id });
        return false;
      }
      this.emit({ type: 'fall', id: s.id, side: s.side, kind: s.kind, at: WarCore.at(s) });
      if (s.kind === 'general') this.armies[s.side].general = 'dead';
      return false;
    });
  }

  private starve(dt: number): void {
    for (const side of [0, 1] as Side[]) {
      const deep = this.front(side) - BRIDGE;
      if (deep > 0) this.breach(other(side), SIEGE.drain * dt * Math.min(1, deep / SIEGE.full));
    }
  }

  /** 天黑之後城和主將都在掉血，越來越快；到 DAWN 剛好掉完一整條，所以一局一定會結束 */
  private nightfall(dt: number): void {
    const span = DAWN - NIGHT;
    const share = ((2 * (this.t - NIGHT)) / span / span) * dt;
    for (const a of this.armies) a.keep -= KEEP.hp * share;
    for (const s of this.squads) if (s.kind === 'general') s.hp -= DEFS.general.hp * share;
  }

  private judge(): void {
    const lost = this.armies.map((a) => a.keep <= 0 || a.general === 'dead');
    if (!lost[0] && !lost[1]) return;
    let loser: Side;
    if (lost[0] && lost[1]) {
      // 同一瞬間都倒了：城比較完整的贏，再一樣就看誰的人走得比較遠
      const [a, b] = this.armies;
      loser = (a.keep - b.keep || this.front(0) - this.front(1)) >= 0 ? 1 : 0;
    } else loser = lost[0] ? 0 : 1;
    this.winner = other(loser);
    this.why = this.armies[loser].general === 'dead' ? 'general' : 'keep';
    this.emit({ type: 'over', winner: this.winner, why: this.why });
  }
}
