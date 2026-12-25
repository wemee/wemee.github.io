/**
 * 跟費馬賭的規則和流程，沒有 DOM。一直 step(dt)，要說的話和聲音從 hooks 出去。
 * 一盞的順序：ask（等你押）→ walk（往前一步）→ lit → back（退一步）→ square（平方，跑過去）→ 下一盞的 ask
 * 最後一盞：lit → fade（閃）→ out（滅了）→ dig（石頭冒出來）→ knock（換你敲）→ open → after（往後看）
 */
import { clamp, ease, lerp } from '@/lib/kit/juice';
import { FAKE, LAST, LINE, PIECES, laps, say } from './numbers';

export type Phase = 'ask' | 'walk' | 'lit' | 'back' | 'square' | 'fade' | 'out' | 'dig' | 'knock' | 'open' | 'after';
export type Noise = 'step' | 'lamp' | 'run' | 'lap' | 'flicker' | 'out' | 'dig' | 'swing' | 'clang' | 'crack';

export interface Hooks {
  say(text: string): void;
  play(noise: Noise, n?: number): void;
  /** 換一組按鈕的時候 */
  turn(phase: Phase): void;
}

/** 前兩盞自己演，第三盞開始換人押 */
export const SHOW = 2;
/** 從這一盞跑到下一盞幾秒。越來越遠，除了最後一趟都不讓人等 */
const TRIP = [0.45, 0.7, 0.9, 1.1, 4];
/** 最後那盞：亮多久、閃多久、黑多久 */
const GLOW = 1.05, FADE = 0.65, DARKNESS = 1.9;
const SWING = 0.16;

export class Bet {
  phase: Phase = 'ask';
  /** 現在這一格過了幾秒 */
  t = 0;
  /** 第幾盞（0 是 3） */
  round = 0;
  /** 這盞押了什麼。自己演的那幾盞沒有 */
  bet: boolean | null = null;
  /** 還在跑就先押好的 */
  early: boolean | null = null;
  touched = false;
  /** 鏡頭對著路上的哪個數。小人永遠在它的左邊一步以內 */
  cam = LINE[0]!;
  /** 一秒幾步 */
  speed = 0;
  /** 小人離那盞燈幾步，−1～0 */
  rel = -1;
  glow = 0;
  /** 0 平路 ～ 1 縮成一顆地球 */
  planet = 0;
  /** 最後一趟跑了幾步 */
  ran = 0;
  readonly tried = new Set<number>();
  swing: { p: number; t: number } | null = null;
  /** 剛才那一下剩多少，顯示在石頭上面 */
  left: { n: number; t: number } | null = null;
  /** 石頭冒出來多少、裂開多少 */
  stone = 0;
  split = 0;
  shake = 0;
  private lap = 0;

  constructor(private readonly hooks: Hooks, readonly calm = false, round = 0) {
    this.at(calm ? Math.max(round, SHOW) : round);
  }

  get n(): number { return LINE[this.round]!; }
  /** 線上掛著幾盞亮的。最後那盞閃的時候，線上也跟著閃 */
  get lit(): number { return this.round + (this.phase === 'lit' || this.phase === 'back' || this.phase === 'square' || (this.phase === 'fade' && this.glow > 0.5) ? 1 : 0); }
  /** 第六盞已經滅了 */
  get dead(): boolean { return this.round === LAST && !['ask', 'walk', 'lit', 'fade'].includes(this.phase); }
  /** 停在燈前面等人押 */
  get waiting(): boolean { return this.phase === 'ask' && this.round >= SHOW; }
  /** 現在押得下去嗎。最後那盞要站到它前面才能押 */
  get canBet(): boolean { return this.phase === 'ask' || this.round < LAST - 1; }

  private go(phase: Phase) { this.phase = phase; this.t = 0; this.hooks.turn(phase); }

  /** 直接站到第幾盞前面 */
  private at(round: number) {
    this.round = round;
    this.cam = LINE[round]!;
    this.rel = -1;
    this.glow = this.speed = this.planet = 0;
    this.bet = null;
    this.go('ask');
    this.hooks.say(this.question());
  }

  private question(): string {
    const n = say(this.n), from = say(this.n - 1);
    if (this.round < SHOW) return '退一步、平方、再往前一步，就是下一盞。';
    if (this.round === SHOW) return `換你。${from} 再往前一步是 ${n}，亮還是不亮？`;
    if (this.round === SHOW + 1) return `${from} 的下一步，${n}。亮還是不亮？`;
    if (this.round < LAST) return `${n}。前四盞都亮，這盞呢？`;
    return `跑了 43 億步，一步一公尺，約繞地球 ${Math.floor(laps(FAKE - LINE[LAST - 1]!))} 圈。這盞呢？`;
  }

  /** 押亮（true）或不亮。還在跑就先記著 */
  place(on: boolean): boolean {
    this.touched = true;
    if (!this.canBet) return false;
    if (this.phase !== 'ask') { this.early = on; return true; }
    this.early = null;
    this.walk(on);
    return true;
  }

  private walk(bet: boolean | null) {
    this.bet = bet;
    this.hooks.play('step');
    this.go('walk');
  }

  hit(p: number): boolean {
    // 手快的人：上一把先算落下，再揮這一把，不能白點
    if (this.phase === 'knock' && this.swing) this.land(this.swing.p);
    if (this.phase !== 'knock') return false;
    this.swing = { p, t: 0 };
    this.hooks.play('swing');
    return true;
  }

  /** 一路連點槌子過來的人，手停下來之前不要把剛敲開的石頭收走 */
  look() { if (this.phase === 'open' && this.t > 0.9) this.go('after'); }

  again() {
    if (this.phase === 'after' && this.t < 0.6) return;
    this.tried.clear();
    this.left = this.swing = this.early = null;
    this.stone = this.split = this.shake = this.ran = this.lap = 0;
    this.at(SHOW);
  }

  private land(p: number) {
    const first = !this.tried.size, rest = FAKE % p;
    this.swing = null;
    this.tried.add(p);
    if (rest) {
      this.left = { n: rest, t: 0 };
      this.shake = 0.35;
      this.hooks.play('clang');
      this.hooks.say(p === LINE[3] ? '257 敲不開，餘 2。費馬的數，彼此都敲不開。' : `${p} 敲不開，餘 ${rest}。`);
      return;
    }
    this.left = null;
    this.shake = 1;
    this.hooks.play('crack');
    this.go('open');
    const both = PIECES.map(say).join(' × ');
    this.hooks.say(first ? `第一把就開，你偷看過答案吧。${both}。` : `開了，${both}。1732 年，歐拉也是用 641 敲開的。`);
  }

  step(dt: number) {
    const { hooks, calm } = this;
    // 先押好的人在趕時間
    const t = (this.t += dt * (this.early !== null ? 2 : 1));
    const part = (seconds: number) => (calm ? 1 : clamp(t / seconds, 0, 1));
    const before = this.cam;
    this.shake = Math.max(0, this.shake - dt * 2.4);
    if (this.left) this.left.t += dt;

    switch (this.phase) {
      case 'ask':
        if (this.round < SHOW) { if (t > (this.round ? 0.35 : 0.6)) this.walk(null); }
        else if (this.early !== null) this.place(this.early);
        break;
      case 'walk':
        this.rel = part(0.28) - 1;
        if (this.rel < 0) break;
        this.glow = 1;
        this.go('lit');
        hooks.play('lamp', this.round);
        if (this.round === LAST) hooks.say('亮了！');
        else if (this.bet !== null) hooks.say(`${say(this.n)} 亮了${this.bet ? '' : '，費馬對'}。`);
        break;
      case 'lit':
        if (this.round === LAST) { if (t > GLOW) { this.go('fade'); hooks.play('flicker'); } }
        else if (t > (this.round < SHOW ? 0.5 : 0.7)) { this.go('back'); hooks.play('step'); }
        break;
      case 'back':
        this.rel = -part(0.25);
        if (t < 0.5) break;
        this.go('square');
        if (this.round === LAST - 1) hooks.say('下一盞在 43 億步外，用跑的。');
        break;
      case 'square':
        this.run(part(TRIP[this.round]!));
        break;
      case 'fade':
        // 接觸不良的樣子：亮、暗、亮、暗，一次比一次弱
        this.glow = calm ? 0 : [0.25, 1, 0.1, 0.75, 0.05, 0.4, 0][Math.floor(part(FADE) * 6)]!;
        if (part(FADE) < 1) break;
        this.go('out');
        hooks.play('out');
        hooks.say(this.bet ? '滅了。前五盞都對，第六盞騙了你，也騙了費馬。' : '滅了，被你說中。費馬會問：憑什麼？');
        break;
      case 'out':
        if (t < DARKNESS) break;
        this.go('dig');
        hooks.play('dig');
        hooks.say(`${this.bet ? '不亮就是' : '就憑它'}敲得開。歐拉說，槌子只會是 64 的倍數加 1，挑一把。`);
        break;
      case 'dig':
        this.stone = calm ? 1 : ease.outBack(part(0.5));
        if (part(0.5) === 1) this.go('knock');
        break;
      case 'open':
        this.split = part(0.7);
    }

    if (this.swing && (this.swing.t += dt / SWING) >= 1) this.land(this.swing.p);
    this.speed = Math.abs(this.cam - before) / dt;
  }

  /** 平方：從這一盞跑到下一盞。小人一直在鏡頭左邊一步 */
  private run(p: number) {
    const a = this.n, b = LINE[this.round + 1]!, e = ease.inOutQuad(p);
    this.glow = 0;
    if (this.round === LAST - 1) {
      // 最後一趟步數均勻地增加，繞了幾圈才數得出來
      this.cam = lerp(a, b, e);
      this.ran = this.cam - a;
      this.planet = ease.inOutCubic(clamp(Math.min(p / 0.14, (1 - p) / 0.12), 0, 1));
      const lap = Math.floor(laps(this.ran));
      if (lap !== this.lap) { this.lap = lap; this.hooks.play('lap', lap); }
    } else {
      this.cam = Math.exp(lerp(Math.log(a), Math.log(b), e));
      this.hooks.play('run');
    }
    if (p === 1) this.at(this.round + 1);
  }
}
