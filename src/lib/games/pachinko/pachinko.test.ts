import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { digipachiBoard } from './boards';
import { createCore, type Draw } from './core';
import { reelAt } from './draw/screen';
import { expected } from './expected';
import { digipachi, hanemono, machines } from './index';
import { createBoard } from './physics';
import { createSession, OPENING, type MachineId, type SessionEvent } from './session';
import { beatAt, confidence, writePlay } from './show';

// 跑很多發才看得出來的統計在 pachinko.sim.test.ts。電腦忙的時候會慢，時限給寬一點
vi.setConfig({ testTimeout: 60_000 });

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

  it('三台打得夠久都會輸', () => {
    for (const m of machines) expect(expected[m.spec.id].rtp).toBeLessThan(0.92);
  });

  it('轉一點點就放手，珠子會滾回來', () => {
    const board = createBoard(digipachiBoard(), createRng(2).next);
    board.launch(0.03);
    const seen: string[] = [];
    for (let t = 0; t < 600; t++) for (const e of board.step()) seen.push(e.type);
    expect(seen).toContain('return');
  });
});

describe('劇本', () => {
  const blank: Draw = { n: 0, limit: 656, hit: false, phase: 'NORMAL', rounds: 3, rush: false };

  it('演的結果一定和籤一樣，三個數字停的位置也對', () => {
    const rng = createRng(5);
    for (let i = 0; i < 1200; i++) {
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
    const { events, most } = run(id, 7, 60 * 90);
    const drawn = events.filter((e) => e.type === 'ticket');
    const done = events.filter((e) => e.type === 'done');
    expect(done.length).toBeGreaterThan(8);
    expect(most).toBeLessThan(24);
    for (const e of done) {
      const born = drawn.find((d) => d.ticket === e.ticket)!;
      expect(born.at).toBeLessThan(e.at);
    }
  });

  it.each(['digipachi', 'mix'] as const)('%s：打開兩秒內就有一齣會騙人的戲', (id) => {
    const { seed, skip } = OPENING[id];
    let first: SessionEvent | undefined;
    const session = createSession({ machine: id, seed, onEvent: (e) => { if (e.type === 'ticket') first ??= e; } });
    for (let i = 0; i < skip; i++) session.step();
    expect(first).toBeUndefined();
    for (let i = 0; i < 120; i++) session.step();
    expect(first).toMatchObject({ ticket: { play: { id: 'push' }, draw: { hit: false } } });
  });

  it.each(['digipachi', 'mix'] as const)('%s：快轉到中之後，演的那段先停手，大口開的時候手上有珠子', (id) => {
    const session = createSession({ machine: id, seed: 6 });
    session.skipToHit();
    const s = session.core.state;
    const fired = s.totalLaunched;
    expect(session.saving).toBe(true);
    for (let i = 0; i < 60 * 30 && s.phase === 'NORMAL'; i++) session.step();
    expect(s.phase).toBe('JACKPOT');
    expect(s.totalLaunched).toBe(fired);
    expect(s.balls).toBeGreaterThanOrEqual(50);
    expect(session.saving).toBe(false);
  });

  it('排在後面的就有一張中，按快轉不會再多打一發', () => {
    const session = createSession({ machine: 'digipachi', seed: 6 });
    session.skipToHit();
    session.step();
    expect(session.show?.ticket.draw.hit).toBe(true);
    const { invested } = session.core.state;
    expect(session.skipToHit()).toEqual({ shots: 0, inserted: 0 });
    expect(session.core.state).toMatchObject({ phase: 'NORMAL', invested });
    expect(session.show?.ticket.draw.hit).toBe(true);
  });

  it('門開著卻沒珠子，看得出來是沒得打了；再投就接得下去', () => {
    const session = createSession({ machine: 'digipachi', seed: 6 });
    session.skipToHit();
    const s = session.core.state;
    while (s.phase === 'NORMAL') session.step();
    s.balls = 0;
    session.board.balls.length = 0;
    for (let i = 0; i < 60; i++) session.step();
    expect(session.broke).toBe(true);
    session.core.insert();
    expect(session.broke).toBe(false);
    for (let i = 0; i < 60 * 60 && s.phase === 'JACKPOT'; i++) session.step();
    expect(s.phase).not.toBe('JACKPOT');
  });

  /** 快轉到中，走到大當，再走到指定的狀態 */
  const reach = (seed: number, phase: 'JACKPOT' | 'ST') => {
    const session = createSession({ machine: 'digipachi', seed });
    const s = session.core.state;
    for (let i = 0; i < 60 * 1200 && (s.phase !== phase || session.judge); i++) {
      if (s.phase === 'NORMAL' && !session.saving) session.skipToHit();
      if (s.balls < 60) session.core.insert();
      session.step();
    }
    expect(s.phase).toBe(phase);
    return session;
  };

  it('大當和連莊期間一直往左打，進洞也不算準頭；回到平常才接著量', () => {
    const session = reach(6, 'JACKPOT');
    const s = session.core.state;
    session.auto = false;
    session.power = 0.25;
    const before = [...session.aims];
    let holes = 0;
    session.core.on((name) => { if (name === 'land') holes++; });
    for (let i = 0; i < 60 * 60; i++) {
      if (s.balls < 60) session.core.insert();
      session.step();
    }
    expect(s.phase).toBe('JACKPOT');
    expect(holes).toBeGreaterThan(5);
    expect(session.aims).toEqual(before);
  });

  it('量出來的準頭就是規格寫的進洞率', () => {
    const session = createSession({ machine: 'digipachi', seed: 11 });
    const s = session.core.state;
    let balls = 0;
    let holes = 0;
    for (let i = 0; balls < 6000; i++) {
      if (s.balls < 60) session.core.insert();
      session.step();
      if (i % (60 * 60) === 0 && session.aims.length === 250) {
        balls += 250;
        holes += session.aims.reduce((a, b) => a + b, 0);
      }
    }
    expect(Math.abs(holes / balls - digipachi.spec.startProb)).toBeLessThan(0.015);
  });

  it('連莊區一齣接一齣，台上永遠是正在演的那張，不會跳去還沒演的', () => {
    const session = reach(6, 'ST');
    const s = session.core.state;
    let gaps = 0;
    let turns = 0;
    let no = 0;
    for (let i = 0; i < 60 * 40 && s.phase === 'ST'; i++) {
      if (s.balls < 60) session.core.insert();
      session.step();
      const ticket = session.onStage!;
      if (session.show) expect(ticket).toBe(session.show.ticket);
      else if (session.queue.length) gaps++;
      if (ticket.draw.phase !== 'ST') continue;
      const { played, next } = session.run;
      expect(played.at(-1)).toBe(ticket);
      expect(played.length + next.length).toBeLessThanOrEqual(digipachi.spec.stSpins);
      expect(next.slice(0, -1).every((t) => !t.draw.hit)).toBe(true);
      expect(ticket.no).toBeGreaterThanOrEqual(no);
      if (ticket.no > no) turns++;
      no = ticket.no;
    }
    expect(gaps).toBe(0);
    expect(turns).toBeGreaterThan(20);
  });

  it('連莊再中之後，號碼單換新的一張', () => {
    const session = reach(6, 'ST');
    const s = session.core.state;
    const { no } = session.run;
    for (let i = 0; i < 60 * 600 && session.run.no === no; i++) {
      if (s.balls < 60) session.core.insert();
      if (s.phase === 'NORMAL' && !session.saving) session.skipToHit();
      session.step();
    }
    expect(session.run.no).toBe(no + 1);
    expect(session.run.played.length).toBeLessThan(2);
  });

  it('羽根機沒有籤', () => {
    const { events, session } = run('hanemono', 3, 60 * 60);
    expect(events.some((e) => e.type === 'ticket')).toBe(false);
    expect(session.lastDraw).toBeNull();
  });

  it('換人坐下，帳本從 250 顆算起', () => {
    const { session } = run('digipachi', 2, 900);
    session.takeOver();
    expect(session.core.state).toMatchObject({ balls: 250, invested: 250, totalLaunched: 0 });
  });
});
