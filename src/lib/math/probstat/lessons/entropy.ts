/**
 * 第 6 課的規則：用是非題問出「他今天吃了什麼」。
 * 一棵問題樹給每種點心一個題數；題數平均起來，和熵、KL 散度是完全相等的關係，不是比喻：
 *   題數 l 的點心，等於你相信它出現的機率是 2^-l；平均題數＝H(p)＋D(p‖q)。
 * entropy.test.ts 把這些等式和「最少幾題」都驗過一遍。
 */
import type { Pt } from '@/lib/math/paper/pen';

export const KINDS = ['鹹酥雞', '珍奶', '車輪餅', '布丁', '茶葉蛋', '榴槤'] as const;
export const DURIAN = 5;
/** 這 16 天他吃了什麼：1/2、1/4、1/8、1/16、1/16，問得好的話剛好等於熵 */
export const FIRST = [8, 4, 2, 1, 1, 0];
export const DAYS = 16;

export interface Node {
  /** 走到這裡時，還有哪幾種可能 */
  kinds: readonly number[];
  /** 問了「是 yes.kinds 這幾種之一嗎？」。沒問就是還沒分的一堆，或只剩一種 */
  yes?: Node;
  no?: Node;
}

export const root = (): Node => ({ kinds: [0, 1, 2, 3, 4] });
export const isAsked = (n: Node): n is Node & { yes: Node; no: Node } => !!n.yes;

/** 從樹根走到某個節點：'y' 往「是」，'n' 往「不是」 */
export type Path = string;

export function at(tree: Node, path: Path): Node {
  return [...path].reduce((n, c) => (c === 'y' ? n.yes! : n.no!), tree);
}

function replace(tree: Node, path: Path, node: Node): Node {
  if (!path) return node;
  return path[0] === 'y' ? { ...tree, yes: replace(tree.yes!, path.slice(1), node) } : { ...tree, no: replace(tree.no!, path.slice(1), node) };
}

/** 問一題。圈了全部或一種都沒圈，等於沒問，回傳 null */
export function ask(tree: Node, path: Path, picked: readonly number[]): Node | null {
  const { kinds } = at(tree, path);
  const yes = kinds.filter((k) => picked.includes(k));
  const no = kinds.filter((k) => !picked.includes(k));
  if (!yes.length || !no.length) return null;
  return replace(tree, path, { kinds, yes: { kinds: yes }, no: { kinds: no } });
}

/** 擦掉一題，底下跟著全部擦掉 */
export const erase = (tree: Node, path: Path): Node => replace(tree, path, { kinds: at(tree, path).kinds });

/** 樹上每一個節點，先左後右 */
export function walk(tree: Node, path: Path = ''): { node: Node; path: Path }[] {
  return [{ node: tree, path }, ...(isAsked(tree) ? [...walk(tree.yes, `${path}y`), ...walk(tree.no, `${path}n`)] : [])];
}

/** 還沒問完的那幾堆 */
export const unfinished = (tree: Node): Path[] => walk(tree).filter(({ node }) => !isAsked(node) && node.kinds.length > 1).map((n) => n.path);
export const isDone = (tree: Node): boolean => !unfinished(tree).length;

/** 每一種要問幾題。樹上沒有的，問到天黑也問不到 */
export function depths(tree: Node): number[] {
  const out = KINDS.map(() => Infinity);
  for (const { node, path } of walk(tree)) if (node.kinds.length === 1) out[node.kinds[0]] = path.length;
  return out;
}

/** 這個問法心裡想的那個同學：題數 l 就是相信機率 2^-l。每棵問完的樹加起來都剛好是 1 */
export const belief = (tree: Node): number[] => depths(tree).map((l) => 2 ** -l);

const sum = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
/** 0 天的項算 0，不管那一種要問幾題 */
const dot = (days: readonly number[], v: readonly number[]) => days.reduce((s, d, i) => s + (d ? d * v[i] : 0), 0);

/** 每一天都問一遍，總共幾題 */
export const total = (tree: Node, days: readonly number[]): number => dot(days, depths(tree));

/** 熵乘上天數：這些天，怎麼問都省不掉的題數 */
export function floorOf(days: readonly number[]): number {
  const n = sum(days);
  return dot(days, days.map((d) => Math.log2(n / d)));
}
export const entropy = (days: readonly number[]): number => floorOf(days) / sum(days);
/** D(p‖q)，bits */
export const divergence = (days: readonly number[], q: readonly number[]): number => {
  const n = sum(days);
  return dot(days, days.map((d, i) => Math.log2(d / n / q[i]))) / n;
};

/** 走到這一題的有幾天 */
export const visits = (node: Node, days: readonly number[]): number => sum(node.kinds.map((k) => days[k]));

/** 這一題白問了幾題：兩邊一樣多就沒有白問，全都答同一邊就整題白問 */
export function waste(node: Node, days: readonly number[]): number {
  if (!isAsked(node)) return 0;
  const n = visits(node, days);
  const y = visits(node.yes, days);
  if (!n) return 0;
  const h = [y / n, 1 - y / n].reduce((s, p) => s - (p ? p * Math.log2(p) : 0), 0);
  return n * (1 - h);
}

/** 霍夫曼：每次把最少的兩堆併起來，得到總題數最少的問法 */
export function cleverest(days: readonly number[], kinds: readonly number[] = [0, 1, 2, 3, 4]): Node {
  let piles: { node: Node; n: number }[] = kinds.map((k) => ({ node: { kinds: [k] }, n: days[k] }));
  while (piles.length > 1) {
    piles = piles.sort((a, b) => b.n - a.n);
    const [b, a] = [piles.pop()!, piles.pop()!];
    const all = [...a.node.kinds, ...b.node.kinds].sort((x, y) => x - y);
    piles.push({ node: { kinds: all, yes: a.node, no: b.node }, n: a.n + b.n });
  }
  return piles[0].node;
}

/* ------------------------------------------------ 圈起來 */

/** 圈到哪幾種：一種點心有一半以上在圈裡就算 */
export function circled(loop: readonly Pt[], items: readonly { kind: number; at: Pt }[]): number[] {
  const seen = new Map<number, [number, number]>();
  for (const { kind, at } of items) {
    const [inn, all] = seen.get(kind) ?? [0, 0];
    seen.set(kind, [inn + (inside(at, loop) ? 1 : 0), all + 1]);
  }
  return [...seen].filter(([, [inn, all]]) => inn >= all / 2).map(([k]) => k);
}

export function inside([x, y]: Pt, polygon: readonly Pt[]): boolean {
  let odd = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}
