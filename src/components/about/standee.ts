/**
 * 關於我的互動：把手指、脾氣、畫面、聲音接起來。
 * 只在這一頁載入一次。沒有 WebGL2 的話，立牌還是能戳、能翻臉，只是臉不會動。
 */
import {
  clamp, createLoop, createParticles, createSpring, damp, debug, ease, lerp, mountMuteButton, onDrag, reducedMotion, sound,
} from '@/lib/kit';
import { FIGURE, GEARS, PAD, STRINGS, VIOLIN, gearAt, stringAt, stringOffset, zoneAt, type Zone } from './anatomy';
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
/** 還要鬥雞眼、瞪大眼、閉左眼、閉右眼幾秒 */
let cross = 0;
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

/** 縮小的透明度圖，用來判斷手指底下是不是他，不然戳到頭髮旁邊的空氣他也會叫 */
let alpha: Uint8ClampedArray | null = null;
const ALPHA_W = 280;
const ALPHA_H = 274;
const onHim = ({ x, y }: Vec) => {
  if (!alpha) return true;
  const px = Math.floor(((x + PAD) / FIGURE.width) * ALPHA_W);
  const py = Math.floor(((y + PAD) / FIGURE.height) * ALPHA_H);
  return px >= 0 && py >= 0 && px < ALPHA_W && py < ALPHA_H && alpha[(py * ALPHA_W + px) * 4 + 3] > 100;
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
const noises: Record<Exclude<Zone, 'violin'>, (x: number) => void> = {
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
function poke(p: Vec, zone: Zone, demo = false) {
  if (zone === 'violin') return;
  const side = clamp((p.x - 512) / 512, -1, 1);
  pose.dent = [p.x, p.y];
  depth.kick(demo ? 9 : 13);
  tilt.kick(side * (zone === 'plate' || zone === 'coat' ? 26 : 15) + (Math.random() - 0.5) * 6);
  nod.kick(-26);
  hair.x.kick(side * 260 + (Math.random() - 0.5) * 120);
  hair.y.kick(-140);
  blink = Math.max(blink, 0.9);
  if (!demo) noises[zone](p.x);

  if (zone === 'nose') { cross = 1.1; wide = 1.1; puff.kick(5); }
  if (zone === 'lens') { shut[p.x < 508 ? 0 : 1] = 0.7; wide = 0.5; }
  if (zone === 'beard') { mouth.kick((side < 0 ? 1 : -1) * 9 + 6); }
  if (zone === 'hair') { hair.x.kick(side * 900); hair.y.kick(-520); wide = 0.5; }
  if (zone === 'gear') {
    gearSpeed += 15;
    const g = GEARS[gearAt(p.x, p.y) ?? 0];
    sparks.burst({ x: g.cx, y: g.cy, count: 10, speed: [240, 520], life: [0.16, 0.36], size: [10, 22], drag: 3 });
  }
  if (zone === 'belly') { tremble = 0.8; wide = 0.9; puff.kick(8); }

  const wasTurned = mood.turned;
  const line = mood.poke(zone, demo);
  say(line, 2.2, demo);
  if (mood.turned && !wasTurned) flip();
}

function pluck(i: number, demo = false) {
  ring[i] = 6.5;
  const t = VIOLIN.bridge + 60;
  const d = stringOffset(i, t);
  const p = { x: VIOLIN.ax + VIOLIN.ux * t - VIOLIN.uy * d, y: VIOLIN.ay + VIOLIN.uy * t + VIOLIN.ux * d };
  if (!demo) {
    sound.pluck(STRINGS[i].note, { gain: 0.55, release: 1.5, pan: 0.25, id: `string${i}`, gap: 60 });
    sound.tone({ freq: STRINGS[i].note, type: 'triangle', attack: 0.01, release: 0.7, gain: 0.07, id: `body${i}` });
  }
  notes.burst({ x: p.x, y: p.y, count: 1, angle: -1.1 + (i - 1.5) * 0.22, spread: 0.3, speed: [420, 560], life: [1.5, 2.1], size: [44, 60], spin: [-0.7, 0.7], gravity: -40, drag: 1.5 });
  smile = 1;
  tilt.kick(3);
  if (!demo) say(mood.pluck(i));
}

function flip() {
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
let lastString: number | null = null;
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
    tap = null;
    if (!onHim(p) || mood.turned) return false;
    zone = zoneAt(p.x, p.y);
    // 手指只有在臉和琴上才抓得住，其他地方讓頁面照常捲；點一下還是算戳
    if (p.event.pointerType === 'touch' && !['nose', 'lens', 'beard', 'violin'].includes(zone)) {
      tap = { x: p.x, y: p.y };
      return false;
    }
    hand = p;
    if (zone === 'violin') {
      lastString = stringAt(p.x, p.y);
      if (lastString !== null) pluck(lastString);
      return;
    }
    held = true;
    front.classList.add('holding');
    pose.grab = [p.x, p.y];
    pose.grip = zone === 'nose' ? 58 : zone === 'hair' ? 105 : zone === 'plate' ? 120 : 74;
    pull.x.value = pull.y.value = 0;
    depth.target = 0.28;
    poke(p, zone);
  },
  move(p) {
    hand = p;
    if (zone === 'violin') {
      const s = stringAt(p.x, p.y);
      if (s !== null && s !== lastString) {
        // 刷太快會跳過中間的弦，補上
        const from = lastString ?? s;
        for (let i = from; i !== s; i += Math.sign(s - from)) if (i !== from) pluck(i);
        pluck(s);
      }
      lastString = s;
      return;
    }
    if (!held || mood.turned) return;
    let [x, y] = [p.x - pose.grab[0], p.y - pose.grab[1]];
    const reach = zone === 'plate' || zone === 'coat' || zone === 'belly' ? 34 : 105;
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
  end: release,
});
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
  if (b.dataset.string) return pluck(Number(b.dataset.string));
  glance = p;
  glanceFor = 1.5;
  poke(p, b.dataset.zone as Zone);
});

window.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'touch') return;
  hand = toArt(event);
  if (event.target instanceof Node && front.contains(event.target) && onHim(hand)) wake();
}, { passive: true });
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
function wake() {
  away = 0;
  demo.on = false;
  demo.t = -1;
}
function runDemo(dt: number) {
  away += dt;
  // 玩到一半走開很久，手套再出來一次
  if (!demo.on) {
    if (still || mood.turned || held || away < 24) return;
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
  demo.tip = { x: target.x + far, y: target.y + off * 240 };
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
  pose.frown = damp(pose.frown, clamp(rage * 1.35 - smile * 0.6, -0.4, 1.2), 8, dt);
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
  c.width = ALPHA_W;
  c.height = ALPHA_H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, ALPHA_W, ALPHA_H);
  alpha = g.getImageData(0, 0, ALPHA_W, ALPHA_H).data;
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
