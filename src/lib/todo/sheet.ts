/**
 * 夾子上的那張紙：寫、劃、改、撕。
 * 資料在 list.ts（只有它碰儲存空間），筆跡在 ink.ts，這裡把兩邊接到手上。
 */
import { createIntake, copyButton, say } from '@/components/tools/shared';
import { clamp, createRng, debug, mountMuteButton, reducedMotion } from '@/lib/kit';
import { openDays } from './days';
import { autoStroke, coverage, drawMarker, drawTape, pack, seedOf, wetness, type Dot, type Stroke } from './ink';
import { fitOver, highlight, linesOf, strike, tape, type Line } from './lines';
import { DRAFT, KEY, add, createList, edit, fromText, mark, remove, subKeys, tear, toText, type Board, type Change, type Todo } from './list';
import { pen } from './pen';
import { spikeArt } from './spike';
import { createTear } from './tear';

/** 一段可以劃的字：標題或細項 */
interface Bit {
  key: string;
  /** 細項，不是標題 */
  sub: boolean;
  done: boolean;
  box: HTMLButtonElement;
  line: HTMLElement;
  text: HTMLElement;
  em: number;
  lines: Line[];
  /** 代筆的線畫到幾成 */
  ink: number;
  /** 立可帶滾到幾成，0 是沒在滾 */
  wipe: number;
  /** 使用者正在劃的 */
  live?: { line: number; dots: Dot[]; tape?: [number, number] };
  run: number;
}

interface Row {
  id: string;
  el: HTMLLIElement;
  under: HTMLCanvasElement;
  over: HTMLCanvasElement;
  bits: Bit[];
  sig: string;
  near: boolean;
  /** 螢光筆塗到幾成、淡掉多少 */
  glow: number;
  fade: number;
  glowRun: number;
  hint: number;
}

/** 做過的一步。提示條上的「復原」認的是它自己那一步，不是最後一步 */
interface Step {
  back: Change;
  /** 刪掉的那種才有：條子上要寫什麼 */
  text?: string;
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** 注音選字的 Enter 不是送出。Safari 送來時 isComposing 已經是 false，只剩 229 認得出來 */
const picking = (e: KeyboardEvent) => e.isComposing || e.keyCode === 229;

/** 示範：三行都是五個字，第三行是輸入框 */
const DEMO: Todo[] = ['把這行劃掉', '打開就能寫'].map((title, i) => ({ id: `demo${i}`, title, completed: false, notes: '', subItems: [] }));

export function openTodo(root: HTMLElement): void {
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const [lift, sheet, body, list, field, put] = [$('#lift'), $('#sheet'), $('#body'), $<HTMLOListElement>('#rows'), $<HTMLTextAreaElement>('#new'), $<HTMLButtonElement>('#put')];
  const [toast, spike, fold] = [$('#word'), $<HTMLButtonElement>('#spike'), $<HTMLButtonElement>('#fold')];
  const writing = $('.write');
  const store = createList();
  const calm = reducedMotion();
  const touch = matchMedia('(pointer: coarse)').matches;
  /** 紙佔滿整個螢幕、針縮在紙的下面 */
  const narrow = matchMedia('(max-width: 899px)');

  const rows = new Map<string, Row>();
  let demo: Board | null = store.fresh() ? { todos: structuredClone(DEMO), marks: {}, slips: [] } : null;
  let past: Step[] = [];
  let openId: string | null = null;
  /** 正塗著螢光筆的那件 */
  let aim: string | null = null;
  let toldTape = false;

  /* ── 資料 ─────────────────────────────────────── */

  const board = (): Board => demo ?? store.load();

  function apply(change: Change, keep = true): Step {
    // 又做了別的事，上一句話就不用留了；只有刪掉的留著，那是唯一救得回來的地方
    if (keep && told && !bin.includes(told)) hush();
    if (demo) {
      const back = change(demo);
      const step: Step = { back: (b) => (back(b), change) };
      if (keep) past.push(step);
      if (!demo.slips.length) return step;
      // 示範的那張也是你劃的，照樣插上去；從這裡開始就是真的了
      const { slips } = demo;
      endDemo();
      store.change((b) => ((b.slips = [...slips, ...b.slips]), () => {}));
      return step;
    }
    const { undo: back, saved } = store.change(change);
    const step: Step = { back };
    if (keep) past = [...past.slice(-60), step];
    if (!saved) word('這個瀏覽器不給存，關掉就沒了。「抄一份」帶走吧。');
    return step;
  }

  function endDemo(): void {
    demo = null;
    past = [];
  }

  function undo(step = past.at(-1)): void {
    if (!step) return;
    past = past.filter((s) => s !== step);
    closeRow();
    apply(step.back, false);
    pen.tape(0.12);
    const had = new Set(rows.keys());
    render();
    say('復原了');
    // 回來的那件不在眼前，就帶你去看，不然像是沒反應
    const back = [...rows.values()].find((row) => !had.has(row.id));
    if (back) bringUp(back.el);
    bin = bin.filter((s) => s !== step);
    if (told !== step) return;
    // 連刪好幾件的話，一件一件救
    const before = bin.at(-1);
    if (before) word(before.text!, { step: before });
    else hush();
  }

  /* ── 旁邊（手機在底下）那條話 ─────────────────────────────────── */

  /** 條子上寫的是哪一步 */
  let told: Step | undefined;
  /** 剛刪掉、還救得回來的 */
  let bin: Step[] = [];
  let hushTimer = 0;

  function word(text: string, { step, ms = 7000 }: { step?: Step; ms?: number } = {}): void {
    told = step;
    toast.querySelector('span')!.textContent = text;
    toast.querySelector<HTMLButtonElement>('button')!.hidden = !step;
    toast.hidden = false;
    settle();
    clearTimeout(hushTimer);
    hushTimer = window.setTimeout(hush, ms);
  }
  function wordCut(title: string, step: Step): void {
    step.text = `刪掉「${title.length > 14 ? `${title.slice(0, 13)}…` : title}」`;
    bin.push(step);
    word(step.text, { step });
  }
  function hush(): void {
    told = undefined;
    bin = [];
    toast.hidden = true;
    settle();
  }
  toast.querySelector('button')!.addEventListener('click', () => told && undo(told));

  /* ── 誰讓誰：輸入列、提示條、針 ───────────────────────────────── */

  /**
   * 輸入列蓋到清單就畫一條線。提示條平常放在桌面上：桌機在針的上面，手機在針的左邊。
   * 桌面捲到看不全了就改貼在螢幕上，整條都要看得到：
   * 手機貼螢幕底，輸入列往上讓一格；桌機貼右上，針尖頂到上面來的話改貼右下。
   */
  function settle(): void {
    let docked = false;
    toast.classList.remove('docked', 'low');
    if (!toast.hidden) {
      const desk = toast.offsetParent!.getBoundingClientRect();
      const top = desk.top + toast.offsetTop;
      docked = top < 0 || top + toast.offsetHeight > innerHeight;
      toast.classList.toggle('docked', docked);
      if (docked && !narrow.matches) {
        toast.style.setProperty('--right', `${document.documentElement.clientWidth - desk.right}px`);
        const art = spike.querySelector('svg')!.getBoundingClientRect();
        toast.classList.toggle('low', toast.offsetTop + toast.offsetHeight + 8 > art.top + art.height * Number(spike.dataset.tip));
      }
    }
    root.style.setProperty('--dock', docked && narrow.matches ? `${toast.offsetHeight}px` : '0px');
    root.toggleAttribute('data-over', list.getBoundingClientRect().bottom > writing.getBoundingClientRect().top + 1);
  }
  const behavior = calm ? 'auto' : 'smooth';
  /** 剛寫的那件在清單最下面：捲到它剛好在輸入列正上方 */
  function follow(): void {
    const under = list.getBoundingClientRect().bottom - writing.getBoundingClientRect().top;
    // 不用 scrollBy：連著寫好幾件時，它會從還沒捲完的終點再往下加，捲過頭
    if (under > 1) scrollTo({ top: scrollY + under, behavior });
    else field.scrollIntoView({ block: 'nearest', behavior });
  }
  function bringUp(el: HTMLElement): void {
    const { top, bottom } = el.getBoundingClientRect();
    if (top < 0 || bottom > writing.getBoundingClientRect().top + 1) el.scrollIntoView({ block: 'center', behavior });
  }

  /* ── 紙上的每一行 ─────────────────────────────────── */

  const boxFor = (label: string) => {
    const box = h('button', 'box');
    box.type = 'button';
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-label', label);
    // 手畫的方框，每個歪得不一樣
    const rng = createRng(seedOf(label));
    const j = () => rng.range(-1.1, 1.1).toFixed(1);
    box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M${3 + +j()} ${4 + +j()}Q12 ${3 + +j()} ${21 + +j()} ${3.5 + +j()}Q${20.5 + +j()} 12 ${20.6 + +j()} ${20.6 + +j()}Q12 ${21 + +j()} ${3.6 + +j()} ${20.5 + +j()}Q${2.8 + +j()} 12 ${3.4 + +j()} ${3 + +j()}"/><path class="tick" pathLength="1" d="M5.5 12.5Q9 15 10.4 19Q14 9 22.5 1.5"/></svg>`;
    return box;
  };

  /**
   * 手指很粗，手機會把這一下讓給附近「有人在聽」的東西。字自己不聽的話，
   * 點在句尾會被旁邊的 × 吸過去，那件就不見了。真正的處理在 list 的 click。
   */
  const tappable = (el: HTMLElement) => el.addEventListener('click', () => {});

  const bitFor = (key: string, text: string, done: boolean, sub = false): Bit => {
    const line = h('div', sub ? 'line' : 'line title');
    const span = h('span', '', text);
    line.append(span);
    tappable(line);
    return { key, sub, done, box: boxFor(text), line, text: span, em: 16, lines: [], ink: 1, wipe: 0, run: 0 };
  };

  function build(row: Row, todo: Todo): void {
    const title = bitFor(todo.id, todo.title, todo.completed);
    const cut = h('button', 'cut', '×');
    cut.type = 'button';
    cut.setAttribute('aria-label', `刪掉「${todo.title}」`);
    row.bits = [title];
    row.el.replaceChildren(row.under, title.box, title.line, cut);
    if (todo.subItems.length) {
      const subs = h('ul', 'subs');
      const keys = subKeys(todo);
      todo.subItems.forEach((s, i) => {
        const bit = bitFor(keys[i], s.text, s.completed, true);
        const li = h('li');
        li.append(bit.box, bit.line);
        subs.append(li);
        row.bits.push(bit);
      });
      row.el.append(subs);
    }
    if (todo.notes.trim()) {
      const notes = h('p', 'notes', todo.notes.trim());
      tappable(notes);
      row.el.append(notes);
    }
    row.el.append(row.over);
  }

  const near = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        const row = rows.get((target as HTMLElement).dataset.id!);
        if (!row || row.el !== target) continue;
        row.near = isIntersecting;
        if (isIntersecting) draw(row);
        else for (const c of [row.under, row.over]) c.width = c.height = 0; // 一百件事不需要兩百張畫布
      }
    },
    { rootMargin: '400px' },
  );

  function makeRow(id: string): Row {
    const el = h('li', 'row');
    el.dataset.id = id;
    const row: Row = { id, el, under: h('canvas', 'under'), over: h('canvas', 'over'), bits: [], sig: '', near: true, glow: 0, fade: 1, glowRun: 0, hint: 0 };
    near.observe(el);
    return row;
  }

  /** 把資料變成畫面。flip：字級或位置變了，讓每一行滑過去 */
  function render({ flip = true } = {}): void {
    const { todos, marks, slips, trouble } = board() as ReturnType<typeof store.load>;
    if (trouble) word(trouble, { ms: 15000 });
    const before = new Map<string, { top: number; left: number; em: number }>();
    if (flip && !calm) for (const row of rows.values()) before.set(row.id, { ...pick(row.el.getBoundingClientRect()), em: row.bits[0]?.em ?? 0 });

    const order = [...todos].reverse();
    const alive = new Set(order.map((t) => t.id));
    for (const row of rows.values()) {
      if (alive.has(row.id)) continue;
      near.unobserve(row.el);
      row.el.remove();
      rows.delete(row.id);
    }
    order.forEach((todo, i) => {
      let row = rows.get(todo.id);
      if (!row) rows.set(todo.id, (row = makeRow(todo.id)));
      const sig = JSON.stringify([todo.title, todo.notes, todo.subItems.map((s) => s.text)]);
      if (openId === todo.id) row.sig = '';
      else if (row.sig !== sig) {
        build(row, todo);
        row.sig = sig;
      }
      row.bits.forEach((bit, k) => {
        bit.done = k ? !!todo.subItems[k - 1]?.completed : todo.completed;
        bit.box.setAttribute('aria-checked', String(bit.done));
        bit.box.classList.toggle('on', bit.done);
        bit.line.classList.toggle('done', bit.done);
      });
      row.el.classList.toggle('done', todo.completed);
      if (list.children[i] !== row.el) list.insertBefore(row.el, list.children[i] ?? null);
    });

    const left = order.filter((t) => !t.completed).length;
    const done = order.length - left;
    const state = !done ? (order.length ? 'busy' : 'empty') : left ? 'some' : 'all';
    if (state === 'all' && root.dataset.state && root.dataset.state !== 'all') setTimeout(pen.curl, 260);
    root.dataset.state = state;
    root.toggleAttribute('data-demo', !!demo);
    $('#left').textContent = !order.length ? '' : left ? `剩 ${left} 件` : '全劃掉了';
    $('#tear-say').textContent = state === 'all' ? '往下扯' : '撕掉這張';
    $('#tear-more').innerHTML = left && done ? `<span>沒劃的 ${left} 件</span><span>抄到下一張</span>` : '';
    fold.setAttribute('aria-label', left ? `撕掉這張，沒劃的 ${left} 件抄到下一張` : '全劃掉了，撕掉這張');
    fold.hidden = !done;
    $('#copy').hidden = !order.length || !!demo;
    field.placeholder = demo ? '換你寫一件' : left ? '還有什麼事' : done ? '還有嗎' : slips.length ? '接下來呢' : '要做什麼';
    if (!flying) drawSpike(slips);

    fit();
    settle();
    measure();
    lastMarks = marks;
    for (const row of rows.values()) draw(row);

    for (const [id, was] of before) {
      const row = rows.get(id);
      if (!row) continue;
      const now = row.el.getBoundingClientRect();
      const k = was.em && row.bits[0] ? was.em / row.bits[0].em : 1;
      if (Math.abs(was.top - now.top) + Math.abs(k - 1) * 50 < 1) continue;
      row.el.animate([{ transform: `translate(${was.left - now.left}px, ${was.top - now.top}px) scale(${k})` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.9,.25,1)' });
    }
    point(order.find((t) => !t.completed)?.id ?? null);
  }
  const pick = ({ top, left }: DOMRect) => ({ top, left });

  /** 字越少越大：放得下、每件不超過兩行的最大字級。再小一點就全部都是一行的話，選一行的，不要留一個字掛在下面 */
  function fit(): void {
    if (openId) return grow(field); // 點開來改的時候紙自己變長，別的字不要跟著縮
    const width = sheet.clientWidth;
    const [most, least] = width > 620 ? [112, 36] : width > 480 ? [84, 32] : [64, 29];
    const sizes = rows.size > 14 ? [] : Array.from({ length: Math.ceil(Math.log(least / most) / Math.log(0.95)) }, (_, i) => Math.round(most * 0.95 ** i));
    sizes.push(least);
    const room = parseFloat(getComputedStyle(sheet).minHeight) - $('.head').offsetHeight - $('.foot').offsetHeight;
    const set = (size: number) => {
      sheet.style.setProperty('--fs', `${size}px`);
      grow(field);
    };
    let best = 0;
    for (const size of sizes) {
      if (best && size < best * 0.7) break;
      set(size);
      const lines = Math.max(field.offsetHeight, ...[...rows.values()].map((r) => r.bits[0].line.offsetHeight)) / (size * 1.24);
      if (!best && ((body.scrollHeight <= room + 2 && lines < 2.5) || size === least)) best = size;
      if (best && lines < 1.5) return;
    }
    set(best);
  }

  function measure(): void {
    for (const row of rows.values()) {
      for (const a of row.el.getAnimations()) a.cancel(); // 滑到一半量到的位置是錯的
      const base = row.el.getBoundingClientRect();
      for (const bit of row.bits) {
        bit.em = parseFloat(getComputedStyle(bit.text).fontSize);
        bit.lines = linesOf(bit.text, base);
      }
    }
  }

  let lastMarks: Board['marks'] = {};
  function draw(row: Row): void {
    if (!row.near || !row.bits.length) return;
    const [w, tall] = [row.el.offsetWidth, row.el.offsetHeight];
    const bleed = row.bits[0].em * 0.6;
    const paint = (canvas: HTMLCanvasElement, needed: boolean, on: (ctx: CanvasRenderingContext2D) => void) => {
      if (needed) on(fitOver(canvas, w, tall, bleed));
      else if (canvas.width) canvas.width = canvas.height = 0;
    };
    const taped = row.bits.filter((b) => lastMarks[b.key]?.t && !b.wipe);
    paint(row.under, row.glow > 0 || taped.length > 0, (ctx) => {
      for (const bit of taped) {
        strike(ctx, bit.lines, bit.em, `${bit.key}t`, lastMarks[bit.key].t);
        tape(ctx, bit.lines, bit.em, bit.key);
      }
      if (row.glow > 0) {
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = row.fade;
        highlight(ctx, row.bits[0].lines, row.bits[0].em, row.id, row.glow);
      }
    });
    paint(row.over, row.hint > 0 || row.bits.some((b) => b.done || b.wipe || b.live), (ctx) => {
      for (const bit of row.bits) {
        const m = lastMarks[bit.key];
        if (bit.wipe) {
          strike(ctx, bit.lines, bit.em, `${bit.key}t`, m?.t);
          tape(ctx, bit.lines, bit.em, bit.key, bit.wipe);
        } else if (bit.done) strike(ctx, bit.lines, bit.em, bit.key, m?.s, bit.ink);
        const { live } = bit;
        if (!live) continue;
        const line = bit.lines[live.line];
        ctx.save();
        ctx.translate(line.x, line.y);
        if (live.tape) drawTape(ctx, bit.em, live.tape[0], live.tape[1], seedOf(bit.key));
        else drawMarker(ctx, bit.em, live.dots, { seed: seedOf(`${bit.key}#${live.line}`), down: true });
        ctx.restore();
      }
      if (row.hint > 0) drawHint(ctx, row.bits[0], row.hint);
    });
  }

  /** p 從 0 跑到 1；同一個 run 欄位被重新用掉就停 */
  function play(ms: number, on: (p: number) => void, alive: () => boolean = () => true): Promise<void> {
    if (calm) return Promise.resolve(on(1));
    return new Promise((resolve) => {
      const start = performance.now();
      const step = (now: number) => {
        if (!alive()) return resolve();
        const p = clamp((now - start) / ms, 0, 1);
        on(p);
        if (p < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }
  const secondsFor = (bit: Bit) => clamp(0.12 + (bit.lines.reduce((sum, l) => sum + l.w, 0) / bit.em) * 0.035, 0.16, 0.6);

  /* ── 螢光筆：現在做這件 ──────────────────────────────── */

  async function point(id: string | null): Promise<void> {
    if (id === aim) return;
    const old = aim && rows.get(aim);
    aim = id;
    if (old) {
      const run = ++old.glowRun;
      play(220, (p) => {
        old.fade = 1 - p;
        if (p === 1) old.glow = 0;
        draw(old);
      }, () => run === old.glowRun);
    }
    const row = id && rows.get(id);
    if (!row) return;
    const run = ++row.glowRun;
    row.glow = 0;
    row.fade = 1;
    await sleep(calm ? 0 : 260);
    if (run !== row.glowRun || !row.bits.length) return;
    pen.highlight(0.26);
    await play(260, (p) => {
      row.glow = 1 - (1 - p) ** 2;
      draw(row);
    }, () => run === row.glowRun);
  }

  /* ── 劃掉、蓋掉 ─────────────────────────────────── */

  const find = (el: Element, y: number): { row: Row; bit: Bit } | null => {
    const row = rows.get(el.closest<HTMLElement>('.row')?.dataset.id ?? '');
    if (!row?.bits.length || el.closest('.cut')) return null;
    const away = (b: Bit) => {
      const r = b.line.getBoundingClientRect();
      return Math.max(r.top - y, y - r.bottom, 0);
    };
    return { row, bit: row.bits.reduce((a, b) => (away(b) < away(a) ? b : a)) };
  };

  function setDone(row: Row, bit: Bit, done: boolean, stroke?: Stroke): void {
    const run = ++bit.run;
    const own = !!stroke;
    const others = bit.lines.length - (own ? 1 : 0);
    const step = apply(mark(row.id, done, stroke, bit.key));
    bit.live = undefined;
    const seconds = secondsFor(bit) * (own ? others / bit.lines.length : 1);
    const mine = () => run === bit.run;
    if (done) {
      bit.wipe = 0;
      bit.ink = others && !calm ? 0 : 1;
      if (others) {
        pen.swipe(seconds);
        play(seconds * 1000, (p) => {
          bit.ink = p;
          draw(row);
        }, mine).then(() => mine() && !own && pen.sure());
      }
      if (!toldTape && !demo && !bit.sub && !bin.length) {
        toldTape = true;
        word('劃錯了？再劃一次就蓋掉。', { step });
      }
    } else {
      pen.tape(seconds);
      bit.wipe = calm ? 0 : 0.01;
      play(seconds * 1000, (p) => {
        bit.wipe = p < 1 ? Math.max(p, 0.01) : 0;
        draw(row);
      }, mine).then(() => mine() && rewrite(bit));
    }
    render();
    say(`${done ? '劃掉了' : '蓋回來了'}：${bit.text.textContent}`);
  }

  /** 立可帶上重寫一次字 */
  const rewrite = (bit: Bit) => {
    if (!calm) bit.text.animate([{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% 0 -20% 0)' }], { duration: 260, easing: 'linear' });
  };

  interface Swipe {
    row: Row;
    bit: Bit;
    id: number;
    base: DOMRect;
    from: [number, number];
    at: number;
    speed: number;
    on: boolean;
    sure: boolean;
  }
  let swipe: Swipe | null = null;
  /** 手上這一下是在劃，之後跟來的 click 不算點 */
  let dragged = false;

  list.addEventListener('pointerdown', (e) => {
    if (swipe || e.button !== 0) return;
    dragged = false;
    // 從方格那邊、從字的右邊空白開始劃都算，不必對準第一個字
    const hit = find(e.target as Element, e.clientY);
    if (!hit || !hit.bit.lines.length) return;
    swipe = { ...hit, id: e.pointerId, base: hit.row.el.getBoundingClientRect(), from: [e.clientX, e.clientY], at: e.timeStamp, speed: 0, on: false, sure: false };
  });

  window.addEventListener('pointermove', (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const { row, bit, base, from } = swipe;
    if (!swipe.on) {
      const [dx, dy] = [Math.abs(e.clientX - from[0]), Math.abs(e.clientY - from[1])];
      if (Math.hypot(dx, dy) < 6) return;
      // 手指歪一點還算不算點，瀏覽器比較清楚：不算的話它就不會送 click
      dragged = e.pointerType !== 'touch';
      if (dy > dx * 1.6) return void (swipe = null); // 往下拖不是在劃
      swipe.on = true;
      hintOff();
      try {
        list.setPointerCapture(e.pointerId);
      } catch {
        // 指標已經放開
      }
      const y = from[1] - base.top;
      const line = bit.lines.reduce((best, l, i) => (Math.abs(l.y - y) < Math.abs(bit.lines[best].y - y) ? i : best), 0);
      const dot = place(bit, line, from[0], from[1], base);
      bit.live = bit.done ? { line, dots: [[...dot, 1]], tape: [clamp(dot[0], 0, 99), clamp(dot[0], 0, 99)] } : { line, dots: [[...dot, 0.9]] };
      root.classList.add('inking');
      if (bit.done) pen.tape(0.2);
      else pen.down();
    }
    const live = bit.live!;
    const span = bit.lines[live.line].w / bit.em;
    for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const [x, y] = place(bit, live.line, p.clientX, p.clientY, base);
      const last = live.dots[live.dots.length - 1];
      const gone = Math.hypot(x - last[0], y - last[1]);
      if (gone < 0.03) continue;
      const speed = gone / Math.max((p.timeStamp - swipe.at) / 1000, 0.002);
      swipe.speed += (speed - swipe.speed) * 0.35;
      swipe.at = p.timeStamp;
      live.dots.push([x, y, last[2] + (wetness(swipe.speed) - last[2]) * 0.4]);
      if (live.tape) live.tape = [Math.min(live.tape[0], clamp(x, 0, span)), Math.max(live.tape[1], clamp(x, 0, span))];
    }
    if (!bit.done) pen.move(swipe.speed);
    if (!swipe.sure && enough(bit)) {
      swipe.sure = true;
      bit.line.classList.toggle('done', !bit.done);
      bit.box.classList.toggle('on', !bit.done);
      pen.sure();
      navigator.vibrate?.(9);
    }
    draw(row);
  });

  /** 視窗座標 → 那行字的 em 座標。離字太遠就夾住，線才不會畫到別行去 */
  const place = (bit: Bit, line: number, x: number, y: number, base: DOMRect): [number, number] => {
    const l = bit.lines[line];
    return [clamp((x - base.left - l.x) / bit.em, -0.32, l.w / bit.em + 0.5), clamp((y - base.top - l.y) / bit.em, -0.6, 0.6)];
  };
  const enough = (bit: Bit) => {
    const live = bit.live!;
    const span = bit.lines[live.line].w / bit.em;
    return live.tape ? (live.tape[1] - live.tape[0]) / span >= 0.6 : coverage(live.dots, span) >= 0.7;
  };

  const letGo = (e: PointerEvent) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const { row, bit, on, sure, speed } = swipe;
    swipe = null;
    root.classList.remove('inking');
    if (!on) return; // 只是點一下：等 click
    pen.up();
    const live = bit.live!;
    if (sure) {
      dragged = true;
      // 手機第一次劃的時候聲音還沒解鎖，放手才准出聲，補一下
      if (e.pointerType !== 'mouse') setTimeout(() => pen.swipe(0.08, 0.1 + Math.min(speed / 200, 0.12)), 0);
      return setDone(row, bit, !bit.done, live.tape ? undefined : pack(live.dots, live.line, bit.lines[live.line].w / bit.em));
    }
    // 沒劃到底：縮回去
    const run = ++bit.run;
    const { dots } = live;
    const from = live.tape?.slice() as [number, number] | undefined;
    play(170, (p) => {
      if (live.tape && from) live.tape = [from[0], from[0] + (from[1] - from[0]) * (1 - p)];
      else live.dots = dots.slice(0, Math.max(1, Math.round(dots.length * (1 - p))));
      if (p === 1) bit.live = undefined;
      draw(row);
    }, () => run === bit.run);
  };
  window.addEventListener('pointerup', letGo);
  window.addEventListener('pointercancel', letGo);
  // iPhone 上劃到一半往下偏，頁面會跟著捲
  list.addEventListener('touchmove', (e) => swipe?.on && e.cancelable && e.preventDefault(), { passive: false });

  /*
   * 點一下的事全部等 click 才做。手機的 click 是放手之後才補上的，落在哪裡看那時候的版面：
   * 在 pointerup 就打開的話，頁面一捲，補上的那一下就按到「刪掉這件」。
   */
  list.addEventListener('click', (e) => {
    const target = e.target as Element;
    const row = rows.get(target.closest<HTMLElement>('.row')?.dataset.id ?? '');
    if (!row?.bits.length) return; // 正打開著的那件自己管
    if (target.closest('.cut')) return void cutOff(row.id);
    if (!target.closest('.box')) return void (dragged || openRow(row.id, target));
    const bit = row.bits.find((b) => b.box.contains(target));
    if (!bit) return;
    hintOff();
    setDone(row, bit, !bit.done);
  });

  async function cutOff(id: string): Promise<void> {
    const row = rows.get(id);
    if (!row) return;
    const at = [...list.children].indexOf(row.el);
    const todo = board().todos.find((t) => t.id === id);
    if (!todo) return; // 連點兩下，已經刪了
    if (openId === id) closeRow(false);
    wordCut(todo.title, apply(remove(id)));
    const [bit] = row.bits;
    pen.tape(0.2);
    // 先用立可帶蓋掉再收起來，看得出是哪一件不見了
    bit.done = false;
    await play(200, (p) => {
      bit.wipe = Math.max(p, 0.01);
      draw(row);
    });
    render();
    const next = (list.children[at] ?? list.children[at - 1])?.querySelector<HTMLElement>('.box');
    if (document.activeElement === document.body && !touch) (next ?? field).focus({ preventScroll: true });
  }

  /* ── 修改、備註、細項 ─────────────────────────────── */

  let shut: ((save: boolean) => void) | null = null;
  function closeRow(save = true): void {
    shut?.(save);
  }
  /** 打開和收起來會推動整張紙。習慣連點兩下的人，第二下會落在換到那裡的東西上，那一下不算 */
  let shifted = -Infinity;
  let last = { x: 0, y: 0 };
  const twice = (e: MouseEvent) => {
    const again = e.timeStamp - shifted < 900 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30;
    if (again && !(e.target as Element).closest('.open textarea')) {
      e.stopPropagation();
      e.preventDefault(); // mousedown 也擋：游標才不會跑掉
    } else if (e.type === 'click') last = { x: e.clientX, y: e.clientY };
  };
  root.addEventListener('mousedown', twice, true);
  root.addEventListener('click', twice, true);

  function openRow(id: string, from?: Element): void {
    if (openId === id) return;
    if (demo) return field.focus(); // 示範的字不用改
    const row = rows.get(id);
    const was = openId && row ? row.el.getBoundingClientRect().top : null;
    closeRow();
    const todo = store.load().todos.find((t) => t.id === id);
    if (!row || !todo) return;
    openId = id;
    row.el.classList.add('open');
    root.classList.add('editing');

    const area = (className: string, value: string, label: string, placeholder = '') => {
      const el = h('textarea', className);
      Object.assign(el, { value, placeholder, rows: 1, spellcheck: false });
      el.setAttribute('aria-label', label);
      el.addEventListener('input', () => grow(el));
      return el;
    };
    const title = area('title', todo.title, '要做的事');
    const notes = area('notes', todo.notes, '備註', '備註');
    const subs = h('ul', 'subs');
    const fields: { el: HTMLTextAreaElement; done: boolean }[] = [];
    const addSub = (text: string, done: boolean) => {
      const li = h('li');
      const el = area('', text, '細項', '拆成小件');
      li.append(h('span', `box ghost${done ? ' on' : ''}`), el);
      fields.push({ el, done });
      subs.append(li);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !el.value && fields.length > 1) {
          e.preventDefault();
          const i = fields.findIndex((f) => f.el === el);
          (fields[i - 1]?.el ?? title).focus();
          fields.splice(i, 1);
          li.remove();
        }
      });
      // 最後一行寫了字，就再給一行空的
      el.addEventListener('input', () => fields.at(-1)!.el === el && el.value && addSub('', false));
      return el;
    };
    todo.subItems.forEach((s) => addSub(s.text, s.completed));
    addSub('', false);

    const gone = h('button', 'plain', '刪掉這件');
    const ok = h('button', 'plain', '寫好了');
    gone.type = ok.type = 'button';
    gone.addEventListener('click', () => cutOff(id));
    ok.addEventListener('click', () => closeRow());
    const tools = h('div', 'tools');
    // 「寫好了」在左邊：打開後這一行可能剛好捲到手指底下，同一個位置再點一次不會變成刪掉
    tools.append(ok, gone);

    // 點哪一格，游標就停在哪一格
    const li = from?.closest('.subs li');
    const cell = from?.closest('.notes') ? notes : ((li && fields[[...row.el.querySelectorAll('.subs li')].indexOf(li)]?.el) ?? title);

    row.bits = [];
    row.sig = '';
    for (const c of [row.under, row.over]) c.width = c.height = 0;
    row.el.replaceChildren(h('span', `box ghost${todo.completed ? ' on' : ''}`), title, subs, notes, tools);
    row.el.onkeydown = (e) => {
      if (picking(e)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        return closeRow(false);
      }
      if (e.key !== 'Enter' || e.target === notes || !(e.target instanceof HTMLTextAreaElement)) return;
      e.preventDefault();
      if (e.target === title) return closeRow();
      const i = fields.findIndex((f) => f.el === e.target);
      if (fields[i].el.value.trim()) (fields[i + 1]?.el ?? addSub('', false)).focus();
      else closeRow();
    };
    // 點到外面就是寫好了。等 click 才收，早一步收的話版面會跳，那一下會點到別的東西。
    // 焦點是用鍵盤移出去的才馬上收；手機放手之後才換焦點、才送 click，所以多等一下
    let pressing = false;
    let letUp = 0;
    const free = (ms: number) => {
      clearTimeout(letUp);
      letUp = window.setTimeout(() => (pressing = false), ms);
    };
    const events = new AbortController();
    const { signal } = events;
    const outside = (e: Event) => e.target instanceof Node && e.target.isConnected && !row.el.contains(e.target);
    document.addEventListener('pointerdown', () => (clearTimeout(letUp), (pressing = true)), { signal, capture: true });
    document.addEventListener('pointerup', () => free(500), { signal, capture: true });
    document.addEventListener('pointercancel', () => free(0), { signal, capture: true });
    document.addEventListener('click', () => free(0), { signal, capture: true });
    document.addEventListener('focusin', (e) => !pressing && outside(e) && closeRow(), { signal });
    // 打開這一行的那次點擊還沒跑完，下一輪再開始聽
    setTimeout(() => document.addEventListener('click', (e) => outside(e) && closeRow(), { signal }));
    // 手機的鍵盤升上來會蓋掉半個螢幕：正在寫的那格要留在看得到的地方
    const view = window.visualViewport;
    view?.addEventListener('resize', () => {
      const at = document.activeElement;
      if (!at || !row.el.contains(at) || view.scale > 1.01) return;
      const under = at.getBoundingClientRect().bottom + 16 - view.offsetTop - view.height;
      if (under > 0) scrollBy({ top: under, behavior });
    }, { signal });

    shut = (save) => {
      shut = null;
      openId = null;
      events.abort();
      row.el.onkeydown = null;
      row.el.classList.remove('open');
      root.classList.remove('editing');
      const next = {
        title: title.value.replace(/\s*\n\s*/g, ' ').trim(),
        notes: notes.value.trim(),
        subItems: fields.filter((f) => f.el.value.trim()).map((f) => ({ text: f.el.value.replace(/\s*\n\s*/g, ' ').trim(), completed: f.done })),
      };
      const now = store.load().todos.find((t) => t.id === id);
      if (save && now) {
        if (!next.title) return void cutEmpty(id, now.title);
        const same = now.title === next.title && now.notes === next.notes && JSON.stringify(now.subItems.map((s) => s.text)) === JSON.stringify(next.subItems.map((s) => s.text));
        if (!same) apply(edit(id, next));
      }
      render();
      shifted = performance.now();
    };

    fit();
    for (const el of row.el.querySelectorAll('textarea')) grow(el);
    settle();
    measure();
    for (const r of rows.values()) draw(r);
    cell.focus({ preventScroll: true });
    // 上面那件剛收起來的話，點的這件要留在手指底下；放不下才往上捲
    if (was !== null) scrollBy(0, row.el.getBoundingClientRect().top - was);
    row.el.scrollIntoView({ block: 'nearest', behavior });
    shifted = performance.now();
  }
  const cutEmpty = (id: string, title: string) => {
    wordCut(title, apply(remove(id)));
    render();
  };

  /* ── 寫 ──────────────────────────────────────── */

  function grow(el: HTMLTextAreaElement): void {
    el.style.height = '0';
    el.style.height = `${el.scrollHeight}px`;
  }

  function write(text: string): void {
    const items = fromText(text).slice(0, 300);
    if (!items.length) return;
    if (demo) endDemo();
    const step = apply(add(items));
    if (items.length > 1) word(`寫上 ${items.length} 件`, { step });
    pen.swipe(0.05, 0.12);
    render();
    follow();
  }

  const saveDraft = () => {
    try {
      if (field.value) localStorage.setItem(DRAFT, field.value);
      else localStorage.removeItem(DRAFT);
    } catch {
      // 不給存就算了，字還在畫面上
    }
  };
  const submit = () => {
    const text = field.value;
    field.value = '';
    saveDraft();
    sync();
    write(text);
  };
  const sync = () => void (put.hidden = !field.value.trim());

  field.addEventListener('keydown', (e) => {
    if (picking(e)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    } else if (e.key === 'ArrowUp' && !field.value) {
      const boxes = list.querySelectorAll<HTMLElement>('.row > .box');
      boxes[boxes.length - 1]?.focus();
    }
  });
  field.addEventListener('input', (e) => {
    // Android 的鍵盤常常不送 Enter，只看得到多了一個換行
    if (field.value.includes('\n') && !(e as InputEvent).isComposing) return submit();
    if (demo && field.value) {
      hintOff();
      endDemo();
      render({ flip: false });
    }
    saveDraft();
    sync();
    const height = field.offsetHeight;
    grow(field);
    if (field.offsetHeight !== height) render();
  });
  field.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!text.trim().includes('\n')) return;
    e.preventDefault();
    write(text);
  });
  put.addEventListener('click', () => {
    submit();
    field.focus({ preventScroll: true });
  });

  /* ── 鍵盤 ─────────────────────────────────────── */

  list.addEventListener('keydown', (e) => {
    const box = (e.target as Element).closest<HTMLElement>('.box');
    if (!box) return;
    const stops = [...list.querySelectorAll<HTMLElement>('button.box'), field];
    const id = box.closest<HTMLElement>('.row')!.dataset.id!;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') stops[stops.indexOf(box) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      const next = stops[stops.indexOf(box) + 1] ?? field;
      cutOff(id).then(() => next.isConnected && next.focus());
    } else if (e.key === 'Enter') openRow(id);
    else return;
    e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    const typing = document.activeElement?.matches('input, textarea, [contenteditable]') ?? false;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      if (typing && (document.activeElement as HTMLTextAreaElement).value) return;
      if (!past.length || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      undo();
    } else if (document.activeElement === document.body && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key.length === 1 || e.key === 'Process') && !['/', ' '].includes(e.key)) {
      field.focus({ preventScroll: true }); // 打開就能寫：不用先點輸入框
    }
  });

  /* ── 撕掉，插到針上 ─────────────────────────────── */

  /** 有一張正在飛過去，還沒插上 */
  let flying = false;
  /** 針多長。螢幕矮的時候縮短，上面留給提示條 */
  const needle = () => (narrow.matches ? 190 : clamp(innerHeight - 355, 200, 400));
  let tall = 0;
  function drawSpike(slips: Board['slips']): void {
    const shown = slips.slice(flying ? 1 : 0);
    const art = spikeArt(shown.map((s) => ({ at: s.at, lines: s.items.length })), (tall = needle()));
    spike.querySelector('.art')!.innerHTML = art.svg;
    spike.dataset.tip = String(art.tip / art.height);
    spike.dataset.top = String(art.top / art.height);
    const things = shown.reduce((sum, s) => sum + s.items.length, 0);
    $('#spike-say').innerHTML = shown.length ? `劃掉 <b>${things}</b> 件` : '做完的<br />插這裡';
    spike.disabled = !shown.length;
    spike.setAttribute('aria-label', shown.length ? `做完的日子：${shown.length} 張，${things} 件。翻翻看` : '做完的紙會插在這裡');
  }

  /** 把現在這張照樣拓一份去飛，真的那張馬上換新，不用等動畫就能繼續寫 */
  function ghost(transform: string): HTMLElement {
    const copy = lift.cloneNode(true) as HTMLElement;
    const [from, to] = [lift.querySelectorAll('canvas'), copy.querySelectorAll('canvas')];
    from.forEach((c, i) => c.width && to[i].getContext('2d')!.drawImage(c, 0, 0));
    for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id');
    copy.classList.add('gone');
    copy.querySelector<HTMLElement>('.fold')!.style.setProperty('--s', getComputedStyle(fold).getPropertyValue('--s')); // 待會狀態變了，紙角不要跟著縮
    copy.inert = true;
    Object.assign(copy.style, { top: `${lift.offsetTop}px`, left: `${lift.offsetLeft}px`, width: `${lift.offsetWidth}px`, height: `${lift.offsetHeight}px`, transform });
    lift.parentElement!.append(copy);
    return copy;
  }

  async function torn(transform: string): Promise<void> {
    hintOff();
    closeRow();
    const paper = calm ? null : ghost(transform);
    const wasDemo = !!demo;
    flying = true;
    const step = apply(tear());
    render({ flip: false });
    drawSpike(store.load().slips);
    if (!touch) field.focus({ preventScroll: true });
    if (sheet.getBoundingClientRect().top < -40) lift.parentElement!.scrollIntoView({ block: 'start' });
    if (paper) await fly(paper);
    flying = false;
    const { slips } = store.load();
    drawSpike(slips);
    pen.stab();
    if (!calm) spike.querySelector('.art')!.animate([{ rotate: '0deg' }, { rotate: '2.6deg' }, { rotate: '-2deg' }, { rotate: '1.1deg' }, { rotate: '-.5deg' }, { rotate: '0deg' }], { duration: 520, easing: 'ease-out' });
    const n = slips[0]?.items.length ?? 0;
    await sleep(700); // 先看它插好，再說話
    if (!wasDemo && past.at(-1) === step) word(`${n} 件，插好了。`, { step });
  }

  function fly(paper: HTMLElement): Promise<unknown> {
    const target = spike.querySelector('svg')!.getBoundingClientRect();
    const start = paper.getBoundingClientRect();
    const turn = paper.style.transform === 'none' ? 0 : 4.6;
    const [w, tall] = [paper.offsetWidth, paper.offsetHeight];
    // 換成以中心為準，後面的縮放才好算
    const own = paper.parentElement!.getBoundingClientRect();
    const home = { x: own.left + paper.offsetLeft + w / 2, y: own.top + paper.offsetTop + tall / 2 };
    const tipX = target.left + target.width / 2;
    const tipY = target.top + target.height * Number(spike.dataset.tip);
    const topY = target.top + target.height * Number(spike.dataset.top) - 8;
    const flat = (target.width * 0.66) / w;
    const at = (x: number, y: number, sx: number, sy: number, turn: number) => `translate(${x - home.x}px, ${y - home.y}px) rotate(${turn}deg) scale(${sx}, ${sy})`;
    paper.style.transformOrigin = '50% 50%';
    pen.fly();
    const from = { x: start.left + start.width / 2, y: start.top + start.height / 2 };
    // 先往下離開夾子，才換到最上層飛過去
    setTimeout(() => (paper.style.zIndex = '6'), 170);
    return paper.animate(
      [
        { transform: at(from.x, from.y, 1, 1, turn), easing: 'ease-out' },
        { transform: at(from.x + 24, from.y + 66, 0.94, 0.94, turn + 1), offset: 0.22, easing: 'cubic-bezier(.6,0,.3,1)' },
        { transform: at(tipX - 14, tipY - target.height * 0.06, flat * 1.2, (target.height * 0.4) / tall, -8), offset: 0.68, easing: 'ease-in' },
        { transform: at(tipX, tipY + 8, flat, (target.width * 0.17) / tall, 2), offset: 0.81, easing: 'ease-in' },
        { transform: at(tipX, topY, flat, (target.width * 0.14) / tall, 0) },
      ],
      { duration: 860 },
    ).finished.finally(() => paper.remove());
  }

  createTear({
    sheet: lift,
    handle: fold,
    calm,
    can: () => !!board().todos.some((t) => t.completed),
    onChange: (on) => root.classList.toggle('tearing', on),
    onTorn: torn,
  });

  spike.addEventListener('click', () => {
    closeRow();
    openDays({ dialog: $<HTMLDialogElement>('#days'), slips: () => store.load().slips, change: apply, onClose: render });
  });

  /* ── 示範 ─────────────────────────────────────── */

  let hinting = 0;
  const hintOff = () => {
    hinting++;
    for (const row of rows.values()) row.hint = 0;
  };
  function drawHint(ctx: CanvasRenderingContext2D, bit: Bit, p: number): void {
    const [line] = bit.lines;
    if (!line) return;
    const span = line.w / bit.em;
    const dots = autoStroke(7, span);
    const t = clamp(p / 0.62, 0, 1);
    const go = t * t * (3 - 2 * t);
    const head = dots[Math.min(dots.length - 1, Math.round(go * (dots.length - 1)))];
    ctx.save();
    ctx.translate(line.x, line.y);
    ctx.globalAlpha = 0.34 * clamp((1 - p) / 0.2, 0, 1);
    drawMarker(ctx, bit.em, dots, { seed: 7, upto: go });
    ctx.globalAlpha *= 2;
    ctx.beginPath();
    ctx.arc((dots[0][0] + (dots[dots.length - 1][0] - dots[0][0]) * go) * bit.em, head[1] * bit.em, bit.em * 0.24, 0, 7);
    ctx.lineWidth = bit.em * 0.045;
    ctx.strokeStyle = '#16141f';
    ctx.stroke();
    ctx.restore();
  }
  async function show(): Promise<void> {
    const me = ++hinting;
    await sleep(900);
    const first = rows.get('demo1');
    if (!demo || !first || me !== hinting) return;
    if (!first.bits[0].done) setDone(first, first.bits[0], true);
    past = [];
    const row = rows.get('demo0')!;
    if (calm) return;
    await sleep(1500);
    while (me === hinting && demo && !row.bits[0].done) {
      await play(1700, (p) => {
        row.hint = p;
        draw(row);
      }, () => me === hinting);
      row.hint = 0;
      draw(row);
      await sleep(900);
    }
  }

  /* ── 開張 ─────────────────────────────────────── */

  const today = () => {
    const now = new Date();
    $('#day').textContent = `${now.getMonth() + 1}/${now.getDate()} 週${'日一二三四五六'[now.getDay()]}`;
  };

  mountMuteButton($<HTMLButtonElement>('#mute'));
  copyButton($('#copy'), () => toText(board().todos), { done: '抄好了', failed: '抄不了' });

  const readFile = async (file: File) => {
    const bytes = await file.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('big5').decode(bytes); // 舊的 Windows 記事本
    }
  };
  createIntake({
    tool: 'todo',
    accept: 'text/plain,.txt,.md,.markdown',
    multiple: true,
    onFiles: async (files) => write((await Promise.all(files.map(readFile))).join('\n')),
    onText: write,
    onReject: () => word('只看得懂 .txt 和 .md，一行一件。'),
    onDrag: (hover) => root.classList.toggle('dropping', !!hover),
  });

  window.addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== 'wemee:todo') return;
    if (demo && !store.fresh()) endDemo();
    if (!openId && !swipe) render();
  });
  window.addEventListener('pagehide', () => closeRow());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) closeRow();
    else today();
  });

  let width = sheet.clientWidth;
  const resized = () => {
    if (sheet.clientWidth === width) return settle();
    width = sheet.clientWidth;
    if (!openId) render({ flip: false });
  };
  // 重排會再改到紙的高度，等下一格再做，不然瀏覽器會抱怨觀察者在繞圈
  new ResizeObserver(() => requestAnimationFrame(resized)).observe(sheet);
  window.addEventListener('scroll', settle, { passive: true });
  window.addEventListener('resize', () => {
    if (!flying && tall !== needle()) drawSpike(store.load().slips);
    settle();
  });
  // 字型是分批下載的，到了字寬會變，線要重新對齊
  document.fonts?.addEventListener('loadingdone', () => !openId && !swipe && render({ flip: false }));

  try {
    field.value = localStorage.getItem(DRAFT) ?? '';
  } catch {
    // 不給讀就當沒有
  }
  if (field.value && demo) endDemo();
  today();
  sync();
  render({ flip: false });
  root.classList.add('ready');
  if (!touch) field.focus({ preventScroll: true });
  if (demo) show();

  debug({
    store,
    write,
    render,
    tearNow: () => torn('none'),
    cross: (i = 0) => {
      const row = [...rows.values()][i];
      if (row) setDone(row, row.bits[0], !row.bits[0].done);
    },
  });
}
