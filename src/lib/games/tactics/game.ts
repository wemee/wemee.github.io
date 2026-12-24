/**
 * 一台戲的總管：接手指與鍵盤、叫規則算結果、叫導演演出來、記悔棋與 NG。
 * 看得到的字、按鈕、劇本卷軸都在頁面上，這裡每次有變化就給它一份 View。
 */
import { createLoop, createKeys, createShake, fitCanvas, onDrag, reducedMotion, debug, type Point } from '@/lib/kit';
import { HERO, actorAt, count, inDanger, onStage, open, pathTo, perform, same, step, tryMove, walk, type Card, type Dir, type Move, type Pos, type Result, type State } from './core';
import { arrowSpot, bodiesOf, draw, paintBacking, settle, type Backing, type World } from './art/scene';
import { foot, layout, project, unproject } from './art/layout';
import * as snd from './audio';
import { createDirector } from './director';
import type { Episode } from './program';
import { createShow, tween, wait, type Act } from './show';
import { hint as ask, solve } from './solver';
import { CAST, MOVES, REFUSE, numeral, remark } from './words';

export type Phase = 'show' | 'plan' | 'perform' | 'won' | 'over';

export interface View {
  episode: Episode;
  state: State;
  phase: Phase;
  move: Move;
  /** 這次開演的評語，依 actors 的編號 */
  remarks: (string | null)[];
  /** 演完還站著的人，NG 都是他們害的 */
  culprits: number[];
  canUndo: boolean;
  /** 已經走進死路（只有暖場會講） */
  dead: boolean;
  /** 招都用完了，可以敲鑼 */
  ready: boolean;
  /** 現在演到誰 */
  cue: number | null;
  focus: number | null;
}

export interface Hooks {
  view(v: View): void;
  caption(text: string, who: string | null): void;
  /** 謝幕演完 */
  won(state: State): void;
  /** NG。回傳 false 表示燈籠熄光，不倒帶了 */
  ng(): boolean;
  /** 能不能看提詞；要扣東西由它扣。回傳不行的理由 */
  prompt(): string | null;
  layout(l: World['layout']): void;
  /** 鑼被敲了一下（按按鈕、按鍵盤、示範都算） */
  strike(): void;
}

const SWIPE = 20;

export function createGame(box: HTMLElement, hooks: Hooks, fonts: World['fonts']) {
  const calm = reducedMotion();
  const shake = createShake();
  const show = createShow();
  let episode!: Episode;
  let state!: State;
  let past: State[] = [];
  let phase: Phase = 'show';
  let move: Move = 'push';
  let remarks: (string | null)[] = [];
  let culprits: number[] = [];
  let cue: number | null = null;
  let dead = false;
  /** 看過提詞的局面，再問一次不用錢 */
  let prompted: State | null = null;
  /** 提詞說該站哪 */
  let advised: Pos | null = null;
  let idle = 0;
  let chatter = 0;
  let demo = false;
  let touched = false;
  let backing: Backing | null = null;

  const view = fitCanvas(box, { onResize: () => resize() });
  const world: World = {
    layout: layout(view.width, view.height),
    state: null!, bodies: [], time: 0, marks: 0, focus: null, acting: null, guide: null, hover: null, effects: [], cheer: 0,
    camera: { x: 0, y: 0, zoom: 1 }, shake, fonts, hand: null, bubble: null,
  };
  const director = createDirector({
    world, show, calm,
    freeze: (ms) => loop.freeze(ms),
    shake: (power) => shake.hit(power),
    caption: (text, who) => hooks.caption(text, who === undefined ? null : CAST[state.actors[who].kind].name),
    cue: (id) => {
      cue = id;
      sync();
    },
    done: (id) => {
      remarks[id] = remark(id, episode.scene, result!.events, result!);
      sync();
    },
  });
  let result: Result | null = null;

  const loop = createLoop({
    element: view.canvas,
    update(dt) {
      world.time += dt;
      show.update(dt);
      for (const b of world.bodies) settle(b, dt);
      for (const e of world.effects) e.age += dt;
      world.effects = world.effects.filter((e) => e.age < e.life);
      world.cheer *= phase === 'won' ? 0.996 : 0.975;
      if (phase === 'plan' && !show.busy) resting(dt);
    },
    render(_, frame) {
      shake.update(frame);
      paint();
    },
    onVisible: (visible) => visible || director.band.quiet(),
  });

  const back = (): Backing => (backing ??= paintBacking(world.layout, Math.min(window.devicePixelRatio || 1, 2), episode.scene.holes, fonts.hand));
  function paint(): void {
    if (!episode) return;
    view.clear('#150a16');
    draw(view.ctx, world, back());
  }
  function resize(): void {
    world.layout = layout(view.width, view.height);
    backing = null;
    hooks.layout(world.layout);
    paint();
  }

  // ── 給頁面的資料 ──

  const spent = () => state.pushes === 0 && !state.cards.length;
  function sync(): void {
    const h = world.bodies[0];
    if (h && phase === 'plan' && h.visible) h.pose.mood = inDanger(state) ? 'shock' : 'calm';
    hooks.view({ episode, state, phase, move, remarks, culprits, canUndo: phase === 'plan' && past.length > 0, dead, ready: phase === 'plan' && spent(), cue, focus: world.focus });
  }
  /** 沒事的時候字幕寫什麼 */
  function speak(): void {
    if (phase !== 'plan') return;
    if (world.focus !== null) {
      const { kind, mute, encore } = state.actors[world.focus];
      const last = remarks[world.focus];
      const does = mute ? '忘詞了，這場不演。' : `${CAST[kind].does}${encore ? '，連演兩次' : ''}。`;
      hooks.caption(last && !mute ? `剛才${last}。${does}` : does, CAST[kind].name);
      return;
    }
    const moved = past.length > 0;
    let text = '';
    if (dead) text = '這樣清不了場。悔棋不用錢。';
    else if (spent()) text = inDanger(state) ? '你還站在紅的上面。先躲開。' : (episode.ready ?? '推完了，站好就敲鑼。');
    else if (!moved || episode.mode === 'warm') text = episode.coach;
    hooks.caption(text || (state.pushes ? `還能推${state.pushes === 1 ? '一' : state.pushes === 2 ? '兩' : '三'}下。` : '還有招沒用。'), null);
  }

  function setPhase(next: Phase): void {
    phase = next;
    idle = chatter = 0;
    if (next === 'plan') director.band.thinking();
    sync();
    speak();
  }

  // ── 換幕 ──

  function load(next: Episode, { quick = false } = {}): void {
    show.cut();
    demo = false;
    episode = next;
    state = open(next.scene);
    past = [];
    remarks = state.actors.map(() => null);
    culprits = [];
    cue = null;
    dead = false;
    prompted = null;
    result = null;
    backing = null;
    move = state.pushes ? 'push' : (state.cards[0] ?? 'push');
    loop.timeScale = 1;
    Object.assign(world, { state, focus: null, acting: null, guide: null, hover: null, hand: null, bubble: null, camera: { x: 0, y: 0, zoom: 1 }, cheer: 0 });
    if (quick) {
      world.bodies = bodiesOf(state);
      world.effects = [];
      world.marks = 1;
      setPhase('plan');
      return;
    }
    phase = 'show';
    hooks.caption('', null);
    show.play(director.enter(state), () => setPhase('plan'));
    sync();
  }

  /** 換成別的局面（悔棋、重來）：大家滑回去 */
  function restore(to: State): void {
    show.cut();
    const from = world.bodies;
    state = world.state = to;
    world.bodies = bodiesOf(to);
    world.guide = world.hand = world.bubble = null;
    world.marks = 1;
    const start = from.map((b) => ({ ...b.pos, gone: !b.visible }));
    show.also(tween(0.13, (t) => {
      world.bodies.forEach((b, i) => {
        const p = b.id === HERO ? to.hero : to.actors[b.id];
        const f = start[i];
        if (f.gone) b.pose.lift = 160 * (1 - t);
        else b.pos = { x: f.x + (p.x - f.x) * t, y: f.y + (p.y - f.y) * t };
      });
    }));
    after();
  }

  /** 局面變了之後的例行公事 */
  function after(): void {
    world.guide = null;
    world.hover = null;
    remarks = state.actors.map(() => null);
    culprits = [];
    cue = null;
    dead = episode.mode === 'warm' && solve(state).min === Infinity;
    const usable = move === 'push' ? state.pushes > 0 : state.cards.includes(move);
    if (!usable) move = state.pushes ? 'push' : (state.cards[0] ?? 'push');
    idle = 0;
    sync();
    speak();
  }

  // ── 你的操作 ──

  /** 動畫還沒演完就又點了：把它快轉到底，不要讓人等 */
  function settleNow(): void {
    if (!show.busy || (phase !== 'plan' && phase !== 'show')) return;
    for (let i = 0; i < 600 && show.busy; i++) show.update(1 / 30);
  }
  function go(act: Act, next: State): void {
    past.push(state);
    state = next;
    world.marks = 0.25;
    show.play(act, () => {
      world.state = next;
      world.marks = 1;
      const h = world.bodies[0];
      h.pos = { ...next.hero };
      for (const b of world.bodies) if (b.id !== HERO && !next.actors[b.id].out) Object.assign(b, { pos: { x: next.actors[b.id].x, y: next.actors[b.id].y }, dir: next.actors[b.id].dir });
      after();
    });
    world.guide = null;
    sync();
  }

  function walkTo(target: Pos): boolean {
    settleNow();
    if (phase !== 'plan' || same(target, state.hero)) return false;
    const next = walk(state, target);
    const path = pathTo(state, target);
    if (!next || !path) {
      complain('reach', null, null);
      return false;
    }
    go(director.walk(path), next);
    return true;
  }

  function use(id: number, dir: Dir): boolean {
    settleNow();
    if (phase !== 'plan') return false;
    const plan = tryMove(state, move, id, dir);
    if (typeof plan === 'string') {
      complain(plan, id, dir);
      return false;
    }
    const path = pathTo(state, plan.stand) ?? [];
    go(director.act(plan, move, id, dir, path), plan.next);
    return true;
  }
  function complain(why: keyof typeof REFUSE, id: number | null, dir: Dir | null): void {
    world.guide = null;
    show.also(director.nope(id ?? HERO, dir));
    director.say(HERO, REFUSE[why], 1.2);
  }

  function undo(): void {
    if (phase !== 'plan' || !past.length) return;
    settleNow();
    snd.undo();
    restore(past.pop()!);
  }
  function restart(): void {
    if (phase !== 'plan' || !past.length) return;
    snd.undo();
    const first = past[0];
    past = [];
    restore(first);
  }
  function choose(next: Move): void {
    if (phase !== 'plan') return;
    if (next === 'push' ? !state.pushes : !state.cards.includes(next)) return;
    move = next;
    snd.pick();
    world.guide = null;
    sync();
    hooks.caption(`${MOVES[next].does}。`, MOVES[next].name);
  }

  // ── 敲鑼 ──

  function gong(): void {
    settleNow();
    if (phase !== 'plan') return;
    hooks.strike();
    snd.bigGong();
    snd.drum(0.5);
    shake.hit(0.25);
    phase = 'perform';
    world.guide = world.hover = world.bubble = null;
    world.focus = null;
    remarks = state.actors.map(() => null);
    culprits = [];
    result = perform(state);
    sync();
    const r = result;
    show.play(director.perform(state, r), () => finale(r));
  }

  function finale(r: Result): void {
    loop.timeScale = 1;
    if (demo) return;
    // 沒輪到就倒的人也要有評語
    remarks = state.actors.map((a, id) => (a.out ? null : remark(id, episode.scene, r.events, r)));
    if (r.win) {
      phase = 'won';
      sync();
      hooks.caption('', null);
      show.play(director.triumph(episode.mode !== 'warm' || episode.n === 6), () => hooks.won(state));
      return;
    }
    const again = hooks.ng();
    culprits = r.end.actors.flatMap((a, i) => (a.out ? [] : [i]));
    sync();
    const names = culprits.map((i) => CAST[state.actors[i].kind].name);
    const what = r.end.heroOut ? '挨打的又是你。' : names.length > 2 ? `還有${numeral(names.length)}個站著。` : `${names.join('、')}還站著。`;
    hooks.caption(what, null);
    if (!again) {
      show.play(director.flop(r.end.heroOut), () => {
        phase = 'over';
        sync();
      });
      return;
    }
    const verdict = [...remarks];
    show.play((function* () {
      yield* director.flop(r.end.heroOut);
      yield* director.rewind(state);
    })(), () => {
      setPhase('plan');
      // 評語留著，才看得出是哪一段演歪
      remarks = verdict;
      sync();
      hooks.caption(`${what}再來。`, null);
    });
  }

  // ── 提詞 ──

  function prompt(): void {
    settleNow();
    if (phase !== 'plan') return;
    const h = ask(state);
    if (!h) {
      snd.refuse();
      hooks.caption('這樣救不回來了，先悔棋。', '提詞');
      dead = true;
      sync();
      return;
    }
    if (prompted !== state) {
      const no = hooks.prompt();
      if (no) {
        snd.refuse();
        hooks.caption(no, '提詞');
        return;
      }
      prompted = state;
    }
    snd.pick();
    advised = h.step ? null : h.stand;
    if (h.step) {
      const { kind } = state.actors[h.step.id];
      move = h.step.move;
      const where = ['往後台', '往右', '往台前', '往左'][h.step.dir];
      const flat = move === 'mute' || move === 'rush' || move === 'encore';
      world.guide = { id: h.step.id, dir: flat ? null : h.step.dir, ok: true, choices: null };
      world.focus = flat ? h.step.id : null;
      hooks.caption(flat ? `對${CAST[kind].name}用「${MOVES[move].name}」。` : `把${CAST[kind].name}${where}${move === 'push' ? '推' : MOVES[move].name}。`, '提詞');
    } else {
      world.hover = h.stand;
      const here = same(h.stand, state.hero);
      hooks.caption(here ? '站這裡就好，敲鑼。' : '走到黃框，敲鑼。', '提詞');
    }
    sync();
  }

  // ── 手指 ──

  /** 點到誰：前排的先，身體比腳下那一格高 */
  function pick(p: Point): number | null {
    const l = world.layout;
    let best: number | null = null;
    let depth = -1;
    for (const b of world.bodies) {
      if (b.id === HERO || !b.visible || b.fly || b.over) continue;
      const f = foot(l, b.pos);
      const s = l.unit * f.scale;
      // 頭會擋到後面那格，所以頭的範圍收窄，兩邊留給地板
      const half = p.y < f.y - 78 * s ? Math.max(15, 30 * s) : Math.max(24, 44 * s);
      if (Math.abs(p.x - f.x) > half || p.y > f.y + 18 * s || p.y < f.y - 138 * s) continue;
      if (f.y > depth) {
        depth = f.y;
        best = b.id;
      }
    }
    return best;
  }
  const floorAt = (p: Point): Pos | null => {
    const { u, v } = unproject(world.layout, p.x, p.y);
    const c = { x: Math.floor(u), y: Math.floor(v) };
    return onStage(c) ? c : null;
  };
  const swipeDir = (dx: number, dy: number): Dir => (Math.abs(dx) > Math.abs(dy) * 1.1 ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
  /** 這三招對人，不對方向 */
  const flat = () => move === 'mute' || move === 'rush' || move === 'encore';
  const works = (id: number, dir: Dir) => typeof tryMove(state, move, id, dir) !== 'string';

  let grabbed: { id: number | null; dir: Dir | null } | null = null;
  const offDrag = onDrag(view.canvas, {
    point: view.point,
    start(p) {
      wake();
      if (phase === 'perform') {
        loop.timeScale = 2.6;
        return false;
      }
      // 還在進場就動手了：進場快轉完，這一下照算
      if (phase === 'show') settleNow();
      if (phase !== 'plan') return false;
      // 已經攤開四個方向：先看是不是點箭頭
      const open4 = world.guide?.choices ? world.guide : null;
      if (open4) {
        const near = open4.choices!
          .map((c) => ({ ...c, spot: arrowSpot(world.layout, state.actors[open4.id], c.dir) }))
          .map((c) => ({ ...c, far: Math.hypot(c.spot.x - p.x, c.spot.y - p.y) }))
          .sort((a, b) => a.far - b.far)[0];
        if (near.far < Math.max(26, 34 * world.layout.unit)) {
          use(open4.id, near.dir);
          return false;
        }
      }
      const cell = floorAt(p);
      // 提詞叫你去站的那一格，就算被誰的頭擋住也算點到地板
      const id = prompted === state && advised && cell && same(cell, advised) ? null : pick(p);
      grabbed = { id, dir: null };
      if (id === null) return cell !== null || open4 !== null;
      world.focus = id;
      world.bodies.find((b) => b.id === id)!.nodSpeed += 5;
      snd.pick();
      sync();
      speak();
    },
    move(p) {
      if (!grabbed || grabbed.id === null || phase !== 'plan' || flat()) return;
      const [dx, dy] = [p.x - p.startX, p.y - p.startY];
      const { id } = grabbed;
      if (Math.hypot(dx, dy) < SWIPE) {
        grabbed.dir = null;
        world.guide = null;
        return;
      }
      const dir = swipeDir(dx, dy);
      if (dir === grabbed.dir) return;
      grabbed.dir = dir;
      const plan = tryMove(state, move, id, dir);
      world.guide = { id, dir, ok: typeof plan !== 'string', choices: null };
      if (typeof plan === 'string') hooks.caption(REFUSE[plan], null);
      else speak();
    },
    end(p, cancelled) {
      const g = grabbed;
      grabbed = null;
      if (!g || cancelled || phase !== 'plan') {
        world.guide = null;
        return;
      }
      if (g.id !== null && g.dir !== null) {
        const was = world.guide;
        world.focus = null;
        if (!use(g.id, g.dir)) world.guide = was?.choices ? was : null;
        return;
      }
      if (g.id !== null) {
        if (flat()) {
          world.focus = null;
          use(g.id, 0);
          return;
        }
        const same4 = world.guide?.choices && world.guide.id === g.id;
        world.guide = same4 ? null : { id: g.id, dir: null, ok: true, choices: ([0, 1, 2, 3] as Dir[]).map((dir) => ({ dir, ok: works(g.id!, dir) })) };
        if (same4) {
          world.focus = null;
          // 同一點再點一下：要的是被他擋住的那格地板
          const c = floorAt(p);
          if (c && !same(c, state.actors[g.id]) && pathTo(state, c)) walkTo(c);
        }
        sync();
        return;
      }
      const wasOpen = !!world.guide?.choices;
      world.guide = null;
      world.focus = null;
      sync();
      const c = floorAt(p);
      if (c && !wasOpen) walkTo(c);
      else speak();
    },
  });

  // 滑鼠移過去：看誰會打哪
  const hover = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || grabbed || phase !== 'plan' || demo) return;
    const p = view.point(event);
    if (world.guide?.choices) {
      view.canvas.style.cursor = 'pointer';
      return;
    }
    const id = pick(p);
    const c = id === null ? floorAt(p) : null;
    world.hover = c && !same(c, state.hero) && pathTo(state, c) ? c : null;
    view.canvas.style.cursor = id !== null ? 'grab' : world.hover ? 'pointer' : 'default';
    focus(id);
  };
  const leave = () => {
    world.hover = null;
    if (phase === 'plan' && !world.guide) focus(null);
  };
  view.canvas.addEventListener('pointermove', hover);
  view.canvas.addEventListener('pointerleave', leave);

  function focus(id: number | null): void {
    if (world.focus === id || phase !== 'plan') return;
    world.focus = id;
    sync();
    speak();
  }

  // ── 鍵盤 ──

  const keys = createKeys(
    { up: ['ArrowUp', 'KeyW'], right: ['ArrowRight', 'KeyD'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], gong: ['Enter', 'Space'], undo: ['KeyZ', 'Backspace'], restart: ['KeyR'], hint: ['KeyH'], one: ['Digit1'], two: ['Digit2'], three: ['Digit3'], four: ['Digit4'], five: ['Digit5'], six: ['Digit6'], seven: ['Digit7'] },
    {
      press(key) {
        const hands = { up: 0, right: 1, down: 2, left: 3 } as Record<string, Dir>;
        if (wake()) return;
        if (phase === 'perform') {
          loop.timeScale = 2.6;
          return;
        }
        if (phase === 'show') settleNow();
        if (key in hands) nudge(hands[key]);
        else if (key === 'gong') strikeNow();
        else if (key === 'undo') undo();
        else if (key === 'restart') restart();
        else if (key === 'hint') prompt();
        else {
          const list = moveList();
          const pickOne = list[['one', 'two', 'three', 'four', 'five', 'six', 'seven'].indexOf(key)];
          if (pickOne) choose(pickOne);
        }
      },
    },
  );
  /** 打字、對話框、捲到留言區的時候鍵盤還給網頁。要比 createKeys 的監聽早，所以用捕捉階段 */
  const guard = () => {
    const box = view.canvas.getBoundingClientRect();
    keys.enabled = !document.querySelector('dialog[open]') && box.bottom > innerHeight * 0.45;
  };
  window.addEventListener('keydown', guard, true);

  const moveList = (): Move[] => ['push', ...new Set<Card>(state.cards)];
  function nudge(dir: Dir): void {
    settleNow();
    if (phase !== 'plan') return;
    const p = step(state.hero, dir);
    const id = actorAt(state, p);
    if (id >= 0) use(id, dir);
    else if (onStage(p)) walkTo(p);
    else complain('reach', null, dir);
  }

  /** 鑼有兩個用途：開演，以及謝幕之後的下一幕 */
  let onGong = gong;
  function strikeNow(): void {
    // 還在謝幕就急著敲：謝幕快轉完。暖場沒有結算要看，直接下一幕
    if (phase === 'won' && show.busy) {
      for (let i = 0; i < 600 && show.busy; i++) show.update(1 / 30);
      if (episode.mode !== 'warm') return;
    }
    onGong();
  }

  // ── 沒人動的時候 ──

  function resting(dt: number): void {
    idle += dt;
    if (demo || world.guide || world.focus !== null) return;
    if (!touched && idle > 1.1) {
      if (episode.mode === 'warm' && episode.n === 1) {
        // 不要動畫的人：標出該往哪撥就好，不自己演
        if (calm) world.guide = { id: 1, dir: 3, ok: true, choices: null };
        else demonstrate();
        return;
      }
    }
    // 對手閒著會對詞
    if (idle > 5.5 && idle - chatter > 4.2) {
      chatter = idle;
      const alive = state.script.filter((i) => !state.actors[i].out && !state.actors[i].mute);
      if (!alive.length) return;
      const id = alive[Math.floor(idle / 4.2) % alive.length];
      director.say(id, CAST[state.actors[id].kind].line, 1.7);
      const b = director.body(id);
      show.also(tween(0.24, (t) => (b.pose.lift = Math.sin(t * Math.PI) * 13)));
    }
  }

  /** 沒人碰的時候，一隻手自己示範一次：撥一下、敲鑼、砰 */
  function demonstrate(): void {
    demo = true;
    const id = 1;
    const l = world.layout;
    const f = foot(l, state.actors[id]);
    const from = { x: f.x, y: f.y - 52 * l.unit };
    const rest = { x: l.cx + (l.mouth.right - l.mouth.left) * 0.42, y: l.front + 10 };
    const start = state;
    const hand = (a: Point, b: Point, seconds: number, press: number) =>
      tween(seconds, (t) => {
        const k = t * t * (3 - 2 * t);
        world.hand = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, press, alpha: 1 };
      });
    show.play((function* () {
      hooks.caption('看好了，這樣撥。', null);
      yield* hand(rest, from, 0.7, 0);
      world.focus = id;
      yield* hand(from, from, 0.22, 1);
      world.guide = { id, dir: 3, ok: true, choices: null };
      yield* hand(from, { x: from.x - 92 * l.unit, y: from.y }, 0.5, 1);
      world.focus = null;
      const plan = tryMove(start, 'push', id, 3);
      if (typeof plan === 'string') return;
      world.guide = null;
      world.hand = null;
      world.marks = 0.3;
      yield* director.act(plan, 'push', id, 3, pathTo(start, plan.stand) ?? []);
      state = world.state = plan.next;
      world.marks = 1;
      sync();
      hooks.caption('然後敲鑼。', null);
      yield* wait(0.75);
      hooks.strike();
      snd.bigGong();
      result = perform(plan.next);
      phase = 'perform';
      yield* director.perform(plan.next, result);
      yield* wait(0.5);
      state = world.state = start;
      yield* director.rewind(start);
    })(), () => {
      demo = false;
      // 演一次就好，再閒著才又演
      touched = true;
      setTimeout(() => (touched = false), 9000);
      result = null;
      remarks = state.actors.map(() => null);
      setPhase('plan');
      hooks.caption('換你。撥那個綁鞭炮的，往左。', null);
    });
  }
  /** 散場之後想看答案：從頭照解法演一遍，看的人只能加速 */
  function reveal(done: () => void): void {
    const start = open(episode.scene);
    const { solution } = solve(start);
    if (!solution) return done();
    load(episode, { quick: true });
    demo = true;
    phase = 'perform';
    sync();
    hooks.caption('其實可以這樣演。', null);
    const walkOn = (from: State, to: Pos) => director.walk(pathTo(from, to) ?? []);
    show.play((function* () {
      let s = start;
      yield* wait(0.6);
      for (const { move: m, id, dir } of solution.steps) {
        const plan = tryMove(s, m, id, dir);
        if (typeof plan === 'string') break;
        world.marks = 0.3;
        yield* director.act(plan, m, id, dir, pathTo(s, plan.stand) ?? []);
        s = state = world.state = plan.next;
        world.marks = 1;
        sync();
        yield* wait(0.45);
      }
      yield* walkOn(s, solution.stand);
      s = state = world.state = walk(s, solution.stand) ?? s;
      hooks.strike();
      snd.bigGong();
      result = perform(s);
      yield* director.perform(s, result);
      yield* wait(0.6);
    })(), () => {
      demo = false;
      loop.timeScale = 1;
      phase = 'over';
      sync();
      done();
    });
  }
  /** 有人碰了：示範立刻停，場面還原，把台子交給他 */
  function wake(): boolean {
    touched = true;
    idle = 0;
    // 看答案的時候碰一下是加速，不是接手
    if (!demo || episode.n !== 1 || episode.mode !== 'warm') return false;
    load(episode, { quick: true });
    touched = true;
    return true;
  }

  hooks.layout(world.layout);

  return {
    load, reveal,
    undo, restart, prompt, focus,
    choose,
    gong: () => {
      if (!wake()) strikeNow();
    },
    /** 謝幕後的鑼要做什麼；給 null 就回到開演 */
    setGong: (fn: (() => void) | null) => (onGong = fn ?? gong),
    start: () => loop.start(),
    /** 字體到了，寫死在底圖上的字要重畫 */
    refresh() {
      backing = null;
      paint();
    },
    get state() {
      return state;
    },
    debugTools(open: (next: Episode) => void) {
      debug({
        open,
        loop, world, director, project,
        get state() {
          return state;
        },
        get phase() {
          return phase;
        },
        use: (m: Move, id: number, dir: Dir) => {
          move = m;
          return use(id, dir);
        },
        walkTo, gong,
        left: () => count(state),
        /** 直接照解法把這一幕演完 */
        win: () => {
          wake();
          for (let h = ask(state); h?.step; h = ask(state)) {
            move = h.step.move;
            use(h.step.id, h.step.dir);
            settleNow();
          }
          const end = ask(state);
          if (end) walkTo(end.stand);
          gong();
        },
      });
    },
    destroy() {
      loop.destroy();
      offDrag();
      keys.destroy();
      window.removeEventListener('keydown', guard, true);
      view.canvas.removeEventListener('pointermove', hover);
      view.canvas.removeEventListener('pointerleave', leave);
      view.destroy();
    },
  };
}
export type Game = ReturnType<typeof createGame>;
