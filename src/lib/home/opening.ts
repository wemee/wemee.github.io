/**
 * 開場那局打磚塊的導演。球怎麼飛、磚怎麼垮沿用打磚塊的 BreakoutCore，這裡只管這一頁自己的事：
 *   電腦先打（磚會長回來，名字一直在）→ 你一動就換手（名字立刻補滿）→ 三十秒內一定打得完
 *   → 牆倒 → 塵埃落定、門牌升上來（settle）→ 門可以點（unlock）。
 * 沒有畫面、沒有 DOM，opening.test.ts 用幾種技術的假人量「多久打完」。
 */
import { createAutopilot } from '@/lib/games/breakout/ai';
import { BreakoutCore, type Field, type GameEvent } from '@/lib/games/breakout/core';
import type { Wall } from '@/lib/games/breakout/wall';

/** auto 電腦在打、you 你在打、down 牆倒了 */
export type Mode = 'auto' | 'you' | 'down';

export type OpeningEvent =
  | GameEvent
  /** 換手 */
  | { type: 'turn'; mode: Mode }
  /** 磚長回來了 */
  | { type: 'grow'; bricks: number[] }
  /** 整面牆開始撐不住 */
  | { type: 'giveup' }
  /** 塵埃落定，門牌可以升上來了 */
  | { type: 'settle' }
  /** 門可以點了 */
  | { type: 'unlock' };

export interface OpeningInput {
  /** 板子中心想去的地方 */
  x?: number;
}

/** 這麼久沒動就還給電腦 */
export const IDLE = 9;
/** 剩這個比例就開始自己鬆動；打不到這裡的人，到了 LATE 秒牆也撐不住 */
export const LOOSE_AT = 0.16;
export const LATE = 21;
/** 從鬆動到掉光，幾秒 */
const GIVE_UP_SECONDS = 4.2;
/** 整局至少大約這麼多秒 */
const AT_LEAST = 10;
/** 打了幾秒之後，球彈到牆邊也算蓄力 */
const WARM = 8;
/** 打到剩這麼多時，送四顆小球來幫忙 */
const HELP = [0.85, 0.6, 0.35];
/** 牆倒：先裂開 CRACK_SECONDS，掉完、塵埃落定大約是 SETTLE */
export const CRACK_SECONDS = 0.55;
export const SETTLE = CRACK_SECONDS + 0.75;
/** 門牌升上來之後，至少看它們這麼久才點得進去 */
export const LOOK_FIRST = 1;
/** 用點的在玩的人，牆倒了手還停不下來。兩下隔不到這麼久，就當作還在打球，不是要進門 */
export const STILL_PLAYING = 1.2;
/** 「進度」：PACE 秒打光，剛開始先讓 PACE_HEAD 秒 */
const PACE = 13;
const PACE_HEAD = 1;
/** 電腦打的時候：破了多久會長回來。至少要留這麼多磚，名字才讀得出來 */
const HEAL_AFTER = 6.5;
const AUTO_FLOOR = 0.62;

export class Opening {
  core: BreakoutCore;
  mode: Mode = 'auto';
  events: OpeningEvent[] = [];
  /** 你打了幾秒 */
  seconds = 0;
  idle = 0;
  givingUp = false;
  /** 牆倒了幾秒、門牌升上來了沒、門能不能點 */
  ending = { at: 0, settled: false, unlocked: false };
  /** 最後一塊磚在哪裡，裂縫從那裡開始 */
  lastHit = { x: 0, y: 0 };

  private pilot = createAutopilot();
  private wait = 0.9;
  private helped = 0;
  private dropIn = 0;
  private dropEvery = 0.1;
  private gone = new Map<number, number>();
  private clock = 0;
  /** 離上一次為了打球而點，過了多久 */
  private sincePoke = Infinity;

  /** calm：減少動態的人不演裂開和倒下，直接看到後面 */
  constructor(readonly wall: Wall, field: Field, private readonly seed = 1, private readonly calm = false) {
    this.core = this.build(field);
  }

  private build(field: Field): BreakoutCore {
    const core = new BreakoutCore(field, this.wall, { seed: this.seed, lives: Infinity });
    // 打磚塊那一頁有紅釘子和白磚道具；名字上不放，一整面都是墨色的才像招牌
    core.kind.fill('ink');
    return core;
  }

  get total(): number {
    return this.wall.bricks.length;
  }

  resize(field: Field) {
    this.core.resize(field);
  }

  /** 有人動了 */
  take() {
    this.idle = 0;
    if (this.mode !== 'auto') return;
    this.mode = 'you';
    this.seconds = 0;
    this.helped = 0;
    this.givingUp = false;
    this.heal([...this.gone.keys()]);
    this.events.push({ type: 'turn', mode: 'you' });
  }

  private giveBack() {
    this.mode = 'auto';
    this.givingUp = false;
    this.core.balls.splice(1);
    this.events.push({ type: 'turn', mode: 'auto' });
  }

  step(dt: number, input: OpeningInput = {}) {
    this.events = [];
    this.clock += dt;
    this.sincePoke += dt;
    const { core } = this;
    if (this.mode === 'down') {
      core.step(dt, {});
      this.settle(dt);
      return;
    }
    if (this.mode === 'you') {
      this.idle += dt;
      this.seconds += dt;
      if (this.idle > IDLE && !this.givingUp) this.giveBack();
    }

    // 球掉了不扣分也不用按，馬上再來一顆
    if (core.held) this.wait -= dt;
    const launch = core.held && this.wait <= 0;
    if (launch) this.wait = 0.3;
    core.step(dt, { x: this.mode === 'auto' ? this.pilot.think(core) : input.x, launch });
    this.events.push(...core.events);
    for (const e of core.events) {
      if (e.type === 'brick' || e.type === 'loosen') {
        this.gone.set(e.i, this.clock);
        this.lastHit = { x: core.brickX(e.i), y: core.brickY(e.i) };
      } else if (e.type === 'collapse') this.sweep();
    }
    if (this.mode === 'you') this.muscle();

    if (this.mode === 'auto') this.selfHeal();
    else this.hurry(dt);

    if (core.state === 'clear') {
      this.mode = 'down';
      this.ending = { at: 0, settled: false, unlocked: false };
      this.events.push({ type: 'turn', mode: 'down' });
    }
  }

  /** 手按下、放開都叫一次。牆倒了之後，只有節奏沒斷過的才算還在打球 */
  poke() {
    if (this.mode !== 'down' || this.sincePoke < STILL_PLAYING) this.sincePoke = 0;
  }

  private settle(dt: number) {
    const { ending } = this;
    ending.at += dt;
    const ready = this.calm ? 0 : SETTLE;
    if (!ending.settled && ending.at >= ready) {
      ending.settled = true;
      this.events.push({ type: 'settle' });
    }
    if (ending.settled && !ending.unlocked && ending.at >= ready + LOOK_FIRST && this.sincePoke >= STILL_PLAYING) {
      ending.unlocked = true;
      this.events.push({ type: 'unlock' });
    }
  }

  /**
   * 牆有三百多塊，照打磚塊那頁的力道要打一分鐘。所以你接到的每一球都算正中，第一下特別重；
   * 打了一陣子之後，彈到牆邊也會重新蓄滿。手氣太好、五六秒就快打光的時候不幫，不然還沒玩到就沒了。
   */
  private muscle() {
    if (this.lucky) return;
    for (const e of this.core.events) {
      if (e.type !== 'paddle' && !(e.type === 'bounce' && this.seconds > WARM)) continue;
      for (const b of this.core.balls) if (Math.abs(b.x - e.x) < 1 && !(b.pearl && e.type === 'bounce')) b.heavy = true;
    }
  }

  /** 打得比進度快很多 */
  private get lucky(): boolean {
    return 1 - this.core.left / this.total > (this.seconds + PACE_HEAD) / PACE;
  }

  /** 垮掉的磚沒有各自的事件，掃一遍記下來 */
  private sweep() {
    this.core.alive.forEach((alive, i) => {
      if (!alive && !this.gone.has(i)) this.gone.set(i, this.clock);
    });
  }

  /** 你在打：越後面幫越多，最後整面牆自己撐不住 */
  private hurry(dt: number) {
    const { core } = this;
    const share = core.left / this.total;
    if (!this.lucky && this.helped < HELP.length && share < HELP[this.helped] && !core.held) {
      this.helped++;
      core.give('pearl');
    }
    if (!this.givingUp && core.left && (share < LOOSE_AT || this.seconds > LATE)) {
      this.givingUp = true;
      // 手氣好、太早打到這裡的，掉慢一點
      this.dropEvery = Math.max(GIVE_UP_SECONDS, AT_LEAST - this.seconds) / core.left;
      this.dropIn = 0.35;
      this.events.push({ type: 'giveup' });
    }
    if (!this.givingUp) return;
    // 由下往上、從邊緣開始掉，像真的牆
    for (this.dropIn -= dt; this.dropIn <= 0 && core.left; this.dropIn += this.dropEvery) {
      const next = this.loosest();
      core.kill(next);
      this.gone.set(next, this.clock);
      this.lastHit = { x: core.brickX(next), y: core.brickY(next) };
      this.events.push({ type: 'loosen', i: next });
    }
  }

  private loosest(): number {
    const { alive } = this.core;
    let best = -1;
    let score = -Infinity;
    this.wall.bricks.forEach((b, i) => {
      if (!alive[i]) return;
      const held = this.wall.links[i].reduce((n, k) => n + alive[k], 0);
      const s = b.y * 0.25 - held * 2 + ((i * 7919) % 17) * 0.3;
      if (s > score) [best, score] = [i, s];
    });
    return best;
  }

  private selfHeal() {
    const { core } = this;
    // 名字快讀不出來時提早長
    const age = core.left < this.total * AUTO_FLOOR ? 1.2 : HEAL_AFTER;
    const due: number[] = [];
    for (const [i, at] of this.gone) if (this.clock - at > age) due.push(i);
    if (due.length) this.heal(due.slice(0, 6));
  }

  private heal(bricks: number[]) {
    const { core } = this;
    const { cell } = core.field;
    const back = bricks.filter((i) => {
      const x = core.brickX(i) + (this.wall.bricks[i].w * cell) / 2;
      const y = core.brickY(i) + cell / 2;
      // 長在球身上會把球卡住
      return core.balls.every((b) => Math.hypot(b.x - x, b.y - y) > cell * 3.4);
    });
    for (const i of back) {
      this.gone.delete(i);
      core.alive[i] = 1;
      core.hp[i] = 1;
      core.left++;
    }
    if (back.length) this.events.push({ type: 'grow', bricks: back });
  }

  /** 鐵門拉下來，重新砌一面 */
  rebuild(mode: 'auto' | 'you' = 'auto') {
    const { paddle } = this.core;
    this.core = this.build(this.core.field);
    this.core.paddle.x = this.core.paddle.before = paddle.x;
    this.gone.clear();
    this.mode = mode;
    this.idle = this.seconds = this.helped = 0;
    this.givingUp = false;
    this.ending = { at: 0, settled: false, unlocked: false };
    this.wait = 1;
    this.pilot = createAutopilot();
  }

  /** 驗收用：直接跳到最後幾塊 */
  almost(left = 12) {
    this.take();
    this.core.alive.forEach((alive, i) => {
      if (alive && this.core.left > left) this.core.kill(i);
    });
    this.sweep();
  }
}

/** 名字框在畫面上的位置（由 CSS 排好）決定整個場地 */
export function fieldFrom(w: number, h: number, box: { x: number; y: number; cell: number; rows: number }): Field {
  const tall = w < h;
  const paddleY = h - (tall ? 58 : 46);
  return {
    w, h, top: 0,
    ox: box.x, oy: box.y, cell: box.cell,
    lowest: box.y + box.rows * box.cell,
    paddleY,
    paddleW: tall ? Math.max(92, w * 0.27) : Math.max(130, Math.min(210, w * 0.13)),
    ballR: Math.max(tall ? 8 : 9, Math.min(13, box.cell * 0.8)),
    // 手機打橫時場地只有三百多高，照平常的速度來不及接
    speed: Math.max(Math.min(430, h * 1.2), h * (tall ? 0.95 : 1.02)),
  };
}
