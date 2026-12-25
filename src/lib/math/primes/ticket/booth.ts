/** 機器的規矩：牌怎麼排隊、棋盤走到第幾列、中了停多久。沒有 DOM，答案由外面的 worker 送進來 */
import { DECK, KNOWN, WINS, comma, digits, lit, name, rowsOf, split } from './lottery';

export type State = 'wait' | 'run' | 'kill' | 'lose' | 'win' | 'drop';
export interface Ticket {
  p: number;
  state: State;
  /** 牌子下面那行小字 */
  note: string;
  /** 從機器裡抽的才算進「你抽了幾張」；示範的和自己填的不算 */
  drawn: boolean;
  /** 0 還在機器裡 ～ 1 吐出來了 */
  out: number;
}
export interface Run {
  p: number;
  cols: number;
  rows: number;
  /** 已經算到的列，每一列都是完整的 p 格 */
  lines: Uint8Array[];
  /** undefined 還在找 */
  factor?: number | null;
  prime?: boolean;
}
export type Noise = 'print' | 'row' | 'kill' | 'lose' | 'win';
export interface Hooks {
  say(text: string): void;
  ask(p: number): void;
  play(noise: Noise, n?: number): void;
}

/** 排隊最多幾張 */
export const QUEUE = 10;
/** 後面還有人排隊時，結果至少停這麼久才換下一張 */
const HOLD: Record<State, number> = { wait: 0, run: 0, kill: 0.65, lose: 0.65, win: 2.6, drop: 0.2 };
/** 棋盤走幾秒，加上最後三列一列停多久。每一張都這樣停，不管會不會中 */
const FIRST_RUN = { body: 2, tail: 0.42 }, ONE_RUN = { body: 1.2, tail: 0.32 };
const TAIL = 3;
/** 整列全暗之後先安靜這麼久，大燈才亮 */
const HUSH = 0.55;

export class Booth {
  tape: Ticket[] = [];
  cur = -1;
  /** 紙帶拉到第幾張，慢慢追上 cur */
  pos = -1;
  run: Run | null = null;
  /** 棋盤亮到第幾列，會有小數 */
  shown = 0;
  /** 結果出來之後過了幾秒 */
  since = 0;
  drawn = 0;
  won = 0;
  /** 有人碰過就不用慢慢演示範那張 */
  hurry = false;
  private clock = 0;
  private lag = 0;
  private deck: number[] = [];
  private batch: Ticket[] | null = null;

  constructor(private hooks: Hooks, readonly most: () => number, private random: () => number, readonly calm: boolean) {}

  get now(): Ticket | undefined { return this.tape[this.cur]; }
  get waiting(): number { return this.tape.length - 1 - this.cur; }
  get busy(): boolean { return this.waiting > 0 || this.now?.state === 'run'; }
  /** 連抽的後面幾張越跑越快，不然十張長得都差不多，看到睡著 */
  private get rush(): number { return 1 + 0.2 * Math.max(0, this.batch?.indexOf(this.now!) ?? 0); }
  /** 0 沒亮 ～ 1 大燈全亮 */
  get glow(): number { return this.now?.state !== 'win' ? 0 : this.calm ? 1 : Math.min(1, Math.max(0, this.since - 0.5) / 0.25); }

  /** 不放回：抽過的不會再出現，抽完才重洗 */
  private card(): number {
    if (!this.deck.length) this.deck = [...DECK];
    return this.deck.splice(Math.floor(this.random() * this.deck.length), 1)[0]!;
  }

  draw(count: number): void {
    const n = Math.min(count, QUEUE - this.waiting);
    if (n <= 0) return;
    const fresh = Array.from({ length: n }, () => this.push(this.card(), true));
    if (count > 1) this.batch = fresh;
  }
  push(p: number, drawn = false): Ticket {
    const t: Ticket = { p, state: 'wait', note: '', drawn, out: this.calm ? 1 : 0 };
    this.tape.push(t);
    this.hooks.play('print');
    // 算太久的那張，有人再抽就丟掉
    if (this.now?.state === 'run' && this.lag > 1.5) this.settle('drop', '沒跑完');
    return t;
  }

  /** worker 送來的東西 */
  take(data: { factor: number | null } | { row: Uint8Array } | { prime: boolean }): void {
    const run = this.run;
    if (!run) return;
    if ('factor' in data) run.factor = data.factor;
    else if ('row' in data) run.lines.push(data.row);
    else run.prime = data.prime;
  }

  private next(): void {
    const t = this.tape[++this.cur]!;
    t.state = 'run';
    const most = this.most();
    this.run = { p: t.p, cols: Math.min(t.p, most), rows: rowsOf(t.p, most), lines: [] };
    this.shown = this.clock = this.lag = this.since = 0;
    // 上一張的結果不能留在畫面上，不然會以為講的是這一張
    if (this.cur) this.hooks.say(`${t.drawn ? '抽到' : '你填的是'} ${t.p}。${name(t.p)} 是不是質數？`);
    this.hooks.ask(t.p);
  }

  private settle(state: State, note: string): void {
    const t = this.now!;
    t.state = state;
    t.note = note;
    this.since = 0;
    if (t.drawn && state !== 'drop') this.drawn++;
  }

  private judge(): void {
    const run = this.run!, { p } = run;
    if (run.factor) {
      this.settle('kill', `被 ${run.factor} 分掉`);
      this.hooks.play('kill');
      const parts = split(p, run.factor);
      this.hooks.say(`槓龜。${name(p)} ${parts ? `＝ ${parts}` : `可以被 ${run.factor} 分掉`}，棋盤都不用跑。`);
    } else if (run.prime) {
      // 字和牌子先不講，等大燈亮的時候一起，不然那半秒安靜就被說破了
      this.settle('win', '');
    } else {
      const left = lit(run.lines.at(-1)!);
      this.settle('lose', `還亮 ${comma(left)} 格`);
      this.hooks.play('lose');
      this.hooks.say(`槓龜。最後一列 ${comma(p)} 格，還亮著 ${comma(left)} 格，全暗才算中。`);
    }
  }

  private cheer(t: Ticket): void {
    const { p } = t, size = `${comma(digits(p))} 位`;
    t.note = `中了，${size}`;
    if (t.drawn) this.won++;
    this.hooks.play('win');
    const rank = (KNOWN as readonly number[]).indexOf(p) + 1;
    this.hooks.say(`整列全暗，中了！${name(p)}\u00a0是質數，${size}${this.cur ? `，第 ${rank} 個梅森質數。` : '。換你抽。'}`);
  }

  step(dt: number): void {
    for (const t of this.tape) if (t.out < 1) t.out = Math.min(1, t.out + dt * 4);
    const pace = this.waiting ? 2.6 * this.rush : 1;
    this.pos = this.calm ? this.cur : Math.min(this.cur, this.pos + dt * 3.2 * pace);
    const t = this.now;
    if (t?.state === 'run') this.walk(dt * (this.hurry && this.cur === 0 ? 6 : pace));
    else {
      this.since += dt;
      if (t?.state === 'win' && !t.note && (this.calm || this.since > HUSH)) this.cheer(t);
      const hold = this.hurry && this.cur === 0 ? 0.7 : HOLD[t?.state ?? 'wait'] / (t?.state === 'win' ? 1 : this.rush);
      if (this.waiting && (!t || this.since >= hold)) this.next();
      // 後面又抽了或自己填了別張，總數就不講了，不然會蓋掉那一張的結果
      else if (t && t === this.batch?.at(-1) && this.since > 1.8) this.sum();
    }
  }

  private walk(dt: number): void {
    const run = this.run!;
    if (this.pos < this.cur || run.factor === undefined) return;
    this.clock += dt;
    if (run.factor) { if (this.clock > 0.25 || this.calm) this.judge(); return; }
    const { body, tail } = this.cur ? ONE_RUN : FIRST_RUN, main = Math.max(0, run.rows - TAIL), length = Math.min(body, main * 0.2);
    // 越接近最後越慢，最後三列一列一列來
    const want = this.calm ? run.rows
      : this.clock < length ? main * (1 - (1 - this.clock / length) ** 1.5)
      : Math.min(run.rows, main + Math.floor((this.clock - length) / tail));
    if (want > run.lines.length + 1) {
      this.clock -= dt; // 還沒算到那裡，等它
      const before = this.lag;
      this.lag += dt;
      if (before <= 1.5 && this.lag > 1.5) this.hooks.say('這張大，瀏覽器還在算。不想等就再抽一張，這張會丟掉。');
    }
    const was = Math.floor(this.shown);
    this.shown = Math.min(want, run.lines.length);
    if (Math.floor(this.shown) > was) this.hooks.play('row', lit(run.lines[Math.floor(this.shown) - 1]!) / run.p);
    if (this.shown >= run.rows && run.prime !== undefined) this.judge();
  }

  private sum(): void {
    const all = this.batch!, hits = all.filter((t) => t.state === 'win').map((t) => t.p);
    this.batch = null;
    const n = all.length === 10 ? '十' : ` ${all.length} `;
    this.hooks.say(hits.length ? `這${n}張中了 ${hits.length} 張：${hits.join('、')}。` : `${n.trim()}張都槓龜。正常，機器裡 ${DECK.length} 張，會中的只有 ${WINS} 張。想看中獎，自己填 521。`);
  }
}

