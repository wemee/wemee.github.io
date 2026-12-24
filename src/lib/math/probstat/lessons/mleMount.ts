/** 第 4 課第一幕：腳印還在，帳篷不見了。把它搬回每個腳印都最不意外的地方，再往下挖 */
import { clamp, damp, debug, ease, lerp, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, quiz, reveal, sfx, type Pt } from '@/lib/math/paper';
import { best, cost, height, peak, totalCost, versus, widthOf, type Roof, type Tent } from './mle';
import { SAND, drawFoot, drawGhost, drawPeg, drawShock, drawShovel, drawSoil, drawTent } from './mleArt';

const FEET = [3.1, 4.4, 5, 5.6, 6.3, 7.4, 8.9];
/** 柱子和腳印能去的範圍 */
const LOW = 0.35;
const HIGH = 11.1;
/** 帳篷布的份量：密度 1 畫成幾步高 */
const AREA = 15;
/** 挖好的時候，鏡頭往下移幾步 */
const DOWN = 2.05;
/** 天空的點隔幾步 */
const GAP = 0.25;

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
  let camera = 0;
  let clock = 0;
  /** 營釘釘到多深 */
  let pegs = 0;
  /** 換帳篷的時候，新的從地上彈起來 */
  let rise = 1;
  /** 正在搬哪個腳印、從哪裡開始搬。方向鍵一步一步走也算同一次 */
  let grabbed: { i: number; best: number; from: number } | null = null;

  const small = () => paper.w < 600;
  const view = ({ w }: { w: number }) => {
    const s = w < 600;
    const shift = camera * DOWN;
    return { x: s ? ([0.2, 12.3] as const) : ([-0.1, 12.9] as const), y: [(s ? -2.7 : -1.9) - shift, (s ? 9.4 : 7.9) - shift] as const };
  };
  const paper = createPaper('#stage', {
    view,
    pad: { top: 10, bottom: 10, left: 12, right: 12 },
    label: '沙地上有七個腳印，一頂帳篷蓋在上面。每個腳印有一根棍子頂到帳篷布，棍子越短，腳印越意外',
    draw,
  });
  const goal = () => best(roof, feet);

  /* -------------------------------------------- 天空：每一點都是「頂在這裡的帳篷」 */

  const sky = { cols: 0, rows: 0, gap: GAP, size: new Float32Array(0), seen: new Float32Array(0), wave: -1 };
  function shapeSky(): void {
    const gap = small() ? 0.4 : GAP;
    const cols = Math.ceil(13.4 / gap) + 1;
    const rows = Math.ceil(9.6 / gap);
    if (sky.cols === cols && sky.gap === gap) return;
    Object.assign(sky, { cols, rows, gap, size: new Float32Array(cols * rows), seen: new Float32Array(cols * rows) });
  }

  function growSky(dt: number): void {
    shapeSky();
    const { cols, rows, gap, size, seen } = sky;
    const top = goal();
    const per = (w: number) => (roof === 'round' ? 1 / (2 * w * w) : 1 / w);
    const n = feet.length;
    const least = n * Math.log(peak(roof, top.width)) - totalCost(roof, feet, top.at) * per(top.width);
    const tip: Pt = [tent.at, peak(roof, tent.width) * AREA];
    if (sky.wave >= 0) sky.wave += dt * 11;
    for (let i = 0; i < cols; i++) {
      const x = i * gap - 0.25;
      const c = totalCost(roof, feet, x);
      for (let j = 0; j < rows; j++) {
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
    const { cols, rows, gap, size } = sky;
    const big = gap * paper.ux * 0.46;
    // 左上角要寫字，那裡的點不長大
    const [quietX, quietY] = small() ? [196, 80] : [290, 138];
    g.save();
    for (const [color, from, to] of [['#c3d0e4', -1, 0.04], ['#8ea9ce', 0.04, 0.985], ['#1f3a6e', 0.985, 9]] as const) {
      g.fillStyle = color;
      g.beginPath();
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const t = size[i * rows + j];
        if (t < from || t >= to) continue;
        const [x, y] = paper.px([i * gap - 0.25, (j + 1) * gap]);
        const r = x < quietX && y < quietY ? 1.3 : 1.3 + t * (big - 1.3);
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, 7);
      }
      g.fill();
    }
    g.restore();
  }

  /* -------------------------------------------- 帳篷 */

  const tipOf = (t: Tent): Pt => [t.at, peak(roof, t.width) * AREA];
  const near = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 0.13 && Math.abs(a[1] - b[1]) < 0.17;
  const flag = paper.grip({
    at: [3.2, 3.6],
    label: '帳篷頂的旗子：左右搬帳篷，上下拉高或壓扁',
    // 比吸住的距離大，方向鍵才走得出最好的位置
    step: 0.2,
    part: 'pole',
    lock: ([x, y]) => {
      const to: Pt = [clamp(x, LOW, HIGH), clamp(y, 1.1, (small() ? 9 : 7.4) - camera * DOWN)];
      const top = tipOf(goal());
      return near(to, top) ? top : to;
    },
    move: (at) => {
      glued = false;
      tent = { at: at[0], width: widthOf(roof, at[1] / AREA) };
      sound.noise({ attack: 0.02, release: 0.1, gain: 0.03, filter: { type: 'bandpass', freq: 420 + 90 * at[1], q: 0.7 }, id: 'cloth', gap: 70 });
      if (!atBest()) pegged = false;
    },
    end: () => {
      if (atBest()) return pin();
      if (found) return;
      const top = goal();
      const off = tent.at - top.at;
      if (Math.abs(off) > 0.5) test.say(off < 0 ? '右邊的腳印還在大叫' : '左邊的腳印還在大叫');
      else if (tent.width < top.width * 0.93) test.say('柱子快對了。帳篷太窄，兩邊的蓋不到');
      else if (tent.width > top.width * 1.07) test.say('柱子快對了。帳篷太扁，每一根棍子都矮');
      else test.say('只差一點點，看天上哪一顆點最大');
    },
    say: () => `柱子在 ${num(tent.at, 1)} 步，寬 ${num(tent.width, 1)} 步，跟最好的帳篷比 ${percent()}`,
  });
  let pegged = false;
  /** 手停在最好的地方多久了。只是路過不算找到 */
  let dwell = 0;
  const atBest = () => near(tipOf(tent), tipOf(goal())) && Math.abs(tent.at - goal().at) < 1e-6;
  const percent = () => {
    const v = versus(roof, feet, tent) * 100;
    return `${v > 99.5 && !atBest() ? 99 : num(v, v < 1 ? 1 : 0)}%`;
  };

  /** 釘住：兩根營釘落下來，地圖整張攤開 */
  function pin(): void {
    glued = true;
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
    label: '鏟子：往下拉就是往下挖',
    step: 0.7,
    lock: ([, y]) => [small() ? 11.75 : 12.05, clamp(y, BOTTOM, TOP)],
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
      lock: ([to]) => [clamp(to, LOW, HIGH), -SAND / 2],
      start: () => (grabbed = { i, best: goal().at, from: feet[i] }),
      move: ([to]) => {
        if (grabbed?.i !== i) grabbed = { i, best: goal().at, from: feet[i] };
        feet[i] = to;
        glued = true;
        pegged = true;
        tidy.hidden = false;
        if (roof === 'round' && moved() >= 1) {
          test.check(1);
          reveal('loud');
          swap.hidden = false;
        }
      },
      end: () => {
        const was = grabbed;
        if (!was) return;
        const far = Math.abs(feet[i] - was.from);
        const shift = Math.abs(goal().at - was.best);
        if (roof === 'sharp' && far >= 2 && shift < 0.05) {
          test.check(2);
          reveal('calm');
          if (test.passed) reveal('ratio');
        } else if (roof === 'sharp' && far >= 1) test.say(shift < 0.05 ? '真的沒動。再拖遠一點，要兩步以上' : '你拖過正中間那個了。拖邊邊的，往外');
        else if (roof === 'round' && moved() < 1 && far > 0.5) test.say(`只搬了 ${num(moved(), 1)} 步。挑邊邊的，拖遠一點`);
      },
      say: ([to]) => `在 ${num(to, 1)} 步`,
    }),
  );
  for (const f of prints) f.show(false);
  /** 最好的位置比原本的腳印搬了幾步 */
  const home = () => best(roof, FEET);
  const moved = () => Math.abs(goal().at - home().at);

  swap.addEventListener('click', () => {
    paper.touch();
    roof = roof === 'round' ? 'sharp' : 'round';
    swap.textContent = roof === 'round' ? '換一頂尖的' : '換回圓的';
    rise = 0;
    grabbed = null;
    tent = goal();
    glued = pegged = true;
    sfx.flip();
    sound.tone({ freq: 180, to: 420, type: 'triangle', attack: 0.01, release: 0.25, gain: 0.12, id: 'pop' });
  });
  tidy.addEventListener('click', () => {
    paper.touch();
    const from = [...feet];
    grabbed = null;
    glued = true;
    tidy.hidden = true;
    sfx.scratch(1);
    void paper.tween(500, (k) => {
      feet = from.map((x, i) => lerp(x, FEET[i], k));
      prints.forEach((f, i) => f.put([feet[i], 0]));
    });
  });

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
    const lens = open && !digging ? 1 : digging ? camera : 0;
    const next = reducedMotion() ? lens : damp(camera, lens, 5, dt);
    if (Math.abs(next - camera) > 1e-4) {
      camera = next;
      paper.look(view);
    }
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

    const deep = digDeep();
    drawSquares();
    drawSoil(paper, -SAND - deep * ease.inOutQuad(dig) - (dig > 0 ? 0.12 : 0));

    const { box } = paper;
    paper.line([box.x[0], 0], [box.x[1], 0], { pen: 'pencil', width: 2.2, seed: 41 });
    if (dig > 0) paper.line([box.x[0], -SAND], [box.x[1], -SAND], { pen: 'pencil', width: 1.6, seed: 42 });
    paper.line([tent.at, dig > 0 ? -SAND : 0], [tent.at, peak(roof, tent.width) * a], { part: 'pole', pen: 'pencil', dash: [5, 6], width: 1.8, seed: 43 });
    feet.forEach((x, i) => {
      const h = height(roof, x, tent) * a;
      paper.line([x, 0], [x, h], { part: 'stick', width: s ? 3 : 4.4, seed: 50 + i });
      paper.dot([x, h], { r: s ? 4 : 5.5 });
      drawFoot(paper, x, -SAND / 2, { left: i % 2 === 1, size: s ? 8.5 : 12 });
      drawShock(paper, x, h + (s ? 0.18 : 0.12), shock[i] * (s ? 0.75 : 1), clock);
    });
    if (pegged && atBest()) for (const side of [-1, 1]) drawPeg(paper, tent.at + side * (roof === 'round' ? 2.9 : 3.7) * tent.width, side, clamp(pegs * 1.6 - (side > 0 ? 0.6 : 0), 0, 1));
    if (found) drawShovel(paper, ...shovel.at, s ? 0.62 : 0.94);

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

  /** 洞要多深才裝得下最大的那一塊 */
  const digDeep = () => (roof === 'round' ? clamp(Math.max(...feet.map((x) => Math.abs(x - tent.at))) + 0.05, 2, 12) : 0.3 + feet.length * 0.44);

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
      const y = base - 0.16 - row * 0.44;
      paper.poly([[tent.at, y], [x, y], [x, y - 0.3], [tent.at, y - 0.3]], { part: 'squares', fill: 'red', pen: 'red', width, seed: 70 + i * 5 });
    });
  }

  function write(top: Tent): void {
    const s = small();
    const line = (text: string, x: number, y: number, o: Parameters<typeof paper.text>[2] = {}) => paper.text(text, paper.inv([x, y]), o);
    const left = s ? 16 : 36;
    const done = atBest();
    line(percent(), left, s ? 30 : 62, { size: s ? 38 : 68, pen: done ? 'red' : 'ink', part: 'like' });
    line(done ? '沒有比這裡更不意外的了' : '跟最好的帳篷比', left, s ? 62 : 112, { size: s ? 17 : 22, pen: done ? 'red' : 'pencil' });

    // 最好的位置被拖走了幾步
    const from = home().at;
    if (found && Math.abs(top.at - from) > 0.05) {
      const y = Math.min(Math.max(tipOf(top)[1], tipOf(home())[1]) + (s ? 1.35 : 0.95), paper.inv([0, s ? 96 : 150])[1]);
      const right = top.at > from;
      if (Math.abs(top.at - from) > 0.25) paper.arrow([from, y], [top.at, y], { pen: 'red', width: 3, seed: 91 });
      paper.text(`搬了 ${num(Math.abs(top.at - from), 1)} 步`, [top.at, y], { pen: 'red', size: s ? 19 : 26, dx: right ? 10 : -10, align: right ? 'left' : 'right' });
    } else if (found && roof === 'sharp' && feet.some((x, i) => Math.abs(x - FEET[i]) > 1)) {
      paper.text('一步都沒動', [top.at, tipOf(top)[1]], { pen: 'red', size: s ? 19 : 26, dy: s ? -44 : -52, align: 'center' });
    }

    if (dig > 0.6) {
      const c = totalCost(roof, feet, tent.at);
      const y = -SAND - 0.42;
      const word = roof === 'round' ? `總面積 ${num(c, 1)}` : `總長 ${num(c, 1)}`;
      // 靠比較空的那一邊
      const reach = Math.max(...feet.map((x) => x - tent.at), 0);
      const room = paper.inv([paper.w - paper.covered, 0])[0] - (tent.at + reach);
      if (room > (s ? 3.8 : 3.2)) paper.text(word, [tent.at + reach, y], { pen: 'red', size: s ? 20 : 28, dx: 14, part: 'squares' });
      else {
        const x = paper.px([Math.min(...feet, tent.at), 0])[0] - 14;
        const wide = word.length * (s ? 14 : 19);
        const tight = x < wide + 10;
        paper.text(word, [paper.inv([tight ? 12 : x, 0])[0], y], { pen: 'red', size: s ? 20 : 28, align: tight ? 'left' : 'right', part: 'squares' });
      }
    } else if (found && !open) {
      paper.text('往下挖', shovel.at, { pen: 'red', size: s ? 18 : 24, dy: s ? -26 : -36, align: 'center' });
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
      feet[i] = x;
      prints[i].put([x, 0]);
      glued = true;
    },
  });
}
