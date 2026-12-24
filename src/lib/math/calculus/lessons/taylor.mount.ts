/** 第 5 課的接線：貼貼紙、拖樹懶、把紙轉過來。算式在 taylor.ts，畫在 taylor.draw.ts */
import { clamp, damp, debug, ease, reducedMotion, sound } from '@/lib/kit';
import { PAPER, YELLOW, createPaper, hasStamp, litPart, num, quiz, reveal, revealed, sfx, type Paper, type Pt } from '../../paper';
import { BRANCHES, FRUITS, MOST, SNUG, derivative, holds, poly, reach, short, type Branch, type BranchId } from './taylor';
import { PSI, drawRadius, drawSloth, drawStickers, place, type Sloth } from './taylor.draw';

const CREST = Math.PI / 2;
/** 小山貼到第幾張，就看得出來卡住了 */
const STUCK = 12;

export function mountTaylor(stage: HTMLElement): void {
  const $ = <T extends HTMLElement>(q: string) => stage.querySelector<T>(q)!;
  const [more, less, read] = [$<HTMLButtonElement>('[data-more]'), $<HTMLButtonElement>('[data-less]'), $('[data-read]')];
  const tabs = [...stage.querySelectorAll<HTMLButtonElement>('[data-branch]')];
  const flat = tabs.find((t) => t.dataset.branch === 'flat')!;
  const test = quiz();

  /* ---------------------------------------------- 狀態 */

  let branch: Branch = BRANCHES.wave;
  /** 換樹枝的時候，舊的慢慢彎成新的 */
  let old: Branch | null = null;
  let morph = 1;
  let a = 0;
  let n = 3;
  let tilt = 0;
  /** 每一張貼上去多少：0 剛要貼、1 貼好 */
  const w: { at: number; v: number }[] = Array.from({ length: MOST + 1 }, () => ({ at: 0, v: 0 }));
  let coef: number[] = [];
  let sway = 0;
  let swing = 0;
  /** 沒事也輕輕晃 */
  let idle = 0;
  /** 示範結束，慢慢爬回 0 */
  let home = false;
  let wake = 0;
  let got: boolean[] = [false, false];
  const cam = { x: 0, hw: 4.4, y: 0 };
  let paper: Paper | undefined;

  const small = () => stage.clientWidth < 600;
  const refresh = () => (coef = branch.series(a, MOST));
  const f = (x: number) => (old ? old.f(x) + (branch.f(x) - old.f(x)) * ease.inOutCubic(morph) : branch.f(x));
  const shown: Branch = { get id() { return branch.id; }, f, series: (...o) => branch.series(...o), land: (x, y) => branch.land(x, y), radius: (x) => branch.radius(x), get poles() { return branch.poles; } };
  /** 貼好之後的樣子，判斷用；畫面上的手臂還在晃 */
  const full = () => coef.slice(0, n + 1);
  const arms = () => {
    let last = n;
    while (last < MOST && w[last + 1].at > 1e-3) last++;
    const c = coef.slice(0, last + 1).map((v, k) => v * (k ? w[k].at : 1));
    if (old) c[0] = f(a);
    return c;
  };

  /* ---------------------------------------------- 鏡頭 */

  /** 底下留給貼紙那一排 */
  const strip = () => (small() ? 62 : 104);
  function aim() {
    if (branch.id !== 'wave') return { x: small() ? 0.35 : 0.3, hw: (small() ? 2.15 : 2.7) + 0.45 * tilt, y: 0.38 + 0.28 * tilt };
    const c = full();
    const far = Math.max(reach(branch, c, a, 1, 0.8), reach(branch, c, a, -1, 0.8));
    return { x: a, hw: clamp(far * 1.12 + 0.6, small() ? 2.9 : 4.1, 27), y: -0.25 };
  }
  /** 紙邊蓋住左邊多寬 */
  let margin = 0;
  const pad = () => ({ top: small() ? 34 : 20, right: 0, bottom: strip(), left: 0 });
  const measure = () => {
    const width = document.querySelector('[data-margin]')!.getBoundingClientRect().width;
    margin = width > stage.clientWidth * 0.6 ? 0 : width;
    if (paper) paper.pad = pad();
  };
  const view = ({ w: width, h }: { w: number; h: number }) => {
    const { top, bottom } = pad();
    const ux = (width - margin) / (2 * cam.hw);
    // 鏡頭拉很遠的時候，高度不要跟著縮到看不見
    const half = (h - top - bottom) / Math.max(ux, small() ? 40 : 62) / 2;
    return { x: [cam.x - cam.hw, cam.x + cam.hw], y: [cam.y - half, cam.y + half], free: true } as const;
  };

  /* ---------------------------------------------- 畫 */

  const size = (p: Paper) => clamp(p.ux / (branch.id === 'wave' ? 98 : small() ? 112 : 150), small() ? 0.5 : 0.56, 1.8);

  function draw(p: Paper): void {
    const s: Sloth = {
      branch: shown,
      a,
      c: arms(),
      tilt,
      sway: sway + idle,
      wake,
      size: size(p),
      belly: sloth.held ? 1.25 : sloth.el.matches(':hover, [data-near], :focus-visible') ? 1.15 : attracting ? 1 + 0.08 * Math.sin(clock * 3.5) : 1,
      fruits: branch.id === 'hill' ? FRUITS.map((x, i) => ({ x, got: got[i] })) : [],
    };
    axis(p);
    termBand(p);
    drawSloth(p, s);
    if (tilt > 0.05 && branch.id !== 'wave') label(p);
    drawRadius(p, s, { small: small(), margin, turnable: !turn.el.hidden, bottom: p.h - strip() });
    turner(p);
    const c = coef;
    const side = small() ? 34 : 46;
    const all = Array.from({ length: n + 1 }, (_, k) => ({ text: short(derivative(c, k)), in: k ? clamp(w[k].at, 0, 1) : 1, part: k < 4 ? `t${k}` : undefined }));
    drawStickers(p, all, margin + (small() ? 12 : 34), less.parentElement!.offsetLeft - (small() ? 8 : 18), p.h - (small() ? 36 : 52), side);
  }

  function axis(p: Paper): void {
    const [x0, x1] = p.box.x;
    p.ink([place(p, tilt, x0, 0), place(p, tilt, x1, 0)], { pen: 'pencil', width: 1.3, seed: 901, alpha: 0.75 });
    const step = [1, 2, 5, 10].find((k) => k * p.ux > 52) ?? 10;
    for (let i = Math.ceil(x0 / step); i * step <= x1; i++) {
      const [x, y] = place(p, tilt, i * step, 0);
      p.ink([[x, y - 4], [x, y + 4]], { pen: 'pencil', width: 1.3, seed: 5 });
      const near = Math.abs(i * step - a) * p.ux < 52 * size(p);
      if (!near) p.text(num(i * step), p.inv([x, y]), { pen: 'pencil', size: 16, dy: 18, align: 'center' });
    }
  }

  /** 公式裡亮著第 k 項：沒有它的手在哪、加上它搬到哪 */
  function termBand(p: Paper): void {
    const k = Number(/^t(\d)$/.exec(litPart() ?? '')?.[1] ?? NaN);
    if (!(k >= 1 && k <= n)) return;
    const [lo, hi] = [coef.slice(0, k), coef.slice(0, k + 1)];
    const d = Math.min(Math.max(reach(branch, hi, a, 1, 0.8), 0.5), cam.hw);
    const pts = (c: number[]): Pt[] => Array.from({ length: 61 }, (_, i) => {
      const x = a - d + (2 * d * i) / 60;
      return place(p, tilt, x, poly(c, a, x));
    });
    const [from, to] = [pts(lo), pts(hi)];
    p.fillPx([...from, ...to.reverse()], '#ffc61a', { alpha: 1.6, seed: 9 });
    p.ink(from, { pen: 'pencil', dash: [7, 6], width: 2, seed: 7 });
  }

  /** 轉過來之後，指出是誰擋住的 */
  function label(p: Paper): void {
    const k = clamp((tilt - 0.4) / 0.5, 0, 1);
    if (!k) return;
    const [x, y] = place(p, tilt, 0.16, 2.0, 1);
    const at = p.inv([x + 26, Math.max(y, small() ? 60 : 96)]);
    if (branch.id !== 'hill') return;
    const size = small() ? 18 : 22;
    // 手飛出去的紅虛線會從字中間穿過，先墊一塊紙
    const [tx, ty] = p.px(at);
    p.g.save();
    p.g.globalAlpha = k;
    p.g.fillStyle = PAPER;
    p.g.fillRect(tx - 4, ty - size * 0.7, size * 5.1 + 8, size * 1.4);
    p.g.restore();
    p.text('柱子在 x＝i', at, { pen: 'red', size, alpha: k });
  }

  /* ---------------------------------------------- 把紙轉過來：抓住橫軸的尾巴往下拉 */

  const END = () => cam.x + cam.hw - (small() ? 0.32 : 0.36);
  const endAt = (t: number): Pt => {
    if (!paper) return [0, 0];
    const [x, y] = place(paper, t, END(), 0);
    // 最後那根，手會一路伸到底，抓點往下讓一點
    return paper.inv([x, y + (branch.id === 'flat' ? (small() ? 40 : 52) : 0)]);
  };
  function turner(p: Paper): void {
    if (turn.el.hidden) return;
    const [x, y] = p.px(turn.at);
    // 抓點的黃色墊在畫布底下，轉過來之後會被地形蓋住，這裡補一顆
    if (tilt > 0.02) {
      p.g.fillStyle = YELLOW;
      p.g.beginPath();
      p.g.arc(x, y, 17, 0, 7);
      p.g.fill();
    }
    // 往下彎的箭頭
    const arc = Array.from({ length: 13 }, (_, i): Pt => {
      const t = -0.5 + (i / 12) * 1.5;
      return [x + 2 + Math.cos(t) * 24, y + Math.sin(t) * 24 * (tilt > 0.5 ? -1 : 1)];
    });
    const [ex, ey] = arc[12];
    p.ink(arc, { width: 2.4, seed: 21 });
    const up = tilt > 0.5 ? -1 : 1;
    p.ink([[ex + 10, ey - 7 * up], [ex, ey], [ex + 5, ey - 13 * up]], { width: 2.4, seed: 22 });
    p.dot(turn.at, { r: 5 });
    // 公式的 R 亮著的時候，下面有一句更完整的，也要讓位給 R 的數字
    if (tilt < 0.05 && p.lit !== 'R') p.text(small() ? '往下拉' : '往下拉，把紙轉過來', turn.at, { pen: 'pencil', size: small() ? 17 : 20, dy: 46, dx: 18, align: 'right' });
  }

  measure();
  paper = createPaper(stage, {
    view,
    pad: pad(),
    label: '一隻樹懶掛在樹枝上，兩隻長手沿著樹枝伸出去，手的形狀就是泰勒多項式',
    draw,
  });
  const sheet = paper;
  addEventListener('resize', measure);

  /* ---------------------------------------------- 樹懶 */

  const drop = () => (88 * size(sheet)) / sheet.uy;
  const edge = () => (branch.id === 'wave' ? 40 : 2);
  const sloth = sheet.grip({
    at: [0, 0],
    label: '樹懶的肚子，也就是展開的中心 a',
    step: 0.1,
    lock: ([x]) => {
      const squash = Math.cos(PSI * tilt);
      let q = clamp(x / squash, -edge(), edge());
      // 波頂、波底、過零的地方有一點黏，數字才會剛剛好
      const near = branch.id === 'wave' ? Math.round(q / CREST) * CREST : Math.round(q);
      // 方向鍵一格 0.1，黏的範圍要比它小，不然永遠走不開
      if (Math.abs(q - near) < Math.min(7 / sheet.ux, 0.08)) q = near;
      return [q * squash, sheet.inv(place(sheet, tilt, q, f(q)))[1] - drop()];
    },
    say: () => `a 等於 ${num(a)}，貼紙念起來是 ${coef.slice(0, 4).map((_, k) => short(derivative(coef, k))).join('、')}`,
    move: ([x]) => moveTo(x / Math.cos(PSI * tilt)),
    end: () => {
      reveal('move');
      judge();
    },
  });
  // 肚皮自己就是黃色的，不用再墊一顆
  (sloth.el.nextElementSibling as HTMLElement).style.visibility = 'hidden';
  function moveTo(x: number): void {
    const before = a;
    a = x;
    swing += clamp((before - a) * sheet.ux * 0.012, -0.12, 0.12);
    refresh();
    if (branch.id === 'wave' && Math.abs(a / CREST - Math.round(a / CREST)) < 1e-9 && a !== before) sfx.snap();
    tell();
  }

  const turn = sheet.grip({
    at: [2, 0],
    label: '橫軸的尾巴，往下拉把紙轉過來',
    step: 0.12,
    say: () => (tilt > 0.5 ? '轉過來了' : '正面'),
    lock: (at) => at,
    move: ([, y]) => {
      // 尾巴往下掉多少 → 轉了多少
      let [lo, hi] = [0, 1];
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (endAt(mid)[1] > y) lo = mid;
        else hi = mid;
      }
      tilt = turnTo = lo > 0.97 ? 1 : lo;
      if (tilt > 0.55) seen();
    },
    end: () => {
      turnTo = tilt > (turnedOnce ? 0.75 : 0.3) ? 1 : 0;
      if (turnTo) seen();
      turnedOnce = !!turnTo;
    },
  });
  let turnTo = 0;
  let turnedOnce = false;
  turn.show(false);
  function seen(): void {
    if (branch.id === 'hill' && !revealed('pole')) {
      sound.tone({ freq: 180, to: 1500, type: 'triangle', attack: 0.02, release: 0.9, gain: 0.12 });
      reveal('pole');
      tell();
    }
  }

  /* ---------------------------------------------- 貼紙 */

  function setN(to: number): void {
    to = clamp(to, 0, MOST);
    if (to === n) return;
    const up = to > n;
    n = to;
    if (up) {
      const v = branch.series(a, n)[n];
      w[n].at = 0;
      w[n].v = 0;
      if (Math.abs(derivative(coef, n)) < 1e-9) sound.thud({ freq: 120, gain: 0.22 });
      else {
        const note = [0, 2, 4, 7, 9][n % 5] + 12 * Math.floor(n / 5);
        sound.pluck(196 * 2 ** (Math.min(note, 40) / 12), { gain: 0.22 });
        swing += v > 0 ? 0.03 : -0.03;
      }
      sfx.tap();
    } else sound.noise({ release: 0.1, gain: 0.1, filter: { type: 'bandpass', freq: 1800, to: 4200, q: 1 }, id: 'peel', gap: 60 });
    tell();
  }

  function pressMore(): void {
    sheet.touch();
    setN(n + 1);
    if (branch.id === 'wave') {
      if (n >= 3) reveal('facts');
      if (n >= 9 && Math.min(reach(branch, full(), a, 1), reach(branch, full(), a, -1)) > Math.PI) reveal('loop');
    }
    if (branch.id === 'hill' && n >= STUCK) reveal('stuck');
    if (branch.id === 'flat' && n >= 8 && a === 0) reveal('flat');
    judge();
  }
  function pressLess(): void {
    sheet.touch();
    setN(n - 1);
    judge();
  }
  /** 按住就一直貼，越貼越快 */
  function hold(button: HTMLButtonElement, step: () => void): void {
    let timer = 0;
    const stop = () => clearTimeout(timer);
    button.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      step();
      let wait = 420;
      const again = () => {
        step();
        timer = window.setTimeout(again, (wait = Math.max(wait * 0.8, 85)));
      };
      timer = window.setTimeout(again, wait);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur'] as const) button.addEventListener(type, stop);
    // 鍵盤：click 沒有搭配 pointerdown
    button.addEventListener('click', (e) => e.detail === 0 && step());
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  sheet.onTouch(() => {
    if (!attracting) return;
    attracting = false;
    // 示範貼的撕掉，從高度、斜率兩張開始自己來。抓著肚子的人是來拖的，就不動
    if (sloth.held) return;
    n = Math.min(n, 1);
    home = true;
  });
  hold(more, pressMore);
  hold(less, pressLess);

  /* ---------------------------------------------- 換樹枝 */

  function climb(id: BranchId): void {
    if (id === branch.id) return;
    old = { ...branch, f: branch.f };
    branch = BRANCHES[id];
    morph = 0;
    turnTo = 0;
    turnedOnce = false;
    a = 0;
    n = 0;
    got = [false, false];
    for (const k of w) k.at = k.v = 0;
    refresh();
    sfx.flip();
    for (const t of tabs) t.setAttribute('aria-pressed', String(t.dataset.branch === id));
    sheet.canvas.setAttribute('aria-label', `樹懶掛在${{ wave: '波浪形', hill: '小山形', flat: '中間很平' }[id]}的樹枝上`);
    tell();
  }
  for (const t of tabs) t.addEventListener('click', () => {
    sheet.touch();
    climb(t.dataset.branch as BranchId);
  });

  /* ---------------------------------------------- 說話 */

  /** 圖上的紅字與下一張貼紙的數字 */
  function tell(): void {
    const c = full();
    more.disabled = n >= MOST;
    less.disabled = n <= 0;
    const next = n >= MOST ? '沒了' : short(derivative(coef, n + 1));
    more.querySelector('b')!.textContent = next;
    more.toggleAttribute('data-long', next.length > 3 || /爆|沒/.test(next));
    const [l, r] = [reach(branch, c, a, -1, SNUG), reach(branch, c, a, 1, SNUG)];
    read.textContent = `抱住 ${num(a - l)} 到 ${num(a + r)}`;
    if (branch.id === 'hill') {
      const now = FRUITS.map((x) => holds(branch, c, a, x));
      if (now.some((v, i) => v && !got[i])) sound.pluck('E5', { gain: 0.2 });
      got = now;
    }
    flat.hidden = !revealed('pole') && !hasStamp('calculus-taylor');
    turn.show(branch.id === 'hill' ? n >= STUCK || revealed('stuck') : branch.id === 'flat' ? revealed('flat') : false);
  }

  function judge(): void {
    if (branch.id === 'wave' && n >= 3) {
      const phase = Math.round(a / CREST);
      if (Math.abs(a - phase * CREST) > 1e-6) return;
      const side = ((phase % 4) + 4) % 4;
      if (side === 1) test.check(0);
      else if (side === 3 && revealed('facts')) test.say('−1、0、1、0，剛好顛倒。去波的另一頭');
    }
    if (branch.id === 'hill') {
      if (got.every(Boolean)) test.check(1);
      else if (got[1]) test.say(n < 20 ? '右邊抓到了，左邊再貼幾張看看' : '右邊抓到了，左邊太遠，往回一點');
      else if (got[0] && n >= STUCK) test.say(a < 0.4 ? '貼再多張，右邊那顆也抓不到' : '右邊還差一點，再貼幾張');
    }
  }

  /* ---------------------------------------------- 每一幀 */

  const still = reducedMotion();
  let clock = 0;
  function tick(dt: number): void {
    clock += dt;
    for (let k = 1; k <= MOST; k++) {
      const goal = k <= n ? 1 : 0;
      const s = w[k];
      if (still) s.at = goal;
      else if (s.at !== goal || s.v) {
        // 有一點過頭再彈回來，像甩手
        s.v += ((goal - s.at) * 420 - s.v * 26) * dt;
        s.at += s.v * dt;
        if (Math.abs(goal - s.at) < 1e-3 && Math.abs(s.v) < 1e-2) [s.at, s.v] = [goal, 0];
      }
    }
    if (old && (morph = Math.min(morph + dt / 0.7, 1)) >= 1) old = null;
    if (!turn.held) tilt = Math.abs(turnTo - tilt) < 1e-3 ? turnTo : damp(tilt, turnTo, 6, dt);
    swing += (-sway * 60 - swing * 3.2) * dt;
    sway += swing * dt * 6;
    idle = still ? 0 : Math.sin(clock * 1.7) * 0.025;
    if (home) {
      if (sloth.held || Math.abs(a) < 0.02) home = false;
      moveTo(home ? damp(a, 0, 9, dt) : sloth.held ? a : 0);
    }
    const c = full();
    const past = a + branch.radius(a) * 1.05;
    const stuck = branch.id === 'hill' && n >= 8 && Math.abs(poly(c, a, past) - branch.f(past)) > 0.3;
    wake = sloth.held || (stuck && clock % 7 < 5) ? 1 : 0;
    const to = aim();
    const follow = (from: number, goal: number, rate: number) => (still ? goal : damp(from, goal, rate, dt));
    if (!sloth.held) cam.x = follow(cam.x, to.x, 3.5);
    cam.hw = follow(cam.hw, to.hw, 4);
    cam.y = follow(cam.y, to.y, 4);
    sheet.look(view);
    if (!sloth.held) sloth.put([a * Math.cos(PSI * tilt), 0]);
    if (!turn.held) turn.put(endAt(tilt));
  }

  let attracting = true;
  refresh();
  n = 0;
  tell();
  sheet.play(tick);
  sheet.attract((t) => {
    const at = t % 17;
    const to = at < 1 ? 0 : at < 9 ? Math.min(Math.floor((at - 0.4) / 0.62), 11) : at < 16 ? 11 : 0;
    if (to !== n) setN(to);
    const x = at > 10 && at < 16 ? 1.9 * Math.sin(((at - 10) / 6) * 2 * Math.PI) : 0;
    if (x !== a) moveTo(x);
  }, 7);

  debug({
    paper: sheet,
    climb,
    setN: (k: number) => (sheet.touch(), setN(k), judge()),
    moveTo: (x: number) => (sheet.touch(), moveTo(x), judge()),
    turn: (t: number) => ((turnTo = tilt = t), seen()),
    reveal,
    get state() {
      return { branch: branch.id, a, n, tilt, got, full: full(), arms: arms(), hw: cam.hw };
    },
  });
}
