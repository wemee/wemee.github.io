/**
 * 下樓梯的畫面這一層：把規則（stairs/StairwellCore）、美術（stairs/paint）、聲音接起來，管「現在輪到誰」。
 * DOM（對講機、拾獲單、按鈕）由頁面負責，這裡只透過 StairsUi 告訴它發生了什麼。
 */
import { clamp, createLoop, createParticles, createShake, createSpring, damp, ease, fitCanvas, lerp, reducedMotion, type FittedCanvas, type Loop } from '@/lib/kit';
import { BODY, GLASS, HELL, OPENING, SHAFT, STOREY, STOMP_DROP, boardY, createBuilding, storeyOf, type Board, type Building } from './stairs/building';
import { CAM_START, CLOSE, FIELD, StairwellCore, type Cause, type Dir, type StairwellEvent } from './stairs/StairwellCore';
import { Neighbor } from './stairs/neighbor';
import { drawFrame, type Figure, type Mark, type Pop, type Rival, type RivalId } from './stairs/paint/frame';
import { createPilot, type Pilot } from './stairs/players';
import type { Brain } from './stairs/learner';
import { between, boardRect, clearX, freeGap, shoutX } from './stairs/paint/notes';
import { HAND, INK, Pen, SIGN } from './stairs/paint/pen';
import { Backdrop, type View } from './stairs/paint/scene';
import * as is from './stairs/paint/props';
import { enterRoom, sfx, truck } from './stairs/sounds';

/** demo：張太太自己跑。rewind：倒帶回頂樓。falling：你剛出局，還沒跳出拾獲單。watch：收起拾獲單，看還活著的人繼續跑 */
export type State = 'demo' | 'rewind' | 'play' | 'paused' | 'falling' | 'over' | 'watch';

/** 對手現在怎麼樣 */
export interface Standing {
  id: RivalId;
  alive: boolean;
  hp: number;
  storey: number;
  /** 活了幾秒，還活著就是到現在 */
  seconds: number;
}

export interface Result {
  no: number;
  /** 最深踩到第幾塊 */
  row: number;
  storey: number;
  seconds: number;
  cause: Cause;
  /** 好險幾次、最近的一次差多少 */
  close: number;
  nearest: number;
  /** 垃圾有沒有倒掉 */
  delivered: boolean;
  chang: { storey: number; row: number };
}

export interface StairsUi {
  state(state: State): void;
  hud(hud: { hp: number; storey: number; seconds: number }): void;
  over(result: Result): void;
  /** 對手有人換樓層、扣血或出局 */
  rivals?(list: Standing[]): void;
}

/** 頁首那條細條的高度，天花板水泥就是它 */
const BAR = 52;
const REWIND = 0.55;
/** 一樓。垃圾車剛從這裡開走 */
const GROUND = 5;

interface FlyingPop extends Omit<Pop, 'age'> {
  born: number;
  life: number;
}

const centimetres = (distance: number) => Math.max(1, Math.round(distance));

/** 一個人在畫面上的樣子：把 core 的位置補成會喘氣、會晃垃圾袋的人 */
class Body {
  x = 0;
  y = 0;
  private from = { x: 0, y: 0 };
  private vy = 0;
  private stride = 0;
  private face = 1;
  private ouch = 0;
  private swing = createSpring({ hz: 2.1, damping: 0.2 });
  squash = createSpring({ value: 1, hz: 5.5, damping: 0.32 });
  bag = true;

  constructor(readonly core: StairwellCore) {
    this.sync();
  }

  sync() {
    this.x = this.from.x = this.core.you.x;
    this.y = this.from.y = this.core.you.y;
  }

  update(dt: number, dir: Dir) {
    const { you } = this.core;
    this.from = { x: this.x, y: this.y };
    if (you.dead) {
      // 出局了：人繼續往下掉到看不見
      this.vy = Math.min(this.vy + 0.42, 13);
      this.y += this.vy;
      this.ouch = 1;
    } else {
      this.x = you.x;
      this.y = you.y;
      this.vy = you.vy;
    }
    if (dir) this.face = dir;
    this.stride += Math.abs(you.vx) * 0.085;
    this.ouch = Math.max(0, this.ouch - dt * 2.6);
    this.swing.target = you.on ? Math.abs(you.vx) * 0.13 : clamp(this.vy, -8, 11) * 0.24;
    this.swing.update(dt);
    this.squash.update(dt);
  }

  hurt(vy = this.vy) {
    this.ouch = 1;
    this.vy = vy;
  }

  figure(alpha: number, clock: number): Figure {
    const { you, t } = this.core;
    const blink = !you.dead && you.safe > 0 && Math.floor(you.safe / 5) % 2 === 1;
    const mood = this.ouch > 0 ? 'hurt' : you.on ? (Math.abs(you.vx) > 0.7 ? 'run' : 'stand') : you.vy < 0 ? 'rise' : 'fall';
    return {
      x: lerp(this.from.x, this.x, alpha),
      y: lerp(this.from.y, this.y, alpha),
      alpha: blink ? 0.4 : 1,
      look: { mood, face: this.face, stride: this.stride, swing: this.swing.value, squash: clamp(this.squash.value, 0.7, 1.3), bag: this.bag, t: clock + t * 0.001 },
    };
  }
}

/** 跟你一起跑的高手 */
interface Ace {
  id: 'chairman' | 'kid';
  core: StairwellCore;
  pilot: Pilot;
  body: Body;
  last: string;
}
const ACES = [
  { id: 'chairman', kind: 'rules', x: 150, last: '這不合規定' },
  { id: 'kid', kind: 'model', x: 195, last: '再一次！' },
] as const;

export class StairsGame {
  readonly loop: Loop;
  state: State = 'demo';
  no: number;
  /** 你要走的方向，頁面的按鍵與手指寫進來 */
  dir: Dir = 0;
  core!: StairwellCore;
  chang!: StairwellCore;
  /** 最遠踩到第幾塊（牆上的拖鞋記號） */
  best = 0;
  /** 小孩的腦袋，頁面載好了才放進來。還沒載好的那一局就沒有小孩 */
  brain: Brain | null = null;
  /** 看別人跑的時候快轉幾倍 */
  rate = 1;

  private canvas: FittedCanvas;
  private backdrop = new Backdrop();
  private building!: Building;
  private neighbor!: Neighbor;
  private me!: Body;
  private her!: Body;
  private aces: Ace[] = [];
  private after: 'demo' | 'play' = 'demo';

  private cam = CAM_START;
  private camBefore = CAM_START;
  private clock = 0;
  private real = 0;
  private wait = 0;
  private rewindFrom = CAM_START;
  private hold = 0;
  /** 出局在第幾步，0 是還沒 */
  private endedAt = 0;
  /** 出局之後鏡頭的速度 */
  private pace = 1;

  private slow = 0;
  private flash = 0;
  private spot = 0;
  private closeCount = 0;
  private nearest = Infinity;
  private passed = false;
  private toss: { t: number; x: number; y: number } | null = null;
  private delivered = false;
  private net = { x: 200, hit: 0 };
  private shake = createShake({ max: 9, seconds: 0.5 });
  private bits = createParticles(260);
  private pops: FlyingPop[] = [];
  private springs = new Map<Board, ReturnType<typeof createSpring>>();
  private crushed = new Set<Board>();
  private said = new Set<string>();
  private hudKey = '';
  private rivalKey = '';
  private pilot: Neighbor | null = null;

  constructor(
    box: HTMLElement,
    private ui: StairsUi,
    no: number,
  ) {
    this.no = no;
    this.canvas = fitCanvas(box, { onResize: () => this.loop.step(0) });
    this.canvas.canvas.setAttribute('aria-hidden', 'true');
    this.loop = createLoop({
      element: box,
      update: (dt) => this.update(dt),
      render: (alpha, frame) => this.render(alpha, frame),
      onVisible: (visible) => {
        if (!visible) {
          this.pause();
          truck.stop();
        }
      },
    });
    this.enter(no, 'demo');
    this.loop.start();
    void this.loadFonts();
  }

  /** 招牌與手寫字載好之後，已經畫起來存著的樓層要重畫一次 */
  private async loadFonts() {
    const [sign, hand] = [SIGN, HAND].map((f) => f.replace('{}', '20'));
    await Promise.allSettled([document.fonts.load(sign, '下樓梯'), document.fonts.load(hand, '好險')]);
    this.backdrop.clear();
    this.loop.step(0);
  }

  // ── 換手 ──

  /** 換你。no 不給就是同一棟 */
  play(no = this.no): void {
    this.no = no;
    this.after = 'play';
    this.dir = 0;
    truck.to(0);
    truck.start();
    // 還在頂樓就不用倒帶
    if (this.cam - CAM_START < 30 || reducedMotion()) return this.enter(no, 'play');
    this.startRewind();
    sfx.rewind();
  }

  pause(): void {
    if (this.state !== 'play') return;
    this.set('paused');
    truck.stop();
  }

  resume(): void {
    if (this.state !== 'paused') return;
    this.set('play');
    truck.start();
  }

  /** 收起拾獲單，看還活著的人繼續跑 */
  watch(): void {
    if (this.state !== 'over' || !this.running) return;
    this.rate = 1;
    this.set('watch');
  }

  /** 看夠了，回到拾獲單 */
  unwatch(): void {
    if (this.state === 'watch') this.set('over');
  }

  /** 除了你還有沒有人在跑 */
  private get running(): boolean {
    return [this.chang, ...this.aces.map((ace) => ace.core)].some((core) => !core.you.dead);
  }

  /** 你站在畫面上哪裡（px）：腳的高度、身高。暫停的牌子要避開 */
  get standing(): { feet: number; tall: number } {
    return { feet: BAR + (this.me.y - this.cam) * this.scale, tall: 64 * this.scale };
  }

  private set(state: State) {
    this.state = state;
    this.ui.state(state);
  }

  private startRewind() {
    // 不管跑到多深，都只倒最後三層，不讓人等
    this.rewindFrom = Math.min(this.cam, CAM_START + STOREY * 3);
    this.building = createBuilding(this.no);
    this.wait = 0;
    this.set('rewind');
  }

  private enter(no: number, state: 'demo' | 'play') {
    this.building = createBuilding(no);
    this.core = new StairwellCore(this.building);
    this.chang = new StairwellCore(this.building);
    this.chang.you.x = 40;
    this.neighbor = new Neighbor(this.chang);
    this.pilot = null;
    this.me = new Body(this.core);
    this.her = new Body(this.chang);
    this.aces = [];
    for (const { id, kind, x, last } of state === 'play' ? ACES : []) {
      if (kind === 'model' && !this.brain) continue;
      const core = new StairwellCore(this.building);
      core.you.x = x;
      this.aces.push({ id, core, pilot: createPilot(kind, core, this.brain!), body: new Body(core), last });
    }
    this.cam = this.camBefore = CAM_START;
    this.wait = this.slow = this.flash = this.spot = this.closeCount = this.net.hit = this.endedAt = 0;
    this.pace = 1;
    this.hold = 1.3;
    this.nearest = Infinity;
    this.passed = this.delivered = false;
    this.toss = null;
    this.pops = [];
    this.springs.clear();
    this.crushed.clear();
    this.said.clear();
    this.bits.clear();
    this.hudKey = this.rivalKey = '';
    this.set(state);
    this.hud();
  }

  /** 自己先演的時候 */
  private get demo() {
    return this.state === 'demo' || (this.state === 'rewind' && this.after === 'demo');
  }

  /** 鏡頭跟著誰。換手之後一直是你，出局了也是，不管張太太在哪裡 */
  private get star(): Body {
    return this.demo ? this.her : this.me;
  }

  // ── 每一步 ──

  private update(dt: number) {
    if (this.state === 'paused') return;
    this.clock += dt;
    this.camBefore = this.cam;
    this.bits.update(dt);
    for (const [board, spring] of this.springs) {
      spring.target = this.core.you.on === board && this.state === 'play' ? this.load(board) : 0;
      spring.update(dt);
    }
    this.net.hit = Math.max(0, this.net.hit - dt * 1.5);

    if (this.state === 'rewind') {
      this.wait += dt / REWIND;
      this.cam = lerp(this.rewindFrom, CAM_START, ease.inOutCubic(Math.min(this.wait, 1)));
      if (this.wait >= 1) this.enter(this.no, this.after);
      return;
    }

    if (this.state === 'play') {
      if (this.pilot) this.dir = this.pilot.next();
      this.core.step(this.dir);
      for (const event of this.core.events) this.happened(event);
      this.me.update(dt, this.dir);
      this.beat();
    } else if (this.state !== 'demo') {
      this.me.update(dt, 0);
      // 樓不會因為你出局就停。大家都出局之後才放慢，讓人好好看單子
      this.pace = damp(this.pace, !this.running ? (reducedMotion() ? 0 : 0.3) : 1, 1.2, dt);
      this.core.scroll(this.pace);
    }

    // 剛打開網頁的時候先站一下，讓人看清楚招牌
    if (this.state === 'demo' && this.hold > 0) {
      this.hold -= dt;
      this.her.update(dt, 0);
      return;
    }

    const alive = !this.chang.you.dead;
    const dir = alive ? this.neighbor.next() : 0;
    if (alive) this.chang.step(dir);
    this.her.update(dt, dir);
    for (const event of alive ? this.chang.events : []) this.gossip(event);
    if (this.state === 'demo' && alive) this.beat();
    for (const ace of this.aces) {
      const { core, body } = ace;
      const way = core.you.dead ? 0 : ace.pilot.next();
      const before = core.you.dead;
      if (!before) core.step(way);
      body.update(dt, way);
      if (before) continue;
      for (const event of core.events) {
        if (event.type === 'land') body.squash.kick(-Math.min(event.speed, 10) * 0.7);
        if (event.type === 'hurt') body.hurt();
        if (event.type === 'crush' && this.core.you.dead) this.crushed.add(event.board);
        if (event.type === 'die') this.pop({ x: core.you.x, y: core.you.y - 88, text: ace.last, size: 17, color: '#1d1829', life: 1.5 });
      }
    }

    this.cam = this.star.core.cam;

    if (this.state === 'falling' && (this.wait += dt) > 0.75) {
      this.set('over');
      this.ui.over(this.result());
      if (this.delivered) sfx.stamp();
    }
    // 看到最後一個人也出局，停一下再把單子拿出來
    if (this.state === 'watch') {
      this.wait = this.running ? 0 : this.wait + dt;
      if (this.wait > 1.8) this.set('over');
    }
    if (this.state === 'demo' && !alive && (this.wait += dt) > 1.6) {
      this.after = 'demo';
      this.startRewind();
    }
    this.hud();
  }

  /** 紙箱被你踩著的時候會慢慢扁 */
  private load(board: Board): number {
    return board.kind === 'box' ? 1 - this.core.you.box / 24 : board.kind === 'bed' ? 0.4 : 0;
  }

  /** 樓上跺腳。自己先演的時候只有畫面，不出聲 */
  private beat() {
    const { building, demo } = this;
    const { t, cam, you } = this.star.core;
    const power = building.rumble(t);
    const sag = building.sag(t);
    if (power > 0) {
      if (!demo) sfx.rattle(power);
      // 開場那次來不及看字，字直接噴在砸下來的水泥上
      if (t > OPENING.at + 60 && !this.said.has('dance')) {
        this.said.add('dance');
        this.pop({ x: 200, y: 86, text: '樓上又在跳了', size: 21, color: INK, pinned: true, life: 1.5 });
      }
    } else if (sag > building.sag(t - 1) && sag === building.sag(t + 1)) {
      // 砸到底的那一步
      if (!demo) sfx.stomp();
      this.shake.hit(0.75);
      const tip = cam + sag + GLASS;
      for (let i = 0; i < 6; i++) this.bits.burst({ x: 30 + i * 68, y: tip - 8, count: 4, angle: Math.PI / 2, spread: 1.6, speed: [40, 170], gravity: 520, size: [2, 6], color: ['#d8cdbd', '#b9aca3', '#8f8287'], life: [0.4, 0.9] });
      const gap = you.y - BODY - tip;
      // 就停在頭頂上：讓人看清楚那一點點
      if (gap > 0 && gap < CLOSE) {
        this.loop.freeze(90);
        this.dramatic(0.4);
      }
    }
  }

  /** 剛好躲過。你和自己先演的張太太都會演這一段 */
  private closeCall(cm: number) {
    const { you, t } = this.star.core;
    this.dramatic(0.12);
    this.loop.freeze(70);
    const near = you.x + (you.x > 200 ? -104 : 104);
    const { row } = you.last!;
    const around = [row - 1, row].filter((n) => n >= 0).flatMap((n) => this.building.row(n)).map((b) => boardRect(b, t));
    const x = clearX(near, you.y - 70, 128, 66, around, you);
    this.pop({ x, y: you.y - 45, text: '好險', note: `離玻璃 ${cm} 公分`, size: 44, color: '#e2321f', loud: true, life: 1.3 });
    this.bits.burst({ x: you.x, y: you.y - 24, count: 14, speed: [90, 230], drag: 3, size: [2, 5], color: ['#ffc61a', '#fffbe9', '#e2321f'], life: [0.3, 0.6] });
  }

  private happened(event: StairwellEvent) {
    const { you, cam } = this.core;
    switch (event.type) {
      case 'land': {
        const { board, speed } = event;
        sfx.land(you.x, speed);
        if (event.heal) sfx.heal();
        this.me.squash.kick(-Math.min(speed, 10) * 0.85);
        this.press(board, speed);
        this.bits.burst({ x: you.x, y: board.y, count: 5, angle: -Math.PI / 2, spread: 2.7, speed: [30, 90], gravity: 240, size: [1.5, 4], color: 'rgba(255,250,235,.8)', life: [0.2, 0.45] });
        if (board.kind === 'bed') sfx.bed(you.x);
        if (board.kind === 'treadmill') sfx.belt(you.x);
        if (board.kind === 'lift') sfx.chain(you.x);
        if (this.best && !this.passed && you.deepest > this.best) {
          this.passed = true;
          this.shout('沒來過這麼下面', 30, '#1f6f9f', 1.9);
          sfx.close(5);
        }
        break;
      }
      case 'leave':
        this.stepOff(this.core);
        break;
      case 'close': {
        this.closeCount++;
        const cm = centimetres(event.distance);
        this.nearest = Math.min(this.nearest, cm);
        sfx.whoosh();
        sfx.close(this.closeCount);
        this.closeCall(cm);
        break;
      }
      case 'hurt':
        this.me.hurt();
        this.flash = 1;
        this.loop.freeze(event.cause === 'fall' ? 40 : 80);
        this.shake.hit(event.cause === 'cactus' ? 0.4 : 0.7);
        if (event.cause === 'cactus') sfx.cactus(you.x);
        if (event.cause === 'glass') {
          sfx.glass(you.x);
          this.bits.burst({ x: you.x, y: you.y - 44, count: 22, angle: Math.PI / 2, spread: 2.8, speed: [80, 320], gravity: 700, spin: [-14, 14], size: [3, 8], color: ['#2f8f56', '#57b98a', '#c7e6e4', '#b5742a'], life: [0.4, 0.9] });
        }
        break;
      case 'crush':
        this.crushed.add(event.board);
        sfx.box(you.x);
        this.bits.burst({ x: event.board.x + event.board.width / 2, y: event.board.y + 8, count: 18, angle: Math.PI / 2, spread: 3, speed: [40, 220], gravity: 700, spin: [-10, 10], size: [5, 13], color: ['#cf9f64', '#b07f48', '#e9d1a0'], life: [0.4, 0.8] });
        break;
      case 'awning':
        this.net = { x: clamp(you.x, 70, 330), hit: 1 };
        sfx.awning();
        this.me.squash.kick(5);
        this.pop({ x: you.x, y: cam + FIELD - 96, text: '樓下的遮雨棚：不客氣', size: 18, color: INK, life: 1.5 });
        break;
      case 'storey':
        truck.to(event.storey);
        enterRoom(event.storey);
        if (event.storey === GROUND) this.shout('車剛開走', 44, '#e2321f', 2.2);
        if (event.storey === HELL) this.deliver();
        if (event.storey === HELL + 1) this.shout('回家也是往下', 32, '#4f5fd0', 2.2);
        break;
      case 'die':
        this.endedAt = this.core.t;
        sfx.die();
        truck.stop();
        this.me.hurt(event.cause === 'fall' ? 6 : -5);
        this.shake.hit(0.8);
        this.dramatic(0.5);
        this.wait = 0;
        this.set('falling');
        break;
    }
  }

  /** 踩下去那一塊往下沉一點 */
  private press(board: Board, speed: number) {
    let spring = this.springs.get(board);
    if (!spring) this.springs.set(board, (spring = createSpring({ hz: 4, damping: 0.25 })));
    spring.kick(speed * (board.kind === 'bed' ? 2.6 : 1.2));
    if (this.springs.size > 8) this.springs.delete(this.springs.keys().next().value!);
  }

  /** 到十八樓了：袋子自己飛進車斗 */
  private deliver() {
    this.toss = { t: 0, x: this.core.you.x, y: this.core.you.y - 26 };
    this.me.bag = false;
    this.delivered = true;
    this.dramatic(0.8);
    sfx.toss();
  }

  private gossip(event: StairwellEvent) {
    const say = (key: string, text: string) => {
      if (this.said.has(key)) return;
      this.said.add(key);
      this.pop({ x: this.chang.you.x, y: this.chang.you.y - 74, text, size: 17, color: '#7a3fb0', life: 1.5 });
    };
    if (this.state === 'demo') {
      if (event.type === 'leave') this.stepOff(this.chang);
      if (event.type === 'close') this.closeCall(centimetres(event.distance));
    }
    const ahead = this.chang.you.deepest - this.core.you.deepest;
    if (event.type === 'land') {
      this.her.squash.kick(-Math.min(event.speed, 10) * 0.7);
      if (this.state === 'play' && ahead === 2) say('hurry', storeyOf(this.chang.you.deepest) < GROUND ? '少年仔，車要走了' : '少年仔，還要再下去');
      if (this.state === 'play' && ahead === -3) say('slow', '等我一下啦');
    }
    if (event.type === 'die') say('die', '哎唷我的腰');
  }

  /** 頭快碰到玻璃才踩空的那一下，時間慢下來 */
  private stepOff({ you, cam, t }: StairwellCore) {
    const gap = you.y - BODY - cam - GLASS - this.building.sag(t);
    if (gap < CLOSE) this.dramatic(0.42);
  }

  private dramatic(seconds: number) {
    this.slow = Math.max(this.slow, seconds);
  }

  /** 樓層的大事，寫在你正要經過的那段牆上。from 不給就是腳下那條空隙，同一次落地喊兩句就再往下 */
  private shout(text: string, size: number, color: string, life: number, from = between(this.core.you.last!.row)) {
    const { you, t } = this.core;
    const y = freeGap(from, this.pops.filter((other) => other.loud).map((other) => other.y));
    const x = shoutX(this.building, t, you, y, text.length * size + 24, size * 1.2);
    this.pop({ x, y, text, size, color, life, loud: true });
  }

  private pop(p: Omit<FlyingPop, 'born'>) {
    this.pops.push({ ...p, born: this.real });
  }

  private hud() {
    const { you, t } = this.star.core;
    const standings = this.standings();
    // 看別人跑的時候，對講機跟著還活著、跑最深的那一個
    const lead = this.state === 'watch' ? standings.filter((one) => one.alive).sort((a, b) => b.storey - a.storey)[0] : undefined;
    const hud = lead ? { hp: lead.hp, storey: lead.storey, seconds: Math.floor(t / 60) } : { hp: you.hp, storey: storeyOf(you.deepest), seconds: Math.floor((this.endedAt || t) / 60) };
    const rivalKey = standings.map((one) => `${one.hp}/${one.storey}/${one.alive}`).join();
    if (rivalKey !== this.rivalKey) {
      this.rivalKey = rivalKey;
      this.ui.rivals?.(standings);
    }
    const key = `${hud.hp}/${hud.storey}/${hud.seconds}`;
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.ui.hud(hud);
  }

  private standings(): Standing[] {
    const of = (id: RivalId, { you, t }: StairwellCore) => ({ id, alive: !you.dead, hp: you.hp, storey: storeyOf(you.deepest), seconds: t / 60 });
    return [of('chang', this.chang), ...this.aces.map((ace) => of(ace.id, ace.core))];
  }

  private result(): Result {
    // 張太太還在跑的話，先把她剩下的路算完
    const chang = new StairwellCore(this.building);
    chang.you.x = 40;
    const neighbor = new Neighbor(chang);
    while (!chang.you.dead && chang.t < 60 * 180) chang.step(neighbor.next());
    const { you } = this.core;
    return {
      no: this.no,
      row: you.deepest,
      storey: storeyOf(you.deepest),
      seconds: this.endedAt / 60,
      cause: you.dead ?? 'fall',
      close: this.closeCount,
      nearest: this.nearest,
      delivered: this.delivered,
      chang: { storey: storeyOf(chang.you.deepest), row: chang.you.deepest },
    };
  }

  // ── 畫面 ──

  /** 一個世界單位幾個 CSS px */
  private get scale(): number {
    const { width, height } = this.canvas;
    return Math.min((height - BAR) / FIELD, width / (SHAFT + 12));
  }

  private render(alpha: number, frame: number) {
    this.real += frame;
    this.shake.update(frame);
    this.slow = Math.max(0, this.slow - frame);
    this.loop.timeScale = damp(this.loop.timeScale, this.slow > 0 ? 0.28 : this.state === 'watch' ? this.rate : 1, this.slow > 0 ? 22 : 9, frame);
    this.spot = damp(this.spot, this.slow > 0 && (this.state === 'play' || this.state === 'demo') ? 1 : 0, 9, frame);
    this.flash = Math.max(0, this.flash - frame * 2.6);
    this.pops = this.pops.filter((p) => this.real - p.born < p.life);

    const { ctx: g, canvas, width, height } = this.canvas;
    const dpr = canvas.width / width;
    const { scale } = this;
    const s = scale * dpr;
    // 對齊實際像素，樓層底圖搬過去才不會糊
    const ox = Math.round((width / 2 - (SHAFT / 2) * scale) * dpr);
    const margin = 12 * dpr;
    const view: View = { left: -(ox + margin) / s, right: (canvas.width - ox + margin) / s, scale: s };
    const cam = Math.round(lerp(this.camBefore, this.cam, alpha) * s) / s;
    const depth = (height - BAR) / scale;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = INK;
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(s, 0, 0, s, ox + this.shake.x * dpr, (BAR + this.shake.y) * dpr - cam * s);

    const { demo } = this;
    // 你最清楚，張太太半透明，兩個高手再淡一點。看別人跑的時候就都畫清楚
    const faint = this.state === 'watch' ? 1 : demo ? 1 : 0.62;
    const rival = (id: RivalId, body: Body, alpha: number): Rival => {
      const figure = body.figure(moving, this.clock);
      return { ...figure, id, alpha: figure.alpha * alpha };
    };
    const moving = this.state === 'rewind' ? 0 : alpha;
    const you = this.me.figure(moving, this.clock);
    const chang = this.her.figure(moving, this.clock);
    drawFrame(g, view, this.backdrop, {
      building: this.building,
      cam,
      depth,
      t: this.state === 'rewind' ? 0 : this.star.core.t - 1 + alpha,
      clock: this.clock,
      // 自己先演的時候只有張太太，畫實的
      you: demo ? null : you,
      rivals: [...this.aces.map((ace) => rival(ace.id, ace.body, faint === 1 ? 1 : 0.5)), rival('chang', this.her, faint)],
      squash: (row, i) => this.springs.get(this.building.row(row)[i])?.value ?? 0,
      hidden: (row, i) => this.crushed.has(this.building.row(row)[i]),
      marks: this.marks(),
      pops: this.pops.map((p) => ({ ...p, age: (this.real - p.born) / p.life })),
      awning: this.net.hit > 0 ? this.net : null,
      slab: BAR / scale,
      front: (p) => this.front(p, demo ? chang : you, cam, depth, view, frame),
    });
    if (this.flash > 0) new Pen(g).box(view.left, cam - BAR, view.right - view.left, depth + BAR * 2, `rgba(226,50,31,${this.flash * 0.3})`);

    // 下一層先畫好，捲到的時候才不會頓一下
    this.backdrop.prepare(Math.floor((cam + depth) / STOREY) + 1, view);
  }

  private front(p: Pen, star: Figure, cam: number, depth: number, view: View, frame: number) {
    const { g } = p;
    if (this.spot > 0.02) {
      // 慢動作：四周暗下來，只剩你和那排玻璃
      const light = g.createRadialGradient(star.x, star.y - 24, 40, star.x, star.y - 24, 330);
      light.addColorStop(0, 'rgba(24,14,44,0)');
      light.addColorStop(1, `rgba(24,14,44,${0.62 * this.spot})`);
      p.box(view.left, cam - BAR, view.right - view.left, depth + BAR * 2, light);
      p.at(star.x, star.y, (q) => {
        for (let i = 0; i < 9; i++) q.line(`rgba(255,251,233,${0.5 * this.spot})`, 1.6, -26 + i * 6.5, -66 - (i % 3) * 9, -26 + i * 6.5, -92 - (i % 3) * 16);
      });
    }
    this.bits.each((b, t) => {
      g.save();
      g.globalAlpha = Math.min(1, (1 - t) * 2);
      g.translate(b.x, b.y);
      g.rotate(b.rotation);
      g.fillStyle = b.color;
      if (b.spin) g.fillRect(-b.size / 2, -b.size / 3, b.size, b.size * 0.66);
      else {
        g.beginPath();
        g.arc(0, 0, b.size / 2, 0, 7);
        g.fill();
      }
      g.restore();
    });
    if (this.toss) {
      const { toss } = this;
      toss.t += frame / 0.75;
      const u = Math.min(toss.t, 1);
      const x = lerp(toss.x, 212, u);
      const y = lerp(toss.y, HELL * STOREY + 196, u) - Math.sin(u * Math.PI) * 120;
      if (u < 1) p.at(x, y, (q) => is.bag(q, 0, 12, '#ff9db5', 1.15), { angle: u * 7 });
      else {
        this.toss = null;
        this.shake.hit(0.55);
        // 寫在車子上面、第一塊和第二塊踏板中間那段牆
        this.shout('倒掉了', 54, '#e2321f', 2.6, between(HELL * 3 - 2));
        this.bits.burst({ x: 212, y: HELL * STOREY + 190, count: 60, angle: -Math.PI / 2, spread: 2, speed: [120, 420], gravity: 520, spin: [-12, 12], size: [4, 9], color: ['#ffc61a', '#ff9db5', '#fffbe9', '#7cc4e8', '#e2321f'], life: [0.7, 1.5] });
      }
    }
  }

  private marks(): Mark[] {
    return this.best > 2 ? [{ row: this.best, text: '你最深到這', slipper: true }] : [];
  }

  // ── 驗收用（?debug）──

  /** 直接站到第幾層（0 是頂樓，23 是十八樓） */
  goto(storey: number): void {
    if (this.state !== 'play') this.enter(this.no, 'play');
    truck.start();
    for (const core of [this.core, this.chang, ...this.aces.map((ace) => ace.core)]) {
      let row = 0;
      while (storeyOf(row) < storey) row++;
      const board = this.building.row(row)[0];
      Object.assign(core.you, { x: board.x + board.width / 2, y: board.y, vy: 0, on: board, last: board, deepest: row, box: 24, hp: 10 });
      // 時間也跟著快轉，跺腳和對講機的秒數才對得上
      Object.assign(core, { cam: CAM_START, t: 0 });
      while (core.cam < boardY(row) - 330) core.scroll();
    }
    for (const body of [this.me, this.her, ...this.aces.map((ace) => ace.body)]) body.sync();
    this.cam = this.camBefore = this.core.cam;
    truck.to(storey);
    if (storey === HELL) this.deliver();
  }

  /** 讓電腦替你按：手比張太太快、看得比她遠 */
  autopilot(): void {
    this.pilot = new Neighbor(this.core, { reaction: 14, aim: 10, foresight: 2, careless: 0 }, this.no + 1);
  }

  destroy(): void {
    truck.stop();
    this.loop.destroy();
    this.canvas.destroy();
  }
}
