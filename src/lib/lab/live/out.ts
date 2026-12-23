/**
 * Out[ ]：一格程式碼的輸出。run(out) 拿到的就是這個。
 * 值一變，畫面會自動重畫，不用自己叫 draw。
 */
import { createLoop, fitCanvas, onDrag, reducedMotion, type DragOptions, type Loop, type Point } from '@/lib/kit';
import { esc } from './render';
import type { Params, Values } from './params';

export interface StageOptions {
  /** px，或依寬度算（手機通常要矮一點、或反過來疊高） */
  height: number | ((width: number) => number);
  /** 報讀器唸的：這是什麼圖。之後可以用 stage.label = '…' 換掉 */
  label: string;
}

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  label: string;
  /** 只有值沒變、你自己想重畫時才需要 */
  draw(): void;
  /** 在圖上直接拖。start 回傳 false 就是沒抓到，手機照常捲頁 */
  drag(options: Omit<DragOptions, 'point'>): void;
  /** 滑鼠移過去；離開時收到 null。觸控的點一下也會收到 */
  hover(fn: (p: Point | null) => void): void;
  tap(fn: (p: Point) => void): void;
}

export interface Out<P extends Params = Params> {
  /** Out 的容器。想自己放 DOM 就 append 進來 */
  readonly el: HTMLElement;
  readonly values: Values<P>;
  /** 從輸出改程式碼：在圖上拖了什麼，就把數字寫回去 */
  set<K extends keyof P & string>(name: K, value: Values<P>[K]): void;
  /** 讓程式碼裡那個地方亮著（滑到圖的某部分時），null 取消 */
  light(name: (keyof P & string) | null): void;
  /** 發現之後才出現的那一句。給 null 就收起來。`反引號` 會變成程式碼的字 */
  say(message: string | null): void;
  canvas(options: StageOptions, draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void): Stage;
  /** 空的 <svg>，內容用 svg.innerHTML 寫 */
  svg(options: { width: number; height: number; label: string }): SVGSVGElement;
  /** print() 的字。回傳寫入的函式，html 可以用 <b> 上色 */
  print(): (html: string) => void;
  /** DataFrame 長相的表格 */
  table(): (data: { head: string[]; rows: (string | number)[][]; index?: (string | number)[]; mark?: (row: number, col: number) => boolean }) => void;
  /** 每 1/60 秒叫一次。回傳 false 就睡著，值改變或有人碰圖才醒來；離開畫面自動停 */
  loop(step: (dt: number) => void | false): void;
  /** 使用者要求減少動態效果 */
  readonly reduced: boolean;
  /** 現在是目錄裡的縮圖 */
  readonly thumb: boolean;
  /** 收掉時會 abort，自己加的 addEventListener 帶著它 */
  readonly signal: AbortSignal;
}

export interface OutHost {
  body: HTMLElement;
  sayEl: HTMLElement | null;
  values: () => any;
  set: (name: string, value: any) => void;
  light: (name: string | null) => void;
  /** 使用者自己動過了沒。示範的時候不能把結論先說出來 */
  touched: () => boolean;
  thumb: boolean;
  signal: AbortSignal;
}

export function createOut(host: OutHost): { out: Out<any>; wake(): void } {
  const { body, sayEl, thumb, signal } = host;
  const stages: { draw(): void }[] = [];
  const loops: Loop[] = [];
  const paint = () => stages.forEach((s) => s.draw());
  const wake = () => {
    loops.forEach((l) => l.start());
    paint();
  };

  // canvas 不會自己等字體：第一次畫多半是替代字，載好了要補畫一次
  document.fonts?.addEventListener('loadingdone', paint, { signal });

  const add = <T extends Element>(el: T): T => {
    body.append(el);
    return el;
  };

  const out: Out<any> = {
    el: body,
    get values() {
      return host.values();
    },
    set: host.set,
    light: host.light,
    reduced: reducedMotion(),
    thumb,
    signal,

    say(message) {
      if (!sayEl) return;
      const html = message && host.touched() ? esc(message).replace(/`([^`]+)`/g, '<code>$1</code>') : '';
      if (sayEl.dataset.now === html) return;
      sayEl.dataset.now = html;
      sayEl.innerHTML = html;
      sayEl.toggleAttribute('data-on', !!html);
    },

    canvas({ height, label }, draw) {
      const box = add(document.createElement('div'));
      box.className = 'out-canvas';
      const size = () => {
        const h = typeof height === 'number' ? height : Math.round(height(box.clientWidth));
        box.style.height = `${h}px`;
      };
      size();
      const view = fitCanvas(box, { onResize: () => stage.draw() });
      view.canvas.setAttribute('role', 'img');
      view.canvas.setAttribute('aria-label', label);
      if (typeof height !== 'number') {
        const watch = new ResizeObserver(size);
        watch.observe(box);
        signal.addEventListener('abort', () => watch.disconnect());
      }
      signal.addEventListener('abort', () => view.destroy());

      const stage: Stage & { draw(): void } = {
        canvas: view.canvas,
        get width() {
          return view.width;
        },
        get height() {
          return view.height;
        },
        get label() {
          return view.canvas.getAttribute('aria-label')!;
        },
        set label(text) {
          view.canvas.setAttribute('aria-label', text);
        },
        draw() {
          view.clear();
          view.ctx.save();
          draw(view.ctx, view.width, view.height);
          view.ctx.restore();
        },
        drag(options) {
          const off = onDrag(view.canvas, {
            point: view.point,
            start: (p) => options.start?.(p),
            move: (p) => (options.move?.(p), wake()),
            end: (p, cancelled) => (options.end?.(p, cancelled), wake()),
          });
          signal.addEventListener('abort', off);
        },
        hover(fn) {
          view.canvas.addEventListener('pointermove', (e) => (fn(view.point(e)), wake()), { signal });
          view.canvas.addEventListener('pointerdown', (e) => (fn(view.point(e)), wake()), { signal });
          view.canvas.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && (fn(null), wake()), { signal });
        },
        tap(fn) {
          view.canvas.addEventListener('click', (e) => (fn(view.point(e)), wake()), { signal });
        },
      };
      stages.push(stage);
      return stage;
    },

    svg({ width, height, label }) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', label);
      return add(svg);
    },

    print() {
      const pre = add(document.createElement('pre'));
      pre.className = 'out-text';
      return (html) => void (pre.innerHTML = html);
    },

    table() {
      const box = add(document.createElement('div'));
      box.className = 'out-table';
      return ({ head, rows, index, mark }) => {
        const cell = (tag: string, v: string | number, attr = '') => `<${tag}${attr}>${esc(String(v))}</${tag}>`;
        box.innerHTML =
          `<table><thead><tr>${index ? '<th></th>' : ''}${head.map((h) => cell('th', h, ' scope="col"')).join('')}</tr></thead><tbody>` +
          rows
            .map(
              (r, i) =>
                `<tr>${index ? cell('th', index[i], ' scope="row"') : ''}${r.map((v, j) => cell('td', v, mark?.(i, j) ? ' data-mark' : '')).join('')}</tr>`,
            )
            .join('') +
          '</tbody></table>';
      };
    },

    loop(step) {
      const loop = createLoop({
        element: body,
        update(dt) {
          if (step(dt) === false) loop.pause();
        },
        render: paint,
      });
      loops.push(loop);
      loop.start();
      signal.addEventListener('abort', () => loop.destroy());
    },
  };
  return { out, wake };
}
