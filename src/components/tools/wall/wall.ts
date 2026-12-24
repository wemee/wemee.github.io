/**
 * 洞洞板的行為：東西會晃、抓得住、拿得下來；檔案掛上來，能處理它的工具會亮。
 * 沒有 JavaScript 時整面牆就是九個連結，照樣能用。
 */
import { createLoop, debug, mountMuteButton, reducedMotion, sound } from '@/lib/kit';
import { kindOf, kindOfText, maybeTakes, whoTakes, type Hint, type Kind, type Taker } from '@/lib/tools/kinds';
import { putHandoff, sweepHandoff, takeHandoff, type Handed } from '@/lib/tools/handoff';
import { ago, recent, touch } from '@/lib/tools/recent';
import { createSwing, isStill, pushSwing, stepSwing, type Swing } from '@/lib/tools/swing';
import { copyButton, createIntake, formatBytes, say, type Hover } from '@/components/tools/shared';
import { peek } from './peek';

/** 再大就不經過 IndexedDB，記憶體會先撐不住 */
const TOO_BIG = 150e6;

interface Hung {
  id: string;
  el: HTMLElement;
  swing: Swing;
  /** 從掛鉤到最低點，單位是洞距 */
  length: number;
  sound: string;
  paint(): void;
}
interface Tool extends Hung {
  el: HTMLAnchorElement;
  title: string;
  does: HTMLElement;
  blurb: HTMLElement;
}
interface Item extends Handed {
  kind: Kind;
  name: string;
  detail: string;
  hint: Hint;
  /** 掛給人看的那一個。一次丟好幾個時是第一個認得的，不一定是第一個 */
  main?: File;
  /** 掃出來的 QR 碼內容 */
  qr?: string;
  sample?: boolean;
}

const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector<T>(selector)!;

const wall = $('#wall');
const board = $('.board', wall);
const list = $('ul', board);
const yours = $('#yours');
const sheet = $('.sheet', yours);
const lead = $('.lead', board);
const calm = reducedMotion();

const idleLead = [...lead.childNodes];
let resting: (Node | string)[] = idleLead;
/** 標題下面那句話。瞄準工具時會暫時換掉，移開要換得回來 */
const tell = (...words: (Node | string)[]) => lead.replaceChildren(...(resting = words));

/* ================= 晃 ================= */

function hung(el: HTMLElement, id: string, kind: string, length: number, period: number, rest = 0): Hung {
  const swing = createSwing(period, rest);
  const art = $('.art', el);
  const shade = el.querySelector<SVGElement>('.shade');
  const dangles = [...el.querySelectorAll<SVGElement>('.dangle')];
  return {
    id, el, swing, length, sound: kind,
    paint() {
      const turn = `rotate(${swing.angle.toFixed(2)}deg)`;
      art.style.transform = turn;
      if (shade) shade.style.transform = turn;
      for (const d of dangles) d.style.transform = `rotate(${(swing.lag * (d.classList.contains('slow') ? 0.6 : 1)).toFixed(2)}deg)`;
    },
  };
}

const tools: Tool[] = [...list.querySelectorAll<HTMLAnchorElement>('.tool')].map((el) => {
  const { tool = '', length, period, crooked, sound: kind = '' } = el.dataset;
  return {
    ...hung(el, tool, kind, Number(length), Number(period), Number(crooked)),
    el,
    title: $('strong', el).textContent!,
    does: $('.does', el),
    blurb: $('.blurb', el),
  };
});
const mine = hung(sheet, 'yours', 'paper', 5, 1.2);
const everything: Hung[] = [...tools, mine];

let held: Hung | null = null;
const loop = createLoop({
  element: board,
  update(dt) {
    let moving = false;
    for (const t of everything) {
      if (t === held) continue;
      stepSwing(t.swing, dt);
      moving ||= !isStill(t.swing);
    }
    if (!moving && !held) loop.pause(); // 都停了就不要再燒電
  },
  render() {
    for (const t of everything) t.paint();
  },
});

function push(t: Hung, by: number): void {
  if (calm) return;
  pushSwing(t.swing, by);
  loop.start();
}

/** 每種東西碰到有自己的一小聲。很小聲，連續碰也不會變成噪音 */
function knock(t: Hung, strength = 1): void {
  const gain = 0.05 * Math.min(strength, 1.6);
  const o = { id: `knock:${t.id}`, gap: 170 };
  const jitter = 1 + (Math.random() - 0.5) * 0.06;
  switch (t.sound) {
    case 'paper': sound.noise({ ...o, release: 0.09, gain, filter: { type: 'highpass', freq: 3200 } }); break;
    case 'metal': sound.tone({ ...o, freq: 1480 * jitter, type: 'triangle', release: 0.35, gain }); sound.tone({ freq: 3710 * jitter, release: 0.18, gain: gain * 0.5 }); break;
    case 'keys': for (let i = 0; i < 4; i++) sound.tone({ freq: 3000 + Math.random() * 2600, type: 'triangle', release: 0.09, gain: gain * 0.8, delay: i * 0.035 * Math.random() + i * 0.02 }); break;
    case 'wood': sound.thud({ ...o, freq: 320 * jitter, release: 0.07, gain: gain * 3 }); break;
    case 'bell': sound.tone({ ...o, freq: 2093 * jitter, release: 0.8, gain: gain * 0.9 }); sound.tone({ freq: 5274 * jitter, release: 0.3, gain: gain * 0.35 }); break;
    default: sound.click({ ...o, freq: 900 * jitter, gain: gain * 2.4 });
  }
}

/** 掛鉤在視窗的哪裡，與一格洞距是幾 px */
function hookOf(t: Hung): { x: number; y: number; u: number } {
  const box = $('.rig', t.el === sheet ? yours : t.el).getBoundingClientRect();
  const u = box.width / 6;
  return { x: box.left + box.width / 2, y: box.top + u, u };
}

let lastPointer = { x: 0, y: 0, t: 0 };
/** 手掃過去：在鉤子下方越遠的地方推，力臂越長 */
function brush(x: number, y: number, now: number): void {
  const dt = Math.min(Math.max(now - lastPointer.t, 8), 60);
  const vx = (x - lastPointer.x) / dt;
  const vy = (y - lastPointer.y) / dt;
  const fresh = now - lastPointer.t < 120;
  lastPointer = { x, y, t: now };
  if (!fresh || held) return;
  for (const t of everything) {
    if (t === mine && sheet.hidden) continue;
    const hook = hookOf(t);
    const rx = (x - hook.x) / hook.u;
    const ry = (y - hook.y) / hook.u;
    if (ry < 0 || ry > t.length + 0.2 || Math.abs(rx) > 2) continue;
    const by = Math.max(-46, Math.min(46, ((rx * vy - ry * vx) / t.length) * 26));
    if (Math.abs(by) < 2) continue;
    push(t, by);
    if (Math.abs(by) > 9) knock(t, Math.abs(by) / 30);
  }
}

/* ================= 抓著甩、點了拿下來 ================= */

let grab: { t: Hung; x: number; y: number; from: number; dragged: boolean; last: number } | null = null;
let swallowClick = false;

const angleAt = (t: Hung, x: number, y: number) => {
  const hook = hookOf(t);
  return (-Math.atan2(x - hook.x, Math.max(y - hook.y, hook.u)) * 180) / Math.PI;
};

list.addEventListener('pointerdown', (e) => {
  swallowClick = false;
  const t = tools.find((tool) => tool.el === (e.target as Element).closest('.tool'));
  if (!t || e.button !== 0 || calm) return;
  grab = { t, x: e.clientX, y: e.clientY, from: angleAt(t, e.clientX, e.clientY) - t.swing.angle, dragged: false, last: e.timeStamp };
});
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') wake();
  if (grab) {
    if (!grab.dragged && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) > 7) {
      grab.dragged = true;
      held = grab.t;
      held.swing.rest = 0;
      knock(held);
      loop.start();
    }
    if (held) {
      const angle = Math.max(-42, Math.min(42, angleAt(held, e.clientX, e.clientY) - grab.from));
      const dt = Math.max((e.timeStamp - grab.last) / 1000, 0.008);
      held.swing.speed = Math.max(-240, Math.min(240, (angle - held.swing.angle) / dt));
      held.swing.angle = angle;
      grab.last = e.timeStamp;
    }
    return;
  }
  if (e.pointerType === 'mouse') brush(e.clientX, e.clientY, e.timeStamp);
});
const letGo = () => {
  if (grab?.dragged) {
    swallowClick = true;
    knock(grab.t);
  }
  grab = null;
  held = null;
};
addEventListener('pointerup', letGo);
addEventListener('pointercancel', letGo);

list.addEventListener('click', (e) => {
  const t = tools.find((tool) => tool.el === (e.target as Element).closest('.tool'));
  if (!t) return;
  if (swallowClick) {
    swallowClick = false;
    return e.preventDefault(); // 剛剛是在甩它，不是要用它
  }
  // 想開新分頁的照瀏覽器原本的方式走
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  void take(t, item && !item.sample && takersOf(item).some((x) => x.id === t.id) ? item : null);
});

const prefetched = new Set<string>();
/** 手靠近就先把下一頁抓好，拿下來的動畫剛好蓋住載入 */
function prefetch(t: Tool): void {
  if (prefetched.has(t.id)) return;
  prefetched.add(t.id);
  const link = document.createElement('link');
  link.rel = 'prefetch';
  link.href = t.el.href;
  document.head.append(link);
}
for (const t of tools) {
  t.el.addEventListener('pointerenter', () => prefetch(t));
  t.el.addEventListener('focus', () => {
    prefetch(t);
    if (t.el.matches(':focus-visible')) push(t, 26);
  });
}

let leaving = false;
async function take(t: Tool, carry: Item | null): Promise<void> {
  if (leaving) return;
  leaving = true;
  stopDemo();
  touch(t.id);
  sound.tone({ freq: 1150, to: 2300, type: 'triangle', release: 0.1, gain: 0.12 });
  sound.noise({ release: 0.05, gain: 0.06, filter: { type: 'highpass', freq: 4000 } });

  // 朝畫面中間飛過來，同時變大，像是真的拿到眼前
  const hook = hookOf(t);
  t.el.style.setProperty('--tx', `${((innerWidth / 2 - hook.x) * 0.45).toFixed(0)}px`);
  t.el.style.setProperty('--ty', `${((innerHeight / 2 - hook.y - t.length * hook.u * 0.5) * 0.45).toFixed(0)}px`);
  t.el.classList.add('taken');
  wall.classList.add('leaving');
  if (carry) {
    yours.classList.add('gone');
    tell(`「${t.title}」接住了。`);
  }

  const [handed] = await Promise.all([
    carry ? carry.files.reduce((n, f) => n + f.size, 0) < TOO_BIG && putHandoff(t.id, carry) : true,
    new Promise((done) => setTimeout(done, calm ? 0 : 300)),
  ]);
  if (!handed) {
    const sorry = '這個檔案帶不過去（太大，或瀏覽器不讓我暫存）。進去之後再選一次就好。';
    putBack();
    tell(sorry);
    say(sorry);
    return;
  }
  location.assign(t.el.href);
}

function putBack(): void {
  leaving = false;
  wall.classList.remove('leaving');
  yours.classList.remove('gone');
  for (const t of tools) t.el.classList.remove('taken');
}

/* ================= 檔案掛上來 ================= */

let item: Item | null = null;
let picture = '';

const takersOf = (it: Item): Taker[] => whoTakes(it.kind, it.hint);

/** 亮起會處理的，其他退後。null 是全部恢復原狀 */
function light(takers: Taker[] | null): void {
  wall.classList.toggle('asking', takers !== null);
  for (const t of tools) {
    const taker = takers?.find((x) => x.id === t.id);
    const was = t.el.classList.contains('can');
    t.el.classList.toggle('can', !!taker);
    t.does.hidden = !taker;
    t.blurb.hidden = !!taker;
    if (taker) t.does.textContent = taker.does;
    if (taker && !was) push(t, (Math.random() < 0.5 ? -1 : 1) * 55);
  }
}

const names = (takers: Taker[]) => takers.map((x) => tools.find((t) => t.id === x.id)!.title).join('、');

/** 副檔名，沒有就是空字串 */
const extOf = (it: Item) => /\.([a-z0-9]{1,8})$/i.exec(it.main?.name ?? it.name)?.[1].toUpperCase() ?? '';

function describe(it: Item): string {
  const takers = takersOf(it);
  const ext = extOf(it);
  if (it.kind === 'other') return `這面牆還沒有會處理${ext ? ` ${ext} ` : '這種檔案'}的工具。`;
  if (takers.length === 1) return `只有「${names(takers)}」會處理它。`;
  return '亮起來的都會處理它，挑一支。';
}

/** 說明掛上來的是什麼：誰會處理，圖裡有 QR 碼就直接念出來 */
function explain(it: Item): void {
  tell(it.qr ? '這張圖裡有 QR 碼，內容在下面。' : describe(it));
  const found = $('.found', board);
  found.hidden = !it.qr;
  if (!it.qr) return;
  $('.found-text', found).textContent = it.qr;
  const link = $<HTMLAnchorElement>('a', found);
  link.hidden = !/^https?:\/\//i.test(it.qr);
  if (!link.hidden) link.href = it.qr;
}

function hang(next: Item): void {
  stopDemo();
  item = next;
  show(next);
  explain(next);
  if (next.kind === 'other') for (const t of tools) push(t, 95); // 沒人會：整面牆搖搖頭
  say(`${next.name}，${next.detail}。${next.kind === 'other' ? describe(next) : `會處理的工具：${names(takersOf(next))}。`}`);
  // 夾子喀一聲，亮的那幾支依序響
  sound.click({ freq: 2600, gain: 0.25 });
  takersOf(next).forEach((_, i) => sound.pluck(['E5', 'G5', 'B5', 'D6'][i] ?? 'E6', { delay: 0.12 + i * 0.09, gain: 0.16 }));
  if (next.kind === 'image') void scan(next);
}

async function scan(it: Item): Promise<void> {
  let seen: Awaited<ReturnType<typeof peek>>;
  try {
    seen = await peek(it.main!);
  } catch (error) {
    console.warn('[wall] 圖打不開，略過掃描', error);
    return;
  }
  it.hint = { qr: !!seen.qr, scribble: seen.scribble };
  it.qr = seen.qr ?? undefined;
  // 掃到一半已經換別的檔案了，或手上正拿著別的
  if (item !== it || leaving || dragKey) return;
  arrange(() => light(takersOf(it)));
  if (!it.qr) return;
  explain(it);
  say(`圖裡有 QR 碼：${it.qr}`);
}

function show(it: Item): void {
  // 沒人會的時候不用把大家都調暗：工具還是能用
  const takers = it.kind === 'other' ? null : takersOf(it);
  const face = $('.face', sheet);
  URL.revokeObjectURL(picture);
  if (it.text && !it.files.length) {
    const words = document.createElement('q');
    words.textContent = it.text.trim().slice(0, 160);
    face.replaceChildren(words);
  } else {
    // 先寫副檔名，瀏覽器打得開的再換成圖：Safari 連 HEIC、TIFF 都打得開，其他瀏覽器就留著字
    const ext = document.createElement('b');
    ext.textContent = extOf(it) || '？';
    ext.style.setProperty('--n', String(ext.textContent.length));
    face.replaceChildren(ext);
    if (it.main && /^(image|heic|tiff|svg)$/.test(it.kind)) {
      const img = new Image();
      img.alt = '';
      img.onload = () => ext.isConnected && face.replaceChildren(img);
      img.src = picture = URL.createObjectURL(it.main);
    }
  }
  $('.name', sheet).textContent = it.name;
  $('.detail', sheet).textContent = it.detail;
  sheet.classList.toggle('sample', !!it.sample);
  sheet.classList.toggle('many', it.files.length > 1);
  sheet.hidden = false;
  $('.found', board).hidden = true;
  yours.classList.add('has');
  yours.classList.toggle('sample', !!it.sample);
  Object.assign(mine.swing, { angle: 0, speed: 0, lag: 0, lagSpeed: 0 });
  push(mine, 90);
  if (it.sample) light(takers);
  else arrange(() => light(takers));
}

function takeDown(): void {
  item = null;
  sheet.hidden = true;
  $('.found', board).hidden = true;
  yours.classList.remove('has', 'sample');
  URL.revokeObjectURL(picture);
  picture = '';
  tell(...idleLead);
  arrange(() => light(null));
}

/** 手機是直的一條牆，會處理的可能在畫面外：讓它們跳到最前面。桌機整面都看得到，留在原位 */
function arrange(change: () => void): void {
  const cells = tools.map((t) => t.el.parentElement!);
  const moves = getComputedStyle(list).display === 'grid' && !demoing;
  const before = cells.map((c) => c.getBoundingClientRect());
  change();
  const order = item && moves ? takersOf(item).map((x) => x.id) : [];
  tools.forEach((t, i) => (cells[i].style.order = moves ? String(order.includes(t.id) ? order.indexOf(t.id) - 9 : 0) : ''));
  if (!moves || calm) return;
  cells.forEach((cell, i) => {
    const now = cell.getBoundingClientRect();
    const dx = before[i].left - now.left;
    const dy = before[i].top - now.top;
    if (!dx && !dy) return;
    cell.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.3,1.25,.5,1)' });
  });
}

function fromFiles(files: File[]): Item {
  // 混著丟的時候照第一個認得的走
  const main = files.find((f) => kindOf(f) !== 'other') ?? files[0];
  return {
    files, main, text: '', kind: kindOf(main), hint: {},
    name: main.name,
    detail: (files.length > 1 ? `共 ${files.length} 個，` : '') + formatBytes(files.reduce((n, f) => n + f.size, 0)),
  };
}

function fromText(text: string): Item {
  const kind = kindOfText(text);
  return {
    files: [], text, kind, hint: { length: text.trim().length },
    name: kind === 'url' ? '一個網址' : kind === 'number' ? '一組號碼' : '一段文字',
    detail: `${text.trim().length} 個字`,
  };
}

/** 手上拿著東西時，離哪支亮著的工具最近（不必剛好壓在上面） */
function aimAt(x: number, y: number): Tool | null {
  let best: Tool | null = null;
  let nearest = Infinity;
  for (const t of tools) {
    if (!t.el.classList.contains('can')) continue;
    const hook = hookOf(t);
    const d = Math.hypot(x - hook.x, y - (hook.y + hook.u * 2.6)) / hook.u;
    if (d < 3.4 && d < nearest) [best, nearest] = [t, d];
  }
  return best;
}

let aimed: Tool | null = null;
function aim(next: Tool | null): void {
  if (next === aimed) return;
  aimed?.el.classList.remove('aim');
  next?.el.classList.add('aim');
  if (next) {
    push(next, 70);
    prefetch(next);
  }
  aimed = next;
  lead.replaceChildren(...(next ? [`放手，「${next.title}」接住。`] : resting));
}

let dragKey = '';
function hover(h: Hover | null): void {
  if (!h) {
    if (!dragKey) return; // 剛放手，receive 已經接走了
    aim(null);
    dragKey = '';
    wall.classList.remove('dragging');
    if (!item) return takeDown();
    show(item);
    explain(item);
    return;
  }
  wake();
  stopDemo();
  const key = h.text ? 'text' : `files:${h.types}`; // type 可能全是空字串
  if (key !== dragKey) {
    dragKey = key;
    wall.classList.add('dragging');
    $('.found', board).hidden = true;
    const takers = h.text ? whoTakes('text') : maybeTakes(h.types);
    light(takers);
    tell(takers.length ? '放到亮著的工具上，或先掛在牆上。' : '這個目前沒有工具會處理。');
  }
  aim(aimAt(h.x, h.y));
}

function receive(next: Item): void {
  const target = aimed;
  aim(null);
  dragKey = '';
  wall.classList.remove('dragging');
  if (target && takersOf(next).some((x) => x.id === target.id)) {
    item = next;
    show(next);
    void take(target, next);
  } else {
    if (target) push(target, 180); // 看到真正的檔名才發現它不會
    hang(next);
  }
}

const intake = createIntake({
  multiple: true,
  onFiles: (files) => receive(fromFiles(files)),
  onText: (text) => receive(fromText(text)),
  onDrag: hover,
});
$('.pick', yours).addEventListener('click', intake.pick);
$('.off', yours).addEventListener('click', () => {
  takeDown();
  $('.pick', yours).focus({ preventScroll: true });
});
addEventListener('keydown', (e) => {
  wake();
  if (e.key === 'Escape' && item && !document.querySelector('dialog[open]')) takeDown();
});
copyButton($('.found button', board), () => $('.found-text', board).textContent!);

/* ---- 已經掛上來的那張，也可以用手拿去給工具（觸控一樣） ---- */
let carry: { x: number; y: number; moved: boolean } | null = null;
sheet.addEventListener('pointerdown', (e) => {
  if (!item || item.sample || (e.target as Element).closest('button')) return;
  carry = { x: e.clientX, y: e.clientY, moved: false };
  sheet.setPointerCapture(e.pointerId);
});
sheet.addEventListener('pointermove', (e) => {
  if (!carry) return;
  const dx = e.clientX - carry.x;
  const dy = e.clientY - carry.y;
  if (!carry.moved && Math.hypot(dx, dy) < 6) return;
  carry.moved = true;
  wall.classList.add('carrying');
  sheet.style.translate = `${dx}px ${dy}px`;
  aim(aimAt(e.clientX, e.clientY));
});
const putDown = () => {
  if (!carry) return;
  carry = null;
  wall.classList.remove('carrying');
  const target = aimed;
  aim(null);
  if (target && item) return void take(target, item);
  const from = sheet.style.translate;
  sheet.style.translate = '';
  if (from && !calm) sheet.animate([{ translate: from }, { translate: '0 0' }], { duration: 380, easing: 'cubic-bezier(.3,1.4,.5,1)' });
  if (from) push(mine, 60);
};
sheet.addEventListener('pointerup', putDown);
sheet.addEventListener('pointercancel', putDown);

/* ================= 沒人碰的時候自己示範 ================= */

const sample = (name: string, detail: string, kind: Kind, hint: Hint = {}, text = ''): Item =>
  ({ name, detail, kind, hint, text, files: [], sample: true });
const SAMPLES: Item[] = [
  sample('IMG_2041.HEIC', '例如：電腦打不開的照片', 'heic'),
  sample('會議記錄.txt', '例如：一份文字檔', 'text'),
  sample('大頭照.jpg', '例如：一張大頭照', 'image', { qr: false }),
  sample('一個網址', '例如：複製來的連結', 'url', {}, 'https://wemee.github.io/'),
];
let demoing = false;
let demoTimer = 0;
let turn = 0;

function demo(): void {
  if (item || leaving || document.hidden) return scheduleDemo(4000);
  demoing = true;
  wall.classList.add('demo');
  if (turn % 2 === 0) show(SAMPLES[(turn / 2) % SAMPLES.length]);
  else takeDown();
  demoTimer = window.setTimeout(demo, turn++ % 2 === 0 ? 3400 : 900);
}
function scheduleDemo(ms: number): void {
  clearTimeout(demoTimer);
  if (!calm) demoTimer = window.setTimeout(demo, ms);
}
function stopDemo(): void {
  clearTimeout(demoTimer);
  if (!demoing) return;
  demoing = false;
  wall.classList.remove('demo');
  if (turn % 2) turn++; // 下次從下一個範例開始
  if (!item) takeDown();
}
/** 有人在操作：示範讓位，閒下來再演 */
function wake(): void {
  if (!item) stopDemo();
  scheduleDemo(14_000);
}
addEventListener('touchstart', wake, { passive: true });

/* ================= 手機：捲動和傾斜也會讓牆晃 ================= */

let lastScroll = scrollY;
addEventListener('scroll', () => {
  const by = Math.max(-40, Math.min(40, scrollY - lastScroll));
  lastScroll = scrollY;
  if (Math.abs(by) < 3) return;
  tools.forEach((t, i) => push(t, by * (i % 2 ? 0.55 : -0.45)));
}, { passive: true });

// Android 直接給；iPhone 要跳授權視窗，為了一點晃動不值得問
addEventListener('deviceorientation', ({ gamma }) => {
  if (gamma === null || calm) return;
  const tilt = Math.max(-13, Math.min(13, -gamma * 0.5));
  for (const t of everything) {
    if (Math.abs(t.swing.rest - tilt) < 0.6) continue;
    t.swing.rest = tilt;
    loop.start();
  }
});

/* ================= 開場 ================= */

function tapeRecent(): void {
  for (const t of tools) $('.tape', t.el).hidden = true;
  for (const { id, at } of recent().slice(0, 3)) {
    const t = tools.find((tool) => tool.id === id);
    if (!t || Date.now() - at > 14 * 86_400_000) continue;
    const tape = $('.tape', t.el);
    tape.textContent = `${ago(at)}用過`;
    tape.hidden = false;
  }
}

/** 剛掛好，整面牆都還在晃；剛還回來的那支晃最大 */
function arrive(): void {
  tapeRecent();
  const [last] = recent();
  const back = last && Date.now() - last.at < 30 * 60_000 ? last.id : '';
  tools.forEach((t, i) => push(t, (i % 2 ? 1 : -1) * (t.id === back ? 150 : t.swing.rest ? 11 : 24 + ((i * 37) % 30))));
}

mountMuteButton($<HTMLButtonElement>('.mute', board));
addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  // 按上一頁回來，瀏覽器還原的是「拿走」那一刻的畫面
  putBack();
  takeDown();
  arrive();
});
wall.classList.add('live');
arrive();
scheduleDemo(1500);
void takeHandoff('wall').then(sweepHandoff); // 上次帶出去沒人領的，回到牆前就丟掉

debug({ tools, hang: (files: File[]) => hang(fromFiles(files)), paste: (text: string) => hang(fromText(text)), stopDemo, loop, putHandoff, takeHandoff });
