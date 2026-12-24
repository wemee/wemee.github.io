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
import { hold, light, onLight, pin } from './light';
import type { Pt } from './pen';
import { Plot, num, type Grid, type Pad, type View } from './plot';
import { scratch, tap } from './sounds';

export interface PaperOptions {
  /** 一定要看得到的範圍；給函式就能讓桌機、手機看不同的範圍 */
  view: View | ((size: { w: number; h: number }) => View);
  draw(p: Paper): void;
  grid?: Grid;
  /** 除了自動避開紙邊筆記以外，再留多少 px。桌機、手機要留的不一樣就給函式，紙的大小一變就會重問 */
  pad?: Pad | ((size: { w: number; h: number }) => Pad);
  /** 給看不到圖的人：這張圖畫的是什麼 */
  label?: string;
  /** 點圖上標了 part 的東西，公式會一直亮著。點下去另有意思（戳洞、下筆）的時候回傳 false，就不釘、釘著的也放掉 */
  pins?(): boolean;
}

/** 這一次是手在拖、按方向鍵，還是程式自己叫 put（剛建立的時候也算） */
export type By = 'drag' | 'key' | 'put';

export interface GripOptions {
  at: Pt;
  /** 報讀名稱，例如「紅箭頭的尖端」 */
  label: string;
  /** 每次移動之後 */
  move?(at: Pt, grip: Grip): void;
  start?(grip: Grip): void;
  end?(at: Pt, grip: Grip): void;
  /**
   * 限制能去哪裡：吸到格子、卡在曲線上、夾在範圍內。建立當下就會叫一次，只能用傳進來的 at。
   * 會吸住的地方要看 by：方向鍵一步走不出吸力的範圍，就永遠卡在那裡
   */
  lock?(at: Pt, by: By): Pt;
  /**
   * 方向鍵一次走多少（數學單位），按住 Shift 是十倍。
   * 不是「走一段距離」的（一次一個圓、順著圓轉、一次一塊布）給函式：dir 是 [±1, 0] 或 [0, ±1]，
   * Home、End 是 [∓∞, 0]，big 是有沒有按 Shift。回傳要去的地方；自己處理完了就不用回傳，move、end 也不會叫
   */
  step?: number | ((dir: Pt, big: boolean, grip: Grip) => Pt | void);
  /** 拖著的時候，圖和公式裡這個部分跟著亮 */
  part?: string;
  /** 報讀的數值；預設是座標 */
  say?(at: Pt): string;
  /** 抓的時候要不要出聲，預設要 */
  sound?: boolean;
}

export interface Grip {
  at: Pt;
  /** 手還在上面：正被拖著，或方向鍵移過、焦點還沒離開。自動的動作（回彈、跟隨）看到 true 就要讓開 */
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

/** 按在抓點旁邊這麼多 px 以內，也算抓到它 */
const REACH = 40;
/** 滑鼠靠近到這麼多 px，示範就停下來等 */
const NEAR = 80;
/** 從看到點在哪，到手指真的按下去，最慢大約這麼多毫秒。所以會動的點，剛剛待過的地方也算 */
const LAG = 600;

/** 一個抓點最近待過的地方（px），最後一個是現在 */
export class Trail {
  private spots: { t: number; at: Pt }[] = [];

  add(at: Pt, t: number): void {
    const last = this.spots[this.spots.length - 1];
    if (last && last.at[0] === at[0] && last.at[1] === at[1]) return;
    this.spots.push({ t, at });
    this.trim(t);
  }

  /** 離 p 最近的一次有多遠 */
  distance([x, y]: Pt, t: number): number {
    this.trim(t);
    return Math.min(...this.spots.map(({ at }) => Math.hypot(at[0] - x, at[1] - y)));
  }

  /** 下一個位置都已經是很久以前到的，這個就更久了 */
  private trim(t: number): void {
    while (this.spots.length > 1 && this.spots[1].t < t - LAG) this.spots.shift();
  }
}

export class Paper extends Plot {
  readonly el: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  /** 有沒有人碰過這張紙 */
  touched = false;
  /** 自動避開紙邊筆記之外，額外的留白；改了要 refit()。一開始給函式的，這裡是最近一次問到的 */
  pad: Pad;
  private readonly opt: PaperOptions;
  private readonly sheet: ReturnType<typeof fitCanvas>;
  private readonly loop: ReturnType<typeof createLoop>;
  private readonly players = new Set<(dt: number) => void>();
  private readonly grips: { grip: Grip; trail: Trail; place(): void }[] = [];
  /** 示範還在演 */
  private showing = false;
  /** 滑鼠就停在某個抓點旁邊 */
  private mouseNear = false;
  /** 抓點軌跡的時鐘（毫秒）。示範定住等手的時候它也停，等再久都還記得點剛剛在哪 */
  private clock = 0;
  private ticked = performance.now();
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
    this.pad = typeof options.pad === 'function' ? {} : (options.pad ?? {});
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
    if (typeof this.opt.pad === 'function') this.pad = this.opt.pad({ w, h });
    const { top = 24, right = 24, bottom = 24, left = 24 } = this.pad;
    this.covered = side.right;
    this.coveredLeft = side.left;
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
   * 滑鼠靠近抓點、或鍵盤停在抓點上時先定住，手離開再接著演，點才不會躲開手。
   * 減少動態效果時只叫一次 step(still)，讓畫面停在好看的一格。
   */
  attract(step: (t: number) => void, still = 1): void {
    if (this.touched) return;
    if (reducedMotion()) return step(still);
    this.showing = true;
    let t = 0;
    const stop = this.play((dt) => {
      if (!this.waiting) step((t += dt));
    });
    this.onTouch(() => {
      this.showing = false;
      stop();
    });
  }

  /** 示範定住了，在等手碰上來 */
  private get waiting(): boolean {
    return this.showing && (this.mouseNear || this.grips.some(({ grip }) => grip.el === document.activeElement));
  }

  private tick(): number {
    const now = performance.now();
    if (!this.waiting) this.clock += now - this.ticked;
    this.ticked = now;
    return this.clock;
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
   * 一個可以抓的點：黃色圓底，按在旁邊 40px 內也抓得到，方向鍵也能移。
   * 它只負責被抓；點本身長什麼樣（箭頭、墨點）自己在 draw 裡畫。
   */
  grip(o: GripOptions): Grip {
    const lock = o.lock ?? ((p: Pt) => p);
    const { step = 0.1 } = o;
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
      at: lock(o.at, 'put'),
      el,
      get held() {
        return held;
      },
      put: (at) => {
        grip.at = lock(at, 'put');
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
    const moved = (at: Pt, by: By) => {
      grip.at = lock(at, by);
      o.move?.(grip.at, grip);
      this.redraw();
    };

    // 記手指真正到的地方：被 lock 擋住之後往回拖，才不會要先走完多出來的那一段
    let raw: Pt = grip.at;
    const off = onDrag(el, {
      point: (e) => this.sheet.point(e),
      start: (p) => {
        this.touch();
        held = true;
        el.dataset.held = '';
        raw = grip.at;
        if (o.sound !== false) tap();
        if (o.part) hold(o.part);
        o.start?.(grip);
        // 按下去的時候點已經跑掉了（或在紙外）：讓它回到手底下，不要隔空拖
        const [x, y] = this.px(grip.at);
        if (Math.hypot(p.x - x, p.y - y) > REACH) moved((raw = this.inv([p.x, p.y])), 'drag');
      },
      move: (p) => {
        raw = [raw[0] + p.dx / this.ux, raw[1] - p.dy / this.uy];
        if (o.sound !== false) scratch(Math.hypot(p.dx, p.dy) / 14);
        moved(raw, 'drag');
      },
      end: () => {
        held = false;
        delete el.dataset.held;
        if (o.part) hold(null);
        o.end?.(grip.at, grip);
      },
    });
    el.addEventListener('keydown', (e) => {
      const ends = typeof step === 'function' && { Home: [-Infinity, 0], End: [Infinity, 0] }[e.key];
      const dir = ends || { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!dir) return;
      e.preventDefault();
      this.touch();
      held = true;
      const [dx, dy] = dir;
      let to: Pt | void;
      if (typeof step === 'function') to = step([dx, dy], e.shiftKey, grip);
      else {
        const d = step * (e.shiftKey ? 10 : 1);
        to = [round(grip.at[0] + dx * d), round(grip.at[1] + dy * d)];
      }
      if (!to) return;
      moved(to, 'key');
      o.end?.(grip.at, grip);
    });
    el.addEventListener('blur', () => {
      delete el.dataset.hand;
      if (!('held' in el.dataset)) held = false;
    });

    let said = '';
    const trail = new Trail();
    const place = () => {
      const [px, py] = this.px(grip.at);
      // 拖到紙外也要抓得回來
      const [x, y] = [clamp(px, 0, this.w), clamp(py, 0, this.h)];
      el.style.translate = blob.style.translate = `${x}px ${y}px`;
      trail.add([x, y], this.tick());
      const now = say(grip.at);
      if (now === said) return;
      said = now;
      el.setAttribute('aria-valuenow', num(grip.at[0]).replace('−', '-'));
      el.setAttribute('aria-valuetext', now);
    };
    this.grips.push({ grip, trail, place });
    // 和 draw 一樣等到下一幀：say 常常會用到這個抓點自己、或後面才宣告的東西
    this.redraw();
    return grip;
  }

  /** reach px 以內最近的抓點 */
  private near(p: Pt, reach: number): Grip | null {
    const now = this.tick();
    let best: Grip | null = null;
    for (const { grip, trail } of this.grips) {
      if (grip.el.hidden) continue;
      const d = trail.distance(p, now);
      if (d <= reach) [best, reach] = [grip, d];
    }
    return best;
  }

  /* ---------------------------------------------- 手靠近抓點；滑過圖，公式亮 */

  private listen(): void {
    const abort = new AbortController();
    const { signal } = abort;
    this.offs.push(() => abort.abort());
    const at = (e: PointerEvent | MouseEvent): Pt => {
      const p = this.sheet.point(e);
      return [p.x, p.y];
    };
    this.el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || e.buttons) return;
      this.mouseNear = !!this.near(at(e), NEAR);
      const grip = this.near(at(e), REACH);
      for (const g of this.grips) g.grip.el.toggleAttribute('data-near', g.grip === grip);
    }, { signal });
    this.el.addEventListener('pointerleave', () => {
      this.mouseNear = false;
      for (const { grip } of this.grips) grip.el.removeAttribute('data-near');
    }, { signal });

    // 沒按準、或點剛好跑掉：轉交給最近的抓點，之後的移動就由它接手
    let handed = false;
    const hand = (e: PointerEvent, to: Grip | null) => {
      if (to) to.el.dispatchEvent(new PointerEvent('pointerdown', e));
      // 轉交的那一下自己也會經過下面的 capture，所以最後才記
      handed = !!to;
      if (!to) return;
      // 程式叫的 focus，瀏覽器會當成鍵盤選到的，畫一個大紅圈。標起來，等真的按鍵盤才畫
      to.el.dataset.hand = '';
      to.el.focus({ preventScroll: true });
    };
    this.canvas.addEventListener('pointerdown', (e) => hand(e, e.button ? null : this.near(at(e), REACH)), { signal });
    // 有些課自己先攔走方向鍵，所以在外層聽
    this.el.addEventListener('keydown', (e) => delete (e.target as HTMLElement).dataset.hand, { signal, capture: true });
    // 抓點挨得很近的時候，48px 的按鈕會蓋到隔壁：按到的是上面那一顆，但離手最近的才算
    this.el.addEventListener('pointerdown', (e) => {
      const over = this.grips.find(({ grip }) => grip.el === e.target);
      if (!over) return;
      const near = e.button ? null : this.near(at(e), REACH);
      if (!near || near === over.grip) return void (handed = false);
      e.stopPropagation();
      hand(e, near);
    }, { signal, capture: true });
    // 手機不要捲頁；滑鼠不要把焦點搶回來
    for (const type of ['touchstart', 'mousedown'] as const)
      this.el.addEventListener(type, (e) => {
        const mine = e.target === this.canvas || this.grips.some(({ grip }) => grip.el === e.target);
        if (handed && mine && e.cancelable) e.preventDefault();
      }, { signal, passive: false, capture: true });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const part = this.hit(at(e));
      this.canvas.style.cursor = this.near(at(e), REACH) ? 'grab' : part ? 'help' : '';
      light(part);
    }, { signal });
    this.canvas.addEventListener('pointerleave', () => light(null), { signal });
    this.canvas.addEventListener('click', (e) => {
      this.touch();
      if (this.opt.pins?.() === false) return pin(null);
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
export function marginOf(stage: HTMLElement): { left: number; right: number } {
  const margin = stage.closest('[data-sheet]')?.querySelector('[data-margin]');
  if (!margin) return { left: 0, right: 0 };
  const s = stage.getBoundingClientRect();
  const m = margin.getBoundingClientRect();
  if (!m.width || m.width > s.width * 0.6) return { left: 0, right: 0 };
  return m.left + m.width / 2 < s.left + s.width / 2
    ? { left: Math.max(m.right - s.left, 0), right: 0 }
    : { left: 0, right: Math.max(s.right - m.left, 0) };
}
