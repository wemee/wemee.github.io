/** 第 6 課的圖：圈點心、長問題樹、數「正」字。規則在 entropy.ts，畫法在 entropyArt.ts */
import { clamp, createRng, damp, debug, ease, onDrag, reducedMotion, sound } from '@/lib/kit';
import { PAPER, PENS, YELLOW, createPaper, num, quiz, reveal, sfx, type Pt } from '@/lib/math/paper';
import {
  DAYS, DURIAN, FIRST, KINDS, ask, at, belief, circled, cleverest, depths, divergence, entropy, erase, floorOf, inside, isAsked, isDone, root, total, unfinished, visits, walk, waste,
  type Node, type Path,
} from './entropy';
import { classmate, slip, snack, tallyStroke } from './entropyArt';

const PHONE = 600;
/** 每一層最多這麼多層：五種點心，最多問四題 */
const LEVELS = 4;

interface Day {
  kind: number;
  at: Pt;
  size: number;
  tilt: number;
  /** 正在往下掉：走到第幾段；-1 是乖乖待在葉子上，-2 是還沒出發 */
  leg: number;
  k: number;
}
/** 樹上的一個位置：一張紙條（問過了），或一堆點心 */
interface Spot {
  path: Path;
  node: Node;
  x: number;
  /** 紙條的中心，或點心堆的頂端 */
  y: number;
  w: number;
  h: number;
  left: number;
  right: number;
  /** 每種點心一小塊 */
  blocks: { kind: number; x: number; y: number; w: number; h: number; size: number; slots: Pt[] }[];
}

export function mountEntropy(): void {
  const rng = createRng();
  const test = quiz();
  const $ = <T extends HTMLElement>(id: string) => document.querySelector<T>(id)!;
  const [againBtn, swapBtn] = ['#again', '#swap'].map((id) => $<HTMLButtonElement>(id));
  const zone = $('#zone');
  const live = $('#live');

  let tree: Node = root();
  let days = [...FIRST];
  let who = 0;
  let other = [1, 1, 2, 4, 8, 0];
  let spots: Spot[] = [];
  let strokes = 0;
  /** 0～1，跑完之後紅字慢慢出來 */
  let marked = 0;
  let running = false;
  let finished = false;
  let queue: Day[] = [];
  let clock = 0;
  let chew = 0;
  let endless = 0;
  let remark = '';
  let loop: Pt[] = [];
  /** 圈好的那一圈淡掉多少 */
  let fade = 0;
  let demo = false;
  let hand: { from: number; days: Day[]; at: Pt; over: number } | null = null;
  let picked = new Set<number>();

  const pile: Day[] = FIRST.flatMap((n, kind) => Array.from({ length: n }, () => ({ kind, at: [0, 0] as Pt, size: 40, tilt: (rng.next() - 0.5) * 0.24, leg: -1, k: 0 })));

  const paper = createPaper('#stage', {
    grid: 'dots',
    view: { x: [0, 10], y: [0, 8] },
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    label: '十六天份的點心。圈起幾種就是問一題，點心分成兩堆，一層一層往下長成一棵問題樹',
    draw,
  });

  /* -------------------------------------------- 版面 */

  const phone = () => paper.w < PHONE;
  /** 筆電開著瀏覽器只剩六百多高、小手機更矮：紙條縮一號，線才有地方彎 */
  const short = () => paper.h < (phone() ? 480 : 690);
  const icon = () => (phone() ? (short() ? 21 : 23) : short() ? 30 : 36);
  let W = 0;
  let strip = 0;
  let y0 = 0;
  let dy = 0;
  let bottom = 0;
  let size = '';

  function layout(jump = false): void {
    const now = [paper.w, paper.h, paper.covered].join();
    if (now !== size) jump = true;
    size = now;
    if (jump) label();
    const small = phone();
    W = paper.w - paper.covered;
    const low = short();
    strip = small ? (low ? 96 : 104) : low ? 118 : 142;
    bottom = paper.h - strip;
    y0 = small ? (low ? 86 : 96) : low ? 94 : 104;
    dy = (bottom - y0 - (small ? 62 : 96)) / LEVELS;

    const ends = walk(tree).filter(({ node }) => !isAsked(node));
    const share = (W - 16) / 5;
    const range = new Map<Path, [number, number]>();
    let x = 8;
    for (const { node, path } of ends) {
      range.set(path, [x, x + node.kinds.length * share]);
      x += node.kinds.length * share;
    }
    spots = [];
    const place = (node: Node, path: Path): Spot => {
      const y = y0 + path.length * dy;
      if (isAsked(node)) {
        const [a, b] = [place(node.yes, `${path}y`), place(node.no, `${path}n`)];
        const w = node.yes.kinds.length * icon() + (small ? 46 : 74);
        const spot: Spot = { path, node, x: clamp((a.x + b.x) / 2, w / 2 + 6, W - w / 2 - 6), y, w, h: small ? (low ? 28 : 32) : low ? 38 : 46, left: a.left, right: b.right, blocks: [] };
        spots.push(spot);
        return spot;
      }
      const [left, right] = range.get(path)!;
      const spot = { path, node, x: (left + right) / 2, y, w: right - left, h: 0, left, right, blocks: pack(node, path, left, right, y) };
      spots.push(spot);
      return spot;
    };
    place(tree, '');
    spots.sort((a, b) => a.path.length - b.path.length);
    seat(jump);
    buttons();
  }

  /** 把一堆點心一種一塊排好：試每一種排數，挑點心最大的那種 */
  function pack(node: Node, path: Path, left: number, right: number, start: number): Spot['blocks'] {
    const small = phone();
    const one = node.kinds.length === 1;
    const top = path ? start + (small ? 2 : 6) : start - (small ? 24 : 20);
    const label = small ? (one ? 22 : 40) : one ? 30 : 54;
    const room = [right - left - (small ? 6 : 26), bottom - top - label - (small ? 4 : 10)];
    const limit = path ? (small ? 38 : 62) : small ? 58 : 100;
    const gap = 0.42;
    let best = { size: 0, rows: 1 };
    for (let rows = 1; rows <= 8; rows++) {
      const cols = node.kinds.reduce((n, k) => n + Math.max(Math.ceil(days[k] / rows), 1), 0);
      const s = Math.min(room[0] / (cols + gap * (node.kinds.length - 1)), room[1] / Math.min(rows, Math.max(...node.kinds.map((k) => days[k]), 1)), limit);
      if (s > best.size + 0.01) best = { size: s, rows };
    }
    const s = best.size;
    const cols = node.kinds.map((k) => Math.max(Math.ceil(days[k] / best.rows), 1));
    const wide = (cols.reduce((a, b) => a + b, 0) + gap * (cols.length - 1)) * s;
    const tall = Math.min(best.rows, Math.max(...node.kinds.map((k) => days[k]), 1)) * s;
    // 還沒動過的那一大堆放在正中間，其他的從線的末端往下掛
    const from = path ? top + s * 0.1 : top + Math.max((room[1] - tall) / 2 - 10, 0);
    let x = (left + right) / 2 - wide / 2;
    return node.kinds.map((kind, i) => {
      const n = days[kind];
      const w = cols[i] * s;
      const rows = Math.min(best.rows, Math.max(n, 1));
      // 還沒問的時候大家站在同一條線上，哪一種多一眼就看得出來
      const y = path ? from : from + tall - rows * s;
      const slots = Array.from({ length: n }, (_, j): Pt => [x + (Math.floor(j / best.rows) + 0.5) * s, y + ((j % best.rows) + 0.5) * s]);
      const block = { kind, x, y, w, h: rows * s, size: s, slots };
      x += w + gap * s;
      return block;
    });
  }

  const blockOf = (kind: number) => spots.flatMap((s) => s.blocks).find((b) => b.kind === kind);

  let homes = new Map<Day, { at: Pt; size: number }>();
  function seat(jump: boolean): void {
    homes = new Map();
    const next = KINDS.map(() => 0);
    for (const d of pile) {
      if (hand?.days.includes(d)) continue;
      const i = next[d.kind]++;
      if (d.kind === DURIAN) {
        const b = crate();
        homes.set(d, { at: [b.x + b.w / 2 + ((i % 3) - 1) * b.w * 0.2, b.y + b.h * 0.42 + Math.floor(i / 3) * 9], size: b.h * 0.6 });
        continue;
      }
      const b = blockOf(d.kind);
      if (b) homes.set(d, { at: b.slots[i] ?? [b.x + b.w / 2, b.y + b.h / 2], size: b.size * 0.94 });
    }
    if (jump) for (const [d, h] of homes) if (d.leg === -1) [d.at, d.size] = [h.at, h.size];
  }

  /** 右上角那個虛線框：你認定他絕不會吃的 */
  const crate = () => (phone() ? { x: W - 82, y: 62, w: 76, h: 72 } : { x: W - 172, y: 74, w: 154, h: 108 });

  /* -------------------------------------------- 問 */

  function put(next: Node): void {
    tree = next;
    picked = new Set();
    stop();
    layout();
    label();
    soon(demo ? 350 : 650);
    paper.redraw();
  }

  /** 停一下再跑十六天。停的時候又被擦掉、或已經在跑，就不跑了 */
  function soon(ms: number): void {
    setTimeout(() => isDone(tree) && !finished && !running && start(), ms);
  }

  function question(path: Path, kinds: readonly number[]): void {
    const next = ask(tree, path, kinds);
    if (!next) {
      say(kinds.length ? '全部都圈，他只會答「是」，問了等於沒問' : '這一圈裡面沒有東西');
      return;
    }
    say('');
    sfx.flip();
    put(next);
    if (!demo) {
      reveal('first');
      live.textContent = `問了：是${kinds.map((k) => KINDS[k]).join('、')}嗎？還有 ${unfinished(tree).length} 堆沒分完`;
    }
  }

  function rub(path: Path): void {
    if (who) return say('同學換了，問法先不准改');
    say('');
    sfx.scratch(1);
    put(erase(tree, path));
  }

  function say(text: string): void {
    remark = text;
    if (text) live.textContent = text;
    paper.redraw();
  }

  /* -------------------------------------------- 十六天都問一遍 */

  function stop(): void {
    running = finished = false;
    strokes = marked = 0;
    for (const d of pile) d.leg = -1;
    queue = [];
  }

  function start(): void {
    if (reducedMotion()) return done();
    stop();
    running = true;
    clock = 0;
    queue = rng.shuffle(pile);
    for (const d of pile) d.leg = -2;
  }

  /** 從同學嘴邊出發，一題一題往下，最後掉進自己那一堆 */
  function route(d: Day): Pt[] {
    const stops: Pt[] = [face()];
    let path = '';
    let node = tree;
    while (isAsked(node)) {
      const s = spots.find((q) => q.path === path)!;
      stops.push([s.x, s.y]);
      const yes: boolean = node.yes.kinds.includes(d.kind);
      path += yes ? 'y' : 'n';
      node = yes ? node.yes : node.no;
    }
    const home = homes.get(d);
    return [...stops, home ? home.at : [W / 2, bottom]];
  }

  function fall(dt: number): void {
    clock += dt;
    // 越問越快
    const out = Math.floor(clock < 1 ? clock * 3.2 : 3.2 + (clock - 1) * 8);
    queue.forEach((d, i) => {
      if (d.leg !== -2 || i >= out) return;
      [d.leg, d.k, d.at] = [0, 0, face()];
      chew = 1;
    });
    for (const d of pile) {
      if (d.leg < 0) continue;
      const stops = route(d);
      d.k += dt / (d.leg === stops.length - 2 ? 0.3 : 0.2);
      while (d.k >= 1 && d.leg >= 0) {
        d.k -= 1;
        d.leg++;
        if (d.leg < stops.length - 1) {
          strokes++;
          const [here, next] = [stops[d.leg], stops[d.leg + 1]];
          sound.tone({ freq: next[0] < here[0] ? 520 : 390, type: 'triangle', attack: 0.001, release: 0.07, gain: 0.1, id: 'q', gap: 40, pan: clamp((here[0] / W) * 2 - 1, -0.8, 0.8) });
          sfx.scratch(0.5);
        } else {
          d.leg = -1;
          sfx.snap();
        }
      }
      if (d.leg < 0) continue;
      const [a, b] = [stops[d.leg], stops[d.leg + 1]];
      const k = ease.inOutCubic(clamp(d.k, 0, 1));
      d.at = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      const home = homes.get(d)?.size ?? 40;
      d.size = d.leg === stops.length - 2 ? 30 + (home - 30) * k : phone() ? 24 : 34;
    }
    if (pile.every((d) => d.leg === -1)) done();
  }

  function done(): void {
    running = false;
    finished = true;
    strokes = total(tree, days);
    for (const d of pile) d.leg = -1;
    marked = 0;
    paper.tween(500, (k) => (marked = k));
    grade();
    label();
  }

  /** 哪一題白問最多 */
  const worst = () => spots.filter((s) => isAsked(s.node)).sort((a, b) => waste(b.node, days) - waste(a.node, days))[0];

  function grade(): void {
    const sum = total(tree, days);
    const least = total(cleverest(days), days);
    if (demo) return say(sum === least ? '' : '還可以更少');
    if (!who) {
      reveal('best');
      if (sum === least) test.check(0);
      say(sum === least ? '怎麼問都不會更少了' : '還可以更少。點紅的那張紙條，擦掉重問');
      return;
    }
    say(count());
    reveal(days[DURIAN] ? 'never' : 'kl');
    if (sum - floorOf(days) > 1e-9) return;
    reveal('match');
    test.check(1);
  }

  /* -------------------------------------------- 換同學、搬點心 */

  function deal(next: readonly number[]): void {
    days = [...next];
    const kinds = next.flatMap((n, k) => Array.from({ length: n }, () => k));
    pile.forEach((d, i) => (d.kind = kinds[i]));
    layout();
  }

  /** 拿著的點心停在 kind 那一堆上面：題數馬上跟著變 */
  function hover(kind: number): void {
    if (!hand || hand.over === kind) return;
    hand.over = kind;
    for (const d of hand.days) d.kind = kind;
    days = KINDS.map((_, k) => pile.filter((d) => d.kind === k).length);
    layout();
    strokes = total(tree, days);
    remark = count();
    sfx.tap();
  }

  /** 換了同學以後，紅筆寫的那一句 */
  function count(): string {
    if (days[DURIAN]) return '題目裡根本沒有榴槤，問到天黑也問不出來';
    const extra = strokes - floorOf(days);
    return extra < 1e-9 ? '一題都沒白問。這就是你的問法心裡想的那個人' : `${num(extra, 1)} 題是白問的。點心可以抓起來搬`;
  }

  function nearest([x, y]: Pt): number {
    const c = crate();
    if (x > c.x - 10 && x < c.x + c.w + 10 && y > c.y - 10 && y < c.y + c.h + 14) return DURIAN;
    const leaves = spots.filter((s) => s.blocks.length);
    return leaves.reduce((best, s) => (Math.abs(s.x - x) + Math.max(s.y - y, 0) * 0.6 < Math.abs(best.x - x) + Math.max(best.y - y, 0) * 0.6 ? s : best)).blocks[0].kind;
  }

  function label(): void {
    swapBtn.hidden = !finished && !who;
    const small = phone();
    swapBtn.textContent = who ? '換回來' : small ? '換同學' : '換一個同學';
    againBtn.textContent = small ? '重問' : '擦掉重問';
    // 示範的時候不亮：第一件想請人做的事是圈點心
    swapBtn.toggleAttribute('data-ready', !who && finished && !demo);
    againBtn.hidden = !!who;
  }

  swapBtn.onclick = () => {
    // 示範到一半就按：示範停下來，問完的樹留著，換的只有人
    demo = false;
    paper.touch();
    who = who ? 0 : 1;
    sfx.flip();
    stop();
    say('');
    deal(who ? other : FIRST);
    label();
    if (who) reveal('swap');
    soon(500);
  };
  againBtn.onclick = () => {
    wake();
    say('');
    put(root());
  };

  /* -------------------------------------------- 手 */

  /** 有人碰了：示範收掉，回到還沒問的樣子 */
  function wake(): void {
    const was = demo;
    demo = false;
    paper.touch();
    if (!was) return;
    stop();
    say('');
    tree = root();
    loop = [];
    layout(true);
    label();
  }

  const near = (s: Spot, [x, y]: Pt, pad: number) =>
    isAsked(s.node)
      ? Math.abs(x - s.x) < s.w / 2 + pad * 0.4 && Math.abs(y - s.y) < s.h / 2 + pad * 0.4
      : s.blocks.some((b) => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad);

  const dayAt = ([x, y]: Pt) => pile.filter((d) => d.leg === -1 && Math.hypot(d.at[0] - x, d.at[1] - y) < Math.max(d.size * 0.6, 22)).sort((a, b) => Math.hypot(a.at[0] - x, a.at[1] - y) - Math.hypot(b.at[0] - x, b.at[1] - y))[0];

  onDrag(zone, {
    point: (e) => {
      const r = paper.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    },
    start: (p) => {
      const spot: Pt = [p.x, p.y];
      // 示範已經問到一半：樹會跳回一大堆，圈的不是剛剛看到的東西，這一筆不算
      const jumped = demo && isAsked(tree);
      wake();
      if (jumped) {
        say('示範收起來了，換你圈');
        return false;
      }
      if (running) {
        // 不想等：直接跳到算完
        done();
        return false;
      }
      if (who) {
        const d = dayAt(spot);
        if (!d || !finished) return false;
        // 像撲克牌接龍：拿這一個，連同排在它後面的一起
        const same = pile.filter((q) => q.kind === d.kind);
        hand = { from: d.kind, days: same.slice(same.indexOf(d)), at: spot, over: d.kind };
        sfx.tap();
        return true;
      }
      if (!spots.some((s) => near(s, spot, 34))) return false;
      loop = [spot];
      fade = 0;
      say('');
      return true;
    },
    move: (p) => {
      if (hand) {
        hand.at = [p.x, p.y];
        hover(nearest(hand.at));
        return;
      }
      loop.push([p.x, p.y]);
      sfx.scratch(Math.hypot(p.dx, p.dy) / 14);
      paper.redraw();
    },
    end: (p) => {
      if (hand) {
        const moved = hand.over !== hand.from;
        hand = null;
        layout();
        if (moved) sfx.snap();
        strokes = total(tree, days);
        grade();
        return;
      }
      const drawn = loop;
      loop = [];
      const long = drawn.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - drawn[i - 1][0], q[1] - drawn[i - 1][1]) : 0), 0);
      if (long < 14) return tap([p.x, p.y]);
      circle(drawn);
    },
  });

  function tap(p: Pt): void {
    const s = spots.find((q) => isAsked(q.node) && near(q, p, 26));
    if (s) return rub(s.path);
    const d = dayAt(p);
    const home = d && spots.find((q) => q.blocks.some((b) => b.kind === d.kind));
    if (!d || !home) return;
    if (home.node.kinds.length === 1) return say('這一堆只剩一種，不用再問了');
    lasso(home.path, [d.kind], 260);
  }

  function circle(drawn: Pt[]): void {
    const items = pile.map((d) => ({ kind: d.kind, at: homes.get(d)!.at, path: spots.find((s) => s.blocks.some((b) => b.kind === d.kind))!.path }));
    const open = unfinished(tree).map((path) => ({ path, kinds: circled(drawn, items.filter((i) => i.path === path)) }));
    const hit = open.sort((a, b) => b.kinds.length - a.kinds.length)[0];
    if (!hit) return say('都分完了');
    if (!hit.kinds.length) {
      const touched = pile.some((d) => inside(homes.get(d)!.at, drawn));
      return say(touched ? '同一種點心要一起圈，圈一半不算' : '這一圈裡面沒有東西');
    }
    loop = drawn;
    paper.tween(260, (k) => (fade = k * 0.8)).then(() => {
      loop = [];
      question(hit.path, hit.kinds);
    });
  }

  /** 鉛筆自己圈：示範、點一下、鍵盤都用它 */
  async function lasso(path: Path, kinds: readonly number[], ms: number): Promise<void> {
    const blocks = spots.find((s) => s.path === path)?.blocks.filter((b) => kinds.includes(b.kind)) ?? [];
    if (!blocks.length) return;
    const pad = blocks[0].size * 0.16 + 5;
    const [l, r] = [Math.min(...blocks.map((b) => b.x)) - pad, Math.max(...blocks.map((b) => b.x + b.w)) + pad];
    const [t, b] = [Math.min(...blocks.map((q) => q.y)) - pad, Math.max(...blocks.map((q) => q.y + q.h)) + pad];
    // 方一點的橢圓，頭尾交叉一點，像隨手圈的
    const all = Array.from({ length: 56 }, (_, i): Pt => {
      const a = -2 + (i / 55) * 6.7;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const f = 1 / (Math.abs(c) ** 3.4 + Math.abs(s) ** 3.4) ** (1 / 3.4);
      return [(l + r) / 2 + (c * f * (r - l)) / 2 + i * 0.09, (t + b) / 2 + (s * f * (b - t)) / 2 - i * 0.06];
    });
    const mine = demo;
    fade = 0;
    await paper.tween(ms, (k) => {
      if (demo !== mine) return;
      loop = all.slice(0, Math.max(Math.ceil(k * all.length), 2));
      sfx.scratch(0.6);
    });
    if (demo !== mine) return;
    await paper.tween(160, () => {});
    if (demo !== mine) return;
    loop = [];
    question(path, kinds);
  }

  /* -------------------------------------------- 鍵盤：看不見的按鈕，焦點到了才看得到框 */

  const keys = document.createElement('div');
  keys.className = 'keys';
  zone.after(keys);
  let keyed = '';
  function buttons(): void {
    const sig = `${who}|${JSON.stringify(tree)}|${size}|${days}`;
    if (sig === keyed) return;
    keyed = sig;
    const focus = (document.activeElement as HTMLElement | null)?.closest('.keys') ? (document.activeElement as HTMLElement).dataset.id : null;
    keys.replaceChildren();
    const make = (id: string, text: string, x: number, y: number, w: number, h: number, act: (e: KeyboardEvent) => void) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.dataset.id = id;
      el.setAttribute('aria-label', text);
      Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      el.addEventListener('focus', wake);
      el.addEventListener('keydown', act);
      keys.append(el);
      return el;
    };
    for (const s of spots) {
      if (isAsked(s.node)) {
        if (!who) make(`q${s.path}`, `擦掉這一題：是${s.node.yes.kinds.map((k) => KINDS[k]).join('、')}嗎`, s.x - s.w / 2, s.y - s.h / 2, s.w, s.h, (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          rub(s.path);
        });
        continue;
      }
      if (s.blocks.length === 1 && !who) continue;
      for (const b of s.blocks) {
        const name = KINDS[b.kind];
        if (who) {
          make(`k${b.kind}`, `${name}，${days[b.kind]} 天。左右鍵搬一天到隔壁`, b.x, b.y, b.w, b.h, (e) => shift(e, b.kind));
          continue;
        }
        const el = make(`k${b.kind}`, `${name}，${days[b.kind]} 天。空白鍵選起來，Enter 問「是這些嗎」`, b.x, b.y, b.w, b.h, (e) => {
          if (e.key === ' ') {
            e.preventDefault();
            if (!picked.delete(b.kind)) picked.add(b.kind);
            el.setAttribute('aria-pressed', String(picked.has(b.kind)));
            paper.redraw();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            lasso(s.path, picked.size ? s.node.kinds.filter((k) => picked.has(k)) : [b.kind], 260);
          }
        });
        el.setAttribute('aria-pressed', String(picked.has(b.kind)));
      }
    }
    if (who) {
      const c = crate();
      make(`k${DURIAN}`, `榴槤，${days[DURIAN]} 天。題目裡沒有它。左右鍵搬一天到隔壁`, c.x, c.y, c.w, c.h, (e) => shift(e, DURIAN));
    }
    if (focus) (keys.querySelector<HTMLElement>(`[data-id="${focus}"]`) ?? keys.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }

  function shift(e: KeyboardEvent, kind: number): void {
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const order = [...spots.filter((s) => s.blocks.length).sort((a, b) => a.x - b.x).map((s) => s.blocks[0].kind), DURIAN];
    const to = order[order.indexOf(kind) + dir];
    const d = pile.findLast((q) => q.kind === kind);
    if (to === undefined || !d || running) return;
    d.kind = to;
    days = KINDS.map((_, k) => pile.filter((q) => q.kind === k).length);
    layout();
    sfx.snap();
    strokes = total(tree, days);
    grade();
  }

  /* -------------------------------------------- 每一幀 */

  paper.play((dt) => {
    clockwork += dt;
    chew = Math.max(chew - dt * 5, 0);
    if (running) fall(dt);
    for (const d of pile) {
      if (d.leg !== -1) continue;
      const i = hand?.days.indexOf(d) ?? -1;
      const to = i >= 0 && hand ? { at: [hand.at[0] + i * 7, hand.at[1] + i * 9 - 8] as Pt, size: (phone() ? 40 : 58) } : homes.get(d);
      if (!to) continue;
      const rate = i >= 0 ? 26 : 11;
      d.at = [damp(d.at[0], to.at[0], rate, dt), damp(d.at[1], to.at[1], rate, dt)];
      d.size = damp(d.size, to.size, rate, dt);
    }
    if (finished && days[DURIAN]) endless += dt * 26;
    else endless = 0;
  });
  let clockwork = 0;

  /* -------------------------------------------- 畫 */

  const face = (): Pt => (phone() ? [80, 34] : [92, 44]);

  function text(p: typeof paper, str: string, x: number, y: number, o: Parameters<typeof paper.text>[2] = {}): void {
    p.text(str, p.inv([x, y]), o);
  }

  function draw(p: typeof paper): void {
    if (size !== [p.w, p.h, p.covered].join()) layout(true);
    const { g } = p;
    const small = phone();

    edges(p);
    for (const s of spots) if (isAsked(s.node)) note(p, s);
    for (const s of spots) if (s.blocks.length) piles(p, s);
    if (who) box(p);

    header(p);
    for (const d of pile) if (d.leg !== -2 && !hand?.days.includes(d)) snack(g, d.kind, d.at, d.size, { tilt: d.tilt });
    if (hand) for (const d of [...hand.days].reverse()) snack(g, d.kind, d.at, d.size, { tilt: d.tilt });

    for (const k of picked) {
      const b = blockOf(k);
      if (b) p.ink([[b.x, b.y - 6], [b.x + b.w, b.y - 6], [b.x + b.w, b.y + b.h + 4], [b.x, b.y + b.h + 4], [b.x, b.y - 6]], { pen: 'pencil', width: 3, seed: 7 });
    }
    if (loop.length > 1) p.ink(loop, { pen: 'pencil', width: small ? 3.4 : 4.4, color: '#3c4252', seed: 21, alpha: 1 - fade });
    tally(p);
    if (remark) text(p, remark, small ? 12 : 28, paper.h - (small ? 17 : short() ? 20 : 24), { pen: 'red', size: small ? 17 : 22 });
  }

  /** 線有多粗，就是有幾天走這邊 */
  function edges(p: typeof paper): void {
    const { g } = p;
    const small = phone();
    const thick = (n: number) => (n ? 2 + n * (small ? 1.25 : 2.3) : 1.5);
    for (const s of spots) {
      if (!isAsked(s.node)) continue;
      const { yes, no } = s.node;
      const w = [thick(visits(yes, days)), thick(visits(no, days))];
      for (const [i, c] of [`${s.path}y`, `${s.path}n`].entries()) {
        const to = spots.find((q) => q.path === c)!;
        const x = s.x + (i ? 1 : -1) * Math.min(w[i] / 2 + 1, s.w / 2 - 6);
        const y = s.y + s.h / 2 - 2;
        const end = isAsked(to.node) ? to.y - to.h / 2 + 2 : to.y;
        g.strokeStyle = '#c3d0e6';
        g.lineWidth = w[i];
        g.lineCap = 'butt';
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x, y + (end - y) * 0.62, to.x, y + (end - y) * 0.38, to.x, end);
        g.stroke();
        const n = visits(i ? no : yes, days);
        const sz = small ? 15 : 19;
        // 字寫在線的外側，太擠的時候只寫是或不是
        const mx = x + (to.x - x) * 0.5 + (i ? 1 : -1) * (w[i] / 2 + (small ? 7 : 12));
        const my = y + (end - y) * (small ? 0.42 : 0.46);
        const align = i ? 'left' : 'right';
        const word = i ? '不是' : '是';
        if (!small && short()) {
          // 兩行會被下一張紙條蓋掉，併成一行
          text(p, `${word} ${n} 天`, mx, my - 2, { size: 18, align });
          continue;
        }
        text(p, word, mx, my - (small ? 0 : 11), { size: small ? sz : 21, align });
        if (!small) text(p, `${n} 天`, mx, my + 11, { pen: 'pencil', size: 17, align });
      }
    }
  }

  function note(p: typeof paper, s: Spot): void {
    const { g } = p;
    const small = phone();
    const yes = (s.node as Node & { yes: Node }).yes.kinds;
    const lost = finished && !demo ? waste(s.node, days) : 0;
    const bad = lost > 0.05 && marked > 0.5;
    const tilt = ((s.path.length * 7 + s.path.split('y').length * 5) % 5) * 0.012 - 0.024;
    slip(g, [s.x, s.y], s.w, s.h, 100 + s.path.length * 17 + s.x, { tilt, line: bad ? PENS.red.color : PENS.ink.color, fill: bad && worst() === s && !who ? '#fdeceb' : PAPER });
    const f = small ? 15 : 21;
    const x = s.x - s.w / 2 + (small ? 6 : 12);
    text(p, '是', x, s.y + 1, { size: f, halo: false });
    yes.forEach((k, i) => snack(g, k, [x + f + (i + 0.5) * icon() + 1, s.y], icon() * 0.92));
    text(p, '嗎', x + f + yes.length * icon() + 4, s.y + 1, { size: f, halo: false });
    if (!bad) return;
    // 右邊寫不下就寫到紙條上面
    const tight = s.x + s.w / 2 + (small ? 72 : 104) > W;
    const o = { pen: 'red', size: small ? 15 : 19, part: 'kl', alpha: marked } as const;
    if (tight) text(p, `白問 ${num(lost, 1)}`, W - 6, s.y - s.h / 2 - 9, { ...o, align: 'right' });
    else text(p, small ? `白問 ${num(lost, 1)}` : `白問 ${num(lost, 1)} 題`, s.x + s.w / 2 + 7, s.y - (small ? 7 : 10), o);
  }

  function piles(p: typeof paper, s: Spot): void {
    const small = phone();
    const one = s.node.kinds.length === 1;
    const depth = s.path.length;
    for (const b of s.blocks) {
      const x = b.x + b.w / 2;
      const y = b.y + b.h + (small ? 11 : 16);
      const n = days[b.kind];
      if (!n) p.ink([[b.x + b.w * 0.2, b.y + b.h * 0.5], [b.x + b.w * 0.8, b.y + b.h * 0.5]], { pen: 'pencil', width: 1.6, seed: b.kind });
      if (one) {
        // 手機一格太窄，平常只寫幾題；看公式的 p 時才換成幾天
        if (small) text(p, p.lit === 'p' ? `${n} 天` : `×${depth} 題`, x, y, { size: 16, part: p.lit === 'p' ? 'p' : 'len', align: 'center' });
        else {
          text(p, `${n} 天`, x - 3, y, { size: 20, part: 'p', align: 'right' });
          text(p, `×${depth} 題`, x + 1, y, { size: 20, part: 'len', pen: 'pencil' });
        }
      } else {
        const f = small ? 15 : b.size > 70 ? 21 : 18;
        text(p, KINDS[b.kind], x, y, { size: f, align: 'center' });
        text(p, `${n} 天`, x, y + f * 1.2, { size: f, align: 'center', pen: 'pencil', part: 'p' });
      }
    }
    if (one || running) return;
    const [l, r] = [s.blocks[0].x - 10, s.blocks[s.blocks.length - 1].x + s.blocks[s.blocks.length - 1].w + 10];
    const pulse = 0.55 + 0.45 * Math.sin(clockwork * 3.4);
    if (!demo && depth) p.ink([[l, s.y + 1], [r, s.y + 1]], { color: YELLOW, width: 5, seed: 31, alpha: reducedMotion() ? 1 : 0.35 + pulse * 0.65 });
  }

  function box(p: typeof paper): void {
    const c = crate();
    p.ink([[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h], [c.x, c.y]], { pen: 'pencil', dash: [8, 6], seed: 51 });
    const small = phone();
    if (!days[DURIAN]) snack(p.g, DURIAN, [c.x + c.w / 2, c.y + c.h * 0.42], c.h * 0.6, { alpha: 0.25 });
    text(p, small ? '她絕不吃' : '你說她絕不會吃', c.x + c.w / 2, c.y + c.h - (small ? 11 : 15), { pen: 'pencil', size: small ? 15 : 17, align: 'center', halo: false });
  }

  function header(p: typeof paper): void {
    const small = phone();
    const [x, y] = face();
    classmate(p.g, [x, y], small ? 23 : 32, who, chew);
    const f = small ? 16 : 20;
    const lines = who ? ['換她了，', '題目照舊'] : tree.yes ? ['今天', '吃了什麼？'] : ['他這 16 天', '下課吃的'];
    lines.forEach((l, i) => text(p, l, x + (small ? 32 : 46), y - f * 0.62 + i * f * 1.24, { size: f }));
  }

  function tally(p: typeof paper): void {
    const { g } = p;
    const small = phone();
    p.ink([[0, bottom], [W, bottom]], { pen: 'print', width: 2, seed: 9 });
    const never = finished && days[DURIAN] > 0;
    const floor = finished && Number.isFinite(strokes) ? floorOf(days) : Infinity;
    const x = small ? 12 : 28;
    if (!running && !finished) {
      if (!isDone(tree)) text(p, small ? '圈一圈，分到每堆只剩一種' : '圈一圈，問他「是這些嗎？」，分到每一堆只剩一種', x, bottom + (small ? 34 : 50), { pen: 'pencil', size: small ? 18 : 22 });
      return;
    }
    const cell = small ? Math.min((W - 24) / 13, 28) : Math.min((W - 330) / 13, 46);
    const from: Pt = small ? [x, bottom + 46] : [x + 128, bottom + (short() ? 22 : 30)];
    const width = small ? 2.6 : 3.8;
    if (never) {
      // 沒完沒了：正字一直寫，舊的往左邊擠出去
      const n = Math.floor(endless) + 20;
      const row = 13;
      const first = Math.max(Math.floor(n / 5) - row + 1, 0) * 5;
      for (let i = first; i < n; i++) p.ink(tallyStroke(i - first, from, cell), { pen: 'red', width, seed: i, part: 'kl' });
    } else {
      for (let i = 0; i < strokes; i++) {
        const [a, b] = tallyStroke(i, from, cell);
        // 熵不一定是整數題：剛好在交界的那一筆，前半藍、後半紅
        const k = clamp(floor - i, 0, 1);
        const mid: Pt = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
        const red = marked > 0.4 && !demo;
        if (k >= 0.999 || !red) p.ink([a, b], { width, seed: i, part: 'h' });
        else if (k <= 0.001) p.ink([a, b], { pen: 'red', width, seed: i, part: 'kl' });
        else {
          p.ink([a, mid], { width, seed: i, part: 'h', taper: 0 });
          p.ink([mid, b], { pen: 'red', width, seed: i, part: 'kl', taper: 0 });
        }
      }
    }
    const sum = never ? '∞' : String(strokes);
    const avg = never ? '∞' : num(strokes / DAYS, 4);
    if (small) {
      text(p, `16 天問了 ${sum} 題`, x, bottom + 24, { size: 21, pen: never ? 'red' : 'ink' });
      if (finished) text(p, `平均 ${avg}`, W - 12, bottom + 24, { size: 21, align: 'right', part: 'avg', pen: never ? 'red' : 'ink' });
      return;
    }
    const [up, down, big] = short() ? [20, 50, 30] : [28, 62, 34];
    text(p, '16 天問了', x, bottom + up, { pen: 'pencil', size: 18 });
    text(p, `${sum} 題`, x, bottom + down, { size: big, pen: never ? 'red' : 'ink' });
    if (!finished) return;
    text(p, '平均一天', W - 28, bottom + up, { pen: 'pencil', size: 18, align: 'right' });
    text(p, `${avg} 題`, W - 28, bottom + down, { size: big, align: 'right', part: 'avg', pen: never ? 'red' : 'ink' });
  }

  /* -------------------------------------------- 沒人碰的時候：示範一次普通的問法 */

  async function show(): Promise<void> {
    const wait = (ms: number) => paper.tween(ms, () => {});
    demo = true;
    while (demo) {
      await wait(700);
      for (const [path, kinds, ms] of [['', [0, 1], 900], ['y', [0], 420], ['n', [2], 420], ['nn', [3], 420]] as const) {
        if (!demo) return;
        await lasso(path, kinds, ms);
        await wait(520);
      }
      while (demo && !finished) await wait(200);
      await wait(4200);
      if (!demo) return;
      say('');
      put(root());
      await wait(900);
    }
  }

  label();
  if (!reducedMotion()) show();
  debug({
    ask: (path: Path, kinds: number[]) => (wake(), question(path, kinds)),
    finish: () => running && done(),
    deal: (d: number[]) => (deal(d), done()),
    state: () => ({ who, days, done: isDone(tree), running, finished, strokes, remark, floor: floorOf(days), h: entropy(days), kl: isDone(tree) ? divergence(days, belief(tree)) : null, depths: depths(tree), paths: walk(tree).map((n) => n.path), kinds: at(tree, '').kinds }),
    spots: () => spots.map((s) => ({ path: s.path, x: s.x, y: s.y, w: s.w, h: s.h, blocks: s.blocks.map(({ kind, x, y, w, h }) => ({ kind, x, y, w, h })) })),
  });
}
