/**
 * 示波器：深綠黑的螢幕，用自己的座標畫線，有輝光、餘輝，也可以讓訪客用手指畫。
 *   const crt = scope('crt', { x: [0, 10], y: [-1, 1], persist: 0.4 });
 *   crt.draw((beam, dt) => { beam.fn((x) => Math.sin(x - t)); beam.dot(3, 0.2); });   // 每一幀叫一次
 *   const guess = crt.sketch({ onChange: () => bet.arm() });                          // 用手指畫一條線
 *   crt.power = false;                                                               // 縮成一點熄掉
 */
import { fitCanvas, type Point } from '@/lib/kit/canvas';
import { onDrag } from '@/lib/kit/input';
import { createLoop, type Loop } from '@/lib/kit/loop';
import { damp, reducedMotion } from '@/lib/kit/juice';
import { find } from './dom';
import { curveLabelSpot, flagSpot, keepInside, lineBoxes, type Box, type Glass } from './glass';
import { BEAM, GLASS, GUESS, glowDot, glowStroke, graticule, tube } from './phosphor';
import { drag, flat, isLine, join, lift, press, type Drawn, type Tip } from './sketch';

type Range = [number, number];
const MONO = "'B612 Mono', ui-monospace, Menlo, 'PingFang TC', 'Microsoft JhengHei', monospace";
type Curve = ArrayLike<number>;

export interface TraceStyle {
  color?: string;
  /** 線寬，CSS px，預設 2.2 */
  width?: number;
  /** 虛線，例如 [6, 6] */
  dash?: number[];
  alpha?: number;
}

/** 電子束：座標都是 scope 設定的 x、y 範圍 */
export interface Beam {
  /** 直接拿 canvas 用時的換算 */
  readonly g: CanvasRenderingContext2D;
  readonly width: number;
  readonly height: number;
  px(x: number): number;
  py(y: number): number;
  /** ys 平均分布在整個 x 範圍；要自己給 x 就傳第三個參數 */
  line(ys: Curve, style?: TraceStyle, xs?: Curve): void;
  /** 畫函式，自動取夠密的點 */
  fn(f: (x: number) => number, style?: TraceStyle): void;
  segment(x1: number, y1: number, x2: number, y2: number, style?: TraceStyle): void;
  /** r 是 CSS px */
  dot(x: number, y: number, r?: number, style?: TraceStyle): void;
  /** 螢幕上的字。anchor 是字的哪一邊對準 x。靠邊時會自己往裡讓，不會被圓框切到；x、y 在螢幕外就不管它 */
  text(text: string, x: number, y: number, style?: { color?: string; /** CSS px，不給就照螢幕寬度 */ size?: number; anchor?: CanvasTextAlign }): void;
}

export interface ScopeOptions {
  x?: Range;
  y?: Range;
  /** 刻度格 [幾欄, 幾列]；false 就不畫 */
  grid?: [number, number] | false;
  /** 餘輝：亮線剩一成要幾秒。0 就是每一幀清乾淨 */
  persist?: number;
  /** 一開始有沒有開機，預設開著（會先演開機） */
  on?: boolean;
  /** 沒人用時報讀的一句話：現在螢幕上是什麼 */
  label?: string;
}

export interface Sketch {
  /**
   * 畫好的線，高度平均分布在 x 範圍。還沒畫、或還沒畫過半個螢幕都是 null。
   * 真的畫到的是 values.from～values.to（索引）；兩端沒畫到的沿用最近的高度，螢幕上不畫、compare() 也不比
   */
  readonly values: Drawn | null;
  /** 鎖住就不能再畫，手機也恢復可以捲頁 */
  locked: boolean;
  clear(): void;
}

export interface Marker {
  /** 旗子插在哪；還沒插是 null */
  readonly at: number | null;
  locked: boolean;
  clear(): void;
}

export interface Scope {
  /** 每一幀：畫會留下餘輝的東西。dt 是秒 */
  draw(paint: (beam: Beam, dt: number) => void): void;
  /** 每一幀：畫在最上面、不留餘輝的東西（標記、文字） */
  overlay(paint: (beam: Beam, dt: number) => void): void;
  /** 把餘輝也擦掉 */
  wipe(): void;
  /** 換座標範圍 */
  range(x: Range, y: Range): void;
  power: boolean;
  /** 訪客用手指畫一條「我猜長這樣」。start 是鍵盤的起點：先有一條這麼高的平線，再用方向鍵抬 */
  sketch(options?: { points?: number; start?: number; label?: string; onChange?(values: Drawn): void }): Sketch;
  /** 訪客插一支旗子「我猜在這裡」，可以左右拖 */
  marker(options?: { label?: string; step?: number; onChange?(x: number): void }): Marker;
  readonly loop: Loop;
  readonly el: HTMLElement;
}

export function scope(target: string | HTMLElement, options: ScopeOptions = {}): Scope {
  const el = find(target);
  const { grid = [10, 8], persist = 0.25, label } = options;
  let [x0, x1] = options.x ?? [0, 1];
  let [y0, y1] = options.y ?? [0, 1];
  let on = options.on ?? true;
  let warm = 0;
  let owedFade = 0;
  const still = reducedMotion();
  if (still && on) warm = 1;
  if (label) el.setAttribute('aria-label', label);

  const paints: ((beam: Beam, dt: number) => void)[] = [];
  const overlays: ((beam: Beam, dt: number) => void)[] = [];
  // 訪客的下注分兩層：線墊在課程的字下面，名字最後才放，才知道要避開哪些字
  const guesses: ((beam: Beam, dt: number) => void)[] = [];
  const names: ((beam: Beam, dt: number) => void)[] = [];
  /** 這一幀寫了哪些字、量出來的線經過哪裡：「我猜」和旗子要躲開它們 */
  const written: Box[] = [];

  // now 是這一幀的線，trail 是淡掉中的餘輝；兩張都是黑底，用 lighten 取比較亮的那個。
  // 直接疊加的話，停在原地的線會一幀一幀越疊越亮，最後變成一條白色粗線
  const now = document.createElement('canvas');
  const ng = now.getContext('2d', { alpha: false })!;
  const trail = document.createElement('canvas');
  const tg = trail.getContext('2d', { alpha: false })!;
  const view = fitCanvas(el, { onResize: () => { resize(); loop.step(0); } });
  const { ctx } = view;
  const resize = () => {
    for (const layer of [now, trail]) {
      layer.width = view.canvas.width;
      layer.height = view.canvas.height;
    }
    ng.setTransform(ctx.getTransform());
  };
  resize();

  const glass = (): Glass => ({ w: view.width, h: view.height, round: el.dataset.shape === 'round' });
  /** 螢幕上的字多大：手機 14px，寬螢幕跟著放大一點 */
  const fontSize = () => Math.min(20, Math.max(14, view.width / 45));
  /** 字底下先描一圈玻璃的顏色，壓到線也讀得出來 */
  const write = (g: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) => {
    g.lineJoin = 'round';
    g.lineWidth = 5;
    g.strokeStyle = GLASS;
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
  };

  const px = (x: number) => ((x - x0) / (x1 - x0)) * view.width;
  const py = (y: number) => (1 - (y - y0) / (y1 - y0)) * view.height;
  /** mine：畫訪客自己的線用的。名字本來就貼著那條線走，不必記 */
  const beamOn = (g: CanvasRenderingContext2D, mine = false): Beam => {
    const stroke = (path: () => void, s: TraceStyle = {}) => {
      g.save();
      g.globalAlpha = s.alpha ?? 1;
      if (s.dash) g.setLineDash(s.dash);
      glowStroke(g, path, s.color ?? BEAM, s.width ?? 2.2);
      g.restore();
    };
    return {
      g,
      get width() { return view.width; },
      get height() { return view.height; },
      px,
      py,
      line(ys, style, xs) {
        const n = ys.length;
        const sx = Array.from({ length: n }, (_, i) => px(xs ? xs[i] : x0 + ((x1 - x0) * i) / (n - 1)));
        const sy = Array.from(ys, py);
        stroke(() => sx.forEach((x, i) => g.lineTo(x, sy[i])), style);
        if (!mine && names.length) written.push(...lineBoxes(glass(), sx, sy));
      },
      fn(f, style) {
        const n = Math.max(2, Math.ceil(view.width / 2));
        stroke(() => {
          for (let i = 0; i <= n; i++) {
            const x = x0 + ((x1 - x0) * i) / n;
            g.lineTo(px(x), py(f(x)));
          }
        }, style);
      },
      segment(ax, ay, bx, by, style) {
        stroke(() => {
          g.moveTo(px(ax), py(ay));
          g.lineTo(px(bx), py(by));
        }, style);
      },
      dot(x, y, r = 4, s = {}) {
        g.save();
        g.globalAlpha = s.alpha ?? 1;
        glowDot(g, px(x), py(y), r, s.color);
        g.restore();
      },
      text(text, x, y, s = {}) {
        const size = s.size ?? fontSize();
        const anchor = s.anchor ?? 'left';
        g.save();
        g.font = `${size}px ${MONO}`;
        g.textBaseline = 'middle';
        const w = g.measureText(text).width;
        let at = { x: px(x) - (anchor === 'center' ? w / 2 : anchor === 'right' || anchor === 'end' ? w : 0), y: py(y) - size * 0.6, w, h: size * 1.2 };
        const seen = px(x) >= 0 && px(x) <= view.width && py(y) >= 0 && py(y) <= view.height;
        if (seen) written.push((at = keepInside(glass(), at)));
        write(g, text, at.x, at.y + size * 0.6, s.color ?? BEAM);
        g.restore();
      },
    };
  };
  const beam = beamOn(ng);
  const topBeam = beamOn(ctx);
  const handBeam = beamOn(ctx, true);

  const black = (g: CanvasRenderingContext2D, alpha: number) => {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = `rgb(0 0 0 / ${alpha})`;
    g.fillRect(0, 0, now.width, now.height);
    g.restore();
  };
  const trace = (dt: number) => {
    // 8 位元的顏色淡太少會卡在同一個數字，所以攢到一成才淡一次；最後幾階還是會因為四捨五入卡住，
    // 再整片扣掉 1 階（先墊到 1 再減 1，不會變成負的），才不會留下擦不掉的鬼影
    owedFade += dt;
    const amount = persist > 0 ? 1 - 0.1 ** (owedFade / persist) : 1;
    if (amount >= 0.1) {
      owedFade = 0;
      black(tg, amount);
      for (const op of ['lighten', 'difference'] as const) {
        tg.globalCompositeOperation = op;
        tg.fillStyle = '#010101';
        tg.fillRect(0, 0, trail.width, trail.height);
      }
      tg.globalCompositeOperation = 'source-over';
    }
    black(ng, 1);
    for (const paint of paints) paint(beam, dt);
    tg.globalCompositeOperation = 'lighten';
    tg.drawImage(now, 0, 0);
    tg.globalCompositeOperation = 'source-over';
  };

  const loop = createLoop({
    element: el,
    update() {},
    render(_, dt) {
      const w = view.width;
      const h = view.height;
      const goal = on ? 1 : 0;
      warm = still ? goal : on ? Math.min(1, warm + dt / 0.55) : Math.max(0, warm - dt / 0.3);
      written.length = 0;
      if (warm > 0) trace(dt);

      view.clear(GLASS);
      tube(ctx, { x: 0, y: 0, w, h }, warm, () => {
        if (grid) graticule(ctx, 0, 0, w, h, grid[0], grid[1]);
        ctx.save();
        ctx.setTransform(ctx.getTransform().scale(w / trail.width, h / trail.height));
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(trail, 0, 0);
        ctx.restore();
        for (const paint of guesses) paint(handBeam, dt);
        for (const layer of [overlays, names]) for (const paint of layer) paint(topBeam, dt);
      });
      // 關到全黑就不用再畫了
      if (!on && warm === 0) loop.pause();
    },
  });
  loop.start();

  /** 手指要從螢幕最左邊畫起，常常落在框上，所以框也接得到；座標會收進螢幕裡 */
  const grip = el.closest<HTMLElement>('.bezel') ?? el;
  /** 正在用鍵盤操作才畫游標 */
  let keyed = false;
  grip.addEventListener('pointerdown', () => (keyed = false));
  /** 拖曳與方向鍵共用：焦點在螢幕上時才吃按鍵 */
  const arrows = (hint: string, move: (dx: number, dy: number, big: boolean) => void, active: () => boolean) => {
    el.tabIndex = 0;
    el.setAttribute('role', 'application');
    el.setAttribute('aria-label', `${label ? `${label}。` : ''}${hint}`);
    el.addEventListener('keydown', (event) => {
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
      if (!by || !active()) return;
      event.preventDefault();
      keyed = true;
      move(by[0], by[1], event.shiftKey);
    });
  };
  const world = (p: Point) => ({
    x: x0 + (p.x / view.width) * (x1 - x0),
    y: y0 + (1 - p.y / view.height) * (y1 - y0),
  });

  const api: Scope = {
    el,
    loop,
    draw: (paint) => void paints.push(paint),
    overlay: (paint) => void overlays.push(paint),
    wipe: () => black(tg, 1),
    range(x, y) {
      [x0, x1] = x;
      [y0, y1] = y;
      api.wipe();
    },
    get power() {
      return on;
    },
    set power(next) {
      on = next;
      loop.start();
      el.dispatchEvent(new CustomEvent('ph-power', { detail: next, bubbles: true }));
    },

    sketch({ points = 96, start = 0, label: name = '我猜', onChange } = {}) {
      const inside = (y: number) => Math.min(Math.max(y, Math.min(y0, y1)), Math.max(y0, y1));
      const tall = () => Math.abs(y1 - y0);
      /** 放好的線，和正在畫的這一筆 */
      let line: Drawn | null = null;
      let stroke: Drawn | null = null;
      let last: Tip = { at: 0, y: 0 };
      let locked = false;
      let cursor = Math.floor(points / 2);
      const ready = () => (line && isLine(line) ? line : null);
      const tipOf = (p: Point): Tip => ({ at: Math.min(1, Math.max(0, p.x / view.width)) * (points - 1), y: inside(world(p).y) });
      onDrag(grip, {
        point: view.point,
        start(p) {
          if (locked || !on) return false;
          last = tipOf(p);
          cursor = Math.round(last.at);
          stroke = press(points, last);
        },
        move(p) {
          if (!stroke) return;
          const now = tipOf(p);
          stroke = drag(stroke, last, now);
          last = now;
          cursor = Math.round(now.at);
        },
        end() {
          if (!stroke) return;
          const before = line;
          line = join(line, stroke, tall() * 0.12);
          stroke = null;
          if (line !== before && ready()) onChange?.(line);
        },
      });
      arrows('用左右鍵選位置、上下鍵改高低，按住 Shift 一次改多一點', (dx, dy, big) => {
        line ??= flat(points, inside(start));
        cursor = Math.min(points - 1, Math.max(0, cursor + dx * (big ? 8 : 1)));
        if (!dy) return;
        line = lift(line, cursor, (tall() / (big ? 8 : 40)) * dy, inside(-Infinity), inside(Infinity));
        if (ready()) onChange?.(line);
      }, () => !locked && on);

      const stretch = (beam: Beam, d: Drawn, style: TraceStyle) => {
        const at = (i: number) => x0 + ((x1 - x0) * i) / (points - 1);
        if (d.from === d.to) return beam.dot(at(d.from), d[d.from], 3, style);
        const ys = d.subarray(d.from, d.to + 1);
        beam.line(ys, style, ys.map((_, k) => at(d.from + k)));
      };
      guesses.push((beam) => {
        // 重畫的時候舊的先暗下去，放手才知道哪些還留著
        if (line) stretch(beam, line, { color: GUESS, width: 2.6, alpha: stroke ? 0.35 : 1 });
        if (stroke) stretch(beam, stroke, { color: GUESS, width: 2.6 });
        if (line && keyed && document.activeElement === el && !locked) beam.dot(x0 + ((x1 - x0) * cursor) / (points - 1), line[cursor], 5, { color: '#fff' });
      });
      // 名字跟著線走，但不壓在線上，也不蓋住課程寫的字；線一變它就滑到新的位置
      let spot: { x: number; y: number } | null = null;
      names.push(({ g }, dt) => {
        const d = stroke ?? line;
        if (!d) return void (spot = null);
        const text = stroke || isLine(d) ? name : '再畫長一點';
        g.save();
        const size = fontSize();
        g.font = `700 ${size}px ${MONO}`;
        g.textBaseline = 'middle';
        const to = curveLabelSpot(glass(), d.map(py), g.measureText(text).width, size * 1.3, { from: d.from, to: d.to, avoid: written });
        spot = spot && dt > 0 ? { x: damp(spot.x, to.x, 14, dt), y: damp(spot.y, to.y, 14, dt) } : to;
        write(g, text, spot.x, spot.y + size * 0.65, GUESS);
        g.restore();
        written.push(to);
      });
      return {
        get values() { return ready(); },
        get locked() { return locked; },
        set locked(v) { locked = v; },
        clear() { line = stroke = null; },
      };
    },

    marker({ label: name = '我猜在這', step, onChange } = {}) {
      let at: number | null = null;
      let shown = 0;
      let locked = false;
      const put = (x: number) => {
        const v = Math.min(Math.max(step ? Math.round(x / step) * step : x, Math.min(x0, x1)), Math.max(x0, x1));
        if (at === null) shown = v;
        at = v;
      };
      onDrag(grip, {
        point: view.point,
        start(p) {
          if (locked || !on) return false;
          put(world(p).x);
        },
        move: (p) => put(world(p).x),
        end: () => onChange?.(at!),
      });
      arrows('用左右鍵移動旗子，按住 Shift 移快一點', (dx, _, big) => {
        put((at ?? (x0 + x1) / 2) + (dx * (x1 - x0) * (big ? 0.1 : 0.01)));
        onChange?.(at!);
      }, () => !locked && on);
      guesses.push((beam, dt) => {
        if (at === null) return;
        shown = damp(shown, at, 22, dt);
        beam.segment(shown, y0, shown, y1, { color: GUESS, width: 2 });
      });
      /** 為了讓開字往下滑了多少 */
      let slid = 0;
      names.push(({ g }, dt) => {
        if (at === null) return;
        g.save();
        const size = fontSize();
        g.font = `700 ${size}px ${MONO}`;
        g.textBaseline = 'middle';
        const pole = px(shown);
        const w = g.measureText(name).width + 18;
        const flag = flagSpot(glass(), pole, w, size + 12);
        const dodge = flagSpot(glass(), pole, w, size + 12, written).y - flag.y;
        slid = dt > 0 ? damp(slid, dodge, 18, dt) : dodge;
        flag.y += slid;
        g.fillStyle = GUESS;
        g.beginPath();
        g.rect(flag.x, flag.y, flag.w, flag.h);
        // 桿子太靠邊時旗面往裡讓，中間用一個尖角連著，看得出指哪裡
        const near = pole < flag.x ? flag.x : pole > flag.x + flag.w ? flag.x + flag.w : null;
        if (near !== null) {
          g.moveTo(near, flag.y + 4);
          g.lineTo(pole, flag.y + flag.h / 2);
          g.lineTo(near, flag.y + flag.h - 4);
        }
        g.fill();
        g.fillStyle = '#1d1400';
        g.fillText(name, flag.x + 9, flag.y + flag.h / 2 + 1);
        g.restore();
        written.push(flag);
      });
      return {
        get at() { return at; },
        get locked() { return locked; },
        set locked(v) { locked = v; },
        clear() { at = null; },
      };
    },
  };
  return api;
}
