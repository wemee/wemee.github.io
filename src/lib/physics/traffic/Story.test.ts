/**
 * 看板不說謊。每一句話都有一條對照：這時候車流必須是什麼樣子。
 * 對照自己記帳（誰被點過、誰亮過燈、什麼時候平過），不問 Story。
 * 多加一句話，這裡就要多一條，不然亂按那一段會直接失敗。
 */
import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit';
import { KMH, RingCore, SLOW, cruise } from './RingCore';
import { Story } from './Story';

vi.setConfig({ testTimeout: 120_000 });

const DT = 1 / 30;
/** 改了看板的字，先把這個調到 300 跑一次 */
const SEEDS = 16;

/** 旁邊記帳的人 */
class Witness {
  readonly core: RingCore;
  readonly story: Story;
  time = 0;
  /** 上次全圈平穩（自駕車慢到擋路不算）之後發生的事 */
  taps: { car: number; at: number; odo: number }[] = [];
  braked = new Map<number, number[]>();
  stoppedCars = new Set<number>();
  spreads: number[] = [];
  flatFor = 0;
  /** 上次確定平了是什麼時候 */
  calmed = -1;
  recalled = -1;
  /** 自駕車第一次慢到擋路的時間 */
  blocked = Infinity;
  /** 上次換油門之後 */
  steered = -1;
  avMin = Infinity;
  avArrived = false;
  /** 前車這次停下來的時間 */
  aheadStop = -1;
  private aheadSlow = false;
  avStuckAt = -1;
  private lit: boolean[] = [];

  constructor(n = 22) {
    this.core = new RingCore(n);
    this.story = new Story(this.core);
  }

  get spread() {
    const { min, max } = this.core.snapshot();
    return (max - min) * KMH;
  }
  get lever() {
    return this.core.steady ? this.core.steady.speed * KMH : null;
  }
  /** 上一腳之後（最多看 40 秒），最快和最慢的差：最後四分之一比前面大幾倍 */
  trend() {
    const span = Math.round(Math.min(40, this.core.time - this.taps.at(-1)!.at) * 2);
    const all = this.spreads.slice(-span);
    const cut = Math.round(all.length * 0.75);
    const average = (part: number[]) => part.reduce((sum, v) => sum + v, 0) / part.length;
    return average(all.slice(cut)) / average(all.slice(0, cut));
  }

  forget() {
    this.taps = [];
    this.braked.clear();
    this.stoppedCars.clear();
    this.recalled = -1;
    this.blocked = Infinity;
  }
  tap(car: number) {
    this.flatFor = 0;
    this.taps.push({ car, at: this.core.time, odo: this.core.cars[car].odo });
    this.story.tap(car);
  }
  dispatch(speed: number) {
    let pick = 0;
    this.core.cars.forEach((c, i) => {
      if (c.a > this.core.cars[pick].a) pick = i;
    });
    this.story.dispatch(pick, speed / KMH);
    this.reach();
  }
  steer(speed: number) {
    this.story.steer(speed / KMH);
    this.reach();
  }
  private reach() {
    this.steered = this.core.time;
    this.flatFor = 0;
    this.avMin = Infinity;
    this.avArrived = this.aheadSlow = false;
    this.avStuckAt = this.aheadStop = -1;
  }
  recall() {
    this.story.recall();
    this.recalled = this.core.time;
  }
  restart(n: number) {
    this.core.reset(n);
    this.story.restart();
    this.forget();
    this.spreads = [];
    this.flatFor = 0;
    this.calmed = -1;
  }

  /** pace 是縮時倍率：看板看的是真實時間 */
  run(seconds: number, pace = 6, each?: () => void) {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      this.core.step(DT);
      this.look();
      this.story.observe(DT);
      if (i % pace === 0) this.story.speak(DT);
      if (i % 10 === 0) each?.();
    }
  }

  private look() {
    const { core } = this;
    const lever = this.lever;
    core.cars.forEach((c, i) => {
      if (c.lit && !this.lit[i]) this.braked.set(i, [...(this.braked.get(i) ?? []), core.time]);
      this.lit[i] = c.lit;
      if (c.v < SLOW) this.stoppedCars.add(i);
    });
    if (Math.round(core.time / DT) % 15 === 0) this.spreads.push(this.spread);
    if (lever !== null && lever < 5) this.blocked = Math.min(this.blocked, core.time);
    if (core.steady) {
      const { v } = core.cars[core.steady.car];
      if (v > core.steady.speed * 0.9) this.avArrived = true;
      if (this.avArrived) {
        this.avMin = Math.min(this.avMin, v);
        if (v < Math.min(SLOW, core.steady.speed * 0.5)) this.avStuckAt = core.time;
        const slow = core.cars[core.leader(core.steady.car)].v < SLOW * 0.5;
        if (slow && !this.aheadSlow) this.aheadStop = core.time;
        this.aheadSlow = slow;
      }
    }
    this.flatFor = this.spread < 1.5 ? this.flatFor + DT : 0;
    if (this.flatFor > 6) this.calmed = core.time;
    if (this.flatFor > 5 && lever !== null && lever >= 5) this.forget();
    // 沒有自駕車、自己散掉的
    const last = this.taps.at(-1)?.at ?? Infinity;
    if (this.flatFor > 6 && lever === null && last > this.recalled && core.time - last > 12) this.forget();
  }

  says() {
    return this.story.now().lines.map((l) => l.text);
  }
}

/** 每一句話要成立，車流必須是這樣 */
const TRUTH: [RegExp, (w: Witness, m: RegExpMatchArray) => boolean][] = [
  // 沒有在宣稱什麼
  [/^(點一台車|讓它輕踩煞車|你決定車速|慢慢加速看看|慢慢開|不急著追|它不急著追|派一台自駕車|試試看|再試一次|看它怎麼收|看後面怎樣|等它穩住|看它散不散)$/, () => true],
  [/^(往下是時間|最下面是現在|中間是紀錄|越裡面越早|車往前開|塞車往後退|沒事故沒施工|這叫路障)$/, () => true],

  [/^車流順暢$/, (w) => w.spread === 0 && !w.core.cars.some((c) => c.lit)],
  [/^(輕踩煞車|就兩秒)$/, (w) => w.core.time - w.taps.at(-1)!.at < 6.1],
  [/^第(\d+)腳$/, (w, m) => w.taps.length === Number(m[1])],
  [/^你踩了(\d+)腳$/, (w, m) => w.taps.length === Number(m[1])],
  [/^都算你的$/, (w) => w.taps.length > 1],
  [/^(又多踩一腳|越幫越忙)$/, (w) => w.core.time - w.taps.at(-1)!.at < 3 && w.taps.at(-1)!.at > w.story.origin!.at],
  [/^後面跟著踩$/, (w) => behind(w, 1)],
  [/^再後面也踩$/, (w) => behind(w, 2)],
  [/^(再後面沒事|煞車燈熄了)$/, (w) => !w.core.cars.some((c) => c.lit)],
  [/^它早就開走了$/, (w) => {
    const it = w.core.cars[w.taps[0].car];
    return new Set(w.taps.map((t) => t.car)).size === 1 && !it.lit && it.v > SLOW && it.odo - w.taps[0].odo > 25;
  }],
  [/^(塞車還在|輪流進去停)$/, (w) => w.core.snapshot().slow > 0],
  [/^煞車燈還在傳$/, (w) => [...w.braked].some(([car, all]) => {
    const at = all.at(-1)!;
    return w.core.time - at < 3.1 && !w.taps.some((t) => t.car === car && at - t.at < 2.1 && at >= t.at);
  })],
  [/^車不夠多$/, (w) => w.core.cars.length <= 17 && w.taps.length === 1],
  [/^越傳越輕$/, (w) => w.core.cars.length > 17 || w.taps.length > 1],
  [/^(還是平的|沒再塞回來)$/, (w) => w.lever === null && w.recalled >= 0 && w.spread < 1.6],
  [/^慢慢散掉中$/, (w) => w.core.cars.length <= 15 || w.trend() < 1.02],
  [/^自己散了$/, (w) => w.lever === null && w.spread < 1.6],
  [/^(\d+)台不夠擠$/, (w, m) => w.core.cars.length === Number(m[1]) && Number(m[1]) <= 17],
  [/^這次沒塞起來$/, (w) => w.core.snapshot().slow === 0],
  // 繞回自己身上：後面每一台都亮過，最後才輪到它，而且從頭到尾只點過這一台
  [/^(塞車倒退過來|煞車燈傳回來|它自己也中)$/, (w) => {
    const [{ car, at }] = w.taps;
    const others = w.core.cars.map((_, i) => i).filter((i) => i !== car);
    const first = (i: number) => (w.braked.get(i) ?? []).find((t) => t > at) ?? Infinity;
    const again = (w.braked.get(car) ?? []).filter((t) => t > at + 2.1).at(-1) ?? -1;
    return w.taps.every((t) => t.car === car) && others.every((i) => first(i) < again);
  }],
  [/^(每傳一輪|就再重一點)$/, (w) => w.trend() > 0.98],
  [/^過了(\d+)(秒|分鐘)$/, (w, m) => {
    const t = w.core.time - w.story.origin!.at;
    return m[2] === '秒' ? t < 60 && Math.abs(t - Number(m[1])) <= 10 : Math.floor(t / 60) === Number(m[1]);
  }],
  [/^[回共]堵?(\d+)公尺$/, (w, m) => {
    const sum = w.core.jams().reduce((n, j) => n + j.length, 0);
    return sum > 0 && Math.abs(sum - Number(m[1])) <= 2.6;
  }],
  [/^塞成(\d)段$/, (w, m) => w.core.jams().length === Number(m[1])],
  [/^(\d+)台都停過$/, (w, m) => w.stoppedCars.size === Number(m[1]) && w.core.cars.length === Number(m[1])],

  [/^自駕車收工$/, (w) => w.lever === null && w.recalled >= 0],
  [/^看能撐多久$/, (w) => w.lever === null && (w.spread < 3 || w.core.snapshot().min > w.core.snapshot().mean * 0.6 || !w.core.cars.some((c) => c.lit))],
  [/^波還沒散$/, (w) => w.lever === null && w.spread > 1.4],
  // 沒有踩、沒有擋、收工的時候是平的
  [/^(這次你沒踩|它自己長回來)$/, (w) => w.story.origin!.cause === 'again' && !w.taps.length && w.calmed >= 0 && w.calmed < w.story.origin!.at],
  [/^本來散了$/, (w) => w.lever === null && w.taps.length > 0 && w.calmed >= 0 && w.calmed < w.story.origin!.at],
  [/^(這次你沒踩|它自己長回來|波自己長回來)$/, (w) => !w.taps.some((t) => t.at > w.recalled) && w.blocked > w.story.origin!.at && w.recalled >= 0],
  [/^(收工沒多久|就塞回來了)$/, (w) => w.blocked > w.story.origin!.at && w.recalled >= 0 && w.story.origin!.at - w.recalled < 1],
  [/^(你剛剛擋路|才塞成這樣)$/, (w) => w.blocked <= w.story.origin!.at + 1],
  [/^又塞回來了$/, (w) => w.story.origin!.cause === 'again' && w.core.snapshot().slow > 0],
  [/^(太貪心|又塞回來了|你開太快|才塞回來的)$/, (w) => w.blocked > w.story.origin!.at && w.story.origin!.cause === 'greedy' && !w.taps.some((t) => t.at < w.story.origin!.at)],
  [/^你又踩一腳$/, (w) => w.taps.length > 0],
  [/^又塞起來了$/, (w) => w.core.snapshot().slow >= 3],

  [/^自駕車上路$/, (w) => w.lever !== null],
  [/^開太快了$/, (w) => w.lever! > cruise(w.core.cars.length) * KMH * 0.66],
  [/^(一樣撞進車陣|這波沒躲掉)$/, (w) => w.avStuckAt > w.steered && w.core.time - w.avStuckAt < 41],
  [/^再撐一下$/, (w) => w.lever! < cruise(w.core.cars.length) * KMH * 0.68],
  [/^(前面停了它沒停|波到這就沒了)$/, (w) => w.aheadStop > w.avStuckAt],
  [/^前面空出來了$/, (w) => w.core.gap(w.core.steady!.car) > 24],
  [/^(開這麼快|前面就是車陣)$/, (w) => w.core.snapshot().slow > 0 && w.lever! > cruise(w.core.cars.length) * KMH * 0.66],

  [/^(熨平了|平是平了)$/, (w) => w.lever! >= 5 && w.spread < 5],
  [/^後面在跟上$/, (w) => w.lever! > w.core.snapshot().mean * KMH],
  [/^(還有點晃|又有點晃)$/, (w) => w.spread >= 1],
  [/^快要平了$/, (w) => w.spread < 1.6],
  [/^慢到想下車$/, (w) => w.core.snapshot().mean * KMH < 6.8],
  [/^均速([\d.]+)$/, (w, m) => Math.abs(w.core.snapshot().mean * KMH - Number(m[1])) < 0.051],
  [/^快到頂了$/, (w) => w.core.snapshot().mean > cruise(w.core.cars.length) - 1.4 / KMH],
  [/^塞著時才([\d.]+)$/, (w, m) => Number(m[1]) > 3 && Number(m[1]) < cruise(w.core.cars.length) * KMH],

  [/^(你停在路中間|後面只好停)$/, (w) => w.lever === 0],
  [/^全部陪你停$/, (w) => w.lever === 0 && w.core.snapshot().max * KMH < 1],
  [/^(你開這麼慢|後面只好排隊)$/, (w) => w.lever! < 5],
  [/^全部陪你爬$/, (w) => w.lever! < 5 && w.spread < 1.5],
  [/^用走的比較快$/, (w) => w.lever! < 4],
  [/^跟走路差不多$/, (w) => w.lever! >= 4 && w.lever! < 5],
];

function behind(w: Witness, k: number): boolean {
  const n = w.core.cars.length;
  return w.taps.some(({ car, at }) => (w.braked.get((car - k + n) % n) ?? []).some((t) => t >= at - 1));
}

function lies(w: Witness): string | null {
  for (const text of w.says()) {
    if ([...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) < 256 ? 0.56 : 1), 0) > 7) return `「${text}」太長`;
    // 同一句話可能有好幾種由來，有一條成立就好
    const found = TRUTH.filter(([re]) => re.test(text));
    if (!found.length) return `「${text}」沒有對照`;
    const ok = found.some(([re, holds]) => {
      try {
        return holds(w, text.match(re)!);
      } catch {
        // 帳上根本沒有這件事
        return false;
      }
    });
    if (!ok) return `「${text}」不是事實`;
  }
  // 圓心的時間從現在這一場起算
  const { cap, num } = w.story.hole();
  if (/腳之後/.test(cap)) {
    const [m, s] = num.split(':').map(Number);
    if (!w.taps.length || Math.abs(w.core.time - w.taps[0].at - m * 60 - s) > 1.1) return `圓心「${cap} ${num}」算錯`;
    if ((w.taps.length === 1) !== (cap === '那一腳之後')) return `圓心「${cap}」腳數不對`;
  }
  if (cap === '自駕車收工' && w.recalled < 0) return `圓心「${cap}」可是沒有收工過`;
  if (cap === '又塞回來之後' && !(w.calmed >= 0 && w.calmed < w.story.origin!.at)) return `圓心「${cap}」可是沒有平過`;
  // 「就是它」只掛在唯一被點過的那台
  const { culprit } = w.story;
  if (culprit >= 0 && (w.lever !== null || w.taps.some((t) => t.car !== culprit) || !w.taps.length)) return '「就是它」指錯';
  return null;
}

describe('看板不說謊', () => {
  it('亂按好幾個小時，每一句都核對過', () => {
    const heard = new Set<string>();
    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = createRng(seed);
      const w = new Witness(seed % 3 ? 22 : rng.int(12, 26));
      w.run(3);
      const log: string[] = [];
      for (let k = 0; k < 14; k++) {
        const { phase } = w.story;
        const can = [
          () => { const i = rng.int(0, w.core.cars.length - 1); log.push(`點${i}`); w.tap(i); },
          ...(w.taps.length ? [() => { log.push(`再點${w.taps[0].car}`); w.tap(w.taps[0].car); }] : []),
          ...(phase === 'jammed' ? Array(4).fill(() => { const u = rng.pick([5, 6, 7, 8, 9, 11, 14, 16]); log.push(`派車${u}`); w.dispatch(14); w.steer(u); }) : []),
          ...(w.lever !== null ? Array(3).fill(() => { const u = rng.pick([0, 1, 3, 4.5, 6, 8, 8, 9, 10, 12, 13, 16, 20]); log.push(`油門${u}`); w.steer(u); }) : []),
          ...(w.lever !== null ? [() => { log.push('收工'); w.recall(); }] : []),
          ...(rng.chance(0.08) ? [() => { const n = rng.int(12, 26); log.push(`重來${n}`); w.restart(n); }] : []),
        ];
        rng.pick(can)();
        log[log.length - 1] += `@${w.core.time.toFixed(0)}`;
        w.run(rng.pick([3, 12, 40, 90, 160, 240]), rng.pick([1, 6, 20]), () => {
          w.says().forEach((t) => heard.add(t.replace(/[\d.]+/g, '#')));
          const lie = lies(w);
          if (lie) expect.fail(`${lie}（第 ${seed} 局，${w.core.cars.length} 台，${log.join('、')}，${w.core.time.toFixed(1)} 秒，${w.story.phase}）`);
        });
      }
    }
    // 亂按的範圍夠大，才算核對過
    expect(heard.size).toBeGreaterThan(60);
  });
});

/** 踩一腳等它塞滿，派車熨平 */
function ironed(): Witness {
  const w = new Witness();
  w.run(5);
  w.tap(5);
  w.run(200);
  w.dispatch(14);
  w.steer(8);
  w.run(200);
  expect(w.story.phase).toBe('flat');
  return w;
}

describe('那一腳的帳', () => {
  it('塞車從前面倒退回來碰到它：22、24、26 台都還沒開滿一圈，波先傳過其他每一台', () => {
    for (const n of [22, 24, 26]) {
      const w = new Witness(n);
      w.run(5);
      w.tap(5);
      let odo = 0;
      w.run(60, 6, () => {
        if (!odo && w.says()[1] === '它自己也中') odo = w.core.cars[5].odo - w.taps[0].odo;
      });
      expect(odo).toBeGreaterThan(60);
      expect(odo).toBeLessThan(110);
      expect(w.braked.size).toBe(n);
    }
  });

  it('再點別台，就不會說「它自己也中」，也不掛「就是它」', () => {
    const w = new Witness();
    w.run(5);
    w.tap(5);
    w.run(1);
    w.tap(9);
    w.run(200, 6, () => {
      expect(w.says().join()).not.toMatch(/它自己也中|它早就/);
      expect(w.story.culprit).toBe(-1);
    });
  });

  it('貪心塞回來再收工：從塞回來起算，不提那一腳，也不掛「就是它」', () => {
    const w = ironed();
    expect(w.core.culprits.size).toBe(0);
    w.steer(16);
    w.run(200, 6, () => {
      if (w.story.phase === 'driving') expect(w.says()).toEqual(['太貪心', '又塞回來了']);
    });
    expect(w.story.phase).toBe('driving');
    const at = w.story.origin!.at;
    w.recall();
    w.run(90, 6, () => {
      expect(w.story.hole().cap).toBe('塞回來之後');
      expect(w.story.culprit).toBe(-1);
    });
    const [m, s] = w.story.hole().num.split(':').map(Number);
    expect(m * 60 + s).toBe(Math.floor(w.core.time - at));
  });

  it('平的時候收工，一分鐘內長回來，說的是「你沒踩」', () => {
    const w = ironed();
    w.recall();
    expect(w.says()).toEqual(['自駕車收工', '看能撐多久']);
    let grown = 0;
    w.run(80, 6, () => {
      if (!grown && w.story.phase === 'jammed') grown = w.says()[0] === '這次你沒踩' ? w.core.time - w.recalled : -1;
    });
    expect(grown).toBeGreaterThan(20);
    expect(grown).toBeLessThan(60);
  });
});

describe('撞進車陣的時候', () => {
  /** 和頁面下方的試片一樣：塞滿了才派車 */
  const ram = (speed: number) => {
    const w = new Witness();
    w.tap(5);
    w.run(110);
    w.dispatch(speed);
    const heard = new Set<string>();
    w.run(330, 6, () => heard.add(w.says().join('，')));
    return { heard: [...heard].join('／'), phase: w.story.phase };
  };

  it('9 最後會平，只說這波沒躲掉；10 開再久都不會平，才說開太快', () => {
    const nine = ram(9);
    expect(nine.phase).toBe('flat');
    expect(nine.heard).toContain('這波沒躲掉，再撐一下');
    expect(nine.heard).not.toMatch(/開太快|開這麼快/);
    const ten = ram(10);
    expect(ten.phase).toBe('driving');
    expect(ten.heard).toContain('開太快了，一樣撞進車陣');
    expect(ten.heard).not.toContain('再撐一下');
  });
});

describe('散了又塞回來', () => {
  it('21 台連點等分的四台：沒派過自駕車，圓心和看板都不提它', () => {
    const w = new Witness(21);
    w.run(3);
    for (const car of [0, 5, 10, 15]) {
      w.tap(car);
      w.run(0.6);
    }
    const seen: string[] = [];
    w.run(260, 6, () => {
      expect(lies(w)).toBeNull();
      expect(w.story.hole().cap + w.says().join()).not.toMatch(/收工/);
      if (seen.at(-1) !== w.story.phase) seen.push(w.story.phase);
    });
    expect(seen).toEqual(['spreading', 'faded', 'jammed']);
    expect(w.story.hole().cap).toBe('又塞回來之後');
    // 這時候再踩一腳，也不能說成是自駕車收工害的
    w.tap(3);
    w.run(60, 6, () => {
      expect(lies(w)).toBeNull();
      expect(w.says().join()).not.toMatch(/收工/);
    });
  });
});

describe('油門拉到底', () => {
  it('0 到 4.5 都不說平了，也不掛「塞車」；加回 8 才算平', () => {
    for (const u of [0, 1, 3, 4, 4.5]) {
      const w = ironed();
      w.steer(u);
      w.run(150, 6, () => {
        expect(w.says().join()).not.toMatch(/平|均速|貪心/);
        expect(w.story.jam(null)).toBeNull();
      });
      expect(w.says()[0]).toBe(u ? '全部陪你爬' : '全部陪你停');
      w.steer(8);
      w.run(240);
      expect(w.story.phase).toBe('flat');
      expect(w.story.origin).toBeNull();
    }
  });
});

describe('點兩台', () => {
  it('對面各一台會變成兩段塞車，牌子指著其中一段、不會停在中間沒車塞的地方', () => {
    const w = new Witness();
    w.run(5);
    w.tap(5);
    w.tap(16);
    w.run(200);
    expect(w.core.jams().length).toBe(2);
    const jam = w.story.jam(null)!;
    expect(w.core.jams().map((j) => j.center)).toContain(jam.center);
    // 跟著同一段走，不跳到另一段
    let near = jam.center;
    w.run(60, 6, () => {
      const next = w.story.jam(near)!.center;
      expect(Math.abs(((next - near + 345) % 230) - 115)).toBeLessThan(15);
      near = next;
    });
  });
});
