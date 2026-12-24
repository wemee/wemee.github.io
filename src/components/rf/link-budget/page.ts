/** 第 1 站：先在沒有山的紙上把帳算平，再把山放回去 */
import { docked } from '../dock';
import { finish } from '../finish';
import { setScale } from '../margin';
import { arrange, atGate, KEEPER_PX, NAME_PX, tagBox, tagSide, type Ring, type Side } from './labels';
import { drawEnvelope, drawGridPaper, drawName, drawTape, drawTolls, edgeText, measurer } from './paper';
import { fill, WORDS } from './words';
import { debug } from '@/lib/kit/debug';
import { reducedMotion } from '@/lib/kit/juice';
import { mountMuteButton, sound } from '@/lib/kit/sound';
import { boostDb, book, distanceText, FIRST_KM, flatField, LIMIT_G, radioOf, TOLLS_KM, tooHeavy, weightOf, written, type GearId, type Page } from '@/lib/rf/lessons/link-budget';
import { createAir } from '@/lib/rf/map/air';
import { coverage, type Coverage } from '@/lib/rf/map/coverage';
import { createMap, type Marker } from '@/lib/rf/map/map';
import { PLACES } from '@/lib/rf/map/places';
import { distanceKm, link, type Link } from '@/lib/rf/map/sight';
import type { Spot } from '@/lib/rf/map/terrain';
import { trek } from '@/lib/rf/map/trek';
import { bodyBox, toX, toY, type Box, type View } from '@/lib/rf/map/view';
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
let base: Marker | undefined;
let keeper: Marker | undefined;
/** 走的人 */
let walker: Marker | undefined;
/** 登山口旁邊 px 的地方 */
const seat = (view: View, px = KEEPER_PX): Spot => ({ x: GATE.x + px / view.scale, y: GATE.y });
const TOWARD = Math.atan2(DOWN.y, DOWN.x);
const rings: Ring[] = TOLLS_KM.map((km) => ({ km, paid: null, angle: TOWARD }));
const small = () => map.view.width < 600;

/** 蓋在地圖上的面板和按鈕，相對於地圖左上角。鏡頭動了、按鈕出現才重量 */
let panels: Box[] = [];
function measure() {
  const o = el.getBoundingClientRect();
  panels = [...document.querySelectorAll('.rf-left > *, .rf-right > *, #mountain')].map((item) => item.getBoundingClientRect()).filter((b) => b.width && b.height).map((b) => ({ left: b.left - o.left - 6, right: b.right - o.left + 6, top: b.top - o.top - 6, bottom: b.bottom - o.top + 6 }));
}
/** 站在 at 的人和他身上的標籤占了哪裡 */
function figure(marker: Marker | undefined, view: View): Box[] {
  if (!marker) return [];
  const [x, y] = [toX(view, marker.at.x), toY(view, marker.at.y)];
  const size = parseFloat(marker.el.style.getPropertyValue('--size'));
  const label = marker.el.querySelector<HTMLElement>('.rf-tag')!;
  const body = bodyBox(x, y, size, size * 0.4);
  return label.textContent ? [body, tagBox(x, y, size, tagWidth.get(marker) ?? 0, marker.el.matches('.is-flip, .tag-left') ? 'left' : 'right')] : [body];
}
/** 人從稜線旁邊出發，身體和「拖我」會蓋掉「稜線」：蓋到就換邊。山放回來之後左邊印著歸零山，沒事就待在右邊 */
function dodge(view: View) {
  if (!base) return;
  const [x, y] = [toX(view, RIDGE.x), toY(view, RIDGE.y)];
  const size = parseFloat(base.el.style.getPropertyValue('--size'));
  const wide = tagWidth.get(base) ?? 0;
  const now: Side = front === 0 && base.el.matches('.tag-left') ? 'left' : 'right';
  const side = tagSide(now, { left: tagBox(x, y, size, wide, 'left'), right: tagBox(x, y, size, wide, 'right') }, [...panels, ...figure(walker, view)], view);
  if (side) base.el.classList.toggle('tag-left', side === 'left');
  base.el.classList.toggle('is-hushed', !side);
}
/** 標籤多寬：字變了才重量，每幀都量會逼瀏覽器重新排版 */
const tagWidth = new Map<Marker, number>();
function tag(marker: Marker, text: string) {
  if (marker.el.querySelector('.rf-tag')!.textContent === text && tagWidth.has(marker)) return;
  marker.tag(text);
  tagWidth.set(marker, marker.el.querySelector<HTMLElement>('.rf-tag')!.offsetWidth);
}

// ───────── 地圖 ─────────
const el = $('#map');
const map = createMap(el, {
  see: [RIDGE, along(1.72)],
  // 上下少留一點，寬扁的筆電才鋪得滿整張圖
  pad: docked() ? {} : { top: -14, bottom: -6 },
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
    dodge(view);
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
    const alpha = Math.max(0, 1 - front / 1.6);
    if (alpha > 0) {
      const now = rings.map((r) => ({ ...r, paid: r.paid === null ? null : clock - r.paid }));
      const gate = seat(view, NAME_PX);
      const [gx, gy] = [toX(view, gate.x), toY(view, gate.y) + 18];
      const people = figure(walker, view);
      const labels = arrange({
        view,
        from: RIDGE,
        to: GATE,
        toward: TOWARD,
        rings: now,
        reach,
        edgeText: edgeText(reach),
        pointer: pulledBack || front > 0 ? null : ['登山口', distanceText(HOME)],
        taken: [
          ...panels,
          ...figure(base, view),
          ...figure(keeper, view),
          { left: gx - 44, right: gx + 44, top: gy - 12, bottom: gy + 12 },
          // 走到登山口的人和他左邊的標籤
          { left: toX(view, GATE.x) - 100, right: toX(view, GATE.x) + 26, top: toY(view, GATE.y) - 64, bottom: toY(view, GATE.y) + 6 },
          // 直排時章蓋在地圖左下角
          ...(docked() ? [{ left: 0, right: 100, top: view.height - 74, bottom: view.height }] : []),
        ],
        people,
        width: measurer(ctx),
      });
      for (const ring of rings) ring.spot = labels.stubs.find((t) => t.km === ring.km)?.spot;
      drawTolls(ctx, view, { from: RIDGE, rings: now, reach, labels, people, alpha, still });
    }
    drawName(ctx, view, seat(view, NAME_PX), '滿格登山口');
    if (front > 0) letter(ctx, view);
  },
  tick,
  onView(view) {
    setScale($('.rf-margin'), view.scale);
    el.style.setProperty('--ox', `${toX(view, RIDGE.x)}px`);
    el.style.setProperty('--oy', `${toY(view, RIDGE.y)}px`);
    showFront(view);
    measure();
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

base = map.marker({ at: RIDGE, icon: 'node', label: '留在稜線的無線電', size: small() ? 44 : 52 });
tag(base, '稜線');
base.el.classList.add('is-on', 'is-lit');
keeper = map.marker({ at: seat(map.view), icon: 'keeper', label: '山下的留守人', size: small() ? 46 : 54 });
const home = () => distanceKm(spot, GATE) < 1e-6;
let dragging = false;
/** 吸到登山口上：拖著的時候碰到留守人就吸，放手時差一個手指寬也算。用鍵盤走近才吸，走遠要走得開 */
function caught(p: Spot): boolean {
  const { held } = walker!;
  const dropped = dragging && !held;
  dragging = held;
  // 山放回來之後要能站到登山口旁邊去試，只留一點點磁性
  if (front !== 0) return distanceKm(p, GATE) < 0.2;
  if (!held && !dropped && distanceKm(p, GATE) >= distanceKm(spot, GATE)) return false;
  return atGate(map.view, GATE, p, dropped ? 44 : 20);
}
const me = map.marker({
  at: spot,
  icon: 'hiker',
  label: '帶著另一台無線電往外走的你',
  size: small() ? 56 : 64,
  drag: true,
  limit(p) {
    if (tooHeavy(gear)) return spot;
    const d = distanceKm(RIDGE, p);
    if (caught(p)) {
      if (!home()) hop();
      return GATE;
    }
    if (d >= FIRST_KM) return p;
    return d < 1e-6 ? along(FIRST_KM) : { x: RIDGE.x + ((p.x - RIDGE.x) * FIRST_KM) / d, y: RIDGE.y + ((p.y - RIDGE.y) * FIRST_KM) / d };
  },
  onMove(p, done) {
    if (tooHeavy(gear)) {
      if (me.held) note(WORDS.heavy);
      return;
    }
    spot = p;
    look(done);
  },
});
walker = me;
tag(me, '拖我');
/** 吸過去的那一下用滑的，不要瞬間移動 */
let hopping = 0;
function hop() {
  me.el.classList.add('is-hopping');
  clearTimeout(hopping);
  hopping = window.setTimeout(() => me.el.classList.remove('is-hopping'), 180);
}

// ───────── 帳本 ─────────
const ledger = $('#ledger');
const row = (name: string) => $(`[data-row='${name}']`, ledger);
const cell = (name: string) => $('dd', row(name));
const strokes = [...ledger.querySelectorAll<SVGPathElement>('.tally path')];
const stamp = $('#stamp');
const pencil = $('.pencil', ledger) as unknown as SVGElement;
const key = $<HTMLButtonElement>('#mountain');
let resting = 0;

/** 鉛筆寫到這幾筆，最後停在最後一筆 */
function pen(names: string[], ms = 420) {
  for (const r of ledger.querySelectorAll<HTMLElement>('[data-row]')) r.classList.toggle('is-now', names.includes(r.dataset.row!));
  const box = row(names.at(-1)!);
  // 筆尖停在剛寫完的數字右下角，不蓋住字
  const right = box.querySelector('.in') ? box.clientWidth - 64 : box.clientWidth - 8;
  pencil.style.translate = `${box.offsetLeft + right}px ${box.offsetTop - 17}px`;
  pencil.classList.add('is-writing');
  clearTimeout(resting);
  resting = window.setTimeout(() => {
    pencil.classList.remove('is-writing');
    for (const r of ledger.querySelectorAll('.is-now')) r.classList.remove('is-now');
  }, ms);
}
/** 換裝備會同時動到好幾筆：每一筆旁邊寫上多了多少，自己加起來會等於結餘那個差。走一步就擦掉 */
function explain(before: Page | null) {
  for (const dd of ledger.querySelectorAll<HTMLElement>('dd[data-change]')) delete dd.dataset.change;
  if (!before) return;
  const [a, b] = [written(before), written(page)];
  const sum = (w: typeof a) => w.purse - w.first - w.tolls - (w.mountain ?? 0);
  const changed = {
    voice: page.voiceDbm - before.voiceDbm,
    ear: before.earDbm - page.earDbm,
    antennas: page.antennaDb - before.antennaDb,
    purse: b.purse - a.purse,
    first: a.first - b.first,
    mountain: (a.mountain ?? 0) - (b.mountain ?? 0),
    left: sum(b) - sum(a),
  };
  const moved = Object.entries(changed).filter(([, n]) => Math.round(n));
  for (const [name, n] of moved) cell(name).dataset.change = `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n))}`;
  const lines = moved.map(([name]) => name).filter((name) => name !== 'left' && name !== 'purse');
  if (lines.length) pen(docked() ? moved.map(([name]) => name) : lines, 1500);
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
  set('voice', String(page.voiceDbm));
  set('ear', String(-page.earDbm));
  set('antennas', String(page.antennaDb));
  set('purse', String(w.purse));
  set('first', String(w.first));
  const walked = set('tolls', String(w.tolls));
  set('mountain', w.mountain === null ? '' : String(w.mountain));
  set('left', w.left);
  cell('left').classList.toggle('is-short', page.left < 0);
  strokes.forEach((s, i) => (s.style.strokeDashoffset = String(1.2 - 1.2 * Math.min(1, Math.max(0, page.doublings - i)))));
  if (walked) pen(['tolls']);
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
  explain(null);
  write();
  const deaf = page.left < 0;
  me.el.classList.toggle('is-on', false);
  me.el.classList.toggle('is-deaf', deaf);
  tag(me, map.untouched && !deaf ? '拖我' : deaf ? `${distanceText(d)}，聽不到` : distanceText(d));
  // 標籤平常在右邊，會蓋到留守人就換左邊
  const [dx, dy] = [toX(map.view, spot.x) - toX(map.view, GATE.x) - KEEPER_PX, toY(map.view, spot.y) - toY(map.view, GATE.y)];
  me.el.classList.toggle('tag-left', dx < 0 && dx > -(tagWidth.get(me) ?? 0) - 50 && Math.abs(dy) < 70);
  // 錢夠了就看他揮手，知道要走去哪
  keeper!.el.classList.toggle('is-calling', front === 0 && !home() && pulledBack && !tooHeavy(gear) && page.reachKm > HOME);

  if (front === 0) {
    if (deaf) {
      mark(WORDS.over);
      note(fill(WORDS.broke, distanceText(distanceKm(spot, GATE))));
      if (!map.untouched) alarm();
    } else {
      sounded = false;
      if (home()) {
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
    if (key.hidden === checked) {
      key.hidden = !checked;
      measure();
    }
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
  const before = page;
  gear = next;
  for (const pocket of bag.querySelectorAll<HTMLElement>('[data-gear]')) pocket.setAttribute('aria-pressed', String(gear.includes(pocket.dataset.gear as GearId)));
  if (gear.includes('lora')) $('[data-gear=lora] em', bag).textContent = '+50';
  const grams = weightOf(gear);
  $('#grams').textContent = grams.toLocaleString('en');
  bag.style.setProperty('--load', String(Math.min(1, grams / LIMIT_G)));
  const heavy = tooHeavy(gear);
  bag.classList.toggle('is-heavy', heavy);
  me.el.classList.toggle('is-flat', heavy);
  me.el.classList.toggle('is-packed', gear.length > 0);
  sound.thud({ freq: added ? 170 : 220, gain: 0.3, release: 0.12 });
  if (added) scratch(2);
  if (heavy) sound.tone({ freq: 190, to: 70, release: 0.4, gain: 0.2, type: 'triangle', delay: 0.08 });
  else if (latest === 'lora' && added) sound.sweep(300, 2400, 0.7);

  flat = flatField(RIDGE, gear);
  if (front) real = coverage(RIDGE, { preset: radioOf(gear).id, extraDb: boostDb(gear) });
  if (still) reach = book(1, gear).reachKm;
  pullBack(true);
  look(true);
  explain(before);
  if (front === 0) {
    const { reachKm } = page;
    /** 人已經在登山口、錢也夠：look() 剛寫好的那句才對 */
    const arrived = page.left >= 0 && home();
    if (heavy) note(gear.includes('lora') ? WORDS.heavy : fill(WORDS.both, `${Math.round(((HOME - reachKm) * 1000) / 10) * 10} 公尺`));
    else if (added && latest && !arrived) note(latest === 'lora' ? WORDS.lora : gear.includes('lora') ? WORDS.far : fill(WORDS[latest], distanceText(reachKm)));
  }
  trek.keep('gear', heavy ? [] : gear);
  map.touch();
}

// ───────── 山 ─────────
key.addEventListener('click', () => (front === 0 ? raise() : flatten()));

/** 山長出來的時候按鈕會收起來；用鍵盤按的人，等它回來要把焦點還給他 */
let byKeys = false;
function raise() {
  if (tooHeavy(gear)) return note(WORDS.heavy);
  real = coverage(RIDGE, { preset: radioOf(gear).id, extraDb: boostDb(gear) });
  spot = GATE;
  me.moveTo(GATE);
  mark(null);
  note(WORDS.rising);
  byKeys = key.matches(':focus-visible');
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
  pen(['mountain']);
  scratch(4);
  note(fill(WORDS.lost, written(page).mountain!));
  air.lost();
  key.hidden = false;
  key.textContent = '把山收起來';
  if (byKeys && document.activeElement === document.body) key.focus({ preventScroll: true });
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
  if (distanceKm(next, spot) > 1e-4) me.moveTo(next);
});
if (still) me.moveTo(along(0.82));
else look(true);
note(WORDS.start);
// 剛寫完頭 100 公尺那筆：筆停在數字旁邊，不蓋住它
pen(['first']);

debug({
  map,
  walker: me,
  pack: (ids: GearId[]) => pack(ids, ids.at(-1)),
  walk: (km: number) => me.moveTo(along(km)),
  /** 直接走到最後：帶 LoRa、到登山口、把山放回去 */
  win() {
    // 假裝碰過，示範才會停
    key.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
    pack(['lora'], 'lora');
    me.moveTo(GATE);
    raise();
  },
  state: () => ({ gear, km: distanceKm(RIDGE, spot), left: page.left, mountain: page.mountain, front, checked, pulledBack }),
});
