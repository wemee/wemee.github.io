/**
 * 把規則（core）、畫面（scene）、聲音和頁面上的按鈕接在一起。
 * 開場是機器人在示範；拿起任何一樣東西、點桌面或按鍵，就換人。
 */
import {
  best, createKeys, createLoop, createSpring, debug, fitCanvas, mountMuteButton, onDrag, read, reducedMotion,
  share, sound, write, type DragPoint,
} from '@/lib/kit';
import { paintIcon, type Look } from './art/icon';
import { FONT, RED } from './art/pen';
import { Scene, type Placement, type Ui } from './art/scene';
import { HEM } from './art/table';
import { createAudio } from './audio';
import { comboBot, demoTable, type Bot } from './bots';
import { ITEMS, ITEM_KINDS, RECIPES, RECIPE_IDS, makeLayout } from './config';
import { STEP, TowerDefense, type Refusal } from './core';
import { createScout, describePair } from './recipes';
import type { GameEvent, Item, ItemKind, Point, RecipeId } from './types';

const KEY = {
  best: 'wemee:tower-defense:best',
  recipes: 'wemee:tower-defense:recipes',
  learned: 'wemee:tower-defense:learned',
  /** 舊版的波數。難度完全不同，只拿來展示，不動它 */
  old: 'wemee.tower-defense.bestWave',
};
const WHY: Record<Refusal, string> = {
  edge: '超出桌子了', cake: '太靠近蛋糕', busy: '這裡有東西', gate: '別堵在門口',
  blocked: '要留一條路給牠們', coins: '零用錢不夠',
};
/** 第一次玩，東西一樣一樣來：清掉第幾波之後才拿出來 */
const ARRIVES: Partial<Record<ItemKind, number>> = { chili: 1, sugar: 2, fan: 3 };
const ARRIVAL_NOTE: Partial<Record<ItemKind, string>> = {
  chili: '辣椒上桌了，擺在醬油旁邊、牠們的路上', sugar: '方糖上桌了，旁邊放支電蚊拍試試', fan: '電風扇上桌了，辣椒擺旁邊，風會帶火',
};
const SPEEDS = [1, 2, 3];
type Grab = ItemKind | 'slipper';

export function mountTowerDefense(root: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-td="${name}"]`)!;
  const field = $('field');
  const tray = $('tray');
  const noteBtn = $<HTMLButtonElement>('wave');
  const noteBig = $('wave-big');
  const noteSmall = $('wave-small');
  const coinsEl = $('coins');
  const speedBtn = $<HTMLButtonElement>('speed');
  const pauseBtn = $<HTMLButtonElement>('pause');
  const pop = $('pop');
  const growBtn = $<HTMLButtonElement>('grow');
  const putBtn = $<HTMLButtonElement>('put');
  const hintEl = $('hint');
  const end = $('end');
  const slots = new Map<Grab, HTMLButtonElement>(
    [...tray.querySelectorAll<HTMLButtonElement>('[data-kind]')].map((b) => [b.dataset.kind as Grab, b]),
  );

  const learned = new Set(read<string[]>(KEY.learned, [], Array.isArray));
  const found = new Set(read<RecipeId[]>(KEY.recipes, [], Array.isArray).filter((id) => id in RECIPES));
  let veteran = best(KEY.best).value !== null;

  const view = fitCanvas($('stage'), { onResize: () => fit() });
  const scene = new Scene();
  const ui: Ui = { ghost: null, selected: 0, coach: null, fresh: new Set(), match: null, calm: reducedMotion(), known: found, taken: [] };
  let mode: 'demo' | 'play' = 'demo';
  let bot: Bot | null = null;
  let game!: TowerDefense;
  let place: Placement;
  let speed = 1;
  let paused = false;
  let slow = 0;
  let ticks = 0;
  /** 從桌邊點了一下拿在手上，等著再點一下放下 */
  let armed: Grab | null = null;
  let hintUntil = 0;
  let endShown = false;
  const purse = createSpring({ value: 1, hz: 4, damping: 0.4 });
  const audio = createAudio(() => game);
  const scout = createScout(found);

  // ── 尺寸 ──

  function fieldAspect() {
    return field.clientWidth / Math.max(field.clientHeight, 1);
  }
  function fit() {
    const stage = view.canvas.getBoundingClientRect();
    const box = field.getBoundingClientRect();
    if (!game) return;
    // 示範中改大小就重新擺一桌；玩到一半不動規則，只縮放
    if (mode === 'demo' && Math.abs(makeLayout(fieldAspect()).w - game.layout.w) > 4) startDemo();
    const { w, h } = game.layout;
    const scale = Math.min(box.width / w, box.height / h);
    const ox = box.left - stage.left + (box.width - w * scale) / 2;
    const oy = box.top - stage.top + (box.height - h * scale) / 2;
    // 桌布外面的木頭要寬到貼得下「下一波」的紙條；放不下就到螢幕邊為止
    const rim = {
      x: Math.max(Math.min(60, ox - 6) / scale, 12),
      top: Math.max(Math.min(32, oy - 26) / scale - (HEM - 2), 12),
    };
    place = { width: view.width, height: view.height, dpr: view.canvas.width / view.width, scale, ox, oy, rim };
    // 桌邊那一排跟桌子一樣寬，不管螢幕多寬
    root.style.setProperty('--side', `${Math.max(Math.round(ox - rim.x * scale), 0)}px`);
    scene.resize(game, place);
    paintIcons();
    ui.taken = covered();
    draw(1, 0);
  }
  /** 頁面上的紙條和按鈕蓋住桌子的哪些地方 */
  function covered() {
    const stage = view.canvas.getBoundingClientRect();
    return [noteBtn, pop].filter((el) => el.offsetWidth).map((el) => {
      const r = el.getBoundingClientRect();
      const at = toWorld({ x: r.left - stage.left, y: r.top - stage.top });
      return { x: at.x, y: at.y, width: r.width / place.scale, height: r.height / place.scale };
    });
  }
  const toWorld = (p: Point): Point => ({ x: (p.x - place.ox) / place.scale, y: (p.y - place.oy) / place.scale });
  const toCss = (p: Point): Point => ({ x: p.x * place.scale + place.ox, y: p.y * place.scale + place.oy });

  // ── 開局、結束 ──

  function startDemo() {
    mode = 'demo';
    root.dataset.mode = 'demo';
    ticks = 0;
    ({ game, bot } = demoTable(makeLayout(fieldAspect())));
    scene.reset();
    paint();
  }

  function startGame() {
    const old = game;
    mode = 'play';
    root.dataset.mode = 'play';
    bot = null;
    ticks = 0;
    slow = 0;
    endShown = false;
    end.hidden = true;
    select(0);
    game = new TowerDefense({ aspect: fieldAspect(), seed: `${Date.now()}` });
    scene.reset();
    if (old && old.phase !== 'over') scene.scatter(old);
    if (Math.abs(old.layout.w - game.layout.w) > 1 || old.phase === 'over') fit();
    setPaused(false);
    coach();
    paint();
    if (!ui.coach) hint('先擺點東西，牠們等你擺好才來');
  }

  function finish() {
    const score = game.wave;
    const { value, isNew } = best(KEY.best, score);
    const old = Number(localStorageNumber(KEY.old));
    veteran = true;
    learn('basics');
    $('end-wave').textContent = String(score);
    $('end-best').textContent = isNew ? '新紀錄' : `最佳 ${value} 波`;
    $('end-best').toggleAttribute('data-new', isNew);
    $('end-chain').textContent = String(game.stats.bestChain);
    $('end-kills').textContent = String(game.stats.kills);
    $('end-saved').textContent = String(game.stats.rescued);
    const oldEl = $('end-old');
    oldEl.hidden = !(old > 0);
    oldEl.textContent = `舊版防線的紀錄是第 ${old} 波。規則全換了，不能比，留著當紀念。`;
    const missing = RECIPE_IDS.find((id) => !found.has(id));
    $('end-tip').textContent = missing
      ? `還沒湊到：${describePair(missing)}`
      : '六道菜都湊過了，剩下的是手氣。';
    end.hidden = false;
    endShown = true;
    // 用鍵盤玩的人可以直接按再來一次
    $<HTMLButtonElement>('again').focus({ preventScroll: true });
  }

  // ── 教學：只在該做那件事的時候出現 ──

  function coach() {
    ui.coach = null;
    // 只教第一波；不照著擺的人有自己的想法，別整局掛在桌上
    if (mode !== 'play' || learned.has('basics') || game.wave > (game.phase === 'wave' ? 1 : 0)) return;
    const kinds = game.items.map((i) => i.kind);
    const trail = game.nav.trail(0, game.layout.gates[0], 10, game.layout.plate);
    const mid = trail[Math.floor(trail.length * 0.56)];
    const spot = (kind: ItemKind, near: Point): Point => {
      for (let r = 0; r < 90; r += 6) {
        for (let k = 0; k < 12; k++) {
          const p = { x: near.x + Math.cos((k * Math.PI) / 6 + 1.2) * r, y: near.y + Math.sin((k * Math.PI) / 6 + 1.2) * r };
          if (!game.refuse(kind, p.x, p.y)) return p;
        }
      }
      return near;
    };
    const from = (kind: ItemKind) => {
      const b = slots.get(kind)!.getBoundingClientRect();
      const s = view.canvas.getBoundingClientRect();
      return toWorld({ x: b.left - s.left + b.width / 2, y: b.top - s.top + b.height / 2 });
    };
    if (!kinds.includes('soy')) {
      ui.coach = { kind: 'soy', from: from('soy'), to: spot('soy', mid), text: '拖到牠們的路上' };
    } else if (!kinds.includes('zapper')) {
      const soy = game.items.find((i) => i.kind === 'soy')!;
      ui.coach = { kind: 'zapper', from: from('zapper'), to: spot('zapper', { x: soy.x + 14, y: soy.y + 44 }), text: '電蚊拍放在旁邊' };
      if (game.wave === 0) game.countdown = Math.max(game.countdown, 25);
    } else {
      learn('basics');
      if (game.wave === 0) game.countdown = Math.min(game.countdown, 2.5);
      hint('等牠們踩進去');
    }
  }
  function learn(what: string): boolean {
    if (learned.has(what)) return false;
    learned.add(what);
    write(KEY.learned, [...learned]);
    return true;
  }
  /** 每個提示一個瀏覽器只講一次 */
  function teach(what: string, text: string, seconds = 5) {
    if (mode === 'play' && learn(what)) hint(text, seconds);
  }
  function hint(text: string, seconds = 4) {
    // 手機放不下一行時折在標點後面，不把「醬油」拆成兩行
    hintEl.replaceChildren(...text.split(/(?<=[，。])/).map((part) => Object.assign(document.createElement('span'), { textContent: part })));
    hintEl.dataset.on = '';
    hintUntil = performance.now() + seconds * 1000;
  }

  const available = (kind: ItemKind) => veteran || game.wave > (ARRIVES[kind] ?? 0) || (game.phase === 'break' && game.wave >= (ARRIVES[kind] ?? 0));

  // ── 事件 ──

  function handle(events: GameEvent[]) {
    for (const e of events) {
      if (e.type === 'recipe' && mode === 'play' && !found.has(e.id)) {
        found.add(e.id);
        ui.fresh.add(e.id);
        write(KEY.recipes, [...found]);
        paintRecipes();
        hint(`${RECIPES[e.id].name}：${RECIPES[e.id].say}`, 4.5);
      }
      scene.event(e, game, ui);
      if (mode === 'play') audio.event(e);
      if (e.type === 'live') spotlight(e.total);
      if (mode !== 'play') continue;
      if (['place', 'sell', 'wave', 'clear', 'over'].includes(e.type)) coach();
      if (e.type === 'drop') teach('crumb', '蛋糕屑掉在桌上了，點一下放回去');
      else if (e.type === 'fall') teach('fall', '螞蟻摔不死，等一下會戴安全帽爬上來', 6);
      else if (e.type === 'guest' && e.kind === 'hand') teach('hand', '有人想偷吃，點他的手背打回去', 6);
      else if (e.type === 'guest' && e.kind === 'roach') {
        learn('roach');
        hint('蟑螂！藍白拖給你，拖過去打', 6);
      } else if (e.type === 'guest' && e.kind === 'gecko') teach('gecko', '壁虎來幫忙。牠吃掉的，阿嬤不付錢', 6);
      else if (e.type === 'clear') {
        const news = ITEM_KINDS.find((k) => ARRIVES[k] === e.n);
        if (!veteran && news) {
          hint(ARRIVAL_NOTE[news]!, 6);
          slots.get(news)!.animate([{ transform: 'translateY(60px)', opacity: 0 }, { transform: 'translateY(-10px)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
        } else if (game.items.some((i) => (game.upgradeCost(i) ?? Infinity) <= game.coins)) teach('grow', '點桌上的東西可以加大，也可以拖去別的地方', 6);
      } else if (e.type === 'over') {
        select(0);
        cancel();
        root.dataset.mode = 'over';
        delete hintEl.dataset.on;
      }
    }
  }

  /** 大連鎖才暗燈放慢。太常慢會煩，所以要隔一陣子，除非這次真的很大 */
  let litAt = -Infinity;
  function spotlight(total: number) {
    const gap = (performance.now() - litAt) / 1000;
    if (total < 5 || gap < (total >= 12 ? 3 : 9)) return;
    litAt = performance.now();
    scene.dusk = 1;
    if (!ui.calm) slow = 0.55;
  }

  // ── 迴圈 ──

  const loop = createLoop({
    element: view.canvas,
    update(dt) {
      if (bot && ticks % 30 === 0 && (mode === 'play' || ticks > 60 * 4)) {
        bot.think(game);
        // 示範不用演到底，太長就從頭
        if (mode === 'demo' && (game.phase === 'over' || game.wave > 7)) return startDemo();
      }
      ticks++;
      game.step(STEP);
      handle(game.drain());
      scene.update(dt, game);
      if (mode === 'play') audio.follow(dt);
      if (mode === 'play' && scene.overAge > 3 && !endShown) finish();
    },
    render(alpha, frame) {
      // 暫停時也可以擺東西，事件要在這裡收
      handle(game.drain());
      if (slow > 0) slow -= frame;
      loop.timeScale = paused ? 0 : speed * (slow > 0 ? 0.42 : 1);
      if (game.phase === 'over') loop.timeScale = 1;
      steer(frame);
      const g = ui.ghost;
      const match = scout(game, g?.ok && g.kind !== 'slipper' && !ui.coach ? { ...g, kind: g.kind } : null);
      if (match && match.id !== ui.match?.id) audio.match();
      ui.match = match;
      if (scene.overAge < 0 || !endShown || !ui.calm) draw(paused ? 1 : alpha, frame);
      paint(frame);
    },
    onVisible: (visible) => {
      if (!visible && mode === 'play' && game.phase !== 'over') setPaused(true);
    },
  });
  function draw(alpha: number, frame: number) {
    if (place) scene.draw(view.ctx, game, alpha, frame, ui);
  }

  // ── 頁面上的字和按鈕 ──

  let shown = '';
  let popShown = '';
  let lastCoins = -1;
  function paint(frame = 0) {
    const calling = game.phase === 'break';
    const big = mode === 'demo' ? '換你守' : paused ? '暫停中' : calling ? `第 ${game.wave + 1} 波` : `第 ${game.wave} 波`;
    const small = mode === 'demo' ? '從第 1 波開始'
      : paused ? '點這裡繼續'
      : calling ? (game.waiting ? '擺好就來' : `${Math.max(Math.ceil(game.countdown), 1)} 秒後`)
      : `還有 ${game.antsLeft} 隻`;
    const coins = game.coins;
    const state = [big, small, coins, game.slippers, armed, speed, paused, mode, game.wave, game.phase].join('|');
    if (state !== shown) {
      shown = state;
      noteBig.textContent = big;
      noteSmall.textContent = small;
      noteBtn.disabled = mode === 'play' && !calling && !paused;
      noteBtn.toggleAttribute('data-call', mode === 'play' && calling && !paused && !game.waiting);
      coinsEl.textContent = String(coins);
      if (lastCoins >= 0 && coins !== lastCoins) purse.kick(coins > lastCoins ? 3 : -2);
      lastCoins = coins;
      speedBtn.textContent = `×${speed}`;
      speedBtn.setAttribute('aria-label', `速度 ${speed} 倍`);
      pauseBtn.setAttribute('aria-pressed', String(paused));
      for (const [kind, b] of slots) {
        if (kind === 'slipper') {
          b.hidden = game.slippers < 1 || mode === 'demo';
          b.querySelector('b')!.textContent = game.slippers > 1 ? `×${game.slippers}` : '免費';
        } else {
          const cost = ITEMS[kind].tiers[0].cost;
          const later = mode === 'play' && !available(kind);
          if (b.classList.contains('later') !== later) {
            b.classList.toggle('later', later);
            icon(b.querySelector('canvas')!, kind, later ? 'shape' : 'full');
          }
          b.classList.toggle('poor', mode === 'play' && coins < cost);
        }
        b.setAttribute('aria-pressed', String(armed === kind));
      }
      tray.dataset.count = String([...slots.values()].filter((b) => !b.hidden).length);
    }
    purse.update(frame);
    coinsEl.style.transform = ui.calm ? '' : `scale(${purse.value.toFixed(3)})`;
    if (hintUntil && performance.now() > hintUntil) {
      hintUntil = 0;
      delete hintEl.dataset.on;
    }
    const item = ui.selected ? game.item(ui.selected) : undefined;
    pop.hidden = !item || !!ui.ghost;
    if (item && !ui.ghost) {
      const cost = game.upgradeCost(item);
      growBtn.disabled = cost === null || coins < cost;
      growBtn.textContent = cost === null ? '最大了' : `加大 ${cost} 元`;
      putBtn.textContent = `收走 +${game.sellValue(item)} 元`;
      const p = toCss({ x: item.x, y: item.y });
      const half = pop.offsetWidth / 2 + 8;
      const above = p.y - 74 * place.scale - pop.offsetHeight;
      const y = above > 100 ? above : p.y + 40 * place.scale;
      pop.style.transform = `translate(${Math.round(Math.min(Math.max(p.x, half), view.width - half) - half + 8)}px, ${Math.round(y)}px)`;
    }
    const now = `${shown}|${pop.hidden ? '' : pop.style.transform + growBtn.textContent}`;
    if (place && now !== popShown) {
      popShown = now;
      ui.taken = covered();
    }
  }

  function setPaused(on: boolean) {
    paused = on;
    if (on) {
      audio.music.stop();
      hint('停在這裡，還是可以擺東西', 3);
    } else audio.music.start();
  }

  // ── 拿東西、放東西 ──

  function select(id: number) {
    ui.selected = id;
  }
  function ghostAt(kind: Grab, p: Point, item?: Item) {
    if (kind === 'slipper') {
      ui.ghost = { kind, x: p.x, y: p.y, ok: true, why: '', level: 0, angle: 0 };
      return;
    }
    const why = game.refuse(kind, p.x, p.y, item?.id ?? 0);
    const { cake } = game.layout;
    ui.ghost = {
      kind, x: p.x, y: p.y, ok: !why, why: why && inside(p) ? WHY[why] : '',
      level: item?.level ?? 0, angle: Math.atan2(p.y - cake.y, p.x - cake.x), id: item?.id,
      nav: why ? undefined : game.preview(kind, p.x, p.y, item?.id),
    };
  }
  const inside = (p: Point) => p.x > -30 && p.y > -30 && p.x < game.layout.w + 30 && p.y < game.layout.h + 14;
  /** 手指會擋住東西，往上提一點 */
  const lifted = (p: DragPoint): Point => toWorld({ x: p.x, y: p.y - (p.event.pointerType === 'touch' ? 54 : 0) });

  function drop() {
    const g = ui.ghost;
    ui.ghost = null;
    if (!g) return false;
    if (!inside(g)) return false;
    if (g.kind === 'slipper') return game.slam(g.x, g.y);
    if (g.id) {
      if (game.move(g.id, g.x, g.y)) return true;
    } else if (g.ok && game.place(g.kind, g.x, g.y)) return true;
    audio.nope();
    scene.say(g.why || '這裡不行', g.x, g.y - 40, game, { size: 22, color: RED });
    return false;
  }
  function cancel() {
    armed = null;
    ui.ghost = null;
  }
  /** 拿不拿得起來；不行就搖一搖 */
  function canTake(kind: Grab): boolean {
    if (mode === 'demo') startGame();
    if (game.phase === 'over') return false;
    if (kind === 'slipper') return game.slippers > 0;
    if (available(kind) && game.coins >= ITEMS[kind].tiers[0].cost) return true;
    audio.nope();
    slots.get(kind)!.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], 220);
    hint(available(kind) ? `還差 ${ITEMS[kind].tiers[0].cost - game.coins} 元，打螞蟻賺` : `再撐一下，${ITEMS[kind].name}等等就來`, 2.5);
    return false;
  }

  const moved = (p: DragPoint) => Math.hypot(p.x - p.startX, p.y - p.startY) > 9;
  for (const [kind, button] of slots) {
    let dragging = false;
    onDrag(button, {
      point: view.point,
      start() {
        dragging = false;
        select(0);
        if (!canTake(kind)) return false;
        audio.pick();
        describe(kind);
      },
      move(p) {
        if (!dragging && !moved(p)) return;
        dragging = true;
        armed = null;
        ghostAt(kind, lifted(p));
      },
      end(p, cancelled) {
        if (cancelled) return cancel();
        if (dragging) drop();
        else if (armed === kind) cancel();
        else arm(kind);
      },
    });
    button.addEventListener('pointerenter', (event) => event.pointerType === 'mouse' && !event.buttons && !armed && describe(kind));
    // 用鍵盤走到按鈕上按 Enter
    button.addEventListener('click', (event) => {
      if (event.detail === 0 && canTake(kind)) arm(kind);
    });
  }
  const describe = (kind: Grab) =>
    hint(kind === 'slipper' ? '藍白拖：瞄準蟑螂，別打到蛋糕' : `${ITEMS[kind].name}：${ITEMS[kind].hint}`, 3.5);
  function arm(kind: Grab) {
    armed = kind;
    select(0);
    const trail = game.nav.trail(0, game.layout.gates[game.activeGates()[0]], 10, game.layout.plate);
    ghostAt(kind, cursor ?? trail[Math.floor(trail.length * 0.55)]);
    if (learn('arm')) hint('點桌上放下，再點一次桌邊的就收回去', 3.5);
    else describe(kind);
  }
  let cursor: Point | null = null;

  // ── 桌面上的手指 ──

  let holding: Item | null = null;
  let carrying = false;
  const reach = () => Math.max(26, 26 / place.scale);
  function touch(p: Point): boolean {
    return game.slap(p.x, p.y) || game.rescue(p.x, p.y, reach());
  }
  onDrag(view.canvas, {
    point: view.point,
    // 沒開始、結束、暫停時點空白處不攔，手機才捲得動頁面
    start(p) {
      if (mode === 'demo' || game.phase === 'over') return false;
      const at = toWorld(p);
      carrying = false;
      holding = null;
      if (armed) {
        ghostAt(armed, lifted(p));
        return true;
      }
      if (touch(at)) return true;
      let d = Infinity;
      for (const item of game.items) {
        // 東西是站著的，點到上半身也算
        const near = Math.min(Math.hypot(item.x - at.x, item.y - at.y), Math.hypot(item.x - at.x, item.y - 20 - at.y));
        if (near < Math.max(ITEMS[item.kind].body + 10, 22 / place.scale) && near < d) {
          d = near;
          holding = item;
        }
      }
      if (!holding) select(0);
      return !!holding || !paused;
    },
    move(p) {
      if (game.phase === 'over') return;
      if (armed) return ghostAt(armed, lifted(p));
      if (!holding) {
        game.rescue(toWorld(p).x, toWorld(p).y, reach());
        return;
      }
      if (!carrying && !moved(p)) return;
      if (!carrying) audio.pick();
      carrying = true;
      select(0);
      ghostAt(holding.kind, lifted(p), holding);
    },
    end(p, cancelled) {
      if (armed) {
        const kind = armed;
        cursor = lifted(p);
        if (cancelled || drop()) armed = null;
        else ghostAt(kind, cursor);
        return;
      }
      if (!holding) return;
      if (!carrying) select(ui.selected === holding.id ? 0 : holding.id);
      else if (cancelled) ui.ghost = null;
      else if (toWorld(p).y > game.layout.h + 14) {
        ui.ghost = null;
        game.sell(holding.id);
      } else drop();
      holding = null;
    },
  });
  view.canvas.addEventListener('click', () => mode === 'demo' && startGame());
  view.canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || event.buttons) return;
    const at = toWorld(view.point(event));
    cursor = at;
    if (armed) ghostAt(armed, at);
    const over = mode === 'play' && game.items.some((i) => Math.hypot(i.x - at.x, i.y - 12 - at.y) < 30);
    view.canvas.style.cursor = armed ? 'none' : over ? 'grab' : mode === 'demo' || game.crumbs.some((c) => Math.hypot(c.x - at.x, c.y - at.y) < reach()) || game.hand ? 'pointer' : 'default';
  });

  // ── 鍵盤 ──

  const keys = createKeys(
    {
      soy: ['Digit1', 'Numpad1'], zapper: ['Digit2', 'Numpad2'], salt: ['Digit3', 'Numpad3'], chili: ['Digit4', 'Numpad4'],
      sugar: ['Digit5', 'Numpad5'], fan: ['Digit6', 'Numpad6'], slipper: ['Digit7', 'Numpad7'],
      left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
      ok: ['Enter', 'NumpadEnter'], cancel: ['Escape'], pause: ['Space'], next: ['KeyN'], speed: ['KeyF'],
      grow: ['KeyU'], sell: ['KeyX'], cycle: ['KeyQ'], hand: ['KeyG'],
    },
    {
      press(action) {
        if (!onScreen()) return;
        if (action === 'ok' && !armed && document.activeElement instanceof HTMLButtonElement) return;
        if (slots.has(action as Grab)) {
          if (canTake(action as Grab)) arm(action as Grab);
          return;
        }
        if (mode === 'demo') {
          if (action === 'ok' || action === 'pause' || action === 'next') startGame();
          return;
        }
        if (action === 'ok') {
          if (!armed) return;
          const g = ui.ghost;
          if (g) cursor = { x: g.x, y: g.y };
          if (drop()) armed = null;
          else if (cursor) ghostAt(armed, cursor);
        } else if (action === 'cancel') {
          cancel();
          select(0);
        } else if (action === 'pause') setPaused(!paused);
        else if (action === 'next') game.callWave();
        else if (action === 'speed') nextSpeed();
        else if (action === 'grow') game.upgrade(ui.selected);
        else if (action === 'sell') {
          game.sell(ui.selected);
          select(0);
        } else if (action === 'cycle') {
          const i = game.items.findIndex((o) => o.id === ui.selected);
          select(game.items[(i + 1) % game.items.length]?.id ?? 0);
        } else if (action === 'hand') {
          const h = game.hand;
          const c = game.crumbs[0];
          if (h && h.state !== 'warn') game.slap(h.x, h.y);
          else if (c) game.rescue(c.x, c.y);
        }
      },
    },
  );
  /** 捲到下面看留言時，方向鍵要留給捲動 */
  const onScreen = () => root.getBoundingClientRect().bottom > innerHeight * 0.5;
  const watch = () => (keys.enabled = onScreen());
  addEventListener('scroll', watch, { passive: true });
  function steer(frame: number) {
    if (!armed || !ui.ghost) return;
    const dx = keys.axis('left', 'right');
    const dy = keys.axis('up', 'down');
    if (!dx && !dy) return;
    const { w, h } = game.layout;
    const p = { x: ui.ghost.x + dx * 260 * frame, y: ui.ghost.y + dy * 260 * frame };
    ghostAt(armed, { x: Math.min(Math.max(p.x, 0), w), y: Math.min(Math.max(p.y, 0), h) });
  }

  // ── 按鈕 ──

  const nextSpeed = () => (speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]);
  noteBtn.addEventListener('click', () => (mode === 'demo' ? startGame() : paused ? setPaused(false) : game.callWave()));
  speedBtn.addEventListener('click', () => (mode === 'demo' ? startGame() : nextSpeed()));
  pauseBtn.addEventListener('click', () => (mode === 'demo' ? startGame() : setPaused(!paused)));
  growBtn.addEventListener('click', () => game.upgrade(ui.selected));
  putBtn.addEventListener('click', () => {
    game.sell(ui.selected);
    select(0);
  });
  $('again').addEventListener('click', startGame);
  $('share').addEventListener('click', async (event) => {
    const chain = game.stats.bestChain;
    const text = `我的蛋糕撐了 ${game.wave} 波才被螞蟻搬光${chain > 5 ? `，最多一口氣解決 ${chain} 隻` : ''}。`;
    const result = await share({ text, url: location.origin + location.pathname });
    if (result === 'copied') (event.target as HTMLElement).textContent = '複製好了';
  });
  mountMuteButton($<HTMLButtonElement>('mute'));

  // ── 小圖 ──

  function paintIcons() {
    for (const c of root.parentElement!.querySelectorAll<HTMLCanvasElement>('canvas[data-icon]')) {
      const card = c.closest('[data-recipe]');
      icon(c, c.dataset.icon as Grab, card && !card.hasAttribute('data-found') ? 'outline' : c.closest('.later') ? 'shape' : 'full');
    }
  }
  function paintRecipes() {
    const box = document.querySelector('[data-td="recipes"]');
    box?.querySelectorAll<HTMLElement>('[data-recipe]').forEach((card) => card.toggleAttribute('data-found', found.has(card.dataset.recipe as RecipeId)));
    const n = document.querySelector('[data-td="recipe-count"]');
    if (n) n.textContent = `${found.size}／${RECIPE_IDS.length}`;
    paintIcons();
  }

  // ── 開張 ──

  paintRecipes();
  startDemo();
  fit();
  loop.start();
  // 桌布上的字和標籤要等字體到了才會對，到了再重畫一次底圖
  const words = `防線連鎖珍奶鹽謝謝招待倒了牠飛了噢啪那是蛋糕沒打到少一口拖路上電蚊拍放在旁邊0123456789+！？${Object.values(WHY).join('')}${RECIPE_IDS.map((id) => RECIPES[id].name).join('')}`;
  document.fonts?.load(`40px ${FONT.split(',')[0]}`, words).then(() => {
    fit();
    paintIcons();
  }).catch(() => {});

  debug({
    loop, scene, ui, sound,
    get game() { return game; },
    start: startGame,
    coins: (n: number) => (game.coins += n),
    /** 直接跳到第 n 波之前 */
    skipTo: (n: number) => {
      game.ants = [];
      (game as any).spawns = [];
      game.phase = 'break';
      game.wave = n - 1;
      game.countdown = 5;
      game.waiting = false;
    },
    invite: (kind: 'hand' | 'roach' | 'gecko') => game.invite(kind),
    lose: () => {
      for (const a of game.ants) a.carry = [];
      game.crumbs = [];
      for (const p of game.cake) p.state = 'gone';
      (game as any).checkOver();
    },
    /** 讓機器人替你玩 */
    auto: () => (bot = comboBot({ seed: 1 })),
  });
}

function localStorageNumber(key: string): number {
  return read<number>(key, 0, Number.isFinite);
}

/** canvas 比看起來的大，影子才不會在旁邊被切掉 */
function icon(canvas: HTMLCanvasElement, kind: Grab, look: Look) {
  const w = canvas.clientWidth || 126;
  const h = canvas.clientHeight || 84;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  paintIcon(canvas.getContext('2d')!, kind, look);
}
