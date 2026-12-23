/** 第 1 站：先在沒有山的紙上把帳算平，再把山放回去 */
import { finish } from '../finish';
import { setScale } from '../margin';
import { drawEnvelope, drawGridPaper, drawName, drawPointer, drawTape, drawTolls, TOLLS_KM, type Ring } from './paper';
import { fill, WORDS } from './words';
import { debug } from '@/lib/kit/debug';
import { reducedMotion } from '@/lib/kit/juice';
import { mountMuteButton, sound } from '@/lib/kit/sound';
import { boostDb, book, distanceText, FIRST_KM, flatField, LIMIT_G, radioOf, tooHeavy, weightOf, written, type GearId } from '@/lib/rf/lessons/link-budget';
import { createAir } from '@/lib/rf/map/air';
import { coverage, type Coverage } from '@/lib/rf/map/coverage';
import { createMap, type Marker } from '@/lib/rf/map/map';
import { PLACES } from '@/lib/rf/map/places';
import { distanceKm, link, type Link } from '@/lib/rf/map/sight';
import type { Spot } from '@/lib/rf/map/terrain';
import { trek } from '@/lib/rf/map/trek';
import { toX, toY, type View } from '@/lib/rf/map/view';
import { drawWaves, SIGNAL } from '@/lib/rf/map/waves';

const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;
const still = reducedMotion();
const air = createAir();
const RIDGE: Spot = PLACES.you;
const GATE: Spot = PLACES.trailhead;
const HOME = distanceKm(RIDGE, GATE);
/** 往登山口的單位向量 */
const DOWN = { x: (GATE.x - RIDGE.x) / HOME, y: (GATE.y - RIDGE.y) / HOME };
const along = (km: number): Spot => ({ x: RIDGE.x + DOWN.x * km, y: RIDGE.y + DOWN.y * km });
/** 山長出來的速度，公里／秒 */
const RISE = 3;

let gear: GearId[] = [];
let spot = along(FIRST_KM);
let page = book(FIRST_KM, gear);
let flat: Coverage = flatField(RIDGE, gear);
/** 有山的範圍；山還沒放回來就不算 */
let real: Coverage | null = null;
let there: Link | null = null;
/** 山長到離稜線幾公里：0 是沒有山，無限大是整張都在 */
let front = 0;
let rising = 0;
/** 畫面上錢花光的那一圈，換裝備時會長過去 */
let reach = page.reachKm;
let pulledBack = false;
let checked = false;
let hit = false;
let clock = 0;
let keeper: Marker | undefined;
/** 留守人坐在登山口旁邊幾 px 的地方，走到的人才不會和他疊在一起 */
const seat = (view: View, px = 42): Spot => ({ x: GATE.x + px / view.scale, y: GATE.y });
const rings: Ring[] = TOLLS_KM.map((km) => ({ km, paid: null, angle: Math.atan2(DOWN.y, DOWN.x) }));

// ───────── 地圖 ─────────
const el = $('#map');
const map = createMap(el, {
  see: [RIDGE, along(1.72)],
  basemap: { skip: ['you', 'trailhead'] },
  waves(ctx, view, time) {
    clock = time;
    const [ox, oy] = [toX(view, RIDGE.x), toY(view, RIDGE.y)];
    const edge = Math.min(front, 40) * view.scale;
    if (real && front > 0) drawWaves(ctx, view, real, { time, thick: 7.4, reach: front === Infinity ? undefined : front });
    if (front === Infinity) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, view.width, view.height);
    ctx.arc(ox, oy, edge, 0, Math.PI * 2, true);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(ox, oy, Math.min(reach, 40) * view.scale, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(232, 89, 12, ${gear.includes('lora') ? 0.2 : 0.13})`;
    ctx.fill();
    drawWaves(ctx, view, flat, { time, gap: 14, thick: gear.includes('lora') ? 8.6 : 13, within: reach });
    ctx.restore();
  },
  draw(ctx, view) {
    if (front !== Infinity) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, view.width, view.height);
      ctx.arc(toX(view, RIDGE.x), toY(view, RIDGE.y), Math.min(front, 40) * view.scale, 0, Math.PI * 2, true);
      ctx.clip();
      drawGridPaper(ctx, view);
      ctx.restore();
    }
    drawTape(ctx, view, RIDGE, GATE, pulledBack || front > 0 ? 1 : 0.8);
    drawTolls(ctx, view, {
      from: RIDGE,
      rings: rings.map((r) => ({ ...r, paid: r.paid === null ? null : clock - r.paid })),
      reach,
      toward: Math.atan2(DOWN.y, DOWN.x),
      alpha: Math.max(0, 1 - front / 1.6),
      still,
    });
    if (!pulledBack && front === 0) drawPointer(ctx, view, RIDGE, GATE, `登山口 ${distanceText(HOME)}`);
    drawName(ctx, view, seat(view, 20), '滿格登山口');
    if (front > 0) letter(ctx, view);
  },
  tick,
  onView(view) {
    setScale($('.rf-margin'), view.scale);
    el.style.setProperty('--ox', `${toX(view, RIDGE.x)}px`);
    el.style.setProperty('--oy', `${toY(view, RIDGE.y)}px`);
    showFront(view);
    if (keeper) keeper.at = seat(view);
  },
});

/** 底圖被一個圓形遮罩蓋著，山長到哪、圖就露到哪 */
function showFront(view: View = map.view) {
  el.classList.toggle('no-hills', front === 0);
  el.classList.toggle('is-rising', front > 0 && front !== Infinity);
  el.style.setProperty('--front', `${Math.min(front, 40) * view.scale}px`);
}

/** 訊息跟著電波往下走，撞到山就掉下去 */
let dropped = 0;
function letter(ctx: CanvasRenderingContext2D, view: View) {
  const wall = there?.sight.blocks.find((b) => b.over >= 20);
  if (!wall || !there) return;
  const stop = there.ok ? there.sight.distanceKm : wall.d;
  const at = Math.min(front, stop);
  const p = along(at);
  ctx.beginPath();
  ctx.moveTo(toX(view, RIDGE.x), toY(view, RIDGE.y));
  ctx.lineTo(toX(view, p.x), toY(view, p.y));
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.9)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = SIGNAL;
  ctx.lineWidth = 3;
  ctx.stroke();
  const [x, y] = [toX(view, p.x), toY(view, p.y)];
  if (front < stop) return drawEnvelope(ctx, x, y);
  const t = still ? 9 : clock - dropped;
  if (t < 1) drawEnvelope(ctx, x + t * 18, y + t * t * 70, 1.4 - t * 1.4, t * 2.6);
  const s = 9 * (still ? 1 : Math.min(1, t * 6));
  ctx.beginPath();
  ctx.moveTo(x - s, y - s);
  ctx.lineTo(x + s, y + s);
  ctx.moveTo(x + s, y - s);
  ctx.lineTo(x - s, y + s);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fffaf0';
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = '#b3261e';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineCap = 'butt';
}

const small = () => map.view.width < 600;
const base = map.marker({ at: RIDGE, icon: 'node', label: '留在稜線的無線電', tag: '稜線', size: small() ? 44 : 52 });
base.el.classList.add('is-on', 'is-lit');
keeper = map.marker({ at: seat(map.view), icon: 'keeper', label: '山下的留守人', size: small() ? 46 : 54 });
const walker = map.marker({
  at: spot,
  icon: 'hiker',
  label: '帶著另一台無線電往外走的你',
  tag: '拖我',
  size: small() ? 56 : 64,
  drag: true,
  limit(p) {
    if (tooHeavy(gear)) return spot;
    const d = distanceKm(RIDGE, p);
    if (distanceKm(p, GATE) < 0.2) return GATE;
    if (d >= FIRST_KM) return p;
    return d < 1e-6 ? along(FIRST_KM) : { x: RIDGE.x + ((p.x - RIDGE.x) * FIRST_KM) / d, y: RIDGE.y + ((p.y - RIDGE.y) * FIRST_KM) / d };
  },
  onMove(p, done) {
    if (tooHeavy(gear)) {
      if (walker.held) note(WORDS.heavy);
      return;
    }
    spot = p;
    look(done);
  },
});

// ───────── 帳本 ─────────
const ledger = $('#ledger');
const row = (name: string) => $(`[data-row='${name}']`, ledger);
const cell = (name: string) => $('dd', row(name));
const strokes = [...ledger.querySelectorAll<SVGPathElement>('.tally path')];
const stamp = $('#stamp');
const pencil = $('.pencil', ledger) as unknown as SVGElement;
const key = $<HTMLButtonElement>('#mountain');
let resting = 0;

function pen(name: string) {
  for (const r of ledger.querySelectorAll('[data-row]')) r.classList.toggle('is-now', r === row(name));
  const box = row(name);
  // 筆尖停在剛寫完的數字右下角，不蓋住字
  const right = box.querySelector('.in') ? box.clientWidth - 64 : box.clientWidth - 8;
  pencil.style.translate = `${box.offsetLeft + right}px ${box.offsetTop - 17}px`;
  pencil.classList.add('is-writing');
  clearTimeout(resting);
  resting = window.setTimeout(() => {
    pencil.classList.remove('is-writing');
    row(name).classList.remove('is-now');
  }, 420);
}
/** 紙和鉛筆 */
const scratch = (n = 1) => {
  for (let i = 0; i < n; i++) sound.noise({ delay: i * 0.075, release: 0.055, gain: 0.09, filter: { type: 'bandpass', freq: 3600 + i * 500, q: 1.2 }, id: `pen${i}`, gap: 60 });
};
const say = $('[role=status]', ledger);
let speaking = 0;
function note(text: string) {
  const p = $('.note', ledger);
  if (p.textContent === text) return;
  p.textContent = text;
  clearTimeout(speaking);
  if (!map.untouched) speaking = window.setTimeout(() => (say.textContent = text), 600);
}
function mark(text: string | null, good = false) {
  if (!text) return void (stamp.hidden = true);
  if (!stamp.hidden && stamp.textContent === text) return;
  stamp.hidden = true;
  stamp.textContent = text;
  stamp.classList.toggle('is-fine', good);
  void stamp.offsetWidth;
  stamp.hidden = false;
  if (!map.untouched) sound.thud({ freq: good ? 150 : 105, gain: 0.4, release: 0.16 });
}

function write() {
  const w = written(page);
  $('dt', row('voice')).textContent = fill(WORDS.voice, Math.round(page.milliwatts / 10) * 10);
  $('dt', row('ear')).textContent = fill(WORDS.ear, `−${-page.earDbm}`);
  const set = (name: string, text: string) => {
    const dd = cell(name);
    if (dd.textContent === text) return false;
    dd.textContent = text;
    return true;
  };
  const income = [set('voice', String(page.voiceDbm)), set('ear', String(-page.earDbm)), set('antennas', String(page.antennaDb))];
  set('purse', String(w.purse));
  set('first', String(w.first));
  const walked = set('tolls', String(w.tolls));
  set('mountain', w.mountain === null ? '' : String(w.mountain));
  set('left', w.left);
  cell('left').classList.toggle('is-short', page.left < 0);
  strokes.forEach((s, i) => (s.style.strokeDashoffset = String(1.2 - 1.2 * Math.min(1, Math.max(0, page.doublings - i)))));
  if (income.includes(true)) pen(['voice', 'ear', 'antennas'][income.lastIndexOf(true)]);
  else if (walked) pen('tolls');
}

// ───────── 走路 ─────────
const WALK = [WORDS.start, WORDS.walk1, WORDS.walk2, WORDS.walk3, WORDS.walk4];
function look(done: boolean) {
  const d = Math.max(FIRST_KM, distanceKm(RIDGE, spot));
  there = link(RIDGE, spot, { preset: radioOf(gear).id, extraDb: -boostDb(gear) });
  page = book(d, gear, front === Infinity ? there.terrainDb : null);
  let crossed = 0;
  rings.forEach((r, k) => {
    const paid = k > 0 && d >= r.km * 0.999;
    if (paid && r.paid === null) {
      r.paid = clock;
      r.angle = Math.atan2(spot.y - RIDGE.y, spot.x - RIDGE.x);
      crossed = k;
    } else if (!paid) r.paid = null;
  });
  if (crossed && !map.untouched && front === 0) {
    sound.tone({ freq: 1480, release: 0.09, gain: 0.1, type: 'triangle', id: 'toll', gap: 60 });
    sound.tone({ freq: 2217, delay: 0.06, release: 0.26, gain: 0.1, type: 'triangle', id: 'toll2', gap: 60 });
    scratch();
  }
  write();
  const deaf = page.left < 0;
  walker.el.classList.toggle('is-on', false);
  walker.el.classList.toggle('is-deaf', deaf);
  const near = distanceKm(spot, GATE) < 0.9;
  walker.el.classList.toggle('tag-left', near);
  walker.tag(map.untouched && !deaf ? '拖我' : deaf ? `${distanceText(d)}，聽不到` : distanceText(d));

  if (front === 0) {
    const home = distanceKm(spot, GATE) < 0.25;
    if (deaf) {
      mark(WORDS.over);
      note(fill(WORDS.broke, distanceText(distanceKm(spot, GATE))));
      if (!map.untouched) alarm();
    } else {
      sounded = false;
      if (home) {
        mark(WORDS.fine, true);
        note(fill(WORDS.ready, written(page).left));
        if (!checked) {
          checked = true;
          sound.chord(['A4', 'D5', 'F#5'], { strum: 0.07, gain: 0.2, type: 'triangle' });
          keeper!.el.classList.add('is-glad');
          setTimeout(() => keeper!.el.classList.remove('is-glad'), 1700);
        }
      } else {
        mark(null);
        note(pulledBack && page.reachKm > HOME ? WORDS.far : fill(WALK[Math.min(4, Math.floor(page.doublings + 0.001))], written(page).first));
      }
    }
    key.hidden = !checked;
    if (done && deaf && !map.untouched) pullBack(false);
  } else if (front === Infinity) {
    const m = written(page).mountain!;
    mark(deaf ? WORDS.failed : null);
    note(m === 0 ? WORDS.free : fill(deaf ? WORDS.short : WORDS.hills, m));
  }
}

let sounded = false;
function alarm() {
  if (sounded) return;
  sounded = true;
  air.lost();
}

/** 花光了才知道登山口還有多遠 */
function pullBack(now: boolean) {
  if (pulledBack) return;
  pulledBack = true;
  setTimeout(() => {
    map.look([RIDGE, GATE], { ms: 1300 });
    if (!now) setTimeout(() => gear.length || front || note(WORDS.shop), 2600);
  }, now ? 0 : 500);
}

// ───────── 背包 ─────────
const bag = $('#bag');
mountMuteButton($<HTMLButtonElement>('#mute'));
bag.style.setProperty('--load', '0');
for (const pocket of bag.querySelectorAll<HTMLButtonElement>('[data-gear]')) {
  pocket.addEventListener('click', () => {
    const id = pocket.dataset.gear as GearId;
    pack(gear.includes(id) ? gear.filter((g) => g !== id) : [...gear, id], id);
  });
}

function pack(next: GearId[], latest?: GearId) {
  const added = latest && next.includes(latest);
  gear = next;
  for (const pocket of bag.querySelectorAll<HTMLElement>('[data-gear]')) pocket.setAttribute('aria-pressed', String(gear.includes(pocket.dataset.gear as GearId)));
  if (gear.includes('lora')) $('[data-gear=lora] em', bag).textContent = '+50';
  const grams = weightOf(gear);
  $('#grams').textContent = grams.toLocaleString('en');
  bag.style.setProperty('--load', String(Math.min(1, grams / LIMIT_G)));
  const heavy = tooHeavy(gear);
  bag.classList.toggle('is-heavy', heavy);
  walker.el.classList.toggle('is-flat', heavy);
  walker.el.classList.toggle('is-packed', gear.length > 0);
  sound.thud({ freq: added ? 170 : 220, gain: 0.3, release: 0.12 });
  if (added) scratch(2);
  if (heavy) sound.tone({ freq: 190, to: 70, release: 0.4, gain: 0.2, type: 'triangle', delay: 0.08 });
  else if (latest === 'lora' && added) sound.sweep(300, 2400, 0.7);

  flat = flatField(RIDGE, gear);
  if (front) real = coverage(RIDGE, { preset: radioOf(gear).id, extraDb: boostDb(gear) });
  if (still) reach = book(1, gear).reachKm;
  look(true);
  pullBack(true);
  if (front === 0) {
    const { reachKm } = page;
    /** 人已經在登山口、錢也夠：look() 剛寫好的那句才對 */
    const home = page.left >= 0 && distanceKm(spot, GATE) < 0.25;
    if (heavy) note(gear.includes('lora') ? WORDS.heavy : fill(WORDS.both, `${Math.round(((HOME - reachKm) * 1000) / 10) * 10} 公尺`));
    else if (added && latest && !home) note(latest === 'lora' ? WORDS.lora : gear.includes('lora') ? WORDS.far : fill(WORDS[latest], distanceText(reachKm)));
  }
  trek.keep('gear', heavy ? [] : gear);
  map.touch();
}

// ───────── 山 ─────────
key.addEventListener('click', () => (front === 0 ? raise() : flatten()));

function raise() {
  if (tooHeavy(gear)) return note(WORDS.heavy);
  real = coverage(RIDGE, { preset: radioOf(gear).id, extraDb: boostDb(gear) });
  spot = GATE;
  walker.moveTo(GATE);
  mark(null);
  note(WORDS.rising);
  key.hidden = true;
  hit = false;
  rising = 1;
  map.look([RIDGE, GATE], { ms: 500 });
  if (still) return settled();
  front = 0.01;
  sound.noise({ attack: 1.1, hold: 0.8, release: 1.2, gain: 0.5, filter: { freq: 90, to: 260 } });
  sound.tone({ freq: 42, to: 58, attack: 0.8, hold: 1, release: 1.1, gain: 0.34, type: 'triangle' });
}

function settled() {
  front = Infinity;
  rising = 0;
  showFront();
  look(true);
  pen('mountain');
  scratch(4);
  note(fill(WORDS.lost, written(page).mountain!));
  air.lost();
  key.hidden = false;
  key.textContent = '把山收起來';
  ledger.classList.add('is-done');
  setTimeout(() => {
    finish('link-budget');
    // 多帶了別的裝備，剩的就不是四十幾
    const free = Math.round(page.left + (page.mountain ?? 0));
    if (free > 49) $('#rf-finish .line').textContent = `帳上還剩 ${free} dB，錢夠。可是還是沒送到——中間有山。`;
  }, still ? 0 : 1100);
  map.touch();
}

function flatten() {
  rising = still ? 0 : -1;
  front = still ? 0 : 9;
  key.textContent = '把山放回去';
  mark(null);
  if (still) flattened();
  else sound.noise({ attack: 0.1, release: 0.6, gain: 0.3, filter: { freq: 500, to: 80 } });
}
function flattened() {
  front = rising = 0;
  showFront();
  look(true);
}

function tick(dt: number) {
  // 錢花光的那一圈用倍數長，從 1.5 到 1500 公里也只要一秒
  const goal = book(1, gear).reachKm;
  if (reach !== goal) {
    const gap = Math.log(goal / reach);
    const step = Math.sign(gap) * dt * Math.max(2.4, Math.abs(gap) * 5);
    reach = Math.abs(gap) <= Math.abs(step) ? goal : reach * Math.exp(step);
  }
  if (!rising) return;
  front += dt * RISE * (rising > 0 ? 1 : -5);
  if (rising < 0) {
    if (front <= 0) flattened();
    else showFront();
    return;
  }
  showFront();
  const wall = there?.sight.blocks.find((b) => b.over >= 20);
  if (!hit && wall && front >= wall.d) {
    hit = true;
    dropped = clock;
    sound.thud({ freq: 70, gain: 0.8, release: 0.4 });
  }
  if (front > HOME * 1.35) settled();
}

// ───────── 沒人碰的時候自己走一趟 ─────────
const LAP = { wait: 0.7, step: 0.82, stay: 2.1, back: 0.6 };
const FAR = Math.log2(1.66 / FIRST_KM);
map.attract((t) => {
  const out = FAR * LAP.step;
  const at = t % (LAP.wait + out + LAP.stay + LAP.back);
  const k = at < LAP.wait ? 0 : at < LAP.wait + out ? (at - LAP.wait) / LAP.step : at < LAP.wait + out + LAP.stay ? FAR : FAR * (1 - (at - LAP.wait - out - LAP.stay) / LAP.back);
  const next = along(FIRST_KM * 2 ** k);
  if (distanceKm(next, spot) > 1e-4) walker.moveTo(next);
});
if (still) walker.moveTo(along(0.82));
else look(true);
note(WORDS.start);

debug({
  map,
  walker,
  pack: (ids: GearId[]) => pack(ids, ids.at(-1)),
  walk: (km: number) => walker.moveTo(along(km)),
  /** 直接走到最後：帶 LoRa、到登山口、把山放回去 */
  win() {
    // 假裝碰過，示範才會停
    key.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    pack(['lora'], 'lora');
    walker.moveTo(GATE);
    raise();
  },
  state: () => ({ gear, km: distanceKm(RIDGE, spot), left: page.left, mountain: page.mountain, front, checked, pulledBack }),
});
