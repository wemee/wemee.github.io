/**
 * 幽靈塞車的主程式：把 Core（車流）、底片、燈光、看板、聲音和操作接起來。
 * 塞不塞、熨不熨得平都由 Core 決定，這裡只負責把看到的事說出來。
 */
import {
  best, clamp, createLoop, damp, debug, ease, mountMuteButton, read, reducedMotion, shareCanvas, sound,
} from '@/lib/kit';
import { CARS, KMH, MAX_CARS, MIN_CARS, RING, RingCore, cruise } from './RingCore';
import { Film } from './Film';
import { createLights, type CarLight } from './Lights';
import { createSign, drawSign, SIGN_RATIO, type SignColor, type SignLine } from './Sign';
import { createView, HALF_ROAD, place, type View } from './View';

const STEP = 1 / 60;
const BEST_KEY = 'trafficSmoothBest';
/** 全圈最快和最慢差不到這麼多，就算平了 */
const FLAT = 1.5 / KMH;
/** 每台車一個音，塞車波往後掃過去就是一串往下的琶音 */
const NOTES = ['A3', 'C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5'];

type Phase = 'calm' | 'spreading' | 'jammed' | 'faded' | 'driving' | 'flat';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const wrap = (d: number) => ((((d + RING / 2) % RING) + RING) % RING) - RING / 2;
const line = (text: string, color: SignColor): SignLine => ({ text, color });

export function startHighway(): void {
  const hero = $('road');
  const canvas = $<HTMLCanvasElement>('lights');
  const stage = $('stage');
  const lights = createLights(canvas);
  if (!lights) {
    hero.classList.add('no-gl');
    createSign($<HTMLCanvasElement>('sign')).set([line('車燈畫不出來', 'amber'), line('試片在下面', 'amber')], false);
    return;
  }

  const calm = reducedMotion();
  const core = new RingCore();
  const film = new Film();
  const sign = createSign($<HTMLCanvasElement>('sign'), { still: calm });

  // ── 狀態 ──
  let phase: Phase = 'calm';
  let demo = false;
  let idle = 0;
  let flatFor = 0;
  let everFlat = false;
  /** 塞住的時候平均開多快，熨平之後拿來比 */
  let jamMean = 0;
  let slowFor = 0;
  let pace = 6;
  let speedNow = 1;
  let hover = -1;
  let focus = -1;
  let hint = 0;
  let record = read<number>(BEST_KEY, 0, (v: unknown) => typeof v === 'number');
  let jamAt = 0;
  let jamShown = 0;
  let handedBack = -1;
  /** 踩煞車的那台什麼時候碰上自己弄出來的塞車 */
  let caughtAt = -1;
  let glide = 0;
  let glideFrom: number[] = [];
  const glow: number[] = [];

  // ── 版面 ──
  let view: View;
  let unroll = 0;
  let unrollTo = 0;
  const layout = () => {
    const base = hero.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    lights.resize(base.width, base.height, Math.min(window.devicePixelRatio || 1, 2));
    aim(box, base);
  };
  const aim = (box = stage.getBoundingClientRect(), base = hero.getBoundingClientRect()) => {
    const e = ease.inOutCubic(unroll);
    view = createView({ left: box.left - base.left, top: box.top - base.top, width: box.width, height: box.height }, e);
    const ring = createView({ left: box.left - base.left, top: box.top - base.top, width: box.width, height: box.height }, 0);
    const radius = 1 / ring.kappa;
    hero.style.setProperty('--hole-x', `${ring.anchorX}px`);
    hero.style.setProperty('--hole-y', `${ring.anchorY - radius}px`);
    hero.style.setProperty('--hole', `${radius - ring.filmStart - ring.filmDepth}px`);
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
  const setPhase = (next: Phase) => {
    phase = next;
    hero.dataset.phase = next;
  };

  /** 所有車滑回等距離。keep 這台留在原地，好讓點到的還是同一台 */
  const smooth = (n: number, keep = 0) => {
    const old = core.cars.map((c) => c.x);
    const at = old[Math.min(keep, old.length - 1)];
    core.reset(n, (((at - (keep * RING) / n) % RING) + RING) % RING);
    glideFrom = core.cars.map((c, i) => wrap(old[Math.floor((i * old.length) / n)] - c.x));
    glide = calm ? 0 : 1;
    flatFor = slowFor = 0;
    everFlat = false;
    handedBack = -1;
    setPhase('calm');
    syncControls();
  };

  const tap = (i: number, byHand = true) => {
    if (byHand && demo) {
      demo = false;
      smooth(core.cars.length, i);
    }
    idle = 0;
    // 已經平了再踩一腳，算新的一次
    if (phase === 'faded' || phase === 'flat') {
      core.culprit = -1;
      everFlat = false;
      handedBack = -1;
    }
    core.tap(i);
    if (core.culpritAt === core.time) caughtAt = -1;
    if (phase === 'calm' || phase === 'faded') setPhase('spreading');
    sound.noise({ release: 0.35, gain: 0.16, filter: { type: 'bandpass', freq: 2600, to: 900, q: 6 }, pan: panOf(i) });
    sound.thud({ freq: 110, gain: 0.35 });
  };

  /** 派車：挑正要離開車陣的那一台，它前面最有空間 */
  const dispatch = (speed: number) => {
    let pick = 0;
    core.cars.forEach((c, i) => {
      if (c.a > core.cars[pick].a) pick = i;
    });
    core.hold(pick, speed / KMH);
    lever.value = String(speed);
    flatFor = slowFor = 0;
    everFlat = false;
    handedBack = -1;
    setPhase('driving');
    syncControls();
    sound.chord(['E5', 'B5'], { strum: 0.08, gain: 0.16, type: 'triangle' });
  };

  const recall = () => {
    core.hold(0, null);
    // 還塞著就收工，等於什麼都沒發生；熨平了才收，才看得到波自己長回來
    handedBack = phase === 'flat' ? core.time : -1;
    setPhase(phase === 'flat' ? 'faded' : 'jammed');
    everFlat = false;
    flatFor = 0;
    syncControls();
    sound.click({ freq: 900 });
  };

  const panOf = (i: number) => {
    const p = place(view, core.cars[i].x);
    return clamp((p.x - view.anchorX) / 420, -0.8, 0.8);
  };
  core.onBrake = (i) => {
    if (phase === 'calm') return;
    const high = NOTES[i % NOTES.length];
    sound.pluck(high, { gain: speedNow > 10 ? 0.16 : 0.3, release: 0.9, pan: panOf(i), id: 'brake', gap: 45 });
  };

  // ── 看板 ──
  let stories = 0;
  let page = 0;
  let pageFor = 0;
  const announce = $('announce');

  /** live：數字會跳；loop：輪播的句子，不用唸給報讀軟體 */
  const story = (): { lines: SignLine[]; live?: boolean; loop?: boolean } => {
    const t = core.time - core.culpritAt;
    const n = core.cars.length;
    const shot = core.snapshot();
    const kmh = (v: number) => (v * KMH).toFixed(1);
    if (phase === 'calm') {
      return { lines: [line('車流順暢', 'green'), line(page % 2 ? '讓它輕踩煞車' : '點一台車', 'amber')], loop: true };
    }
    if (cutFor > 0 && phase !== 'spreading') {
      return cutFor > 3.6
        ? { lines: [line('往下是時間', 'amber'), line('最下面是現在', 'amber')] }
        : { lines: [line('車往前開', 'green'), line('塞車往後退', 'red')] };
    }
    if (phase === 'spreading' || phase === 'jammed') {
      if (handedBack >= 0) {
        return phase === 'jammed' && core.time - handedBack > 20
          ? { lines: [line('沒人踩煞車', 'amber'), line('它自己長回來', 'red')] }
          : { lines: [line('自駕車收工', 'teal'), line('看能撐多久', 'amber')] };
      }
      if (t < 2.4) return { lines: [line('輕踩煞車', 'amber'), line('就兩秒', 'amber')] };
      if (t < 8) return { lines: [line('後面跟著踩', 'red'), line('再後面也踩', 'red')] };
      if (n <= 18 && t > 30 && phase === 'spreading') return { lines: [line('車不夠多', 'amber'), line('慢慢散掉中', 'amber')] };
      // 環是圓的：它往前開、塞車往後退，半分鐘後會撞上自己弄出來的塞車
      if (caughtAt < 0) return { lines: [line('它早就開走了', 'amber'), line('塞車還在', 'red')] };
      if (core.time - caughtAt < 32) return { lines: [line('它繞一圈回來', 'amber'), line('自己也塞到', 'red')] };
      const minutes = Math.floor(t / 60);
      const pages = [
        [line(`過了${minutes}分鐘`, 'amber'), line(`回堵${Math.round(core.queue() / 5) * 5}公尺`, 'red')],
        [line('沒事故沒施工', 'amber'), line('輪流進去停', 'red')],
        [line('中間是紀錄', 'amber'), line('越裡面越早', 'amber')],
        [line('派一台自駕車', 'teal'), line('試試看', 'teal')],
      ];
      return { lines: pages[page % pages.length], live: page % pages.length === 0, loop: true };
    }
    if (phase === 'faded') {
      if (handedBack >= 0) return { lines: [line('自駕車收工', 'teal'), line('看能撐多久', 'amber')] };
      return { lines: [line('自己散了', 'green'), line(`${n}台塞不起來`, 'amber')] };
    }
    const u = (core.steady?.speed ?? 0) * KMH;
    if (phase === 'driving') {
      if (everFlat) return { lines: [line('太貪心', 'amber'), line('又塞回來了', 'red')] };
      if (stories < 1) return { lines: [line('自駕車上路', 'teal'), line('你決定車速', 'amber')] };
      if (u >= 9.4) return { lines: [line('開太快沒用', 'amber'), line('一樣撞進車陣', 'red')] };
      const ahead = core.steady ? core.gap(core.steady.car) : 0;
      return ahead > 24
        ? { lines: [line('前面空出來了', 'teal'), line('波到這就沒了', 'amber')] }
        : { lines: [line('不急著追', 'teal'), line('慢慢開', 'amber')] };
    }
    const mean = kmh(shot.mean);
    if (cheerFor > 0) return { lines: [line('新紀錄', 'green'), line(`${record.toFixed(1)}公里還平著`, 'amber')] };
    if (shot.mean * KMH < 6.8) return { lines: [line('平是平了', 'green'), line('慢到想下車', 'amber')] };
    if (shot.mean > cruise(n) - 1.4 / KMH) {
      return { lines: [line(`整圈${mean}公里`, 'green'), line(page % 2 ? `塞著時才${kmh(jamMean)}` : '快到頂了', 'amber')], live: true, loop: true };
    }
    return page % 2
      ? { lines: [line(`整圈${mean}公里`, 'green'), line('慢慢加速看看', 'amber')], live: true, loop: true }
      : { lines: [line('熨平了', 'green'), line('慢慢加速看看', 'amber')] };
  };

  /** 剪開之後，看板花幾秒教人怎麼看這張圖 */
  let cutFor = 0;
  /** 破紀錄之後，看板說幾秒 */
  let cheerFor = 0;
  let lastKey = '';
  let spokenPhase: Phase | '' = '';
  const updateSign = (seconds: number) => {
    pageFor += seconds;
    cutFor -= seconds;
    cheerFor -= seconds;
    if (pageFor > (phase === 'calm' ? 2.8 : 4)) {
      pageFor = 0;
      page++;
    }
    const { lines, live, loop: rotating } = story();
    // 會跳動的數字不要每次都重掃，也不要一直唸給報讀軟體聽
    const key = lines.map((l) => l.text.replace(/[\d.]+/g, '#')).join('，');
    sign.set(lines, !(live && key === lastKey));
    if (key !== lastKey) {
      lastKey = key;
      // 輪播只唸第一句，換了狀態才再唸
      if (!rotating || phase !== spokenPhase) announce.textContent = lines.map((l) => l.text).join('，');
      spokenPhase = phase;
    }
    sign.update(seconds);
  };

  // ── 每一步 ──
  const update = (dt: number) => {
    core.step(dt);
    film.record(core, dt);
    if (phase === 'calm') return;

    const s = core.snapshot();
    const spread = s.max - s.min;
    flatFor = spread < FLAT ? flatFor + dt : 0;
    slowFor = s.slow >= 4 ? slowFor + dt : 0;

    const it = core.cars[core.culprit];
    if (caughtAt < 0 && it?.lit && core.time - core.culpritAt > 10) caughtAt = core.time;
    if (phase === 'jammed') jamMean += (s.mean - jamMean) * (dt / 30);

    if ((phase === 'spreading' || phase === 'faded') && slowFor > 3) {
      jamMean = s.mean;
      setPhase('jammed');
      syncControls();
    } else if ((phase === 'spreading' || phase === 'jammed') && flatFor > 6 && core.time - core.culpritAt > 12 && handedBack < 0) {
      setPhase('faded');
      sound.chord(['A3', 'E4', 'C5'], { strum: 0.09, gain: 0.2 });
      syncControls();
    } else if (phase === 'driving' && flatFor > 5) {
      setPhase('flat');
      everFlat = true;
      sound.chord(['A3', 'E4', 'A4', 'C5', 'E5'], { strum: 0.09, release: 1.6, gain: 0.3 });
    } else if (phase === 'flat') {
      if (spread > 6 / KMH && s.min < 4 / KMH) {
        setPhase('driving');
        sound.thud({ freq: 70, gain: 0.5, release: 0.4 });
      } else if (flatFor > 10 && core.cars.length === CARS && !demo) {
        const mean = Math.floor(s.mean * KMH * 10) / 10;
        if (mean > record) {
          record = mean;
          best(BEST_KEY, mean);
          cheerFor = 4;
          sound.chord(['C5', 'E5', 'A5'], { strum: 0.07, gain: 0.2, type: 'triangle' });
          syncControls();
        }
      }
    }
  };

  /** 沒人碰的時候自己演一輪 */
  const direct = (frame: number) => {
    idle += frame;
    if (!demo) {
      if (phase === 'calm' && idle > 7) {
        demo = true;
        tap(hintCar(), false);
      }
      return;
    }
    const drive = (speed: number) => {
      lever.value = String(speed);
      core.hold(core.steady!.car, speed / KMH);
      syncControls();
    };
    if (phase === 'jammed' && core.time - core.culpritAt > 170) dispatch(8);
    else if (phase === 'flat' && core.steady) {
      const now = core.steady.speed * KMH;
      if (flatFor > 14 && now < 12.4) {
        drive(Math.min(now + 1, 12.5));
        flatFor = 0;
      }
      if (now >= 12.4 && flatFor > 60) {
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
  const pin = (el: HTMLElement, x: number, opacity: number) => {
    const p = place(view, x, -HALF_ROAD - 13 / view.ppm);
    const flip = p.dx < -0.05;
    const angle = Math.atan2(flip ? -p.dy : p.dy, flip ? -p.dx : p.dx);
    el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) rotate(${angle}rad)`;
    el.style.opacity = String(opacity);
    el.toggleAttribute('data-flip', flip);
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
    const t = core.time - core.culpritAt;
    const want = phase === 'calm' ? Math.min(pace, 3) : phase === 'spreading' ? Math.min(pace, 1 + clamp((t - 3) / 9, 0, 1) * (pace - 1)) : pace;
    speedNow = damp(speedNow, want, phase === 'spreading' && t < 0.5 ? 14 : 4, frame);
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
        culprit: core.culprit === i ? 1 : 0,
        mark: picked ? 1 : i === pointed ? ease.outQuad((hint * 0.7) % 1) * (hint * 0.7 % 1 > 0.9 ? 0 : 1) : 0,
        seed: ((i * 0.618034 + 0.2) % 1),
      });
    });
    lights.draw(view, list, film);

    // 沿著路外側走的兩個牌子：踩煞車的往前、塞車的往後
    const s = core.snapshot();
    const jam = core.jamCenter();
    if (jam !== null) {
      jamAt = jamShown < 0.05 ? jam : (jamAt + wrap(jam - jamAt) * (1 - Math.exp(-frame * 5)) + RING) % RING;
    }
    jamShown = damp(jamShown, s.slow >= 3 && phase !== 'calm' ? 1 : 0, 5, frame);
    pin(tagJam, jamAt, jamShown);
    const it = core.culprit >= 0 && phase !== 'calm' ? core.cars[core.culprit].x : 0;
    // 兩塊牌子疊到的時候讓一下
    const apart = clamp((Math.abs(wrap(it - jamAt)) * view.ppm - 34) / 26, 0, 1);
    pin(tagIt, it - 2, core.culprit >= 0 && !core.steady && phase !== 'calm' ? Math.max(1 - jamShown, apart) : 0);

    // 圓心
    if (phase === 'calm') {
      write(hole.cap, '每台都開');
      write(hole.num, (s.mean * KMH).toFixed(1));
      write(hole.unit, 'km/h');
    } else if (phase === 'driving' || phase === 'flat') {
      write(hole.cap, '平均車速');
      write(hole.num, (s.mean * KMH).toFixed(1));
      write(hole.unit, 'km/h');
    } else {
      write(hole.cap, handedBack >= 0 ? '自駕車收工' : '那一腳之後');
      const from = Math.max(0, core.time - (handedBack >= 0 ? handedBack : core.culpritAt));
      write(hole.num, `${Math.floor(from / 60)}:${String(Math.floor(from % 60)).padStart(2, '0')}`);
      write(hole.unit, `平均 ${(s.mean * KMH).toFixed(1)} km/h`);
    }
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
    write($('best'), `平順紀錄 ${record.toFixed(1)} km/h`);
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
    stories = 0;
    lever.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  });
  $('recall').addEventListener('click', () => {
    byHand();
    recall();
  });
  lever.addEventListener('input', () => {
    byHand();
    stories++;
    if (core.steady) core.hold(core.steady.car, Number(lever.value) / KMH);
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
  setPace(calm ? 3 : 6);

  const cut = $<HTMLButtonElement>('cut');
  cut.addEventListener('click', () => {
    unrollTo = unrollTo ? 0 : 1;
    cutFor = unrollTo ? 8 : 0;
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
    const result = await shareCanvas(poster(film, core, sign.lines), { name: 'phantom-jam.png', text: '一腳煞車，塞一整圈' });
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
  setPhase('calm');
  syncControls();
  const resized = new ResizeObserver(() => {
    layout();
    loop.step(0);
  });
  resized.observe(hero);
  // 手機上油門展開會擠到圓環的位置，hero 自己的大小卻沒變
  resized.observe(stage);
  loop.start();

  /** 頁面下方的試片點下去，就在上面重跑一次 */
  document.addEventListener('traffic:run', (event) => {
    const { cars, speed } = (event as CustomEvent<{ cars: number; speed?: number }>).detail;
    byHand();
    if (cars !== core.cars.length || phase !== 'calm') smooth(cars);
    glide = 0;
    tap(hintCar());
    if (speed) {
      skip(110);
      dispatch(speed);
      stories = 1;
    }
    hero.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  });

  debug({
    core, film, loop, skip, tap, dispatch, recall, smooth, stage: () => view, phase: () => phase, cars: () => list,
    unroll: (u: number) => { unroll = unrollTo = u; aim(); hero.classList.toggle('flat', u > 0.5); hero.classList.toggle('settled', u === 1); },
    quiet: () => { idle = -1e9; },
    poster: () => poster(film, core, sign.lines),
    sound,
  });
}

/** 存成照片：攤平的底片加上當下的看板 */
function poster(film: Film, core: RingCore, lines: SignLine[]): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#08090a';
  g.fillRect(0, 0, W, H);
  const print = film.print(270);
  const strip = document.createElement('canvas');
  strip.width = print.width;
  strip.height = print.height;
  strip.getContext('2d')!.putImageData(print, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(strip, 40, 40, W - 80, 1060);
  g.save();
  g.translate(40, 1140);
  drawSign(g, 170 * SIGN_RATIO, lines, 1, document.createElement('canvas'));
  g.restore();
  g.fillStyle = '#cfc9bb';
  g.textAlign = 'right';
  g.font = '500 25px "PingFang TC", "Noto Sans TC", sans-serif';
  g.fillText(`${core.cars.length} 台車繞 ${RING} 公尺，時速 ${(cruise(core.cars.length) * KMH).toFixed(0)}`, W - 40, 1174);
  g.fillText('往右是往前開，往下是時間', W - 40, 1214);
  g.fillText('紅色是煞車燈', W - 40, 1254);
  g.fillStyle = '#ffc61a';
  g.fillText('wemee.github.io/physics/traffic', W - 40, 1306);
  return canvas;
}
