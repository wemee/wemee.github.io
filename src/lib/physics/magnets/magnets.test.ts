import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { CASES } from './cases';
import { compute, DEPTH, Field, FINE, spot, type Task } from './field';
import { DRAG, energy, GAP, H, HAIR, land, MAGNETS, nearest, potential, PULL, RIM, seconds, SPAN, step, type Bob } from './pendulum';
import { ODDS } from './odds';
import { Show } from './show';
import { REST, Swarm, Swing } from './swing';

const { next: rng } = createRng(20261225);
const somewhere = () => ({ x: (rng() - 0.5) * SPAN, y: (rng() - 0.5) * SPAN });
const share = <T>(all: T[], test: (item: T) => boolean) => all.filter(test).length / all.length;

/** 另外寫一份老實的 RK4，步長可調，拿來對答案 */
function slowly(at: { x: number; y: number }, h: number) {
  const f = ([x, y, vx, vy]: number[]) => {
    let ax = -DRAG * vx - PULL * x;
    let ay = -DRAG * vy - PULL * y;
    for (const m of MAGNETS) {
      const k = ((m.x - x) ** 2 + (m.y - y) ** 2 + GAP ** 2) ** -1.5;
      ax += (m.x - x) * k;
      ay += (m.y - y) * k;
    }
    return [vx, vy, ax, ay];
  };
  let s = [at.x, at.y, 0, 0];
  const go = (d: number[], q: number) => s.map((v, i) => v + d[i] * q);
  for (let t = 0; t < 200 && energy({ x: s[0], y: s[1], vx: s[2], vy: s[3] }) >= RIM.e; t += h) {
    const a = f(s);
    const b = f(go(a, h / 2));
    const c = f(go(b, h / 2));
    const d = f(go(c, h));
    s = s.map((v, i) => v + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i]));
  }
  return nearest(s[0], s[1]);
}

describe('單擺', () => {
  it('step() 就是那條式子：和另外寫的一份 RK4 走同一步，差不到 1e-14', () => {
    const p = somewhere();
    const s: Bob = { ...p, vx: 0.7, vy: -0.4 };
    const f = (x: number, y: number, vx: number, vy: number) => {
      let [ax, ay] = [-DRAG * vx - PULL * x, -DRAG * vy - PULL * y];
      for (const m of MAGNETS) {
        const k = ((m.x - x) ** 2 + (m.y - y) ** 2 + GAP ** 2) ** -1.5;
        ax += (m.x - x) * k;
        ay += (m.y - y) * k;
      }
      return [vx, vy, ax, ay];
    };
    const y0 = [s.x, s.y, s.vx, s.vy];
    const k1 = f(...(y0 as [number, number, number, number]));
    const at = (k: number[], q: number) => f(...(y0.map((v, i) => v + k[i] * q) as [number, number, number, number]));
    const k2 = at(k1, H / 2);
    const k3 = at(k2, H / 2);
    const k4 = at(k3, H);
    step(s);
    [s.x, s.y, s.vx, s.vy].forEach((v, i) => expect(v).toBeCloseTo(y0[i] + (H / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]), 13));
  });

  it('沒有人推它，力氣只會變少', () => {
    for (let n = 0; n < 60; n++) {
      const s: Bob = { ...somewhere(), vx: 0, vy: 0 };
      let before = energy(s);
      for (let i = 0; i < 700; i++) {
        step(s);
        const now = energy(s);
        // 速度剛好是 0 的那一刻摩擦也是 0，只容許積分本身那一點點誤差
        expect(now).toBeLessThan(before + 2e-5);
        before = now;
      }
    }
  });

  it('坎是真的鞍點：沿著它的方向最低，橫著走最高；比正中間低，比三個窪地高', () => {
    const e = 1e-3;
    const { y } = RIM;
    expect(potential(0, y + e)).toBeGreaterThan(RIM.e);
    expect(potential(0, y - e)).toBeGreaterThan(RIM.e);
    expect(potential(e, y)).toBeLessThan(RIM.e);
    expect(potential(-e, y)).toBeLessThan(RIM.e);
    expect(RIM.e).toBeLessThan(potential(0, 0));
    for (const r of REST) expect(r.e).toBeLessThan(RIM.e - 1);
  });

  it('說它停在哪顆，它就真的停在那顆，而且就是最近的那一顆', () => {
    for (let n = 0; n < 150; n++) {
      const p = somewhere();
      const { who } = land(p.x, p.y);
      const s: Bob = { ...p, vx: 0, vy: 0 };
      for (let i = 0; i < 5200; i++) step(s);
      expect(Math.hypot(s.vx, s.vy)).toBeLessThan(1e-3);
      expect(Math.hypot(s.x - REST[who].x, s.y - REST[who].y)).toBeLessThan(1e-3);
      expect(nearest(s.x, s.y)).toBe(who);
      expect(Math.hypot(s.x - MAGNETS[who].x, s.y - MAGNETS[who].y)).toBeLessThan(0.05);
    }
  });

  it('三顆一樣強：起點轉 120 度，答案也跟著轉', () => {
    const [c, s] = [-0.5, Math.sqrt(3) / 2];
    const turned = share(Array.from({ length: 3000 }, somewhere), ({ x, y }) => land(x * c - y * s, x * s + y * c).who === (land(x, y).who + 1) % 3);
    expect(turned).toBeGreaterThan(0.999);
  });

  it('步長再切一半，九成八以上的起點答案不變', () => {
    const pts = Array.from({ length: 700 }, somewhere);
    expect(share(pts, (p) => slowly(p, H / 2) === land(p.x, p.y).who)).toBeGreaterThan(0.98);
  });

  it('幾秒內就定下來', () => {
    const waits = Array.from({ length: 4000 }, somewhere).map((p) => seconds(land(p.x, p.y).steps)).sort((a, b) => a - b);
    expect(waits[2000]).toBeLessThan(3.5);
    expect(waits.at(-1)!).toBeLessThan(9);
  });
});

describe('圖和球', () => {
  it('會動的那顆球和圖上每一格的答案、步數完全一樣', () => {
    const task: Task = { view: { x: 0, y: 0, span: SPAN }, base: 6, level: 2, chunks: [...Array(36).keys()] };
    const field = new Field(task.view, 6, 1);
    field.put(task, compute(task));
    let seen = 0;
    for (let j = 1; j < field.n; j += 3) for (let i = 1; i < field.n; i += 3) {
      if ((i * 7 + j) % 5) continue;
      const p = spot(task.view, field.n, i, j);
      const swing = new Swing(p.x, p.y);
      while (swing.who === null) swing.advance();
      expect([swing.who, swing.landed]).toEqual([field.who[j * field.n + i], field.steps[j * field.n + i]]);
      seen++;
    }
    expect(seen).toBeGreaterThan(500);
  });

  it('一大群一起放，答案也一樣', () => {
    const starts = Array.from({ length: 300 }, somewhere);
    const swarm = new Swarm(starts);
    while (swarm.left) swarm.tick(1 / 60, () => {});
    swarm.bobs.forEach((b, i) => expect({ who: b.who, steps: b.steps }).toEqual(land(starts[i].x, starts[i].y)));
  });

  it('粗的格子和細的格子正中間是同一點，點在哪一層都對得上', () => {
    const view = { x: 0.96, y: 1.75, span: SPAN / 1000 };
    const field = new Field(view, 4, 1);
    const chunks = [...Array(16).keys()];
    for (let level = 0; level <= DEPTH; level++) {
      const task = { view, base: 4, level, chunks };
      field.put(task, compute(task));
      field.shown.fill(level);
      for (let n = 0; n < 60; n++) {
        const p = { x: view.x + (rng() - 0.5) * view.span, y: view.y + (rng() - 0.5) * view.span };
        const cell = field.cell(p.x, p.y);
        const half = view.span / 4 / 3 ** level / 2 + 1e-12;
        expect(Math.abs(cell.x - p.x)).toBeLessThanOrEqual(half);
        expect(Math.abs(cell.y - p.y)).toBeLessThanOrEqual(half);
        expect(cell.who).toBe(land(cell.x, cell.y).who);
      }
    }
    expect(field.n).toBe(4 * FINE);
  });

  it('中間乾淨、外面捲：磁鐵旁邊三公分半以內沒有別的顏色，板子邊上放大一百倍還有三色', () => {
    MAGNETS.forEach((m, who) => {
      for (let a = 0; a < 6.28; a += 0.1) for (const r of [0.02, 0.15, 0.25, 0.35]) expect(land(m.x + r * Math.cos(a), m.y + r * Math.sin(a)).who).toBe(who);
    });
    const task: Task = { view: { x: 1.9, y: -1.2, span: SPAN / 100 }, base: 4, level: 2, chunks: [...Array(16).keys()] };
    expect(new Set(compute(task).who).size).toBe(3);
  });

  it('頁面上的機率表是量出來的，而且每縮十倍掉得更快', () => {
    const pts = Array.from({ length: 5000 }, () => ({ ...somewhere(), a: rng() * 2 * Math.PI })).map((p) => ({ ...p, who: land(p.x, p.y).who }));
    for (const { by, chance } of ODDS) {
      const got = share(pts, (p) => land(p.x + by * Math.cos(p.a), p.y + by * Math.sin(p.a)).who !== p.who);
      expect(Math.abs(got - chance), `${by}`).toBeLessThan(4 * Math.sqrt((chance * (1 - chance)) / pts.length) + 0.005);
    }
    const drops = ODDS.slice(1).map((o, i) => ODDS[i].chance / o.chance);
    expect([...drops].sort((a, b) => a - b)).toEqual(drops);
  });
});

describe('開場的起點', () => {
  it.each(CASES.map((c) => [c] as const))('%o 歪一根頭髮就換人，而且一起走了一大半', ({ x, y }) => {
    const a = land(x, y);
    const b = land(x + HAIR, y);
    expect(a.who).not.toBe(b.who);
    expect(a.who).not.toBe(nearest(x, y));
    for (const r of [a, b]) {
      expect(seconds(r.steps)).toBeGreaterThan(2.8);
      expect(seconds(r.steps)).toBeLessThan(4.7);
    }
    const [p, q] = [new Swing(x, y), new Swing(x + HAIR, y)];
    let together = 0;
    while (Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y) < 0.12) {
      p.advance();
      q.advance();
      together++;
    }
    expect(together / Math.min(a.steps, b.steps)).toBeGreaterThan(0.45);
  });
});

describe('整齣戲', () => {
  const crew = {
    /** 當場算完，只算到第一層，夠走完流程 */
    run(field: Field, order = [...field.due.keys()].filter((c) => field.due[c] < Infinity)) {
      const task = { view: field.view, base: field.base, level: 1, chunks: order };
      field.put(task, compute(task));
      for (const c of order) field.got[c] = DEPTH;
    },
    drop() {},
  };
  const open = (still = false) => new Show({ crew, ink: () => ({ paint() {}, clear() {} }), base: 8, lensBase: 4, still });
  const until = (show: ReturnType<typeof open>, done: () => boolean, limit: number) => {
    let t = 0;
    for (; !done() && t < limit; t += 1 / 60) show.tick(1 / 60);
    return t;
  };

  it('沒人碰：十秒內就看到答案換人，二十秒內整張圖長出來，之後一直演下去', () => {
    const show = open();
    let t = until(show, () => show.turn === 1 && show.swing?.who != null, 60);
    expect(t).toBeLessThan(10.5);
    expect(show.swing!.who).not.toBe(show.last!.who);
    t += until(show, () => show.phase === 'map', 60);
    expect(t).toBeLessThan(20);
    const { round } = show;
    until(show, () => show.round > round + 1, 60);
    expect(show.attract && show.phase).toBe('map');
  });

  it('押了就放手，押兩次之後整張圖自己來', () => {
    const show = open();
    show.tick(0.1);
    show.press(0);
    expect([show.attract, show.bet, show.hold]).toEqual([false, 0, null]);
    until(show, () => show.turn === 1 && !!show.hold, 20);
    // 碰過之後要等人押，不會自己放
    for (let i = 0; i < 600; i++) show.tick(1 / 60);
    expect(show.hold).not.toBeNull();
    show.press(0);
    until(show, () => show.phase === 'map', 30);
    expect(show.phase).toBe('map');
  });

  it('球還在跑的時候押，算押這一次；停了還沒擺好就押，直接放下一次', () => {
    const show = open();
    until(show, () => !!show.swing, 5);
    const running = show.swing;
    show.press(2);
    expect(show.swing).toBe(running);
    expect(show.bet).toBe(2);
    until(show, () => show.swing?.who != null, 10);
    show.press(1);
    expect([show.turn, show.bet, show.swing?.steps]).toEqual([1, 1, 0]);
  });

  it('自己拉去別的地方放，不會吃掉劇本裡的那兩次', () => {
    const show = open();
    show.drop({ x: 0.3, y: 1 });
    until(show, () => !!show.hold, 20);
    expect([show.phase, show.turn]).toEqual(['bet', 0]);
    expect(show.hold).toEqual({ ...show.origin });
  });

  it('有圖以後，板子上和放大鏡裡點哪一格，就停在那一格的顏色', () => {
    const show = open();
    show.touch();
    show.pour();
    until(show, () => show.phase === 'map', 30);
    // 假的 crew 只算到第一層，所以只點第一層格子的正中間
    const pick = (field: Field) => {
      const at = () => 9 * Math.floor(rng() * field.base * 3) + 4;
      return spot(field.view, field.n, at(), at());
    };
    let inLens = 0;
    for (let n = 0; n < 12; n++) {
      const at = pick(show.board);
      const said = show.board.cell(at.x, at.y).who;
      expect(said).not.toBeNull();
      show.drop(at);
      until(show, () => show.swing?.who != null, 20);
      expect(show.swing!.who).toBe(said);
      show.closer(1);
      until(show, () => show.lens!.field.finished, 5);
      const near = pick(show.lens!.field);
      const inside = show.lens!.field.cell(near.x, near.y).who;
      // 四個角落在圓框外面，沒有算
      if (inside === null) continue;
      show.dropInLens(near);
      until(show, () => show.swing?.who != null, 20);
      expect(show.swing!.who).toBe(inside);
      inLens++;
    }
    expect(inLens).toBeGreaterThan(6);
  });

  it('蓋起來重賭會換一個起點，再放一次還是同一張圖', () => {
    const show = open(true);
    expect(show.attract).toBe(false);
    show.pour();
    until(show, () => show.phase === 'map', 30);
    const before = show.board.who.slice();
    const { origin } = show;
    show.cover();
    expect([show.phase, show.turn]).toEqual(['bet', 0]);
    expect(show.origin).not.toEqual(origin);
    show.pour();
    until(show, () => show.phase === 'map', 30);
    expect(show.board.who).toEqual(before);
  });
});
