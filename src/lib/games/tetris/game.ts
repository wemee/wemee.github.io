/**
 * 導演：把規則、海報、聲音、手指接在一起。
 *
 *   demo    沒人玩，自己演。長條懸在溝上面等人來放
 *   versus  你對機器
 *   solo    空盤單人
 *   falling 分出勝負，輸的那邊垮下來
 *   proof   同一個盤面印兩次，看你和它在哪裡走岔
 */
import { createKeys, createLoop, createParticles, createShake, createSpring, damp, debug, fitCanvas, reducedMotion, shareCanvas, sound } from '@/lib/kit';
import { measure, towards, toBits } from '@/lib/ai/agents/TetrisAgent';
import { HIDDEN, TetrisCore, TICKS, type TetrisAction } from '../TetrisCore';
import { createBand, hit } from './band';
import { Handling, Thumb } from './handling';
import { forgetSprites, INK, layer } from './ink';
import { DIFFICULTY, Pilot, TetrisMatch, type Difficulty, type MatchEvent, type Side, type Skill } from './match';
import { boardFx, drawPoster, layoutFor, type BoardFx, type Flight, type Headline, type Layout, type Scene } from './poster';
import { drawKeepsake, drawProof, proofLayoutFor, type ProofLayout } from './proof';
import { records, soloBest, type Saved } from './records';
import { check, summarize, THINK, type Review, type Verdict } from './review';
import { createRng } from '@/lib/kit/rng';

export type Mode = 'demo' | 'versus' | 'solo' | 'falling' | 'proof';
export const NAMES: Record<Difficulty, string> = { rusty: '生鏽', oiled: '上油', full: '全速' };
export type Trick = 'move' | 'turn' | 'soft' | 'drop' | 'hold';

export interface Outcome {
  won: boolean;
  solo: boolean;
  /** 整局都是機器代打 */
  auto: boolean;
  /** 前面一段是機器打的，後來才換人 */
  helped: boolean;
  difficulty: Difficulty;
  seconds: number;
  sent: number;
  score: number;
  newBest: boolean;
  review: Review;
}

export interface GameHooks {
  mode(mode: Mode, layout: Layout | ProofLayout): void;
  /** 長條正懸在溝上面，等人按 */
  hover(on: boolean, layout: Layout): void;
  trick(trick: Trick): void;
  /** left：不是他按的，是人離開了（捲走、去打字、切視窗），不要把焦點搶回來 */
  paused(on: boolean, left: boolean): void;
  outcome(outcome: Outcome): void;
  focus(index: number): void;
  /** 給看不到畫面的人 */
  say(text: string): void;
}

/** 示範用的手：慢、穩、會留溝 */
const DEMO: Skill = { pace: 66, slip: 0, stall: 0, think: { depth: 3 }, hold: false };
const HOVER_SECONDS = 7;
const FALL_SECONDS = 1.7;

/** 找一局：不久之後長條會來、溝還開著。回傳快轉到長條來之前一點點的樣子 */
function openingDemo(): TetrisMatch {
  for (let i = 0; i < 40; i++) {
    const seed = Math.floor(Math.random() * 1e9);
    const trial = new TetrisMatch({ seed, difficulty: 'rusty', demo: DEMO });
    while (!trial.winner && trial.seconds < 14 && trial.you.current?.type !== 'I') trial.step();
    const seen = wellOf(trial.you);
    if (trial.winner || !seen.open || trial.you.current?.type !== 'I') continue;
    const match = new TetrisMatch({ seed, difficulty: 'rusty', demo: DEMO });
    while (match.ticks < trial.ticks - 80) match.step();
    match.drain();
    return match;
  }
  return new TetrisMatch({ seed: 11, difficulty: 'rusty', demo: DEMO });
}

/** 溝留得怎樣了 */
export function wellOf(core: TetrisCore) {
  const f = measure(toBits(core.board), core.cols);
  return { x: f.well, rows: f.ready, top: core.height - f.floor - f.ready, open: f.ready >= 4, highest: f.highest, holes: f.holes };
}

/** 長條還要等幾塊：0 就是手上這塊，-1 是紙帶上還看不到 */
function longIn(core: TetrisCore): number {
  if (core.current?.type === 'I') return 0;
  const at = core.queue.slice(0, 6).indexOf('I');
  return at < 0 ? -1 : at + 1;
}

export function createGame(stage: HTMLElement, paper: HTMLElement, hooks: GameHooks) {
  const view = fitCanvas(paper, { onResize: () => (relayout(), loop.step(0)) });
  const band = createBand();
  let saved: Saved = records.load();

  let mode: Mode = 'demo';
  let match: TetrisMatch | null = null;
  let you: TetrisCore;
  let auto: Pilot | null = null;
  /** 分數算數嗎：機器代打過就不算 */
  let assisted = false;
  let best = 0;
  let paused = false;
  let layout: Layout;
  let proofLayout: ProofLayout;

  let hover: { left: number; ready: boolean } | null = null;
  let fallTime = 0;
  let loser: Side = 'you';
  /** 使用者從第幾塊開始打的 */
  let since = 0;
  let checked: Verdict[] = [];
  let outcome: Outcome | null = null;
  let proof = { focus: 0, arrive: 0, idle: 0, touched: false };

  const still = reducedMotion();
  const fx: { you: BoardFx; machine: BoardFx } = { you: boardFx(), machine: boardFx() };
  const tilt = createSpring({ hz: 1.15, damping: 0.3 });
  const wedge = createSpring({ hz: 1.6, damping: 0.35 });
  const shake = createShake({ max: 13, seconds: 0.45 });
  const chips = createParticles(160);
  let flights: Flight[] = [];
  let four: Scene['four'] = null;
  let tape = { drawn: 0, slide: 0 };
  let headline: Headline = { text: '', tone: 'black', age: 0 };
  /** 蓋過平常標題的一句話，還剩幾秒 */
  let shout: { text: string; left: number; tone: Headline['tone'] } | null = null;
  let machineNote = { text: '', left: 0 };
  let wasOpen = false;
  let lastCount = 99;
  let time = 0;

  const core = (side: Side) => (side === 'you' ? you : match!.machine);
  const act = (action: TetrisAction) => {
    if (match) match.act('you', action);
    else {
      you.act(action);
      collect();
    }
  };
  const pump: MatchEvent[] = [];
  /** 單人：把盤面吐出來的事件收走。下一次 act 會清掉，所以每動一次就要收一次 */
  const collect = () => {
    pump.push(...you.events.map((event) => ({ side: 'you' as const, event })));
    you.events = [];
  };
  const handling = new Handling(() => you, act);

  // ── 版面 ──

  function relayout() {
    forgetSprites();
    layout = layoutFor(view.width, view.height, { cols: you?.cols, rows: you?.rows, solo: !match });
    proofLayout = proofLayoutFor(view.width, view.height, you?.cols, you?.rows);
    hooks.mode(mode, mode === 'proof' ? proofLayout : layout);
    hooks.hover(hover?.ready ?? false, layout);
  }

  function enter(next: Mode) {
    mode = next;
    relayout();
  }

  // ── 開局 ──

  function clean() {
    Object.assign(fx, { you: boardFx(), machine: boardFx() });
    flights = [];
    four = null;
    shout = null;
    machineNote = { text: '', left: 0 };
    hover = null;
    outcome = null;
    checked = [];
    pump.length = 0;
    handling.release();
    chips.clear();
    tape = { drawn: you.drawn, slide: 0 };
    wasOpen = false;
    lastCount = 99;
    wedge.target = 0;
    paused = false;
  }

  function startDemo() {
    match = openingDemo();
    you = match.you;
    auto = null;
    clean();
    enter('demo');
  }

  function startMatch(difficulty: Difficulty = saved.difficulty, seed = Math.floor(Math.random() * 1e9)) {
    saved = { ...saved, difficulty };
    records.save(saved);
    match = new TetrisMatch({ seed, difficulty });
    you = match.you;
    auto = null;
    assisted = false;
    since = 0;
    clean();
    enter('versus');
    music();
    hooks.say(`開始。對手：${NAMES[difficulty]}的機器`);
  }

  function startSolo(options: Saved['solo'] = saved.solo, machine = false) {
    saved = { ...saved, solo: options };
    records.save(saved);
    match = null;
    you = new TetrisCore({ cols: options.cols, rows: options.rows, startLevel: options.level, seed: Math.floor(Math.random() * 1e9) });
    you.reset();
    auto = machine ? new Pilot(you, { pace: 30, slip: 0, stall: 0, think: THINK, hold: true }, createRng()) : null;
    assisted = machine;
    best = soloBest().value ?? 0;
    since = 0;
    clean();
    enter('solo');
    music();
    hooks.say(machine ? '單人模式，機器代打' : '單人模式，開始');
  }

  function music() {
    band.mood('plain');
    band.start();
  }

  /** 示範演到一半，使用者伸手了 */
  function takeOver() {
    if (!match || mode !== 'demo') return;
    match.demo = null;
    match.frozen = null;
    match.pilot.skill = DIFFICULTY[saved.difficulty];
    since = you.history.length;
    assisted = false;
    hover = null;
    enter('versus');
    music();
    hooks.say('換你了');
  }

  // ── 使用者按了什麼 ──

  type Press = 'left' | 'right' | 'soft' | 'drop' | 'cw' | 'ccw' | 'hold';
  const TRICK: Record<Press, Trick> = { left: 'move', right: 'move', soft: 'soft', drop: 'drop', cw: 'turn', ccw: 'turn', hold: 'hold' };

  function press(what: Press) {
    if (paused) return;
    if (mode === 'demo') {
      const hanging = hover?.ready;
      takeOver();
      // 長條已經對準了，按下或空白都是「放」
      if (hanging && (what === 'soft' || what === 'drop')) what = 'drop';
      else if (what === 'drop') return;
    }
    if (mode === 'solo' && auto) {
      auto = null;
      // 只跟機器對人自己放的那幾塊
      since = you.history.length;
      checked = [];
      say('換你');
    }
    if (mode !== 'versus' && mode !== 'solo') return;
    hooks.trick(TRICK[what]);
    if (what === 'left' || what === 'right') handling.hold(what === 'left' ? -1 : 1);
    else if (what === 'soft') handling.soft(true);
    else handling.tap(what === 'drop' ? 'hardDrop' : what === 'hold' ? 'hold' : what === 'cw' ? 'rotateCW' : 'rotateCCW');
  }

  const keys = createKeys(
    {
      left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], soft: ['ArrowDown', 'KeyS'], drop: ['Space'],
      cw: ['ArrowUp', 'KeyX', 'KeyW'], ccw: ['KeyZ'], hold: ['KeyC', 'ShiftLeft', 'ShiftRight'],
      pause: ['KeyP', 'Escape'], again: ['Enter'], restart: ['KeyR'],
    },
    {
      press(action) {
        if (paused && (action === 'drop' || action === 'again')) {
          // 選單開著：空白鍵與 Enter 按的是選單裡的按鈕；人剛回來、焦點不在選單上，就是要繼續
          const at = document.activeElement;
          if (at instanceof HTMLButtonElement && stage.contains(at)) at.click();
          else if (mode === 'versus' || mode === 'solo') pause(false);
          return;
        }
        if (action === 'pause') return void (mode === 'versus' || mode === 'solo' ? pause(!paused) : paused && pause(false));
        if (action === 'restart') {
          if (mode === 'falling' || mode === 'demo') return;
          pause(false);
          return again();
        }
        if (mode === 'proof') {
          if (action === 'left' || action === 'right') focus(proof.focus + (action === 'left' ? -1 : 1));
          // 剛輸的時候手還在按，晚一點再收
          else if (action === 'again' && proof.arrive >= 1) again();
          return;
        }
        if (action === 'again') {
          if (mode === 'demo') press('drop');
          return;
        }
        press(action);
      },
      release(action) {
        if (action === 'left' || action === 'right') handling.hold(keys.held('left') ? -1 : keys.held('right') ? 1 : 0);
        if (action === 'soft') handling.soft(false);
      },
    },
  );

  const thumb = new Thumb({
    cell: () => layout.you.cell,
    move(dir) {
      hooks.trick('move');
      act(dir < 0 ? 'left' : 'right');
    },
    drop: () => press('drop'),
    soft(on) {
      if (on) press('soft');
      else handling.soft(false);
    },
    rotate: (turn) => press(turn === 'rotateCW' ? 'cw' : 'ccw'),
    hold: () => press('hold'),
  });
  let finger = -1;
  let touched = { x: 0, y: 0, scroll: 0 };
  const playing = () => !paused && (mode === 'versus' || mode === 'solo');
  view.canvas.addEventListener('pointerdown', (e) => {
    if (finger >= 0 || e.button !== 0) return;
    if (playing() && e.pointerType === 'mouse') return;
    finger = e.pointerId;
    touched = { x: e.clientX, y: e.clientY, scroll: window.scrollY };
    try {
      view.canvas.setPointerCapture(finger);
    } catch {
      // 手指在這之間已經離開了：沒抓住也只是滑出畫面會斷
    }
    thumb.down(e.clientX, e.clientY, e.timeStamp);
  });
  view.canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger || !playing()) return;
    for (const p of e.getCoalescedEvents?.() ?? [e]) thumb.move(p.clientX, p.clientY, p.timeStamp);
  });
  const lift = (e: PointerEvent, cancelled: boolean) => {
    if (e.pointerId !== finger) return;
    finger = -1;
    if (cancelled) return thumb.cancel();
    if (mode === 'demo') {
      // 往上滑是想看下面。瀏覽器接手捲動時照理會送 pointercancel，忙的時候會漏掉，所以自己再看一次位移
      if (Math.abs(e.clientY - touched.y) > 10 || Math.abs(window.scrollY - touched.scroll) > 2) return;
      if (Math.abs(e.clientX - touched.x) > 10) takeOver();
      else press(hover?.ready ? 'drop' : 'cw');
    } else if (playing()) thumb.up(e.clientX, e.clientY, e.timeStamp, view.width);
  };
  view.canvas.addEventListener('pointerup', (e) => lift(e, false));
  view.canvas.addEventListener('pointercancel', (e) => lift(e, true));

  // ── 發生了什麼 → 畫面與聲音 ──

  const say = (text: string, seconds = 1.5, tone: Headline['tone'] = 'black') => (shout = { text, left: seconds, tone });
  const note = (text: string, seconds = 2) => (machineNote = { text, left: seconds });

  function consume({ side, event }: MatchEvent) {
    // 代打的盤面在你這邊，但不是你打的：聲音小一點，也不要每一塊都震
    const mine = side === 'you' && !auto;
    const by = mine ? 'you' : 'machine';
    const board = side === 'you' ? layout.you : layout.machine;
    const human = mine && mode !== 'demo';
    switch (event.kind) {
      case 'move': if (human) hit.move(); break;
      case 'rotate': if (human) hit.rotate(); break;
      case 'hold': if (human) hit.hold(); break;
      case 'land': if (human) hit.land(); break;
      case 'lock': {
        const f = fx[side];
        if (event.hard) {
          const top = Math.min(...event.cells.map(([, y]) => y));
          f.smears.push({ type: event.type, cells: event.cells, from: Math.max(0, top - event.from), age: 0 });
          f.thump = 1;
          hit.drop(by);
          if (mine && !still) {
            shake.hit(0.2);
            for (const [x, y] of event.cells) {
              if (event.cells.some(([a, b]) => a === x && b === y + 1)) continue;
              chips.burst({
                x: board.x + (x + 0.5) * board.cell, y: board.y + (y - HIDDEN + 1) * board.cell, count: 2, angle: -Math.PI / 2, spread: 2.6,
                speed: [60, 200], life: [0.18, 0.4], size: [2, 5], gravity: 900, spin: [-9, 9], color: event.type === 'I' ? INK.red : INK.black,
              });
            }
          }
        } else {
          f.thump = 0.4;
          if (mine) hit.land();
        }
        if (!mine && match?.pilot.slipped) {
          note('手滑了');
          hit.creak();
        }
        break;
      }
      case 'clear':
        if (event.count === 4) landFour(side);
        else {
          hit.clear(event.count, by);
          if (mine && !still) shake.hit(0.16 * event.count);
          if (event.spin && mine) say('轉進去了', 1.4);
        }
        if (event.perfect && mine) say('清空了', 2, 'red');
        break;
      case 'send':
        if (event.rows > 0) {
          flights.push({ from: side, rows: event.rows, t: 0 });
          hit.send();
          wedge.kick((mine ? 1 : -1) * (4 + event.rows * 3));
        } else if (mine) say('接住了', 1.2);
        break;
      case 'garbage':
        fx[side].rise = event.rows;
        hit.garbage(event.rows, side);
        if (mine) {
          shake.hit(0.18 * event.rows);
          if (event.rows >= 3) say('底下長高了', 1.3);
        }
        break;
      case 'over':
        fall(side);
        break;
    }
  }

  /** 那一刻 */
  function landFour(side: Side) {
    // 代打幾秒就消一次四行，每次都蓋上大字會看不到盤面
    if (!auto) four = { side, age: 0 };
    const mine = side === 'you' && !auto;
    hit.four(mine ? 'you' : 'machine');
    if (mine) {
      loop.freeze(still ? 0 : 110);
      shake.hit(1);
      if (!still) {
        tilt.value = -0.085;
        tilt.velocity = 0;
      }
      band.mood('full');
      fullFor = 12;
      say('送過去了', 2.2);
      hooks.say('消四行');
    } else {
      if (!still) tilt.value = 0.03;
      shake.hit(0.4);
      note('它先消了', 2.4);
      if (!wasOpen) say('它消四行', 1.6);
    }
  }
  let fullFor = 0;

  function fall(side: Side) {
    if (mode === 'demo') {
      startDemo();
      return;
    }
    loser = side;
    fallTime = 0;
    handling.release();
    band.stop();
    const won = side !== 'you';
    const solo = !match;
    if (won) hit.win();
    else hit.lose();
    shake.hit(0.9);
    if (!still) tilt.value = won ? -0.05 : 0.05;

    let newBest = false;
    if (match) {
      const key = won ? 'wins' : 'losses';
      const d = saved.difficulty;
      saved = { ...saved, [key]: { ...saved[key], [d]: saved[key][d] + 1 } };
      records.save(saved);
    } else if (!assisted) newBest = soloBest(you.score).isNew;
    outcome = {
      won, solo, auto: !!auto, helped: assisted && !auto, difficulty: saved.difficulty, seconds: match ? match.seconds : you.getCurrentStep() / TICKS,
      sent: match?.sent.you ?? 0, score: you.score, newBest, review: summarize(checked),
    };
    enter('falling');
    hooks.say(solo ? `疊到頂了，${you.score} 分` : won ? '機器倒了，你贏了' : '你倒了');
  }

  /** 對帳：一格最多算一塊，盤面有動靜的那幾格不算 */
  const checkOne = () => {
    const d = you.history[since + checked.length];
    if (d) checked.push(check(d, !!auto));
    return !!d;
  };

  function showProof() {
    while (checkOne());
    const r = (outcome!.review = summarize(checked));
    proof = { focus: Math.max(0, r.first), arrive: 0, idle: 0, touched: false };
    enter('proof');
    hooks.outcome(outcome!);
    hooks.focus(proof.focus);
  }

  function focus(index: number, touched = true) {
    const last = outcome!.review.verdicts.length - 1;
    const next = Math.max(0, Math.min(last, index));
    if (touched) proof.touched = true;
    if (next === proof.focus) return;
    proof.focus = next;
    hit.move();
    hooks.focus(next);
  }

  function again() {
    if (match) startMatch();
    else startSolo(saved.solo, outcome ? outcome.auto : !!auto);
  }

  function pause(on: boolean, left = false) {
    if (on === paused) return;
    paused = on;
    handling.release();
    if (on) band.stop();
    else if (mode === 'versus' || mode === 'solo') music();
    hooks.paused(on, left);
  }

  // ── 標題：海報的大字就是現在該注意的事 ──

  function decideHeadline() {
    let next: Pick<Headline, 'text' | 'count' | 'tone'>;
    const well = wellOf(you);
    const wait = longIn(you);
    if (mode === 'falling' || mode === 'proof') {
      next = { text: !match ? '疊到頂了' : loser === 'machine' ? '機器倒了' : '你倒了', tone: 'black' };
    } else if (hover?.ready) next = { text: '長條來了', tone: 'black' };
    else if (shout) next = { text: shout.text, tone: shout.tone };
    else if (well.open && you.current) {
      if (wait === 0) next = { text: '長條來了', tone: 'black' };
      else if (you.hold === 'I') next = { text: '長條在手', tone: 'black' };
      else if (wait > 0) next = { text: '', count: wait, tone: 'black' };
      else next = { text: '忍住', tone: 'black' };
    } else if (you.pending >= 3) next = { text: '小心底下', tone: 'black' };
    else if (well.highest > you.rows * 0.75) next = { text: '快滿了', tone: 'black' };
    else if (well.rows >= 2 && well.rows < 4) next = { text: well.rows === 3 ? '還差一行' : '還差兩行', tone: 'black' };
    else next = you.current ? { text: '留一條溝', tone: 'black' } : headline;
    if (next.text !== headline.text || next.count !== headline.count) headline = { ...next, age: 0 };
  }

  /** 每一塊鎖定之後看一次：溝還在不在、該敲倒數了沒 */
  function watchWell() {
    if (!you.current || you.clearing) return;
    const { open } = wellOf(you);
    const wait = you.hold === 'I' && open ? 0 : longIn(you);
    if (mode !== 'demo' && !auto) {
      if (wasOpen && !open && !four && !shout) {
        say('蓋住了', 1.6);
        hit.buried();
      }
      if (open && wait >= 0 && wait !== lastCount) {
        if (wait === 0) hit.arrive();
        else hit.count(wait);
      }
    }
    lastCount = open ? wait : 99;
    wasOpen = open;
    // 等長條的緊張是給人的。機器五秒就消一次，跟著它停停走走，曲子永遠聽不到後面
    if (fullFor <= 0) band.mood(open && !auto ? 'hush' : 'plain', wait < 0 ? 0 : 1 - wait / 6);
  }

  function updateNote(dt: number) {
    if (!match) return;
    machineNote.left -= dt;
    if (machineNote.left > 0) return;
    const m = match.machine;
    const well = wellOf(m);
    const { pilot } = match;
    if (pilot.stalled && m.current) {
      if (machineNote.text !== '卡住了') hit.creak();
      machineNote = { text: '卡住了', left: 0.6 };
    } else if (well.highest > m.rows * 0.75) machineNote = { text: '它快倒了', left: 0.4 };
    else if (well.open && longIn(m) > 0) machineNote = { text: '它也在等', left: 0.4 };
    else machineNote = { text: '', left: 0.2 };
  }

  // ── 示範：把長條轉直、移到溝上面，然後等 ──

  let nudge = 0;
  function updateDemo(dt: number) {
    if (!match) return;
    const { demo } = match;
    if (!hover) {
      if (you.current?.type === 'I' && wellOf(you).open && !match.frozen) {
        match.frozen = 'you';
        hover = { left: HOVER_SECONDS, ready: false };
        nudge = 0;
      }
      return;
    }
    if (!hover.ready) {
      if (++nudge % 5) return;
      const well = wellOf(you);
      const spot = demo && you.current ? { type: 'I' as const, rotation: 1, x: well.x - 2, cells: [], useHold: false, value: 0 } : null;
      const next = spot ? towards(you.current!, spot) : 'hardDrop';
      if (next !== 'hardDrop') {
        const before = you.current!.x * 10 + you.current!.rotation;
        act(next);
        if (you.current && before !== you.current.x * 10 + you.current.rotation) return;
      }
      hover.ready = true;
      hooks.hover(true, layout);
      return;
    }
    hover.left -= dt;
    if (hover.left > 0) return;
    hover = null;
    hooks.hover(false, layout);
    act('hardDrop');
    match.frozen = null;
  }

  // ── 迴圈 ──

  function update(dt: number) {
    if (paused) return;
    if (mode === 'falling') {
      fallTime += dt;
      fx[loser].fallen = Math.min(1, fallTime / (FALL_SECONDS * 0.85));
      if (fallTime >= FALL_SECONDS) showProof();
    } else if (mode === 'proof') {
      proof.arrive = Math.min(1, proof.arrive + dt / (still ? 0.01 : 0.55));
      const r = outcome!.review;
      // 沒人動就自己翻到差最多的那一塊，只翻一次
      if (!proof.touched && proof.arrive >= 1 && r.worst > proof.focus) {
        proof.idle += dt;
        const left = r.worst - proof.focus;
        if (proof.idle > 4.2 && proof.idle % 0.06 < dt) focus(proof.focus + Math.max(1, Math.round(left / 6)), false);
      }
    } else {
      if (mode === 'demo') updateDemo(dt);
      else handling.update();
      if (match) {
        match.step();
        band.tempo(match.level);
      } else {
        if (auto) {
          auto.update();
          collect();
        }
        act('tick');
        band.tempo(you.level);
      }
      watchWell();
      updateNote(dt);
    }
    const events = match ? match.drain() : pump.splice(0);
    for (const event of events) consume(event);
    if (!events.length && (mode === 'versus' || mode === 'solo' || mode === 'falling')) checkOne();
    fullFor -= dt;
    if (shout && (shout.left -= dt) <= 0) shout = null;
    decideHeadline();
    animate(dt);
  }

  function animate(dt: number) {
    time += dt;
    headline.age += dt;
    tilt.update(dt);
    chips.update(dt);
    if (tape.drawn !== you.drawn) {
      tape.slide = Math.min(2, tape.slide + you.drawn - tape.drawn);
      tape.drawn = you.drawn;
    }
    tape.slide = still ? 0 : damp(tape.slide, 0, 18, dt);
    for (const f of [fx.you, fx.machine]) {
      f.rise = Math.abs(f.rise) < 0.01 ? 0 : damp(f.rise, 0, 16, dt);
      f.thump = damp(f.thump, 0, 20, dt);
      for (const s of f.smears) s.age += dt;
      f.smears = f.smears.filter((s) => s.age < 0.22);
    }
    for (const f of flights) f.t += dt / 0.7;
    flights = flights.filter((f) => f.t < 1);
    if (four && (four.age += dt) > 2) four = null;

    if (match) {
      const lead = (wellOf(match.machine).highest + match.machine.pending - wellOf(you).highest - you.pending) / 16;
      wedge.target = mode === 'falling' || mode === 'proof' ? (loser === 'machine' ? 1.3 : -1.6) : Math.max(-1, Math.min(1, lead));
    } else wedge.target = mode === 'solo' ? ((you.lines % 10) / 10) * 1.6 - 0.8 : -1;
    wedge.update(dt);
  }

  /** 對帳時兩個盤面上面的字：代打的局兩邊都是它 */
  const labels = () => (outcome!.auto ? (['它放這裡', '它想放這裡'] as const) : undefined);

  function render(_: number, frame: number) {
    shake.update(frame);
    const g = view.ctx;
    const scale = view.canvas.width / Math.max(1, view.width);
    if (mode === 'proof' && outcome) {
      drawProof(g, proofLayout, {
        review: outcome.review, focus: proof.focus, headline, wedge: wedge.value, arrive: 1 - (1 - proof.arrive) ** 3,
        from: { you: layout.you, machine: layout.machine }, still, scale, labels: labels(),
      });
      return;
    }
    const well = wellOf(you);
    const scene: Scene = {
      time, you, machine: match?.machine ?? null, fx, headline,
      machineName: NAMES[mode === 'demo' ? 'rusty' : saved.difficulty], machineNote: machineNote.text,
      well: well.open && mode !== 'falling' ? well : null,
      sent: match?.sent.you ?? 0, level: match ? match.level : you.level,
      solo: match ? null : { score: you.score, best, fours: you.fours, auto: assisted },
      tapeSlide: tape.slide, wedge: wedge.value, tilt: tilt.value, shake: [shake.x, shake.y], four, flights, chips: [], still, scale,
    };
    chips.each((p) => scene.chips.push(p));
    drawPoster(g, layout, scene);
  }

  const loop = createLoop({
    element: stage,
    update,
    render,
    onVisible(visible) {
      if (!visible) leave();
    },
  });

  // ── 人還在不在 ──
  // 捲下去看留言、打開搜尋、去別的地方打字：方向鍵與空白鍵要還給網頁，而且一還回去就要停，
  // 不然方塊自己往下掉，回來已經輸了。兩件事用同一個判斷，不能各看各的。

  const away = { scrolled: false, typing: false };
  function leave() {
    if (playing()) pause(true, true);
  }
  function attend() {
    keys.enabled = !away.scrolled && !away.typing;
    if (!keys.enabled) leave();
  }
  // 盤面上緣捲掉三成就看不到新的方塊了。頁面不長，大螢幕捲到底也還露出六七成，門檻不能更低
  const IN_VIEW = 0.7;
  new IntersectionObserver(
    (entries) => {
      away.scrolled = entries[entries.length - 1].intersectionRatio < IN_VIEW;
      attend();
    },
    { threshold: [0, IN_VIEW] },
  ).observe(stage);
  const typesIn = (el: EventTarget | null) => el instanceof Element && !stage.contains(el) && !!el.closest('input, textarea, select, dialog, [contenteditable]');
  document.addEventListener('focusin', (e) => {
    away.typing = typesIn(e.target);
    attend();
  });
  document.addEventListener('focusout', (e) => {
    away.typing = typesIn(e.relatedTarget);
    attend();
  });
  // 切到別的視窗，這一頁可能還看得到，但按鍵已經不進來了。機器代打時沒差，讓它繼續演
  window.addEventListener('blur', () => auto || leave());

  async function keepsake() {
    if (!outcome) return 'failed' as const;
    const [canvas, g] = layer(1080, 1350);
    g.scale(2, 2);
    const o = outcome;
    const line = o.solo ? `${o.auto ? '機器代打' : '單人'} ${o.score.toLocaleString('zh-TW')} 分` : `對手 ${NAMES[o.difficulty]}・${Math.round(o.seconds)} 秒`;
    drawKeepsake(g, { review: o.review, focus: proof.focus, headline: { ...headline, age: 9 }, wedge: 1, arrive: 1, from: { you: layout.you, machine: layout.machine }, still: true, scale: 2, labels: labels() }, line);
    // 手帕大小的圓形網點是照版面算的，畫完要讓主畫面重算
    forgetSprites();
    const v = o.review.verdicts[proof.focus];
    const words = !v || v.same || o.auto ? '我和機器拿到一模一樣的方塊。' : `第 ${proof.focus + 1} 塊，我和機器走了不同的路。`;
    return shareCanvas(canvas, { name: 'tetris-poster.png', text: `${words}\nhttps://wemee.github.io/game/tetris/` });
  }

  startDemo();
  loop.start();

  const api = {
    startMatch, startSolo, startDemo, pause, focus, again, press, keepsake,
    get saved() {
      return saved;
    },
    get mode() {
      return mode;
    },
    get paused() {
      return paused;
    },
    get outcome() {
      return outcome;
    },
    /** 驗收用：直接打完 */
    finish(won: boolean) {
      const side = won ? 'machine' : 'you';
      if (match) match.winner = won ? 'you' : 'machine';
      fall(side);
    },
  };
  // 不能用 ...api：展開會把 getter 變成當下的值
  debug(Object.defineProperties({ loop, sound, state: () => ({ mode, paused, match, you, hover, headline, outcome, layout, proof }) }, Object.getOwnPropertyDescriptors(api)));
  return api;
}
export type Game = ReturnType<typeof createGame>;
