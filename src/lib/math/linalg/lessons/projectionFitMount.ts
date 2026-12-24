/** 投影第二幕的接線：扳鉛筆、拖點，擦到剩三個之後多一張空中的平面 */
import { clamp, damp, ease, lerp, reducedMotion, sound } from '@/lib/kit';
import { createPaper, onReveal, reveal, sfx, type Paper } from '../../paper';
import type { Pt } from '../../paper/pen';
import { num } from '../../paper/plot';
import { best, bill, DOTS, heightAt, onPlane, see, swing, THREE, unsee, type Camera, type Rod } from './projectionFit';
import { drawFit } from './projectionFitDraw';
import { twang } from './projectionMount';
import { edgesNow, fitView, frame, freshKeep, frontCorner, M0, M1, middle, SHORT } from './projectionSpace';
import type { Box } from './spots';

const LONG = [-0.1, 9.9] as const;
/** 這個點可以抓著搗蛋 */
const ODD = 9;

export function mountFit(stage: HTMLElement) {
  const rub = stage.querySelector<HTMLButtonElement>('[data-do="rub"]')!;
  const small = () => stage.clientWidth < 600;

  let dots: Pt[] = DOTS.map((d) => [...d]);
  let rubbed: { at: Pt; alpha: number }[] = [];
  const rod: Rod = { x: LONG, y: [...best(DOTS, LONG)], v: [0, 0] };
  /** 哪一頭正被手拿著；'q' 是右邊平面上的影子 */
  let held: 0 | 1 | 'q' | null = null;
  let three = false;
  let space = 0;
  let flight = 0;
  let still = 1;
  let settled = true;
  let hum = { size: 0, t: 0 };
  let mine: number | null = null;
  let words = '';
  let busy = false;
  let home = fitView(1280, 720, 1).home;
  const POSE = { yaw: 0.25, tip: 0.36 };
  const cam: Camera = { ...POSE, ...home };
  /** 平面正被抓著轉 */
  let turning = false;
  const keep = freshKeep();
  /** 按鈕現在佔掉哪裡 */
  const buttons = (): Box[] => {
    if (rub.hidden) return [];
    const [s, r] = [stage, rub].map((el) => el.getBoundingClientRect());
    return [[r.left - s.left - 5, r.top - s.top - 5, r.right - s.left + 5, r.bottom - s.top + 5]];
  };

  const least = () => bill(dots, { ...rod, y: best(dots, rod.x) });

  const paper: Paper = createPaper(stage, {
    grid: 'square',
    view: ({ w, h }) => {
      const { view, home: rest } = fitView(w, h, space);
      home = rest;
      if (!three) Object.assign(cam, home);
      return view;
    },
    pad: small() ? { top: 78, right: 14, bottom: 14, left: 14 } : { top: 86, right: 26, bottom: 30, left: 30 },
    label: '十三個點，每個點都用一條直直的橡皮筋拴在同一枝長鉛筆上。鉛筆停在讓誤差平方和最小的位置',
    draw(p) {
      drawFit(p, {
        dots, rubbed, rod, still, space, flight, cam,
        hum: hum.size * Math.sin(hum.t * 2 * Math.PI * 14),
        bill: bill(dots, rod),
        least: least(),
        full: three ? 30 : 44,
        odd: three ? null : ODD,
        say: words,
        left: 0,
        grab: foot.el.hidden ? 0 : 'held' in foot.el.dataset ? 21 : 'near' in foot.el.dataset ? 19 : 15,
        keep,
        taken: buttons(),
        handle: corner.el.hidden ? 0 : 'held' in corner.el.dataset || 'near' in corner.el.dataset ? 2 : 1,
      });
    },
  });

  /* ---------------------------------------------- 動 */

  let running = false;
  function wake(): void {
    settled = false;
    run();
  }
  function run(): void {
    if (running) return;
    running = true;
    paper.play((dt) => {
      const more = step(dt);
      if (!more) running = false;
      return more;
    });
  }

  function step(dt: number): boolean {
    // 換場的時候紙上沒有點
    if (!dots.length) return false;
    const goal = best(dots, rod.x);
    if (held !== 'q') {
      if (reducedMotion() && held === null) Object.assign(rod, { y: goal, v: [0, 0] });
      else swing(dots, rod, dt, held);
    }
    const off = Math.max(Math.abs(rod.y[0] - goal[0]), Math.abs(rod.y[1] - goal[1]));
    const fast = Math.max(Math.abs(rod.v[0]), Math.abs(rod.v[1]));
    const quiet = held === null && off < 0.03 && fast < 0.25;
    if (quiet && !settled) {
      settled = true;
      rod.y = goal;
      rod.v = [0, 0];
      if (paper.touched) arrive();
    }
    if (!quiet) settled = false;
    followEnds();
    const drifting = three && follow(dt);
    hum.t += dt;
    hum.size *= Math.exp(-dt * 4);
    if (hum.size < 0.15) hum.size = 0;
    still = damp(still, settled ? 1 : 0, settled ? 9 : 16, dt);
    if (Math.abs(still - +settled) < 0.01) still = +settled;
    return held !== null || !settled || hum.size > 0 || still < 1 || drifting;
  }

  /** 平面跟著懸空的點讓位置。回傳還沒到。手正抓著平面上的東西就先不要動，東西才不會從手底下跑掉 */
  function follow(dt: number): boolean {
    if (held === 'q' || turning) return false;
    const to = frame(paper, home, cam, dots);
    const near = (a: number, b: number) => (Math.abs(a - b) < 0.004 ? b : damp(a, b, reducedMotion() ? 1000 : 10, dt));
    Object.assign(cam, { at: [near(cam.at[0], to.at[0]), near(cam.at[1], to.at[1])], scale: near(cam.scale, to.scale) });
    placeCorner();
    followFoot();
    return cam.scale !== to.scale || cam.at[0] !== to.at[0] || cam.at[1] !== to.at[1];
  }

  /** 三個點拉得很斜的時候，鉛筆頭會伸到圖外面：那一頭就先不能抓，黃底不要留在沒有東西的地方 */
  function followEnds(): void {
    ends.forEach((g, i) => {
      if (held === i) return;
      if (three) g.show(rod.y[i] > -0.4 && rod.y[i] < 6.4);
      g.put([rod.x[i], rod.y[i]]);
    });
  }

  /** 鉛筆停下來了 */
  function arrive(): void {
    sfx.snap();
    const low = least();
    if (mine !== null) {
      if (mine < low * 1.04) words = '你的眼睛跟橡皮筋一樣準';
      else words = `你拉的要 ${num(mine, 1)}，它只要 ${num(low, 1)}`;
      if (three) words = '不能再少了';
      mine = null;
      reveal(three ? 'plane' : 'fit');
    }
  }

  function letGo(): void {
    held = null;
    mine = bill(dots, rod);
    const far = Math.sqrt(Math.max(mine - least(), 0));
    twang(1.5 + far * 0.8, clamp(far / 2, 0.3, 1));
    hum = { size: clamp(far * 2.4, 2, 9), t: 0 };
    settled = false;
    wake();
  }

  /** 方向鍵沒有放手，停一下就當作放手 */
  let timer = 0;
  function handle(start: () => void, done: () => void) {
    let fingers = false;
    return {
      start: () => {
        fingers = true;
        start();
      },
      touch: () => {
        clearTimeout(timer);
        start();
      },
      end: () => {
        clearTimeout(timer);
        if (fingers) done();
        else timer = window.setTimeout(done, 700);
        fingers = false;
      },
    };
  }

  const ends = ([0, 1] as const).map((i) => {
    const h = handle(() => {
      held = i;
      words = '';
    }, letGo);
    return paper.grip({
      at: [rod.x[i], rod.y[i]],
      label: i ? '鉛筆的橡皮擦那一頭' : '鉛筆的筆尖',
      lock: ([, y]) => [rod.x[i], held === i ? clamp(y, 0, 6) : y],
      say: ([, y]) => `高度 ${num(y, 1)}，總帳 ${num(bill(dots, rod), 1)}`,
      start: h.start,
      end: h.end,
      move: ([, y]) => {
        h.touch();
        rod.y[i] = y;
        creak();
        wake();
      },
    });
  });
  const creak = () => sound.tone({ freq: 60 + Math.sqrt(bill(dots, rod)) * 22, type: 'sawtooth', attack: 0.02, release: 0.09, gain: 0.018, filter: { freq: 420 }, id: 'creak', gap: 70 });

  /** 拖一個點：鉛筆不是用拿的，自己跟著走 */
  const dotGrip = (i: number, at: Pt, label: string) => {
    const g = paper.grip({
      at,
      label,
      lock: ([, y]) => [at[0], clamp(y, 0, 5.9)],
      say: ([, y]) => `高度 ${num(y, 1)}`,
      move: (to) => {
        dots[i] = to;
        words = '';
        creak();
        wake();
      },
      end: () => {
        if (three) {
          // 放手的時候鉛筆可能早就停好了，叫它再說一次
          mine = Infinity;
          return wake();
        }
        reveal('odd');
      },
    });
    return g;
  };
  const odd = dotGrip(ODD, DOTS[ODD], '最愛唱反調的那個點');
  const trio = THREE.map((d, i) => dotGrip(i, d, `第 ${i + 1} 個點`));
  trio.forEach((g) => g.show(false));

  /* ---------------------------------------------- 右邊那張平面 */

  const q = handle(() => {
    held = 'q';
    words = '';
  }, letGo);
  const foot = paper.grip({
    at: [0, 0],
    label: '平面上的點，就是現在這枝鉛筆',
    part: 'q',
    lock: (at) => {
      const [m, k] = unsee(cam, at);
      // 手拿著的時候別把鉛筆扳出圖外；橡皮筋自己要停在哪就停在哪
      return see(cam, held === 'q' ? onPlane(clamp(m, M0, M1), clamp(k, -1.7, 1.7)) : onPlane(m, k));
    },
    say: () => `中間高 ${num(middle(rod)[0], 1)}，斜率 ${num(middle(rod)[1], 1)}`,
    start: q.start,
    end: q.end,
    move: (at) => {
      q.touch();
      const [m, k] = unsee(cam, at);
      rod.y = [m + k * (rod.x[0] - 2), m + k * (rod.x[1] - 2)];
      rod.v = [0, 0];
      creak();
      wake();
    },
  });
  const followFoot = () => held !== 'q' && foot.put(see(cam, onPlane(...middle(rod))));

  const front = () => frontCorner(edgesNow(dots, rod));
  /** 抓著平面的右前角轉：角落永遠跟著手指 */
  const corner = paper.grip({
    at: [0, 0],
    label: '把手，抓著它把平面轉過來看',
    start: () => (turning = true),
    end: () => {
      turning = false;
      run();
    },
    lock: ([x, y]) => {
      const far = front().reach * cam.scale;
      const across = clamp((x - cam.at[0]) / far, -0.35, 0.97);
      const turn = -Math.acos(across);
      const tip = clamp((y - cam.at[1]) / far / Math.sin(turn), 0.06, 0.92);
      return [cam.at[0] + across * far, cam.at[1] + Math.sin(turn) * far * tip];
    },
    say: () => `俯角 ${num((Math.asin(cam.tip) * 180) / Math.PI, 0)} 度`,
    move: ([x, y]) => {
      const { reach, lean } = front();
      const far = reach * cam.scale;
      const turn = -Math.acos((x - cam.at[0]) / far);
      cam.yaw = turn - lean;
      cam.tip = (y - cam.at[1]) / far / Math.sin(turn);
      followFoot();
    },
  });
  corner.el.classList.add('turner');
  // 它不是可以搬的點，靠近的時候自己變粗，不用黃底
  for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur']) corner.el.addEventListener(type, () => paper.redraw());
  const placeCorner = () => {
    const [, m, k] = edgesNow(dots, rod);
    corner.put(see(cam, onPlane(m, k)));
  };
  for (const g of [foot, corner]) g.show(false);

  /* ---------------------------------------------- 擦到剩三個，再變回來 */

  async function toThree(): Promise<void> {
    if (busy) return;
    paper.touch();
    busy = true;
    rub.hidden = true;
    words = '';
    for (const g of [odd, ...ends]) g.show(false);
    sfx.scratch(1);
    rubbed = dots.map((at) => ({ at, alpha: 1 }));
    const [y0, x0] = [[...rod.y], [...rod.x]] as [number[], number[]];
    dots = [];
    held = null;
    const y1 = best(THREE, SHORT);
    let last = 0;
    await paper.tween(1100, (k) => {
      if (k - last > 0.12) sfx.scratch((last = k));
      rubbed.forEach((r, i) => (r.alpha = clamp(1 - (k * 1.6 - i * 0.045) * 2, 0, 1)));
      space = k;
      Object.assign(rod, { x: [lerp(x0[0], SHORT[0], k), lerp(x0[1], SHORT[1], k)], y: [lerp(y0[0], y1[0], k), lerp(y0[1], y1[1], k)], v: [0, 0] });
      paper.refit();
    });
    rubbed = [];
    three = true;
    dots = THREE.map((d) => [...d]);
    rod.x = SHORT;
    hum = { size: 6, t: 0 };
    twang(3.4, 0.7);
    wake();
    await paper.tween(2100, (k) => (flight = k), { ease: (k) => k });
    sfx.snap();
    reveal('three');
    trio.forEach((g, i) => {
      g.show(true);
      g.put(THREE[i]);
    });
    for (const g of [...ends, foot, corner]) g.show(true);
    followEnds();
    placeCorner();
    followFoot();
    busy = false;
    rub.textContent = '十三個都回來';
    rub.hidden = false;
  }

  async function toMany(): Promise<void> {
    if (busy) return;
    busy = true;
    rub.hidden = true;
    words = '';
    for (const g of [...ends, ...trio, foot, corner]) g.show(false);
    three = false;
    flight = 0;
    // 平面淡出的時候順便轉回來，下次再擦又是開場的樣子
    const { yaw, tip } = cam;
    dots = [];
    const y1 = best(DOTS, LONG);
    const y0 = [...rod.y];
    await paper.tween(900, (k) => {
      space = 1 - k;
      Object.assign(cam, { yaw: lerp(yaw, POSE.yaw, k), tip: lerp(tip, POSE.tip, k) });
      Object.assign(rod, { x: [lerp(SHORT[0], LONG[0], k), lerp(SHORT[1], LONG[1], k)], y: [lerp(y0[0], y1[0], k), lerp(y0[1], y1[1], k)], v: [0, 0] });
      paper.refit();
    });
    dots = DOTS.map((d) => [...d]);
    rod.x = LONG;
    odd.put(DOTS[ODD]);
    for (const g of [odd, ...ends]) g.show(true);
    hum = { size: 6, t: 0 };
    twang(3, 0.7);
    wake();
    busy = false;
    rub.textContent = '擦到剩三個點';
    rub.hidden = false;
  }
  rub.addEventListener('click', () => (three ? toMany() : toThree()));
  // 點「擦到剩三個」那則提示也算，筆記和圖才對得上
  onReveal('three', () => void (!three && !busy && toThree()));

  new ResizeObserver(() => {
    if (three) follow(1);
  }).observe(stage);

  /* ---------------------------------------------- 沒人碰的時候：扳歪、放手 */

  const POSES: Pt[] = [[4.6, 1.8], [0.4, 0.9], [5.6, 5.4]];
  const CYCLE = 5.2;
  let act = -1;
  let last = 0;
  let from: [number, number] = [...rod.y];
  paper.attract((t) => {
    const dt = Math.min(t - last, 0.05);
    last = t;
    const now = t + 0.4;
    const n = Math.floor(now / CYCLE);
    const at = now - n * CYCLE;
    if (at < 1.7) {
      if (act !== n) from = [...rod.y];
      act = n;
      const k = ease.inOutCubic(clamp(at / 1.2, 0, 1));
      const to = POSES[n % POSES.length];
      rod.y = [lerp(from[0], to[0], k), lerp(from[1], to[1], k)];
      rod.v = [0, 0];
      settled = false;
      still = damp(still, 0, 16, dt);
      ends.forEach((g, i) => g.put([rod.x[i], rod.y[i]]));
    } else {
      if (at - dt < 1.7) hum = { size: 8, t: 0 };
      step(dt);
    }
  }, 0);
  paper.onTouch(() => wake());

  return {
    paper, ends, odd, trio, foot, corner, toThree, toMany,
    get state() {
      return { rod: rod.y, x: rod.x, dots, bill: bill(dots, rod), least: least(), space, goal: best(dots, rod.x), three, busy, settled, words, cam: { ...cam } };
    },
  };
}
