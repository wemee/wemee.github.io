import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { ARRIVALS } from './arrivals';
import { digipachiBoard, hanemonoBoard, mixBoard } from './boards';
import { createCore, returnRate, type Draw } from './core';
import { reelAt } from './draw/screen';
import { expected, expectDigipachi } from './expected';
import { digipachi, hanemono, machines, mix } from './index';
import { createBoard, type BoardSpec } from './physics';
import { createSession, OPENING, type MachineId, type SessionEvent } from './session';
import { beatAt, confidence, writePlay } from './show';
import { createPlayer, PEOPLE, play } from './year';

/** 這台電腦可能很忙，模擬類的測試給寬一點 */
const SLOW = 120_000;

describe('核心：機率與回收率', () => {
  it('文章裡的寫法照樣能跑', () => {
    const m = machines[0];
    const core = createCore(m);
    for (let i = 0; i < 1000; i++) {
      if (core.state.balls <= 0) core.insert();
      core.shoot();
    }
    const s = core.state;
    expect(s.totalLaunched).toBe(1000);
    expect(100 * (1 + (s.balls - s.invested) / s.totalLaunched)).toBeGreaterThan(0);
  });

  it.each(machines.map((m) => [m.spec.id, m] as const))('%s：公式和一千五百萬發對得起來，而且低於 100%', (id, machine) => {
    const core = createCore(machine, createRng(id).next);
    core.state.balls = core.state.invested = 1e9;
    let hits = 0;
    let streaks = 0;
    let rushes = 0;
    core.on((type, s) => {
      if (type === 'jackpot' && s.consecutiveWins === 1) hits++;
      if (type === 'jackpot' && s.consecutiveWins > 1) streaks++;
      if (type === 'rush-end') rushes++;
    });
    let normal = 0;
    for (let i = 0; i < 15_000_000; i++) {
      if (core.state.phase === 'NORMAL') normal++;
      core.shoot();
    }
    const e = expected[id];
    expect(e.rtp).toBeLessThan(0.92);
    expect(Math.abs(returnRate(core.state) - e.rtp)).toBeLessThan(0.03);
    expect(normal / hits / e.shotsToHit).toBeGreaterThan(0.96);
    expect(normal / hits / e.shotsToHit).toBeLessThan(1.04);
    if (id !== 'hanemono') expect(streaks / (streaks + rushes)).toBeCloseTo(e.streak, 1);
  }, SLOW);

  it('進洞那一刻籤就寫滿了：中不中、幾回合、進不進連莊', () => {
    const core = createCore(digipachi, createRng(3).next);
    const before = core.state.balls;
    const ticket = core.land('start')!;
    expect(ticket.limit).toBe(656);
    expect(ticket.hit).toBe(ticket.n < 656);
    expect(core.state.balls).toBe(before + digipachi.spec.startReward);
    expect(core.state.phase).toBe('NORMAL');
    core.play({ ...ticket, hit: true, rounds: 3, rush: true });
    expect(core.state).toMatchObject({ phase: 'JACKPOT', totalRounds: 3, rush: true });
  });

  it('滾回來的珠子不算打出去', () => {
    const core = createCore(hanemono);
    core.launch();
    core.returnBall();
    expect(core.state).toMatchObject({ balls: 250, totalLaunched: 0 });
  });
});

describe('釘子：進洞率要和規格一致', () => {
  const measure = (spec: BoardSpec, power: number, balls: number, port: string, open?: string) => {
    const board = createBoard(spec, createRng(11).next);
    if (open) board.open[open] = true;
    let left = balls;
    let got = 0;
    for (let t = 0; left > 0 || board.balls.length; t++) {
      if (left > 0 && t % 16 === 0) {
        board.launch(power);
        left--;
      }
      for (const e of board.step()) if (e.type === 'port' && e.port === port) got++;
      if (t > balls * 16 + 4000) throw new Error('有珠子卡住了');
    }
    return got / balls;
  };
  // 容許範圍是抽樣誤差的四倍左右；20 萬顆的精測是 7.18%、90.2%、95.0%、11.9%
  const near = (value: number, target: number, balls: number) =>
    expect(Math.abs(value - target)).toBeLessThan(4 * Math.sqrt((target * (1 - target)) / balls) + 0.004);

  it('中央洞', () => near(measure(digipachiBoard(), 0.25, 5000, 'start'), digipachi.spec.startProb, 5000), SLOW);
  it('大口與開花', () => {
    near(measure(digipachiBoard(), 0.92, 1500, 'attacker', 'attacker'), digipachi.spec.attackerProb, 1500);
    near(measure(mixBoard(), 0.92, 1500, 'tulip', 'tulip'), mix.spec.tulipProb, 1500);
  }, SLOW);
  it('羽根機的小洞', () => near(measure(hanemonoBoard(), 0.48, 4000, 'chucker'), hanemono.spec.chuckerProb, 4000), SLOW);
  it('亂打不會比較好：太大力或太小力都打不進中央洞', () => {
    expect(measure(digipachiBoard(), 0.92, 800, 'start')).toBeLessThan(0.02);
    expect(measure(digipachiBoard(), 0.12, 1200, 'start')).toBeLessThan(0.055);
  }, SLOW);
  it('轉一點點就放手，珠子會滾回來', () => {
    const board = createBoard(digipachiBoard(), createRng(2).next);
    board.launch(0.03);
    const seen: string[] = [];
    for (let t = 0; t < 600; t++) for (const e of board.step()) seen.push(e.type);
    expect(seen).toContain('return');
  });
  it('進洞率差 0.2 個百分點，回收率就差兩個百分點上下', () => {
    const gap = expected.digipachi.rtp - expectDigipachi({ startProb: 0.07 }).rtp;
    expect(gap).toBeGreaterThan(0.01);
    expect(gap).toBeLessThan(0.03);
  });
  it('X 光片上輪子的點', () => {
    const slot = hanemonoBoard().wheel!.v;
    const v = ARRIVALS.angles.filter((deg) => deg < slot * 360).length / ARRIVALS.angles.length;
    expect(Math.abs(v - slot)).toBeLessThan(0.045);
  });
});

describe('劇本', () => {
  const blank: Draw = { n: 0, limit: 656, hit: false, phase: 'NORMAL', rounds: 3, rush: false };

  it('演的結果一定和籤一樣，三個數字停的位置也對', () => {
    const rng = createRng(5);
    for (let i = 0; i < 4000; i++) {
      const hit = i % 2 === 0;
      const phase = i % 4 < 2 ? 'NORMAL' : 'ST';
      const p = writePlay({ ...blank, hit, phase }, i % 3 ? 'cai' : 'nezha', rng.next);
      const [a, b, c] = p.digits;
      expect(a === b && b === c).toBe(hit);
      expect(p.beats.at(-1)!.t).toBeLessThan(p.seconds);
      if (p.reach !== null) expect(p.beats.at(-1)!.hit).toBe(hit ? 'win' : 'lose');
      ([0, 1, 2] as const).forEach((reel) => {
        const end = reelAt(p, reel, p.seconds);
        expect(((Math.round(end.value) % 10) + 10) % 10).toBe(p.digits[reel]);
      });
    }
  });

  it('假裝沒中的那齣，中間真的先停在差一格的地方', () => {
    const rng = createRng(9);
    let p = writePlay({ ...blank, hit: true }, 'cai', rng.next);
    while (p.id !== 'revive') p = writePlay({ ...blank, hit: true }, 'cai', rng.next);
    expect(Math.round(reelAt(p, 1, 13.4).value) % 10).toBe((p.reach! + 1) % 10);
    expect(p.beats[beatAt(p, 13.4)].hit).toBe('lose');
  });

  it('紙上寫的「演 100 次，真的中幾次」和實際演的一樣', () => {
    const rng = createRng(21);
    const seen: Record<string, [number, number]> = { near: [0, 0], push: [0, 0] };
    for (let i = 0; i < 500_000; i++) {
      const hit = rng.next() < 656 / 65536;
      const { id } = writePlay({ ...blank, hit }, 'cai', rng.next);
      const look = seen[id === 'revive' ? 'push' : id];
      if (!look) continue;
      look[0]++;
      look[1] += Number(hit);
    }
    for (const id of ['near', 'push'] as const) {
      expect(seen[id][1] / seen[id][0]).toBeCloseTo(confidence(id, digipachi.spec.hitProb), 2);
    }
    expect(confidence('push', digipachi.spec.hitProb)).toBeCloseTo(0.104, 2);
    expect(confidence('plain', digipachi.spec.hitProb)).toBe(0);
    expect(confidence('sure', digipachi.spec.hitProb)).toBe(1);
  }, SLOW);
});

describe('整台跑起來', () => {
  const run = (machine: MachineId, seed: number, frames: number) => {
    const events: (SessionEvent & { at: number })[] = [];
    const session = createSession({ machine, seed, onEvent: (e) => events.push({ ...e, at: session?.time ?? 0 }) });
    let most = 0;
    for (let i = 0; i < frames; i++) {
      if (session.core.state.balls < 60) session.core.insert();
      session.step();
      most = Math.max(most, session.queue.length);
    }
    return { session, events, most };
  };

  it.each(['digipachi', 'mix'] as const)('%s：看穿之後看到的，和後來演出來的是同一張籤', (id) => {
    const { events, most } = run(id, 7, 60 * 240);
    const drawn = events.filter((e) => e.type === 'ticket');
    const done = events.filter((e) => e.type === 'done');
    expect(done.length).toBeGreaterThan(20);
    expect(most).toBeLessThan(24);
    for (const e of done) {
      const born = drawn.find((d) => d.ticket === e.ticket)!;
      expect(born.at).toBeLessThan(e.at);
    }
  }, SLOW);

  it.each(['digipachi', 'mix'] as const)('%s：打開兩秒內就有一齣會騙人的戲', (id) => {
    const { seed, skip } = OPENING[id];
    let first: SessionEvent | undefined;
    const session = createSession({ machine: id, seed, onEvent: (e) => { if (e.type === 'ticket') first ??= e; } });
    for (let i = 0; i < skip; i++) session.step();
    expect(first).toBeUndefined();
    for (let i = 0; i < 120; i++) session.step();
    expect(first).toMatchObject({ ticket: { play: { id: 'push' }, draw: { hit: false } } });
  });

  it.each(['digipachi', 'hanemono', 'mix'] as const)('%s：快轉到中，之後大當、連莊、回到平常都走得完', (id) => {
    const session = createSession({ machine: id, seed: 4 });
    session.takeOver();
    const phases = new Set<string>();
    const cost = session.skipToHit()!;
    expect(cost.shots).toBeGreaterThan(0);
    expect(cost.shots).toBe(session.core.state.totalLaunched);
    let jackpots = 0;
    for (let i = 0; i < 60 * 60 * 12; i++) {
      const s = session.core.state;
      if (s.balls < 60) session.core.insert();
      const before = s.phase;
      session.step();
      phases.add(s.phase);
      if (before === 'NORMAL' && (s.phase as string) === 'JACKPOT') jackpots++;
      if (jackpots && s.phase === 'NORMAL') {
        if (phases.has('ST') || id === 'hanemono') break;
        session.skipToHit();
      }
    }
    expect(phases).toContain('JACKPOT');
    if (id !== 'hanemono') expect(phases).toContain('ST');
    expect(session.core.state.phase).toBe('NORMAL');
  }, SLOW);

  it('快轉的代價和公式一致', () => {
    const session = createSession({ machine: 'digipachi', seed: 12 });
    let total = 0;
    const n = 1500;
    for (let i = 0; i < n; i++) {
      session.core.state.phase = 'NORMAL';
      total += session.skipToHit()!.shots;
      session.queue.length = 0;
    }
    expect(Math.abs(total / n / expected.digipachi.shotsToHit - 1)).toBeLessThan(0.1);
  }, SLOW);

  it('羽根機沒有籤', () => {
    const { events, session } = run('hanemono', 3, 60 * 60);
    expect(events.some((e) => e.type === 'ticket')).toBe(false);
    expect(session.lastDraw).toBeNull();
  }, SLOW);

  it('換人坐下，帳本從 250 顆算起', () => {
    const { session } = run('digipachi', 2, 900);
    session.takeOver();
    expect(session.core.state).toMatchObject({ balls: 250, invested: 250, totalLaunched: 0 });
  });
});

describe('打一整年', () => {
  it('一百零一個人的平均，和公式一致', () => {
    const points = new Float32Array(1);
    const shots = 200_000;
    let net = 0;
    for (let i = 0; i < PEOPLE; i++) {
      play(createPlayer(digipachi, 500 + i), shots, 1, points, 0);
      net += points[0];
    }
    expect(Math.abs(1 + net / (PEOPLE * shots) - expected.digipachi.rtp)).toBeLessThan(0.03);
  }, SLOW);
});
