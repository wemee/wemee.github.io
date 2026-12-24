/**
 * 幽靈塞車的主程式：把 Core（車流）、底片、燈光、看板、聲音和操作接起來。
 * 塞不塞、熨不熨得平都由 Core 決定，看板上說什麼由 Story 看著 Core 決定。
 */
import {
  best, clamp, createLoop, damp, debug, ease, mountMuteButton, read, reducedMotion, shareCanvas, sound,
} from '@/lib/kit';
import { CARS, KMH, MAX_CARS, MIN_CARS, RING, RingCore, cruise } from './RingCore';
import { Film } from './Film';
import { createLights, type CarLight } from './Lights';
import { createSign, drawSign, SIGN_RATIO } from './Sign';
import { Story, key, type Phase } from './Story';
import { createView, HALF_ROAD, place, type View } from './View';

const STEP = 1 / 60;
const BEST_KEY = 'trafficSmoothBest';
/** 塞著的時候平均是 7.9（RingCore.test.ts），比這還慢的平順不算紀錄 */
const JAM_MEAN = 7.9;
/** 每台車一個音，塞車波往後掃過去就是一串往下的琶音 */
const NOTES = ['A3', 'C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5'];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const wrap = (d: number) => ((((d + RING / 2) % RING) + RING) % RING) - RING / 2;

export function startHighway(): void {
  const hero = $('road');
  const canvas = $<HTMLCanvasElement>('lights');
  const stage = $('stage');
  const lights = createLights(canvas);
  if (!lights) {
    hero.classList.add('no-gl');
    createSign($<HTMLCanvasElement>('sign')).set([
      { text: '車燈畫不出來', color: 'amber' },
      { text: '試片在下面', color: 'amber' },
    ], false);
    return;
  }

  const calm = reducedMotion();
  const core = new RingCore();
  const story = new Story(core);
  const film = new Film();
  const sign = createSign($<HTMLCanvasElement>('sign'), { still: calm });

  // ── 狀態 ──
  let demo = false;
  let idle = 0;
  let pace = 6;
  let speedNow = 1;
  let hover = -1;
  let focus = -1;
  let hint = 0;
  let record = read<number>(BEST_KEY, 0, (v: unknown) => typeof v === 'number');
  let jamAt = 0;
  let jamShown = 0;
  /** 「塞車」讓位給「就是它」，沿著路挪開多少公尺 */
  let jamPush = 0;
  let glide = 0;
  let glideFrom: number[] = [];
  const glow: number[] = [];

  // ── 版面 ──
  let view: View;
  let unroll = 0;
  let unrollTo = 0;
  /** 舞台在畫面上的左右邊界，牌子不能超出去 */
  let edges = [0, 0];
  const layout = () => {
    const base = hero.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    lights.resize(base.width, base.height, Math.min(window.devicePixelRatio || 1, 2));
    tagWidth = [tagIt.offsetWidth, tagJam.offsetWidth];
    aim(box, base);
  };
  const aim = (box = stage.getBoundingClientRect(), base = hero.getBoundingClientRect()) => {
    const e = ease.inOutCubic(unroll);
    const at = { left: box.left - base.left, top: box.top - base.top, width: box.width, height: box.height };
    view = createView(at, e);
    edges = [at.left, at.left + at.width];
    const ring = createView(at, 0);
    const radius = 1 / ring.kappa;
    const hole = radius - ring.filmStart - ring.filmDepth;
    hero.style.setProperty('--hole-x', `${ring.anchorX}px`);
    hero.style.setProperty('--hole-y', `${ring.anchorY - radius}px`);
    hero.style.setProperty('--hole', `${hole}px`);
    hero.classList.toggle('tight', hole < 54);
    hero.style.setProperty('--film-top', `${box.top - base.top}px`);
    hero.style.setProperty('--film-left', `${box.left - base.left + 4}px`);
    const ages = $('ages').children;
    for (let i = 0; i < ages.length; i++) {
      const seconds = (i + 1) * 60;
      const el = ages[i] as HTMLElement;
      el.hidden = seconds > view.filmSeconds - 8;
      el.style.transform = `translateY(${view.anchorY - view.filmStart - (seconds / view.filmSeconds) * view.filmDepth}px)`;
    }
  };

  // ── 動作 ──
  story.onPhase = (next, before) => {
    hero.dataset.phase = next;
    syncControls();
    if (next === 'faded') sound.chord(['A3', 'E4', 'C5'], { strum: 0.09, gain: 0.2 });
    if (next === 'flat') sound.chord(['A3', 'E4', 'A4', 'C5', 'E5'], { strum: 0.09, release: 1.6, gain: 0.3 });
    if (before === 'flat' && next === 'driving') sound.thud({ freq: 70, gain: 0.5, release: 0.4 });
  };

  /** 所有車滑回等距離。keep 這台留在原地，好讓點到的還是同一台 */
  const smooth = (n: number, keep = 0) => {
    const old = core.cars.map((c) => c.x);
    const at = old[Math.min(keep, old.length - 1)];
    core.reset(n, (((at - (keep * RING) / n) % RING) + RING) % RING);
    glideFrom = core.cars.map((c, i) => wrap(old[Math.floor((i * old.length) / n)] - c.x));
    glide = calm ? 0 : 1;
    story.restart();
    syncControls();
  };

  const tap = (i: number, byHand = true) => {
    if (byHand && demo) {
      demo = false;
      smooth(core.cars.length, i);
    }
    idle = 0;
    story.tap(i);
    sound.noise({ release: 0.35, gain: 0.16, filter: { type: 'bandpass', freq: 2600, to: 900, q: 6 }, pan: panOf(i) });
    sound.thud({ freq: 110, gain: 0.35 });
  };

  /** 派車：挑正要離開車陣的那一台，它前面最有空間 */
  const dispatch = (speed: number) => {
    let pick = 0;
    core.cars.forEach((c, i) => {
      if (c.a > core.cars[pick].a) pick = i;
    });
    lever.value = String(speed);
    story.dispatch(pick, speed / KMH);
    syncControls();
    sound.chord(['E5', 'B5'], { strum: 0.08, gain: 0.16, type: 'triangle' });
  };

  const recall = () => {
    story.recall();
    syncControls();
    sound.click({ freq: 900 });
  };

  const panOf = (i: number) => {
    const p = place(view, core.cars[i].x);
    return clamp((p.x - view.anchorX) / 420, -0.8, 0.8);
  };
  core.onBrake = (i) => {
    if (story.phase === 'calm') return;
    const high = NOTES[i % NOTES.length];
    sound.pluck(high, { gain: speedNow > 10 ? 0.16 : 0.3, release: 0.9, pan: panOf(i), id: 'brake', gap: 45 });
  };

  // ── 看板 ──
  const announce = $('announce');
  let lastKey = '';
  let spokenPhase: Phase | '' = '';
  const updateSign = (seconds: number) => {
    const said = story.speak(seconds, !!unrollTo);
    // 會跳動的數字不要每次都重掃，也不要一直唸給報讀軟體聽
    const now = key(said);
    sign.set(said.lines, !(said.live && now === lastKey));
    if (now !== lastKey) {
      lastKey = now;
      // 輪播只唸第一句，換了狀態才再唸
      if (!said.loop || story.phase !== spokenPhase) announce.textContent = said.lines.map((l) => l.text).join('，');
      spokenPhase = story.phase;
    }
    sign.update(seconds);
  };

  // ── 每一步 ──
  const update = (dt: number) => {
    core.step(dt);
    film.record(core, dt);
    story.observe(dt);

    // 紀錄只算標準的 22 台、比塞著的時候快，而且全圈真的跟上你定的車速
    if (story.phase === 'flat' && story.flatFor > 10 && core.steady && core.cars.length === CARS && !demo) {
      const speed = Math.round(core.steady.speed * KMH * 10) / 10;
      if (speed > Math.max(record, JAM_MEAN) && Math.abs(core.snapshot().mean * KMH - speed) < 0.15) {
        record = speed;
        best(BEST_KEY, speed);
        story.cheer(speed);
        sound.chord(['C5', 'E5', 'A5'], { strum: 0.07, gain: 0.2, type: 'triangle' });
        syncControls();
      }
    }
  };

  /** 沒人碰的時候自己演一輪 */
  const direct = (frame: number) => {
    idle += frame;
    if (!demo) {
      if (story.phase === 'calm' && idle > 7) {
        demo = true;
        tap(hintCar(), false);
      }
      return;
    }
    const drive = (speed: number) => {
      lever.value = String(speed);
      story.steer(speed / KMH);
      syncControls();
    };
    if (story.phase === 'jammed' && story.origin && core.time - story.origin.at > 170) dispatch(8);
    else if (story.phase === 'flat' && core.steady) {
      const now = core.steady.speed * KMH;
      if (story.flatFor > 14 && now < 12.4) drive(Math.min(now + 1, 12.5));
      else if (now >= 12.4 && story.flatFor > 60) {
        demo = false;
        idle = -4;
        smooth(CARS);
      }
    }
  };

  /** 提示要點哪一台：畫面左下方，手機上離拇指近、桌機上離看板近 */
  let hinted = 5;
  const hintCar = () => {
    const spot = RING * 0.44;
    const off = (i: number) => Math.abs(wrap(core.cars[i].x - spot));
    if (hinted >= core.cars.length || off(hinted) > 24) {
      hinted = core.cars.reduce((b, _, i) => (off(i) < off(b) ? i : b), 0);
    }
    return hinted;
  };

  // ── 畫面 ──
  const hole = { cap: $('hole-cap'), num: $('hole-num'), unit: $('hole-unit') };
  const write = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text;
  };
  const tagIt = $('tag-it');
  const tagJam = $('tag-jam');
  let tagWidth = [0, 0];
  /** 牌子放在路上 x 公尺的外側，整塊夾在舞台裡 */
  const seat = (x: number, width: number) => {
    const p = place(view, x, -HALF_ROAD - 13 / view.ppm);
    const flip = p.dx < -0.05;
    const half = (Math.abs(p.dx) * width + Math.abs(p.dy) * 18) / 2 + 2;
    return {
      x: clamp(p.x, edges[0] + half, edges[1] - half),
      y: p.y,
      angle: Math.atan2(flip ? -p.dy : p.dy, flip ? -p.dx : p.dx),
      flip,
    };
  };
  const pin = (el: HTMLElement, at: ReturnType<typeof seat>, opacity: number) => {
    el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%) rotate(${at.angle}rad)`;
    el.style.opacity = opacity.toFixed(2);
    el.toggleAttribute('data-flip', at.flip);
  };

  const list: CarLight[] = [];
  const render = (alpha: number, frame: number) => {
    direct(frame);
    if (unroll !== unrollTo) {
      unroll = calm ? unrollTo : clamp(unroll + (Math.sign(unrollTo - unroll) * frame) / 1.5, 0, 1);
      if (Math.abs(unroll - unrollTo) < 1e-3) unroll = unrollTo;
      aim();
      hero.classList.toggle('flat', unroll > 0.5);
      hero.classList.toggle('settled', unroll === 1);
      hero.classList.toggle('moving', unroll !== unrollTo);
    }

    // 縮時：踩下去那幾秒用真實速度看，之後慢慢加快
    const { phase, origin } = story;
    const t = origin?.cause === 'tap' && phase !== 'jammed' ? core.time - origin.at : Infinity;
    const want = phase === 'calm' ? Math.min(pace, 3) : 1 + clamp((t - 3) / 9, 0, 1) * (pace - 1);
    speedNow = damp(speedNow, want, t < 0.5 ? 14 : 4, frame);
    if (Math.abs(speedNow - want) < 0.02) speedNow = want;
    loop.timeScale = speedNow;

    glide = Math.max(0, glide - frame / 0.8);
    const back = ease.inOutCubic(glide);
    hint += frame;
    const pointed = phase === 'calm' && hover < 0 && focus < 0 ? hintCar() : -1;
    const n = core.cars.length;
    list.length = 0;
    core.cars.forEach((car, i) => {
      const x = car.x + car.v * alpha * STEP + (glideFrom[i] ?? 0) * back;
      const p = place(view, x - 2.25);
      const front = 2.25 * view.ppm;
      glow[i] = damp(glow[i] ?? 0, car.lit ? 1 : 0, car.lit ? 26 : 10, frame);
      const picked = i === hover || i === focus;
      list.push({
        x: p.x + p.dx * front,
        y: p.y + p.dy * front,
        dx: p.dx,
        dy: p.dy,
        gapAhead: core.gap(i),
        gapBehind: core.gap((i + n - 1) % n),
        brake: glow[i],
        steady: core.steady?.car === i ? 1 : 0,
        culprit: core.culprits.has(i) ? 1 : 0,
        mark: picked ? 1 : i === pointed ? ease.outQuad((hint * 0.7) % 1) * (hint * 0.7 % 1 > 0.9 ? 0 : 1) : 0,
        seed: ((i * 0.618034 + 0.2) % 1),
      });
    });
    lights.draw(view, list, film);

    // 沿著路外側走的兩個牌子：踩煞車的往前、塞車的往後
    const jam = story.jam(jamShown > 0.05 ? jamAt : null);
    if (jam) jamAt = jamShown < 0.05 ? jam.center : (jamAt + wrap(jam.center - jamAt) * (1 - Math.exp(-frame * 5)) + RING) % RING;
    jamShown = damp(jamShown, jam ? 1 : 0, 5, frame);
    const it = story.culprit;
    if (it >= 0) {
      const at = core.cars[it].x - 2;
      const a = seat(at, tagWidth[0]);
      pin(tagIt, a, 1);
      // 「就是它」要對準那台車，所以讓位的是「塞車」：反正車陣很長，掛在哪一段都對
      const need = (tagWidth[0] + tagWidth[1]) / 2 + 18;
      const apart = (need + 4) / view.ppm;
      const center = wrap(jamAt - at);
      // 差不多正對著的時候留在原來那一邊，不要來回跳
      const side = Math.sign(Math.abs(center) < 6 ? wrap(jamAt + jamPush - at) : center) || 1;
      jamPush = damp(jamPush, Math.abs(center) < apart ? side * apart - center : 0, 9, frame);
      const b = seat(jamAt + jamPush, tagWidth[1]);
      // 換邊的時候會穿過去，靠在畫面邊上時也挪不開，那一下就先不亮
      const room = clamp((Math.hypot(b.x - a.x, b.y - a.y) - need + 8) / 8, 0, 1);
      pin(tagJam, b, jamShown * room);
    } else {
      jamPush = damp(jamPush, 0, 9, frame);
      tagIt.style.opacity = '0';
      pin(tagJam, seat(jamAt + jamPush, tagWidth[1]), jamShown);
    }

    // 圓心
    const s = core.snapshot();
    const said = story.hole();
    write(hole.cap, said.cap);
    write(hole.num, said.num);
    write(hole.unit, said.unit);
    write(rate, `縮時 ×${speedNow < 1.5 ? 1 : Math.round(speedNow)}`);

    updateSign(frame);
    hum(s.mean);
  };

  // ── 路噪：車流越順越響，塞住就安靜 ──
  let tires: ReturnType<typeof sound.noise> | null = null;
  const hum = (mean: number) => {
    if (!sound.ctx || sound.ctx.state !== 'running') return;
    tires ??= sound.noise({ hold: Infinity, attack: 0.8, gain: 0.03, filter: { freq: 260, q: 0.4 }, id: 'tires' });
    const v = mean * KMH;
    tires.glide(130 + v * 26, 0.4);
    tires.volume(0.02 + v * 0.0075, 0.4);
  };

  const loop = createLoop({
    update,
    render,
    element: canvas,
    onVisible: (visible) => {
      if (!visible) tires?.volume(0, 0.1);
    },
  });

  // ── 操作 ──
  const lever = $<HTMLInputElement>('lever');
  const rate = $('rate');
  const count = $('count');
  const more = $<HTMLButtonElement>('more');
  const fewer = $<HTMLButtonElement>('fewer');
  const syncControls = () => {
    const n = core.cars.length;
    write(count, String(n));
    more.disabled = n >= MAX_CARS;
    fewer.disabled = n <= MIN_CARS;
    hero.classList.toggle('steady', !!core.steady);
    const v = Number(lever.value);
    write($('lever-now'), v.toFixed(1));
    lever.style.setProperty('--at', String(v / Number(lever.max)));
    lever.setAttribute('aria-valuetext', `${v} km/h`);
    $('best').hidden = !record;
    write($('best'), `平順紀錄 ${record.toFixed(1)}`);
    lever.style.setProperty('--best', String(record / Number(lever.max)));
    lever.classList.toggle('has-best', !!record);
  };
  const byHand = () => {
    demo = false;
    idle = 0;
  };

  const nearest = (x: number, y: number, reach = 46) => {
    let pick = -1;
    let close = reach;
    list.forEach((c, i) => {
      const d = Math.hypot(c.x - c.dx * 2.25 * view.ppm - x, c.y - c.dy * 2.25 * view.ppm - y);
      if (d < close) {
        close = d;
        pick = i;
      }
    });
    return pick;
  };
  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  // 車一直在動，手指放開時早就換位置了，所以認按下去的那一刻
  let pressed = -1;
  canvas.addEventListener('pointerdown', (e) => {
    pressed = nearest(...local(e));
  });
  canvas.addEventListener('click', () => {
    if (pressed >= 0) tap(pressed);
    pressed = -1;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    hover = nearest(...local(e));
    canvas.style.cursor = hover >= 0 ? 'pointer' : '';
  });
  canvas.addEventListener('pointerleave', () => {
    hover = -1;
  });
  canvas.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    const n = core.cars.length;
    if (step) focus = ((focus < 0 ? hintCar() : focus) + step + n) % n;
    else if (e.key === ' ' || e.key === 'Enter') tap(focus < 0 ? (focus = hintCar()) : focus);
    else return;
    e.preventDefault();
  });
  canvas.addEventListener('focus', () => {
    if (canvas.matches(':focus-visible')) focus = hintCar();
  });
  canvas.addEventListener('blur', () => {
    focus = -1;
  });

  $('dispatch').addEventListener('click', () => {
    byHand();
    dispatch(14);
    lever.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  });
  $('recall').addEventListener('click', () => {
    byHand();
    recall();
  });
  lever.addEventListener('input', () => {
    byHand();
    if (core.steady) story.steer(Number(lever.value) / KMH);
    syncControls();
    sound.click({ freq: 700 + Number(lever.value) * 60, gain: 0.07 });
  });
  const changeCars = (d: number) => {
    byHand();
    smooth(clamp(core.cars.length + d, MIN_CARS, MAX_CARS));
    sound.click();
  };
  more.addEventListener('click', () => changeCars(1));
  fewer.addEventListener('click', () => changeCars(-1));

  const paces = [...document.querySelectorAll<HTMLButtonElement>('[data-pace]')];
  const setPace = (next: number) => {
    pace = next;
    for (const b of paces) b.setAttribute('aria-pressed', String(Number(b.dataset.pace) === next));
  };
  for (const b of paces) {
    b.addEventListener('click', () => {
      setPace(Number(b.dataset.pace));
      sound.click();
    });
  }
  setPace(calm ? 1 : 6);

  const cut = $<HTMLButtonElement>('cut');
  cut.addEventListener('click', () => {
    unrollTo = unrollTo ? 0 : 1;
    story.cut(!!unrollTo);
    cut.setAttribute('aria-pressed', String(!!unrollTo));
    write(cut.querySelector('span')!, unrollTo ? '捲回' : '剪開');
    sound.noise({ release: 0.5, attack: 0.05, gain: 0.12, filter: { type: 'highpass', freq: unrollTo ? 1800 : 4200, to: unrollTo ? 5200 : 1400 } });
  });
  $('again').addEventListener('click', () => {
    byHand();
    idle = -14;
    smooth(core.cars.length);
    sound.sweep(300, 520, 0.2, { gain: 0.12 });
  });
  mountMuteButton($<HTMLButtonElement>('mute'));
  $('photo').addEventListener('click', async () => {
    const result = await shareCanvas(poster(film, core, story), { name: 'phantom-jam.png', text: '一腳煞車，塞一整圈' });
    if (result === 'failed') write(announce, '圖片存不起來');
  });

  // ── 開場 ──
  /** 不等時間，直接算到這裡；底片也照樣曝光 */
  const skip = (seconds: number) => {
    for (let i = 0; i < seconds / STEP; i++) update(STEP);
  };
  skip(330);
  core.time = 0;
  layout();
  syncControls();
  const resized = new ResizeObserver(() => {
    layout();
    loop.step(0);
  });
  resized.observe(hero);
  // 手機上油門展開會擠到圓環的位置，hero 自己的大小卻沒變
  resized.observe(stage);
  // 圓體載入後牌子會變寬
  resized.observe(tagIt);
  resized.observe(tagJam);
  loop.start();

  /** 頁面下方的試片點下去，就在上面重跑一次 */
  document.addEventListener('traffic:run', (event) => {
    const { cars, speed } = (event as CustomEvent<{ cars: number; speed?: number }>).detail;
    byHand();
    if (cars !== core.cars.length || story.phase !== 'calm') smooth(cars);
    glide = 0;
    tap(hintCar());
    if (speed) {
      skip(110);
      dispatch(speed);
      story.steer(speed / KMH);
    }
    hero.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  });

  debug({
    core, story, film, loop, skip, tap, dispatch, recall, smooth, stage: () => view, phase: () => story.phase, cars: () => list,
    unroll: (u: number) => { unroll = unrollTo = u; aim(); hero.classList.toggle('flat', u > 0.5); hero.classList.toggle('settled', u === 1); },
    quiet: () => { idle = -1e9; },
    poster: () => poster(film, core, story),
    sound,
  });
}

/** 照片印幾秒的底片 */
const PRINT = 270;

/** 存成照片：攤平的底片加上看板。會單獨轉傳出去，所以圖上的字要自己說得清楚 */
function poster(film: Film, core: RingCore, story: Story): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#08090a';
  g.fillRect(0, 0, W, H);
  const print = film.print(PRINT);
  const strip = document.createElement('canvas');
  strip.width = print.width;
  strip.height = print.height;
  strip.getContext('2d')!.putImageData(print, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(strip, 40, 40, W - 80, 1060);
  g.save();
  g.translate(40, 1140);
  drawSign(g, 170 * SIGN_RATIO, story.caption(), 1, document.createElement('canvas'));
  g.restore();
  g.fillStyle = '#cfc9bb';
  g.textAlign = 'right';
  g.font = '500 25px "PingFang TC", "Noto Sans TC", sans-serif';
  const n = core.cars.length;
  const free = (cruise(n) * KMH).toFixed(1);
  const mean = (core.snapshot().mean * KMH).toFixed(1);
  const inks = ['紅是煞車燈', film.has(3, PRINT) && '黃是踩的那台', film.has(2, PRINT) && '綠是自駕車'].filter(Boolean);
  g.fillText(`${n} 台車繞 ${RING} 公尺`, W - 40, 1162);
  g.fillText(mean === free ? `時速 ${free}` : `原本時速 ${free}，現在平均 ${mean}`, W - 40, 1199);
  g.fillText('往右是往前開，往下是時間', W - 40, 1236);
  g.fillText(inks.join('，'), W - 40, 1273);
  g.fillStyle = '#ffc61a';
  g.fillText('wemee.github.io/physics/traffic', W - 40, 1310);
  return canvas;
}
