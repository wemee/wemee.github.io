/** 迷宮頁的總管：版面、鏡頭、手指、時間表，還有三種玩法（倒水、跑給水追、猜是誰挖的）。 */
import { clamp, createKeys, createLoop, createParticles, createRng, damp, debug, ease, lerp, mountMuteButton, onDrag, reducedMotion, share } from '@/lib/kit';
import { carve, type Carved } from './carve';
import { BURROWS, Chase, tempoFor } from './chase';
import { AVERAGE, CREW, digger, moodAverage, type Digger } from './crew';
import type { DiggerId } from './diggers';
import { createFlatGround } from './flat';
import { createGround, type Camera } from './ground';
import { E, MAX_SIZE, MIN_SIZE, N, S, W, measure, pour, route, type Dir } from './maze';
import { Plot, deepest, scaleMarks } from './plot';
import { QUIZ_SIZE, TWINS, makeQuiz, type Question } from './quiz';
import { SOILS, wetColor } from './soils';
import { noises } from './sounds';
import { drawCricket, drawExit, drawPath, drawTag, drawTurn } from './sprites';
import { createSwipe } from './swipe';

const $ = <T extends HTMLElement = HTMLElement>(q: string, root: ParentNode = document) => root.querySelector<T>(q)!;
const $$ = <T extends HTMLElement = HTMLElement>(q: string, root: ParentNode = document) => [...root.querySelectorAll<T>(q)];
const HOME: Camera = { s: 1, x: 0, y: 0 };

interface Box { x: number; y: number; size: number }
interface Field {
  plot: Plot;
  /** 在整片地上的位置（鏡頭還沒動的時候） */
  box: Box;
  /** 1 是整塊埋起來看不見 */
  bury: number;
}
interface Lot extends Field {
  crew: Digger;
  slot: HTMLElement;
  count: HTMLElement;
}
type Mode = 'card' | 'run' | 'quiz';

export function mountMaze() {
  const yard = $('#yard');
  const near = $('#near');
  const big = $('#big');
  const still = reducedMotion();
  const glCanvas = $<HTMLCanvasElement>('#ground');
  const relief = new URLSearchParams(location.search).has('flat') ? null : createGround(glCanvas, still);
  const ground = relief ?? createFlatGround(glCanvas);
  const topCanvas = $<HTMLCanvasElement>('#sprites');
  const g = topCanvas.getContext('2d')!;
  const dust = createParticles(160);

  const lots: Lot[] = CREW.map((crew) => {
    const el = $(`.lot[data-id="${crew.id}"]`);
    return { crew, plot: new Plot(crew.id), slot: $('.plot', el), count: $('output', el), box: { x: 0, y: 0, size: 1 }, bury: 0 };
  });
  /** 猜題用的，藏在整片地的下方；飛過去才看得到 */
  const mystery: Field = { plot: new Plot('dfs'), box: { x: 0, y: 0, size: 1 }, bury: 0 };

  let soil = SOILS[0];
  let now = 100;
  let landSize = 28;
  let mode: Mode = 'card';
  let current: Field | null = null;
  let bigBox: Box = { x: 0, y: 0, size: 1 };
  let width = 0, height = 0;
  let loop: ReturnType<typeof createLoop> | null = null;

  const lotOf = (id: DiggerId) => lots.find((l) => l.crew.id === id)!;
  const currentLot = () => lots.find((l) => l === current) ?? null;

  // ── 版面 ──
  const boxOf = (el: HTMLElement): Box => {
    const a = el.getBoundingClientRect(), b = yard.getBoundingClientRect();
    return { x: a.left - b.left, y: a.top - b.top, size: a.width };
  };
  const measureBoxes = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    width = yard.clientWidth;
    height = yard.clientHeight;
    for (const c of [glCanvas, topCanvas]) {
      const w = Math.round(width * dpr), h = Math.round(height * dpr);
      if (c.width !== w || c.height !== h) (c.width = w), (c.height = h);
    }
    for (const lot of lots) lot.box = boxOf(lot.slot);
    const p = lots[2].box;
    mystery.box = { x: (width - p.size) / 2, y: lots[9].box.y + p.size * 1.6, size: p.size };
    if (current) bigBox = boxOf(big);
    carveSigns();
  };
  const relayout = () => {
    measureBoxes();
    // 走近時面板會撐高頁面，這時鏡頭正在飛，不要打斷它
    if (zoom >= 1) camera = target();
    loop?.step(0);
  };

  // ── 刻字：標題和走近之後的名字。沒有 WebGL2 就維持普通的字 ──
  const signs = $$('[data-carve]').map((el) => ({ el, near: near.contains(el), carved: null as Carved | null, key: '', box: { x: 0, y: 0, size: 0 } as Box, front: -1, bury: 1 }));
  const nameSign = signs.find((s) => s.near)!;
  const carveSigns = () => {
    if (!relief) return;
    for (const sign of signs) {
      const box = boxOf(sign.el);
      const key = [sign.el.textContent, box.size, topCanvas.width / width, document.fonts.status].join();
      sign.box = box;
      if (key === sign.key || !box.size) continue;
      sign.key = key;
      if (sign.carved?.word.tex) relief.drop(sign.carved.word);
      sign.carved = carve(sign.el, topCanvas.width / width);
      sign.el.classList.toggle('carved', !!sign.carved);
    }
  };

  // ── 鏡頭：走近一塊地，就是把整片地放大 ──
  let camera: Camera = HOME;
  let from: Camera = HOME;
  let zoom = 1;
  const target = (): Camera => {
    if (!current) return HOME;
    const s = bigBox.size / current.box.size;
    return { s, x: bigBox.x - current.box.x * s, y: bigBox.y - current.box.y * s };
  };
  const moveCamera = () => {
    const to = target();
    const t = ease.inOutCubic(zoom);
    const s = from.s * (to.s / from.s) ** t;
    // 兩個鏡頭之間有一個不動點，繞著它放大才不會滑來滑去；倍率一樣時就是平移
    const k = Math.abs(to.s / from.s - 1) < 0.01 ? t : (s - from.s) / (to.s - from.s);
    camera = { s, x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) };
  };
  const fly = () => {
    from = camera;
    zoom = still ? 1 : 0;
    if (still) camera = target();
    else noises.zoom();
  };
  const place = (b: Box): Box => ({ x: b.x * camera.s + camera.x, y: b.y * camera.s + camera.y, size: b.size * camera.s });
  /** 一格的中心在畫面上的位置 */
  const spot = (field: Field, c: number) => {
    const b = place(field.box);
    const n = field.plot.size;
    const cell = b.size / n;
    return { x: b.x + ((c % n) + 0.5) * cell, y: b.y + (((c / n) | 0) + 0.5) * cell, cell };
  };

  const toTop = () => scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
  /** 換玩法時手機的迷宮會縮放，鏡頭要跟上 */
  const refit = () => {
    const { size } = bigBox;
    measureBoxes();
    if (Math.abs(bigBox.size - size) > 1) fly();
  };

  // ── 整片地的時間表：挖 → 倒水 → 休息 → 換個地方倒 → 重挖 ──
  let newest = 0.5;
  let phase: 'dig' | 'wait' | 'flow' | 'rest' = 'dig';
  let clock = 0;
  let pours = 0;
  let touched = false;
  let source = { fx: 0, fy: 0 };
  const splashes: { field: Field; c: number; age: number }[] = [];

  const digLand = (ahead = 0) => {
    for (const lot of lots) {
      const seconds = lot.crew.id === 'aldous' ? 5 : 2.6 + Math.random() * 1.2;
      lot.plot.start(landSize, now, still ? { newest } : { newest, seconds, ahead });
    }
    phase = 'dig';
    clock = 0;
    pours = 0;
  };
  const cellAt = (n: number, { fx, fy }: typeof source) => Math.floor(fy * n) * n + Math.floor(fx * n);
  const pourAt = (field: Field, c: number) => {
    if (field.plot.digging) field.plot.finish(now);
    field.plot.pour(c, { instant: still });
    splashes.push({ field, c, age: 0 });
    noises.splash();
  };
  const pourLand = (at: typeof source) => {
    source = at;
    for (const lot of lots) pourAt(lot, cellAt(lot.plot.size, at));
    phase = 'flow';
    clock = 0;
    pours++;
  };

  /**
   * 回到十塊地：走近時換過大小、跑過、從別處倒過水的，全部恢復成一樣大、從同一格倒好，
   * 顏色和步數才比得起來。還沒倒過水就只補大小，接下來會十塊一起倒。
   */
  const restore = () => {
    const wet = phase === 'flow' || phase === 'rest';
    for (const { plot } of lots) {
      const resized = plot.size !== landSize;
      if (resized) plot.start(landSize, now, { newest });
      if (!wet) continue;
      if (plot.digging) plot.finish(now);
      if (plot.flow?.source !== cellAt(landSize, source)) plot.pour(cellAt(landSize, source), { instant: still || resized });
    }
  };

  const tickLand = () => {
    if (phase === 'dig' && lots.every((l) => !l.plot.digging)) (phase = 'wait'), (clock = 0);
    else if (phase === 'wait' && clock > 0.35) pourLand({ fx: 0, fy: 0 });
    else if (phase === 'flow' && lots.every((l) => !l.plot.flowing)) (phase = 'rest'), (clock = 0);
    else if (phase === 'rest' && !touched && !still && clock > 4) {
      if (pours >= 3) digLand();
      else pourLand(pours === 1 ? { fx: 0.5, fy: 0.5 } : { fx: 0.99, fy: 0.99 });
    }
  };

  // ── 走近一塊地 ──
  const setMode = (next: Mode) => {
    mode = next;
    yard.dataset.mode = next;
    for (const panel of $$('[data-panel]')) panel.hidden = panel.dataset.panel !== next;
    chase = null;
    keys.enabled = next === 'run';
    delete yard.dataset.racing;
  };
  const title = (name: string, line: string) => {
    $('#near-name').textContent = name;
    $('#near-algorithm').textContent = line;
    nameSign.front = -1;
  };
  let landScroll = 0;
  const approach = (field: Field) => {
    const arriving = !current;
    touched = true;
    hover = null;
    current = field;
    if (arriving) {
      // 手機可能已經往下捲了；捲回去的同時把鏡頭挪一樣多，畫面才不會跳
      const scrolled = scrollY;
      near.hidden = false;
      yard.dataset.view = 'near';
      if (scrolled) scrollTo(0, 0);
      camera = { ...camera, y: camera.y - scrolled };
      landScroll = scrolled;
      // 從網址直接進來的時候不搶焦點
      if (loop) big.focus({ preventScroll: true });
    }
    measureBoxes();
    fly();
    // 手機的小地圖和大小排在下面，換了地要看得到迷宮
    if (big.getBoundingClientRect().top < 0) toTop();
    const mini = $('#mini');
    for (const b of $$<HTMLButtonElement>('button', mini)) {
      const here = currentLot()?.crew.id === b.dataset.id;
      b.setAttribute('aria-current', String(here));
      if (here) mini.scrollTo({ left: b.offsetLeft - (mini.clientWidth - b.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' });
    }
  };

  const showCard = (lot: Lot) => {
    setMode('card');
    title(lot.crew.name, lot.crew.algorithm);
    $('#near-how').textContent = lot.crew.how;
    $('#near-look').textContent = lot.crew.look;
    $('#mood').hidden = lot.crew.id !== 'growing';
    showRulers(lot.crew.id);
    approach(lot);
    showFacts();
    drawMinis();
    thenPour = !lot.plot.flow;
  };

  const leave = () => {
    const lot = currentLot();
    setMode('card');
    current = null;
    near.hidden = true;
    yard.dataset.view = 'land';
    restore();
    mystery.plot.dry();
    measureBoxes();
    const scrolled = scrollY;
    scrollTo(0, landScroll);
    camera = { ...camera, y: camera.y + scrollY - scrolled };
    $('.name', (lot ?? lots[0]).slot.parentElement!).focus({ preventScroll: true });
    fly();
  };

  // 走近是一筆瀏覽紀錄，手機的返回鍵才回得到十塊地。
  // state.maze 只有從十塊地走進來的才有，意思是「上一筆就是十塊地」；直接開帶 # 的網址沒有，不能靠 history.back()
  const goNear = (hash = location.pathname + location.search) => {
    if (current) history.replaceState(history.state, '', hash);
    else history.pushState({ maze: true }, '', hash);
  };
  const enter = (id: DiggerId) => {
    goNear(`#${id}`);
    showCard(lotOf(id));
  };
  const goBack = () => {
    if (history.state?.maze) history.back();
    else {
      history.replaceState(null, '', location.pathname + location.search);
      leave();
    }
  };
  addEventListener('popstate', () => {
    const lot = lots.find((l) => `#${l.crew.id}` === location.hash);
    if (lot) showCard(lot);
    else if (current) leave();
  });

  // ── 卡片：介紹、大小、重挖 ──
  const RULERS = [
    { key: 'deadEnds', label: '死路', scale: (v: number) => v, text: (v: number) => `${Math.round(v * 100)}%` },
    { key: 'longest', label: '最長的路', scale: (v: number) => v, text: (v: number) => `${v} 步` },
    { key: 'steps', label: '挖完要走', scale: Math.log, text: (v: number) => `${v.toLocaleString('en-US')} 步` },
  ] as const;
  const rulerAt = ({ key, scale }: (typeof RULERS)[number], v: number) => {
    const all = CREW.map((d) => scale(AVERAGE[d.id][key]));
    const lo = Math.min(...all), hi = Math.max(...all);
    return `${(clamp((scale(v) - lo) / (hi - lo), 0, 1) * 100).toFixed(1)}%`;
  };
  const showRulers = (id: DiggerId) => {
    $('#rulers').innerHTML = RULERS.map((r) => {
      const notches = CREW.filter((d) => d.id !== id).map((d) => `<i style="left:${rulerAt(r, AVERAGE[d.id][r.key])}"></i>`).join('');
      return `<div><dt>${r.label}</dt><dd><span class="track">${notches}<b></b></span><span></span></dd></div>`;
    }).join('');
    moveRulers(id);
  };
  /** 看心情的平均跟著滑桿變 */
  const moveRulers = (id: DiggerId) => {
    const stats = id === 'growing' ? moodAverage(newest) : AVERAGE[id];
    $$('#rulers dd').forEach((dd, i) => {
      const r = RULERS[i];
      $('b', dd).style.left = rulerAt(r, stats[r.key]);
      dd.lastElementChild!.textContent = r.text(stats[r.key]);
    });
  };
  const showFacts = () => {
    const lot = currentLot();
    if (!lot) return;
    const { plot } = lot;
    const n = plot.size;
    $<HTMLInputElement>('#size').value = String(n);
    $('#size-text').textContent = `${n}×${n}`;
    for (const b of $$('[data-size]')) b.setAttribute('aria-pressed', String(Number(b.dataset.size) === n));
    const t = plot.digging ? null : measure(plot.maze);
    $('#facts').textContent =
      `眼前這一座 ${n}×${n}，` +
      (t ? `${Math.round(t.deadEnds * 100)}% 是死路，最長的路 ${t.longest} 步。` : '正在挖。') +
      `共 ${(n * n).toLocaleString('en-US')} 格，一格 ${(bigBox.size / n).toFixed(bigBox.size / n < 10 ? 1 : 0)}px。` +
      `我放慢給你看的，電腦自己挖${plot.milliseconds < 0.1 ? '不到 0.1' : `只要 ${plot.milliseconds.toFixed(1)}`} 毫秒。`;
    showScale();
  };
  /** 挖完要不要自動倒水 */
  let thenPour = false;
  const redig = (n: number, { fast = false, seed }: { fast?: boolean; seed?: number } = {}) => {
    const { plot, crew } = currentLot()!;
    n = clamp(Math.round(n), MIN_SIZE, MAX_SIZE);
    const seconds = 0.62 * Math.sqrt(n) * (crew.id === 'aldous' ? 1.4 : 1);
    plot.start(n, now, { newest, seed, seconds: fast || still ? 0 : seconds });
    thenPour = true;
    clock = 0;
    showFacts();
  };

  $('#size').addEventListener('input', (e) => redig(Number((e.target as HTMLInputElement).value), { fast: true }));
  for (const b of $$('[data-size]')) b.addEventListener('click', () => redig(Number(b.dataset.size)));
  const showMood = () => ($('#newest-text').textContent = `${Math.round(newest * 100)}%`);
  $('#newest').addEventListener('input', (e) => {
    newest = Number((e.target as HTMLInputElement).value) / 100;
    showMood();
    moveRulers('growing');
    // 同一個種子，看得出是滑桿在改變它，不是運氣
    redig(current!.plot.size, { fast: true, seed: 1 });
  });
  showMood();

  /** 顏色最深是幾步。和十塊地一樣大的用同一把尺，才比得起來；改過大小的跟著自己走 */
  const deepOf = (plot: Plot) => (plot.size === landSize ? deepest(landSize) : plot.deep);
  /** 圖例：顏色對到幾步。色階是開根號的，刻度也跟著 */
  const showScale = () => {
    for (const [ramp, deep] of [[$('#scale'), deepest(landSize)], [$('#near-scale'), current ? deepOf(current.plot) : 1]] as const) {
      const stops = Array.from({ length: 21 }, (_, i) => `${wetColor(soil.soil, (i / 20) ** 2 * deep, deep)} ${i * 5}%`);
      ramp.style.setProperty('--ramp', stops.join());
      ramp.innerHTML = scaleMarks(deep)
        .map((d) => [d, Math.sqrt(d / deep)])
        .map(([d, at]) => `<i style="left:${at * 100}%"${at > 0.9 ? ' class="edge"' : ''}>${d.toLocaleString('en-US')}</i>`)
        .join('');
    }
  };
  const drawMinis = () => {
    for (const b of $$('#mini button')) {
      const { plot } = lotOf(b.dataset.id as DiggerId);
      const c = $<HTMLCanvasElement>('canvas', b);
      const m = c.getContext('2d')!;
      const cell = c.width / plot.size;
      const flow = plot.flow ?? (plot.digging ? null : pour(plot.maze, 0));
      m.clearRect(0, 0, c.width, c.height);
      for (let i = 0; i < plot.size ** 2; i++) {
        m.fillStyle = flow ? wetColor(soil.soil, flow.dist[i], deepOf(plot)) : soil.dug;
        m.fillRect((i % plot.size) * cell, ((i / plot.size) | 0) * cell, cell + 0.5, cell + 0.5);
      }
    }
  };

  // ── 跑給水追 ──
  let chase: Chase | null = null;
  let burrow = 0;
  let campaign = false;
  let drowned = 0;
  let facing = 0;
  let walk = 0;
  let ending = 0;
  let lastSteps = 0;
  /** 每一關第一次就過的打勾，淹過的打叉 */
  let record: ('' | 'ok' | 'wet')[] = [];

  const buttons = (host: string, list: [string, string][]) => {
    $(host).innerHTML = list.map(([act, label], i) => `<button type="button" data-do="${act}"${i || act === 'quit' ? '' : ' class="main"'}>${label}</button>`).join('');
  };
  const showBurrows = () => {
    $('#burrows').hidden = !campaign;
    $('#burrows').innerHTML = BURROWS.map((_, i) => `<li class="${i === burrow && record[i] !== 'ok' ? 'here ' : ''}${record[i] ?? ''}"></li>`).join('');
  };
  const say = (html: string) => ($(mode === 'quiz' ? '#quiz-say' : '#run-say').innerHTML = html);

  /** 開始跑：fresh 就重挖，不然用眼前這一座 */
  const startRun = (lot: Lot, size: number, level: number, fresh: boolean) => {
    if (fresh) lot.plot.start(size, now, { newest, seconds: still ? 0 : 1.3 });
    else {
      if (lot.plot.digging) lot.plot.finish(now);
      lot.plot.dry();
    }
    thenPour = false;
    toTop();
    lastLevel = level;
    ready = false;
    ending = 0;
    yard.dataset.racing = '';
    say(matchMedia('(pointer: coarse)').matches
      ? '你是那隻蟋蟀，出口在右下角。<b>往想去的方向滑一下</b>，牠會跑到下一個岔路。'
      : '你是那隻蟋蟀，出口在右下角。<b>方向鍵選路</b>，按一下，牠會跑到下一個岔路。');
    buttons('#run-acts', [['quit', '不跑了']]);
  };
  let lastLevel = 0;
  let ready = false;

  const runHere = () => {
    const lot = currentLot()!;
    campaign = false;
    setMode('run');
    title(lot.crew.name, `${lot.crew.algorithm}，${lot.plot.size}×${lot.plot.size}`);
    showBurrows();
    startRun(lot, lot.plot.size, 5, false);
    refit();
    big.focus({ preventScroll: true });
  };
  const runBurrow = (i: number) => {
    burrow = i;
    campaign = true;
    const lot = lotOf(BURROWS[i].id);
    setMode('run');
    title(lot.crew.name, `第 ${i + 1} 個洞，${lot.crew.algorithm}`);
    startRun(lot, BURROWS[i].size, i, true);
    showBurrows();
    approach(lot);
    big.focus({ preventScroll: true });
  };
  const retry = () => {
    const lot = currentLot()!;
    startRun(lot, lot.plot.size, lastLevel, false);
    big.focus({ preventScroll: true });
  };
  const quitRun = () => {
    const lot = currentLot()!;
    goNear(`#${lot.crew.id}`);
    showCard(lot);
    pourAt(lot, 0);
  };

  const keys = createKeys<`${Dir}`>(
    { [N]: ['ArrowUp', 'KeyW'], [E]: ['ArrowRight', 'KeyD'], [S]: ['ArrowDown', 'KeyS'], [W]: ['ArrowLeft', 'KeyA'] },
    { press: (d) => chase?.press(Number(d) as Dir), release: (d) => chase?.release(Number(d) as Dir) },
  );
  keys.enabled = false;

  const tickRun = (dt: number) => {
    const lot = currentLot();
    if (!lot) return;
    const { plot } = lot;
    if (!ready) {
      if (plot.digging || zoom < 1) return;
      ready = true;
      const n = plot.size;
      chase = new Chase(plot.maze, 0, n * n - 1, tempoFor(plot.maze, 0, n * n - 1, lastLevel));
      home = pour(plot.maze, chase.goal).dist;
      showRace();
      plot.patch.setFlow(chase.flow);
      plot.patch.front = -5;
      facing = Math.PI / 4;
      lastSteps = 0;
    }
    if (!chase) return;
    if (chase.state === 'ready') return;
    if (chase.state === 'running') {
      chase.step(dt);
      if (!chase.stopped) walk += dt * 34;
      if (chase.steps !== lastSteps) {
        lastSteps = chase.steps;
        noises.step();
      }
      plot.patch.front = chase.front;
      showRace();
      noises.flow(chase.flow.width[clamp(Math.floor(chase.front), 0, chase.flow.reach)] * Number(chase.front > 0), chase.front / chase.flow.reach);
      if (chase.state !== 'running') endRun();
      return;
    }
    // 結束之後水繼續流完
    ending += dt;
    plot.patch.front += dt * Math.max(chase.tempo.water * 2, 20);
    showRace(plot.patch.front);
    noises.flow(ending < 1.2 ? 1 : 0, 0.8);
  };

  /** 兩條水道：水離出口還多遠、你離出口還多遠。走錯路，你那條會倒退 */
  const showRace = (front = chase!.front) => {
    const race = $('#race').style;
    const total = chase!.flow.dist[chase!.goal];
    const left = lerp(home[chase!.at], home[chase!.to], chase!.part);
    race.setProperty('--water', String(clamp(front / total, 0, 1)));
    race.setProperty('--you', String(clamp(1 - left / total, 0, 1)));
  };
  let home: Int32Array = new Int32Array(0);

  const endRun = () => {
    const c = chase!;
    delete yard.dataset.racing;
    const shortest = c.flow.dist[c.goal];
    ending = 0;
    if (c.state === 'escaped') {
      noises.chirp();
      const ahead = (shortest - c.front) / c.tempo.water;
      const detour = c.steps - shortest;
      const text = `<b>逃出來了。</b>比水快 ${ahead.toFixed(1)} 秒。` + (detour ? `走了 ${c.steps} 步，最短是 ${shortest} 步。` : `而且一步都沒走錯，剛好 ${shortest} 步。`);
      const p = spot(currentLot()!, c.goal);
      dust.burst({ x: p.x, y: p.y, count: 26, speed: [80, 320], life: [0.4, 0.9], size: [3, 7], color: [soil.paper, soil.wet, soil.dug], gravity: 500 });
      if (campaign) {
        record[burrow] ||= 'ok';
        showBurrows();
        if (burrow === BURROWS.length - 1) {
          title('十個洞都逃出來了', drowned ? `一共被淹 ${drowned} 次` : '一次都沒被淹，這隻可以退休了');
          carveSigns();
          buttons('#run-acts', [['share', '分享'], ['campaign', '從頭再來'], ['quit', '不跑了']]);
        } else buttons('#run-acts', [['next', '下一個洞'], ['quit', '不跑了']]);
      } else buttons('#run-acts', [['fresh', '重挖再跑'], ['quit', '不跑了']]);
      say(text);
    } else {
      noises.drown();
      drowned++;
      if (campaign) record[burrow] = 'wet';
      showBurrows();
      say(`<b>被沖走了。</b>水不用想，它每條路同時走，所以走的一定是最短路：${shortest} 步。`);
      buttons('#run-acts', [['retry', '同一座再跑'], ['quit', '不跑了']]);
    }
  };

  // ── 猜是誰挖的 ──
  let quiz: Question[] = [];
  let round = 0;
  let marks: ('' | 'ok' | 'wet')[] = [];
  const showMarks = () => {
    $('#marks').innerHTML = quiz.map((_, i) => `<li class="${i === round ? 'here ' : ''}${marks[i] ?? ''}"></li>`).join('');
  };
  const ask = () => {
    toTop();
    const { answer, options } = quiz[round];
    mystery.plot = new Plot(answer);
    mystery.plot.start(QUIZ_SIZE, now, { reveal: !still });
    title('這是誰挖的？', `第 ${round + 1} 題，共十題`);
    $('#options').innerHTML = options.map((id) => `<button type="button" data-pick="${id}"><b>${digger(id).name}</b><span>${digger(id).algorithm}</span></button>`).join('');
    $('#options').classList.remove('done');
    say('水從左上角倒下去了。點別的地方可以重倒。');
    buttons('#quiz-acts', []);
    showMarks();
    thenPour = true;
    clock = 0;
  };
  const startQuiz = () => {
    quiz = makeQuiz(createRng());
    round = 0;
    marks = [];
    setMode('quiz');
    ask();
    approach(mystery);
  };
  const pick = (id: DiggerId) => {
    const { answer } = quiz[round];
    if (marks[round]) return;
    const right = id === answer;
    marks[round] = right ? 'ok' : 'wet';
    noises[right ? 'right' : 'wrong']();
    $('#options').classList.add('done');
    for (const b of $$<HTMLButtonElement>('#options button')) {
      b.disabled = true;
      b.classList.toggle('yes', b.dataset.pick === answer);
      b.classList.toggle('no', !right && b.dataset.pick === id);
    }
    const who = digger(answer);
    let text = right ? `<b>對。</b>${who.tell}` : `<b>不是，是「${who.name}」。</b>${who.tell}`;
    if (TWINS.includes(answer)) text += ' 其實 Kruskal、Wilson、Aldous-Broder 挖出來的，連統計都很難分，所以我不會讓它們同時出現。';
    say(text);
    showMarks();
    buttons('#quiz-acts', round < 9 ? [['ask', '下一題']] : [['score', '看成績']]);
    $('#quiz-acts button').focus({ preventScroll: true });
  };
  const score = () => {
    const n = marks.filter((m) => m === 'ok').length;
    title(n === 10 ? '十題全對' : `十題對了${'零一兩三四五六七八九'[n]}題`, n >= 9 ? '你可以去當鑑識人員了' : n >= 6 ? '看得出門道了' : '亂猜平均會中三題');
    carveSigns();
    $('#options').innerHTML = '';
    say('');
    round = -1;
    showMarks();
    buttons('#quiz-acts', [['quiz', '再猜十題'], ['share', '分享'], ['back', '回十塊地']]);
  };

  const shareResult = async () => {
    const url = 'https://wemee.github.io/maze/';
    const ok = marks.filter((m) => m === 'ok').length;
    const text = mode === 'quiz' ? `看迷宮猜是哪個演算法挖的，十題我對了 ${ok} 題。` : `十個迷宮跑給水追，我全逃出來了，被淹 ${drowned} 次。`;
    const result = await share({ title: '往迷宮倒水', text, url });
    if (result === 'copied') say('複製好了，貼給朋友吧。');
  };

  // ── 按鈕 ──
  const actions: Record<string, () => void> = {
    back: goBack,
    again: () => {
      touched = true;
      digLand();
    },
    dig: () => redig(current!.plot.size),
    run: runHere,
    campaign: () => {
      goNear();
      drowned = 0;
      record = [];
      runBurrow(0);
    },
    next: () => runBurrow(burrow + 1),
    retry,
    fresh: () => {
      const lot = currentLot()!;
      startRun(lot, lot.plot.size, lastLevel, true);
      big.focus({ preventScroll: true });
    },
    quit: quitRun,
    quiz: () => {
      goNear();
      startQuiz();
    },
    ask: () => {
      round++;
      ask();
      carveSigns();
    },
    score,
    share: shareResult,
  };
  yard.addEventListener('click', (e) => {
    const hit = (e.target as Element).closest<HTMLElement>('[data-do], [data-pick]');
    if (hit?.dataset.do) actions[hit.dataset.do]();
    else if (hit?.dataset.pick) pick(hit.dataset.pick as DiggerId);
  });
  $('#mini').addEventListener('click', (e) => {
    const id = (e.target as Element).closest('button')?.dataset.id;
    if (id) enter(id as DiggerId);
  });
  $('#soils').addEventListener('change', (e) => {
    soil = SOILS.find((s) => s.id === (e.target as HTMLInputElement).value)!;
    const root = document.documentElement.style;
    for (const key of ['ink', 'paper', 'wet', 'dug'] as const) root.setProperty(`--${key}`, soil[key]);
    root.setProperty('--soil', soil.top);
    root.setProperty('--on-dug', soil.onDug);
    drawMinis();
    showScale();
    loop?.step(0);
  });
  mountMuteButton($<HTMLButtonElement>('#mute'));

  // ── 手指 ──
  let hover: { fx: number; fy: number } | null = null;
  const inside = (el: HTMLElement, e: MouseEvent) => {
    const r = el.getBoundingClientRect();
    return { fx: clamp((e.clientX - r.left) / r.width, 0, 0.9999), fy: clamp((e.clientY - r.top) / r.height, 0, 0.9999) };
  };
  const watch = (el: HTMLElement, click: (at: { fx: number; fy: number }) => void) => {
    el.addEventListener('click', (e) => click(inside(el, e)));
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') hover = inside(el, e); });
    el.addEventListener('pointerleave', () => (hover = null));
  };
  for (const lot of lots) {
    watch(lot.slot, (at) => {
      touched = true;
      pourLand(at);
    });
    $('.name', lot.slot.parentElement!).addEventListener('click', () => enter(lot.crew.id));
  }
  watch(big, (at) => {
    if (mode === 'run' || !current) return;
    thenPour = false;
    pourAt(current, cellAt(current.plot.size, at));
    showFacts();
  });
  big.addEventListener('keydown', (e) => {
    if (mode === 'run' || !current) return;
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    const n = current.plot.size;
    if (step) {
      const at = hover ?? { fx: 0, fy: 0 };
      hover = { fx: (clamp(Math.floor(at.fx * n) + step[0], 0, n - 1) + 0.5) / n, fy: (clamp(Math.floor(at.fy * n) + step[1], 0, n - 1) + 0.5) / n };
    } else if (e.key === 'Enter' || e.key === ' ') pourAt(current, cellAt(n, hover ?? { fx: 0, fy: 0 }));
    else return;
    e.preventDefault();
  });
  big.addEventListener('blur', () => (hover = null));
  yard.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current) goBack();
  });
  const swipe = createSwipe((d) => chase?.steer(d));
  onDrag(near, {
    start: ({ event }) => {
      if (!('racing' in yard.dataset) || (event.target as Element).closest('button')) return false;
      swipe.start(event.clientX, event.clientY);
    },
    move: ({ event }) => swipe.move(event.clientX, event.clientY),
  });
  // onDrag 會關掉選字，但平常這裡的說明要能選；跑的時候由 CSS 關
  near.style.userSelect = near.style.webkitUserSelect = '';

  // ── 一步與一幀 ──
  const update = (dt: number) => {
    now += dt;
    clock += dt;
    if (zoom < 1) {
      zoom = Math.min(1, zoom + dt / 0.75);
      moveCamera();
    }
    let width = 0, filled = 0, busy = 0;
    for (const field of [...lots, mystery]) {
      const { plot } = field;
      const finished = plot.tick(dt, now);
      field.bury = still ? Number(!!current && field !== current) : damp(field.bury, Number(!!current && field !== current), 9, dt);
      if (finished && current && mode === 'card') drawMinis();
      if (current && field !== current) continue;
      if (plot.digging) busy++;
      if (plot.flowing) (width += plot.flow!.width[plot.reached]), (filled += plot.reached / plot.flow!.reach);
      if (finished && field === current) {
        clock = 0;
        if (mode === 'card') showFacts();
      }
    }
    if (busy && Math.random() < 0.6) noises.dig(busy / 10);
    if (mode !== 'run') noises.flow(width, current ? filled : filled / lots.length);

    if (!current) tickLand();
    else if (mode === 'run') tickRun(dt);
    else if (thenPour && !current.plot.digging && zoom >= 1 && clock > 0.3) {
      thenPour = false;
      pourAt(current, 0);
      if (mode === 'card') (showFacts(), drawMinis());
    }

    const landWet = phase !== 'dig' && phase !== 'wait';
    const nearWet = !!current?.plot.flow || (chase?.front ?? 0) > 0 || (mode === 'quiz' && round < 0);
    signs.forEach((sign, i) => {
      const shown = !!current === sign.near;
      // 「倒水」接在「往迷宮」後面才進水
      sign.front = (sign.near ? nearWet : landWet) ? (still ? 999 : sign.front + dt * 18) : -1 - (sign.near ? 0 : i * 18);
      sign.bury = shown ? (zoom < 0.55 ? 1 : still ? 0 : damp(sign.bury, 0, 9, dt)) : still ? 1 : damp(sign.bury, 1, 16, dt);
    });
    if (current?.plot.digging) for (const c of current.plot.job.dig.heads) {
      const p = spot(current, c);
      if (p.cell > 9 && Math.random() < 0.5) dust.burst({ x: p.x, y: p.y, count: 2, speed: [20, 90], life: [0.2, 0.45], size: [1.5, p.cell * 0.16], color: [soil.dug, soil.top], gravity: 200 });
    }
    dust.update(dt);
    for (const s of splashes) s.age += dt;
    while (splashes.length && splashes[0].age > 0.9) splashes.shift();
  };

  const render = () => {
    const dpr = topCanvas.width / width;
    ground.begin(soil.soil, camera, now, [height - 70, height]);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);

    for (const field of [...lots, mystery]) {
      const { plot } = field;
      if (!plot.size || field.bury > 0.98 || (field === mystery && !current)) continue;
      const b = place(field.box);
      ground.patch(plot.patch, b.x, b.y, b.size, mode === 'card' ? deepOf(plot) : deepest(plot.size), field.bury < 0.02 ? 0 : field.bury);
      if (plot.digging && field.bury < 0.5) for (const c of plot.job.dig.heads) {
        const p = spot(field, c);
        drawCricket(g, p.x, p.y, Math.max(p.cell * 1.15, 8), Math.sin(now * 9 + c) * 2.4, now * 40, soil, { outline: true });
      }
    }
    signs.forEach(({ carved, box, front, bury }) => {
      if (!carved || !box.size || bury > 0.98) return;
      carved.word.front = front;
      ground.word(carved.word, box.x - carved.margin, box.y - carved.margin, bury < 0.02 ? 0 : bury);
    });

    if (!current) for (const lot of lots) {
      const { plot } = lot;
      const text = plot.digging ? `挖 ${plot.job.dig.steps} 步` : plot.flow ? `水走 ${plot.reached} 步` : '';
      if (lot.count.textContent !== text) lot.count.textContent = text;
    }
    if (hover && mode !== 'run' && zoom >= 1) for (const field of current ? [current] : lots) {
      const { plot } = field;
      if (!plot.flow || plot.digging) continue;
      const c = cellAt(plot.size, hover);
      const b = place(field.box);
      drawPath(g, route(plot.maze, plot.flow, c), plot.size, b.x, b.y, b.size / plot.size, soil);
      if (current) drawTag(g, spot(field, c), `${plot.flow.dist[c]} 步`, soil, b);
      else (field as Lot).count.textContent = `到這格 ${plot.flow.dist[c]} 步`;
    }
    for (const { field, c, age } of splashes) {
      if (field.bury > 0.5) continue;
      const p = spot(field, c);
      const r = Math.max(p.cell, 9);
      g.strokeStyle = soil.chalk;
      for (const lag of [0, 0.16]) {
        const t = (age - lag) / 0.7;
        if (t <= 0 || t >= 1) continue;
        g.globalAlpha = (1 - t) * 0.9;
        g.lineWidth = r * 0.22 * (1 - t) + 0.5;
        g.beginPath();
        g.arc(p.x, p.y, r * (0.3 + ease.outCubic(t) * 1.7), 0, 7);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    if (mode === 'run' && current) drawRun(current);
    dust.each((p, t) => {
      g.globalAlpha = 1 - t * t;
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, (p.size / 2) * (1 - t * 0.5), 0, 7);
      g.fill();
    });
    g.globalAlpha = 1;
  };

  const drawRun = (field: Field) => {
    if (!chase) {
      if (!field.plot.digging) drawExit(g, spot(field, field.plot.size ** 2 - 1), now, soil);
      return;
    }
    const goal = spot(field, chase.goal);
    const b = place(field.box);
    drawExit(g, goal, now, soil);
    if (chase.state === 'drowned' || chase.state === 'escaped') {
      const n = Math.floor(ending * 60);
      drawPath(g, route(chase.maze, chase.flow, chase.goal).slice(0, n), chase.maze.w, b.x, b.y, goal.cell, soil);
    }
    const a = spot(field, chase.at), z = spot(field, chase.to);
    let x = lerp(a.x, z.x, chase.part), y = lerp(a.y, z.y, chase.part);
    if (!chase.stopped) {
      const want = Math.atan2(z.y - a.y, z.x - a.x);
      facing += Math.atan2(Math.sin(want - facing), Math.cos(want - facing)) * 0.35;
    }
    let size = Math.max(goal.cell * 1.2, 18);
    let angle = facing;
    if (chase.state === 'escaped') {
      const t = Math.min(ending / 0.7, 1);
      // 右邊沒地方站（手機）就往下跳，停在靜音鈕上面，不蓋到它
      const beside = width - goal.x > goal.cell * 3;
      x += t * (beside ? goal.cell * 2.2 : -goal.cell * 0.3);
      y += (beside ? 0 : t * (goal.cell * 0.5 + 36 - size * 0.55)) - Math.sin(t * Math.PI) * goal.cell * 2.4;
      size *= 1 + Math.sin(t * Math.PI) * 0.7;
      angle = facing + t * (beside ? 0.6 : 1.6);
    } else if (chase.state === 'drowned') {
      angle += ending * 2.2;
      x += Math.sin(ending * 3) * goal.cell * 0.12;
      y += Math.cos(ending * 2.3) * goal.cell * 0.08;
    } else if (chase.stopped) walk += 0.04;
    drawCricket(g, x, y, size, angle, walk, soil, { outline: true, belly: chase.state === 'drowned' });
    // 停在岔路就把走得通的方向亮出來，等你選；先選好的畫在那個岔路上，才知道牠聽到了
    if (chase.state === 'ready' || (chase.state === 'running' && chase.stopped)) for (const d of chase.choices) drawTurn(g, a, d, now, soil, false);
    else if (chase.state === 'running' && chase.want && chase.planned >= 0) drawTurn(g, spot(field, chase.planned), chase.want, now, soil, true);
  };

  // ── 帳本：點欄名排序 ──
  const table = $<HTMLTableElement>('#ledger');
  table.tHead!.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-key]');
    if (!b) return;
    const head = b.closest('th')!;
    const down = head.getAttribute('aria-sort') !== 'descending';
    for (const th of table.tHead!.rows[0].cells) if (th.hasAttribute('aria-sort')) th.setAttribute('aria-sort', 'none');
    head.setAttribute('aria-sort', down ? 'descending' : 'ascending');
    const value = (row: HTMLTableRowElement) => Number($(`td[data-key="${b.dataset.key}"]`, row).dataset.value);
    const rows = [...table.tBodies[0].rows].sort((p, q) => (value(q) - value(p)) * (down ? 1 : -1));
    table.tBodies[0].append(...rows);
  });

  // ── 開場 ──
  measureBoxes();
  landSize = clamp(Math.round(lots[0].box.size / (width < 760 ? 6 : 8)), 14, 36);
  digLand(0.35);
  showScale();
  const wanted = lots.find((l) => `#${l.crew.id}` === location.hash);
  if (wanted) {
    showCard(wanted);
    zoom = 1;
    camera = target();
  }
  loop = createLoop({ element: yard, update, render, onVisible: (v) => v || noises.flow(0, 0) });
  new ResizeObserver(relayout).observe(yard);
  // 右邊的字變長變短，標題會跟著上下移
  new ResizeObserver(carveSigns).observe($('.side'));
  document.fonts.ready.then(relayout);
  document.fonts.addEventListener('loadingdone', relayout);
  loop.start();
  debug({
    loop, lots, enter, pourLand, digLand, actions, runBurrow, pick,
    get chase() { return chase; },
    get quiz() { return quiz[round]; },
    /** 沿著最短路自己跑完（驗收快轉用） */
    win() {
      const home = route(chase!.maze, chase!.flow, chase!.goal);
      while (chase!.state !== 'escaped' && chase!.state !== 'drowned') {
        const i = home.indexOf(chase!.at);
        const step = home[i + 1] - home[i];
        if (chase!.stopped) chase!.steer(step === 1 ? E : step === -1 ? W : step > 0 ? S : N);
        loop!.step(1);
      }
    },
  });
}
