/**
 * 《我看看就好》的導演：規則（TastingCore）跑、畫面（view）畫、貼紙（hud）貼，這裡決定什麼時候演什麼。
 * 演出全部寫成 act.ts 的劇本，點一下就跳到那一段的結尾，所以每一段劇本的最後一行都要是「演完的樣子」。
 */
import { best, createKeys, createLoop, debug, damp, onGesture, read, reducedMotion, write, type Direction } from '@/lib/kit';
import { Act } from './act';
import { createCustomer, HABITS, type Customer } from './customer';
import { createHud } from './hud';
import { CLERKS, gridOf } from './maps';
import { createOffice } from './office';
import { createSlip } from './slip';
import { newLedger, note, type Ledger } from './receipt';
import { BACK, CloseCall, cutTape, lineAt, playTime, type Tape } from './replay';
import { TICKS } from './rules';
import { createSound, type CueName } from './sound';
import { Talk } from './talk';
import { TastingCore, type Duty } from './TastingCore';
import { STEP, type ClerkId, type Dir, type GameEvent, type Look, type PlayFrame, type TrickId } from './types';
import { createView } from './view';
import * as W from './words';

/** demo 自己演、play 你在玩、slip 看收據、brief 早會、duty 看店員抓人、done 看成績 */
export type Mode = 'demo' | 'play' | 'slip' | 'brief' | 'duty' | 'done';
const DIR: Record<Direction, Dir> = { up: 0, left: 1, down: 2, right: 3 };
/** 自己演的這一局還很新、身邊也沒人的時候，直接把身體交給你，不重來 */
const FRESH = 20 * TICKS;
/** 開場演的這幾局挑過：三秒撿到折價券喊殺價，十秒左右成交，一分鐘內不會被攔 */
const OPENING = [150, 327, 382, 399, 413];
const SAFE = 4;
/** 看穿熄燈、開燈各要幾秒。xray 走到 0.75 是第五排燈，要剛好是聲音的第五下（0.56 秒） */
const DIM = 0.747;
const LIT = 0.5;
/** 拿到一招時的慢動作 */
const HUSH = 0.28;

export function startTasting(stage: HTMLElement): void {
  const still = reducedMotion();
  const view = createView(stage.querySelector<HTMLElement>('[data-view]')!);
  const sound = createSound();
  const hud = createHud(stage);
  const talk = new Talk(stage.querySelector<HTMLElement>('[data-talks]')!, view);
  const { el } = hud;

  let mode: Mode = 'demo';
  let core: TastingCore;
  let pilot: Customer | null = null;
  let before: PlayFrame;
  let now: PlayFrame;
  /** 這條命從站好到現在的每一步，重播用 */
  let log: PlayFrame[] = [];
  let book: Ledger = newLedger();
  /** 這一層最驚險的一次。看穿還沒交給他之前才記 */
  let close = new CloseCall();

  const look: Look = { xray: 0, focus: null, only: null };
  /** 看穿要亮到哪 */
  let dim = 0;
  /** 看穿的開關是你的：第一次被攔下之後才有 */
  let known = read('tasting:seen', false, (v) => typeof v === 'boolean');
  let see = known;
  /** 去當樓管之前，玩家自己把看穿開著還是關著 */
  let mine: boolean | null = null;
  const got = new Set<TrickId>(read<TrickId[]>('tasting:tricks', [], Array.isArray).filter((t) => W.TRICKS.includes(t)));

  /** 演出時規則停著 */
  let held = true;
  let act: Act | null = null;
  let scene = '';
  let running: Promise<void> = Promise.resolve();
  let tape: { at: number; reel: Tape } | null = null;
  /** 下一幀畫的是另一個時間：直接到位，不要滑過去 */
  let jump = false;
  let lastTape: Tape | null = null;
  /** 驗收用的倍速 */
  let pace = 1;
  let paused = false;

  /* ---------- 輸入 ---------- */

  let steer: Dir | null = null;
  /** 手指或按鍵還按著：一直記得要轉，轉到為止 */
  let holding = false;
  const pressed: Dir[] = [];

  function go(dir: Dir): void {
    if (paused) resume();
    if (mode === 'demo') return takeOver(dir);
    if (mode !== 'play') return;
    steer = dir;
    // 被攔下的那一下讓人看清楚，之後急著跑的人可以直接跑；看穿的重播不會被亂按跳掉
    if (act && scene === 'caught' && act.age > 0.7) act.skip();
  }
  function tap(): void {
    if (paused) return resume();
    if (mode === 'demo') return takeOver(null);
    if (act && act.age > 0.35) act.skip();
  }

  const keys = createKeys(
    { up: ['ArrowUp', 'KeyW'], left: ['ArrowLeft', 'KeyA'], down: ['ArrowDown', 'KeyS'], right: ['ArrowRight', 'KeyD'], see: ['Space'], skip: ['Enter', 'Escape'], pause: ['KeyP'], fast: ['KeyF'] },
    {
      press(a) {
        if (a === 'see') return act && scene !== 'trick' ? tap() : mode === 'demo' ? takeOver(null) : flip();
        if (a === 'skip') return tap();
        if (a === 'pause') return paused ? resume() : pause();
        if (a === 'fast') return rush(true);
        pressed.push(DIR[a]);
        holding = true;
        go(DIR[a]);
      },
      release(a) {
        if (a === 'fast') return rush(false);
        if (!(a in DIR)) return;
        pressed.splice(pressed.indexOf(DIR[a as Direction]), 1);
        if (pressed.length) steer = pressed[pressed.length - 1];
        else holding = false;
      },
    },
  );
  onGesture(view.canvas, {
    continuous: true,
    distance: 20,
    start() {
      // 點過貼紙之後焦點還在上面，空白鍵會按到它
      (document.activeElement as HTMLElement | null)?.blur();
      holding = true;
    },
    swipe: (d) => go(DIR[d]),
    tap,
    end: () => (holding = pressed.length > 0),
  });

  /* ---------- 演出 ---------- */

  /** 推近看一格；靠牆時往場中間拉一點，不要拍到一半是店外 */
  function zoom(x: number, y: number, times: number): void {
    if (still) return;
    const wide = stage.clientWidth > stage.clientHeight;
    const [mx, my] = wide ? [5, 5] : [3.6, 6];
    look.focus = { x: Math.min(18 - mx, Math.max(mx, x)), y: Math.min(20 - my, Math.max(my, y)), zoom: times };
  }

  const later = new Map<string, { left: number; run: () => void }>();
  /** 過幾秒做一件事；同名的會蓋掉前一個 */
  const after = (name: string, seconds: number, run: () => void) => later.set(name, { left: seconds, run });

  function perform(script: (a: Act) => Promise<void>): Promise<void> {
    const mine = (act = new Act());
    held = true;
    hear();
    return (running = script(mine).finally(() => {
      if (act !== mine) return;
      act = null;
      scene = '';
      el.skip.hidden = true;
    }));
  }
  /** 換地方之前先把正在演的收乾淨 */
  async function settle(): Promise<void> {
    resume();
    while (act) {
      act.rush();
      await running;
    }
    later.clear();
    talk.clear();
    hud.say(null);
    look.only = look.focus = null;
    loop.timeScale = pace;
    steer = null;
  }
  const open = (a: Act, name: string) => {
    a.scene();
    scene = name;
  };
  const cue = (name: CueName) => mode !== 'demo' && sound.cue(name);
  let song: Parameters<typeof sound.scene>[0] = null;
  function music(next: typeof song): void {
    song = next;
    if (!paused) sound.scene(next);
  }

  function setMode(next: Mode): void {
    // 換了地方，上一段的暫停、快轉、字幕都不要帶過來
    resume();
    rush(false);
    later.delete('say');
    hud.say(null);
    mode = next;
    stage.dataset.mode = next;
    const playing = next === 'play';
    el.see.hidden = !(next === 'duty' || (known && playing));
    el.tricks.hidden = !(known && playing);
    el.duty.hidden = !(known && playing);
    el.fast.hidden = el.quit.hidden = next !== 'duty';
    el.what.hidden = true;
    arrange();
    listen();
    if (!onStage) pause();
  }

  /* ---------- 擺場 ---------- */

  /** 手機直的、桌機橫的，介面各佔掉哪裡 */
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  let goal = { ...inset };
  /** 橫著拿的手機太矮，字幕疊在下面會蓋掉半個場子：重播時字幕靠左、場子靠右（樣式在 tasting.css 同一個高度） */
  let flat = false;
  function arrange(cut = false): void {
    const wide = stage.clientWidth > stage.clientHeight * 1.05;
    const title = mode === 'demo';
    const reel = 'reel' in stage.dataset;
    flat = wide && innerHeight <= 500;
    // 桌機的貼紙貼在兩側；兩側放得下就讓場子大一點，放不下才讓出上下
    const roomy = (stage.clientWidth - (stage.clientHeight - 56) * 1.1) / 2 > 290;
    goal = reel && flat
      ? { top: 8, right: 0, bottom: 8, left: stage.clientWidth * 0.42 }
      : wide
      ? { top: reel ? 64 : title || roomy ? 12 : 56, right: 0, bottom: title ? 10 : reel && stage.clientHeight > 420 ? 150 : roomy ? 34 : 80, left: title ? Math.min(stage.clientWidth >= 1600 ? 560 : 470, stage.clientWidth * 0.34) : 0 }
      : { top: title ? Math.min(210, stage.clientHeight * 0.26) : 64, right: 0, bottom: title ? 84 : 150, left: 0 };
    talk.inset = { top: wide ? 8 : 60, bottom: wide ? 8 : 130 };
    if (cut || still) {
      Object.assign(inset, goal);
      view.frame(inset);
    }
  }
  function slide(dt: number): void {
    let moved = 0;
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const next = Math.abs(goal[side] - inset[side]) < 0.5 ? goal[side] : damp(inset[side], goal[side], 7, dt);
      moved += Math.abs(next - inset[side]);
      inset[side] = next;
    }
    if (moved) view.frame(inset);
  }

  function seat(next: TastingCore, by: Customer | null): void {
    const moved = !core || core.floor !== next.floor;
    core = next;
    pilot = by;
    refresh();
    if (moved) view.load(core.floor, now.scene);
  }
  /** 規則跳到新的一段（換條命、換層樓），畫面從這裡接 */
  function refresh(): void {
    before = now = core.getState();
    log = [now];
    tape = null;
    met.clear();
    for (const c of now.clerks) was.set(c.id, c.mood);
  }
  function label(): void {
    hud.floor(W.floorOf(now.level), W.whenOf(now.level));
    hud.purse(now.bills);
    stage.dataset.scene = now.scene;
  }

  let shows = 0;
  function startDemo(): void {
    const seed = shows++ ? Math.floor(Math.random() * 1e6) : OPENING[Math.floor(Math.random() * OPENING.length)];
    seat(new TastingCore({ seed }), createCustomer(seed + 1, HABITS.demo));
    book = newLedger();
    setMode('demo');
    label();
    hud.score(0);
    dim = 0;
    held = false;
  }

  /** 換你。自己演的那個人如果還站得好好的，就直接接手；不然從頭開始，但腳馬上就能動 */
  function takeOver(dir: Dir | null): void {
    const grid = gridOf(core.floor);
    const me = grid.at(now.shopper.x, now.shopper.y);
    const safe = !act && now.level === 0 && now.bills === 3 && now.tick < FRESH && (now.phase === 'play' || now.phase === 'ready')
      && now.clerks.every((c) => (c.mood !== 'work' && c.mood !== 'stall') || grid.walk(grid.at(c.x, c.y), me) >= SAFE);
    play(0, safe ? core : undefined, dir);
  }

  /** 開始玩。給 run 就是接著那一局 */
  function play(level: number, run?: TastingCore, dir: Dir | null = null): void {
    void settle().then(async () => {
      const next = run ?? new TastingCore({ level });
      const begin = () => {
        el.sheet.hidden = true;
        see = mine ?? see;
        mine = null;
        // 先去當樓管的人還沒被攔過，那一分鐘留著
        if (!known) see = false;
        // 接手的話，電腦替你吃的也算你的
        if (!run) book = newLedger();
        book.level = level;
        close = new CloseCall();
        lastTape = null;
        pilot = null;
        if (!run) {
          seat(next, null);
          // 大家站好的那一秒先過掉：你一滑，腳就要動
          while (now.phase === 'ready') advance(null);
        }
        setMode('play');
        label();
        hud.score(now.score);
        hud.see(see);
        hud.tricks(got);
      };
      // 換樓層要重擺場子，畫面會停一下，所以搭電梯去
      if (next.floor !== core.floor) await perform((a) => ride(a, W.floorOf(now.level), begin));
      else {
        begin();
        if (!run) {
          zoom(now.shopper.x, now.shopper.y, 1.35);
          after('focus', 0.45, () => (look.focus = null));
        }
      }
      dim = Number(see);
      steer = dir;
      held = false;
      music(now.scene);
      cue('start');
    });
  }

  /* ---------- 規則走一步 ---------- */

  function advance(dir: Dir | null): GameEvent[] {
    const { observation, info } = core.step(dir);
    before = now;
    now = observation;
    log.push(now);
    if (log.length > BACK * TICKS + 60) log.shift();
    if (mode === 'play' && !known) close.watch(log);
    return (info as { events: GameEvent[] }).events;
  }

  function update(): void {
    if (held || paused) return;
    const events = advance(pilot ? pilot.act(core.peek()) : steer);
    if (!holding) steer = null;
    for (const e of events) on(e);
    if (now.special && !before.special) cue('treat');
    // 殺價一結束就要講，不然叫賣的會多喊幾聲
    if (before.haggle && !now.haggle) hear();
    if (!held) mingle();
  }

  function on(e: GameEvent): void {
    view.play(e);
    if (mode !== 'demo') sound.event(e);
    if (mode !== 'duty') note(book, e);
    if (mode === 'play') hud.score(now.score, e.type === 'deal' || e.type === 'special');
    if (e.type === 'coupon') {
      talk.clear();
      talk.say('you', W.CHEAPER, 1.5);
      const near = nearest('scared');
      // 每個人慌張一次就夠了，之後偶爾
      if (near && (!panicked.has(near) || Math.random() < 0.25)) after('panic', 0.7, () => {
        panicked.add(near);
        talk.say(near, W.PANIC[near], 1.5);
      });
    }
    if (e.type === 'deal') {
      asked.add(e.clerk);
      talk.say(e.clerk, W.DEAL[Math.min(W.DEAL.length, e.count) - 1], 1.2);
    }
    if (e.type === 'turn' && e.to === 'stall') {
      const who = nearest('stall');
      if (who) talk.say(who, W.REST[who], 1.4);
    }
    if (e.type === 'fooled' && look.xray > 0.9 && !later.has('fool')) {
      talk.say(e.clerk, '？', 1, true);
      after('fool', 7, () => {});
    }
    if (e.type === 'trick') trick(e.id, e.clerks);
    if (e.type === 'caught') {
      if (mode === 'demo') void perform(async (a) => {
        open(a, 'demo');
        await a.wait(1.3);
        if (core.done) startDemo();
        else nextLife();
      });
      else if (mode === 'duty') office.finish(true, e.clerk);
      else void perform((a) => bought(a, e.clerk));
    }
    if (e.type === 'cleared') {
      if (mode === 'duty') office.finish(false, null);
      else if (mode === 'demo') void perform(async (a) => {
        open(a, 'demo');
        await a.wait(1.6);
        startDemo();
      });
      else void perform(upstairs);
    }
  }

  function nextLife(): void {
    core.next();
    refresh();
    held = false;
  }

  /* ---------- 店員講話 ---------- */

  const was = new Map<ClerkId, string>();
  const met = new Set<ClerkId>();
  const asked = new Set<ClerkId>();
  const greeted = new Set<ClerkId>();
  const panicked = new Set<ClerkId>();
  const queue: Partial<Record<ClerkId, string[]>> = {};
  let quiet = 5;

  const nearest = (mood: string): ClerkId | null => {
    const s = now.shopper;
    return now.clerks.filter((c) => c.mood === mood).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0]?.id ?? null;
  };
  /** 每個人的話輪完才會重複 */
  function chat(id: ClerkId): string {
    const list = queue[id]?.length ? queue[id]! : (queue[id] = [...W.CHATTER[id]].sort(() => Math.random() - 0.5));
    return list.pop()!;
  }
  function mingle(): void {
    for (const c of now.clerks) {
      const out = was.get(c.id) === 'leaving' || (was.get(c.id) === 'counter' && c.mood !== 'leaving');
      if (out && c.mood !== 'leaving' && c.mood !== 'counter') {
        if (asked.delete(c.id)) talk.say(c.id, W.BACK_AGAIN[c.id]);
        else if (!greeted.has(c.id)) {
          greeted.add(c.id);
          talk.say(c.id, W.HELLO[c.id]);
        }
      }
      was.set(c.id, c.mood);
    }
    quiet -= 1 / TICKS;
    if (quiet > 0 || now.haggle || talk.count || later.has('trick')) return;
    quiet = 6 + Math.random() * 5;
    const working = now.clerks.filter((c) => c.mood === 'work' && Math.hypot(c.x - now.shopper.x, c.y - now.shopper.y) < 11);
    const c = working[Math.floor(Math.random() * working.length)];
    if (c) talk.say(c.id, chat(c.id));
  }

  /* ---------- 被攔下 ---------- */

  async function bought(a: Act, by: ClerkId): Promise<void> {
    const last = now.phase === 'over';
    lastTape = cutTape(log);
    open(a, 'caught');
    el.what.hidden = true;
    talk.clear();
    look.only = null;
    later.delete('trick');
    later.delete('say');
    hud.say(null);
    hud.tell(`${W.NAME[by]}：${W.PITCH[by][0]} ${W.purse(now.bills)}`);
    const at = { x: now.shopper.x, y: now.shopper.y };
    zoom(at.x, at.y, 2.2);
    await a.wait(still ? 0.1 : 0.28);
    talk.say(by, W.PITCH[by][Math.min(2, book.bought.filter((b) => b === by).length - 1)], 1.7);
    await a.wait(0.5);
    cue('bill');
    const fly = hud.flyBill(view.project(at.x, at.y, 1.2));
    if (still) fly(1);
    else await a.wait(0.7, fly);
    hud.purse(now.bills);
    await a.wait(0.4);
    talk.clear();
    look.focus = null;
    // 場上只有一個人，就講不出「他們沒有商量」，留到下一次；但最多只等一次
    const first = !known && !!lastTape && (lastTape.clear || last || book.bought.length > 1);
    if (first) {
      await reveal(a, lastTape!);
      learn();
    }
    if (last) return slipOut(a);
    nextLife();
    dim = Number(see);
    if (first) gift();
    else if (known) offerReplay(5);
  }
  function offerReplay(seconds: number): void {
    el.what.hidden = !lastTape;
    after('what', seconds, () => (el.what.hidden = true));
  }

  /** 全作品最重要的一分鐘：倒回去，熄燈，慢慢再走一次。被攔下的那一段，或差一點被攔下的那一段 */
  async function reveal(a: Act, reel: Tape): Promise<void> {
    open(a, 'reveal');
    stage.dataset.reel = '';
    arrange();
    listen();
    el.what.hidden = true;
    el.skip.hidden = false;
    talk.clear();
    look.focus = null;
    look.only = null;
    const { frames, moment } = reel;
    const end = frames.length - 1;
    const caught = moment === end;
    const clock = () => hud.ago(W.ago((moment - tape!.at) / TICKS, caught), tape!.at >= moment);
    const roll = () => {
      tape = { at: end, reel };
      jump = frames[end] !== now;
      clock();
      el.ago.hidden = false;
    };
    // 剛被攔下，那一格就在眼前；要講的是更早的事，就先讓人看清楚現在，倒帶時才跳過去
    if (caught) roll();
    hud.say(W.WAIT);
    await a.wait(0.4, shoot);
    if (!caught) roll();
    cue('lights-out');
    dim = 1;
    if (still) {
      look.xray = 1;
      tape!.at = 0;
      clock();
      await a.wait(0.5);
    } else {
      cue('rewind');
      await a.wait(1.2, (k) => {
        // 起步慢、中間快、到了又慢，像真的錄影帶
        tape!.at = end * (1 - (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2));
        clock();
      });
    }
    let line = -1;
    await a.wait(playTime(reel), (k) => {
      tape!.at = end * k;
      clock();
      const i = lineAt(reel, k);
      if (i === line) return;
      line = i;
      const { clerk } = reel.lines[i];
      look.only = [clerk];
      hud.say(W.told(reel.lines[i]), clerk, view.portrait(clerk));
      cue('caption');
    });
    look.only = null;
    const truth = !caught ? W.DODGED : reel.lines.length > 1 ? W.TRUTH : W.ALONE;
    hud.say(truth[0]);
    cue('caption');
    gather(frames[end]);
    await a.wait(1.2);
    // 最後只剩你一個人亮著
    look.only = [];
    hud.say(truth[1]);
    cue('caption');
    await a.wait(1.5);
    look.focus = look.only = null;
    hud.say(null);
    el.ago.hidden = true;
    el.skip.hidden = true;
    delete stage.dataset.reel;
    arrange();
    listen();
    jump = frames[end] !== now;
    tape = null;
  }
  /** 推近到人剛好都在牌子和字幕中間 */
  function gather(f: PlayFrame): void {
    if (still) return;
    const box = stage.getBoundingClientRect();
    const clean = flat ? { ...goal, right: 8 } : { top: el.ago.getBoundingClientRect().bottom - box.top + 8, right: 8, bottom: box.bottom - hud.sayTop + 8, left: 8 };
    look.focus = view.embrace([f.shopper, ...f.clerks], clean, 1.5);
  }
  /** 看過了：開關從此是他的 */
  function learn(): void {
    known = see = true;
    write('tasting:seen', true);
    hud.see(true);
  }
  function gift(): void {
    setMode(mode);
    el.see.dataset.fresh = '';
    after('fresh', 4, () => delete el.see.dataset.fresh);
    hud.say(W.GIFT);
    after('say', 2.4, () => hud.say(null));
  }

  /** 「剛剛怎麼了？」：店裡先停著，看完從原地接著玩 */
  function rewatch(): void {
    if (!lastTape || act) return;
    const reel = lastTape;
    later.delete('what');
    void perform(async (a) => {
      await reveal(a, reel);
      dim = Number(see);
      if (mode === 'play') held = false;
    });
  }

  /* ---------- 換樓 ---------- */

  async function upstairs(a: Act): Promise<void> {
    open(a, 'clear');
    el.what.hidden = true;
    dim = 0;
    talk.clear();
    later.delete('trick');
    later.delete('say');
    look.only = null;
    hud.say(W.eaten(now.level));
    await a.wait(1.5);
    hud.say(null);
    // 一次都沒被攔下的人也要看到：拿這一層最驚險的那次來講
    const scare = known ? null : close.tape;
    if (scare) {
      await reveal(a, scare);
      learn();
    }
    await ride(a, W.floorOf(now.level), () => {
      core.next();
      refresh();
      close = new CloseCall();
      view.load(core.floor, now.scene);
      book.level = now.level;
      label();
    });
    music(now.scene);
    dim = Number(see);
    held = false;
    if (scare) gift();
  }

  /** 電梯門關上，換好場景再打開。每一次換場都走這扇門 */
  async function ride(a: Act, from: string, swap: () => void): Promise<void> {
    open(a, 'door');
    const shut = (k: number) => el.doors.style.setProperty('--shut', String(k));
    el.deck.textContent = from;
    el.deckName.textContent = '';
    el.doors.dataset.to = now.scene;
    el.doors.hidden = false;
    cue('door');
    // 門板撞上是聲音的第 0.5 秒，所以越關越快，最後那一下才到底
    await a.wait(0.5, (k) => shut(still ? Math.floor(k) : k ** 1.7));
    await a.wait(0.18);
    dim = look.xray = 0;
    swap();
    const where = W.floorOf(now.level);
    el.doors.dataset.to = now.scene;
    el.doors.classList.toggle('roll', where !== from);
    el.deck.textContent = where;
    el.deckName.textContent = W.whenOf(now.level);
    hud.tell(`${where} ${W.whenOf(now.level)}`);
    cue('ding');
    await a.wait(0.95);
    await a.wait(still ? 0.15 : 0.5, (k) => shut(still ? 1 - Math.floor(k) : 1 - k * k * (3 - 2 * k)));
    el.doors.hidden = true;
    el.doors.classList.remove('roll');
  }

  /* ---------- 四招 ---------- */

  function trick(id: TrickId, clerks: ClerkId[]): void {
    if (mode !== 'play' || !known || got.has(id)) return;
    got.add(id);
    write('tasting:tricks', [...got]);
    hud.tricks(got, id);
    if (got.size === W.TRICKS.length) el.duty.dataset.fresh = '';
    talk.clear();
    cue('stamp');
    look.only = clerks;
    dim = 1;
    hud.say(W.WHY[id], clerks[0], view.portrait(clerks[0]));
    loop.timeScale = HUSH * pace;
    after('hush', 0.9, () => (loop.timeScale = pace));
    after('trick', 2.6, () => {
      look.only = null;
      dim = Number(see);
    });
    after('say', 3.4, () => {
      hud.say(null);
      if (got.size < W.TRICKS.length) return;
      hud.say(W.ALL_TRICKS);
      cue('win');
      after('say', 4, () => hud.say(null));
    });
  }

  function flip(): void {
    if (mode !== 'duty' && !(known && mode === 'play')) return;
    see = !see;
    dim = Number(see);
    hud.see(see);
    sound.cue(see ? 'lights-out' : 'lights-on');
  }

  /* ---------- 收據 ---------- */

  const slip = createSlip(el.sheet, view, {
    cue,
    again: () => play(0),
    duty: () => void toOffice(0),
    rewatch: () => {
      const reel = lastTape;
      if (!reel || act) return;
      el.sheet.hidden = true;
      void perform(async (a) => {
        await reveal(a, reel);
        dim = 0;
        el.sheet.hidden = false;
        el.sheet.querySelector<HTMLElement>('[data-again]')!.focus({ preventScroll: true });
      });
    },
  });
  async function slipOut(a: Act): Promise<void> {
    open(a, 'slip');
    dim = 0;
    book.score = now.score;
    const record = best('tasting:best', book.score);
    setMode('slip');
    music(null);
    cue('over');
    await slip.print(a, book, record, !!lastTape);
  }

  /* ---------- 換你當樓管 ---------- */

  const office = createOffice(el.sheet, el, view, {
    cue,
    say: (text, seconds) => {
      hud.say(text);
      after('say', seconds, () => hud.say(null));
    },
    tell: hud.tell,
    perform,
    /** 換樓層才走電梯 */
    async stageAt(level, duty) {
      const swap = () => {
        seat(new TastingCore({ level, duty }), null);
        label();
      };
      if (core.floor.id === W.sceneOf(level)) swap();
      else await ride(act!, W.floorOf(now.level), swap);
    },
    open(level, duty) {
      const seed = Math.floor(Math.random() * 2 ** 31);
      seat(new TastingCore({ seed, level, duty }), createCustomer(seed * 7919 + 13, HABITS.duty));
      see = true;
      hud.see(true);
      dim = 1;
      greeted.clear();
      setMode('duty');
      music('duty');
      held = false;
    },
    mode(next) {
      held = true;
      setMode(next);
      if (next === 'brief') dim = 0;
    },
    leave: () => play(0),
    frame: () => now,
    grid: () => gridOf(core.floor),
  });
  async function toOffice(day: number, orders?: Duty): Promise<void> {
    mine ??= see;
    await settle();
    await office.enter(day, orders);
  }
  function rush(on: boolean): void {
    if (on && mode !== 'duty') return;
    loop.timeScale = (on ? 5 : 1) * pace;
    el.fast.setAttribute('aria-pressed', String(on));
  }

  /* ---------- 暫停、按鈕 ---------- */

  function pause(): void {
    if (paused || (mode !== 'play' && mode !== 'duty')) return;
    paused = true;
    hear();
    sound.scene(null);
    el.pause.hidden = false;
  }
  function resume(): void {
    if (!paused) return;
    paused = false;
    el.pause.hidden = true;
    sound.scene(song);
  }
  // 門關著的時候底下的畫布收不到手指
  el.doors.onpointerdown = () => resume();
  /** 舞台捲走四分之一就停，方向鍵也還給網頁 */
  let onStage = true;
  function listen(): void {
    // 從收據點「剛剛怎麼了」的時候，重播也要按得掉
    keys.enabled = onStage && ('reel' in stage.dataset || (mode !== 'slip' && mode !== 'brief' && mode !== 'done'));
  }
  new IntersectionObserver(([entry]) => {
    onStage = entry.intersectionRatio >= 0.75;
    if (!onStage) {
      pause();
      CLERKS.forEach((_, i) => setTimeout(shoot, 200 + i * 150));
    }
    listen();
  }, { threshold: [0.75] }).observe(stage);

  el.see.onclick = flip;
  el.what.textContent = W.WHAT;
  el.what.onclick = rewatch;
  el.duty.onclick = () => {
    delete el.duty.dataset.fresh;
    void toOffice(0);
  };
  el.skip.textContent = matchMedia('(pointer: coarse)').matches ? W.UI.skip : W.UI.skipKeys;
  el.tricks.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-trick]');
    if (b) hud.hint(b.dataset.trick as TrickId);
  };
  el.quit.textContent = W.DUTY.close;
  el.quit.onclick = () => office.abort();
  el.fast.textContent = W.DUTY.fast;
  el.fast.onpointerdown = (e) => {
    el.fast.setPointerCapture(e.pointerId);
    rush(true);
  };
  el.fast.onpointerup = el.fast.onpointercancel = () => rush(false);
  el.fast.oncontextmenu = (e) => e.preventDefault();
  el.fast.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') rush(true);
  };
  el.fast.onkeyup = el.fast.onblur = () => rush(false);

  /* ---------- 每一幀 ---------- */

  let beat = 0;
  /** 店裡現在的樣子講給聲音聽。演出、暫停時殺價的鐘停著，叫賣也要停 */
  function hear(): void {
    beat = 0;
    sound.state({ left: now.left, haggle: held || paused ? 0 : now.haggle, xray: look.xray > 0.5 });
  }
  let drawn = false;
  function render(alpha: number, frame: number): void {
    const dt = frame * pace;
    if (!paused) {
      act?.update(dt);
      for (const [name, t] of [...later]) if ((t.left -= dt) <= 0) {
        later.delete(name);
        t.run();
      }
    }
    slide(frame);
    look.xray = still ? dim : dim > look.xray ? Math.min(dim, look.xray + dt / DIM) : Math.max(dim, look.xray - dt / LIT);
    look.cut = jump;
    jump = false;
    stage.toggleAttribute('data-dark', look.xray > 0.5);
    if (tape) {
      const { frames } = tape.reel;
      const i = Math.min(frames.length - 1, Math.floor(tape.at));
      view.draw(frames[i], frames[Math.min(frames.length - 1, i + 1)], tape.at - i, paused ? 0 : frame, look);
    } else view.draw(before, now, held || paused ? 1 : alpha, paused ? 0 : frame, look);
    hud.beyond(view.beyond);
    if (!drawn) opened();
    drawn = true;
    talk.update(now, paused ? 0 : dt);
    if (mode === 'duty' && !held) office.watch(frame * loop.timeScale);
    if ((beat += frame) > 0.2) hear();
  }
  function opened(): void {
    const duty = new URLSearchParams(location.search).get('duty');
    if (duty !== null) void toOffice(Math.max(0, Math.min(3, Number(duty) - 1 || 0)));
  }
  /** 一張大頭照要拍二十幾毫秒，手機更久：趁畫面停住、或場子捲走的時候拍，一次一張。頁面下方的示範圖也等著用 */
  const camera = [...CLERKS];
  function shoot(): void {
    const id = camera[0];
    const src = id && view.portrait(id);
    if (!src) return;
    camera.shift();
    window.dispatchEvent(new CustomEvent('tasting:face', { detail: { id, src } }));
  }
  const loop = createLoop({ element: stage, update, render, onVisible: (visible) => visible || pause() });

  // 手機把背景分頁的繪圖資源收走了：先掛回「開店中」，還回來就從原地接著玩。一直沒還，就請他點一下重來
  let closed = 0;
  view.canvas.addEventListener('webglcontextlost', () => {
    pause();
    delete stage.dataset.ready;
    clearTimeout(closed);
    closed = window.setTimeout(() => {
      el.loading.textContent = W.UI.reopen;
      el.loading.onclick = () => location.reload();
    }, 5000);
  });
  view.canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(closed);
    el.loading.textContent = W.UI.loading;
    el.loading.onclick = null;
    stage.dataset.ready = '';
  });

  new ResizeObserver(() => {
    view.resize();
    arrange(true);
  }).observe(stage);

  /* ---------- 開門 ---------- */

  startDemo();
  arrange(true);
  void view.ready.then(() => {
    loop.start();
    stage.dataset.ready = '';
  });

  /* ---------- 驗收的後門：?debug ---------- */

  /** 不畫、不演，直接往前跑；回傳有沒有跑到 */
  function skipTo(choose: (f: PlayFrame) => Dir | null, done: () => boolean, most: number): GameEvent[] {
    let events: GameEvent[] = [];
    for (let i = 0; i < most && !done(); i++) {
      events = advance(choose(core.peek()));
      if (mode !== 'duty') for (const e of events) note(book, e);
      if (now.phase !== 'play' && now.phase !== 'ready') break;
    }
    hud.score(now.score);
    // 最後一步的大事照正常流程演
    for (const e of events) if (e.type === 'caught' || e.type === 'cleared') {
      if (mode !== 'duty' && e.type === 'caught') book.bought.pop();
      on(e);
    }
    return events;
  }
  const bot = (seed = 5) => {
    const c = createCustomer(seed, HABITS.demo);
    return (f: PlayFrame) => c.act(f);
  };
  /** 朝最近的店員走過去 */
  const toward = (f: PlayFrame): Dir | null => {
    const grid = gridOf(core.floor);
    const me = grid.at(f.shopper.x, f.shopper.y);
    const prey = f.clerks.filter((c) => c.mood === 'work').map((c) => grid.at(c.x, c.y)).sort((a, b) => grid.walk(me, a) - grid.walk(me, b))[0];
    if (prey === undefined) return null;
    return ([0, 1, 2, 3] as Dir[]).filter((d) => grid.next[me * 4 + d] >= 0).sort((a, b) => grid.walk(grid.next[me * 4 + a], prey) - grid.walk(grid.next[me * 4 + b], prey))[0] ?? null;
  };
  const work = {
    get state() {
      return {
        mode, scene, held, paused, known, see, steer, rate: loop.timeScale, xray: +look.xray.toFixed(2), phase: now.phase, tick: now.tick, level: now.level, floor: core.floor.id, bills: now.bills, score: now.score, left: now.left,
        at: { x: +now.shopper.x.toFixed(2), y: +now.shopper.y.toFixed(2), dir: now.shopper.dir, moving: now.shopper.moving }, working: now.clerks.filter((c) => c.mood === 'work').length,
        tricks: [...got], only: look.only, line: el.say.hidden ? '' : el.line.textContent, tape: tape && +tape.at.toFixed(0), reel: (tape?.reel ?? lastTape)?.lines.map((l) => `${l.clerk}:${l.rule}`) ?? null, close: close.tape && [close.tape.by, close.tape.lines.length, close.tape.moment], duty: office.state,
      };
    },
    view, loop, STEP,
    speed(n: number) {
      pace = n;
      loop.timeScale = n;
    },
    skip: () => act?.skip(),
    /** 先讓電腦逛到有 crew 個店員在上班，再走過去給人抓 */
    catchMe(crew = 2) {
      if (mode !== 'play' || held) return false;
      const drive = bot();
      skipTo(drive, () => now.clerks.filter((c) => c.mood === 'work').length >= crew && !now.haggle, 90 * TICKS);
      if (!held) skipTo(toward, () => false, 30 * TICKS);
      return held;
    },
    /** 讓電腦替你玩，演出照正常來：看一整局自然會發生什麼事 */
    auto(on = true) {
      pilot = on ? createCustomer(7, HABITS.novice) : null;
    },
    forward: (seconds: number) => void skipTo(bot(), () => false, seconds * TICKS),
    clear() {
      const live = core.peek();
      live.food = new Uint8Array(live.food.length);
      live.food[gridOf(core.floor).at(live.shopper.x, live.shopper.y)] = 1;
      live.left = 1;
    },
    over(crew = 4) {
      core.peek().bills = 1;
      // 前兩張買了什麼也要對得起來
      for (const id of CLERKS.slice(book.bought.length, 2)) book.bought.push(id);
      return work.catchMe(crew);
    },
    duty: (day = 1, orders?: Duty) => toOffice(day - 1, orders),
    level: (n: number) => play(n - 1),
    tricks(n: number) {
      got.clear();
      for (const id of W.TRICKS.slice(0, n)) got.add(id);
      hud.tricks(got);
    },
    trick: (id: TrickId) => trick(id, [id === 'yield' ? 'mochi' : id === 'shoo' ? 'orange' : id === 'lure' ? 'milk' : 'jerky']),
  };
  debug(work);
}
