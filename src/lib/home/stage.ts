/** 開場的導演台：規則（opening.ts）＋畫面（wallArt.ts）＋輸入、文案、聲音 */
import { createSounds } from '@/lib/games/breakout/sounds';
import { Scene } from '@/lib/games/breakout/scene';
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { createShake, ease, reducedMotion } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { best } from '@/lib/kit/store';
import { audible, mountHushButton } from './hush';
import { nameWall, type NameWall, type Shape } from './name';
import { CRACK_SECONDS, fieldFrom, Opening } from './opening';
import { TRIOS } from './trios';
import { drawMoving, drawShutter, drawWall, Fall, LOOK, type Paint } from './wallArt';

/** 鐵門放下來、橫條淡掉各花幾秒 */
const SHUT = 0.55;
const FADE = 0.3;
const RECORD = 'wemee:home';

export function mountOpening(root: HTMLElement, titles: Record<string, { title: string; href: string }>) {
  const $ = <T extends Element>(q: string) => root.querySelector<T>(q)!;
  const area = $<HTMLElement>('.op-field');
  const behind = $<HTMLElement>('.op-behind');
  const doors = [...behind.querySelectorAll('a')];
  const names = { wide: $<SVGElement>('.op-name.wide'), tall: $<SVGElement>('.op-name.tall') };
  const say = $<HTMLElement>('.op-say');
  const again = $<HTMLButtonElement>('.op-again');
  const pause = $<HTMLButtonElement>('.op-pause');
  const view = fitCanvas(area, { onResize: () => fit() });
  view.canvas.setAttribute('aria-hidden', 'true');

  const sounds = createSounds();
  const shake = createShake({ max: 12 });
  const touch = matchMedia('(pointer: coarse)').matches;
  const calm = reducedMotion();

  let shape: Shape;
  let wall: NameWall;
  let game: Opening;
  let scene: Scene;
  let fall: Fall | null = null;
  let label = '電腦';
  let flip = 1;
  /** 鐵門放了幾秒，-1 是沒在放 */
  let shutting = -1;
  let trio = 0;
  let want: number | undefined;
  /** 按著方向鍵時每秒走多少 */
  let push = 0;
  let round = 0;

  const dpr = () => view.canvas.width / view.canvas.clientWidth;
  const blank = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  function field() {
    const at = names[shape].getBoundingClientRect();
    const home = area.getBoundingClientRect();
    return fieldFrom(view.width, view.height, { x: at.left - home.left, y: at.top - home.top, cell: at.width / wall.cols, rows: wall.rows });
  }

  /** 尺寸變了：同一種身材就把場地縮放過去，換了身材（手機轉向）只能重來 */
  function fit() {
    const now: Shape = names.tall.getClientRects().length ? 'tall' : 'wide';
    if (now !== shape) {
      const before = game;
      shape = now;
      wall = nameWall(shape);
      game = new Opening(wall, field(), Date.now() % 1e6, calm);
      scene = new Scene(game.core, LOOK);
      scene.measure = measure;
      if (before?.mode === 'down') Object.assign(game, { mode: 'down', ending: before.ending });
      placeDoors();
      if (before) furnish();
    } else {
      game.resize(field());
      scene.resized();
      placeDoors();
    }
    // 牆倒了之後黏在上面那幾塊是照舊尺寸切的，尺寸變了就不留
    if (fall?.done) fall = null;
    loop?.step(0);
  }

  function measure(text: string, size: number) {
    view.ctx.font = `${size}px "Home Round", sans-serif`;
    return view.ctx.measureText(text).width;
  }

  /** 三間的隔間牆就在字和字的縫裡 */
  function placeDoors() {
    const { ox, cell, w } = game.core.field;
    const cuts = [0, ox + wall.seams[0] * cell, ox + wall.seams[1] * cell, w];
    doors.forEach((door, i) => {
      door.style.left = `${cuts[i]}px`;
      door.style.width = `${cuts[i + 1] - cuts[i]}px`;
    });
  }

  function furnish() {
    TRIOS[trio].forEach(({ id }, i) => {
      const door = doors[i];
      const img = door.querySelector('img')!;
      img.src = `/works/home/door-${id}${shape === 'tall' ? '-slim' : ''}.webp`;
      door.href = titles[id].href;
      door.querySelector('b')!.textContent = titles[id].title;
    });
  }

  let said = '';
  function speak() {
    const { mode, givingUp, core, seconds } = game;
    let line = said;
    if (shutting >= 0) line = '換三戶。';
    else if (mode === 'auto') line = pause.getAttribute('aria-pressed') === 'true' ? '停在這裡。' : touch ? '電腦先打。左右滑，就換你。' : '電腦先打。動一下滑鼠，就換你。';
    else if (mode === 'you' && givingUp) line = '撐不住了，頂回去！';
    else if (mode === 'you' && seconds < 3) line = '換你。把我的名字打掉。';
    else if (mode === 'you') line = `還有 ${core.left} 塊。`;
    if (line === said) return;
    said = line;
    say.textContent = line;
  }

  /** 門牌升上來。這時候還點不進去，等 unlock */
  function finish() {
    const { seconds } = game;
    const before = best(RECORD).value;
    const { isNew } = best(RECORD, Math.round(seconds * 10) / 10, { lower: true });
    said = `${Math.round(seconds)} 秒拆完，${isNew && before !== null ? '比上次快' : '後面有人住'}。`;
    say.textContent = said;
    root.dataset.mode = 'down';
    again.hidden = false;
    pause.hidden = true;
    if (audible()) sounds.clear();
    dispatchEvent(new Event('home:down'));
  }

  function collapse() {
    const sheet = blank(view.canvas.width, view.canvas.height);
    const g = sheet.getContext('2d')!;
    g.scale(dpr(), dpr());
    drawWall(g, game, scene, { dpr: dpr(), thick: thick() });
    fall = new Fall(sheet, view.width, view.height, game.lastHit, blank, ++round);
    if (calm) fall.skip();
    shake.hit(0.7);
    loop.freeze(calm ? 0 : 130);
    if (audible()) {
      sound.thud({ freq: 70, gain: 0.8, release: 0.5 });
      for (let i = 0; i < 9; i++) sound.click({ delay: 0.12 + i * 0.05 + Math.random() * 0.03, freq: 900 + Math.random() * 1500, gain: 0.16, id: `crack${i}` });
      sound.noise({ delay: CRACK_SECONDS + 0.12, attack: 0.12, hold: 0.3, release: 1.1, gain: 0.5, filter: { freq: 900, to: 60 }, id: 'rumble' });
    }
  }

  const thick = () => Math.max(4, Math.min(9, game.core.field.cell * 0.5));

  function take() {
    if (shutting >= 0 || game.mode === 'down') return;
    // 還沒動過就先靠過去，不要從電腦停的地方瞬移
    game.take();
    if (loop.paused) {
      loop.start();
      pause.setAttribute('aria-pressed', 'false');
    }
  }

  const loop = createLoop({
    element: area,
    update(dt) {
      if (shutting >= 0) {
        const before = shutting;
        shutting += dt;
        if (before < SHUT && shutting >= SHUT) shut();
        if (shutting >= SHUT + FADE) {
          shutting = -1;
          scene.rebuild(game.core, LOOK);
          if (audible()) sounds.lay(wall.bricks.length);
        }
        return;
      }
      if (push) want = Math.max(0, Math.min(view.width, (want ?? game.core.paddle.x) + push * view.width * 0.95 * dt));
      if (push) game.idle = 0;
      game.step(dt, { x: want });
      for (const e of game.events) {
        if (e.type === 'turn') {
          if (e.mode === 'down') collapse();
          else flip = 0;
        } else if (e.type === 'settle') finish();
        else if (e.type === 'unlock') {
          behind.inert = false;
          root.dataset.open = '';
        } else if (e.type === 'grow') scene.react([{ type: 'regrow', bricks: e.bricks } as never]);
        else if (e.type === 'giveup') {
          shake.hit(0.45);
          if (audible()) sound.noise({ attack: 0.1, hold: 0.2, release: 0.9, gain: 0.3, filter: { freq: 240, to: 60 }, id: 'groan' });
        } else if (e.type === 'collapse') shake.hit(Math.min(0.4, e.count * 0.02));
      }
      const own = ['turn', 'grow', 'giveup', 'settle', 'unlock'];
      const heard = game.events.filter((e) => !own.includes(e.type));
      scene.react(heard as never);
      scene.update(dt);
      if (audible() && game.mode === 'you') sounds.react(heard as never, view.width);
      flip = Math.min(1, flip + dt / 0.24);
      if (flip > 0.5) label = game.mode === 'you' ? '你' : '電腦';
      if (fall) {
        fall.update(dt);
        if (audible() && fall.landed) sound.thud({ freq: 60 + Math.random() * 60, gain: 0.35, release: 0.2, id: 'slab', gap: 60 });
      }
      // 什麼都不動了就別再每幀重畫
      if (game.ending.unlocked && game.mode === 'down' && (!fall || fall.done)) loop.pause();
    },
    render(alpha, frame) {
      const g = view.ctx;
      shake.update(frame);
      view.clear();
      const sink = fall ? Math.max(0, fall.age - 0.5) ** 2 * 700 : 0;
      const paint: Paint = { alpha, dpr: dpr(), shake, label, flip, thick: thick(), sink };
      if (fall) fall.draw(g);
      else if (game.mode !== 'down') drawWall(g, game, scene, paint);
      if (!fall?.done && shutting < 0) drawMoving(g, game, scene, paint);
      if (shutting >= 0) {
        const t = Math.min(1, shutting / SHUT);
        drawShutter(g, view.width, view.height, ease.outBounce(t), 1 - Math.max(0, shutting - SHUT) / FADE);
      }
      behind.style.setProperty('--look', (0.5 - game.core.paddle.x / view.width).toFixed(3));
      speak();
    },
  });

  /** 鐵門碰到地：後面換人，名字重新砌 */
  function shut() {
    if (audible()) sound.thud({ freq: 95, gain: 0.7, release: 0.3 });
    shake.hit(0.35);
    fall = null;
    trio = (trio + 1) % TRIOS.length;
    furnish();
    root.dataset.mode = 'auto';
    delete root.dataset.open;
    game.rebuild('you');
    game.idle = 0;
    want = undefined;
    flip = 0;
    scene.arrive.fill(0);
  }

  again.addEventListener('click', () => {
    if (shutting >= 0 || root.dataset.mode !== 'down') return;
    shutting = 0;
    behind.inert = true;
    again.hidden = true;
    pause.hidden = false;
    pause.focus({ preventScroll: true });
    if (audible()) for (let i = 0; i < 12; i++) sound.click({ delay: i * 0.042, freq: 320 + (i % 3) * 90, gain: 0.16, id: `rib${i}` });
    loop.start();
  });

  pause.addEventListener('click', () => {
    const stop = !loop.paused;
    pause.setAttribute('aria-pressed', String(stop));
    if (stop) loop.pause();
    else loop.start();
    speak();
  });

  /* ---- 輸入：滑鼠移過、手指橫滑、左右鍵 ---- */
  let moved = 0;
  let from: { x: number; y: number } | null = null;
  area.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      // 捲頁時游標底下的東西在動，瀏覽器也會送 pointermove；真的有推滑鼠才算
      moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (moved < 14) return;
    } else {
      game.poke();
      if (!from || Math.abs(e.clientX - from.x) < 8) return;
    }
    want = view.point(e).x;
    game.idle = 0;
    take();
  });
  area.addEventListener('pointerleave', () => (moved = 0));
  area.addEventListener('pointerdown', (e) => {
    from = { x: e.clientX, y: e.clientY };
    game.poke();
  });
  area.addEventListener('pointerup', (e) => {
    game.poke();
    // 點一下也算
    if (game.mode === 'down' || !from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 12) return;
    want = view.point(e).x;
    game.idle = 0;
    take();
  });
  let seen = true;
  new IntersectionObserver(([entry]) => (seen = entry.intersectionRatio > 0.3), { threshold: [0, 0.3, 0.6] }).observe(area);
  const typing = (t: EventTarget | null) => t instanceof HTMLElement && t.closest('input, textarea, select, [contenteditable], dialog');
  addEventListener('keydown', (e) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!way || !seen || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || game.mode === 'down') return;
    e.preventDefault();
    if (game.mode === 'auto') want = game.core.paddle.x;
    push = way;
    game.idle = 0;
    take();
  });
  addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') push = 0;
  });
  addEventListener('blur', () => (push = 0));

  fit();
  mountHushButton($<HTMLButtonElement>('.op-sound'));
  root.dataset.mode = 'auto';
  loop.step(0);
  if (calm) pause.setAttribute('aria-pressed', 'true');
  else loop.start();
  // 三間房間的圖不擋首屏：名字先出現、球先動，等瀏覽器有空再拿
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
  idle(() => furnish());
  if (document.fonts) document.fonts.load('24px "Home Round"', '電腦你垮了塊').catch(() => {});

  debug({ get game() { return game; }, loop, almost: (n?: number) => { take(); game.almost(n); } });
}
