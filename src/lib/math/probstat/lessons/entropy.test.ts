import { describe, expect, it } from 'vitest';
import { DAYS, FIRST, ask, belief, circled, cleverest, depths, divergence, entropy, erase, floorOf, isAsked, isDone, root, total, unfinished, visits, walk, waste, type Node } from './entropy';

const q = (tree: Node, path: string, picked: number[]) => ask(tree, path, picked)!;
/** 鹹酥雞？珍奶？車輪餅？布丁？ */
const chain = () => q(q(q(q(root(), '', [0]), 'n', [1]), 'nn', [2]), 'nnn', [3]);
/** 照種類的數量對半切：{鹹酥雞、珍奶}、{其他三種} */
const byCount = () => q(q(q(q(root(), '', [0, 1]), 'y', [0]), 'n', [2]), 'nn', [3]);

/** 五種點心所有問得完的樹 */
function every(node: Node): Node[] {
  if (node.kinds.length === 1) return [node];
  const [first, ...rest] = node.kinds;
  const out: Node[] = [];
  // 固定第一種在「是」那邊，左右對調的不重複算
  for (let m = 0; m < 2 ** rest.length - 1; m++) {
    const yes = [first, ...rest.filter((_, i) => m & (1 << i))];
    const no = rest.filter((_, i) => !(m & (1 << i)));
    for (const a of every({ kinds: yes })) for (const b of every({ kinds: no })) out.push({ kinds: node.kinds, yes: a, no: b });
  }
  return out;
}
const ALL = every(root());
const people = [FIRST, [1, 1, 2, 4, 8, 0], [4, 3, 3, 3, 3, 0], [16, 0, 0, 0, 0, 0], [5, 5, 3, 2, 1, 0], [0, 8, 0, 8, 0, 0]];

describe('問題樹', () => {
  it('五種點心有 105 種問法', () => expect(ALL.length).toBe(105));

  it('16 天最少 30 題，平均 1.875，剛好是熵', () => {
    expect(total(chain(), FIRST)).toBe(30);
    expect(entropy(FIRST)).toBeCloseTo(1.875, 12);
    expect(Math.min(...ALL.map((t) => total(t, FIRST)))).toBe(30);
  });

  it('照種類的數量切，要 34 題，平均 2.125', () => expect(total(byCount(), FIRST) / DAYS).toBe(2.125));

  it('換一個喜好顛倒的同學，照舊問：57 題，白問 27 題', () => {
    const other = [1, 1, 2, 4, 8, 0];
    expect(total(chain(), other) / DAYS).toBe(3.5625);
    expect(divergence(other, belief(chain()))).toBeCloseTo(1.6875, 12);
  });

  it('平均題數＝熵＋KL，每一棵樹、每一個人都成立', () => {
    for (const t of ALL) {
      expect(belief(t).reduce((a, b) => a + b)).toBeCloseTo(1, 12);
      for (const p of people) expect(total(t, p) / DAYS).toBeCloseTo(entropy(p) + divergence(p, belief(t)), 10);
    }
  });

  it('每一題白問的加起來，就是全部白問的', () => {
    for (const t of ALL) for (const p of people) expect(walk(t).reduce((s, n) => s + waste(n.node, p), 0)).toBeCloseTo(total(t, p) - floorOf(p), 9);
  });

  it('霍夫曼就是最少的，而且比熵多不到一題', () => {
    for (const p of people) {
      const best = total(cleverest(p), p);
      expect(best).toBe(Math.min(...ALL.map((t) => total(t, p))));
      expect(best / DAYS).toBeLessThan(entropy(p) + 1 + 1e-9);
      expect(best / DAYS).toBeGreaterThanOrEqual(entropy(p) - 1e-9);
    }
  });

  it('每一種問法都剛好有一個同學是一題都不白問的，而且 16 天排得出來', () => {
    for (const t of ALL) {
      const days = belief(t).map((v) => v * DAYS);
      expect(days.every(Number.isInteger)).toBe(true);
      expect(divergence(days, belief(t))).toBeCloseTo(0, 12);
    }
  });

  it('題目裡沒有榴槤，他卻吃了：無限多題；反過來，問了他從不吃的，只是多花幾題', () => {
    expect(depths(chain())[5]).toBe(Infinity);
    expect(total(chain(), [7, 4, 2, 1, 1, 1])).toBe(Infinity);
    expect(divergence([7, 4, 2, 1, 1, 1], belief(chain()))).toBe(Infinity);
    expect(total(chain(), [16, 0, 0, 0, 0, 0])).toBe(16);
  });

  it('全部都圈、一種都沒圈，等於沒問', () => {
    expect(ask(root(), '', [0, 1, 2, 3, 4])).toBeNull();
    expect(ask(root(), '', [])).toBeNull();
  });

  it('筆記寫的「一題平均最多砍掉一半」：運氣好一次剩一天，平均下來還是剩一半以上', () => {
    // 所有的圈法：答完剩幾天的平均
    for (let m = 1; m < 31; m++) {
      const t = ask(root(), '', [0, 1, 2, 3, 4].filter((k) => (m >> k) & 1))!;
      const [y, n] = [visits(t.yes!, FIRST), visits(t.no!, FIRST)];
      expect((y * y + n * n) / DAYS).toBeGreaterThanOrEqual(DAYS / 2);
    }
    expect(visits(ask(root(), '', [4])!.yes!, FIRST)).toBe(1);
  });

  it('擦掉一題，底下一起不見，上面還在', () => {
    const t = erase(chain(), 'n');
    expect(isAsked(t)).toBe(true);
    expect(unfinished(t)).toEqual(['n']);
    expect(isDone(chain())).toBe(true);
  });
});

describe('圈起來', () => {
  const loop = [[0, 0], [10, 0], [10, 10], [0, 10]] as const;
  it('一半以上在圈裡才算那一種', () => {
    const items = [{ kind: 0, at: [2, 2] }, { kind: 0, at: [20, 2] }, { kind: 1, at: [20, 20] }, { kind: 1, at: [21, 20] }, { kind: 1, at: [5, 5] }, { kind: 2, at: [9, 9] }] as const;
    expect(circled(loop, items)).toEqual([0, 2]);
  });
});
