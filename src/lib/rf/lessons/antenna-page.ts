/** 第 3 站：從正上方看一排天線，把那條亮路轉到山屋，再把暗縫轉到帳篷 */
import { finish, tuck } from '@/components/rf/finish';
import { docked } from '@/components/rf/dock';
import { setScale } from '@/components/rf/margin';
import { mountRadio } from '@/components/rf/radio';
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { ease, reducedMotion } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { createAir } from '@/lib/rf/map/air';
import { INK, MAP_FONT, halo } from '@/lib/rf/map/basemap';
import { coverage } from '@/lib/rf/map/coverage';
import { createMap } from '@/lib/rf/map/map';
import { PLACES } from '@/lib/rf/map/places';
import { bearingDeg } from '@/lib/rf/map/sight';
import type { Spot } from '@/lib/rf/map/terrain';
import { trek } from '@/lib/rf/map/trek';
import { toX, toY, type View } from '@/lib/rf/map/view';
import { drawWaves, SIGNAL } from '@/lib/rf/map/waves';
import { advise, AIM_MAX, COUNTS, delayNs, gainDb, GAP, ghost, HUT_AIM, judge, SAVE_DB, seats, sinOf, START, TENT, toAim, toBearing, TRICKS, trickOf, weights, type Row, type Trick, type Verdict } from './antenna';
import { BEAT, drawCloseup, shoutAt } from './antenna-closeup';
import { createField } from './antenna-field';
import { createMessage } from './message';

const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const YOU = PLACES.you;
const HUT = PLACES.hut;
/** 畫面上一個波長有幾公里長。真的是 32.5 公分，放大四百倍才看得見 */
const WAVE_KM = 0.13;
/** 量角器的半徑，公里 */
const DIAL_KM = 1.24;
const still = reducedMotion();
const RAD = Math.PI / 180;

let row: Row = { ...START };
let verdict = judge(row);
/** hut：還沒送到山屋；tent：帳篷醒了，兩邊都要顧 */
let stage: 'hut' | 'tent' = 'hut';
let mine = false;
let flying = -1;
let calm = 0;
let clock = 0;
let time = 0;
const found = new Set<Trick>();
const air = createAir();
const message = createMessage();

let seating = false;
/** 把手都放上去了。地圖一建立就會叫 onView，那時候還沒有 */
let placed = false;
const ridge = coverage(YOU);
const field = createField(ridge);
const spotAt = (aim: number, km: number): Spot => ({ x: YOU.x + Math.sin(aim * RAD) * km, y: YOU.y + Math.cos(aim * RAD) * km });

// ───────── 地圖 ─────────
const map = createMap($('#map'), {
  see: [YOU, HUT, TENT, { x: 4.78, y: 1.7 }],
  basemap: { skip: innerWidth < 860 ? ['you', 'hut', 'zero', 'saddle', 'flight'] : ['you', 'hut', 'zero', 'saddle'], hide: ['trail'] },
  waves(ctx, view) {
    const [x, y] = [toX(view, YOU.x), toY(view, YOU.y)];
    const wave = WAVE_KM * view.scale;
    if (field) return field.draw(ctx, view.width, view.height, { x, y, wave, row, clock: still ? 0 : clock, kmPx: view.scale });
    // 沒有 WebGL2：用全區共用的畫法，看得到亮路，看不到干涉
    const margin = ridge.margin.map((m, i) => m - SAVE_DB + gainDb(row, (Math.floor(i / ridge.rings) / ridge.rays) * 360));
    drawWaves(ctx, view, { ...ridge, margin }, { time, thick: 12 });
  },
  draw: drawTop,
  tick,
  onView: (view) => {
    setScale($('.rf-margin'), view.scale);
    seat();
  },
});
const small = map.view.width < 600;

const hut = map.marker({ at: HUT, icon: 'hut', label: '一格山屋', size: small ? 46 : 58 });
const tent = map.marker({ at: TENT, icon: 'dot', label: '有人在這裡紮營', size: small ? 34 : 42 });
tent.el.querySelector('.rf-dot')!.outerHTML = `<svg viewBox="0 0 60 48" aria-hidden="true" class="tent">
  <ellipse cx="30" cy="44" rx="27" ry="3" fill="#1c1a2b" opacity=".28"/>
  <path d="M30 6 4 43h52z" fill="#3b76a8" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
  <path class="lamp" d="M30 6 21 43h18z" fill="#24435e" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M30 6V1M4 43l-3 2M56 43l3 2" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/></svg>`;
tent.el.classList.add('is-tent');

const you = map.marker({ at: YOU, icon: 'hiker', label: '你', size: small ? 46 : 54 });
you.el.classList.add('is-on');

const grip = map.marker({
  at: spotAt(row.aim, DIAL_KM),
  icon: 'dot',
  label: '亮路的方向',
  tag: '拖我',
  size: 40,
  drag: true,
  limit: (p) => spotAt(clampAim(toAim(bearingDeg(YOU, p))), DIAL_KM),
  onMove(spot, done) {
    if (seating) return;
    set({ aim: toAim(bearingDeg(YOU, spot)) }, done);
  },
});
grip.el.classList.add('is-grip');
grip.el.querySelector('.rf-dot')!.outerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true" class="ball"><circle cx="24" cy="24" r="21"/><path d="M12 21c6 7 18 7 24 0M10.5 28.5 12 21l7.5.4M37.5 28.5 36 21l-7.5.4"/></svg>';

/** 抓最旁邊那根，把整排拉開 */
const stretch = map.marker({
  at: YOU,
  icon: 'dot',
  label: '最東邊那根天線，拖它可以改間距',
  size: 30,
  drag: true,
  limit: (p) => ({ x: Math.max(YOU.x + 0.01, p.x), y: YOU.y }),
  onMove(spot, done) {
    if (seating || row.n < 2) return;
    const gap = (spot.x - YOU.x) / WAVE_KM / ((row.n - 1) / 2);
    set({ gap: Math.min(GAP.max, Math.max(GAP.min, gap)) }, done);
  },
});
stretch.el.classList.add('is-stretch');
stretch.el.querySelector('.rf-dot')!.outerHTML = '<svg viewBox="0 0 44 26" aria-hidden="true" class="pull"><path d="M12 4 3 13l9 9M32 4l9 9-9 9M4 13h36"/></svg>';

placed = true;

function clampAim(aim: number): number {
  return Math.max(-AIM_MAX, Math.min(AIM_MAX, aim));
}

/** 把手和人跟著天線的位置走；這時候的移動不算有人在拖 */
function seat() {
  if (!placed) return;
  seating = true;
  if (!grip.held) grip.at = spotAt(row.aim, DIAL_KM);
  const half = ((row.n - 1) / 2) * row.gap * WAVE_KM;
  stretch.at = { x: YOU.x + half, y: YOU.y };
  stretch.el.hidden = row.n < 2 || stage === 'hut';
  you.at = { x: YOU.x - half - 26 / map.view.scale, y: YOU.y + 0.012 };
  seating = false;
}

// ───────── 無線電 ─────────
const radio = mountRadio($<HTMLElement>('#radio'), {
  min: -AIM_MAX,
  max: AIM_MAX,
  value: row.aim,
  step: 1,
  turns: 0.75,
  show: (aim) => [Math.abs(delayNs({ ...row, aim })).toFixed(2), '奈秒'],
  onTune: (aim, done) => set({ aim }, done),
  onChannel: (i) => set({ n: COUNTS[i] }, true),
});
const soften = $<HTMLButtonElement>('#soft');
soften.addEventListener('click', () => (sound.click(), set({ soft: !row.soft }, true)));

// 點地圖哪裡，亮路就轉去哪裡
let swing = 0;
map.el.addEventListener('click', (e) => {
  if ((e.target as Element).closest('button')) return;
  const from = row.aim;
  const to = clampAim(toAim(bearingDeg(YOU, map.spot(e))));
  const t0 = performance.now();
  cancelAnimationFrame(swing);
  const go = (now: number) => {
    const t = still ? 1 : Math.min(1, (now - t0) / 450);
    set({ aim: from + (to - from) * ease.inOutQuad(t) }, t === 1);
    if (t < 1) swing = requestAnimationFrame(go);
  };
  swing = requestAnimationFrame(go);
});

// ───────── 狀態 ─────────
/** 開場的天線都插好了 */
const planted = () => row.n === START.n;
/** 有人動了什麼 */
function set(patch: Partial<Row>, done = false) {
  if (!mine) {
    mine = true;
    grip.tag('');
    if (!planted()) patch = { n: START.n, ...patch };
  }
  if (grip.held || stretch.held) cancelAnimationFrame(swing);
  apply(patch);
  idle = 0;
  if (done) speak();
}

function apply(patch: Partial<Row>) {
  row = { ...row, ...patch };
  verdict = judge(row);
  radio.value = row.aim;
  radio.channel(COUNTS.indexOf(row.n));
  radio.meter(0.5 + verdict.hutDb / 14);
  radio.hearing(verdict.heard);
  soften.setAttribute('aria-pressed', String(row.soft));
  seat();
  hut.el.classList.toggle('is-lit', verdict.heard);
  const awake = !verdict.hushed;
  tent.el.classList.toggle('is-lit', stage === 'tent' && awake);
  if (stage === 'tent') tent.tag(awake ? '好吵，睡不著' : '呼……');
  coach();
  map.touch();
  // 關掉動態時沒有動畫迴圈，改了什麼就重畫一張
  if (still) paintClose();
}

let idle = 0;
let said = '';
function coach() {
  const text = line();
  if (text === said) return;
  said = text;
  radio.say(text);
}
/** 停下來才念給螢幕閱讀器聽 */
const speak = () => radio.say(said, said);

function line(): string {
  if (flying >= 0) return '整句都聽到了。';
  if (row.n === 1 && !mine) return '一根天線：四面八方都有，每一邊都小聲。';
  if (stage === 'hut' && verdict.heard) return '山屋聽到了。別動，讓他聽完。';
  const way = advise(row);
  if (way === 'more') {
    if (row.n === 1) return '一根天線四面八方都喊，每一邊都小聲。多插幾根。';
    return `根數不夠，對準了也差 ${short(judge({ ...row, aim: HUT_AIM }))} dB。多插幾根。`;
  }
  if (way !== 'heard') return `山屋${stage === 'hut' ? '還' : '又聽不到了，'}差 ${short(verdict)} dB。亮路再往${way === 'right' ? '右' : '左'}一點。`;
  if (verdict.hushed) return `亮的給山屋，暗的給帳篷。${found.size ? `第 ${found.size}／4 種。` : ''}`;
  if (ghost(row) !== null && idle < 7) return '拉太開了，多出另一條一樣亮的路。';
  if (idle > 9) return HINTS[Math.floor(idle / 9 - 1) % HINTS.length];
  return found.size ? '還有別的做法。' : '山屋要聽到，帳篷不要。暗縫在亮路旁邊。';
}
/** 山屋還差幾 dB */
const short = (v: Verdict) => Math.max(1, Math.round(-v.hutDb));
const HINTS = ['亮路歪一點點，暗縫就跟著移。', '拉最右邊那根天線看看。', '天線多幾根、少幾根，暗縫會搬家。', '十二根，再讓兩邊小聲一點。'];

// ───────── 每一步 ─────────
let beat = 0;
function tick(dt: number) {
  if (!still) {
    time += dt;
    clock += dt / 1.15;
  }
  idle += dt;
  // 一碰頁面開場就停了，沒插完的一次插好，不然會停在兩根，怎麼轉都不夠大聲
  if (!mine && !still && !map.untouched && !planted()) apply({ n: START.n });
  if (stage === 'tent' && idle > 9) coach();

  if (flying >= 0) {
    flying += dt;
    if (flying > 1) arrive();
  } else {
    const heard = message.update(dt, verdict.hutDb);
    if (heard.word !== undefined && stage === 'hut') hut.tag(message.text);
    if (heard.word && mine) sound.tone({ freq: 660, release: 0.05, gain: 0.04, type: 'triangle', id: 'word' });
    if (heard.done && mine && stage === 'hut') flying = 0;
  }
  if (stage === 'tent') {
    calm = verdict.heard && verdict.hushed ? calm + dt : 0;
    if (calm > 0.7) solve();
  }

  // 每一拍，天線從最早喊的那根開始撥。剛動過才出聲，不要一直吵
  beat += dt;
  if (beat < BEAT) return;
  beat -= BEAT;
  if (mine && idle < 6) strum();
}

const NOTES = ['D4', 'A4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6'];
function strum() {
  const loud = weights(row);
  for (let i = 0; i < row.n; i++) {
    sound.pluck(NOTES[i], { delay: shoutAt(row, i) * 0.3, gain: (0.24 * loud[i]) / Math.sqrt(row.n), pan: row.n > 1 ? (i / (row.n - 1)) * 1.4 - 0.7 : 0, id: `row${i}` });
  }
}

function arrive() {
  flying = -1;
  stage = 'tent';
  trek.keep('aim', toBearing(row.aim));
  air.arrived();
  hut.tag('');
  hut.el.classList.add('is-glad');
  setTimeout(() => hut.el.classList.remove('is-glad'), 1700);
  finish('antenna', `每根只晚 ${Math.abs(delayNs(row)).toFixed(2)} 奈秒。`);
  // 矮手機上布條佔掉半張地圖，鏡頭退到人、山屋、帳篷擠成一團。讀完就自己收，鏡頭回來了帳篷才抗議
  const tight = docked() && map.view.height < 380;
  if (tight) setTimeout(tuck, 3600);
  // 先讓人高興一下，帳篷再抗議
  setTimeout(() => {
    opened = true;
    if (!verdict.hushed) sound.tone({ freq: 196, to: 150, release: 0.35, gain: 0.14, type: 'sawtooth', filter: { freq: 900 } });
    idle = 0;
    apply({});
    speak();
  }, tight ? 4800 : 1900);
}
let opened = false;

const score = $<HTMLElement>('#score');
function solve() {
  const trick = trickOf(row);
  if (!opened || !mine || found.has(trick)) return;
  found.add(trick);
  sound.chord(['D4', 'A4', 'D5', 'F#5'], { strum: 0.07, gain: 0.2, type: 'triangle' });
  score.hidden = false;
  score.querySelectorAll('li').forEach((li) => li.classList.toggle('is-done', found.has(li.dataset.trick as Trick)));
  if (found.size === Object.keys(TRICKS).length) air.arrived();
  idle = 0;
  coach();
  speak();
}

// ───────── 畫在電波上面的東西 ─────────
function drawTop(ctx: CanvasRenderingContext2D, view: View) {
  const [x, y] = [toX(view, YOU.x), toY(view, YOU.y)];
  const R = DIAL_KM * view.scale;
  drawDial(ctx, x, y, R, view);

  // 天線：喊的那一瞬間頭會亮
  const wave = WAVE_KM * view.scale;
  const loud = weights(row);
  const u = sinOf(row.aim);
  const k = view.width < 600 ? 0.8 : 1;
  seats(row).forEach((s, i) => {
    const px = x + s * wave;
    const tall = (13 + 13 * loud[i]) * k;
    const phase = Math.cos(2 * Math.PI * ((still ? 0 : clock) - s * u));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, y);
    ctx.lineTo(px, y - tall);
    ctx.strokeStyle = '#fffaf0';
    ctx.lineWidth = 6.5 * k;
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3 * k;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, y - tall, (4.4 + Math.max(0, phase) * 1.6) * k, 0, Math.PI * 2);
    ctx.fillStyle = phase > 0.35 ? SIGNAL : '#fffaf0';
    ctx.fill();
    ctx.lineWidth = 2 * k;
    ctx.stroke();
  });

  if (flying >= 0) {
    const t = ease.inOutQuad(Math.min(1, flying / 0.85));
    envelope(ctx, x + (toX(view, HUT.x) - x) * t, y + (toY(view, HUT.y) - 22 - y) * t);
  }
}

const NAMES: Record<number, string> = { 90: '東', 120: '120', 150: '150', 180: '南', 210: '210', 240: '240', 270: '西' };
/** 壓在稜線上的量角器 */
function drawDial(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, view: View) {
  const band = view.width < 600 ? 20 : 26;
  // canvas 的 0 度朝東、順時針；方位角減 90 就是
  const a = (bearing: number) => (bearing - 90) * RAD;
  ctx.beginPath();
  ctx.arc(x, y, R + band / 2, a(84), a(276));
  ctx.arc(x, y, R - band / 2, a(276), a(84), true);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 250, 240, 0.8)';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  for (let b = 90; b <= 270; b += 5) {
    if (NAMES[b]) continue;
    const [c, s] = [Math.cos(a(b)), Math.sin(a(b))];
    const long = b % 10 ? 4 : 8;
    ctx.moveTo(x + c * (R + band / 2), y + s * (R + band / 2));
    ctx.lineTo(x + c * (R + band / 2 - long), y + s * (R + band / 2 - long));
  }
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.font = `${band * 0.6}px ${MAP_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  for (const [b, name] of Object.entries(NAMES)) {
    const angle = a(+b);
    ctx.save();
    ctx.translate(x + Math.cos(angle) * R, y + Math.sin(angle) * R);
    ctx.rotate(angle - Math.PI / 2);
    ctx.fillText(name, 0, 1);
    ctx.restore();
  }
  const other = ghost(row);
  if (other !== null) {
    const angle = a(toBearing(other));
    ctx.font = `16px ${MAP_FONT}`;
    halo(ctx, '柵瓣', x + Math.cos(angle) * (R + band + 14), y + Math.sin(angle) * (R + band + 14), INK, '#fffaf0', 5);
  }
}

function envelope(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.rect(-13, -9, 26, 18);
  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = SIGNAL;
  ctx.lineWidth = 2.6;
  ctx.fill();
  ctx.moveTo(-13, -9);
  ctx.lineTo(0, 3);
  ctx.lineTo(13, -9);
  ctx.stroke();
  ctx.restore();
}

// ───────── 放大看那一排 ─────────
const close = fitCanvas($<HTMLCanvasElement>('#closeup'), { onResize: () => paintClose() });
function paintClose() {
  close.clear();
  const total = Math.abs(delayNs(row)) * (row.n - 1);
  drawCloseup(close.ctx, close.width, close.height, row, still ? null : time, total.toFixed(1));
}
let closeSeen = true;
new IntersectionObserver(([e]) => (closeSeen = e.isIntersecting)).observe(close.canvas);
(function frame() {
  if (closeSeen && !document.hidden) paintClose();
  if (!still) requestAnimationFrame(frame);
})();

// ───────── 沒人碰的時候：從一根開始，一對一對插上去，再慢慢掃 ─────────
map.attract((t) => {
  if (mine) return;
  const n = t < 1.5 ? 1 : [2, 4, 6, 8][Math.min(3, Math.floor((t - 1.5) / 0.45))];
  const aim = t < 4.4 ? 0 : 25 + 46 * Math.sin((t - 4.4) * 0.5 - 0.575);
  apply({ n, aim });
});
apply({});

debug({ map, radio, message, set, get row() { return row; }, get verdict() { return judge(row); }, found, solve: () => set({ aim: 27.3 }, true) });
