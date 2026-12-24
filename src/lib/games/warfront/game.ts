/**
 * 把規則、畫面、聲音、手指接在一起。
 *
 * 一開頁就在打：對面先放一隊騎兵過來（wait）。五秒沒人動，電腦替你示範（demo）。
 * 任何一個動作都會換手：剛開局就直接接著打，示範到一半則重開一局。
 */
import { clamp, createKeys, createLoop, createRng, createStore, debug, fitCanvas, keepAwake, mountMuteButton, reducedMotion, shareCanvas, sound } from '@/lib/kit';
import { Brain, LEVELS, MINDS, worthGrinding, worthRiding, type Level } from './ai';
import { createAudio } from './audio';
import { ANSWER, COST, DEFS, DRUM, FIRE, GENERAL_READY, INK, KEEP, KINDS, NIGHT, READ, RED, SIGHT, WarCore, type Call, type Event, type Kind, type Order } from './core';
import { readStroke } from './gesture';
import { LEVEL_NAME, LINE, NAME, brushClock, clock, han, misread, review } from './talk';
import { CINNABAR, INK as INK_COLOR, PAPER, pen, sheet, type Pt } from './view/ink';
import { inkstone, sealFace } from './view/desk';
import { makeLayout } from './view/layout';
import { DRIP, FONT, Stage } from './view/stage';

type Mode = 'wait' | 'demo' | 'play' | 'over';
interface Saved { level: Level; best: Partial<Record<Level, number>> }

const store = createStore<Saved>({ key: 'wemee.warfront', version: 1, fallback: { level: 'rookie', best: {} } });

export async function mountWarfront(root: HTMLElement): Promise<void> {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const $$ = <T extends HTMLElement = HTMLElement>(q: string) => [...root.querySelectorAll<T>(q)];
  const desk = $('.desk');
  const sayEl = $('.say');
  const seals = Object.fromEntries(KINDS.map((k) => [k, $<HTMLButtonElement>(`[data-kind="${k}"]`)])) as Record<Kind, HTMLButtonElement>;
  const grindButton = $<HTMLButtonElement>('.grind');
  const generalButton = $<HTMLButtonElement>('.general');
  const drops = $$('.drops i');
  const pips = $$('.pips i');

  // 煙裡的字和印面都要用毛筆字，字體沒到就先等一下，等不到也照樣開
  await Promise.race([document.fonts.load(`40px 'Warfront Brush'`, '狼煙盾弓騎將'), new Promise((r) => setTimeout(r, 1800))]).catch(() => {});

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  KINDS.forEach((k, i) => seals[k].querySelector('.face')!.append(sealFace(NAME[k], 104, INK_COLOR, dpr, i + 2)));
  for (const el of $$('.general .worn, .general .blank')) el.append(sealFace('將', 76, CINNABAR, dpr, 9));
  $('.grind .face').append(inkstone(150, 84, dpr));

  let saved = store.load();
  let level: Level = LEVELS.includes(saved.level) ? saved.level : 'rookie';
  let mode: Mode = 'wait';
  let core = new WarCore();
  let foe = new Brain(MINDS[level], createRng());
  let pilot: Brain | null = null;
  let opened = false;
  let overFor = 0;
  let sayFor = 0;
  let held = false;
  /** 還在半空中、沒滴回墨池的墨。規則裡已經入帳，畫面等它落下才補上 */
  let owed: number[] = [];
  /** 主將出城只能後悔這一次：第一次按只提醒，幾秒內再按才算 */
  let sureUntil = -1;
  const told = new Set<string>();
  let hints = 0;
  /** 教新兵看的那股煙。字浮出來才開口，不然印先抖了，人就不看煙了 */
  let teach: Call | null = null;
  const audio = createAudio();
  let awake: (() => void) | null = null;

  // ── 畫布 ──

  const area = root.clientWidth * root.clientHeight;
  const view = fitCanvas(root, { maxDpr: clamp(Math.sqrt(5.6e6 / Math.max(1, area)), 1, 2), onResize: () => resized() });
  view.canvas.setAttribute('aria-hidden', 'true');
  const ratio = () => view.canvas.width / view.width;
  const build = () => {
    const layout = makeLayout(view.width, view.height, desk.offsetHeight);
    // 墨從上面還是從右邊來，看的是這張畫的走向，不是媒體查詢；哪些字要反白得跟著它
    root.toggleAttribute('data-tall', layout.tall);
    return new Stage(layout, ratio());
  };
  /** 輸了會反白的字，現在排在哪裡 */
  const measure = () => {
    const from = root.getBoundingClientRect();
    const words = [...document.querySelectorAll<HTMLElement>(stage.l.tall ? '.sh-bar > *' : '.sh-bar > :not(.home)'), $('.mute')];
    stage.soak = words.map((el) => {
      const b = el.getBoundingClientRect();
      return { x: b.left - from.left, y: b.top - from.top, w: b.width, h: b.height };
    });
  };
  let stage = build();
  let resizeTimer = 0;
  const resized = () => {
    loop.step(0);
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const ending = stage.ending;
      stage = build();
      stage.adopt(core);
      stage.ending = ending;
      measure();
      loop.step(0);
    }, 160);
  };

  // ── 說話 ──

  /** 一次只說一句。key 給了就整頁只說一次 */
  const say = (text: string, key?: string, seconds = 4.6) => {
    if (key) {
      if (told.has(key)) return;
      told.add(key);
    }
    sayEl.textContent = text;
    sayEl.classList.add('on');
    sayFor = seconds;
  };

  // ── 開局、換手、結束 ──

  const begin = (next: Mode) => {
    core = new WarCore();
    foe = new Brain(MINDS[level], createRng());
    pilot = null;
    opened = false;
    overFor = 0;
    hints = 0;
    teach = null;
    owed = [];
    sureUntil = -1;
    mode = next;
    stage.reset();
    root.dataset.mode = mode;
    $('.end').hidden = true;
    $('.verdict').hidden = true;
    for (const b of Object.values(seals)) b.classList.remove('hint');
    sayEl.classList.remove('on');
    release();
    hud();
    loop.start();
    if (next === 'play') audio.start();
  };

  const takeOver = () => {
    if (mode === 'over') {
      // 示範打完了、下一輪還沒開始：一樣可以換手
      if (!pilot) return false;
      begin('play');
    }
    if (mode === 'demo') begin('play');
    else if (mode === 'wait') {
      mode = 'play';
      root.dataset.mode = mode;
      audio.start();
    }
    awake ??= keepAwake();
    return true;
  };

  /** 你下的每一道命令都走這裡 */
  const command = (o: Order): boolean => {
    release();
    if (!takeOver()) return false;
    const done = core.order(0, o);
    if (!done) audio.refuse();
    hud();
    return done;
  };

  const levels = $('.levels');
  const hold = () => {
    if (mode === 'over' || held) return;
    held = true;
    root.classList.add('held');
    audio.stop();
    loop.pause();
  };
  const release = () => {
    if (!held) return;
    held = false;
    root.classList.remove('held');
    levels.classList.remove('open');
    if (mode === 'play') audio.start();
    loop.start();
  };

  const finish = () => {
    mode = 'over';
    const won = core.winner === 0;
    // 示範打輸一樣會潑墨，導覽列一樣要反白，所以也帶著輸贏
    root.dataset.mode = `${pilot ? 'demo' : 'over'} ${won ? 'won' : 'lost'}`;
    if (!won) measure();
    sayEl.classList.remove('on');
    awake?.();
    awake = null;
    if (pilot) {
      say(won ? LINE.demoWon : LINE.demoLost, undefined, 7);
      return;
    }
    audio.stop();
    if (won) {
      const old = saved.best[level];
      saved = { level, best: { ...saved.best, [level]: old ? Math.min(old, core.t) : core.t } };
      store.save(saved);
    }
    const told = review(core, level);
    $('.verdict').textContent = told.verdict;
    phrase($('.tally'), told.tally);
    phrase($('.read'), told.read);
    phrase($('.why'), told.why || (level === 'wolf' && won ? '沒有更強的對手了。' : ''));
    const up = LEVELS[LEVELS.indexOf(level) + 1];
    const harder = $<HTMLButtonElement>('.harder');
    harder.hidden = !won || !up;
    if (up) {
      harder.textContent = `換${LEVEL_NAME[up]}來`;
      harder.onclick = () => pickLevel(up);
    }
    const round = core;
    setTimeout(() => {
      if (mode === 'over' && core === round) $('.verdict').hidden = false;
    }, won ? 1500 : 1100);
    setTimeout(() => {
      if (mode !== 'over' || core !== round) return;
      $('.end').hidden = false;
      // 用鍵盤打完的人，下一個 Enter 就是再戰，框要看得到；用滑鼠和手指的不必
      if (byKeys) root.dataset.keys = '';
      $<HTMLButtonElement>('.again').focus({ preventScroll: true });
    }, won ? 2600 : 1700);
    marks();
  };

  // ── 事件 ──

  const hear = (e: Event) => {
    stage.on(e, core);
    audio.on(e, core);
    const mine = mode === 'play' && !pilot;
    switch (e.type) {
      case 'smoke':
        if (e.viewer !== 0) break;
        if (e.fresh && level === 'rookie' && mode !== 'demo' && hints < 5) {
          const call = core.armies[0].calls.at(-1);
          if (call?.by === e.smoke.by && !call.answer) teach = call;
        }
        if (mine && e.smoke.count >= 3) say(LINE.dense, 'dense');
        if (mine && e.smoke.kind === 'general') say(LINE.foeGeneral, 'foe-general');
        break;
      case 'read':
        if (e.side !== 0) break;
        if (e.ok) {
          const pool = $('.drops').getBoundingClientRect();
          const box = root.getBoundingClientRect();
          const drop = clamp(Math.floor(core.armies[0].ink), 0, INK.cap - 1);
          const spot = drops[drop]?.getBoundingClientRect() ?? pool;
          stage.drip(e.by, spot.left + spot.width / 2 - box.left, spot.top + spot.height / 2 - box.top);
          owed.push(DRIP);
          if (mine) say(LINE.read, 'read');
        } else if (mine) say(misread(e.kind), level === 'rookie' ? `misread-${e.kind}` : 'misread');
        break;
      case 'back':
        if (mine && e.side === 0) say(LINE.hurt, 'hurt');
        break;
      case 'charge':
        if (!reducedMotion()) loop.freeze(e.blocked ? 30 : 55);
        break;
      case 'ram':
        if (!reducedMotion()) loop.freeze(70);
        if (mine && e.side === 0) say(LINE.rammed, 'rammed');
        break;
      case 'stamp':
        if (e.side === 0) for (const b of Object.values(seals)) b.classList.remove('hint');
        break;
      case 'grind':
        if (mine && e.side === 0 && !e.done) say(LINE.grind, 'grind');
        break;
      case 'fire':
        if (mine && e.side === 0) say(LINE.fire, 'fire');
        break;
      case 'dusk':
        if (mine) say(LINE.dusk, 'dusk');
        break;
      case 'night':
        say(LINE.night, undefined, 6);
        break;
      case 'over':
        loop.freeze(reducedMotion() ? 0 : 260);
        finish();
        break;
      default:
        break;
    }
  };

  /** 前幾次把該蓋的印晃給你看，之後自己看煙 */
  const lesson = () => {
    if (!teach || core.t - teach.t < READ.clear) return;
    const { kind, answer } = teach;
    teach = null;
    if (answer) return;
    hints++;
    say(LINE[kind], `tell-${kind}`);
    for (const k of KINDS) seals[k].classList.toggle('hint', k === ANSWER[kind]);
  };

  /** 規則不必背，用得到的時候才提一句。挑第一個用得上、而且還沒說過的；主將那句最看時機，排最前面 */
  const coach = () => {
    if (mode !== 'play' || sayFor > 0) return;
    const a = core.armies[0];
    const look = core.look(0);
    const tips: [key: string, text: string, fits: boolean][] = [
      ['use-general', LINE.useGeneral, look.t > GENERAL_READY && worthRiding(look)],
      ['bridge', LINE.bridge, core.front(0) > 540 && a.keep > 0],
      ['starve', LINE.starve, core.front(1) > 540],
      ['use-fire', LINE.useFire, a.red >= COST.fire && look.foes.filter((f) => f.p < 700).length >= 2],
      ['use-drum', LINE.useDrum, a.red >= COST.drum && look.own.filter((o) => o.fighting).length >= 3],
      ['use-grind', LINE.useGrind, worthGrinding(look)],
    ];
    const tip = tips.find(([key, , fits]) => fits && !told.has(key));
    if (tip) say(tip[1], tip[0], tip[0] === 'use-general' ? 6 : undefined);
  };

  // ── 迴圈 ──

  const loop = createLoop({
    hz: 30,
    element: view.canvas,
    update(dt) {
      if (mode === 'over') {
        overFor += dt;
        if (pilot && overFor > 7) begin('wait');
        return;
      }
      // 第一眼要看到的就是這個：遠處一座一座亮過來
      if (!opened && core.t > 0.35) {
        opened = true;
        core.order(1, { do: 'stamp', kind: mode === 'play' && level !== 'rookie' ? createRng().pick(KINDS) : 'horse' });
        foe.skipOpening();
      }
      if (mode === 'wait' && core.t > 5.2) {
        mode = 'demo';
        root.dataset.mode = mode;
        pilot = new Brain({ ...MINDS.veteran, every: 0.8, brush: 0.8 }, createRng());
        pilot.skipOpening();
        core.order(0, { do: 'stamp', kind: 'shield' });
        say(LINE.demo, undefined, 9);
      }
      if (opened) for (const o of foe.think(core.look(1), dt)) core.order(1, o);
      if (pilot) for (const o of pilot.think(core.look(0), dt)) core.order(0, o);
      core.step(dt);
      audio.tick(core, dt);
      const events = core.events.splice(0);
      for (const e of events) hear(e);
      if (owed.length) {
        owed = owed.map((left) => left - dt);
        if (owed.some((left) => left <= 0)) {
          owed = owed.filter((left) => left > 0);
          audio.drop();
          const pool = $('.drops');
          pool.classList.remove('gain');
          void pool.offsetWidth;
          pool.classList.add('gain');
        }
      }
      lesson();
      sayFor -= dt;
      if (sayFor <= 0) sayEl.classList.remove('on');
      coach();
      hud();
    },
    render(alpha, frame) {
      stage.advance(core, frame * loop.timeScale);
      view.clear();
      stage.draw(view.ctx, core, mode === 'over' ? 1 : alpha);
      root.classList.toggle('night', mode !== 'over' && stage.nightAt(core.t) > 0.5);
    },
    onVisible: (visible) => visible || (mode === 'play' && hold()),
  });

  // ── 桌面上的數字：只有變了才碰 DOM ──

  const last = new Map<HTMLElement, string>();
  const put = (el: HTMLElement, key: string, value: string, apply: () => void) => {
    const id = `${key}:${value}`;
    if (last.get(el) === id) return;
    last.set(el, id);
    apply();
  };
  const off = (el: HTMLElement, disabled: boolean) => put(el, 'off', String(disabled), () => el.setAttribute('aria-disabled', String(disabled)));
  function hud() {
    const a = core.armies[0];
    const busy = Math.max(0, a.busyUntil - core.t);
    drops.forEach((el, i) => { const f = clamp(a.ink - owed.length - i, 0, 1).toFixed(2); put(el, 'f', f, () => el.style.setProperty('--f', f)); });
    pips.forEach((el, i) => { const f = clamp(a.red - i, 0, 1).toFixed(2); put(el, 'f', f, () => el.style.setProperty('--f', f)); });
    for (const k of KINDS) off(seals[k], a.ink < 1 || busy > 0);
    const cost = INK.costs[a.grind];
    off(grindButton, cost === undefined || a.ink < cost || busy > 0);
    const label = $('.grind .cost');
    const text = busy > 0 ? `還要${han(Math.ceil(busy))}秒` : cost === undefined ? '不能再濃了' : `要${han(cost)}滴`;
    put(label, 't', text, () => (label.textContent = text));
    put(grindButton, 'busy', String(busy > 0), () => grindButton.classList.toggle('busy', busy > 0));
    for (const b of brushes) off(b, a.red < COST[b.dataset.brush as keyof typeof COST]);
    const wait = Math.ceil(GENERAL_READY - core.t);
    const full = DEFS.general.hp;
    off(generalButton, a.general !== 'home' || wait > 0);
    const g = $('.general .cost');
    const gt = a.general === 'out' ? '出城了' : a.general === 'dead' ? '倒了' : a.general === 'hurt' ? '受傷了' : wait > 0 ? '還在披甲' : '出城';
    const worn = $('.general .worn');
    // 披甲時是進度，之後是他剩多少血
    const out = core.squads.find((s) => s.side === 0 && s.kind === 'general');
    const ready = (wait > 0 ? core.t / GENERAL_READY : a.general === 'dead' ? 0 : clamp((out?.hp ?? a.health) / full, 0, 1)).toFixed(2);
    put(worn, 'f', ready, () => worn.style.setProperty('--f', ready));
    put(g, 't', gt, () => (g.textContent = gt));
  }

  // ── 手 ──

  const stamp = (kind: Kind) => {
    if (mode === 'over' && !pilot) return;
    const face = seals[kind];
    face.classList.remove('pressed', 'refused');
    void face.offsetWidth;
    const ok = command({ do: 'stamp', kind });
    face.classList.add(ok ? 'pressed' : 'refused');
    if (ok) audio.stamp(kind);
    else if (core.armies[0].busyUntil > core.t) say(LINE.busy);
    else say(LINE.dry, undefined, 2);
  };
  const grind = () => {
    if (!command({ do: 'grind' }) && mode === 'play') {
      const cost = INK.costs[core.armies[0].grind];
      if (cost !== undefined && core.armies[0].busyUntil <= core.t) say(`磨墨要先攢${han(cost)}滴。`, undefined, 2.5);
    }
  };
  const ride = () => {
    const a = core.armies[0];
    // 收不回來的決定，第一次先講清楚代價
    if (mode === 'play' && !held && a.general === 'home' && core.t >= GENERAL_READY && !told.has('rode') && core.t > sureUntil) {
      sureUntil = core.t + 5;
      say(LINE.sureGeneral, undefined, 5);
      audio.refuse();
      return;
    }
    if (mode === 'play') told.add('rode');
    sayFor = 0;
    if (!command({ do: 'general' }) && mode === 'play' && core.armies[0].general !== 'out') say(core.armies[0].general === 'hurt' ? LINE.spent : LINE.notYet, undefined, 2);
  };

  /** 按鈕與鍵盤：替你挑一個還不錯的位置，但不會比自己畫準 */
  const cast = (kind: 'fire' | 'drum' | 'scout') => {
    if (mode === 'over' && !pilot) return;
    if (mode !== 'play') {
      release();
      takeOver();
      return;
    }
    const look = core.look(0);
    let at = 0;
    if (kind === 'fire') {
      const spots = look.foes.map((f) => ({ p: f.p, score: look.foes.filter((o) => Math.abs(o.p - f.p) <= FIRE.half).length - look.own.filter((o) => Math.abs(o.p - f.p) <= FIRE.half).length * 0.9 }));
      if (!spots.length) {
        audio.refuse();
        say(LINE.noFoe, undefined, 2.5);
        return;
      }
      at = spots.reduce((a, b) => (b.score > a.score ? b : a)).p;
    } else if (kind === 'drum') {
      const front = look.own.reduce((m, o) => Math.max(m, o.p), 0);
      if (!front) {
        audio.refuse();
        say(LINE.noOwn, undefined, 2.5);
        return;
      }
      at = front - DRUM.radius * 0.4;
    } else at = Math.min(930, look.sight + SIGHT.scout * 0.8);
    if (!command({ do: kind, at }) && core.armies[0].red < COST[kind]) say(LINE.noRed, undefined, 2);
  };

  const brushes = $$<HTMLButtonElement>('[data-brush]');
  for (const k of KINDS) seals[k].addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); stamp(k); } });
  // 鍵盤（Enter／空白鍵）觸發的 click 沒有座標，滑鼠與手指已經在 pointerdown 處理過
  for (const k of KINDS) seals[k].addEventListener('click', (e) => { if (e.detail === 0) stamp(k); });
  grindButton.addEventListener('click', grind);
  generalButton.addEventListener('click', ride);
  for (const b of brushes) b.addEventListener('click', () => cast(b.dataset.brush as 'fire' | 'drum' | 'scout'));

  // 焦點的紅框只給用 Tab 走的人看。瀏覽器的 :focus-visible 在滑鼠點過、又按數字鍵之後也會亮
  let byKeys = false;
  addEventListener('keydown', (e) => {
    byKeys = true;
    if (e.key === 'Tab') root.dataset.keys = '';
  }, true);
  addEventListener('pointerdown', () => {
    byKeys = false;
    delete root.dataset.keys;
  }, true);

  createKeys(
    { shield: ['Digit1', 'Numpad1'], bow: ['Digit2', 'Numpad2'], horse: ['Digit3', 'Numpad3'], grind: ['KeyQ'], fire: ['KeyA'], drum: ['KeyS'], scout: ['KeyD'], general: ['KeyF'], pause: ['KeyP', 'Escape'] },
    {
      press(action) {
        // 捲到下面看留言的時候，按鍵不該動到遊戲
        if (root.getBoundingClientRect().bottom < window.innerHeight * 0.4) return;
        if (action === 'pause') held ? release() : mode === 'play' && hold();
        else if (action === 'grind') grind();
        else if (action === 'general') ride();
        else if (action === 'fire' || action === 'drum' || action === 'scout') cast(action);
        else stamp(action);
      },
    },
  );

  // 朱筆：直接畫在紙上
  let points: Pt[] = [];
  let pointer = -1;
  const plan = (): { order: Order; note: string; ok: boolean } | null => {
    const u = stage.l.man;
    const mark = readStroke(points, u);
    if (mark.shape === 'dot') return null;
    const red = core.armies[0].red;
    const s = stage.l.nearest(mark.x, mark.y + u * 0.5).s;
    if (mark.shape === 'circle') {
      const caught = core.squads.some((q) => q.side === 0 && Math.abs(q.p - s) <= DRUM.radius);
      const enough = red >= COST.drum;
      return { order: { do: 'drum', at: s }, note: !caught ? '沒圈到自己人' : enough ? '擂鼓' : '朱砂不足', ok: caught && enough };
    }
    const kind = core.canSee(0, s) ? 'fire' : 'scout';
    const enough = red >= COST[kind];
    return { order: { do: kind, at: s }, note: !enough ? '朱砂不足' : kind === 'fire' ? '放火' : '探路', ok: enough };
  };
  view.canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || mode === 'over' || pointer !== -1) return;
    release();
    takeOver();
    pointer = e.pointerId;
    view.canvas.setPointerCapture(pointer);
    const p = view.point(e);
    points = [[p.x, p.y]];
  });
  view.canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    const before = points[points.length - 1];
    for (const c of e.getCoalescedEvents?.() ?? [e]) {
      const p = view.point(c);
      const [x, y] = points[points.length - 1];
      if (Math.hypot(p.x - x, p.y - y) > 2.5) points.push([p.x, p.y]);
    }
    const now = points[points.length - 1];
    if (now === before) return;
    audio.brush(Math.hypot(now[0] - before[0], now[1] - before[1]));
    const p = plan();
    stage.stroke = points;
    stage.strokeNote = p?.note ?? '';
    stage.strokeOk = p?.ok ?? true;
  });
  const lift = (e: PointerEvent, commit: boolean) => {
    if (e.pointerId !== pointer) return;
    pointer = -1;
    const p = commit && mode === 'play' ? plan() : null;
    stage.stroke = [];
    if (!p) return;
    if (p.ok) command(p.order);
    else {
      audio.refuse();
      say(p.note + '。', undefined, 2);
    }
  };
  view.canvas.addEventListener('pointerup', (e) => lift(e, true));
  view.canvas.addEventListener('pointercancel', (e) => lift(e, false));

  // ── 難度、結局的按鈕、靜音 ──

  const marks = () => {
    for (const b of $$<HTMLButtonElement>('.levels button')) {
      const l = b.dataset.level as Level;
      b.setAttribute('aria-pressed', String(l === level));
      const t = saved.best[l];
      const best = b.querySelector('small')!;
      best.textContent = t ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '';
    }
  };
  const pickLevel = (next: Level) => {
    level = next;
    saved = { ...saved, level };
    store.save(saved);
    marks();
    begin('play');
    say(LINE[next]);
  };
  for (const b of $$<HTMLButtonElement>('.levels button')) {
    b.addEventListener('click', () => {
      // 小螢幕開打以後只留現在這一級。點它先停下來再攤開，選完或繼續打就收起來，煙才不會被擋到
      const folded = [...levels.children].some((el) => getComputedStyle(el).display === 'none');
      if (folded) {
        hold();
        levels.classList.add('open');
      } else if (levels.classList.contains('open') && b.dataset.level === level) release();
      else if (mode !== 'play' || b.dataset.level !== level) pickLevel(b.dataset.level as Level);
    });
  }
  $('.again').addEventListener('click', () => begin('play'));
  $('.resume').addEventListener('click', release);
  // 站內搜尋蓋上來就看不到戰場了，和捲離畫面一樣先停著。關掉也不自己開打，等你點
  const search = document.getElementById('sh-search');
  if (search) new MutationObserver(() => search.hasAttribute('open') && mode === 'play' && hold()).observe(search, { attributeFilter: ['open'] });
  mountMuteButton($<HTMLButtonElement>('.mute'));

  const keepButton = $<HTMLButtonElement>('.keep');
  keepButton.addEventListener('click', async () => {
    const result = await shareCanvas(scroll(stage, core, `${$('.verdict').textContent}　${LEVEL_NAME[level]}　${brushClock(core.t)}`), {
      name: 'wolfsmoke.png',
      text: `《狼煙》${$('.verdict').textContent}，${clock(core.t)}。`,
      url: 'https://wemee.github.io/game/warfront/',
    });
    if (result === 'downloaded') keepButton.textContent = '已經存下來了';
    if (result === 'failed') keepButton.textContent = '這個瀏覽器存不了圖';
    setTimeout(() => (keepButton.textContent = '存這張畫'), 2600);
  });

  marks();
  begin('wait');
  root.classList.add('ready');

  debug({
    loop, sound, phrase,
    get core() { return core; },
    get stage() { return stage; },
    get mode() { return mode; },
    start: (l: Level = level) => pickLevel(l),
    skip: (seconds: number) => loop.step(Math.round(seconds * 30)),
    refill: () => { core.armies[0].ink = INK.cap; core.armies[0].red = RED.cap; },
    picture: () => scroll(stage, core, `破城　老將　${brushClock(core.t)}`),
    win: () => { core.armies[1].keep = 1; core.armies[1].keep -= KEEP.hp; },
    lose: () => { core.armies[0].keep -= KEEP.hp; },
    night: () => { core.t = NIGHT - 1; },
  });
}

/** 一句一句放進去，手機上要折行就折在標點後面，不把「單挑」拆成兩行 */
function phrase(el: HTMLElement, text: string): void {
  el.replaceChildren(...text.split(/(?<=[，。；：])/).map((part) => {
    const span = document.createElement('span');
    span.textContent = part;
    return span;
  }));
}

/** 結局存成一張圖：只留畫，裁掉桌面，左上落款 */
export function scroll(stage: Stage, core: WarCore, line: string): HTMLCanvasElement {
  const { width, floor, man, tall } = stage.l;
  const height = Math.round(floor + man * 0.9);
  const k = Math.max(1, Math.min(2.4, 1600 / Math.max(width, height)));
  const c = sheet(width * k, height * k);
  const g = pen(c);
  g.scale(k, k);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, width, height);
  stage.draw(g, core, 1);
  const size = tall ? 40 : 64;
  const x = tall ? 34 : 60;
  let y = tall ? 40 : 58;
  const lost = core.winner === 1 && tall;
  g.fillStyle = lost ? PAPER : INK_COLOR;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${size}px ${FONT}`;
  for (const ch of '狼煙') {
    g.fillText(ch, x, y);
    y += size * 1.04;
  }
  g.drawImage(sealFace('勇', size * 0.5, CINNABAR, k, 5), x - size * 0.25, y - size * 0.35, size * 0.5, size * 0.5);
  g.textAlign = 'left';
  g.font = `${Math.round(size * 0.3)}px ${FONT}`;
  g.fillText(line, x + size * 0.72, tall ? 32 : 40);
  g.globalAlpha = 0.75;
  g.fillText('wemee.github.io/game/warfront', x + size * 0.72, (tall ? 32 : 40) + size * 0.42);
  return c;
}
