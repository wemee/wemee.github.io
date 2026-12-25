/** 第一張紙的接線：骰子、紅點、拖角、點小三角。規則在 chaos.ts，畫法在 draw.ts、die.ts */
import { clamp, createRng, damp, ease, fitCanvas, lerp, reducedMotion } from '@/lib/kit';
import { createPaper, reveal, revealed, type Grip } from '@/lib/math/paper';
import { onHoldButton } from '../covers/press';
import { Cloud, FULL, locate, remark, roll, spot, toward, weigh, type Path, type Pt, type Rules, type Weights } from './chaos';
import { drawRolling, type DieState } from './die';
import { DEPTH, Dust, SQUARE, TRIANGLE, drawField, type Hop } from './draw';
import { createRattle, dieLands } from './sounds';

/** 點一下，從骰子離手到紅點落地幾秒 */
const SLOW = 0.8;
/** 前面這一段是骰子在滾，後面紅點才跳 */
const TUMBLE = 0.45;
/** 比這個慢才一步一步演，再快就只看得到一團 */
const STEPWISE = 6;
const FASTEST = 2200;
/** 看得出圖了 */
const SHOWS = 1500;
/** 示範擲到這裡就停下來給人看 */
const DEMO = 7000;

interface Flight extends Hop {
  t: number;
  seconds: number;
  face: number;
}

export function mountChaos() {
  const $ = <T extends HTMLElement>(id: string) => document.querySelector<T>(id)!;
  const stage = $('#stage');
  const [dieBtn, fourBtn, ruleBtn, wipeBtn] = ['#die', '#four', '#rule', '#wipe'].map((id) => $<HTMLButtonElement>(id));
  const [countEl, sayEl, hintEl] = [$('#count'), $('#say'), $('#hint')];
  /** 手機直拿：骰子在三角形下面，拇指按著也不會擋到圖 */
  const upright = matchMedia('(max-width: 860px) and (min-height: 481px)');
  const still = reducedMotion();
  const rng = createRng();
  const dust = new Dust();
  const rattle = createRattle();

  let rules: Rules = { sides: 3, noRepeat: false };
  let corners: Pt[] = TRIANGLE.slice();
  let square = true;
  const home = (): Weights => weigh(rules.sides === 3 ? [0.5, 3.3] : [0.9, 4.3], corners);
  const cloud = new Cloud(home());
  let hop: Flight | null = null;
  let past: Hop | null = null;
  let pick: { path: Path; hole: boolean } | null = null;
  let ghost: { path: Path; k: number } | null = null;
  /** 點過的小三角，手機沒有 hover，要自己留一下再收掉 */
  let linger = 0;
  let fade = 1;
  let calm = 0;

  let holding = false;
  let held = 0;
  let owed = 0;
  let rate = 0;
  let clock = 0;
  /** 圖已經看得出來，手停了幾秒 */
  let idle = 0;
  /** 示範演完，歇多久了 */
  let rest = 0;
  /** 這張紙上的點是不是訪客自己擲的 */
  let own = false;
  let dropped = false;
  const die: DieState = { face: 5, spin: 0, axis: 1, lift: 0 };

  const paper = createPaper(stage, {
    grid: 'dots',
    view: { x: [-5, 5], y: [0, 8.66] },
    // 標了點數的小骰子要放得下；手機的骰子和按鈕在最下面一排
    pad: () => (upright.matches ? { top: 44, bottom: 122, left: 28, right: 28 } : { top: 46, bottom: 92, left: 84, right: 84 }),
    label: '三個角和一個紅點。每擲一次骰子，紅點往擲到的那個角走一半，留下一點；幾千次之後，點排成一個有很多洞的三角形',
    pins: () => false,
    draw(p) {
      drawField(p, dust, {
        cloud, corners, rules, hop, past, pick, ghost, rate, calm, fade,
        lit: hop && hop.t > TUMBLE ? hop.corner : -1,
        rowAt: upright.matches ? [14, 118] : [p.coveredLeft + 28, 168],
      }, upright.matches);
    },
  });
  const view = fitCanvas(dieBtn, { onResize: () => paintDie() });
  const paintDie = () => {
    view.clear();
    const s = view.height * 0.39;
    drawRolling(view.ctx, die, view.width / 2, view.height * 0.6, s);
  };

  /* -------------------------------------------- 擲 */

  const next = () => roll(() => rng.int(1, 6), rules, cloud.last);

  function launch(seconds: number): void {
    if (hop) land();
    const { face, corner } = next();
    hop = { from: cloud.at, to: toward(cloud.at, corner), corner, face, k: 0, t: 0, seconds: still ? 0.01 : seconds };
    die.face = face;
    die.axis = rng.range(0, 6);
  }
  function land(): void {
    if (!hop) return;
    // 連點：骰子還沒停就擲下一次，這一下補在這裡
    if (own && hop.t < TUMBLE) dieLands(6);
    cloud.step(hop.corner);
    past = { ...hop, k: 1 };
    hop = null;
    die.spin = die.lift = 0;
    told();
  }
  function many(n: number): void {
    for (let i = 0; i < n && !cloud.full; i++) {
      const { face, corner } = next();
      const from = cloud.at;
      cloud.step(corner);
      die.face = face;
      past = { from, to: cloud.at, corner, k: 1 };
    }
    if (n) calm = cloud.count;
    told();
  }

  /** 擲到某個次數，紙邊才寫那一則 */
  function told(): void {
    if (!own) return;
    if (rules.sides === 3 && cloud.count >= SHOWS) reveal('hole');
    if (rules.noRepeat && cloud.count >= SHOWS) reveal('four');
    if (dropped && cloud.count - cloud.start.count >= 4) reveal('start');
  }

  function wipe(from: Weights = home()): void {
    hop = past = pick = ghost = null;
    fade = 1;
    owed = 0;
    dropped = false;
    calm = 0;
    cloud.clear(from);
    paper.redraw();
  }

  /** 一秒擲幾次 */
  function pace(): number {
    if (cloud.full || ghost) return 0;
    if (holding) return held < 0.35 ? 0 : Math.min(2.6 * Math.exp((held - 0.35) * 1.4), FASTEST);
    if (paper.touched || still || rest) return 0;
    return Math.min(1.25 * Math.exp(Math.max(clock - 3, 0) * 1.2), FASTEST);
  }

  onHoldButton(dieBtn, {
    down: () => {
      paper.touch();
      // 示範擲的不算你的；紙滿了就換一張
      if (!own || cloud.full) wipe();
      own = true;
      pick = ghost = null;
      holding = true;
      held = owed = 0;
      launch(SLOW);
      label();
    },
    up: () => (holding = false),
  });

  /* -------------------------------------------- 每一格 */

  paper.play((dt) => {
    clock += dt;
    if (holding) held += dt;
    rate = pace();
    idle = own && rules.sides === 3 && cloud.count >= SHOWS && !holding && !hop ? idle + dt : 0;

    if (hop) {
      const before = hop.t;
      hop.t = Math.min(hop.t + dt / hop.seconds, 1);
      if (own && before < TUMBLE && hop.t >= TUMBLE) dieLands(still ? 12 : 1 / hop.seconds, hop.seconds > 0.5);
      hop.k = clamp((hop.t - TUMBLE) / (1 - TUMBLE), 0, 1);
      const left = 1 - clamp(hop.t / TUMBLE, 0, 1);
      die.spin = left * left * 11;
      die.lift = Math.sin(Math.PI * (1 - left)) * 0.55;
      if (hop.t >= 1) land();
    } else if (rate > 0 && rate < STEPWISE) launch(Math.max(1 / rate, 0.18));
    else if (rate > 0) {
      owed += rate * dt;
      many(Math.floor(owed));
      owed %= 1;
      if (own) rattle(dt, rate);
      if (!still) {
        die.spin += dt * 21;
        die.lift = 0.22 + 0.16 * Math.sin(clock * 23);
      }
    } else if (die.spin) {
      // 放手：滾完最後半圈，停在最後擲到的那一面
      die.spin = damp(die.spin % (Math.PI * 2), 0, 9, dt);
      const before = die.lift;
      die.lift = damp(die.lift, 0, 12, dt);
      if (own && before >= 0.04 && die.lift < 0.04) dieLands(6);
      if (die.spin < 0.02) die.spin = die.lift = 0;
    }

    if (ghost) {
      const before = ghost.k;
      ghost.k += dt * (still ? 99 : 0.95);
      if (before < DEPTH && ghost.k >= DEPTH && paper.touched) reveal('cell');
      if (ghost.k >= DEPTH + 0.35) {
        pick = { path: ghost.path, hole: false };
        ghost = null;
        linger = 6;
      }
    } else if (linger > 0 && (linger -= dt) <= 0) pick = null;

    if (!paper.touched && !still) perform(dt);
    if (!pen.held) pen.put(spot(cloud.at, corners));
    pen.show(paper.touched && !hop && !holding && !ghost);
    paintDie();
    label();
  });

  /** 沒人碰：擲完、縮一次給你看、擦掉、換個地方重來 */
  function perform(dt: number): void {
    if (cloud.count < DEMO) return;
    rest += dt;
    if (rest > 1.2 && rest - dt <= 1.2) ghost = { path: [rng.int(0, 2), rng.int(0, 2), rng.int(0, 2)], k: 0 };
    if (rest > 8) fade = clamp(1 - (rest - 8) / 0.6, 0, 1);
    if (rest < 8.6) return;
    rest = clock = 0;
    wipe(weigh([rng.range(-1.5, 1.5), rng.range(1.5, 4)], corners));
  }
  // 手一碰，示範就停在那裡；淡到一半的補回來
  paper.onTouch(() => {
    hop = null;
    rest = 0;
    fade = 1;
    die.spin = die.lift = 0;
  });

  /* -------------------------------------------- 紙上的字 */

  /** 圖跑出來、手也停了：下一件可以試的事。做過就不再提 */
  function nudge(): string {
    if (!revealed('cell')) return '點圖上的小三角看看。';
    if (!revealed('start')) return '把紅點拖進洞裡，再擲幾下。';
    return remark(cloud.count, rules, square);
  }

  let said = '';
  function label(): void {
    const n = cloud.count.toLocaleString('en-US');
    if (countEl.textContent !== n) countEl.textContent = n;
    const text = ghost
      ? '擲這三次，整張圖就縮進這裡。'
      : pick?.hole
        ? '沒有一種擲法走得進這個洞，除非從洞裡出發。'
        : pick
          ? '落在這一塊的點，最後三次擲的是：'
          : idle > 1.8 ? nudge() : remark(cloud.count, rules, square);
    if (text !== said) sayEl.textContent = said = text;
    const hint = !own ? '換你擲\n點一下，或按住' : cloud.count < SHOWS ? '按住，越擲越快' : '';
    if (hintEl.textContent !== hint) hintEl.textContent = hint;
    stage.toggleAttribute('data-own', own);
    stage.dataset.sides = String(rules.sides);
    fourBtn.textContent = rules.sides === 3 ? '四個角' : '三個角';
    ruleBtn.hidden = rules.sides === 3;
    ruleBtn.setAttribute('aria-pressed', String(rules.noRepeat));
  }

  /* -------------------------------------------- 可以抓的點 */

  /** 不能拖出紙，也不能躲到按鈕和骰子底下：躲進去就抓不回來了 */
  const inside = (at: Pt): Pt => {
    const [px, py] = paper.px(at);
    // 下面那一排是按鈕，手機的骰子也在那裡
    const x = clamp(px, paper.coveredLeft + 24, paper.w - 24);
    const y = clamp(py, 24, paper.h - (upright.matches ? 116 : 80));
    // 右上角是靜音鈕，寬螢幕還有骰子
    const [die, sheet] = [dieBtn.getBoundingClientRect(), paper.canvas.getBoundingClientRect()];
    const [left, bottom] = upright.matches ? [paper.w - 72, 76] : [die.left - sheet.left - 20, die.bottom - sheet.top + 20];
    if (x <= left || y >= bottom) return paper.inv([x, y]);
    return paper.inv(x - left < bottom - y ? [left, y] : [x, bottom]);
  };
  const names = () => (rules.sides === 3 ? ['上面的角', '左下角', '右下角', ''] : ['左上角', '左下角', '右下角', '右上角']);
  const grips: Grip[] = [0, 1, 2, 3].map((i) => paper.grip({
    at: TRIANGLE[i] ?? TRIANGLE[0],
    label: names()[i],
    step: 0.2,
    lock: (at, by) => (by === 'put' ? at : inside(at)),
    move: (at) => {
      corners = corners.map((c, j) => (j === i ? at : c));
      square = false;
      pick = ghost = null;
    },
  }));
  grips[3].show(false);

  const pen = paper.grip({
    at: spot(cloud.at, corners),
    label: '紅點，可以放到紙上任何地方',
    step: 0.2,
    lock: (at, by) => (by === 'put' ? at : inside(at)),
    move: (at) => {
      cloud.drop(weigh(at, corners));
      hop = past = pick = ghost = null;
      dropped = true;
    },
    say: () => `擲了 ${cloud.count} 次`,
  });

  /* -------------------------------------------- 點小三角 */

  const find = (e: MouseEvent) => {
    if (rules.sides === 4 || holding || hop || cloud.count < 300) return null;
    const box = paper.canvas.getBoundingClientRect();
    return locate(weigh(paper.inv([e.clientX - box.left, e.clientY - box.top]), corners), DEPTH);
  };
  paper.canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons || !paper.touched || ghost) return;
    pick = find(e);
    linger = 0;
    paper.canvas.style.cursor = pick && !pick.hole ? 'pointer' : '';
  });
  paper.canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') pick = null;
  });
  // 角和紅點的 40px 內都算抓到它們，手機上會蓋掉一大片三角形。所以沒有拖動的那種，一律當成在點三角形
  let from: Pt | null = null;
  stage.addEventListener('pointerdown', (e) => (from = [e.clientX, e.clientY]), { capture: true });
  stage.addEventListener('pointerup', (e) => {
    const target = e.target as HTMLElement;
    if (!from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 6 || !(target === paper.canvas || target.matches('.paper-grip'))) return;
    const spotted = find(e);
    ghost = null;
    pick = spotted;
    linger = 6;
    if (spotted && !spotted.hole) ghost = { path: spotted.path, k: 0 };
  });

  /* -------------------------------------------- 按鈕 */

  function shape(sides: 3 | 4): void {
    const goal = sides === 4 ? SQUARE : TRIANGLE;
    // 第四個角從最上面那個角分出來，收的時候也收回去
    const from: Pt[] = [0, 1, 2, 3].map((i) => corners[i] ?? corners[0]);
    const to: Pt[] = [0, 1, 2, 3].map((i) => goal[i] ?? goal[0]);
    rules = { sides, noRepeat: false };
    corners = from.slice(0, sides);
    square = true;
    grips.forEach((g, i) => {
      g.show(i < sides);
      g.el.setAttribute('aria-label', names()[i]);
    });
    void paper.tween(500, (k) => {
      const now = from.map(([x, y], i): Pt => [lerp(x, to[i][0], k), lerp(y, to[i][1], k)]);
      // 收角的時候，上面兩個角一起走回中間
      corners = now.slice(0, sides);
      grips.forEach((g, i) => g.put(now[i]));
      if (cloud.count === 0 && !hop) cloud.clear(home());
    }, { ease: ease.outCubic });
    wipe();
  }
  const press = (button: HTMLButtonElement, act: () => void) => button.addEventListener('click', () => {
    paper.touch();
    own = true;
    act();
    label();
  });
  press(fourBtn, () => shape(rules.sides === 3 ? 4 : 3));
  press(ruleBtn, () => {
    rules = { ...rules, noRepeat: !rules.noRepeat };
    wipe();
  });
  press(wipeBtn, () => wipe());

  // 減少動態：不演，直接給畫好的一張
  if (still) many(DEMO);
  label();
  const run = (n: number) => {
    paper.touch();
    own = true;
    many(n);
  };
  // 給 ?debug 快轉用
  return { paper, cloud, run, full: () => run(FULL), corners: () => corners };
}
