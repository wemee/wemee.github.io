/**
 * 排戲。亂擺一台，叫求解器來驗，合格才收：
 *   - 剛好用完招數才有解，少一招都不行
 *   - 光把人推下台解不掉，走一步看一步的機器人也解不掉（只有一招的題目除外）
 *   - 一開場就有人說好要打你，而且台上每一尊都有戲
 * 合格率大約千分之一，現場排會讓人等，所以由 scripts/tactics-pool.ts 先排好存進 pool.ts。
 */
import { createRng, type Rng } from '@/lib/kit/rng';
import {
  CARDS, COLS, HERO, ROWS, aim, cell, onStage, open, reach, same, step,
  type Card, type Dir, type Kind, type Pos, type Scene,
} from './core';
import { bestEnding, brute, greedy, solve, spice, type Analysis } from './solver';

export interface Spec {
  foes: number;
  pushes: number;
  /** 附贈幾招，解法一定用得到 */
  cards: number;
  kinds: Kind[];
  rocks: number;
  holes: number;
  /** 這些角色至少要有一尊上場 */
  star?: Kind;
}

export interface Made {
  scene: Scene;
  analysis: Analysis;
  difficulty: number;
}

/** 越少人找得到、越會被「明明只差一尊」騙，就越難 */
export function rate(scene: Scene, a: Analysis): number {
  if (!a.solution) return Infinity;
  const rare = Math.log2(a.leaves / a.ways);
  const lure = Math.min(2, a.near / a.ways / 8);
  return rare + lure + (scene.actors.length - 2) * 0.4;
}

function sketch(rng: Rng, spec: Spec): Scene | null {
  const cells = rng.shuffle([...Array(COLS * ROWS).keys()]);
  const take = (ok: (p: Pos) => boolean = () => true) => {
    const i = cells.findIndex((c) => ok(cell(c)));
    return i < 0 ? null : cell(cells.splice(i, 1)[0]);
  };
  // 主角站中間一點，四面八方都有戲
  const hero = take((p) => p.x > 0 && p.x < COLS - 1 && p.y > 0)!;
  const holes: Pos[] = [];
  const rocks: Pos[] = [];
  for (let i = 0; i < spec.holes; i++) holes.push(take((q) => q.x > 0 && q.x < COLS - 1 && q.y > 0 && q.y < ROWS - 1)!);
  for (let i = 0; i < spec.rocks; i++) rocks.push(take()!);

  // 前面幾尊一定是衝著主角來的，其餘隨便站
  const actors: Scene['actors'] = [];
  const blocked = (p: Pos) => [...holes, ...rocks].some((q) => same(p, q));
  const threats = spec.foes >= 5 ? 2 : 1;
  for (let i = 0; i < spec.foes; i++) {
    const kind = i === spec.foes - 1 && spec.star ? spec.star : rng.pick(spec.kinds);
    const dir = rng.int(0, 3) as Dir;
    let p: Pos | null = null;
    if (i < threats && kind !== 'bomb') {
      const far = kind === 'dart' || kind === 'ram' ? rng.int(1, 4) : kind === 'spear' ? rng.int(1, 2) : 1;
      const spot = step(hero, dir, -far);
      const clear = Array.from({ length: far }, (_, n) => step(hero, dir, -n)).every((q) => !blocked(q));
      if (onStage(spot) && clear && !blocked(spot)) p = take((q) => same(q, spot));
    }
    p ??= take((q) => kind === 'bomb' || onStage(step(q, dir)));
    if (!p) return null;
    actors.push({ kind, ...p, dir: kind === 'bomb' ? 2 : dir });
  }
  const cards = CARDS.filter((c) => c !== 'encore' || actors.some((a) => a.kind !== 'bomb'));
  return { hero, rocks, holes, actors: rng.shuffle(actors), pushes: spec.pushes, cards: rng.shuffle(cards).slice(0, spec.cards) };
}

/** 便宜的檢查先做，求解留到最後 */
function plausible(scene: Scene): boolean {
  const s = open(scene);
  const { length } = scene.actors;
  if (reach(s).size < 7) return false;
  if (length >= 4 && new Set(scene.actors.map((a) => a.kind)).size < 3) return false;
  if (scene.actors.filter((a) => a.kind === 'bomb').length > (length >= 5 ? 2 : 1)) return false;
  if (!scene.actors.some((_, i) => aim(s, i).some((c) => same(c, s.hero)))) return false;
  // 什麼都不做的話，至少要留下一半的人，不然是他們自己演壞的
  return bestEnding(s).result.left >= length / 2;
}

/** 有沒有人從頭到尾沒他的事（自己跑出場、誰也沒碰到） */
function idle(scene: Scene, a: Analysis): boolean {
  const { result, steps, ready } = a.solution!;
  const busy = new Set(steps.map((s) => s.id));
  ready.actors.forEach((x, i) => {
    const before = scene.actors[i];
    if (x.x !== before.x || x.y !== before.y) busy.add(i);
  });
  for (const e of result.events) {
    if (e.t !== 'down' && e.t !== 'slide' && e.t !== 'fall') continue;
    if (e.by === e.id) continue;
    busy.add(e.id);
    if (e.by !== HERO) busy.add(e.by);
  }
  return busy.size < scene.actors.length;
}

/** 有幾種不同的倒法（劈、刺、撞、炸、自己摔、被你推下去…），越多種越像一齣戲 */
export function variety(a: Analysis): number {
  const { result, ready } = a.solution!;
  const ways = new Set<string>(ready.actors.some((x) => x.out) ? ['hero'] : []);
  for (const e of result.events) {
    if (e.t === 'down') ways.add(e.kind);
    if (e.t === 'fall') ways.add(e.by === e.id ? 'trip' : 'palm');
  }
  return ways.size;
}

/** 這齣能不能演。scene 可以是手排的，也可以是亂擺的 */
export function judge(scene: Scene): Made | null {
  const total = scene.pushes + scene.cards.length;
  const s = open(scene);
  const analysis = solve(s, total);
  if (analysis.min !== total || !analysis.solution) return null;
  const { result, ready } = analysis.solution;
  // 你親手推下去的不能超過三分之一，主菜要是他們自己打自己
  if (ready.actors.filter((a) => a.out).length > Math.floor(scene.actors.length / 3)) return null;
  if (spice(result) < scene.actors.length * 2 || idle(scene, analysis)) return null;
  // 三尊以上不准一招收工
  if (total > 1 && variety(analysis) < Math.min(3, scene.actors.length - 1)) return null;
  if (brute(s) || (total > 1 && greedy(s))) return null;
  return { scene, analysis, difficulty: rate(scene, analysis) };
}

/** 從種子開始找 want 齣合格的，最多擺 limit 次 */
export function make(seed: number | string, spec: Spec, want = 1, limit = 200_000): Made[] {
  const rng = createRng(seed);
  const found: Made[] = [];
  for (let i = 0; i < limit && found.length < want; i++) {
    const scene = sketch(rng, spec);
    const made = scene && plausible(scene) ? judge(scene) : null;
    if (made) found.push(made);
  }
  return found;
}

const EASY: Kind[] = ['blade', 'ram', 'bomb'];
const MORE: Kind[] = [...EASY, 'dart', 'spear'];
const ALL: Kind[] = [...MORE, 'palm', 'spin'];

/** 今日戲碼：索引是星期幾（0 是星期天）。星期一好心，星期天壞心 */
export const WEEK: Spec[] = [
  { foes: 6, pushes: 3, cards: 0, kinds: ALL, rocks: 1, holes: 1 },
  { foes: 3, pushes: 1, cards: 0, kinds: [...EASY, 'dart'], rocks: 0, holes: 0 },
  { foes: 3, pushes: 2, cards: 0, kinds: MORE, rocks: 0, holes: 0 },
  { foes: 4, pushes: 2, cards: 0, kinds: ALL, rocks: 1, holes: 0 },
  { foes: 4, pushes: 1, cards: 1, kinds: ALL, rocks: 0, holes: 1 },
  { foes: 5, pushes: 2, cards: 0, kinds: ALL, rocks: 1, holes: 1 },
  { foes: 5, pushes: 2, cards: 1, kinds: ALL, rocks: 1, holes: 0 },
];

/** 連本戲：from 是從第幾幕開始用這一檔 */
export const TOUR: (Spec & { from: number })[] = [
  { from: 1, foes: 2, pushes: 1, cards: 0, kinds: EASY, rocks: 0, holes: 0 },
  { from: 3, foes: 3, pushes: 1, cards: 0, kinds: [...EASY, 'dart'], rocks: 1, holes: 0 },
  { from: 5, foes: 3, pushes: 2, cards: 0, kinds: MORE, rocks: 0, holes: 1, star: 'spear' },
  { from: 8, foes: 4, pushes: 2, cards: 0, kinds: ALL, rocks: 1, holes: 1, star: 'palm' },
  { from: 11, foes: 4, pushes: 2, cards: 0, kinds: ALL, rocks: 2, holes: 1, star: 'spin' },
  { from: 14, foes: 5, pushes: 2, cards: 0, kinds: ALL, rocks: 1, holes: 1 },
  { from: 18, foes: 5, pushes: 3, cards: 0, kinds: ALL, rocks: 2, holes: 1 },
  { from: 23, foes: 6, pushes: 3, cards: 0, kinds: ALL, rocks: 2, holes: 2 },
];

// ── 存檔格式 ──

const KIND_CODE: Record<Kind, string> = { blade: 'b', spear: 's', dart: 'd', ram: 'r', palm: 'p', spin: 'w', bomb: 'f' };
const CARD_CODE: Record<Card, string> = { shove: 'v', turn: 't', swap: 'x', mute: 'm', rush: 'r', encore: 'e' };
const flip = <T extends string>(o: Record<T, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k])) as Record<string, T>;
const CODE_KIND = flip(KIND_CODE);
const CODE_CARD = flip(CARD_CODE);
const put = (p: Pos) => (p.y * COLS + p.x).toString(36);
const get = (c: string) => cell(parseInt(c, 36));

/** 一齣戲壓成二十幾個字：推數、主角、每尊（種類＋位置＋面向）.石頭.活門.附贈的招 */
export const pack = (s: Scene): string =>
  `${s.pushes}${put(s.hero)}${s.actors.map((a) => KIND_CODE[a.kind] + put(a) + a.dir).join('')}.${s.rocks.map(put).join('')}.${s.holes.map(put).join('')}.${s.cards.map((c) => CARD_CODE[c]).join('')}`;

export function unpack(text: string): Scene {
  const [main, rocks, holes, cards] = text.split('.');
  const actors: Scene['actors'] = [];
  for (let i = 2; i < main.length; i += 3) actors.push({ kind: CODE_KIND[main[i]], ...get(main[i + 1]), dir: Number(main[i + 2]) as Dir });
  return {
    hero: get(main[1]),
    actors,
    rocks: [...rocks].map(get),
    holes: [...holes].map(get),
    pushes: Number(main[0]),
    cards: [...cards].map((c) => CODE_CARD[c]),
  };
}

/** 左右相反的同一齣。規則左右對稱，解法也只是反過來，等於庫存多一倍 */
export function mirror(s: Scene): Scene {
  const m = <T extends Pos>(p: T): T => ({ ...p, x: COLS - 1 - p.x });
  return {
    ...s,
    hero: m(s.hero),
    rocks: s.rocks.map(m),
    holes: s.holes.map(m),
    actors: s.actors.map((a) => ({ ...m(a), dir: (a.dir === 1 ? 3 : a.dir === 3 ? 1 : a.dir) as Dir })),
  };
}
