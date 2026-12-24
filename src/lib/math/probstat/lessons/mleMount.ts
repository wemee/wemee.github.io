/** 第 4 課第一幕：腳印還在，帳篷不見了。把它搬回每個腳印都最不意外的地方，再往下挖 */
import { clamp, damp, debug, ease, lerp, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, quiz, reveal, sfx, type Pt, type View } from '@/lib/math/paper';
import { FEET, PULL, TUG, best, cost, height, peak, rerun, totalCost, tug, versus, widthOf, type Roof, type Tent } from './mle';
import { SAND, drawFoot, drawGhost, drawPeg, drawShock, drawShovel, drawSoil, drawTent, pennant } from './mleArt';
import { AREA, ROW, cover, depth, frame, inside, need, tight } from './mleView';

/** 帳篷的柱子能插的範圍 */
const LOW = 0.35;
const HIGH = 11.1;
/** 拖出鏡頭框得住的範圍以後，腳印自己繼續走，一秒幾步 */
const STRIDE = 5;
/** 天空的點從幾步鋪到幾步、鋪多高。橫拿的紙很寬，鏡頭退到底也要鋪滿 */
const SKY = { left: -50, right: 62, top: 26 };

export function mountTent(): void {
  const test = quiz();
  const swap = document.querySelector<HTMLButtonElement>('#roof')!;
  const tidy = document.querySelector<HTMLButtonElement>('#feet-home')!;

  let roof: Roof = 'round';
  let feet = [...FEET];
  let tent: Tent = { at: 3.2, width: 1.2 };
  /** 找到過一次以後，手不在旗子上，帳篷就自己待在最好的地方 */
  let glued = false;
  let found = false;
  let dig = 0;
  let digging = false;
  let clock = 0;
  /** 營釘釘到多深 */
  let pegs = 0;
  /** 換帳篷的時候，新的從地上彈起來 */
  let rise = 1;
  /** 手指現在拖著誰。鍵盤不算 */
  let pulling: 'flag' | number | null = null;
  /** 手指在哪（px），和一開始按偏了多少 */
  let finger: Pt = [0, 0];
  let slip: Pt = [0, 0];
  /** 第二題是哪個腳印、拖去哪裡過的，換成尖的要照樣再拖一次 */
  let dare: { i: number; to: number } | null = null;
  let calm = false;
  /** 紅筆寫在圖上的那一句。挑戰題在紙邊很下面，手在拖的時候看不到 */
  let aside = '';
  const tell = (text: string) => {
    aside = text;
    test.say(text);
  };

  const small = () => tight(paper.w, paper.h);
  let lens: View = { x: [0, 12], y: [-2, 9] };
  const paper = createPaper('#stage', {
    view: () => lens,
    pad: { top: 0, bottom: 0, left: 0, right: 0 },
    label: '沙地上有七個腳印，一頂帳篷蓋在上面。每個腳印有一根棍子頂到帳篷布，棍子越短，腳印越意外',
    draw,
  });
  const goal = () => best(roof, feet);

  /* -------------------------------------------- 天空：每一點都是「頂在這裡的帳篷」 */

  const sky = { cols: 0, rows: 0, gap: 0, size: new Float32Array(0), seen: new Float32Array(0), wave: -1 };
  function shapeSky(): void {
    const gap = small() ? 0.4 : 0.25;
    if (sky.gap === gap) return;
    const cols = Math.round((SKY.right - SKY.left) / gap);
    const rows = Math.round(SKY.top / gap);
    Object.assign(sky, { cols, rows, gap, size: new Float32Array(cols * rows), seen: new Float32Array(cols * rows) });
  }
  /** 畫面上看得到的那幾行、幾列 */
  function inSight(): [number, number, number] {
    const { box } = paper;
    const col = (x: number) => Math.round((x - SKY.left) / sky.gap);
    return [Math.max(col(box.x[0]), 0), Math.min(col(box.x[1]) + 1, sky.cols), Math.min(Math.ceil(box.y[1] / sky.gap), sky.rows)];
  }

  function growSky(dt: number): void {
    shapeSky();
    const { rows, gap, size, seen } = sky;
    const top = goal();
    const per = (w: number) => (roof === 'round' ? 1 / (2 * w * w) : 1 / w);
    const n = feet.length;
    const least = n * Math.log(peak(roof, top.width)) - totalCost(roof, feet, top.at) * per(top.width);
    const tip: Pt = [tent.at, peak(roof, tent.width) * AREA];
    if (sky.wave >= 0) sky.wave += dt * 11;
    const [from, to, high] = inSight();
    for (let i = from; i < to; i++) {
      const x = SKY.left + i * gap;
      const c = totalCost(roof, feet, x);
      for (let j = 0; j < high; j++) {
        const k = i * rows + j;
        const y = (j + 1) * gap;
        const w = widthOf(roof, y / AREA);
        const d = Math.hypot(x - tip[0], y - tip[1]);
        // 沒找到以前，只有手經過的地方看得到
        if (!glued || paper.touched) seen[k] = Math.max(seen[k], clamp(1.7 - d / 0.75, 0, 1), sky.wave > Math.hypot(x - top.at, y - peak(roof, top.width) * AREA) ? 1 : 0);
        if (!paper.touched) seen[k] = Math.max(0, seen[k] - dt * 0.16);
        const like = n * Math.log(y / AREA) - c * per(w) - least;
        const want = seen[k] * Math.max(1 + like / 9, 0) ** 1.4;
        size[k] = reducedMotion() ? want : damp(size[k], want, 12, dt);
      }
    }
  }

  function drawSky(): void {
    const { g } = paper;
    const { rows, gap, size } = sky;
    const big = gap * paper.ux * 0.46;
    const dot = Math.min(1.3, big * 0.42);
    // 左上角要寫字，那裡的點不長大
    const [quietX, quietY] = small() ? [212, aside || nudge() ? 102 : 80] : [310, aside || nudge() ? 166 : 138];
    const [first, end, high] = inSight();
    g.save();
    for (const [color, from, to] of [['#c3d0e4', -1, 0.04], ['#8ea9ce', 0.04, 0.985], ['#1f3a6e', 0.985, 9]] as const) {
      g.fillStyle = color;
      g.beginPath();
      for (let i = first; i < end; i++) for (let j = 0; j < high; j++) {
        const t = size[i * rows + j];
        if (t < from || t >= to) continue;
        const [x, y] = paper.px([SKY.left + i * gap, (j + 1) * gap]);
        const r = x < quietX && y < quietY ? dot : dot + t * (big - dot);
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, 7);
      }
      g.fill();
    }
    g.restore();
  }

  /* -------------------------------------------- 帳篷 */

  const tipOf = (t: Tent): Pt => [t.at, peak(roof, t.width) * AREA];
  /** 差幾步以內就吸過去。鏡頭拉遠的時候 px 變粗，放寬一點；不能超過方向鍵的一步 */
  const near = (a: Pt, b: Pt) => {
    const slack = 5 / paper.ux;
    return Math.abs(a[0] - b[0]) < clamp(slack, 0.13, 0.19) && Math.abs(a[1] - b[1]) < clamp(slack, 0.17, 0.19);
  };
  const underFinger = () => paper.inv([finger[0] + slip[0], finger[1] + slip[1]]);
  /** 抓起來：之後位置一律用手指的 px 換算，鏡頭自己退後的時候，東西才會留在手底下 */
  function take(who: 'flag' | number, at: Pt): void {
    const [x, y] = paper.px(at);
    slip = [x - finger[0], y - finger[1]];
    if (Math.hypot(...slip) > 40) slip = [0, 0];
    pulling = who;
    aside = '';
  }
  for (const type of ['pointerdown', 'pointermove'] as const)
    paper.el.addEventListener(type, (e) => {
      if (!e.isPrimary) return;
      const r = paper.el.getBoundingClientRect();
      finger = [e.clientX - r.left, e.clientY - r.top];
      paper.el.dataset.by = 'hand';
    }, true);
  paper.el.addEventListener('keydown', () => (paper.el.dataset.by = 'keys'), true);

  const flag = paper.grip({
    at: [3.2, 3.6],
    label: '帳篷頂的旗子：左右搬帳篷，上下拉高或壓扁',
    // 比吸住的距離大，方向鍵才走得出最好的位置
    step: 0.2,
    part: 'pole',
    lock: (at) => {
      const [x, y] = pulling === 'flag' ? underFinger() : at;
      const top = tipOf(goal());
      const to: Pt = [clamp(x, LOW, HIGH), clamp(y, Math.min(1.1, top[1] * 0.7), Math.max(paper.inv([0, 44])[1], top[1]))];
      return near(to, top) ? top : to;
    },
    start: (grip) => take('flag', grip.at),
    move: (at) => {
      glued = false;
      tent = { at: at[0], width: widthOf(roof, at[1] / AREA) };
      sound.noise({ attack: 0.02, release: 0.1, gain: 0.03, filter: { type: 'bandpass', freq: 420 + 90 * at[1], q: 0.7 }, id: 'cloth', gap: 70 });
      if (!atBest()) pegged = false;
    },
    end: () => {
      pulling = null;
      if (atBest()) return pin();
      if (found) return;
      const top = goal();
      const off = tent.at - top.at;
      if (Math.abs(off) > 0.5) tell(off < 0 ? '右邊的腳印還在大叫' : '左邊的腳印還在大叫');
      else if (tent.width < top.width * 0.93) tell('太窄了，兩邊的蓋不到');
      else if (tent.width > top.width * 1.07) tell('太扁了，每根棍子都矮');
      else tell('只差一點點，看最大顆的點');
    },
    say: () => `柱子在 ${num(tent.at, 1)} 步，寬 ${num(tent.width, 1)} 步，跟最好的帳篷比 ${percent()}`,
  });
  let pegged = false;
  /** 手停在最好的地方多久了。只是路過不算找到 */
  let dwell = 0;
  const atBest = () => near(tipOf(tent), tipOf(goal())) && Math.abs(tent.at - goal().at) < 1e-6;
  /** 帳篷自己待在最好的位置（正在滑過去也算） */
  const resting = () => glued && !flag.held;
  const percent = () => {
    const v = resting() ? 100 : versus(roof, feet, tent) * 100;
    return `${v > 99.5 && !resting() && !atBest() ? 99 : num(v, v < 1 ? 1 : 0)}%`;
  };

  /** 釘住：兩根營釘落下來，地圖整張攤開 */
  function pin(): void {
    glued = true;
    if (typeof pulling !== 'number') aside = '';
    if (pegged) return;
    pegged = true;
    pegs = 0;
    sound.thud({ freq: 120, gain: 0.5, delay: 0.12 });
    sound.thud({ freq: 135, gain: 0.45, delay: 0.26 });
    sfx.snap();
    if (!found) {
      found = true;
      sky.wave = 0;
      reveal('found');
      shovel.show(true);
      for (const f of prints) f.show(true);
    }
    test.check(0);
  }

  /* -------------------------------------------- 鏟子 */

  const TOP = 0.45;
  const BOTTOM = -2;
  const shovel = paper.grip({
    at: [11.75, TOP],
    part: 'shovel',
    label: '鏟子：往下拉就是往下挖',
    step: 0.7,
    lock: ([, y]) => [paper.inv([paper.w - paper.covered - (small() ? 25 : 44), 0])[0], clamp(y, BOTTOM, TOP)],
    move: ([, y]) => {
      const to = (TOP - y) / (TOP - BOTTOM);
      if (Math.abs(to - dig) > 0.01) sound.noise({ attack: 0.02, release: 0.14, gain: 0.1, filter: { freq: 700 + 500 * Math.random() }, id: 'dirt', gap: 90 });
      dig = to;
      digging = true;
    },
    end: () => {
      digging = false;
      // 有挖就挖到底，往上推就填回去
      open = open ? dig > 0.75 : dig > 0.2;
      if (open) reveal('dug');
    },
    say: () => (open ? '挖開了' : '還沒挖'),
  });
  let open = false;
  shovel.show(false);

  /* -------------------------------------------- 腳印 */

  const prints = feet.map((x, i) =>
    paper.grip({
      at: [x, -SAND / 2],
      label: `第 ${i + 1} 個腳印`,
      step: 0.5,
      part: 'foot',
      lock: ([at]) => {
        // 手指拖著的時候，走到哪裡由 pull() 決定
        const to = pulling === i ? feet[i] : clamp(at, FEET[i] - PULL, FEET[i] + PULL);
        // 走到虛線的腳印附近就踩進去
        return [stepIn(i, to), -SAND / 2];
      },
      start: (grip) => take(i, grip.at),
      move: ([to]) => walk(i, to),
      end: () => {
        pulling = null;
        judge(i);
      },
      say: ([to]) => `在 ${num(to, 1)} 步`,
    }),
  );
  for (const f of prints) f.show(false);
  function stepIn(i: number, to: number): number {
    if (!dare || calm || roof === 'round' || dare.i !== i) return to;
    return Math.abs(to - dare.to) < Math.max(0.35, 9 / paper.ux) ? dare.to : to;
  }
  /** 最好的位置比原本的腳印搬了幾步 */
  const home = () => best(roof, FEET);
  const moved = () => Math.abs(goal().at - home().at);

  let heard = 0;
  function walk(i: number, to: number): void {
    if (feet[i] === to) return;
    feet[i] = to;
    glued = pegged = true;
    aside = '';
    tidy.hidden = false;
    // 正方形越大塊，聲音越低
    const deep = depth({ roof, feet, at: goal().at });
    if (roof === 'round' && Math.abs(deep - heard) > 0.45) {
      heard = deep;
      sound.tone({ freq: 640 / (1 + deep * 0.3), type: 'triangle', attack: 0.004, release: 0.1, gain: 0.08, id: 'area', gap: 60 });
    }
    if (roof === 'round' && tug(i, to) >= TUG - 1e-9) {
      dare = rerun(i, to);
      test.check(1);
      reveal('loud');
      swap.hidden = false;
    }
  }

  /** 放手以後紅筆說什麼 */
  function judge(i: number): void {
    const mine = tug(i, feet[i]);
    if (mine * FEET.length < 0.3) return;
    if (roof === 'round') {
      if (mine >= TUG - 1e-9) dare = rerun(i, feet[i]);
      else tell(moved() >= TUG ? '單靠一個，再往外拖' : `只搬 ${num(moved(), 1)} 步，再往外拖`);
      return;
    }
    const far = mine >= TUG - 0.05;
    if (moved() > 0.05) return tell(far && i !== FEET.length >> 1 ? '你跨過正中間了，往外拖' : '你動到正中間那個了');
    if (!far) return tell('真的沒動，再拖遠一點');
    aside = '';
    calm = true;
    test.check(2);
    reveal('calm');
    if (test.passed) reveal('ratio');
  }

  /** 接下來可以做什麼。沒有別的話要說才寫 */
  function nudge(): string {
    if (!open || pulling !== null || calm) return '';
    if (roof === 'sharp') return dare ? '再拖一次，拖到虛線那裡' : '';
    return dare ? '換一頂尖的，再拖一次' : '抓最旁邊的腳印，往外拖';
  }

  /** 腳印走回原本的地方 */
  function goHome(): void {
    const from = [...feet];
    glued = true;
    tidy.hidden = true;
    void paper.tween(500, (k) => {
      feet = from.map((x, i) => lerp(x, FEET[i], k));
      prints.forEach((f, i) => f.put([feet[i], 0]));
    });
  }

  swap.addEventListener('click', () => {
    paper.touch();
    roof = roof === 'round' ? 'sharp' : 'round';
    swap.textContent = roof === 'round' ? '換一頂尖的' : '換回圓的';
    rise = 0;
    aside = '';
    // 第一次換：腳印先回去，同一個人、同樣遠，再走一次
    if (!calm) goHome();
    tent = goal();
    glued = pegged = true;
    sfx.flip();
    sound.tone({ freq: 180, to: 420, type: 'triangle', attack: 0.01, release: 0.25, gain: 0.12, id: 'pop' });
  });
  tidy.addEventListener('click', () => {
    paper.touch();
    aside = '';
    sfx.scratch(1);
    goHome();
  });

  /* -------------------------------------------- 鏡頭 */

  let sized = '';
  const wanted = (xs = feet) => need({ roof, feet: xs, at: tent.at, open: open && !digging, also: roof === 'sharp' && !calm ? dare?.to : undefined }, small());

  function look(dt: number): void {
    const size: [number, number, boolean] = [paper.w - paper.covered, paper.h, open && !digging];
    const key = `${paper.w}x${paper.h}x${paper.covered}`;
    const snap = key !== sized;
    sized = key;
    if (snap) return aim(frame(wanted(), ...size));
    if (digging) return;
    if (typeof pulling === 'number') return pull(pulling, dt, size);
    if (pulling === 'flag') {
      if (inside(lens, wanted(), ...size)) return;
      aim(blend(cover(lens, wanted(), ...size), 1 - Math.exp(-9 * dt)));
      flag.put(flag.at);
      tent = { at: flag.at[0], width: widthOf(roof, flag.at[1] / AREA) };
      return;
    }
    aim(blend(frame(wanted(), ...size), reducedMotion() ? 1 : 1 - Math.exp(-5 * dt)));
  }

  /** 手指拖著一個腳印：鏡頭框得住就跟著手；框不住，他一步一步走出去，鏡頭邊退邊框 */
  function pull(i: number, dt: number, size: [number, number, boolean]): void {
    const goto = (x: number) => wanted(feet.map((v, j) => (j === i ? x : v)));
    const from = feet[i];
    let to = stepIn(i, clamp(underFinger()[0], FEET[i] - PULL, FEET[i] + PULL));
    if (!inside(lens, goto(to), ...size)) {
      let [near, out] = [0, 1];
      for (let k = 0; k < 12; k++) {
        const mid = (near + out) / 2;
        if (inside(lens, goto(from + (to - from) * mid), ...size)) near = mid;
        else out = mid;
      }
      const edge = from + (to - from) * near;
      to = edge + Math.sign(to - edge) * Math.min(Math.abs(to - edge), STRIDE * dt);
      aim(blend(cover(lens, goto(to), ...size), 1 - Math.exp(-14 * dt)));
    }
    walk(i, to);
    prints[i].put([to, 0]);
  }

  const blend = (to: View, k: number): View => {
    const go = (a: number, b: number) => (Math.abs(a - b) < 0.002 ? b : lerp(a, b, k));
    return { x: [go(lens.x[0], to.x[0]), go(lens.x[1], to.x[1])], y: [go(lens.y[0], to.y[0]), go(lens.y[1], to.y[1])] };
  };
  function aim(next: View): void {
    if (next.x.every((v, i) => v === lens.x[i]) && next.y.every((v, i) => v === lens.y[i])) return;
    lens = next;
    paper.look(lens);
    paper.el.style.setProperty('--far', String(zoom()));
    // 腳印的按鈕剛好一個一個排開，不蓋到隔壁的
    paper.el.style.setProperty('--foot', `${clamp(paper.ux * 0.6, 12, 40)}px`);
  }
  /** 比一開始小了幾成，腳印和黃圈跟著縮 */
  function zoom(): number {
    return clamp(paper.ux / (small() ? 30 : 68), 0.5, 1);
  }

  /* -------------------------------------------- 每一步 */

  const shock = feet.map(() => 0);
  const surprise = (x: number) => clamp((Math.log(0.4 / Math.max(height(roof, x, tent), 1e-9)) - 1.15) / 3.6, 0, 1);
  paper.play((dt) => {
    clock += dt;
    if (reducedMotion()) rise = pegs = 1;
    rise = Math.min(rise + dt / 0.45, 1);
    pegs = Math.min(pegs + dt / 0.28, 1);
    if (!digging) {
      dig = reducedMotion() ? Number(open) : clamp(dig + (open ? dt : -dt) / 0.7, 0, 1);
      shovel.put([0, lerp(TOP, BOTTOM, dig)]);
    }
    look(dt);
    dwell = flag.held && atBest() ? dwell + dt : 0;
    if (dwell > 0.25) pin();
    if (glued && !flag.held) {
      const to = goal();
      tent = reducedMotion() ? to : { at: damp(tent.at, to.at, 16, dt), width: damp(tent.width, to.width, 16, dt) };
      if (Math.abs(tent.at - to.at) < 0.004 && Math.abs(tent.width - to.width) < 0.004) tent = to;
      flag.put(tipOf(tent));
    }
    feet.forEach((x, i) => {
      const s = surprise(x);
      // 剛被嚇到的那一下叫一聲，越遠越尖
      if (s > 0.42 && shock[i] <= 0.42 && paper.touched) sound.tone({ freq: 620 + 70 * i, to: 930 + 90 * i, type: 'triangle', attack: 0.005, release: 0.09, gain: 0.06, id: `eek${i}`, gap: 220 });
      shock[i] = reducedMotion() ? s : damp(shock[i], s, 14, dt);
    });
    growSky(dt);
  });

  /* -------------------------------------------- 畫 */

  function draw(): void {
    shapeSky();
    drawSky();
    const s = small();
    const pop = rise < 1 ? ease.outBack(rise) : 1;
    const a = AREA * pop;
    const top = goal();
    if (found && moved() > 0.05) drawGhost(paper, roof, home(), AREA);
    drawTent(paper, roof, tent, a, { flap: clock * 5 });
    drawRound();

    // 紅色下面再挖深一點，總面積寫在那裡
    const under = (s ? 34 : 46) / paper.uy;
    const deep = Math.max(depth({ roof, feet, at: tent.at }), 2) + under;
    drawSquares();
    drawSoil(paper, -SAND - deep * ease.inOutQuad(dig) - (dig > 0 ? 0.12 : 0));

    const { box } = paper;
    paper.line([box.x[0], 0], [box.x[1], 0], { pen: 'pencil', width: 2.2, seed: 41 });
    if (dig > 0) paper.line([box.x[0], -SAND], [box.x[1], -SAND], { pen: 'pencil', width: 1.6, seed: 42 });
    paper.line([tent.at, dig > 0 ? -SAND : 0], [tent.at, peak(roof, tent.width) * a], { part: 'pole', pen: 'pencil', dash: [5, 6], width: 1.8, seed: 43 });
    const foot = (s ? 8.5 : 12) * zoom();
    feet.forEach((x, i) => drawTrail(FEET[i], x, foot));
    if (roof === 'sharp' && dare && !calm) drawTarget(dare.to, foot);
    feet.forEach((x, i) => {
      const h = height(roof, x, tent) * a;
      paper.line([x, 0], [x, h], { part: 'stick', width: (s ? 3 : 4.4) * (0.4 + 0.6 * zoom()), seed: 50 + i });
      paper.dot([x, h], { r: (s ? 4 : 5.5) * zoom() });
      drawFoot(paper, x, -SAND / 2, { left: i % 2 === 1, size: foot });
      drawShock(paper, x, h + 7 / paper.uy, shock[i] * (s ? 0.75 : 1), clock);
    });
    if (typeof pulling === 'number') {
      const [x, y] = paper.px([feet[pulling], -SAND / 2]);
      const hand = finger[0] + slip[0];
      if (Math.abs(hand - x) > 26) paper.ink([[x + Math.sign(hand - x) * 14, y], [hand, y]], { pen: 'red', dash: [3, 6], width: 2.4, seed: 98 });
    }
    if (pegged && atBest()) for (const side of [-1, 1]) drawPeg(paper, tent.at + side * (roof === 'round' ? 2.9 : 3.7) * tent.width, side, clamp(pegs * 1.6 - (side > 0 ? 0.6 : 0), 0, 1));
    if (found) drawShovel(paper, ...shovel.at, (s ? 0.62 : 0.94) * (0.5 + 0.5 * zoom()));

    if (paper.lit === 'width') showWidth();
    write(top);
  }

  /** 公式裡的 σ 亮起來：柱子到那裡多寬，和平均的那一塊一樣長 */
  function showWidth(): void {
    const x = tent.at + tent.width;
    const y = height(roof, x, tent) * AREA;
    paper.arrow([tent.at, y], [x, y], { pen: 'red', width: 3.4, seed: 95 });
    if (dig > 0.6 && roof === 'round') {
      const side = Math.sqrt(totalCost(roof, feet, tent.at) / feet.length);
      paper.poly([[tent.at, -SAND], [tent.at + side, -SAND], [tent.at + side, -SAND - side], [tent.at, -SAND - side]], { pen: 'ink', width: 3.4, dash: [9, 7], seed: 96 });
      paper.text('平均一塊', [tent.at + side / 2, -SAND - side / 2], { align: 'center', size: small() ? 17 : 24 });
    }
  }

  /** 走過的路：一排淡淡的腳印 */
  function drawTrail(from: number, to: number, size: number): void {
    const n = Math.floor(Math.abs(to - from) / 0.85);
    for (let k = 1; k < n; k++) drawFoot(paper, lerp(from, to, k / n), -SAND / 2, { left: k % 2 === 1, size: size * 0.72, alpha: 0.2 });
  }

  /** 「同樣遠」是哪裡 */
  function drawTarget(x: number, size: number): void {
    const [sx, sy] = paper.px([x, -SAND / 2]);
    const { g } = paper;
    g.save();
    g.strokeStyle = '#cc2413';
    g.lineWidth = 2;
    g.setLineDash([4, 4]);
    g.beginPath();
    g.ellipse(sx, sy, Math.max(size * 1.2, 12), Math.max(size * 1.5, 15), 0, 0, 7);
    g.stroke();
    g.restore();
    drawFoot(paper, x, -SAND / 2, { size, alpha: 0.35 });
    const half = small() ? 36 : 46;
    const mid = Math.max(paper.px([x, 0])[0], half);
    if (pulling === null) paper.text('拖到這裡', [paper.inv([mid, 0])[0], 0], { pen: 'red', size: small() ? 16 : 21, dy: small() ? -18 : -24, align: 'center' });
  }

  /** 換成尖的以後，同一組腳印圓的會被拽去哪裡，用鉛筆畫在旁邊比 */
  function drawRound(): void {
    if (roof === 'round' || !dare) return;
    const [was, now] = [best('round', FEET), best('round', feet)];
    const gone = now.at - was.at;
    if (Math.abs(gone) < 0.12) return;
    const top = peak('round', now.width) * AREA;
    drawGhost(paper, 'round', now, AREA, 2.4);
    paper.line([now.at, 0], [now.at, top], { pen: 'pencil', dash: [3, 6], width: 1.8, seed: 97 });
    pennant(paper, [now.at, top], clock * 5, 0.5, '#d6dbe4');
  }

  function drawSquares(): void {
    if (dig <= 0) return;
    const base = -SAND;
    const far = feet.map((x, i) => ({ x, i, d: Math.abs(x - tent.at) })).sort((p, q) => q.d - p.d);
    const width = small() ? 1.8 : 2.4;
    if (roof === 'round') {
      for (const { x, i, d } of far) paper.poly([[tent.at, base], [x, base], [x, base - d], [tent.at, base - d]], { part: 'squares', fill: 'red', pen: 'red', width, seed: 70 + i * 5 });
      return;
    }
    far.reverse().forEach(({ x, i }, row) => {
      const y = base - 0.16 - row * ROW;
      paper.poly([[tent.at, y], [x, y], [x, y - 0.3], [tent.at, y - 0.3]], { part: 'squares', fill: 'red', pen: 'red', width, seed: 70 + i * 5 });
    });
  }

  function write(top: Tent): void {
    const s = small();
    const line = (text: string, x: number, y: number, o: Parameters<typeof paper.text>[2] = {}) => paper.text(text, paper.inv([x, y]), o);
    const left = s ? 16 : 36;
    const done = atBest() || resting();
    line(percent(), left, s ? 30 : 62, { size: s ? 38 : 68, pen: done ? 'red' : 'ink', part: 'like' });
    line(done ? '沒有比這裡更不意外的了' : '跟最好的帳篷比', left, s ? 62 : 112, { size: s ? 17 : 22, pen: done ? 'red' : 'pencil' });

    const more = aside || nudge();
    // 桌機寫在百分比旁邊：再往下就是「搬了幾步」和它的箭頭
    if (more) line(more, s ? left : 226, s ? 86 : 74, { size: s ? 17 : 22, pen: 'red' });

    // 最好的位置被拖走了幾步
    const from = home().at;
    const size = s ? 19 : 26;
    const tag = (text: string, at: number, y: number, side: number, pen: 'red' | 'pencil') => paper.text(text, [at, y], { pen, size, dx: side * 10, align: side > 0 ? 'left' : 'right' });
    const lift = (s ? 46 : 56) / paper.uy;
    if (found && Math.abs(top.at - from) > 0.05) {
      const y = tipOf(top)[1] + lift;
      const side = Math.sign(top.at - from);
      if (Math.abs(top.at - from) * paper.ux > 14) paper.arrow([from, y], [top.at, y], { pen: 'red', width: 3, seed: 91 });
      tag(`搬了 ${num(Math.abs(top.at - from), 1)} 步`, top.at, y, side, 'red');
    } else if (found && roof === 'sharp') {
      const round = best('round', feet).at - best('round', FEET).at;
      if (Math.abs(round) > 0.12) {
        const at = best('round', feet);
        // 寫在灰旗子旁邊
        const side = Math.sign(round);
        tag(`圓的搬了 ${num(Math.abs(round), 1)} 步`, at.at + (side > 0 ? 24 : 0) / paper.ux, peak('round', at.width) * AREA + 22 / paper.uy, side, 'pencil');
        paper.text('一步都沒動', tipOf(top), { pen: 'red', size, dy: s ? -46 : -54, align: 'center' });
      }
    }

    if (dig > 0.6) {
      const c = totalCost(roof, feet, tent.at);
      const word = roof === 'round' ? `總面積 ${num(c, 1)}` : `總長 ${num(c, 1)}`;
      const big = s ? 20 : 28;
      const half = (word.length * big) / 3 + 8;
      const [l, r] = [Math.min(...feet, tent.at), Math.max(...feet, tent.at)];
      const x = clamp(paper.px([(l + r) / 2, 0])[0], half, paper.w - paper.covered - half);
      const [, y] = paper.px([0, -SAND - depth({ roof, feet, at: tent.at })]);
      line(word, x, y + (s ? 20 : 27), { pen: 'red', size: big, align: 'center', part: 'squares' });
    } else if (found && !open) {
      const x = Math.min(paper.px(shovel.at)[0], paper.w - paper.covered - (s ? 33 : 44));
      paper.text('往下挖', [paper.inv([x, 0])[0], shovel.at[1]], { pen: 'red', size: s ? 18 : 24, dy: s ? -26 : -36, align: 'center' });
    }
  }

  // 沒人碰的時候自己亂飄
  paper.attract((t) => {
    tent = { at: 5.9 + 3.3 * Math.sin(t * 0.62 - 1), width: widthOf(roof, (3.5 + 1.7 * Math.sin(t * 0.95 + 0.6)) / AREA) };
    flag.put(tipOf(tent));
  }, 0.4);

  debug({
    paper,
    state: () => ({ roof, feet, tent, best: goal(), found, open, dig, like: versus(roof, feet, tent), cost: feet.map((x) => cost(roof, x, tent.at)) }),
    solve: () => {
      paper.touch();
      tent = goal();
      flag.put(tipOf(tent));
      pin();
    },
    dig: (on = true) => {
      open = on;
      if (on) reveal('dug');
    },
    move: (i: number, x: number) => {
      prints[i].put([x, 0]);
      walk(i, x);
      judge(i);
    },
  });
}
