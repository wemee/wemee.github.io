/**
 * 貪吃蛇的瀏覽器端：誰在開、時間怎麼走、什麼時候說什麼話。
 *
 * 蛇在畫面上的位置是 d（走了幾格，有小數）。頭跨過磚縫才決定下一格要往哪走，
 * 再過一小段才真的寫進規則，中間按下的轉彎都還算數。
 */
import {
  canvasToFile, clamp, createKeys, createLoop, createParticles, createShake, createSpring, createStore, damp, debug, ease, fitCanvas,
  lerp, mountMuteButton, onGesture, reducedMotion, shareCanvas, sound,
} from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { Board, CELLS, SIZE, dirBetween, opposite, xOf, yOf, type Dir } from './board';
import { drawChalk, drawLoneHead, drawSnake, makeSkin, pointAt, tailAt, type Pose, type Skin } from './body';
import { Net, drawEyes } from './eyes';
import { brass, drawSlippers, layer, makeDust, makeFloor, makeLight, put, type Ctx, type Layer, type Layout } from './floor';
import { drawFruit, type Fruit } from './fruit';
import { SPAN, decodePath, drawInlay, drawPaving, encodePath, makeKeepsake, pavingSeconds, type Paving } from './keepsake';
import { Lifeline } from './lifeline';
import { Pilot, randomLoop } from './pilot';
import { cicadas, tunes } from './tunes';

type Mode = 'floor' | 'classic' | 'eyes';
/** pilot 走迴路的電腦、net 訓練出來的模型 */
type Driver = 'human' | 'pilot' | 'net';
type Phase = 'run' | 'hold' | 'bonk' | 'rewind' | 'done';

interface Save {
  /** 從三節開始、沒倒帶也沒讓電腦幫忙的最長紀錄 */
  best: number;
  /** 填滿過的路線，新的在前 */
  tiles: string[];
}
const store = createStore<Save>({ key: 'wemee:snake', version: 1, fallback: { best: 0, tiles: [] } });

const FONT = '"Snake Sign"';
/** 電腦養到這麼長就喊換你；從稍短的地方開始，讓人看它吃幾顆 */
const CALL_AT = 80;
const START_AT = 74;
/** 頭跨過磚縫後走到這裡才算數，之前改主意都來得及；要撞上時多給一點 */
const COMMIT = 0.3;
const COMMIT_LATE = 0.5;

const JUICE: [string, string][] = [['#ffb02e', '#e4502a'], ['#ff8f8a', '#c2203f'], ['#f7edd2', '#f0686c']];
const KEY_DIR = { up: 0, down: 1, left: 2, right: 3 } as const;
const KEY_NAME = ['up', 'down', 'left', 'right'] as const;

export function mountSnake(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const el = {
    stage: $('stage'), board: $('board'), count: $('count'), mat: $('mat'), label: $('label'), countText: $('count-text'),
    say: $('say'), hint: $('hint'), inputs: $('inputs'), ending: $('ending'), endTitle: $('end-title'), endText: $('end-text'),
    swap: $<HTMLButtonElement>('swap'), swapNote: $('swap-note'), classic: $<HTMLButtonElement>('classic'),
    eyes: $<HTMLButtonElement>('eyes'), mute: $<HTMLButtonElement>('mute'), again: $<HTMLButtonElement>('again'),
    share: $<HTMLButtonElement>('share'), shareNote: $('share-note'), below: $<HTMLButtonElement>('below'),
  };
  const touch = matchMedia('(hover: none)').matches;
  const save = store.load();
  // 存檔被改壞也要能玩、能存新紀錄
  save.best = Number(save.best) || 0;
  save.tiles = [save.tiles].flat().filter((t) => typeof t === 'string' && decodePath(t));

  /* ───────── 局面 ───────── */

  const rng = createRng();
  let mode: Mode = 'floor';
  let driver: Driver = 'pilot';
  let phase: Phase = 'run';
  let onScreen = true;
  let board = new Board(rng);
  const pilot = new Pilot(rng);
  const lifeline = new Lifeline(rng);
  const net = new Net();

  /** 頭走到第幾格；base 是頭現在所在的那格 */
  let d = 0;
  let before = 0;
  let base = 0;
  let intent: Dir = 3;
  let bend = 1;
  let committed = false;
  let queue: Dir[] = [];
  let clock = 0;
  /** 進入這個 phase 幾秒了 */
  let since = 0;

  let route: number[] = [];
  /** 粉筆畫出來的那一段。給人看的會多畫幾格到尾巴身上，不然只剩一格空地時看不出要往哪鑽 */
  let marks: number[] = [];
  let chalk = 1;
  let hopeful = true;
  /** 倒帶停在死巷裡：粉筆要留到人走出來，不然只能硬背 */
  let guiding = false;
  /** 嘴巴已經碰到第幾步的那一格 */
  let bitten = 0;
  let foodAge = 9;
  let lumps: number[] = [];

  let slow = 0;
  let grace = 0;
  let called = -1;
  let dashHeld = -1;
  let dashTouch = false;
  let firstSwipe = true;
  let hungry = 0;

  /** 從玩家第一次接手開始算 */
  let tally = { own: 0, bot: 0, rewinds: 0, helped: false };
  /** 第幾節是誰吃出來的。倒帶重吃會蓋掉舊的，戰績才不會多算 */
  let eaters: Driver[] = [];
  /** 分享時附的那句話 */
  let brag = '';
  let rewind = { from: 0, to: 0, farther: false, seconds: 1 };
  let paving: Paving | null = null;
  let laid = 0;

  /** 關燈的程度，與開燈時日光燈閃的進度 */
  let dark = 0;
  let lamp = -1;
  let lightsOff = false;

  /* ───────── 畫面素材 ───────── */

  let layout: Layout;
  let floor: Layer;
  let light: Layer;
  let dust: Layer;
  let skin: Skin;
  let inlay: { key: string; layer: Layer } | null = null;
  let slippers: { x: number; y: number; layer: Layer } | null = null;
  let countBox = { x: 0, y: 0, w: 1, h: 1 };
  /** 手機的數字格很窄，「換你」兩個字要連旁邊那行的位置一起用 */
  let callBox = countBox;
  /** 導覽列那一條不鋪花磚，不然上面的字看不到 */
  let stripHeight = 0;
  let dpr = 1;

  const juice = createParticles(160);
  const sparkle: { x: number; y: number; age: number }[] = [];
  const polished = new Uint8Array(CELLS);
  const shake = createShake({ max: 9, maxAngle: 0 });
  const pop = createSpring({ value: 1, hz: 4, damping: 0.35 });
  const air = cicadas();
  let gape = 0;
  let focus = 0;

  const view = fitCanvas(el.stage, {
    onResize: () => {
      rebuild();
      loop.step(0);
    },
  });

  /** 上次排版時盤面多高。手機進關燈模式要讓位給那 28 個數字，盤面會變小 */
  let builtFor = 0;
  function rebuild() {
    builtFor = el.board.offsetHeight;
    dpr = view.canvas.width / view.canvas.clientWidth || 1;
    const origin = el.stage.getBoundingClientRect();
    const rect = (node: Element) => {
      const r = node.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    };
    const snap = (v: number) => Math.round(v * dpr) / dpr;
    const area = rect(el.board);
    const size = Math.min(area.w, area.h);
    const ringShare = area.w < 500 ? 0.36 : 0.56;
    // 一格要是整數個實際像素，蛇身的貼圖才接得密
    const cell = Math.floor((size / (SIZE + ringShare * 2)) * dpr) / dpr;
    const ring = snap(cell * ringShare);
    layout = {
      width: view.width, height: view.height, cell, ring,
      x: snap(area.x + (area.w - cell * SIZE) / 2),
      y: snap(area.y + (area.h - cell * SIZE) / 2),
      bars: [], panels: [],
    };
    for (const node of root.querySelectorAll<HTMLElement>('[data-slab]')) {
      const r = rect(node);
      if (!r.w) continue;
      const tone = node.dataset.slab;
      if (tone === 'green' || tone === 'red') layout.panels.push({ ...r, tone });
      layout.bars.push(
        { x1: r.x, y1: r.y, x2: r.x + r.w, y2: r.y },
        { x1: r.x, y1: r.y + r.h, x2: r.x + r.w, y2: r.y + r.h },
        { x1: r.x, y1: r.y, x2: r.x, y2: r.y + r.h },
        { x1: r.x + r.w, y1: r.y, x2: r.x + r.w, y2: r.y + r.h },
      );
    }
    countBox = rect(el.count);
    // 上次接在數字後面的位移要先拿掉，量到的才是原本的位置
    el.label.style.translate = '';
    const words = rect(el.label);
    const stacked = getComputedStyle(el.label).writingMode === 'horizontal-tb';
    callBox = stacked ? { ...countBox, w: words.x + words.w - countBox.x } : countBox;
    stripHeight = rect(el.count.parentElement!).y;
    const mat = rect(el.mat);
    slippers = null;
    if (mat.w) {
      slippers = { x: mat.x, y: mat.y, layer: layer(mat.w, mat.h, dpr) };
      drawSlippers(slippers.layer.ctx, mat.w / 2, mat.h / 2, mat.h * 0.92);
    }
    floor = makeFloor(layout, dpr);
    light = makeLight(layout, dpr);
    skin = makeSkin(cell, dpr);
    inlay = null;
    sweepAll();
    if (paving) preparePaving();
  }

  /** 全部重新積灰，再把蛇爬過的地方擦掉 */
  function sweepAll() {
    dust = makeDust(layout, dpr);
    polished.fill(0);
    for (const c of board.trail) polished[c] = 1;
    wipe(0, board.at);
  }

  function wipe(from: number, to: number) {
    const { ctx } = dust;
    const pose = poseOf(d);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.scale(layout.cell, layout.cell);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [w, a] of [[0.98, 0.35], [0.8, 1]] as const) {
      ctx.lineWidth = w;
      ctx.strokeStyle = `rgba(0,0,0,${a})`;
      ctx.beginPath();
      const n = Math.max(1, Math.ceil((to - from) * 6));
      for (let k = 0; k <= n; k++) {
        const p = pointAt(pose, lerp(from, to, k / n));
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  const poseOf = (at: number): Pose => ({ board, d: at, intent, bend });

  /* ───────── 說話 ───────── */

  /** 電腦的口氣。hint 是操作，桌機和手機講法不同 */
  function say(text: string, hint: string | [string, string] = '') {
    const line = typeof hint === 'string' ? hint : hint[touch ? 1 : 0];
    if (el.say.textContent !== text) el.say.textContent = text;
    if (el.hint.textContent !== line) el.hint.textContent = line;
  }

  /** 數字旁邊那一行。跟著現在的局面算，不在事件裡設，才不會和數字對不上 */
  function caption(): string {
    if (mode === 'eyes') return '節，平均 27';
    if (mode === 'classic') return save.best ? `節，最好 ${save.best}` : '節';
    return calling() ? `剩${CELLS - lengthNow()}塊磚` : '塊磚還空著';
  }

  /** 招牌上是直書，兩位數要並排站著 */
  let captioned = '';
  function drawCaption() {
    const text = caption();
    if (captioned === text) return;
    captioned = text;
    el.label.replaceChildren(
      ...text.split(/(\d+)/).map((part) => {
        if (!/^\d/.test(part)) return part;
        const digits = document.createElement('span');
        digits.textContent = part;
        return digits;
      }),
    );
  }

  function button(node: HTMLButtonElement, text: string) {
    const name = node.querySelector('b')!;
    if (name.textContent !== text) name.textContent = text;
  }

  /** 每一步都跑，內容沒變就不動 DOM */
  function refresh() {
    root.dataset.mode = mode;
    root.dataset.driver = driver;
    root.dataset.phase = phase;
    button(el.swap, driver === 'human' ? (mode === 'eyes' ? '還給模型' : '還給電腦') : '換我');
    const note = driver !== 'human' || mode === 'eyes' || phase === 'done' ? '' : hopeful ? '還救得回來' : '我也救不了了';
    if (el.swapNote.textContent !== note) el.swapNote.textContent = note;
    root.dataset.hopeful = String(hopeful);
    button(el.classic, mode === 'floor' ? '從三節開始' : '接手長的');
    button(el.eyes, mode === 'eyes' ? (lightsOff ? '開燈' : '關燈') : '看牠眼中的世界');
    el.inputs.hidden = mode !== 'eyes';
  }

  /** 喊了換你，還沒人接手 */
  const calling = () => called >= 0 && driver === 'pilot' && phase === 'run';
  /** 畫面上看得到的長度（嘴巴碰到水果才算） */
  const lengthNow = () => board.lens[clamp(bitten, board.start, board.at)];
  /** 地上的大字：還剩幾塊磚／幾節／換你 */
  const headline = () => (calling() ? '換你' : String(mode === 'floor' ? CELLS - lengthNow() : lengthNow()));

  /* ───────── 開局 ───────── */

  function begin(next: Mode) {
    mode = next;
    pilot.forget();
    if (next === 'floor') {
      const track = randomLoop(rng);
      board = new Board(rng, track.slice(0, START_AT).reverse());
      pilot.start(track, START_AT);
      driver = 'pilot';
    } else {
      board = new Board(rng);
      driver = next === 'classic' ? 'human' : 'net';
      net.reset();
    }
    d = before = base = bitten = board.at;
    lifeline.reset();
    intent = board.dir;
    bend = 1;
    committed = false;
    queue = [];
    lumps = [];
    route = marks = [];
    chalk = 1;
    foodAge = 0;
    slow = grace = hungry = 0;
    called = -1;
    hopeful = true;
    guiding = false;
    paving = null;
    laid = 0;
    lamp = -1;
    lightsOff = next === 'eyes';
    tally = { own: 0, bot: 0, rewinds: 0, helped: false };
    eaters = [];
    sparkle.length = 0;
    juice.clear();
    el.ending.hidden = true;
    keys.enabled = onScreen;
    enter('run');
    refresh();
    if (el.board.offsetHeight !== builtFor) rebuild();
    else sweepAll();
    if (next === 'floor') say(`我在養蛇，已經 ${START_AT} 節。`, ['按方向鍵，隨時換你。', '滑一下，隨時換你。']);
    if (next === 'classic') {
      enter('hold');
      say('老玩法，從三節開始。', ['按方向鍵出發。', '往哪滑，就往哪走。']);
    }
    if (next === 'eyes') {
      say('我是練出來的那個。', '每一步只拿到 28 個數字，其他都是黑的。');
      tunes.dark();
    }
    decide();
    refresh();
  }

  function enter(next: Phase) {
    phase = next;
    if (next !== 'done') root.removeAttribute('data-paved');
    since = 0;
    root.dataset.phase = next;
  }

  /* ───────── 每一格的決定 ───────── */

  function decide() {
    if (board.full || board.dead) return;
    bend = 1;
    if (driver === 'net') {
      intent = board.resolve(net.decide(board));
      showInputs();
      return;
    }
    if (mode === 'eyes') {
      net.look(board);
      showInputs();
    } else {
      const plan = pilot.plan(board);
      lifeline.note(board.at, plan);
      judge(!!plan);
      if (guiding && plan?.kind !== 'squeeze') {
        guiding = false;
        if (plan && driver === 'human') say('你走出來了。', '尾巴又追得到了，跟著它就好。');
      }
      route = plan?.path ?? [];
      const fruitAt = route.indexOf(board.food);
      marks = fruitAt >= 0 ? route.slice(0, fruitAt + 1) : driver === 'human' && plan ? [...route, ...plan.beyond.slice(0, 6)] : route;
      if (driver === 'pilot') {
        intent = plan ? dirBetween(board.head, plan.path[0]) : pilot.next(board);
        return;
      }
    }
    intent = board.dir;
    while (queue.length) {
      const wanted = queue.shift()!;
      if (wanted === board.dir || wanted === opposite(board.dir)) continue;
      intent = wanted;
      break;
    }
    // 剛接手的前幾格，還沒看懂局面就撞死太冤，先照電腦的路走
    if (grace > 0) {
      grace--;
      if (board.deadly(intent) && route.length) intent = dirBetween(board.head, route[0]);
    }
  }

  function judge(ok: boolean) {
    if (ok === hopeful) return;
    hopeful = ok;
    if (driver === 'human' && phase === 'run') {
      if (ok) say('你走出來了。', '我剛剛真的算不出這條路。');
      else {
        say('這樣我也救不了。', '不過你可以證明我算錯。');
        tunes.hopeless();
      }
    }
    refresh();
  }

  function commit() {
    committed = true;
    const result = board.step(intent);
    if (result === 'dead') {
      bonk();
      return;
    }
    if (driver === 'pilot') {
      hungry = result === 'move' ? hungry + 1 : 0;
      // 極少數接不回迴路的殘局會一直追尾巴，倒回去幾顆水果重新來過（換一條路就解開了）
      if (hungry > 420) {
        hungry = 0;
        const goal = board.length - 6;
        let to = board.at;
        while (to > board.start && board.lens[to] > goal) to--;
        say('繞不進去，我自己倒帶。');
        startRewind(to);
      }
    }
  }

  /** 每秒走幾格 */
  function pace(): number {
    if (driver === 'net') return 8;
    if (driver === 'pilot') {
      if (called >= 0) return since0(called) < 9 ? 2.4 : 8.5;
      return tally.helped ? 9 : 8;
    }
    // 越滿越慢：難的是空間，不是手速
    let v = lerp(6.6, 4.4, clamp((board.length - 20) / 70, 0, 1));
    if (!committed && board.deadly(intent)) return v * 0.42;
    if (dashing()) v *= 2.3;
    return v;
  }
  const since0 = (t: number) => clock - t;

  const dashing = () => {
    if (queue.length || intent !== board.dir) return false;
    return dashTouch || (dashHeld >= 0 && since0(dashHeld) > 0.2 && keys.held(KEY_NAME[intent]));
  };

  /* ───────── 一步一步 ───────── */

  function update(dt: number) {
    clock += dt;
    since += dt;
    before = d;
    slow = Math.max(0, slow - dt);
    foodAge += dt;
    bend = Math.min(1, bend + dt * 13);
    pop.update(dt);
    juice.update(dt);
    for (const s of sparkle) s.age += dt;
    while (sparkle.length && sparkle[0].age > 0.7) sparkle.shift();
    lumps = lumps.map((l) => l + dt * (11 + l * 0.12)).filter((l) => l < board.length + 2);
    air.update(dt, phase !== 'done' && dark < 0.5);
    lampUpdate(dt);

    if (phase === 'run') advance(dt);
    else if (phase === 'bonk' && since > 0.85) afterBonk();
    else if (phase === 'rewind') rewindUpdate();
    else if (phase === 'done') doneUpdate();

    const food = visibleFood();
    const near = food >= 0 ? hypotTo(food) : 9;
    gape = damp(gape, near < 1.55 && phase === 'run' ? 1 : 0, near < 1.55 ? 16 : 24, dt);
    const chalkOn = mode !== 'eyes' && (driver === 'pilot' ? called < 0 : guiding || (phase === 'hold' && tally.rewinds > 0));
    chalk = damp(chalk, chalkOn ? 1 : 0, chalkOn ? 9 : 7, dt);
    focus = damp(focus, slow > 0 || (called >= 0 && since0(called) < 9 && driver === 'pilot') ? 1 : 0, 5, dt);
  }

  function hypotTo(cell: number) {
    const p = pointAt(poseOf(d), d);
    return Math.hypot(xOf(cell) + 0.5 - p.x, yOf(cell) + 0.5 - p.y);
  }

  function advance(dt: number) {
    d += dt * pace() * (slow > 0 ? lerp(1, 0.3, ease.inQuad(slow / 0.7)) : 1);
    const gate = board.deadly(intent) ? COMMIT_LATE : COMMIT;
    if (!committed && d - base >= gate) {
      commit();
      if (phase !== 'run') return;
    }
    if (d - base >= 1) {
      if (board.full) {
        // 最後一顆在下一格裡，嘴巴要再往前一點才咬得到
        d = Math.min(d, base + 1.25);
      } else {
        base++;
        committed = false;
        decide();
      }
    }
    wipe(before, d);
    const cell = board.trail[Math.min(Math.floor(d + 0.3), board.at)];
    if (!polished[cell]) {
      polished[cell] = 1;
      sparkle.push({ x: xOf(cell) + 0.5, y: yOf(cell) + 0.5, age: 0 });
    }
    const mouth = clamp(Math.floor(d - 0.15), board.start, board.at);
    while (bitten < mouth) {
      bitten++;
      if (board.lens[bitten] > board.lens[bitten - 1]) bite(bitten);
    }
    if (mode === 'floor' && driver === 'pilot' && !tally.helped && called < 0 && board.lens[bitten] >= CALL_AT && board.lens[bitten] < CELLS - 4) {
      called = clock;
      say('路線圖我收走了。', ['按方向鍵，蛇就是你的。', '滑一下，蛇就是你的。']);
      tunes.call();
      pop.value = 0.6;
    }
    if (called >= 0 && since0(called) > 9 && el.say.textContent === '路線圖我收走了。') {
      say('不接？那我自己養完。', ['改變主意就按方向鍵。', '改變主意就滑一下。']);
    }
  }

  const visibleFood = () => board.foods[clamp(bitten, board.start, board.at)];
  /** 同一顆水果每次畫都要是同一種 */
  const kindOf = (step: number) => (((board.lens[step] * 7 + board.foods[step] * 3) % 3) + 3) % 3 as Fruit;

  function bite(step: number) {
    const cell = board.trail[step];
    const x = xOf(cell);
    const left = CELLS - board.lens[step];
    lumps.push(0.2);
    foodAge = 0;
    pop.kick(5);
    const kind = kindOf(step - 1);
    juice.burst({ x: x + 0.5, y: yOf(cell) + 0.5, count: 14, speed: [1.2, 4.6], life: [0.25, 0.6], size: [0.05, 0.13], gravity: 5, drag: 3, color: JUICE[kind] });
    tunes.bite(left, x);
    if (driver === 'human') tally.own++;
    if (driver === 'human' || tally.helped) eaters[board.lens[step]] = driver;
    if (!reducedMotion()) loop.freeze(driver === 'human' ? 36 : 0);

    if (board.lens[step] === CELLS) {
      finish();
      return;
    }
    if (mode === 'eyes') return;
    if (driver === 'pilot' && called < 0) {
      if (!tally.helped) say(`我在養蛇，已經 ${board.lens[step]} 節。`, ['按方向鍵，隨時換你。', '滑一下，隨時換你。']);
    } else if (driver === 'human' && hopeful) {
      if (left === 10) say('剩十塊。', '慢慢來，我不會催你。');
      else if (left === 4) say('剩四塊。', '先看尾巴，再看水果。');
      else if (tally.own === 1) say('就是這樣。', '紅尾巴會一直讓路，跟著它就不會死。');
      else if (tally.own === 3) say('很會嘛。', ['同一個方向按住不放，會跑快一點。', '往前再滑一下不放手，會跑快一點。']);
    }
  }

  /* ───────── 撞到與倒帶 ───────── */

  function bonk() {
    enter('bonk');
    shake.hit(0.75);
    tunes.bonk();
    navigator.vibrate?.(40);
    const head = pointAt(poseOf(d), d);
    juice.burst({ x: head.x + head.tx * 0.5, y: head.y + head.ty * 0.5, count: 9, speed: [1, 3], size: [0.05, 0.1], color: ['#fff6d8', '#ffc61a'] });
    if (mode === 'classic' && !tally.helped && !tally.rewinds && board.length > save.best) {
      save.best = board.length;
      store.save(save);
    }
    if (mode === 'eyes') {
      const mine = driver === 'human';
      lightsOn();
      say(
        mine ? `你在黑暗裡走了 ${board.length} 節。` : board.length < 27 ? '原來地板長這樣。' : '原來我把自己圍起來了。',
        mine ? '它也是這樣走的，每一步都是。' : `這次 ${board.length} 節。我練了很久，平均養到 27 節就這樣死。`,
      );
    }
    refresh();
  }

  function afterBonk() {
    if (mode === 'eyes') {
      if (since > 7) begin('eyes');
      return;
    }
    startRewind();
  }

  function startRewind(from = board.at) {
    const { to, farther } = lifeline.back(board, from);
    const back = board.at - to;
    const wall = board.dead;
    rewind = { from: d, to, farther, seconds: clamp((d - to) / 26, 0.35, 1.5) };
    if (tally.helped || driver === 'human') tally.rewinds++;
    tally.helped = true;
    enter('rewind');
    guiding = false;
    route = marks = [];
    lumps = [];
    tunes.rewind(rewind.seconds);
    if (!wall) return;
    if (driver === 'human') say(back > 0 ? `${back} 步前還有救。` : '這一步本來不用死的。');
    else say('真的沒救，我倒帶。');
  }

  function rewindUpdate() {
    const t = Math.min(since / rewind.seconds, 1);
    d = lerp(rewind.from, rewind.to, ease.inOutQuad(t));
    bitten = clamp(Math.floor(d - 0.15), board.start, board.at);
    if (t < 1) return;
    board.rewind(rewind.to);
    d = before = base = board.at;
    bitten = clamp(bitten, board.start, board.at);
    committed = false;
    queue = [];
    foodAge = 0;
    hopeful = true;
    pilot.forget();
    if (driver === 'pilot') {
      enter('run');
      decide();
    } else {
      hold();
      guiding = pilot.plan(board)?.kind === 'squeeze';
      say(el.say.textContent!, advice());
    }
    refresh();
  }

  /** 倒帶停好、粉筆畫出來之後，下面那行小字 */
  function advice() {
    if (tally.rewinds === 1 && mode === 'classic') return '倒帶繼續可以，只是不算紀錄。粉筆是我會走的路。';
    if (rewind.farther) return '那條巷子太窄，這次倒遠一點。粉筆是我會走的路。';
    // 很多人不知道尾巴正要離開的那格可以踩
    if (route.length < 3 && marks.length > route.length) return '直接往尾巴身上走，走到的時候它已經讓開了。';
    return '粉筆是我會走的路，照不照走隨你。';
  }

  /** 停住等人按方向 */
  function hold() {
    enter('hold');
    decide();
    intent = board.dir;
  }

  /* ───────── 換手 ───────── */

  function press(dir: Dir) {
    if (phase === 'done') return;
    if (phase === 'bonk' && mode === 'eyes') return begin('eyes');
    if (phase === 'bonk' || phase === 'rewind') return;
    if (driver !== 'human') return takeOver(dir);
    if (phase === 'hold') {
      if (dir === opposite(board.dir) || board.deadly(dir)) {
        pop.kick(-3);
        tunes.bonk();
        return;
      }
      intent = dir;
      slow = 0.35;
      enter('run');
      if (mode === 'classic' && !tally.helped) say('', ['同一個方向按住不放，會跑快一點。', '不用放手，一直滑就會一直轉。']);
      refresh();
      return;
    }
    const last = queue.length ? queue[queue.length - 1] : intent;
    if (dir === last || dir === opposite(last)) return;
    tunes.turn(xOf(board.head));
    // 這一格還沒走定，直接改；晚按一點點也算
    if (!committed && !queue.length && intent === board.dir) {
      intent = dir;
      bend = d - base < 0.06 ? 1 : 0;
    } else if (queue.length < 2) {
      queue.push(dir);
    }
  }

  function takeOver(dir?: Dir) {
    if (phase !== 'run') return;
    driver = 'human';
    if (mode === 'floor' && !tally.helped) {
      tally = { own: 0, bot: 0, rewinds: 0, helped: true };
      say('蛇是你的了。', ['跟著紅尾巴走就不會死。撐不住按空白鍵還我。', '跟著紅尾巴走就不會死。撐不住就還給我。']);
    } else if (mode === 'eyes') {
      say('換你當我。', '你看到的，就是我看到的全部。');
    } else say('拿去。', '');
    called = -1;
    slow = 0.7;
    grace = mode === 'eyes' ? 0 : 3;
    queue = [];
    if (dir !== undefined && !committed && dir !== opposite(board.dir) && !board.deadly(dir)) {
      bend = 0;
      intent = dir;
    }
    pop.value = 0.7;
    tunes.takeOver();
    refresh();
  }

  function handBack() {
    if (phase === 'done' || phase === 'bonk' || phase === 'rewind') return;
    if (driver !== 'human') return takeOver();
    driver = mode === 'eyes' ? 'net' : 'pilot';
    tally.helped = true;
    queue = [];
    hungry = 0;
    if (phase === 'hold') enter('run');
    if (!committed) decide();
    say(
      mode === 'eyes' ? '好，我繼續摸黑。' : hopeful ? '好，我來。' : '我盡量。',
      mode === 'eyes' ? '' : ['按方向鍵就拿回去。', '滑一下就拿回去。'],
    );
    tunes.handBack();
    refresh();
  }

  /* ───────── 燈 ───────── */

  function lightsOn() {
    lightsOff = false;
    lamp = 0;
  }
  /** 日光燈：閃兩下才亮 */
  const FLICKER: [number, number][] = [[0, 0.1], [0.07, 1], [0.24, 0], [0.31, 1], [0.62, 0]];
  function lampUpdate(dt: number) {
    if (lamp < 0) {
      dark = damp(dark, lightsOff ? 1 : 0, 6, dt);
      return;
    }
    const last = lamp;
    lamp += dt;
    for (const [at, value] of FLICKER) {
      if (lamp < at) break;
      if (last <= at) tunes.lamp(value < 0.5);
      dark = reducedMotion() ? 0 : value;
    }
    if (lamp > 0.8) lamp = -1;
  }

  function showInputs() {
    const cells = el.inputs.querySelectorAll<HTMLElement>('i');
    net.seen.forEach((v, i) => {
      // 最後兩個是有正負號的
      cells[i]?.style.setProperty('--v', (i >= 26 ? Math.abs(v) : v).toFixed(2));
    });
    const scores = net.ai.lastScores;
    const top = scores.length ? Math.max(...scores) : 0;
    el.inputs.querySelectorAll<HTMLElement>('u').forEach((node, i) => node.classList.toggle('pick', scores.length > 0 && scores[i] === top));
  }

  /* ───────── 填滿 ───────── */

  function finish() {
    enter('done');
    route = marks = [];
    tunes.full();
    tally.own = eaters.filter((who) => who === 'human').length;
    tally.bot = eaters.filter((who) => who !== 'human').length;
    const mine = tally.own > 0;
    if (mine) {
      const path = encodePath(board.body());
      save.tiles = [path, ...save.tiles.filter((t) => t !== path)].slice(0, 24);
      if (mode === 'classic' && !tally.helped) save.best = CELLS;
      store.save(save);
      root.dispatchEvent(new CustomEvent('snake:tiles', { detail: save.tiles }));
    }
    el.endTitle.textContent = '滿了。';
    el.endText.textContent = mine
      ? `${record('你', '我')}。你走的這條路燒成了花磚，地板換成你的了。`
      : '這條是我自己養的。一百塊磚，牠一塊都沒漏。走過的路燒成花磚，拿來鋪地剛好。';
    brag = `${record('我', '電腦')}。我走的這條路燒成了花磚。`;
    el.again.textContent = mine ? '再養一條' : '換我養一條';
    el.share.hidden = el.below.hidden = !mine;
    el.shareNote.textContent = '';
    say('', '');
    preparePaving();
    refresh();
  }

  /** 這一局的戰績。畫面上是電腦在說話，分享出去是玩家自己在說 */
  function record(me: string, bot: string) {
    const { own, bot: given, rewinds } = tally;
    const parts = [mode === 'classic' ? `從三節到一百節，${own} 顆是${me}自己吃的` : `最後 ${own + given} 顆，${me}吃了 ${own} 顆`];
    if (given) parts.push(`${bot}幫${me}吃了 ${given} 顆`);
    if (rewinds) parts.push(`倒帶 ${rewinds} 次`);
    if (!given && !rewinds) parts.push(`沒有倒帶，也沒有找${bot}`);
    return parts.join('，');
  }

  function preparePaving(body = board.body()) {
    const from = layout.cell * SPAN;
    const size = layout.width < 700 ? layout.width / 2.5 : clamp(layout.width / 7, 170, 240);
    paving = {
      tile: makeKeepsake(body, size, dpr),
      big: makeKeepsake(body, from, Math.min(dpr, 1.5)),
      size, from,
      x: layout.x + layout.cell * 5,
      y: layout.y + layout.cell * 5,
    };
  }

  /** 蛇先停在滿滿的盤面上讓人看一眼，再變成花磚 */
  const ADMIRE = 1.7;
  /** 花磚開始往外鋪之前，招牌上的字先退場 */
  const SHRINK_START = 0.1;
  function doneUpdate() {
    if (!paving) return;
    const t = since - ADMIRE;
    const all = pavingSeconds(paving, layout.width, layout.height);
    root.toggleAttribute('data-paved', t > SHRINK_START);
    if (t > all - 0.4 && el.ending.hidden) {
      el.ending.hidden = false;
      // 遊戲結束了，方向鍵和空白鍵還給網頁
      keys.enabled = false;
      // 手機沒有鍵盤要接，只會多一個框
      if (tally.own && !touch) el.again.focus({ preventScroll: true });
    }
    // 沒人在玩：展示完自己再養一條
    if (!tally.own && t > all + 9) begin('floor');
  }

  /** 從收藏點進來，直接看鋪好的地板 */
  function showTile(path: string) {
    const body = decodePath(path);
    if (!body) return;
    board = new Board(rng, body);
    d = before = base = bitten = board.at;
    intent = board.dir;
    tally = { own: 1, bot: 0, rewinds: 0, helped: true };
    dark = 0;
    lightsOff = false;
    mode = 'floor';
    enter('done');
    since = ADMIRE;
    laid = 0;
    preparePaving(body);
    el.endTitle.textContent = '你鋪的。';
    el.endText.textContent = '這條路是你走出來的。';
    // 收藏裡只有路線，沒有當時的戰績
    brag = '這條路是我走出來的。';
    el.again.textContent = '再養一條';
    el.share.hidden = el.below.hidden = false;
    el.shareNote.textContent = '';
    el.ending.hidden = true;
    say('', '');
    refresh();
  }

  /* ───────── 畫 ───────── */

  function render(alpha: number, frame: number) {
    const { ctx } = view;
    const { x, y, cell } = layout;
    const at = Math.abs(d - before) > 1 ? d : lerp(before, d, alpha);
    shake.update(frame);
    ctx.save();
    ctx.translate(shake.x, shake.y);
    put(ctx, floor);
    drawHeadline(ctx);
    // 關燈模式那塊地要放 28 個數字
    if (slippers && mode !== 'eyes') put(ctx, slippers.layer, slippers.x, slippers.y);

    const pavedFor = paving && phase === 'done' ? since - ADMIRE : -1;
    // 整個地板都換成花磚之後，底下的蛇就不用畫了
    const covered = pavedFor > 0.35;
    if (!covered) {
      put(ctx, dust, x, y);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(cell, cell);
      drawWorld(ctx, at);
      ctx.restore();
    }
    if (paving && pavedFor > 0) {
      const t = reducedMotion() ? pavedFor + 9 : pavedFor;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, stripHeight + 2, layout.width, layout.height);
      ctx.clip();
      ctx.globalAlpha = Math.min(1, pavedFor / 0.35);
      const now = drawPaving(ctx, paving, layout.width, layout.height, Math.max(0, t - 0.25));
      ctx.restore();
      brass(ctx, 0, stripHeight, layout.width, stripHeight);
      if (now > laid && !reducedMotion()) tunes.clack();
      laid = now;
    }

    ctx.globalCompositeOperation = 'multiply';
    put(ctx, light);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    if (covered) return;

    const pose = poseOf(at);
    const head = pointAt(pose, at);
    const hx = x + head.x * cell;
    const hy = y + head.y * cell;
    if (focus > 0.01) {
      const g = ctx.createRadialGradient(hx, hy, cell * 1.1, hx, hy, cell * 6);
      g.addColorStop(0, 'rgba(24,12,20,0)');
      g.addColorStop(1, `rgba(24,12,20,${0.42 * focus})`);
      ctx.fillStyle = g;
      ctx.fillRect(x - layout.ring, y - layout.ring, cell * SIZE + layout.ring * 2, cell * SIZE + layout.ring * 2);
    }
    if (dark > 0.01) {
      ctx.fillStyle = `rgba(11,10,17,${0.965 * dark})`;
      ctx.fillRect(x - layout.ring, y - layout.ring, cell * SIZE + layout.ring * 2, cell * SIZE + layout.ring * 2);
      ctx.save();
      ctx.globalAlpha = dark;
      ctx.translate(x, y);
      ctx.scale(cell, cell);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-0.2, -0.2, SIZE + 0.4, SIZE + 0.4);
      ctx.clip();
      drawEyes(ctx, net.seen, board.trail[Math.min(base, board.at)], head.x, head.y, clock);
      // 自己的身體也看不到，只有頭
      drawLoneHead(ctx, pose, lookNow());
      ctx.restore();
      ctx.restore();
    }
  }

  const lookNow = () => {
    const flick = (clock % 2.3) / 0.36;
    const wink = (clock % 3.9) / 0.16;
    return {
      gape,
      tongue: gape < 0.1 && flick < 1 && phase !== 'bonk' ? Math.sin(flick * Math.PI) : 0,
      blink: wink < 1 ? Math.sin(wink * Math.PI) : 0,
      dizzy: phase === 'bonk',
    };
  };

  function drawWorld(ctx: Ctx, at: number) {
    const pose = poseOf(at);
    const food = visibleFood();
    const drawRoute = () => chalk > 0.02 && drawChalk(ctx, pose, marks.slice(0, 34), chalk);
    if (driver === 'pilot') drawRoute();
    for (const s of sparkle) star(ctx, s.x, s.y, s.age / 0.7);
    if (food >= 0) {
      const drop = clamp(foodAge / 0.36, 0, 1);
      ctx.save();
      ctx.translate(xOf(food) + 0.5, yOf(food) + 0.5);
      const bob = 1 + 0.035 * Math.sin(clock * 4);
      const lift = reducedMotion() ? 0 : 1 - ease.outBounce(drop);
      ctx.translate(lift * 0.35, -lift * 0.7);
      drawFruit(ctx, kindOf(bitten), 1.06 * bob * (drop < 1 ? 1 + lift * 0.4 : 1), lift);
      ctx.restore();
    }
    drawSnake(ctx, pose, lumps, lookNow(), skin);
    // 給人看的要畫在蛇身上面，才看得出要從哪裡鑽過去
    if (driver === 'human') drawRoute();
    if (phase === 'done') {
      // 填滿的那一刻，一道光從頭跑到尾
      const run = since / 1.3;
      if (run < 1) {
        const s = ease.inOutQuad(run) * board.length;
        for (let k = 0; k < 14; k++) {
          const p = pointAt(pose, Math.max(tailAt(pose), at - s + k * 0.3));
          ctx.fillStyle = `rgba(255,250,214,${0.5 * (1 - Math.abs(k - 7) / 7)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 0.34, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    juice.each((p, t) => {
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - t * 0.5), 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  /** 擦亮一塊磚的閃光 */
  function star(ctx: Ctx, x: number, y: number, t: number) {
    const r = 0.42 * Math.sin(Math.min(t, 1) * Math.PI);
    ctx.fillStyle = `rgba(255,252,232,${0.95 * (1 - t)})`;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + t * 0.6;
      const rr = k % 2 ? r * 0.16 : r;
      ctx.lineTo(x + 0.28 + Math.cos(a) * rr, y - 0.28 + Math.sin(a) * rr);
    }
    ctx.fill();
  }

  function drawHeadline(ctx: Ctx) {
    drawCaption();
    const text = headline();
    const { x, y, w, h } = calling() ? callBox : countBox;
    root.toggleAttribute('data-calling', calling());
    if (inlay?.key !== text) {
      const l = layer(w, h, dpr);
      l.ctx.font = `100px ${FONT}`;
      const wide = l.ctx.measureText(text).width / 100;
      const size = Math.min(h * 0.98, (w - h * 0.12) / wide);
      const left = w < 260 ? h * 0.06 : (w - size * wide) / 2;
      drawInlay(l.ctx, text, left, h * 0.52, size, '#fff6df', FONT);
      inlay = { key: text, layer: l };
      // 手機上數字和後面那行字要接成一句，跟著數字的寬度走
      el.label.style.translate = callBox === countBox ? '' : `${Math.min(0, left + size * wide + 14 - w)}px 0`;
      el.countText.textContent = text;
    }
    ctx.save();
    ctx.translate(x + w * 0.3, y + h / 2);
    ctx.scale(pop.value, pop.value);
    put(ctx, inlay.layer, -w * 0.3, -h / 2);
    ctx.restore();
  }

  /* ───────── 接線 ───────── */

  const loop = createLoop({
    element: el.stage,
    update,
    render,
    onVisible: (visible) => {
      if (!visible) wait();
    },
  });

  /** 人走開了：回來時不要蛇已經在衝 */
  function wait() {
    if (driver !== 'human' || phase !== 'run') return;
    if (committed) {
      // 這一步已經走定，停在下一條磚縫上
      base++;
      committed = false;
    }
    d = before = base;
    hold();
    say('停在這裡等你。', ['按方向鍵繼續。', '滑一下繼續。']);
    refresh();
  }

  const keys = createKeys(
    { up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], swap: ['Space'] },
    {
      press: (action) => {
        if (action === 'swap') return handBack();
        dashHeld = clock;
        press(KEY_DIR[action]);
      },
    },
  );

  // 捲下去看文章時，方向鍵和空白鍵要還給網頁
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    keys.enabled = onScreen && el.ending.hidden;
    if (!onScreen) wait();
  }, { threshold: 0.5 }).observe(el.stage);

  onGesture(el.stage, {
    distance: 22,
    continuous: true,
    start: (p) => {
      const target = p.event.target as Element;
      if (target.closest('button, a')) return false;
      // 填滿之後整個畫面都拿來捲頁；剛填滿的那一下多半還在滑蛇，不要讓頁面跟著跑掉
      if (phase === 'done' && since > 0.6) return false;
      dashTouch = false;
      firstSwipe = true;
      // 手機：數字那一條留給手指捲頁，盤面和下面的地板才是拿來滑的
      return p.event.pointerType === 'mouse' || p.event.clientY - el.stage.getBoundingClientRect().top > layout.y - layout.ring;
    },
    swipe: (name) => {
      const dir = KEY_DIR[name];
      // 重新放上手指、往前推著不放才是要衝；一路拖著轉彎的人只是滑得比較長
      dashTouch = firstSwipe && driver === 'human' && phase === 'run' && dir === intent && !queue.length;
      firstSwipe = false;
      press(dir);
    },
    end: () => (dashTouch = false),
  });

  // 按鈕按完焦點還在上面，方向鍵照樣要能用；空白鍵則由 createKeys 判斷是不是真的要按這顆
  el.swap.addEventListener('click', () => handBack());
  el.classic.addEventListener('click', () => begin(mode === 'floor' ? 'classic' : 'floor'));
  el.eyes.addEventListener('click', async () => {
    if (mode === 'eyes') {
      lightsOff = !lightsOff;
      if (!lightsOff) lightsOn();
      else tunes.dark();
      refresh();
      return;
    }
    el.eyes.disabled = true;
    try {
      if (!net.ai.isLoaded()) say('等一下，我去拿牠的腦袋。', '一個 1.6 MB 的檔案。');
      await net.load();
      begin('eyes');
    } catch {
      say('腦袋沒拿到。', '網路好像斷了，等一下再按一次。');
    }
    el.eyes.disabled = false;
  });
  el.again.addEventListener('click', () => begin('floor'));
  el.share.addEventListener('click', async () => {
    const name = 'snake-floor.png';
    const result = touch
      ? await shareCanvas(postcard(), { name, text: `${brag} https://wemee.github.io/game/snake/` })
      : await download(postcard(), name);
    el.shareNote.textContent = result === 'downloaded' ? '存好了。' : result === 'failed' ? '存不下來，截圖吧。' : '';
  });

  /** 桌機的 Chrome 也有分享面板，但按「存成圖」的人要的是一個檔案 */
  async function download(canvas: HTMLCanvasElement, name: string) {
    try {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await canvasToFile(canvas, name));
      link.download = name;
      link.click();
      // 馬上回收的話 Safari 會下載到空檔
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      return 'downloaded';
    } catch {
      return 'failed';
    }
  }
  mountMuteButton(el.mute);

  /** 存圖用：鋪滿的地板加一行字，不含按鈕 */
  function postcard() {
    const w = 1600;
    const h = 1200;
    const card = layer(w, h, 1);
    const size = 266;
    const tile = makeKeepsake(board.body(), size, 1);
    const p: Paving = { tile, big: tile, size, x: w / 2, y: h / 2 - 60, from: size };
    drawPaving(card.ctx, p, w, h, 99);
    card.ctx.globalCompositeOperation = 'multiply';
    put(card.ctx, makeLight({ ...layout, width: w, height: h, x: 480, y: 220, cell: 90 }, 1));
    card.ctx.globalCompositeOperation = 'source-over';
    card.ctx.fillStyle = '#241b17';
    card.ctx.fillRect(0, h - 128, w, 128);
    drawInlay(card.ctx, '滿了', 56, h - 62, 84, '#efe5cc', FONT);
    card.ctx.fillStyle = '#efe5cc';
    card.ctx.font = '30px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
    card.ctx.textBaseline = 'middle';
    card.ctx.fillText('這塊花磚，是一條蛇填滿一百格走出來的路。', 270, h - 82);
    card.ctx.fillText('wemee.github.io/game/snake', 270, h - 40);
    return card.canvas;
  }

  /* ───────── 開始 ───────── */

  // 字體晚一點才到，到了再把地上的字重畫一次
  document.fonts?.load(`100px ${FONT}`, '0123456789換你滿了').then(() => {
    inlay = null;
    loop.step(0);
  });
  layout = { width: view.width, height: view.height, x: 0, y: 0, cell: 1, ring: 0, bars: [], panels: [] };
  rebuild();
  begin('floor');
  loop.start();

  debug({
    loop, net, pilot, sound,
    get board() { return board; },
    get state() { return { mode, driver, phase, d, base, called, hopeful, dark, tally, length: board.length, at: board.at, since, route: route.length, hidden: el.ending.hidden }; },
    begin, press, handBack, showTile,
    /** 電腦瞬間養到 n 節 */
    grow(n: number) {
      if (committed) base++;
      pilot.forget();
      while (board.length < n && !board.dead && !board.full) board.step(pilot.next(board));
      d = before = base = bitten = board.at;
      committed = false;
      called = -1;
      lumps = [];
      foodAge = 9;
      if (n >= CALL_AT && driver === 'pilot') tally.helped = true;
      sweepAll();
      decide();
    },
    postcard,
  });
  return { showTile, tiles: save.tiles, begin };
}
