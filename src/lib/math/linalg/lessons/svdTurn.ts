/** 奇異值分解第二張紙：方鐘上找一個進去是十字、出來也是十字的角度，再走一遍「轉、拉、再轉」 */
import { clamp, reducedMotion } from '@/lib/kit';
import { createPaper, num, PENS, pin as pinPart, reveal, revealed, sfx, YELLOW, type Paper } from '../../paper';
import { brush, write, type Pt } from '../../paper/pen';
import { angle, apply, CLOCKS, REACH, settle, turn, unit, unseen, visit } from './eigen';
import { compact, drawCase, drawDial, drawHand, drawHub, drawSpring, strings } from './eigenDraw';
import { chime, cog } from './eigenSound';
import { crossed, steps, walk } from './svd';

const HALF = Math.PI / 2;
const { m } = CLOCKS[3];
const S = steps(m);
/** 十字有四根，每轉 90 度就是同一個十字 */
const HITS = [0, 1].map((n) => ({ t: (((S.v + n * HALF) % Math.PI) + Math.PI) % Math.PI, k: S.s[n] }));
const NAMES = ['轉', '拉', '再轉'];
/** 最後一步往哪邊轉：1 是逆時針 */
const AHEAD = Math.sin(S.u) >= 0 ? 1 : -1;
/** 下面那條軌道：圓球多大（按住會變大）、字多大、字的中心在線上面多高。圓球拉到哪都不能碰到字 */
export function railSize(small: boolean): { ball: number; held: number; size: number; lift: number } {
  const [ball, size] = small ? [15, 21] : [18, 28];
  const held = ball * 1.25;
  return { ball, held, size, lift: held + size * 0.6 + 4 };
}
/** 卡住之後要多轉這麼多才鬆開（約 6 度），手快的人也感覺得到有東西 */
const LOOSE = 0.11;
/** 卡著這麼多毫秒才算停在上面；一口氣掃過去不算找到 */
const STAY = 320;

export function mountTurn(stage: HTMLElement) {
  let t = 0.75;
  let on = false;
  let found = false;
  /** 走到第幾步，0～3 */
  let at = 0;
  let ring = 0;
  let time = 0;
  let fade = 0;
  const seen = unseen();

  const paper = createPaper(stage, {
    grid: 'square',
    // 橫拿的手機很矮，上下留到剛好就好
    view: ({ h }) => ({ x: [-2.45, 2.45], y: h < 440 ? [-1.5, 1.75] : [-1.95, 2.05] }),
    pad: pads(),
    label: '方鐘上兩根互相垂直的藍針，和兩根由矩陣決定的紅針。轉到某個角度，兩根紅針也會互相垂直',
    draw,
  });
  function pads() {
    const tight = compact(stage.clientWidth, stage.clientHeight);
    return { top: tight ? 28 : 16, right: 10, left: 10, bottom: tight ? 90 : 112 };
  }

  /* ---------------------------------------------- 畫 */

  const small = () => compact(paper.w, paper.h);
  /** 紙邊以外那塊的左右界線 */
  function room(): [number, number] {
    const margin = stage.closest('[data-sheet]')?.querySelector('[data-margin]')?.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    return [margin && margin.width < box.width * 0.6 ? margin.right - box.left : 0, box.width];
  }
  function track(): { x0: number; x1: number; y: number } {
    const [a, b] = room();
    const w = Math.min(b - a - (small() ? 70 : 150), 560);
    return { x0: (a + b - w) / 2, x1: (a + b + w) / 2, y: paper.h - (small() ? 34 : 46) };
  }

  function draw(p: Paper): void {
    const { g } = p;
    const o = p.px([0, 0]);
    const w = small() ? 4.4 : 6.2;
    const M = walk(S, at);
    const cross = [unit(t), unit(t + HALF)];
    const to = (q: Pt) => p.px(q);
    const [left] = room();

    if (at < 0.34) {
      g.save();
      g.globalAlpha = 1 - at * 3;
      drawCase(g, { x: o[0], y: o[1], r: p.ux, kind: 'square', ring, time });
      g.restore();
    }
    if (at > 0) {
      // 鐘殼拿掉，剩下一張軟軟的錶面
      g.save();
      g.globalAlpha = Math.min(at * 4, 1);
      g.translate(...o);
      g.transform(M[0], -M[2], -M[1], M[3], 0, 0);
      drawDial(g, 0, 0, p.ux);
      g.restore();
    }
    if (at < 0.5) {
      g.save();
      g.globalAlpha = 1 - at * 2;
      strings(p, m, seen, to);
      g.restore();
    }

    const reds = cross.map((v) => apply(m, v));
    g.save();
    if (at > 0) g.globalAlpha = 0.3;
    reds.forEach((q, n) => {
      p.hits.push({ part: 'S', points: [o, to(q)], area: false });
      drawSpring(g, o, to(q), { unit: p.ux, width: small() ? 2.3 : 3.2, lit: !at && (p.lit === 'S' || p.lit === 'A') });
    });
    g.restore();

    if (!at && !found) for (const g2 of hands) blob(g, to(g2.at), g2.held);
    if (!at && found) blob(g, to(hands[0].at), hands[0].held), blob(g, to(hands[1].at), hands[1].held);
    cross.forEach((v) => drawHand(g, o, to(apply(M, v)), { width: w }));
    drawHub(g, o, small() ? 5.5 : 8);

    // 兩根紅針夾幾度
    const wide = (crossed(m, t) * 180) / Math.PI;
    const size = small() ? 20 : 30;
    if (!at) {
      const text = on ? '紅針也垂直了' : `兩根紅針夾 ${Math.round(wide)} 度`;
      write(g, text, left + (small() ? 14 : 30), small() ? 26 : 44, { size, pen: 'red' });
      if (on) corner(p, reds, small() ? 13 : 20);
    }
    // 拉的時候倍數寫在藍針旁邊，跟著長。寫在轉走的那一側，才不會壓到底下的紅針
    if (at > 1) cross.map((v) => apply(M, v)).forEach((q) => {
      const long = Math.hypot(...q);
      const size = small() ? 19 : 27;
      const [dx, dy] = [(q[1] / long) * AHEAD, (q[0] / long) * AHEAD];
      const off = 8 + Math.abs(dx) * size + Math.abs(dy) * size * 0.5;
      const [x, y] = to([q[0] * 0.42, q[1] * 0.42]);
      write(g, `×${long.toFixed(1)}`, x + dx * off, y + dy * off, { pen: 'red', size, align: 'center' });
    });
    if (found && on && !at) reds.forEach((q) => {
      const tip = to(q);
      const k = Math.hypot(...q);
      const size = small() ? 19 : 27;
      const half = size * 1.15;
      let x = tip[0] + (q[0] / k) * size * 1.2;
      let y = tip[1] - (q[1] / k) * size * 1.2;
      // 讓開鐘頂上的提把
      const wide = p.ux * 0.56 + half;
      if (Math.abs(y - (o[1] - p.ux * 1.45)) < p.ux * 0.32 && Math.abs(x - o[0]) < wide) x = o[0] + (x < o[0] ? -wide : wide);
      // 尖端就在紙的邊邊、寫不下，改寫在尖端上面
      const inside = clamp(x, left + half + 4, p.w - half - 4);
      if (inside !== x) [x, y] = [inside, tip[1] - size * 1.25];
      write(g, `×${num(k)}`, x, y, { pen: 'red', size, align: 'center' });
    });
    if (found) rail(p);
  }

  function blob(g: CanvasRenderingContext2D, [x, y]: Pt, held: boolean): void {
    g.fillStyle = YELLOW;
    g.beginPath();
    g.arc(x, y, (small() ? 13 : 16) * (held ? 1.4 : paper.touched ? 1 : 1.12 + 0.24 * Math.sin(performance.now() / 290)), 0, 7);
    g.fill();
  }

  /** 直角記號 */
  function corner(p: Paper, [a, b]: Pt[], r: number): void {
    const o = p.px([0, 0]);
    const dir = (q: Pt): Pt => [(q[0] / Math.hypot(...q)) * r, (-q[1] / Math.hypot(...q)) * r];
    const [u, v] = [dir(a), dir(b)];
    brush(p.g, [[o[0] + u[0], o[1] + u[1]], [o[0] + u[0] + v[0], o[1] + u[1] + v[1]], [o[0] + v[0], o[1] + v[1]]], 'red', { width: 2.6, seed: 9 });
  }

  /** 最下面那條軌道：三段，走到哪亮到哪 */
  function rail(p: Paper): void {
    const { g } = p;
    const { x0, x1, y } = track();
    const { ball, held, size, lift } = railSize(small());
    g.save();
    g.globalAlpha = fade;
    brush(g, [[x0, y], [x1, y]], 'ink', { width: 2.4, seed: 21 });
    for (let n = 0; n <= 3; n++) {
      const x = x0 + ((x1 - x0) * n) / 3;
      brush(g, [[x, y - 7], [x, y + 7]], 'ink', { width: 2.4, seed: 22 + n });
      if (n === 3) break;
      const here = at > n && at <= n + 1;
      const part = 'VSU'[n];
      const mid = x + (x1 - x0) / 6;
      if (p.lit === part) {
        g.fillStyle = YELLOW;
        g.fillRect(mid - size * 1.2, y - lift - size * 0.6, size * 2.4, size * 1.2);
      }
      write(g, NAMES[n], mid, y - lift, { size, align: 'center', color: here || p.lit === part ? PENS.ink.color : '#5c6270', halo: p.lit === part ? false : undefined });
      p.hits.push({ part, points: [[x + 14, y - lift], [x + (x1 - x0) / 3 - 14, y - lift]], area: false });
    }
    const x = p.px(slide.at)[0];
    g.fillStyle = YELLOW;
    g.beginPath();
    g.arc(x, y, slide.held ? held : at ? ball : ball * (1.09 + 0.16 * Math.sin(performance.now() / 290)), 0, 7);
    g.fill();
    g.fillStyle = PENS.ink.color;
    g.beginPath();
    g.arc(x, y, small() ? 6 : 7.5, 0, 7);
    g.fill();
    g.restore();
  }

  /* ---------------------------------------------- 撥十字 */

  const reach = () => (on ? LOOSE : REACH);
  function spin(next: number, near = reach()): void {
    const s = settle(next, HITS, near);
    const from = t;
    t += turn(t, s.t);
    visit(seen, from, t);
    visit(seen, from + HALF, t + HALF);
    const now = s.on >= 0;
    if (now === on) {
      if (paper.touched && !now) cog(1 - Math.min(Math.abs(crossed(m, t) - HALF) / 0.7, 1));
      return;
    }
    on = now;
    landed = false;
    clearTimeout(wait);
    if (!on || !paper.touched) return;
    sfx.snap();
    wait = window.setTimeout(land, STAY);
  }
  let wait = 0;
  let landed = false;
  /** 真的停在直角上了：響、寫筆記、打開下面的軌道 */
  function land(): void {
    clearTimeout(wait);
    if (!on || landed || at) return;
    landed = true;
    chime('pocket');
    if (!reducedMotion()) {
      ring = 1;
      paper.play((dt) => {
        time += dt;
        ring = Math.max(ring - dt * 2.4, 0);
        return ring > 0;
      });
    }
    reveal('cross');
    if (found) return;
    found = true;
    slide.show(true);
    void paper.tween(500, (k) => (fade = k));
  }

  const hands = [0, 1].map((n) => paper.grip({
    at: unit(0.75 + n * HALF),
    label: n ? '十字的第二根藍針' : '十字的第一根藍針',
    sound: false,
    lock: (q: Pt) => unit(settle(angle(q), HITS, reach()).t),
    move: (q) => {
      spin(angle(q) - n * HALF);
      place();
    },
    end: land,
    say: () => `紅針夾 ${Math.round((crossed(m, t) * 180) / Math.PI)} 度`,
  }));
  const place = () => hands.forEach((h, n) => (h.at = unit(t + n * HALF)));
  hands.forEach((h) => h.el.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    paper.touch();
    spin(t + (dir * Math.PI) / 36, REACH);
    place();
    // 按住不放是一路轉過去，一下一下按才是停在這裡
    if (!e.repeat) land();
    paper.redraw();
  }, { capture: true }));

  /* ---------------------------------------------- 轉、拉、再轉 */

  const slide = paper.grip({
    at: [0, 0],
    label: '轉、拉、再轉：往右拉',
    lock: (q) => {
      const { x0, x1, y } = track();
      return paper.inv([clamp(paper.px(q)[0], x0, x1), y]);
    },
    start: () => {
      // 十字要先擺在對的角度，三步才走得到紅針
      if (!at) {
        spin(Math.round((t - S.v) / HALF) * HALF + S.v);
        place();
      }
    },
    move: (q) => {
      const { x0, x1 } = track();
      go(((paper.px(q)[0] - x0) / (x1 - x0)) * 3);
    },
    say: () => (at < 0.02 ? '還沒開始' : `第 ${Math.ceil(at)} 步，${NAMES[Math.min(Math.ceil(at), 3) - 1]}`),
  });
  slide.show(false);
  slide.el.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!at) {
      spin(Math.round((t - S.v) / HALF) * HALF + S.v);
      place();
    }
    go(clamp(at + dir * (e.shiftKey ? 1 : 0.1), 0, 3));
    put();
  }, { capture: true });

  function go(to: number): void {
    const next = clamp(to, 0, 3);
    if (Math.floor(next) !== Math.floor(at)) sfx.snap();
    at = next < 0.02 ? 0 : next > 2.985 ? 3 : next;
    hands.forEach((h) => h.show(at === 0));
    // 走到哪一步，公式的那一項跟著亮
    const part = at ? 'VSU'[Math.min(Math.ceil(at), 3) - 1] : null;
    if (part !== lit) {
      pinPart(null);
      if (part) pinPart(part);
      lit = part;
    }
    if (at === 3) reveal('walk');
  }
  let lit: string | null = null;
  function put(): void {
    const { x0, x1, y } = track();
    slide.put(paper.inv([x0 + ((x1 - x0) * at) / 3, y]));
  }

  new ResizeObserver(() => {
    paper.pad = pads();
    paper.refit();
    put();
  }).observe(stage);

  // 示範只在「還沒垂直」的那一段晃，答案留給人找
  paper.attract((s) => {
    spin(0.75 + 0.42 * Math.sin(s * 0.9));
    place();
  }, 0);

  return { paper, hands, slide, go: (to: number) => { go(to); put(); paper.redraw(); }, get state() { return { t, on, found, at, seenCross: revealed('cross'), angle: (crossed(m, t) * 180) / Math.PI }; } };
}
