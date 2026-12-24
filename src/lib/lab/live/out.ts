/**
 * Out[ ]：一格程式碼的輸出。run(out) 拿到的就是這個。
 * 值一變，畫面會自動重畫，不用自己叫 draw。
 */
import { createLoop, fitCanvas, onDrag, reducedMotion, type DragOptions, type Loop, type Point } from '@/lib/kit';
import { esc, sentence } from './render';
import type { Params, Values } from './params';

type Tall = number | [min: number, max: number];

export interface StageOptions {
  /**
   * [最矮, 最高]：自己長到第一屏的底，拖程式碼的時候整張圖都看得到。一般用這個。
   * 長寬比要固定的圖才給 px；手機要另外想就給函式。
   */
  height: Tall | ((width: number) => Tall);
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
  /** 在圖上直接拖。start 回傳 false 就是沒抓到，手機照常捲頁。sideways：只有橫的拖算數，手指直著滑還是捲頁 */
  drag(options: Omit<DragOptions, 'point'> & { sideways?: boolean }): void;
  /** 滑鼠移過去；離開時收到 null。觸控的點一下也會收到，放開 1 秒後收到 null */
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
  /** 發現之後才出現的那一句，38 個字以內（手機兩行）。給 null 就換回邀請。`反引號` 會變成程式碼的字 */
  say(message: string | null): void;
  canvas(options: StageOptions, draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void): Stage;
  /** 空的 <svg>，內容用 svg.innerHTML 寫 */
  svg(options: { width: number; height: number; label: string }): SVGSVGElement;
  /** print() 的字。回傳寫入的函式，html 可以用 <b> 上色 */
  print(): (html: string) => void;
  /** DataFrame 長相的表格 */
  table(): (data: { head: string[]; rows: (string | number)[][]; index?: (string | number)[]; mark?: (row: number, col: number) => boolean }) => void;
  /**
   * 訪客直接在圖上做了一件事，程式碼上的值沒變：也算執行一次，In [ ] 有編號、側欄有進度。
   * 用 stage.drag 拖的會自動算，點一下或按自己放的按鈕才要叫。
   */
  ran(): void;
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
  invite: string;
  values: () => any;
  set: (name: string, value: any) => void;
  light: (name: string | null) => void;
  /** 使用者自己動過了沒。示範的時候不能把結論先說出來 */
  touched: () => boolean;
  /** 有人直接在圖上動手了，還不知道會不會動到東西 */
  hand: () => void;
  /** 正按著：等放手才算執行一次 */
  hold: (on: boolean) => void;
  ran: () => void;
  thumb: boolean;
  signal: AbortSignal;
}

export function createOut(host: OutHost): { out: Out<any>; wake(): void } {
  const { body, sayEl, invite, thumb, signal } = host;
  const stages: { draw(): void }[] = [];
  const loops: Loop[] = [];
  let saying = sentence(invite); // 伺服器已經印好了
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
      const found = !!message && host.touched();
      const html = sentence(found ? message : invite);
      if (html === saying) return;
      saying = html;
      sayEl.innerHTML = html;
      sayEl.toggleAttribute('data-on', found);
    },

    canvas({ height, label }, draw) {
      const box = add(document.createElement('div'));
      box.className = 'out-canvas';
      let sized = 0;
      const size = () => {
        // 手機捲動時網址列會收起來、視窗變高，圖不要跟著跳：寬度變了才重算
        if (box.clientWidth === sized) return;
        sized = box.clientWidth;
        box.style.height = `${Math.round(tall())}px`;
      };
      const tall = () => {
        const want = typeof height === 'function' ? height(box.clientWidth) : height;
        if (typeof want === 'number') return want;
        const [min, max] = want;
        const room = innerHeight - box.getBoundingClientRect().top - scrollY - 10;
        return thumb ? max : Math.max(min, Math.min(max, room));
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
          view.canvas.dataset.drag = ''; // 圖上有把手，mount.ts 接手示範時要看
          if (options.sideways) {
            // 直的交給瀏覽器。onDrag 抓到東西就會擋下整個手勢，所以搶在它前面攔住
            view.canvas.style.touchAction = 'pan-y pinch-zoom';
            view.canvas.addEventListener('touchstart', (e) => e.stopImmediatePropagation(), { signal, capture: true, passive: true });
          }
          const off = onDrag(view.canvas, {
            point: view.point,
            start(p) {
              host.hand();
              const got = options.start?.(p);
              host.hold(got !== false);
              return got;
            },
            move: (p) => (options.move?.(p), wake()),
            end(p, cancelled) {
              options.end?.(p, cancelled);
              host.hold(false);
              if (!cancelled) host.ran();
              wake();
            },
          });
          signal.addEventListener('abort', off);
        },
        hover(fn) {
          let timer = 0;
          const at = (p: Point | null) => (clearTimeout(timer), fn(p), wake());
          for (const type of ['pointermove', 'pointerdown'] as const) view.canvas.addEventListener(type, (e) => at(view.point(e)), { signal });
          // 手指放開後留一下，讓人看清楚點到誰；其實是要捲頁就馬上收
          view.canvas.addEventListener('pointercancel', () => at(null), { signal });
          view.canvas.addEventListener(
            'pointerleave',
            (e) => {
              if (e.pointerType === 'mouse') return at(null);
              clearTimeout(timer);
              timer = window.setTimeout(at, 1000, null);
            },
            { signal },
          );
          signal.addEventListener('abort', () => clearTimeout(timer));
        },
        tap(fn) {
          view.canvas.addEventListener('click', (e) => (host.hand(), fn(view.point(e)), wake()), { signal });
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

    ran: host.ran,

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
