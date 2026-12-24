import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aim, count, inDanger, open, pathTo, perform, reach, region, tryMove, walk, type Card, type Dir, type Kind, type Pos, type Scene, type State } from './core';
import { TOUR, WEEK, mirror, pack, unpack } from './generator';
import { DAILY, TOUR_POOL } from './pool';
import { WARMUPS, daily, newRun, offers, oldBest, store, streakOn, tour, warmup, winDaily } from './program';
import { brute, greedy, hint, solve } from './solver';
import { numeral, playName, remark } from './words';

const P = (x: number, y: number): Pos => ({ x, y });
const [UP, RIGHT, DOWN, LEFT] = [0, 1, 2, 3] as Dir[];
type Foe = [Kind, number, number, Dir];
function stage(hero: Pos, foes: Foe[], more: Partial<Scene> = {}): State {
  return open({ hero, actors: foes.map(([kind, x, y, dir]) => ({ kind, x, y, dir })), rocks: [], holes: [], pushes: 9, cards: [], ...more });
}
const after = (s: State, move: Parameters<typeof tryMove>[1], id: number, dir: Dir): State => {
  const plan = tryMove(s, move, id, dir);
  if (typeof plan === 'string') throw new Error(plan);
  return plan.next;
};
const outs = (s: State) => perform(s).end.actors.map((a) => a.out);

describe('你先動', () => {
  it('推：整排一起退一格，自己留在原地；推完次數少一次，舊局面不變', () => {
    const s = stage(P(0, 2), [['blade', 1, 2, UP], ['spear', 2, 2, UP]]);
    const next = after(s, 'push', 0, RIGHT);
    expect(next.actors.map((a) => a.x)).toEqual([2, 3]);
    expect(next.hero).toEqual(P(0, 2));
    expect([s.pushes, next.pushes]).toEqual([9, 8]);
    expect(s.actors.map((a) => a.x)).toEqual([1, 2]);
  });
  it('推出左、右、前面的台邊與活門會掉下去；後面是牆，推不動', () => {
    expect(after(stage(P(1, 2), [['blade', 0, 2, UP]]), 'push', 0, LEFT).actors[0].out).toBe(true);
    expect(after(stage(P(1, 3), [['blade', 1, 4, UP]]), 'push', 0, DOWN).actors[0].out).toBe(true);
    expect(after(stage(P(1, 2), [['blade', 2, 2, UP]], { holes: [P(3, 2)] }), 'push', 0, RIGHT).actors[0].out).toBe(true);
    expect(tryMove(stage(P(1, 1), [['blade', 1, 0, UP]]), 'push', 0, UP)).toBe('blocked');
    expect(tryMove(stage(P(1, 2), [['blade', 2, 2, UP]], { rocks: [P(3, 2)] }), 'push', 0, RIGHT)).toBe('blocked');
  });
  it('繞不到背後、沒次數、沒那張招，都說得出理由', () => {
    expect(tryMove(stage(P(3, 3), [['blade', 0, 2, UP]]), 'push', 0, RIGHT)).toBe('reach');
    expect(tryMove(stage(P(0, 2), [['blade', 1, 2, UP]], { pushes: 0 }), 'push', 0, RIGHT)).toBe('none-left');
    expect(tryMove(stage(P(0, 2), [['blade', 1, 2, UP]]), 'mute', 0, RIGHT)).toBe('none-left');
  });
  it('六張招各做各的事', () => {
    const foes: Foe[] = [['blade', 1, 2, UP], ['dart', 3, 2, UP]];
    const cards: Card[] = ['shove', 'turn', 'swap', 'mute', 'rush', 'encore'];
    const s = stage(P(0, 2), foes, { cards });
    expect(after(s, 'shove', 0, RIGHT).actors.map((a) => a.x)).toEqual([4, 5]);
    expect(after(s, 'turn', 0, DOWN).actors[0].dir).toBe(DOWN);
    expect(after(s, 'mute', 0, UP).actors[0].mute).toBe(true);
    expect(after(s, 'encore', 0, UP).actors[0].encore).toBe(true);
    expect(after(s, 'rush', 1, UP).script).toEqual([1, 0]);
    const swapped = after(s, 'swap', 0, LEFT);
    expect([swapped.hero, swapped.actors[0].x]).toEqual([P(1, 2), 0]);
    expect(after(s, 'turn', 0, DOWN).cards).not.toContain('turn');
    expect(tryMove(s, 'turn', 0, UP)).toBe('pointless');
  });
  it('換位：旁邊有人就兩個對調', () => {
    const s = stage(P(0, 0), [['blade', 1, 2, UP], ['dart', 2, 2, DOWN]], { cards: ['swap'] });
    expect(after(s, 'swap', 0, RIGHT).actors.map((a) => [a.x, a.dir])).toEqual([[2, UP], [1, DOWN]]);
  });
  it('走路免費，但走不進人、石頭和洞', () => {
    const s = stage(P(0, 0), [['blade', 1, 0, UP]], { rocks: [P(1, 1)], holes: [P(1, 2)] });
    expect(walk(s, P(3, 0))?.pushes).toBe(9);
    expect(pathTo(s, P(0, 4))).toHaveLength(4);
    for (const p of [P(1, 0), P(1, 1), P(1, 2)]) expect(walk(s, p)).toBeNull();
  });
  it('求解器用的位元版走路和畫面用的路線永遠一致', () => {
    for (const code of [...DAILY[0].split(' '), ...TOUR_POOL[7].split(' ')]) {
      const s = open(unpack(code));
      expect([...reach(s).keys()].reduce((m, i) => m | (1 << i), 0)).toBe(region(s));
    }
  }, 60_000);
});

describe('敲鑼之後', () => {
  it('不看是誰，打到就算：劈一格、刺兩格、飛刀打第一個', () => {
    const line: Foe[] = [['bomb', 5, 4, DOWN], ['palm', 5, 0, UP]];
    expect(outs(stage(P(0, 4), [['blade', 1, 1, RIGHT], ['palm', 2, 1, UP], ...line]))[1]).toBe(true);
    expect(outs(stage(P(0, 4), [['spear', 0, 1, RIGHT], ['palm', 1, 1, UP], ['palm', 2, 1, UP]])).slice(1)).toEqual([true, true]);
    expect(outs(stage(P(0, 4), [['dart', 0, 1, RIGHT], ['palm', 2, 1, UP], ['palm', 4, 1, UP]]))).toEqual([false, true, false]);
  });
  it('石頭擋得住槍、飛刀和鐵頭陀', () => {
    const rocks = [P(1, 1)];
    for (const kind of ['spear', 'dart', 'ram'] as Kind[]) expect(outs(stage(P(0, 4), [[kind, 0, 1, RIGHT], ['palm', 2, 1, UP]], { rocks }))).toEqual([false, false]);
  });
  it('鐵頭陀一路撞到底：路上全倒，自己摔下台；後面是牆就停', () => {
    expect(outs(stage(P(0, 4), [['ram', 0, 1, RIGHT], ['palm', 2, 1, UP], ['palm', 4, 1, UP]]))).toEqual([true, true, true]);
    const up = perform(stage(P(0, 4), [['ram', 3, 3, UP]]));
    expect(up.end.actors[0]).toMatchObject({ x: 3, y: 0, out: false });
    expect(outs(stage(P(0, 4), [['ram', 0, 1, RIGHT]], { holes: [P(3, 1)] }))).toEqual([true]);
  });
  it('鐵頭陀撞到鞭炮，兩個一起沒了', () => {
    expect(outs(stage(P(0, 4), [['ram', 0, 1, RIGHT], ['bomb', 3, 1, DOWN]]))).toEqual([true, true]);
  });
  it('白眉仙只推人：推兩格，會推下台，也會推進活門', () => {
    const r = perform(stage(P(0, 4), [['palm', 1, 1, RIGHT], ['blade', 2, 1, UP]]));
    expect(r.end.actors[1]).toMatchObject({ x: 4, out: false });
    expect(outs(stage(P(0, 4), [['palm', 3, 1, RIGHT], ['blade', 4, 1, UP]]))[1]).toBe(true);
  });
  it('雙斧鬼砍四邊，再往前踉蹌一步，站在台邊就自己摔下去', () => {
    const r = perform(stage(P(0, 4), [['spin', 5, 2, RIGHT], ['palm', 5, 1, UP], ['palm', 4, 2, UP], ['palm', 4, 1, UP]]));
    expect(r.end.actors.map((a) => a.out)).toEqual([true, true, true, false]);
  });
  it('鞭炮被打到會提早炸，一個接一個', () => {
    const r = perform(stage(P(0, 4), [['blade', 0, 0, RIGHT], ['bomb', 1, 0, DOWN], ['bomb', 2, 1, DOWN], ['palm', 3, 2, UP]]));
    expect(r.end.actors.map((a) => a.out)).toEqual([true, true, true, true]);
    expect(r.win).toBe(true);
  });
  it('照順序演：先倒的就不用演了', () => {
    const s = stage(P(5, 4), [['blade', 1, 1, RIGHT], ['blade', 2, 1, LEFT]]);
    expect(outs(s)).toEqual([false, true]);
    expect(outs({ ...s, script: [1, 0] })).toEqual([true, false]);
  });
  it('忘詞不演，安可演兩次', () => {
    const mute = stage(P(5, 4), [['blade', 1, 1, RIGHT], ['palm', 2, 1, UP]], { cards: ['mute'] });
    expect(outs(after(mute, 'mute', 0, UP))).toEqual([false, false]);
    const again = stage(P(0, 4), [['dart', 0, 1, RIGHT], ['palm', 2, 1, UP], ['palm', 4, 1, UP]], { cards: ['encore'] });
    expect(outs(after(again, 'encore', 0, UP))).toEqual([false, true, true]);
  });
  it('你被打到就喊卡，後面的人不演了', () => {
    const r = perform(stage(P(2, 1), [['blade', 1, 1, RIGHT], ['blade', 4, 4, UP]]));
    expect(r.win).toBe(false);
    expect(r.end.heroOut).toBe(true);
    expect(r.events.filter((e) => e.t === 'act')).toHaveLength(1);
  });
  it('地上的標記和真的打到的範圍一致，站上去就會抖', () => {
    const s = stage(P(2, 1), [['blade', 1, 1, RIGHT]]);
    expect(inDanger(s)).toBe(true);
    expect(inDanger(walk(s, P(2, 3))!)).toBe(false);
    const swing = perform(s).events.find((e) => e.t === 'swing');
    expect(swing && 'cells' in swing && swing.cells).toEqual(aim(s, 0));
  });
  it('同一個局面每次都演出一樣的結果，而且不會改到原本的局面', () => {
    const s = open(unpack(DAILY[0].split(' ')[0]));
    const before = JSON.stringify(s);
    expect(perform(s)).toEqual(perform(s));
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('暖場', () => {
  it.each(WARMUPS.map((w, i) => [w.title, i + 1] as const))('%s：剛好用完招就有解，解法不超過兩種', (_, n) => {
    const { scene } = warmup(n);
    const a = solve(open(scene));
    expect(a.min).toBe(scene.pushes + scene.cards.length);
    expect(a.ways).toBeLessThanOrEqual(2);
  });
  it('前兩幕的推法很少，亂推也有兩成以上會過', () => {
    for (const n of [1, 2]) {
      const a = solve(open(warmup(n).scene));
      expect(a.ways / a.leaves).toBeGreaterThan(0.2);
    }
  });
});

describe('庫存', () => {
  const rows = [
    ...DAILY.map((list, i) => ['今日戲碼', i, list, WEEK[i], 56] as const),
    ...TOUR_POOL.map((list, i) => ['連本戲', i, list, TOUR[i], 28] as const),
  ];
  // 週六、週日的題目一題要解零點幾秒，平常抽四分之一；重排庫存後用 FULL=1 全部重解
  const every = (spec: { pushes: number; cards: number }) => (process.env.FULL || spec.pushes + spec.cards < 3 ? 1 : 4);
  it.each(rows)('%s第 %i 檔：每一齣都要剛好用完招才有解，硬打、短視都過不了', (_, __, list, spec, size) => {
    const codes = list.split(' ');
    expect(codes).toHaveLength(size);
    for (const code of codes.filter((_, i) => i % every(spec) === 0)) {
      const scene = unpack(code);
      expect(pack(scene)).toBe(code);
      expect(scene.actors).toHaveLength(spec.foes);
      const s = open(scene);
      expect(solve(s).min, code).toBe(spec.pushes + spec.cards);
      expect(brute(s), code).toBe(false);
      if (spec.pushes + spec.cards > 1) expect(greedy(s), code).toBe(false);
    }
  }, 120_000);
  it('沒有重複的題目', () => {
    const all = [...DAILY, ...TOUR_POOL].flatMap((l) => l.split(' '));
    expect(new Set(all).size).toBe(all.length);
  });
  it('左右相反還是同一題', () => {
    for (const code of DAILY[3].split(' ').slice(0, 20)) {
      const scene = unpack(code);
      const [a, b] = [solve(open(scene)), solve(open(mirror(scene)))];
      expect([b.min, b.ways]).toEqual([a.min, a.ways]);
      expect(pack(mirror(mirror(scene)))).toBe(code);
    }
  }, 120_000);
  it('照提詞一步一步做，一定贏', () => {
    for (const code of [...DAILY[5].split(' ').slice(0, 12), ...DAILY[6].split(' ').slice(0, 12), ...TOUR_POOL[7].split(' ').slice(0, 12)]) {
      let s = open(unpack(code));
      for (;;) {
        const h = hint(s)!;
        expect(h, code).not.toBeNull();
        if (!h.step) {
          expect(perform(walk(s, h.stand) ?? s).win, code).toBe(true);
          break;
        }
        s = after(s, h.step.move, h.step.id, h.step.dir);
      }
    }
  }, 120_000);
});

describe('戲單', () => {
  it('同一天大家同一題，連續兩年每天都不同', () => {
    expect(daily('2026-12-24')).toEqual(daily('2026-12-24'));
    const seen = new Set<string>();
    for (let i = 0; i < 730; i++) seen.add(pack(daily(new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10)).scene));
    expect(seen.size).toBe(730);
  });
  it('連本戲一趟不重複、越演越難、換個種子就是別齣', () => {
    const codes = Array.from({ length: 50 }, (_, i) => pack(tour(7, i + 1).scene));
    const plain = codes.map((c) => [c, pack(mirror(unpack(c)))].sort()[0]);
    expect(new Set(plain).size).toBe(50);
    expect(count(open(unpack(codes[0])))).toBeLessThan(count(open(unpack(codes[24]))));
    expect(pack(tour(8, 5).scene)).not.toBe(codes[4]);
  });
  it('獎賞是兩張不一樣的招，重新整理不會換', () => {
    const run = newRun(3);
    expect(new Set(offers(run)).size).toBe(2);
    expect(offers(run)).toEqual(offers(run));
  });
  it('國字、戲名、評語', () => {
    expect([1, 10, 11, 20, 35, 104].map(numeral)).toEqual(['一', '十', '十一', '二十', '三十五', '一零四']);
    const { scene } = warmup(1);
    expect(playName('a', scene)).toBe(playName('a', scene));
    const r = perform(open(scene));
    expect(remark(0, scene, r.events, r)).toBe('照演，打到你');
  });
});

describe('存檔', () => {
  let box: Record<string, string>;
  beforeEach(() => {
    box = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => void (box[k] = v) });
    return () => vi.unstubAllGlobals();
  });
  it('讀得到舊版紀錄，而且不動它', () => {
    expect(oldBest()).toBe(0);
    box['wemee.tactics.bestDepth'] = '7';
    expect(oldBest()).toBe(7);
    store.save({ ...store.load(), warm: 3 });
    expect(store.load().warm).toBe(3);
    expect(box['wemee.tactics.bestDepth']).toBe('7');
  });
  it('今日戲碼：連續天數、同一天只算一次、斷了重算', () => {
    let s = winDaily(store.load(), '2026-12-31');
    s = winDaily(s, '2027-01-01');
    expect([s.days, s.streak]).toEqual([2, 2]);
    expect(winDaily(s, '2027-01-01')).toBe(s);
    expect(winDaily(s, '2027-01-05')).toMatchObject({ days: 3, streak: 1 });
    // 昨天演完、今天還沒演不算斷；隔了一天就不能再說連續
    expect(['2027-01-01', '2027-01-02', '2027-01-03'].map((d) => streakOn(s, d))).toEqual([2, 2, 0]);
  });
});
