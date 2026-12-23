/**
 * 課程頁上那張大紙：Plot（畫）＋ 可以拖的點 ＋ 動畫 ＋ 公式連動。
 *
 *   const paper = createPaper('#stage', { view: { x: [-4, 6], y: [-3, 4] }, draw });
 *   const tip = paper.grip({ at: [2, 1], label: '紅箭頭的尖端', move: () => paper.redraw() });
 *   function draw(p) { p.grid(); p.arrow([0, 0], tip.at, { pen: 'red', part: 'i' }); }
 *
 * 只在需要時重畫；離開畫面、切走分頁會停。用法與範例見 src/components/math/README.md。
 */
import { clamp, createLoop, ease, fitCanvas, onDrag, reducedMotion } from '@/lib/kit';
import { light, onLight, pin } from './light';
import type { Pt } from './pen';
import { Plot, num, type Grid, type Pad, type View } from './plot';
import { scratch, tap } from './sounds';

export interface PaperOptions {
  /** 一定要看得到的範圍；給函式就能讓桌機、手機看不同的範圍 */
  view: View | ((size: { w: number; h: number }) => View);
  draw(p: Paper): void;
  grid?: Grid;
  /** 除了自動避開紙邊筆記以外，再留多少 px */
  pad?: Pad;
  /** 給看不到圖的人：這張圖畫的是什麼 */
  label?: string;
}

export interface GripOptions {
  at: Pt;
  /** 報讀名稱，例如「紅箭頭的尖端」 */
  label: string;
  /** 每次移動之後 */
  move?(at: Pt, grip: Grip): void;
  start?(grip: Grip): void;
  end?(at: Pt, grip: Grip): void;
  /** 限制能去哪裡：吸到格子、卡在曲線上、夾在範圍內 */
  lock?(at: Pt): Pt;
  /** 方向鍵一次走多少（數學單位），按住 Shift 是十倍 */
  step?: number;
  /** 拖著的時候，圖和公式裡這個部分跟著亮 */
  part?: string;
  /** 報讀的數值；預設是座標 */
  say?(at: Pt): string;
  /** 抓的時候要不要出聲，預設要 */
  sound?: boolean;
}

export interface Grip {
  at: Pt;
  readonly held: boolean;
  readonly el: HTMLButtonElement;
  /** 移到某處（會經過 lock，不會叫 move） */
  put(at: Pt): void;
  show(visible: boolean): void;
  remove(): void;
}

export interface TweenOptions {
  ease?(k: number): number;
}

export class Paper extends Plot {
  readonly el: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  /** 有沒有人碰過這張紙 */
  touched = false;
  /** 自動避開紙邊筆記之外，額外的留白；改了要 refit() */
  pad: Pad;
  private readonly opt: PaperOptions;
  private readonly sheet: ReturnType<typeof fitCanvas>;
  private readonly loop: ReturnType<typeof createLoop>;
  private readonly players = new Set<(dt: number) => void>();
  private readonly grips: { grip: Grip; place(): void }[] = [];
  private readonly offs: (() => void)[] = [];
  private readonly wakers: (() => void)[] = [];
  private raf = 0;

  constructor(target: string | HTMLElement, options: PaperOptions) {
    const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
    if (!el) throw new Error(`找不到放紙的元素：${target}`);
    const sheet = fitCanvas(el, { onResize: () => this.refit() });
    super(sheet.ctx);
    this.el = el;
    this.opt = options;
    this.pad = options.pad ?? {};
    this.sheet = sheet;
    this.canvas = sheet.canvas;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', options.label ?? '這一課的圖');
    this.loop = createLoop({
      element: el,
      update: (dt) => this.players.forEach((fn) => fn(dt)),
      render: () => this.paint(),
    });
    this.offs.push(
      () => this.loop.destroy(),
      () => sheet.destroy(),
      onLight((part) => {
        this.lit = part;
        this.redraw();
      }),
    );
    // 手寫字體是後來才載好的，載好要重畫一次
    const again = () => this.redraw();
    document.fonts?.addEventListener('loadingdone', again);
    this.offs.push(() => document.fonts?.removeEventListener('loadingdone', again));
    this.listen();
    this.frame();
    // 不能馬上畫：draw 會用到 createPaper 之後才宣告的 grip
    this.redraw();
  }

  /* ---------------------------------------------- 版面 */

  /** 重算座標。改了 pad 或 view 之後叫 */
  refit(): void {
    this.frame();
    this.paint();
  }

  private frame(): void {
    const { width: w, height: h } = this.sheet;
    const view = typeof this.opt.view === 'function' ? this.opt.view({ w, h }) : this.opt.view;
    const side = marginOf(this.el);
    const { top = 24, right = 24, bottom = 24, left = 24 } = this.pad;
    this.fit(w, h, view, { top, bottom, left: left + side.left, right: right + side.right });
  }

  /** 換一個看的範圍，可以每一幀都叫（鏡頭移動、放大） */
  look(view: View): void {
    this.opt.view = view;
    this.frame();
    this.redraw();
  }

  /** 要求重畫，同一幀叫幾次都只畫一次 */
  redraw(): void {
    if (!this.loop.paused || this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.paint();
    });
  }

  private paint(): void {
    this.sheet.clear();
    this.begin();
    if (this.opt.grid) this.grid(this.opt.grid);
    this.opt.draw(this);
    for (const { place } of this.grips) place();
  }

  /* ---------------------------------------------- 動 */

  /** 每一步都叫（dt 固定 1/60 秒），回傳 false 就結束。回傳的函式可以提早停 */
  play(step: (dt: number, t: number) => boolean | void): () => void {
    let t = 0;
    const stop = () => {
      this.players.delete(run);
      if (!this.players.size) this.loop.pause();
      this.redraw();
    };
    const run = (dt: number) => {
      t += dt;
      if (step(dt, t) === false) stop();
    };
    this.players.add(run);
    this.loop.start();
    return stop;
  }

  /** 用 ms 毫秒從 0 走到 1。系統設了減少動態效果時直接到 1 */
  tween(ms: number, step: (k: number) => void, { ease: curve = ease.inOutCubic }: TweenOptions = {}): Promise<void> {
    return new Promise((done) => {
      if (reducedMotion() || ms <= 0) {
        step(1);
        this.redraw();
        return done();
      }
      this.play((_, t) => {
        const k = Math.min((t * 1000) / ms, 1);
        step(k >= 1 ? 1 : curve(k));
        if (k < 1) return;
        done();
        return false;
      });
    });
  }

  /**
   * 沒人碰的時候自己先演，一碰就停、換手。step 收到秒數。
   * 減少動態效果時只叫一次 step(still)，讓畫面停在好看的一格。
   */
  attract(step: (t: number) => void, still = 1): void {
    if (this.touched) return;
    if (reducedMotion()) return step(still);
    const stop = this.play((_, t) => step(t));
    this.onTouch(stop);
  }

  /** 第一次有人碰（拖、按方向鍵、點紙）時叫一次；已經碰過就立刻叫 */
  onTouch(fn: () => void): void {
    if (this.touched) fn();
    else this.wakers.push(fn);
  }

  /** 不是透過 grip 的操作（自己做的按鈕、手繪），也要叫這個來停掉示範 */
  touch(): void {
    if (this.touched) return;
    this.touched = true;
    this.el.dataset.touched = '';
    this.wakers.splice(0).forEach((fn) => fn());
  }

  /* ---------------------------------------------- 可以抓的點 */

  /**
   * 一個可以抓的點：黃色圓底，觸控範圍 48px，方向鍵也能移。
   * 它只負責被抓；點本身長什麼樣（箭頭、墨點）自己在 draw 裡畫。
   */
  grip(o: GripOptions): Grip {
    const lock = o.lock ?? ((p: Pt) => p);
    const step = o.step ?? 0.1;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'paper-grip';
    // 二維的點沒有完全對應的 role；slider 是報讀軟體唯一會唸數值、又放行方向鍵的
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', o.label);
    if (o.part) el.dataset.part = o.part;
    // 黃色圓底是另一個元素，墊在畫布底下，紅點才不會被染成橘色
    const blob = document.createElement('i');
    blob.className = 'paper-blob';
    this.el.append(el, blob);

    let held = false;
    const say = o.say ?? (([x, y]: Pt) => `${num(x)}, ${num(y)}`);
    const grip: Grip = {
      at: lock(o.at),
      el,
      get held() {
        return held;
      },
      put: (at) => {
        grip.at = lock(at);
        this.redraw();
      },
      show: (visible) => {
        el.hidden = !visible;
      },
      remove: () => {
        off();
        el.remove();
        blob.remove();
        this.grips.splice(this.grips.findIndex((g) => g.grip === grip), 1);
      },
    };
    const moved = (at: Pt) => {
      grip.at = lock(at);
      o.move?.(grip.at, grip);
      this.redraw();
    };

    // 記手指真正到的地方：被 lock 擋住之後往回拖，才不會要先走完多出來的那一段
    let raw: Pt = grip.at;
    const off = onDrag(el, {
      point: (e) => this.sheet.point(e),
      start: () => {
        this.touch();
        held = true;
        el.dataset.held = '';
        raw = grip.at;
        if (o.sound !== false) tap();
        if (o.part) light(o.part);
        o.start?.(grip);
      },
      move: (p) => {
        raw = [raw[0] + p.dx / this.ux, raw[1] - p.dy / this.uy];
        if (o.sound !== false) scratch(Math.hypot(p.dx, p.dy) / 14);
        moved(raw);
      },
      end: () => {
        held = false;
        delete el.dataset.held;
        if (o.part) light(null);
        o.end?.(grip.at, grip);
      },
    });
    el.addEventListener('keydown', (e) => {
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!dir) return;
      e.preventDefault();
      this.touch();
      const d = step * (e.shiftKey ? 10 : 1);
      moved([round(grip.at[0] + dir[0] * d), round(grip.at[1] + dir[1] * d)]);
      o.end?.(grip.at, grip);
    });

    let said = '';
    const place = () => {
      const [x, y] = this.px(grip.at);
      // 拖到紙外也要抓得回來
      el.style.translate = blob.style.translate = `${clamp(x, 0, this.w)}px ${clamp(y, 0, this.h)}px`;
      const now = say(grip.at);
      if (now === said) return;
      said = now;
      el.setAttribute('aria-valuenow', num(grip.at[0]).replace('−', '-'));
      el.setAttribute('aria-valuetext', now);
    };
    this.grips.push({ grip, place });
    place();
    return grip;
  }

  /* ---------------------------------------------- 滑過圖，公式亮 */

  private listen(): void {
    const abort = new AbortController();
    const { signal } = abort;
    this.offs.push(() => abort.abort());
    const at = (e: PointerEvent | MouseEvent): Pt => {
      const p = this.sheet.point(e);
      return [p.x, p.y];
    };
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const part = this.hit(at(e));
      this.canvas.style.cursor = part ? 'help' : '';
      light(part);
    }, { signal });
    this.canvas.addEventListener('pointerleave', () => light(null), { signal });
    this.canvas.addEventListener('click', (e) => {
      this.touch();
      const part = this.hit(at(e), 20);
      if (part) pin(part);
      else if (this.lit) pin(this.lit);
    }, { signal });
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.offs.forEach((fn) => fn());
    this.grips.slice().forEach(({ grip }) => grip.remove());
  }
}

export const createPaper = (target: string | HTMLElement, options: PaperOptions): Paper => new Paper(target, options);

/** 方向鍵走很多步之後不要變成 0.30000000000000004 */
const round = (v: number) => Number(v.toFixed(10));

/** 紙邊筆記蓋住紙的左邊或右邊多少 px。手機上筆記在紙的下面，就是 0 */
function marginOf(stage: HTMLElement): { left: number; right: number } {
  const margin = stage.closest('[data-sheet]')?.querySelector('[data-margin]');
  if (!margin) return { left: 0, right: 0 };
  const s = stage.getBoundingClientRect();
  const m = margin.getBoundingClientRect();
  if (!m.width || m.width > s.width * 0.6) return { left: 0, right: 0 };
  return m.left + m.width / 2 < s.left + s.width / 2
    ? { left: Math.max(m.right - s.left, 0), right: 0 }
    : { left: 0, right: Math.max(s.right - m.left, 0) };
}
