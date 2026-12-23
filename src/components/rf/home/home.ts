/** 專區首頁：拖著人找一個送得到的地方，轉無線電聽六個人各講一句 */
import { mountPhone } from '../phone';
import { mountProfile } from '../profile';
import { mountRadio } from '../radio';
import { setScale } from '../margin';
import { openLens, type Lens } from './lenses';
import { shortestWalk, TOO_CLOSE_KM } from './shortest';
import { debug } from '@/lib/kit/debug';
import { reducedMotion } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { sound } from '@/lib/kit/sound';
import { createAir } from '@/lib/rf/map/air';
import { INK, traceTrail, trailSpots } from '@/lib/rf/map/basemap';
import { coverage, type Coverage } from '@/lib/rf/map/coverage';
import { elevation, formatHours } from '@/lib/rf/map/elevation';
import { createMap } from '@/lib/rf/map/map';
import { mountainNear, PLACES } from '@/lib/rf/map/places';
import { distanceKm, link, type Link } from '@/lib/rf/map/sight';
import { LESSONS, type LessonSlug } from '@/lib/rf/map/story';
import type { Spot } from '@/lib/rf/map/terrain';
import { trek } from '@/lib/rf/map/trek';
import { bodyBox, touches, toX, toY } from '@/lib/rf/map/view';
import { walkField, type WalkField } from '@/lib/rf/map/walk';
import { drawWaves, SIGNAL } from '@/lib/rf/map/waves';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const RIDGE: Spot = PLACES.you;
const GATE: Spot = PLACES.trailhead;
const still = reducedMotion();
/** 前緣一秒走幾公里：電波真正的速度是它的十萬倍 */
const FRONT = 3.4;

const phone = mountPhone($('#phone'));
const verdict = $('#verdict');
const record = $('#record');
const spoken = $('#spoken');
const air = createAir();

let you: Spot = RIDGE;
let field: Coverage = coverage(RIDGE);
const ridge = field;
let path: Link = link(RIDGE, GATE);
let walk: WalkField | null = null;
let route: Spot[] = [];
let hours = 0;
let sentAt = 0;
let lens: Lens | null = null;
let arrived = false;

// ───────── 地圖 ─────────
const map = createMap($('#map'), {
  basemap: { skip: ['you'] },
  waves(ctx, view, time) {
    if (lens) return lens.waves?.(ctx, view, time);
    drawWaves(ctx, view, field, { time, reach: still ? undefined : (time - sentAt) * FRONT });
  },
  draw(ctx, view, time) {
    ctx.lineCap = ctx.lineJoin = 'round';
    for (let leg = 0; leg < trek.legs; leg++) {
      traceTrail(ctx, view, leg);
      ctx.strokeStyle = SIGNAL;
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    if (lens) return lens.draw?.(ctx, view, time);

    if (route.length > 2) {
      ctx.beginPath();
      for (const p of route) ctx.lineTo(toX(view, p.x), toY(view, p.y));
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.9)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([1, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 訊息沿著直線飛出去，撞到山就停在那裡
    const [x0, y0, x1, y1] = [toX(view, you.x), toY(view, you.y) - 26, toX(view, GATE.x), toY(view, GATE.y) - 20];
    const wall = path.sight.blocks.find((b) => b.over >= 20) ?? path.sight.blocks[0];
    const stop = path.ok || !wall ? 1 : wall.d / path.sight.distanceKm;
    const on = (t: number): [number, number] => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(...on(stop));
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.85)';
    ctx.lineWidth = 5.5;
    ctx.stroke();
    ctx.strokeStyle = SIGNAL;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    const beat = still ? 1 : ((time - sentAt) % 2.6) / 1.1;
    const fly = Math.min(1, beat);
    const [mx, my] = on(stop * fly);
    if (fly < 1) {
      envelope(ctx, mx, my, 1);
    } else if (stop < 1) {
      const [wx, wy] = on(stop);
      const pop = still ? 1 : Math.min(1, (beat - 1) * 6);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      const s = 9 * pop;
      ctx.beginPath();
      ctx.moveTo(wx - s, wy - s);
      ctx.lineTo(wx + s, wy + s);
      ctx.moveTo(wx + s, wy - s);
      ctx.lineTo(wx - s, wy + s);
      ctx.strokeStyle = '#fffaf0';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.6;
      ctx.stroke();
      if (!still && beat < 2) envelope(ctx, wx + (beat - 1) * 16, wy + (beat - 1) ** 2 * 54, 2 - beat, (beat - 1) * 2.4);
    }
  },
  onView: (view) => setScale($('.rf-margin'), view.scale),
});

function envelope(ctx: CanvasRenderingContext2D, x: number, y: number, alpha: number, turn = 0) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.beginPath();
  ctx.rect(-11, -7.5, 22, 15);
  ctx.fillStyle = '#fffaf0';
  ctx.strokeStyle = SIGNAL;
  ctx.lineWidth = 2.4;
  ctx.fill();
  ctx.moveTo(-11, -7.5);
  ctx.lineTo(0, 2);
  ctx.lineTo(11, -7.5);
  ctx.stroke();
  ctx.restore();
}

const hiker = map.marker({
  at: RIDGE,
  icon: 'hiker',
  label: '你',
  tag: '拖我',
  size: map.view.width < 600 ? 56 : 66,
  drag: true,
  onMove(spot, done) {
    you = spot;
    if (lens) closeLens();
    if (hiker.held) sound.click({ freq: 380 + field.at(GATE) * 6, gain: 0.03, id: 'drag', gap: 70 });
    look(done);
  },
});
hiker.el.classList.add('is-on');
const keeper = map.marker({ at: GATE, icon: 'keeper', label: '山下的留守人', size: map.view.width < 600 ? 50 : 58 });

// ───────── 判決 ─────────
const slice = mountProfile($<HTMLCanvasElement>('#profile'), { from: '你', to: '登山口' });
/** 光跑這段要幾秒，寫成看得懂的小數 */
const lightSeconds = (km: number) => (km / 299_792.458).toFixed(6).replace(/0+$/, '');

function sentence(): string {
  const km = path.sight.distanceKm;
  if (km < TOO_CLOSE_KM) return '你都走到了，直接用講的比較快。';
  const walls = path.sight.blocks.filter((b) => b.over >= 20).sort((a, b) => b.over - a.over);
  if (path.ok && walls.length) return `隔著山，從稜線邊緣彎過去的，只剩 ${Math.max(1, Math.round(path.marginDb))} dB。`;
  if (path.ok) return hours > 0.08 ? `走了 ${formatHours(hours)}。剩下的路，電波走 ${lightSeconds(km)} 秒。` : '看得到，送得到。';
  const names = walls.map((b) => mountainNear(b)?.name);
  if (!walls.length) return '貼著地面走，被地面吃光了。站高一點。';
  const next = trek.recall('shortest', 0) ? '' : '換個地方站站看。';
  if (names[0] && names[1] && names[0] !== names[1]) return `${names[0]}擋一次，${names[1]}又擋一次。${next}`;
  return `${names[0] ?? '一道沒名字的稜線'}擋著，比視線高 ${Math.round(walls[0].over)} 公尺。${next}`;
}

/** 數字和單位綁在一起，不要「2 小」換行「時 5 分」 */
function write(el: HTMLElement, text: string) {
  el.replaceChildren(
    ...text.split(/(\d+ 小時(?: \d+ 分)?|[\d.]+ (?:分|秒|dB|公尺))/).map((part, i) => {
      if (i % 2 === 0) return part;
      const whole = document.createElement('span');
      whole.style.whiteSpace = 'nowrap';
      whole.textContent = part;
      return whole;
    }),
  );
}

let settle = 0;
let aloud = 0;
/** 人換了位置：拖著的時候算粗一點，放手再算細 */
function look(done: boolean) {
  field = coverage(you, done && !map.untouched ? {} : { rays: 240, step: 0.1 });
  path = link(you, GATE);
  hours = walk && distanceKm(you, RIDGE) > 0.12 ? walk.hoursTo(you) : 0;
  route = hours ? walk!.pathTo(you) : [];
  hiker.tag(map.untouched ? '拖我' : hours ? `走 ${formatHours(hours)}` : '稜線');
  report();
  stepAside();
  clearTimeout(settle);
  if (done && !map.untouched) settle = window.setTimeout(keepRecord, 250);
}

function report() {
  slice.show(path.sight);
  write(verdict, sentence());
  // 拖著的時候一秒變好幾次，念出來會變成鬼打牆，停下來才念
  clearTimeout(aloud);
  if (!map.untouched) aloud = window.setTimeout(() => (spoken.textContent = `${path.ok ? '已送達' : '未送達'}。${verdict.textContent}`), 700);
  phone.signal(path.marginDb);
  phone.message(path.ok ? 'sent' : 'failed');
  phone.reply(path.ok ? (path.sight.distanceKm < 0.3 ? '抬頭。' : '收到。晚餐幫你留著。') : null);
  if (path.ok !== arrived) {
    arrived = path.ok;
    keeper.el.classList.toggle('is-glad', arrived);
    if (!map.untouched) arrived ? air.arrived() : air.lost();
  }
}

let least = { at: GATE, hours: 0 };
function survey() {
  walk = walkField(RIDGE, { every: 4, trail: trailSpots });
  least = shortestWalk(walk, GATE);
  if (!map.untouched && !lens) look(true);
}

function keepRecord() {
  if (!path.ok || !hours || path.sight.distanceKm < TOO_CLOSE_KM) return;
  const old = trek.recall('shortest', 0);
  if (!old || hours < old) trek.keep('shortest', hours);
  showRecord();
}
function showRecord() {
  const mine = trek.recall('shortest', 0);
  if (!mine) return;
  record.hidden = false;
  write(record, least.hours && mine < least.hours + 0.1 ? `走 ${formatHours(mine)}，沒有更近的了。不想走？往下看。` : `你的紀錄：走 ${formatHours(mine)}。還有更近的。`);
  stepAside();
}
/** 直排時紀錄貼在地圖左下角，人走到那裡就換到上緣，不要蓋住他 */
function stepAside() {
  const { view } = map;
  const corner = { left: 0, right: record.offsetWidth + 12, top: view.height - record.offsetHeight - 12, bottom: view.height };
  record.classList.toggle('is-up', touches(corner, bodyBox(toX(view, you.x), toY(view, you.y))));
}

// ───────── 還沒有人碰的時候，自己沿著稜線踱步 ─────────
const BEAT: Spot[] = [RIDGE, PLACES.saddle, { x: 7.1, y: 2.2 }, { x: 6.9, y: 3.8 }, { x: 6.2, y: 3.3 }, { x: 5.6, y: 2.4 }];
const legs = BEAT.map((p, i) => distanceKm(p, BEAT[(i + 1) % BEAT.length]));
const lap = legs.reduce((a, b) => a + b);
let drawn = 0;
map.attract((t) => {
  // 先讓第一則訊息演完。之後一秒重算十二次就夠順，不必每一幀
  if (lens || t < 5 || t - drawn < 1 / 12) return;
  drawn = t;
  let d = ((t - 5) * 0.34) % lap;
  let i = 0;
  while (d > legs[i]) d -= legs[i++];
  const [a, b] = [BEAT[i], BEAT[(i + 1) % BEAT.length]];
  hiker.moveTo({ x: a.x + ((b.x - a.x) * d) / legs[i], y: a.y + ((b.y - a.y) * d) / legs[i] });
});

// ───────── 無線電 ─────────
const HISS = ['沙', '沙', '沙', '嘶', '…', '·', '　', '　', '、', '／'];
const rng = createRng(923);
const go = $<HTMLAnchorElement>('#go');
const WAITING = go.textContent!;
let tuned = -1;
let near = 0;
let nearest = 0;
let quiet = 0;
let talk: ReturnType<typeof air.speak> | null = null;

const radio = mountRadio($('#radio'), {
  min: 920,
  max: 925.2,
  value: 920.1,
  step: 0.05,
  turns: 2,
  show: (v) => [v.toFixed(2), 'MHz'],
  onTune: (v) => tune(v),
  onChannel: (i) => {
    if (tuned === i) hangUp();
    radio.turnTo(LESSONS[i].mhz, 520);
  },
});

function tune(v: number) {
  nearest = LESSONS.reduce((m, l, i) => (Math.abs(l.mhz - v) < Math.abs(LESSONS[m].mhz - v) ? i : m), 0);
  near = Math.max(0, 1 - Math.abs(LESSONS[nearest].mhz - v) / 0.34);
  const on = near > 0.8 ? nearest : -1;
  if (on !== tuned) on < 0 ? hangUp() : pickUp(on);
  air.hiss(on < 0 ? 1 : 0.22, near);
  clearTimeout(quiet);
  // 沒在轉就把雜訊關掉，和真的無線電一樣
  quiet = window.setTimeout(() => air.hiss(0), 2600);
  chatter();
}

function pickUp(i: number) {
  hangUp();
  tuned = i;
  const lesson = LESSONS[i];
  radio.channel(i);
  radio.hearing(true);
  radio.say(lesson.says, `第 ${i + 1} 頻道有人說：${lesson.says}`);
  go.href = lesson.work.href;
  go.textContent = lesson.work.title;
  if (distanceKm(you, RIDGE) > 0.05) hiker.moveTo(RIDGE);
  you = RIDGE;
  route = [];
  path = link(RIDGE, GATE);
  report();
  slice.show(path.sight, { fresnel: lesson.slug === 'fresnel' });
  hiker.tag('你');
  verdict.textContent = `${lesson.reason}。`;
  sentAt = 0;
  show(lesson.slug, '四個人接力，轉送三次。');
  talk = air.speak(lesson.sound, { pitch: lesson.pitch, onEnd: () => air.over() });
}

function show(slug: LessonSlug, done: string) {
  lens = openLens(slug, {
    map,
    ridge,
    still,
    onArrive() {
      phone.message('sent');
      phone.reply('收到。晚餐幫你留著。');
      write(verdict, done);
      if (!map.untouched) air.arrived();
      keeper.el.classList.add('is-glad');
      setTimeout(() => lens && keeper.el.classList.remove('is-glad'), 1700);
    },
  });
  map.touch();
}

function hangUp() {
  if (tuned < 0) return;
  tuned = -1;
  talk?.stop();
  offAir();
  closeLens();
  look(true);
}
function offAir() {
  radio.channel(null);
  radio.hearing(false);
  go.removeAttribute('href');
  go.textContent = WAITING;
}
function closeLens() {
  if (!lens) return;
  lens.leave?.();
  lens = null;
  keeper.el.classList.remove('is-glad');
  field = ridge;
  if (tuned >= 0) {
    // 拖了人：回到自己的地圖，無線電也離開那個頻道
    tuned = -1;
    talk?.stop();
    offAir();
    near = 0.4;
    chatter();
  }
}

/** 螢幕上的雜訊字；離頻道越近，那句話的字一個一個浮出來 */
function chatter() {
  if (tuned >= 0) return;
  const said = near > 0 ? [...LESSONS[nearest].says] : [];
  let text = '';
  for (let i = 0; i < 26; i++) text += said[i] && rng.chance(near ** 1.5 * 1.1) ? said[i] : rng.pick(HISS);
  radio.say(text);
  radio.meter(near * 0.75 + rng.range(0, 0.3));
}
if (!still) setInterval(() => document.hidden || (tuned < 0 ? chatter() : radio.meter(0.8 + rng.range(0, 0.2))), 110);

// ───────── 開場 ─────────
chatter();
slice.show(path.sight);
phone.message('sending');
phone.signal(null);
setTimeout(
  () => {
    // 六站都走完的人，回來看到的是訊息自己接力下山
    if (map.untouched && trek.streak === LESSONS.length) {
      hiker.tag('你');
      show('mesh', `六站都走完了，送達。比用走的早到 ${formatHours(elevation().stations.reduce((sum, s) => sum + s.hours, 0))}。`);
    } else if (map.untouched) report();
    showRecord();
  },
  still ? 0 : (distanceKm(RIDGE, GATE) / FRONT) * 1000,
);
(window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300)))(survey);

debug({ map, hiker, radio, tune: (i: number) => radio.turnTo(LESSONS[i].mhz, 0), least: () => least, state: () => ({ you, ok: path.ok, margin: path.marginDb, hours, tuned }) });
