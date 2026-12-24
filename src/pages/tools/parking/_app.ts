/**
 * 一格停車位的一生：轉字模 → 噴 → 停著 → 走回去 → 開走 → 變成下面那排舊漆字。
 * 規則都在 src/lib/parking/，這裡只有畫面與順序。
 */
import { copyButton, createIntake, say } from '@/components/tools/shared';
import { debug } from '@/lib/kit/debug';
import { keepAwake } from '@/lib/kit/fullscreen';
import { onDrag } from '@/lib/kit/input';
import { clamp, reducedMotion } from '@/lib/kit/juice';
import { share } from '@/lib/kit/share';
import { mountMuteButton } from '@/lib/kit/sound';
import { read, write } from '@/lib/kit/store';
import { arrowPath, drawBeams } from '@/lib/parking/art/beams';
import { CAR_LENGTH, drawCar, drawCarShadow } from '@/lib/parking/art/car';
import { asphaltTile, paint, paintCells, tireTracks } from '@/lib/parking/art/ground';
import { advance, canvas as makeCanvas, forgetLetters, type Ctx } from '@/lib/parking/art/letters';
import { startCompass } from '@/lib/parking/compass';
import { parkingFee, stayParts, stayText } from '@/lib/parking/fee';
import { formatClock, formatCoords, formatDateHeading, formatDistance, googleMapsSearchUrl, googleMapsWalkUrl, haversineDistance, parkedNow, placeOf, POOR_ACCURACY_M, type ParkingRecord } from '@/lib/parking/geo';
import { cleanLabel, emptyDial, parseDial } from '@/lib/parking/label';
import { layoutLabel, type Box } from '@/lib/parking/layout';
import { alreadyAllowed, followMe, sampleHere, type LocateProblem } from '@/lib/parking/locate';
import * as noise from '@/lib/parking/noises';
import { dropPhoto, getPhoto, photoIds, putPhoto, shrink } from '@/lib/parking/photos';
import { changeRecords, loadRecords, patchRecord } from '@/lib/parking/store';
import { arrivedWithin, beepGap, bearing, createWalkHeading, turn, windName, type Fix } from '@/lib/parking/wayfind';
import { createPlate } from './_plate';
import { spray } from './_spray';

type View = 'plate' | 'parked' | 'past' | 'away';

const root = document.querySelector<HTMLElement>('#lot')!;
const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
const button = (name: string) => $<HTMLButtonElement>(`[data-do="${name}"]`);

const bay = $('.bay'), curb = $('.curb');
const floor = $<HTMLCanvasElement>('.floor'), wet = $<HTMLCanvasElement>('.wet'), beams = $<HTMLCanvasElement>('.beams');
const car = $('.car'), carArt = $<HTMLCanvasElement>('.car canvas');
const can = $('.can'), pillar = $<HTMLButtonElement>('.pillar'), arrow = $<HTMLCanvasElement>('.arrow');
const still = reducedMotion();

/* ---------------- 狀態 ---------------- */
let records = loadRecords();
let view: View = 'plate';
/** 大格子裡現在是哪一筆 */
let shown: ParkingRecord | null = null;
let busy = false;
/** 按下去之前就拍好的柱子 */
let pendingPhoto: Blob | null = null;
let photoUrl = '';
let here: Fix | null = null;
let locating: '' | 'sampling' | LocateProblem = '';
let me: Fix | null = null;
let myProblem: LocateProblem | null = null;
let walking = false;
let arrived = false;
let facing: { degrees: number; from: 'compass' | 'walk' } | null = null;

const PREFS = 'wemee:parking:rate';
const prefs = read<{ rate?: number; step?: 30 | 60 }>(PREFS, {}, (v) => v && typeof v === 'object');

const lastLabel = () => records.find((r) => r.label)?.label ?? '';

/* ---------------- 版面 ---------------- */
interface Place { W: number; H: number; k: number; wide: boolean; box: Box; rim: number; nose: number; carW: number; lane: { a: number; b: number; end: number } }
let place: Place;

function measure(): Place {
  const W = bay.clientWidth, H = bay.clientHeight;
  const k = Math.min(2, devicePixelRatio || 1);
  if (matchMedia('(min-width: 900px)').matches) {
    // 桌機：車位橫的，車頭從左邊開出來
    const edge = curb.offsetLeft - 30, nose = Math.round(clamp(W * 0.145, 140, 300)), rim = 20;
    const box = { x: nose + 26 + rim, y: 66, w: edge - rim - (nose + 26 + rim), h: H - 132 };
    return { W, H, k, wide: true, box, rim, nose, carW: Math.min(H * 0.8, 640), lane: { a: 24, b: H - 24 - 13, end: edge + 14 } };
  }
  const width = Math.min(W, 600), left = (W - width) / 2, rim = 16;
  const nose = Math.round(clamp(H * 0.115, 48, 110));
  const top = nose + 20 + rim;
  const box = { x: left + 18 + rim, y: top, w: width - (18 + rim) * 2, h: H - curb.offsetHeight - top - rim - 6 };
  return { W, H, k, wide: false, box, rim, nose, carW: width * 0.77, lane: { a: left + 13, b: left + width - 13 - 11, end: H - curb.offsetHeight } };
}

const fit = (c: HTMLCanvasElement, w: number, h: number, k: number) => {
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.style.width = `${w}px`;
  c.style.height = `${h}px`;
  return c.getContext('2d')! as Ctx;
};

/** 越久越磨，但再久都認得出來 */
const wearOf = (r: ParkingRecord) => {
  const days = Math.max(0, Date.now() - r.timestamp) / 86_400_000;
  return clamp(0.1 + Math.log10(1 + days) * 0.3 + (typeof r.leftAt === 'number' ? 0.1 : 0), 0, 0.8);
};
const cellsOf = (label: string, box: Box) => layoutLabel(label || 'P', box, advance, parseDial(label).floor);
const photoIsSign = () => view !== 'plate' && !!shown?.photo && !shown.label;

function drawFloor() {
  const { W, H, k, lane, wide, box } = place;
  const g = fit(floor, W, H, k);
  paint(g, floor.width, floor.height, { scale: k, wear: 0.3 }, (p) => {
    p.fillStyle = '#fff';
    if (wide) for (const y of [lane.a, lane.b]) p.fillRect(0, y * k, lane.end * k, 13 * k);
    else for (const x of [lane.a, lane.b]) p.fillRect(x * k, 0, 11 * k, lane.end * k);
  });
  if (view === 'plate' || !shown) return;
  if (!photoIsSign()) paintCells(g, floor.width, floor.height, cellsOf(shown.label, box), { scale: k, wear: view === 'parked' ? Math.min(0.2, wearOf(shown) - 0.1) : view === 'away' ? 0.1 : wearOf(shown) });
  if (view === 'away' || (view === 'past' && shown.leftAt)) drawTracks(g);
}

function drawTracks(g: Ctx) {
  const { W, H, k, carW, wide } = place;
  const middle = wide ? H / 2 : W / 2;
  tireTracks(g, W * k, H * k, [-0.36, 0.36].map((s) => (middle + s * carW) * k), carW * 0.13 * k, k, wide);
}

function layout() {
  place = measure();
  const { W, H, k, wide, box, rim, nose, carW } = place;
  root.style.setProperty('--car', `${carW}px`);
  const long = carW * CAR_LENGTH, pad = carW * 0.12;
  // 車橫的時候整張轉 90 度，畫的時候永遠是車頭朝下
  if (carArt.dataset.size !== `${carW}/${k}`) {
    carArt.dataset.size = `${carW}/${k}`;
    const g = fit(carArt, carW + pad * 2, long + pad * 2, k);
    g.translate((carW / 2 + pad) * k, (long + pad) * k);
    drawCarShadow(g, carW * k, 16 * k);
    drawCar(g, carW * k);
  }
  Object.assign(carArt.style, { left: `${-carW / 2 - pad}px`, top: `${-long - pad}px` });
  Object.assign(car.style, wide ? { left: `${nose}px`, top: `${H / 2}px`, rotate: '-90deg' } : { left: `${W / 2}px`, top: `${nose}px`, rotate: '0deg' });

  const b = fit(beams, W, H, Math.min(k, 1));
  b.translate((wide ? nose : W / 2) * Math.min(k, 1), (wide ? H / 2 : nose) * Math.min(k, 1));
  if (wide) b.rotate(-Math.PI / 2);
  drawBeams(b, carW * Math.min(k, 1), (wide ? box.x + box.w - nose : box.h + 60) * Math.min(k, 1));

  if (!busy) fit(wet, W, H, k);
  Object.assign(pillar.style, photoIsSign()
    ? { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }
    : wide ? { left: `${nose - 128}px`, top: `${H / 2 - 60}px`, width: '96px', height: '120px' } : { left: `${W / 2 - 38}px`, top: '6px', width: '76px', height: `${nose - 16}px` });
  pillar.toggleAttribute('data-sign', photoIsSign());
  plate.place(box, rim, k);
  drawFloor();
  drawArrow();
}

function drawArrow() {
  const w = arrow.clientWidth, h = arrow.clientHeight;
  if (!w || !h) return;
  const k = place.k, g = fit(arrow, w, h, k);
  arrow.style.width = arrow.style.height = '';
  paint(g, w * k, h * k, { scale: k, wear: 0.1, color: '#ffc61a' }, (p) => { p.fillStyle = '#fff'; p.fill(arrowPath(w * k, h * k)); });
}

/* ---------------- 字模 ---------------- */
const plate = createPlate($('.plate'), {
  onTouch: () => takeOver(),
  onChange: () => { renderText(); },
  onText: () => openTyping(),
});

/* ---------------- 小動畫 ---------------- */
const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  if (signal?.aborted) return resolve();
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});
const animate = async (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions, signal?: AbortSignal) => {
  if (signal?.aborted) return;
  const a = el.animate(frames, { fill: 'both', ...options, duration: still ? 1 : options.duration });
  signal?.addEventListener('abort', () => a.cancel(), { once: true });
  await a.finished.catch(() => {});
};

const flash = (signal?: AbortSignal) => {
  noise.lock();
  void animate(beams, [{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.2 }, { opacity: 0, offset: 0.32 }, { opacity: 0, offset: 0.4 }, { opacity: 1, offset: 0.48 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], { duration: 760, fill: 'none' }, signal);
};
/** 車頭往前是地板的「下」或「右」 */
const ahead = (px: number) => `translateY(${px}px)`;
const travel = () => (place.wide ? place.W - place.nose : place.H - place.nose) + place.carW * CAR_LENGTH + 40;

async function backIn(signal: AbortSignal) {
  await animate(car, [{ transform: ahead(travel()) }, { transform: ahead(-14), offset: 0.86 }, { transform: 'none' }], { duration: 1050, easing: 'cubic-bezier(.3,.1,.3,1)' }, signal);
}
async function driveOff(signal: AbortSignal) {
  noise.engine();
  const { wide } = place;
  const g = fit(wet, place.W, place.H, place.k);
  drawTracks(g);
  void animate(wet, wide ? [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }] : [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 760, easing: 'cubic-bezier(.5,0,.8,.6)', delay: 60 }, signal);
  await animate(car, [{ transform: 'none' }, { transform: ahead(travel()) }], { duration: 1000, easing: 'cubic-bezier(.5,0,.8,.6)' }, signal);
}
async function plateDown(signal?: AbortSignal) {
  plate.el.hidden = false;
  noise.drop();
  await animate(plate.el, [{ transform: 'scale(1.16) rotate(-3deg)', opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: 'scale(.992)', offset: 0.8 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'none' }, signal);
}
async function plateOff(signal?: AbortSignal) {
  noise.lift();
  await animate(plate.el, [{ transform: 'none' }, { transform: 'scale(1.05) rotate(-1.5deg)', offset: 0.28, easing: 'cubic-bezier(.6,0,1,.7)' }, { transform: `translate(${place.W * 1.05}px, -40px) scale(1.12) rotate(13deg)` }], { duration: 520, fill: 'none' }, signal);
  if (!signal?.aborted) plate.el.hidden = true;
}

/** 夾緊 → 噴 → 掀開 → 鎖車。signal 中斷就停在當下，由叫的人收拾 */
async function paintIt(signal: AbortSignal) {
  const { W, H, k } = place;
  if (!plate.label) { plate.blank(); void plateDown(signal); }
  await plate.clamp(still ? 0 : 190, signal);
  if (signal.aborted) return;
  const cells = plate.cells();
  const g = fit(wet, W, H, k);
  const finished = makeCanvas(wet.width, wet.height);
  paintCells(finished.getContext('2d')! as Ctx, wet.width, wet.height, cells, { scale: k });
  if (still) {
    g.drawImage(finished, 0, 0);
    plate.el.hidden = true;
    return;
  }
  can.hidden = false;
  noise.rattle();
  const start = go.getBoundingClientRect(), frame = bay.getBoundingClientRect();
  if (!hand) await animate(can, [{ transform: `translate(${start.right - frame.left - 60}px, ${start.top - frame.top}px) rotate(14deg)` }, { transform: `translate(${cells[0].x}px, ${cells[0].y + 20}px) rotate(-10deg)` }], { duration: 200, easing: 'ease-out', fill: 'none' }, signal);
  if (signal.aborted) return;
  const hiss = noise.spray();
  await spray({ wet, finished, plate, can, scale: k, cells, signal, hand: () => hand });
  hiss.stop();
  can.hidden = true;
  if (signal.aborted) return;
  await pause(60, signal);
  await plateOff(signal);
}

/* ---------------- 示範：沒停過車的人先看一次 ---------------- */
let demo: AbortController | null = null;
const SHOWS = [['B2', 'C', '1', '7', ''], ['3F', 'A', '0', '8', ''], ['B4', '', '1', '2', '6']];

async function runDemo() {
  demo = new AbortController();
  const { signal } = demo;
  root.dataset.demo = '';
  plate.el.hidden = true;
  hint('');
  await backIn(signal);
  for (let round = 0; !signal.aborted && round < 6; round++) {
    await plateDown(signal);
    hint('轉到你的車位。');
    await pause(round ? 500 : 250, signal);
    for (const [i, item] of SHOWS[round % SHOWS.length].entries()) {
      if (signal.aborted) return;
      plate.turn(i, item);
      await pause(i ? 170 : 380, signal);
    }
    await pause(900, signal);
    if (signal.aborted) return;
    hint('按「停好了」，噴在地上。');
    await paintIt(signal);
    if (signal.aborted) return;
    flash(signal);
    hint('三小時後回來，字還在。');
    await pause(3200, signal);
    if (signal.aborted) return;
    hint('開走，輪胎壓過去。');
    // 字留在地板上，濕的那層拿去畫胎痕
    paintCells(floor.getContext('2d')! as Ctx, floor.width, floor.height, plate.cells(), { scale: place.k });
    await driveOff(signal);
    await pause(700, signal);
    if (signal.aborted) return;
    await animate(floor, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'none' }, signal);
    fit(wet, place.W, place.H, place.k);
    drawFloor();
    plate.open();
    plate.set(emptyDial(), true);
    void animate(floor, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, fill: 'none' }, signal);
    await backIn(signal);
  }
  if (!signal.aborted) takeOver();
}

/** 一碰就換手：示範轉出來的不算數，字模回到空的 */
function takeOver() {
  if (!demo) return;
  demo.abort();
  demo = null;
  delete root.dataset.demo;
  for (const el of [car, wet, floor, plate.el, beams, can]) for (const a of el.getAnimations()) a.cancel();
  can.hidden = true;
  delete can.dataset.on;
  plate.open();
  plate.set(emptyDial(), true);
  plate.el.hidden = false;
  layout();
  renderText();
}

/* ---------------- 停好了 ---------------- */
const go = button('park');
let hand: { x: number; y: number } | null = null;
let stopSampling = () => {};

function newId() {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

function park() {
  if (busy) return;
  takeOver();
  closeSlips();
  const label = plate.label;
  const record: ParkingRecord = { id: newId(), lat: null, lng: null, accuracy: null, timestamp: Date.now(), label, leftAt: null, ...(prefs.rate && { rate: prefs.rate, step: prefs.step ?? 30 }) };
  // 剛剛才抓到的位置先用，等一下有更準的再換
  if (here) Object.assign(record, spot(here));
  const saved = changeRecords((all) => [record, ...all]);
  records = saved ?? [record, ...records];
  if (!saved) toast('這個瀏覽器不讓我存東西，關掉這一頁就會忘記。先截圖。');
  shown = record;
  if (pendingPhoto) { const photo = pendingPhoto; pendingPhoto = null; void keepPhoto(record.id, photo); }
  sample(record.id);
  say(label ? `記好了，${label}` : '記好了');
  void (async () => {
    busy = true;
    root.dataset.busy = '';
    hint(`記好了，${formatClock(record.timestamp)}。`);
    await paintIt(new AbortController().signal);
    busy = false;
    delete root.dataset.busy;
    show('parked', record.id);
    flash();
  })();
}

const spot = (fix: Fix) => ({ lat: Number(fix.lat.toFixed(6)), lng: Number(fix.lng.toFixed(6)), accuracy: Math.round(fix.accuracy) });

/** 在背後抓位置。給了 id 就一路補進那筆紀錄 */
function sample(id?: string) {
  stopSampling();
  locating = 'sampling';
  let mine: Fix | null = null;
  stopSampling = sampleHere({
    onBetter(fix) {
      mine = here = fix;
      if (id) change(id, spot(fix));
      renderText();
    },
    onEnd(problem) {
      locating = problem ?? '';
      // 沒抓到新的，留著剛剛那個
      if (id && !mine && here) change(id, spot(here));
      renderText();
      if (id && !problem) startFollowing();
    },
  });
  renderText();
}

function change(id: string, patch: Partial<ParkingRecord>) {
  records = patchRecord(id, patch) ?? records.map((r) => (r.id === id ? { ...r, ...patch } : r));
  if (shown?.id === id) shown = records.find((r) => r.id === id) ?? { ...shown, ...patch };
}

go.addEventListener('click', () => park());
bay.addEventListener('pointerdown', () => takeOver());
// 抓著罐子拖到板子上，就是自己噴
const inBay = (event: PointerEvent) => { const r = bay.getBoundingClientRect(); return { x: event.clientX - r.left, y: event.clientY - r.top }; };
onDrag($('.go .tin'), {
  point: inBay,
  start: () => !busy,
  move(p) {
    if (!busy && Math.hypot(p.x - p.startX, p.y - p.startY) > 14) { hand = p; park(); }
    if (hand) hand = { x: p.x, y: p.y };
  },
  end() { hand = null; },
});

/* ---------------- 切換畫面 ---------------- */
function show(next: View, id?: string) {
  view = next;
  shown = id ? records.find((r) => r.id === id) ?? shown : null;
  root.dataset.view = next;
  setWalking(false);
  arrived = false;
  plate.el.hidden = next !== 'plate';
  for (const a of car.getAnimations()) a.cancel();
  for (const a of wet.getAnimations()) a.cancel();
  car.hidden = next === 'away' || next === 'past';
  closeMap();
  closeSlips();
  // 下面有沒有舊車位會改變這一格的高度，要先放
  renderRow();
  layout();
  renderText();
  void renderPhoto();
  if (next === 'parked' || next === 'past') void alreadyAllowed().then((yes) => { if (yes && view === next) startFollowing(); });
  else stopFollowing();
  document.title = next === 'parked' && shown?.label ? `${shown.label}｜車停這裡` : title;
}
const title = document.title;

function freshPlate() {
  plate.open();
  plate.set(parseDial(lastLabel()), true);
  show('plate');
}

button('leave').addEventListener('click', async () => {
  if (busy || !shown) return;
  const { id } = shown;
  busy = true;
  root.dataset.driving = '';
  setWalking(false);
  change(id, { leftAt: Date.now() });
  await driveOff(new AbortController().signal);
  busy = false;
  delete root.dataset.driving;
  show('away', id);
  if (shown) say(`${shown.label || '車位'}空出來了`);
});
button('stay').addEventListener('click', () => {
  if (!shown) return;
  change(shown.id, { leftAt: null });
  show('parked', shown.id);
});
button('again').addEventListener('click', () => { freshPlate(); void plateDown(); });
button('back').addEventListener('click', () => home());

function home() {
  const now = parkedNow(records, Date.now());
  if (now) show('parked', now.id);
  else freshPlate();
}

/* ---------------- 字 ---------------- */
const hintEl = $('.hint');
let hintText: string | null = null;
function hint(text: string | null) { hintText = text; hintEl.textContent = text ?? plateHint(); }

function plateHint(): string {
  const last = lastLabel();
  if (pendingPhoto) return '柱子拍好了，按下去一起記。';
  if (locating === 'denied') return '沒有給位置，那就認這行字。';
  if (locating === 'nosignal' || locating === 'unsupported') return '這裡收不到 GPS，把字轉好就行。';
  if (here && here.accuracy > POOR_ACCURACY_M) return `GPS 在這裡不準（誤差\u00a0${Math.round(here.accuracy)}\u00a0公尺），認字比較可靠。`;
  if (here) return `位置抓到了，誤差\u00a0${Math.round(here.accuracy)}\u00a0公尺。`;
  if (last && plate.label === last) return plate.typed ? `上次停 ${last}。一樣就直接按。` : `上次停 ${last}，轉一轉再按。`;
  return '轉到你的車位，按一下噴在地上。';
}

const when = (t: number) => {
  const day = formatDateHeading(t, Date.now());
  return `${day === '今天' ? '' : `${day} `}${formatClock(t)}`;
};

function renderText() {
  if (view === 'plate') {
    button('dial').hidden = !plate.typed;
    if (!demo && !busy) hint(null);
    return;
  }
  if (!shown) return;
  const now = Date.now();
  const end = shown.leftAt ?? (view === 'parked' ? now : null);
  const stay = $('.stay');
  if (view === 'parked') stay.innerHTML = now - shown.timestamp < 60_000 ? '<em>剛停好</em>' : stayParts(now - shown.timestamp).map(([n, unit]) => `<b>${n}</b>${unit}`).join('');
  else if (view === 'away') stay.innerHTML = `<em>${end && end - shown.timestamp > 60_000 ? `停了 ${stayText(end - shown.timestamp)}` : '開走了'}</em>`;
  else stay.innerHTML = `<em>${formatDateHeading(shown.timestamp, now)}</em>`;

  const { rate, step = 30 } = shown;
  const fee = rate && end ? parkingFee(end - shown.timestamp, rate, step) : null;
  const since = `${view === 'past' ? formatClock(shown.timestamp) : when(shown.timestamp)} 停的`;
  const stayed = view === 'past' && shown.leftAt && `停了 ${stayText(shown.leftAt - shown.timestamp)}`;
  $('.since').textContent = [since, stayed, view !== 'parked' && fee && `大約 ${fee.now} 元`].filter(Boolean).join('，');
  const money = button('fee');
  money.hidden = view !== 'parked';
  money.innerHTML = fee ? `<b>${fee.now}</b> 元<small>再 ${Math.max(1, Math.ceil(fee.left / 60_000))} 分跳 ${fee.next}</small>` : '算停車費';
  money.toggleAttribute('data-fee', !!fee);
  button('photo2').textContent = shown.photo ? '重拍' : '拍柱子';
  renderGuide();
}

/* ---------------- 走回去 ---------------- */
const walk = button('walk');
let stopFollow: (() => void) | null = null;
let stopCompass = () => {};
let release = () => {};
let beepTimer = 0;
let arrowAt = 0, arrowRaf = 0;
let walkHeading = createWalkHeading();
let theMap: ReturnType<typeof import('./_map').openMap> | null = null;

function startFollowing() {
  if (stopFollow || !shown || !placeOf(shown)) return;
  stopFollow = followMe((fix) => {
    me = fix;
    myProblem = null;
    const way = walkHeading(fix);
    if (way !== null && facing?.from !== 'compass') facing = { degrees: way, from: 'walk' };
    theMap?.me(fix);
    renderGuide();
  }, (problem) => { myProblem = problem; renderGuide(); });
  renderGuide();
}
function stopFollowing() {
  stopFollow?.();
  stopFollow = null;
  me = null;
  facing = null;
  myProblem = null;
  walkHeading = createWalkHeading();
}

function guide() {
  const target = shown && placeOf(shown);
  if (!target || !me) return null;
  const meters = haversineDistance(me, target);
  const way = bearing(me, target);
  return { target, meters, way, near: arrivedWithin(target.accuracy, me.accuracy) };
}

function renderGuide() {
  if (view === 'plate' || !shown) return;
  const target = placeOf(shown);
  const g = guide();
  const far = $('.far'), how = $('.how');
  walk.hidden = view === 'away';
  // 沒寫字、沒照片又沒位置，回來什麼都認不到：這顆按鈕改成請他寫
  const lost = !target && !shown.label && !shown.photo;
  walk.disabled = !target && !lost;
  walk.setAttribute('aria-pressed', String(walking));
  const near = !!g && g.meters <= g.near;
  walk.toggleAttribute('data-guiding', !!g && !near);
  walk.toggleAttribute('data-near', near);
  const show = (big: string, small: string) => { far.textContent = big; how.textContent = small; };

  if (lost) show('寫一下停哪', locating === 'sampling' ? '位置還在抓，地下室可能抓不到。' : '沒有字也沒有位置，回來會找不到。');
  else if (!target) show(shown.label ? '認字就好' : '認照片就好', locating === 'sampling' ? '位置在背後抓，不用等。' : locating === 'denied' ? '沒有給位置，所以沒有箭頭。' : '停的時候收不到 GPS，沒有箭頭。');
  else if (!g) show('帶我走回去', myProblem === 'denied' ? '你沒有給位置，去瀏覽器的網站設定打開。' : myProblem ? '抓不到你在哪，走到空曠一點的地方。' : stopFollow ? '在找你在哪…' : `停的時候誤差 ${Math.round(target.accuracy)} 公尺。`);
  else if (g.meters <= g.near) {
    // 剛停好的人就站在車旁邊，不用告訴他車在旁邊
    if (Date.now() - shown.timestamp < 180_000 && !walking) show('位置記好了', `誤差 ${Math.round(target.accuracy)} 公尺。回來按這裡，帶你走。`);
    else show('就在旁邊', '抬頭找。');
  }
  else {
    const rough = target.accuracy > POOR_ACCURACY_M || g.meters < target.accuracy ? 'GPS 不準，參考就好。' : me!.accuracy > POOR_ACCURACY_M ? '你這邊 GPS 不準，參考就好。' : '';
    const wind = `往${windName(g.way)}`;
    show(formatDistance(g.meters), rough || (walking ? (facing ? '越近叫越快。' : `${wind}，上面是北。`) : `${wind}。按一下帶你走。`));
  }

  if (near && !arrived && walking) {
    arrived = true;
    flash();
    navigator.vibrate?.([60, 80, 60]);
    say('到了，車就在旁邊');
  } else if (g && g.meters > g.near * 1.7) arrived = false;
  if (g) aimArrow(g.way - (facing?.degrees ?? 0));
  if (arrow.clientWidth && arrow.width !== Math.round(arrow.clientWidth * place.k)) drawArrow();
}

function aimArrow(to: number) {
  cancelAnimationFrame(arrowRaf);
  const step = () => {
    const left = turn(arrowAt, to);
    arrowAt += still ? left : left * 0.16;
    arrow.style.rotate = `${arrowAt}deg`;
    if (Math.abs(left) > 0.4) arrowRaf = requestAnimationFrame(step);
  };
  step();
}

function radar() {
  clearTimeout(beepTimer);
  if (!walking) return;
  const g = guide();
  if (g && g.meters > g.near && !document.hidden) {
    const close = clamp(1 - g.meters / 80, 0, 1);
    noise.radar(close);
    arrow.animate([{ scale: 1.09, filter: 'brightness(1.35)' }, { scale: 1, filter: 'none' }], { duration: 160 });
  }
  beepTimer = window.setTimeout(radar, g ? beepGap(g.meters) : 800);
}

function setWalking(on: boolean) {
  if (walking === on) return;
  walking = on;
  root.toggleAttribute('data-walking', on);
  clearTimeout(beepTimer);
  stopCompass();
  release();
  stopCompass = release = () => {};
  if (on) {
    // iPhone 的指南針一定要在這一下點擊裡面問
    stopCompass = startCompass((degrees) => {
      facing = { degrees, from: 'compass' };
      const g = guide();
      if (g) aimArrow(g.way - degrees);
    });
    release = keepAwake();
    startFollowing();
    radar();
  } else if (facing?.from === 'compass') facing = null;
  if (place) { layout(); renderText(); }
}
walk.addEventListener('click', () => {
  noise.press();
  if (shown && !placeOf(shown)) openTyping();
  else setWalking(!walking);
});

/* ---------------- 地圖 ---------------- */
const mapBox = $('.mapbox');
let mapTurn = 0;
function closeMap() {
  mapTurn++;
  theMap?.close();
  theMap = null;
  mapBox.hidden = true;
  button('map').setAttribute('aria-expanded', 'false');
}
button('map').addEventListener('click', async () => {
  if (!mapBox.hidden) return closeMap();
  const target = shown && placeOf(shown);
  if (!target) return toast('這一筆沒有座標，地圖不知道要畫哪裡。');
  const mine = ++mapTurn;
  mapBox.hidden = false;
  button('map').setAttribute('aria-expanded', 'true');
  $('.coords').textContent = formatCoords(target);
  $<HTMLAnchorElement>('.gsearch').href = googleMapsSearchUrl(target);
  $<HTMLAnchorElement>('.gwalk').href = googleMapsWalkUrl(target);
  $('.tiles').textContent = '地圖圖磚由 CARTO 提供，這一塊會連到他們的伺服器。';
  mapBox.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  const { openMap } = await import('./_map');
  if (mine !== mapTurn) return;
  $('.map').replaceChildren();
  theMap = openMap($('.map'), target, (ok) => {
    if (!ok) $('.tiles').textContent = '圖磚沒有載到，只剩遠近圈。圈上寫著離車幾公尺，上面是北。';
  });
  if (me) theMap.me(me);
  else startFollowing();
});
copyButton(button('coords'), () => { const target = shown && placeOf(shown); return target ? formatCoords(target) : ''; });

/* ---------------- 改字、停車費 ---------------- */
const typing = $<HTMLFormElement>('.typing'), typeInput = $<HTMLInputElement>('.typing input');
const feeForm = $<HTMLFormElement>('.feeing');
function closeSlips() { typing.hidden = feeForm.hidden = true; delete root.dataset.slip; }
function openSlip(form: HTMLFormElement) {
  closeSlips();
  form.hidden = false;
  root.dataset.slip = '';
}
function openTyping(first = '') {
  takeOver();
  openSlip(typing);
  typeInput.value = first || (view === 'plate' ? plate.label : shown?.label ?? '');
  typeInput.focus();
  if (first) typed();
  else typeInput.select();
}
/** 邊打邊變：拼得出來就用轉的，拼不出來就換成整塊的字模 */
function typed() {
  const label = cleanLabel(typeInput.value);
  if (view === 'plate') plate.set(parseDial(label));
  else if (shown) { shown = { ...shown, label }; layout(); }
}
typeInput.addEventListener('input', (event) => { if (!(event as InputEvent).isComposing) typed(); });
typeInput.addEventListener('compositionend', () => setTimeout(typed));
typing.addEventListener('submit', (event) => {
  event.preventDefault();
  typed();
  if (view !== 'plate' && shown) { change(shown.id, { label: cleanLabel(typeInput.value) }); renderRow(); document.title = shown.label && view === 'parked' ? `${shown.label}｜車停這裡` : title; }
  typeInput.blur();
  closeSlips();
  layout();
  renderText();
});
typing.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (view !== 'plate' && shown) shown = records.find((r) => r.id === shown!.id) ?? shown;
  closeSlips();
  layout();
});
button('dial').addEventListener('click', () => { plate.set(emptyDial()); noise.clamp(); renderText(); });
button('type').addEventListener('click', () => openTyping());
button('edit').addEventListener('click', () => openTyping());
// 直接打字也行
addEventListener('keydown', (event) => {
  if (view !== 'plate' || busy || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || !/^[a-z0-9]$/i.test(event.key)) return;
  if ((event.target as HTMLElement).closest?.('input, textarea, [contenteditable], dialog')) return;
  if (document.querySelector('dialog[open]')) return;
  event.preventDefault();
  openTyping(event.key.toUpperCase());
});

const rateInput = $<HTMLInputElement>('.feeing input'), stepInput = $<HTMLSelectElement>('.feeing select');
button('fee').addEventListener('click', () => {
  openSlip(feeForm);
  rateInput.value = String(shown?.rate ?? prefs.rate ?? '');
  stepInput.value = String(shown?.step ?? prefs.step ?? 30);
  rateInput.focus();
  rateInput.select();
});
feeForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const rate = Number(rateInput.value.normalize('NFKC').replace(/[^\d.]/g, ''));
  const step = stepInput.value === '60' ? 60 : 30;
  if (shown) {
    if (rate > 0 && rate < 10_000) {
      change(shown.id, { rate, step });
      Object.assign(prefs, { rate, step });
      write(PREFS, prefs);
    } else change(shown.id, { rate: undefined, step: undefined });
  }
  closeSlips();
  renderText();
});

/* ---------------- 柱子的照片 ---------------- */
const intake = createIntake({
  tool: 'parking',
  accept: 'image/*',
  onFiles: ([file]) => void takePhoto(file),
  onReject: () => toast('這裡只收照片。'),
});
for (const name of ['photo', 'photo2']) button(name).addEventListener('click', () => { takeOver(); intake.pick(); });

async function takePhoto(file: File) {
  let small: Blob;
  try { small = await shrink(file); } catch { return toast('這張照片打不開，換一張試試。'); }
  if (view === 'plate') {
    pendingPhoto = small;
    await renderPhoto();
    renderText();
  } else if (shown) await keepPhoto(shown.id, small);
}
async function keepPhoto(id: string, photo: Blob) {
  try {
    await putPhoto(id, photo);
    change(id, { photo: true });
  } catch (error) {
    console.warn('照片存不進去', error);
    return toast('照片存不進去，可能是空間滿了。');
  }
  await renderPhoto();
  if (!busy) { layout(); renderText(); }
}
let photoTurn = 0;
async function renderPhoto() {
  const mine = ++photoTurn;
  const blob = view === 'plate' ? pendingPhoto : shown?.photo ? await getPhoto(shown.id).catch(() => null) : null;
  if (mine !== photoTurn) return;
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  photoUrl = blob ? URL.createObjectURL(blob) : '';
  pillar.hidden = !blob;
  if (blob) pillar.querySelector('img')!.src = photoUrl;
}
const big = $<HTMLDialogElement>('dialog');
pillar.addEventListener('click', () => { big.querySelector('img')!.src = photoUrl; big.showModal(); });
big.addEventListener('click', () => big.close());

/* ---------------- 傳給別人、刪掉 ---------------- */
button('share').addEventListener('click', async () => {
  if (!shown) return;
  const target = placeOf(shown);
  const result = await share({ text: `車停在${shown.label ? ` ${shown.label}` : '這裡'}（${when(shown.timestamp)}）`, ...(target && { url: googleMapsSearchUrl(target) }) });
  if (result === 'copied') toast('複製好了，貼給他。');
  if (result === 'failed') toast('這個瀏覽器不給分享，也不給複製。');
});

const toastEl = $('.toast'), undoButton = button('undo');
let toastTimer = 0;
let undo: (() => void) | null = null;
let settle: (() => void) | null = null;
function toast(text: string, onUndo?: () => void, onSettle?: () => void) {
  settle?.();
  toastEl.querySelector('span')!.textContent = text;
  undo = onUndo ?? null;
  settle = onSettle ?? null;
  undoButton.hidden = !onUndo;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, onUndo ? 8000 : 4500);
}
function hideToast() { toastEl.hidden = true; settle?.(); undo = settle = null; }
undoButton.addEventListener('click', () => { const back = undo; settle = null; hideToast(); back?.(); });

function erase(ids: string[], text: string) {
  const gone = records.filter((r) => ids.includes(r.id));
  records = changeRecords((all) => all.filter((r) => !ids.includes(r.id))) ?? records.filter((r) => !ids.includes(r.id));
  toast(text, () => {
    records = changeRecords((all) => [...all, ...gone]) ?? [...records, ...gone];
    renderRow();
    if (gone.length === 1) show('past', gone[0].id);
  }, () => { for (const r of gone) if (r.photo) void dropPhoto(r.id).catch(() => {}); });
}
button('erase').addEventListener('click', () => {
  if (!shown) return;
  const { id, label } = shown;
  erase([id], `塗掉了${label ? ` ${label}` : ''}。`);
  home();
});
button('erase-all').addEventListener('click', () => {
  const parked = parkedNow(records, Date.now())?.id;
  const ids = records.filter((r) => r.id !== parked).map((r) => r.id);
  erase(ids, `${ids.length} 格都塗掉了。`);
  home();
});

/* ---------------- 停過的那幾排 ---------------- */
const row = $('.row'), slots = $('.slots');
const seen = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) { seen.unobserve(entry.target); drawSlot(entry.target as HTMLElement); }
}, { rootMargin: '300px' });

function drawSlot(el: HTMLElement) {
  const r = records.find((x) => x.id === el.dataset.id);
  if (!r) return;
  const c = el.querySelector('canvas')!;
  const w = c.clientWidth, h = c.clientHeight, k = Math.min(2, devicePixelRatio || 1);
  if (!w || !h) return;
  c.width = w * k; c.height = h * k;
  const seed = [...r.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7);
  paintCells(c.getContext('2d')! as Ctx, c.width, c.height, cellsOf(r.label, { x: 14, y: 16, w: w - 28, h: h - 26 }), { scale: k, wear: wearOf(r) * 0.9, shift: seed });
}

function renderRow() {
  const parked = parkedNow(records, Date.now())?.id;
  const past = records.filter((r) => r.id !== parked);
  row.hidden = !past.length;
  root.toggleAttribute('data-past', !!past.length);
  $('.count').textContent = String(past.length);
  slots.replaceChildren(...past.map((r) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.dataset.id = r.id;
    el.toggleAttribute('data-open', view === 'past' && shown?.id === r.id);
    const time = document.createElement('span');
    // 格子窄，星期幾點進去再看
    time.textContent = when(r.timestamp).replace(/（.*?）/, '');
    const stay = document.createElement('small');
    stay.textContent = r.leftAt ? `停 ${stayText(r.leftAt - r.timestamp)}` : ' ';
    const name = document.createElement('b');
    name.className = 'sr';
    name.textContent = `${r.label || '沒寫'}，`;
    el.append(document.createElement('canvas'), name, time, stay);
    el.addEventListener('click', () => {
      if (busy) return;
      takeOver();
      show('past', r.id);
      bay.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    });
    seen.observe(el);
    return el;
  }));
  // 沒停過的格子也把線畫滿，這裡是停車場
  const across = getComputedStyle(slots).gridTemplateColumns.split(' ').length;
  for (let i = past.length; past.length && i % across; i++) slots.append(document.createElement('i'));
}

/* ---------------- 開場 ---------------- */
mountMuteButton($<HTMLButtonElement>('.mute'));

/** 柏油是現場生的，不用下載圖 */
asphaltTile(Math.round(320 * Math.min(2, devicePixelRatio || 1)), Math.min(2, devicePixelRatio || 1)).toBlob((blob) => {
  if (blob) root.style.setProperty('--asphalt', `url(${URL.createObjectURL(blob)}) 0 0 / 320px`);
});

const fonts = Promise.all([document.fonts.load("800 100px 'Road'", 'B2'), document.fonts.load("900 100px 'Road Han'", '樓區')]).catch(() => []);
let started = false;
function start() {
  if (started) return;
  started = true;
  forgetLetters();
  const parked = parkedNow(records, Date.now());
  if (parked) { show('parked', parked.id); flash(); }
  else {
    freshPlate();
    // 從來沒停過的人才需要看示範；停過的一打開就要能轉
    if (!records.length && !still) void runDemo();
    void alreadyAllowed().then((yes) => { if (yes && view === 'plate' && !busy) sample(); });
  }
  root.dataset.ready = '';
}
void Promise.race([fonts, pause(900)]).then(start);
void fonts.then(() => { forgetLetters(); plate.refresh(); if (started && !demo && !busy) { layout(); renderRow(); } });
void photoIds().then((ids) => { for (const id of ids) if (!records.some((r) => r.id === id)) void dropPhoto(String(id)); }).catch(() => {});

new ResizeObserver(() => {
  if (!started || busy) return;
  const wider = bay.clientWidth !== place.W;
  if (!wider && bay.clientHeight === place.H) return;
  // 手機捲動時網址列縮放只改高度，示範不用中斷
  if (demo && !wider) return;
  takeOver();
  layout();
  if (wider) renderRow();
}).observe(bay);

setInterval(() => { if (!document.hidden) renderText(); }, 5000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  renderText();
  if (walking) radar();
});
// 另一個分頁改了紀錄
addEventListener('storage', (event) => {
  if (event.key !== 'wemee_parking_records' || busy || demo) return;
  records = loadRecords();
  if (view === 'past' || view === 'away') renderRow();
  else home();
});

debug({
  state: () => ({ view, shown, records, me, facing, walking, arrived, demo: !!demo, busy, place }),
  park, home, takeOver, plate, flash,
  face: (degrees: number) => { facing = { degrees, from: 'compass' }; renderGuide(); },
});
