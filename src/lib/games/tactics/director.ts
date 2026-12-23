/**
 * 導演：把規則吐出來的事件演成一段戲。
 * 只改 World 裡的數字，畫面自己會跟上；規則已經算完了，這裡不決定任何輸贏。
 */
import { clamp, ease, lerp } from '@/lib/kit/juice';
import { COLS, DX, DY, HERO, ROWS, onStage, same, type Dir, type Event, type Move, type Plan, type Pos, type Result, type State } from './core';
import * as fx from './art/effects';
import { foot, project } from './art/layout';
import { READY, type Mood, type Pose } from './art/puppet';
import { bodiesOf, type Body, type Effect, type World } from './art/scene';
import * as snd from './audio';
import { CAST } from './words';
import { after, call, together, tween, wait, type Act, type Show } from './show';

export interface Stage {
  world: World;
  show: Show;
  /** 頓格 */
  freeze(ms: number): void;
  shake(power: number): void;
  /** 台前字幕 */
  caption(text: string, who?: number): void;
  /** 劇本演到這一行 */
  cue(id: number | null): void;
  /** 這一行演完了 */
  done(id: number): void;
  calm: boolean;
}

export function createDirector(stage: Stage) {
  const { world, show } = stage;
  const band = snd.createBand();
  const body = (id: number): Body => world.bodies.find((b) => b.id === id)!;
  const add = (...list: (Effect | Effect[])[]) => world.effects.push(...list.flat());
  const cell = (b: Body): Pos => ({ x: Math.round(b.pos.x), y: Math.round(b.pos.y) });

  // ── 基本動作 ──

  const pose = (b: Body, to: Partial<Pose>, seconds: number, curve = ease.outCubic): Act => {
    const from = { ...b.pose };
    const keys = Object.keys(to).filter((k) => k !== 'mood') as Exclude<keyof Pose, 'mood'>[];
    if (to.mood) b.pose.mood = to.mood;
    return tween(seconds, (t) => {
      for (const k of keys) b.pose[k] = lerp(from[k], to[k]!, t);
    }, curve);
  };
  const home = (b: Body, seconds = 0.2): Act => pose(b, { ...READY[b.role], lift: 0, roll: 0, squash: 1, nod: 0, mood: 'calm' }, seconds);

  /** 一跳一格：布袋戲走路就是一顛一顛的 */
  function* hop(b: Body, to: Pos, seconds: number, height = 15): Act {
    const from = { ...b.pos };
    yield* tween(seconds, (t) => {
      b.pos = { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) };
      b.pose.lift = Math.sin(t * Math.PI) * height;
      b.pose.step += 0.55;
    }, ease.inOutQuad);
    b.pose.lift = 0;
  }
  const face = (b: Body, from: Pos, to: Pos) => {
    if (to.x !== from.x) b.dir = to.x > from.x ? 1 : 3;
    else if (to.y !== from.y) b.dir = to.y > from.y ? 2 : 0;
  };
  function* walk(b: Body, path: Pos[]): Act {
    const seconds = Math.max(0.075, 0.13 - path.length * 0.008);
    for (const p of path) {
      face(b, b.pos, p);
      snd.footstep();
      yield* hop(b, p, seconds);
    }
    // 演戲的不能拿背對著觀眾
    if (b.dir === 0) b.dir = 2;
  }
  const mood = (id: number, m: Mood) => (body(id).pose.mood = m);

  /** 旁邊冒一句話，不擋戲 */
  let talk = 0;
  function say(id: number, text: string, seconds = 1.05): void {
    const mine = ++talk;
    show.also((function* () {
      yield* tween(0.09, (t) => mine === talk && (world.bubble = { id, text, alpha: t }));
      yield* wait(seconds);
      yield* tween(0.14, (t) => mine === talk && (world.bubble = t < 1 ? { id, text, alpha: 1 - t } : null));
    })());
  }

  // ── 倒下 ──

  /** 整尊被打飛：先往上，再翻著跟斗掉到觀眾席 */
  function* launched(b: Body, dx: number, dy: number, power: number): Act {
    const { layout: l } = world;
    const start = foot(l, b.pos);
    b.idle = 0;
    b.pose.mood = 'shock';
    const side = dx || (b.pos.x < COLS / 2 ? -0.55 : 0.55) * (dy ? 0.7 : 1);
    const spin = (side < 0 ? -1 : 1) * (7 + power * 2.4);
    const reach = l.unit * (190 + power * 70);
    const up = l.unit * (270 + power * 60) * (dy < 0 ? 1.15 : 1);
    const floor = l.height + 190 * l.unit;
    const life = 1.02;
    // 解出剛好在 life 秒落到畫面外的重力
    const g = (2 * (floor - start.y + up * 2.1 * life)) / life ** 2;
    yield* tween(life, (t) => {
      const s = t * life;
      b.fly = { x: start.x + side * reach * t * 1.25, y: start.y - up * 2.1 * s + (g * s * s) / 2, scale: start.scale * (1 + t * 0.34) };
      b.pose.roll = spin * t;
      b.pose.arm = -1.2 + Math.sin(t * 22) * 0.9;
      b.pose.off = -1 + Math.cos(t * 20) * 0.9;
    });
    b.visible = false;
    snd.drum(0.22, undefined, 80);
  }

  function hit(id: number, by: Pos, power = 1): void {
    const b = body(id);
    const at = cell(b);
    const dx = Math.sign(at.x - by.x);
    const dy = Math.sign(at.y - by.y);
    snd.knock(0.55, id === HERO ? 520 : 400);
    add(fx.stars(at));
    show.also(launched(b, dx, dy, power));
    world.cheer = Math.min(1, world.cheer + (id === HERO ? 0 : 0.4));
    if (id !== HERO) snd.crowd('laugh');
  }

  /** 踩空：腳還在跑，人停在半空，看一眼觀眾，然後才掉下去 */
  function* fall(id: number, at: Pos): Act {
    const b = body(id);
    const { layout: l } = world;
    b.pos = { ...at };
    b.idle = 0;
    b.shadow = 0;
    b.pose.mood = 'shock';
    if (onStage(at)) b.sunk = { ...at };
    else if (at.y >= ROWS) b.over = true;
    b.dir = b.dir === 0 ? 0 : 2;
    yield* tween(0.24, (t) => {
      b.pose.step += 1.3;
      b.pose.lift = 7 + Math.sin(t * 20) * 2;
      b.pose.arm = -0.9 + Math.sin(t * 34) * 0.7;
      b.pose.off = -0.9 + Math.cos(t * 34) * 0.7;
    });
    snd.plunge();
    const f = foot(l, at);
    const drop = b.sunk ? 190 : (l.height - f.y) / (l.unit * f.scale) + 190;
    const spin = b.sunk ? 0 : (at.x < 0 ? -1 : 1) * 3.4;
    yield* tween(0.5, (t) => {
      b.pose.lift = 7 - drop * t * t;
      b.pose.roll = spin * t;
    });
    b.visible = false;
    world.cheer = Math.min(1, world.cheer + 0.25);
    if (id !== HERO) snd.crowd('laugh');
  }

  function explode(id: number, at: Pos): void {
    body(id).visible = false;
    add(fx.boom(at), fx.word('砰！', at, '#ff5a2a', 92, 0.95));
    snd.blast();
    stage.shake(1);
    stage.freeze(stage.calm ? 0 : 90);
    band.hotter();
  }

  /** 一批同時發生的滑動與墜落。同一個人滑第二次就是下一批 */
  function* slides(list: Event[]): Act {
    let batch: Act[] = [];
    let moved = new Set<number>();
    for (const e of list) {
      if (e.t === 'slide') {
        if (moved.has(e.id)) {
          yield* together(...batch);
          batch = [];
          moved = new Set();
        }
        moved.add(e.id);
        const b = body(e.id);
        snd.slide();
        add(fx.dust(e.from, 4));
        batch.push((function* () {
          b.pose.mood = 'shock';
          yield* tween(0.15, (t) => {
            b.pos = { x: lerp(e.from.x, e.to.x, t), y: lerp(e.from.y, e.to.y, t) };
            b.pose.lift = Math.sin(t * Math.PI) * 9;
          }, ease.outQuad);
        })());
      } else if (e.t === 'fall') {
        yield* together(...batch);
        batch = [];
        moved = new Set();
        show.also(fall(e.id, e.at));
        yield* wait(0.3);
      } else if (e.t === 'bump') {
        snd.knock(0.5, 240);
        add(fx.word('叩', cell(body(e.id)), '#fff6e0', 54), fx.dust(cell(body(e.id)), 5));
        yield* wait(0.16);
      }
    }
    yield* together(...batch);
    for (const b of world.bodies) if (b.visible && b.pose.mood === 'shock' && !b.sunk && !b.over && b.id !== HERO) b.pose.mood = 'calm';
  }

  // ── 你的回合 ──

  /** 走過去、使招。演完之後畫面剛好等於 plan.next */
  function* act(plan: Plan, move: Move, id: number, dir: Dir, path: Pos[]): Act {
    const h = body(HERO);
    const t = body(id);
    yield* walk(h, path);
    const target = { ...t.pos };
    if (move === 'push' || move === 'shove') {
      h.dir = dir;
      const back = { ...h.pos };
      const near = { x: back.x + DX[dir] * 0.3, y: back.y + DY[dir] * 0.3 };
      yield* together(pose(h, { lean: -0.2, arm: 0.9, off: 0.9 }, 0.09), hop(h, { x: back.x - DX[dir] * 0.13, y: back.y - DY[dir] * 0.13 }, 0.09, 4));
      snd.swish(move === 'shove' ? 0.4 : 0.22);
      yield* together(pose(h, { lean: 0.34, arm: -0.05, off: 0.05 }, 0.06), hop(h, near, 0.06, 0));
      snd.knock(0.5);
      snd.drum(move === 'shove' ? 0.6 : 0.3);
      add(fx.word(move === 'shove' ? '嘿！' : '推', target, '#ffc61a', move === 'shove' ? 70 : 48, 0.5));
      if (move === 'shove') stage.shake(0.35);
      yield* together(slides(plan.events), after(0.05, together(hop(h, back, 0.14, 6), home(h, 0.16))));
    } else if (move === 'swap') {
      snd.swish(0.34);
      const pairs = plan.events.filter((e): e is Extract<Event, { t: 'slide' }> => e.t === 'slide');
      const other = pairs[1].id;
      face(h, h.pos, target);
      yield* together(...pairs.map((e, i) => (function* () {
        const b = body(e.id);
        yield* tween(0.3, (k) => {
          const arc = Math.sin(k * Math.PI) * (i ? -0.32 : 0.32);
          b.pos = { x: lerp(e.from.x, e.to.x, k) + (e.from.x === e.to.x ? arc : 0), y: lerp(e.from.y, e.to.y, k) + (e.from.y === e.to.y ? arc : 0) };
          b.pose.lift = Math.sin(k * Math.PI) * 46;
          b.pose.roll = k * Math.PI * 2 * (i ? -1 : 1);
        }, ease.inOutQuad);
        b.pose.roll = 0;
        b.pose.lift = 0;
      })()));
      snd.knock(0.4);
      add(fx.dust(target, 5), fx.dust(cell(body(other)), 5));
    } else {
      face(h, h.pos, target);
      yield* pose(h, { arm: -0.5, off: 0.6, lean: 0.12 }, 0.1);
      snd.clapper(0.3);
      if (move === 'turn') {
        // 布袋戲轉身：手腕一扭，整尊換一面
        yield* tween(0.12, (k) => (t.pose.squash = 1 + Math.sin(k * Math.PI) * 0.14));
        t.dir = dir;
        t.nodSpeed += 9;
        snd.knock(0.4, 520);
        yield* hop(t, target, 0.13, 16);
      } else {
        const note = { mute: '……咦？', rush: '我先！', encore: '安可！' }[move as 'mute' | 'rush' | 'encore'];
        say(id, note, 0.7);
        if (move === 'mute') t.pose.mood = 'shock';
        yield* hop(t, target, 0.16, 20);
      }
      yield* home(h, 0.14);
    }
    face(h, h.pos, body(id).visible ? body(id).pos : { ...h.pos, y: h.pos.y + 1 });
  }

  /** 推不動：抖一下，叩 */
  function* nope(id: number, dir: Dir | null): Act {
    const b = body(id);
    snd.refuse();
    const at = { ...b.pos };
    yield* tween(0.22, (t) => {
      const k = Math.sin(t * Math.PI * 4) * 0.05 * (1 - t);
      b.pos = dir === null || DX[dir] ? { x: at.x + k, y: at.y } : { x: at.x, y: at.y + k };
    });
    b.pos = at;
  }

  // ── 開演 ──

  /** 對手一個一個照劇本演 */
  function* perform(start: State, result: Result): Act {
    world.marks = 0;
    world.focus = null;
    yield* wait(0.32);
    band.performing();
    // 一尊一段：act 之後到下一個 act 之前都算牠的
    const beats: Event[][] = [];
    for (const e of result.events) {
      if (e.t === 'act' || e.t === 'mute') beats.push([e]);
      else beats[beats.length - 1].push(e);
    }
    for (const beat of beats) yield* turn(start, beat);
    band.quiet();
    world.acting = null;
    stage.cue(null);
    yield* wait(0.24);
  }

  function* turn(start: State, beat: Event[]): Act {
    const head = beat[0] as Extract<Event, { t: 'act' | 'mute' }>;
    const { id } = head;
    const b = body(id);
    const { kind } = start.actors[id];
    const rest = beat.slice(1);
    const at = cell(b);
    const part = CAST[kind];
    world.acting = id;
    stage.cue(id);
    band.hotter();
    // 鏡頭往出手的人靠一點點
    const m = project(world.layout, at.x + 0.5, at.y + 0.5);
    if (!stage.calm) {
      const from = { ...world.camera };
      const to = { x: (m.x - world.layout.cx) * 0.05, y: (m.y - world.layout.front) * 0.03, zoom: world.layout.tall ? 1.02 : 1.045 };
      show.also(tween(0.3, (t) => {
        world.camera = { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), zoom: lerp(from.zoom, to.zoom, t) };
      }, ease.outCubic));
    }
    if (head.t === 'mute') {
      stage.caption('……', id);
      say(id, '……我的詞呢？', 0.8);
      b.pose.mood = 'shock';
      yield* pose(b, { nod: 0.24, arm: 0.6 }, 0.2);
      yield* wait(0.45);
      yield* home(b);
      stage.done(id);
      return;
    }
    stage.caption(head.encore ? '再來一次！' : part.line, id);
    snd.smallGong(0.22);
    yield* hop(b, b.pos, 0.13, 17);

    const run = rest.find((e): e is Extract<Event, { t: 'run' }> => e.t === 'run');
    const swing = rest.find((e): e is Extract<Event, { t: 'swing' }> => e.t === 'swing');
    const boom = rest.find((e) => e.t === 'boom');

    if (run) yield* charge(b, run, rest);
    else if (kind === 'bomb' && boom) {
      snd.fuse();
      yield* tween(0.42, (t) => {
        b.pose.squash = 1 + Math.sin(t * 46) * 0.05 * t + t * 0.1;
        b.pos = { x: at.x + Math.sin(t * 60) * 0.03 * t, y: at.y };
      });
      b.pos = at;
      yield* wreck(rest, at);
    } else if (swing) {
      const { dir } = start.actors[id];
      const downs = rest.filter((e): e is Extract<Event, { t: 'down' }> => e.t === 'down');
      const victims = downs.filter((e) => e.by === id);
      // 要挨打的人先發現不對勁
      victims.forEach((v) => mood(v.id, 'shock'));
      if (kind === 'blade') {
        yield* pose(b, { arm: READY.blade.arm - 0.85, lean: -0.2, squash: 0.94 }, 0.2);
        snd.swish(0.34);
        yield* pose(b, { arm: 0.6, lean: 0.34, squash: 1.04 }, 0.07, ease.inQuad);
        add(fx.slash({ x: at.x + DX[dir] * 0.75, y: at.y + DY[dir] * 0.75 }, dir));
      } else if (kind === 'spear') {
        yield* together(pose(b, { arm: 0.12, lean: -0.22 }, 0.18), hop(b, { x: at.x - DX[dir] * 0.2, y: at.y - DY[dir] * 0.2 }, 0.18, 0));
        snd.swish(0.34);
        add(fx.thrust(at, dir, 2.1));
        yield* together(pose(b, { arm: 0, lean: 0.3 }, 0.06), hop(b, { x: at.x + DX[dir] * 0.34, y: at.y + DY[dir] * 0.34 }, 0.06, 0));
      } else if (kind === 'dart') {
        yield* pose(b, { arm: -2.3, lean: -0.2 }, 0.18);
        const target = swing.cells[swing.cells.length - 1] ?? at;
        const end = swing.miss ? { x: target.x + DX[dir] * 2.4, y: target.y + DY[dir] * 2.4 } : target;
        const flight = 0.07 + 0.045 * (Math.abs(end.x - at.x) + Math.abs(end.y - at.y));
        snd.swish(0.3);
        add(fx.knives(at, end, flight));
        yield* pose(b, { arm: 0.3, lean: 0.22 }, 0.07, ease.inQuad);
        yield* wait(flight - 0.05);
      } else if (kind === 'palm') {
        yield* pose(b, { arm: 0.5, lean: -0.24, squash: 0.95 }, 0.24);
        snd.wind();
        add(fx.gust(at, dir));
        yield* pose(b, { arm: -0.05, lean: 0.3, squash: 1.04 }, 0.08);
      } else if (kind === 'spin') {
        yield* pose(b, { squash: 0.9 }, 0.14);
        snd.swish(0.4);
        add(fx.whirl(at));
        const turns: Dir[] = [2, 3, 0, 1, 2, 3, 0, 1];
        yield* tween(0.24, (t) => {
          b.dir = turns[Math.min(7, Math.floor(t * 8))];
          b.pose.lift = Math.sin(t * Math.PI) * 14;
          b.pose.arm = b.pose.off = -0.05;
        });
        b.pose.squash = 1;
        b.dir = dir;
      }

      if (victims.length) {
        const chain = rest.filter((e) => e.t === 'down' || e.t === 'boom');
        add(fx.word({ blade: '劈！', spear: '噗！', dart: '咻！', spin: '唰！', ram: '', palm: '', bomb: '' }[kind], cell(body(victims[0].id)), '#ffc61a', 74));
        stage.freeze(stage.calm ? 0 : 80);
        stage.shake(0.5);
        snd.smallGong(0.34);
        yield* wreck(chain, at);
        const heroHit = victims.some((v) => v.id === HERO);
        if (b.visible && !b.fly && !heroHit) say(id, part.oops);
        if (!b.fly) mood(id, heroHit ? 'calm' : 'shock');
        yield* wait(0.34);
      } else if (kind === 'palm') {
        const moved = rest.filter((e) => e.t === 'slide' || e.t === 'fall' || e.t === 'bump');
        yield* slides(moved);
        if (moved.length) say(id, part.oops, 0.8);
        else yield* flub(b, part.miss);
      } else yield* flub(b, part.miss);

      if (kind === 'spin' && b.visible && !b.fly) yield* dizzy(b, rest);
      if (b.visible && !b.fly && !b.over && !b.sunk) yield* together(home(b, 0.18), hop(b, cell(b), 0.12, 0));
    }
    stage.done(id);
    yield* wait(0.16);
  }

  /** 打空：整個人被兵器帶過去，再訕訕地站回來 */
  function* flub(b: Body, text: string): Act {
    b.pose.mood = 'shock';
    snd.clapper(0.16, undefined, 480);
    yield* pose(b, { lean: 0.5, nod: 0.2 }, 0.13);
    say(b.id, text, 0.9);
    yield* tween(0.34, (t) => (b.pose.nod = Math.sin(t * Math.PI * 4) * 0.22));
    b.pose.mood = 'calm';
  }

  /** 雙斧鬼的後遺症 */
  function* dizzy(b: Body, rest: Event[]): Act {
    const steps = rest.filter((e) => (e.t === 'slide' || e.t === 'fall' || e.t === 'bump') && e.by === b.id);
    b.pose.mood = 'shock';
    add(fx.stars(cell(b)));
    yield* tween(0.3, (t) => (b.pose.lean = Math.sin(t * Math.PI * 3) * 0.24));
    b.pose.lean = 0;
    yield* slides(steps);
    b.pose.mood = 'calm';
  }

  /** 倒下與爆炸照順序發生，一個一個接上去 */
  function* wreck(list: Event[], from: Pos): Act {
    let source = from;
    let power = 1;
    for (const e of list) {
      if (e.t === 'boom') {
        explode(e.id, e.at);
        source = e.at;
        power = 1.8;
        yield* wait(0.05);
      } else if (e.t === 'down') {
        const isBomb = e.id !== HERO && body(e.id).role === 'bomb';
        if (isBomb) {
          // 炮仔不飛，原地膨脹一下就炸
          snd.fuse();
          mood(e.id, 'shock');
          yield* tween(0.16, (t) => (body(e.id).pose.squash = 1 + t * 0.16));
        } else {
          hit(e.id, e.kind === 'bomb' ? source : from, power);
          yield* wait(0.035);
        }
      }
    }
  }

  function* charge(b: Body, run: Extract<Event, { t: 'run' }>, rest: Event[]): Act {
    const { from, to } = run;
    const dx = Math.sign(to.x - from.x) || DX[b.dir] * (to.x === from.x && to.y === from.y ? 1 : 0);
    const dy = Math.sign(to.y - from.y) || DY[b.dir] * (to.x === from.x && to.y === from.y ? 1 : 0);
    const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    const downs = rest.filter((e): e is Extract<Event, { t: 'down' }> => e.t === 'down');
    downs.forEach((d) => mood(d.id, 'shock'));
    // 刨地
    b.pose.mood = 'calm';
    yield* tween(0.3, (t) => {
      b.pose.lean = 0.34;
      b.pose.step += 0.9;
      b.pos = { x: from.x - dx * 0.16 * t + Math.sin(t * 50) * 0.02, y: from.y - dy * 0.16 * t };
    });
    add(fx.dust(from, 6, 1.3));
    snd.swish(0.4);
    const passed = new Set<Event>();
    let blown = false;
    // 沿路每過一格就看看那格有沒有人
    const total = Math.max(0.12, length * 0.075);
    for (let t = 0; t < total && !blown; ) {
      const k = clamp(t / total, 0, 1);
      const here = { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) };
      b.pos = here;
      b.pose.lean = 0.5;
      b.pose.step += 1.1;
      b.pose.lift = Math.abs(Math.sin(t * 40)) * 5;
      const next = downs.find((d) => !passed.has(d) && d.by === b.id && Math.abs(d.at.x - here.x) + Math.abs(d.at.y - here.y) < 0.85);
      if (next) {
        passed.add(next);
        add(fx.word('叩！', next.at, '#ffc61a', 70));
        stage.shake(0.55);
        stage.freeze(stage.calm ? 0 : 70);
        snd.smallGong(0.3);
        const chain = rest.slice(rest.indexOf(next));
        const bombed = body(next.id).role === 'bomb';
        if (bombed) {
          yield* wreck(chain, here);
          blown = true;
        } else hit(next.id, { x: next.at.x - dx, y: next.at.y - dy }, 1.5);
      }
      t += yield;
    }
    if (blown || !b.visible || b.fly) return;
    // 撞到貼身的人（一格都沒跑到）也要算
    for (const d of downs) if (!passed.has(d) && d.by === b.id) {
      const chain = rest.slice(rest.indexOf(d));
      yield* wreck(chain, from);
      return;
    }
    b.pos = { ...to };
    if (run.end === 'fall') {
      stage.caption('啊啊啊啊——', b.id);
      show.also(fall(b.id, to));
      yield* wait(0.38);
      return;
    }
    // 撞牆：叩，震下來一層灰
    snd.knock(0.8, 190);
    snd.drum(0.5, undefined, 90);
    stage.shake(0.4);
    add(fx.word('叩！', to, '#fff6e0', 74), fx.stars(to), fx.dust(to, 6));
    b.pose.mood = 'shock';
    yield* tween(0.42, (t) => {
      b.pose.lean = 0.5 - ease.outBack(Math.min(1, t * 2)) * 0.5;
      b.pose.nod = Math.sin(t * 20) * 0.2 * (1 - t);
    });
    yield* home(b);
  }

  // ── 收尾 ──

  function* restCamera(seconds = 0.4): Act {
    const from = { ...world.camera };
    yield* tween(seconds, (t) => {
      world.camera = { x: from.x * (1 - t), y: from.y * (1 - t), zoom: lerp(from.zoom, 1, t) };
    }, ease.inOutQuad);
  }

  /** 台上只剩你：滿堂彩、謝幕 */
  function* triumph(big: boolean): Act {
    const h = body(HERO);
    show.also(restCamera());
    h.dir = 2;
    h.pose.mood = 'calm';
    world.cheer = 1;
    snd.crowd('cheer');
    snd.fanfare(big);
    add(fx.banner(big ? '滿堂彩' : '收工', '#ffc61a', 1.8), fx.bouquet());
    for (let i = 0; i < 2; i++) {
      yield* together(pose(h, { arm: -1.2, off: -1.2 }, 0.12), hop(h, h.pos, 0.3, 48));
      snd.knock(0.3);
      add(fx.dust(cell(h), 5));
    }
    yield* together(pose(h, { squash: 0.86, arm: 0.95, off: 0.95, nod: 0.05 }, 0.2));
    yield* wait(0.5);
    yield* home(h, 0.24);
  }

  /** 演完還有人站著：觀眾噓，喊卡 */
  function* flop(heroHit: boolean): Act {
    snd.sourNote();
    snd.crowd('boo');
    show.also(restCamera());
    add(fx.banner(heroHit ? '挨打' : 'NG', heroHit ? '#ff7a4a' : '#ff5a3a', 1.15));
    for (const b of world.bodies) if (b.visible && b.id !== HERO && !b.fly) show.also(pose(b, { nod: 0.16 }, 0.3));
    yield* wait(1.02);
  }

  /** 倒帶：每個人從現在的地方飛回開演前的位置 */
  function* rewind(state: State): Act {
    snd.rewind();
    show.also(restCamera(0.3));
    const { layout: l } = world;
    const next = bodiesOf(state);
    const from = next.map((n) => {
      const old = body(n.id);
      const gone = !old.visible;
      const f = old.fly ?? foot(l, old.pos);
      return { gone, x: gone ? f.x : f.x, y: gone ? l.height + 160 * l.unit : f.y, scale: f.scale };
    });
    world.bodies = next;
    world.effects = [];
    world.acting = null;
    yield* tween(0.46, (t) => {
      next.forEach((b, i) => {
        if (!b.visible) return;
        const to = foot(l, b.pos);
        const f = from[i];
        const moving = Math.abs(f.x - to.x) + Math.abs(f.y - to.y) > 2;
        b.fly = t < 1 && moving ? { x: lerp(f.x, to.x, t), y: lerp(f.y, to.y, t) - Math.sin(t * Math.PI) * (f.gone ? 170 : 24) * l.unit, scale: lerp(f.scale, to.scale, t) } : null;
        b.pose.roll = f.gone && t < 1 ? (1 - t) * -9 : 0;
      });
      world.marks = t;
      world.cheer *= 0.9;
    }, ease.inOutQuad);
    snd.clapper(0.4);
  }

  /** 新的一幕：台上的人從活門底下、從布簾後面跳上來 */
  function* enter(state: State): Act {
    world.bodies = bodiesOf(state);
    world.marks = 0;
    world.effects = [];
    world.acting = null;
    const seen = world.bodies.filter((b) => b.visible);
    seen.forEach((b) => (b.pose.lift = 420));
    yield* together(...seen.map((b, i) => after(i * 0.07, (function* () {
      yield* tween(0.26, (t) => (b.pose.lift = 420 * (1 - t) * (1 - t)), (t) => t);
      snd.knock(0.22, 340 + i * 40);
      add(fx.dust(cell(b), 5));
      yield* tween(0.18, (t) => (b.pose.squash = 1 - Math.sin(t * Math.PI) * 0.13));
      b.pose.squash = 1;
      b.nodSpeed += 6;
    })())));
    yield* tween(0.2, (t) => (world.marks = t));
  }

  return { act, nope, perform, triumph, flop, rewind, enter, walk: (path: Pos[]) => walk(body(HERO), path), say, body, band, call, same };
}
export type Director = ReturnType<typeof createDirector>;
