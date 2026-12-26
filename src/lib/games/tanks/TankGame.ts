/**
 * 把規則、畫面、操作接起來。迴圈一秒 20 拍，一拍就是一次 core.step()。
 * 網址參數：?debug（主控台有 __work）、?teams=4（四隊，還沒調過平衡）、?seed=數字（指定地圖）。
 */
import { createKeys, createLoop, createRng, debug, mountMuteButton, sound } from '@/lib/kit';
import { createBot, type BotKind, type Driver } from './bots';
import { action, N, RULES, TICKS, type Teams } from './rules';
import { TankCore, type BattleEvent, type BattleState } from './TankCore';
import { createView } from './view';

const NAMES = ['藍隊', '紅隊', '黃隊', '紫隊'];
const MOVES = ['up', 'right', 'down', 'left'] as const;
/** 玩家開左邊數來第二台，離主堡近、出門就能往前 */
const MY_TANK = 1;

type Mode = 'demo' | 'ready' | 'play' | 'watch' | 'over';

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

  const view = createView($('field'), () => loop.step(0));
  const pilot = createPilot(root);
  const hud = createHud($('hud'), teams);

  const loop = createLoop({
    hz: TICKS,
    element: root,
    update() {
      if (mode === 'ready') {
        if (--wait <= 0) setMode('play');
        return;
      }
      if (core.getState().over) {
        if (mode === 'demo' && --wait <= 0) demo();
        return;
      }
      const s = core.getState();
      const events: BattleEvent[] = core.step(drivers.map((d, i) => d.act(s, i))).info!.events;
      view.feed(events, s);
      hud.update(s);
      if (mode === 'demo') {
        if (s.over) wait = 3 * TICKS;
        return;
      }
      play(events, s, MY_TANK);
      react(events, s);
    },
    render(alpha, frame) {
      const s = core.getState();
      const mine = mode === 'ready' || mode === 'play';
      view.draw(s, {
        sub: mode === 'ready' || s.over ? 0 : alpha,
        frame,
        viewer: mine ? 0 : null,
        me: mine ? MY_TANK : null,
      });
    },
  });

  function setMode(next: Mode) {
    mode = next;
    root.dataset.mode = next;
    pilot.enabled = next === 'ready' || next === 'play';
    if (next !== 'watch') setFast(false);
  }

  function load(kinds: (tank: { id: number; team: number }) => BotKind | 'me') {
    core = new TankCore({ seed, teams });
    const s = core.getState();
    drivers = s.tanks.map((t) => {
      const kind = kinds(t);
      return kind === 'me' ? pilot : createBot(kind, createRng(seed * 31 + t.id));
    });
    view.reset(s);
    hud.update(s);
  }

  function demo() {
    seed = newSeed();
    load(() => 'rule');
    setMode('demo');
  }

  function begin(sameMap: boolean) {
    if (!sameMap) seed = (mode === 'demo' && fixed) || newSeed();
    kills = baseHits = 0;
    const pick = (name: string) => (root.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value ?? 'rule') as BotKind;
    load((t) => (t.id === MY_TANK ? 'me' : pick(t.team ? 'foe' : 'mate')));
    wait = 1.6 * TICKS;
    pilot.clear();
    setMode('ready');
    say('你是發亮的那一台', 1600);
    loop.start();
    // 手機橫拿時場地佔滿整個畫面，把網站的細條捲上去
    root.scrollIntoView({ block: 'nearest' });
    // 焦點留在按鈕上的話，按鈕一藏起來就會跳到頁首
    (document.activeElement as HTMLElement | null)?.blur();
  }

  function react(events: BattleEvent[], s: BattleState) {
    for (const e of events) {
      if (e.type === 'kill') {
        if (e.by.includes(MY_TANK)) kills++;
        if (e.tank === MY_TANK && !s.over) {
          setMode('watch');
          say(e.by.length ? '你被擊毀了，剩下的交給隊友' : '你被炸到了，剩下的交給隊友', 2600);
        }
      } else if (e.type === 'base') {
        if (e.by.includes(MY_TANK)) baseHits++;
        if (e.team === 0 && e.hp > 0) say('主堡被打了！', 1100);
      } else if (e.type === 'phase') {
        say(e.phase === 'fast' ? '裝填加快，火力全開' : '轟炸開始，看到紅圈就跑', 2600);
      } else if (e.type === 'end') finish(s);
    }
  }

  function finish(s: BattleState) {
    setMode('over');
    $('toast').textContent = '';
    const won = s.winner === 0;
    $('title').textContent = s.winner === null ? '平手' : won ? '贏了' : '輸了';
    $('why').textContent = why(s);
    $('stats').textContent = `你打掉 ${kills} 台，打中主堡 ${baseHits} 發。這場打了 ${clock(s.tick)}。`;
    $('go').textContent = '換張地圖再打';
    if (s.winner === null) sound.chord(['C4', 'F4', 'G4'], { gain: 0.12 });
    else sound.chord(won ? ['C4', 'E4', 'G4', 'C5'] : ['A3', 'C4', 'E4'], { strum: 0.08, gain: 0.14 });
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

  $('go').addEventListener('click', () => begin(false));
  $('again').addEventListener('click', () => begin(true));
  $('fast').addEventListener('click', () => setFast(loop.timeScale === 1));
  $('quit').addEventListener('click', () => begin(false));
  mountMuteButton($<HTMLButtonElement>('mute'));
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
  debug({ loop, view, get core() { return core; }, get mode() { return mode; }, begin });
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
        hp.style.setProperty('--left', String(t.hp / RULES.baseHp));
        hp.setAttribute('aria-label', `主堡剩 ${t.hp}／${RULES.baseHp}`);
        cards[i].querySelectorAll('[data-tank]').forEach((dot, k) => dot.toggleAttribute('data-dead', k >= alive[i]));
        cards[i].toggleAttribute('data-out', t.out);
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
function play(events: BattleEvent[], s: BattleState, me: number) {
  const pan = (x: number) => (x / (N - 1) - 0.5) * 1.2;
  for (const e of events) {
    if (e.type === 'fire') {
      const mine = e.tank === me;
      sound.tone({ freq: mine ? 260 : 200, to: 70, type: 'square', release: 0.1, gain: mine ? 0.13 : 0.035, pan: pan(e.x), id: mine ? 'mine' : 'fire' });
    } else if (e.type === 'hit') {
      if (e.what === 'brick') sound.noise({ release: 0.09, gain: 0.1, filter: { freq: 1400, to: 500 }, pan: pan(e.x), id: 'brick' });
      else if (e.what === 'steel') sound.tone({ freq: 1500, to: 1100, type: 'triangle', release: 0.08, gain: 0.05, pan: pan(e.x), id: 'steel' });
      else if (e.what === 'shell') sound.tone({ freq: 900, to: 1800, type: 'triangle', release: 0.12, gain: 0.1, pan: pan(e.x), id: 'clash' });
    } else if (e.type === 'kill') {
      sound.noise({ release: 0.45, gain: 0.26, filter: { freq: 1800, to: 120 }, pan: pan(e.x), id: 'kill' });
      if (s.tanks[e.tank].team === 0) sound.tone({ freq: 220, to: 90, type: 'sawtooth', release: 0.4, gain: 0.08 });
    } else if (e.type === 'base') {
      sound.thud({ freq: 80 });
      if (e.team === 0) sound.tone({ freq: 660, to: 440, type: 'square', release: 0.18, gain: 0.07, id: 'alarm', gap: 300 });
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
