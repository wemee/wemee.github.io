/**
 * 找車。第一眼是地圖：哪條路、哪棟建築前面；旁邊是最近停過的 10 格。
 * 會來這一頁的人不趕時間，柏油、車、噴在地上的字都放這裡。
 */
import { say } from '@/components/tools/shared';
import { debug } from '@/lib/kit/debug';
import { keepAwake } from '@/lib/kit/fullscreen';
import { clamp, reducedMotion } from '@/lib/kit/juice';
import { share } from '@/lib/kit/share';
import { mountMuteButton } from '@/lib/kit/sound';
import { read, write } from '@/lib/kit/store';
import { arrowPath } from '@/lib/parking/art/arrow';
import { CAR_LENGTH, drawCar, drawCarShadow } from '@/lib/parking/art/car';
import { asphaltTile, paint, paintCells } from '@/lib/parking/art/ground';
import { advance, canvas as makeCanvas, forgetLetters, type Ctx } from '@/lib/parking/art/letters';
import { startCompass } from '@/lib/parking/compass';
import { parkingFee, stayText } from '@/lib/parking/fee';
import { formatClock, formatDateHeading, formatDistance, googleMapsSearchUrl, googleMapsWalkUrl, googleStreetViewUrl, haversineDistance, latestCar, placeOf, POOR_ACCURACY_M, type ParkingRecord } from '@/lib/parking/geo';
import { cleanLabel, floorOf } from '@/lib/parking/label';
import { layoutLabel, type Box } from '@/lib/parking/layout';
import { followMe, type LocateProblem } from '@/lib/parking/locate';
import * as noise from '@/lib/parking/noises';
import { markFinding, RATE_KEY } from '@/lib/parking/quick';
import { changeRecords, loadRecords, patchRecord, STORAGE_KEY } from '@/lib/parking/store';
import { closeness } from '@/lib/parking/trust';
import { beepGap, bearing, createWalkHeading, turn, windName, type Fix } from '@/lib/parking/wayfind';
import type { openMap } from './_map';

const root = document.querySelector<HTMLElement>('#find')!;
const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
const button = (name: string) => $<HTMLButtonElement>(`[data-do="${name}"]`);
const still = reducedMotion();
const K = Math.min(2, devicePixelRatio || 1);
/** 旁邊放幾格 */
const SLOTS = 10;
/** 剛才打開時順手記的那筆，多久以內還問他是不是剛停好 */
const JUST_NOW_MS = 10 * 60_000;

let records = loadRecords();
let shown: ParkingRecord | null = null;
/** 他自己點了哪一格；沒點過就跟著最近一筆 */
let picked = false;

const isJustNow = (r: ParkingRecord) => !!r.passing && Date.now() - r.timestamp < JUST_NOW_MS;
const fit = (c: HTMLCanvasElement, w: number, h: number) => {
  c.width = Math.round(w * K);
  c.height = Math.round(h * K);
  c.style.width = `${w}px`;
  c.style.height = `${h}px`;
  return c.getContext('2d')! as Ctx;
};
const when = (t: number) => {
  const day = formatDateHeading(t, Date.now());
  return `${day === '今天' ? '' : `${day} `}${formatClock(t)}`;
};
/** 地上噴什麼：他寫的字，沒寫就是幾點停的 */
const paintedOn = (r: ParkingRecord) => r.label || formatClock(r.timestamp);
const cellsOf = (text: string, box: Box) => layoutLabel(text, box, advance, floorOf(text));
/** 越久越磨，但再久都認得出來 */
const wearOf = (r: ParkingRecord) => clamp(0.1 + Math.log10(1 + Math.max(0, Date.now() - r.timestamp) / 86_400_000) * 0.3, 0, 0.75);

/* ---------------- 地圖；沒有座標的，地圖那一塊就是地上的字 ---------------- */
const mapEl = $('.map'), ground = $<HTMLCanvasElement>('.ground'), tilesNote = $('.tiles');
let map: ReturnType<typeof openMap> | null = null;

function carIcon() {
  const width = 34, pad = 10, long = width * CAR_LENGTH;
  const c = makeCanvas(1, 1);
  const g = fit(c, width + pad * 2, long + pad * 2);
  g.translate((width / 2 + pad) * K, (long + pad) * K);
  drawCarShadow(g, width * K, 8 * K);
  drawCar(g, width * K);
  return c;
}

async function renderPlace() {
  const place = shown && placeOf(shown);
  mapEl.hidden = !place;
  ground.hidden = !!place;
  if (!place) return drawGround();
  if (!map) {
    const { openMap } = await import('./_map');
    map ??= openMap(mapEl, carIcon(), (ok) => { tilesNote.hidden = ok; });
  }
  const now = shown && placeOf(shown);
  if (!now) return;
  map.show(now);
  pointMe();
}
function pointMe(close = false) {
  const g = guide();
  map?.here(g ? me : null, g?.meters, close);
}
function drawGround() {
  const box = $('.where'), w = box.clientWidth, h = box.clientHeight;
  if (!shown || !w || !h) return;
  const g = fit(ground, w, h);
  paintCells(g, ground.width, ground.height, cellsOf(paintedOn(shown), { x: 28, y: 30, w: w - 56, h: h - 60 }), { scale: K, wear: wearOf(shown) });
}

/* ---------------- 我在哪、往哪走 ---------------- */
const arrow = $<HTMLCanvasElement>('.arrow'), walk = button('walk');
let me: Fix | null = null;
let problem: LocateProblem | null = null;
let stopFollow = () => {};
let facing: { degrees: number; from: 'compass' | 'walk' } | null = null;
let walkHeading = createWalkHeading();
let walking = false, arrived = false;
let stopCompass = () => {}, release = () => {};
let beepTimer = 0, arrowAt = 0, arrowRaf = 0;

function follow() {
  stopFollow();
  stopFollow = followMe((fix) => {
    me = fix;
    problem = null;
    const way = walkHeading(fix);
    if (way !== null && facing?.from !== 'compass') facing = { degrees: way, from: 'walk' };
    renderGuide();
    pointMe();
  }, (p) => { problem = p; renderGuide(); });
}
function guide() {
  const target = shown && placeOf(shown);
  if (!target || !me) return null;
  const meters = haversineDistance(me, target);
  return { target, meters, way: bearing(me, target), zone: closeness(meters, target.accuracy, me.accuracy) };
}

function renderGuide() {
  if (!shown) return;
  const target = placeOf(shown), g = guide(), { label } = shown;
  const rough = !!target && target.accuracy > POOR_ACCURACY_M;
  const blur = target && `誤差 ${Math.round(target.accuracy)} 公尺`;
  const put = (big: string, small: string) => { $('.far').textContent = big; $('.how').textContent = small; };

  if (!target) put(label ? '只有這行字' : '沒有位置', label ? '那次收不到 GPS，沒有地圖。' : '那次還沒抓到就關掉了，或是收不到 GPS。看看前後幾格。');
  else if (!g) put(problem ? '不知道你在哪' : '在找你在哪', problem === 'denied' ? '你沒有給位置，不過車的位置在地圖上。' : problem ? '這裡收不到 GPS，走到空曠一點的地方。' : `車的位置${blur}。`);
  else if (g.zone === 'here') put('就在旁邊', '抬頭找。');
  else if (g.zone === 'around') put('就在這一帶', rough ? `停的時候 GPS 不準，${blur}。` : `你這邊 GPS 不準，誤差 ${Math.round(me!.accuracy)} 公尺。`);
  else put(formatDistance(g.meters), `往${windName(g.way)}，${walking ? (facing ? '越近叫越快。' : '箭頭以上面為北。') : `${blur}。`}`);

  arrow.hidden = g?.zone !== 'away';
  root.toggleAttribute('data-near', g?.zone === 'here');
  walk.hidden = !target;
  walk.textContent = walking ? '不用帶了' : '帶我走回去';
  walk.setAttribute('aria-pressed', String(walking));
  // 沒在帶路的時候跟地圖一樣，上面是北；帶路才跟著人轉
  if (g) aimArrow(g.way - (walking && facing ? facing.degrees : 0));
  if (g?.zone === 'here' && walking && !arrived) {
    arrived = true;
    noise.lock();
    navigator.vibrate?.([60, 80, 60]);
    say('到了，車就在旁邊');
    setWalking(false);
  } else if (g && g.meters > 34) arrived = false;
}

function drawArrow() {
  const size = 92, g = fit(arrow, size * 0.7, size);
  paint(g, arrow.width, arrow.height, { scale: K, wear: 0.1, color: '#ffc61a' }, (p) => { p.fillStyle = '#fff'; p.fill(arrowPath(arrow.width, arrow.height)); });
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
  if (g?.zone === 'away' && !document.hidden) {
    noise.radar(clamp(1 - g.meters / 80, 0, 1));
    arrow.animate([{ scale: 1.09, filter: 'brightness(1.35)' }, { scale: 1, filter: 'none' }], { duration: 160 });
  }
  beepTimer = window.setTimeout(radar, g?.zone === 'away' ? beepGap(g.meters) : 800);
}
function setWalking(on: boolean) {
  if (walking === on) return;
  walking = on;
  clearTimeout(beepTimer);
  stopCompass(); release();
  stopCompass = release = () => {};
  if (on) {
    // iPhone 的指南針一定要在這一下點擊裡面問
    stopCompass = startCompass((degrees) => {
      facing = { degrees, from: 'compass' };
      const g = guide();
      if (g) aimArrow(g.way - degrees);
    });
    release = keepAwake();
    arrived = false;
    pointMe(true);
    radar();
  } else if (facing?.from === 'compass') facing = null;
  renderGuide();
}
walk.addEventListener('click', () => { noise.press(); setWalking(!walking); });

/* ---------------- 畫面 ---------------- */
function show(id: string | undefined) {
  shown = records.find((r) => r.id === id) ?? latestCar(records) ?? records[0] ?? null;
  root.toggleAttribute('data-empty', !shown);
  setWalking(false);
  closeSlips();
  renderRow();
  renderText();
  if (!shown) return;
  const place = placeOf(shown);
  for (const [name, url] of [['street', googleStreetViewUrl], ['gwalk', googleMapsWalkUrl]] as const) {
    const a = $<HTMLAnchorElement>(`.${name}`);
    a.hidden = !place;
    if (place) a.href = url(place);
  }
  void renderPlace();
}

function renderText() {
  if (!shown) return;
  const now = Date.now(), { label, rate, step = 30, passing } = shown;
  const stay = now - shown.timestamp;
  $('.stay').textContent = passing ? `${when(shown.timestamp)} 打開時在這裡` : `${when(shown.timestamp)} 停的${stay < 60_000 ? '' : `，${stayText(stay)}了`}`;
  $('.label').textContent = label;
  $('.label').hidden = !label || !placeOf(shown);
  const money = button('fee');
  if (rate && !passing) {
    const fee = parkingFee(now - shown.timestamp, rate, step);
    money.textContent = `大約 ${fee.now} 元，再 ${Math.max(1, Math.ceil(fee.left / 60_000))} 分跳 ${fee.next}`;
  } else money.textContent = '算停車費';
  button('edit').textContent = label ? '改字' : '寫字';
  const just = records.find(isJustNow);
  $('.oops').hidden = !just;
  if (just) $('.oops span').textContent = `剛才打開時（${formatClock(just.timestamp)}）自動記的那筆，沒有算成停車。`;
  renderGuide();
}

const slots = $('.slots');
function renderRow() {
  // 剛才打開時順手記的，上面那條已經在問了，不要排在車的前面
  const list = records.filter((r) => !isJustNow(r)).slice(0, SLOTS);
  slots.replaceChildren(...list.map((r) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.dataset.id = r.id;
    el.setAttribute('aria-pressed', String(r === shown));
    const c = document.createElement('canvas');
    const day = document.createElement('span');
    day.textContent = r.label ? when(r.timestamp).replace(/（.*?）/, '') : formatDateHeading(r.timestamp, Date.now()).replace(/（.*?）/, '');
    const note = document.createElement('small');
    note.textContent = r.passing ? '打開時在這' : placeOf(r) ? '' : '沒有位置';
    const name = document.createElement('b');
    name.className = 'sr';
    name.textContent = `${paintedOn(r)}，`;
    el.append(c, name, day, note);
    el.addEventListener('click', () => { noise.press(); picked = r.id !== latestCar(records)?.id; show(r.id); });
    return el;
  }));
  for (const el of slots.children) drawSlot(el as HTMLElement);
  const on = slots.querySelector<HTMLElement>('[aria-pressed=true]');
  if (on) slots.scrollTo({ left: on.offsetLeft - slots.clientWidth / 2 + on.clientWidth / 2 });
}
function drawSlot(el: HTMLElement) {
  const r = records.find((x) => x.id === el.dataset.id), c = el.querySelector('canvas')!;
  const w = c.clientWidth, h = c.clientHeight;
  if (!r || !w || !h) return;
  c.width = w * K; c.height = h * K;
  const seed = [...r.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7);
  paintCells(c.getContext('2d')! as Ctx, c.width, c.height, cellsOf(paintedOn(r), { x: 12, y: 12, w: w - 24, h: h - 20 }), { scale: K, wear: wearOf(r) * 0.9, shift: seed });
}

function change(patch: Partial<ParkingRecord>) {
  if (!shown) return;
  const { id } = shown;
  records = patchRecord(id, patch) ?? records.map((r) => (r.id === id ? { ...r, ...patch } : r));
  show(id);
}

/* ---------------- 按鈕 ---------------- */
button('oops').addEventListener('click', () => {
  const just = records.find(isJustNow);
  if (!just) return;
  records = patchRecord(just.id, { passing: undefined }) ?? records;
  picked = false;
  show(just.id);
});
// 他說停到新的地方了，就不是在找車；第一頁一打開就會記
$('.again').addEventListener('click', () => markFinding(0));

const typing = $<HTMLFormElement>('.typing'), typeInput = $<HTMLInputElement>('.typing input');
const feeing = $<HTMLFormElement>('.feeing'), rateInput = $<HTMLInputElement>('.feeing input'), stepInput = $<HTMLSelectElement>('.feeing select');
function closeSlips() { typing.hidden = feeing.hidden = true; }
button('edit').addEventListener('click', () => {
  const opening = typing.hidden;
  closeSlips();
  typing.hidden = !opening;
  typeInput.value = shown?.label ?? '';
  if (opening) typeInput.focus();
});
typing.addEventListener('submit', (event) => { event.preventDefault(); typeInput.blur(); change({ label: cleanLabel(typeInput.value) }); });

const prefs = read<{ rate?: number; step?: 30 | 60 }>(RATE_KEY, {}, (v) => v && typeof v === 'object');
button('fee').addEventListener('click', () => {
  const opening = feeing.hidden;
  closeSlips();
  feeing.hidden = !opening;
  rateInput.value = String(shown?.rate ?? prefs.rate ?? '');
  stepInput.value = String(shown?.step ?? prefs.step ?? 30);
  if (opening) rateInput.focus();
});
feeing.addEventListener('submit', (event) => {
  event.preventDefault();
  rateInput.blur();
  const rate = Number(rateInput.value.normalize('NFKC').replace(/[^\d.]/g, '')), step = stepInput.value === '60' ? 60 : 30;
  if (!(rate > 0 && rate < 10_000)) return change({ rate: undefined, step: undefined });
  Object.assign(prefs, { rate, step });
  write(RATE_KEY, prefs);
  change({ rate, step });
});

button('share').addEventListener('click', async () => {
  if (!shown) return;
  const place = placeOf(shown);
  const result = await share({ text: `車停在${shown.label ? ` ${shown.label}` : '這裡'}（${when(shown.timestamp)}）`, ...(place && { url: googleMapsSearchUrl(place) }) });
  if (result === 'copied') toast('複製好了，貼給他。');
  if (result === 'failed') toast('這個瀏覽器不給分享，也不給複製。');
});
button('erase').addEventListener('click', () => {
  if (!shown) return;
  const gone = shown;
  records = changeRecords((all) => all.filter((r) => r.id !== gone.id)) ?? records.filter((r) => r !== gone);
  picked = false;
  show(undefined);
  toast(`${paintedOn(gone)} 塗掉了。`, () => {
    records = changeRecords((all) => [...all, gone]) ?? [...records, gone].sort((a, b) => b.timestamp - a.timestamp);
    show(gone.id);
  });
});

const toastEl = $('.toast'), undo = button('undo');
let toastTimer = 0, onUndo: (() => void) | undefined;
function toast(text: string, back?: () => void) {
  toastEl.querySelector('span')!.textContent = text;
  onUndo = back;
  undo.hidden = !back;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, back ? 8000 : 4500);
}
undo.addEventListener('click', () => { toastEl.hidden = true; onUndo?.(); });

/* ---------------- 開場 ---------------- */
mountMuteButton($<HTMLButtonElement>('.mute'));
asphaltTile(Math.round(320 * K), K).toBlob((blob) => { if (blob) root.style.setProperty('--asphalt', `url(${URL.createObjectURL(blob)}) 0 0 / 320px`); });
drawArrow();
show(undefined);
if (shown) follow();
// 字型到了，地上的字重噴一次
void Promise.all([document.fonts.load("800 100px 'Road'", 'B2'), document.fonts.load("900 100px 'Road Han'", '樓區')]).catch(() => []).then(() => {
  forgetLetters();
  for (const el of slots.children) drawSlot(el as HTMLElement);
  if (!ground.hidden) drawGround();
});
let width = innerWidth;
addEventListener('resize', () => {
  if (width === innerWidth) return;
  width = innerWidth;
  for (const el of slots.children) drawSlot(el as HTMLElement);
  if (!ground.hidden) drawGround();
});

/** 這一頁開著就是在找車，這時候重開第一頁不會自動記 */
markFinding(Date.now());
setInterval(() => {
  if (document.hidden) return;
  markFinding(Date.now());
  // 我在哪也會過期：半天沒有新的，就不能繼續說還有幾公尺
  if (me && Date.now() - me.at > 45_000) { me = null; problem ??= 'nosignal'; follow(); pointMe(); }
  renderText();
}, 15_000);
function refresh() {
  const id = picked ? shown?.id : undefined;
  records = loadRecords();
  show(id);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  markFinding(Date.now());
  // 收進口袋的時候人動過
  if (me && Date.now() - me.at > 10_000) me = null;
  walkHeading = createWalkHeading();
  const wasWalking = walking;
  if (!wasWalking) refresh();
  if (shown) follow();
  if (wasWalking) radar();
});
addEventListener('storage', (event) => { if (event.key === STORAGE_KEY && !walking) refresh(); });

debug({ state: () => ({ shown, records, me, facing, walking, arrived }), show });
