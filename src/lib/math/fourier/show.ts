/**
 * 打草稿的過程：1 個圓描一圈、2 個圓描一圈、3 個……每一圈留一條鉛筆線，最後一圈用墨水。
 * 沒有畫面也沒有聲音，只管「現在用幾個圓、筆走到哪」。
 */
import type { Pt } from '../paper/pen';
import { SAME, Trace, needed, same, type Chain } from './circles';

export interface Lap {
  /** 用幾個圓 */
  k: number;
  seconds: number;
}

/** 前面快快帶過，最後一圈慢慢看。brief 給已經看過一次的人，草稿少打幾圈 */
export function lapsOf(chain: Chain, brief = false, last = same(chain)): Lap[] {
  const all = (brief ? [1, 2, 4, 9, 24] : [1, 2, 3, 5, 9, 16, 30]).filter((k) => k < last * 0.75);
  // 已經夠像了還一圈一圈描，看起來都一樣，直接換墨水
  const enough = all.findIndex((k) => k >= needed(chain));
  const draft = enough < 0 ? all : all.slice(0, enough + 1);
  return [
    ...draft.map((k) => ({ k, seconds: 0.5 + 0.1 * Math.log2(k) })),
    { k: last, seconds: Math.min((brief ? 2.8 : 3.2) + last / 80, 5) },
  ];
}

/** 猜圖用：一個一個加，愈後面愈快 */
export function guessLaps(chain: Chain, last = same(chain)): Lap[] {
  const steps = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 17, 20, 24, 30, 40, 55, 75, 100].filter((k) => k < last);
  return [...steps.map((k) => ({ k, seconds: 1.5 })), { k: last, seconds: 4 }];
}

const smoothstep = (k: number) => k * k * (3 - 2 * k);

export class Show {
  readonly trace: Trace;
  /** 全部排隊的圓有幾個；這麼多就看不出差別 */
  readonly full: number;
  /** 幾個就夠像 */
  readonly need: number;
  k = 0;
  /** 筆走到一圈的哪裡，0～1 */
  t = 0;
  /** wait 剛放手　grow 手臂多長幾節　lap 描一圈　done 描完了，一直轉 */
  phase: 'wait' | 'grow' | 'lap' | 'done' = 'wait';
  readonly ghosts: { lines: Pt[][]; alpha: number }[] = [];
  /** 拉到幾個；null 是沒有人在拉 */
  private want: number | null = null;
  private lap = 0;
  private clock = 0;
  private from = 0;

  constructor(
    readonly chain: Chain,
    readonly laps: Lap[] = lapsOf(chain),
    private delay = 0.7,
    private readonly on: { grow?(k: number): void; last?(): void; done?(): void } = {},
  ) {
    this.trace = new Trace(chain);
    this.full = laps[laps.length - 1].k;
    this.need = needed(chain);
  }

  /** 正要用到幾個圓。拖得快的時候，k 還在追 */
  get goal(): number {
    return this.want ?? this.k;
  }

  get last(): boolean {
    return this.lap === this.laps.length - 1;
  }

  step(dt: number): void {
    this.clock += dt;
    if (this.phase === 'wait') {
      if (this.clock >= this.delay) this.next('grow');
    } else if (this.phase === 'grow') {
      const goal = this.laps[this.lap].k;
      const long = Math.min(0.22 + 0.11 * Math.log2(goal - this.from + 1), 0.95);
      const k = Math.min(this.clock / long, 1);
      this.count(this.from + (goal - this.from) * smoothstep(k));
      if (k >= 1) this.next('lap');
    } else if (this.phase === 'lap') {
      this.t = Math.min(this.clock / this.laps[this.lap].seconds, 1);
      if (this.t < 1) return;
      if (this.last) return this.finish();
      // 筆畫多的時候草稿會糊成一團，淡得快一點
      for (const g of this.ghosts) g.alpha *= this.ghosts[0].lines.length > 2 ? 0.6 : 0.8;
      this.ghosts.push({ lines: this.trace.ink(), alpha: 0.6 });
      this.from = this.k;
      this.lap++;
      this.t = 0;
      if (this.last) this.on.last?.();
      this.next('grow');
    } else {
      this.t = (this.t + dt / 9) % 1;
      if (this.want === null) return;
      const gap = this.want - this.k;
      this.count(Math.abs(gap) < 0.01 ? this.want : this.k + gap * (1 - Math.exp(-dt * 26)));
      this.fade(dt * 3);
    }
  }

  /** 拖黃點：改用幾個圓。還在打草稿就直接跳到描完 */
  use(k: number): void {
    if (this.phase !== 'done') this.finish();
    this.want = Math.min(Math.max(k, 0), this.full);
  }

  /** 草稿不用再打了，直接跳到最後一圈 */
  hurry(): void {
    if (this.phase === 'done' || this.last) return;
    if (this.phase === 'lap') this.ghosts.push({ lines: this.trace.ink(this.t), alpha: 0.6 });
    this.from = this.k;
    this.lap = this.laps.length - 1;
    this.t = 0;
    this.next('grow');
  }

  /** 不看過程，直接描完 */
  finish(): void {
    if (this.phase === 'done') return;
    this.count(this.full);
    this.t = this.phase === 'lap' && this.last ? 0 : 0.12;
    this.next('done');
    this.on.done?.();
  }

  private next(phase: Show['phase']): void {
    this.phase = phase;
    this.clock = 0;
  }

  private fade(amount: number): void {
    for (const g of this.ghosts) g.alpha -= amount;
    while (this.ghosts.length && this.ghosts[0].alpha <= 0) this.ghosts.shift();
  }

  private count(k: number): void {
    const before = Math.ceil(this.k);
    this.k = k;
    this.trace.to(k);
    if (Math.ceil(k) !== before && k > 0) this.on.grow?.(Math.ceil(k));
  }
}

/** 看著現在這張，老師會怎麼說 */
export function remark(show: Show): string {
  const k = Math.round(show.k);
  if (show.last && show.phase !== 'done') return '最後一圈，換墨水';
  // 圓有上限，太亂的畫描到最後還是差一點，不能說一模一樣
  // （動畫圖放大過，誤差的格數跟著變大，所以沒用到上限就算一模一樣）
  const { worst } = show.chain;
  if (k >= show.full) return show.full < worst.length - 1 || worst[show.full] <= SAME ? '一模一樣' : '幾乎一樣';
  if (!k) return '沒有圓了';
  const off = show.chain.wrong[k] / show.chain.size;
  if (k >= show.need) return '夠像了';
  if (k === 1) return '先抓個大概';
  if (off > 0.4) return '這是什麼';
  if (off > 0.25) return '好像有東西';
  if (off > 0.12) return '有點像了';
  return '快了快了';
}
