/** 把夜空、手、聲音和字接在一起。物理在 Night.ts，畫法在 Renderer.ts，這裡只管「現在演到哪」。 */
import { clamp, createLoop, damp, debug, ease, lerp, mountMuteButton, reducedMotion } from '@/lib/kit';
import { chimes } from './chimes';
import { demoTape } from './demo';
import { NAMES, aim as drawAim, names, strays, toScreen, toWorld, type Aim, type Box } from './ink';
import { DT, HAND_MASS, Night, STEPS, emptyTape, type Hand, type Tape } from './Night';
import { PlainPainter } from './PlainPainter';
import { followRecord, runOf, type Run } from './record';
import { Renderer, type Camera, type Frame } from './Renderer';
import { digits, likeness } from './scale';
import { css, spectrum } from './spectrum';
import { TARGETS, targetById, type Target } from './targets';

/** 誰的手：使用者、自動示範、重播 */
type Act = 'live' | 'demo' | 'replay';
interface Scene {
  target: Target;
  copies: number;
  tape: Tape;
  act: Act;
}

const HUNDRED = 100;
const TRAIL = 250;

export function mountStage(root: HTMLElement): void {
  const $ = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const glCanvas = $<HTMLCanvasElement>('#light');
  const inkCanvas = $<HTMLCanvasElement>('#ink');
  const ink = inkCanvas.getContext('2d')!;
  const say = $<HTMLElement>('#say');
  const gauge = $<HTMLElement>('#gauge');
  const strip = $<HTMLElement>('#strip');
  const ground = $<HTMLElement>('#ground');
  const slit = $<SVGPathElement>('#slit');
  const button = (id: string) => $<HTMLButtonElement>(`#${id}`);
  const calm = reducedMotion();

  let painter: Renderer | PlainPainter = Renderer.create(glCanvas) ?? new PlainPainter(glCanvas);
  let scene: Scene = { target: TARGETS[0], copies: 2, tape: emptyTape(), act: 'live' };
  let night = new Night(scene.target, scene.copies, scene.tape);

  // ── 版面 ──

  const size = { w: 1, h: 1, top: 0, bottom: 1 };
  const camera: Camera = { x: 0, y: 0, cx: 0, cy: 0, scale: 100, upright: false };
  let pixels = 3.6e6;

  const base = (target: Target): number => {
    const [a, b] = camera.upright ? [target.view[1], target.view[0]] : target.view;
    const room = size.bottom - size.top;
    return Math.min((size.w * (camera.upright ? 0.76 : 0.6)) / (2 * a), (room * (camera.upright ? 0.8 : 0.7)) / (2 * b));
  };

  /** 橫的螢幕，高的軌道往右讓，左下角要放字；8 字夠扁，放正中間最好看 */
  const centre = (target: Target, over = false): number => size.w * (camera.upright ? 0.5 : over || size.h < 500 ? 0.62 : target.view[1] < 0.5 ? 0.5 : 0.58);

  const layout = () => {
    const { clientWidth: w, clientHeight: h } = root;
    if (!w || !h) return;
    const upright = w < h * 0.8;
    // 直的螢幕說明與讀數在上面（手會擋住下面），橫的在左下角
    const top = upright ? gauge.offsetTop + gauge.offsetHeight : 52;
    Object.assign(size, { w, h, top, bottom: h - ground.offsetHeight });
    const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(pixels / (w * h)));
    for (const canvas of [glCanvas, inkCanvas]) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ink.setTransform(dpr, 0, 0, dpr, 0, 0);
    camera.upright = upright;
    camera.cx = centre(night.target);
    camera.scale = base(night.target);
    painter.resize();
    measure();
  };

  // ── 手 ──

  const pointer = { x: 0, y: 0, inside: false, down: false, touch: false, still: 0, keys: new Set<string>() };
  let tool: 'hand' | 'throw' = 'hand';
  let mass = 0;
  /** 這次拿起「丟一顆星」之後丟了幾顆 */
  let thrown = 0;
  let aiming: (Aim & { since: number }) | null = null;
  let idle = 0;

  /** 現在算不算伸手。滑鼠停著不動兩秒半，就當作只是放在那裡 */
  const reaching = (): boolean => {
    if (tool !== 'hand' || turn) return false;
    if (pointer.keys.size) return true;
    if (night.playing) return pointer.down;
    return pointer.down || (pointer.inside && !pointer.touch && pointer.still < 2.5);
  };

  const liveHand = (dt: number): Hand | undefined => {
    const on = reaching();
    if (on && night.playing) night.takeOver();
    if (on) scene.act = 'live';
    const heavy = pointer.down && !pointer.touch ? 2 : 1;
    mass = damp(mass, on ? HAND_MASS * heavy : 0, on ? 9 : 16, dt);
    if (mass < 0.004) return undefined;
    const [x, y] = toWorld(camera, pointer.x, pointer.y);
    return { x, y, mass };
  };

  // ── 換場 ──

  let turn: { kind: 'rewind' | 'fade'; at: number; seconds: number; from: number; to: number; next: Scene; night: Night } | null = null;
  let slow = 1;
  let splitSeen = false;
  let revealed = false;
  const lost = new Set<number>();

  const go = (next: Partial<Scene>, seconds = 1.3) => {
    const to = { ...scene, ...next };
    const same = to.target === scene.target && !calm;
    turn = {
      kind: same ? 'rewind' : 'fade',
      at: 0,
      seconds: same ? seconds : 0.7,
      from: head,
      to: Math.max(to.target.preroll, night.oldest),
      next: to,
      night: new Night(to.target, to.copies, to.tape, 0),
    };
    aiming = null;
    mass = 0;
    chimes.hand(0);
    if (same) chimes.rewind(seconds);
  };

  /** 最近一次真的裂開的紀錄，給下面那張圖 */
  let kept: Run | null = null;
  const presentable = () => scene.act === 'live' && night.copies === 2 && night.splitTick >= 0 && seconds(night.splitTick) > 2;

  const open = (next: Scene, ready: Night) => {
    if (presentable()) kept = runOf(night, touched());
    scene = next;
    night = ready;
    night.warm(Infinity);
    painter.load(night);
    head = night.tick;
    splitSeen = false;
    lost.clear();
    slow = 1;
    buildStrip();
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-target]')) {
      b.setAttribute('aria-current', String(b.dataset.target === next.target.id));
    }
    button('target').querySelector('b')!.textContent = next.target.name;
  };

  const fresh = (seconds?: number) => go({ copies: 2, tape: emptyTape(), act: 'live' }, seconds);

  /** 使用者一碰，示範就讓位 */
  const seize = () => {
    idle = 0;
    if (scene.act === 'demo' && !turn) fresh(0.7);
  };

  const hundred = () => {
    const { hands, throws } = scene.tape;
    const blank = !hands.length && !throws.length;
    const tape = blank && scene.target.id === 'eight' ? demoTape(scene.target.preroll) : { hands, throws };
    go({ copies: HUNDRED, tape, act: 'replay' });
  };

  // ── 說話 ──

  let said = '';
  /** 說明佔掉的那一塊 */
  const words: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  const measure = () => {
    const home = root.getBoundingClientRect();
    const box = say.getBoundingClientRect();
    Object.assign(words, { left: 0, top: box.top - home.top - 8, right: box.right - home.left, bottom: box.bottom - home.top + 8 });
  };
  const speak = (key: string, main: string, sub = '') => {
    if (key === said) return;
    said = key;
    say.classList.remove('in');
    // 隔一幀再換字，淡入才會重新開始
    requestAnimationFrame(() => {
      say.querySelector('.main')!.textContent = main;
      say.querySelector('.sub')!.textContent = sub;
      say.classList.add('in');
      measure();
    });
  };

  const seconds = (tick: number) => (night.tick - tick) / 60;
  const touched = () => {
    const at = night.tape.hands.findIndex(Boolean);
    return Math.min(at < 0 ? Infinity : at, night.tape.throws[0]?.tick ?? Infinity);
  };

  const story = () => {
    if (turn) return speak('rewind', '倒帶。', turn.next.copies > 2 ? '同一隻手，換一百個宇宙來。' : '');
    const { target, copies, act } = scene;
    const eight = target.id === 'eight';
    const started = touched();
    const reach = pointer.touch || matchMedia('(hover: none)').matches ? '把手指放上去，你就是下一顆。' : '把滑鼠移進去，你就是下一顆。';
    const invite = eight ? reach.replace('下一顆', '第四顆') : reach;

    if (copies > 2) {
      if (night.splitTick < 0) {
        if (seconds(target.preroll) > 16) return speak('100same', '一百個都一樣。', '這次推得太乾脆，來不及亂。');
        return speak('100', '同一隻手，一百個宇宙。', '第一個和第一百個，開場只差一根頭髮。');
      }
      if (seconds(night.splitTick) < 5) return speak('100open', '散開了。');
      if (!settled() && seconds(night.splitTick) < 14) return speak('100wait', '公式一樣，手也一樣。', '等著看每個宇宙甩掉誰。');
      return speak('100done', '沒有哪一個算錯。', '它們只是開場差了一點點。');
    }

    if (night.splitTick >= 0) {
      const since = seconds(night.splitTick);
      if (since < 2.4) return speak('split', revealed ? '裂開了。' : `等等，怎麼變${['', '', '四', '六', '八', '十', '十二', '十四', '十六'][night.count]}顆？`);
      const [a, b] = night.fates;
      if (a >= 0 && b >= 0 && since > 6.5) {
        const same = a === b;
        return speak(
          'fate',
          same ? `兩邊都甩掉${NAMES[a]}。` : `橘的甩掉${NAMES[a]}，藍的甩掉${NAMES[b]}。`,
          `${same ? '但是飛去不同的地方。' : ''}${act === 'demo' ? '等一下叫一百個來。' : '叫一百個來看看？'}`,
        );
      }
      const held = started < Infinity && act === 'live' ? `從你伸手算起，撐了 ${((night.splitTick - started) / 60).toFixed(1)} 秒。` : '';
      if (since > 9 && held) return speak('held', '它們不會再疊回來了。', held);
      return speak('two', '這裡一直疊著兩個宇宙。', `開場只差一根頭髮，${started === Infinity ? '其他一模一樣。' : act === 'demo' ? '手一模一樣。' : '你的手一模一樣。'}`);
    }
    if (act === 'demo') return speak('demo', '沒人要戳？那我先示範。');
    if (tool === 'throw' && !thrown) return speak('throw', '按住，往外拉，放手。', '按越久越重，拉越長越快。');
    if (started === Infinity) return speak(`calm-${target.id}`, target.calm, target.more ?? invite);
    if (night.loseTick >= 0 && seconds(night.loseTick) > 1.5) {
      return speak('early', '甩掉一顆，就不亂了。', '剩兩顆互繞，很穩。再戳它們一下？');
    }
    if (mass > 0.02) {
      if (mass > HAND_MASS * 1.5) return speak('press', '按住，就有半顆星重。', '太重會把它們直接甩掉。');
      if (tool === 'hand' && seconds(started) < 3) return speak('you', '你有四分之一顆星重。');
      return speak('stir', '好，開始歪了。', '手拿開看看。');
    }
    if (tool === 'throw') return night.count < night.slots ? speak('thrown', '多一顆，更熱鬧。', '再丟？') : speak('full', '夠了，八顆很多了。');
    if (eight && seconds(started) > 24) return speak('strong', '居然撐住了。', '再戳一下？');
    return speak('gone', '手拿開，也回不去了。');
  };

  // ── 一百條譜線 ──

  let lines: { box: HTMLCanvasElement; row: number }[] = [];
  let shown = '';
  const buildStrip = () => {
    const on = night.copies > 2;
    strip.classList.toggle('on', on);
    root.style.setProperty('--rows', String(on ? night.count : 3));
    strip.setAttribute('aria-hidden', String(!on));
    shown = '';
    if (!on) return;
    lines = [];
    strip.replaceChildren(
      ...Array.from({ length: night.count }, (_, row) => {
        const line = document.createElement('div');
        const name = document.createElement('span');
        const box = document.createElement('canvas');
        const total = document.createElement('b');
        name.textContent = NAMES[row];
        line.append(name, box, total);
        lines.push({ box, row });
        return line;
      }),
    );
  };
  const paintStrip = () => {
    const state = night.fates.join();
    if (night.copies <= 2 || state === shown) return;
    shown = state;
    const colors = spectrum(night.copies);
    for (const { box, row } of lines) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = (box.width = Math.round(box.clientWidth * dpr));
      const h = (box.height = Math.round(box.clientHeight * dpr));
      const g = box.getContext('2d')!;
      let n = 0;
      colors.forEach((color, u) => {
        const hit = night.fates[u] === row;
        n += +hit;
        g.fillStyle = hit ? css(color, 0.04) : 'rgb(243 234 216 / 0.07)';
        const x = Math.round((u / night.copies) * w);
        g.fillRect(x, 0, Math.max(1, Math.round(((u + 1) / night.copies) * w) - x - (hit ? 0 : dpr)), h);
      });
      box.nextElementSibling!.textContent = String(n);
    }
    strip.setAttribute('aria-label', `一百個宇宙裡，${lines.map(({ row }) => `甩掉${NAMES[row]}的有 ${night.fates.filter((f) => f === row).length} 個`).join('、')}`);
  };

  // ── 迴圈 ──

  let head = night.tick;
  /** 開場或換場之後幾秒，淡入用；clock 是總共幾秒，天空照它轉 */
  let time = 0;
  let clock = 0;
  let paused = false;
  let zoom = 1;
  let trail = TRAIL;
  let fade = 4;
  let spreadOpen = 0;
  const lens: [number, number, number] = [0, 0, 0];
  let slitAngle = 0.35;
  let slitDrawn = NaN;

  const update = (dt: number) => {
    if (turn || paused) return;
    const hand = liveHand(dt);
    night.advance(night.playing ? undefined : hand);
    if (!night.playing) chimes.hand(mass);
    else chimes.hand(night.hand?.mass ?? 0);

    const apart = night.splitTick >= 0;
    for (const pass of night.passes) chimes.pass(pass, night.copies, apart);
    if (apart && !splitSeen) {
      splitSeen = true;
      chimes.split();
      if (!calm) slow = 0.16;
    }
    for (let u = 0; u < night.copies; u++) {
      if (night.fates[u] < 0 || lost.has(u)) continue;
      lost.add(u);
      chimes.lose((toScreen(camera, night.at(u, night.fates[u], night.tick))[0] / size.w) * 1.6 - 0.8);
    }
  };

  /** 大家都有結局了：鏡頭退回裂開的地方，把整段路一次曝光出來 */
  const settled = () => !turn && night.splitTick >= 0 && seconds(night.splitTick) > 5 && (night.copies > 2 ? enough() : night.fates[0] >= 0 && night.fates[1] >= 0);
  const enough = () => night.fates.filter((f) => f >= 0).length >= 40;

  /** 鏡頭跟著還抱在一起的那些星，被甩掉的就讓它走 */
  const follow = (dt: number) => {
    // 一百個宇宙的譜線會把手機的地面墊高，天空跟著變矮
    size.bottom = size.h - ground.offsetHeight;
    camera.cy = lerp(size.top, size.bottom, camera.upright ? 0.46 : 0.47);
    const over = settled();
    camera.cx = damp(camera.cx, centre(night.target, over), 1.2, dt);
    const usual = base(night.target);
    const room = size.bottom - size.top;

    // [x, y, 質量]。倒帶時是空的，鏡頭就回到正中間
    const kept: [number, number, number][] = [];
    if (over) {
      // 裂開之後一秒，扇子的軸就在那裡
      const pivot = Math.min(night.splitTick + 60, night.tick);
      for (let u = 0; u < night.copies; u++) for (let i = 0; i < night.count; i++) kept.push([...night.at(u, i, pivot), 1]);
    } else if (!turn) {
      // 有結局的宇宙就不追了，除非每一個都有結局
      const undecided = night.fates.some((f) => f < 0);
      const step = Math.max(1, Math.floor(night.copies / 10));
      for (let u = 0; u < night.copies; u += step) {
        if (undecided && night.fates[u] >= 0) continue;
        const core = night.universes[u];
        for (let i = 0; i < core.count; i++) if (!core.escaped(i)) kept.push([core.px[i], core.py[i], core.m[i]]);
      }
    }
    const total = kept.reduce((sum, [, , m]) => sum + m, 0) || 1;
    const cx = kept.reduce((sum, [x, , m]) => sum + x * m, 0) / total;
    const cy = kept.reduce((sum, [, y, m]) => sum + y * m, 0) / total;
    let wide = 0.01;
    let tall = 0.01;
    for (const [x, y] of kept) {
      wide = Math.max(wide, Math.abs(camera.upright ? y - cy : x - cx));
      tall = Math.max(tall, Math.abs(camera.upright ? x - cx : y - cy));
    }
    const room4 = (part: number) => Math.min((size.w * part) / wide, (room * part) / tall) / usual;
    // 剩下兩顆緊緊互繞的時候靠近一點看
    const close = night.loseTick >= 0 ? clamp(room4(0.16), 1, 1.9) : 1;
    const goal = turn ? 1 : over ? (night.copies > 2 ? 0.4 : 0.34) : clamp(room4(0.44), 0.34, 1) * close;
    zoom = damp(zoom, goal, turn ? 5 : over ? 0.9 : goal < zoom ? 1.6 : 0.45, dt);
    camera.scale = usual * zoom;
    const rate = turn ? 6 : over ? 1.1 : night.loseTick >= 0 ? 3 : mass > 0.02 ? 1.4 : 2.2;
    camera.x = damp(camera.x, cx, rate, dt);
    camera.y = damp(camera.y, cy, rate, dt);
    // 兩個宇宙從伸手開始曝光，一百個從快裂開開始（再早都疊成一條白線）
    const since = night.copies > 2 ? night.splitTick - 150 : night.target.preroll;
    const [longest, deepest] = night.copies > 2 ? [800, 1.6] : [1300, 1.3];
    trail = damp(trail, over ? clamp(night.tick - since, TRAIL, longest) : TRAIL, turn ? 4 : 0.9, dt);
    fade = damp(fade, over ? deepest : 4, turn ? 4 : 0.7, dt);
  };

  const moveSlit = (dt: number) => {
    const dome = ground.querySelector('.dome')!.getBoundingClientRect();
    const home = root.getBoundingClientRect();
    const goal = lens[2] > 4 ? clamp(((lens[0] + home.left - dome.left - dome.width / 2) / size.w) * 2.2, -1.15, 1.15) : 0.35;
    slitAngle = damp(slitAngle, goal, 2.2, dt);
    if (Math.abs(slitAngle - slitDrawn) < 0.004) return;
    slitDrawn = slitAngle;
    // 圓頂半徑 50，開口是兩條經線夾起來的一片
    const a = 50 * Math.sin(slitAngle - 0.2);
    const b = 50 * Math.sin(slitAngle + 0.2);
    slit.setAttribute('d', `M0-50A${Math.abs(b).toFixed(2)} 50 0 0 ${b > 0 ? 1 : 0} ${b.toFixed(2)} 0H${a.toFixed(2)}A${Math.abs(a).toFixed(2)} 50 0 0 ${a > 0 ? 0 : 1} 0-50Z`);
  };

  const render = (alpha: number, dt: number) => {
    time += dt;
    clock += dt;
    idle += dt;
    pointer.still += dt;
    let light = Math.min(1, time / 0.6);

    if (turn) {
      turn.at += dt / turn.seconds;
      const t = Math.min(1, turn.at);
      // 倒帶的時候順便把下一場的開場跑好，切過去才不會卡
      turn.night.warm(Math.ceil((turn.next.target.preroll * dt * 1.4) / turn.seconds));
      if (turn.kind === 'rewind') head = lerp(turn.from, turn.to, ease.inOutCubic(t));
      else light *= 1 - ease.inOutCubic(t) * 0.96;
      if (t >= 1) {
        const { next, night: ready } = turn;
        const faded = turn.kind === 'fade';
        turn = null;
        open(next, ready);
        if (faded) {
          time = 0;
          light = 0;
          camera.scale = base(next.target);
          camera.cx = centre(next.target);
          camera.x = camera.y = 0;
          zoom = 1;
        }
      }
    } else {
      // 分家那一下放慢，再慢慢回到正常速度；瞄準的時候也放慢
      slow = damp(slow, 1, 0.75, dt);
      loop.timeScale = aiming ? 0.18 : slow > 0.97 ? 1 : slow;
      head = paused ? night.tick : Math.max(night.tick - 1 + alpha, 0);
    }
    if (night.splitTick >= 0 && !turn && seconds(night.splitTick) > 4 && night.copies === 2) revealed = true;

    follow(dt);
    keysMove(dt);

    // 手的樣子：自己的跟著游標走，重播的從 tape 讀
    const recorded = night.playing || turn ? night.tape.hands[Math.floor(head)] : undefined;
    const weight = recorded ? recorded.mass : mass;
    const reachPx = size.w < 700 ? 116 : size.h < 500 ? 70 : 92;
    if (recorded) [lens[0], lens[1]] = toScreen(camera, [recorded.x, recorded.y]);
    else if (mass > 0.004) [lens[0], lens[1]] = [pointer.x, pointer.y];
    lens[2] = reachPx * Math.sqrt(weight);

    // 一百個宇宙散開多少：看幾個代表離第一個多遠
    let far = 0;
    if (night.copies > 2) {
      for (let k = 1; k <= 8; k++) {
        const u = Math.round((k * (night.copies - 1)) / 8);
        let most = 0;
        for (let i = 0; i < night.count; i++) {
          const [ax, ay] = night.at(0, i, head);
          const [bx, by] = night.at(u, i, head);
          most = Math.max(most, Math.hypot(ax - bx, ay - by));
        }
        far += Math.min(most, 1) / 8;
      }
    }
    spreadOpen = clamp((far - 0.03) / 0.5, 0, 1);

    const frame: Frame = {
      camera,
      head,
      trail,
      fade,
      open: spreadOpen,
      sky: 2.1 + (calm ? 0 : clock) * 0.006,
      pole: camera.upright ? [size.w * 0.5, size.top + (size.bottom - size.top) * 0.5] : [size.w * 0.5, camera.cy],
      lens,
      light,
      time: calm ? 0 : clock,
    };
    painter.draw(frame);

    ink.clearRect(0, 0, size.w, size.h);
    if (night.copies > 2 && !turn) names(ink, camera, night, head, clamp(3.2 - seconds(night.target.preroll), 0, 1));
    if (night.copies <= 2 && !turn) strays(ink, camera, night, head, { left: 0, top: size.top, right: size.w, bottom: size.bottom - (size.h < 500 ? 30 : 60) }, words);
    if (aiming) paintAim(dt);

    const spread = night.spreads[clamp(Math.floor(head) - 1, 0, night.spreads.length - 1)] ?? 0;
    gauge.classList.toggle('on', revealed || night.copies > 2);
    const [zeros, rest] = digits(spread);
    gauge.querySelector('i')!.textContent = zeros;
    gauge.querySelector('b')!.textContent = rest;
    const like = gauge.querySelector('small')!;
    if (like.textContent !== likeness(spread)) like.textContent = likeness(spread);
    gauge.querySelector('em')!.textContent = night.copies > 2 ? '最遠的兩個宇宙' : '兩個宇宙';

    paintStrip();
    moveSlit(dt);
    story();
    direct();
    watchSpeed(dt);
  };
  /** 沒人的時候自己演：示範 → 一百個 → 回到平靜，再等一下 */
  const direct = () => {
    root.classList.toggle('done', scene.copies === 2 && !turn && night.splitTick >= 0 && seconds(night.splitTick) > 6.5 && scene.act === 'live');
    if (turn || paused || calm || aiming) return;
    const { act, copies, target } = scene;
    const ended = night.splitTick >= 0 && seconds(night.splitTick) > (copies > 2 ? 17 : 11);
    if (act === 'demo') {
      if (ended) go(copies > 2 ? { copies: 2, tape: emptyTape(), act: 'live' } : { copies: HUNDRED, tape: demoTape(target.preroll) });
      if (ended && copies > 2) idle = -5;
      return;
    }
    if (act === 'live' && target.id === 'eight' && touched() === Infinity && idle > 5.5) {
      return go({ copies: 2, tape: demoTape(target.preroll), act: 'demo' }, 0.6);
    }
    if (idle > 40 && (ended || night.loseTick >= 0)) {
      idle = 0;
      fresh();
    }
  };

  // 太慢就降解析度，光比清晰重要
  let slowFrames = 0;
  const watchSpeed = (dt: number) => {
    slowFrames = clamp(slowFrames + (dt > 0.024 ? 1 : -0.7), 0, 60);
    if (slowFrames < 60 || pixels < 0.7e6) return;
    slowFrames = 0;
    pixels *= 0.62;
    layout();
  };

  const loop = createLoop({
    element: root,
    update,
    render,
    onVisible(visible) {
      if (!visible) chimes.hand(0);
    },
  });

  // ── 丟星星 ──

  const velocity = (from: [number, number], to: [number, number]): [number, number] => {
    const [ax, ay] = toWorld(camera, ...from);
    const [bx, by] = toWorld(camera, ...to);
    const speed = Math.hypot(bx - ax, by - ay) * 1.7;
    const cap = Math.min(1, 3.2 / Math.max(speed, 0.001));
    return [(bx - ax) * 1.7 * cap, (by - ay) * 1.7 * cap];
  };
  const starOf = ({ from, to, mass: m }: Aim) => {
    const [x, y] = toWorld(camera, ...from);
    const [vx, vy] = Math.hypot(to[0] - from[0], to[1] - from[1]) > 10 ? velocity(from, to) : [0, 0];
    return { mass: m, x, y, vx, vy };
  };
  const paintAim = (dt: number) => {
    if (!aiming) return;
    aiming.since += dt;
    const pulled = Math.hypot(aiming.to[0] - aiming.from[0], aiming.to[1] - aiming.from[1]) > 10;
    if (!pulled && aiming.mass < 1) {
      aiming.mass = Math.min(1, aiming.mass + dt * 0.7);
      chimes.charge(aiming.mass);
    }
    const guess = night.universes[0].clone();
    guess.add(starOf(aiming));
    const path: [number, number][] = [];
    for (let k = 0; k < 60; k++) {
      // 偷看只要大概，步長放大四倍
      for (let s = 0; s < STEPS / 4; s++) guess.step(DT * 4);
      const i = guess.count - 1;
      path.push(toScreen(camera, [guess.px[i], guess.py[i]]));
    }
    drawAim(ink, aiming, path);
  };

  // ── 指標與鍵盤 ──

  const sky = $<HTMLElement>('#sky');
  const place = (event: PointerEvent) => {
    const box = root.getBoundingClientRect();
    pointer.x = event.clientX - box.left;
    pointer.y = event.clientY - box.top;
    pointer.touch = event.pointerType !== 'mouse';
    pointer.still = 0;
    idle = Math.min(idle, 0);
  };
  sky.addEventListener('pointermove', (event) => {
    if (event.movementX === 0 && event.movementY === 0) return;
    place(event);
    pointer.inside = true;
    if (scene.act === 'demo') seize();
    if (aiming) aiming.to = [pointer.x, pointer.y];
  });
  sky.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    place(event);
    pointer.inside = pointer.down = true;
    try {
      sky.setPointerCapture(event.pointerId);
    } catch {
      // 指標已經放開了
    }
    closeTargets();
    if (scene.act === 'demo') return seize();
    if (tool === 'throw' && !turn && night.count < night.slots) {
      aiming = { from: [pointer.x, pointer.y], to: [pointer.x, pointer.y], mass: 0.15, since: 0 };
    }
  });
  const lift = (event: PointerEvent) => {
    if (!event.isPrimary) return;
    pointer.down = false;
    if (pointer.touch) pointer.inside = false;
    if (!aiming) return;
    if (event.type === 'pointerup') {
      const star = starOf(aiming);
      if (night.throwStar(star)) {
        scene.act = 'live';
        thrown++;
        chimes.launch(Math.hypot(star.vx, star.vy));
      }
    }
    aiming = null;
  };
  for (const type of ['pointerup', 'pointercancel'] as const) sky.addEventListener(type, lift);
  sky.addEventListener('pointerleave', () => (pointer.inside = false));

  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const keysMove = (dt: number) => {
    if (!pointer.keys.size) return;
    for (const code of pointer.keys) {
      pointer.x = clamp(pointer.x + ARROWS[code][0] * 330 * dt, 0, size.w);
      pointer.y = clamp(pointer.y + ARROWS[code][1] * 330 * dt, 0, size.bottom);
    }
  };
  sky.addEventListener('keydown', (event) => {
    if (!ARROWS[event.code]) return;
    event.preventDefault();
    idle = 0;
    pointer.touch = false;
    if (scene.act === 'demo') return seize();
    // 鍵盤的手從軌道旁邊開始，不用先找
    if (!pointer.keys.size && mass < 0.01) [pointer.x, pointer.y] = [camera.cx + size.w * 0.12, camera.cy + 60];
    pointer.keys.add(event.code);
  });
  sky.addEventListener('keyup', (event) => pointer.keys.delete(event.code));
  sky.addEventListener('blur', () => pointer.keys.clear());

  // ── 按鈕 ──

  const list = $<HTMLElement>('#targets');
  const closeTargets = () => {
    if (list.hidden) return;
    list.hidden = true;
    button('target').setAttribute('aria-expanded', 'false');
  };
  const setTool = (next: typeof tool) => {
    tool = next;
    button('throw').setAttribute('aria-pressed', String(tool === 'throw'));
    root.dataset.tool = tool;
  };
  const setPaused = (on: boolean) => {
    paused = on;
    button('pause').setAttribute('aria-pressed', String(on));
    button('pause').setAttribute('aria-label', on ? '繼續' : '暫停');
    if (on) chimes.hand(0);
  };
  const press: Record<string, () => void> = {
    again: () => fresh(),
    hundred,
    throw: () => {
      if (scene.act === 'demo') seize();
      setTool(tool === 'throw' ? 'hand' : 'throw');
      thrown = 0;
    },
    pause: () => setPaused(!paused),
    target: () => {
      list.hidden = !list.hidden;
      button('target').setAttribute('aria-expanded', String(!list.hidden));
      if (!list.hidden) list.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
    },
  };
  for (const [id, act] of Object.entries(press)) {
    button(id).addEventListener('click', () => {
      idle = 0;
      if (paused && id !== 'pause') setPaused(false);
      if (id !== 'target') closeTargets();
      chimes.press();
      act();
    });
  }
  list.addEventListener('click', (event) => {
    const pick = (event.target as Element).closest<HTMLElement>('[data-target]');
    if (!pick) return;
    idle = 0;
    setPaused(false);
    closeTargets();
    button('target').focus({ preventScroll: true });
    chimes.press();
    go({ target: targetById(pick.dataset.target!), copies: 2, tape: emptyTape(), act: 'live' });
  });
  list.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeTargets();
    button('target').focus();
  });
  mountMuteButton(button('mute'));

  const KEYS: Record<string, string> = { KeyR: 'again', KeyH: 'hundred', KeyT: 'throw', KeyP: 'pause', KeyM: 'mute' };
  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const el = event.target as Element;
    if (el.closest('input, textarea, select, dialog, [contenteditable]') || root.getBoundingClientRect().bottom < 200) return;
    const id = KEYS[event.code] ?? (event.code === 'Space' && el === sky ? 'pause' : '');
    if (!id) return;
    event.preventDefault();
    button(id).click();
  });

  // ── 開演 ──

  new ResizeObserver(layout).observe(root);
  document.fonts?.ready.then(layout);
  glCanvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  glCanvas.addEventListener('webglcontextrestored', () => {
    painter = Renderer.create(glCanvas) ?? painter;
    painter.resize();
    painter.load(night);
  });
  layout();
  open(scene, night);
  loop.start();
  const figure = document.querySelector<HTMLElement>('#record');
  if (figure) followRecord(figure, () => (presentable() ? runOf(night, touched()) : kept));

  debug({
    loop,
    get night() {
      return night;
    },
    get scene() {
      return scene;
    },
    camera,
    go,
    hundred,
    demo: () => go({ copies: 2, tape: demoTape(scene.target.preroll), act: 'demo' }, 0.1),
    /** 快轉 n 秒，不畫 */
    skip: (n: number) => {
      for (let k = 0; k < n * 60; k++) night.advance();
    },
    targetById,
  });
}
