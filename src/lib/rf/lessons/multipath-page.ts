/** 第 4 站：從山屋一路放大到腳邊兩公尺，拿著無線電找洞、繞洞，再把整張地掀開 */
import { finish } from '@/components/rf/finish';
import { mountRadio } from '@/components/rf/radio';
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { onDrag } from '@/lib/kit/input';
import { ease, reducedMotion } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound, type Voice } from '@/lib/kit/sound';
import { createAir } from '@/lib/rf/map/air';
import { createMap } from '@/lib/rf/map/map';
import { PLACES } from '@/lib/rf/map/places';
import type { Spot } from '@/lib/rf/map/terrain';
import { toX, toY } from '@/lib/rf/map/view';
import { SIGNAL } from '@/lib/rf/map/waves';
import { createMessage, firstWords, WORD_COUNT } from './message';
import { ALL, BAND, chain, createField, FLAGS, HOLE, lean, listen, marginDb, meanAmp, PAIR, PATHS, PIT, READY, stroll, type Link } from './multipath';
import { drawBreak, drawChain, drawFist, drawFlag, drawGround, drawPerson, drawSignal, type Ground } from './multipath-view';

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const still = reducedMotion();
const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
/** 走多快，公尺／秒。滑鼠甩再快，人也只能這樣走，不然會跳過洞 */
const PACE = 0.8;
/** 天線旁邊多大一圈看得到地上的電波，公尺 */
const SCRATCH = 0.115;
/** 旗子的圈圈 */
const CIRCLE = 0.045;
const WIFI = { min: 2412, max: 2472 };

/** find：還在洞裡；walk：從黃旗走到綠旗 */
let stage: 'find' | 'walk' = 'find';
let mine = false;
let mhz = BAND.start;
let wifi = false;
let pair = false;
let mix = [...ALL];
let mixTo = [...ALL];
let field = createField(mhz, mix);
let open = 0;
let openTo = 0;

let tip: Spot = { ...PIT };
let turn = 0.35;
let walked = 0;
let target: Spot | null = null;
/** 自己走回起點，這時候不算、也不刮地 */
let homing = false;
let rest = 0;
let jolt = 0;
let joy = 0;
/** 正在從黃旗走過去 */
const run = { on: false, dead: false, carry: 0, words: 0 };
const breaks: Spot[] = [];
const tries = { one: 0, two: 0 };
const won = { one: 0, two: 0 };

const air = createAir();
const message = createMessage();
const hear = (p: Spot = tip) => listen(field, p, turn, pair);
/** 天線在 p 的時候聽到多大聲；兩支的話聽大聲的那支 */
const loud = (p: Spot = tip) => Math.max(...hear(p).amps);
/** 頭頂看下去、面向北邊，左手那支在前 */
const HANDS = ['左手', '右手'];

// ───────── 從山上飛下來 ─────────
const patch = $<HTMLElement>('#patch');
let fall = 0;
const map = createMap($('#map'), {
  see: [PLACES.hut, PLACES.cliff],
  // 底下多印一截，往回音壁飛的時候才不會露出紙的下緣
  pad: { bottom: 70 },
  draw(ctx, view) {
    const [x0, y0, x1, y1] = [toX(view, PLACES.hut.x), toY(view, PLACES.hut.y), toX(view, PLACES.cliff.x), toY(view, PLACES.cliff.y)];
    const t = ease.inOutQuad(Math.min(1, fall / 1.1));
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    ctx.strokeStyle = SIGNAL;
    ctx.lineWidth = 5;
    ctx.setLineDash([2, 9]);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.setLineDash([]);
  },
  tick(dt) {
    const before = fall;
    fall += dt;
    if (before < 0.5 && fall >= 0.5) map.look([PLACES.cliff], { ms: 1100, maxScale: map.view.scale * 7 });
    // 飛的時候只是把印好的底圖拉大，再近就糊成色塊。還看得出是地圖的時候，草地就要接手
    if (fall > 1.05) land();
  },
});
map.marker({ at: PLACES.hut, icon: 'hut', label: '一格山屋' }).el.classList.add('is-lit');
map.marker({ at: PLACES.cliff, icon: 'hiker', label: '回音壁', size: 48 });
function land() {
  if (patch.classList.contains('is-here')) return;
  patch.classList.add('is-here');
  setTimeout(() => map.loop.pause(), 800);
}
if (still) land();

// ───────── 兩公尺見方的地 ─────────
const view = fitCanvas($<HTMLCanvasElement>('#ground'), { onResize: () => (layout(), render()) });
const grip = $<HTMLButtonElement>('#grip');
const bubble = $<HTMLElement>('#bubble');
const pull = $<HTMLElement>('#pull');
const ways = [...patch.querySelectorAll<HTMLButtonElement>('.way')];
let g: Ground;
/** 走得到的範圍，公尺 */
let bounds = { left: -1, right: 1, top: -1, bottom: 1 };
const sheetOf = () => {
  const canvas = document.createElement('canvas');
  return { canvas, ctx: canvas.getContext('2d')! };
};
/** land0 地面；signal 整片電波；mask 刮開的地方；edge 同一塊大一圈，露出來就是邊線；layer 合起來 */
const [land0, signal, mask, edge, layer] = [sheetOf(), sheetOf(), sheetOf(), sheetOf(), sheetOf()];
let stale = true;
/** 走過的路，畫面變大小時要重刮 */
const trail: Spot[][] = [];

/** 面板浮在兩側（桌機），還是由上到下排（手機） */
const isFloating = () => getComputedStyle($('.rf-left')).display !== 'contents';

function layout() {
  const { width, height } = view;
  const ratio = view.canvas.width / width;
  const floating = isFloating();
  const box = patch.getBoundingClientRect();
  const left = floating ? $('.rf-left').getBoundingClientRect().right - box.left + 12 : 0;
  const right = floating ? $('.rf-right').getBoundingClientRect().left - box.left - 12 : width;
  const scale = Math.min(520, (right - left) / (floating ? 1.42 : 1.26), height / (floating ? 1.36 : 1.16));
  g = { width, height, scale, cx: (left + right) / 2, cy: height * (floating ? 0.5 : 0.52) };
  bounds = { left: (left + 14 - g.cx) / scale, right: (right - 14 - g.cx) / scale, top: (46 - g.cy) / scale, bottom: (height - 40 - g.cy) / scale };
  for (const s of [land0, signal, mask, edge, layer]) {
    s.canvas.width = view.canvas.width;
    s.canvas.height = view.canvas.height;
    s.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  $<HTMLElement>('.legend').style.setProperty('--fist', `${0.09 * scale}px`);
  drawGround(land0.ctx, g);
  for (const line of trail) line.forEach((p, i) => scratch(line[Math.max(0, i - 1)], p));
  stale = true;
  placeWays(floating);
}

function scratch(a: Spot, b: Spot) {
  for (const { ctx } of [mask, edge]) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#22292a';
    ctx.lineWidth = SCRATCH * 2 * g.scale + (ctx === edge.ctx ? 3.4 : 0);
    ctx.beginPath();
    ctx.moveTo(g.cx + a.x * g.scale, g.cy + a.y * g.scale);
    ctx.lineTo(g.cx + b.x * g.scale + 0.01, g.cy + b.y * g.scale);
    ctx.stroke();
  }
  dirty = true;
}
let dirty = true;
/** 掀開到哪裡，px */
const reach = () => ease.inOutQuad(open) * Math.hypot(g.width, g.height);

function compose() {
  if (stale) drawSignal(signal.ctx, g, mhz, mix);
  if (stale || dirty) {
    const { ctx } = layer;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, g.width, g.height);
    ctx.drawImage(mask.canvas, 0, 0, g.width, g.height);
    if (open > 0) {
      ctx.beginPath();
      ctx.arc(g.cx + tip.x * g.scale, g.cy + tip.y * g.scale, reach(), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-in';
    ctx.drawImage(signal.canvas, 0, 0, g.width, g.height);
  }
  stale = dirty = false;
}

/** 掀開之後，六條路從圖邊進來。擺在圖邊的哪裡沒差，方向對就好，所以挑不壓到旗子的地方 */
const DOORS = {
  wide: [[0.6, 0], [1, 0.16], [0, 0], [0.3, 0], [0.4, 1], [0.64, 1]],
  tall: [[0.58, 0], [1, 0.16], [0, 0.8], [0.32, 0], [0.68, 1], [0.92, 1]],
};
function placeWays(floating: boolean) {
  const panel = $<HTMLElement>('#rf-finish');
  const box = patch.getBoundingClientRect();
  const top = 34;
  const bottom = (floating && !panel.hidden ? panel.getBoundingClientRect().top - box.top : g.height) - 34;
  const left = g.cx + bounds.left * g.scale + 18;
  const right = g.cx + bounds.right * g.scale - 18;
  ways.forEach((el, i) => {
    const [u, v] = DOORS[floating ? 'wide' : 'tall'][i];
    el.style.translate = `${left + (right - left) * u}px ${top + (bottom - top) * v}px`;
    el.style.setProperty('--turn', `${Math.atan2(-PATHS[i].y, -PATHS[i].x)}rad`);
  });
}

function render() {
  if (!g) return;
  compose();
  const { ctx } = view;
  view.clear();
  ctx.drawImage(land0.canvas, 0, 0, g.width, g.height);
  ctx.drawImage(edge.canvas, 0, 0, g.width, g.height);
  ctx.drawImage(layer.canvas, 0, 0, g.width, g.height);
  if (open > 0 && open < 1) {
    ctx.beginPath();
    ctx.arc(g.cx + tip.x * g.scale, g.cy + tip.y * g.scale, reach(), 0, Math.PI * 2);
    ctx.strokeStyle = '#22292a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  if (stage === 'walk') {
    const wave = still ? 0 : clock;
    drawFlag(ctx, g, FLAGS.from, '#ffc61a', '起點', wave);
    drawFlag(ctx, g, FLAGS.to, '#2f7a56', '終點', wave + 1);
    breaks.forEach((b) => drawBreak(ctx, g, b));
  }
  // 桌機畫在圖例裡
  if (!isFloating()) drawFist(ctx, g, 14, g.height - 18);
  const { at, amps, best } = hear();
  const good = amps.map((a) => a >= HOLE);
  drawPerson(ctx, g, { ...tip, turn, walked, pair, heard: good, best, jolt, hop: Math.abs(Math.sin(joy * 8)) * Math.min(1, joy) }, clock);

  const [x, y] = [g.cx + tip.x * g.scale, g.cy + tip.y * g.scale];
  grip.style.transform = `translate(${x}px, ${y}px) rotate(${turn}rad) translate(-50%, ${0.02 * g.scale}px)`;
  grip.style.width = `${0.56 * g.scale}px`;
  grip.style.height = `${0.72 * g.scale}px`;
  if (!mine) pull.style.transform = `translate(${x + 0.1 * g.scale}px, ${y + 0.1 * g.scale}px)`;
  bubble.hidden = !bubble.textContent;
  if (!bubble.hidden) placeBubble(at.map((t) => ({ x: g.cx + t.x * g.scale, y: g.cy + t.y * g.scale })), best);
}

/** 字框擺在每支天線頭的上面，尖角指著現在聽的那支；上面沒位子就擺到旁邊，哪一支都不能蓋到 */
function placeBubble(heads: Spot[], best: number) {
  const [w, h] = [bubble.offsetWidth, bubble.offsetHeight];
  const [left, right] = [g.cx + bounds.left * g.scale - 8, g.cx + bounds.right * g.scale + 8];
  const [xs, ys] = [heads.map((p) => p.x), heads.map((p) => p.y)];
  let x = Math.max(left, Math.min(right - w, (Math.min(...xs) + Math.max(...xs) - w) / 2));
  let y = Math.min(...ys) - 20 - h;
  const above = y >= 4;
  if (!above) {
    x = Math.max(...xs) + 18;
    if (x + w > right) x = Math.min(...xs) - 18 - w;
    y = Math.max(4, Math.min(...ys) - h / 2);
  }
  bubble.classList.toggle('is-beside', !above);
  bubble.style.setProperty('--tail', `${Math.max(10, Math.min(w - 10, heads[best].x - x))}px`);
  bubble.style.transform = `translate(${x}px, ${y}px)`;
}

// ───────── 抓著他走 ─────────
const toMetres = (e: { clientX: number; clientY: number }): Spot => {
  const p = view.point(e);
  return { x: (p.x - g.cx) / g.scale, y: (p.y - g.cy) / g.scale };
};
/** 兩支天線往兩邊伸出去，靠邊時多留一點，才不會有一支躲到面板後面 */
const wide = () => (pair ? PAIR / 2 : 0);
const keep = (p: Spot): Spot => ({ x: Math.max(bounds.left + wide(), Math.min(bounds.right - wide(), p.x)), y: Math.max(bounds.top, Math.min(bounds.bottom, p.y)) });

let held = false;
let off: Spot = { x: 0, y: 0 };
function take() {
  // 表演到一半伸出去的手先收回洞裡，不然一碰就過關了
  if (!mine && !held) target = { ...PIT };
  mine = true;
  idle = 0;
  patch.classList.add('is-touched');
}
onDrag(grip, {
  start(p) {
    const at = toMetres(p.event);
    off = { x: tip.x - at.x, y: tip.y - at.y };
    held = true;
    homing = false;
    take();
    grip.classList.add('is-held');
  },
  move(p) {
    if (run.dead) return;
    const at = toMetres(p.event);
    target = keep({ x: at.x + off.x, y: at.y + off.y });
  },
  end() {
    held = false;
    grip.classList.remove('is-held');
    if (stage === 'walk' && !run.on) rest = run.dead ? 0.5 : openTo ? 0 : 1;
    speak();
  },
});
grip.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 0.1 : 0.02;
  const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (!d) return;
  e.preventDefault();
  take();
  if (run.dead) return;
  homing = false;
  const from = target ?? tip;
  target = keep({ x: from.x + d[0], y: from.y + d[1] });
});
patch.addEventListener('click', (e) => {
  if ((e.target as Element).closest('button')) return;
  take();
  if (run.dead) return;
  homing = false;
  target = keep(toMetres(e));
});

/** 走一小段 */
function walk(dt: number) {
  if (!target) return;
  const far = dist(tip, target);
  const step = Math.min(far, (homing ? 1.5 : PACE) * dt);
  if (far < 0.0005) {
    target = null;
    if (homing) arriveHome();
    else if (stage === 'walk' && !held && !run.on && !openTo) rest = 1.2;
    return;
  }
  let next = { x: tip.x + ((target.x - tip.x) / far) * step, y: tip.y + ((target.y - tip.y) / far) * step };
  if (stage === 'walk' && !homing) next = judge(next);
  turn = lean(turn, tip, next);
  walked += step;
  if (!homing) {
    scratch(tip, next);
    const line = trail[trail.length - 1];
    if (!line || dist(line[line.length - 1], tip) > 0.02) trail.push([tip, next]);
    else if (line.length < 2 || dist(line[line.length - 2], next) > 0.02) line.push(next);
    else line[line.length - 1] = next;
  }
  tip = next;
}

// ───────── 從黃旗走到綠旗 ─────────
/** 回傳真的走到哪：斷了就停在洞裡，不會繼續往前 */
function judge(next: Spot): Spot {
  const kind = pair ? 'two' : 'one';
  if (!run.on && !run.dead && dist(tip, FLAGS.from) <= CIRCLE && dist(next, FLAGS.from) > CIRCLE) {
    Object.assign(run, { on: true, carry: 0, words: 0 });
    hold = 0;
    tries[kind]++;
    score();
  }
  if (!run.on) return next;
  const { broke, carry } = stroll(loud, tip, next, run.carry);
  run.carry = carry;
  if (broke) {
    run.on = false;
    run.dead = true;
    breaks.push(broke);
    if (breaks.length > 8) breaks.shift();
    jolt = 1;
    air.lost();
    say(held ? '斷在這個洞裡。放手，回黃旗再來。' : '斷在這個洞裡。回黃旗再來。', true);
    bubble.textContent = '沙沙沙';
    target = null;
    if (!held) rest = 1.5;
    return broke;
  }
  const words = Math.floor((1 - dist(next, FLAGS.to) / dist(FLAGS.from, FLAGS.to)) * WORD_COUNT);
  if (words > run.words) {
    run.words = words;
    sound.tone({ freq: 660, release: 0.05, gain: 0.05, type: 'triangle', id: 'word' });
  }
  if (dist(next, FLAGS.to) > CIRCLE) return next;
  run.on = false;
  run.words = WORD_COUNT;
  won[kind] ||= tries[kind];
  joy = 1.5;
  target = null;
  sound.chord(['D4', 'A4', 'D5', 'F#5'], { strum: 0.07, gain: 0.2, type: 'triangle' });
  score();
  say(pair ? '走到了。一支掉進洞裡的時候，另一支還在。' : `第 ${tries.one} 次，走到了。換兩支天線試試。`, true);
  hold = 4;
  return next;
}
function goHome() {
  Object.assign(run, { on: false, dead: false, carry: 0, words: 0 });
  homing = true;
  target = { ...FLAGS.from };
}
function arriveHome() {
  homing = false;
  turn = Math.max(READY, turn);
  bubble.textContent = '';
}

const scoreboard = $<HTMLElement>('#score');
function score() {
  scoreboard.hidden = false;
  for (const kind of ['one', 'two'] as const) {
    const li = scoreboard.querySelector(`[data-kind=${kind}]`)!;
    li.classList.toggle('is-done', won[kind] > 0);
    li.querySelector('b')!.textContent = won[kind] ? `第 ${won[kind]} 次走到` : tries[kind] ? `試了 ${tries[kind]} 次` : '還沒試';
  }
}

// ───────── 無線電 ─────────
const radio = mountRadio($<HTMLElement>('#radio'), {
  ...BAND,
  value: mhz,
  step: 0.1,
  turns: 0.75,
  show: () => [mhz.toFixed(wifi ? 0 : 1), 'MHz'],
  onTune(v, done) {
    take();
    tune(v);
    if (done) speak();
  },
  onChannel: (i) => [flipOpen, flipPair, flipWifi][i](),
});
function tune(v: number) {
  mhz = wifi ? WIFI.min + ((v - BAND.min) / (BAND.max - BAND.min)) * (WIFI.max - WIFI.min) : v;
  retune();
}
function retune() {
  field = createField(mhz, mix);
  stale = true;
}
const keys = [...patch.closest('.rf-page')!.querySelectorAll<HTMLButtonElement>('#radio [data-channel]')];
const light = () => [openTo > 0, pair, wifi].forEach((on, i) => keys[i].setAttribute('aria-pressed', String(on)));
function flipOpen() {
  take();
  openTo = openTo ? 0 : 1;
  patch.classList.toggle('is-open', openTo > 0);
  if (openTo) placeWays(isFloating());
  sound.noise({ release: 0.4, gain: 0.12, filter: { type: 'bandpass', freq: openTo ? 900 : 600, q: 0.7 } });
  if (openTo) say(countLine(), true);
  else {
    mixTo = [...ALL];
    ways.forEach((w) => w.setAttribute('aria-pressed', 'true'));
  }
  light();
}
function flipPair() {
  take();
  pair = !pair;
  light();
  say(pair ? '兩支隔十六公分，哪支大聲聽哪支。直直走看看。' : '剩一支天線。', true);
  hold = 5;
  if (stage === 'walk') goHome();
}
function flipWifi() {
  take();
  wifi = !wifi;
  tune(radio.value);
  radio.value = radio.value;
  light();
  say(wifi ? '波長短 2.6 倍，洞也小 2.6 倍、密 2.6 倍。' : '換回 LoRa。洞又跟拳頭一樣大。', true);
  hold = 5;
}
ways.forEach((el, i) =>
  el.addEventListener('click', () => {
    take();
    mixTo[i] = mixTo[i] ? 0 : 1;
    el.setAttribute('aria-pressed', String(mixTo[i] > 0));
    sound.click({ freq: mixTo[i] ? 1500 : 800, gain: 0.14 });
    say(countLine(), true);
    hold = 6;
  }),
);
function countLine(): string {
  const n = mixTo.filter(Boolean).length;
  if (n === PATHS.length) return '六條路疊出來的。點圖邊的箭頭，擋掉幾條。';
  if (n > 2) return `剩 ${n} 條路，洞還在，換了位置。`;
  return ['全擋掉，什麼都沒有了。', '剩一條路。沒有洞，也沒有特別大聲的地方。', '剩兩條路，洞排成一條一條。'][n];
}

let said = '';
/** 幾秒內不要被平常的話蓋掉 */
let hold = 0;
function say(text: string, aloud = false) {
  if (text !== said) radio.say(text);
  said = text;
  if (aloud) {
    speak();
    hold = 3;
  }
}
const speak = () => radio.say(said, said);

function chat(margin: number, ears: ReturnType<typeof hear>): string {
  if (stage === 'find') {
    if (margin >= 0) return mine ? '聽到了！不要動，讓他講完。' : '有了……又沒了。';
    return idle > 9 && mine ? '人不動，把頻率轉一格也可以。' : '你站在洞裡。手挪一下就好。';
  }
  if (openTo) return countLine();
  if (homing) return '走回黃旗。';
  if (run.dead) return held ? '斷了。放手，回黃旗再來。' : '斷了。回黃旗再來。';
  if (!run.on) return dist(tip, FLAGS.from) <= CIRCLE ? '從黃旗走到綠旗，一路不能斷。' : '先探路也可以。要從黃旗出發才算。';
  const lost = ears.amps.findIndex((a) => a < HOLE);
  if (pair && margin >= 0 && lost >= 0) return `${HANDS[lost]}那支掉進洞裡，${HANDS[ears.best]}那支還在。`;
  return margin > 6 ? '很清楚，往前走。' : margin > 2.5 ? '有點沙。' : '快斷了，往旁邊閃！';
}

// ───────── 每一步 ─────────
let clock = 0;
let idle = 0;
let glow = 0;
let carrier: Voice | null = null;
let beat = 0;
let spoke = false;
const loop = createLoop({
  element: patch,
  update(dt) {
    if (!still) clock += dt;
    idle = held || target ? 0 : idle + dt;
    hold = Math.max(0, hold - dt);
    jolt = Math.max(0, jolt - dt * 2.5);
    joy = Math.max(0, joy - dt);
    if (!mine && !still) perform();
    if (rest > 0 && !held && (rest -= dt) <= 0) goHome();
    walk(dt);

    if (open !== openTo) {
      open = still ? openTo : Math.max(0, Math.min(1, open + Math.sign(openTo - open) * dt * 1.7));
      dirty = true;
    }
    if (mix.some((m, i) => m !== mixTo[i])) {
      mix = mix.map((m, i) => (still || Math.abs(mixTo[i] - m) < 0.02 ? mixTo[i] : m + (mixTo[i] - m) * (1 - Math.exp(-dt * 9))));
      retune();
    }

    const ears = hear();
    const amp = ears.amps[ears.best];
    const margin = marginDb(amp);
    const good = margin >= 0;
    if (stage === 'find') {
      const now = message.update(dt, margin);
      if (now.word !== undefined) bubble.textContent = message.text;
      if (now.word && mine) sound.tone({ freq: 660, release: 0.05, gain: 0.05, type: 'triangle', id: 'word' });
      if (good && mine && !spoke) {
        spoke = true;
        air.speak('dui4 , bu2 yao4 dong4', { pitch: 190, gain: 0.35 });
      }
      if (now.done && mine) solve();
    } else if (run.on || run.words === WORD_COUNT) bubble.textContent = firstWords(run.words);
    if (hold <= 0) say(chat(margin, ears));

    // 螢幕和聲音十分之一秒更新一次就夠
    beat += dt;
    if (beat < 0.1) return;
    beat = 0;
    radio.meter((margin + 12) / 26);
    radio.hearing(good);
    glow = mine && idle < 5 ? 1 : 0;
    if (glow && !carrier && sound.ctx) carrier = sound.tone({ freq: 392, hold: Infinity, attack: 0.05, gain: 0.0001, type: 'triangle', id: 'carrier' });
    carrier?.volume(glow * 0.09 * Math.min(1.6, amp / meanAmp()) + 0.0001, 0.05);
    air.hiss(glow * Math.max(0, 1 - amp / (HOLE * 2.2)), 0);
  },
  render,
});

/** 還沒人碰：他自己把手伸出去又縮回來，聽到幾個字又斷掉 */
function perform() {
  const reach = Math.max(0, Math.sin((clock - 1.4) * 0.8)) * 0.085;
  target = clock < 1.4 ? null : { x: PIT.x + reach, y: PIT.y + reach * 0.25 };
}

function solve() {
  const moved = dist(tip, PIT) * 100;
  stage = 'walk';
  joy = 1.6;
  hold = 3;
  air.arrived();
  bubble.textContent = message.text;
  say('整句都聽到了！', true);
  finish('multipath', `才 ${Math.round(moved)} 公分。`);
  // 布條上那句「挪一個拳頭」對沒挪的人不成立
  if (moved < 2) $('#rf-finish .line').textContent = '一步都沒走，換個頻率就通了。訊息到回音壁。';
  keys.forEach((k, i) => setTimeout(() => ((k.disabled = false), sound.click({ freq: 1200 + i * 300 })), 1500 + i * 160));
  score();
  scoreboard.hidden = true;
  rest = 2.4;
}

// ───────── 箭頭接龍 ─────────
const chart = fitCanvas($<HTMLCanvasElement>('#chain'), { onResize: () => paintChain() });
const hands = $<HTMLElement>('#hands');
let shown = { order: '', best: 0, links: [] as Link[], at: 0 };
/** 接的順序換了，箭頭從原來的位置滑過去，不用跳的。長短和方向一直都是真的 */
let slide: Spot[] = PATHS.map(() => ({ x: 0, y: 0 }));
function paintChain(now = performance.now()) {
  const { at, amps, best } = hear();
  const { links, order, end } = chain(at[best].x, at[best].y, mhz, mix);
  const key = order.join('');
  // 換一支天線聽就是換一個地方，整張直接換掉
  if (still || best !== shown.best || !shown.links.length) slide = links.map(() => ({ x: 0, y: 0 }));
  else {
    const left = Math.exp((shown.at - now) / 70);
    slide = slide.map((s, i) => {
      const jump = key === shown.order ? { x: 0, y: 0 } : { x: shown.links[i].x - links[i].x, y: shown.links[i].y - links[i].y };
      return { x: (s.x + jump.x) * left, y: (s.y + jump.y) * left };
    });
  }
  shown = { order: key, best, links, at: now };
  chart.clear();
  drawChain(chart.ctx, chart.width, chart.height, links.map((l, i) => ({ ...l, x: l.x + slide[i].x, y: l.y + slide[i].y })), end);

  hands.hidden = !pair;
  [...hands.children].forEach((el, i) => {
    el.classList.toggle('is-best', pair && i === best);
    el.classList.toggle('is-heard', pair && amps[i] >= HOLE);
  });
}
let chainSeen = true;
new IntersectionObserver(([e]) => (chainSeen = e.isIntersecting)).observe(chart.canvas);
(function frame(now?: number) {
  if (chainSeen && !document.hidden) paintChain(now);
  requestAnimationFrame(frame);
})();

keys.forEach((k) => (k.disabled = true));
light();
trail.push([tip]);
layout();
loop.start();
document.fonts?.load("16px 'Chocolate Classical Sans'", '一顆石頭').then(() => (layout(), render()));

debug({
  hole: HOLE,
  get state() {
    return { stage, tip, run: { ...run }, tries, won, mhz, pair, margin: marginDb(loud()), mix, ears: hear() };
  },
  get ground() {
    return g;
  },
  tune: (v: number) => (tune(v), (radio.value = v)),
  lift: (v: number) => ((open = openTo = v), (dirty = true)),
  go: (x: number, y: number) => (take(), (homing = false), (target = keep({ x, y }))),
  solve: () => (take(), (target = { x: PIT.x + 0.13, y: PIT.y + 0.03 })),
});
