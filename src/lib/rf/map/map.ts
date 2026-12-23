/**
 * 一張活的地圖：印好的底圖、會流動的電波、可以拖的人和天線。
 *
 *   const map = createMap(document.querySelector('#map')!, {
 *     waves: (ctx, view, time) => drawWaves(ctx, view, field, { time }),   // 橘色電波層（色彩增值，等高線透得出來）
 *     draw: (ctx, view, time) => {…},                                      // 其他自己畫的東西，蓋在電波上面
 *   });
 *   const you = map.marker({ at: PLACES.you, icon: 'hiker', label: '你', drag: true, onMove: (spot) => (field = coverage(spot)) });
 *
 * 容器要有大小（RfLayout 的 .rf-map 已經有）。蓋在上面的面板加 data-over，鏡頭會自己避開。
 */
import { fitCanvas, type FittedCanvas } from '@/lib/kit/canvas';
import { onDrag } from '@/lib/kit/input';
import { ease, reducedMotion } from '@/lib/kit/juice';
import { createLoop, type Loop } from '@/lib/kit/loop';
import { drawBasemap, type BasemapOptions } from './basemap';
import { iconSvg, ICONS, type IconName } from './icons';
import { PLACES, ROUTE } from './places';
import { gridRef, heightAt, WORLD, type Spot } from './terrain';
import { frame, mixView, toSpot, toX, toY, type Pad, type View } from './view';

type Paint = (ctx: CanvasRenderingContext2D, view: View, time: number) => void;

export interface MapOptions {
  /** 一定要看得到的點，預設是整條路線 */
  see?: Spot[];
  /** 最多放大到一公里幾 px，預設不限 */
  maxScale?: number;
  /** 蓋在地圖上的面板，鏡頭會避開它們。預設是頁面上所有帶 data-over 的元素 */
  over?: Element[];
  /** 另外要留的邊，px */
  pad?: Pad;
  basemap?: BasemapOptions;
  waves?: Paint;
  draw?: Paint;
  /** 固定 60Hz 的更新，做動畫邏輯用 */
  tick?(dt: number): void;
  onView?(view: View): void;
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
  /** 拖到哪裡都先經過這裡，用來限制只能走在稜線上之類的 */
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
  const { pad = {}, over = [...document.querySelectorAll('[data-over]')] } = options;
  let { see = ROUTE_SPOTS, maxScale = Infinity, basemap = {} } = options;
  el.classList.add('rf-map');
  const still = reducedMotion();
  const markers = new Set<{ place(): void }>();
  let time = 0;
  let dirty = true;
  let flight: { from: View; to: View; t: number; ms: number } | null = null;
  /** 底圖是用哪個鏡頭畫的；飛的時候先把舊圖拉伸頂著，到了再重畫 */
  let painted: View;
  let view: View;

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

  function covered(): Pad {
    const box = el.getBoundingClientRect();
    const out = { top: pad.top ?? 0, right: pad.right ?? 0, bottom: pad.bottom ?? 0, left: pad.left ?? 0 };
    for (const item of over) {
      const r = item.getBoundingClientRect();
      const hit = r.width && r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom;
      if (!hit) continue;
      // 寬的當成橫幅，讓上面或下面；窄的當成側欄，讓左邊或右邊
      if (r.width > box.width * 0.45) {
        if ((r.top + r.bottom) / 2 < (box.top + box.bottom) / 2) out.top = Math.max(out.top, r.bottom - box.top);
        else out.bottom = Math.max(out.bottom, box.bottom - r.top);
      } else if ((r.left + r.right) / 2 < (box.left + box.right) / 2) out.left = Math.max(out.left, r.right - box.left);
      else out.right = Math.max(out.right, box.right - r.left);
    }
    return out;
  }
  const aim = () => {
    const c = covered();
    return frame(see, base.width, base.height, { top: c.top! + HEAD, right: c.right! + 44, bottom: c.bottom! + 34, left: c.left! + 44 }, maxScale);
  };

  function paintBase() {
    painted = view;
    base.canvas.style.transform = '';
    base.clear();
    drawBasemap(base.ctx, view, { ratio: base.canvas.width / Math.max(1, base.width), ...basemap });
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
    flight = null;
    view = painted = aim();
    paintBase();
    setView(view);
    loop.step(0);
  }

  base.canvas.style.transformOrigin = '0 0';
  view = painted = aim();
  paintBase();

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
      }
    },
    render() {
      if (still && !dirty) return;
      dirty = false;
      if (options.waves) {
        waves.clear();
        options.waves(waves.ctx, view, time);
      }
      if (options.draw) {
        top.clear();
        options.draw(top.ctx, view, time);
      }
    },
  });
  // 地名用的字型晚一點才到，到了再重印一次
  document.fonts?.load("16px 'Chocolate Classical Sans'", '歸零山').then((got) => got.length && !flight && paintBase());
  loop.start();
  setView(view);

  const map: RfMap = {
    get view() {
      return view;
    },
    loop,
    el,
    marker(o) {
      const node = document.createElement(o.drag || o.onPress ? 'button' : 'div');
      if (node instanceof HTMLButtonElement) node.type = 'button';
      node.className = `rf-mark is-${o.icon}${o.drag ? ' can-drag' : ''}`;
      node.style.setProperty('--size', `${o.size ?? 58}px`);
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
      const place = () => {
        node.style.translate = `${toX(view, at.x).toFixed(1)}px ${toY(view, at.y).toFixed(1)}px`;
        // 靠下面的東西擋在前面
        node.style.zIndex = String(Math.round(at.y * 100));
      };
      const go = (p: Spot, done: boolean) => {
        at = limit(p);
        place();
        if (done) say();
        dirty = true;
        o.onMove?.(at, done);
      };
      marks.append(node);
      tag.textContent = o.tag ?? '';
      if (node instanceof HTMLDivElement) node.setAttribute('role', 'img');
      say();
      place();
      const self = { place };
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
            move: (p) => go({ x: p.x + grab.x, y: p.y + grab.y }, false),
            end: (p) => {
              held = false;
              node.classList.remove('is-held');
              go({ x: p.x + grab.x, y: p.y + grab.y }, true);
            },
          }),
        );
        const keys = (e: KeyboardEvent) => {
          const step = e.shiftKey ? 0.25 : 0.05;
          const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
          if (!d) return;
          e.preventDefault();
          cancelAnimationFrame(walk);
          go({ x: at.x + d[0], y: at.y + d[1] }, true);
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
          const step = (now: number) => {
            const t = Math.min(1, (now - t0) / ms);
            const e = ease.inOutQuad(t);
            go({ x: from.x + (p.x - from.x) * e, y: from.y + (p.y - from.y) * e }, t === 1);
            if (t < 1) walk = requestAnimationFrame(step);
          };
          walk = requestAnimationFrame(step);
        },
        tag(text) {
          tag.textContent = text;
        },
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
      const to = aim();
      if (!ms || still) {
        view = to;
        paintBase();
        setView(to);
        return;
      }
      flight = { from: view, to, t: 0, ms };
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
