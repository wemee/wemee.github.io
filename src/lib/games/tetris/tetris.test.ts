import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { judge, measure, think, TetrisAgent, toBits, towards, WEIGHTS } from '@/lib/ai/agents/TetrisAgent';
import { CELLS, fallSeconds, GARBAGE, HIDDEN, kindOf, LIMITS, linksOf, TetrisCore, TETROMINO_TYPES, TYPE_INDEX, type TetrisAction, type TetrominoType } from '../TetrisCore';
import { BAR, HARMONY, MELODY } from './band';
import { ARR, DAS, Handling, Thumb, type TouchHost } from './handling';
import { DIFFICULTY, OPENING_ROWS, Pilot, TetrisMatch, type Difficulty, type Skill } from './match';
import { legacyBest, legacyMuted, records, soloBest } from './records';
import { ahead, check, CLOSE, review, THINK } from './review';
import { boardFx, drawPoster, fourFor, layoutFor, type Scene } from './poster';
import { drawProof, proofLayoutFor } from './proof';
import { INK, POSTER_FROM, SMALLEST } from './ink';
import { createRng } from '@/lib/kit/rng';

/** 用圖擺盤面：最後一行是盤底，. 是空的 */
function setup(core: TetrisCore, rows: string[]) {
  core.board = core.board.map((r) => r.map(() => 0));
  rows.forEach((row, i) => {
    [...row].forEach((c, x) => {
      if (c !== '.') core.board[core.height - rows.length + i][x] = GARBAGE;
    });
  });
}
const picture = (core: TetrisCore, rows: number) =>
  core.board.slice(-rows).map((r) => r.map((c) => (kindOf(c) ? '#' : '.')).join(''));

function give(core: TetrisCore, type: TetrominoType, x: number, y: number, rotation = 0) {
  core.current = { type, x, y: y + HIDDEN, rotation };
}
const fresh = (config = {}) => {
  const core = new TetrisCore({ seed: 7, ...config });
  core.reset();
  return core;
};
const ticks = (core: TetrisCore, n: number) => {
  for (let i = 0; i < n; i++) core.act('tick');
};

describe('規則', () => {
  it('七種方塊每袋各一個；兩個同種子的核心順序完全一樣', () => {
    const a = fresh();
    const b = fresh();
    const seen: TetrominoType[] = [];
    for (let i = 0; i < 70; i++) {
      expect(a.current!.type).toBe(b.current!.type);
      seen.push(a.current!.type);
      setup(a, []);
      setup(b, []);
      a.act('hardDrop');
      b.act('hardDrop');
    }
    for (let i = 0; i < 70; i += 7) expect(new Set(seen.slice(i, i + 7)).size).toBe(7);
  });

  it('Hold 不影響後面的順序，一塊只能換一次', () => {
    const core = fresh();
    const order = [core.current!.type, ...core.queue.slice(0, 5)];
    core.act('hold');
    expect(core.hold).toBe(order[0]);
    expect(core.current!.type).toBe(order[1]);
    core.act('hold');
    expect(core.current!.type).toBe(order[1]);
    core.act('hardDrop');
    expect(core.current!.type).toBe(order[2]);
    core.act('hold');
    expect(core.current!.type).toBe(order[0]);
  });

  it('SRS：四個方向轉一圈回到原位，T 的形狀照標準', () => {
    expect([...CELLS.T[1]].map(String).sort()).toEqual(['1,0', '1,1', '1,2', '2,1']);
    expect(CELLS.I[1].every(([x]) => x === 2)).toBe(true);
    for (const type of TETROMINO_TYPES) {
      const core = fresh();
      give(core, type, 3, 8);
      for (let i = 0; i < 4; i++) core.act('rotateCW');
      expect(core.current).toMatchObject({ x: 3, y: 8 + HIDDEN, rotation: 0 });
    }
  });

  it('SRS 踢牆：貼右牆的直長條轉平，會被推回盤內', () => {
    const core = fresh();
    give(core, 'I', 7, 8, 1); // 佔第 9 行
    core.act('rotateCW');
    expect(core.current).toMatchObject({ rotation: 2, x: 6 });
  });

  it('SRS 踢牆：T 往下轉進懸空底下（TST 的第五個踢點）', () => {
    const core = fresh();
    setup(core, ['...#......', '#...######', '###.######', '##..######', '###.######']);
    give(core, 'T', 1, 15);
    core.act('rotateCCW');
    expect(core.current).toMatchObject({ rotation: 3, x: 2, y: 17 + HIDDEN });
    core.act('hardDrop');
    expect(core.events.find((e) => e.kind === 'clear')).toMatchObject({ count: 3, spin: true });
  });

  it('落地後 0.5 秒才鎖；動一下重新計時，但最多 15 下', () => {
    const core = fresh();
    give(core, 'T', 3, 18);
    ticks(core, 29);
    expect(core.history).toHaveLength(0);
    core.act('left');
    ticks(core, 29);
    expect(core.history).toHaveLength(0);
    ticks(core, 1);
    expect(core.history).toHaveLength(1);

    const spinner = fresh();
    give(spinner, 'T', 3, 18);
    let frames = 0;
    while (spinner.history.length === 0 && frames < 5000) {
      ticks(spinner, 10);
      if (spinner.history.length === 0) spinner.act(frames % 20 ? 'left' : 'right');
      frames += 10;
    }
    expect(frames).toBeLessThan(260);
  });

  it('掉落速度照官方公式，而且一級比一級快', () => {
    expect(fallSeconds(1)).toBe(1);
    expect(fallSeconds(10)).toBeCloseTo(0.0642, 3);
    for (let l = 2; l <= 20; l++) expect(fallSeconds(l)).toBeLessThan(fallSeconds(l - 1));
    const core = fresh();
    const y = core.current!.y;
    ticks(core, 61);
    expect(core.current!.y).toBe(y + 1);
  });

  it('消四行：四列一起不見，送四列；接著再一次四行多送一列', () => {
    const core = fresh();
    for (const extra of [0, 1]) {
      setup(core, ['##########'.replace(/#$/, '.'), '#########.', '#########.', '#########.', '########..']);
      give(core, 'I', 7, 5, 1);
      core.board[core.height - 1][8] = GARBAGE;
      core.act('hardDrop');
      const clear = core.events.find((e) => e.kind === 'clear')!;
      expect(clear).toMatchObject({ count: 4, spin: false, backToBack: extra === 1 });
      expect(clear).toHaveProperty('attack', 4 + extra);
      ticks(core, 60);
      // 五列裡消掉四列，剩最上面那列掉到底
      expect(picture(core, 2)).toEqual(['..........', '#########.']);
      core.combo = -1;
    }
    expect(core.fours).toBe(2);
    expect(core.lines).toBe(8);
  });

  it('消行之後，被切斷的方塊不會畫成還連著', () => {
    const core = fresh();
    setup(core, ['#########.']);
    give(core, 'I', 7, 5, 1);
    core.act('hardDrop');
    ticks(core, 40);
    const foot = core.board[core.height - 1][9];
    expect(kindOf(foot)).toBe(TYPE_INDEX.I);
    expect(linksOf(foot) & 4).toBe(0);
    expect(linksOf(core.board[core.height - 3][9]) & 1).toBe(0);
  });

  it('T 轉進去算 T-spin，直直掉進去不算', () => {
    const slot = ['.....#....', '###...####', '####.#####'];
    const spun = fresh();
    setup(spun, slot);
    give(spun, 'T', 3, 17, 1);
    spun.act('rotateCW');
    spun.act('hardDrop');
    expect(spun.events.find((e) => e.kind === 'clear')).toMatchObject({ count: 2, spin: true, attack: 4 });
    const plain = fresh();
    setup(plain, ['#.........', '###...####', '####.#####']);
    give(plain, 'T', 3, 5, 2);
    plain.act('hardDrop');
    expect(plain.events.find((e) => e.kind === 'clear')).toMatchObject({ count: 2, spin: false, attack: 1 });
  });

  it('垃圾列：飛的時候可以抵銷，到了之後等這塊鎖定才頂上來，消行的那塊不會被頂', () => {
    const core = fresh();
    core.receive(4, 3, 30);
    expect(core.cancel(3)).toBe(0);
    expect(core.pending).toBe(1);
    expect(core.cancel(3)).toBe(2);
    core.receive(2, 3, 10);
    ticks(core, 5);
    core.act('hardDrop');
    expect(picture(core, 1)[0]).not.toBe('###.######');
    ticks(core, 10);
    core.act('hardDrop');
    expect(picture(core, 2)).toEqual(['###.######', '###.######']);
    expect(core.pending).toBe(0);
  });

  it('疊到天花板會結束，被垃圾頂出去也會', () => {
    const core = fresh();
    for (let i = 0; i < 30 && !core.gameOver; i++) core.act('hardDrop');
    expect(core.gameOver).toBe(true);
    const pushed = fresh();
    setup(pushed, Array.from({ length: 20 }, (_, i) => (i % 2 ? '#.........' : '.#........')));
    pushed.current = { type: 'O', x: 7, y: 6, rotation: 0 };
    pushed.receive(4, 5, 0);
    pushed.act('hardDrop');
    pushed.receive(4, 5, 0);
    if (!pushed.gameOver) pushed.act('hardDrop');
    expect(pushed.gameOver).toBe(true);
  });

  it('單人的盤面大小、起始速度在舊版的範圍內都開得起來', () => {
    for (const cols of [LIMITS.cols.min, LIMITS.cols.max]) {
      for (const rows of [LIMITS.rows.min, LIMITS.rows.max]) {
        const core = fresh({ cols, rows, startLevel: LIMITS.level.max });
        expect(core.board[0]).toHaveLength(cols);
        expect(core.level).toBe(10);
        const agent = new TetrisAgent();
        for (let i = 0; i < 300 && !core.gameOver; i++) core.act(core.clearing ? 'tick' : agent.step(core.getState()));
        expect(core.gameOver).toBe(false);
        expect(core.history.length).toBeGreaterThan(20);
      }
    }
  });

  it('step 回傳 Gymnasium 格式，觀測值改了不會動到盤面', () => {
    const core = fresh();
    const result = core.step('softDrop');
    expect(result).toMatchObject({ reward: 1, terminated: false, truncated: false });
    result.observation.board[23][0] = 9;
    expect(core.board[23][0]).toBe(0);
  });
});

describe('機器', () => {
  /** 空盤單人打 n 塊，回傳各消幾次 */
  const marathon = (seed: number, pieces: number) => {
    const core = fresh({ seed, fixedLevel: true });
    const agent = new TetrisAgent();
    while (core.history.length < pieces && !core.gameOver) {
      if (core.clearing) core.act('tick');
      else {
        const plan = agent.plan({ ...core.getState(), current: core.current })!;
        for (let i = 0; i < 20 && core.current && core.history.length < pieces; i++) {
          const action = towards(core.current, plan);
          core.act(action);
          if (action === 'hardDrop') break;
        }
      }
    }
    return core;
  };

  it('會留溝等長條：每 100 行超過 15 次消四行（舊版 600 行是 0 次）', () => {
    let lines = 0;
    let fours = 0;
    for (const seed of [1, 2, 3]) {
      const core = marathon(seed, 160);
      expect(core.gameOver).toBe(false);
      lines += core.lines;
      fours += core.fours;
    }
    expect(lines).toBeGreaterThan(150);
    expect((fours / lines) * 100).toBeGreaterThan(15);
  });

  it('長條在手、溝四格深，就會插進去', () => {
    const core = fresh();
    core.lay(4, 6);
    const plan = think({ board: core.board, current: 'I', hold: null, next: ['O', 'T', 'L'] })[0];
    expect(plan.cells.every(([x]) => x === 6)).toBe(true);
    expect(measure(toBits(core.board), 10)).toMatchObject({ well: 6, ready: 4, holes: 0 });
  });

  it('judge 和 think 用同一把尺：把它自己的選擇交給 judge，分數一樣', () => {
    const core = marathon(9, 40);
    const seat = { board: core.board, current: 'T' as const, hold: null, next: ['L', 'O', 'S'] as TetrominoType[] };
    const best = think(seat, { depth: 2, beam: 200 })[0];
    expect(judge(seat, best.cells, best.type, { depth: 2, beam: 200 })).toBeCloseTo(best.value, 6);
  });
});

/** 只看眼前、愛消單行的人。從空盤單人打，「新手」大約撐 70 塊 */
const EAGER = { ...WEIGHTS, ready: 0, holeRows: -1, cover: -0.1, lines: [0, 3, 8, 14, 24], rescue: [0, 6, 12, 19, 30] };
const person = (pace: number, slip: number, stall = 0): Skill => ({ pace, slip, stall, hold: false, think: { depth: 1, weights: EAGER } });
const PEOPLE = { 新手: person(120, 0.14, 0.03), 每秒一塊: person(60, 0) };

function duel(difficulty: Difficulty, player: Skill, games: number) {
  let wins = 0;
  const seconds: number[] = [];
  for (let i = 1; i <= games; i++) {
    const match = new TetrisMatch({ seed: i * 7919, difficulty, demo: player });
    while (!match.winner && match.seconds < 600) match.step();
    if (match.winner === 'you') wins++;
    seconds.push(match.seconds);
  }
  return { rate: wins / games, longest: Math.max(...seconds) };
}

describe('對戰', () => {
  it('兩邊拿到的順序、開局的牆與溝一模一樣，長條在第 4～6 塊', () => {
    for (let seed = 1; seed < 60; seed++) {
      const m = new TetrisMatch({ seed, difficulty: 'rusty' });
      expect(m.you.board).toEqual(m.machine.board);
      expect([m.you.current!.type, ...m.you.queue]).toEqual([m.machine.current!.type, ...m.machine.queue]);
      expect(wellRows(m)).toBe(OPENING_ROWS);
      const first = [m.you.current!.type, ...m.you.queue];
      expect(first.indexOf('I')).toBeGreaterThanOrEqual(3);
      expect(first.indexOf('I')).toBeLessThanOrEqual(5);
      expect(['S', 'Z']).not.toContain(first[0]);
      expect(new Set(first.slice(0, 7)).size).toBe(7);
    }
  });
  const wellRows = (m: TetrisMatch) => measure(toBits(m.you.board), 10).ready;

  it('消四行會送四列，同一批的溝在同一直行', () => {
    const m = new TetrisMatch({ seed: 3, difficulty: 'rusty' });
    m.you.current = { type: 'I', rotation: 1, x: m.hole - 2, y: 3 };
    m.act('you', 'hardDrop');
    expect(m.sent.you).toBe(4 + 6); // 只有牆，消完是空盤，另加 6
    const kinds = m.drain().map((e) => e.event.kind);
    expect(kinds).toContain('send');
    expect(m.machine.pending).toBe(10);
    expect(new Set(m.machine.incoming.map((g) => g.hole)).size).toBe(1);
  });

  it('同一顆種子重播，結果每次都一樣', () => {
    const play = () => {
      const m = new TetrisMatch({ seed: 42, difficulty: 'oiled', demo: PEOPLE.每秒一塊 });
      while (!m.winner) m.step();
      return [m.ticks, m.winner, m.sent.you, m.you.history.length];
    };
    expect(play()).toEqual(play());
  });

  // 完整的勝率表（每格 100 局）跑一次要好幾分鐘，這裡只留最要緊的四格
  it('三檔真的有差：新手贏得了生鏽，全速要很會打，而且一定打得完', { timeout: 240_000 }, () => {
    const games = 24;
    const easy = duel('rusty', PEOPLE.新手, games);
    const steep = duel('oiled', PEOPLE.新手, games);
    const fair = duel('oiled', PEOPLE.每秒一塊, games);
    const hard = duel('full', PEOPLE.每秒一塊, games);
    expect(easy.rate).toBeGreaterThan(0.45);
    expect(steep.rate).toBeLessThan(0.25);
    expect(fair.rate).toBeGreaterThan(0.35);
    expect(fair.rate).toBeLessThan(0.65);
    expect(hard.rate).toBeLessThan(0.15);
    for (const cell of [easy, steep, fair, hard]) expect(cell.longest).toBeLessThan(240);
  });

  it('機器只按得到人按得到的鍵：每一塊都從進場的位置一步一步走過去', () => {
    const core = fresh({ fixedLevel: true });
    const pilot = new Pilot(core, { ...DIFFICULTY.full, slip: 0 }, createRng(1));
    const used = new Set<TetrisAction>();
    const act = core.act.bind(core);
    core.act = (a) => (used.add(a), act(a));
    for (let i = 0; i < 1500; i++) {
      pilot.update();
      core.act('tick');
    }
    expect([...used].sort()).toEqual(['hardDrop', 'hold', 'left', 'right', 'rotateCCW', 'rotateCW', 'tick'].sort());
  });
});

describe('對帳', () => {
  it('找得到第一次走岔與差最多的一塊，理由和盤面對得上', () => {
    const m = new TetrisMatch({ seed: 77, difficulty: 'rusty', demo: PEOPLE.新手 });
    while (!m.winner) m.step();
    const r = review(m.you.history);
    expect(r.verdicts).toHaveLength(m.you.history.length);
    expect(r.verdicts.slice(0, r.first).every((v) => v.same)).toBe(true);
    expect(r.verdicts[r.first].same).toBe(false);
    expect(Math.max(...r.verdicts.map((v) => v.gap))).toBe(r.verdicts[r.worst].gap);
    for (const v of r.verdicts) {
      expect(v.why.length).toBeGreaterThan(4);
      if (v.why.includes('差不多')) expect(v.gap).toBeLessThan(CLOSE);
    }
  });

  it('差最多的那一塊當下看不出來時，講得出兩塊後的後果，數字也對', () => {
    // 這兩局差最多的那一塊，以前只會說「兩塊後就差了」
    for (const [seed, nth] of [[8, 51], [49, 17]]) {
      const m = new TetrisMatch({ seed, difficulty: 'oiled', demo: { pace: 50, slip: 0.05, stall: 0, think: { depth: 2 }, hold: true } });
      while (!m.winner) m.step();
      const r = review(m.you.history);
      expect(r.worst + 1).toBe(nth);
      const { why, decision, its } = r.verdicts[r.worst];
      const more = ahead(decision, decision.cells, decision.placed).holes - ahead(decision, its.cells, its.type).holes;
      expect(more).toBeGreaterThan(0);
      expect(why).toBe(`兩塊後，你會多${more}個洞`);
    }
  });

  it('單人的機器代打和對帳是同一顆腦袋：六十塊全部放在它想放的地方', () => {
    for (const [cols, rows] of [[10, 20], [14, 15], [6, 30]]) {
      const core = fresh({ cols, rows });
      const pilot = new Pilot(core, { pace: 12, slip: 0, stall: 0, think: THINK, hold: true }, createRng(3));
      while (core.history.length < 60 && !core.gameOver) {
        pilot.update();
        core.act('tick');
      }
      const verdicts = core.history.map((d) => check(d, true));
      expect(verdicts).toHaveLength(60);
      expect(verdicts.filter((v) => !v.same)).toEqual([]);
    }
  });

  it('把溝蓋住會被講出來', () => {
    const core = fresh();
    core.lay(4, 4);
    const history = [{ index: 1, board: core.board, current: 'O' as const, hold: null, next: ['T', 'L', 'J', 'I'] as TetrominoType[], placed: 'O' as const, cells: [[4, 18], [5, 18], [4, 19], [5, 19]] as const }];
    const r = review(history.map((d) => ({ ...d, cells: [...d.cells] })));
    expect(r.verdicts[0].why).toBe('你把溝蓋住了，它會繞開');
  });
});

describe('版面', () => {
  interface Printed {
    text: string;
    /** 印出來有多大 */
    size: number;
    font: string;
    color: string;
    left: number;
    right: number;
    top: number;
    bottom: number;
    /** 裁切框的左緣 */
    clip: number;
  }
  /** 假的畫布：只記得印了什麼字、多大、在哪裡。寬度用估的，海報字的數字很寬 */
  function recorder() {
    const printed: Printed[] = [];
    let now = { m: [1, 0, 0, 1, 0, 0], clip: -Infinity };
    const stack: (typeof now)[] = [];
    let rect = 0;
    const state: Record<string, unknown> = { font: '', textAlign: 'left', fillStyle: '' };
    const mul = (n: number[]) => {
      const [a, b, c, d, e, f] = now.m;
      now = { ...now, m: [a * n[0] + c * n[1], b * n[0] + d * n[1], a * n[2] + c * n[3], b * n[2] + d * n[3], a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f] };
    };
    const px = () => Number(/([\d.]+)px/.exec(String(state.font))![1]);
    const digit = () => (String(state.font).includes('Noto Sans') ? 0.65 : 0.82);
    const widthOf = (s: string) => [...s].reduce((n, c) => n + (/\d/.test(c) ? digit() : /[\u0000-\u00ff]/.test(c) ? 0.45 : 1), 0) * px();
    const methods: Record<string, unknown> = {
      save: () => stack.push(now),
      restore: () => (now = stack.pop()!),
      translate: (x: number, y: number) => mul([1, 0, 0, 1, x, y]),
      scale: (x: number, y: number) => mul([x, 0, 0, y, 0, 0]),
      rotate: (a: number) => mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]),
      rect: (x: number) => (rect = now.m[0] * x + now.m[4]),
      clip: () => (now = { ...now, clip: rect }),
      measureText: (s: string) => ({ width: widthOf(s) }),
      createPattern: () => null,
      fillText(s: string, x: number, y: number) {
        const [a, b, c, d, e, f] = now.m;
        const k = Math.hypot(a, b);
        const w = widthOf(s) * k;
        const cx = a * x + c * y + e;
        const cy = b * x + d * y + f;
        const left = state.textAlign === 'center' ? cx - w / 2 : state.textAlign === 'right' ? cx - w : cx;
        printed.push({ text: s, size: px() * k, font: String(state.font), color: String(state.fillStyle), left, right: left + w, top: cy - (px() * k) / 2, bottom: cy + (px() * k) / 2, clip: now.clip });
      },
    };
    const g = new Proxy(state, { get: (t, k: string) => methods[k] ?? t[k] ?? (() => {}), set: (t, k: string, v) => ((t[k] = v), true) });
    return { g: g as unknown as CanvasRenderingContext2D, printed };
  }
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => recorder().g) as never);
  });

  const SCREENS = [[1280, 800], [1024, 768], [1920, 1080], [900, 900], [844, 390], [740, 360], [667, 340], [390, 844], [320, 568], [820, 1180]] as const;
  const SIZES = [[6, 15], [6, 30], [10, 15], [10, 20], [13, 18], [14, 15], [14, 30]] as const;

  function poster(width: number, height: number, over: Partial<Scene>, cols = 10, rows = 20) {
    const you = fresh({ cols, rows });
    const l = layoutFor(width, height, { cols, rows, solo: !!over.solo });
    const { g, printed } = recorder();
    drawPoster(g, l, {
      time: 0, you, machine: over.solo ? null : fresh(), fx: { you: boardFx(), machine: boardFx() }, headline: { text: '留一條溝', tone: 'black', age: 9 },
      machineName: '生鏽', machineNote: '它快倒了', well: null, sent: 12, level: 3, solo: null, tapeSlide: 0, wedge: 0, tilt: 0, shake: [0, 0], four: null, flights: [], chips: [],
      still: true, scale: 1, ...over,
    });
    return { l, printed };
  }
  const SCORES = { score: 1284060, best: 5320990, fours: 12, auto: false };
  const readable = (printed: Printed[]) => {
    for (const p of printed) {
      expect(p.size, p.text).toBeGreaterThanOrEqual(SMALLEST - 0.01);
      if (/[\u4e00-\u9fff]/.test(p.text) && p.size < POSTER_FROM) expect(p.font, p.text).toContain('Noto Sans TC');
    }
  };

  it('每一種螢幕上最小的字都有 16px，小字不用海報字體', () => {
    for (const [w, h] of SCREENS) {
      const behind = poster(w, h, {});
      behind.printed.forEach((p) => expect(p.right, p.text).toBeGreaterThan(0));
      readable(behind.printed);
      readable(poster(w, h, { solo: SCORES }).printed);
    }
  });

  it('單人的分數不管盤面多大都印在黑底上，不碰網點圓、不出界、彼此不疊', () => {
    for (const [w, h] of SCREENS) {
      for (const [cols, rows] of SIZES) {
        const { l, printed } = poster(w, h, { solo: SCORES, wedge: 0.8 }, cols, rows);
        const at = (s: string) => printed.find((p) => p.text.includes(s))!;
        const lines = l.tall ? [at('分數'), at('1,284,060'), at('5,320,990')] : [at('分數'), at('1,284,060'), at('最高'), at('5,320,990'), at('四行幾次'), at('12')];
        lines.forEach((p, i) => {
          expect(p.color).toBe(INK.paper);
          const edge = l.split[0] + ((l.split[1] - l.split[0]) * p.top) / h + 0.8 * l.u * 0.7;
          expect(p.left, `${w}×${h} ${cols}×${rows} ${p.text}`).toBeGreaterThan(edge - 1);
          expect(p.right).toBeLessThanOrEqual(w - 12);
          if (!l.tall) {
            const near = Math.hypot(Math.max(p.left - l.circle.x, l.circle.x - p.right, 0), Math.max(p.top - l.circle.y, l.circle.y - p.bottom, 0));
            expect(near, `${w}×${h} ${p.text} 壓到圓`).toBeGreaterThan(l.circle.r);
          }
          if (i) expect(p.top).toBeGreaterThan(lines[i - 1].bottom - 4);
        });
      }
    }
  });

  it('機器的「四」不會蓋到你的盤面，連剛拍下來放很大的時候也不會', () => {
    for (const [w, h] of SCREENS) {
      for (const age of [0.02, 0.3, 0.8]) {
        const { l, printed } = poster(w, h, { four: { side: 'machine', age }, still: false });
        const four = printed.filter((p) => p.text === '四');
        expect(four).toHaveLength(2);
        for (const p of four) expect(Math.max(p.left, p.clip)).toBeGreaterThanOrEqual(l.you.x + l.you.w);
        const { x, size } = fourFor(l, 'machine');
        expect(x - size * 0.5).toBeGreaterThanOrEqual(l.machine.x);
        expect(x + size * 0.5).toBeLessThanOrEqual(l.machine.x + l.machine.w);
      }
    }
  });

  it('對帳時「第幾塊」塞在兩個盤面中間，兩邊至少留半格；紙條不出界', () => {
    const { history } = (() => {
      const core = fresh();
      core.act('hardDrop');
      return core;
    })();
    const [verdict] = review(history).verdicts;
    for (const [w, h] of SCREENS) {
      for (const [cols, rows] of SIZES) {
        for (const index of [7, 33, 128]) {
          for (const why of ['它叫出暫放的長條，一次消四行', '兩塊後，你會多一條只能等長條的溝', '它想先把溝旁邊填滿']) {
            const l = proofLayoutFor(w, h, cols, rows);
            const { g, printed } = recorder();
            const one = { ...verdict, why };
            drawProof(g, l, {
              review: { verdicts: new Array(index).fill(one), first: 0, worst: 0, same: 0 }, focus: index - 1, headline: { text: '你倒了', tone: 'black', age: 9 }, wedge: 0, arrive: 1,
              from: { you: l.you, machine: l.machine }, still: true, scale: 1,
            });
            readable(printed);
            const said = printed.filter((p) => why.split(/(?<=，)/).some((part) => p.text.includes(part)));
            expect(said.length).toBeGreaterThan(0);
            for (const p of said) {
              expect(p.left).toBeGreaterThan(4);
              expect(p.right).toBeLessThan(w - 4);
            }
            if (l.tall) continue;
            const n = printed.find((p) => p.text === String(index))!;
            expect(n.left - (l.you.x + l.you.w)).toBeGreaterThanOrEqual(l.you.cell / 2);
            expect(l.machine.x - n.right).toBeGreaterThanOrEqual(l.you.cell / 2);
          }
        }
      }
    }
  });
});

describe('手感', () => {
  const rig = () => {
    const core = fresh();
    const log: TetrisAction[] = [];
    const handling = new Handling(() => core, (a) => (log.push(a), core.act(a)));
    return { core, log, handling };
  };

  it('按一下走一格；按住先等 DAS，再每 ARR 格走一步', () => {
    const { log, handling } = rig();
    handling.hold(-1);
    expect(log).toEqual(['left']);
    for (let i = 0; i < DAS - 1; i++) handling.update();
    expect(log).toHaveLength(1);
    for (let i = 0; i <= ARR * 2; i++) handling.update();
    expect(log).toHaveLength(4);
    handling.hold(0);
    for (let i = 0; i < 30; i++) handling.update();
    expect(log).toHaveLength(4);
  });

  it('按著右再按左，左的算數（舊版會卡住）', () => {
    const { log, handling } = rig();
    handling.hold(1);
    handling.hold(-1);
    expect(log).toEqual(['right', 'left']);
  });

  it('消行停頓時先按旋轉會留到下一塊；硬降不會', () => {
    const { core, handling } = rig();
    setup(core, ['#########.']);
    give(core, 'I', 7, 5, 1);
    core.act('hardDrop');
    expect(core.current).toBeNull();
    handling.tap('rotateCW');
    handling.tap('hardDrop');
    const pieces = core.history.length;
    for (let i = 0; i < 60; i++) {
      handling.update();
      core.act('tick');
    }
    expect(core.history).toHaveLength(pieces);
    expect(core.current!.type === 'O' || core.current!.rotation === 1).toBe(true);
  });

  const touch = () => {
    const log: string[] = [];
    const host: TouchHost = {
      cell: () => 26, move: (d) => log.push(d < 0 ? '左' : '右'), drop: () => log.push('放'), soft: (on) => log.push(on ? '慢放' : '停'),
      rotate: (t) => log.push(t === 'rotateCW' ? '轉' : '反轉'), hold: () => log.push('暫放'),
    };
    const thumb = new Thumb(host);
    /** 從一點直線滑到另一點 */
    const swipe = (x0: number, y0: number, x1: number, y1: number, ms: number) => {
      const n = Math.max(2, Math.round(ms / 8));
      thumb.down(x0, y0, 0);
      for (let i = 1; i <= n; i++) thumb.move(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, (ms * i) / n);
      thumb.up(x1, y1, ms + 6, 390);
      return log.splice(0);
    };
    return { log, thumb, swipe };
  };

  it('手機：滑幾格走幾格，左右可以來回，不會順便放下去', () => {
    const { swipe } = touch();
    expect(swipe(100, 700, 178, 712, 300)).toEqual(['右', '右', '右']);
    expect(swipe(200, 700, 145, 690, 200)).toEqual(['左', '左']);
  });

  it('手機：點右邊轉、點左邊反轉；手抖幾 px 還是點', () => {
    const { swipe } = touch();
    expect(swipe(250, 700, 255, 703, 90)).toEqual(['轉']);
    expect(swipe(60, 700, 60, 700, 60)).toEqual(['反轉']);
    expect(swipe(250, 700, 250, 700, 900)).toEqual([]);
  });

  it('手機：往下甩是放，慢慢拖是快一點，往上推一次只換一次', () => {
    const { swipe } = touch();
    expect(swipe(200, 500, 206, 640, 110)).toEqual(['放']);
    expect(swipe(200, 500, 204, 620, 900)).toEqual(['慢放', '停']);
    expect(swipe(200, 700, 196, 560, 160)).toEqual(['暫放']);
  });

  it('手機：拖下去停住再放手，不會被當成甩', () => {
    const { log, thumb } = touch();
    thumb.down(200, 500, 0);
    for (let i = 1; i <= 10; i++) thumb.move(200, 500 + i * 12, i * 8);
    thumb.up(200, 620, 400, 390);
    expect(log).toEqual([]);
  });
});

describe('存檔', () => {
  beforeEach(() => localStorage.clear());

  it('舊的最高分讀得到，也不會被新成績蓋掉', () => {
    localStorage.setItem('tetrisHighScore', '53200');
    expect(legacyBest()).toBe(53200);
    expect(soloBest().value).toBeNull();
    expect(soloBest(1200)).toEqual({ value: 1200, isNew: true });
    expect(localStorage.getItem('tetrisHighScore')).toBe('53200');
  });

  it('舊的靜音設定帶到全站，但不會蓋掉在新站選過的', () => {
    expect(legacyMuted()).toBe(false);
    localStorage.setItem('tetrisMuted', '0');
    expect(legacyMuted()).toBe(false);
    localStorage.setItem('tetrisMuted', '1');
    expect(legacyMuted()).toBe(true);
    localStorage.setItem('wemee:sound', '{"muted":false,"volume":0.8}');
    expect(legacyMuted()).toBe(false);
    expect(localStorage.getItem('tetrisMuted')).toBe('1');
  });

  it('沒存過給預設，存過讀得回來', () => {
    expect(records.load()).toMatchObject({ difficulty: 'rusty', solo: { cols: 10, rows: 20, level: 1 } });
    records.save({ ...records.load(), difficulty: 'full' });
    expect(records.load().difficulty).toBe('full');
  });
});

describe('曲子與字', () => {
  it('每小節不超過 16 格、音不重疊、和聲齊全', () => {
    expect(MELODY).toHaveLength(HARMONY.length);
    for (const bar of MELODY) {
      let end = 0;
      for (const [step, , length] of bar) {
        expect(step).toBeGreaterThanOrEqual(end);
        end = step + length;
      }
      expect(end).toBeLessThanOrEqual(BAR);
    }
  });

  it('不是 Korobeiniki：開頭的音程走向不一樣', () => {
    const semitone = (n: string) => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 })[n[0]]! + (n.includes('#') ? 1 : n.includes('b') ? -1 : 0) + Number(n.at(-1)) * 12;
    const steps = (notes: number[]) => notes.slice(1).map((n, i) => n - notes[i]);
    const ours = steps(MELODY.flat().map(([, n]) => semitone(n)));
    // E B C D C B A A C E D C B
    const korobeiniki = steps([16, 11, 12, 14, 12, 11, 9, 9, 12, 16, 14, 12, 11]);
    for (let i = 0; i <= ours.length - 6; i++) expect(ours.slice(i, i + 6)).not.toEqual(korobeiniki.slice(0, 6));
  });

  /** woff2 裡有哪些字：解出 cmap 表的 format 4 */
  function glyphsIn(file: string): Set<string> {
    const b = readFileSync(path.join('public/fonts', file));
    let p = 48;
    const varint = () => {
      let v = 0;
      let c: number;
      do {
        c = b[p++];
        v = v * 128 + (c & 127);
      } while (c & 128);
      return v;
    };
    let offset = 0;
    let at = -1;
    for (let i = 0; i < b.readUInt16BE(12); i++) {
      const flags = b[p++];
      const tag = flags & 63;
      if (tag === 63) p += 4;
      let length = varint();
      // glyf、loca 的 3 才是沒轉換過，其他表是 0；轉換過的後面多一個長度
      if (tag === 10 || tag === 11 ? flags >> 6 !== 3 : flags >> 6 !== 0) length = varint();
      if (tag === 0) at = offset;
      offset += length;
    }
    const cmap = brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20))).subarray(at);
    const table = cmap.subarray(cmap.readUInt32BE(8));
    expect(table.readUInt16BE(0)).toBe(4);
    const size = table.readUInt16BE(6);
    const found = new Set<string>();
    for (let i = 0; i < size; i += 2) {
      const last = table.readUInt16BE(14 + i);
      for (let c = table.readUInt16BE(16 + size + i); c <= last && c < 0xffff; c++) found.add(String.fromCharCode(c));
    }
    return found;
  }

  it('精簡過的字體沒有漏字：改了文案忘記重做就會在這裡擋下來', () => {
    const dir = 'src/lib/games/tetris';
    const code = (file: string) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(^|\s)\/\/.*$/gm, '');
    const chinese = (text: string) => new Set(text.match(/[\u4e00-\u9fff]/g));
    const sources = readdirSync(dir).filter((f) => !f.includes('.test.')).map((f) => code(path.join(dir, f)));
    const missing = (font: string, wanted: Iterable<string>) => {
      const have = glyphsIn(font);
      return [...wanted].filter((c) => !have.has(c)).join('');
    };
    expect(missing('tetris-label.woff2', chinese(sources.join() + code('src/pages/game/tetris.astro')))).toBe('');
    // 大標題都寫在 game.ts：say('…') 與 text: '…'
    const titles = [...code(path.join(dir, 'game.ts')).matchAll(/(?:\bsay\(|text: |\? |: )'([^']+)'/g)].map((m) => m[1]).join('');
    expect(missing('tetris-poster.woff2', chinese(titles + '再等第塊四'))).toBe('');
    expect(readFileSync('public/fonts/OFL-tetris.txt', 'utf8')).toContain('Dela Gothic');
  });
});

// 模擬對局吃 CPU，機器忙的時候會慢好幾倍
vi.setConfig({ testTimeout: 90_000 });
