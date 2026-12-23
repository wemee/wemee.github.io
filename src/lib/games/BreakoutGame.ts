/**
 * 打磚塊的瀏覽器那一層：版面、滑鼠／觸控／鍵盤、流程、聲音。
 * 規則在 breakout/core.ts，畫面在 breakout/scene.ts 與 draw.ts。
 */
import { createKeys, createLoop, createShake, createStore, debug, fitCanvas, lerp, mountMuteButton, reducedMotion, share } from '@/lib/kit';
import { createAutopilot } from './breakout/ai';
import { BreakoutCore, LIVES, type GameEvent, type Twist } from './breakout/core';
import { draw } from './breakout/draw';
import { fieldFor } from './breakout/field';
import { GLYPHS } from './breakout/glyphs';
import { LOOKS, Scene, type LookId } from './breakout/scene';
import { createSounds } from './breakout/sounds';
import { buildWall, cleanText, drawGlyph, packMask, toGlyphs, type Mask } from './breakout/wall';
import { DAYS, clock, dayOf, monthName, paceOf, replyTo, stopwatch, weekendHours, weekendVerdict } from './breakout/week';

/** demo：沒人碰，電腦在示範。you：你在打。auto：你叫電腦打。done：在看結果 */
type Mode = 'demo' | 'you' | 'auto' | 'done';
type Run = { kind: 'week'; week: number; day: number } | { kind: 'own'; text: string; rival?: number };

const IDLE_SECONDS = 14;
const TOUCH_GAIN = 1.3;

const saves = createStore({
  key: 'breakout',
  version: 1,
  fallback: { weeks: 0, hours: 0, words: {} as Record<string, number> },
});

async function loadFont(text: string) {
  const missing = [...text].filter((c) => c !== ' ' && !GLYPHS[c]).join('');
  if (!missing) return;
  // 字型慢或被擋就用系統字，磚牆照砌
  await Promise.race([document.fonts.load('700 40px "Noto Sans TC"', missing), new Promise((ok) => setTimeout(ok, 1500))]).catch(() => {});
}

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

  private run: Run = { kind: 'week', week: 0, day: 0 };
  private mode: Mode = 'demo';
  private core!: BreakoutCore;
  private scene!: Scene;
  private glyphs: Mask[] = [];
  private pilot = createAutopilot();
  private sounds = createSounds();
  private shake = createShake({ max: 16, seconds: 0.5 });
  private drawChar = drawGlyph();

  private lives = LIVES;
  /** 這一週的帳 */
  private tally = { broken: 0, seconds: 0, helped: false };
  private helped = false;
  /** 還沒有人碰過，牆上都是電腦打的 */
  private pristine = true;
  /** 板子想去的地方 */
  private want: number | undefined;
  private fire = false;
  private idle = 0;
  private wait = 0;
  private serveIn = Infinity;
  /** 慢動作（最後一塊）與「慢慢醒來」（剛接手、剛切回分頁） */
  private slow = 0;
  private warm = 1;
  private after: { in: number; run: () => void } | null = null;
  private told = new Set<string>();
  private months = 0;
  private typing = 0;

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
      day: (day: number, week = 0) => { this.run = { kind: 'week', week, day }; this.lives = LIVES; this.setMode('you'); this.open(); },
      bake: async (chars: string) => { await loadFont(chars); return [...chars].map((c) => `  ${c}: '${packMask(this.drawChar(c))}',`).join('\n'); },
    });
  }

  // ── 開一面牆 ──

  private get day() {
    return this.run.kind === 'week' ? dayOf(this.run.week, this.run.day) : null;
  }

  private open({ first = false, quick = false } = {}) {
    const { run, day } = this;
    const word = run.kind === 'own' ? run.text : day!.word;
    this.glyphs = toGlyphs(word, GLYPHS, this.drawChar);
    const { field, mask } = fieldFor(this.view.width, this.view.height, this.glyphs);
    const twist: Twist | undefined = day?.twist;
    const lookId: LookId = day?.look ?? 'day';
    const make = (seed: number) =>
      new BreakoutCore(field, buildWall(mask), { seed, lives: this.lives, twist, pace: run.kind === 'week' ? paceOf(run.week) : 1 });
    const seed = first ? 11 : Math.floor(Math.random() * 1e9);
    this.core = make(seed);
    if (first) this.skipToTheGoodPart(make, seed);
    if (this.scene) this.scene.rebuild(this.core, LOOKS[lookId], { quick, still: this.calm });
    else this.scene = new Scene(this.core, LOOKS[lookId]);

    this.pilot = createAutopilot();
    this.helped = this.mode === 'auto' || this.mode === 'demo';
    this.wait = 0;
    this.months = 0;
    this.after = null;
    this.want = undefined;
    this.idle = 0;
    // 主線一關接一關不要停；自己的字等你準備好
    this.serveIn = run.kind === 'own' && this.mode === 'you' ? Infinity : this.mode === 'you' ? 2.2 : 0.7;
    document.body.dataset.look = lookId;
    this.stage.dataset.word = word;
    this.sounds.setLook(lookId);
    if (!first && !quick) this.sounds.lay(this.core.wall.bricks.length);
    this.layout();
    this.dashboard();
    if (day && !first) this.say(day.twist === 'weekend' ? `週末還剩 48 小時。` : '', day.open);
    else if (first) this.demoLine();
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
  private async openOwn(text: string, quick = false) {
    const token = ++this.typing;
    await loadFont(text);
    if (token === this.typing) this.layOwn(text, { quick, rival: this.run.kind === 'own' && this.run.text === text ? this.run.rival : undefined });
  }

  private layOwn(text: string, { quick = false, rival }: { quick?: boolean; rival?: number } = {}): boolean {
    const glyphs = toGlyphs(text, GLYPHS, this.drawChar);
    if (!glyphs.some((g) => g.rows.some((r) => r.includes('#')))) return false;
    this.run = { kind: 'own', text, rival };
    this.lives = LIVES;
    if (this.mode === 'done') this.mode = 'you';
    this.open({ quick });
    this.setMode(this.mode);
    if (this.mode === 'demo') {
      this.say('', rival ? `有人花 ${clock(rival)}打掉這面牆。${this.touch ? '手指左右滑' : '動一下滑鼠'}，換你。` : `有人想打掉「${text}」。${this.touch ? '手指左右滑' : '動一下滑鼠'}，換你。`);
    } else {
      const typing = document.activeElement === this.input;
      this.say('', `${replyTo(text).open}${!typing ? this.serveHint() : this.touch ? '' : '按 Enter 開打。'}`);
    }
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
      this.idle = 0;
    }
    this.idle += dt;
    if (byHand && this.idle > IDLE_SECONDS && !core.held) this.setMode('demo', '你走開了，電腦先頂著。動一下就還你。');

    scene.aim = byHand && core.held && scene.built ? Math.sin(scene.time * 1.9) * 0.62 : null;
    let launch = false;
    if (core.held && scene.built && !(this.calm && this.mode === 'demo')) {
      this.wait += dt;
      launch = (byHand && this.fire) || this.wait > this.serveIn;
      if (launch) this.wait = 0;
    }
    this.fire = false;

    const aim = scene.aim;
    const x = byHand ? this.want : this.mode === 'done' ? undefined : this.chase(core, this.pilot.think(core));
    if (launch) this.serveIn = Infinity;
    core.step(dt, { x, launch: launch && aim !== null ? aim : launch });
    scene.plan = !byHand && this.mode !== 'done' ? this.pilot.plan : null;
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
    const paused = document.getElementById('sh-search')?.hasAttribute('open');
    this.loop.timeScale = paused ? 0 : (this.slow > 0 ? 0.22 : 1) * lerp(0.12, 1, this.warm ** 2);

    this.shake.update(frame);
    view.clear();
    view.ctx.save();
    view.ctx.translate(this.shake.x, this.shake.y);
    draw(view.ctx, scene, alpha, this.calm);
    view.ctx.restore();
  }

  // ── 說話的那一行 ──

  private say(big: string, small?: string) {
    if (this.big.textContent !== big) this.big.textContent = big;
    this.big.hidden = !big;
    if (small !== undefined && this.small.textContent !== small) this.small.textContent = small;
  }

  /** 一輩子只講一次的提示 */
  private tell(id: string, text: string) {
    if (this.told.has(id) || this.mode !== 'you') return;
    this.told.add(id);
    this.say('', text);
  }

  private demoLine() {
    this.say('', this.calm ? '點一下開始打。' : this.touch ? '現在是電腦在打。手指左右滑，換你。' : '現在是電腦在打。動一下滑鼠，換你。');
  }

  private serveHint() {
    return this.touch ? '放開手指就發球。' : '點一下發球。';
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
        this.say('', e.type === 'extend' ? day!.during! : this.months === 12 ? '收滿十二個月，它不會再長了。' : `${monthName(this.months)}${day!.during}`);
      } else if (e.type === 'miss' && core.state === 'play') {
        this.lives = core.lives;
        this.dashboard();
        this.shake.hit(0.4);
        this.wait = 0;
        this.serveIn = this.mode === 'you' ? Infinity : 0.8;
        const left = core.lives === 1 ? '最後一天特休了。' : `漏接，特休剩 ${core.lives} 天。`;
        this.say('', `${left}${this.mode === 'you' ? this.serveHint() : ''}`);
      } else if (e.type === 'clear') {
        this.onClear();
      } else if (e.type === 'over') {
        this.onOver();
      } else if (e.type === 'launch' && this.mode === 'you' && this.run.kind === 'week') {
        if (this.run.week === 0 && this.run.day === 0) this.tell('nail', '紅磚是釘子。打掉它，整片會垮。');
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
      this.after = { in: 1.6, run: () => this.open() };
      if (run.kind === 'week') this.after.run = () => { this.open(); this.demoLine(); };
      return;
    }
    if (run.kind === 'own') {
      this.finishOwn();
      return;
    }
    this.tallyUp();
    if (day!.twist === 'weekend') {
      this.finishWeek();
      return;
    }
    this.sounds.clear();
    this.lives = core.lives;
    this.say(day!.done, core.bestCollapse >= 12 ? `最大的一次垮了 ${core.bestCollapse} 塊。` : '');
    this.after = {
      in: 1.9,
      run: () => {
        this.run = { ...run, day: run.day + 1 };
        this.open();
      },
    };
  }

  private onOver() {
    const { core, run, day } = this;
    if (this.mode === 'demo') {
      this.after = { in: 1.2, run: () => { this.lives = LIVES; this.open(); } };
      return;
    }
    this.tallyUp();
    if (day?.twist === 'weekend') {
      this.finishWeek();
      return;
    }
    this.sounds.over();
    this.lives = core.lives;
    this.dashboard();
    const word = run.kind === 'own' ? run.text : day!.word;
    this.finish('特休用完了。', `「${word}」還有 ${core.left} 塊，明天它還在。`, [
      ['再打一次', () => this.retry()],
      ['換個字打', () => this.askAgain()],
    ]);
  }

  private tallyUp() {
    this.tally.broken += this.core.broken;
    this.tally.seconds += this.core.time;
    this.tally.helped ||= this.helped;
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
      ['改打這一週', () => this.startWeek(0)],
    ]);
  }

  private finishWeek() {
    const { core, run } = this;
    if (run.kind !== 'week') return;
    const hours = weekendHours(core.left, core.wall.bricks.length);
    const { broken, seconds, helped } = this.tally;
    const save = saves.load();
    if (!helped) saves.save({ ...save, weeks: save.weeks + 1, hours: Math.max(save.hours, hours) });
    if (!hours) this.sounds.over();
    const byComputer = this.mode === 'auto';
    const line = `${weekendVerdict(hours, byComputer)}這一週打掉 ${broken.toLocaleString('zh-TW')} 塊，花了 ${clock(seconds)}，特休剩 ${core.lives} 天。${save.hours > hours && !byComputer ? `最好的一次留了 ${save.hours} 小時。` : ''}`;
    this.finish(hours ? `週末還剩 ${hours} 小時。` : '週末沒了。', line, [
      ['再過一週', () => this.startWeek(run.week + 1)],
      ['傳給別人', (button) => this.send(button, `我打完一週，週末還剩 ${hours} 小時。`)],
      ['打自己的字', () => this.askAgain()],
    ]);
    if (byComputer) this.after = { in: 6, run: () => { this.startWeek(run.week + 1); this.setMode('auto'); } };
  }

  private finish(big: string, small: string, acts: [string, (button: HTMLButtonElement) => void][]) {
    this.setMode('done');
    // 結果出來了，還在掉的東西不要蓋在字上
    this.core.gifts = [];
    this.scene.notes = [];
    this.say(big, small);
    this.acts.replaceChildren(
      ...acts.map(([label, run]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', () => run(button));
        return button;
      }),
    );
    this.acts.hidden = false;
    (this.acts.firstElementChild as HTMLElement).focus({ preventScroll: true });
  }

  private retry() {
    this.lives = LIVES;
    this.setMode('you');
    if (this.run.kind === 'own') void this.openOwn(this.run.text);
    else this.open();
  }

  private startWeek(week: number) {
    this.lives = LIVES;
    this.tally = { broken: 0, seconds: 0, helped: false };
    this.run = { kind: 'week', week, day: 0 };
    this.input.value = '';
    history.replaceState(null, '', location.pathname);
    this.setMode('you');
    this.open();
  }

  private askAgain() {
    this.setMode('demo');
    this.lives = LIVES;
    this.input.value = '';
    this.run = { kind: 'week', week: 0, day: 0 };
    this.tally = { broken: 0, seconds: 0, helped: false };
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

  /** 訪客一動就換他打 */
  private take() {
    this.idle = 0;
    if (this.mode === 'you' || this.mode === 'done') return;
    const fresh = this.pristine && this.run.kind === 'own';
    if (this.pristine) this.helped = false;
    this.pristine = false;
    this.setMode('you');
    if (document.activeElement === this.input) this.input.blur();
    this.want = this.core.paddle.x;
    this.warm = 0;
    if (this.core.held) this.serveIn = Infinity;
    if (fresh && this.core.broken) {
      // 要比秒數，不能從電腦打到一半的牆開始
      this.lives = LIVES;
      this.open({ quick: true });
      this.say('', `換你。${this.serveHint()}`);
    } else if (this.core.held) this.say('', `換你。${this.serveHint()}`);
    else this.say('', '換你。紅磚是釘子，打掉它，整片會垮。');
    this.told.add('nail');
  }

  private onKey(key: 'left' | 'right' | 'fire') {
    if (this.mode === 'done') return;
    if (this.mode !== 'you') {
      this.take();
      return;
    }
    this.idle = 0;
    if (key === 'fire') this.fire = true;
  }

  private bind() {
    const { stage, input } = this;
    const onControl = (e: Event) => (e.target as Element).closest('form, button, a, [data-floor]') !== null;
    let drag: { id: number; x: number; from: number; moved: boolean } | null = null;

    stage.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        // 剛載入時瀏覽器會補一個沒有位移的 move，那不算有人在動
        if (this.mode === 'auto' || this.mode === 'done' || (!e.movementX && !e.movementY)) return;
        if (this.mode === 'demo' && onControl(e)) return;
        this.take();
        this.idle = 0;
        this.want = e.clientX - stage.getBoundingClientRect().left;
        return;
      }
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 5) drag.moved = true;
      if (!drag.moved) return;
      if (this.mode !== 'you') {
        this.take();
        drag = { ...drag, x: e.clientX, from: this.core.paddle.x };
        return;
      }
      this.idle = 0;
      const half = this.core.paddle.w / 2;
      const to = drag.from + dx * TOUCH_GAIN;
      this.want = Math.max(half, Math.min(this.core.field.w - half, to));
      // 推到牆邊還繼續滑的話，把起點一起帶過去，往回滑才會馬上有反應
      if (to !== this.want) drag = { ...drag, x: e.clientX, from: this.want };
    });
    stage.addEventListener('pointerdown', (e) => {
      if (onControl(e) || e.button !== 0) return;
      if (e.pointerType === 'mouse') {
        if (this.mode === 'auto' || this.mode === 'demo') this.take();
        else if (this.mode === 'you') this.fire = true;
        this.idle = 0;
        return;
      }
      if (document.activeElement === input) input.blur();
      drag = { id: e.pointerId, x: e.clientX, from: this.core.paddle.x, moved: false };
    });
    stage.addEventListener('pointerup', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      drag = null;
      if (this.mode === 'done') return;
      if (this.mode !== 'you') this.take();
      else this.fire = true;
      this.idle = 0;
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
    input.addEventListener('input', () => {
      const text = cleanText(input.value);
      if (text) {
        this.setMode('you');
        this.idle = 0;
        this.sounds.type();
        void this.openOwn(text, true);
      } else if (this.run.kind === 'own') {
        this.typing++;
        this.lives = LIVES;
        this.run = { kind: 'week', week: 0, day: 0 };
        this.setMode('demo');
        this.open({ quick: true });
        this.demoLine();
      }
    });
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = cleanText(input.value);
      if (!text) return;
      input.blur();
      history.replaceState(null, '', `?t=${encodeURIComponent(text)}`);
      this.idle = 0;
      this.setMode('you');
      // 手機要先等鍵盤收起來；桌機按下 Enter 就是要開打
      if (this.touch) this.say('', '手指左右滑瞄準，放開就發球。');
      else this.serveIn = 0.5;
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
    const { field, mask } = fieldFor(this.view.width, this.view.height, this.glyphs);
    if (mask.w === this.core.wall.cols) {
      this.core.resize(field);
      this.scene.resized();
      this.want = undefined;
      this.layout();
    } else {
      // 轉向後行數變了，牆的形狀不一樣，只能重砌
      this.open({ quick: true });
    }
    this.loop.step(0);
  }

  private layout() {
    const { field, wall } = this.core;
    this.ask.style.top = `${field.oy + wall.rows * field.cell}px`;
    this.ask.style.setProperty('--left', `${Math.max(20, field.ox)}px`);
  }

  private dashboard() {
    const { run } = this;
    const week = this.$('week');
    week.hidden = run.kind === 'own';
    this.$('own').hidden = run.kind !== 'own';
    if (run.kind === 'own') this.showClock();
    else {
      week.setAttribute('aria-label', `第 ${run.week + 1} 週，星期${DAYS[run.day] === '六日' ? '六' : DAYS[run.day]}`);
      [...week.children].forEach((cell, i) => ((cell as HTMLElement).dataset.is = i < run.day ? 'past' : i === run.day ? 'now' : 'later'));
    }
    const leave = this.$('leave');
    leave.setAttribute('aria-label', `特休剩 ${this.lives} 天`);
    [...leave.querySelectorAll('i')].forEach((el, i) => (el.dataset.used = String(i >= this.lives)));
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
    this.core.held = false;
    for (let i = 0; i < this.core.wall.bricks.length; i++) if (this.core.alive[i]) this.core.kill(i);
  }
}
