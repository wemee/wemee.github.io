/**
 * 數學計算器的接線：填空格 → 答案 → 那張圖。規則都在 arith、prime、parse，畫法在 floor、dots，這裡只有互動。
 *
 * 畫面上有四種圖，由「現在幾個數、點了哪個答案」決定：
 *   floor  兩個數：切正方形（最大公因數）　stack 兩個數：排成正方形（最小公倍數）
 *   dots   看其中一個數的長相　　　　　　ladder 三個數以上：短除法
 */
import { clamp, debug, ease, onDrag, reducedMotion, sound } from '@/lib/kit';
import { brush, createPaper, light, niceStep, onLight, quiz, reveal, sfx, write, type Pt } from '@/lib/math/paper';
import { abs, euclid, gcdAll, lcmAll } from './arith';
import { Swarm, arrange, cellOf, drawNest, drawRuler, lookOf, widthOf, type Look } from './dots';
import { createTiles, drawFloor, drawStack, floorOf, frameOf, hintSpot, pitchOf, stackOf, stackSize, type Floor, type Strip } from './floor';
import { createJobs, type Job } from './jobs';
import { product, readNumbers, wantsNext } from './parse';
import { isPrime, nextPrime } from './prime';
import { drawSamples } from './samples';
import { answerHTML, answersMany, answersOne, cellHTML, divisorsHTML, isPrimeJob, ladderHTML, ladderSums, pairHTML, sharesHTML, sizeOf } from './view';

type View = 'floor' | 'stack' | 'dots' | 'ladder';

const MOST = 60;
/** 尺和點只給這麼大以內的數拉著玩 */
const RULER = 10n ** 9n;
const $ = <T extends HTMLElement>(s: string, root: ParentNode = document) => root.querySelector<T>(s)!;

export function start(): void {
  const stage = $('#stage');
  const panel = $('.calc');
  const blanks = $('.calc-in');
  const cells = $('.cells');
  const tally = $('.tally');
  const answers = $('.answers');
  const say = $('.calc-say');
  const work = $('#work');
  const big = $('.big-ladder');
  const dial = $('.dial');
  const formula = $('.formula');
  const sheet = stage.closest<HTMLElement>('[data-sheet]')!;
  const test = quiz();
  const calm = reducedMotion();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const tiles = createTiles(undefined, dpr);
  const swarm = new Swarm();

  let ns: bigint[] = [1920n, 1080n];
  let list: Job[] = [];
  let view: View = 'floor';
  /** dots 正在看第幾個數 */
  let which = 0;
  /** ladder 亮的是哪一排 */
  let part: 'common' | 'all' = 'common';

  /* ============================================== 圖 */

  let floor: Floor | null = null;
  /** 直的比較長、紙又是橫的：把地板放倒，才不會剩一條細細的 */
  let turn = false;
  let steps: [number, number][] | null = null;
  let look: Look | null = null;
  const show = { cut: 0, wave: 0, at: 0, square: 0, t: 0, idle: 0, done: false };
  const cam = { w: 1920, h: 1080 };
  const goal = { w: 1920, h: 1080 };
  let running = false;
  /** 方向鍵一次一格；用手拖的時候跳大一點，才拉得到整數 */
  let snap = 1;

  const paper = createPaper(stage, {
    label: '一塊長方形地板，用正方形一塊一塊切開，最小的那塊是紅色的，邊長就是最大公因數',
    view: { x: [0, 1920], y: [0, 1080] },
    pad: { left: 58, right: 46, bottom: 58, top: 200 },
    draw(p) {
      if ((view === 'floor' || view === 'stack') && floor) p.grid('square');
      else plainGrid();
      // 格子鋪滿整張，圖只畫在答案下面。鏡頭在動、對角線往外伸的時候，都不會跑到答案後面去
      g.save();
      g.beginPath();
      g.rect(0, panel.offsetHeight, p.w, p.h);
      g.clip();
      if (view === 'floor' && floor) {
        drawFloor(p, floor, { cut: show.cut, wave: show.wave, link: show.cut >= floor.beats });
        thinScene(floor);
        floorLabels(floor);
        hint(floor);
      } else if (view === 'stack' && floor) {
        stackScene(floor);
      } else if (view === 'dots') {
        if (ns.length) dotsScene();
        else drawSamples(g, free(false), tiles, dpr);
      }
      g.restore();
    },
  });
  const g = paper.g;

  /** 沒有座標的圖，格子就固定大小 */
  function plainGrid() {
    g.save();
    g.strokeStyle = '#cfdcee';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0.5; x < paper.w; x += 32) (g.moveTo(x, 0), g.lineTo(x, paper.h));
    for (let y = 0.5; y < paper.h; y += 32) (g.moveTo(0, y), g.lineTo(paper.w, y));
    g.stroke();
    g.restore();
  }

  /** 幾十位的數寫在邊上只會變成一條線，改說它幾位 */
  const short = (n: bigint) => (String(n).length > 15 ? `${String(n).length} 位數` : String(n));

  /** 地板旁邊的字多大 */
  const edgeSize = (text: string) => Math.min(paper.w < 600 ? 17 : 21, 900 / text.length);

  /** 沿著地板的下邊、左邊寫字 */
  function edge(text: string, side: 'bottom' | 'left', len: number, red: boolean, alpha = 1) {
    const phone = paper.w < 600;
    const size = edgeSize(text);
    const pen = red ? 'red' : 'pencil';
    if (side === 'bottom') paper.text(text, [len / 2, 0], { dy: phone ? 19 : 24, align: 'center', size, pen, alpha });
    else paper.text(text, [0, len / 2], { dx: phone ? -17 : -24, rotate: -Math.PI / 2, align: 'center', size, pen, alpha });
  }

  function floorLabels(f: Floor) {
    const [w, h] = sides();
    const tile = gcdAll([w, h]);
    const k = clamp(show.wave * 1.6 - 0.6, 0, 1);
    if (k < 1) {
      edge(short(w), 'bottom', f.w, false, 1 - k);
      edge(short(h), 'left', f.h, false, 1 - k);
    }
    if (k > 0) {
      const split = (n: bigint) => (String(n).length > 15 ? short(n) : `${n} = ${tile} × ${n / tile}`);
      edge(split(w), 'bottom', f.w, true, k);
      // 直的寫不下整條算式就只寫數字，才不會撞到底下那一條
      const up = split(h);
      edge(widthOf(up) * edgeSize(up) < f.h * paper.uy + 30 ? up : short(h), 'left', f.h, true, k);
    }
  }

  /** 一邊比另一邊長太多，切出來的磚看不見：老實說，給一條線 */
  function thinScene(f: Floor) {
    if (Math.min(f.w, f.h) * paper.ux > 3) return;
    const [a, b] = sides();
    const [long, small] = a > b ? [a, b] : [b, a];
    paper.line([0, 0], f.w > f.h ? [f.w, 0] : [0, f.h], { width: 4, color: '#2b6cb8' });
    const size = paper.w < 600 ? 18 : 24;
    // 往上讓 50：線的正上方是「拉這個角」那一行
    const mid: Pt = [f.w / 2, f.h / 2];
    paper.text('這塊地板細到只剩一條線', mid, { align: 'center', size, dy: -50 - size * 1.5 });
    const times = long / small;
    paper.text(`長的那邊是短的 ${String(times).length > 15 ? `${short(times)}那麼多倍` : `${times} 倍${long % small ? '多' : ''}`}`, mid, { align: 'center', size, dy: -50 });
  }

  /**
   * 還沒拉過角的人，鉛筆在旁邊寫一句。寫在答案和地板中間那一行（fit 有留），不管填什麼數都不會疊到答案。
   */
  function hint(f: Floor) {
    if (pulledOnce || grip.el.hidden || show.wave < 1) return;
    const [x, y] = paper.px([f.w, f.h]);
    const phone = paper.w < 600;
    const [size, gap, up] = phone ? [17, 34, 21] : [19, 46, 26];
    const { text, side } = hintSpot(x, free(false).left + 8, paper.w - 8, gap, (t) => widthOf(t) * size);
    write(g, text, x + side * gap, y - up, { pen: 'pencil', size, align: side < 0 ? 'right' : 'left' });
    brush(g, [[x + side * (gap - 5), y - up - 1], [x + side * 27, y - 21], [x + side * 17, y - 11]], 'pencil', { seed: 4 });
    brush(g, [[x + side * 26, y - 12], [x + side * 17, y - 11], [x + side * 18, y - 21]], 'pencil', { seed: 5 });
  }

  function stackScene(f: Floor) {
    const [w, h] = sides();
    const total = lcmAll([w, h]);
    if (!steps) {
      // 要排幾萬塊：畫不了花磚，就畫一塊給你看它有多小
      const L = Math.max(cam.w, cam.h);
      const [m, n] = [Number(total / w), Number(total / h)];
      const [x, y] = paper.px([0, L]);
      g.fillStyle = '#2b6cb8';
      g.save();
      g.globalAlpha = 0.16;
      g.fillRect(x, y, L * paper.ux, L * paper.uy);
      g.restore();
      paper.poly([[0, 0], [L, 0], [L, L], [0, L]], { pen: 'red', width: 4 });
      paper.line([0, 0], [L, L], { pen: 'pencil', dash: [9, 7] });
      // 一塊地板小到不到一個點，用鉛筆圈起來
      const [ox, oy] = paper.px([0, 0]);
      const [sw, sh] = [Math.max((L * paper.ux) / m, 4), Math.max((L * paper.uy) / n, 4)];
      g.fillStyle = '#1f3a6e';
      g.fillRect(ox + 4, oy - 4 - sh, sw, sh);
      brush(g, Array.from({ length: 25 }, (_, i) => [ox + 6 + Math.cos(i * 0.27) * 15, oy - 6 + Math.sin(i * 0.27) * 15] as const), 'pencil', { seed: 8 });
      const mid: Pt = [L / 2, L / 2];
      const size = clamp((L * paper.ux) / 13.5, 13, 24);
      const pieces = (n: bigint) => `${short(n)}${String(n).length > 15 ? '那麼多' : ' '}塊`;
      paper.text(`橫的 ${pieces(total / w)}`, mid, { align: 'center', size, dy: -size * 1.9 });
      paper.text(`直的 ${pieces(total / h)}`, mid, { align: 'center', size, dy: -size * 0.5 });
      paper.text('左下角圈起來的那一點，就是一塊地板', mid, { align: 'center', size: size * 0.8, dy: size * 1.1, pen: 'pencil' });
      return;
    }
    const counting = paper.lit === 'm';
    drawStack(paper, f, { steps, at: show.at, square: show.square, tiles, count: counting });
    const [m, n] = steps[Math.min(Math.round(show.at), steps.length - 1)];
    const now = stackSize(f, steps, show.at);
    const end = show.at >= steps.length - 1;
    const times = (v: bigint, k: number) => (String(v).length > 15 ? `${short(v)} × ${k}` : `${v} × ${k} = ${v * BigInt(k)}`);
    edge(times(w, m), 'bottom', now.w, end);
    edge(times(h, n), 'left', now.h, end);
    // 公式點亮的那幾段
    const whole = f.w * steps[steps.length - 1][0];
    paper.hits.push({ part: 'a', area: false, points: [paper.px([0, 0]), paper.px([f.w, 0])] });
    const mark = (from: Pt, to: Pt) => {
      paper.line(from, to, { color: '#ffc61a', width: 13, seed: 9 });
      paper.line(from, to, { pen: 'red', width: 4, seed: 9 });
    };
    if (paper.lit === 'l') mark([0, 0], [whole, 0]);
    if (paper.lit === 'a') mark([0, 0], [f.w, 0]);
    if (counting) {
      const [tw, th] = [f.w * paper.ux, f.h * paper.uy];
      const size = Math.min(th * 0.62, tw / (String(m).length * 0.62), 58);
      for (let i = 0; i < m; i++) {
        const [x, y] = paper.px([i * f.w, f.h]);
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.globalAlpha = 0.8;
        g.fillStyle = '#ffc61a';
        g.fillRect(x, y, tw, th);
        g.restore();
        if (i) paper.line([i * f.w, 0], [i * f.w, f.h], { width: Math.min(tw / 14, 2.2), seed: 40 + i });
        if (size > 11) write(g, String(i + 1), x + tw / 2, y + th / 2, { size, align: 'center', color: '#a8190b' });
      }
    }
    if (paper.lit === 'g') {
      const s = f.tile;
      paper.poly([[f.w - s, f.h - s], [f.w, f.h - s], [f.w, f.h], [f.w - s, f.h]], { pen: 'red', width: 4, part: 'g' });
    }
  }

  /** 尺上面、答案下面，那塊可以畫圖的地方 */
  function free(ruler: boolean) {
    const left = sheet.querySelector('[data-margin]')!.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    const x = left.width < box.width * 0.6 ? left.right - box.left : 0;
    const top = panel.offsetHeight + 14;
    const edge = paper.w < 600 ? 14 : 36;
    return { x: x + edge, y: top, w: paper.w - x - edge * 2, h: Math.max(paper.h - top - (ruler ? 96 : 58), 60), left: x };
  }

  let rulerAt = 0;
  const primes = new Map<number, boolean>();
  const primeAt = (n: number) => {
    let known = primes.get(n);
    if (known === undefined) primes.set(n, (known = isPrime(BigInt(n)) !== 'no'));
    return known;
  };

  /** 大到拆不開的合數：還不知道它長什麼樣子。每多試一條曲線，虛線就轉一點 */
  function unknownScene(job: Job, box: { x: number; y: number; w: number; h: number }) {
    const r = Math.min(box.w, box.h) * 0.4;
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
    g.save();
    g.strokeStyle = '#59616f';
    g.lineWidth = 2;
    g.setLineDash([12, 10]);
    g.lineDashOffset = -job.curves * 4;
    g.beginPath();
    g.arc(cx, cy, r, 0, 7);
    g.stroke();
    g.restore();
    const size = Math.min(r * 0.2, 30);
    write(g, `${String(job.n).length} 位數`, cx, cy - size * 0.7, { size, align: 'center', pen: 'pencil' });
    write(g, job.state === 'stopped' ? '沒拆完' : '還不知道長怎樣', cx, cy + size * 0.7, { size: size * 0.8, align: 'center', pen: 'pencil' });
  }

  function dotsScene() {
    const n = abs(ns[which] ?? 0n);
    const job = list[which];
    if (!n) return write(g, '0 個點，什麼都沒有', paper.w / 2 + free(false).left / 2, paper.h * 0.6, { size: 24, align: 'center', pen: 'pencil' });
    if (!look || !job) return;
    const ruled = n <= RULER;
    const box = free(ruled);
    if (!look.rings.length && job.rest === job.n && job.rest > 1n && !look.ring) return unknownScene(job, box);
    const prime = isPrimeJob(job);
    const label = (text: string, x: number, y: number, size: number, color: string) => write(g, text, x, y, { size, color, align: 'center' });
    if (look.nest.length) drawNest(g, look.nest, box, label);
    else swarm.draw(g, prime, dpr);
    const cx = box.left + (paper.w - box.left) / 2;
    if (look.ring && !look.nest.length) {
      const long = String(look.ring).length;
      const text = long > 26 ? `${long} 位數那麼多` : String(look.ring);
      for (let i = 0; i < Math.min(swarm.x.length, 12); i++) {
        const size = Math.min((swarm.r * 1.6) / widthOf(text), 40);
        if (size < 11) break;
        write(g, text, swarm.x[i], swarm.y[i] - size * 0.35, { size, align: 'center', pen: prime ? 'red' : 'ink' });
        if (size > 16) write(g, '個點，擠成一條線了', swarm.x[i], swarm.y[i] + size * 0.8, { size: Math.min(size * 0.6, 20), align: 'center', pen: prime ? 'red' : 'ink' });
      }
    }
    const y = paper.h - (ruled ? 62 : 26);
    if (!ruled) {
      if (look.each > 1n && !look.ring && !look.nest.length && swarm.x.length > 1) {
        const each = String(look.each);
        write(g, `一個點代表 ${each.length > 20 ? `一個 ${each.length} 位數` : each}`, cx, y, { size: paper.w < 600 ? 17 : 20, align: 'center', pen: 'pencil' });
      }
      return;
    }
    const text = String(n);
    const size = paper.w < 600 ? 32 : 38;
    const wide = text.length * size * 0.56;
    // 黃色的意思是可以抓
    g.save();
    g.fillStyle = '#ffc61a';
    g.beginPath();
    g.roundRect(cx - wide / 2 - 12, y + 6, wide + 24, size + 8, 9);
    g.fill();
    g.restore();
    drawRuler(g, { at: rulerAt, cell: cellOf(Number(n)), isPrime: primeAt, clear: wide + 24 }, box.left + 10, paper.w - 10, cx, y, (s, x, ty, o) => write(g, s, x, ty, { ...o, align: 'center' }));
    write(g, text, cx, y + size / 2 + 11, { size, align: 'center', color: prime ? '#a8190b' : '#1f3a6e', halo: false });
    if (look.each > 1n && !look.ring && !look.nest.length) write(g, `一個點代表 ${look.each}`, cx, y - 34, { size: 16, align: 'center', pen: 'pencil' });
  }

  /* ---------------------------------------------- 時間 */

  const pluck = (strip: Strip, f: Floor, last = false) => {
    sound.pluck(pitchOf(strip.s, f), { gain: last ? 0.34 : 0.24, release: last ? 1.4 : 0.8 });
    sfx.scratch(0.7);
  };

  function tick(dt: number): boolean {
    let busy = false;
    // 鏡頭用對數走，放大和縮小看起來一樣快
    const k = 1 - Math.exp(-dt * 7);
    for (const key of ['w', 'h'] as const) {
      const d = Math.log(goal[key] / cam[key]);
      if (Math.abs(d) < 0.0008) cam[key] = goal[key];
      else {
        cam[key] *= Math.exp(d * k);
        busy = true;
      }
    }
    if (view === 'floor' && floor) busy = tickFloor(floor, dt) || busy;
    if (view === 'stack' && floor) busy = tickStack(floor, dt) || busy;
    if (view === 'floor' || view === 'stack') frame();
    if (view === 'dots') {
      busy = swarm.step(calm ? 1 : 1 - Math.exp(-dt * 9)) || busy;
      const n = abs(ns[which] ?? 0n);
      const d = n <= RULER ? Number(n) - rulerAt : 0;
      if (Math.abs(d) < 0.01) rulerAt += d;
      else {
        rulerAt += d * (1 - Math.exp(-dt * 14));
        busy = true;
      }
    }
    if (busy || paper.touched) return busy;
    // 還沒有人碰：兩張圖輪流演。滑鼠停在抓點旁邊就先等著
    if (show.done && !grip.el.matches('[data-near], :focus')) show.idle += dt;
    if (show.idle > 2.6) go(view === 'floor' ? 'stack' : 'floor');
    return true;
  }

  function tickFloor(f: Floor, dt: number): boolean {
    if (grip.held) stretch(f, dt);
    if (show.cut < f.beats) {
      const from = show.cut;
      // 刀數越多切越快，總共大約兩秒
      show.cut = Math.min(from + dt * Math.max(f.beats / 2.6, 2.6), f.beats);
      for (const s of f.strips)
        for (let i = 0; i < s.beats; i++) {
          const at = s.from + i;
          if (from <= at && show.cut > at) pluck(s, f, s === f.strips[f.strips.length - 1]);
        }
      show.t = 0;
      return true;
    }
    if (f.exact && grip.el.hidden && !broken) grip.show(true);
    if (show.wave < 1) {
      show.t += dt;
      if (show.t < 0.45) return true;
      const before = show.wave;
      show.wave = Math.min((show.t - 0.45) / 1.15, 1);
      if (!before && f.tile * paper.ux >= 5) for (let i = 0; i < 5; i++) sound.pluck(pitchOf(f.tile, f) * [1, 1.25, 1.5, 2, 2.5][i], { delay: i * 0.17, gain: 0.16, release: 0.7 });
      if (show.wave < 1) return true;
      reveal('cut');
    }
    show.done = true;
    return grip.held;
  }

  function tickStack(f: Floor, dt: number): boolean {
    if (!steps) {
      show.done = true;
      reveal('square');
      return false;
    }
    const last = steps.length - 1;
    if (show.at < last) {
      show.t += dt;
      if (show.t < 0.5) return true;
      const T = clamp(0.9 + last * 0.14, 1, 4.6);
      const before = Math.floor(show.at);
      show.at = Math.min(last * ease.inOutQuad(Math.min((show.t - 0.5) / T, 1)), last);
      const now = Math.min(Math.floor(show.at + 1e-6), last);
      if (now > before) {
        // 橫的一個音、直的一個音，兩個節拍第一次同時落下就是最小公倍數
        const right = steps[now][0] > steps[before][0];
        sound.pluck(pitchOf(right ? f.w : f.h, f) * 2, { gain: 0.2, release: 0.5, pan: right ? 0.4 : -0.4, gap: 34, id: right ? 'x' : 'y' });
      }
      aim();
      if (show.at === last) {
        show.t = 0;
        sfx.snap();
        sound.chord([pitchOf(f.w, f) * 2, pitchOf(f.h, f) * 2, pitchOf(f.tile, f)], { gain: 0.25, release: 0.9, type: 'triangle' });
      }
      return true;
    }
    if (show.square < 1) {
      show.square = Math.min(show.square + dt / 0.75, 1);
      return true;
    }
    show.done = true;
    reveal('square');
    return false;
  }

  function wake() {
    show.idle = 0;
    if (running) return;
    running = true;
    paper.play((dt) => {
      if (tick(dt)) return;
      running = false;
      return false;
    });
  }

  /** 鏡頭要看多大 */
  function aim() {
    if (!floor) return;
    if (view === 'floor') Object.assign(goal, frameOf(floor));
    if (view === 'stack') {
      const last = steps ? stackSize(floor, steps, Math.min(show.at + 0.6, steps.length - 1)) : { w: floor.w, h: floor.h };
      const side = Math.max(last.w, last.h);
      Object.assign(goal, { w: side, h: side });
    }
  }
  const frame = () => paper.look({ x: [0, cam.w], y: [0, cam.h] });

  /** 上面的算式、答案會變高變矮。捲回來，讓剛剛按的東西在畫面上不動，才不會從手底下跑掉 */
  function still(el: HTMLElement, act: () => void) {
    const before = el.getBoundingClientRect().top;
    act();
    fit();
    window.scrollBy({ top: el.getBoundingClientRect().top - before, behavior: 'instant' });
  }

  /** 換一張圖，從頭演一次 */
  function go(next: View, { quick = false } = {}) {
    view = next;
    Object.assign(show, { cut: 0, wave: 0, at: 0, square: 0, t: 0, idle: 0, done: false });
    // 地板還沒切完，角上先不要有東西可以抓
    grip.show(false);
    dial.hidden = view !== 'dots' || abs(ns[which] ?? 0n) > RULER || !ns[which];
    big.hidden = view !== 'ladder';
    if (view === 'dots') lookAt();
    if (view === 'dots' && ns.length === 1) reveal('dots');
    aim();
    if (view === 'floor' && (quick || calm)) show.cut = Infinity;
    if (calm) {
      grip.show(view === 'floor' && !!floor?.exact);
      Object.assign(show, { wave: 1, square: 1, at: steps ? steps.length - 1 : 0, done: true });
      aim();
      Object.assign(cam, goal);
      reveal(view === 'stack' ? 'square' : 'cut');
    }
    if (view === 'ladder') writeLadder();
    press();
    writeWork();
    wake();
    paper.redraw();
  }

  /* ---------------------------------------------- 拉地板的角 */

  /** 圖上橫的、直的各是哪個數 */
  const sides = (): [bigint, bigint] => {
    const [a, b] = ns.map(abs);
    return turn ? [b, a] : [a, b];
  };

  /** 現在這張紙放得下多大（圖上的單位） */
  const room = (): Pt => paper.inv([paper.w - 26, panel.offsetHeight + 22]);

  /** 手指現在在紙上哪裡（px），和抓到角的時候差多少。紙會拉遠，所以要從手的位置換算，不能累加 */
  let hand: Pt = [0, 0];
  let off: Pt = [0, 0];
  const track = (e: PointerEvent) => {
    if (e.type === 'pointermove' && !grip.held) return;
    const box = stage.getBoundingClientRect();
    hand = [e.clientX - box.left, e.clientY - box.top];
  };
  window.addEventListener('pointerdown', track, true);
  window.addEventListener('pointermove', track, true);

  const grip = paper.grip({
    at: [1920, 1080],
    label: '地板的右上角',
    step: 1,
    sound: false,
    say: () => (ns.length === 2 ? `${sides()[0]} 乘 ${sides()[1]}，最大公因數 ${gcdAll(ns)}` : ''),
    lock: (at) => {
      const dragging = snap !== 1;
      const [x, y] = dragging ? paper.inv([hand[0] + off[0], hand[1] + off[1]]) : at;
      const [mx, my] = dragging ? room() : [1e6, 1e6];
      const s = Math.abs(snap);
      return [clamp(Math.round(x / s), 1, Math.max(Math.floor(mx / s), 1)) * s, clamp(Math.round(y / s), 1, Math.max(Math.floor(my / s), 1)) * s];
    },
    start: () => {
      pulledOnce = true;
      peel();
      forget();
      test.say('');
      // 負的 1 也是一格一格，只是要受紙的大小限制（方向鍵不用）
      snap = niceStep(paper.ux, 6);
      if (snap <= 1) snap = -1;
      const [gx, gy] = paper.px(grip.at);
      off = Math.hypot(gx - hand[0], gy - hand[1]) < 40 ? [gx - hand[0], gy - hand[1]] : [0, 0];
      Object.assign(goal, cam);
      wake();
    },
    move: ([x, y]) => pull(x, y),
    end: () => {
      snap = 1;
      remember();
      show.wave = 0;
      show.t = 0.2;
      show.done = false;
      aim();
      wake();
      judge();
    },
  });

  /** 拉到紙邊還不放手：把紙拉遠，地板就一直變大 */
  function stretch(f: Floor, dt: number) {
    if (snap === 1 || Math.max(f.w, f.h) > 9e5) return;
    // 越往外推越快，停在邊邊就慢慢長，才停得準
    const over = Math.max(hand[0] + off[0] - (paper.w - 34), panel.offsetHeight + 30 - hand[1] - off[1]);
    if (over <= 0) return;
    const k = Math.exp(dt * clamp(0.1 + over / 60, 0.1, 0.9));
    cam.w *= k;
    cam.h *= k;
    Object.assign(goal, cam);
    frame();
    const before = grip.at;
    grip.put(before);
    if (grip.at[0] !== before[0] || grip.at[1] !== before[1]) pull(...grip.at);
  }

  let pulledOnce = false;
  let heard = 0n;
  function pull(x: number, y: number) {
    if (broken) return;
    const [w, h] = [BigInt(Math.round(x)), BigInt(Math.round(y))];
    ns = turn ? [h, w] : [w, h];
    floor = floorOf(w, h);
    steps = stackOf(w, h);
    Object.assign(show, { cut: Infinity, wave: 1, done: true });
    const tile = gcdAll(ns);
    if (tile !== heard) {
      heard = tile;
      // 紅磚越大越響：拉到剛好的地方，耳朵先知道
      sound.pluck(pitchOf(floor.tile, floor), { gain: clamp((floor.tile / Math.min(floor.w, floor.h)) * 0.5, 0.05, 0.3), release: 0.5, gap: 60, id: 'tile' });
    }
    fillCells(ns.map(String));
    list = jobs.want(ns);
    writeAnswers();
    writeWork();
  }

  /* ---------------------------------------------- 尺 */

  let pulled = 0;
  onDrag(dial, {
    start: () => {
      pulled = 0;
      paper.touch();
      dial.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    },
    move: (p) => {
      pulled -= p.dx / cellOf(Number(abs(ns[which])));
      const by = Math.trunc(pulled);
      if (!by) return;
      pulled -= by;
      hop(by);
    },
  });
  dial.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10 }[e.key];
    if (!by) return;
    e.preventDefault();
    hop(e.shiftKey && Math.abs(by) === 1 ? by * 10 : by);
  });

  /** 換成隔壁的數 */
  function hop(by: number) {
    if (broken) return;
    paper.touch();
    const next = Math.max(Number(abs(ns[which])) + by, 1);
    const n = BigInt(next);
    if (n === ns[which]) return;
    if (primeAt(next)) sound.pluck(330 + (next % 12) * 28, { gain: 0.3, release: 0.9, id: 'prime', gap: 50 });
    else sound.noise({ release: 0.02, gain: 0.07, filter: { type: 'bandpass', freq: 2100, q: 2 }, id: 'tickoff', gap: 24 });
    swap(n);
    reveal('dots');
  }

  /** 正在看的那個數，換成 n */
  function swap(n: bigint) {
    forget();
    setCell(inputs().indexOf(filled()[which]), String(n));
    ns[which] = n;
    refresh();
  }

  function lookAt() {
    const job = list[which];
    look = job && ns[which] ? lookOf(job.factors, job.rest) : null;
    if (!look) return;
    const box = free(abs(ns[which]) <= RULER);
    // 跳很遠就直接到旁邊再滑過去。要在畫之前換好：上一個數可能有幾十位，尺從那裡畫起會畫不完
    const to = abs(ns[which]) <= RULER ? Number(abs(ns[which])) : 0;
    if (Math.abs(to - rulerAt) > 40) rulerAt = Math.max(to - Math.sign(to - rulerAt) * 12, 0);
    swarm.aim(arrange(look.rings), box, !!look.ring);
    const n = abs(ns[which]);
    dial.setAttribute('aria-valuenow', String(n));
    dial.setAttribute('aria-valuetext', `${n}，${isPrimeJob(job) ? '質數' : product(job.factors)}`);
  }

  /* ============================================== 填空格與答案 */

  const jobs = createJobs((job) => {
    if (!list.includes(job)) return;
    writeAnswers();
    if (view === 'ladder') writeLadder();
    if (view === 'dots' && list[which] === job) {
      lookAt();
      writeWork();
      wake();
    }
  });

  const inputs = () => [...cells.querySelectorAll<HTMLInputElement>('input')];
  /** 填了數字的那幾格，和 ns 一個對一個。中間可能夾著一格還沒填的 */
  const filled = () => inputs().filter((el) => readNumbers(el.value).numbers.length);
  function setCell(i: number, value: string) {
    const input = inputs()[i];
    if (!input) return;
    if (input.value !== value) input.value = value;
    (input.closest('.blank') as HTMLElement).dataset.v = value;
    (input.closest('.cell') as HTMLElement).dataset.size = sizeOf(value);
  }
  function fillCells(values: string[]) {
    while (cells.children.length > values.length) cells.lastElementChild!.remove();
    values.forEach((v, i) => {
      if (i >= cells.children.length) cells.insertAdjacentHTML('beforeend', cellHTML(v, i));
      setCell(i, v);
    });
    cells.dataset.many = String(values.length > (stage.clientWidth > 860 ? 6 : 4));
    fade();
  }

  /** 填空格太多就在自己那一塊裡捲，答案才不會被擠出去。還有沒看到的，邊邊就淡掉，再說一共幾個 */
  function fade() {
    const { scrollTop, scrollHeight, clientHeight } = blanks;
    const hidden = scrollHeight - clientHeight;
    blanks.dataset.more = `${scrollTop > 6 ? 'up ' : ''}${hidden - scrollTop > 6 ? 'down' : ''}`;
    const total = cells.children.length;
    const text = total > 2 && (hidden > 6 || cells.dataset.many === 'true') ? `共 ${total} 個` : '';
    if (tally.textContent !== text) tally.textContent = text;
    // 幾百位的答案也一樣
    for (const b of answers.querySelectorAll('b')) b.classList.toggle('more-below', b.scrollHeight - b.clientHeight - b.scrollTop > 6);
  }
  blanks.addEventListener('scroll', fade, { passive: true });
  answers.addEventListener('scroll', fade, { passive: true, capture: true });

  /** 空格 → ns。有一格看不懂就不算，不然會給出一個看起來很對的錯答案 */
  let broken = '';
  /** '1,920' 讀成一個數了，但也可能是 1 和 920：另一種讀法、整排應該換成什麼 */
  let other: { one: bigint; many: bigint[]; all: string[] } | null = null;
  let tooMany = false;
  const forget = () => {
    other = null;
    tooMany = false;
  };
  function read(): boolean {
    broken = '';
    const out: bigint[] = [];
    for (const input of inputs()) {
      const r = readNumbers(input.value);
      const bad = r.bad.length > 0 || r.numbers.length > 1;
      input.toggleAttribute('aria-invalid', bad);
      input.closest('.cell')!.classList.toggle('bad', bad);
      if (bad) broken = r.bad[0] ?? input.value;
      out.push(...r.numbers.slice(0, 1));
    }
    if (broken) return false;
    ns = out;
    return true;
  }

  /** 格子裡的字換了：看得懂就整頁跟著變，看不懂就先把答案和紅筆的評語拿掉 */
  function reread(how?: { fresh?: boolean }) {
    if (read()) return refresh(how);
    writeAnswers();
    judge();
  }

  /** 數字變了，整頁跟著變。多一個、少一個數，就從那個情況的第一張圖開始看 */
  let count = 0;
  function refresh({ fresh = false } = {}) {
    if (ns.length !== count) fresh = true;
    count = ns.length;
    peel();
    sheet.dataset.count = count === 2 ? 'two' : count > 2 ? 'many' : 'one';
    list = jobs.want(ns);
    writeAnswers();
    judge();
    if (paper.touched) remember();
    const two = ns.length === 2 && ns.every((n) => n);
    if (two) {
      const [a, b] = ns.map(abs);
      // 手機的紙差不多是方的，直的也放得下；太細長的才放倒，線的旁邊要留位置寫字
      turn = Number((b * 100n) / a) > (stage.clientWidth > 860 ? 140 : 1000);
      floor = floorOf(...sides());
      steps = stackOf(...sides());
      if (floor.exact) grip.at = [floor.w, floor.h];
    } else floor = steps = null;
    const views: View[] = two ? ['floor', 'stack', 'dots'] : ns.length > 2 ? ['ladder', 'dots'] : ['dots'];
    which = Math.min(which, Math.max(ns.length - 1, 0));
    if (!fresh && view === 'dots' && views.includes('dots')) {
      lookAt();
      dial.hidden = !ns[which] || abs(ns[which]) > RULER;
      writeWork();
      return wake();
    }
    const next = fresh || !views.includes(view) ? views[0] : view;
    if (next !== 'dots' && floor) {
      aim();
      // 數字整個換掉，鏡頭直接跳過去；從上一塊慢慢拉會看到一片空白
      const f: Floor = floor;
      Object.assign(cam, next === 'stack' ? { w: Math.max(f.w, f.h), h: Math.max(f.w, f.h) } : frameOf(f));
    }
    go(next);
  }

  /** 甲上蓋完，換下一題就拿掉，不要一直擋著答案。得分那一欄還留著 */
  function peel() {
    for (const stamp of stage.querySelectorAll('.stage-stamp')) stamp.animate([{ opacity: 0 }], { duration: calm ? 0 : 260, fill: 'forwards' }).onfinish = () => stamp.remove();
  }

  /** 網址記住數字，貼給別人打開就是同一題 */
  let later = 0;
  function remember() {
    clearTimeout(later);
    later = window.setTimeout(() => history.replaceState(history.state, '', ns.length ? `#${ns.join(',')}` : location.pathname + location.search), 300);
  }

  let answered: string | null = null;
  function writeAnswers() {
    // 看不懂的時候圖先留著，淡掉就好
    sheet.classList.toggle('stale', broken !== '');
    // 抓點也收起來，不然淡掉的地板還拉得動，數字卻不會變
    if (broken) grip.show(false);
    else if (view === 'floor' && floor?.exact && show.cut >= floor.beats) grip.show(true);
    let made = '';
    if (broken) made = '';
    else if (ns.length === 1) made = answersOne(ns[0], list[0]).map(answerHTML).join('');
    else if (ns.length > 1) made = answersMany(ns).map(answerHTML).join('');
    if (made !== answered) {
      answered = made;
      const focus = (document.activeElement as HTMLElement | null)?.dataset?.view;
      answers.innerHTML = made;
      if (focus) answers.querySelector<HTMLElement>(`[data-view="${focus}"]`)?.focus({ preventScroll: true });
    }
    answers.dataset.count = String(ns.length);
    const written = filled();
    inputs().forEach((input) => {
      const button = input.closest('.cell')!.querySelector<HTMLElement>('.parts')!;
      const i = written.indexOf(input);
      const job = list[i];
      const n = ns[i];
      button.hidden = ns.length < 2 || broken !== '' || n === undefined || abs(n) < 2n;
      if (button.hidden || !job) return;
      const text = isPrimeJob(job) ? '質數' : job.state === 'done' ? (n < 0n ? '−1 × ' : '') + product(job.factors) : job.state === 'stopped' ? '沒拆完' : '還在拆⋯';
      if (button.textContent !== text) button.textContent = text;
      button.classList.toggle('prime', isPrimeJob(job) && n > 0n);
      button.setAttribute('aria-label', `${n} ${isPrimeJob(job) ? '是質數' : `等於 ${text}`}，看它的長相`);
    });
    writeSay();
    press();
    fade();
  }

  /** 現在說的是哪一句。同一句只換裡面的數字，旁邊的按鈕不重做，才不會按到一半不見 */
  let saying = '';
  function writeSay() {
    const busy = list.find((j) => j.state === 'running' && j.curves > 0);
    const stopped = !busy && list.some((j) => j.state === 'stopped');
    const kind = broken ? `bad ${broken}` : other ? `other ${other.one}` : tooMany ? 'many' : !ns.length ? 'empty' : busy ? `busy ${busy.rest} ${ns.length}` : stopped ? 'stopped' : '';
    if (kind !== saying) {
      saying = kind;
      say.textContent = broken ? `「${broken.length > 24 ? `${broken.slice(0, 24)}⋯` : broken}」看不懂，這裡只收整數。`
        : other ? `我讀成一個數 ${other.one}。`
        : tooMany ? `太多了，只收前 ${MOST} 個。`
        : !ns.length ? '填一個數進來。'
        : busy ? `剩下一塊 ${String(busy.rest).length} 位數的還沒拆開`
        : stopped ? '有一塊沒拆完。' : '';
      if (broken) return;
      if (other) {
        const { many, all } = other;
        say.append(button(`其實是 ${many.length} 個數：${many.join('、')}`, () => load(all)));
      } else if (busy) {
        const tried = document.createElement('span');
        // 一直在變，不要唸出來
        tried.setAttribute('aria-hidden', 'true');
        say.append(tried);
        if (ns.length > 1) say.append(button('不等了', () => jobs.stop(busy)));
      } else if (stopped) say.append(button('再拆一次', () => list.filter((j) => j.state === 'stopped').forEach(jobs.retry)));
    }
    if (busy && kind.startsWith('busy')) say.querySelector('span')!.textContent = `，已經試了 ${busy.curves} 條橢圓曲線。你可以先去做別的。`;
  }
  function button(text: string, act: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'link';
    b.textContent = text;
    b.onclick = act;
    return b;
  }

  /** 哪一個答案現在是主角 */
  function press() {
    for (const b of answers.querySelectorAll<HTMLElement>('.ans-go[data-view]')) {
      const v = b.dataset.view!;
      const on = v === view || (view === 'ladder' && v === part);
      b.setAttribute('aria-pressed', String(on));
    }
    const now = view === 'dots' && ns.length > 1 ? filled()[which] : null;
    for (const input of inputs()) input.closest('.cell')!.querySelector('.parts')!.setAttribute('aria-pressed', String(input === now));
    big.dataset.partNow = part;
  }

  /* ---------------------------------------------- 紙邊：算給你看 */

  function writeWork() {
    let html = '';
    const n = ns[which];
    const job = list[which];
    if (view === 'dots' && job && n) {
      const m = abs(n);
      // 按鈕放最上面：換了數字，底下的因數多幾行少幾行，它都還在手底下
      if (m < 10n ** 15n) {
        const [before, after] = [nextPrime(m, -1n), nextPrime(m)];
        html += `<p class="hops">隔壁的質數：${[before, after].filter((p) => p !== null).map((p) => `<button type="button" class="math-btn" data-hop="${p}">${p}</button>`).join('')}</p>`;
      }
      if (job.state === 'done') html += divisorsHTML(job);
    } else if (ns.length === 2 && ns.every((v) => v) && String(ns[0]).length + String(ns[1]).length < 60) html = pairHTML(ns);
    if (html !== worked) work.innerHTML = worked = html;
    work.dataset.partNow = view === 'stack' ? 'all' : 'common';
    work.hidden = !html;
  }
  let worked = '';
  work.addEventListener('click', (e) => {
    const hopTo = (e.target as HTMLElement).closest<HTMLElement>('[data-hop]')?.dataset.hop;
    if (!hopTo) return;
    sound.pluck(440, { gain: 0.3 });
    still(work, () => swap(BigInt(hopTo)));
  });

  /** 三個數以上：短除法大大寫在紙上，一行一行寫。寫不下就換成質因數 */
  let wrote = '';
  let drawn = '';
  function writeLadder() {
    // 答案那一塊多高、紙剩多少，先擺好才量得準
    stage.style.setProperty('--calc-h', `${panel.offsetHeight}px`);
    const now = ns.join();
    const key = [now, list.map((j) => j.state), stage.clientWidth, stage.clientHeight - panel.offsetHeight].join('|');
    if (key === drawn) return;
    // 同一組數字，只是紙變大變小：不用從頭再寫一次
    const still = now === wrote && !big.querySelector('.none');
    big.classList.toggle('still', still);
    [drawn, wrote] = [key, now];
    const fits = () => big.scrollHeight <= big.clientHeight + 1 && big.scrollWidth <= big.clientWidth + 1;
    sheet.dataset.how = 'ladder';
    if (ns.some((n) => !n)) {
      sheet.dataset.how = 'none';
      big.innerHTML = '<p class="none">有 0 就不能用短除法了。</p>';
      return;
    }
    if (ns.length <= 12 && ns.every((n) => String(n).length <= 24)) {
      layLadder(now, still);
      if (fits()) return;
    }
    sheet.dataset.how = 'shares';
    if (list.some((j) => j.state !== 'done')) {
      big.innerHTML = `<p class="none">${list.some((j) => j.state === 'stopped') ? '有的數沒拆完，算式寫不出來。' : '短除法寫不下。等每個數都拆成質因數，再寫給你看。'}<br />上面的答案不用拆就算得出來，不用等。</p>`;
      return;
    }
    // 紙小就少寫幾個質數
    for (let most = 40; ; most = Math.floor(most * 0.8)) {
      big.innerHTML = sharesHTML(ns, list.map((j) => j.factors), most);
      if (most < 2 || fits()) break;
    }
    if (!still) for (let i = 0; i < 4; i++) setTimeout(() => wrote === now && view === 'ladder' && sfx.scratch(0.8), i * 260);
  }
  // 手寫字比較晚才載到，寬度會差一點
  void document.fonts.ready.then(() => {
    drawn = '';
    if (view === 'ladder') writeLadder();
  });

  function layLadder(now: string, still: boolean) {
    const sum = ladderSums(ns);
    big.innerHTML = `${ladderHTML(ns)}<p class="sum"><span data-sum="common">大家都除得盡的：${gcdAll(ns) === 1n ? '沒有，就是 1' : sum.common}</span><span data-sum="all">整個 L：${sum.all}</span></p>`;
    const chars = Math.max(...ns.map((n) => String(n).length));
    big.style.setProperty('--chars', String((chars + 1.6) * ns.length + 3));
    const rows = [...big.querySelectorAll<HTMLElement>('tr')];
    big.style.setProperty('--rows', String(rows.length + 1.8));
    rows.forEach((tr, i) => {
      tr.style.animationDelay = `${i * 0.32}s`;
      if (!still) setTimeout(() => wrote === now && view === 'ladder' && sfx.scratch(1), i * 320);
    });
  }

  /* ---------------------------------------------- 操作 */

  /** 整組換掉 */
  function load(values: string[], { fresh = true } = {}) {
    forget();
    fillCells(values.length ? values : ['']);
    reread({ fresh });
  }

  /** 打在這一格的東西，可能其實是好幾個數 */
  function typed(input: HTMLInputElement, pasted: boolean) {
    const at = inputs().indexOf(input);
    const text = input.value;
    const r = readNumbers(text);
    forget();
    const next = wantsNext(text);
    if ((r.numbers.length > 1 && !r.bad.length) || (next && r.numbers.length === 1 && !r.bad.length) || (pasted && r.other)) {
      const all = inputs().map((el) => el.value);
      const here = r.numbers.map(String);
      // 打到空白、逗號就換到下一格，那一格本來的數等著被蓋掉；一次貼一串，就從這格開始整個換掉
      if (here.length > 1) all.splice(at, all.length, ...here);
      else all[at] = here[0];
      if (next && all.length <= at + here.length) all.push('');
      const kept = all.slice(0, MOST);
      if (pasted && r.other) other = { one: r.numbers[0], many: r.other, all: [...kept.slice(0, at), ...r.other.map(String)] };
      fillCells(kept);
      const to = Math.min(at + (next ? here.length : here.length - 1), kept.length - 1);
      const el = inputs()[to];
      el.focus();
      if (el.value && next) el.select();
      tooMany = all.length > MOST;
    } else setCell(at, text);
    const mine = filled().indexOf(input);
    if (view === 'dots' && mine >= 0) which = mine;
    reread();
  }

  function more(at = cells.children.length): void {
    const all = inputs().map((el) => el.value);
    if (all.length >= MOST) return;
    if (all[at] !== '') all.splice(at, 0, '');
    fillCells(all);
    inputs()[at].focus();
  }

  cells.addEventListener('input', (e) => {
    if ((e as InputEvent).isComposing) return;
    typed(e.target as HTMLInputElement, (e as InputEvent).inputType === 'insertFromPaste');
  });
  cells.addEventListener('compositionend', (e) => typed(e.target as HTMLInputElement, false));
  cells.addEventListener('paste', (e) => {
    // input 會把換行吃掉，兩個數就黏在一起了
    const text = e.clipboardData?.getData('text') ?? '';
    if (!/[\n\t]/.test(text)) return;
    e.preventDefault();
    const input = e.target as HTMLInputElement;
    const value = input.value.slice(0, input.selectionStart ?? 0) + text.replace(/\s+/g, ' ').trim() + input.value.slice(input.selectionEnd ?? 0);
    input.value = value;
    typed(input, true);
  });
  cells.addEventListener('keydown', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.tagName !== 'INPUT' || e.isComposing) return;
    const at = inputs().indexOf(input);
    if (e.key === 'Enter') {
      e.preventDefault();
      if (at < inputs().length - 1) inputs()[at + 1].select();
      else input.blur();
    }
    if (e.key === 'Backspace' && !input.value && inputs().length > 1) {
      e.preventDefault();
      const all = inputs().map((el) => el.value);
      all.splice(at, 1);
      fillCells(all);
      const el = inputs()[Math.max(at - 1, 0)];
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      reread({ fresh: true });
    }
  });
  cells.addEventListener('focusin', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') (e.target as HTMLInputElement).select();
  });
  /**
   * 手指還按著的時候不要動版面，按鈕會從底下跑掉、那一下就落空。等這一下按完（click 送出去了）再做。
   * 觸控的焦點是放開以後、click 之前才換的，所以沒按著也要晚一步。
   */
  let pressing = false;
  const chores: (() => void)[] = [];
  const tidy = () => setTimeout(() => !pressing && chores.splice(0).forEach((fn) => fn()));
  window.addEventListener('pointerdown', () => (pressing = true), true);
  for (const type of ['pointerup', 'pointercancel'] as const)
    window.addEventListener(type, () => {
      pressing = false;
      tidy();
    }, true);
  // 離開的時候把 2^67-1 換成算好的數字，空著沒用的格子收掉
  cells.addEventListener('focusout', (e) => {
    const input = e.target as HTMLInputElement;
    chores.push(() => {
      const at = input === document.activeElement ? -1 : inputs().indexOf(input);
      const r = readNumbers(at < 0 ? '' : input.value);
      if (r.numbers.length === 1 && !r.bad.length) setCell(at, String(r.numbers[0]));
      if (cells.contains(document.activeElement)) return;
      const all = inputs().map((el) => el.value.trim());
      const kept = all.filter(Boolean);
      if (kept.length && kept.length < all.length) {
        fillCells(kept);
        writeAnswers();
      }
    });
    tidy();
  });
  cells.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('.parts');
    if (!b) return;
    which = filled().indexOf(b.closest('.cell')!.querySelector('input')!);
    rulerAt = Number(abs(ns[which]) > RULER ? 0n : abs(ns[which]));
    go('dots');
    reveal('dots');
  });

  $('.more').addEventListener('click', () => {
    const empty = inputs().findIndex((el) => !el.value);
    if (empty >= 0) inputs()[empty].focus();
    else more();
  });
  $('.wipe').addEventListener('click', () => {
    load([]);
    inputs()[0].focus();
  });

  answers.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    const copy = target.closest<HTMLElement>('.copy');
    if (copy) {
      try {
        await navigator.clipboard.writeText(copy.dataset.copy!);
        copy.classList.add('done');
        sfx.tick();
        setTimeout(() => copy.classList.remove('done'), 1300);
      } catch {
        saying = 'copy';
        say.textContent = '瀏覽器不讓我複製，請自己選起來。';
      }
      return;
    }
    if (target.closest('.stop')) {
      const i = Number(target.closest<HTMLElement>('.ans')!.dataset.i) && ns.length > 1 ? which : 0;
      if (list[i]) jobs.stop(list[i]);
      return;
    }
    const v = target.closest<HTMLElement>('.ans-go')?.dataset.view;
    if (!v) return;
    sfx.tap();
    if (v === 'floor' || v === 'stack') {
      if (floor) go(v);
    } else {
      part = v as typeof part;
      if (view !== 'ladder') go('ladder');
      press();
    }
  });
  // 碰到上面任何地方，就換你了
  for (const type of ['pointerdown', 'focusin'] as const) panel.addEventListener(type, () => paper.touch());

  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-try]');
    if (!el) return;
    paper.touch();
    still(el, () => {
      load(el.dataset.try!.split(' '));
      if (el.dataset.view) go(el.dataset.view as View);
    });
    // 手機上格子和答案早就捲過去了，帶你回去看；桌機的圖黏著，捲過頭才拉回來一點。題目旁邊的那幾顆不用，圖一直在
    const over = panel.getBoundingClientRect().top;
    if (over >= 0 || !el.closest('.tries')) return;
    const by = stage.clientWidth > 860 ? over : sheet.querySelector('.head')!.getBoundingClientRect().bottom;
    window.scrollBy({ top: by, behavior: calm ? 'auto' : 'smooth' });
  });
  const screenTry = document.querySelector<HTMLElement>('[data-screen]');
  if (screenTry) {
    const px = [Math.max(screen.width, screen.height), Math.min(screen.width, screen.height)].map((v) => Math.round(v * (window.devicePixelRatio || 1)));
    screenTry.dataset.try = px.join(' ');
    screenTry.querySelector('b')!.textContent = px.join(' × ');
  }

  // 公式的每一項都在「排成正方形」那張圖上；點了就換過去
  onLight((p) => {
    if (!p || !floor || view === 'stack' || !['l', 'a', 'm'].includes(p)) return;
    paper.touch();
    still(formula, () => go('stack'));
  });

  /* ---------------------------------------------- 換你 */

  function judge() {
    // 不是兩個數、或太大不能比，上一題的評語就過期了
    test.say('');
    if (ns.length !== 2 || broken || !ns.every((n) => n > 0n)) return;
    const [a, b] = ns[0] > ns[1] ? ns : [ns[1], ns[0]];
    const tile = gcdAll(ns);
    const kinds = euclid(a, b).length;
    if (tile === 7n && a % b) test.check(0);
    if (a <= 40n && kinds === 7) {
      test.check(1);
      reveal('fib');
      return;
    }
    if (a > 60n) return;
    if (a <= 40n && kinds === 6) test.say(`${a} × ${b} 切出 6 種，只差一種`);
    else test.say(`${a} × ${b}：紅磚 ${tile}，切出 ${kinds} 種`);
  }

  /* ---------------------------------------------- 開場 */

  // 上面那一區多高，圖就往下讓多少；手機的紙也跟著變高
  const fit = () => {
    const h = panel.offsetHeight;
    stage.style.setProperty('--calc-h', `${h}px`);
    const phone = stage.clientWidth <= 860;
    // 答案和地板中間空一行：角上的黃點和鉛筆那句話都在那裡
    paper.pad = phone ? { left: 40, right: 26, bottom: 46, top: h + 34 } : { left: 58, right: 52, bottom: 56, top: h + 42 };
    if (view === 'dots') lookAt();
    if (view === 'ladder') writeLadder();
    fade();
    paper.refit();
    wake();
  };
  new ResizeObserver(fit).observe(panel);
  new ResizeObserver(fit).observe(stage);

  function fromHash(): boolean {
    const text = decodeURIComponent(location.hash.slice(1));
    if (!/^-?\d/.test(text)) return false;
    paper.touch();
    load(readNumbers(text.replace(/,/g, ' ')).numbers.slice(0, MOST).map(String));
    return true;
  }
  window.addEventListener('hashchange', fromHash);
  light(null);
  if (!fromHash()) {
    read();
    refresh({ fresh: true });
  }

  debug({ paper, show, load, go, get ns() { return ns; }, get list() { return list; }, get view() { return view; }, cam, goal, grip });
}
