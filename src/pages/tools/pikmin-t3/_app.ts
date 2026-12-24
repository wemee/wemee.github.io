import { createIntake, say } from '@/components/tools/shared';
import { clamp, debug, keepAwake, mountMuteButton, read, reducedMotion, share, sound, write } from '@/lib/kit';
import { BEDS, freeBed, freeKind, KEY, LINGER, readBeds, writeBeds, type Bed } from '@/lib/pikmin/beds';
import { calendar, fromHash, popsOf, toHash, toText, type Pop } from '@/lib/pikmin/carry';
import { depthOf } from '@/lib/pikmin/ground';
import { drawMushroom, heightOf, SPECIES } from '@/lib/pikmin/mushrooms';
import { timeOfShot } from '@/lib/pikmin/shot';
import { clock, countdown, digitsFrom, EXTRA, HOT, left, MAX_DIGITS, parseDigits, popAt, spoken } from '@/lib/pikmin/time';
import * as noises from './_noises';
import { keepOffline, notify, rest } from './_awake';
import { createStage, type Item, type Placed } from './_stage';

declare global {
  interface Window {
    __pikminGift?: string;
  }
}

const root = document.querySelector<HTMLElement>('[data-pk]')!;
const $ = <T extends HTMLElement = HTMLElement>(selector: string, from: ParentNode = root) => from.querySelector<T>(selector)!;
const world = $('.pk-world');
const pad = $('.pk-pad');
const entry = $('.pk-entry');
const detail = $('.pk-detail');
const shotBox = $('.pk-shot');
const labels = $('.pk-labels');
/** 左右兩欄：桌機，或手機橫著拿。條件和 _pikmin.css 一樣 */
const wideScreen = matchMedia('(min-width: 860px), (min-width: 620px) and (max-height: 480px)');
const lowScreen = matchMedia('(min-width: 620px) and (max-height: 480px)');

/** 驗收時快轉用，平常是 0 */
let skew = 0;
const now = () => Date.now() + skew;

// ── 存檔 ──

const saved = readBeds(localStorage.getItem(KEY), now());
let beds = saved.beds;
const save = () => {
  const ok = write(KEY, JSON.parse(writeBeds(beds, now())));
  if (!ok) toast('這個瀏覽器不讓我存東西，關掉就會不見');
};
const prefs = read<{ hinted?: boolean; pan?: number }>('wemee:pikmin', {}, (v) => !!v && typeof v === 'object');
const savePrefs = () => write('wemee:pikmin', prefs);

const nameOf = (bed: Bed) => bed.title.trim() || SPECIES[bed.kind].name;
const planted = () => beds.some((b) => b.at !== null);

// ── 狀態 ──

let digits = '';
/** 打第一個數字的那一刻；有截圖就是截圖的時間 */
let seenAt = 0;
let picked: number | null = null;
/** 「重新對時」：下一次種下去要種回哪個坑 */
let into: number | null = null;
let shots: { file: File; at: number | null; url: string }[] = [];
let shotCount = 0;
/** 每朵提醒過了沒：1 是最後一分鐘，2 是冒了 */
const told = new Map<number, number>();
beds.forEach((b, i) => b.at !== null && told.set(i, left(b.at, now()) <= 0 ? 2 : left(b.at, now()) < HOT - 5 ? 1 : 0));

// ── 沒人用的時候自己演一次 ──

interface Demo {
  started: number;
  round: number;
  typed: number;
  planted: boolean;
}
const SCRIPT = { digits: '1234', plant: 1.7, rush: 3, hot: 5.6, pop: 7.1, end: 10.6 };
/** 旁邊已經在睡的幾朵：第幾種、還有幾秒 */
const SLEEPERS = [[2, 41 * 60 + 8], [3, 27 * 60 + 40], [6, 72 * 60 + 15]] as const;
let demo: Demo | null = null;
const DEMO_ID = 1000;
const DEMO_FIRST = parseDigits(SCRIPT.digits) + EXTRA;
const demoLeft = (t: number): number => {
  if (t < SCRIPT.rush) return DEMO_FIRST - Math.max(0, t - SCRIPT.plant);
  if (t < SCRIPT.hot) {
    // 在土裡等速往上爬，不是等速過時間，不然最後一段會一閃就沒了
    const from = depthOf(DEMO_FIRST, 2400);
    const u = from + (depthOf(HOT, 2400) - from) * ((t - SCRIPT.rush) / (SCRIPT.hot - SCRIPT.rush));
    return 240 * (Math.exp(u * Math.log(1 + 2400 / 240)) - 1);
  }
  if (t < SCRIPT.pop) return HOT * (1 - (t - SCRIPT.hot) / (SCRIPT.pop - SCRIPT.hot));
  return SCRIPT.pop - t;
};
const demoKind = () => [0, 7, 4, 5, 10, 8][demo!.round % 6];

function demoItems(): Item[] {
  if (!demo) return [];
  const t = (performance.now() - demo.started) / 1000;
  if (t > SCRIPT.end + 0.8) {
    demo = { started: performance.now(), round: demo.round + 1, typed: 0, planted: false };
    return demoItems();
  }
  const typed = t > SCRIPT.plant ? 0 : clamp(Math.floor((t - 0.5) / 0.22) + 1, 0, SCRIPT.digits.length);
  if (typed !== demo.typed) {
    demo.typed = typed;
    if (typed) press(SCRIPT.digits[typed - 1]);
    paintEntry();
  }
  if (t > SCRIPT.plant && !demo.planted) {
    demo.planted = true;
    press('plant');
    stage.dropIn(DEMO_ID + 10 + demo.round);
  }
  const gone = DEMO_FIRST - demoLeft(t);
  const list = SLEEPERS.slice(0, wideScreen.matches ? 3 : 1).map(([kind, s], i) => ({ id: DEMO_ID + i, kind, left: s - gone }));
  if (t > SCRIPT.plant && t < SCRIPT.end) list.push({ id: DEMO_ID + 10 + demo.round, kind: demoKind(), left: demoLeft(t) });
  return list.sort((x, y) => x.left - y.left);
}

const startDemo = () => {
  if (planted() || reducedMotion()) return;
  demo = { started: performance.now(), round: 0, typed: 0, planted: false };
};
const stopDemo = () => {
  if (!demo) return;
  demo = null;
  paintEntry();
  paintSky();
};

/** 讓按鍵自己被按一下 */
function press(key: string) {
  const el = $(`[data-key="${key}"]`);
  el.classList.add('is-down');
  setTimeout(() => el.classList.remove('is-down'), 150);
}

// ── 土 ──

let live: Item[] = [];
const items = (): Item[] => {
  if (demo) return (live = demoItems());
  const t = now();
  live = beds
    .flatMap((b, id) => (b.at === null ? [] : [{ id, kind: b.kind, left: left(b.at, t) }]))
    .sort((a, b) => a.left - b.left || a.id - b.id);
  return live;
};

/** 天空現在該講誰：剛冒的那朵先講一分半，除非後面沒有別朵 */
const starId = (): number | null => {
  const out = live.filter((i) => i.left <= 0).sort((a, b) => b.left - a.left)[0];
  if (!out) return null;
  const next = live.find((i) => i.left > 0);
  return !next || (out.left > -90 && next.left > HOT) ? out.id : null;
};

const stage = createStage(world, {
  read: () => {
    const list = items();
    check();
    paintSky();
    paintLeft();
    const covered = wideScreen.matches ? 0 : root.classList.contains('is-open') ? pad.offsetHeight : $('.pk-dock').offsetHeight;
    roof = world.clientHeight - covered;
    root.classList.toggle('is-tight', roof < stage.land.ground);
    return {
      items: list,
      wide: wideScreen.matches && !lowScreen.matches,
      covered,
      star: starId(),
      rule: !!demo || list.length === 0,
    };
  },
  place: placeLabels,
  onLand: (depth, seconds) => noises.burrow(depth, seconds),
  onBurst: (id) => (noises.pop(id < BEDS), buzz([220, 90, 220, 90, 500])),
});

/** 沒碰過畫面就震動，Chrome 會在 console 抱怨 */
const buzz = (pattern: number[]) => {
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern);
};

// ── 菇旁邊的字，也是按鈕 ──

const labelOf = new Map<number, { el: HTMLButtonElement; name: HTMLElement; left: HTMLElement; at: string }>();
const setText = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};

function placeLabels(placed: Placed[]) {
  const seen = new Set<number>();
  const nextId = live.find((i) => i.left > 0)?.id;
  for (const p of placed) {
    const item = live.find((i) => i.id === p.id);
    if (!item) continue;
    seen.add(p.id);
    let label = labelOf.get(p.id);
    if (!label) {
      const li = document.createElement('li');
      const el = document.createElement('button');
      el.type = 'button';
      const name = document.createElement('span');
      const time = document.createElement('span');
      name.className = 'name';
      time.className = 'left';
      el.append(name, time);
      li.append(el);
      labels.append(li);
      if (p.id < BEDS) wire(el, p.id);
      else el.tabIndex = -1;
      labelOf.set(p.id, (label = { el, name, left: time, at: '' }));
    }
    const bed = beds[p.id];
    setText(label.name, p.id < BEDS ? nameOf(bed) : SPECIES[item.kind].name);
    setText(label.left, p.out ? (p.id < BEDS ? `${spoken(-item.left)}前` : '') : countdown(item.left));
    label.el.classList.toggle('is-out', p.out);
    label.el.classList.toggle('is-quiet', p.quiet);
    label.el.classList.toggle('is-next', p.id === nextId);
    label.el.classList.toggle('is-picked', p.id === picked);
    const pad = p.size * 0.5 + p.size * 0.12 + 8;
    const w = p.size * 1.25;
    const at = p.out
      ? `translate(${Math.round(p.x - w / 2)}px, ${Math.round(p.top)}px)|${Math.round(w)}px|${Math.round(p.height + 46)}px`
      : `translate(${(p.x - p.size * 0.5).toFixed(1)}px, ${(p.top + p.height / 2 - 26).toFixed(1)}px)|${Math.round(pad + p.size * 0.35)}px|${Math.round(p.room)}px`;
    if (at !== label.at) {
      label.at = at;
      const [move, a, b] = at.split('|');
      label.el.style.transform = move;
      label.el.style.width = p.out ? a : '';
      label.el.style.height = p.out ? b : '';
      label.el.style.setProperty('--pad', a);
      label.el.style.setProperty('--room', p.out ? 'none' : b);
    }
  }
  for (const [id, label] of labelOf) {
    if (seen.has(id)) continue;
    label.el.parentElement!.remove();
    labelOf.delete(id);
  }
}

/** 埋著的：點了看細節。冒出來的：往上拔，或點一下 */
function wire(el: HTMLButtonElement, id: number) {
  let from: number | null = null;
  let far = 0;
  const isOut = () => el.classList.contains('is-out');
  el.addEventListener('pointerenter', (event) => event.pointerType === 'mouse' && stage.wakeUp(id));
  el.addEventListener('pointerdown', (event) => {
    if (!isOut()) return;
    from = event.clientY;
    far = 0;
    el.setPointerCapture(event.pointerId);
  });
  el.addEventListener('pointermove', (event) => {
    if (from === null) return;
    far = clamp(from - event.clientY, 0, 200);
    stage.pull(id, far * 0.75);
    if (far > 6) noises.strain(far / 120);
    if (far > 105) {
      from = null;
      pullOut(id);
    }
  });
  const let_go = () => {
    if (from === null) return;
    from = null;
    stage.pull(id, 0);
    stage.poke(id);
  };
  el.addEventListener('pointerup', let_go);
  el.addEventListener('pointercancel', let_go);
  el.addEventListener('click', () => {
    if (isOut()) {
      if (far < 8 && beds[id].at !== null) pullOut(id);
      return;
    }
    noises.poke(id);
    stage.poke(id);
    pick(id);
  });
}

function pullOut(id: number) {
  const before = { ...beds[id] };
  stage.pluck(id);
  noises.pluck();
  buzz([40]);
  beds[id].at = null;
  told.delete(id);
  save();
  if (picked === id) closeDetail();
  paintPlaces();
  toast(before.title.trim() ? `拔走了。「${before.title.trim()}」這個地方我記著` : `${nameOf(before)}拔走了`, '放回去', () => restore(id, before));
}

function restore(id: number, bed: Bed) {
  beds[id] = bed;
  told.set(id, bed.at! <= now() ? 2 : 0);
  save();
  paintPlaces();
}

// ── 天空 ──

const headline = $('.pk-headline');
const big = $('.pk-digits');
const when = $('.pk-when');
const skyName = $('.pk-name span');
const demoTag = $('.pk-name b');
let digitFor = '';
/** 天空和土露出來的高度。看截圖的時候鍵盤會一路蓋到天空 */
let roof = 999;

function paintSky() {
  const star = starId();
  const next = live.find((i) => i.left > 0);
  // 示範還沒種下去之前，天空先問問題
  const showing = star !== null ? live.find((i) => i.id === star)! : demo && !demo.planted ? undefined : next;
  const typing = !demo && !showing && digits !== '';
  const mood = star !== null ? 'out' : showing && showing.left < HOT ? 'hot' : 'calm';
  if (world.dataset.sky !== mood) world.dataset.sky = mood;
  demoTag.hidden = !demo || !showing;
  headline.hidden = !!showing || typing;
  big.hidden = !showing && !typing;
  big.classList.toggle('is-word', star !== null);

  if (typing) {
    setText(skyName, '');
    fit('88:88:88');
    setText(big, clock(popAt(parseDigits(digits), seenAt), now()).replace(/^.* /, ''));
    setText(when, '新的會在這個時間冒出來');
    return;
  }
  if (!showing) {
    setText(skyName, '');
    setText(when, '');
    return;
  }
  const isDemo = showing.id >= BEDS;
  const name = isDemo ? SPECIES[showing.kind].name : nameOf(beds[showing.id]);
  setText(skyName, name);
  if (star !== null) {
    setText(big, '冒出來了');
    setText(when, isDemo ? '衝啊。' : -showing.left < 60 ? '快去。往上拔就收走' : `${spoken(-showing.left)}前冒的。往上拔就收走`);
    return;
  }
  const text = countdown(showing.left);
  fit(text.length <= 2 ? '88' : text.replace(/\d/g, '8'));
  setText(big, text);
  setText(when, isDemo ? (showing.left > EXTRA ? '時間快轉中' : showing.left > HOT ? '舊的打完了，新的還要 5 分鐘' : '最後一分鐘，在敲門了') : `${clock(beds[showing.id].at!, now())} 冒出來`);
}

/** 字盡量大：佔滿寬度，但不高過天空。只看有幾位數，跳秒時大小才不會變 */
function fit(pattern: string) {
  const width = world.clientWidth;
  const ground = Math.round(stage?.land.ground || 232);
  const tight = roof < ground;
  const key = `${pattern}|${width}|${tight ? roof : ground}`;
  if (key === digitFor) return;
  digitFor = key;
  const em = [...pattern].reduce((sum, c) => sum + (c === ':' ? 0.277 : 0.6), 0);
  // 扣掉名字那行，和下面寫幾點冒的那行（橫著拿的時候那行在右邊）
  const [tall, wide] = lowScreen.matches ? [ground - 74, width - 164] : wideScreen.matches ? [ground - 158, width - 80] : [tight ? roof - 76 : ground - 116, width - 28];
  big.style.setProperty('--digit', `${Math.floor(Math.min(wide / em, tall / 0.72))}px`);
}

// ── 打數字 ──

const readBox = $('.pk-read', entry);
const sumBox = $('.pk-sum', entry);
const plantKey = $('.pk-plant');
const places = $('.pk-places');

const typedHtml = (typed: string): string => {
  const full = typed.padStart(typed.length > 5 ? 6 : 5, '0');
  const from = full.length - typed.length;
  let html = '';
  [...full].forEach((c, i) => {
    if (i > 0 && (full.length - i) % 2 === 0) html += i > from ? ':' : '<i>:</i>';
    html += i >= from ? c : `<i>${c}</i>`;
  });
  return html;
};

function paintEntry() {
  const typed = demo ? SCRIPT.digits.slice(0, demo.typed) : digits;
  readBox.innerHTML = typedHtml(typed);
  root.classList.toggle('has-digits', typed !== '');
  plantKey.classList.toggle('is-ready', typed !== '');
  setText(plantKey, typed ? '種下' : '剛打掉');
  places.classList.toggle('is-ready', typed !== '');
  paintSum();
}

function paintSum() {
  if (demo) {
    sumBox.innerHTML = demo.typed > 0 ? '＋5 分鐘，算好幾點冒' : '照抄遊戲上的數字';
    return;
  }
  sumBox.classList.remove('is-warning');
  if (!digits) {
    setText(sumBox, into !== null ? `重新對「${nameOf(beds[into])}」的時間` : shots.length ? '照著截圖打' : '照抄遊戲上的數字');
    return;
  }
  const remaining = parseDigits(digits);
  const at = popAt(remaining, seenAt);
  const still = Math.ceil((seenAt + remaining * 1000 - now()) / 1000);
  sumBox.innerHTML = '';
  const mark = document.createElement('mark');
  mark.textContent = `${clock(at, now())} 冒`;
  sumBox.append(still > 0 ? `遊戲現在剩 ${still < HOT ? `${still} 秒` : countdown(still)}，` : '已經打完了，', mark);
}

function type(char: string) {
  if (digits.length >= MAX_DIGITS || (digits === '' && char === '0')) return;
  if (digits === '') seenAt = shots[0]?.at ?? now();
  digits += char;
  paintEntry();
}

function erase() {
  digits = digits.slice(0, -1);
  paintEntry();
}

/** bed 不給就找一個空的坑 */
function plant(bed?: number) {
  const target = bed ?? into ?? freeBed(beds);
  if (target < 0) {
    toast('12 個地方都記滿了。點上面的舊地方種進去，或先挖掉一朵');
    return;
  }
  const at = digits ? popAt(parseDigits(digits), seenAt) : popAt(0, shots[0]?.at ?? now());
  if (at <= now() - LINGER * 1000) {
    toast('這朵早就冒完了，沒種');
    return;
  }
  const before = { ...beds[target] };
  const wasFree = before.at === null;
  if (wasFree) beds[target].kind = freeKind(beds, beds[target].kind);
  beds[target].at = at;
  told.set(target, left(at, now()) <= 0 ? 2 : 0);
  save();
  noises.drop();
  if (wasFree && at > now()) stage.dropIn(target);
  digits = '';
  into = null;
  say(`${nameOf(beds[target])}，${clock(at, now())} 冒出來`);
  nextShot();
  paintEntry();
  paintPlaces();
  if (!shots.length) close();
  if (before.at === null && !before.title.trim() && !shots.length) hintOnce();
}

function paintPlaces() {
  const free = beds.map((b, i) => ({ b, i })).filter(({ b }) => b.at === null && b.title.trim());
  places.hidden = !free.length || into !== null;
  places.replaceChildren(
    ...free.map(({ b, i }) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.textContent = b.title.trim();
      el.addEventListener('click', () => plant(i));
      return el;
    }),
  );
}

// ── 鍵盤收放 ──

const open = () => {
  root.classList.add('is-open');
  pad.setAttribute('aria-label', '記一朵菇');
  seatToast();
  stage.wake();
};
function close() {
  into = null;
  if (!wideScreen.matches && planted()) root.classList.remove('is-open');
  dropShots();
  paintEntry();
  seatToast();
  stage.wake();
}

function showEntry() {
  picked = null;
  detail.hidden = true;
  entry.hidden = false;
  paintPlaces();
  paintEntry();
  open();
}

// ── 一朵的細節 ──

const title = $<HTMLInputElement>('.pk-title');
const kinds = $('.pk-kinds');

SPECIES.forEach((s, kind) => {
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('role', 'radio');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.translate(64, 122);
  const k = 112 / Math.max(heightOf(kind, 1), 116);
  g.scale(k, k);
  drawMushroom(g, kind, { open: 1, face: 'awake' });
  el.append(canvas, s.name);
  el.addEventListener('click', () => {
    if (picked === null) return;
    beds[picked].kind = kind;
    save();
    noises.poke(kind);
    stage.poke(picked);
    paintDetail();
  });
  kinds.append(el);
});

function pick(id: number) {
  picked = id;
  title.value = beds[id].title;
  entry.hidden = true;
  detail.hidden = false;
  dropShots();
  digits = '';
  paintDetail();
  open();
  // 不用 scrollIntoView：它會連整頁一起捲
  const chosen = kinds.children[beds[id].kind] as HTMLElement;
  kinds.scrollLeft = chosen.offsetLeft - (kinds.clientWidth - chosen.offsetWidth) / 2;
}

function closeDetail() {
  detail.hidden = true;
  entry.hidden = false;
  picked = null;
  close();
  paintPlaces();
}

function paintDetail() {
  if (picked === null) return;
  const bed = beds[picked];
  if (bed.at === null) return closeDetail();
  const s = left(bed.at, now());
  title.placeholder = `${SPECIES[bed.kind].name}在哪裡？`;
  paintLeft();
  const game = Math.ceil(s - EXTRA);
  setText($('.pk-sum', detail), `${clock(bed.at, now())} 冒出來。${game > 0 ? `遊戲現在應該剩 ${game < HOT ? `${game} 秒` : countdown(game)}` : '遊戲那朵打完了'}`);
  [...kinds.children].forEach((el, k) => el.setAttribute('aria-checked', String(k === bed.kind)));
}

/** 每一幀都對一次，才不會比天空慢一秒 */
const detailLeft = $('.pk-read', detail);
function paintLeft() {
  const at = picked === null ? null : beds[picked].at;
  if (at !== null) setText(detailLeft, countdown(left(at, now())));
}

title.addEventListener('input', () => {
  if (picked === null) return;
  beds[picked].title = title.value;
  save();
});
title.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) title.blur();
});

function nudge(by: number) {
  if (picked === null || beds[picked].at === null) return;
  beds[picked].at! += by * 1000;
  if (left(beds[picked].at!, now()) >= HOT) told.set(picked, 0);
  save();
  noises.key(by > 0 ? 6 : 3);
  paintDetail();
}
for (const el of detail.querySelectorAll<HTMLElement>('[data-nudge]')) {
  const by = Number(el.dataset.nudge);
  let timer = 0;
  let held = false;
  // 按著不放就一直調，越調越快
  const again = (wait: number) => {
    timer = window.setTimeout(() => {
      held = true;
      nudge(by);
      again(Math.max(45, wait * 0.86));
    }, wait);
  };
  el.addEventListener('pointerdown', () => ((held = false), again(380)));
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(type, () => clearTimeout(timer));
  el.addEventListener('contextmenu', (event) => event.preventDefault());
  // 長按放開時還會來一個 click，那一下不算
  el.addEventListener('click', () => held || nudge(by));
}

detail.addEventListener('click', async (event) => {
  const act = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
  if (!act || picked === null) return;
  const id = picked;
  const bed = beds[id];
  if (act === 'dig') {
    const before = { ...bed };
    bed.at = null;
    told.delete(id);
    save();
    noises.pluck();
    closeDetail();
    toast(`挖掉${nameOf(before)}了`, '種回去', () => restore(id, before));
  } else if (act === 'again') {
    into = id;
    detail.hidden = true;
    entry.hidden = false;
    picked = null;
    paintPlaces();
    paintEntry();
  } else if (act === 'calendar') {
    toCalendar([{ name: nameOf(bed), at: bed.at! }]);
  } else if (act === 'share') {
    const pop = { name: nameOf(bed), at: bed.at!, kind: bed.kind };
    const content = { text: `${toText([pop], now())}\n這裡會冒一朵新的菇`, url: location.origin + location.pathname + toHash([pop]) };
    // 桌機的系統分享面板裡沒有聊天軟體，直接複製比較快
    const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const result = mouse ? await navigator.clipboard.writeText(`${content.text}\n${content.url}`).then(() => 'copied', () => share(content)) : await share(content);
    if (result === 'copied') toast('時間和連結複製好了，貼給朋友');
    if (result === 'failed') toast('這個瀏覽器不讓我複製，用截圖傳吧');
  }
});

// ── 帶出去 ──

function toCalendar(pops: Pop[]) {
  if (!pops.length) return toast('還沒有菇可以加');
  const text = calendar(pops, now());
  const link = document.createElement('a');
  const phone = /iPhone|iPad|iPod/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
  // iPhone 的 Safari：給它 data: 而且不要說是下載，它才會直接問要不要加進行事曆
  if (!phone) link.download = `${pops.length > 1 ? `${pops.length} 朵菇` : pops[0].name}.ics`;
  link.href = phone ? `data:text/calendar;charset=utf-8,${encodeURIComponent(text)}` : URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  link.click();
  if (!phone) setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  toast(phone ? '選「加入」，行事曆會提早 1 分鐘叫你' : '打開剛下載的檔案，行事曆會提早 1 分鐘叫你');
}

// ── 提醒 ──

/** 每一幀和每一秒都會來問，只做一次 */
function check() {
  if (demo) return;
  const t = now();
  beds.forEach((bed, id) => {
    if (bed.at === null) return;
    const s = left(bed.at, t);
    const stageOf = told.get(id) ?? 0;
    if (s <= 0 && stageOf < 2) {
      told.set(id, 2);
      buzz([220, 90, 220, 90, 500]);
      say(`${nameOf(bed)}冒出來了`);
      notify(`${nameOf(bed)}冒出來了`, `${clock(bed.at, t)}，快去`, id);
    } else if (s > 0 && s <= HOT && stageOf < 1) {
      told.set(id, 1);
      noises.knock(2, 0.7);
      buzz([70, 100, 70]);
      say(`${nameOf(bed)}再 1 分鐘冒出來`);
      notify(`${nameOf(bed)}再 1 分鐘冒出來`, `${clock(bed.at, t)} 冒`, id);
    }
    if (s < -LINGER) {
      bed.at = null;
      save();
      paintPlaces();
    }
  });
}

let lastSecond = -1;
let bells = 0;
/** 分頁在背景也會跑，一秒一次 */
function everySecond() {
  if (!demo) items();
  check();
  const next = live.find((i) => i.left > 0);
  const out = live.filter((i) => i.left <= 0);
  if (!demo && next && next.left <= HOT) {
    const second = Math.ceil(next.left);
    if (second !== lastSecond && (second <= 10 || second % 10 === 0) && second < HOT - 1) noises.knock(second <= 3 ? 2 : 1, 0.35 + (second <= 10 ? (10 - second) * 0.045 : 0));
    lastSecond = second;
  }
  // 剛冒的那朵多叫兩次，碰一下畫面就閉嘴
  const fresh = !demo && out.some((i) => i.left > -12);
  if (!fresh) bells = 0;
  else if (bells >= 0 && ++bells % 4 === 0) noises.bell();

  if (picked !== null) paintDetail();
  if (digits) paintSum();
  const base = '搶菇計時器';
  document.title = demo || !live.length ? pageTitle : next ? `${countdown(next.left)} ${nameOf(beds[next.id])}｜${base}` : `冒出來了！｜${base}`;
}
const pageTitle = document.title;
rest(everySecond);

// ── 一句話和復原 ──

const toastBox = $('.pk-toast');
let toastTimer = 0;
let undo: (() => void) | undefined;
/** 手機的鍵盤會蓋住按鈕那一排，開著的時候改貼在鍵盤上面 */
function seatToast() {
  const seat = root.classList.contains('is-open') && !wideScreen.matches ? pad : $('.pk-dock');
  if (toastBox.parentElement !== seat) seat.prepend(toastBox);
}
function toast(text: string, action = '', run?: () => void) {
  seatToast();
  toastBox.hidden = false;
  toastBox.firstElementChild!.textContent = text;
  toastBox.lastElementChild!.textContent = action;
  undo = run;
  toastBox.style.animation = 'none';
  void toastBox.offsetWidth;
  toastBox.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastBox.hidden = true), action ? 7000 : 4500);
}
$('button', toastBox).addEventListener('click', () => {
  undo?.();
  toastBox.hidden = true;
});

const hint = $('.pk-hint');
function hintOnce() {
  if (prefs.hinted) return;
  prefs.hinted = true;
  savePrefs();
  setTimeout(() => (hint.hidden = false), 1600);
}
hint.addEventListener('click', (event) => {
  const what = (event.target as HTMLElement).closest<HTMLElement>('[data-hint]')?.dataset.hint;
  if (!what) return;
  hint.hidden = true;
  if (what === 'watch') watch(true);
  if (what === 'calendar') toCalendar(popsOf(beds, nameOf, now()));
});

// ── 盯著 ──

const watchKey = $('.pk-watch');
let release: (() => void) | null = null;
function watch(on: boolean) {
  release?.();
  release = on ? keepAwake() : null;
  watchKey.setAttribute('aria-pressed', String(on));
  if (!on) return;
  noises.poke(2);
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  toast('wakeLock' in navigator ? '我盯著。這一頁開著，螢幕就不會暗' : '這個瀏覽器不能讓螢幕亮著，請到手機設定裡調');
}
watchKey.addEventListener('click', () => watch(!release));

// ── 截圖 ──

const shotImg = $<HTMLImageElement>('img', shotBox);
const shotView = $('.pk-shot-view');
const shotText = $('p', shotBox);

const intake = createIntake({
  tool: 'pikmin-t3',
  accept: 'image/*',
  multiple: true,
  onFiles: (files) => void takeShots(files),
  onText: (text) => {
    const got = digitsFrom(text);
    if (!got) return;
    stopDemo();
    showEntry();
    digits = got;
    seenAt = shots[0]?.at ?? now();
    paintEntry();
  },
});

async function takeShots(files: File[]) {
  stopDemo();
  dropShots();
  showEntry();
  const t = now();
  const list = await Promise.all(files.slice(0, BEDS).map(async (file) => ({ file, at: await timeOfShot(file, t), url: URL.createObjectURL(file) })));
  shots = list.sort((a, b) => (a.at ?? t) - (b.at ?? t));
  shotCount = shots.length;
  showShot();
}

function showShot() {
  const shot = shots[0];
  shotBox.hidden = !shot;
  root.classList.toggle('has-shot', !!shot);
  if (!shot) return;
  const nth = shotCount > 1 ? `第 ${shotCount - shots.length + 1} 張，共 ${shotCount} 張。` : '';
  shotText.textContent = shot.at === null ? `${nth}這張沒寫幾點截的，先當成現在，種完用 −1 秒慢慢調` : `${nth}${clock(shot.at, now())} 截的，從那時候開始算`;
  shotImg.src = shot.url;
  shotImg.onload = () => {
    // 每張截圖的版面都一樣，上次拖到哪裡這次就從哪裡看
    shotView.scrollTop = (prefs.pan ?? 0.35) * (shotView.scrollHeight - shotView.clientHeight);
  };
  paintEntry();
}
shotView.addEventListener('scroll', () => {
  const room = shotView.scrollHeight - shotView.clientHeight;
  if (room > 0) prefs.pan = shotView.scrollTop / room;
});

function nextShot() {
  if (!shots.length) return;
  URL.revokeObjectURL(shots.shift()!.url);
  savePrefs();
  showShot();
}
function dropShots() {
  shots.forEach((s) => URL.revokeObjectURL(s.url));
  shots = [];
  showShot();
}

// ── 操作 ──

root.addEventListener('pointerdown', () => (bells = -1), true);
for (const type of ['pointerdown', 'keydown', 'focusin'] as const) {
  root.addEventListener(type, (event) => {
    // 靜音鈕和「盯著」不算開始用，讓它繼續演
    if (!(event.target as HTMLElement).closest('.pk-tools')) stopDemo();
  }, true);
}

// 敲敲土，附近的會被吵醒
world.addEventListener('click', (event) => {
  if (event.target !== $('canvas') || !stage.startle(event)) return;
  noises.knock(1, 0.4);
});

pad.addEventListener('click', (event) => {
  const key = (event.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key;
  if (!key) return;
  if (key === 'plant') plant();
  else if (key === 'back') (noises.erase(), erase());
  else (noises.key(Number(key)), type(key));
});

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
  const target = event.target as HTMLElement;
  if (target.closest('input, textarea, select, [contenteditable]')) return;
  // 往下捲去看說明或留言的時候不攔
  if (root.getBoundingClientRect().bottom < 120) return;
  if (/^\d$/.test(event.key)) {
    stopDemo();
    if (entry.hidden || !root.classList.contains('is-open')) showEntry();
    noises.key(Number(event.key));
    press(event.key);
    type(event.key);
  } else if (event.key === 'Backspace' && digits) {
    noises.erase();
    press('back');
    erase();
  } else if (event.key === 'Enter' && digits && !target.closest('.pk-places')) {
    // 焦點還停在剛按過的數字鍵上，不攔的話會再打一次那個數字
    event.preventDefault();
    press('plant');
    plant();
  } else if (event.key === 'Escape') {
    if (digits) (digits = '', paintEntry());
    else if (picked !== null) closeDetail();
    else close();
  }
});

$('.pk-more').addEventListener('click', () => (noises.key(1), showEntry()));
$('.pk-pick').addEventListener('click', () => intake.pick());
$('.pk-close', entry).addEventListener('click', () => (digits = '', close()));
$('.pk-close', detail).addEventListener('click', closeDetail);
mountMuteButton($<HTMLButtonElement>('.pk-mute'));

window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return;
  beds = readBeds(event.newValue, now()).beds;
  if (picked !== null && beds[picked].at === null) closeDetail();
  paintPlaces();
});

// ── 開場 ──

const gift = window.__pikminGift ? fromHash(window.__pikminGift) : [];
if (gift.length) {
  let added = 0;
  for (const pop of gift) {
    if (pop.at <= now() || beds.some((b) => b.at === pop.at && nameOf(b) === (pop.name || SPECIES[pop.kind].name))) continue;
    const bed = freeBed(beds);
    if (bed < 0) break;
    beds[bed] = { title: pop.name === SPECIES[pop.kind].name ? '' : pop.name, at: pop.at, kind: pop.kind };
    told.set(bed, 0);
    stage.dropIn(bed);
    added++;
  }
  if (added) save();
  toast(added ? `朋友傳來 ${added} 朵，種好了` : gift.some((p) => p.at > now()) ? '朋友傳的這朵已經在土裡了' : '朋友傳的這朵已經冒完了');
}
if (saved.guessed) {
  save();
  if (planted() && !gift.length) toast('舊版存的搬過來了。以前沒記日期，我當成今天');
}

if (planted()) {
  root.classList.remove('is-open');
  if (wideScreen.matches) open();
} else {
  open();
  startDemo();
}
paintPlaces();
paintEntry();
root.classList.add('is-ready');
keepOffline();

debug({
  stage,
  sound,
  get beds() {
    return beds;
  },
  /** 快轉幾秒 */
  skip: (seconds: number) => {
    skew += seconds * 1000;
    stage.wake();
  },
  stopDemo,
  takeShots,
});
