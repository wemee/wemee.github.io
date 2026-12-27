/**
 * 摺線下面會動的兩段：
 *   關燈，開燈：兩條練法一模一樣的蛇，一條只看得到 28 個數字，一條看得到整塊地板。
 *   押一條：看得到地板的那條，對上走迴路的電腦。一條快但會死，一條慢但一定鋪滿。
 * 模型怎麼練的、怎麼轉成 .bin：ml-training/snake-eyes/（export.py 的順序要和這裡一致）。
 */
import { createLoop } from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { Board, CELLS, SIZE, xOf, yOf, type Dir } from './board';
import { drawChalk, drawLoneHead, drawSnake, makeSkin, pointAt, type Look, type Pose } from './body';
import { Net, drawEyes, fetchModel, unpack } from './eyes';
import { layer, makeFloor, put, type Layout } from './floor';
import { drawFruit, type Fruit } from './fruit';
import { Pilot } from './pilot';

/* ───────── 腦袋 ───────── */

interface Layer { w: Float32Array; b: Float32Array }

function dense({ w, b }: Layer, x: Float32Array, relu = true) {
  const y = new Float32Array(b.length);
  for (let o = 0; o < y.length; o++) {
    let sum = b[o];
    for (let i = 0, at = o * x.length; i < x.length; i++) sum += w[at + i] * x[i];
    y[o] = relu && sum < 0 ? 0 : sum;
  }
  return y;
}

/** 3×3 卷積，外圍補 0 */
function conv({ w, b }: Layer, x: Float32Array) {
  const from = x.length / CELLS;
  const y = new Float32Array(b.length * CELLS);
  for (let o = 0; o < b.length; o++) y.fill(b[o], o * CELLS, (o + 1) * CELLS);
  for (let i = 0; i < from; i++)
    for (let c = 0; c < CELLS; c++) {
      const v = x[i * CELLS + c];
      if (!v) continue;
      for (let r = Math.max(0, yOf(c) - 1); r <= Math.min(SIZE - 1, yOf(c) + 1); r++)
        for (let q = Math.max(0, xOf(c) - 1); q <= Math.min(SIZE - 1, xOf(c) + 1); q++) {
          const k = (yOf(c) - r + 1) * 3 + xOf(c) - q + 1;
          for (let o = 0; o < b.length; o++) y[o * CELLS + r * SIZE + q] += v * w[(o * from + i) * 9 + k];
        }
    }
  for (let i = 0; i < y.length; i++) if (y[i] < 0) y[i] = 0;
  return y;
}

/** 會開蛇的東西 */
interface Driver {
  reset(seed: string): void;
  decide(board: Board): Dir;
  /** 接下來打算走的路，有的話用粉筆畫出來 */
  readonly route?: readonly number[];
  readonly eyes?: Net;
}

/** 練出來的 */
export class Brain implements Driver {
  private readonly convs: Layer[] = [];
  private readonly denses: Layer[] = [];
  /** 借用原本那雙眼睛算 28 個數字；每走一步只能看一次 */
  readonly eyes = new Net();

  constructor(data: ArrayBuffer, lit: boolean) {
    const raw = unpack(data);
    let at = 0;
    const take = (n: number) => raw.slice(at, (at += n));
    if (lit) for (const [i, o] of [[5, 32], [32, 32], [32, 32]]) this.convs.push({ w: take(i * o * 9), b: take(o) });
    for (const [i, o] of [[lit ? 32 * CELLS + 28 : 28, 256], [256, 256], [256, 4]]) this.denses.push({ w: take(i * o), b: take(o) });
    if (at !== raw.length) throw new Error('模型檔的大小不對');
  }

  reset() {
    this.eyes.reset();
  }

  decide(board: Board): Dir {
    this.eyes.look(board);
    let x = Float32Array.from(this.eyes.seen);
    if (this.convs.length) {
      let see = new Float32Array(5 * CELLS);
      board.body().forEach((c, i) => {
        see[c] = (board.length - i) / CELLS;
        see[CELLS + c] = 1;
      });
      see[2 * CELLS + board.head] = 1;
      see[3 * CELLS + board.food] = 1;
      for (const l of this.convs) see = conv(l, see);
      const both = new Float32Array(see.length + x.length);
      both.set(see);
      both.set(x, see.length);
      x = both;
    }
    this.denses.forEach((l, i) => (x = dense(l, x, i < 2)));
    return x.indexOf(Math.max(...x)) as Dir;
  }
}

/** 走迴路的 */
class Walker implements Driver {
  route: readonly number[] = [];
  private pilot!: Pilot;
  reset(seed: string) {
    this.pilot = new Pilot(createRng(seed));
  }
  decide(board: Board): Dir {
    const dir = this.pilot.next(board);
    const path = this.pilot.plan(board)?.path ?? [];
    this.route = path.slice(0, path.indexOf(board.food) + 1);
    return dir;
  }
}

/* ───────── 一塊地板 ───────── */

const CALM: Look = { gape: 0, tongue: 0, blink: 0, dizzy: false };
const DIZZY: Look = { ...CALM, dizzy: true };

class Pane {
  board = new Board(createRng('still'));
  private driver?: Driver;
  private intent: Dir = 3;
  private walked = 0;
  private readonly out;
  private readonly floor;
  private readonly layout: Layout;
  private readonly skin;
  private readonly count: HTMLElement;
  private readonly note: HTMLElement;
  /** 0 全暗、1 全亮 */
  private light: number;

  constructor(root: HTMLElement, private readonly dark = false) {
    const box = root.querySelector<HTMLElement>('[data-floor]')!;
    this.count = root.querySelector<HTMLElement>('[data-count-now]')!;
    this.note = root.querySelector<HTMLElement>('[data-note]')!;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const size = box.clientWidth;
    const cell = Math.floor((size / (SIZE + 0.72)) * dpr) / dpr;
    const at = (size - cell * SIZE) / 2;
    this.layout = { width: size, height: size, x: at, y: at, cell, ring: cell * 0.36, bars: [], panels: [] };
    this.floor = makeFloor(this.layout, dpr);
    this.skin = makeSkin(cell, dpr);
    this.out = layer(size, size, dpr);
    this.light = dark ? 0 : 1;
    box.replaceChildren(this.out.canvas);
    this.draw(0, 0);
  }

  start(seed: string, driver: Driver) {
    this.driver = driver;
    this.board = new Board(createRng(seed));
    driver.reset(seed);
    this.light = this.dark ? 0 : 1;
    this.walked = 0;
    this.say('');
    this.think();
    this.tell();
  }

  get over() {
    return this.board.dead || this.board.full;
  }
  say(text: string) {
    if (this.note.textContent !== text) this.note.textContent = text;
  }
  private think() {
    if (this.driver && !this.over) this.intent = this.board.resolve(this.driver.decide(this.board));
  }
  private tell() {
    this.count.textContent = `${this.board.length}`;
  }

  /** 往前走 cells 格。回傳這次有沒有剛好結束 */
  walk(cells: number): boolean {
    if (this.over) return false;
    this.walked += cells;
    while (this.walked >= 1 && !this.over) {
      this.walked -= 1;
      this.board.step(this.intent);
      this.think();
      this.tell();
    }
    if (this.over) this.walked = 0;
    return this.over;
  }

  draw(time: number, frame: number) {
    const { ctx } = this.out;
    const { x, y, cell, width } = this.layout;
    const { board, driver } = this;
    // 死了才開燈，讓人看見牠把自己圍成什麼樣子
    if (this.dark && this.over) this.light = Math.min(1, this.light + frame / 0.9);
    const pose: Pose = { board, d: board.at + this.walked, intent: this.intent, bend: 1 };
    const look = board.dead ? DIZZY : CALM;
    put(ctx, this.floor);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(cell, cell);
    if (this.light > 0) {
      if (driver?.route && !this.over) drawChalk(ctx, pose, driver.route, 0.9);
      if (board.food >= 0) {
        ctx.save();
        ctx.translate(xOf(board.food) + 0.5, yOf(board.food) + 0.5);
        drawFruit(ctx, (board.length % 3) as Fruit, 1.06, 0);
        ctx.restore();
      }
      drawSnake(ctx, pose, [], look, this.skin);
    }
    ctx.restore();
    if (this.light >= 1) return;
    ctx.save();
    ctx.globalAlpha = 1 - this.light;
    ctx.fillStyle = 'rgb(11,10,17)';
    ctx.fillRect(0, 0, width, width);
    ctx.translate(x, y);
    ctx.scale(cell, cell);
    ctx.beginPath();
    ctx.rect(-0.2, -0.2, SIZE + 0.4, SIZE + 0.4);
    ctx.clip();
    const head = pointAt(pose, pose.d);
    if (driver?.eyes) drawEyes(ctx, driver.eyes.seen, board.head, head.x, head.y, time);
    drawLoneHead(ctx, pose, look);
    ctx.restore();
  }
}

/* ───────── 兩段 ───────── */

// 兩段用同一條開燈的蛇，只下載一次；沒載到的話下次再試
let litData: Promise<ArrayBuffer> | undefined;
const loadLit = () => (litData ??= fetchModel('/models/snake/lit.bin').catch((e) => {
  litData = undefined;
  throw e;
}));

const NOT_LOADED = '沒載到，再按一次';

/** 兩塊地板並排跑。advance 決定每一格時間兩條各走多少 */
function mountPair(root: HTMLElement, darkFirst: boolean, advance: (panes: Pane[], dt: number, pace: number) => void) {
  let panes: Pane[] = [];
  let time = 0;
  /** 這一局跑了幾秒 */
  let run = 0;
  const loop = createLoop({
    element: root,
    update(dt) {
      time += dt;
      run += dt;
      // 先慢慢走讓人看懂，再越走越快
      advance(panes, dt, Math.min(45, 10 + run * 1.6));
    },
    render: (_, frame) => panes.forEach((p) => p.draw(time, frame)),
  });
  const lay = () => {
    if (!panes.length) panes = [...root.querySelectorAll<HTMLElement>('[data-pane]')].map((box, i) => new Pane(box, darkFirst && !i));
  };
  // 快捲到了才擺地板
  const near = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    near.disconnect();
    lay();
  }, { rootMargin: '300px' });
  near.observe(root);
  return (drivers: Driver[]) => {
    lay();
    run = 0;
    const seed = `${Date.now()}`;
    panes.forEach((p, i) => p.start(seed, drivers[i]));
    loop.start();
  };
}

export function mountLights(root: HTMLElement) {
  const button = root.querySelector<HTMLButtonElement>('[data-lights-go]')!;
  let drivers: Driver[] = [];
  const start = mountPair(root, true, ([dark, lit], dt, pace) => {
    if (dark.walk(dt * pace)) dark.say(`幫牠開燈看：地板還空著 ${CELLS - dark.board.length} 塊，牠把自己圍死了。`);
    // 關燈的那條結束之後，剩下的快轉
    if (lit.walk(dt * (dark.over ? 60 : pace)))
      lit.say(lit.board.full ? '一百塊全部鋪滿。' : `這次沒鋪滿，還差 ${CELLS - lit.board.length} 塊。看得到也會失手。`);
    if (dark.over && lit.over) button.textContent = '再來一局';
  });
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      if (!drivers.length) {
        button.textContent = '蛇在路上……';
        const [dark, lit] = await Promise.all([fetchModel('/models/snake/dark.bin'), loadLit()]);
        drivers = [new Brain(dark, false), new Brain(lit, true)];
      }
      start(drivers);
      button.textContent = '重新開始';
    } catch {
      button.textContent = NOT_LOADED;
    }
    button.disabled = false;
  });
}

export function mountBet(root: HTMLElement) {
  const picks = [...root.querySelectorAll<HTMLButtonElement>('[data-pick]')];
  const says = root.querySelector<HTMLElement>('[data-bet-say]')!;
  const names = ['練出來的', '走迴路的'];
  let drivers: Driver[] = [];
  let pick = 0;
  let played = 0;
  let hits = 0;
  /** 誰先鋪滿；還沒分出來是 -1 */
  let winner = -1;

  const settle = (who: number) => {
    winner = who;
    played++;
    if (who === pick) hits++;
    says.textContent = `${who === pick ? '押中了。' : '沒押中。'}${names[who]}先鋪滿。你押了 ${played} 局，中 ${hits} 局。`;
    picks.forEach((b) => (b.disabled = false));
  };

  const start = mountPair(root, false, (panes, dt, pace) => {
    const [trained, walker] = panes;
    // 練出來的死了就沒有懸念了，另一條快轉到鋪滿
    const speed = trained.board.dead ? 90 : pace;
    // 兩條在同一瞬間鋪滿的話，步數少的贏
    const ended = panes.map((p) => p.walk(dt * speed));
    if (ended[0]) trained.say(trained.board.full ? `鋪滿，走了 ${trained.board.at - trained.board.start} 步。` : `死在 ${trained.board.length} 節，還差 ${CELLS - trained.board.length} 塊。`);
    if (ended[1]) walker.say(`鋪滿，走了 ${walker.board.at - walker.board.start} 步。`);
    if (winner >= 0) return;
    const full = [0, 1].filter((i) => panes[i].board.full).sort((a, b) => panes[a].board.at - panes[b].board.at);
    if (full.length) settle(full[0]);
  });

  picks.forEach((button, i) =>
    button.addEventListener('click', async () => {
      picks.forEach((b) => (b.disabled = true));
      try {
        if (!drivers.length) {
          says.textContent = '蛇在路上……';
          drivers = [new Brain(await loadLit(), true), new Walker()];
        }
        pick = i;
        winner = -1;
        picks.forEach((b, k) => b.setAttribute('aria-pressed', `${k === i}`));
        start(drivers);
        says.textContent = `你押${names[i]}。`;
      } catch {
        says.textContent = NOT_LOADED;
        picks.forEach((b) => (b.disabled = false));
      }
    }),
  );
}
