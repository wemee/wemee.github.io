/**
 * 兩邊隔開考試（CHSH 遊戲）。每一邊只看得到自己的燈，答圈或叉。
 * 規則：兩盞都紅要答不一樣，其他三種要答一樣。
 *
 * 小抄：每一邊事先寫好「看到藍答什麼、看到紅答什麼」。
 * 光子：一對糾纏光子 |Φ⁺⟩ 各走一邊，燈決定偏振片轉幾度，兩邊答案一樣的機率是 cos²(角度差)。
 */
import type { Rng } from '@/lib/kit/rng';

/** 0 藍、1 紅 */
export type Lamp = 0 | 1;
/** 0 圈、1 叉 */
export type Say = 0 | 1;
/** 看到藍答什麼、看到紅答什麼；null 是還沒寫，考前丟銅板填 */
export interface Sheet {
  a: [Say | null, Say | null];
  b: [Say | null, Say | null];
}
/** 寫滿的 */
export interface Paper {
  a: [Say, Say];
  b: [Say, Say];
}
/** 看到藍、看到紅時偏振片各轉到幾度 */
export interface Angles {
  a: [number, number];
  b: [number, number];
}

/** 四種題目：[甲的燈, 乙的燈] */
export const QUESTIONS: [Lamp, Lamp][] = [[0, 0], [0, 1], [1, 0], [1, 1]];
export const wantsSame = (a: Lamp, b: Lamp) => !(a && b);

/** 小抄再怎麼寫都過不了的線，和量子也過不了的線 */
export const SHEET_LIMIT = 0.75;
export const QUANTUM_LIMIT = (2 + Math.SQRT2) / 4;
/** 剛好碰到量子天花板的角度：四題的角度差都是 22.5 度，只有都紅那題是 67.5 */
export const BEST: Angles = { a: [0, 45], b: [22.5, -22.5] };

/** 寫滿的小抄，四題各對或錯 */
export const grade = (sheet: Sheet): boolean[] =>
  QUESTIONS.map(([a, b]) => (sheet.a[a] === sheet.b[b]) === wantsSame(a, b));

/** 四格圈叉，總共就這十六種 */
export const allSheets = (): Sheet[] =>
  Array.from({ length: 16 }, (_, n) => {
    const bit = (i: number) => ((n >> i) & 1) as Say;
    return { a: [bit(3), bit(2)], b: [bit(1), bit(0)] };
  });

const rad = (deg: number) => (deg * Math.PI) / 180;
/** 兩邊偏振片差這麼多度時，一對光子答得一樣的機率 */
export const agree = (a: number, b: number) => Math.cos(rad(a - b)) ** 2;
/** 四題各自答對的機率 */
export const chances = (angles: Angles): number[] =>
  QUESTIONS.map(([a, b]) => {
    const same = agree(angles.a[a], angles.b[b]);
    return wantsSame(a, b) ? same : 1 - same;
  });
export const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / list.length;

/** 勝率換成 CHSH 的 S：小抄的上限 2 就是 75%，量子的 2√2 就是 85.4% */
export const toS = (rate: number) => 8 * (rate - 0.5);

export type Player =
  | { kind: 'sheet'; sheet: Sheet }
  | { kind: 'photon'; angles: Angles }
  /** 每一對光子出發時就帶著同一個偏振方向，各自照自己的偏振片回答。聽起來很合理，也是一種小抄 */
  | { kind: 'hidden'; angles: Angles };

const coin = (rng: Rng) => (rng.chance(0.5) ? 1 : 0) as Say;

/**
 * 出發前就寫好的那張：小抄的空格丟銅板填滿，hidden 照這一對的偏振方向先寫出四個答案。
 * 之後每一邊只看自己的燈查這張紙，查不到對面，這就是「隔開」的意思。
 */
function writeUp(player: Exclude<Player, { kind: 'photon' }>, rng: Rng): Paper {
  if (player.kind === 'sheet') {
    const fill = (row: Sheet['a']) => row.map((say) => say ?? coin(rng)) as [Say, Say];
    return { a: fill(player.sheet.a), b: fill(player.sheet.b) };
  }
  const lambda = rng.next() * 180;
  const read = (row: [number, number]) => row.map((angle) => (Math.cos(2 * rad(angle - lambda)) >= 0 ? 0 : 1)) as [Say, Say];
  return { a: read(player.angles.a), b: read(player.angles.b) };
}

export interface Round {
  a: Lamp;
  b: Lamp;
  says: [Say, Say];
  win: boolean;
  /** 四種題目裡的第幾種 */
  q: number;
}

/**
 * 一場考試。四種題目各 each 題，順序洗亂，兩邊都不知道對面亮什麼燈。
 *
 * 帶小抄的一共帶 each 張，每張四種題目各用一次。一張寫滿的紙四題最多對三題，
 * 所以整場加起來也不會超過 75%：不是「平均」不會，是每一場都不會，手氣再好也一樣。
 */
export class Exam {
  readonly total: number;
  readonly wins = [0, 0, 0, 0];
  readonly asked = [0, 0, 0, 0];
  /** 兩邊各答了幾次圈 */
  readonly circles: [number, number] = [0, 0];
  last: Round | null = null;
  private deck: number[];
  private papers: Paper[] | null;

  constructor(readonly player: Player, private rng: Rng, each = 100) {
    this.total = each * 4;
    this.deck = rng.shuffle(Array.from({ length: this.total }, (_, i) => i % 4));
    this.papers = player.kind === 'photon' ? null : Array.from({ length: each }, () => writeUp(player, rng));
  }

  get done() {
    return this.asked.reduce((s, n) => s + n, 0);
  }
  get over() {
    return this.done >= this.total;
  }
  get rate() {
    return this.done ? this.wins.reduce((s, n) => s + n, 0) / this.done : 0;
  }
  /** 每種題目各對幾成；還沒考到就是 null */
  get rates(): (number | null)[] {
    return this.wins.map((w, i) => (this.asked[i] ? w / this.asked[i] : null));
  }

  next(): Round {
    const q = this.deck[this.done];
    const [a, b] = QUESTIONS[q];
    const says = this.papers ? this.look(this.papers[this.asked[q]], a, b) : this.measure(a, b);
    const win = (says[0] === says[1]) === wantsSame(a, b);
    this.asked[q]++;
    this.wins[q] += +win;
    says.forEach((say, i) => (this.circles[i] += say ? 0 : 1));
    return (this.last = { a, b, says, win, q });
  }
  private look(paper: Paper, a: Lamp, b: Lamp): [Say, Say] {
    return [paper.a[a], paper.b[b]];
  }
  /** 光子沒有紙可以查：先量到的那邊一半一半，兩邊一不一樣看兩片偏振片差幾度 */
  private measure(a: Lamp, b: Lamp): [Say, Say] {
    const { angles } = this.player as Extract<Player, { kind: 'photon' }>;
    const first = coin(this.rng);
    return [first, this.rng.chance(agree(angles.a[a], angles.b[b])) ? first : ((1 - first) as Say)];
  }

  finish() {
    while (!this.over) this.next();
    return this;
  }
}
