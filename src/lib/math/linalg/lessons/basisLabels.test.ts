import { describe, expect, it } from 'vitest';
import type { Pt } from '../../paper/pen';
import { Plot } from '../../paper/plot';
import { ASK, SLIPS, TELL, toHers, toMine, type Basis, type Slip } from './basis';
import type { Board } from './basisDraw';
import { candyBox, countSpots, fingerBoxes, holeBox, holeSize, nameAt, pair, ringBox, saySpot, slipShape, tagSpot } from './basisLabels';
import { around, overlap, type Box } from './spots';

/** 桌機第一屏、小筆電、手機。紙的範圍和留白照 basisMount.ts */
const PAPERS = [
  { name: '桌機', w: 1280, h: 747, covered: 371, small: false },
  { name: '小筆電', w: 1024, h: 600, covered: 330, small: false },
  { name: '手機', w: 390, h: 472, covered: 0, small: true },
  { name: '窄手機', w: 360, h: 400, covered: 0, small: true },
].map(({ name, w, h, covered, small }) => {
  const p = new Plot({} as CanvasRenderingContext2D);
  p.covered = covered;
  if (small) p.fit(w, h, { x: [-2.8, 4.4], y: [-1.3, 5.6] }, { top: 12, right: 8, bottom: 12, left: 8 });
  else p.fit(w, h, { x: [-4.4, 5.2], y: [-1.5, 5.2] }, { top: 20, right: 20 + covered, bottom: 20, left: 24 });
  const button: Box = small ? [w - 116, h - 60, w - 4, h - 4] : [w - covered - 124, h - 66, w - covered - 12, h - 10];
  return { name, p, small, button };
});

const hole = (at: Pt) => ({ at, open: 1, seed: 1 });
function board(small: boolean, slip: Slip, more: Partial<Board>): Board {
  return {
    basis: slip, candy: null, sheet: 1, arrows: 1, tags: 0, walk: null, ring: null, holes: [], finger: null,
    slip: { from: '', text: '', sway: 0 }, say: '', sayBy: null, sayHand: null, row: null, grabs: [], hush: false, moving: false,
    taken: [], keep: { tag: -1 }, left: small ? 10 : 72, small, ...more,
  };
}
const inside = (p: Plot, b: Box) => b[0] >= 9 && b[1] >= 5 && b[2] <= p.w - p.covered - 9 && b[3] <= p.h - 5;
const under = (p: Plot, small: boolean) => slipShape(p, { small, left: 10 }).box[3];

describe('字會自己讓開', () => {
  for (const { name, p, small, button } of PAPERS) {
    const type = small ? 20 : 27;
    /** 手機看得到、又不會被紙條蓋住的格子點 */
    const spots: Pt[] = [];
    for (let x = -2; x <= 4; x++) for (let y = -1; y <= 4; y++) spots.push([x, y]);

    it(`${name}：戳錯時的紅字不壓到洞、手指、紅圈圈`, () => {
      const hits: string[] = [];
      const check = (d: Board, tell: string) => {
        const { box } = saySpot(p, d, type, under(p, small));
        const must = [...d.holes.map((h) => holeBox(p, h.at)), ...(d.ring ? [ringBox(p, d.ring.at)] : []), ...fingerBoxes(p, d.sayBy!, small)];
        // 她數的步數、箭頭的名字也不能被紅字蓋掉
        if (d.walk) must.push(...countSpots(p, d, d.walk.says).map((c) => c.box), ...[d.basis.b1, d.basis.b2].map((tip) => around(nameAt(p, d, tip).at, small ? 10 : 13)));
        if (!inside(p, box) || must.some((m) => overlap(box, m) > 0)) hits.push(tell);
      };
      for (const at of spots) {
        check(board(small, SLIPS[0], { sheet: 0, arrows: 0, holes: [hole(at)], say: '空的。照紙條上的數字戳', sayBy: at, sayHand: at }), `第一下 ${at}`);
        for (const s of SLIPS) {
          const target = toMine(s, s.says);
          if (String(at) === String(target)) continue;
          const holes = [hole(s.says), hole(at)];
          const walk = { says: s.says, steps: 9 };
          check(board(small, s, { holes, walk, ring: { at: target, k: 1 }, say: '空的。看紅圈圈', sayBy: at, sayHand: at }), `糖在 ${pair(s.says)}，再戳 ${at}`);
          check(board(small, s, { holes, walk, ring: { at: target, k: 1 }, say: `她的 ${pair(s.says)}`, sayBy: target, sayHand: [3.2, 0.4] }), `圈起來 ${pair(s.says)}`);
        }
        const mine = String(at) === String(ASK.says);
        check(board(small, ASK, { sheet: 0, holes: [hole(ASK.says), hole(at)], say: mine ? `空的。那是你的 ${pair(at)}` : `空的。這是她的 ${pair(toHers(ASK, at)!)}`, sayBy: at, sayHand: at }), `第一題 ${at}`);
      }
      expect([...new Set(hits)]).toEqual([]);
    });

    it(`${name}：她數的步數不壓到任何兩個洞、紅圈圈、糖，彼此也不相撞`, () => {
      const hits: string[] = [];
      for (const s of [...SLIPS, ASK, { ...TELL, says: toHers(TELL, [-1, 2])! }]) {
        const target = toMine(s, s.says);
        // 離路一格以上的洞碰不到步數
        const path = [[0, 0], toMine(s, [s.says[0], 0]), target];
        const by = spots.filter((v) => [0, 1].every((a) => v[a] >= Math.min(...path.map((q) => q[a])) - 1 && v[a] <= Math.max(...path.map((q) => q[a])) + 1));
        for (const [i, one] of by.entries())
          for (const [j, two] of by.slice(i + 1).entries()) {
            // 平常跳著測，test:sim 才每一對都走（labels.sim.test.ts）
            if (!process.env.SIM && (i + j) % 4) continue;
            const holes = [hole(one), hole(two)];
            for (const more of [{ holes, ring: { at: target, k: 1 } }, { holes, candy: { at: target, rise: 1 } }]) {
              const d = board(small, s, more);
              /** 字的方塊離洞心多近 */
              const near = (c: Box, at: Pt) => {
                const [x, y] = p.px(at);
                return Math.hypot(Math.max(c[0] - x, x - c[2], 0), Math.max(c[1] - y, y - c[3], 0)) / holeSize(p);
              };
              const counts = countSpots(p, d, s.says).map((c) => c.box);
              for (const tip of [s.b1, s.b2]) {
                const { at, size } = nameAt(p, d, tip);
                if (holes.some((h) => near(around(at, size * 0.55), h.at) < 1.35)) hits.push(`${pair(s.says)} 的箭頭 ${tip} 名字被洞蓋住`);
              }
              if (counts.some((c, k) => !inside(p, c) || holes.some((h) => near(c, h.at) < 1.35) || (more.ring ? near(c, target) < 1.45 : overlap(c, candyBox(p, target)) > 0) || counts.some((o, j) => j > k && overlap(c, o) > 0))) hits.push(`${pair(s.says)} 戳了 ${one} 和 ${two}`);
            }
          }
      }
      expect([...new Set(hits)]).toEqual([]);
    });

    it(`${name}：你說、她說不壓到洞、糖、按鈕，也不出紙`, () => {
      const hits: string[] = [];
      const flat: Basis = { b1: [1.7, 0.4], b2: [-1.7, -0.4] };
      for (const s of SLIPS)
        for (const at of [toMine(s, s.says), ...spots])
          for (const b of [s, flat]) {
            // 糖自己就在按鈕底下，旁邊的字救不了
            if (overlap(candyBox(p, at), button) > 0) continue;
            const hers = toHers(b, at);
            const d = board(small, { ...s, ...b }, { tags: 1, candy: { at, rise: 1 }, holes: [hole(s.says), hole(toMine(s, s.says))], taken: [button] });
            const { box } = tagSpot(p, d, hers);
            if (!inside(p, box) || [...d.holes.map((h) => holeBox(p, h.at)), candyBox(p, at), button].some((m) => overlap(box, m) > 0)) hits.push(`${pair(s.says)} 糖搬到 ${at}${hers ? '' : '，壓扁'}`);
          }
      expect([...new Set(hits)]).toEqual([]);
    });
  }

  it('拉她的箭頭時，標籤不會來回跳', () => {
    for (const { name, p, small, button } of PAPERS)
      for (const s of SLIPS) {
        const at = toMine(s, s.says);
        const holes = [hole(s.says), hole(at)];
        /** 走一趟，看標籤換了幾次位置 */
        const jumps = (path: (k: number) => Basis) => {
          let stay = -1;
          let n = 0;
          for (let i = 0; i <= 100; i++) {
            const b = path(i / 100);
            const { pick } = tagSpot(p, board(small, { ...s, ...b }, { tags: 1, candy: { at, rise: 1 }, holes, taken: [button], moving: true }), toHers(b, at), undefined, stay);
            if (stay >= 0 && pick !== stay) n++;
            stay = pick;
          }
          return n;
        };
        const turn = ([x, y]: Pt, k: number): Pt => {
          const t = Math.atan2(y, x) + (k * 2 - 1) * 1.2;
          return [Math.cos(t) * Math.hypot(x, y), Math.sin(t) * Math.hypot(x, y)];
        };
        const where = `${name} ${pair(s.says)}`;
        // 沒人碰的時候自己拉的那一段（basisMount 的 wiggle）
        const wave = (k: number) => Math.sin(k * Math.PI * 2) * 0.55;
        expect(jumps((k) => ({ b1: [s.b1[0] + wave(k), s.b1[1] - wave(k) * 0.6], b2: s.b2 })), where).toBeLessThanOrEqual(2);
        expect(jumps((k) => ({ b1: turn(s.b1, k), b2: s.b2 })), where).toBeLessThanOrEqual(4);
        expect(jumps((k) => ({ b1: s.b1, b2: turn(s.b2, k) })), where).toBeLessThanOrEqual(4);
      }
  });
});
