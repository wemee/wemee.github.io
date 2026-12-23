import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { createAutopilot, foresee } from './ai';
import { BreakoutCore, LIVES, type GameEvent, type Options } from './core';
import { fieldFor } from './field';
import { GLYPHS } from './glyphs';
import { buildWall, toGlyphs } from './wall';
import { WEEKS } from './week';

// 這裡每個案例都真的打好幾局，機器忙的時候會超過預設的 5 秒
vi.setConfig({ testTimeout: 60_000 });

const DT = 1 / 60;
const DESK = [1280, 800] as const;
const PHONE = [390, 844] as const;

function start(word: string, options: Options = {}, [w, h]: readonly [number, number] = DESK) {
  const { field, mask } = fieldFor(w, h, toGlyphs(word, GLYPHS, () => {
    throw new Error(word);
  }));
  return new BreakoutCore(field, buildWall(mask), options);
}

/** 跑到 stop 成立或時間到，把發生過的事都收集起來 */
function run(core: BreakoutCore, seconds: number, drive: (core: BreakoutCore) => number | undefined, stop?: () => boolean) {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds * 60 && core.state === 'play' && !stop?.(); t++) {
    core.step(DT, { x: drive(core), launch: core.held });
    events.push(...core.events);
  }
  return events;
}
const autopilot = () => {
  const pilot = createAutopilot();
  return (core: BreakoutCore) => pilot.think(core);
};

/** 普通人：球掉下來才看得出落點，會算錯一點、手速有限，也不會算磚 */
function person(seed: number) {
  const rng = createRng(seed);
  let off = 0;
  let watching = false;
  return (core: BreakoutCore) => {
    const { field, wall, paddle } = core;
    if (core.events.some((e) => e.type === 'paddle')) watching = false;
    const ball = core.balls.filter((b) => b.vy > 0 && b.y > field.oy + wall.rows * field.cell * 0.8).sort((a, b) => b.y - a.y)[0];
    if (!ball) return undefined;
    if (!watching) off = rng.range(-0.55, 0.55) + rng.gauss(0, 0.3);
    watching = true;
    let x = ball.x + (ball.vx / ball.vy) * (field.paddleY - ball.y);
    if (x < 0) x = -x;
    if (x > field.w) x = 2 * field.w - x;
    const reach = (field.w * (field.w < 500 ? 2.2 : 1)) / 60;
    return paddle.x + Math.max(-reach, Math.min(reach, x + (off * paddle.w) / 2 - paddle.x));
  };
}

describe('三條規則', () => {
  it('同一個種子，打出來一模一樣', () => {
    const play = () => {
      const core = start('加班', { seed: 5 });
      run(core, 20, autopilot());
      return [core.left, core.time, core.broken, core.balls.map((b) => [b.x, b.y])];
    };
    expect(play()).toEqual(play());
  });

  it('釘子全斷了，剩下的磚整片垮下來', () => {
    const core = start('一' as string);
    const [nail] = core.wall.nails;
    expect(core.wall.nails).toHaveLength(1);
    core.held = false;
    const ball = core.balls[0];
    Object.assign(ball, { x: core.brickX(nail) + 5, y: core.field.oy + core.wall.bricks[nail].y * core.field.cell - 30, vx: 0, vy: 500 });
    const events = run(core, 0.5, () => undefined, () => core.left === 0);
    const fall = events.find((e) => e.type === 'collapse');
    expect(fall).toBeDefined();
    expect(core.left).toBe(0);
    expect(core.loose.length + events.filter((e) => e.type === 'brick').length).toBe(core.wall.bricks.length);
  });

  it('掉下來的磚頂回去會砸掉別的磚', () => {
    let headers = 0;
    let smashed = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const events = run(start('開會', { seed }), 40, autopilot());
      headers += events.filter((e) => e.type === 'header').length;
      smashed += events.filter((e) => e.type === 'brick' && e.by === 'brick').length;
    }
    expect(headers).toBeGreaterThan(20);
    expect(smashed).toBeGreaterThan(20);
  });

  it('正中間接到的球，下一擊敲掉比較多', () => {
    const count = (heavy: boolean) => {
      const core = start('報');
      core.held = false;
      Object.assign(core.balls[0], { x: 640, y: core.field.oy + 20 * core.field.cell + 40, vx: 0, vy: -500, heavy });
      const events = run(core, 1, () => undefined, () => core.broken > 0);
      return events.filter((e) => e.type === 'brick').length;
    };
    expect(count(true)).toBeGreaterThan(count(false));
  });
});

describe('道具：三種都真的有用（舊版的多球是空的）', () => {
  it('珍奶多四顆，便當變寬，鐵鎚打穿不反彈', () => {
    const core = start('加班');
    core.launch(0);
    core.give('pearl');
    expect(core.balls).toHaveLength(5);
    const before = core.paddle.w;
    core.give('bento');
    run(core, 0.6, () => undefined);
    expect(core.paddle.w).toBeGreaterThan(before * 1.4);

    const pierce = start('加班');
    pierce.held = false;
    pierce.give('hammer');
    Object.assign(pierce.balls[0], { x: pierce.brickX(pierce.wall.bricks.length - 1) + 10, y: pierce.field.oy + 21 * pierce.field.cell, vx: 0, vy: -500 });
    run(pierce, 0.25, () => undefined);
    expect(pierce.broken).toBeGreaterThan(5);
    expect(pierce.balls[0].vy).toBeLessThan(0);
  });

  it('珍珠掉了不扣特休', () => {
    const core = start('加班');
    core.launch(0);
    core.give('pearl');
    core.balls[1].y = core.field.h + 100;
    core.step(DT);
    expect(core.balls).toHaveLength(4);
    expect(core.lives).toBe(LIVES);
  });
});

describe('每一關的脾氣', () => {
  const drop = (core: BreakoutCore) => {
    if (core.held) core.launch(0);
    for (const b of core.balls) b.y = core.field.h + 100;
    core.step(DT);
  };

  it('漏接三次就輸', () => {
    const core = start('開會');
    drop(core);
    expect([core.lives, core.held, core.state]).toEqual([2, true, 'play']);
    drop(core);
    drop(core);
    expect(core.state).toBe('over');
  });

  it('週末漏接不扣特休，那一關直接結束，牆還在', () => {
    const core = start('週末', { twist: 'weekend', lives: 2 });
    drop(core);
    expect([core.state, core.lives, core.left]).toEqual(['over', 2, core.wall.bricks.length]);
  });

  it('結束之後，還在空中的磚不會繼續拆牆', () => {
    let flying = 0;
    for (let seed = 1; seed <= 40 && flying < 5; seed++) {
      const core = start('週末', { twist: 'weekend', seed });
      run(core, 60, autopilot(), () => core.loose.filter((b) => b.up).length >= 3 && core.left > 60);
      if (core.state !== 'play') continue;
      flying++;
      core.balls.forEach((b) => (b.y = core.field.h + 100));
      core.step(DT);
      core.closed = true;
      const { left } = core;
      expect(core.state).toBe('over');
      for (let t = 0; t < 300; t++) core.step(DT, { x: 640 });
      expect(core.left).toBe(left);
      expect(core.loose).toHaveLength(0);
    }
    expect(flying).toBeGreaterThan(0);
  });

  it('手機轉向，打到一半的牆照樣是那一面', () => {
    const glyphs = toGlyphs('星期一加班開會', GLYPHS, () => {
      throw new Error();
    });
    const { field, mask } = fieldFor(...PHONE, glyphs);
    const core = new BreakoutCore(field, buildWall(mask));
    run(core, 6, autopilot());
    const { left } = core;
    const flat = fieldFor(844, 390, glyphs, mask);
    core.resize(flat.field);
    expect(flat.mask).toBe(mask);
    expect(core.left).toBe(left);
    expect(core.brickX(0)).toBeGreaterThanOrEqual(0);
    expect(flat.field.oy + mask.h * flat.field.cell).toBeLessThan(flat.field.paddleY);
    expect(flat.field.ox + mask.w * flat.field.cell).toBeLessThanOrEqual(844);
  });

  it('板子收走之後，球和磚都直接掉過去', () => {
    const core = start('一' as string);
    core.launch(0);
    core.closed = true;
    Object.assign(core.balls[0], { x: core.paddle.x, y: core.field.paddleY - 40, vx: 0, vy: 500 });
    core.kill(0);
    const events = run(core, 1, () => undefined);
    expect(events.some((e) => e.type === 'paddle' || e.type === 'header')).toBe(false);
  });

  it.each([DESK, PHONE, [360, 640], [844, 390], [820, 1180]] as const)('%i×%i 主管一路壓下來，板子上面仍留得下兩行字，打完就退回去', (w, h) => {
    const glyphs = toGlyphs('主管', GLYPHS, () => {
      throw new Error();
    });
    const { field, mask } = fieldFor(w, h, glyphs);
    const core = new BreakoutCore(field, buildWall(mask), { twist: 'lower' });
    const foot = () => core.field.oy + core.drop + core.wall.rows * core.field.cell;
    /** 說明 18 px 一行加 46 px 的輸入框；橫拿時兩個並排 */
    const room = () => (core.field.h < 430 ? 51 : 95);
    const home = foot();
    core.launch(0);
    for (let t = 0; t < 60 * 150; t++) {
      Object.assign(core.balls[0], { x: 20, y: field.paddleY - 40, vx: 0, vy: 1 });
      core.step(DT);
    }
    expect(core.state).toBe('play');
    expect(foot()).toBeGreaterThan(home + 15);
    expect(field.paddleY - foot()).toBeGreaterThanOrEqual(room());

    // 手機轉過來，比例不一樣也不能壓過頭
    core.resize(fieldFor(h, w, glyphs, mask).field);
    expect(core.field.paddleY - foot()).toBeGreaterThanOrEqual(room());

    for (let k = 0; k < LIVES; k++) drop(core);
    expect(core.state).toBe('over');
    for (let t = 0; t < 120; t++) core.step(DT);
    expect(core.drop).toBeLessThan(0.5);
  });

  it('開會只延長一次', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const events = run(start('開會', { twist: 'extend', seed }), 120, autopilot());
      expect(events.filter((e) => e.type === 'extend').length).toBeLessThanOrEqual(1);
    }
  });

  it('房租最多長十二個月', () => {
    const core = start('房租', { twist: 'regrow' });
    core.launch(0);
    let months = 0;
    // 球一直在底下彈，牆一直在長
    for (let t = 0; t < 60 * 90 && core.state === 'play'; t++) {
      if (t % 200 === 0) for (let i = 0; i < 10; i++) if (core.left > 60) core.kill(core.alive.indexOf(1));
      Object.assign(core.balls[0], { x: 20, y: core.field.paddleY - 200, vx: 0, vy: 1 });
      core.step(DT);
      for (const e of core.events) if (e.type === 'regrow') months = e.month;
    }
    expect(months).toBe(12);
  });

  it('報表的黑磚要兩下，第一下只會空掉', () => {
    const core = start('報表', { twist: 'double' });
    core.held = false;
    Object.assign(core.balls[0], { x: 400, y: core.field.oy + 21 * core.field.cell + 30, vx: 0, vy: -500 });
    const events = run(core, 1, () => undefined, () => core.events.length > 0);
    const cracked = events.flatMap((e) => (e.type === 'crack' ? [e.i] : []));
    expect(cracked.length).toBeGreaterThan(0);
    expect(cracked.every((i) => core.alive[i] && core.hp[i] === 1)).toBe(true);
  });
});

describe('電腦代打', () => {
  it('先算好的落點，和球真的落下的地方差不到一顆球', () => {
    let checked = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const core = start('失眠', { seed });
      core.launch();
      const guess = foresee(core, core.balls[0], 10);
      const ball = core.balls[0];
      let disturbed = false;
      for (let t = 0; t < 600 && !(ball.vy > 0 && ball.y >= core.field.paddleY - ball.r); t++) {
        core.step(DT, { x: 0 });
        // 自己鬆掉的、被別的磚砸到的不算在預想裡
        if (core.events.some((e) => e.type === 'loosen' || (e.type === 'brick' && e.by === 'brick'))) disturbed = true;
        if (core.events.some((e) => e.type === 'paddle')) break;
      }
      if (disturbed) continue;
      checked++;
      expect(Math.abs(ball.x - guess.x)).toBeLessThan(core.field.ballR * 2);
    }
    expect(checked).toBeGreaterThan(6);
  });

  it('打完整整一週都不漏接', () => {
    for (const day of WEEKS[0].slice(0, 5)) {
      const core = start(day.word, { twist: day.twist, seed: 3 });
      run(core, 240, autopilot());
      expect([day.word, core.state, core.lives]).toEqual([day.word, 'clear', LIVES]);
    }
  });
});

describe('平衡：一個會算錯落點的普通人', () => {
  const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const days = WEEKS.flatMap((week, i) => week.slice(0, 5).map((day) => [i + 1, day.word, day.twist, day] as const));

  it.each(days)('第 %i 週「%s」一關不到一分半，尾巴不拖，至少垮一大片', (_, word, twist) => {
    for (const size of [DESK, PHONE]) {
      const seconds: number[] = [];
      const tail: number[] = [];
      const falls: number[] = [];
      let wins = 0;
      const N = 16;
      for (let seed = 1; seed <= N; seed++) {
        const core = start(word, { twist, seed }, size);
        const drive = person(seed * 7);
        let lastFive = 0;
        run(core, 300, drive, () => {
          if (core.left <= 5 && !lastFive) lastFive = core.time;
          return false;
        });
        falls.push(core.bestCollapse);
        if (core.state !== 'clear') continue;
        wins++;
        seconds.push(core.time);
        tail.push(lastFive ? core.time - lastFive : 0);
      }
      expect(wins / N).toBeGreaterThan(0.6);
      expect(median(seconds)).toBeGreaterThan(18);
      expect(median(seconds)).toBeLessThan(85);
      expect(median(tail)).toBeLessThan(6);
      expect(median(falls)).toBeGreaterThanOrEqual(15);
    }
  });
});
