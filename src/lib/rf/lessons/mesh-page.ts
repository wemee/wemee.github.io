/**
 * 最後一站：全山的人搶著幫你喊 → 換你來排 → 訂規矩讓他們自己來 → 送到。
 * 傳訊息的模型在 MeshSim.ts，人站在哪在 mesh.ts，畫圖在 mesh-view.ts，天黑之後在 mesh-night.ts。
 */
import { finish } from '@/components/rf/finish';
import { mountPhone } from '@/components/rf/phone';
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { clamp, createShake, reducedMotion } from '@/lib/kit/juice';
import { mountMuteButton, sound } from '@/lib/kit/sound';
import { createAir } from '@/lib/rf/map/air';
import { trailSpots } from '@/lib/rf/map/basemap';
import { coverage, type Coverage } from '@/lib/rf/map/coverage';
import { iconSvg } from '@/lib/rf/map/icons';
import { createMap, type Marker } from '@/lib/rf/map/map';
import { trek } from '@/lib/rf/map/trek';
import { toX, toY, type View } from '@/lib/rf/map/view';
import { drawWaves } from '@/lib/rf/map/waves';
import { LONGFAST, simulate, type MeshMode, type Shout, type Story } from '../MeshSim';
import { HOPS, moreOf, PEOPLE, relay, REPLY, topologyOf, whoAt, type Person } from './mesh';
import { createNight } from './mesh-night';
import { count, verdictOf } from './mesh-verdict';
import { drawCrash, drawInvite, drawPath, drawPuff, drawStand, drawTape } from './mesh-view';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const still = reducedMotion();
const air = createAir();
const phone = mountPhone($('#phone'));

/** 真的不到三秒就吵完了，放慢才看得出誰在講 */
const SLOW = 2;
/** 第一次用哪一份骰子：各挑一次能看出那條規矩差在哪的。之後隨機，按「各跑 200 次」看平均 */
const FIRST: Record<MeshMode, number> = { naive: 1, dedupe: 1, counter: 1, meshtastic: 4, queue: 17 };
const COATS = ['#e9e2cf', '#b7d0dc', '#e0b7bd', '#d9d38f', '#c8bfe0', '#a9cfae'];
const HATS = ['#2f7a56', '#2f5f9e', '#8c3f6a', '#6b5a35', '#3c4a78', '#8a2f2a'];
const PACKS = ['#ffc61a', '#5a8fb5', '#c96a86', '#8bb04a', '#8f77c2'];

let people: Person[] = [...PEOPLE];
let topo = topologyOf(people);
const goal = () => people.length - 1;
const indexOf = (p: Person) => people.indexOf(p);

// ───────── 一場 ─────────

interface Run {
  row: number;
  shouts: Shout[];
  hushed: Story['hushed'];
  heardAt: ArrayLike<number>;
  parent: ArrayLike<number>;
  /** 播到哪、播到哪算完，毫秒 */
  t: number;
  end: number;
  over?(): void;
  /** 按了快轉就是 6 */
  pace?: number;
}
let run: Run | null = null;
/** 三條時間帶各留最後一場，可以重播 */
const kept: (Run | null)[] = [null, null, null];
let act: 'storm' | 'plan' | 'rules' = 'storm';

/** 誰手上有訊息（從第幾毫秒開始）、誰閉嘴了 */
const has = (i: number) => (run ? run.heardAt[i] <= run.t : false);
const crashes = new Map<number, number>();
const puffs = new Map<number, { text: string; at: number }>();
const got = new Map<number, number>();
const quiet = new Set<number>();
let clock = 0;
const shake = createShake({ max: 7, maxAngle: 0 });

/** 地圖上的紅叉、「噓」、誰聽到了，都是記編號的，換一批人就不能留 */
function wipe() {
  crashes.clear();
  puffs.clear();
  got.clear();
  quiet.clear();
}
function play(next: Run) {
  // 走完之後接著玩：直排時布條收到只剩那扇門，地圖和規矩留在同一屏
  if (told) $('#rf-finish').classList.add('is-tucked');
  run = next;
  kept[next.row] = next;
  wipe();
  got.set(0, clock);
  phone.message('sending');
  phone.reply(null);
  $$tape.forEach((el, i) => el.classList.toggle('is-playing', i === next.row));
  if (still) step(next.end + 1);
  else step(0);
}

const voice = (i: number) => {
  const scale = [0, 3, 5, 7, 10];
  const base = act === 'storm' || !run || run.row === 0 ? 190 + ((i * 83) % 260) : 220 * 2 ** ((scale[i % 5] + 12 * (Math.floor(i / 5) % 2)) / 12);
  return base;
};

/** 往前播 ms 毫秒，把這段時間發生的事演出來 */
function step(ms: number) {
  if (!run) return;
  const from = run.t;
  run.t += ms;
  const now = run.t;
  const { shouts, hushed } = run;
  const loud = !map.untouched;
  for (const s of shouts) {
    if (s.start >= from && s.start < now && loud) sound.tone({ freq: voice(s.from), to: voice(s.from) * 1.6, attack: 0.02, hold: 0.7, release: 0.3, gain: 0.07, type: 'triangle' });
    if (s.end <= from || s.end > now) continue;
    for (const i of s.lost) crashes.set(i, clock);
    if (s.lost.length) {
      shake.hit(Math.min(0.5, s.lost.length * 0.05));
      if (loud) sound.noise({ release: 0.12, gain: 0.07, filter: { type: 'bandpass', freq: 700, q: 0.8 }, id: 'crash', gap: 60 });
    }
    for (const i of s.fresh) {
      got.set(i, clock);
      if (i === goal()) arrive();
    }
  }
  for (const h of hushed) {
    // 留守人是收信的，不算誰閉嘴
    if (h.at <= from || h.at > now || h.node === goal()) continue;
    quiet.add(h.node);
    puffs.set(h.node, { text: '噓', at: clock });
  }
  markers.forEach((m, i) => m.el.classList.toggle('is-on', i < goal() && shouts.some((s) => s.from === i && s.start <= now && s.end > now)));
  paintTapes();
  if (now >= run.end && run.over) {
    const over = run.over;
    run.over = undefined;
    // 自己排的時候還有次數就不算輸，用完了由 ask() 說
    if (act !== 'plan' && !(run.heardAt[goal()] < Infinity)) {
      phone.message('failed');
      if (loud) air.lost();
    }
    over();
  }
}

function arrive() {
  phone.message('sent');
  markers[goal()].el.classList.add('is-glad');
  window.setTimeout(() => markers[goal()]?.el.classList.remove('is-glad'), 1800);
  if (!map.untouched) air.arrived();
}

function perform(mode: MeshMode, row: number, seed: number, over: (story: Story) => void) {
  const story = simulate(topo, { ...LONGFAST, mode }, seed);
  play({ row, ...story, t: 0, end: story.endMs + 350, over: () => over(story) });
}

// ───────── 地圖 ─────────

const fields = new Map<Person, Coverage>();
const fieldOf = (p: Person) => {
  if (!fields.has(p)) fields.set(p, coverage(p, { rays: 240, step: 0.08, reach: 4.5 }));
  return fields.get(p)!;
};
let hover = -1;
const small = () => map.view.width < 700;

const map = createMap($('#map'), {
  see: PEOPLE,
  // 布條出來的時候不要把整張圖縮小：直排和寬螢幕它都掛在路線右邊的空地上，擋不到人
  over: [...document.querySelectorAll(innerWidth < 700 || innerWidth >= 1200 ? '.rf-left > :not(#mute), .rf-right > *' : '.rf-left > :not(#mute), .rf-right > *, #rf-finish')],
  pad: innerWidth >= 1200 ? { right: 120 } : {},
  // 人站在上面，地名印了也看不到
  basemap: { skip: innerWidth < 700 ? ['you', 'forest', 'saddle', 'hut', 'cliff'] : ['you', 'forest'] },
  waves(ctx, view, time) {
    const t = still ? 0 : time;
    if (night.dark < 0.4) {
      for (const s of run?.shouts ?? []) {
        if (s.start > run!.t || s.end <= run!.t) continue;
        const age = Math.min(run!.t - s.start, s.end - run!.t) / 90;
        drawWaves(ctx, view, fieldOf(people[s.from]), { time: t, gap: 13, thick: 6, within: 3.4, alpha: clamp(age, 0, 0.9) });
      }
      if (hover >= 0 && canAsk(hover)) drawWaves(ctx, view, fieldOf(people[hover]), { time: t, gap: 13, thick: 5, within: 3.4, alpha: 0.55 });
    }
  },
  draw,
  tick(dt) {
    clock += dt;
    shake.update(dt);
    if (run) step((dt * 1000 * (run.pace ?? 1)) / SLOW);
    night.tick(dt);
    if (map.untouched) idle(dt);
  },
});

function draw(ctx: CanvasRenderingContext2D, view: View, time: number) {
  const at = (i: number) => ({ x: toX(view, people[i].x), y: toY(view, people[i].y) });
  const r = small() ? 7 : 9;
  ctx.save();
  if (!still) ctx.translate(shake.x, shake.y);
  if (run && night.dark < 0.6) {
    // 每個人是從誰那裡聽到的
    ctx.lineCap = 'round';
    for (let i = 1; i < people.length; i++) {
      if (!has(i) || run.parent[i] < 0) continue;
      const [a, b] = [at(run.parent[i]), at(i)];
      const t = still ? 1 : clamp((clock - (got.get(i) ?? 0)) / 0.25, 0, 1);
      ctx.strokeStyle = 'rgba(232, 89, 12, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      ctx.stroke();
    }
    if (has(goal())) {
      const way = [goal()];
      while (run.parent[way[0]] >= 0 && way.length < 9) way.unshift(run.parent[way[0]]);
      drawPath(ctx, way.map(at), still ? 1 : (clock - (got.get(goal()) ?? 0)) / 0.7, small() ? 4 : 5.5, still ? 0 : time * 30);
    }
  }
  if (night.dark < 0.6) {
    people.forEach((_, i) => {
      const p = at(i);
      if (canAsk(i)) drawInvite(ctx, p.x, p.y, r, still ? 0.3 : time);
      drawStand(ctx, p.x, p.y, r, quiet.has(i) ? 'hush' : has(i) ? 'has' : 'none', clock - (got.get(i) ?? -9));
    });
    const head = small() ? 34 : 44;
    // 沒收到的那個人，頭上的紅叉留著
    if (run && !run.over && run.shouts.length && crashes.has(goal()) && !has(goal())) drawCrash(ctx, at(goal()).x, at(goal()).y - head * 1.5, small() ? 11 : 15, 0.22);
    for (const [i, when] of crashes) drawCrash(ctx, at(i).x, at(i).y - head * 1.05, small() ? 13 : 17, still ? 0.2 : clock - when);
    for (const [i, p] of puffs) drawPuff(ctx, at(i).x, at(i).y - head - 6, p.text, still ? 0.2 : clock - p.at);
  }
  ctx.restore();
  night.draw(ctx, view);
}

// 人。手機上靠得很近，用「離手指最近的那個」來選，不靠各自的觸控範圍
let markers: Marker[] = [];
const figure = (i: number) =>
  iconSvg('hiker').replaceAll('#e9e2cf', COATS[i % COATS.length]).replaceAll('#2f7a56', HATS[(i * 5) % HATS.length]).replaceAll('#ffc61a', PACKS[(i * 3) % PACKS.length]);
function populate() {
  markers.forEach((m) => m.remove());
  const size = small() ? 30 : 38;
  markers = people.map((p, i) => {
    const main = i === 0 || i === goal();
    const m = map.marker({ at: p, icon: i === goal() ? 'keeper' : 'hiker', label: p.name, tag: i === 0 ? '你' : i === goal() ? '留守人' : '', size: main ? size * 1.32 : size, onPress: () => ask(indexOf(p)) });
    if (!main) m.el.querySelector('.rf-icon')!.outerHTML = figure(i);
    m.el.classList.add('mesh-one');
    m.el.addEventListener('focus', () => point(i));
    m.el.addEventListener('blur', () => point(-1));
    return m;
  });
}
/** 指著誰：名字冒出來，點得動的話先看他喊得到哪裡 */
function point(i: number) {
  if (i === hover) return;
  if (hover > 0 && hover < goal()) markers[hover]?.tag('');
  hover = i;
  if (i > 0 && i < goal()) markers[i].tag(people[i].name);
  $('#map').style.cursor = i >= 0 && canAsk(i) ? 'pointer' : '';
  map.touch();
}
const nearest = (e: MouseEvent) => {
  const box = $('#map').getBoundingClientRect();
  const feet = people.map((p) => ({ x: toX(map.view, p.x), y: toY(map.view, p.y) }));
  return whoAt(feet, { x: e.clientX - box.left, y: e.clientY - box.top }, small() ? 7 : 9, (i) => (canAsk(i) ? (i === hover ? 16 : 10) : 0));
};
const mouse = (e: PointerEvent) => e.pointerType === 'mouse';
/** 手指不能先指再按，所以分兩下：第一下看他是誰、喊得到哪，第二下才請他轉 */
let finger = false;
$('#map').addEventListener('pointerdown', (e) => (finger = !mouse(e)));
$('#map').addEventListener('pointermove', (e) => mouse(e) && point(nearest(e)));
$('#map').addEventListener('pointerleave', (e) => mouse(e) && point(-1));
$('#map').addEventListener('click', (e) => {
  if ((e.target as Element).closest('.mesh-one')) return;
  const i = nearest(e);
  if (finger && i !== hover) {
    if (canAsk(i)) return pick(i);
    if (hover >= 0) {
      point(-1);
      say(invitation());
      buttons(planKeys());
    }
  }
  if (i >= 0) ask(i);
});
function pick(i: number) {
  point(i);
  sound.click();
  const { name } = people[i];
  say(`${name}喊得到這麼遠。再點他一次，就請他轉。`);
  buttons([[`請${name}轉`, () => ask(i)], ['重來', plan, true]]);
}

// ───────── 說話、按鈕 ─────────

const say = (text: string) => ($('#say').textContent = text);
const keys = $('#keys');
/** 鍵盤按下去之後鍵收走了，等鍵回來焦點要還給他 */
let parked = false;
function buttons(list: [text: string, press: () => void, plain?: boolean][]) {
  const focused = keys.contains(document.activeElement) || (parked && document.activeElement === document.body);
  parked = focused && !list.length;
  // 喊的時候鍵收走，面板不要跟著縮一下又長回來
  keys.style.minHeight = act === 'rules' && list.length < 2 ? `${keys.offsetHeight}px` : '';
  keys.replaceChildren(
    ...list.map(([text, press, plain]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `rf-key${plain ? ' line' : ''}`;
      b.textContent = text;
      b.addEventListener('click', () => (sound.click(), press()));
      return b;
    }),
  );
  if (focused) keys.querySelector('button')?.focus({ preventScroll: true });
}

// ───────── 第一幕：搶著喊 ─────────

let rest = 0;
let storms = 0;
function storm() {
  act = 'storm';
  say('你在稜線喊了一聲。聽到的人都想幫忙，立刻跟著喊。');
  perform('dedupe', 0, FIRST.dedupe + storms++, () => {
    const heard = people.filter((_, i) => i && run!.heardAt[i] < Infinity).length;
    const news = `${count(heard)}個人聽到，總共轉了${count(run!.shouts.length - 1)}次。`;
    say(run!.heardAt[goal()] < Infinity ? `${news}這次居然傳到了山下，平常可沒這麼好運。` : `${news}大家同時喊，留守人只聽到一片沙沙聲。`);
    rest = 0;
  });
  buttons([['換我來排', plan]]);
}
/** 還沒人碰的時候一直重演 */
function idle(dt: number) {
  if (act !== 'storm' || !run || run.over) return;
  rest += dt;
  if (rest > 4.5) storm();
}

// ───────── 第二幕：你來排 ─────────

let planned: Set<number>;
/** 這時候點他有沒有用 */
function canAsk(i: number): boolean {
  return act === 'plan' && !!run && !run.over && i > 0 && i < goal() && planned.has(i) && turns() < HOPS && !run.shouts.some((s) => s.from === i) && !planned.has(goal());
}
const turns = () => (run ? run.shouts.length - 1 : 0);

/** 上一次排完的成績。又去排、沒排完就回來的話，用它蓋回去，三條時間帶才比得起來 */
let lastPlan: Run | null = null;
const planDone = (r: Run | null | undefined): r is Run => !!r && (r.heardAt[goal()] < Infinity || r.shouts.length > HOPS);

function plan() {
  act = 'plan';
  if (planDone(kept[1])) lastPlan = kept[1];
  point(-1);
  planned = new Set([0]);
  $('#rules').hidden = true;
  const heardAt = new Float64Array(people.length).fill(Infinity);
  heardAt[0] = 0;
  play({ row: 1, shouts: [], hushed: [], heardAt, parent: new Int32Array(people.length).fill(-1), t: 0, end: 0 });
  say('換你排班，一次只讓一個人開口。');
  buttons(planKeys());
  speak(0, () => say(invitation()));
}
const planKeys = (): Parameters<typeof buttons>[0] => [['重來', plan, true], ['不排了，訂規矩', rules, true]];
const invitation = () => {
  const left = turns() ? `還可以轉${count(HOPS - turns())}次。` : `最多轉${count(HOPS)}次。`;
  return matchMedia('(pointer: coarse)').matches ? `黃圈是聽到的人。點一個，看他喊得到哪裡，再點一次請他轉，${left}` : `黃圈是聽到的人。點一個，請他轉一次，${left}`;
};
function speak(from: number, then: () => void) {
  if (!run) return;
  const start = run.shouts.length ? run.end + 120 : 0;
  const shout = relay(topo, from, planned, start, run.shouts.length);
  run.shouts.push(shout);
  for (const i of shout.fresh) {
    planned.add(i);
    (run.heardAt as Float64Array)[i] = shout.end;
    (run.parent as Int32Array)[i] = from;
  }
  run.end = shout.end;
  // 你在想的時候時間不算
  run.t = start;
  run.over = then;
  step(still ? shout.end - start + 1 : 0);
}

function ask(i: number) {
  if (act !== 'plan' || !run || run.over) return;
  const { name } = people[i];
  if (canAsk(i)) {
    point(-1);
    // 手機上剛剛那兩顆鍵換成「請他轉」，現在換回來
    buttons(planKeys());
    speak(i, () => {
      const fresh = run!.shouts.at(-1)!.fresh.length;
      if (planned.has(goal())) return won();
      const left = HOPS - turns();
      const news = fresh ? `${name}一轉，又多${count(fresh)}個人聽到。` : `${name}轉了，可是附近的人都聽過了。`;
      if (left) return say(`${news}還可以轉${count(left)}次。`);
      phone.message('failed');
      if (!map.untouched) air.lost();
      say(`${news}次數用完了，山下還沒聽到。`);
      buttons([['重來', plan], ['不排了，訂規矩', rules, true]]);
    });
    return;
  }
  if (planned.has(goal()) || i === 0) return;
  if (i === goal()) say('他就是在等的那個人。找離他近一點的人轉。');
  else if (!planned.has(i)) say(`${name}還沒聽到，沒有東西可以轉。`);
  else say(`${name}已經轉過了。`);
}
function won() {
  say(`送到了，只轉${count(turns())}次。可是真的出事的時候，沒有人在天上幫你排班。`);
  buttons([['訂規矩，讓他們自己來', rules], ['重排一次', plan, true]]);
}

// ───────── 第三幕：訂規矩 ─────────

const hush = $<HTMLInputElement>('#hush');
const far = $<HTMLInputElement>('#far');
const tried: Partial<Record<MeshMode, number>> = {};
let told = false;
const mode = (): MeshMode => (hush.checked ? (far.checked ? 'meshtastic' : 'counter') : far.checked ? 'queue' : 'dedupe');

function rules() {
  act = 'rules';
  point(-1);
  // 排到一半那個人還在講，讓他講完，但不要再接他的話
  if (run?.over) run.over = () => {};
  if (lastPlan && !planDone(kept[1])) kept[1] = lastPlan;
  $('#rules').hidden = false;
  say('兩條規矩，要哪一條自己選，選好就喊。');
  menu();
  paintTapes();
}
function menu() {
  const list: Parameters<typeof buttons>[0] = [['喊！', shoutOut]];
  if (Object.keys(tried).length) list.push(['各喊 200 次', average, true]);
  if (told) list.push([people.length < 30 ? '多來五個人' : '太擠，回家', crowd, true]);
  // 隨時回得去：三條時間帶要都有東西才比得起來
  list.push(['我自己排', plan, true]);
  buttons(list);
}
for (const box of [hush, far]) box.addEventListener('change', () => (sound.click(), clearAverage()));

function shoutOut() {
  if (night.on) return;
  const m = mode();
  const nth = tried[m] ?? 0;
  tried[m] = nth + 1;
  // 換過人數之後就沒有挑過的骰子了
  const seed = nth || people.length !== PEOPLE.length ? 1000 + nth * 7919 + people.length : FIRST[m];
  say('……');
  buttons([]);
  // 一條都沒訂，就還是搶著喊
  perform(m, m === 'dedupe' ? 0 : 2, seed, (story) => verdict(m, story));
  // 一個一個排隊講，可以講上半分鐘
  if (run!.over && run!.end > 5000) buttons([['快轉', () => ((run!.pace = 6), buttons([])), true]]);
}
function verdict(m: MeshMode, story: Story) {
  menu();
  say(verdictOf(m, topo, story, people));
  if (m !== 'meshtastic' || !(story.heardAt[goal()] < Infinity)) return;
  if (told) return;
  // 送到就算走完，後面那段看不看都算
  trek.finish('mesh');
  const mine = run;
  // 這中間又喊了一次，或回去自己排，就不要打斷他
  night.wait(still ? 0 : 2.6, ending, () => run === mine && act === 'rules');
}

// ── 平均 ──

const RUNS = 200;
function clearAverage() {
  [0, 2].forEach((row) => ($$tape[row].querySelector('small')!.textContent = ''));
}
function average() {
  const m = mode();
  const rate = (kind: MeshMode) => {
    let ok = 0;
    for (let r = 0; r < RUNS; r++) if (simulate(topo, { ...LONGFAST, mode: kind }, 50_000 + r * 7919).heardAt[goal()] < Infinity) ok++;
    return ok;
  };
  const [none, now] = [rate('dedupe'), rate(m)];
  $$tape[0].querySelector('small')!.textContent = `200 次到 ${none} 次`;
  if (m !== 'dedupe') $$tape[2].querySelector('small')!.textContent = `200 次到 ${now} 次`;
  say(m === 'dedupe' ? `各喊 200 次：沒有規矩，到 ${none} 次。` : `各喊 200 次：搶著喊到 ${none} 次，守這樣的規矩到 ${now} 次。`);
}

/** 山上再多幾個人。站在山徑上，離別人夠遠的地方 */
function crowd() {
  point(-1);
  people = people.length >= 30 ? [...PEOPLE] : moreOf(people, trailSpots);
  topo = topologyOf(people);
  run = null;
  wipe();
  kept.fill(null);
  lastPlan = null;
  clearAverage();
  populate();
  map.touch();
  paintTapes();
  menu();
  say(`現在山上有 ${people.length} 個人。${people.length > PEOPLE.length ? '再喊一次，看規矩還撐不撐得住。' : ''}`);
}
// ───────── 頻道 ─────────

const $$tape = [...document.querySelectorAll<HTMLButtonElement>('.tape')];
const strips = $$tape.map((el) => fitCanvas(el.querySelector<HTMLElement>('.strip')!, { onResize: () => paintTapes() }));
$$tape.forEach((el, i) =>
  el.addEventListener('click', () => {
    const old = kept[i];
    if (!old || act === 'plan' || night.on) return;
    play({ ...old, t: 0, pace: 1, end: old.shouts.at(-1)!.end + 350, over: () => {} });
  }),
);
function paintTapes() {
  const span = Math.max(4000, ...kept.map((k) => (k ? Math.ceil((k.shouts.at(-1)?.end ?? 0) / 1000) * 1000 : 0)));
  $('#span').textContent = `${span / 1000} 秒`;
  $$tape.forEach((el, i) => {
    const tape = kept[i];
    const { ctx, width, height } = strips[i];
    const arrived = tape ? tape.heardAt[goal()] : Infinity;
    if (width) drawTape(ctx, width, height, { shouts: tape?.shouts ?? [], arrived, now: tape?.t ?? 0, span });
    const over = !!tape?.shouts.length && tape.t >= tape.shouts.at(-1)!.end;
    // 自己排的：次數還沒用完就跑去訂規矩，是沒排完
    const short = tape?.row === 1 && tape.shouts.length <= HOPS;
    const said = tape && tape.t >= arrived ? `${(arrived / 1000).toFixed(1)} 秒送到` : !over ? '' : !short ? '沒送到' : act === 'plan' ? '' : '沒排完';
    const label = el.querySelector('b')!;
    if (label.textContent !== said) label.textContent = said;
    el.classList.toggle('is-bad', said.startsWith('沒'));
    el.disabled = !tape || act === 'plan';
  });
}

// ───────── 結局 ─────────

const night = createNight({
  map,
  still,
  arrived: () => {
    phone.message('sent');
    markers[goal()].el.classList.add('is-glad');
  },
  replied: () => {
    phone.reply(REPLY);
    markers[0].el.classList.add('is-glad');
    window.setTimeout(() => [0, goal()].forEach((i) => markers[i].el.classList.remove('is-glad')), 1900);
  },
  done(stayed) {
    const line = `轉了${count(run!.shouts.length - 1)}次，${(run!.heardAt[goal()] / 1000).toFixed(1)} 秒。`;
    say('換你玩玩看：拿掉一條規矩，或是多叫幾個人來。');
    menu();
    // finish 會把布條捲進畫面。人已經往下走了就不要拉他，等他回來再綁
    if (!stayed) return night.wait(0.4, () => finish('mesh', line));
    finish('mesh', line);
    // 跳過鍵收走了，焦點要有地方去
    if (document.activeElement === document.body || !(document.activeElement as HTMLElement).offsetParent) keys.querySelector('button')!.focus({ preventScroll: true });
  },
});
function ending() {
  if (night.on || act !== 'rules') return;
  told = true;
  buttons([]);
  night.start();
}

// ───────── 開始 ─────────

phone.signal(null);
document.querySelectorAll<HTMLButtonElement>('.mute').forEach((b) => mountMuteButton(b));
populate();
// 尺寸跨過手機和桌機的界線時，人要換大小
let was = small();
new ResizeObserver(() => {
  if (small() !== was) {
    was = small();
    populate();
  }
}).observe($('#map'));
storm();

debug({
  map,
  get state() {
    return { act, t: run?.t, turns: turns(), told, night: night.dark, sent: run ? run.heardAt[goal()] < Infinity : false, text: $('#say').textContent, people: people.length };
  },
  plan,
  ask,
  rules,
  average,
  crowd,
  set: (a: boolean, b: boolean) => ((hush.checked = a), (far.checked = b)),
  shoutOut,
  skip: (seconds: number) => map.loop.step(Math.round(seconds * 60)),
  ending: () => (rules(), (hush.checked = far.checked = true), shoutOut(), map.loop.step(60 * 9), ending()),
  win() {
    this.ending();
    map.loop.step(60 * 40);
  },
});
