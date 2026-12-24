/**
 * 打磚塊的瀏覽器那一層：版面、滑鼠／觸控／鍵盤、流程、聲音。
 * 規則在 breakout/core.ts，畫面在 breakout/scene.ts 與 draw.ts。
 */
import { createKeys, createLoop, createShake, createStore, damp, debug, fitCanvas, lerp, mountMuteButton, reducedMotion, share } from '@/lib/kit';
import { createAutopilot } from './breakout/ai';
import { BreakoutCore, LIVES, type GameEvent, type Twist } from './breakout/core';
import { draw, noteFont } from './breakout/draw';
import { fieldFor } from './breakout/field';
import { GLYPHS } from './breakout/glyphs';
import { LOOKS, Scene, type LookId } from './breakout/scene';
import { createSounds } from './breakout/sounds';
import { buildWall, capText, cleanText, drawGlyph, packMask, toGlyphs, type Mask } from './breakout/wall';
import { clock, dayName, dayOf, monthName, newTrip, paceOf, readTrip, replyTo, stopwatch, underway, weekendHours, weekendVerdict } from './breakout/week';

/** demo：沒人碰，電腦在示範。you：你在打。auto：你叫電腦打。done：在看結果 */
type Mode = 'demo' | 'you' | 'auto' | 'done';
type Run = { kind: 'week' } | { kind: 'own'; text: string; rival?: number };

const IDLE_SECONDS = 14;
/** 手停這麼久就當作沒在看，不要自動發球 */
const AWAY_SECONDS = 8;
/** 滑鼠要移動這麼多 px 才算手回來了，撞到桌子不算 */
const NUDGE = 24;
const TOUCH_GAIN = 1.3;
const FULL = '只砌得下八個字。';

const saves = createStore({
  key: 'breakout',
  version: 1,
  // trip 是後來加的，舊存檔沒有這一欄，讀的時候一律過 readTrip
  fallback: { weeks: 0, hours: 0, words: {} as Record<string, number>, trip: undefined as unknown },
});

async function loadFont(text: string) {
  const missing = [...text].filter((c) => c !== ' ' && !GLYPHS[c]).join('');
  if (!missing) return;
  // 字型慢或被擋就用系統字，磚牆照砌
  await Promise.race([document.fonts.load('700 40px "Noto Sans TC"', missing), new Promise((ok) => setTimeout(ok, 1500))]).catch(() => {});
}

type Act = [label: string, run: (button: HTMLButtonElement) => void];

export class BreakoutGame {
  private stage = document.querySelector<HTMLElement>('#stage')!;
  private $ = <T extends HTMLElement>(name: string) => this.stage.querySelector<T>(`[data-${name}]`)!;
  private big = this.$('big');
  private small = this.$('small');
  private ask = this.$('ask');
  private form = this.$<HTMLFormElement>('form');
  private input = this.form.querySelector('input')!;
  private acts = this.$('acts');
  private autoButton = this.$<HTMLButtonElement>('auto');
  private calm = reducedMotion();
  private touch = matchMedia('(hover: none)').matches;

  private run: Run = { kind: 'week' };
  /** 主線打到哪。去打自己的字也留著 */
  private trip = readTrip(saves.load().trip);
  private mode: Mode = 'demo';
  private core!: BreakoutCore;
  private scene!: Scene;
  private glyphs: Mask[] = [];
  private mask!: Mask;
  private pilot = createAutopilot();
  private sounds = createSounds();
  private shake = createShake({ max: 16, seconds: 0.5 });
  private drawChar = drawGlyph();

  private helped = false;
  /** 這面牆從砌好到現在，人有沒有碰過 */
  private touched = false;
  /** 板子想去的地方 */
  private want: number | undefined;
  private fire = false;
  private idle = 0;
  /** 手在滑鼠或方向鍵上了。剛在打字的人手不在，這時候發球等於白扣特休 */
  private ready = true;
  private nudge = 0;
  private byKey = false;
  /** 牆下面那幾行字被壓低了多少，跟著 core.drop */
  private sunk = 0;
  private wait = 0;
  private serveIn = Infinity;
  /** 等發球時那一行去掉「怎麼發」剩下的部分，球一出去就換成它 */
  private pending: string | null = null;
  /** 慢動作（最後一塊）與「慢慢醒來」（剛接手、剛切回分頁） */
  private slow = 0;
  private warm = 1;
  private after: { in: number; run: () => void } | null = null;
  private told = new Set<string>();
  private months = 0;
  private typing = 0;
  private loading = false;

  private keys = createKeys(
    { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], fire: ['Space', 'ArrowUp'] },
    { press: (key) => this.onKey(key) },
  );
  private view = fitCanvas(this.$('wall'), { onResize: () => this.onResize() });
  private loop = createLoop({
    element: this.stage,
    update: (dt) => this.update(dt),
    render: (alpha, frame) => this.render(alpha, frame),
    // 切走再回來時球還在半空中，給人一點時間找到它
    onVisible: (visible) => {
      if (visible && this.mode === 'you') this.warm = 0;
      if (!visible) this.sounds.music.stop();
      else if (this.mode !== 'demo') this.sounds.music.start();
    },
  });

  /** 網址帶了字，要先等字型到，不然牆會用系統字砌出來 */
  static async start(): Promise<BreakoutGame> {
    void document.fonts.load('40px Huninn', '垮了塊0123456789珍珠四顆吃飽了鐵鎚，打穿').catch(() => {});
    await loadFont(cleanText(new URLSearchParams(location.search).get('t')));
    return new BreakoutGame();
  }

  private constructor() {
    this.view.canvas.style.pointerEvents = 'none';
    const params = new URLSearchParams(location.search);
    const text = cleanText(params.get('t'));
    if (params.has('t')) {
      // 別人寫的字不該變成搜尋結果
      const robots = document.createElement('meta');
      robots.name = 'robots';
      robots.content = 'noindex';
      document.head.append(robots);
    }
    this.bind();
    const rival = Number(params.get('s'));
    // 畫不出東西的字（例如全是空白字元）就照常從星期一開始
    if (!text || !this.layOwn(text, { rival: rival >= 1 && rival < 3600 ? Math.floor(rival) : undefined })) this.open({ first: true });
    this.loop.start();
    if (!this.touch && !location.hash) this.input.focus({ preventScroll: true });
    debug({
      game: this,
      loop: this.loop,
      core: () => this.core,
      win: () => this.wreck(),
      lose: () => { this.core.lives = 1; this.core.held = false; for (const b of this.core.balls) b.y = this.core.field.h + 200; },
      day: (day: number, week = 0) => { this.trip = { ...newTrip(week), day }; this.run = { kind: 'week' }; this.setMode('you'); this.open(); },
      bake: async (chars: string) => { await loadFont(chars); return [...chars].map((c) => `  ${c}: '${packMask(this.drawChar(c))}',`).join('\n'); },
    });
  }

  // ── 開一面牆 ──

  private get day() {
    return this.run.kind === 'week' ? dayOf(this.trip.week, this.trip.day) : null;
  }

  private open({ first = false, quick = false } = {}) {
    const { run, day, trip } = this;
    const word = run.kind === 'own' ? run.text : day!.word;
    const lives = run.kind === 'own' ? LIVES : trip.lives;
    this.glyphs = toGlyphs(word, GLYPHS, this.drawChar);
    const { field, mask } = fieldFor(this.view.width, this.view.height, this.glyphs);
    this.mask = mask;
    const twist: Twist | undefined = day?.twist;
    const lookId: LookId = day?.look ?? 'day';
    const make = (seed: number) =>
      new BreakoutCore(field, buildWall(mask), { seed, lives, twist, pace: run.kind === 'week' ? paceOf(trip.week) : 1 });
    const seed = first ? 11 : Math.floor(Math.random() * 1e9);
    this.core = make(seed);
    if (first) this.skipToTheGoodPart(make, seed);
    if (this.scene) this.scene.rebuild(this.core, LOOKS[lookId], { quick, still: this.calm });
    else {
      this.scene = new Scene(this.core, LOOKS[lookId]);
      const { ctx } = this.view;
      this.scene.measure = (text, size) => {
        ctx.font = noteFont(size);
        return ctx.measureText(text).width;
      };
      this.sunk = this.core.drop;
    }

    this.pilot = createAutopilot();
    this.helped = this.mode === 'auto' || this.mode === 'demo';
    this.touched = this.mode !== 'demo';
    this.wait = 0;
    this.months = 0;
    this.after = null;
    this.want = undefined;
    this.idle = 0;
    // 主線一關接一關不要停；自己的字等你準備好
    this.serveIn = this.mode !== 'you' ? 0.7 : run.kind === 'week' ? 2.2 : this.serveOwn();
    document.body.dataset.look = lookId;
    this.stage.dataset.word = word;
    this.sounds.setLook(lookId);
    if (!first && !quick) this.sounds.lay(this.core.wall.bricks.length);
    this.layout();
    this.dashboard();
    if (first) this.demoLine();
    else if (day) {
      const big = day.twist === 'weekend' ? '週末還剩 48 小時。' : '';
      if (this.ready || this.mode !== 'you') this.say(big, day.open);
      else this.askServe(day.open, big);
    }
    this.remember();
  }

  /** 自己的字什麼時候發：平常等你點；剛打完字的人，手一碰到滑鼠就快發了 */
  private serveOwn(): number {
    return this.ready || this.touch ? Infinity : 1.2;
  }

  /** 你打到哪就記到哪；電腦幫你打的那幾天，等你接手才算數 */
  private remember() {
    if (this.mode === 'you' && this.run.kind === 'week') saves.save({ ...saves.load(), trip: this.trip });
  }

  /** 第一眼就要看到垮一大片：先在背後把同一局跑到那一刻，再從兩秒前開始演 */
  private skipToTheGoodPart(make: (seed: number) => BreakoutCore, seed: number) {
    if (this.calm) return;
    const scout = make(seed);
    const pilot = createAutopilot();
    let steps = 0;
    while (steps < 1500 && scout.state === 'play' && scout.bestCollapse < 14) {
      scout.step(1 / 60, { x: this.chase(scout, pilot.think(scout)), launch: true });
      steps++;
    }
    const until = Math.max(0, steps - 130);
    const again = createAutopilot();
    for (let i = 0; i < until; i++) this.core.step(1 / 60, { x: this.chase(this.core, again.think(this.core)), launch: true });
    this.pilot = again;
  }

  /** 自己打的字：先等字型，再砌 */
  private async openOwn(text: string, { quick = false, full = false } = {}) {
    const token = ++this.typing;
    this.loading = true;
    await loadFont(text);
    if (token !== this.typing) return;
    this.loading = false;
    this.layOwn(text, { quick, full, rival: this.run.kind === 'own' && this.run.text === text ? this.run.rival : undefined });
  }

  private layOwn(text: string, { quick = false, full = false, rival }: { quick?: boolean; full?: boolean; rival?: number } = {}): boolean {
    const glyphs = toGlyphs(text, GLYPHS, this.drawChar);
    if (!glyphs.some((g) => g.rows.some((r) => r.includes('#')))) return false;
    this.run = { kind: 'own', text, rival };
    if (this.mode === 'done') this.mode = 'you';
    this.open({ quick });
    this.setMode(this.mode);
    if (this.mode === 'demo') {
      this.say('', rival ? `有人花 ${clock(rival)}打掉這面牆。${this.touch ? '手指左右滑' : '動一下滑鼠'}，換你。` : `有人想打掉「${text}」。${this.touch ? '手指左右滑' : '動一下滑鼠'}，換你。`);
    } else if (this.mode === 'you') this.askServe(full ? FULL : replyTo(text).open);
    return true;
  }

  // ── 每一步 ──

  private update(dt: number) {
    const { core, scene } = this;
    if (this.after && (this.after.in -= dt) <= 0) {
      const { run } = this.after;
      this.after = null;
      run();
      return;
    }
    const byHand = this.mode === 'you';
    const axis = this.keys.axis('left', 'right');
    if (axis) {
      this.want = core.paddle.x + axis * core.field.w * 1.15 * dt;
      this.handMoved();
      this.byKey = true;
    }
    this.idle += dt;
    if (byHand && this.idle > IDLE_SECONDS && !core.held) this.setMode('demo', '你走開了，電腦先頂著。動一下就還你。');

    scene.aim = byHand && core.held && scene.built ? Math.sin(scene.time * 1.9) * 0.62 : null;
    let launch = false;
    if (core.held && scene.built && !(byHand && this.isTyping) && !(this.calm && this.mode === 'demo')) {
      this.wait += dt;
      const auto = this.wait > this.serveIn && (!byHand || (this.ready && this.idle < AWAY_SECONDS));
      launch = (byHand && this.fire) || auto;
      if (launch) this.wait = 0;
      // 不是你自己按的，球先慢慢出去，給你一點時間找到它
      if (byHand && auto && !this.fire) this.warm = 0.3;
    }
    this.fire = false;

    const aim = scene.aim;
    const x = byHand ? this.want : this.mode === 'done' ? undefined : this.chase(core, this.pilot.think(core));
    if (launch) this.serveIn = Infinity;
    core.step(dt, { x, launch: launch && aim !== null ? aim : launch });
    scene.plan = !byHand && this.mode !== 'done' ? this.pilot.plan : null;
    if (this.calm && core.state !== 'play') core.drop = 0;
    // 換一面牆時磚是飛過去的，字也不要用跳的
    this.sunk = this.calm ? core.drop : damp(this.sunk, core.drop, 16, dt);
    scene.react(core.events);
    scene.update(dt);
    if (this.mode !== 'demo') this.sounds.react(core.events, core.field.w);
    this.showClock();
    this.narrate(core.events);
  }

  /** 電腦的手速有上限，不然會瞬間移動 */
  private chase(core: BreakoutCore, target: number | undefined): number | undefined {
    if (target === undefined) return undefined;
    const reach = (core.field.w * 1.4) / 60;
    return core.paddle.x + Math.max(-reach, Math.min(reach, target - core.paddle.x));
  }

  private render(alpha: number, frame: number) {
    const { view, scene } = this;
    this.slow = Math.max(0, this.slow - frame);
    this.warm = Math.min(1, this.warm + frame / 1.1);
    // 打到一半點了輸入框：球停在半空中等你打字
    const paused = document.getElementById('sh-search')?.hasAttribute('open') || (this.mode === 'you' && (this.isTyping || this.loading) && !this.core.held);
    if (paused) this.warm = 0;
    this.loop.timeScale = paused ? 0 : (this.slow > 0 ? 0.22 : 1) * lerp(0.12, 1, this.warm ** 2);

    this.placeAsk();
    this.shake.update(frame);
    view.clear();
    draw(view.ctx, scene, alpha, this.calm, this.shake);
  }

  // ── 說話的那一行 ──

  private say(big: string, small?: string) {
    if (this.big.textContent !== big) this.big.textContent = big;
    this.big.hidden = !big;
    if (small === undefined) return;
    this.pending = null;
    if (this.small.textContent === small) return;
    // 一句一個不拆的小塊：手機放不下時在標點換行，不會把詞切成兩半
    const parts = small.match(/[^，。？！]*[，。？！]*」?/g)!.filter(Boolean);
    this.small.replaceChildren(...parts.map((part) => Object.assign(document.createElement('span'), { textContent: part })));
  }

  /** 球在等你：這句後面接上怎麼發球，發出去就收掉 */
  private askServe(small: string, big = '') {
    this.say(big, small + this.serveHint());
    this.pending = small;
  }

  /** 一輩子只講一次的提示 */
  private tell(id: string, text: string) {
    if (this.told.has(id) || this.mode !== 'you') return;
    this.told.add(id);
    this.say('', text);
  }

  private demoLine() {
    const { trip } = this;
    const move = this.touch ? '手指左右滑' : '動一下滑鼠';
    if (trip.day) this.say('', `這一週打到${dayName(trip.day)}，特休剩 ${trip.lives} 天。${move}，接著打。`);
    else if (trip.week) this.say('', `上一週過完了，又是星期一。${move}，換你。`);
    else this.say('', this.calm ? '點一下開始打。' : `現在是電腦在打。${move}，換你。`);
  }

  private serveHint() {
    if (this.touch) return this.isTyping ? '' : this.ready ? '放開手指就發球。' : '滑動瞄準，放開發球。';
    if (this.isTyping) return '按 Enter 開打。';
    if (!this.ready) return '動滑鼠或按空白鍵，球就出去。';
    return this.byKey ? '按空白鍵發球。' : '點一下發球。';
  }

  private get isTyping() {
    return document.activeElement === this.input;
  }

  private narrate(events: GameEvent[]) {
    const { core, day } = this;
    for (const e of events) {
      if (e.type === 'collapse') {
        if (e.count >= 10) {
          this.shake.hit(Math.min(0.75, 0.25 + e.count * 0.014));
          if (!this.calm) this.loop.freeze(Math.min(120, 40 + e.count * 2.4));
        }
        this.tell('header', '垮下來的磚，用板子頂回去。');
      } else if (e.type === 'heavy') {
        this.shake.hit(0.3);
        if (!this.calm) this.loop.freeze(45);
        this.tell('sweet', '正中間接到的球，下一擊特別重。');
      } else if (e.type === 'loosen') {
        this.tell('loosen', '剩下的自己鬆了，去頂它。');
      } else if (e.type === 'extend' || e.type === 'regrow') {
        if (e.type === 'regrow') this.months = e.month;
        // 電腦在示範時，那一行要留給「換你」
        if (this.mode !== 'demo') this.say('', e.type === 'extend' ? day!.during! : this.months === 12 ? '收滿十二個月，它不會再長了。' : `${monthName(this.months)}${day!.during}`);
      } else if (e.type === 'miss' && core.state === 'play') {
        if (this.run.kind === 'week' && this.mode !== 'demo') this.trip.lives = core.lives;
        this.remember();
        this.dashboard();
        this.shake.hit(0.4);
        this.wait = 0;
        this.serveIn = this.mode === 'you' ? Infinity : 0.8;
        const left = core.lives === 1 ? '最後一天特休了。' : `漏接，特休剩 ${core.lives} 天。`;
        if (this.mode === 'you') this.askServe(left);
        else this.say('', left);
      } else if (e.type === 'clear') {
        this.onClear();
      } else if (e.type === 'over') {
        this.onOver();
      } else if (e.type === 'launch') {
        if (this.pending !== null) this.say(this.big.textContent!, this.pending);
        // 週末的磚整片是紅的，講了反而搞混
        if (day?.twist !== 'weekend') this.tell('nail', '紅磚是釘子。打掉它，整片會垮。');
      }
      if (day?.twist === 'weekend' && this.mode !== 'done' && (e.type === 'brick' || e.type === 'collapse')) this.weekendLine();
    }
  }

  private weekendLine() {
    this.say(`週末還剩 ${weekendHours(this.core.left, this.core.wall.bricks.length)} 小時。`, this.core.time > 6 ? this.day!.during : undefined);
  }

  // ── 打完了 ──

  private onClear() {
    const { core, run, day } = this;
    this.slow = this.calm ? 0 : 0.7;
    if (this.mode === 'demo') {
      this.after = { in: 1.6, run: () => this.againByComputer() };
      return;
    }
    if (run.kind === 'own') {
      this.finishOwn();
      return;
    }
    this.tallyUp();
    this.trip.lives = core.lives;
    if (day!.twist === 'weekend') {
      this.finishWeek();
      return;
    }
    this.sounds.clear();
    this.say(day!.done, core.bestCollapse >= 12 ? `最大的一次垮了 ${core.bestCollapse} 塊。` : '');
    this.trip.day++;
    this.remember();
    // 主管退回去的那一段字還在動，多留一點時間讀
    this.after = { in: day!.twist === 'lower' ? 2.8 : 1.9, run: () => this.open() };
  }

  /** 示範打完了，同一面牆重來 */
  private againByComputer() {
    this.open();
    if (this.run.kind === 'week') this.demoLine();
  }

  private onOver() {
    const { core, run, day } = this;
    if (this.mode === 'demo') {
      this.after = { in: 1.2, run: () => this.againByComputer() };
      return;
    }
    this.tallyUp();
    if (day?.twist === 'weekend') {
      this.finishWeek();
      return;
    }
    this.sounds.over();
    this.dashboard();
    const word = run.kind === 'own' ? run.text : day!.word;
    const { trip } = this;
    if (run.kind === 'week') {
      trip.lives = LIVES;
      this.remember();
    }
    this.finish('特休用完了。', `「${word}」還有 ${core.left} 塊，明天它還在。`, [
      ['再打一次', () => this.retry()],
      ['換個字打', () => this.askAgain()],
      ...(run.kind === 'own' && underway(trip) ? [this.backButton()] : []),
      ...(run.kind === 'week' && trip.day ? [['從星期一重來', () => this.startWeek(trip.week)] as Act] : []),
    ]);
  }

  /** 主線才記帳 */
  private tallyUp() {
    if (this.run.kind !== 'week') return;
    this.trip.broken += this.core.broken;
    this.trip.seconds += this.core.time;
    this.trip.helped ||= this.helped;
  }

  private finishOwn() {
    const { core, run } = this;
    if (run.kind !== 'own') return;
    this.sounds.clear();
    const { text, rival } = run;
    const seconds = core.time;
    const save = saves.load();
    // 有人會打 constructor
    const old = Object.hasOwn(save.words, text) ? save.words[text] : undefined;
    let line = `花了 ${clock(seconds)}，最大的一次垮了 ${core.bestCollapse} 塊。`;
    if (this.helped) line = '有請電腦幫忙，秒數不算。';
    else {
      const gap = rival === undefined ? 0 : rival - Math.floor(seconds);
      if (rival) line = gap > 0 ? `${clock(seconds)}，比他快 ${gap} 秒。` : gap < 0 ? `${clock(seconds)}。他只花了 ${clock(rival)}。` : `${clock(seconds)}，跟他一樣快。再一次分個高下。`;
      else if (old && seconds < old) line = `${clock(seconds)}，比上次快 ${Math.max(1, Math.round(old - seconds))} 秒。`;
      if (!old || seconds < old) {
        // 只留最近打過的四十個字，免得越積越多
        const words = Object.entries({ ...save.words, [text]: Math.round(seconds * 10) / 10 }).slice(-40);
        saves.save({ ...save, words: Object.fromEntries(words) });
      }
    }
    this.finish(replyTo(text).done, line, [
      ['傳給也想打它的人', (button) => this.send(button, `我${this.helped ? '' : `花 ${clock(seconds)}`}把「${text}」打掉了。換你。`, { t: text, ...(this.helped ? {} : { s: String(Math.max(1, Math.floor(seconds))) }) })],
      ['再打一次', () => this.retry()],
      this.backButton(),
    ]);
  }

  private backButton(): Act {
    return [underway(this.trip) ? `回到${dayName(this.trip.day)}` : '改打這一週', () => this.backToWeek()];
  }

  private finishWeek() {
    const { core } = this;
    const hours = weekendHours(core.left, core.wall.bricks.length);
    const { week, broken, seconds, helped } = this.trip;
    const save = saves.load();
    this.trip = newTrip(week + 1);
    this.remember();
    if (!helped) saves.save({ ...saves.load(), weeks: save.weeks + 1, hours: Math.max(save.hours, hours) });
    if (!hours) this.sounds.over();
    const byComputer = this.mode === 'auto';
    const line = `${weekendVerdict(hours, byComputer)}這一週打掉 ${broken.toLocaleString('zh-TW')} 塊，花了 ${clock(seconds)}，特休剩 ${core.lives} 天。${save.hours > hours && !byComputer ? `最好的一次留了 ${save.hours} 小時。` : ''}`;
    this.finish(hours ? `週末還剩 ${hours} 小時。` : '週末沒了。', line, [
      ['再過一週', () => this.backToWeek()],
      ['傳給別人', (button) => this.send(button, `我打完一週，週末還剩 ${hours} 小時。`)],
      ['打自己的字', () => this.askAgain()],
    ]);
    if (byComputer) this.after = { in: 6, run: () => this.backToWeek('auto') };
  }

  private finish(big: string, small: string, acts: Act[]) {
    this.setMode('done');
    // 結果出來了：板子收走，還在掉的東西不要蓋在字和按鈕上
    this.core.closed = true;
    this.core.gifts = [];
    this.scene.notes = [];
    this.say(big, small);
    this.acts.replaceChildren(
      ...acts.map(([label, run]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', (e) => {
          // 用鍵盤按的，手還不在滑鼠上
          this.ready = e.detail > 0;
          this.nudge = 0;
          run(button);
        });
        return button;
      }),
    );
    this.acts.hidden = false;
    this.layout();
    (this.acts.firstElementChild as HTMLElement).focus({ preventScroll: true });
  }

  private retry() {
    this.setMode('you');
    if (this.run.kind === 'own') void this.openOwn(this.run.text);
    else this.open();
  }

  private startWeek(week: number) {
    this.trip = newTrip(week);
    this.backToWeek();
  }

  private backToWeek(mode: Mode = 'you') {
    this.leaveOwn();
    this.setMode(mode);
    this.open();
  }

  private leaveOwn() {
    this.typing++;
    this.loading = false;
    this.run = { kind: 'week' };
    this.input.value = '';
    history.replaceState(null, '', location.pathname);
  }

  private askAgain() {
    this.leaveOwn();
    this.setMode('demo');
    this.open();
    this.demoLine();
    this.input.focus({ preventScroll: true });
  }

  private async send(button: HTMLButtonElement, text: string, params: Record<string, string> = {}) {
    const url = new URL(location.pathname, location.origin);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const label = button.textContent!;
    const result = await share({ text, url: url.href });
    if (result === 'copied') button.textContent = '複製好了，去貼';
    if (result === 'failed') button.textContent = '這個瀏覽器不給複製';
    setTimeout(() => (button.textContent = label), 2200);
  }

  // ── 誰在打 ──

  private setMode(mode: Mode, line?: string) {
    this.mode = mode;
    this.stage.dataset.mode = mode;
    if (mode !== 'done') this.acts.hidden = true;
    if (mode === 'auto' || mode === 'demo') this.helped = true;
    this.autoButton.setAttribute('aria-pressed', String(mode === 'auto'));
    this.autoButton.querySelector('span')!.textContent = mode === 'auto' ? '換我打' : '讓電腦打';
    if (mode === 'demo') this.sounds.music.stop();
    else if (!this.sounds.music.playing) this.sounds.music.start();
    if (line) this.say('', line);
  }

  /** 手真的動了。剛打完字或走開很久的人，從這一刻重新數，球才不會迎面飛出去 */
  private handMoved() {
    if (!this.ready || this.idle > AWAY_SECONDS) this.wait = 0;
    this.ready = true;
    this.idle = 0;
  }

  /** 訪客一動就換他打 */
  private take() {
    if (this.mode === 'you' || this.mode === 'done') return;
    this.handMoved();
    // 這面牆只有電腦碰過。第一次來就從打到一半的牆接手；要比秒數、或這一週打到一半的，給一面完整的
    const fresh = !this.touched && this.core.broken > 0 && (this.run.kind === 'own' || underway(this.trip));
    const helped = this.touched && this.helped;
    // 電腦示範時漏接的，不算你的
    if (!this.touched) this.core.lives = this.run.kind === 'own' ? LIVES : this.trip.lives;
    this.setMode('you');
    this.helped = helped;
    this.touched = true;
    if (document.activeElement === this.input) this.input.blur();
    this.want = this.core.paddle.x;
    this.warm = 0;
    if (this.core.held) this.serveIn = Infinity;
    if (fresh) {
      this.open({ quick: true });
      if (this.run.kind === 'own') this.askServe('換你。');
    } else if (this.core.held) this.askServe('換你。');
    else {
      this.told.add('nail');
      this.say('', '換你。紅磚是釘子，打掉它，整片會垮。');
    }
    this.dashboard();
    this.remember();
  }

  private onKey(key: 'left' | 'right' | 'fire') {
    if (this.mode === 'done') return;
    this.byKey = true;
    if (this.mode !== 'you') {
      this.take();
      return;
    }
    this.handMoved();
    if (key === 'fire') this.fire = true;
  }

  private bind() {
    const { stage, input } = this;
    const on = (e: Event, selector: string) => (e.target as Element).closest(selector) !== null;
    /** control：從按鈕或輸入框上開始滑的。單手拿手機時拇指就在那一帶，滑了算移動板子，沒滑才算按到它 */
    let drag: { id: number; x: number; from: number; moved: boolean; control: boolean } | null = null;
    let slid = false;

    stage.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        // 剛載入時瀏覽器會補一個沒有位移的 move，那不算有人在動
        if (this.mode === 'auto' || this.mode === 'done' || (!e.movementX && !e.movementY)) return;
        if (this.mode === 'demo' && on(e, 'form, [data-floor]')) return;
        this.take();
        this.byKey = false;
        this.nudge += Math.abs(e.movementX) + Math.abs(e.movementY);
        if (this.ready || this.nudge > NUDGE) this.handMoved();
        this.want = e.clientX - stage.getBoundingClientRect().left;
        return;
      }
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > (drag.control ? 14 : 5)) drag.moved = true;
      if (!drag.moved) return;
      if (this.mode !== 'you') {
        this.take();
        drag = { ...drag, x: e.clientX, from: this.core.paddle.x };
        return;
      }
      this.handMoved();
      const half = this.core.paddle.w / 2;
      const to = drag.from + dx * TOUCH_GAIN;
      this.want = Math.max(half, Math.min(this.core.field.w - half, to));
      // 推到牆邊還繼續滑的話，把起點一起帶過去，往回滑才會馬上有反應
      if (to !== this.want) drag = { ...drag, x: e.clientX, from: this.want };
    });
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const control = on(e, 'form, button, a');
      if (e.pointerType === 'mouse') {
        if (control) return;
        this.byKey = false;
        if (this.mode === 'auto' || this.mode === 'demo') this.take();
        else if (this.mode === 'you') this.fire = true;
        this.handMoved();
        return;
      }
      slid = false;
      if (this.isTyping) {
        // 手指在框裡是要移游標
        if (e.target === input) return;
        if (!control) input.blur();
      }
      drag = { id: e.pointerId, x: e.clientX, from: this.core.paddle.x, moved: false, control };
    });
    // 從按鈕上滑開的，放手時瀏覽器可能還是會補一個 click
    stage.addEventListener(
      'click',
      (e) => {
        if (!slid) return;
        slid = false;
        e.preventDefault();
        e.stopPropagation();
      },
      { capture: true },
    );
    stage.addEventListener('pointerup', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const { moved, control } = drag;
      drag = null;
      slid = moved && control;
      if (this.mode === 'done' || (control && !moved)) return;
      if (this.mode !== 'you') this.take();
      else this.fire = true;
      this.handMoved();
    });
    // 變成捲頁了，不算在玩
    stage.addEventListener('pointercancel', () => (drag = null));

    // 游標一開始就在輸入框裡，但框是空的時候，方向鍵和空白鍵是要玩、斜線是要搜尋
    input.addEventListener('keydown', (e) => {
      if (input.value || e.isComposing || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', 'Slash'].includes(e.code) || e.metaKey || e.ctrlKey) return;
      input.blur();
      if (e.code === 'Slash') return;
      e.preventDefault();
      e.stopPropagation();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { code: e.code, key: e.key, bubbles: true }));
    });
    // 注音還沒選字也照砌，每按一個鍵牆就變一次
    const typed = (composing: boolean) => {
      // 選字選到一半不能改框裡的字，會把輸入法弄亂；選完再切
      const kept = capText(input.value);
      const full = kept !== input.value;
      if (full && !composing) {
        const caret = Math.min(input.selectionStart ?? kept.length, kept.length);
        input.value = kept;
        input.setSelectionRange(caret, caret);
      }
      const text = cleanText(kept);
      this.idle = 0;
      this.ready = false;
      this.nudge = 0;
      if (text && this.run.kind === 'own' && this.run.text === text && this.mode === 'you' && this.core.held) {
        // 牆沒變就不用重砌，只要說為什麼打不進去
        this.typing++;
        this.loading = false;
        if (full) this.askServe(FULL);
      } else if (text) {
        this.setMode('you');
        this.sounds.type();
        void this.openOwn(text, { quick: true, full });
      } else if (this.run.kind === 'own' || this.loading) {
        this.typing++;
        this.loading = false;
        this.run = { kind: 'week' };
        this.setMode('demo');
        this.open({ quick: true });
        this.demoLine();
      }
    };
    input.addEventListener('input', (e) => typed((e as InputEvent).isComposing));
    input.addEventListener('compositionend', () => typed(false));
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = cleanText(input.value);
      if (!text) return;
      input.blur();
      history.replaceState(null, '', `?t=${encodeURIComponent(text)}`);
      this.idle = 0;
      this.setMode('you');
      // 手還在鍵盤上。球先黏著，等他握到滑鼠或按空白鍵
      this.ready = false;
      this.nudge = 0;
      this.wait = 0;
      this.serveIn = this.serveOwn();
      // 手機一行放不下兩句，「砌好了」剛才打字時已經看過
      if (this.core.held) this.askServe(this.touch ? '' : replyTo(text).open);
    });

    this.autoButton.addEventListener('click', () => {
      if (this.mode === 'auto') {
        this.take();
        return;
      }
      if (this.mode === 'done') this.retry();
      if (this.mode === 'demo') this.sounds.type();
      this.setMode('auto', '虛線是它算好的路，叉叉是球會落下的地方。');
      if (this.core.held) this.serveIn = 0.6;
    });
    mountMuteButton(this.$<HTMLButtonElement>('mute'));
  }

  // ── 版面 ──

  private onResize() {
    if (!this.scene) return;
    const { width, height } = this.view;
    if (fieldFor(width, height, this.glyphs).mask.w !== this.mask.w && this.core.held && !this.core.broken) {
      // 轉向後排成別的行數比較大；還沒開打，重砌就好
      this.open({ quick: true });
    } else {
      this.core.resize(fieldFor(width, height, this.glyphs, this.mask).field);
      this.scene.resized();
      this.sunk = this.core.drop;
      this.want = undefined;
      this.layout();
    }
    this.loop.step(0);
  }

  private layout() {
    const { field, wall } = this.core;
    const bottom = field.oy + wall.rows * field.cell;
    this.ask.style.setProperty('--left', `${Math.max(20, field.ox)}px`);
    // 手機橫拿時牆下面只剩一點點：結果放不下就往上疊到牆上，不能塞到黑條後面
    const over = this.mode === 'done' ? Math.max(0, bottom + this.ask.offsetHeight + 8 - field.h) : 0;
    this.ask.style.top = `${bottom - over}px`;
    this.ask.dataset.over = String(over > 0);
  }

  /** 牆會往下壓（主管），印在牆下面的字每一格都要跟著它，只在開場排一次會被磚蓋過去 */
  private placeAsk() {
    const { ask } = this;
    const y = Math.round(this.sunk * devicePixelRatio) / devicePixelRatio;
    const at = y ? `translateY(${y}px)` : '';
    if (ask.style.transform !== at) ask.style.transform = at;
    ask.dataset.front = String(this.core.state !== 'play');
  }

  private dashboard() {
    const { run, trip } = this;
    const { lives } = this.core;
    const week = this.$('week');
    week.hidden = run.kind === 'own';
    this.$('own').hidden = run.kind !== 'own';
    if (run.kind === 'own') this.showClock();
    else {
      week.setAttribute('aria-label', `第 ${trip.week + 1} 週，${dayName(trip.day)}`);
      [...week.children].forEach((cell, i) => ((cell as HTMLElement).dataset.is = i < trip.day ? 'past' : i === trip.day ? 'now' : 'later'));
    }
    const leave = this.$('leave');
    leave.setAttribute('aria-label', `特休剩 ${lives} 天`);
    [...leave.querySelectorAll('i')].forEach((el, i) => (el.dataset.used = String(i >= lives)));
  }

  /** 自己的牆比的是秒數 */
  private showClock() {
    if (this.run.kind !== 'own') return;
    const { rival } = this.run;
    const text = `${stopwatch(this.core.time)}${rival ? `　他 ${stopwatch(rival)}` : ''}`;
    const el = this.$('own');
    if (el.textContent !== text) el.textContent = text;
  }

  /** 驗收用：一次打光 */
  private wreck() {
    if (this.core.held) this.core.launch(0.3);
    for (let i = 0; i < this.core.wall.bricks.length; i++) if (this.core.alive[i]) this.core.kill(i);
  }
}
