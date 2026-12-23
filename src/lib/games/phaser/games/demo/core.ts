/**
 * 「現打果汁」的規則。純邏輯，一秒 60 步；手感開關完全碰不到這裡，所以開關全開和全關是同一場遊戲。
 *
 * 箱子從上面掉到拳頭前面，照著恰恰的拍子抵達（慢、慢、恰恰恰）。八小節一杯，休息一小節換杯子。
 */
import { createRng, type Rng } from '@/lib/kit/rng';

export const RULES = {
  /** 箱子出現後幾步抵達拳頭前面 */
  fall: 64,
  /** 差幾步以內算「剛好」、算「有到」 */
  perfect: 3,
  good: 7,
  /** 揮空時差幾步以內，看得出是衝著哪一箱去的 */
  meant: 40,
  /** 打中後飛幾步進杯子 */
  flight: 26,
  /** 沒打到的箱子過了拳頭幾步落地 */
  drop: 12,
  /** 手收回來要幾步。揮空特別久，不然一直亂按就會贏 */
  recoverHit: 5,
  recoverWhiff: 20,
  bars: 8,
  firstGift: 3,
  giftEvery: 9,
  /** 有顏色的箱子漏掉了，再打中幾個就會回來 */
  giftRetry: 4,
  juice: { good: 0.8, perfect: 1.1, gift: 2 },
} as const;

/** 一小節八格（八分音符）：x 小箱、X 大箱的第一拳、- 大箱彈起來後的第二拳 */
const BARS = {
  walk: 'x.x.x.x.',
  cha: 'x.x.xxx.',
  double: 'xxx.xxx.',
  early: 'x.xxx.x.',
  big: 'X.-.xxx.',
  bigs: 'X.-.X.-.',
  three: 'x..x..x.',
  run: 'x.x.xxxx',
} as const;
type BarName = keyof typeof BARS;

/** 前四杯是寫好的譜，之後照種子排 */
const CUPS: BarName[][] = [
  ['walk', 'cha', 'walk', 'cha', 'big', 'cha', 'big', 'cha'],
  ['cha', 'cha', 'big', 'cha', 'double', 'cha', 'big', 'double'],
  ['cha', 'double', 'three', 'cha', 'bigs', 'double', 'three', 'cha'],
  ['double', 'cha', 'early', 'double', 'big', 'double', 'bigs', 'cha'],
];
const LATE: BarName[] = ['double', 'early', 'big', 'three', 'run', 'cha', 'bigs'];
/** 每一杯的速度：一拍幾步。32 步約 112 BPM，26 步約 138 BPM */
const BEATS = [32, 30, 30, 28, 28, 26];

export interface Bar {
  start: number;
  /** 一拍幾步 */
  beat: number;
  cup: number;
  /** 0～7，8 是換杯子的休息小節 */
  index: number;
  pattern: string;
}

export type Grade = 'perfect' | 'good';

export interface Box {
  id: number;
  big: boolean;
  /** 還要挨幾拳 */
  need: number;
  gift: boolean;
  /** 這一趟從哪一步開始掉、哪一步抵達拳頭前面 */
  from: number;
  arrive: number;
  state: 'falling' | 'flying' | 'missed';
  /** 打中或漏掉的那一步 */
  at: number;
  grade: Grade;
  /** 這箱累積的果汁，落進杯子才算數 */
  juice: number;
}

export type GameEvent =
  /** off：揮空了，而且看得出是太早還是太晚 */
  | { type: 'swing'; at: number; off?: 'early' | 'late' }
  | { type: 'hit'; at: number; box: Box; grade: Grade; combo: number; done: boolean }
  | { type: 'miss'; at: number; box: Box; combo: number }
  | { type: 'floor'; at: number; box: Box }
  | { type: 'land'; at: number; box: Box; fill: number }
  | { type: 'cup'; at: number; cup: number; fill: number };

interface Planned {
  arrive: number;
  big: boolean;
  /** 大箱第二拳的時間 */
  again: number;
}

export class JuiceCore {
  tick = 0;
  boxes: Box[] = [];
  /** 已經排好的小節 */
  bars: Bar[] = [];
  combo = 0;
  best = 0;
  hits = 0;
  perfects = 0;
  misses = 0;
  cup = 0;
  /** 這一杯目前幾分滿，1 是滿杯，可以超過 */
  fill = 0;
  cups: number[] = [];
  swingAt = -999;
  swingHit = false;

  private rng: Rng;
  private readyAt = 0;
  private nextId = 1;
  private planned: Planned[] = [];
  private capacity: number[] = [];
  private sinceGift = RULES.giftEvery - RULES.firstGift;

  constructor(
    seed: number | string = 1,
    private options: { gifts?: boolean } = {},
  ) {
    this.rng = createRng(seed);
    this.plan();
  }

  /** 走一步。press 是這一步有沒有按 */
  step(press = false): GameEvent[] {
    const events: GameEvent[] = [];
    const { tick } = this;
    this.plan();
    this.appear();
    if (press && tick >= this.readyAt) this.swing(events);
    this.settle(events);
    this.tick++;
    return events;
  }

  private swing(events: GameEvent[]) {
    const { tick } = this;
    // 兩箱的判定重疊時先算快要漏掉的那一箱
    const box = this.boxes
      .filter((b) => b.state === 'falling' && Math.abs(tick - b.arrive) <= RULES.good)
      .sort((a, b) => a.arrive - b.arrive)[0];
    this.swingAt = tick;
    this.swingHit = !!box;
    this.readyAt = tick + (box ? RULES.recoverHit : RULES.recoverWhiff);
    if (!box) {
      // 看離剛漏掉的那一箱近，還是離下一箱近
      const near = (state: Box['state']) => Math.min(...this.boxes.filter((b) => b.state === state).map((b) => Math.abs(tick - b.arrive)));
      const past = near('missed'), next = near('falling');
      events.push({ type: 'swing', at: tick, off: Math.min(past, next) > RULES.meant ? undefined : past < next ? 'late' : 'early' });
      return;
    }
    events.push({ type: 'swing', at: tick });

    const grade: Grade = Math.abs(tick - box.arrive) <= RULES.perfect ? 'perfect' : 'good';
    this.combo++;
    this.best = Math.max(this.best, this.combo);
    this.hits++;
    if (grade === 'perfect') this.perfects++;
    box.at = tick;
    box.grade = grade;
    box.juice += RULES.juice[grade];
    box.need--;
    if (box.gift) {
      box.juice += RULES.juice.gift;
      this.sinceGift = 0;
    } else {
      this.sinceGift++;
    }
    if (box.need > 0) {
      box.from = tick;
      box.arrive = this.again.get(box.id)!;
    } else {
      box.state = 'flying';
    }
    events.push({ type: 'hit', at: tick, box, grade, combo: this.combo, done: box.need === 0 });
  }

  private again = new Map<number, number>();

  private settle(events: GameEvent[]) {
    const { tick } = this;
    for (const box of this.boxes) {
      if (box.state === 'falling' && tick - box.arrive >= RULES.good) {
        box.state = 'missed';
        box.at = tick;
        events.push({ type: 'miss', at: tick, box, combo: this.combo });
        this.combo = 0;
        this.misses += box.need;
        if (box.gift) this.sinceGift = RULES.giftEvery - RULES.giftRetry;
      } else if (box.state === 'flying' && tick === box.at + RULES.flight) {
        this.fill += box.juice / this.capacity[this.cup];
        events.push({ type: 'land', at: tick, box, fill: this.fill });
      } else if (box.state === 'missed' && tick === box.arrive + RULES.drop) {
        events.push({ type: 'floor', at: tick, box });
      }
    }
    // 落地後多留一下，讓畫面演完
    this.boxes = this.boxes.filter((b) => b.state === 'falling' || tick < b.at + 50);

    const rest = this.bars.find((b) => b.cup === this.cup && b.index === RULES.bars);
    if (rest && tick === rest.start + rest.beat) {
      this.cups.push(this.fill);
      events.push({ type: 'cup', at: tick, cup: this.cup, fill: this.fill });
      this.cup++;
      this.fill = 0;
    }
  }

  /** 把時間到了的箱子放進場 */
  private appear() {
    while (this.planned.length && this.planned[0].arrive - RULES.fall <= this.tick) {
      const { arrive, big, again } = this.planned.shift()!;
      const gift =
        !big &&
        this.options.gifts !== false &&
        this.sinceGift >= RULES.giftEvery &&
        !this.boxes.some((b) => b.gift && b.state === 'falling');
      const id = this.nextId++;
      if (big) this.again.set(id, again);
      this.boxes.push({
        id, big, gift, arrive, need: big ? 2 : 1, from: arrive - RULES.fall, state: 'falling', at: 0, grade: 'good', juice: 0,
      });
    }
  }

  /** 永遠先排好四拍以上，想照著譜做事的人才來得及 */
  private plan() {
    const last = this.bars.at(-1);
    let start = last ? last.start + last.beat * 4 : RULES.fall;
    if (start - this.tick > RULES.fall * 2 + 64) return;
    let index = last ? last.index + 1 : 0;
    let cup = last?.cup ?? 0;
    if (index > RULES.bars) {
      index = 0;
      cup++;
    }
    const beat = BEATS[Math.min(cup, BEATS.length - 1)];
    if (index === 0) {
      this.sheet = CUPS[cup] ?? Array.from({ length: RULES.bars }, (_, i) => (i % 4 === 3 ? 'cha' : this.rng.pick(LATE)));
      this.capacity[cup] = this.sheet.reduce((n, name) => n + BARS[name].replace(/\./g, '').length, 0);
    }
    const pattern = index < RULES.bars ? BARS[this.sheet[index]] : '........';
    const bar: Bar = { start, beat, cup, index, pattern };
    this.bars.push(bar);
    if (this.bars.length > 24) this.bars.shift();
    [...pattern].forEach((mark, i) => {
      if (mark !== 'x' && mark !== 'X') return;
      const at = (n: number) => start + (n * beat) / 2;
      this.planned.push({ arrive: at(i), big: mark === 'X', again: at(i + 2) });
    });
    this.plan();
  }

  private sheet: BarName[] = [];
}

/** 示範用的電腦：看下一箱什麼時候到，差不多準時揮 */
export function createBot(core: JuiceCore, { spread = 2, seed = 7 } = {}) {
  const rng = createRng(seed);
  const aim = new Map<string, number>();
  return (): boolean => {
    for (const box of core.boxes) {
      if (box.state !== 'falling') continue;
      const key = `${box.id}:${box.need}`;
      if (!aim.has(key)) aim.set(key, box.arrive + Math.round(rng.gauss(0, spread)));
      if (core.tick === aim.get(key)) return true;
    }
    return false;
  };
}

/** 0.83 → 「八分滿」 */
export function fullness(fill: number): string {
  if (fill >= 1.06) return '滿出來';
  if (fill >= 0.995) return '滿杯';
  const tenth = Math.floor(fill * 10 + 0.05);
  return tenth < 1 ? '杯底' : `${'一二三四五六七八九'[Math.min(tenth, 9) - 1]}分滿`;
}
