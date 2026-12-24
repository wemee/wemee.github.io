/**
 * 一張活的地圖：印好的底圖、會流動的電波、可以拖的人和天線。
 *
 *   const map = createMap(document.querySelector('#map')!, {
 *     waves: (ctx, view, time) => drawWaves(ctx, view, field, { time }),   // 橘色電波層（色彩增值，等高線透得出來）
 *     draw: (ctx, view, time) => {…},                                      // 其他自己畫的東西，蓋在電波上面
 *   });
 *   const you = map.marker({ at: PLACES.you, icon: 'hiker', label: '你', drag: true, onMove: (spot) => (field = coverage(spot)) });
 *
 * 容器要有大小（RfLayout 的 .rf-map 已經有）。放在 RfLayout 的 left、right slot 裡的東西都算面板：
 * 鏡頭會避開、人走不進去、地名和標籤被切到會換邊。別的東西要算面板就加 data-over。
 */
import { fitCanvas, type FittedCanvas } from '@/lib/kit/canvas';
import { onDrag } from '@/lib/kit/input';
import { ease, reducedMotion } from '@/lib/kit/juice';
import { createLoop, type Loop } from '@/lib/kit/loop';
import { drawBasemap, labelPlan, type BasemapOptions } from './basemap';
import { iconSvg, ICONS, type IconName } from './icons';
import { PLACES, ROUTE } from './places';
import { gridRef, heightAt, WORLD, type Spot } from './terrain';
import { bodyBox, frameClear, isHidden, mixView, stepOut, toSpot, touches, toX, toY, type Box, type Pad, type View } from './view';

type Paint = (ctx: CanvasRenderingContext2D, view: View, time: number) => void;

export interface MapOptions {
  /** 一定要看得到的點，預設是整條路線 */
  see?: Spot[];
  /** 最多放大到一公里幾 px，預設不限 */
  maxScale?: number;
  /** 蓋在地圖上的面板。預設是 RfLayout 兩側的每一塊，加上所有帶 data-over 的元素 */
  over?: Element[];
  /** 另外要留的邊，px */
  pad?: Pad;
  basemap?: BasemapOptions;
  waves?: Paint;
  draw?: Paint;
  /** 固定 60Hz 的更新，做動畫邏輯用 */
  tick?(dt: number): void;
  onView?(view: View): void;
  /** 地圖捲出畫面或分頁切走時收到 false，回來收到 true。持續的聲音要在這裡停 */
  onVisible?(visible: boolean): void;
}

export interface MarkerOptions {
  at: Spot;
  icon: IconName | 'dot';
  /** 給螢幕閱讀器的名字，也是預設的標籤 */
  label: string;
  /** 顯示在旁邊的字；預設不顯示 */
  tag?: string;
  /** 圖示高度 px，預設 58 */
  size?: number;
  drag?: boolean;
  /** 拖到哪裡都先經過這裡，用來限制只能走在稜線上之類的。面板的邊會先擋，再交給它 */
  limit?(spot: Spot): Spot;
  /** done 是放手的那一次 */
  onMove?(spot: Spot, done: boolean): void;
  onPress?(): void;
}

export interface Marker {
  readonly el: HTMLElement;
  at: Spot;
  /** 有人正在拖它 */
  readonly held: boolean;
  /** 走過去；ms 不給就直接到 */
  moveTo(spot: Spot, ms?: number): void;
  tag(text: string): void;
  remove(): void;
}

/** 地圖自己記的那一份 */
interface Figure {
  readonly at: Spot;
  readonly held: boolean;
  readonly drag: boolean;
  readonly size: number;
  /** 鏡頭動了，跟過去 */
  place(): void;
  /** 面板搬家或字體到了，標籤重新量過 */
  fit(): void;
}

export interface RfMap {
  readonly view: View;
  readonly loop: Loop;
  readonly el: HTMLElement;
  marker(options: MarkerOptions): Marker;
  /** 鏡頭飛到能看到這些點的地方；ms 預設 900 */
  look(see: Spot[], options?: { ms?: number; maxScale?: number }): void;
  /** 滑鼠或觸控事件在地圖上的哪裡 */
  spot(event: { clientX: number; clientY: number }): Spot;
  /** 沒人碰的時候自己表演：每一步叫一次，t 是秒。碰到第一個控制項就永遠停；使用者關掉動態效果時不會叫 */
  attract(step: (t: number) => void): void;
  /** 還沒有人碰過這一頁的任何控制項 */
  readonly untouched: boolean;
  /** 重畫。平常每幀都會畫；使用者關掉動態效果時，資料變了要自己叫 */
  touch(): void;
  /** 底圖設定變了（例如換等高線間距） */
  repaint(basemap?: BasemapOptions): void;
  destroy(): void;
}

/** 人站在點上面，頭頂要留的高度，px */
const HEAD = 78;

export const ROUTE_SPOTS: Spot[] = ROUTE.map((id) => PLACES[id]);

export function createMap(el: HTMLElement, options: MapOptions = {}): RfMap {
  const { pad = {}, over = [...document.querySelectorAll('.rf-left > *, .rf-right > *, [data-over]')] } = options;
  let { see = ROUTE_SPOTS, maxScale = Infinity, basemap = {} } = options;
  el.classList.add('rf-map');
  const still = reducedMotion();
  const markers = new Set<Figure>();
  let time = 0;
  let dirty = true;
  let flight: { from: View; to: View; t: number; ms: number } | null = null;
  /** 底圖是用哪個鏡頭畫的；飛的時候先把舊圖拉伸頂著，到了再重畫 */
  let painted: View;
  let view: View;
  /** 讓位給面板之前的鏡頭；面板收掉就回去 */
  let before: View | null = null;
  /** 底圖上印了哪些地名、印在哪邊 */
  let names = '';
  let reprint = 0;

  const layer = (name: string, maxDpr: number): FittedCanvas => {
    const canvas = document.createElement('canvas');
    canvas.className = `rf-layer rf-${name}`;
    el.append(canvas);
    return fitCanvas(canvas, { maxDpr, onResize: name === 'base' ? resized : again });
  };
  const base = layer('base', 2);
  // 電波每幀都要重畫整張，解析度降一點看不出來，手機省很多電
  const waves = layer('waves', 1.5);
  const top = layer('top', 2);
  const marks = document.createElement('div');
  marks.className = 'rf-marks';
  el.append(marks);

  let panels: Box[] = [];
  function measure() {
    const box = el.getBoundingClientRect();
    const page = { left: 0, top: 0, right: box.width, bottom: box.height };
    panels = over
      .map((item) => item.getBoundingClientRect())
      .filter((r) => r.width && r.height)
      // 面板的外框畫在它的尺寸外面，多算 6px
      .map((r) => ({ left: r.left - box.left - 6, top: r.top - box.top - 6, right: r.right - box.left + 6, bottom: r.bottom - box.top + 6 }))
      .filter((r) => touches(r, page));
  }
  /** 拖得動的人也要留在畫面上，除非鏡頭本來就沒在看他 */
  const wanted = () => [...see, ...[...markers].filter((m) => m.drag && painted && !isHidden(view, m.at, [])).map((m) => m.at)];
  const aim = (spots: Spot[]) => {
    // 地圖矮的時候邊也留少一點，省下來給山
    const k = base.height < 420 ? 0.75 : 1;
    const room = { top: (pad.top ?? 0) + HEAD * k, right: (pad.right ?? 0) + 44 * k, bottom: (pad.bottom ?? 0) + 34 * k, left: (pad.left ?? 0) + 44 * k };
    return frameClear(spots, base.width, base.height, panels, room, maxScale);
  };
  const print = (): BasemapOptions => ({ panels, crowd: [...markers].map((m) => bodyBox(toX(view, m.at.x), toY(view, m.at.y), m.size)), ...basemap });

  function paintBase() {
    painted = view;
    base.canvas.style.transform = '';
    base.clear();
    const options = print();
    names = JSON.stringify(labelPlan(view, options));
    drawBasemap(base.ctx, view, { ratio: base.canvas.width / Math.max(1, base.width), ...options });
  }
  function setView(next: View) {
    view = next;
    const k = view.scale / painted.scale;
    base.canvas.style.transform = view === painted ? '' : `translate(${toX(view, painted.cx) - (painted.width / 2) * k}px, ${toY(view, painted.cy) - (painted.height / 2) * k}px) scale(${k})`;
    for (const m of markers) m.place();
    dirty = true;
    options.onView?.(view);
  }
  function again() {
    dirty = true;
    loop.step(0);
  }
  function resized() {
    if (!base.width) return;
    flight = before = null;
    measure();
    view = painted = aim(wanted());
    paintBase();
    setView(view);
    loop.step(0);
  }
  function fly(to: View, ms: number) {
    if (ms && !still) {
      flight = { from: view, to, t: 0, ms };
      return;
    }
    flight = null;
    view = to;
    paintBase();
    setView(to);
  }
  /** 面板長出來、變大、搬家：蓋到人就讓開，切到地名就重印 */
  function rearranged() {
    if (!base.width) return;
    measure();
    for (const m of markers) m.fit();
    clearTimeout(reprint);
    if (flight) return;
    // 手上還抓著人就先不動鏡頭；重印一次要一百毫秒，也等手停下來
    reprint = window.setTimeout(() => {
      if ([...markers].some((m) => m.held)) return rearranged();
      if (flight) return;
      const spots = wanted();
      const blocked = (v: View) => spots.some((s) => isHidden(v, s, panels));
      if (before && !blocked(before)) {
        const back = before;
        before = null;
        return fly(back, 700);
      }
      if (blocked(view)) {
        const to = aim(spots);
        // 真的沒地方讓就算了，不要一直飛
        if (Math.hypot(toX(view, to.cx) - view.width / 2, toY(view, to.cy) - view.height / 2) > 4 || Math.abs(to.scale / view.scale - 1) > 0.01) {
          before ??= view;
          return fly(to, 700);
        }
      }
      if (names !== JSON.stringify(labelPlan(view, print()))) paintBase();
    }, 200);
  }

  base.canvas.style.transformOrigin = '0 0';
  measure();
  view = aim(see);
  paintBase();
  const watch = new ResizeObserver(rearranged);
  over.forEach((item) => watch.observe(item));

  // 捲頁時滑過地圖不算碰，要真的動到東西才算
  let untouched = true;
  let show: ((t: number) => void) | null = null;
  const abort = new AbortController();
  const page = el.closest('.rf-page') ?? el;
  for (const type of ['pointerdown', 'keydown', 'wheel'] as const) {
    page.addEventListener(type, (e) => (e.target as Element).closest('button, a, [role=slider], input, select') && (untouched = false), { capture: true, passive: true, signal: abort.signal });
  }

  const loop = createLoop({
    element: el,
    onVisible: options.onVisible,
    update(dt) {
      if (!still) time += dt;
      if (untouched && !still) show?.(time);
      options.tick?.(dt);
      if (!flight) return;
      flight.t += (dt * 1000) / flight.ms;
      const done = flight.t >= 1;
      setView(done ? flight.to : mixView(flight.from, flight.to, ease.inOutCubic(flight.t)));
      if (done) {
        flight = null;
        paintBase();
        rearranged();
      }
    },
    render() {
      if (still && !dirty) return;
      dirty = false;
      if (options.waves) {
        waves.clear();
        // 電波只印在圖裡，不印到圖廓的白邊上
        waves.ctx.save();
        waves.ctx.beginPath();
        waves.ctx.rect(toX(view, 0), toY(view, 0), WORLD.width * view.scale, WORLD.height * view.scale);
        waves.ctx.clip();
        options.waves(waves.ctx, view, time);
        waves.ctx.restore();
      }
      if (options.draw) {
        top.clear();
        options.draw(top.ctx, view, time);
      }
    },
  });
  // 地名用的字型晚一點才到，到了再重印一次
  document.fonts?.load("16px 'Chocolate Classical Sans'", '歸零山').then((got) => {
    if (!got.length) return;
    if (!flight) paintBase();
    rearranged();
  });
  loop.start();
  setView(view);

  const map: RfMap = {
    get view() {
      return view;
    },
    loop,
    el,
    marker(o) {
      const node: HTMLElement = document.createElement(o.drag || o.onPress ? 'button' : 'div');
      if (node instanceof HTMLButtonElement) node.type = 'button';
      node.className = `rf-mark is-${o.icon}${o.drag ? ' can-drag' : ''}`;
      const size = o.size ?? 58;
      node.style.setProperty('--size', `${size}px`);
      node.innerHTML = `${o.icon in ICONS ? iconSvg(o.icon as IconName) : '<i class="rf-dot"></i>'}<span class="rf-tag"></span>`;
      const tag = node.querySelector<HTMLElement>('.rf-tag')!;
      const limit = (p: Spot) => {
        const kept = { x: Math.min(WORLD.width - 0.1, Math.max(0.1, p.x)), y: Math.min(WORLD.height - 0.1, Math.max(0.1, p.y)) };
        return o.limit ? o.limit(kept) : kept;
      };
      let at = o.at;
      let held = false;
      let walk = 0;
      const say = () => {
        const where = `在 ${gridRef(at)} 方格，海拔 ${Math.round(heightAt(at.x, at.y))} 公尺`;
        node.setAttribute('aria-label', o.drag ? `${o.label}，${where}。可以拖，也可以用方向鍵移動` : `${o.label}，${where}`);
      };
      const tall = o.icon === 'dot' ? 14 : size;
      let wide = 0;
      const place = () => {
        const [x, y] = [toX(view, at.x), toY(view, at.y)];
        node.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
        // 靠下面的東西擋在前面
        node.style.zIndex = String(Math.round(at.y * 100));
        if (!wide) return;
        // 標籤平常在右手邊，會被面板或圖邊切到就換左邊；兩邊都不行就維持右邊
        const [near, low] = [size * 0.36, y - size * 0.52];
        const fits = (left: number) => left > 2 && left + wide < view.width - 2 && !panels.some((p) => touches(p, { left, right: left + wide, top: low - 24, bottom: low }));
        node.classList.toggle('is-flip', !fits(x + near) && fits(x - near - wide));
      };
      const label = (text: string) => {
        if (text === tag.textContent && wide) return;
        tag.textContent = text;
        wide = tag.offsetWidth;
        place();
      };
      /** 手拖或按鍵：走不進面板底下，也走不出圖外 */
      const step = (p: Spot) => {
        const free = stepOut(toX(view, p.x), toY(view, p.y), view, panels, tall);
        go(toSpot(view, free.x, free.y), !held);
      };
      const go = (p: Spot, done: boolean) => {
        at = limit(p);
        place();
        if (done) say();
        dirty = true;
        o.onMove?.(at, done);
      };
      marks.append(node);
      label(o.tag ?? '');
      if (node instanceof HTMLDivElement) node.setAttribute('role', 'img');
      say();
      const self: Figure = {
        get at() {
          return at;
        },
        get held() {
          return held;
        },
        drag: !!o.drag,
        size: tall,
        place,
        fit() {
          wide = tag.offsetWidth;
          place();
        },
      };
      markers.add(self);

      const stops: (() => void)[] = [];
      if (o.drag) {
        let grab = { x: 0, y: 0 };
        stops.push(
          onDrag(node, {
            point: (e) => toSpot(view, e.clientX - el.getBoundingClientRect().left, e.clientY - el.getBoundingClientRect().top),
            start: (p) => {
              cancelAnimationFrame(walk);
              held = true;
              grab = { x: at.x - p.x, y: at.y - p.y };
              node.classList.add('is-held');
            },
            move: (p) => step({ x: p.x + grab.x, y: p.y + grab.y }),
            end: (p) => {
              held = false;
              node.classList.remove('is-held');
              step({ x: p.x + grab.x, y: p.y + grab.y });
            },
          }),
        );
        const keys = (e: KeyboardEvent) => {
          const far = e.shiftKey ? 0.25 : 0.05;
          const d = { ArrowLeft: [-far, 0], ArrowRight: [far, 0], ArrowUp: [0, -far], ArrowDown: [0, far] }[e.key];
          if (!d) return;
          e.preventDefault();
          cancelAnimationFrame(walk);
          step({ x: at.x + d[0], y: at.y + d[1] });
        };
        node.addEventListener('keydown', keys);
      }
      if (o.onPress) node.addEventListener('click', o.onPress);

      return {
        el: node,
        get at() {
          return at;
        },
        set at(p) {
          go(p, true);
        },
        get held() {
          return held;
        },
        moveTo(p, ms = 0) {
          cancelAnimationFrame(walk);
          if (!ms || still) return go(p, true);
          const from = at;
          const t0 = performance.now();
          const walking = (now: number) => {
            const t = Math.min(1, (now - t0) / ms);
            const e = ease.inOutQuad(t);
            go({ x: from.x + (p.x - from.x) * e, y: from.y + (p.y - from.y) * e }, t === 1);
            if (t < 1) walk = requestAnimationFrame(walking);
          };
          walk = requestAnimationFrame(walking);
        },
        tag: label,
        remove() {
          cancelAnimationFrame(walk);
          stops.forEach((f) => f());
          markers.delete(self);
          node.remove();
        },
      };
    },
    look(spots, { ms = 900, maxScale: limit = Infinity } = {}) {
      see = spots;
      maxScale = limit;
      before = null;
      measure();
      fly(aim(see), ms);
    },
    spot: (e) => {
      const box = el.getBoundingClientRect();
      return toSpot(view, e.clientX - box.left, e.clientY - box.top);
    },
    attract(step) {
      show = step;
    },
    get untouched() {
      return untouched;
    },
    touch() {
      dirty = true;
    },
    repaint(next) {
      if (next) basemap = next;
      paintBase();
    },
    destroy() {
      abort.abort();
      watch.disconnect();
      clearTimeout(reprint);
      loop.destroy();
      for (const c of [base, waves, top]) {
        c.destroy();
        c.canvas.remove();
      }
      marks.remove();
    },
  };
  return map;
}
