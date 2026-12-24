/** 第一張紙：在上面畫，放手換圓描；下緣那一排圓的黃點決定用幾個。 */
import { debug, onDrag, reducedMotion, share, sound } from '@/lib/kit';
import { createPaper, onLight, quiz, reveal, sfx, type Grip, type Paper } from '../paper';
import type { Pt } from '../paper/pen';
import { chainOf, type Chain } from './circles';
import { DOODLES, fitInto } from './doodles';
import { countAt, drawShow, drawStrokes, edgeAt, rowOf, type Row } from './draw';
import { decode, encode, received, refit, sent } from './link';
import { drawn, lengthOf, loopOf, runs } from './path';
import { Show, guessLaps, lapsOf, remark } from './show';

/** 紙上現在這張圖 */
interface Sheet {
  /** demo 沒人動筆時自己演的　you 你畫的　friend 別人用網址寄來的 */
  by: 'demo' | 'you' | 'friend';
  strokes: Pt[][];
  show: Show;
  row: Row | null;
}

/** 手機直拿、手機橫拿、桌機。手機的兩種和樣式表的斷點一樣（標題疊在圖的上面） */
type Shape = 'tall' | 'flat' | 'wide';
const shapeOf = (w: number, h: number): Shape => (w > 860 ? 'wide' : h < 420 ? 'flat' : 'tall');
/** 每種紙看得到幾格、下緣留多高給那一排圓（直拿還要再留一條給按鈕） */
const VIEW = {
  tall: { x: [-6.5, 6.5], y: [-6.6, 6.6], bottom: 154, row: 98, r: 24 },
  flat: { x: [-6.5, 6.5], y: [-5.2, 5.2], bottom: 84, row: 50, r: 22 },
  wide: { x: [-12.6, 12.6], y: [-8.8, 8.8], bottom: 140, row: 62, r: 36 },
} as const;
/** 示範和朋友寄來的圖畫在哪一塊，讓開左上角的數字 */
const ROOM = {
  tall: { x: [-5, 5], y: [-5.7, 4.1] },
  flat: { x: [-5, 5], y: [-4.9, 4.9] },
  wide: { x: [-8, 9.5], y: [-7, 7.9] },
} as const;

/** 圓愈多愈高，五聲音階怎麼按都不會難聽 */
const SCALE = [0, 2, 4, 7, 9];
const note = (k: number) => {
  const step = Math.min(Math.round(Math.log2(k) * 2.6), 19);
  return 196 * 2 ** ((SCALE[step % 5] + 12 * Math.floor(step / 5)) / 12);
};

export function mountDrawing(stage: HTMLElement, onChain: (chain: Chain, by: Sheet['by']) => void = () => {}): Paper {
  const find = <T extends HTMLElement>(name: string) => stage.querySelector<T>(`[data-fx="${name}"]`)!;
  const hint = find('hint');
  const label = find('label');
  const button = { wipe: find('wipe'), film: find('film'), send: find('send'), know: find('know') };
  const test = quiz();
  const still = reducedMotion();
  /** 從這裡往下是那一排圓，不是紙 */
  const strip = () => box.h - VIEW[box.shape].row - VIEW[box.shape].r - 10;
  const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;

  let sheet: Sheet | null = null;
  /** 上一張，正在淡出 */
  let leaving: { lines: Pt[][]; alpha: number } | null = null;
  /** 正在畫的這一筆，和這張已經寫了哪幾筆 */
  let live: Pt[] = [];
  let strokes: Pt[][] = [];
  let picked: number | null = null;
  let glow: string | null = null;
  /** 演到第幾張示範；null 是有人動過了，不再自己換 */
  let demo: number | null = 0;
  let rest = 0;
  /** 你畫完幾張了 */
  let drawings = 0;
  const box = { x: 0, w: 0, h: 0, shape: shapeOf(stage.clientWidth, stage.clientHeight) };
  const pad = { top: 16, right: 16, bottom: 0, left: 16 };

  const paper: Paper = createPaper(stage, {
    grid: 'square',
    view: ({ w, h }) => {
      const { x, y, bottom } = VIEW[shapeOf(w, h)];
      pad.bottom = bottom;
      return { x: [...x], y: [...y] };
    },
    pad,
    label: '一張格子紙。在上面畫一筆，一串大大小小的圓會照著描一次',
    draw,
  });

  /* ------------------------------------------------ 畫 */

  function layout(p: Paper): void {
    const shape = shapeOf(p.w, p.h);
    const margin = shape !== 'wide' ? null : stage.closest('[data-sheet]')?.querySelector('[data-margin]');
    const x = margin ? margin.getBoundingClientRect().right - stage.getBoundingClientRect().left : 0;
    if (box.w === p.w && box.h === p.h && box.x === x) return;
    const turned = shape !== box.shape;
    Object.assign(box, { x, w: p.w, h: p.h, shape });
    stage.style.setProperty('--fx-left', `${x}px`);
    if (sheet) sheet.row = null;
    if (sheet && turned) again(sheet);
  }

  function rowFor(s: Sheet): Row {
    const wide = box.shape === 'wide';
    const edge = wide ? 44 : 20;
    s.row ??= rowOf(s.show.chain.circles.slice(0, s.show.full), {
      x: box.x + edge,
      width: Math.min(box.w - box.x - edge * 2, 1100),
      y: box.h - VIEW[box.shape].row,
      r: VIEW[box.shape].r,
    });
    return s.row;
  }

  function draw(p: Paper): void {
    layout(p);
    if (leaving) drawStrokes(p, leaving.lines, { pen: 'ink', alpha: leaving.alpha });
    if (sheet) {
      const row = rowFor(sheet);
      const wide = box.shape === 'wide';
      drawShow(p, sheet.show, {
        count: { x: box.x + (wide ? 34 : 14), y: wide ? 18 : 8, size: wide ? Math.min((box.w - box.x) * 0.13, 112) : 62 },
        row,
        lit: picked ?? (glow === 'size' || glow === 'speed' ? 0 : null),
        glow,
        // 你自己畫的墊在底下好比對；其他的先不給看，等它自己從亂線裡冒出來
        strokes: sheet.by === 'you' ? sheet.strokes : undefined,
        need: sheet.by === 'you',
        cut: true,
        small: !wide,
      });
      place(row, sheet.show.k);
    } else drawStrokes(p, strokes, { pen: 'ink' });
    if (live.length > 1) drawStrokes(p, [live], { pen: 'ink' });
  }

  /* ------------------------------------------------ 黃點：用幾個圓 */

  const grip: Grip = paper.grip({
    at: [0, 0],
    label: '用幾個圓',
    sound: false,
    lock: (at) => {
      const row = sheet?.row;
      if (!row) return at;
      const [x] = paper.px(at);
      return paper.inv([Math.min(Math.max(x, row.edge[0]), row.edge[row.edge.length - 1]), row.y]);
    },
    start: () => {
      sfx.tap();
      demo = null;
    },
    move: (at) => sheet?.row && use(countAt(sheet.row, paper.px(at)[0])),
    end: () => sheet && use(Math.round(sheet.show.k)),
    say: () => (sheet ? `${Math.round(sheet.show.k)} 個圓，${remark(sheet.show)}` : ''),
  });

  // 方向鍵一次一個圓，不是一次幾 px
  stage.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -999, End: 999 }[e.key];
    if (e.target !== grip.el || !sheet || !by) return;
    e.preventDefault();
    e.stopPropagation();
    demo = null;
    paper.touch();
    use(Math.round(sheet.show.goal) + by * (e.shiftKey ? 10 : 1));
  }, { capture: true });

  function use(k: number): void {
    if (!sheet) return;
    sheet.show.use(k);
    if (k < 6) reveal('pulled');
    if (still) settle();
    say({ you: '再畫一筆，就是新的一張', demo: '換你，在紙上畫一筆', friend: '換你畫一張寄回去' }[sheet.by]);
    button.know.hidden = true;
  }

  /** 黃點跟著現在的圓數走；手抓著的時候不要跟手搶 */
  function place(row: Row, k: number): void {
    grip.show(sheet?.show.phase !== 'wait');
    if ('held' in grip.el.dataset) return;
    const [x, y] = paper.px(grip.at);
    const to = edgeAt(row, k);
    if (Math.abs(x - to) + Math.abs(y - row.y) > 0.05) grip.put(paper.inv([to, row.y]));
  }

  /* ------------------------------------------------ 換一張 */

  function put(by: Sheet['by'], lines: Pt[][], chain: Chain, delay?: number): void {
    const show = new Show(chain, by === 'friend' ? guessLaps(chain, received(chain)) : lapsOf(chain, drawings > 1), delay, {
      grow: (k) => (by !== 'demo' || demo === null) && sound.pluck(note(k), { gain: 0.16, id: 'grow', gap: 55 }),
      last: () => by === 'you' && say(''),
      done: finished,
    });
    unpick();
    sheet = { by, strokes: lines, show, row: null };
    onChain(chain, by);
    if (still) {
      show.finish();
      settle();
    }
    paper.redraw();
  }

  /** 手機轉了方向：同一張圖重新放進這張紙，不然會跑出去 */
  function again({ by, show }: Sheet): void {
    const chain = refit(show.chain, ROOM[box.shape]);
    const { points, down } = chain.loop;
    const old = drawings;
    put(by, runs(down).map(([a, b]) => points.slice(a, b + 1)), chain);
    if (by !== 'demo') sheet?.show.finish();
    drawings = old;
  }

  /** 不要動畫的人：一次走到定位 */
  function settle(): void {
    for (let i = 0; i < 60; i++) sheet?.show.step(1 / 60);
    if (sheet) sheet.show.t = 0.12;
    paper.redraw();
  }

  function leave(): void {
    forget();
    unstamp();
    if (sheet && sheet.show.phase !== 'wait') leaving = { lines: sheet.show.trace.ink(), alpha: 0.8 };
    sheet = null;
    grip.show(false);
    unpick();
  }

  /** 甲上是蓋在那一張上的，那張走了就跟著淡掉。得分欄的小章、紅勾、紀錄都留著 */
  function unstamp(): void {
    for (const stamp of stage.querySelectorAll('.stage-stamp')) {
      if (still) stamp.remove();
      else stamp.animate({ opacity: [1, 0] }, { duration: 270, fill: 'forwards' }).onfinish = () => stamp.remove();
    }
  }

  function finished(): void {
    if (!sheet) return;
    rest = 0;
    if (sheet.by === 'demo') return;
    if (paper.touched) sound.chord(['G4', 'B4', 'D5', 'G5'], { strum: 0.05, gain: 0.1 });
    if (sheet.by === 'friend') {
      button.know.hidden = true;
      if (guessed === null) say('描完了。換你畫一張寄回去');
      return;
    }
    const { need } = sheet.show;
    drawings++;
    reveal('drawn');
    say('抓黃點往左拉，把圓收回來');
    show(button.film, button.send);
    if (need === 1) test.check(0);
    else if (need === 2) test.check(1);
    else if (need > 30) test.check(2);
    if (!test.passed) test.say(need === 3 ? '剛剛那張要 3 個，差一個' : `剛剛那張要 ${need} 個`);
  }

  function say(text: string): void {
    hint.textContent = text;
    hint.hidden = !text;
  }
  function show(...which: HTMLElement[]): void {
    for (const b of which) b.hidden = false;
    stage.dataset.tools = '';
  }
  function hideAll(): void {
    for (const b of Object.values(button)) b.hidden = true;
    delete stage.dataset.tools;
  }

  /* ------------------------------------------------ 你畫 */

  let started = false;
  /** 上一筆什麼時候放手的 */
  let lifted = 0;
  let rect = stage.getBoundingClientRect();
  onDrag(paper.canvas, {
    start: (p) => {
      if (p.y > strip()) return pick(p);
      rect = paper.canvas.getBoundingClientRect();
      started = false;
      live = [paper.inv([p.x, p.y])];
    },
    move: (p) => {
      if (!live.length) return void pick(p);
      // 一幀裡可能有好幾個點，全部拿來用，畫快的時候線才不會有稜角
      const events = p.event.getCoalescedEvents?.() ?? [];
      for (const e of events.length ? events : [p.event]) live.push(paper.inv([e.clientX - rect.left, e.clientY - rect.top]));
      if (!started && lengthOf(live) > 0.25) begin();
      if (started) sfx.scratch(Math.hypot(p.dx, p.dy) / 14);
      paper.redraw();
    },
    end: () => {
      const stroke = live;
      live = [];
      if (!stroke.length || !started) return;
      if (drawn(stroke)) strokes.push(stroke);
      if (strokes.length) hand();
      else say('太短了，畫大一點');
      paper.redraw();
    },
  });

  /** 真的動筆了，不是只點一下 */
  function begin(): void {
    started = true;
    demo = null;
    paper.touch();
    sfx.tap();
    // 還在打草稿就是還沒寫完，接著加；描完了才是新的一張。不要動畫的人一放手就描完，改看隔了多久
    const more = sheet?.by === 'you' && (sheet.show.phase !== 'done' || (still && performance.now() - lifted < 1800));
    if (!more) {
      leave();
      strokes = [];
    } else {
      sheet = null;
      unstamp();
      unpick();
    }
    grip.show(false);
    hideAll();
    say('');
  }

  /** 交給圓。等一下下再動，因為你可能還在寫下一筆 */
  function hand(): void {
    lifted = performance.now();
    put('you', strokes.slice(), chainOf(loopOf(strokes)), strokes.length > 1 ? 1.1 : 0.75);
    show(button.wipe);
    if (!still) say('還沒畫完就繼續，我等你');
  }

  /* ------------------------------------------------ 點一個圓 */

  function pick({ x, y }: { x: number; y: number }): boolean {
    const row = sheet?.row;
    if (!row || !sheet) return false;
    let best: number | null = null;
    let near = 22;
    const high = Math.max(Math.abs(y - row.y) - row.at[0].r, 0);
    for (let i = 0; i < row.at.length && near > 0; i++) {
      const d = Math.max(Math.abs(row.at[i].x - x) - row.at[i].r, high);
      if (d < near) [near, best] = [d, i];
    }
    if (best === picked) return best !== null;
    unpick();
    if (best === null) return false;
    picked = best;
    sound.pluck(note(best + 1), { gain: 0.12, id: 'pick', gap: 50 });
    reveal('picked');
    const { f } = sheet.show.chain.circles[best];
    label.textContent = `第 ${best + 1} 個，${f > 0 ? '逆' : '順'}時針 ${Math.abs(f)} 圈`;
    label.hidden = false;
    const half = 110;
    label.style.left = `${Math.min(Math.max(row.at[best].x, box.x + half), box.w - half)}px`;
    label.style.top = `${row.y - row.at[best].r - 12}px`;
    return true;
  }
  function unpick(): void {
    picked = null;
    label.hidden = true;
    paper.redraw();
  }
  paper.canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const { left, top } = paper.canvas.getBoundingClientRect();
    const low = e.clientY - top > strip();
    if (low) pick({ x: e.clientX - left, y: e.clientY - top });
    else if (picked !== null) unpick();
    if (!low) paper.canvas.style.cursor = 'crosshair';
  });
  paper.canvas.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && picked !== null && unpick());
  onLight((part) => {
    glow = part;
    paper.redraw();
  });

  /* ------------------------------------------------ 按鈕 */

  button.wipe.addEventListener('click', () => {
    demo = null;
    paper.touch();
    sfx.flip();
    leave();
    strokes = [];
    hideAll();
    say('在這張紙上畫一筆');
  });

  button.send.addEventListener('click', async () => {
    if (!sheet) return;
    const { chain } = sheet.show;
    const url = `${location.origin}/math/fourier/#${encode(chain)}`;
    const text = `我畫了一張圖，拆成 ${sent(chain)} 個圓。從 1 個開始看，你到第幾個認得出來？`;
    // 用滑鼠的人多半是要自己貼，不用跳系統面板
    const result = mouse
      ? await navigator.clipboard.writeText(`${text}\n${url}`).then(() => 'copied', () => 'failed')
      : await share({ text, url });
    if (result === 'copied') say('網址複製好了，貼給朋友');
    else if (result === 'failed') say('這個瀏覽器不讓我複製，改存動畫圖吧');
  });

  const filmLabel = button.film.textContent!;
  let making: AbortController | null = null;
  let ready: File | null = null;
  button.film.addEventListener('click', async () => {
    if (ready) return deliver(ready);
    if (making || !sheet) return;
    making = new AbortController();
    const { signal } = making;
    try {
      const { film } = await import('./film');
      const blob = await film(sheet.show.chain, { full: sheet.show.full, signal, tell: (k) => (button.film.textContent = `正在描 ${Math.round(k * 100)}%`) });
      ready = new File([blob], 'fourier.gif', { type: 'image/gif' });
      // 手機要在「點下去」的當下才准開分享面板，所以多點一次
      if (mouse) return deliver(ready);
      button.film.textContent = '描好了，點我存';
    } catch (error) {
      if ((error as Error).name !== 'AbortError') throw error;
    } finally {
      making = null;
    }
  });
  async function deliver(file: File): Promise<void> {
    // 不能分享檔案的瀏覽器，share 會改去複製文字，這裡不需要
    if (!mouse && navigator.canShare?.({ files: [file] })) {
      const result = await share({ text: '圓圈照著描的', files: [file] });
      if (result === 'shared' || result === 'cancelled') return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    button.film.textContent = filmLabel;
  }
  /** 換了一張，之前那張動畫圖就不算數 */
  function forget(): void {
    making?.abort();
    ready = null;
    button.film.textContent = filmLabel;
  }

  /* ------------------------------------------------ 朋友寄來的 */

  let guessed: number | null = null;
  button.know.addEventListener('click', () => {
    if (sheet?.by !== 'friend') return;
    guessed = Math.max(Math.round(sheet.show.k), 1);
    button.know.hidden = true;
    paper.touch();
    say(`第 ${guessed} 個就認出來了。換你畫一張寄回去`);
    sheet.show.hurry();
  });

  function receive(): boolean {
    const chain = decode(location.hash.slice(1));
    if (!chain) return false;
    demo = null;
    guessed = null;
    leave();
    hideAll();
    put('friend', [], refit(chain, ROOM[box.shape]), 0.8);
    say('朋友寄來的。認出來就按「我知道了」');
    if (!still) show(button.know);
    return true;
  }
  addEventListener('hashchange', receive);

  /* ------------------------------------------------ 開場 */

  function perform(): void {
    const lines = fitInto(DOODLES[(demo ?? 0) % DOODLES.length], ROOM[box.shape]);
    put('demo', lines, chainOf(loopOf(lines)), 0.15);
  }

  paper.refit();
  if (!receive()) perform();
  paper.play((dt) => {
    if (leaving && (leaving.alpha -= dt * 3) <= 0) leaving = null;
    if (still || !sheet) return;
    sheet.show.step(dt);
    if (sheet.show.phase === 'lap' && sheet.by !== 'demo') sfx.scratch(0.2);
    if (demo === null || sheet.by !== 'demo' || sheet.show.phase !== 'done') return;
    if ((rest += dt) < 3.4) return;
    demo++;
    leave();
    perform();
  });

  debug({
    paper,
    get sheet() {
      return sheet;
    },
    skip: () => sheet?.show.finish(),
    draw: (lines: Pt[][]) => {
      begin();
      strokes = lines;
      hand();
    },
  });
  return paper;
}
