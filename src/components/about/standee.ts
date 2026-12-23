/**
 * 關於我的互動：把手指、脾氣、畫面、聲音接起來。
 * 只在這一頁載入一次。沒有 WebGL2 的話，立牌還是能戳、能翻臉，只是臉不會動。
 */
import {
  clamp, createLoop, createParticles, createSpring, damp, debug, ease, hz, lerp, mountMuteButton, onDrag, reducedMotion, sound,
} from '@/lib/kit';
import { FIGURE, GEARS, PAD, STRINGS, VIOLIN, gearAt, stringAt, stringOffset, strum, violinCoords, zoneAt, type Zone } from './anatomy';
import { Mood } from './mood';
import { createPortrait, restPose, type Portrait } from './portrait';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const stage = $('stage');
const standee = $('standee');
const front = $('front');
const back = $('back');
const bubble = $('bubble');
const glove = $<SVGSVGElement>('glove');
const fx = $<HTMLCanvasElement>('fx');
const spots = $('spots');
const tiers = [...document.querySelectorAll<HTMLElement>('.tier, .void')];
const still = reducedMotion();
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

const mood = new Mood();
const pose = restPose();
let portrait: Portrait | null = null;

type Vec = { x: number; y: number };
const spring2 = (hz: number, damping: number) => {
  const x = createSpring({ hz, damping });
  const y = createSpring({ hz, damping });
  return { x, y, update(dt: number) { x.update(dt); y.update(dt); } };
};

/* ---------------- 會彈的東西 ---------------- */
const pull = spring2(4.2, 0.16);
const hair = spring2(2.3, 0.14);
const depth = createSpring({ hz: 6, damping: 0.22 });
const puff = createSpring({ hz: 5, damping: 0.25 });
const mouth = createSpring({ hz: 4, damping: 0.3 });
const tilt = createSpring({ hz: 1.5, damping: 0.13 });
const nod = createSpring({ hz: 1.9, damping: 0.2 });
const turn = createSpring({ hz: 0.95, damping: 0.42 });
let gearSpeed = 0;
let held = false;
let smile = 0;
let tremble = 0;
/** 還要鬥雞眼、皺眉、瞪大眼、閉左眼、閉右眼幾秒 */
let cross = 0;
let furrow = 0;
let wide = 0;
const shut = [0, 0];
let blink = 1.5;
const ring = [0, 0, 0, 0];

/* ---------------- 手在哪裡（原圖座標） ---------------- */
let hand: Vec | null = null;
let glance: Vec = { x: 508, y: 700 };
let glanceFor = 0;
const look = { L: { x: 0, y: 0 }, R: { x: 0, y: 0 } };
const EYES = { L: { x: 438, y: 394 }, R: { x: 578, y: 394 } };

const toArt = (event: { clientX: number; clientY: number }): Vec => {
  const box = stage.getBoundingClientRect();
  return {
    x: ((event.clientX - box.left) / box.width) * FIGURE.width - PAD,
    y: ((event.clientY - box.top) / box.width) * FIGURE.width - PAD,
  };
};

/** 縮小四倍的他，用來看手指底下是什麼，不然戳到頭髮旁邊的空氣他也會叫 */
let pixels: Uint8ClampedArray | null = null;
const PIXELS_W = 280;
const PIXELS_H = 274;
const pixel = ({ x, y }: Vec) => {
  const px = Math.floor(((x + PAD) / FIGURE.width) * PIXELS_W);
  const py = Math.floor(((y + PAD) / FIGURE.height) * PIXELS_H);
  const i = (py * PIXELS_W + px) * 4;
  return px >= 0 && py >= 0 && px < PIXELS_W && py < PIXELS_H ? pixels!.subarray(i, i + 4) : [0, 0, 0, 0];
};
const onHim = (p: Vec) => !pixels || pixel(p)[3] > 100;
/** 立牌的白邊，還有髮絲之間露出來的白紙。周圍都是白的才算，不然只是戳歪了一點 */
const onPaper = (p: Vec) =>
  !!pixels && [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]].every(([dx, dy]) => Math.min(...pixel({ x: p.x + dx, y: p.y + dy })) > 248);
const PAPERED: Zone[] = ['hair', 'coat', 'plate', 'gear', 'tune', 'ear'];
const touched = (p: Vec): Zone => {
  const zone = zoneAt(p.x, p.y);
  return PAPERED.includes(zone) && onPaper(p) ? 'edge' : zone;
};
/** 琴旁邊的空氣。從這裡揮進來刷弦也算 */
const besideViolin = (p: Vec) => {
  const { t, d } = violinCoords(p.x, p.y);
  return t > -120 && t < 488 && Math.abs(d) < 300;
};

/* ---------------- 說話 ---------------- */
let quiet = 0;
function say(text: string, seconds = 2.2, demo = false) {
  if (!text) return;
  bubble.ariaLive = demo ? 'off' : 'polite'; // 手套示範時不要一直打擾螢幕報讀
  bubble.textContent = text;
  bubble.hidden = false;
  bubble.classList.remove('pop');
  void bubble.offsetWidth; // 重播動畫
  bubble.classList.add('pop');
  quiet = seconds;
}

/* ---------------- 聲音 ---------------- */
const pan = (x: number) => clamp((x - 512) / 700, -0.7, 0.7);
const noises: Record<Exclude<Zone, 'string'>, (x: number) => void> = {
  nose(x) {
    const drop = 1 - Math.random() * 0.08;
    sound.tone({ freq: 340 * drop, to: 245 * drop, type: 'sawtooth', release: 0.17, gain: 0.26, pan: pan(x), filter: { freq: 1100, to: 600, q: 5 } });
    sound.tone({ freq: 170 * drop, to: 122 * drop, type: 'square', release: 0.15, gain: 0.1, filter: { freq: 900 } });
  },
  lens(x) {
    for (const [i, delay] of [0, 0.11].entries()) {
      sound.tone({ freq: 2650, release: 0.2, gain: 0.13, delay, pan: pan(x), id: `lens${i}` });
      sound.tone({ freq: 4180, release: 0.09, gain: 0.07, delay, id: `lensb${i}` });
      sound.click({ freq: 1500, delay, gain: 0.14, id: `lensc${i}` });
    }
  },
  beard() {
    for (let i = 0; i < 5; i++) sound.noise({ release: 0.045, gain: 0.13, delay: i * 0.055, id: `beard${i}`, filter: { type: 'bandpass', freq: 2600 + (i % 2) * 1300, q: 1.6 } });
  },
  hair(x) {
    sound.tone({ freq: 150, to: 420, glide: 0.12, type: 'triangle', release: 0.34, gain: 0.26, pan: pan(x) });
    sound.tone({ freq: 420, to: 190, type: 'triangle', delay: 0.13, release: 0.22, gain: 0.16 });
  },
  gear(x) {
    for (let i = 0; i < 9; i++) sound.click({ freq: 1500 + (i % 2) * 500, delay: i * 0.034 + i * i * 0.0045, gain: 0.17, pan: pan(x), id: `gear${i}` });
  },
  belly() {
    // 咕嚕：幾個往下掉的泡泡，一個比一個低
    for (let i = 0; i < 7; i++) {
      const freq = 150 - i * 11 + Math.random() * 26;
      sound.tone({ freq, to: freq * 0.55, release: 0.11, gain: 0.5, delay: i * 0.075 + Math.random() * 0.02, id: `belly${i}` });
    }
    sound.noise({ release: 0.6, gain: 0.1, filter: { freq: 240, to: 110, q: 6 } });
  },
  plate() {
    for (const [i, f] of [392, 1043, 1617, 2540].entries()) sound.tone({ freq: f, release: 0.9 - i * 0.18, gain: 0.15 - i * 0.025, id: `plate${i}` });
    sound.click({ freq: 900, gain: 0.2 });
  },
  coat() {
    sound.thud({ freq: 110, gain: 0.35, release: 0.1 });
  },
  brow(x) {
    // 敲腦袋：硬的、有點空
    sound.thud({ freq: 260, gain: 0.45, release: 0.09, pan: pan(x) });
    sound.tone({ freq: 620, to: 540, type: 'triangle', release: 0.12, gain: 0.16 });
  },
  cheek(x) {
    // 啵
    sound.tone({ freq: 260, to: 760, glide: 0.07, type: 'sine', release: 0.12, gain: 0.34, pan: pan(x) });
    sound.click({ freq: 700, delay: 0.07, gain: 0.16 });
  },
  mouth() {
    // 閉著嘴巴的「唔」
    sound.tone({ freq: 138, to: 112, type: 'sawtooth', attack: 0.03, release: 0.26, gain: 0.3, filter: { freq: 420, to: 260, q: 3 } });
  },
  ear(x) {
    sound.tone({ freq: 1900, to: 2050, attack: 0.02, release: 0.6, gain: 0.07, pan: pan(x) });
    sound.noise({ release: 0.05, gain: 0.12, pan: pan(x), filter: { type: 'bandpass', freq: 900, q: 1.5 } });
  },
  neck() {
    // 吞口水，跟著咳一聲
    sound.tone({ freq: 210, to: 95, glide: 0.09, release: 0.12, gain: 0.45 });
    sound.tone({ freq: 90, to: 190, glide: 0.08, delay: 0.12, release: 0.1, gain: 0.35, id: 'gulp' });
    for (const [i, delay] of [0.3, 0.46].entries()) sound.noise({ release: 0.09, gain: 0.22, delay, id: `cough${i}`, filter: { type: 'bandpass', freq: 780, to: 420, q: 1.2 } });
  },
  tune(x) {
    const scale = ['G5', 'A5', 'B5', 'D6', 'E6'];
    const from = Math.floor(Math.random() * 3);
    for (let i = 0; i < 3; i++) sound.tone({ freq: scale[from + i], type: 'triangle', delay: i * 0.085, release: 0.4, gain: 0.16, pan: pan(x), id: `tune${i}` });
  },
  violin(x) {
    // 空的木箱子，四根弦跟著微微地響
    sound.thud({ freq: 210, gain: 0.5, release: 0.13, pan: pan(x) });
    sound.noise({ release: 0.05, gain: 0.2, filter: { type: 'bandpass', freq: 1100, q: 2.5 } });
    for (const [i, s] of STRINGS.entries()) sound.tone({ freq: s.note, release: 0.8, gain: 0.018, delay: 0.02, id: `hum${i}` });
  },
  peg(x) {
    // 木頭軸硬轉的嘎吱聲，弦跟著往下掉
    for (let i = 0; i < 5; i++) sound.click({ freq: 520 - i * 40, delay: i * 0.05, gain: 0.2, pan: pan(x), id: `peg${i}` });
    sound.tone({ freq: 'A4', to: 392, type: 'triangle', delay: 0.05, release: 0.42, gain: 0.13, pan: pan(x) });
  },
  edge() {
    sound.thud({ freq: 150, gain: 0.3, release: 0.07 });
    sound.noise({ release: 0.05, gain: 0.14, filter: { freq: 1600 } });
  },
};

/* ---------------- 音符、蒸氣、火花 ---------------- */
const notes = createParticles(40);
const steam = createParticles(160);
const sparks = createParticles(80);
/** 蒸氣從哪裡冒出來：頭上兩顆齒輪、兩隻耳朵 */
const VENTS = [{ x: 372, y: 200, a: -2 }, { x: 640, y: 215, a: -1.1 }, { x: 352, y: 430, a: -2.9 }, { x: 664, y: 440, a: -0.3 }];
let puffing = 0;
function vent(vents: typeof VENTS, count: number, speed: number) {
  if (still) return;
  // 前面的大、後面的小，一團一團連在一起才像從縫裡噴出來的
  for (const v of vents) {
    for (let i = 0; i < count; i++) {
      const push = speed * (0.45 + (0.65 * i) / count);
      steam.burst({ x: v.x, y: v.y, count: 1, angle: v.a, spread: 0.5, speed: push, life: [0.7, 1.05], size: [14 + (i / count) * 26, 22 + (i / count) * 30], gravity: -150, drag: 2.2 });
    }
  }
}

/* ---------------- 戳 ---------------- */
/** 拉不太動、只會讓整塊立牌晃的地方 */
const FLAT: Zone[] = ['plate', 'coat', 'belly', 'neck', 'edge', 'gear', 'violin', 'peg'];
function poke(p: Vec, zone: Zone, demo = false) {
  if (zone === 'string') return;
  const side = clamp((p.x - 512) / 512, -1, 1);
  pose.dent = [p.x, p.y];
  depth.kick(demo ? 9 : 13);
  tilt.kick(side * (FLAT.includes(zone) ? 26 : 15) + (Math.random() - 0.5) * 6);
  nod.kick(-26);
  hair.x.kick(side * 260 + (Math.random() - 0.5) * 120);
  hair.y.kick(-140);
  blink = Math.max(blink, 0.9);
  if (!demo) {
    played = true;
    noises[zone](p.x);
  }

  if (zone === 'nose') { cross = 1.1; wide = 1.1; puff.kick(5); }
  if (zone === 'lens') { shut[p.x < 508 ? 0 : 1] = 0.7; wide = 0.5; }
  if (zone === 'beard') { mouth.kick((side < 0 ? 1 : -1) * 9 + 6); }
  if (zone === 'hair') { hair.x.kick(side * 900); hair.y.kick(-520); wide = 0.5; }
  if (zone === 'gear') {
    gearSpeed += 15;
    const i = gearAt(p.x, p.y);
    const [x, y] = i === null ? [p.x, p.y] : [GEARS[i].cx, GEARS[i].cy];
    sparks.burst({ x, y, count: 10, speed: [240, 520], life: [0.16, 0.36], size: [10, 22], drag: 3 });
  }
  if (zone === 'belly') { tremble = 0.8; wide = 0.9; puff.kick(8); }
  if (zone === 'brow') { furrow = 0.9; nod.kick(-22); }
  if (zone === 'cheek') { puff.kick(9); mouth.kick((side < 0 ? -1 : 1) * 10); shut[p.x < 508 ? 0 : 1] = 0.45; }
  if (zone === 'mouth') { cross = 0.8; puff.kick(11); mouth.kick(12); }
  if (zone === 'ear') { shut[0] = shut[1] = 0.4; tilt.kick(-side * 40); }
  if (zone === 'neck') { tremble = 0.5; wide = 1; puff.kick(9); gearSpeed += 6; }
  if (zone === 'tune') { smile = Math.max(smile, 0.6); for (let i = 0; i < 3; i++) toss(p, i - 1); }
  if (zone === 'peg') for (let i = 0; i < 4; i++) ring[i] = Math.max(ring[i], 2.5);
  if (zone === 'violin') for (let i = 0; i < 4; i++) ring[i] = Math.max(ring[i], 1.2);

  const wasTurned = mood.turned;
  const line = mood.poke(zone, demo);
  say(line, 2.2, demo);
  if (mood.turned && !wasTurned) flip();
}

/** 飛出一顆音符 */
const toss = (p: Vec, lean: number) =>
  notes.burst({ x: p.x, y: p.y, count: 1, angle: -1.1 + lean * 0.22, spread: 0.3, speed: [420, 560], life: [1.5, 2.1], size: [44, 60], spin: [-0.7, 0.7], gravity: -40, drag: 1.5 });

/** order：一次刷過好幾根時是第幾根，錯開一點才像刷的 */
function pluck(i: number, demo = false, order = 0) {
  ring[i] = 6.5;
  const t = VIOLIN.bridge + 60;
  const d = stringOffset(i, t);
  const p = { x: VIOLIN.ax + VIOLIN.ux * t - VIOLIN.uy * d, y: VIOLIN.ay + VIOLIN.uy * t + VIOLIN.ux * d };
  if (!demo) {
    const freq = hz(STRINGS[i].note) * 2 ** (-mood.flat / 12);
    const delay = order * 0.03;
    sound.pluck(freq, { gain: 0.55, release: 1.5, pan: 0.25, delay, id: `string${i}`, gap: 60 });
    sound.tone({ freq, type: 'triangle', attack: 0.01, release: 0.7, gain: 0.07, delay, id: `body${i}` });
  }
  toss(p, i - 1.5);
  smile = 1;
  tilt.kick(3);
  if (demo) return '';
  const line = mood.pluck(i);
  say(line);
  return line;
}

function flip() {
  bow = null;
  release();
  turn.target = 180;
  if (still) turn.value = 180;
  $('pokes').textContent = String(mood.pokes);
  stage.classList.add('turned');
  back.inert = false;
  // 用鍵盤戳到翻臉的人，焦點要跟著到背面，不然會掉回頁首
  if (spots.contains(document.activeElement)) $('sorry').focus({ preventScroll: true });
  spots.inert = true;
  bubble.hidden = true;
  vent(VENTS, 9, 760);
  sound.noise({ release: 0.45, gain: 0.35, filter: { type: 'bandpass', freq: 500, to: 2600, q: 0.8 } });
  sound.thud({ freq: 95, gain: 0.8, delay: 0.42, release: 0.25 });
  sound.noise({ release: 0.09, gain: 0.4, delay: 0.42, id: 'slap', filter: { freq: 1800 } });
}

$('sorry').addEventListener('click', (event) => {
  const line = mood.sorry();
  if (!line) return;
  const keyboard = event.detail === 0;
  turn.target = 0;
  if (still) turn.value = 0;
  stage.classList.remove('turned');
  spots.inert = false;
  if (keyboard) spots.querySelector('button')?.focus({ preventScroll: true });
  back.inert = true;
  sound.noise({ release: 0.4, gain: 0.2, filter: { type: 'bandpass', freq: 1800, to: 500, q: 0.8 } });
  sound.thud({ freq: 120, gain: 0.4, delay: 0.4 });
  setTimeout(() => say(line, 2.8), still ? 0 : 650);
});
back.addEventListener('pointerdown', (event) => {
  if ((event.target as Element).closest('button')) return;
  tilt.kick(18 * (Math.random() < 0.5 ? -1 : 1));
  sound.thud({ freq: 130, gain: 0.4, release: 0.1 });
  say(mood.poke('coat'));
});

/* ---------------- 抓與拉 ---------------- */
let zone: Zone | null = null;
/** 正在刷弦：上一格手在哪；fresh 是按下去時已經響過的那根，手指滑過它不用再響一次；left 是再幾根他會稱讚 */
let bow: { at: Vec; fresh: number | null; left?: number } | null = null;
function bowTo(p: Vec) {
  if (!bow) return;
  strum(bow.at, p).forEach((i, n) => {
    const line = i === bow!.fresh ? '' : pluck(i, false, n);
    bow!.fresh = null;
    // 剛被念「敲琴沒用」就改用刷的
    if (bow!.left && --bow!.left === 0 && !line) say('對，就是這樣。');
  });
  bow.at = { x: p.x, y: p.y };
}
/** 抓多大一塊 */
const GRIP: Partial<Record<Zone, number>> = { nose: 58, mouth: 50, ear: 46, cheek: 62, hair: 105, tune: 90, plate: 120 };
let squeak: ReturnType<typeof sound.tone> | null = null;
let tap: Vec | null = null;

function release() {
  if (!held) return;
  held = false;
  front.classList.remove('holding');
  squeak?.stop(0.03);
  squeak = null;
  const far = Math.hypot(pull.x.value, pull.y.value);
  if (far > 26) {
    sound.tone({ freq: 180 + far * 2.2, to: 95, type: 'triangle', release: 0.3, gain: 0.32 });
    sound.tone({ freq: 320, to: 110, type: 'triangle', delay: 0.16, release: 0.24, gain: 0.14 });
    tilt.kick(clamp(-pull.x.value, -60, 60) * 0.5);
  }
  pull.x.target = pull.y.target = 0;
  depth.target = 0;
}

onDrag(front, {
  point: toArt,
  start(p) {
    wake();
    tap = bow = null;
    const touch = p.event.pointerType === 'touch';
    if (mood.turned) return false;
    if (!onHim(p)) {
      if (touch || !besideViolin(p)) return false;
      zone = 'violin';
      bow = { at: { x: p.x, y: p.y }, fresh: null };
      return;
    }
    zone = touched(p);
    // 手指只有在臉和弦上才抓得住，其他地方讓頁面照常捲；點一下還是算戳，琴身上橫著刷另外處理
    if (touch && !['nose', 'lens', 'cheek', 'mouth', 'beard', 'string'].includes(zone)) {
      tap = { x: p.x, y: p.y };
      return false;
    }
    hand = p;
    if (zone === 'string' || zone === 'violin') {
      const fresh = zone === 'string' ? stringAt(p.x, p.y) : null;
      bow = { at: { x: p.x, y: p.y }, fresh, left: fresh === null ? 4 : 0 };
      if (fresh === null) poke(p, zone);
      else pluck(fresh);
      return;
    }
    held = true;
    front.classList.add('holding');
    pose.grab = [p.x, p.y];
    pose.grip = GRIP[zone] ?? 74;
    pull.x.value = pull.y.value = 0;
    depth.target = 0.28;
    poke(p, zone);
  },
  move(p) {
    hand = p;
    if (bow) return bowTo(p);
    if (!held || mood.turned) return;
    let [x, y] = [p.x - pose.grab[0], p.y - pose.grab[1]];
    const reach = FLAT.includes(zone!) ? 34 : 105;
    const far = Math.hypot(x, y);
    // 越拉越緊，最多拉到 reach
    const limit = far ? (reach * (1 - Math.exp(-far / reach))) / far : 0;
    x *= limit;
    y *= limit;
    pull.x.target = x;
    pull.y.target = y;
    depth.target = 0.28 * Math.exp(-far / 20);
    if (far > 14) {
      squeak ??= sound.tone({ freq: 200, type: 'triangle', hold: Infinity, gain: 0.07, filter: { freq: 1600 } });
      squeak.glide(190 + Math.hypot(x, y) * 4.6, 0.04);
    }
  },
  end() {
    bow = null;
    release();
  },
});

/* 琴身剛好在右手拇指捲頁的地方：直的滑讓它捲，橫的滑才是刷弦 */
let brush: { x: number; y: number } | null = null;
front.addEventListener('touchstart', (event) => {
  const [t] = event.touches;
  brush = tap && (zone === 'violin' || zone === 'peg') && event.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
}, { passive: true });
front.addEventListener('touchmove', (event) => {
  const [t] = event.touches;
  if (brush) {
    if (Math.abs(t.clientX - brush.x) < Math.abs(t.clientY - brush.y) * 0.8) return void (brush = null);
    bow = { at: toArt({ clientX: brush.x, clientY: brush.y }), fresh: null };
    brush = tap = null;
  }
  if (!bow || !event.cancelable) return;
  event.preventDefault();
  hand = toArt(t);
  bowTo(hand);
}, { passive: false });
for (const type of ['touchend', 'touchcancel'] as const) front.addEventListener(type, () => (brush = bow = null));

front.addEventListener('click', () => {
  if (tap && zone && !mood.turned) {
    pose.grab = [tap.x, tap.y];
    poke(tap, zone);
  }
  tap = null;
});

spots.addEventListener('click', (event) => {
  const b = (event.target as Element).closest('button');
  if (!b) return;
  wake();
  const p = { x: Number(b.dataset.x), y: Number(b.dataset.y) };
  if (b.dataset.string) return void pluck(Number(b.dataset.string));
  glance = p;
  glanceFor = 1.5;
  poke(p, b.dataset.zone as Zone);
});

window.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'touch') return;
  hand = toArt(event);
  away = 0;
  // 游標碰到他、磚塊、連結，都算有人在用了；只是在空地上晃，手套照演
  if (!(event.target instanceof Element)) return;
  if (event.target.closest('a, button') || (front.contains(event.target) && onHim(hand))) wake();
}, { passive: true });
// 在看塔的人不需要示範，手套要讓開，不然會蓋到連結
const top = scrollY;
window.addEventListener('scroll', () => Math.abs(scrollY - top) > 12 && wake(), { passive: true });
for (const type of ['wheel', 'keydown'] as const) window.addEventListener(type, wake, { passive: true });
document.documentElement.addEventListener('pointerleave', () => (hand = null));
window.addEventListener('pointerup', (event) => event.pointerType === 'touch' && setTimeout(() => (hand = null), 1200));

/* ---------------- 沒人在：手套自己進來示範 ---------------- */
type Beat = { t: number; off: number; do?: () => void };
const NOSE = { x: 512, y: 474 };
const poking = (target: Vec, zone: Zone, times: number): { target: Vec; beats: Beat[] } => {
  const beats: Beat[] = [{ t: 0, off: 1 }, { t: 0.9, off: 0.09 }];
  let t = 1.25;
  for (let i = 0; i < times; i++, t += 0.62) {
    beats.push({ t, off: 0.09 }, { t: t + 0.08, off: 0, do: () => poke(target, zone, true) }, { t: t + 0.26, off: 0.09 });
  }
  beats.push({ t: t + 0.5, off: 0.1 }, { t: t + 1.15, off: 1 });
  return { target, beats };
};
const ACTS = [
  poking(NOSE, 'nose', 2),
  { target: { x: 822, y: 520 }, beats: [{ t: 0, off: 1 }, { t: 0.9, off: 0.05 }, ...[3, 2, 1, 0].map((s, i) => ({ t: 1.2 + i * 0.26, off: 0.03 - i * 0.012, do: () => pluck(s, true) })), { t: 2.9, off: -0.01 }, { t: 3.6, off: 1 }] as Beat[] },
  poking({ x: 520, y: 815 }, 'belly', 1),
  poking({ x: 592, y: 404 }, 'lens', 1),
  poking({ x: 690, y: 386 }, 'gear', 2),
];
const demo = { on: !still, wait: 2.1, act: 0, t: -1, beat: 0, tip: { x: 0, y: 0 } };
let away = 0;
let played = false;
function wake() {
  away = 0;
  demo.on = false;
  demo.t = -1;
}
function runDemo(dt: number) {
  away += dt;
  // 停手一陣子，手套再出來一次；還沒戳過他的人等短一點。正在看下面的塔就不要來
  if (!demo.on) {
    if (still || mood.turned || held || away < (played ? 24 : 12) || scrollY > stage.clientHeight * 0.3) return;
    demo.on = true;
    demo.wait = 0;
  }
  if (demo.t < 0) {
    if ((demo.wait -= dt) > 0 || mood.turned) return;
    demo.t = 0;
    demo.beat = 0;
  }
  const { target, beats } = ACTS[demo.act % ACTS.length];
  demo.t += dt;
  while (demo.beat < beats.length - 1 && demo.t >= beats[demo.beat + 1].t) {
    demo.beat++;
    beats[demo.beat].do?.();
  }
  if (demo.beat === beats.length - 1) {
    demo.act++;
    demo.t = -1;
    demo.wait = Math.min(2 + demo.act * 0.6, 8);
    return;
  }
  const [a, b] = [beats[demo.beat], beats[demo.beat + 1]];
  const k = (demo.t - a.t) / (b.t - a.t);
  const off = lerp(a.off, b.off, b.off < a.off && a.off === 1 ? ease.outCubic(k) : ease.inOutCubic(k));
  // off 0.1 以內是貼著他比劃，超過就一路退到畫面右邊外面
  const box = stage.getBoundingClientRect();
  const outside = ((innerWidth - box.left) / box.width) * FIGURE.width - PAD + 30 - target.x;
  const far = off * 900 + (Math.max(0, off - 0.1) / 0.9) * (outside - 900);
  // 戳下面的時候從上面斜著進來，不要掃過右下角的連結
  demo.tip = { x: target.x + far, y: target.y + off * (target.y > 640 ? -300 : 200) };
}

/* ---------------- 每一格 ---------------- */
let time = 0;
const trail: number[] = new Array(160).fill(0);
let swayed = false;

function update(dt: number) {
  time += dt;
  mood.update(dt);
  runDemo(dt);
  for (const s of [pull, hair, depth, puff, mouth, tilt, nod, turn]) s.update(dt);
  if (still) tilt.value = nod.value = 0;
  notes.update(dt);
  steam.update(dt);
  sparks.update(dt);

  const rage = clamp(mood.anger / 100, 0, 1);
  gearSpeed = damp(gearSpeed, 0, 1.4, dt);
  // 平常像鐘一樣一格一格走，生氣就越轉越快
  const tick = still ? 0 : 0.5 * ease.outElastic((time * 0.9) % 1) + 0.5 * Math.floor(time * 0.9);
  spin += (gearSpeed + Math.max(0, rage - 0.3) * 9) * dt;
  pose.gear = spin * 0.2 + tick * ((Math.PI * 2) / 36);
  tremble = Math.max(0, tremble - dt);
  if (mood.level === 'steaming' && !mood.turned) {
    puffing -= dt;
    if (puffing <= 0) {
      puffing = 0.62 - rage * 0.36;
      vent([VENTS[Math.floor(Math.random() * VENTS.length)]], 6, 460);
      sound.noise({ id: 'hiss', gap: 200, release: 0.35, gain: 0.035, filter: { type: 'highpass', freq: 4200 } });
    }
  }

  /* 眼睛 */
  const target = demo.t >= 0 ? demo.tip : hand;
  glanceFor -= dt;
  if (glanceFor <= 0) {
    glanceFor = 0.7 + Math.random() * 2.2;
    glance = { x: 508 + (Math.random() - 0.5) * 1500, y: 420 + (Math.random() - 0.3) * 700 };
  }
  const aim = target ?? (still ? { x: 508, y: 900 } : glance);
  cross = Math.max(0, cross - dt);
  wide = Math.max(0, wide - dt);
  furrow = Math.max(0, furrow - dt);
  for (const side of ['L', 'R'] as const) {
    const [dx, dy] = [aim.x - EYES[side].x, aim.y - EYES[side].y];
    const far = Math.hypot(dx, dy) || 1;
    const reach = 1 - Math.exp(-far / 90);
    let [x, y] = [(dx / far) * reach * 11.5, (dy / far) * reach * 5];
    if (cross > 0 && Math.hypot(pull.x.target, pull.y.target) < 24) [x, y] = [side === 'L' ? 11.5 : -11.5, 3.6];
    look[side].x = damp(look[side].x, x, 22, dt);
    look[side].y = damp(look[side].y, y, 22, dt);
  }
  blink -= dt;
  if (blink < -0.17) blink = 1.6 + Math.random() * 3.6;
  const lids = blink > 0 ? 1 : Math.abs(blink + 0.07) / 0.1;
  const staring = Math.max(wide > 0 || held ? 1 : 0, 0);
  shut[0] = Math.max(0, shut[0] - dt);
  shut[1] = Math.max(0, shut[1] - dt);
  const want = 1 + staring * 0.65 - rage * 0.28 + clamp(-look.L.y / 9, -0.25, 0.3);
  open[0] = damp(open[0], shut[0] > 0 ? 0 : want, 26, dt);
  open[1] = damp(open[1], shut[1] > 0 ? 0 : want, 26, dt);
  pose.openL = open[0] * clamp(lids, 0, 1);
  pose.openR = open[1] * clamp(lids, 0, 1);
  zoom = damp(zoom, 1.28 + staring * 0.42 - rage * 0.06, 14, dt);
  pose.zoomL = pose.zoomR = zoom;

  smile = damp(smile, 0, 0.7, dt);
  pose.smile = clamp(smile * 1.05 - rage * 0.35, -0.5, 1) + mouth.value * 0.12;
  pose.frown = damp(pose.frown, clamp(rage * 1.35 - smile * 0.6 + (furrow > 0 ? 0.9 : 0), -0.4, 1.3), furrow > 0 ? 24 : 8, dt);
  pose.red = damp(pose.red, clamp((rage - 0.3) / 0.6, 0, 1), 5, dt);
  pose.depth = depth.value;
  pose.puff = puff.value * 0.5 + clamp(rage - 0.7, 0, 1) * 0.35;
  pose.pull = [pull.x.value, pull.y.value];
  pose.hair = [hair.x.value - tilt.velocity * 0.16, hair.y.value];
  pose.lookL = [look.L.x, look.L.y];
  pose.lookR = [look.R.x, look.R.y];
  for (let i = 0; i < 4; i++) {
    ring[i] = Math.max(0, damp(ring[i], 0, 2.6, dt) - dt * 0.25);
    pose.strings[i] = ring[i];
  }
  pose.time = still ? 0 : time;

  trail.unshift(tilt.value);
  trail.pop();
  if (quiet > 0 && (quiet -= dt) <= 0) bubble.hidden = true;
}
let spin = 0;
let zoom = 1.25;
const open = [1, 1];

const ctx = fx.getContext('2d')!;
function drawFx() {
  const ratio = Math.min(devicePixelRatio, 2);
  const [w, h] = [Math.round(fx.clientWidth * ratio), Math.round(fx.clientHeight * ratio)];
  if (fx.width !== w || fx.height !== h) [fx.width, fx.height] = [w, h];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!notes.count && !steam.count && !sparks.count) {
    if (dirty) ctx.clearRect(0, 0, w, h);
    dirty = false;
    return;
  }
  dirty = true;
  ctx.clearRect(0, 0, w, h);
  const k = (stage.clientWidth / FIGURE.width) * ratio;
  ctx.setTransform(k, 0, 0, k, PAD * k - fx.offsetLeft * ratio, PAD * k - fx.offsetTop * ratio);

  // 先畫全部的黑邊再畫白的，疊在一起才會像一朵雲而不是一堆圈
  for (const [color, grow] of [['#1c1a2b', 6], ['#fff', 0]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    steam.each((p, t) => {
      const r = p.size * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88) ** 0.6) + grow;
      ctx.moveTo(p.x + r, p.y);
      ctx.arc(p.x, p.y, r, 0, 7);
    });
    ctx.fill();
  }
  ctx.strokeStyle = '#1c1a2b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  sparks.each((p, t) => {
    const l = Math.hypot(p.vx, p.vy) || 1;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + (p.vx / l) * p.size * (1 - t), p.y + (p.vy / l) * p.size * (1 - t));
    ctx.stroke();
  });
  notes.each((p, t) => {
    ctx.save();
    ctx.translate(p.x + Math.sin(t * 9) * 12, p.y);
    ctx.rotate(Math.sin(p.rotation) * 0.35);
    const s = (p.size / 50) * ease.outBack(Math.min(1, t * 6)) * (t > 0.8 ? (1 - t) / 0.2 : 1);
    ctx.scale(s, s);
    note.forEach(([color, width]) => {
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.stroke(NOTE);
      ctx.fill(NOTE);
    });
    ctx.restore();
  });
}
let dirty = false;
const note = [['#fff', 16], ['#1c1a2b', 3]] as const;
const NOTE = new Path2D('M-14 22a15 11 -20 1 0 22 9V-22c12 4 20 12 16 28 10-14 8-34-16-50V14C2 8-8 12-14 22Z');

function render() {
  const turned = Math.abs(((turn.value % 360) + 360) % 360 - 180) < 90;
  if (portrait && !turned) portrait.draw(pose);
  const shiver = still ? 0 : (tremble > 0 ? Math.sin(time * 90) * tremble * 1.1 : 0) + (mood.anger > 78 && !mood.turned ? Math.sin(time * 76) * 0.35 : 0);
  standee.style.transform = `rotateZ(${(tilt.value * 0.42 + shiver).toFixed(3)}deg) rotateX(${(nod.value * 0.5).toFixed(3)}deg) rotateY(${turn.value.toFixed(2)}deg)`;

  // 他一晃，底下的塔跟著晃，越下面越晚、越小
  const busy = trail.some((v) => Math.abs(v) > 0.05);
  if (busy || swayed) {
    tiers.forEach((el, i) => {
      const x = busy ? trail[Math.min(trail.length - 1, i * 4)] * 0.95 * Math.exp(-i / 6) : 0;
      el.style.transform = x ? `translateX(${x.toFixed(2)}px)` : '';
    });
    swayed = busy;
  }

  const tip = demo.t >= 0 ? demo.tip : finePointer && hand && !mood.turned && (held || (front.matches(':hover') && onHim(hand))) ? hand : null;
  front.classList.toggle('gloved', !!tip && demo.t < 0);
  glove.style.opacity = tip ? '1' : '0';
  if (tip) {
    const k = stage.clientWidth / FIGURE.width;
    const width = glove.clientWidth;
    const lead = held ? 0 : demo.t < 0 ? 10 : 0;
    glove.style.transform = `translate(${((tip.x + PAD + lead) * k - width * 0.045).toFixed(1)}px, ${((tip.y + PAD) * k - width * 0.25).toFixed(1)}px) rotate(${held ? -4 : 3}deg)`;
  }
  drawFx();
}

standee.addEventListener('animationend', () => {
  tilt.kick(16);
  nod.kick(-30);
  hair.y.kick(700);
  sound.thud({ freq: 90, gain: 0.7 });
});

const loop = createLoop({ element: stage, update, render });
mountMuteButton($<HTMLButtonElement>('mute'));
loop.start();

const img = front.querySelector('img')!;
createPortrait($<HTMLCanvasElement>('portrait'), img.src, '/images/about/parts.webp')
  .then((p) => {
    portrait = p;
    if (!p) return;
    p.draw(pose);
    front.classList.add('live');
  })
  .catch((error) => console.warn('頭像動不起來，改用靜態圖', error));
img.decode().then(() => {
  const c = document.createElement('canvas');
  c.width = PIXELS_W;
  c.height = PIXELS_H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, PIXELS_W, PIXELS_H);
  pixels = g.getImageData(0, 0, PIXELS_W, PIXELS_H).data;
}).catch(() => {});

/* ---------------- 磚塊旁邊亮出那件作品 ---------------- */
const peek = $('peek');
const [peekImg, peekName, peekText] = [peek.querySelector('img')!, peek.querySelector('strong')!, peek.querySelector('span')!];
const showPeek = (el: HTMLElement) => {
  if (!el.dataset.blurb) return;
  peekImg.hidden = !el.dataset.pic;
  if (el.dataset.pic) peekImg.src = el.dataset.pic;
  peekName.textContent = el.dataset.title ?? el.textContent;
  peekText.textContent = el.dataset.blurb;
  peek.hidden = false;
  const box = el.getBoundingClientRect();
  const x = clamp(box.left + box.width / 2 - peek.offsetWidth / 2, 8, innerWidth - peek.offsetWidth - 8);
  const above = box.top - peek.offsetHeight - 14;
  peek.style.transform = `translate(${x}px, ${above > 60 ? above : box.bottom + 14}px)`;
};
if (finePointer) {
  const tower = $('tower');
  tower.addEventListener('pointerover', (event) => {
    const brick = (event.target as Element).closest<HTMLElement>('.brick');
    if (brick) showPeek(brick);
    else peek.hidden = true;
  });
  tower.addEventListener('pointerleave', () => (peek.hidden = true));
  tower.addEventListener('focusin', (event) => (event.target as Element).matches(':focus-visible') && showPeek(event.target as HTMLElement));
  tower.addEventListener('focusout', () => (peek.hidden = true));
  window.addEventListener('scroll', () => (peek.hidden = true), { passive: true });
}

debug({ mood, pose, loop, poke, pluck, demo, flip: () => { mood.anger = 95; poke(NOSE, 'nose'); } });
