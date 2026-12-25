/** 181 那一頁的接線：畫、翻成數字、猜、燈亮、找那一格 */
import { clamp, debug, onDrag, shareCanvas, sound } from '@/lib/kit';
import { inView, lampTone } from '../night';
import { $, grow, openRoom, type Room } from '../room';
import { lens, poster, stage, type Board, type Picture } from './draw';
import { CELLS, SIDE, apply, toDigits, type Guess } from './number';
import { FIRST, letter } from './pictures';

type Phase = 'draw' | 'read' | 'seek' | 'prime';

/** 整張翻成數字要幾秒、前三次慢慢猜每次幾秒、全部大約幾秒猜完 */
const READ = 1.1, SLOW = 0.36, SEEK = 2.7;
/** 第一次看的人還要讀底下那句「亮的是 8」，翻慢一點 */
const FIRST_READ = 2;
const COUNT = ['零', '一', '兩', '三', '四', '五', '六', '七', '八', '九'];

/** 用手指的裝置：一格很小，要按著看放大鏡 */
const touch = matchMedia('(pointer: coarse)');

const rowCol = (i: number) => `第 ${Math.floor(i / SIDE) + 1} 列第 ${(i % SIDE) + 1} 格`;

export function start(root: HTMLElement): void {
  const area = $(root, '.board'), status = $(root, '.status'), fine = $(root, '.fine'), where = $(root, '.where');
  const header = $(root, 'header'), foot = $(root, '.foot');
  const main = $<HTMLButtonElement>(root, '.main'), show = $<HTMLButtonElement>(root, '.show'), copy = $<HTMLButtonElement>(root, '.copy'), save = $<HTMLButtonElement>(root, '.save');
  const word = $<HTMLInputElement>(root, '.word');

  let phase: Phase = 'draw';
  let lit = [...FIRST];
  /** 訪客動過這張圖了沒。沒動過的話，看完就清空換他畫 */
  let mine = false;
  let original = toDigits(lit), prime = '', shown = original;
  let clock = 0, read = 0, glow = 0, hop = 0;
  let worker: Worker | undefined;
  /** worker 猜好的，和畫面演到第幾個 */
  let tried: Guess[] = [], played = 0, owed = 0;
  let trials: { at: number; to: string; t: number; life: number }[] = [];
  let hit: Guess | null = null;
  /** 訪客找到或看過答案的格子 */
  let known: number[] = [];
  let undone = false;
  /** 上次按「指給我看」那顆是什麼時候 */
  let told = 0;
  /** 放大鏡對著哪裡（畫布座標）；finger 的話鏡片要讓到手指上方 */
  let aim: { x: number; y: number; finger: boolean } | null = null;
  let cursor: number | undefined;
  let board: Board = { x: 0, y: 0, c: 20 }, ground = 0;

  // 空格只出現在數字旁邊，換成不斷行的，才不會把「400 位」拆成兩行
  const solid = (text: string) => text.replaceAll(' ', '\u00a0');
  const say = (text: string, small = '') => { status.textContent = solid(text); fine.textContent = solid(small); };

  function go(to: Phase) {
    phase = to;
    clock = 0;
    root.dataset.phase = to;
    const busy = to === 'read' || to === 'seek';
    main.setAttribute('aria-disabled', String(busy));
    main.textContent = to === 'prime' ? (mine ? '回去畫' : '換你畫') : busy ? '在猜了' : '變成質數';
  }

  /** 回到可以畫的樣子。猜到一半的就不猜了 */
  function toDraw(text = '拖過去就亮，沿著亮的拖就擦掉。') {
    worker?.terminate();
    tried = [];
    trials = [];
    read = played = owed = 0;
    aim = null;
    known = [];
    hit = null;
    if (phase !== 'draw') go('draw');
    say(text);
  }

  function seek() {
    if (phase !== 'draw') return;
    shown = original = toDigits(lit);
    undone = false;
    say(`亮的是 8，暗的是 1。從左上讀到右下，整張圖是一個 ${CELLS} 位的數。`);
    go('read');
    const mate = (worker = new Worker(new URL('./seek.worker.ts', import.meta.url), { type: 'module' }));
    mate.onmessage = ({ data }: MessageEvent<Guess[]>) => { tried.push(...data); if (!data.at(-1)!.by) mate.terminate(); };
    mate.onerror = () => toDraw('猜到一半當掉了。再按一次看看。');
    mate.postMessage(original);
  }

  /** 猜第 played 次。中的那次不閃，不然就看到改哪一格了 */
  function play() {
    const guess = tried[played++]!;
    if (!guess.by) return found(guess);
    const slow = played <= 3;
    for (const { at, to } of guess.changes) trials.push({ at, to, t: 0, life: slow ? SLOW : 0.2 });
    if (trials.length > 26) trials.splice(0, trials.length - 26);
    const n = guess.changes.length, before = tried[played - 2]?.changes.length;
    if (before && n > before) say(`改${COUNT[before]}格都沒中，改${COUNT[n]}格看看。`);
    fine.textContent = `第 ${played} 次${n ? '' : '，先不改'}${slow ? (guess.by > 0 ? `：被 ${guess.by} 分掉了` : '：算過了，不是') : ''}`;
    sound.tone({ freq: slow ? 196 : 240 + (played % 7) * 36, type: 'triangle', release: slow ? 0.12 : 0.04, gain: slow ? 0.14 : 0.08, id: 'try', gap: 45 });
  }

  function found(guess: Guess) {
    hit = guess;
    prime = shown = apply(original, guess.changes);
    trials = [];
    known = [];
    told = -1;
    hop = room.calm ? 0 : 1;
    root.dataset.mine = String(mine);
    show.classList.remove('hot');
    go('prime');
    const n = guess.changes.length;
    show.hidden = !n;
    show.textContent = '指給我看';
    say(`第 ${played} 次中了，這張圖是一個 ${CELLS} 位的質數。${n ? `只改了${COUNT[n]}格，${touch.matches ? '按著圖找找看。' : '找得到嗎？'}` : '一格都沒改，它本來就是。'}`, '嚴格說是幾乎確定：它通過了 40 輪隨機檢查。');
    sound.thud({ freq: 110 });
    sound.chord(['G4', 'B4', 'D5', 'G5'], { strum: 0.05, gain: 0.3 });
  }

  const swapped = (at: number) => `${original[at]} 換成了 ${prime[at]}`;
  /** 說這一格有沒有被改過 */
  function point(at: number) {
    if (!hit || known.length === hit.changes.length) return;
    if (known.includes(at)) return;
    if (prime[at] === original[at]) {
      say(`${rowCol(at)}沒動過，本來就是 ${original[at]}。再找找。`);
      sound.tone({ freq: 180, to: 140, type: 'triangle', release: 0.14, gain: 0.16 });
      return;
    }
    known.push(at);
    const left = hit.changes.length - known.length;
    say(left ? `找到一格，${swapped(at)}。還有${COUNT[left]}格。` : `就是這格，${swapped(at)}。眼睛真好！改回去的話，燈會怎樣？`);
    sound.tone({ freq: lampTone(Number(prime[at])), gain: 0.25, release: 0.8 });
    if (!left) offer();
  }

  /** 找到了，接著就請他把那格改回去：最有說服力的是這一下 */
  function offer() { show.textContent = '改回去看看'; show.classList.add('hot'); }

  /** 先指出來；指過了就變成開關：改回去，燈就熄 */
  function reveal() {
    // 連點兩下的人要看的是答案，不要第二下就把它改回去
    if (!hit || clock - told < 0.5) return;
    told = clock;
    if (known.length < hit.changes.length) {
      known = hit.changes.map((c) => c.at);
      say(`在這裡：${known.map((at) => `${rowCol(at)}，${swapped(at)}`).join('；')}。改回去的話，燈會怎樣？`);
      offer();
      return;
    }
    undone = !undone;
    shown = undone ? original : prime;
    show.textContent = undone ? '再改成質數' : '改回去看看';
    say(undone ? '改回原來的樣子，燈就熄了。它不是質數。' : `又是質數了，只差${COUNT[known.length]}格。`);
    if (undone) sound.tone({ freq: 220, to: 110, type: 'triangle', release: 0.25, gain: 0.2 });
    else sound.chord(['G4', 'D5', 'G5'], { strum: 0.04, gain: 0.25 });
  }

  /* ---- 畫 */
  /** 這一筆是塗還是擦。從亮的格子起筆時還不知道（null）：往暗的走是接著畫，沿著亮的走是要擦 */
  let brush: boolean | null = true, from = 0;
  const cell = (x: number, y: number) => clamp(Math.floor(y / board.c), 0, SIDE - 1) * SIDE + clamp(Math.floor(x / board.c), 0, SIDE - 1);
  function dab(at: number, on: boolean) {
    if (lit[at] === on) return;
    lit[at] = on;
    sound.tone({ freq: (on ? 660 : 330) - Math.floor(at / SIDE) * 12, type: 'triangle', release: 0.05, gain: 0.08, id: 'paint', gap: 40 });
  }
  function begin(at: number) {
    mine = true;
    from = at;
    brush = lit[at] ? null : true;
    if (brush) dab(at, true);
  }
  function paint(at: number) {
    if (at === from) return;
    // 手指甩得快會跳過好幾格，中間要補起來
    const x0 = from % SIDE, y0 = Math.floor(from / SIDE), dx = (at % SIDE) - x0, dy = Math.floor(at / SIDE) - y0;
    const n = Math.max(Math.abs(dx), Math.abs(dy));
    for (let k = 1; k <= n; k++) {
      const i = Math.round(y0 + (dy * k) / n) * SIDE + Math.round(x0 + (dx * k) / n);
      if (brush === null) { brush = !lit[i]; if (!brush) dab(from, false); }
      dab(i, brush);
    }
    from = at;
  }
  function look(x: number, y: number, finger: boolean) {
    aim = { x: board.x + clamp(x, 0, board.c * SIDE - 1), y: board.y + clamp(y, 0, board.c * SIDE - 1), finger };
  }

  onDrag(area, {
    start(p) {
      room.touched = true;
      cursor = undefined;
      if (phase === 'prime') return look(p.x, p.y, p.event.pointerType !== 'mouse');
      toDraw();
      begin(cell(p.x, p.y));
    },
    move(p) {
      if (phase === 'prime') look(p.x, p.y, p.event.pointerType !== 'mouse');
      else if (phase === 'draw') paint(cell(p.x, p.y));
    },
    end(p, cancelled) {
      // 點一下亮的就是擦掉它
      if (phase === 'draw' && brush === null && !cancelled) dab(from, false);
      if (phase !== 'prime' || !aim) return;
      if (!cancelled) point(cell(p.x, p.y));
      if (aim.finger) aim = null;
    },
  });
  area.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || phase !== 'prime') return;
    const r = area.getBoundingClientRect();
    cursor = undefined;
    look(e.clientX - r.left, e.clientY - r.top, false);
  });
  area.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') aim = null; });

  const MOVES: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  area.addEventListener('keydown', (e) => {
    const move = MOVES[e.code], press = e.code === 'Space' || e.code === 'Enter';
    if ((!move && !press) || !inView(root) || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    room.touched = true;
    if (phase === 'read' || phase === 'seek') toDraw();
    if (cursor === undefined) cursor = SIDE * 9 + 9;
    else if (move) cursor = clamp(Math.floor(cursor / SIDE) + move[1], 0, SIDE - 1) * SIDE + clamp((cursor % SIDE) + move[0], 0, SIDE - 1);
    if (phase === 'prime') {
      look(((cursor % SIDE) + 0.5) * board.c, (Math.floor(cursor / SIDE) + 0.5) * board.c, false);
      if (press && !e.repeat) point(cursor);
    } else if (press) {
      mine = true;
      dab(cursor, !lit[cursor]);
    }
    where.textContent = `${rowCol(cursor)}，${phase === 'prime' ? shown[cursor] : lit[cursor] ? '亮' : '暗'}`;
  });
  area.addEventListener('blur', () => { cursor = undefined; aim = null; });

  /* ---- 按鈕 */
  main.addEventListener('click', () => {
    room.touched = true;
    if (phase === 'draw') return void writing.then(seek);
    if (phase !== 'prime') return;
    // 一路連點過來的人，手停下來之前不要把結果收走
    if (clock < 0.8) { clock = Math.min(clock, 0.3); return; }
    if (!mine) lit.fill(false);
    toDraw(mine ? undefined : '換你畫。拖過去就亮，沿著亮的拖就擦掉。');
  });
  $(root, '.clear').addEventListener('click', () => { room.touched = mine = true; lit.fill(false); toDraw(); });
  show.addEventListener('click', reveal);

  /** 字還在變成點陣（字型要下載）。這時候按下去要等它，不然猜的是上一張圖 */
  let writing = Promise.resolve();
  async function write() {
    const last = [...new Intl.Segmenter('zh-Hant').segment(word.value.trim())].at(-1)?.segment;
    word.value = last ?? '';
    if (!last) return;
    room.touched = mine = true;
    toDraw();
    const picture = await letter(last);
    if (word.value === last && phase === 'draw') lit = picture;
  }
  // 注音打到一半還不是字，等選好了再畫
  word.addEventListener('input', (e) => { if (!(e as InputEvent).isComposing) writing = write(); });
  word.addEventListener('compositionend', () => { writing = write(); });
  word.addEventListener('focus', () => word.select());
  // 229：Safari 選字按的那下 Enter，isComposing 已經是 false 了
  word.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { word.blur(); void writing.then(seek); } });

  // 捲下去讀文章時，焦點還留在剛按過的按鈕上，空白鍵要拿來捲頁
  root.addEventListener('keydown', (e) => { if (e.code === 'Space' && !inView(root) && e.target instanceof HTMLButtonElement) e.target.blur(); }, true);

  const flash = (b: HTMLButtonElement, text: string) => {
    const was = b.dataset.name ??= b.textContent!;
    b.textContent = text;
    setTimeout(() => { b.textContent = was; }, 1600);
  };
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(shown); flash(copy, '複製好了'); } catch { flash(copy, '複製不了'); }
  });
  save.addEventListener('click', async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const title = `這張圖是一個 ${CELLS} 位的質數`, n = hit!.changes.length;
    poster(canvas.getContext('2d')!, { lit, digits: prime, read: CELLS, trials: [], glow: 1, rings: [] }, title, n ? `電腦只換掉${COUNT[n]}格，找得到嗎？` : '一格都沒改，畫完就是。');
    const result = await shareCanvas(canvas, { text: title, name: 'prime-181.png' });
    if (result === 'downloaded') flash(save, '存好了');
    else if (result === 'failed') flash(save, '存不了');
  });

  /* ---- 畫面 */
  /** 畫板放在標題和下面那排字中間，能多大就多大。寬的時候標題在左邊，畫板可以從頂欄底下開始 */
  function place({ w, at }: Room) {
    const f = at(foot), wide = w >= 1000;
    const top = wide ? 80 : at(header).bottom + 12, floor = f.y - (wide ? 18 : 4);
    const c = Math.floor(Math.min((w - 30) / SIDE, (floor - top - (wide ? 62 : 6)) / SIDE, 30));
    board = { x: Math.round((w - c * SIDE) / 2), y: Math.round(top), c };
    ground = wide ? floor : Math.min(floor, top + c * SIDE + 84);
    Object.assign(area.style, { left: `${board.x}px`, top: `${board.y}px`, width: `${c * SIDE}px`, height: `${c * SIDE}px` });
  }

  const room: Room = openRoom(root, {
    resize: place,
    update(dt, { calm, touched, now }) {
      clock += dt;
      // 沒人碰就自己做一次給他看，只做一次
      if (phase === 'draw' && !touched && !calm && now > 1.2) seek();
      if (phase === 'read') {
        const before = Math.floor(read / SIDE);
        read = calm ? CELLS : Math.min(CELLS, (clock / (mine ? READ : FIRST_READ)) * CELLS);
        if (Math.floor(read / SIDE) > before) sound.tone({ freq: 300 + before * 14, type: 'triangle', release: 0.04, gain: 0.07, id: 'read' });
        if (read === CELLS) { go('seek'); say('換掉一格，看是不是質數。不是就換別格。'); }
      } else if (phase === 'seek') {
        const done = tried.at(-1)?.by === 0, left = tried.length - played;
        if (calm) { if (done) { played = tried.length; found(tried.at(-1)!); } }
        else if (played < 3) { if (left && clock > played * SLOW) play(); }
        else if (clock > 3 * SLOW) {
          // 前面慢慢猜，後面照時間趕完；worker 還沒猜到就先照手上有的演
          owed = Math.min(left, owed + dt * (done ? Math.max(24, left / Math.max(0.12, SEEK - clock)) : 90));
          for (; owed >= 1 && phase === 'seek'; owed--) play();
        }
      }
      for (const t of trials) t.t += dt / t.life;
      trials = trials.filter((t) => t.t < 1);
      const bright = phase === 'prime' && !undone;
      glow = bright ? grow(glow, dt, 0.45, calm) : Math.max(0, glow - dt * 5);
      hop = Math.max(0, hop - dt / 0.5);
    },
    draw({ g, w, h, now }) {
      const picture: Picture = { lit, digits: shown, read, trials, glow, rings: known, cursor: phase === 'prime' ? undefined : cursor };
      stage(g, { w, h, ground, board, now, hop: Math.sin(hop * Math.PI) }, picture);
      if (phase !== 'prime' || !aim) return;
      const r = w < 700 ? 66 : 84, off = r + 34;
      let lx = aim.x, ly = aim.y;
      if (aim.finger) {
        // 放在手指上方。上面沒位子了就繞到旁邊，離手指一樣遠
        ly = Math.max(aim.y - off, board.y + r - 4);
        lx += (lx < w / 2 ? 1 : -1) * Math.sqrt(Math.max(0, off * off - (aim.y - ly) ** 2));
      }
      lens(g, board, { ...picture, cursor: cell(aim.x - board.x, aim.y - board.y) }, aim.x, aim.y, lx, ly, r);
    },
  });

  go('draw');
  say(room.calm ? '按下去，這張圖就會變成質數。想先改幾筆也可以。' : '');
  void document.fonts.load('20px Huninn', '0123456789');
  debug({ loop: room.loop, play: { seek, reveal, point, get phase() { return phase; }, get hit() { return hit; }, get prime() { return prime; }, get shown() { return shown; }, get tried() { return tried.length; }, get lit() { return lit; } } });
  room.loop.start();
}
