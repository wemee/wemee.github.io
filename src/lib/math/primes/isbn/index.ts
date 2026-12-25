/**
 * 11「抓錯字」的接線：改字、對調、換除數、換店員，還有沒人碰時先搗兩次蛋給你看。
 * 規矩在 check.ts，畫法在 draw.ts。
 */
import { createRng, debug, sound } from '@/lib/kit';
import { $, openRoom, type Room } from '../room';
import { blindSpots, edit, holes, makeBook, parse, reissue, rest, show, swapHoles, total, weights, type Code, type Kind } from './check';
import { draw } from './draw';

/** 店員數一碼要幾秒 */
const PER = 0.09;

export function start(root: HTMLElement): void {
  const status = $(root, '.status'), book = $(root, '.book'), stage = $(root, '.stage');
  const cells = [...book.querySelectorAll<HTMLButtonElement>('button')];
  const divisors = $(root, '.divisors'), only = $(root, '.only');
  const drill = $<HTMLButtonElement>(root, '.drill'), back = $<HTMLButtonElement>(root, '.back-to'), other = $<HTMLButtonElement>(root, '.other'), mine = $<HTMLButtonElement>(root, '.mine'), swapClerk = $<HTMLButtonElement>(root, '.clerk');
  const form = $<HTMLFormElement>(root, 'form'), field = $<HTMLInputElement>(form, 'input'), tools = $(root, '.tools');

  const rng = createRng(Date.now() % 1e9);
  const random = () => rng.int(0, 999999) / 1e6;

  let kind: Kind = 10, divisor = 11;
  /** 原本的書號，和現在櫃檯上這串 */
  let original: Code = parse('7120483560')!, code: Code = [];
  /** 店員數到第幾秒；told 是結果講了沒 */
  let at = 0, told = false, since = 0;
  /** 指針從哪一格開始轉 */
  let from = 0, needle = 0, sum = 0;
  let lead = '', alone = false, xShown = false, tries = 0, tried = false;

  const tell = (s: string) => { status.textContent = s; };
  const clerk = () => (kind === 10 ? '老店員' : '新店員');

  /** 換了書號：店員從頭數一次 */
  function recount(say: string, only = false) {
    lead = say;
    // 原樣的書放行是理所當然的事，前面那句講完就好
    alone = only;
    at = since = 0;
    told = false;
    from = needle;
    tell(`${say}${clerk()}在數……`);
    face();
    if (room.calm) { at = 99; settle(); }
  }

  function verdict(): string {
    const r = rest(code, divisor), e = edit(original, code);
    if (r) {
      const sure = e.type === 'same' ? '這串本來就過不了，不是打錯字了吧。' : `${clerk()}抓到了：除以 ${divisor} 餘 ${r}。`;
      return kind === 13 && e.type !== 'same' && tries >= 4 ? `${sure}提示：找相鄰、剛好差 5 的兩碼對調。` : sure;
    }
    if (e.type === 'same') return `除以 ${divisor} 剛好除盡，放行。`;
    if (kind === 13) {
      const five = e.type === 'swap' && Math.abs(e.a - e.b) === 1 && Math.abs(code[e.a]! - code[e.b]!) === 5;
      return five ? `放行。你騙過新店員了：${show(code[e.a]!)} 和 ${show(code[e.b]!)} 剛好差 5，對調他看不出來。` : '放行。你騙過新店員了，老店員在旁邊搖頭。';
    }
    if (e.type === 'many') return `放行。可是你改了 ${e.count} 碼，改這麼多本來就可能矇到。`;
    return `放行！書號明明是錯的。除以 ${divisor} 有洞。`;
  }

  function settle() {
    if (told) return;
    told = true;
    sum = total(code);
    needle = rest(code, divisor);
    const caught = needle !== 0, edited = edit(original, code).type !== 'same';
    if (edited && caught) tries++;
    tell(alone && !caught && !edited ? lead : lead + verdict());
    if (caught) { sound.thud({ freq: 130, gain: 0.5 }); sound.tone({ freq: 170, to: 90, type: 'square', release: 0.25, gain: 0.12 }); }
    else if (edited) sound.chord(['G4', 'C5', 'E5', 'G5'], { strum: 0.05, gain: 0.3 });
    else sound.tone({ freq: 523, type: 'triangle', release: 0.3, gain: 0.14 });
  }

  function face() {
    const e = edit(original, code), w = weights(kind);
    book.dataset.kind = String(kind);
    cells.forEach((b, i) => {
      b.hidden = i >= kind;
      if (b.hidden) return;
      const changed = code[i] !== original[i];
      b.classList.toggle('changed', changed);
      b.querySelector('small')!.textContent = `×${w[i]}`;
      b.querySelector('b')!.textContent = show(code[i]!);
      b.setAttribute('aria-label', `第 ${i + 1} 碼 ${show(code[i]!)}，乘 ${w[i]}${changed ? `，原本是 ${show(original[i]!)}` : ''}`);
    });
    divisors.hidden = kind === 13;
    only.hidden = kind !== 13;
    for (const b of divisors.querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.m) === divisor));
    drill.hidden = kind === 13 || !holes(divisor).length;
    back.disabled = e.type === 'same';
    back.classList.toggle('main', drill.hidden && e.type !== 'same');
    swapClerk.textContent = kind === 10 ? '新店員' : '老店員';
  }

  /** 櫃檯換上一本書 */
  function put(next: Code, say: string) {
    original = next;
    code = [...next];
    recount(say, say !== '');
  }
  const fresh = (say = '換一本。') => put(makeBook(kind, divisor, random), say);

  function set(i: number, d: number) {
    code[i] = d;
    sound.click();
    const was = original[i]!;
    recount(d === was ? `第 ${i + 1} 碼改回 ${show(d)}。` : `第 ${i + 1} 碼抄成 ${show(d)}。`);
  }
  function step(i: number, by: number) {
    const n = i === 9 && kind === 10 && divisor === 11 ? 11 : 10;
    set(i, (code[i]! + by + n) % n);
  }
  function swap(i: number, j: number) {
    if (i === j || i < 0 || j < 0 || i >= kind || j >= kind) return;
    const a = code[i]!, b = code[j]!;
    if ((a === 10 && j !== 9) || (b === 10 && i !== 9)) return tell('X 只能待在最後一碼。');
    if (a === b) return tell(`兩個都是 ${show(a)}，換了等於沒換。`);
    code[i] = b;
    code[j] = a;
    sound.click();
    recount(`第 ${i + 1}、${j + 1} 碼對調。`);
  }

  function divide(m: number) {
    divisor = m;
    tried = true;
    needle = 0;
    original = reissue(original, m);
    code = [...original];
    const n = holes(m).length;
    recount(n ? `改除以 ${m}，最後一碼照新規矩重配。改一碼漏 ${n} 種、對調漏 ${swapHoles(m)} 種。`
      : m === 13 ? '除以 13 也沒有洞。不過 11 是夠用的質數裡最小的，只要多認一個 X。'
      : '除回 11：改一碼、任兩碼對調，一種都不漏。', true);
  }

  /** 挑牆上一個洞鑽過去 */
  function exploit() {
    const list = holes(divisor);
    if (!list.length) return;
    const h = list[rng.int(0, list.length - 1)]!;
    const low = rng.int(0, 9 - h.diff);
    original = makeBook(10, divisor, random, { at: h.at, digit: low });
    code = [...original];
    code[h.at] = low + h.diff;
    recount(`換一本，第 ${h.at + 1} 碼的 ${low} 抄成 ${low + h.diff}。`);
  }

  function shift(to: Kind) {
    kind = to;
    divisor = to === 10 ? 11 : 10;
    needle = 0;
    tries = 0;
    fresh(to === 13 ? '換新店員：13 碼、除以 10。想辦法騙過他。' : '老店員回來了。');
  }

  /* 沒人碰：改一碼、對調一次，都被抓到，然後停下來等人 */
  const script: [number, () => void][] = [
    [1, () => set(3, (code[3]! + 1) % 10)],
    [3.6, () => { code = [...original]; swap(5, 6); }],
    [6.4, () => { code = [...original]; recount('換你搗蛋：點一碼改它，拖到別碼上對調。', true); }],
  ];
  let idle = 0, demo = 0;
  const touch = () => {
    if (room.touched) return;
    room.touched = true;
    if (demo > 0 && demo < script.length) put(original, '換你搗蛋。');
  };
  root.addEventListener('pointerdown', touch, true);
  root.addEventListener('keydown', touch, true);

  /* 書號上直接動手 */
  cells.forEach((b, i) => {
    let start: { x: number; y: number } | undefined, dragging = false;
    const over = (e: PointerEvent) => cells.findIndex((c) => c !== b && !c.hidden && c === document.elementFromPoint(e.clientX, e.clientY)?.closest('button'));
    const drop = () => { start = undefined; dragging = false; b.style.translate = ''; b.classList.remove('dragging'); for (const c of cells) c.classList.remove('target'); };
    b.addEventListener('pointerdown', (e) => { if (e.button) return; start = { x: e.clientX, y: e.clientY }; b.setPointerCapture(e.pointerId); });
    b.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!dragging && Math.hypot(dx, dy) < 12) return;
      dragging = true;
      b.classList.add('dragging');
      b.style.translate = `${dx}px ${dy}px`;
      // 拖著的那塊自己擋在指頭下面，看底下要先讓開（CSS 的 pointer-events）
      const j = over(e);
      cells.forEach((c, k) => c.classList.toggle('target', k === j));
    });
    b.addEventListener('pointerup', (e) => {
      if (!start) return;
      const moved = dragging, j = moved ? over(e) : -1;
      drop();
      if (!moved) step(i, 1); else if (j >= 0) swap(i, j);
    });
    b.addEventListener('pointercancel', drop);
    // 鍵盤和報讀軟體的點擊沒有指標事件
    b.addEventListener('click', (e) => { if (e.detail === 0) step(i, 1); });
    b.addEventListener('keydown', (e) => {
      const k = e.key.normalize('NFKC').toUpperCase();
      const side = k === 'ARROWLEFT' ? -1 : k === 'ARROWRIGHT' ? 1 : 0;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (side && e.shiftKey) { swap(i, i + side); cells[i + side]?.focus(); }
      else if (side) cells[(i + side + kind) % kind]!.focus();
      else if (k === 'ARROWUP') step(i, 1);
      else if (k === 'ARROWDOWN') step(i, -1);
      else if (/^\d$/.test(k)) set(i, Number(k));
      else if (k === 'X' && i === 9 && kind === 10 && divisor === 11) set(i, 10);
      else return;
      e.preventDefault();
    });
  });

  for (const b of divisors.querySelectorAll('button')) b.addEventListener('click', () => divide(Number(b.dataset.m)));
  drill.addEventListener('click', exploit);
  back.addEventListener('click', () => put(original, '改回去了。'));
  other.addEventListener('click', () => {
    // 第一次換書就給一本尾巴是 X 的
    if (xShown || kind === 13 || divisor !== 11) return fresh();
    xShown = true;
    put(makeBook(10, 11, random, { at: 9, digit: 10 }), '這本尾巴是 X：算出來要填 10，一格寫不下。');
  });
  swapClerk.addEventListener('click', () => shift(kind === 10 ? 13 : 10));
  const typing = (on: boolean) => { form.hidden = !on; tools.hidden = on; };
  mine.addEventListener('click', () => { typing(true); field.value = ''; field.focus({ preventScroll: true }); tell('照書背打 10 碼或 13 碼，連字號可有可無。'); });
  $(form, '.close').addEventListener('click', () => { typing(false); recount(''); mine.focus({ preventScroll: true }); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = parse(field.value);
    if (!next) return tell('看不懂。要 10 碼或 13 碼數字，只有 10 碼的最後一碼可以是 X。');
    kind = next.length as Kind;
    divisor = kind === 10 ? 11 : 10;
    needle = 0;
    tries = 0;
    typing(false);
    field.blur();
    // 別人的書放不放行本來就是要看的事，結果要講出來（報讀軟體只聽得到這裡）
    original = next;
    code = [...next];
    recount('你的書。');
  });

  const room: Room = openRoom(root, {
    update(dt) {
      if (!room.touched && !room.calm && demo < script.length) {
        idle += dt;
        if (idle >= script[demo]![0]) script[demo++]![1]();
      }
      since += told ? dt : 0;
      if (told) return;
      at += dt;
      // 一碼一碼加：指針每次往前轉「這碼 × 輕重」除完剩下的格數
      const w = weights(kind), k = Math.floor(at / PER), part = Math.min(1, (at / PER - k) * 1.6);
      let spot = 0;
      sum = 0;
      for (let i = 0; i <= Math.min(k, kind - 1); i++) {
        const add = code[i]! * w[i]!, share = i === k ? part : 1;
        spot += (add % divisor) * share;
        sum += Math.round(add * share);
      }
      // 上一次停的地方先滑回 0
      needle = (spot + from * Math.max(0, 1 - at / (PER * 2))) % divisor;
      cells.forEach((c, i) => c.classList.toggle('counting', i === k));
      if (k < kind && k !== Math.floor((at - dt) / PER)) sound.tone({ freq: 220 + k * 22, type: 'triangle', release: 0.05, gain: 0.08, id: 'count', gap: 40 });
      if (k >= kind) settle();
    },
    draw({ g, w, h, now }) {
      if (told) cells.forEach((c) => c.classList.remove('counting'));
      const e = edit(original, code);
      draw(g, w, h, {
        stage: room.at(stage), divisor, needle, sum, caught: told ? rest(code, divisor) !== 0 : null, edited: e.type !== 'same', since,
        newClerk: kind === 13, tried, mark: e.type === 'one' && kind === 10 ? { at: e.at, diff: Math.abs(e.to - e.from) } : undefined, time: now, calm: room.calm,
      });
    },
  });

  void document.fonts.load('20px Huninn', '老新店員抓到放行紅洞抄錯不加起來改一碼的洞個沒有橫第幾直差多少唉').then(() => room.loop.step(0));
  code = [...original];
  face();
  recount('');
  if (room.calm) tell('換你搗蛋：點一碼改它，拖到別碼上對調。');
  room.loop.start();
  debug({ loop: room.loop, play: { set, swap, divide, exploit, shift, get code() { return code; }, get original() { return original; } } });
}
