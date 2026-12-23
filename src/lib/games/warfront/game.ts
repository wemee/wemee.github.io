/**
 * 把規則、畫面、聲音、手指接在一起。
 *
 * 一開頁就在打：對面先放一隊騎兵過來（wait）。五秒沒人動，電腦替你示範（demo）。
 * 任何一個動作都會換手：剛開局就直接接著打，示範到一半則重開一局。
 */
import { clamp, createKeys, createLoop, createRng, createStore, debug, fitCanvas, keepAwake, mountMuteButton, reducedMotion, shareCanvas, sound } from '@/lib/kit';
import { Brain, LEVELS, MINDS, type Level } from './ai';
import { createAudio } from './audio';
import { ANSWER, COST, DRUM, FIRE, GENERAL_READY, INK, KEEP, KINDS, NIGHT, RED, SIGHT, WarCore, type Event, type Kind, type Order } from './core';
import { readStroke } from './gesture';
import { CINNABAR, INK as INK_COLOR, PAPER, pen, sheet, type Pt } from './view/ink';
import { inkstone, sealFace } from './view/desk';
import { makeLayout } from './view/layout';
import { FONT, NAME, Stage } from './view/stage';

type Mode = 'wait' | 'demo' | 'play' | 'over';
interface Saved { level: Level; best: Partial<Record<Level, number>> }

const LEVEL_NAME: Record<Level, string> = { rookie: '新兵', veteran: '老將', wolf: '狼主' };
const store = createStore<Saved>({ key: 'wemee.warfront', version: 1, fallback: { level: 'rookie', best: {} } });

const TELL: Record<Kind, string> = {
  horse: '煙上寫著騎。騎兵怕盾。',
  bow: '煙上寫著弓。弓兵怕騎兵衝。',
  shield: '煙上寫著盾。走得慢，用弓慢慢磨。',
};

/** 桌面上的數字用國字，和毛筆字才是一家人 */
const DIGITS = '零一二三四五六七八九';
const han = (n: number): string => (n < 10 ? DIGITS[n] : `${n < 20 ? '' : DIGITS[Math.floor(n / 10)]}十${n % 10 ? DIGITS[n % 10] : ''}`);

const brushClock = (t: number) => `${t >= 60 ? `${han(Math.floor(t / 60))}分` : ''}${han(Math.floor(t % 60))}秒`;
const clock = (t: number) => `${Math.floor(t / 60)} 分 ${String(Math.floor(t % 60)).padStart(2, '0')} 秒`;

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
  const told = new Set<string>();
  let hints = 0;
  const audio = createAudio();
  let awake: (() => void) | null = null;

  // ── 畫布 ──

  const area = root.clientWidth * root.clientHeight;
  const view = fitCanvas(root, { maxDpr: clamp(Math.sqrt(5.6e6 / Math.max(1, area)), 1, 2), onResize: () => resized() });
  view.canvas.setAttribute('aria-hidden', 'true');
  const ratio = () => view.canvas.width / view.width;
  const build = () => new Stage(makeLayout(view.width, view.height, desk.offsetHeight), ratio());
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

  const hold = () => {
    if (mode !== 'play' || held) return;
    held = true;
    root.classList.add('held');
    audio.stop();
    loop.pause();
  };
  const release = () => {
    if (!held) return;
    held = false;
    root.classList.remove('held');
    audio.start();
    loop.start();
  };

  const finish = () => {
    mode = 'over';
    root.dataset.mode = pilot ? 'demo' : `over ${core.winner === 0 ? 'won' : 'lost'}`;
    sayEl.classList.remove('on');
    awake?.();
    awake = null;
    if (pilot) {
      say(core.winner === 0 ? '示範到這裡。換人試試？' : '電腦也會輸。換人試試？', undefined, 7);
      return;
    }
    audio.stop();
    const won = core.winner === 0;
    if (won) {
      const old = saved.best[level];
      saved = { level, best: { ...saved.best, [level]: old ? Math.min(old, core.t) : core.t } };
      store.save(saved);
    }
    const { calls, stamped, grind } = core.armies[0];
    const told = calls.filter((c) => c.kind !== 'general' && c.t < core.t - 4);
    const right = told.filter((c) => c.answer === ANSWER[c.kind as Kind]);
    const missed = KINDS.map((k) => ({ k, n: told.filter((c) => c.kind === k && c.answer !== ANSWER[k]).length })).sort((a, b) => b.n - a.n)[0];
    const total = stamped.shield + stamped.bow + stamped.horse;
    $('.verdict').textContent = core.why === 'general' ? (won ? '斬將' : '將亡') : won ? '破城' : '城破';
    $('.tally').textContent = `${LEVEL_NAME[level]}，${clock(core.t)}。出兵 ${total} 隊，磨墨 ${grind} 次。`;
    let advice = `煙說了 ${told.length} 次，你對上 ${right.length} 次。`;
    if (!won) {
      if (missed.n >= 2) advice += `煙寫「${NAME[missed.k]}」的時候，有 ${missed.n} 次沒先出${NAME[ANSWER[missed.k]]}。`;
      else if (right.length * 2 < told.length) advice += '先看煙上的字，再蓋剋它的那方印。';
      else if (grind >= 3) advice += '墨磨得夠多，兵出得太少。';
      else advice += '煙看得懂，差在出手慢了一點。';
    } else if (level === 'wolf') advice += '沒有更強的對手了。';
    $('.advice').textContent = advice;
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
        if (e.fresh && e.smoke.kind !== 'general' && level === 'rookie' && mode !== 'demo') {
          const kind = e.smoke.kind;
          const known = core.armies[0].calls.at(-1);
          // 前幾次把該蓋的印晃給你看，之後自己看煙
          if (known?.by === e.smoke.by && !known.answer && hints < 5) {
            hints++;
            say(TELL[kind], `tell-${kind}`);
            for (const k of KINDS) seals[k].classList.toggle('hint', k === ANSWER[kind]);
          }
        }
        if (mine && e.smoke.count >= 3) say('煙很濃，後面不只一隊。抹一筆看看。', 'dense');
        if (mine && e.smoke.kind === 'general') say('對面主將親自來了。打倒他就贏。', 'foe-general');
        break;
      case 'charge':
        if (!reducedMotion()) loop.freeze(e.blocked ? 30 : 55);
        break;
      case 'ram':
        if (!reducedMotion()) loop.freeze(70);
        if (mine && e.side === 0) say('有一隊衝進城門了。城上的筆畫會變少。', 'rammed');
        break;
      case 'stamp':
        if (e.side === 0) for (const b of Object.values(seals)) b.classList.remove('hint');
        break;
      case 'grind':
        if (mine && e.side === 0 && !e.done) say('磨墨要八秒，這段時間蓋不了印。', 'grind');
        break;
      case 'fire':
        if (mine && e.side === 0) say('火不認人，自己人走進去也會燒。', 'fire');
        break;
      case 'dusk':
        if (mine) say('太陽斜了。守城的好處會一直變少。', 'dusk');
        break;
      case 'night':
        say('天黑了，兩邊主將都得出城。誰先倒誰輸。', undefined, 6);
        break;
      case 'over':
        loop.freeze(reducedMotion() ? 0 : 260);
        finish();
        break;
      default:
        break;
    }
  };

  /** 規則不必背，用得到的時候才提一句 */
  const coach = () => {
    if (mode !== 'play' || sayFor > 0) return;
    const a = core.armies[0];
    const look = core.look(0);
    if (core.front(0) > 540 && a.keep > 0) say('過橋了。壓著不退，對面就斷糧。', 'bridge');
    else if (core.front(1) > 540) say('他們過橋了，城裡斷糧。把人推回去。', 'starve');
    else if (a.red >= COST.fire && look.foes.filter((f) => f.p < 700).length >= 2) say('有朱砂。直接在他們身上劃一筆。', 'use-fire');
    else if (a.red >= COST.drum && look.own.filter((o) => o.fighting).length >= 3) say('把自己人圈起來，鼓就響了。', 'use-drum');
    else if (core.t > 14 && a.grind === 0 && a.ink >= INK.costs[0] && !look.foes.length) say('墨有剩。拿四滴去磨，以後來得快。', 'use-grind');
    else if (core.t > GENERAL_READY + 1 && a.general === 'home') say('主將披好甲了。他很能打，但他倒了就輸。', 'use-general');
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
        say('電腦先打給大家看。蓋任何一個印就換手。', undefined, 9);
      }
      if (opened) for (const o of foe.think(core.look(1), dt)) core.order(1, o);
      if (pilot) for (const o of pilot.think(core.look(0), dt)) core.order(0, o);
      core.step(dt);
      audio.tick(core, dt);
      const events = core.events.splice(0);
      for (const e of events) hear(e);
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
    onVisible: (visible) => visible || hold(),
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
    drops.forEach((el, i) => { const f = clamp(a.ink - i, 0, 1).toFixed(2); put(el, 'f', f, () => el.style.setProperty('--f', f)); });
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
    off(generalButton, a.general !== 'home' || wait > 0);
    const g = $('.general .cost');
    const gt = a.general === 'out' ? '出城了' : a.general === 'dead' ? '倒了' : wait > 0 ? '還在披甲' : '出城';
    const worn = $('.general .worn');
    const ready = clamp(core.t / GENERAL_READY, 0, 1).toFixed(2);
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
    else if (core.armies[0].busyUntil > core.t) say('還在磨墨，手沒空。');
    else say('墨乾了，等一滴。', undefined, 2);
  };
  const grind = () => {
    if (!command({ do: 'grind' }) && mode === 'play') {
      const cost = INK.costs[core.armies[0].grind];
      if (cost !== undefined && core.armies[0].busyUntil <= core.t) say(`磨墨要先攢${han(cost)}滴。`, undefined, 2.5);
    }
  };
  const ride = () => {
    if (!command({ do: 'general' }) && mode === 'play' && core.t < GENERAL_READY) say('主將還在披甲。', undefined, 2);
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
        say('看不到人，沒得燒。', undefined, 2.5);
        return;
      }
      at = spots.reduce((a, b) => (b.score > a.score ? b : a)).p;
    } else if (kind === 'drum') {
      const front = look.own.reduce((m, o) => Math.max(m, o.p), 0);
      if (!front) {
        audio.refuse();
        say('路上沒有自己人。', undefined, 2.5);
        return;
      }
      at = front - DRUM.radius * 0.4;
    } else at = Math.min(930, look.sight + SIGHT.scout * 0.8);
    if (!command({ do: kind, at }) && core.armies[0].red < COST[kind]) say('朱砂不足。', undefined, 2);
  };

  const brushes = $$<HTMLButtonElement>('[data-brush]');
  for (const k of KINDS) seals[k].addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); seals[k].focus({ preventScroll: true }); stamp(k); } });
  // 鍵盤（Enter／空白鍵）觸發的 click 沒有座標，滑鼠與手指已經在 pointerdown 處理過
  for (const k of KINDS) seals[k].addEventListener('click', (e) => { if (e.detail === 0) stamp(k); });
  grindButton.addEventListener('click', grind);
  generalButton.addEventListener('click', ride);
  for (const b of brushes) b.addEventListener('click', () => cast(b.dataset.brush as 'fire' | 'drum' | 'scout'));

  createKeys(
    { shield: ['Digit1', 'Numpad1'], bow: ['Digit2', 'Numpad2'], horse: ['Digit3', 'Numpad3'], grind: ['KeyQ'], fire: ['KeyA'], drum: ['KeyS'], scout: ['KeyD'], general: ['KeyF'], pause: ['KeyP', 'Escape'] },
    {
      press(action) {
        // 捲到下面看留言的時候，按鍵不該動到遊戲
        if (root.getBoundingClientRect().bottom < window.innerHeight * 0.4) return;
        if (action === 'pause') held ? release() : hold();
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
    say(next === 'wolf' ? '狼主看煙很快，也會騙人。' : next === 'veteran' ? '老將會放火，也會趁人磨墨的時候來。' : '新兵反應慢。慢慢看煙。');
  };
  const levels = $('.levels');
  for (const b of $$<HTMLButtonElement>('.levels button')) {
    b.addEventListener('click', () => {
      // 正在打的時候，點現在這一級是打開來選，不是重來
      const open = levels.classList.contains('open');
      levels.classList.toggle('open', !open);
      if (mode === 'play' && b.dataset.level === level) return;
      pickLevel(b.dataset.level as Level);
    });
  }
  $('.again').addEventListener('click', () => begin('play'));
  $('.resume').addEventListener('click', release);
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
    loop, sound,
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
