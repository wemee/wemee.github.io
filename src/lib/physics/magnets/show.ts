/**
 * 整齣戲的順序：押一顆 → 放手 → 歪一根頭髮再放 → 每個地方都放一次 → 拿著圖到處驗。
 * 沒有 DOM。沒人碰的時候自己一路演下去，一碰就停在原地等人。
 */
import { CASES } from './cases';
import type { Crew } from './crew';
import { Field, type View } from './field';
import { HAIR, land, seconds, SPAN } from './pendulum';
import { Swarm, Swing } from './swing';
import * as W from './words';
import type { Who } from './words';

type At = { x: number; y: number };
export type Phase = 'bet' | 'swarm' | 'map';
export interface Drop extends At {
  who: Who | null;
}
/** 畫圖的那一半，測試時給假的 */
export interface Ink {
  paint(chunk: number, level: number): void;
  clear(): void;
}
export interface Options<P extends Ink> {
  crew: Pick<Crew, 'run' | 'drop'>;
  ink(field: Field, lens: boolean): P;
  /** 板子、放大鏡一邊切幾塊 */
  base: number;
  lensBase: number;
  /** 減少動態：不自己演，圖直接浮出來 */
  still?: boolean;
}

/** 一大群放手時播快一點，不然最慢的那幾顆要等七秒 */
const RUSH = 1.6;
const BOARD: View = { x: 0, y: 0, span: SPAN };
/** 沒人碰多久，就又自己演起來 */
const BORED = 45;
/** 放大鏡換倍率要幾秒 */
export const ZOOM = 0.75;

export class Show<P extends Ink> {
  phase: Phase = 'bet';
  attract: boolean;
  say = W.WATCH;
  /** 第幾個開場起點、第幾次放 */
  round = 0;
  turn: 0 | 1 = 0;
  /** 球被拿著，停在這裡 */
  hold: At | null = null;
  bet: Who | null = null;
  swing: Swing | null = null;
  /** 上一次的線，留著比 */
  last: Swing | null = null;
  swarm: Swarm | null = null;
  private lattice = 0;
  /** 圖露出多少，0～1 */
  reveal = 0;
  /** 這一次是訪客自己挑地方放的，不是照劇本 */
  private asked = false;

  board: Field;
  boardInk: P;

  power = 1;
  aim: At;
  view: View;
  private from: View;
  /** 0 還在舊的倍率，1 到了 */
  zoom = 1;
  lens: { field: Field; ink: P } | null = null;
  old: { field: Field; ink: P } | null = null;
  lensNote = '';
  /** 放過手的地方，放大鏡裡看得到 */
  drops: Drop[] = [];
  hair = 0;

  private later: { left: number; run(): void }[] = [];
  private idle = 0;
  /** 這一次是從放大鏡裡放的 */
  private inLens = false;

  constructor(private o: Options<P>) {
    this.attract = !o.still;
    this.board = new Field(BOARD, o.base, 0.5);
    this.boardInk = o.ink(this.board, false);
    this.aim = this.origin;
    this.view = this.from = { ...this.aim, span: SPAN / 10 };
    this.pose();
  }

  get origin(): At {
    return CASES[this.round % CASES.length];
  }
  private get start(): At {
    const { x, y } = this.origin;
    return this.turn ? { x: x + HAIR, y } : { x, y };
  }
  private after(sec: number, run: () => void) {
    this.later.push({ left: sec, run });
  }

  /* ---------------- 下注 ---------------- */

  /** 把球拿到起點，等人押 */
  private pose() {
    this.bet = null;
    this.hold = this.start;
    this.later = [];
    this.say = this.turn ? W.again(!this.attract) : this.attract ? W.WATCH : W.ASK;
    if (this.turn) {
      const { x, y } = this.origin;
      this.look({ x: x + HAIR / 2, y }, 3);
      this.drops = [{ ...this.origin, who: this.last!.who }, { ...this.start, who: null }];
    }
    if (this.attract) this.after(this.turn ? 1.1 : 0.4, () => this.release());
  }
  /** 押一顆。球還在跑就算押這一次，拿在手上就放手 */
  press(who: Who) {
    if (this.phase !== 'bet') return;
    this.touch();
    if (this.swing && this.swing.who === null) {
      this.bet = who;
      return void (this.say = W.riding(who, this.turn));
    }
    // 剛停下來、下一輪還沒擺好就押：不讓他等
    if (!this.hold) {
      if (this.turn && !this.asked) return this.pour();
      if (!this.asked) {
        this.turn = 1;
        this.last = this.swing;
      }
      this.swing = null;
      this.pose();
    }
    this.bet = who;
    this.release();
  }
  private release(at: At = this.hold!, script = true) {
    this.later = [];
    this.swing = new Swing(at.x, at.y);
    this.hold = null;
    this.asked = !script;
    if (script) this.say = W.riding(this.bet, this.turn);
    if (script && !this.turn) this.drops = [{ ...at, who: null }];
  }
  private settled(swing: Swing) {
    const who = swing.who!;
    for (const d of this.drops) if (d.x === swing.start.x && d.y === swing.start.y) d.who = who;
    if (this.phase === 'map') {
      const same = this.inLens && this.last && this.last.who !== who;
      this.say = same ? W.swapped(who, seconds(swing.landed)) : W.landed(who, seconds(swing.landed));
      return;
    }
    if (this.asked) {
      this.say = this.bet === null ? W.free(who) : W.first(who, this.bet);
      this.after(2, () => { this.swing = null; this.pose(); });
      return;
    }
    if (!this.turn) {
      this.say = W.first(who, this.bet);
      this.after(this.attract ? 0.7 : 1.7, () => {
        this.turn = 1;
        this.last = swing;
        this.swing = null;
        this.pose();
      });
    } else {
      this.say = W.second(this.last!.who!, who, this.bet);
      this.after(this.attract ? 1.5 : 2.4, () => {
        this.say = W.READY;
        this.after(1.1, () => this.pour());
      });
    }
  }

  /* ---------------- 每個地方都放一次 ---------------- */

  pour() {
    if (this.phase === 'swarm') return;
    const { board, o } = this;
    this.later = [];
    this.phase = 'swarm';
    this.swing = this.last = this.hold = this.bet = null;
    this.reveal = 1;
    this.boardInk.clear();
    board.time = 0;
    board.shown.fill(-1);
    board.due.fill(Infinity);
    const all = [...board.due.keys()];
    const spots = all.map((c) => board.middle(c));
    const wait = spots.map((p) => land(p.x, p.y).steps);
    if (board.got.some((g) => g < 0)) o.crew.run(board, all.sort((a, b) => wait[a] - wait[b]));
    if (o.still) board.due.forEach((_, c) => (board.due[c] = 0));
    else this.swarm = new Swarm(spots);
    // 先看清楚每一格都站了一顆，再放手
    this.lattice = 0.75;
    this.say = o.still ? W.READY : W.go(spots.length);
    this.look(this.aim, this.power);
  }
  private poured() {
    this.phase = 'map';
    this.swarm = null;
    // 球拿回起點等人。不能讓它垂在正中間：那裡站不住
    const { x, y } = this.ask(this.origin);
    this.hold = { x, y };
    this.say = W.MAP;
    if (this.attract) this.after(2.2, () => this.tour());
  }

  /* ---------------- 拿著圖到處驗 ---------------- */

  /** 圖上這一點會停在哪顆 */
  ask(at: At) {
    return this.phase === 'map' ? this.board.cell(at.x, at.y) : { ...this.board.cell(at.x, at.y), who: null };
  }
  /** 把球拿到這裡 */
  carry(at: At) {
    if (this.phase === 'swarm') return;
    this.touch();
    this.later = [];
    this.swing = null;
    const cell = this.ask(at);
    this.hold = { x: cell.x, y: cell.y };
    if (cell.who !== null) this.say = W.told(cell.who);
  }
  /** 從板子上這一點放手 */
  drop(at: At) {
    if (this.phase === 'swarm') return;
    this.touch();
    this.let(this.ask(at), false);
  }
  /** 從放大鏡裡這一點放手 */
  dropInLens(at: At) {
    if (this.phase !== 'map' || !this.lens) return;
    this.touch();
    this.let(this.lens.field.cell(at.x, at.y), true);
  }
  private let(cell: At & { who: Who | null }, inLens: boolean) {
    this.last = inLens && this.swing?.who != null ? this.swing : null;
    this.inLens = inLens;
    this.release({ x: cell.x, y: cell.y }, false);
    if (this.phase !== 'map') return void (this.say = W.WATCH);
    if (cell.who !== null) this.say = W.told(cell.who);
    this.drops = [...this.drops.slice(-7), { ...cell }];
    this.aim = { x: cell.x, y: cell.y };
    if (!inLens) this.look(this.aim, 1);
  }
  closer(by: 1 | -1) {
    const power = this.power + by;
    if (this.phase !== 'map' || power < 1 || power > W.MAX_POWER) return;
    this.touch();
    this.look(this.aim, power);
  }

  /** 放大鏡對準這裡 */
  private look(at: At, power: number) {
    const view = { ...at, span: SPAN / 10 ** power };
    this.from = this.seen;
    this.aim = at;
    this.power = power;
    this.view = view;
    this.zoom = this.o.still ? 1 : 0;
    this.lensNote = '';
    if (this.lens) this.o.crew.drop(this.lens.field);
    this.old = this.lens;
    this.lens = null;
    if (this.phase === 'bet') return;
    const field = new Field(view, this.o.lensBase, 0.24);
    field.due.forEach((_, c) => {
      const p = field.middle(c);
      const far = Math.sqrt((p.x - at.x) ** 2 + (p.y - at.y) ** 2) / view.span;
      if (far < 0.5 + 0.75 / field.base) field.due[c] = 0.1 + far * 0.7;
    });
    this.lens = { field, ink: this.o.ink(field, true) };
    this.o.crew.run(field);
  }
  /** 鏡子裡這一刻看到的範圍：從舊的倍率一路推過去 */
  get seen(): View {
    const { from: a, view: b } = this;
    if (this.zoom >= 1) return b;
    // 離太遠就直接換過去，一路橫移過去只會看到糊成一片
    const far = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) > Math.max(a.span, b.span);
    if (far) return b;
    const t = this.zoom * this.zoom * (3 - 2 * this.zoom);
    const span = a.span * Math.exp(Math.log(b.span / a.span) * t);
    const k = Math.abs(a.span - b.span) < 1e-12 ? 1 - t : (span - b.span) / (a.span - b.span);
    return { x: b.x + (a.x - b.x) * k, y: b.y + (a.y - b.y) * k, span };
  }

  /** 沒人碰的時候，換個地方再演一次：一路放大，再從旁邊一根頭髮的地方放 */
  private tour = () => {
    if (!this.attract) return;
    this.later = [];
    this.round++;
    this.turn = 0;
    const p = this.origin;
    this.drops = [];
    this.let({ ...p, who: this.board.cell(p.x, p.y).who }, false);
    this.after(2, () => this.look(p, 2));
    this.after(4, () => this.look(p, 3));
    this.after(6.8, () => this.let(this.lens!.field.cell(p.x + HAIR, p.y), true));
    this.after(13, this.tour);
  };

  /** 蓋起來，換個地方重賭 */
  cover() {
    this.touch();
    if (this.phase === 'swarm') return;
    this.phase = 'bet';
    this.turn = 0;
    this.round++;
    this.swing = this.last = null;
    this.drops = [];
    this.look(this.origin, 1);
    this.old = null;
    this.pose();
  }

  /** 訪客的手碰到了 */
  touch() {
    this.idle = 0;
    if (!this.attract) return;
    this.attract = false;
    if (this.phase === 'map') this.later = [];
    // 拿在手上正要自己放的那一次，改成等他押
    if (this.phase === 'bet' && this.hold) {
      this.later = [];
      this.say = this.turn ? W.again(true) : W.ASK;
    }
  }

  tick(dt: number) {
    const { board, o } = this;
    this.idle += dt;
    if (!this.attract && !o.still && this.idle > BORED && !(this.swing && this.swing.who === null)) {
      this.attract = true;
      if (this.phase === 'map') this.tour();
      else if (this.hold) this.after(0.1, () => this.release());
    }
    const due = this.later.filter((l) => (l.left -= dt) <= 0);
    if (due.length) {
      this.later = this.later.filter((l) => l.left > 0);
      for (const l of due) l.run();
    }
    if (this.swing?.tick(dt)) this.settled(this.swing);

    if (this.swarm && (this.lattice -= dt) <= 0) this.swarm.tick(dt * RUSH, (c) => (board.due[c] = board.time + ((c * 7) % 11) * 0.012));
    if (this.phase === 'swarm') {
      board.tick(dt, (c, l) => this.boardInk.paint(c, l));
      if (board.finished && !this.swarm?.left) this.poured();
    }
    this.reveal = Math.max(0, Math.min(1, this.reveal + (this.phase === 'bet' ? -dt * 2.5 : dt * 4)));

    this.zoom = Math.min(1, this.zoom + dt / ZOOM);
    const showHair = this.phase === 'bet' && this.turn === 1;
    this.hair = Math.max(0, Math.min(1, this.hair + (showHair ? dt * 1.8 : -dt * 1.8)));
    if (this.lens) {
      const { field, ink } = this.lens;
      field.tick(dt, (c, l) => ink.paint(c, l));
      if (!this.lensNote && field.finished) this.lensNote = W.closer(this.power, field.mixed, field.colors);
    }
  }
}
