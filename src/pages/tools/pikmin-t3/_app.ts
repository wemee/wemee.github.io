import { createIntake, say } from '@/components/tools/shared';
import { clamp, debug, keepAwake, mountMuteButton, read, reducedMotion, share, sound, write } from '@/lib/kit';
import { BEDS, freeBed, freeKind, KEY, LINGER, readBeds, writeBeds, type Bed } from '@/lib/pikmin/beds';
import { calendar, fromHash, popsOf, toHash, toText, type Pop } from '@/lib/pikmin/carry';
import { depthOf, type Guest } from '@/lib/pikmin/layout';
import { drawMushroom, heightOf, SPECIES } from '@/lib/pikmin/mushrooms';
import { timeOfShot } from '@/lib/pikmin/shot';
import { clock, countdown, digitsFrom, EXTRA, HOT, left, MAX_DIGITS, parseDigits, popAt, spoken } from '@/lib/pikmin/time';
import * as noises from './_noises';
import { keepOffline, notify, rest } from './_awake';
import { createStage, type Placed, type StageOptions } from './_stage';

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
const tidy = $('.pk-tidy');
const shotBox = $('.pk-shot');
const labels = $('.pk-labels');
const dock = $('.pk-dock');
const toastBox = $('.pk-toast');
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

/** 冒多久了。地方小，滿一分鐘就不寫秒 */
const ago = (seconds: number) => (seconds < 60 ? `${spoken(seconds)}前` : `${Math.floor(seconds / 60)} 分前`);
const nameOf = (bed: Bed) => bed.title.trim() || SPECIES[bed.kind].name;
const planted = () => beds.some((b) => b.at !== null);

// ── 狀態 ──

let digits = '';
/** 打第一個數字的那一刻；有截圖就是截圖的時間 */
let seenAt = 0;
let picked: number | null = null;
/** 「重新對時」：下一次種下去要種回哪個坑 */
let into: number | null = null;
/** 剛種完（或剛打斷示範）的那一下，「種下」還沒變成「剛打掉」，連點不算數 */
let settleUntil = 0;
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

function demoItems(): Guest[] {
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
    settle();
    paintEntry();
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
  settle();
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

let live: Guest[] = [];
const items = (): Guest[] => {
  if (demo) return (live = demoItems());
  const t = now();
  live = beds
    .flatMap((b, id) => (b.at === null ? [] : [{ id, kind: b.kind, left: left(b.at, t) }]))
    .sort((a, b) => a.left - b.left || a.id - b.id);
  return live;
};

/** 每朵冒出來，天空至少喊它這麼多秒，再換下一朵倒數 */
const HOLD = 6;
/** 天空現在在喊誰「冒出來了」，剛冒的在前面。空的就是在倒數下一朵 */
const starIds = (): number[] => {
  const out = live.filter((i) => i.left <= 0).sort((a, b) => b.left - a.left);
  if (!out.length) return [];
  const fresh = out.filter((i) => i.left > -HOLD);
  if (fresh.length) return fresh.map((i) => i.id);
  const next = live.find((i) => i.left > 0);
  // 後面不急就多喊一下；只剩兩三秒就別閃一下倒數，直接等它冒
  const stay = !next || (out[0].left > -90 && next.left > HOT) || (out[0].left > -HOLD - 3 && next.left < 3);
  return stay ? [out[0].id] : [];
};

const stage = createStage(world, {
  read: () => {
    const list = items();
    check();
    paintSky();
    paintLeft();
    const stars = starIds();
    const covered =
      !wideScreen.matches && root.classList.contains('is-open')
        ? pad.offsetHeight + (toastBox.hidden ? 0 : toastBox.offsetHeight + 5)
        : world.clientHeight - dock.offsetTop;
    roof = world.clientHeight - (wideScreen.matches ? 0 : covered);
    root.classList.toggle('is-tight', roof < stage.land.ground);
    root.classList.toggle('is-crowded', !wideScreen.matches && covered > 200 && !stars.length && (stage.plan?.row ?? 0) > 0);
    return {
      items: list,
      wide: wideScreen.matches && !lowScreen.matches,
      covered,
      stars,
      words: { right: Math.max(big.offsetLeft + big.offsetWidth, when.offsetLeft + when.offsetWidth), bottom: (also.hidden ? when : also).offsetTop + (also.hidden ? when : also).offsetHeight },
      rule: !!demo || list.length === 0,
    };
  },
  place: (placed, plan) => placeLabels(placed, plan),
  onLand: (depth, seconds) => noises.burrow(depth, seconds),
  onBurst: (id) => (noises.pop(id < BEDS), buzz([220, 90, 220, 90, 500])),
});

/** 沒碰過畫面就震動，Chrome 會在 console 抱怨 */
const buzz = (pattern: number[]) => {
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern);
};

// ── 菇旁邊的字，也是按鈕 ──

const labelOf = new Map<number, { el: HTMLButtonElement; name: HTMLElement; left: HTMLElement; at: string }>();
const below = $('.pk-below');
const setText = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};

const placeLabels: StageOptions['place'] = (placed, plan) => {
  labels.style.setProperty('--name', `${plan.type.name}px`);
  labels.style.setProperty('--num', `${plan.type.num}px`);
  labels.style.setProperty('--lead', `${plan.type.lead}px`);
  below.hidden = !plan.below || !plan.note || !!demo;
  setText(below, `下面還有 ${plan.below} 朵`);
  below.style.top = `${plan.limit - 22}px`;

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
    setText(label.left, p.out ? (p.id < BEDS ? ago(-item.left) : '') : countdown(item.left));
    const under = p.label !== 'side';
    label.el.classList.toggle('is-out', p.out);
    label.el.classList.toggle('is-under', under);
    label.el.classList.toggle('is-quiet', p.quiet);
    label.el.classList.toggle('is-below', p.below);
    label.el.classList.toggle('is-next', p.id === nextId);
    // 一小時以上多兩個字，照大的寫會撞到隔壁
    label.el.classList.toggle('is-long', item.left >= 3600);
    label.el.classList.toggle('is-picked', p.id === picked || p.id === into);
    const box = under
      ? [p.x - p.room / 2, p.top, p.room, p.height + (wideScreen.matches ? 50 : 44)]
      : [p.x - p.size * 0.5, p.middle - plan.type.name * 1.3 - (p.id === nextId ? plan.type.lead : plan.type.num) / 2, p.text + p.size * 0.5 + p.room, 0];
    const at = [...box, under ? 0 : p.text + p.size * 0.5].map((n) => n.toFixed(1)).join('|');
    if (at !== label.at) {
      label.at = at;
      const [x, y, w, h, inset] = at.split('|');
      label.el.style.transform = `translate(${x}px, ${y}px)`;
      label.el.style.width = under ? `${w}px` : '';
      label.el.style.maxWidth = `${w}px`;
      label.el.style.height = under ? `${h}px` : '';
      label.el.style.paddingLeft = `${inset}px`;
    }
  }
  for (const [id, label] of labelOf) {
    if (seen.has(id)) continue;
    label.el.parentElement!.remove();
    labelOf.delete(id);
  }
};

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
/** 天空在喊「冒出來了」，可是下一朵也快了 */
const also = $('.pk-also');
const skyName = $('.pk-name span');
const demoTag = $('.pk-name b');
let digitFor = '';
/** 天空和土露出來的高度。看截圖的時候鍵盤會一路蓋到天空 */
let roof = 999;

function paintSky() {
  const stars = starIds();
  const star = stars.length > 0;
  const next = live.find((i) => i.left > 0);
  // 示範還沒種下去之前，天空先問問題
  const showing = star ? live.find((i) => i.id === stars[0])! : demo && !demo.planted ? undefined : next;
  const typing = !demo && !showing && digits !== '';
  const mood = star ? 'out' : showing && showing.left < HOT ? 'hot' : 'calm';
  if (world.dataset.sky !== mood) world.dataset.sky = mood;
  demoTag.hidden = !demo || !showing;
  headline.hidden = !!showing || typing;
  big.hidden = !showing && !typing;
  big.classList.toggle('is-word', star);
  also.hidden = !star || !next || next.left > HOT;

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
  setText(skyName, isDemo ? name : star ? stars.map((id) => nameOf(beds[id])).join('、') : name);
  if (star) {
    setText(big, '冒出來了');
    if (next && next.id < BEDS) setText(also, `${nameOf(beds[next.id])}再 ${Math.ceil(next.left)} 秒`);
    setText(when, isDemo ? '衝啊。' : -showing.left < 60 ? '快去。往上拔就收走' : `${ago(-showing.left)}冒的。往上拔就收走`);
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
  const ground = Math.round((stage?.land.ground || 232) - (stage?.land.row ?? 0));
  const tight = roof < ground;
  const crowded = root.classList.contains('is-crowded');
  const key = `${pattern}|${width}|${tight ? roof : ground}|${crowded}`;
  if (key === digitFor) return;
  digitFor = key;
  const em = [...pattern].reduce((sum, c) => sum + (c === ':' ? 0.277 : 0.6), 0);
  // 扣掉名字那行，和下面寫幾點冒的那行（橫著拿的時候那行在右邊；手機開著鍵盤又有人站著，那行就不寫）
  const [tall, wide] = lowScreen.matches ? [ground - 74, width - 164] : wideScreen.matches ? [ground - 158, width - 80] : [tight ? roof - 76 : ground - (crowded ? 74 : 116), width - 28];
  big.style.setProperty('--digit', `${Math.floor(Math.min(wide / em, tall / 0.72))}px`);
}

// ── 打數字 ──

const readBox = $('.pk-read', entry);
const sumBox = $('.pk-sum', entry);
const askBox = $('.pk-ask p', entry);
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
  setText(plantKey, typed || performance.now() < settleUntil ? '種下' : '剛打掉');
  root.classList.toggle('is-retime', into !== null);
  setText(askBox, into === null ? '遊戲裡寫還剩' : `重新對「${nameOf(beds[into])}」`);
  places.classList.toggle('is-ready', typed !== '');
  paintSum();
}

function paintSum() {
  if (demo) {
    sumBox.innerHTML = demo.typed > 0 ? '＋5 分鐘，算好幾點冒' : '照抄遊戲上的數字';
    return;
  }
  const was = into === null ? null : beds[into].at;
  if (!digits) {
    setText(sumBox, was !== null ? `原本 ${clock(was, now())} 冒。照抄遊戲現在的數字` : shots.length ? '照著截圖打' : '照抄遊戲上的數字');
    return;
  }
  const remaining = parseDigits(digits);
  const at = popAt(remaining, seenAt);
  const still = Math.ceil((seenAt + remaining * 1000 - now()) / 1000);
  sumBox.innerHTML = '';
  const mark = document.createElement('mark');
  mark.textContent = `${clock(at, now())} 冒`;
  sumBox.append(was !== null ? `原本 ${clock(was, now())}，改成 ` : still > 0 ? `遊戲現在剩 ${still < HOT ? `${still} 秒` : countdown(still)}，` : '已經打完了，', mark);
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

function settle() {
  settleUntil = performance.now() + 700;
  setTimeout(paintEntry, 720);
}

/** bed 不給就找一個空的坑 */
function plant(bed?: number) {
  // 連點兩下的第二下：第一下已經種好了，不要再多一朵 5 分鐘的
  if (!digits && performance.now() < settleUntil) return;
  const again = into;
  const target = bed ?? again ?? freeBed(beds);
  if (target < 0) {
    if (idle().length) toast('12 個地方都記滿了。點地名種進去，或刪掉用不到的', '整理地名', openTidy);
    else toast('12 朵都還在土裡。點一朵，把它挖掉才有位子');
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
  const quick = !digits && !shots.length;
  digits = '';
  into = null;
  hideToast();
  settle();
  say(`${nameOf(beds[target])}，${clock(at, now())} 冒出來`);
  nextShot();
  paintEntry();
  paintPlaces();
  if (!shots.length) close();
  if (again !== null && !wasFree) toast(`${nameOf(before)}改成 ${clock(at, now())} 冒`, '改回去', () => restore(target, before));
  else if (quick) toast(`${nameOf(beds[target])}種好了，從現在算 5 分鐘`, '不種了', () => uproot(target, before));
  else if (wasFree && !before.title.trim() && !shots.length) hintOnce();
}

/** 種錯了：地點和菇都變回原本的樣子 */
function uproot(id: number, before: Bed) {
  beds[id] = before;
  told.delete(id);
  save();
  if (picked === id) closeDetail();
  paintPlaces();
}

/** 記著名字、現在沒種的坑 */
const idle = () => beds.map((b, i) => ({ b, i })).filter(({ b }) => b.at === null && b.title.trim());

function paintPlaces() {
  const free = idle();
  places.hidden = !free.length || into !== null;
  $('.pk-chips').replaceChildren(
    ...free.map(({ b, i }) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.textContent = b.title.trim();
      el.addEventListener('click', () => plant(i));
      return el;
    }),
  );
}

// ── 整理地名：改字、刪掉 ──

const tidyList = $('ul', tidy);
$('.pk-tidy-key').addEventListener('click', openTidy);

function openTidy() {
  picked = null;
  entry.hidden = detail.hidden = true;
  tidy.hidden = false;
  paintTidy();
  open();
}

function closeTidy() {
  tidy.hidden = true;
  entry.hidden = false;
  paintPlaces();
  paintEntry();
}

function paintTidy() {
  const free = idle();
  if (!free.length) return closeTidy();
  tidyList.replaceChildren(
    ...free.map(({ b, i }) => {
      const row = document.createElement('li');
      const input = document.createElement('input');
      const gone = document.createElement('button');
      input.type = 'text';
      input.maxLength = 20;
      input.autocomplete = 'off';
      input.enterKeyHint = 'done';
      input.value = b.title;
      input.setAttribute('aria-label', '改地名');
      input.addEventListener('input', () => {
        // 清空不等於刪掉：還沒打新的之前，先留著舊的
        if (!input.value.trim()) return;
        beds[i].title = input.value;
        gone.setAttribute('aria-label', `刪掉${input.value}`);
        save();
      });
      input.addEventListener('blur', () => (input.value = beds[i].title));
      input.addEventListener('keydown', (event) => event.key === 'Enter' && !event.isComposing && input.blur());
      gone.type = 'button';
      gone.textContent = '刪掉';
      gone.setAttribute('aria-label', `刪掉${b.title.trim()}`);
      gone.addEventListener('click', () => {
        const before = { ...beds[i] };
        beds[i].title = '';
        save();
        noises.erase();
        paintTidy();
        toast(`「${before.title.trim()}」刪掉了，空出一個位子`, '放回去', () => {
          beds[i] = before;
          save();
          tidy.hidden ? paintPlaces() : paintTidy();
        });
      });
      row.append(input, gone);
      return row;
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
  detail.hidden = tidy.hidden = true;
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
  into = null;
  title.value = beds[id].title;
  entry.hidden = tidy.hidden = true;
  detail.hidden = false;
  dropShots();
  digits = '';
  paintEntry();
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
  const stars = demo ? [] : starIds();
  document.title = demo || !live.length ? pageTitle : stars.length ? `${nameOf(beds[stars[0]])}冒出來了！｜${base}` : next ? `${countdown(next.left)} ${nameOf(beds[next.id])}｜${base}` : base;
}
const pageTitle = document.title;
rest(everySecond);

// ── 一句話和復原 ──

let toastTimer = 0;
let undo: (() => void) | undefined;
/** 手機的鍵盤會蓋住按鈕那一排，開著的時候改貼在鍵盤上面 */
function seatToast() {
  const seat = root.classList.contains('is-open') && !wideScreen.matches ? pad : dock;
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
  toastTimer = window.setTimeout(hideToast, action ? 7000 : 4500);
}
/** 又種了別的就收掉：這時候再按復原，會蓋到剛種的那朵 */
function hideToast() {
  undo = undefined;
  toastBox.hidden = true;
}
$('button', toastBox).addEventListener('click', () => {
  const run = undo;
  hideToast();
  run?.();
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
  if (key === 'cancel') cancelRetime();
  else if (key === 'plant') plant();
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
    else if (!tidy.hidden) closeTidy();
    else if (into !== null) cancelRetime();
    else if (picked !== null) closeDetail();
    else close();
  }
});

/** 不改了：回到剛剛那朵 */
function cancelRetime() {
  const id = into;
  into = null;
  digits = '';
  if (id !== null && beds[id].at !== null) pick(id);
  else showEntry();
}

$('.pk-close', tidy).addEventListener('click', closeTidy);
$('.pk-more').addEventListener('click', () => (noises.key(1), showEntry()));
$('.pk-pick').addEventListener('click', () => intake.pick());
$('.pk-close', entry).addEventListener('click', () => (digits = '', close()));
$('.pk-close', detail).addEventListener('click', closeDetail);
mountMuteButton($<HTMLButtonElement>('.pk-mute'));

window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return;
  beds = readBeds(event.newValue, now()).beds;
  if (picked !== null && beds[picked].at === null) closeDetail();
  if (into !== null && beds[into].at === null) (into = null, paintEntry());
  if (!tidy.hidden) paintTidy();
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
