/** 127 那一頁的接線：按鈕、worker、聲音，還有沒人碰時自己跑的第一張 */
import { debug, sound } from '@/lib/kit';
import { recordOf } from '@/data/unsolved';
import { inView } from '../night';
import { $, openRoom, type Room } from '../room';
import { Booth, QUEUE, type Noise } from './booth';
import { createWall, draw, onMachine, place, type Place } from './draw';
import { comma, FIRST, fullFrom, refuse, years } from './lottery';
import type { Pace } from './march.worker';
import type { Ask, Reply } from './ticket.worker';

const NOISES: Record<Noise, (n: number) => void> = {
  print: () => sound.tone({ freq: 620, to: 480, type: 'square', gain: 0.05, release: 0.06, id: 'print' }),
  // 亮的格子越多音越高，聽起來就是雜訊
  row: (n) => sound.tone({ freq: 90 + n * 520, type: 'triangle', gain: 0.1, release: 0.05, id: 'row', gap: 45 }),
  kill: () => sound.thud({ freq: 120, gain: 0.5 }),
  lose: () => sound.tone({ freq: 190, to: 110, type: 'triangle', gain: 0.2, release: 0.35 }),
  win: () => sound.chord([392, 494, 587, 784], { strum: 0.07, gain: 0.45, release: 1.4 }),
};

function booth(root: HTMLElement) {
  const status = $(root, '.status'), tally = $(root, '.tally'), foot = $(root, '.foot'), header = $(root, 'header');
  const one = $<HTMLButtonElement>(root, '.main'), ten = $<HTMLButtonElement>(root, '.ten');
  const mine = $<HTMLFormElement>(root, '.mine'), input = $<HTMLInputElement>(root, '.mine input');
  const wall = createWall();
  let where: Place;
  let worker: Worker | null = null, id = 0, idle = true;

  function ask(p: number) {
    // 上一張還沒算完就不要了，整個 worker 換掉最快
    if (!idle) { worker?.terminate(); worker = null; }
    if (!worker) {
      worker = new Worker(new URL('./ticket.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.id !== id) return;
        if ('prime' in data || ('factor' in data && data.factor)) idle = true;
        game.take(data);
      };
      worker.onerror = () => { status.textContent = '算到一半壞掉了，重新整理再抽一次。'; };
    }
    idle = false;
    worker.postMessage({ id: ++id, p, most: game.most() } satisfies Ask);
  }

  const room: Room = openRoom(root, {
    resize(room) { where = place(room.w, room.h, room.at(header).bottom, room.at(foot).y); },
    update(dt) { game.step(dt); sync(); },
    draw(room) { draw(room.g, { place: where, booth: game, wall, dpr: Math.min(devicePixelRatio || 1, 2) }); },
  });
  const game = new Booth({ say: (t) => { status.textContent = t; }, ask, play: (noise, n = 0) => NOISES[noise](n) }, () => Math.min(320, Math.floor(where.board.size)), Math.random, room.calm);

  let shown = '';
  function sync() {
    const key = `${game.drawn}|${game.won}|${game.waiting}`;
    if (key === shown) return;
    shown = key;
    // 還沒抽的時候留一格空位，第一張出來才不會把畫面往上頂
    tally.textContent = game.drawn ? `你抽了 ${comma(game.drawn)} 張，中 ${game.won} 張` : ' ';
    one.disabled = game.waiting >= QUEUE;
    ten.disabled = game.waiting > 0;
  }

  function touch() { room.touched = true; game.hurry = true; }
  const pull = (n: number) => { touch(); game.draw(n); };
  one.addEventListener('click', () => pull(1));
  ten.addEventListener('click', () => pull(10));
  const canvas = $<HTMLCanvasElement>(root, 'canvas');
  canvas.addEventListener('click', (e) => { if (onMachine(where, e.offsetX, e.offsetY) && !one.disabled) pull(1); });
  canvas.addEventListener('pointermove', (e) => { canvas.style.cursor = onMachine(where, e.offsetX, e.offsetY) ? 'pointer' : ''; });
  mine.addEventListener('submit', (e) => {
    e.preventDefault();
    // 注音輸入法打出來常常是全形數字
    const p = Number(input.value.normalize('NFKC').replace(/[,\s]/g, '') || NaN), no = refuse(p);
    if (no) { status.textContent = no; return; }
    if (game.waiting >= QUEUE) { status.textContent = '前面還有十張在排，等一下再填。'; return; }
    touch();
    input.value = '';
    input.blur(); // 手機鍵盤收起來才看得到棋盤
    game.push(p);
  });
  addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!inView(root)) {
      // 抽完捲下去看文章，焦點還在「抽一張」上，空白鍵會隔空再抽一張
      const at = document.activeElement;
      if (at instanceof HTMLButtonElement && root.contains(at)) at.blur();
      return;
    }
    if (document.querySelector('dialog[open]') || (e.target as Element).closest?.('a, button, input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    if (!one.disabled) pull(1);
  });

  status.textContent = `第一張是 ${FIRST}。每一列是上一列平方、減\u00a02、取餘數，最後剩\u00a00、整列全暗才算中。`;
  game.push(FIRST);
  sync();
  room.loop.start();
  return { room, game, pull };
}

/** 世界紀錄那張：真的走，走不完，走幾步量一量就停 */
function real(root: HTMLElement) {
  const { p } = recordOf('prime') as { p: number };
  const pace = $(root, '.pace'), said = $(root, '.sr'), go = $<HTMLButtonElement>(root, '.key');
  /** 量幾步就夠；一步超過這麼多秒就不等了 */
  const ENOUGH = 12, PATIENCE = 20;
  let worker: Worker | null = null, timer = 0, step = 0, times: number[] = [];

  const long = (ms: number) => { const y = years(p, ms); return `${y < 10 ? y.toFixed(1) : comma(Math.round(y))} 年`; };
  const middle = () => [...times].sort((a, b) => a - b)[times.length >> 1]!;
  function stop(why: string) {
    worker?.terminate();
    worker = null;
    clearTimeout(timer);
    go.textContent = '再跑一次';
    pace.textContent = said.textContent = why;
  }
  const result = () => times.length
    ? `你的瀏覽器走一列要 ${(middle() / 1000).toFixed(2)} 秒。還剩 ${comma(p - 2 - step)} 列，要 ${long(middle())}，中間不能關分頁。`
    : `停在第 ${comma(step + 1)} 列，後面還有 ${comma(p - 2 - step)} 列。`;
  const wait = () => { clearTimeout(timer); timer = window.setTimeout(() => stop(`等了 ${PATIENCE} 秒，這一列還沒走完。照這樣至少要 ${long(PATIENCE * 1000)}，先不等了。`), PATIENCE * 1000); };

  go.addEventListener('click', () => {
    if (worker) return stop(result());
    // 走一步要三、四百 MB。記憶體太小的手機會整個分頁被關掉，先說不要跑（Chrome 才問得到）
    if (((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4) { stop('你這台的記憶體裝不下一整列，硬跑會把分頁擠掉，還是算了。'); go.hidden = true; return; }
    step = 0;
    times = [];
    go.textContent = '不跑了';
    pace.textContent = said.textContent = '跑起來了。';
    worker = new Worker(new URL('./march.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Pace>) => {
      if ('full' in data) { stop('你的瀏覽器裝不下這麼大的數，連第一步都還沒走就投降了。'); go.hidden = true; return; }
      step = data.step;
      if (step >= fullFrom(p)) times.push(data.ms);
      if (times.length >= ENOUGH) return stop(result());
      pace.textContent = `第 ${comma(step + 1)} 列／${comma(p - 1)}${times.length ? `，一列 ${(data.ms / 1000).toFixed(2)} 秒` : ''}`;
      wait();
    };
    worker.onerror = () => stop('你的瀏覽器裝不下這麼大的數。');
    worker.postMessage(p);
    wait();
  });
  const leave = () => { if (worker) stop(result()); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
  new IntersectionObserver(([e]) => { if (!e!.isIntersecting) leave(); }, { rootMargin: '-10% 0px' }).observe(root); // 只碰到邊也算看得到，所以往內縮一點
}

export function start(): void {
  void document.fonts.load('20px Huninn', '0123456789抽一張第列被分掉還亮格中了位沒跑完，／−ᵖ');
  const a = booth(document.getElementById('booth')!);
  real(document.getElementById('real')!);
  debug({ loop: a.room.loop, room: a.room, game: a.game, pull: a.pull });
}
