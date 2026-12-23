// 統計與平衡：每一條都要跑很多發才下得了結論（npm run test:sim）
import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { ARRIVALS } from './arrivals';
import { digipachiBoard, hanemonoBoard, mixBoard } from './boards';
import { createCore, returnRate, type Draw } from './core';
import { expected, expectDigipachi } from './expected';
import { digipachi, hanemono, machines, mix } from './index';
import { createBoard, type BoardSpec, type DeviceId } from './physics';
import { createSession } from './session';
import { confidence, writePlay } from './show';
import { createPlayer, PEOPLE, play } from './year';

// 電腦忙的時候會慢，時限給寬一點
vi.setConfig({ testTimeout: 180_000 });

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
});

describe('釘子：進洞率要和規格一致', () => {
  const measure = (spec: BoardSpec, power: number, balls: number, port: string, open?: DeviceId) => {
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

  it('中央洞', () => near(measure(digipachiBoard(), 0.25, 5000, 'start'), digipachi.spec.startProb, 5000));
  it('大口與開花', () => {
    near(measure(digipachiBoard(), 0.92, 1500, 'attacker', 'attacker'), digipachi.spec.attackerProb, 1500);
    near(measure(mixBoard(), 0.92, 1500, 'tulip', 'tulip'), mix.spec.tulipProb, 1500);
  });
  it('羽根機的小洞', () => near(measure(hanemonoBoard(), 0.48, 4000, 'chucker'), hanemono.spec.chuckerProb, 4000));
  it('亂打不會比較好：太大力或太小力都打不進中央洞', () => {
    expect(measure(digipachiBoard(), 0.92, 800, 'start')).toBeLessThan(0.02);
    expect(measure(digipachiBoard(), 0.12, 1200, 'start')).toBeLessThan(0.055);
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

const blank: Draw = { n: 0, limit: 656, hit: false, phase: 'NORMAL', rounds: 3, rush: false };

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
});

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
});

describe('快轉到中之後', () => {
  it.each(['digipachi', 'hanemono', 'mix'] as const)('%s：快轉到中，之後大當、連莊、回到平常都走得完', (id) => {
    const session = createSession({ machine: id, seed: 4 });
    const phases = new Set<string>();
    const cost = session.skipToHit()!;
    expect(cost.shots).toBeGreaterThan(0);
    expect(cost.shots).toBe(session.core.state.totalLaunched);
    let jackpots = 0;
    for (let i = 0; i < 60 * 60 * 40; i++) {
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
  });

  it.each(['digipachi', 'hanemono', 'mix'] as const)('%s：大口開的時候手上一定有珠子，不會中了卻沒得打', (id) => {
    let stuck = 0;
    for (let k = 0; k < 60; k++) {
      const session = createSession({ machine: id, seed: 1000 + k });
      session.skipToHit();
      const s = session.core.state;
      for (let i = 0; i < 60 * 30 && s.phase === 'NORMAL'; i++) session.step();
      expect(s.phase).toBe('JACKPOT');
      expect(s.balls).toBeGreaterThanOrEqual(50);
      for (let i = 0; i < 60 * 40 && s.phase === 'JACKPOT'; i++) {
        session.step();
        if (session.broke) stuck++;
      }
    }
    expect(stuck).toBe(0);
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
  });
});
