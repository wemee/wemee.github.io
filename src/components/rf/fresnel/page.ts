/** 第 2 站：把山從側面切開。推山 → 捏電波 → 回到自己腳邊拔桿子 → 送到山屋 */
import { docked } from '../dock';
import { finish } from '../finish';
import { camX, camY, close, drawScene, mixCam, paperBox, stretch, tall, wide, type Cam, type Trace } from './scene';
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { onDrag } from '@/lib/kit/input';
import { clamp, damp, ease, lerp, reducedMotion } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { mountMuteButton, sound, type Voice } from '@/lib/kit/sound';
import { BANDS, cutTo, HANDS, hump, mastFor, measure, mhzForRadius, MHZ, POLES, radiusAt, shareOf, shareText, sightLine, TAIPEI_101_M, type Reading, type Setup } from '@/lib/rf/lessons/fresnel';
import { createAir } from '@/lib/rf/map/air';
import { drawBasemap } from '@/lib/rf/map/basemap';
import { iconSvg } from '@/lib/rf/map/icons';
import { PLACES } from '@/lib/rf/map/places';
import { LORA_MHZ } from '@/lib/rf/map/sight';
import { lessonOf } from '@/lib/rf/map/story';
import { trek } from '@/lib/rf/map/trek';
import { frame, toX, toY } from '@/lib/rf/map/view';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const still = reducedMotion();
const air = createAir();
const stage = $('.rf-stage');
const box = $('#cutaway');
const [you, hut, hill, pinch, mast, bubble] = ['#you', '#hut', '#hill', '#pinch', '#mast', '#bubble'].map((s) => $(s));
const [who, shareEl, lossEl, say, spoken, stretchEl] = ['#who', '#share', '#loss', '#say', '#spoken', '#stretch'].map((s) => $(s));
const [go, again] = [$<HTMLButtonElement>('#go'), $<HTMLButtonElement>('#again')];

/** push 推山；pull 拔桿子；sent 送到山屋了；gate 改切往登山口 */
type Mode = 'push' | 'pull' | 'sent' | 'gate';
const HUT_CUT = cutTo(PLACES.hut);
const GATE_CUT = cutTo(PLACES.trailhead);
const HILL = hump(HUT_CUT);
/** 山最高推到比視線高這麼多，u */
const HILL_TOP = 27;
const MAST = { min: 1.5, max: 9 };
const GATE_M = mastFor(GATE_CUT);
/** 把手掛在山尖下面，才看得到山尖離視線多遠，px */
const HANG = 54;

let mode: Mode = 'push';
let cut = HUT_CUT;
let setup: Setup = { ...POLES, peak: { ...HILL } };
let reading: Reading = measure(cut, setup);
let share = 1;
let time = 1.3;
let touched = false;
let held: 'hill' | 'pinch' | 'mast' | null = null;
let last: 'hill' | 'pinch' = 'hill';
/** 電已經被啃掉一大半了：可以往下走 */
let dimmed = false;
/** 親眼看過「線沒碰到，電已經少一大半」。手很快的人會一口氣甩過頭，沒看到就請他拉回來 */
let witnessed = false;
/** 電波往前長到哪 */
let grown = 1;
/** 剖面從山屋掃到登山口，0～1 */
let swing = 0;
let towers: { up: number; speed: number }[] | null = null;
let lit = 0;

const fit = fitCanvas(box, { onResize: () => resize() });
const door = $('#rf-finish');
/** 直排時，「下一課」的門疊在畫面左下角。解開過之後整個場景往上挪，人和山腳的把手才不會被門蓋住 */
const camFor = (m: Mode): Cam => {
  const height = fit.height - (docked() && !door.hidden ? 74 : 0);
  return m === 'pull' ? close(fit.width, height) : m === 'gate' ? tall(GATE_CUT, fit.width, height) : wide(HUT_CUT, fit.width, height);
};
const shot = { from: camFor('push'), to: camFor('push'), t: 1 };
let cam = shot.to;
function aim(m: Mode) {
  Object.assign(shot, { from: cam, to: camFor(m), t: still ? 1 : 0 });
}

// ───────── 記錄紙 ─────────
/** 手上那個東西去過哪一段高度 */
let range: [number, number] = [HILL.u, HILL.u];
/** 紙上留一條別的胖瘦來比：現在是 LoRa 就跟上一個捏過的比，不是就跟 LoRa 比，和旁白說的同一組 */
let other: number | null = null;
const rival = () => (Math.abs(setup.mhz - LORA_MHZ) > 1 ? LORA_MHZ : other);
let traces: Trace[] = [];
let stale = true;
const height = () => (mode === 'push' ? setup.peak!.u : setup.fromM);

function trace(mhz: number): Trace {
  const [lo, hi] = range;
  const n = Math.max(2, Math.min(140, Math.ceil((hi - lo) * cam.sy * 0.4)));
  const points = Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const u = lerp(lo, hi, i / n);
    const s = mode === 'push' ? { ...setup, mhz, peak: { d: HILL.d, u } } : { ...setup, mhz, fromM: u };
    return [u, shareOf(measure(cut, s).lossDb)];
  });
  const short = String(Math.round(mhz));
  return { name: bandOf(mhz)?.name ?? `${short} MHz`, short, points };
}

/** 換了數字之後：重算、記到紙上、改字 */
function change(next: Partial<Setup>) {
  const before = reading;
  setup = { ...setup, ...next };
  reading = measure(cut, setup);
  const h = height();
  range = [Math.min(range[0], h), Math.max(range[1], h)];
  stale = true;
  if (held) sounds(before);
  if (mode === 'push' && touched && reading.lossDb >= 6) {
    dimmed = true;
    if (reading.clear && !witnessed) {
      witnessed = true;
      complain();
    }
  }
  tell();
}

// ───────── 說的話 ─────────
const bandOf = (mhz: number) => BANDS.find((b) => Math.abs(b.mhz - mhz) < 1);
/** 捏瘦指的是捏到 Wi-Fi 這麼瘦 */
const THIN_MHZ = Math.max(...BANDS.map((b) => b.mhz));
/** 差不到這麼多，紙上的兩條線看起來就是同一條 */
const TELLING_DB = 1.5;
const meters = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const left = () => (reading.lossDb < 0.05 ? '一點都沒少' : `剩 ${shareText(reading.lossDb)}`);

function pushText(): string {
  const { clear, lossDb, tight } = reading;
  const gap = Math.max(1, Math.round(Math.abs(tight.gap)));
  if (last === 'pinch' && Math.abs(setup.mhz - LORA_MHZ) > 1) {
    const name = bandOf(setup.mhz)?.name ?? `${Math.round(setup.mhz)} MHz`;
    const lora = measure(cut, { ...setup, mhz: LORA_MHZ }).lossDb;
    const got = (who: string, loss: number) => `${who}${/\w$/.test(who) ? ' ' : ''}${loss < 0.05 ? '一點都沒少' : `剩 ${shareText(loss)}`}`;
    if (lora > 0.05 || lossDb > 0.05) {
      // 山尖貼著視線的時候胖瘦都一樣慘，這時候說誰贏是騙人的
      if (Math.min(lora, lossDb) > 3 && Math.abs(lora - lossDb) < TELLING_DB) return clear ? `縫只剩 ${gap} 公尺，胖瘦都過不去。山拉低一點再比。` : '剛好擋到，胖瘦差不多。山再推高一點，看誰會繞。';
      const versus = `${got(name, lossDb)}，${got('LoRa', lora)}。`;
      if (clear) return setup.mhz > LORA_MHZ ? `瘦的鑽得過去。${versus}` : `胖的老遠就被啃到。${versus}`;
      return setup.mhz > LORA_MHZ ? `擋住之後，瘦的比較慘。${versus}` : `擋住之後反過來，胖的比較會繞。${versus}`;
    }
    return setup.mhz > LORA_MHZ ? '頻率高，波短，就瘦。再把山推上來看看。' : '頻率低，波長，就胖。再把山推上來看看。';
  }
  if (!clear && !witnessed) return `擋住了，只${left()}。拉回來一點：線還沒碰到的時候，看右邊剩多少。`;
  if (!clear) return `現在山才擋到視線，高出 ${gap} 公尺。電早就只${left()}。`;
  if (lossDb < 0.05) return `山離視線 ${gap} 公尺，電一點都沒少。再推。`;
  return `線還沒碰到，差 ${gap} 公尺。電已經只${left()}。${dimmed && last === 'hill' ? dare() : ''}`;
}

/** 叫人去捏胖瘦之前先算過：捏瘦真的會好一點才叫他捏，不然先請他把山拉低 */
function dare() {
  if (setup.mhz >= THIN_MHZ) return '';
  const gain = reading.lossDb - measure(cut, { ...setup, mhz: THIN_MHZ }).lossDb;
  return gain < TELLING_DB ? '山拉低一點，再捏瘦看看。' : '捏瘦一點看看？';
}

const SAY: Record<Mode, () => string> = {
  push: () => (touched ? pushText() : '兩頭各立一根十公尺的桿子，看得到彼此。把中間那座小山往上推。'),
  pull: () => {
    if (reading.lossDb < 0.05) return `${meters(setup.fromM)} 公尺，腳邊的地啃不到了。放手。`;
    if (setup.fromM < 1.6) return `沒有桿子，用手拿著：${left()}。啃掉它的不是中間那座山，是你腳邊這塊地。`;
    return `桿子 ${meters(setup.fromM)} 公尺，${left()}。再拔高一點。`;
  },
  sent: () => (grown < 1 ? '……' : `一格山屋收到了。站高 ${meters(setup.fromM)} 公尺，腳邊的地就啃不到。`),
  gate: () => {
    if (!towers?.length) return `直接送登山口呢？擋路尖比視線高 ${Math.round(-measure(GATE_CUT, { ...HANDS, fromM: trek.recall('mast', 4) }).tight.gap)} 公尺。桿子再拔。`;
    if (setup.fromM < GATE_M) return `${['一', '兩', '三'][towers.length - 1]}座台北 101。`;
    return `要 ${Math.round(GATE_M).toLocaleString('en')} 公尺：三座台北 101 疊起來，還差 ${Math.round(GATE_M - 3 * TAIPEI_101_M)}。所以先送山屋，再請它往下傳。`;
  },
};

let aloud = 0;
function tell() {
  const text = shareText(reading.lossDb);
  const end = mode === 'gate' ? '登山口收到' : '山屋收到';
  who.textContent = end;
  shareEl.textContent = text;
  shareEl.classList.toggle('is-long', text.length > 4);
  lossEl.textContent = reading.lossDb < 0.05 ? '0 dB' : `−${reading.lossDb.toFixed(1)} dB`;
  lossEl.classList.toggle('is-nil', reading.lossDb < 0.05);
  const line = SAY[mode]();
  if (say.textContent !== line) say.textContent = line;
  const band = bandOf(setup.mhz);
  pinch.querySelector('.tag')!.innerHTML = `<b>${Math.round(setup.mhz).toLocaleString('en')}</b> MHz<small>${band?.name ?? '沒有人在用'}</small>`;
  mast.querySelector('.tag')!.textContent = `${meters(setup.fromM)} 公尺`;
  const aria = (el: HTMLElement, min: number, max: number, now: number, words: string) => {
    el.setAttribute('aria-valuemin', String(min));
    el.setAttribute('aria-valuemax', String(max));
    el.setAttribute('aria-valuenow', now.toFixed(1));
    el.setAttribute('aria-valuetext', words);
  };
  const gap = Math.round(sightLine(cut, setup, HILL.d) - (setup.peak?.u ?? 0));
  aria(hill, Math.round(HILL.u), HILL_TOP, setup.peak?.u ?? 0, `${gap >= 0 ? `比視線低 ${gap}` : `擋到視線，高出 ${-gap}`} 公尺，${end}${text}`);
  aria(pinch, MHZ.min, MHZ.max, setup.mhz, `${Math.round(setup.mhz)} MHz ${band?.name ?? ''}，${end}${text}`);
  aria(mast, MAST.min, MAST.max, setup.fromM, `${meters(setup.fromM)} 公尺，${end}${text}`);
  // 拖著的時候一直變，停下來才念
  clearTimeout(aloud);
  if (touched) aloud = window.setTimeout(() => (spoken.textContent = `${line}${end}${text}。`), 800);
  keys();
}

function keys() {
  go.hidden = !((mode === 'push' && dimmed) || (mode === 'sent' && grown >= 1));
  go.textContent = mode === 'push' ? '桿子收掉，用手拿' : '那登山口呢？';
  again.hidden = !((mode === 'sent' && grown >= 1) || (mode === 'gate' && setup.fromM >= GATE_M));
}

/** 山屋那頭的人忍不住了 */
let hush = 0;
function complain() {
  const lesson = lessonOf('fresnel');
  bubble.textContent = lesson.says;
  bubble.hidden = false;
  air.speak(lesson.sound, { pitch: lesson.pitch, gain: 0.4, onEnd: () => air.over() });
  clearTimeout(hush);
  hush = window.setTimeout(() => (bubble.hidden = true), 4200);
}

// ───────── 聲音：電波是一個長音，被啃掉就沉進沙沙聲裡 ─────────
let hum: Voice | null = null;
const pitch = () => 150 + 190 * Math.log2(setup.mhz / 72);
function hold(what: NonNullable<typeof held>) {
  held = what;
  const grip = $(`#${what}`);
  grip.classList.remove('is-calling');
  grip.classList.add('is-held');
  grip.querySelector('.tip')?.remove();
  if (!hum) hum = sound.tone({ freq: pitch(), type: 'triangle', hold: Infinity, attack: 0.08, gain: 0.0001 });
  sounds(reading);
}
function sounds(before: Reading) {
  const loud = shareOf(reading.lossDb) ** 0.42;
  hum?.glide(pitch(), 0.05);
  hum?.volume(0.13 * loud, 0.06);
  air.hiss(0.5 * (1 - loud));
  if (before.clear && !reading.clear) sound.thud();
  // 每多啃掉一公尺，咬一口
  else if (reading.lossDb > 0.05 && Math.floor(before.tight.gap) > Math.floor(reading.tight.gap)) {
    sound.noise({ release: 0.05, gain: 0.16, filter: { type: 'bandpass', freq: 520 + Math.random() * 300, q: 1.4 }, id: 'bite', gap: 45 });
  }
}
function letGo() {
  if (held) $(`#${held}`).classList.remove('is-held');
  held = null;
  hum?.stop(0.35);
  hum = null;
  air.hiss(0);
}

// ───────── 三個把手 ─────────
/** 第一次碰：示範停下來，紙換一張新的 */
function touch() {
  if (touched) return;
  touched = true;
  // 從山原本的高度寫起，兩種胖瘦才看得出從哪裡開始分開
  range = [HILL.u, setup.peak!.u];
  hill.classList.remove('is-calling');
}

function pushHill(u: number) {
  last = 'hill';
  change({ peak: { d: HILL.d, u: clamp(u, HILL.u, HILL_TOP) } });
}

/** 卡榫：真的有人用的頻段，手指靠近就吸過去 */
const PINCH_KM = HUT_CUT.km * 0.3;
function squeeze(radius: number) {
  const snap = BANDS.find((b) => Math.abs(radiusAt(HUT_CUT, b.mhz, PINCH_KM) - radius) * cam.sy < 7);
  const mhz = snap ? snap.mhz : clamp(mhzForRadius(HUT_CUT, PINCH_KM, Math.max(1, radius)), MHZ.min, MHZ.max);
  setBand(mhz);
}
function setBand(mhz: number) {
  const now = bandOf(mhz);
  if (now && Math.abs(setup.mhz - mhz) > 0.5) sound.click();
  if (now && mhz !== LORA_MHZ) other = mhz;
  last = 'pinch';
  // 手已經在捏了，山屋那句話不要再擋著頻率
  bubble.hidden = true;
  change({ mhz });
}
function pullMast(m: number) {
  change({ fromM: clamp(m, MAST.min, MAST.max) });
}

const grips = {
  hill: { el: hill, y: () => camY(cam, setup.peak!.u), set: (y: number) => pushHill((cam.y - y) / cam.sy) },
  pinch: {
    el: pinch,
    y: () => camY(cam, sightLine(cut, setup, PINCH_KM) + radiusAt(cut, setup.mhz, PINCH_KM)),
    set: (y: number) => squeeze((cam.y - y) / cam.sy - sightLine(cut, setup, PINCH_KM)),
  },
  mast: { el: mast, y: () => camY(cam, setup.fromM), set: (y: number) => pullMast((cam.y - y) / cam.sy) },
};
for (const [name, grip] of Object.entries(grips) as [keyof typeof grips, (typeof grips)['hill']][]) {
  let offset = 0;
  const point = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY - box.getBoundingClientRect().top });
  onDrag(grip.el, {
    point,
    start(p) {
      touch();
      offset = grip.y() - p.y;
      hold(name);
      tell();
    },
    move: (p) => held === name && grip.set(p.y + offset),
    end() {
      letGo();
      settle();
    },
  });
  grip.el.addEventListener('keydown', (e) => {
    const way = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (!way) return;
    e.preventDefault();
    touch();
    grip.el.querySelector('.tip')?.remove();
    grip.el.classList.remove('is-calling');
    if (name === 'hill') pushHill(setup.peak!.u + way);
    else if (name === 'mast') pullMast(setup.fromM + way * 0.25);
    else {
      // 往上是捏胖，頻率往下走
      const at = BANDS.findIndex((b) => b.mhz >= setup.mhz - 1);
      setBand(BANDS[clamp(at - Math.sign(way), 0, BANDS.length - 1)].mhz);
    }
    clearTimeout(resting);
    resting = window.setTimeout(settle, 700);
  });
}
let resting = 0;

/** 手放開了：桿子夠高就送出去 */
function settle() {
  if (mode === 'pull' && !held && reading.lossDb < 0.05) send();
}

// ───────── 換場 ─────────
function takeInHand() {
  mode = 'pull';
  setup = { ...HANDS };
  reading = measure(cut, setup);
  range = [setup.fromM, setup.fromM];
  bubble.hidden = true;
  mast.classList.add('is-calling');
  sound.sweep(520, 180);
  aim('pull');
  stale = true;
  tell();
}

function send() {
  inherit(mast, go);
  mode = 'sent';
  const m = Math.round(setup.fromM * 10) / 10;
  setup.fromM = m;
  trek.keep('mast', m);
  grown = still ? 1 : 0;
  lit = 0;
  aim('sent');
  sound.sweep(240, 900);
  tell();
  if (still) arrive();
}
function arrive() {
  grown = 1;
  air.arrived();
  finish('fresnel', `桿子 ${meters(setup.fromM)} 公尺，整顆過去了。`);
  tell();
}

function toGate() {
  mode = 'gate';
  towers = [];
  range = [setup.fromM, setup.fromM];
  if (still) {
    swing = 1;
    towers = [0, 0, 0].map(() => ({ up: 0, speed: 0 }));
    setup.fromM = GATE_M;
  }
  turn();
  sound.sweep(180, 420);
  aim('gate');
  box.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  waiting = 2.6;
  tell();
}
/** 還要等幾秒才掉下一座 */
let waiting = 0;
function turn() {
  const t = ease.inOutCubic(clamp(swing, 0, 1));
  const mix = (a: number, b: number) => a + (b - a) * t;
  cut = swing <= 0 ? HUT_CUT : swing >= 1 ? GATE_CUT : cutTo({ x: mix(PLACES.hut.x, PLACES.trailhead.x), y: mix(PLACES.hut.y, PLACES.trailhead.y) });
  reading = measure(cut, setup);
  range = [Math.min(range[0], setup.fromM), Math.max(range[1], setup.fromM)];
  stale = true;
  drawInset();
}
function stack(dt: number) {
  if (!towers) return;
  const falling = towers[towers.length - 1];
  if (falling && falling.up > 0) {
    falling.speed += 5200 * dt;
    falling.up = Math.max(0, falling.up - falling.speed * dt);
    if (falling.up === 0) {
      sound.thud();
      jolt = 9;
      setup.fromM = towers.length * TAIPEI_101_M;
      waiting = 0.55;
      turn();
      tell();
    }
    return;
  }
  if ((waiting -= dt) > 0 || swing < 1) return;
  if (towers.length < 3) towers.push({ up: fit.height, speed: 0 });
  else if (setup.fromM < GATE_M) {
    setup.fromM = Math.min(GATE_M, setup.fromM + dt * 90);
    turn();
    tell();
    if (setup.fromM >= GATE_M) air.arrived();
  }
}
let jolt = 0;

function startOver() {
  mode = 'push';
  cut = HUT_CUT;
  swing = 0;
  towers = null;
  setup = { ...POLES, peak: { ...HILL } };
  other = null;
  last = 'hill';
  grown = 1;
  range = [HILL.u, HILL.u];
  aim('push');
  reading = measure(cut, setup);
  stale = true;
  drawInset();
  tell();
}

/** 用鍵盤按的人，按鈕不見之後焦點要接到下一個能動的東西上 */
let heir: HTMLElement | null = null;
const inherit = (from: HTMLElement, to: HTMLElement) => (heir = from.matches(':focus-visible') ? to : null);
go.addEventListener('click', () => {
  inherit(go, mode === 'push' ? mast : again);
  if (mode === 'push') takeInHand();
  else toGate();
});
again.addEventListener('click', () => {
  inherit(again, hill);
  startOver();
});
mountMuteButton($<HTMLButtonElement>('#mute'));

// ───────── 角落的小地圖：這一刀切在哪 ─────────
const inset = $<HTMLCanvasElement>('#inset');
const insetBox = inset.parentElement!;
const small = document.createElement('canvas');
const mapView = frame([PLACES.saddle, PLACES.hut, PLACES.trailhead], 148, 124, { top: 14, bottom: 14, left: 14, right: 14 });
function drawInset() {
  const ctx = inset.getContext('2d')!;
  if (!small.width || small.width !== inset.width) {
    Object.assign(small, { width: inset.width, height: inset.height });
    const g = small.getContext('2d')!;
    g.scale(2, 2);
    drawBasemap(g, mapView, { ratio: 2, hide: ['labels', 'grid', 'folds'] });
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(small, 0, 0);
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  const at = (p: { x: number; y: number }): [number, number] => [toX(mapView, p.x), toY(mapView, p.y)];
  for (const [color, width] of [['#fffaf0', 6], ['#b3261e', 2.6]] as const) {
    ctx.beginPath();
    ctx.moveTo(...at(cut.from));
    ctx.lineTo(...at(cut.to));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  for (const p of [cut.from, cut.to]) {
    ctx.beginPath();
    ctx.arc(...at(p), 4, 0, Math.PI * 2);
    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#22292a';
    ctx.lineWidth = 1.8;
    ctx.fill();
    ctx.stroke();
  }
}

// ───────── 每一幀 ─────────
const place = (el: HTMLElement, x: number, y: number) => (el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`);
let farEnd = '';

function layout() {
  const { width, height } = fit;
  const moving = shot.t < 1;
  const slim = width < 600;
  // 人的大小：拉近的時候照真的身高
  place(you, camX(cam, 0) - (slim ? 15 : 20), camY(cam, 0));
  you.style.setProperty('--size', `${clamp(1.95 * cam.sy, slim ? 38 : 46, 96)}px`);
  const end = camX(cam, cut.km);
  place(hut, end + (slim ? 14 : 24), camY(cam, 0));
  hut.style.setProperty('--size', slim ? '42px' : '54px');
  hut.style.visibility = end > width ? 'hidden' : '';
  hut.style.setProperty('--lit', lit.toFixed(3));
  const icon = swing > 0.5 ? 'keeper' : 'hut';
  if (icon !== farEnd) {
    if (farEnd) hut.querySelector('svg')!.outerHTML = iconSvg(icon);
    farEnd = icon;
  }
  const push = mode === 'push' && !moving;
  hill.hidden = pinch.hidden = !push;
  mast.hidden = mode !== 'pull' || moving;
  if (push) {
    place(hill, camX(cam, HILL.d), Math.min(height - (docked() && !door.hidden ? 84 : 28), grips.hill.y() + HANG));
    const y = grips.pinch.y();
    place(pinch, camX(cam, PINCH_KM), y);
    // 上面放不下字（字幕、小地圖）就掛到下面
    pinch.classList.toggle('is-high', y < (slim && !insetBox.offsetHeight ? 104 : 190));
  }
  if (!mast.hidden) place(mast, camX(cam, 0) - (slim ? 50 : 64), grips.mast.y());
  if (!bubble.hidden) {
    // 浮在電波上面；手機上還要讓過頻率那兩行字
    const top = camY(cam, sightLine(cut, setup, cut.km / 2) + radiusAt(cut, setup.mhz, cut.km / 2));
    place(bubble, end + (slim ? 20 : 34), Math.max(insetBox.offsetHeight ? (slim ? 150 : 170) : 64, top - (slim ? 74 : 8)));
  }
  const k = stretch(cam);
  stretchEl.textContent = moving || mode === 'sent' ? '' : `高度放大 ${k < 10 ? k.toFixed(0) : Math.round(k)} 倍，不然看不到`;
  stage.dataset.scene = mode;
  if (heir && !heir.hidden) {
    heir.focus({ preventScroll: true });
    heir = null;
  }
}

function draw() {
  if (stale) {
    const against = mode === 'push' ? rival() : null;
    traces = (against ? [against, setup.mhz] : [setup.mhz]).map(trace);
    stale = false;
  }
  const { ctx, width, height: tallPx } = fit;
  const h = height();
  ctx.save();
  if (jolt > 0.3) ctx.translate(0, Math.sin(time * 90) * jolt * 0.5);
  drawScene(ctx, {
    width,
    height: tallPx,
    cam,
    cut,
    setup,
    reading,
    time,
    share,
    paper: paperBox(width, tallPx),
    traces,
    pen: shot.t < 1 ? null : h,
    penFrom: mode === 'push' ? camX(cam, HILL.d) : camX(cam, 0),
    mark: mode === 'push' ? sightLine(cut, setup, HILL.d) : undefined,
    towers: towers?.map((t) => t.up),
    names: ['喘氣鞍部', swing > 0.5 ? '滿格登山口' : '一格山屋'],
    grown,
  });
  ctx.restore();
  layout();
}

/** 沒有人碰的時候，山自己長上去：線還沒碰到，光先暗了 */
let demo = 0;
function perform(dt: number) {
  demo = (demo + dt) % 7.4;
  const t = demo < 1 ? 0 : demo < 4.2 ? ease.inOutQuad((demo - 1) / 3.2) : demo < 5.4 ? 1 : ease.inOutQuad(clamp(1 - (demo - 5.4) / 1.6, 0, 1));
  const u = lerp(HILL.u, 8, t);
  if (Math.abs(u - setup.peak!.u) > 0.01) change({ peak: { d: HILL.d, u } });
}

const loop = createLoop({
  element: box,
  update(dt) {
    if (!still) time += dt;
    if (!touched && !still) perform(dt);
    if (shot.t < 1) {
      shot.t = Math.min(1, shot.t + dt / (mode === 'gate' ? 2 : 1.25));
      cam = mixCam(shot.from, shot.to, ease.inOutCubic(shot.t));
      stale ||= shot.t >= 1;
    } else cam = shot.to;
    if (mode === 'gate' && swing < 1) {
      swing = Math.min(1, swing + dt / 2);
      turn();
      tell();
    }
    if (mode === 'gate') stack(dt);
    if (mode === 'sent' && grown < 1 && shot.t >= 1) {
      grown = Math.min(1, grown + dt / 1.1);
      if (grown >= 1) arrive();
    }
    jolt = damp(jolt, 0, 10, dt);
    share = damp(share, shareOf(reading.lossDb), 16, dt);
    const target = grown < 1 || (mode === 'gate' && setup.fromM < GATE_M) ? 0 : shareOf(reading.lossDb) ** 0.42;
    lit = damp(lit, target, 12, dt);
  },
  render: draw,
});

function resize() {
  shot.to = camFor(mode);
  shot.from = shot.to;
  shot.t = 1;
  cam = shot.to;
  stale = true;
  draw();
}

hill.classList.add('is-calling');
drawInset();
tell();
draw();
loop.start();

debug({
  loop,
  state: () => ({ mode, touched, dimmed, witnessed, share: shareOf(reading.lossDb), lossDb: reading.lossDb, clear: reading.clear, setup, grown, swing, gateM: GATE_M }),
  hill: (u: number) => (touch(), pushHill(u)),
  band: setBand,
  mast: pullMast,
  hand: takeInHand,
  win: () => (touch(), takeInHand(), pullMast(4), send()),
  gate: toGate,
});
