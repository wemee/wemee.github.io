/**
 * 沙沙林這一頁：沙沙聲一直往下掉，拉直，疊成針，掉出一個字。
 * 收訊號在 shannon.ts、畫圖在 shannon-view.ts，這裡只管人做了什麼。
 */
import { finish } from '@/components/rf/finish';
import { mountRadio } from '@/components/rf/radio';
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { onDrag } from '@/lib/kit/input';
import { clamp, damp, reducedMotion } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { createAir } from '@/lib/rf/map/air';
import { PLACES } from '@/lib/rf/map/places';
import { link } from '@/lib/rf/map/sight';
import { trek } from '@/lib/rf/map/trek';
import { BANDWIDTH, beyondLimit, bitrate, chips, COLS, createReceiver, FIRST_NOISE, leanOf, limitBps, loudness, MESSAGE, NEEDS, peak, pile, type Heard, type Row, SF_MAX, SF_MIN, shrink, snrFromMargin, spectrum, START, straight, symbolMs, TREES_DB_PER_M, versusNoise, wordAt } from './shannon';
import { LEAN, pullTo, SHOW, showsLine, showTilt } from './shannon-pull';
import { drawChannel, drawForest, drawLimit, drawSection, drawWalk, drawWords, growTrees, rise, walkDepth, walkX, WALK_MAX, type Caught, type ForestLayout, type Strip, type Trees, type Try } from './shannon-view';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

/** 慢放幾倍。一排 64 個晶片，真的只有四千分之一秒 */
export const SLOW = 150;
const ROWS_PER_SECOND = BANDWIDTH / COLS / SLOW;
/** 訊息要送到這麼深才算數 */
const DEEP = 215;
/** 高過平均雜訊這麼多倍，才敢說那是人在講話 */
const CLEAR = 10.5;
const EDGE_SNR = snrFromMargin(link(PLACES.cliff, PLACES.forest).marginDb);
const snrAt = (depth: number) => EDGE_SNR - depth * TREES_DB_PER_M;
const reachOf = (sf: number) => (EDGE_SNR - NEEDS[sf]) / TREES_DB_PER_M;
/** 念出來的讀音，和 MESSAGE 一格對一格 */
const SOUNDS = ['wo3', 'zai4', 'zhe4', 'li3', '', 'wo3', 'mei2', 'shi4'];
const NOTES = ['D5', 'E5', 'A4', 'B4', '', 'D5', 'E5', 'A5'];

const still = reducedMotion();
const air = createAir();
const stage = $('#map');
const DOCK = matchMedia('(max-width: 859px), (max-width: 1199px) and (max-aspect-ratio: 6/5)');

let sf = 10;
let depth = START;
let touched = false;
let solved = false;
/** 連續幾句全對 */
let streak = 0;
let deepest = 0;

// ───────── 收 ─────────

const receiver = createReceiver({ sf, seed: 11, gapRows: 40 });
interface Line {
  row: Row;
  strip: Strip;
  serial: number;
}
/** lines[0] 是最上面、剛收到的一排 */
const lines: Line[] = [];
let serial = 0;
let landed = -1;
let flow = 0;
/** 這個符元以前的都不算，換速度、走動之後從頭聽 */
let stale = -1;
let current: Heard | null = null;
let currentRows = 0;
let caught: (Caught | null)[] = MESSAGE.map(() => null);
const tries: Try[] = [];
const heats = new WeakMap<Heard, { rows: number; key: string; cols: Float32Array }>();

/** 怎麼聽：1 是剛好對準 */
let tilt = LEAN;
let slide = 0;
let locked = false;
let everLocked = false;

const quiet = () => Float32Array.from({ length: 151 }, () => -Math.log(1 - Math.random()));
const jogs = () => Float32Array.from({ length: 67 }, () => (Math.random() - 0.5) * 0.46);
const sideHills = Float32Array.from({ length: 400 }, () => 1.5 - 1.7 * Math.log(1 - Math.random()));
const COLD = new Float32Array(COLS);

function heatOf(symbol: Heard): Float32Array {
  if (symbol.place < 0) return COLD;
  const key = `${tilt.toFixed(4)}/${slide.toFixed(2)}/${depth}`;
  const old = heats.get(symbol);
  if (old && old.rows === symbol.rows.length && old.key === key) return old.cols;
  const cols = shrink(pile(symbol, { tilt, slide, loud: loudness(snrAt(depth)) }), COLS).map((p) => clamp((p - CLEAR) / 7, 0, 1));
  heats.set(symbol, { rows: symbol.rows.length, key, cols });
  return cols;
}

function addRow() {
  const row = receiver.next();
  lines.unshift({ row, serial: serial++, strip: { power: new Float32Array(COLS), heat: COLD, side: quiet(), lean: 0, jog: jogs() } });
}

/** 一排掉到地面：疊上去；整個符元疊完就聽出一個字 */
function land({ row }: Line) {
  const { symbol } = row;
  if (symbol !== current) current = symbol;
  currentRows = row.part + 1;
  if (currentRows < symbol.size || symbol.rows.length < symbol.size || symbol.place < 0 || symbol.index <= stale || !locked) return;
  if (symbol.place === 0) {
    caught = MESSAGE.map(() => null);
  }
  const top = peak(pile(symbol, straight(snrAt(depth))));
  const word = wordAt(top.bin, symbol.sf);
  const right = word === MESSAGE[symbol.place];
  const at = needleAt((top.bin / chips(symbol.sf)) * COLS, top.height);
  caught[symbol.place] = { word, right, ...at, fall: still ? 1 : 0 };
  if (touched) {
    if (right && NOTES[symbol.place]) {
      sound.pluck(NOTES[symbol.place], { gain: 0.34 });
      air.speak(SOUNDS[symbol.place], { pitch: 104, gain: 0.4 });
    } else if (!right) sound.tone({ freq: 196, to: 150, release: 0.2, gain: 0.12, type: 'triangle' });
  }
  tell();
  if (symbol.place === MESSAGE.length - 1 && caught.every(Boolean) && touched) judge(symbol);
}

const bits = (n: number) => Math.round(n).toLocaleString('en-US');
const heardText = () => caught.map((c) => c?.word ?? '⋯').join('');

function judge(symbol: Heard) {
  const wrong = caught.filter((c) => !c!.right).length;
  const snr = snrAt(depth);
  tries.push({ sf: symbol.sf, snr, ok: !wrong });
  if (tries.length > 40) tries.shift();
  showLimit();
  streak = wrong ? 0 : streak + 1;
  if (wrong) {
    if (beyondLimit(symbol.sf, snr)) say(`這裡每秒最多 ${bits(limitBps(snr))} 個位元，他講了 ${bits(bitrate(symbol.sf))} 個。比極限還快，誰來都聽不懂。`, true);
    else say(`聽成「${heardText()}」。${symbol.sf < SF_MAX ? '叫他講慢一點。' : '已經是最慢了，再往外走幾步。'}`, true);
    return;
  }
  if (depth < DEEP) {
    say(`一個字都沒錯。可是你快走出林子了，要送到 ${DEEP} 公尺以裡才算數。`, true);
    return;
  }
  if (reachOf(symbol.sf) < depth && streak < 2) {
    say('這一句矇對了。再聽一句看看。', true);
    return;
  }
  deepest = Math.max(deepest, depth);
  trek.keep('sf', symbol.sf);
  if (!solved) {
    solved = true;
    cheer();
    finish('shannon', `一個字講 ${symbolMs(symbol.sf).toFixed(1)} 毫秒，一個字都沒錯。`);
  }
  say(deepest >= START + 5 ? `最深在 ${deepest} 公尺聽到整句。還能再進去嗎？` : '聽到了。要是走得更裡面呢？', true);
}

/** 整句念一次，念到哪個字哪個字跳一下 */
function cheer() {
  cheered = performance.now();
  sound.chord(['D4', 'A4', 'D5', 'F#5'], { strum: 0.05, gain: 0.16, type: 'triangle', release: 1.2 });
  const spoken = MESSAGE.flatMap((_, i) => (SOUNDS[i] ? [i] : []));
  window.setTimeout(() => air.speak('wo3 zai4 zhe4 li3 , wo3 mei2 shi4', { pitch: 104, onWord: (i) => (hop[spoken[i]] = 1) }), 500);
}
const hop = new Float32Array(MESSAGE.length);
let cheered = 0;

/** 從頭聽：換速度或走動之後，天上還沒落地的舊字不算數 */
function again() {
  stale = lines[0]?.row.symbol.index ?? -1;
  receiver.sf = sf;
  receiver.restart();
  streak = 0;
  caught = MESSAGE.map(() => null);
  if (still) settle();
  tell();
}

// ───────── 拉直 ─────────

/** 拉歪的時候，最底下那一排留在原地，上面的跟著歪 */
function shear(to: number) {
  const bottom = lines[Math.min(lines.length - 1, rowsFit())];
  if (bottom) slide -= (to - tilt) * leanOf(bottom.row);
  tilt = to;
}
/** 對準的時候，整片滑到最近的整圈，欄位才會對到字 */
const home = () => Math.round(slide / COLS) * COLS;

function lock() {
  if (locked) return;
  locked = true;
  if (!touched) return;
  // 第一次拉直：從這一刻落地的字開始算
  if (!everLocked) caught = MESSAGE.map(() => null);
  everLocked = true;
  $('#hint').hidden = true;
  sound.thud({ freq: 150, gain: 0.32, release: 0.12 });
  sound.tone({ freq: 'A5', release: 0.25, gain: 0.1, type: 'triangle' });
  hiss();
  tell();
}
function unlock() {
  if (!locked) return;
  locked = false;
  hiss();
}

let raw = tilt;
let dragging = false;
/** first：這一拖開始的時候還沒拉直過 */
function pull(to: number, first: boolean) {
  const next = pullTo({ raw, locked }, to, first);
  raw = next.raw;
  if (next.locked) lock();
  else unlock();
  if (!locked) shear(raw);
  if (still) settle();
  hiss();
  tell();
}

// ───────── 畫面 ─────────

const view = fitCanvas(stage, { onResize: () => (arrange(), loop.step(0)) });
const { ctx } = view;
let layout: ForestLayout;
let trees: Trees;
let hills = new Float32Array(1);
let top: { col: number; height: number; clear: boolean } | null = null;

const rowsFit = () => Math.floor(layout.edge / layout.cell);
const needleAt = (col: number, height: number) => ({
  x: layout.left + col * layout.cell,
  y: layout.ground - rise(height) * (layout.ground - layout.edge - 12) - 14,
});

function arrange() {
  const { width, height } = view;
  let left = 0;
  let cell = width / COLS;
  if (!DOCK.matches) {
    // 頻道擺在兩側面板中間
    const box = stage.getBoundingClientRect();
    const from = $('.rf-left').getBoundingClientRect().right - box.left + 26;
    const to = Math.min(width - 300, $('#radio').getBoundingClientRect().left - box.left - 26);
    cell = Math.min(12, (to - from) / COLS);
    left = from + (to - from - cell * COLS) / 2;
  }
  const words = clamp(height * 0.145, 58, 104);
  const section = clamp(height * 0.2, 74, 150);
  const before = layout?.cell;
  layout = { width, height, left, cell, ground: height - words, edge: height - words - section };
  if (before !== cell || !trees) trees = growTrees(cell, Math.min(2, devicePixelRatio || 1), (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }));
  const need = Math.ceil(layout.edge / cell) + 3;
  while (lines.length < need) {
    addRow();
    landed = serial - 1 - rowsFit();
  }
}

function paint() {
  const ear = { tilt, slide, loud: loudness(snrAt(depth)) };
  const count = Math.min(lines.length, rowsFit() + 3);
  for (let i = 0; i < count; i++) {
    const { row, strip } = lines[i];
    spectrum(row, ear, strip.power);
    strip.heat = heatOf(row.symbol);
    strip.lean = tilt * leanOf(row) + slide;
  }
  drawForest(ctx, layout, lines.slice(0, count).map((l) => l.strip), flow, trees);
  drawSection(ctx, layout, { hills, side: sideHills, peak: top });
  drawWords(ctx, layout, caught, locked && current && current.place >= 0 && current.index > stale ? current.place : -1, hop);
  drawChannel(ctx, layout, `頻道寬 250 kHz，慢放 ${SLOW} 倍`);
}

function measure(dt: number) {
  const size = Math.min(chips(sf), Math.round((COLS * layout.cell) / 2.2));
  if (hills.length !== size) hills = new Float32Array(size).fill(1);
  if (!current) return;
  const power = pile(current, { tilt, slide, loud: loudness(snrAt(depth)) }, currentRows);
  const target = shrink(power, size);
  // 長得快、消得慢，針才留得住一眼
  for (let i = 0; i < size; i++) hills[i] = dt ? damp(hills[i], target[i], target[i] > hills[i] ? 26 : 7, dt) : target[i];
  const best = peak(target as unknown as Float64Array);
  const clear = best.height > CLEAR && current.place >= 0;
  if (clear) top = { col: ((best.bin + 0.5) / size) * COLS, height: hills[best.bin], clear };
  else if (top) top = hills[Math.floor((top.col / COLS) * size)] > 6 ? { ...top, height: hills[Math.floor((top.col / COLS) * size)] } : null;
}

function tick(dt: number) {
  if (!touched) show(dt);
  if (locked) {
    tilt = damp(tilt, 1, 16, dt);
    slide = damp(slide, home(), 13, dt);
    if (Math.abs(tilt - 1) < 0.0006) tilt = 1;
  } else if (touched && everLocked && !dragging) {
    // 放手就彈回來，才不會忙別的事的時候聽不到
    raw = damp(raw, 1, 9, dt);
    shear(raw);
    if (Math.abs(raw - 1) < 0.02) lock();
  }
  flow += dt * ROWS_PER_SECOND;
  while (flow >= 1) {
    flow -= 1;
    addRow();
  }
  drop();
  measure(dt);
  caught.forEach((c) => c && (c.fall = Math.min(1.0001, c.fall + dt / 0.42)));
  for (let i = 0; i < hop.length; i++) hop[i] = Math.max(0, hop[i] - dt * 2.6);
}
/** 過了林子邊的都算落地 */
function drop() {
  const line = serial - 1 - rowsFit();
  while (landed < line) {
    landed++;
    const at = lines[serial - 1 - landed];
    if (at) land(at);
  }
  lines.length = Math.min(lines.length, rowsFit() + 4);
}

/** 不動畫：直接把一整句收完（減少動態效果、驗收用） */
function settle() {
  tilt = locked ? 1 : tilt;
  slide = locked ? home() : slide;
  for (let i = 0; i < 2000; i++) {
    addRow();
    drop();
    if (locked && caught.every(Boolean)) break;
    if (!locked && i > rowsFit() * 2) break;
  }
  measure(0);
  caught.forEach((c) => c && (c.fall = 1));
}

const loop = createLoop({
  element: stage,
  update: (dt) => !still && tick(dt),
  render: paint,
  onVisible: () => hiss(),
});

// ───────── 沒人碰的時候 ─────────

let shown = 0;
/** 自己拉過去，橘色冒出來三秒，又滑掉 */
function show(dt: number) {
  shown += dt;
  const t = shown % SHOW.every;
  $('#hint').classList.toggle('is-away', t > SHOW.straight - 0.5 && t < SHOW.slip + 0.2);
  if (showsLine(t)) lock();
  else {
    if (locked) caught = MESSAGE.map(() => null);
    unlock();
    shear(showTilt(t));
  }
}

/** 每次碰到控制項 */
function touch(by: 'ear' | 'other') {
  // 解開之後接著玩：布條讓開，林子和旋鈕留在同一屏。剛掛上去的那一下不算
  if (solved && performance.now() - cheered > 1500) $('#rf-finish').classList.add('is-tucked');
  if (touched) return;
  touched = true;
  receiver.dice = [...FIRST_NOISE];
  $('#hint').classList.remove('is-away');
  raw = locked ? 1 : tilt;
  // 已經是直的，或是先去轉旋鈕、走路的人：直接幫他拉直
  if (locked || by === 'other') {
    everLocked = true;
    $('#hint').hidden = true;
  }
  again();
}

// ───────── 控制 ─────────

const ear = $('#ear');
ear.addEventListener('pointerdown', (e) => {
  if (e.button || !e.isPrimary) return;
  const first = !everLocked;
  const from = { x: e.clientX, y: e.clientY };
  let last = 0;
  const abort = new AbortController();
  const { signal } = abort;
  ear.setPointerCapture(e.pointerId);
  ear.classList.add('is-held');
  const far = DOCK.matches ? 210 : 290;
  // 上下滑交給瀏覽器捲頁（touch-action: pan-y），左右才是拉。確定是橫著拖才算下手，捲頁滑過去的不算
  ear.addEventListener('pointermove', (m) => {
    if (m.pointerId !== e.pointerId) return;
    if (!dragging) {
      const across = Math.abs(m.clientX - from.x);
      if (across < 5 || across < Math.abs(m.clientY - from.y)) return;
      touch('ear');
      dragging = true;
      raw = locked ? 1 : tilt;
      last = from.x;
    }
    pull(raw - (m.clientX - last) / far, first);
    last = m.clientX;
  }, { signal });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    ear.addEventListener(type, () => {
      dragging = false;
      ear.classList.remove('is-held');
      abort.abort();
      hiss();
    }, { signal });
  }
});
ear.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: 0.05, ArrowRight: -0.05 }[e.key];
  if (!d) return;
  e.preventDefault();
  // 按著不放拉到直了就停，不要又衝過去
  if (e.repeat && locked) return;
  const first = !everLocked;
  touch('ear');
  pull((locked ? 1 : tilt) + d * (e.shiftKey ? 4 : locked ? 5 : 1), first);
});

const radio = mountRadio($('#radio'), {
  min: SF_MIN,
  max: SF_MAX,
  step: 1,
  value: sf,
  turns: 0.75,
  show: (v) => [symbolMs(Math.round(v)).toFixed(symbolMs(Math.round(v)) < 1 ? 2 : 1), '毫秒一個字'],
  onTune(v, done) {
    const next = Math.round(v);
    if (done && v !== next) radio.value = next;
    touch('other');
    if (next === sf) return;
    sf = next;
    again();
    say(`一個字講 ${symbolMs(sf).toFixed(1)} 毫秒，每秒 ${Math.round(bitrate(sf))} 位元。`);
    drawStrip();
  },
});

const strip = $('#strip');
const walker = $('#walker');
const stripView = fitCanvas(strip, { onResize: () => drawStrip() });
let stripTime = 0;
function drawStrip() {
  const { width, height } = stripView;
  if (!width) return;
  stripView.clear();
  drawWalk(stripView.ctx, width, height, { depth, edgeSnr: EDGE_SNR, perMeter: TREES_DB_PER_M, reach: reachOf(sf), time: stripTime });
  walker.style.translate = `${walkX(depth, width).toFixed(1)}px 0`;
  walker.setAttribute('aria-valuenow', String(depth));
  walker.setAttribute('aria-valuetext', `林子裡 ${depth} 公尺，訊號比雜訊${snrAt(depth) < 0 ? '小' : '大'} ${Math.abs(snrAt(depth)).toFixed(1)} dB`);
}
function walkTo(meters: number, done: boolean) {
  const next = Math.round(clamp(meters, 0, WALK_MAX));
  if (next !== depth) {
    depth = next;
    drawStrip();
    tell();
  }
  if (done) again();
}
let from = 0;
onDrag(walker, {
  point: (e) => ({ x: e.clientX - strip.getBoundingClientRect().left, y: 0 }),
  start(p) {
    touch('other');
    from = walkX(depth, stripView.width) - p.x;
    walker.classList.add('is-held');
  },
  move: (p) => walkTo(walkDepth(p.x + from, stripView.width), false),
  end(p) {
    walker.classList.remove('is-held');
    walkTo(walkDepth(p.x + from, stripView.width), true);
  },
});
walker.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key];
  if (!d) return;
  e.preventDefault();
  touch('other');
  walkTo(depth + d * (e.shiftKey ? 4 : 1), true);
});

// ───────── 說 ─────────

let news = '';
/** 一句話放在剖面底下；aloud 才念給螢幕閱讀器 */
function say(text: string, aloud = false) {
  news = text;
  $('#said').textContent = text;
  if (aloud) radio.say(`「${heardText()}」`, text);
}
function tell() {
  const snr = snrAt(depth);
  $('#snr').textContent = versusNoise(snr);
  $('#snr').previousElementSibling!.textContent = `${depth} 公尺`;
  const some = caught.some(Boolean);
  radio.say(!locked ? '沙沙沙沙……' : some ? `「${heardText()}」` : '……');
  radio.hearing(locked && some && caught.every((c) => !c || c.right));
  radio.meter(locked ? clamp(rise(chips(sf) * 10 ** ((snr - 2.5) / 10)), 0.06, 1) : 0.2 * Math.max(0, 1 - Math.abs(tilt - 1)));
  ear.setAttribute('aria-valuenow', String(Math.round(tilt * 100)));
  ear.setAttribute('aria-valuetext', locked ? '拉直了，聽得到人聲' : tilt > 1 ? '拉過頭了' : '還是歪的');
  if (!news && locked && touched) say('一個字疊成一根針，針落在哪，就是哪個字。');
}

let hissing = 0;
function hiss() {
  const on = touched && !loop.paused && !document.hidden && visible();
  if (!on && !hissing) return;
  hissing = on ? 1 : 0;
  air.hiss(on ? (locked ? 0.26 : 0.62) : 0, locked ? 1 : clamp(1 - Math.abs(tilt - 1), 0, 0.95));
}
const visible = () => stage.getBoundingClientRect().bottom > 0;
// 聲音要等第一次放手才解鎖，那時再補開
addEventListener('pointerup', () => window.setTimeout(hiss, 60));

const chart = $('#limit');
const board = chart.closest<HTMLElement>('.chart')!;
const chartView = fitCanvas(chart, { onResize: () => showLimit() });
function showLimit() {
  board.hidden = !tries.length;
  const { width, height } = chartView;
  if (!width || !tries.length) return;
  chartView.clear();
  drawLimit(chartView.ctx, { width, height, snr: [-27, 9], bps: [160, 200_000], pad: { left: 1, right: 1, top: 1, bottom: 1 } }, tries);
  const over = tries.filter((t) => beyondLimit(t.sf, t.snr)).length;
  const right = tries.filter((t) => t.ok).length;
  board.classList.toggle('is-over', over > 0);
  chart.setAttribute('aria-label', `橫軸是訊號比雜訊，縱軸是每秒幾個位元，黑線是夏農極限。你試過 ${tries.length} 句，聽懂 ${right} 句${over ? `；有 ${over} 句講得比極限還快，落在黑線另一邊` : '，都在黑線底下'}。`);
}
/** 直排時第一屏已經滿了，圖放到無線電下面，才不會把林子擠矮 */
function placeChart() {
  if (DOCK.matches) $('.rf-stage').after(board);
  else $('.rf-right').prepend(board);
}
DOCK.addEventListener('change', placeChart);
placeChart();

// ───────── 開始 ─────────

arrange();
tell();
drawStrip();
if (still) {
  // 不會動的版本：直接停在拉直的那一刻，字要自己去聽
  touched = locked = everLocked = true;
  $('#hint').hidden = true;
  again();
}
loop.start();
if (!still) {
  const flowWaves = createLoop({
    element: strip,
    update: (dt) => (stripTime += dt),
    render: drawStrip,
  });
  flowWaves.start();
}

debug({
  loop,
  tries,
  get state() {
    return { sf, depth, tilt, slide, locked, touched, text: heardText(), solved, stale, index: current?.index };
  },
  tune: (v: number) => radio.turnTo(v, 0),
  walk: (m: number) => (touch('other'), walkTo(m, true)),
  straighten: () => (touch('ear'), pull(1, true)),
  skip: (seconds: number) => loop.step(Math.round(seconds * 60)),
  win() {
    touch('ear');
    pull(1, true);
    radio.turnTo(11, 0);
    loop.step(60 * 18);
  },
});
