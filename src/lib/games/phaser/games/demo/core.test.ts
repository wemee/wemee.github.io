import { createRng } from '@/lib/kit/rng';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Clock } from './clock';
import { Coach, type Hint } from './coach';
import { createBot, fullness, JuiceCore, RULES, type GameEvent } from './core';
import { createBoard, SWITCHES } from './switches';

const run = (core: JuiceCore, steps: number, press: (tick: number) => boolean) => {
  const events: GameEvent[] = [];
  for (let i = 0; i < steps; i++) events.push(...core.step(press(core.tick)));
  return events;
};
const summary = (core: JuiceCore) => JSON.stringify(core);

describe('規則', () => {
  it('準時打是「剛好」，差一點是「有到」，再遠就揮空', () => {
    const at = (offset: number) => {
      const core = new JuiceCore(1);
      const events = run(core, 130, (tick) => tick === RULES.fall + offset);
      return events.find((e) => e.type === 'hit')?.grade;
    };
    expect(at(0)).toBe('perfect');
    expect(at(-3)).toBe('perfect');
    expect(at(4)).toBe('good');
    expect(at(-7)).toBe('good');
    expect(at(-8)).toBeUndefined();
    expect(at(8)).toBeUndefined();
  });

  it('揮空時說得出是太早還是太晚', () => {
    const at = (offset: number) =>
      run(new JuiceCore(1), 130, (tick) => tick === RULES.fall + offset).filter((e) => e.type === 'swing').map((e) => e.type === 'swing' && e.off);
    expect(at(0)).toEqual([undefined]);
    expect(at(-12)).toEqual(['early']);
    expect(at(-60)).toEqual([undefined]);
    // 下一箱已經在路上了，但這一拳衝著剛漏掉的那一箱
    expect(at(9)).toEqual(['late']);
    expect(at(32 - 14)).toEqual(['early']);
  });

  it('漏掉就斷連打', () => {
    const core = new JuiceCore(1);
    run(core, 100, (tick) => tick === 64);
    expect(core.combo).toBe(1);
    run(core, 20, () => false);
    expect(core.combo).toBe(0);
    expect(core.misses).toBe(1);
  });

  it('大箱要打兩拳，第二拳之後才飛走', () => {
    const core = new JuiceCore(1, { gifts: false });
    const events = run(core, 64 + 128 * 5, createBot(core, { spread: 0 }));
    const big = events.filter((e) => e.type === 'hit' && e.box.big);
    expect(big.map((e) => e.type === 'hit' && e.done)).toEqual([false, true]);
  });

  it('全部剛好打中會滿出來，一杯就是一段八小節', () => {
    const core = new JuiceCore(1, { gifts: false });
    const events = run(core, 64 + 128 * 9 + 1, createBot(core, { spread: 0 }));
    expect(core.misses).toBe(0);
    expect(core.cups[0]).toBeCloseTo(1.1, 5);
    expect(events.filter((e) => e.type === 'cup')).toHaveLength(1);
    expect(fullness(core.cups[0])).toBe('滿出來');
  });

  it('不管打不打得到，每一杯的飛行都來得及在換杯子前落進去', () => {
    const core = new JuiceCore(3);
    const events = run(core, 60 * 180, createBot(core, { spread: 3 }));
    let cup = 0;
    for (const e of events) {
      if (e.type === 'cup') cup++;
      if (e.type === 'land') expect(e.fill).toBeGreaterThan(0);
    }
    const lands = events.filter((e) => e.type === 'land').length;
    const done = events.filter((e) => e.type === 'hit' && e.done).length;
    expect(done - lands).toBeLessThanOrEqual(3);
    expect(cup).toBeGreaterThan(8);
  });

  it('同一個種子永遠是同一場', () => {
    const play = () => {
      const core = new JuiceCore('a');
      run(core, 60 * 120, createBot(core));
      return summary(core);
    };
    expect(play()).toBe(play());
  });
});

describe('箱子踩著恰恰的拍子掉', () => {
  const core = new JuiceCore(5);
  const arrivals: { arrive: number; id: number }[] = [];
  const bars = new Map<number, (typeof core.bars)[number]>();
  for (let i = 0; i < 60 * 240; i++) {
    core.step();
    for (const b of core.bars) bars.set(b.start, b);
    for (const b of core.boxes) if (!arrivals.some((a) => a.id === b.id)) arrivals.push(b);
  }

  it('每一箱都落在八分音符上', () => {
    for (const { arrive } of arrivals) {
      const bar = [...bars.values()].find((b) => arrive >= b.start && arrive < b.start + b.beat * 4)!;
      expect(((arrive - bar.start) / bar.beat) * 2 % 1).toBe(0);
    }
    expect(arrivals.length).toBeGreaterThan(300);
  });

  it('前四杯超過一半的小節，後半句是「恰恰恰」', () => {
    const played = [...bars.values()].filter((b) => b.cup < 4 && b.index < 8);
    const cha = played.filter((b) => b.pattern.slice(4, 7) === 'xxx');
    expect(played).toHaveLength(32);
    expect(cha.length / played.length).toBeGreaterThan(0.6);
  });

  it('兩箱之間最少留 0.2 秒', () => {
    const times = arrivals.map((a) => a.arrive).sort((a, b) => a - b);
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(13);
  });
});

describe('有顏色的箱子', () => {
  it('第三拳之後就來第一個，十個在一分鐘上下拿完', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const core = new JuiceCore(seed);
      const gifts = run(core, 60 * 120, createBot(core, { spread: 3, seed })).filter((e) => e.type === 'hit' && e.box.gift);
      expect(gifts[0].at / 60).toBeLessThan(7);
      times.push(gifts[9].at / 60);
    }
    const mean = times.reduce((a, b) => a + b) / times.length;
    expect(mean).toBeGreaterThan(35);
    expect(mean).toBeLessThan(65);
  });
});

describe('難度', () => {
  const play = (press: (core: JuiceCore) => (tick: number) => boolean) => {
    let hit = 0, all = 0, best = 0, fill = 0, cups = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const core = new JuiceCore(seed);
      run(core, 60 * 90, press(core));
      hit += core.hits;
      all += core.hits + core.misses;
      best += core.best / 12;
      fill += core.cups.reduce((a, b) => a + b, 0);
      cups += core.cups.length;
    }
    return { rate: hit / all, best, fill: fill / cups };
  };

  it('手穩的人幾乎全中，手抖的人也有八分滿，亂按的人連打接不起來', () => {
    let s = 0;
    const steady = play((core) => createBot(core, { spread: 2, seed: ++s }));
    const shaky = play((core) => createBot(core, { spread: 4.5, seed: ++s }));
    const mash = play(() => (tick) => tick % 6 === 0);
    console.table({ steady, shaky, mash });
    expect(steady.rate).toBeGreaterThan(0.97);
    expect(shaky.rate).toBeGreaterThan(0.8);
    expect(shaky.fill).toBeGreaterThan(0.75);
    expect(mash.rate).toBeLessThan(shaky.rate);
    expect(mash.best).toBeLessThan(shaky.best);
  });
});

describe('開關不會改到遊戲', () => {
  it('規則那個檔案沒提到任何一個開關，也不匯入開關、畫面或聲音', () => {
    const source = readFileSync('src/lib/games/phaser/games/demo/core.ts', 'utf8');
    for (const { name, id } of SWITCHES) {
      expect(source).not.toContain(name);
      expect(source).not.toMatch(new RegExp(`\\b${id}\\b`));
    }
    expect(source.match(/from '.*'/g)).toEqual(["from '@/lib/kit/rng'"]);
  });

  /** 用真實時間跑：某一步要按就按，畫面更新率和頓格都可以不同 */
  const play = (hz: number, stop: (e: GameEvent) => number, seconds = 60) => {
    const core = new JuiceCore(9);
    const bot = createBot(core, { spread: 3 });
    const clock = new Clock();
    for (let frame = 0; frame < seconds * hz; frame++) {
      const steps = clock.advance(1 / hz);
      for (let i = 0; i < steps; i++) for (const e of core.step(bot())) if (e.type === 'hit') clock.freeze(stop(e));
    }
    return { core, clock };
  };

  it('同一組按鍵，開或不開頓格、60 或 144Hz，走到同一步的狀態一模一樣', () => {
    const plain = play(60, () => 0).core;
    for (const [hz, ms] of [[60, 80], [144, 80], [120, 200], [60, 300]]) {
      const { core } = play(hz, () => ms, 62);
      const replay = new JuiceCore(9);
      const bot = createBot(replay, { spread: 3 });
      while (replay.tick < core.tick) replay.step(bot());
      expect(summary(core)).toBe(summary(replay));
      expect(core.tick).toBeGreaterThanOrEqual(plain.tick);
    }
  });

  it('頓格借走的時間會還，一分鐘下來一步都沒少', () => {
    const plain = play(60, () => 0);
    const juicy = play(60, (e) => (e.type === 'hit' && e.grade === 'perfect' ? 80 : 40));
    const lag = plain.core.tick - juicy.core.tick;
    expect(lag / 60).toBeCloseTo(juicy.clock.debt, 1);
    expect(juicy.clock.debt).toBeLessThan(0.09);
  });

  it('80 毫秒的頓格，下一個八分音符之前就追上了', () => {
    const clock = new Clock();
    clock.freeze(80);
    let steps = 0;
    for (let i = 0; i < 15; i++) steps += clock.advance(1 / 60);
    expect(clock.debt).toBeLessThan(0.002);
    expect(steps).toBeGreaterThanOrEqual(14);
  });
});

it('幾分滿', () => {
  expect([0.02, 0.3, 0.55, 0.8, 0.97, 1, 1.2].map(fullness)).toEqual(['杯底', '三分滿', '五分滿', '八分滿', '九分滿', '滿杯', '滿出來']);
});

const open = (board: ReturnType<typeof createBoard>) => SWITCHES.filter((s) => board.is(s.id)).map((s) => s.id);

describe('箱子什麼時候可以幫忙打開', () => {
  /** 打兩分鐘，每打中一個有顏色的箱子就照規矩開，和 index.ts 做的事一樣 */
  const play = (board: ReturnType<typeof createBoard>) => {
    const core = new JuiceCore(4);
    let gifts = 0;
    for (const e of run(core, 60 * 120, createBot(core))) {
      if (e.type !== 'hit' || !e.box.gift) continue;
      gifts++;
      const id = board.gift();
      if (id) board.set(id, true);
    }
    expect(gifts).toBeGreaterThan(10);
    return open(board);
  };
  const all = SWITCHES.map((s) => s.id);

  it('一路打下去，十個照順序打開', () => {
    expect(play(createBoard())).toEqual(all);
  });

  it('只留上色、除了上色、只開一個，打再久都還是那幾個', () => {
    for (const ids of [['color'], all.filter((id) => id !== 'color'), ...all.map((id) => [id])] as (typeof all)[]) {
      const board = createBoard();
      board.only(ids);
      expect(play(board)).toEqual(ids);
    }
  });

  it('自己按過任何一顆也一樣，開或關都算', () => {
    const board = createBoard();
    board.pick('squash');
    expect(play(board)).toEqual(['squash']);
    board.pick('squash');
    expect(play(board)).toEqual([]);
  });

  it('全關的時候箱子不插手，重新打開才繼續', () => {
    const board = createBoard();
    board.set('hitstop', true);
    board.setPower(false);
    expect(play(board)).toEqual([]);
    board.setPower(true);
    expect(open(board)).toEqual(['hitstop']);
    expect(board.gift()).toBe('sound');
  });

  it('做完實驗可以接回原來那一場', () => {
    const board = createBoard();
    board.set('hitstop', true);
    board.only(['color']);
    board.resume(['hitstop']);
    expect(open(board)).toEqual(['hitstop']);
    expect(play(board)).toEqual(all);
  });
});

describe('教練', () => {
  /** 打一陣子，依序講了哪些話 */
  const listen = (seconds: number, press: (tick: number, core: JuiceCore) => boolean) => {
    const core = new JuiceCore(2);
    const coach = new Coach();
    const said: { hint: Hint; at: number }[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      const now = press(core.tick, core);
      if (now) coach.press(core.tick);
      for (const e of core.step(now)) {
        const hint = coach.on(e);
        if (hint) said.push({ hint, at: e.at / 60 });
      }
    }
    return { said, kinds: [...new Set(said.map((s) => s.hint))] };
  };
  /** 每一箱都差同樣幾步 */
  const off = (steps: number) => (tick: number, core: JuiceCore) =>
    core.boxes.some((b) => b.state !== 'flying' && tick === b.arrive + steps);

  it('每 0.25 秒亂按一次：三秒內叫他慢下來，而且從頭到尾不喊太早太晚', () => {
    for (const phase of [0, 4, 9, 13]) {
      const { said, kinds } = listen(40, (tick) => tick % 15 === phase);
      expect(kinds).toEqual(['mash']);
      expect(said[0].at).toBeLessThan(3.5);
    }
  });

  it('按得再快一點、手指時快時慢也一樣', () => {
    expect(listen(40, (tick) => tick % 12 === 0).kinds).toEqual(['mash']);
    expect(listen(40, (tick) => tick % 31 === 0 || tick % 31 === 14).kinds).toEqual(['mash']);
  });

  it('老是太早、老是太晚，講的是對的那一邊', () => {
    expect(listen(20, off(-11)).kinds).toEqual(['early']);
    expect(listen(20, off(11)).kinds).toEqual(['late']);
  });

  it('先太早、改過頭又太晚，就不再喊方向', () => {
    const { said } = listen(30, (tick, core) => off(tick < 400 ? -11 : 11)(tick, core));
    expect(said[0].hint).toBe('early');
    expect(said.map((s) => s.hint)).not.toContain('late');
    expect(said.at(-1)!.hint).toBe('watch');
  });

  it('都沒按就告訴他怎麼按；打得好的人完全不吵', () => {
    expect(listen(12, () => false).kinds).toEqual(['start']);
    const core = { bot: undefined as undefined | (() => boolean) };
    expect(listen(60, (_, c) => (core.bot ??= createBot(c, { spread: 2.5 }))()).kinds).toEqual([]);
  });

  it('慢下來打中四箱就誇一句，一句話至少留三秒', () => {
    let bot: (() => boolean) | undefined;
    const { said } = listen(30, (tick, c) => (tick < 300 ? tick % 15 === 0 : (bot ??= createBot(c, { spread: 1 }))()));
    expect(said.at(-1)!.hint).toBe('good');
    const slow = listen(60, off(-11)).said.map((s) => s.at);
    expect(slow.length).toBeGreaterThan(8);
    for (let i = 1; i < slow.length; i++) expect(slow[i] - slow[i - 1]).toBeGreaterThan(3);
  });

  it('十拳中七拳的人不洗版：「看準」最多兩次，每一句（包括「對」）都留得到三秒', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const rng = createRng(seed + 90);
      let bot: (() => boolean) | undefined;
      // 每一拳差 0.1 秒上下，偶爾漏看一箱
      const { said } = listen(180, (_, c) => (bot ??= createBot(c, { spread: 6, seed }))() && !rng.chance(0.08));
      expect(said.filter((s) => s.hint === 'watch').length).toBeLessThanOrEqual(2);
      expect(said.length, `${seed}：${said.map((s) => s.hint)}`).toBeLessThanOrEqual(12);
      for (let i = 1; i < said.length; i++) expect(said[i].at - said[i - 1].at).toBeGreaterThan(3);
    }
  });
});

describe('拖壞的數字', () => {
  it('一次全部放回去，也可以只放一個', () => {
    const board = createBoard();
    board.tune('hitstop', 300);
    board.tune('shake', 60);
    expect([board.tuned('hitstop'), board.tuned('sound'), board.touched]).toEqual([true, false, true]);
    expect(board.restore('shake')).toBe(true);
    expect([board.value('hitstop'), board.value('shake')]).toEqual([300, 12]);
    expect(board.restore()).toBe(true);
    for (const s of SWITCHES) expect(board.value(s.id)).toBe(s.value);
    expect([board.touched, board.restore()]).toEqual([false, false]);
  });

  it('還原只動數字，開著的還是開著；口味每杯自己換，不算拖壞', () => {
    const board = createBoard();
    board.only(['hitstop', 'color']);
    board.tune('hitstop', 300);
    board.tune('color', 4);
    board.restore();
    expect(open(board)).toEqual(['hitstop', 'color']);
    expect(board.value('color')).toBe(4);
    expect(board.touched).toBe(false);
  });
});

describe('開關板', () => {
  it('總開關只是暫時不算，按過哪些還記得', () => {
    const board = createBoard();
    board.set('hitstop', true);
    board.set('color', true);
    board.setPower(false);
    expect(board.is('hitstop')).toBe(false);
    expect(board.pressed('hitstop')).toBe(true);
    board.setPower(true);
    expect(board.is('color')).toBe(true);
    expect(board.gift()).toBe('sound');
  });

  it('全關的時候按哪一顆，就只接回哪一顆', () => {
    const board = createBoard();
    board.resume(SWITCHES.map((s) => s.id));
    board.setPower(false);
    board.pick('hitstop');
    expect(open(board)).toEqual(['hitstop']);
    board.pick('shake');
    expect(open(board)).toEqual(['hitstop', 'shake']);
    board.pick('hitstop');
    expect(open(board)).toEqual(['shake']);
  });

  it('數字會夾在範圍裡，照刻度走', () => {
    const board = createBoard();
    board.tune('hitstop', 9999);
    expect(board.value('hitstop')).toBe(300);
    board.tune('gravity', 2.34);
    expect(board.value('gravity')).toBe(2.3);
  });
});
