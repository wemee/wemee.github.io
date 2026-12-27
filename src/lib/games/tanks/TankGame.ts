/**
 * 把規則、畫面、操作接起來。迴圈一秒 20 拍，一拍就是一次 core.step()。
 * 網址參數：?debug（主控台有 __work）、?teams=4（四隊，還沒調過平衡）、?seed=數字（指定地圖）。
 */
import { createKeys, createLoop, createRng, debug, mountMuteButton, onGesture, read, sound, write } from '@/lib/kit';
import { createBot, type BotKind, type Driver } from './bots';
import { brainDriver, type Brain } from './brain';
import { loadBrain } from './models';
import { createOdds } from './odds';
import { action, at, Cell, DX, DY, inside, N, RULES, TICKS, type LawName, type Teams } from './rules';
import { bodyOf, TankCore, type BattleEvent, type BattleState, type Tank } from './TankCore';
import { createView } from './view';

const NAMES = ['藍隊', '紅隊', '黃隊', '紫隊'];
const MOVES = ['up', 'right', 'down', 'left'] as const;
/** 玩家開左邊數來第二台，離主堡近、出門就能往前 */
const MY_TANK = 1;
/** 陣亡後這麼多毫秒內不收按鍵：手還在猛按開砲，不能就這樣算選好了 */
const CALM = 600;

/** brain：訓練出來的，只會打兩隊 */
type Kind = BotKind | 'brain' | 'me';
/** pick：陣亡後戰場暫停，選要不要接手、接手哪一台 */
type Mode = 'demo' | 'ready' | 'play' | 'pick' | 'watch' | 'over';

export function startTanks(root: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const query = new URLSearchParams(location.search);
  const teams: Teams = query.get('teams') === '4' ? 4 : 2;
  const fixed = Number(query.get('seed'));
  let seed = 0;

  let mode: Mode = 'demo';
  let core!: TankCore;
  let drivers: Driver[] = [];
  let wait = 0;
  let kills = 0;
  let baseHits = 0;
  /** 這場自己沒下場，八台都是電腦 */
  let spectate = false;
  /** 兩隊各是哪種電腦，結算時寫出來 */
  let lineup = '';
  /** 現在開的是哪一台；開過的都算，陣亡前射出去的砲彈才會記到自己頭上 */
  let me = MY_TANK;
  let driven = new Set<number>();
  let pick = -1;
  let pickAt = 0;

  /** 在哪套規矩下打；頁面下面可以換 */
  let law: LawName = 'now';
  /** 這套規矩下練出來的 AI，約 1.2 MB，用到才下載 */
  let brain: Brain | null = null;
  let busy = false;

  const view = createView($('field'), () => loop.step(0));
  const pilot = createPilot(root);
  const chooser = createKeys(
    {
      up: ['ArrowUp', 'KeyW'], right: ['ArrowRight', 'KeyD'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'],
      fire: ['Space', 'KeyJ', 'Enter'], leave: ['Escape'],
    },
    {
      press(key) {
        if (key === 'fire') accept();
        else if (key === 'leave') decline();
        else pick = toward(core.getState().tanks[pick], mates(), MOVES.indexOf(key));
      },
    },
  );
  for (const el of root.querySelectorAll<HTMLElement>('[data-key]')) chooser.bindButton(el, el.dataset.key as 'fire');
  const hud = createHud($('hud'), teams);
  const odds = createOdds(root);

  const loop = createLoop({
    hz: TICKS,
    element: root,
    update() {
      if (mode === 'ready') {
        if (--wait <= 0) setMode(spectate ? 'watch' : 'play');
        return;
      }
      if (mode === 'pick') return;
      if (core.getState().over) {
        if (mode === 'demo' && --wait <= 0) demo();
        return;
      }
      const s = core.getState();
      const events: BattleEvent[] = core.step(drivers.map((d, i) => d.act(s, i))).info!.events;
      view.feed(events, s);
      hud.update(s);
      if (mode !== 'demo') odds.feed(events, s);
      if (mode === 'demo') {
        if (s.over) wait = 3 * TICKS;
        return;
      }
      play(events, s, spectate ? null : me);
      react(events, s);
    },
    render(alpha, frame) {
      const s = core.getState();
      const mine = !spectate && (mode === 'ready' || mode === 'play' || mode === 'pick');
      view.draw(s, {
        sub: mode === 'ready' || mode === 'pick' || s.over ? 0 : alpha,
        frame,
        viewer: mine ? 0 : null,
        me: mine ? me : null,
        choose: mode === 'pick' ? { ids: mates().map((t) => t.id), pick } : null,
      });
    },
  });

  function setMode(next: Mode) {
    mode = next;
    root.dataset.mode = next;
    pilot.enabled = !spectate && (next === 'ready' || next === 'play');
    chooser.enabled = next === 'pick';
    $('fire').textContent = next === 'pick' ? '開這台' : '開砲';
    if (next !== 'watch') setFast(false);
  }

  function load(kinds: (tank: { id: number; team: number }) => Kind) {
    core = new TankCore({ seed, teams, law });
    const s = core.getState();
    // 運氣每場重抽，不然「同一張地圖」會重播一模一樣的比賽。網址有指定種子時才固定，方便重現
    const luck = fixed || newSeed();
    // 全隊共用一個，一次想好四台的動作
    const trained = brain && brainDriver(brain, createRng(luck * 31 + 99));
    drivers = s.tanks.map((t) => {
      const kind = kinds(t);
      if (kind === 'me') return pilot;
      return kind === 'brain' ? trained! : createBot(kind, createRng(luck * 31 + t.id));
    });
    view.reset(s);
    hud.update(s);
  }

  function demo() {
    seed = newSeed();
    law = 'now';
    load(() => 'rule');
    setMode('demo');
  }

  async function begin(sameMap: boolean, rules: LawName = law) {
    if (busy) return;
    const pick = (name: string) => (root.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value ?? 'rule') as Kind;
    const foe = pick('foe');
    const mate = pick('mate');
    law = rules;
    const trained = foe === 'brain' || mate === 'brain';
    brain = null;
    if (trained) {
      busy = true;
      say('AI 載入中', 20_000);
      try {
        brain = await loadBrain(law === 'now' ? 'brain' : law);
      } catch (error) {
        console.error('坦克 AI 載入失敗', error);
        say('AI 載入失敗，請再按一次，或先選別的對手', 5000);
        return;
      } finally {
        busy = false;
      }
    }
    if (!sameMap) seed = (mode === 'demo' && fixed) || newSeed();
    kills = baseHits = 0;
    me = MY_TANK;
    driven = new Set([me]);
    spectate = root.querySelector<HTMLInputElement>('input[name=me]:checked')?.value === 'watch';
    const called = (name: string) => root.querySelector(`input[name=${name}]:checked + span`)?.textContent ?? '';
    $('law').hidden = law === 'now';
    lineup = `藍隊是${called('mate')}，紅隊是${called('foe')}。`;
    load((t) => (t.team ? foe : t.id === MY_TANK && !spectate ? 'me' : mate));
    odds.start(teams === 2 ? law : null);
    wait = 1.6 * TICKS;
    pilot.clear();
    setMode('ready');
    say(spectate ? '八台都是電腦，你看就好' : '你是發亮的那一台', 1600);
    loop.start();
    // 手機橫拿時場地佔滿整個畫面，把網站的細條捲上去
    root.scrollIntoView({ block: 'nearest' });
    // 焦點留在按鈕上的話，按鈕一藏起來就會跳到頁首
    (document.activeElement as HTMLElement | null)?.blur();
  }

  function react(events: BattleEvent[], s: BattleState) {
    for (const e of events) {
      if (spectate && (e.type === 'kill' || e.type === 'base')) continue;
      if (e.type === 'kill') {
        if (e.by.some((id) => driven.has(id))) kills++;
        if (e.tank === me && !s.over) takeOver(s);
      } else if (e.type === 'base') {
        baseHits += e.by.filter((id) => driven.has(id)).length;
        if (e.team === 0 && e.hp > 0) say('主堡被打了！', 1100);
      } else if (e.type === 'phase') {
        say(e.phase === 'fast' ? '裝填加快，火力全開' : '轟炸開始，看到紅圈就跑', 2600);
      } else if (e.type === 'end') finish(s);
    }
  }

  /** 還活著的隊友 */
  function mates() {
    return core.getState().tanks.filter((t) => t.alive && t.team === 0 && t.id !== me);
  }

  /** 自己這台沒了：戰場停住，先幫忙選好離得近又沒有立即危險的那台。沒有隊友的話這一拍就已經輸了，不會走到這裡 */
  function takeOver(s: BattleState) {
    const all = mates();
    const calm = all.filter((t) => !inDanger(s, t));
    pick = nearest(calm.length ? calm : all, s.tanks[me]).id;
    pickAt = performance.now();
    setMode('pick');
    clearTimeout(toastTimer);
    $('toast').textContent = matchMedia('(pointer: coarse)').matches ? '你陣亡了，選一台接手' : '你陣亡了，方向鍵選一台接手';
  }

  function accept() {
    if (mode !== 'pick' || performance.now() - pickAt < CALM) return;
    view.possess(core.getState(), me, pick);
    me = pick;
    driven.add(me);
    drivers[me] = pilot;
    core.protect(me, RULES.shield);
    pilot.clear();
    setMode('play');
    // 停一下，讓人看清楚換到哪台
    loop.freeze(450);
    sound.chord(['E4', 'A4', 'E5'], { strum: 0.06, gain: 0.12 });
    const left = mates().length;
    say(left ? `換你開這台，先無敵 ${RULES.shield / TICKS} 秒` : `最後一台了，先無敵 ${RULES.shield / TICKS} 秒`, 2200);
  }

  function decline() {
    if (mode !== 'pick' || performance.now() - pickAt < CALM) return;
    setMode('watch');
    say('剩下的交給隊友', 2200);
  }

  function finish(s: BattleState) {
    setMode('over');
    $('toast').textContent = '';
    const won = s.winner === 0;
    $('title').textContent = s.winner === null ? '平手' : spectate ? `${NAMES[s.winner]}贏了` : won ? '贏了' : '輸了';
    $('why').textContent = why(s);
    $('stats').textContent = `${spectate ? lineup : `你開了 ${driven.size} 台，打掉 ${kills} 台，打中主堡 ${baseHits} 發。`}這場打了 ${clock(s.tick)}。`;
    odds.finish(s);
    $('go').textContent = '換張地圖再打';
    if (s.winner === null) sound.chord(['C4', 'F4', 'G4'], { gain: 0.12 });
    else sound.chord(won || spectate ? ['C4', 'E4', 'G4', 'C5'] : ['A3', 'C4', 'E4'], { strum: 0.08, gain: 0.14 });
  }

  let toastTimer = 0;
  function say(text: string, ms: number) {
    const el = $('toast');
    el.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (el.textContent = ''), ms);
  }

  function setFast(on: boolean) {
    loop.timeScale = on ? 4 : 1;
    $('fast').setAttribute('aria-pressed', String(on));
  }

  // 四隊的場子練過的 AI 不會打
  if (teams === 4) for (const el of root.querySelectorAll<HTMLInputElement>('input[value=brain]')) el.closest('label')!.hidden = true;

  $('go').addEventListener('click', () => begin(false));
  $('again').addEventListener('click', () => begin(true));
  $('fast').addEventListener('click', () => setFast(loop.timeScale === 1));
  $('law').addEventListener('click', () => begin(false, 'now'));
  $('quit').addEventListener('click', () => begin(false));
  mountMuteButton($<HTMLButtonElement>('mute'));
  // 記住上次選的電腦，重新整理後才不會悄悄換成別的
  const picks: Record<string, string> = read('wemee.tanks.picks', {});
  for (const el of root.querySelectorAll<HTMLInputElement>('.picks input')) {
    if (picks[el.name] === el.value && !el.closest('label')!.hidden) el.checked = true;
    el.addEventListener('change', () => write('wemee.tanks.picks', Object.assign(picks, { [el.name]: el.value })));
  }

  $('accept').addEventListener('click', accept);
  $('decline').addEventListener('click', decline);
  onGesture(view.canvas, {
    start: () => mode === 'pick',
    tap({ event }) {
      const p = view.point(event);
      const near = nearest(mates(), p);
      // 點在車子附近才算，點空地不理
      if (Math.hypot(near.x - p.x, near.y - p.y) > 2) return;
      if (pick === near.id) accept();
      else pick = near.id;
    },
  });
  createKeys({ go: ['Enter'], pause: ['KeyP'] }, {
    press(key) {
      if (key === 'go' && (mode === 'demo' || mode === 'over')) begin(false);
      if (key === 'pause' && (mode === 'play' || mode === 'watch')) {
        if (loop.paused) loop.start();
        else loop.pause();
        root.toggleAttribute('data-paused', loop.paused);
      }
    },
  });

  demo();
  loop.start();
  debug({ loop, view, get core() { return core; }, get mode() { return mode; }, get me() { return me; }, get pick() { return pick; }, begin });

  return {
    /** 頁面下面的「規矩由你訂」：帶著那套規矩下場 */
    playUnder(rules: LawName) {
      loop.start();
      void begin(false, rules);
    },
  };
}

type Spot = { x: number; y: number };
const nearest = (list: Tank[], p: Spot) =>
  list.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a));

/** 從現在選的這台往 dir 找下一台；那邊沒有就不動 */
function toward(from: Tank, list: Tank[], dir: number): number {
  let best = from.id;
  let least = Infinity;
  for (const t of list) {
    const ahead = (t.x - from.x) * DX[dir] + (t.y - from.y) * DY[dir];
    const side = Math.abs((t.x - from.x) * DY[dir] + (t.y - from.y) * DX[dir]);
    if (ahead > 0 && ahead + side * 2 < least) [best, least] = [t.id, ahead + side * 2];
  }
  return best;
}

/** 有砲彈正朝它飛，或敵人在同一條線上、中間沒東西擋 */
function inDanger(s: BattleState, t: Tank): boolean {
  const [x0, y0] = bodyOf(t);
  return DX.some((_, dir) => {
    for (let x = x0 + DX[dir], y = y0 + DY[dir]; inside(x, y); x += DX[dir], y += DY[dir]) {
      const cell = s.cells[at(x, y)];
      if (cell !== Cell.Empty && cell !== Cell.Grass) return false;
      if (s.shells.some((b) => b.team !== t.team && b.x === x && b.y === y && b.dir === (dir + 2) % 4)) return true;
      if (s.tanks.some((o) => o.alive && o.team !== t.team && bodyOf(o)[0] === x && bodyOf(o)[1] === y)) return true;
    }
    return false;
  });
}

/** 真人也是一個 Driver，規則不知道誰是人 */
function createPilot(root: HTMLElement): Driver & { enabled: boolean; clear(): void } {
  /** 同時按住好幾個方向時，聽最後按的 */
  let held: number[] = [];
  let tap: number | null = null;
  let trigger = false;
  const keys = createKeys(
    {
      up: ['ArrowUp', 'KeyW'], right: ['ArrowRight', 'KeyD'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'],
      fire: ['Space', 'KeyJ'],
    },
    {
      press(key) {
        if (key === 'fire') trigger = true;
        else held.push((tap = MOVES.indexOf(key)));
      },
      release(key) {
        if (key !== 'fire') held = held.filter((d) => d !== MOVES.indexOf(key));
      },
    },
  );
  for (const el of root.querySelectorAll<HTMLElement>('[data-key]')) keys.bindButton(el, el.dataset.key as 'fire');

  return {
    act(s, id) {
      const me = s.tanks[id];
      const dir = held.at(-1) ?? tap;
      // 兩拍之間點一下就放開、或正在走的時候先按好下一個方向，都要記到坦克能動的那一拍
      if (me.move <= 1 && me.turn <= 1) tap = null;
      const fire = keys.held('fire') || trigger;
      if (me.reload <= 1) trigger = false;
      return action(dir, fire);
    },
    clear() {
      held = [];
      tap = null;
      trigger = false;
    },
    get enabled() {
      return keys.enabled;
    },
    set enabled(on) {
      if (keys.enabled !== on) keys.enabled = on;
    },
  };
}

function createHud(el: HTMLElement, teams: number) {
  const cards = [...el.querySelectorAll<HTMLElement>('[data-team]')];
  cards.forEach((card, i) => (card.hidden = i >= teams));
  const time = el.querySelector<HTMLElement>('[data-time]')!;
  const now = el.querySelector<HTMLElement>('[data-now]')!;
  let shown = '';
  return {
    update(s: BattleState) {
      now.style.left = `${(s.tick / RULES.endAt) * 100}%`;
      const alive = s.teams.map((_, i) => s.tanks.filter((t) => t.team === i && t.alive).length);
      const key = [clock(RULES.endAt - s.tick), ...alive, ...s.teams.map((t) => t.hp)].join();
      if (key === shown) return;
      shown = key;
      time.textContent = clock(RULES.endAt - s.tick);
      s.teams.forEach((t, i) => {
        const hp = cards[i].querySelector<HTMLElement>('[data-hp]')!;
        hp.style.setProperty('--left', String(t.hp / s.law.baseHp));
        hp.setAttribute('aria-label', `主堡剩 ${t.hp}／${s.law.baseHp}`);
        cards[i].querySelectorAll('[data-tank]').forEach((dot, k) => dot.toggleAttribute('data-dead', k >= alive[i]));
        cards[i].toggleAttribute('data-out', t.out);
        hp.style.setProperty('--n', String(s.law.siege ? s.law.baseHp : 1));
      });
    },
  };
}

function why(s: BattleState): string {
  const loser = s.teams.findIndex((t, i) => t.out && i !== s.winner);
  if (s.reason === 'base') return `${NAMES[loser]}的主堡被打爆了。`;
  if (s.reason === 'tanks') return `${NAMES[loser]}的坦克全沒了。`;
  const start = s.reason === 'time' ? '時間到' : '兩隊同時倒下';
  if (s.winner === null) return `${start}，主堡血量和剩下的坦克都一樣多。`;
  const w = s.teams[s.winner];
  const tie = s.teams.some((t, i) => i !== s.winner && t.hp === w.hp);
  return `${start}，${NAMES[s.winner]}${tie ? '剩下的坦克比較多' : '的主堡比較完整'}。`;
}

/** 聲音只有自己開的砲是正常音量，其他人的小聲一點，不然八台一起開會糊成一片 */
function play(events: BattleEvent[], s: BattleState, me: number | null) {
  const pan = (x: number) => (x / (N - 1) - 0.5) * 1.2;
  for (const e of events) {
    if (e.type === 'fire') {
      const mine = e.tank === me;
      sound.tone({ freq: mine ? 260 : 200, to: 70, type: 'square', release: 0.1, gain: mine ? 0.13 : 0.035, pan: pan(e.x), id: mine ? 'mine' : 'fire' });
    } else if (e.type === 'hit') {
      if (e.what === 'brick') sound.noise({ release: 0.09, gain: 0.1, filter: { freq: 1400, to: 500 }, pan: pan(e.x), id: 'brick' });
      else if (e.what === 'block') sound.tone({ freq: 700, to: 1400, type: 'sine', release: 0.2, gain: 0.12, pan: pan(e.x), id: 'block' });
      else if (e.what === 'steel') sound.tone({ freq: 1500, to: 1100, type: 'triangle', release: 0.08, gain: 0.05, pan: pan(e.x), id: 'steel' });
      else if (e.what === 'shell') sound.tone({ freq: 900, to: 1800, type: 'triangle', release: 0.12, gain: 0.1, pan: pan(e.x), id: 'clash' });
    } else if (e.type === 'kill') {
      sound.noise({ release: 0.45, gain: 0.26, filter: { freq: 1800, to: 120 }, pan: pan(e.x), id: 'kill' });
      if (me !== null && s.tanks[e.tank].team === 0) sound.tone({ freq: 220, to: 90, type: 'sawtooth', release: 0.4, gain: 0.08 });
    } else if (e.type === 'base') {
      sound.thud({ freq: 80 });
      if (me !== null && e.team === 0) sound.tone({ freq: 660, to: 440, type: 'square', release: 0.18, gain: 0.07, id: 'alarm', gap: 300 });
    } else if (e.type === 'warn') sound.tone({ freq: 1200, to: 500, release: 0.5, gain: 0.03, pan: pan(e.x), id: 'warn', gap: 120 });
    else if (e.type === 'bomb') sound.noise({ release: 0.6, gain: 0.24, filter: { freq: 900, to: 60 }, pan: pan(e.x), id: 'bomb' });
    else if (e.type === 'phase') sound.chord(['G4', 'G4', 'D5'], { strum: 0.12, gain: 0.1 });
  }
}

const newSeed = () => Math.floor(Math.random() * 1e6) + 1;
function clock(ticks: number): string {
  const sec = Math.ceil(ticks / TICKS);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
