/**
 * 《推演》的規則。沒有 DOM、沒有畫面、沒有亂數，同一個局面永遠演出同樣的結果。
 *
 * 一幕戲分兩段：
 *   1. 你先動：走路免費，推人有次數（plan 階段，每一步回傳新的 State，舊的留著就能悔棋）
 *   2. 敲鑼開演：對手依劇本順序把自己的招式演一次（perform），打到誰算誰的
 * 演完台上只剩你就贏。對手的招式跟著人走、跟著面向走，所以推牠、轉牠，牠打的地方就跟著變。
 */

export const COLS = 6;
export const ROWS = 5;

/** 上（後台）、右、下（觀眾）、左 */
export type Dir = 0 | 1 | 2 | 3;
export const DIRS: readonly Dir[] = [0, 1, 2, 3];
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export type Kind = 'blade' | 'spear' | 'dart' | 'ram' | 'palm' | 'spin' | 'bomb';
/** 推以外的招，每張用一次就沒了 */
export type Card = 'shove' | 'turn' | 'swap' | 'mute' | 'rush' | 'encore';
export const CARDS: readonly Card[] = ['shove', 'turn', 'swap', 'mute', 'rush', 'encore'];

export const PUSH_STEPS = 1;
export const PALM_STEPS = 2;
export const SHOVE_STEPS = 3;

export interface Pos {
  x: number;
  y: number;
}

export interface Actor extends Pos {
  kind: Kind;
  dir: Dir;
  out: boolean;
  mute: boolean;
  encore: boolean;
}

/** 一幕戲的開場 */
export interface Scene {
  hero: Pos;
  /** 依出手順序排 */
  actors: { kind: Kind; x: number; y: number; dir: Dir }[];
  rocks: Pos[];
  holes: Pos[];
  pushes: number;
  cards: Card[];
}

export interface State {
  hero: Pos;
  heroOut: boolean;
  actors: Actor[];
  /** 出手順序，內容是 actors 的索引 */
  script: number[];
  rocks: Pos[];
  holes: Pos[];
  pushes: number;
  cards: Card[];
}

/** 主角在事件裡的編號 */
export const HERO = -1;

export type Event =
  | { t: 'act'; id: number; encore: boolean }
  | { t: 'mute'; id: number }
  /** 揮出去的那一下。cells 是打到的範圍，miss 代表一個人都沒打到 */
  | { t: 'swing'; id: number; kind: Kind; cells: Pos[]; miss: boolean }
  | { t: 'run'; id: number; from: Pos; to: Pos; end: 'block' | 'fall' }
  | { t: 'slide'; id: number; from: Pos; to: Pos; by: number }
  | { t: 'down'; id: number; at: Pos; by: number; kind: Kind }
  | { t: 'fall'; id: number; at: Pos; by: number }
  | { t: 'boom'; id: number; at: Pos }
  /** 推不動：後面頂到牆或石頭 */
  | { t: 'bump'; id: number; by: number };

export interface Result {
  events: Event[];
  end: State;
  /** 演完台上只剩主角 */
  win: boolean;
  left: number;
  /** 被打到、被經過的格子（bit(p) 疊起來）。主角站在外面就一定沒事 */
  touched: number;
}

export const same = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y;
export const step = (p: Pos, d: Dir, n = 1): Pos => ({ x: p.x + DX[d] * n, y: p.y + DY[d] * n });
export const onStage = (p: Pos) => p.x >= 0 && p.x < COLS && p.y >= 0 && p.y < ROWS;
/** 後面是牆，左、右、前面都是台邊 */
export const isWall = (p: Pos) => p.y < 0;
const has = (list: readonly Pos[], p: Pos) => {
  for (const q of list) if (q.x === p.x && q.y === p.y) return true;
  return false;
};

export function open(scene: Scene): State {
  return {
    hero: { ...scene.hero },
    heroOut: false,
    actors: scene.actors.map((a) => ({ ...a, out: false, mute: false, encore: false })),
    script: scene.actors.map((_, i) => i),
    rocks: scene.rocks,
    holes: scene.holes,
    pushes: scene.pushes,
    cards: [...scene.cards],
  };
}

const clone = (s: State): State => ({
  ...s,
  hero: { ...s.hero },
  actors: s.actors.map((a) => ({ ...a })),
  script: [...s.script],
  cards: [...s.cards],
});

export function actorAt(s: State, p: Pos): number {
  for (let i = 0; i < s.actors.length; i++) {
    const a = s.actors[i];
    if (!a.out && a.x === p.x && a.y === p.y) return i;
  }
  return -1;
}
export const isRock = (s: State, p: Pos) => has(s.rocks, p);
export const isHole = (s: State, p: Pos) => has(s.holes, p);
/** 主角站得進去的格子 */
export const isFree = (s: State, p: Pos) => onStage(p) && !isRock(s, p) && !isHole(s, p) && actorAt(s, p) < 0;

// ── 走路 ──

/** 走得到的格子 → 從哪一格走過來。包含自己腳下（值是 null） */
export function reach(s: State): Map<number, number | null> {
  const from = new Map<number, number | null>([[at(s.hero), null]]);
  const queue: Pos[] = [s.hero];
  for (let i = 0; i < queue.length; i++) {
    for (const d of DIRS) {
      const p = step(queue[i], d);
      if (from.has(at(p)) || !isFree(s, p)) continue;
      from.set(at(p), at(queue[i]));
      queue.push(p);
    }
  }
  return from;
}
export const at = (p: Pos) => p.y * COLS + p.x;
export const cell = (i: number): Pos => ({ x: i % COLS, y: Math.floor(i / COLS) });

/** 走過去要經過哪些格子（不含起點）；走不到回 null */
export function pathTo(s: State, target: Pos): Pos[] | null {
  if (!onStage(target)) return null;
  const from = reach(s);
  let here: number | null | undefined = at(target);
  if (!from.has(here)) return null;
  const path: Pos[] = [];
  while (here !== null && here !== undefined) {
    path.unshift(cell(here));
    here = from.get(here);
  }
  return path.slice(1);
}

const LEFT = 0b000001_000001_000001_000001_000001;
const RIGHT = LEFT << (COLS - 1);
const ALL = 2 ** (COLS * ROWS) - 1;
export const bit = (p: Pos) => 1 << at(p);
/** 走得到的範圍，30 格剛好塞進一個整數。求解器每題要算上萬次，這樣比 reach 快幾十倍 */
export function region(s: State): number {
  let closed = 0;
  for (const p of s.rocks) closed |= bit(p);
  for (const p of s.holes) closed |= bit(p);
  for (const a of s.actors) if (!a.out) closed |= bit(a);
  const free = ALL & ~closed;
  if (!onStage(s.hero)) return 0;
  let m = bit(s.hero);
  for (let before = 0; before !== m; ) {
    before = m;
    m |= (((m & ~LEFT) >> 1) | ((m & ~RIGHT) << 1) | (m >> COLS) | (m << COLS)) & free;
  }
  return m;
}

export function walk(s: State, target: Pos): State | null {
  if (!pathTo(s, target)) return null;
  const next = clone(s);
  next.hero = { ...target };
  return next;
}

// ── 出招 ──

export type Move = 'push' | Card;
/** 為什麼不行，畫面要說得出理由 */
export type Refusal = 'none-left' | 'reach' | 'blocked' | 'pointless';

export interface Plan {
  /** 主角要先走到哪裡，路線用 pathTo 找 */
  stand: Pos;
  next: State;
  events: Event[];
}

/** 對 id 往 dir 使一招。純函式：行就回傳結果，不行就回理由 */
export function tryMove(s: State, move: Move, id: number, dir: Dir, zone = region(s)): Plan | Refusal {
  if (move === 'push' ? s.pushes < 1 : !s.cards.includes(move)) return 'none-left';
  const a = s.actors[id];
  const canStand = (p: Pos) => onStage(p) && (zone & bit(p)) !== 0;

  const spend = (stand: Pos): State => {
    const next = clone(s);
    next.hero = { ...stand };
    if (move === 'push') next.pushes--;
    else next.cards.splice(next.cards.indexOf(move), 1);
    return next;
  };

  if (move === 'push' || move === 'shove') {
    const stand = step(a, dir, -1);
    if (!canStand(stand)) return 'reach';
    const next = spend(stand);
    const events: Event[] = [];
    shift(next, id, dir, move === 'push' ? PUSH_STEPS : SHOVE_STEPS, HERO, events);
    if (events[0]?.t === 'bump') return 'blocked';
    return { stand, next, events };
  }

  if (move === 'swap') {
    // 往那個方向跟隔壁換位置：隔壁是人就兩個對調，隔壁是空的就跟主角換
    const side = step(a, dir);
    const other = actorAt(s, side);
    if (other >= 0) {
      const stand = nearest(s, [a, s.actors[other]]);
      if (!stand) return 'reach';
      const next = spend(stand);
      Object.assign(next.actors[id], { x: side.x, y: side.y });
      Object.assign(next.actors[other], { x: a.x, y: a.y });
      return {
        stand,
        next,
        events: [
          { t: 'slide', id, from: { x: a.x, y: a.y }, to: side, by: HERO },
          { t: 'slide', id: other, from: side, to: { x: a.x, y: a.y }, by: HERO },
        ],
      };
    }
    if (!canStand(side)) return 'reach';
    const next = spend({ x: a.x, y: a.y });
    Object.assign(next.actors[id], { x: side.x, y: side.y });
    return {
      stand: side,
      next,
      events: [
        { t: 'slide', id, from: { x: a.x, y: a.y }, to: side, by: HERO },
        { t: 'slide', id: HERO, from: side, to: { x: a.x, y: a.y }, by: HERO },
      ],
    };
  }

  // 轉身、忘詞、搶戲、安可：站到牠旁邊講一聲就好
  if (move === 'turn' && (a.dir === dir || a.kind === 'bomb')) return 'pointless';
  if (move === 'mute' && a.mute) return 'pointless';
  if (move === 'encore' && (a.encore || a.kind === 'bomb')) return 'pointless';
  if (move === 'rush' && s.script.find((i) => !s.actors[i].out) === id) return 'pointless';
  const stand = nearest(s, [a]);
  if (!stand) return 'reach';
  const next = spend(stand);
  const target = next.actors[id];
  if (move === 'turn') target.dir = dir;
  if (move === 'mute') target.mute = true;
  if (move === 'encore') target.encore = true;
  if (move === 'rush') next.script = [id, ...next.script.filter((i) => i !== id)];
  return { stand, next, events: [] };
}

/** targets 任一尊的旁邊、離主角最近的站位 */
function nearest(s: State, targets: Pos[]): Pos | null {
  // reach 是一圈一圈往外找的，第一個碰到的就是最近的
  for (const c of reach(s).keys()) {
    const p = cell(c);
    if (targets.some((t) => Math.abs(t.x - p.x) + Math.abs(t.y - p.y) === 1)) return p;
  }
  return null;
}

/** 台上的人（含主角）在哪 */
const who = (s: State, p: Pos): number | null => {
  const id = actorAt(s, p);
  if (id >= 0) return id;
  return !s.heroOut && same(s.hero, p) ? HERO : null;
};
const posOf = (s: State, id: number): Pos => (id === HERO ? s.hero : s.actors[id]);
const isOut = (s: State, id: number) => (id === HERO ? s.heroOut : s.actors[id].out);
const remove = (s: State, id: number) => {
  if (id === HERO) s.heroOut = true;
  else s.actors[id].out = true;
};

/** 把 id 往 dir 送 steps 格。前面有人就整排一起退；頂到牆或石頭就停；出台或進洞就掉下去 */
function shift(s: State, id: number, dir: Dir, steps: number, by: number, events: Event[], touch?: (p: Pos) => void): void {
  for (let n = 0; n < steps && !isOut(s, id); n++) {
    const line: number[] = [];
    let p: Pos = { ...posOf(s, id) };
    for (let w = who(s, p); w !== null; w = who(s, p)) {
      line.push(w);
      p = step(p, dir);
    }
    if (isWall(p) || isRock(s, p)) {
      if (n === 0) events.push({ t: 'bump', id, by });
      return;
    }
    for (const w of line.reverse()) {
      const from = { x: posOf(s, w).x, y: posOf(s, w).y };
      const to = step(from, dir);
      Object.assign(posOf(s, w), to);
      touch?.(to);
      events.push({ t: 'slide', id: w, from, to, by });
      if (!onStage(to) || isHole(s, to)) {
        remove(s, w);
        events.push({ t: 'fall', id: w, at: to, by });
      }
    }
  }
}

// ── 開演 ──

/** 這一招現在會打到哪些格子（畫在地上的標記）。只看現在的站位，不推算前面的人演完之後 */
export function aim(s: State, id: number): Pos[] {
  const a = s.actors[id];
  if (a.kind === 'blade' || a.kind === 'palm') return [step(a, a.dir)].filter(onStage);
  if (a.kind === 'spear') {
    const first = step(a, a.dir);
    return (isRock(s, first) ? [first] : [first, step(a, a.dir, 2)]).filter(onStage);
  }
  if (a.kind === 'spin') return DIRS.map((d) => step(a, d)).filter(onStage);
  if (a.kind === 'bomb') return around(a);
  const cells: Pos[] = [];
  for (let p = step(a, a.dir); onStage(p) && !isRock(s, p); p = step(p, a.dir)) {
    if (a.kind === 'ram' && isHole(s, p)) {
      cells.push(p);
      break;
    }
    cells.push(p);
    if (a.kind === 'dart' && who(s, p) !== null) break;
  }
  return cells;
}

const around = (p: Pos): Pos[] => {
  const cells: Pos[] = [];
  for (let y = p.y - 1; y <= p.y + 1; y++) {
    for (let x = p.x - 1; x <= p.x + 1; x++) if ((x !== p.x || y !== p.y) && onStage({ x, y })) cells.push({ x, y });
  }
  return cells;
};

/** record 給 false 就不記事件，求解器只要輸贏 */
export function perform(start: State, record = true): Result {
  const s = clone(start);
  const events: Event[] = [];
  let touched = 0;
  const touch = (p: Pos) => {
    if (onStage(p)) touched |= bit(p);
  };

  const strike = (id: number, by: number, kind: Kind): void => {
    if (isOut(s, id)) return;
    const p = { x: posOf(s, id).x, y: posOf(s, id).y };
    remove(s, id);
    if (record) events.push({ t: 'down', id, at: p, by, kind });
    // 鞭炮不管輪到沒，一打就炸
    if (id !== HERO && s.actors[id].kind === 'bomb') blast(id, p);
  };
  const blast = (id: number, p: Pos) => {
    if (record) events.push({ t: 'boom', id, at: p });
    for (const c of around(p)) {
      touch(c);
      const w = who(s, c);
      if (w !== null) strike(w, id, 'bomb');
    }
  };

  const act = (id: number) => {
    const a = s.actors[id];
    if (a.kind === 'bomb') {
      const p = { x: a.x, y: a.y };
      a.out = true;
      blast(id, p);
      return;
    }
    if (a.kind === 'ram') {
      const from = { x: a.x, y: a.y };
      let p = from;
      const slot = events.push({ t: 'run', id, from, to: from, end: 'block' }) - 1;
      for (;;) {
        const next = step(p, a.dir);
        if (isWall(next) || isRock(s, next)) break;
        touch(next);
        // 先撞再站過去：撞到鞭炮時牠還在隔壁那格，一起炸飛
        const w = who(s, next);
        if (w !== null) strike(w, id, 'ram');
        if (a.out) break;
        p = next;
        Object.assign(a, p);
        if (!onStage(p) || isHole(s, p)) {
          a.out = true;
          break;
        }
      }
      const fell = !onStage(p) || isHole(s, p);
      events[slot] = { t: 'run', id, from, to: p, end: fell ? 'fall' : 'block' };
      if (fell) events.push({ t: 'fall', id, at: p, by: id });
      return;
    }

    const cells = aim(s, id);
    cells.forEach(touch);
    const targets = cells.map((c) => who(s, c)).filter((w): w is number => w !== null);
    if (record) events.push({ t: 'swing', id, kind: a.kind, cells, miss: !targets.length });
    if (a.kind === 'palm') {
      if (targets.length) shift(s, targets[0], a.dir, PALM_STEPS, id, events, touch);
      return;
    }
    for (const w of targets) strike(w, id, a.kind);
    // 雙斧鬼轉完頭暈，會往前踉蹌一步；站在台邊的話就自己走下去了
    if (a.kind === 'spin' && !a.out) shift(s, id, a.dir, 1, id, events, touch);
  };

  const done = (): Result => {
    const left = count(s);
    return { events, end: s, win: left === 0 && !s.heroOut, left, touched };
  };
  for (const id of start.script) {
    const a = s.actors[id];
    for (let n = 0; n < (a.encore ? 2 : 1) && !a.out; n++) {
      if (a.mute) {
        events.push({ t: 'mute', id });
        break;
      }
      events.push({ t: 'act', id, encore: n > 0 });
      act(id);
      // 主角倒了就喊卡，後面不演了
      if (s.heroOut) return done();
    }
  }
  return done();
}

export const count = (s: State) => s.actors.reduce((n, a) => n + (a.out ? 0 : 1), 0);

/** 現在站的地方會不會被打到（照地上的標記看） */
export const inDanger = (s: State) =>
  s.actors.some((a, id) => !a.out && !a.mute && aim(s, id).some((c) => same(c, s.hero)));
