/** 第 5 課第二張圖：六十個醉漢在房子裡亂走。規則在 rooms.ts */
import { createRng, debug, reducedMotion, sound } from '@/lib/kit';
import { PAPER, PENS, YELLOW, createPaper, num, onLight, reveal, sfx, type Pt } from '@/lib/math/paper';
import { DOORS, OPEN, ROOMS, TALL, TOILET, TRIP, WIDE, crowd, degrees, expected, groups, headcount, move, quartered, redraw, settling, type Walker } from './rooms';

const PEOPLE = 60;
/** 門有多寬 */
const GAP = 0.92;
/** 散開之後再數幾秒，才把門邊的次數寫出來：一開始只有兩三個人走過，差一個就像差很多 */
const TELL = 10;

export function mountRooms(): void {
  const rng = createRng();
  const stage = document.querySelector<HTMLElement>('#rooms')!;
  let open = [...OPEN];
  // 手機是另外一張直的平面圖，不是縮小
  let plan = stage.clientWidth < 600 ? TALL : WIDE;
  let people: Walker[] = crowd(plan, PEOPLE, TOILET, rng.next);
  /** 再幾秒才散開。散開以後才開始算平均、數門邊的次數 */
  let unsettled = settling(open, headcount(people));
  /** 散開以後過了幾秒 */
  let seconds = 0;
  let sums = ROOMS.map(() => 0);
  let flows: [number, number][] = DOORS.map(() => [0, 0]);
  let swing = DOORS.map((_, i) => (open[i] ? 1 : 0));
  let t = 0;
  let quarter = 0;

  const pad = () => (plan === TALL ? { top: 10, right: 10, bottom: 10, left: 10 } : { top: 36, right: 20, bottom: 36, left: 20 });

  const paper = createPaper(stage, {
    grid: 'dots',
    view: () => ({ x: [-0.1, plan.size[0] + 0.1], y: [-0.1, plan.size[1] + 0.1] }),
    pad: pad(),
    label: '一間房子的平面圖，五個房間、七扇門，六十個小人在裡面亂走',
    draw,
  });

  const buttons = DOORS.map(([a, b], i) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'door';
    el.setAttribute('aria-label', `${ROOMS[a]}和${ROOMS[b]}之間的門`);
    el.onclick = () => {
      paper.touch();
      open[i] = !open[i];
      clear();
      sound.tone({ freq: open[i] ? 210 : 140, to: open[i] ? 300 : 90, type: 'triangle', release: 0.09, gain: 0.25, id: 'door' });
      sfx.tap();
      if (!linked()) reveal('cut');
      sync();
    };
    stage.append(el);
    return el;
  });
  const names = ROOMS.map((name, r) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'room';
    el.textContent = name;
    el.setAttribute('aria-label', `把所有人趕回${name}`);
    el.onclick = () => gather(r);
    stage.append(el);
    return el;
  });

  /** 每一間都走得到 */
  const linked = () => new Set(groups(open)).size === 1;

  function sync(): void {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(open[i])));
  }

  function clear(): void {
    // 至少等門關上那一刻還在路上的人走完
    unsettled = Math.max(settling(open, headcount(people)), TRIP);
    seconds = quarter = 0;
    sums = ROOMS.map(() => 0);
    flows = DOORS.map(() => [0, 0]);
    if (reducedMotion()) skip();
  }

  /** 減少動態效果：不演散開的過程，直接算出走久了的樣子 */
  function skip(): void {
    for (let i = 0; i < 60 * 60; i++) tick(1 / 60);
  }

  function gather(r: number): void {
    paper.touch();
    people = crowd(plan, PEOPLE, r, rng.next);
    clear();
    sound.thud({ freq: 90, gain: 0.35 });
    paper.redraw();
  }

  function tick(dt: number): void {
    t += dt;
    unsettled -= dt;
    move(plan, people, open, dt, rng.next, (door, dir) => {
      if (unsettled <= 0) flows[door][dir]++;
      sound.noise({ release: 0.03, gain: 0.03, filter: { type: 'lowpass', freq: 600 + rng.next() * 500 }, id: 'crowd', gap: 90 });
    });
    if (unsettled <= 0) {
      seconds += dt;
      headcount(people).forEach((n, r) => (sums[r] += n * dt));
    }
    swing = swing.map((s, i) => s + ((open[i] ? 1 : 0) - s) * Math.min(dt * 12, 1));
    // 走不通的時候，人數不照門數分
    if (seconds > 4 && linked()) reveal('settle');
    quarter = quartered(open, headcount(people)) ? quarter + dt : 0;
    if (quarter > 5 && seconds > 1) reveal('quarter');
  }

  if (reducedMotion()) {
    skip();
    paper.play((dt) => tick(dt * 0.25));
  } else paper.play((dt) => tick(dt));

  onLight((part) => part === 'flow' && reveal('flow'));

  paper.canvas.addEventListener('click', (e) => {
    const box = paper.canvas.getBoundingClientRect();
    const at: Pt = [e.clientX - box.left, e.clientY - box.top];
    if (paper.hit(at, 20)) return;
    const [x, y] = paper.inv(at);
    const r = plan.rooms.findIndex((m) => x > m.x[0] && x < m.x[1] && y > m.y[0] && y < m.y[1]);
    if (r >= 0) gather(r);
  });

  /* -------------------------------------------- 畫 */

  /** 小人的頭，先畫好一張，六十個都貼它 */
  let sprite: HTMLCanvasElement | null = null;
  function face(size: number): HTMLCanvasElement {
    const px = size * 12;
    if (sprite?.width === px) return sprite;
    sprite = document.createElement('canvas');
    sprite.width = sprite.height = px;
    const g = sprite.getContext('2d')!;
    g.scale(px / 40, px / 40);
    g.translate(20, 20);
    g.lineWidth = 2;
    g.strokeStyle = g.fillStyle = PENS.ink.color;
    g.beginPath();
    g.ellipse(0, 1, 8.4, 9, 0, 0, 7);
    g.fillStyle = PAPER;
    g.fill();
    g.stroke();
    g.fillStyle = PENS.ink.color;
    g.fill(new Path2D('M-8.6 -1C-9 -9 -4 -12 -2 -11L-1.5 -14L1.5 -11.4L4 -13C8 -10 9 -5 8.6 -1C4 -3 -4 -3 -8.6 -1Z'));
    g.fillStyle = YELLOW;
    g.fill(new Path2D('M-8.6 -2.2C-4 -4.4 4 -4.4 8.6 -2.2L8.4 1C4 -1 -4 -1 -8.4 1Z'));
    g.fill(new Path2D('M-8 -2.4L-16 -5L-15 0L-8 0.6Z'));
    g.fillStyle = PENS.red.color;
    g.beginPath();
    g.arc(1.4, 4.6, 2.1, 0, 7);
    g.fill();
    return sprite;
  }

  function draw(p: typeof paper): void {
    const { g } = p;
    const phone = p.w < 600;
    const u = p.ux;
    const deg = degrees(open);
    const now = headcount(people);
    const goal = expected(open, now);

    // 地板：紙色，把點格蓋掉，房子才站得出來
    const [x0, y0] = p.px([0, plan.size[1]]);
    g.fillStyle = PAPER;
    g.fillRect(x0, y0, plan.size[0] * u, plan.size[1] * u);
    plan.rooms.forEach((m, r) => {
      if (p.lit === 'pi' || p.lit === 'all' || p.lit === 'doors') {
        const share = p.lit === 'pi' ? goal[r] / PEOPLE : p.lit === 'doors' ? deg[r] / 12 : 0.12;
        g.globalAlpha = Math.min(share * 1.6, 0.7);
        g.fillStyle = YELLOW;
        g.fillRect(p.px([m.x[0], 0])[0], p.px([0, m.y[1]])[1], (m.x[1] - m.x[0]) * u, (m.y[1] - m.y[0]) * u);
        g.globalAlpha = 1;
      }
    });

    walls(p);
    const size = phone ? 8 : 10;
    const img = face(size);
    for (const [i, w] of people.entries()) {
      const [x, y] = p.px(w.at);
      const hop = w.door >= 0 ? Math.abs(Math.sin(t * 11 + i)) * size * 0.4 : 0;
      g.drawImage(img, x - size * 2, y - size * 2 - hop, size * 4, size * 4);
    }

    counts(p);

    // 房名和人數寫在角落，門都離角落遠遠的，兩邊不打架。紙不夠寬就少寫幾個字
    const tight = u < 76;
    plan.rooms.forEach(({ x, y, sign: [side, edge] }, r) => {
      const right = side === 'right';
      const at: Pt = [x[right ? 1 : 0], y[edge === 'top' ? 1 : 0]];
      const dx = (tight ? 10 : 16) * (right ? -1 : 1);
      const tall = tight ? 78 : 100;
      const top = edge === 'top' ? 0 : -tall;
      const avg = seconds > 0.5 ? sums[r] / seconds : now[r];
      p.text(`${num(avg, seconds > 0.5 ? 1 : 0)} 人`, at, { dx, dy: top + (tight ? 44 : 52), size: tight ? 22 : 28, align: side });
      const should = `該有 ${num(goal[r], 1)}`;
      p.text(!deg[r] ? '出不去了' : tight ? should : `${deg[r]} 扇門，${should}`, at, { dx, dy: top + (tight ? 65 : 82), size: tight ? 17 : 19, pen: 'red', align: side });
      const [bx, by] = p.px(at);
      names[r].style.translate = `calc(${bx + (tight ? 0 : 4)}px${right ? ' - 100%' : ''}) ${by + top - (phone ? 3 : tight ? 6 : 2)}px`;
    });
  }

  function walls(p: typeof paper): void {
    const w = p.w < 600 ? 4 : 6;
    const o = { width: w, taper: 0, wobble: 0.6 } as const;
    const [W, H] = plan.size;
    p.poly([[0, 0], [W, 0], [W, H], [0, H]], { ...o, seed: 300 });
    // 牆：門的位置一律留洞，門板另外畫
    const cuts = (list: number[], from: number, to: number) => {
      const spans: [number, number][] = [];
      let at = from;
      for (const c of list.sort((a, b) => a - b)) {
        spans.push([at, c - GAP / 2]);
        at = c + GAP / 2;
      }
      spans.push([at, to]);
      return spans;
    };
    let seed = 310;
    for (const [wall, fixed, from, to] of plan.walls) {
      const along = plan.doors.filter((d) => d.wall === wall && d.at[wall === 'v' ? 0 : 1] === fixed).map((d) => d.at[wall === 'v' ? 1 : 0]);
      const list = along.filter((c) => c > from && c < to);
      for (const [a, b] of cuts(list, from, to)) p.line(wall === 'v' ? [fixed, a] : [a, fixed], wall === 'v' ? [fixed, b] : [b, fixed], { ...o, seed: seed++ });
    }
    const phone = p.w < 600;
    plan.doors.forEach(({ at: [x, y], wall, flip }, i) => {
      // 門板從鉸鏈轉開 80 度
      const turn = swing[i] * 1.4;
      const side = flip ? 1 : -1;
      const hinge: Pt = wall === 'v' ? [x, y + GAP / 2] : [x + (side * GAP) / 2, y];
      const a = wall === 'v' ? -Math.PI / 2 + turn : flip ? Math.PI + turn : -turn;
      const tip: Pt = [hinge[0] + Math.cos(a) * GAP, hinge[1] + Math.sin(a) * GAP];
      p.line(hinge, tip, { color: PENS.ink.color, width: phone ? 7 : 11, taper: 0, wobble: 0, seed: 340 + i });
      p.line(hinge, tip, { color: YELLOW, width: phone ? 4 : 7, taper: 0, wobble: 0, seed: 340 + i });
      const [px, py] = p.px([x, y]);
      buttons[i].style.translate = `${px}px ${py}px`;
    });
  }

  /** 門邊走過去的次數。寫在人頭上面，不然一直被踩到 */
  function counts(p: typeof paper): void {
    if (seconds < TELL) return;
    const phone = p.w < 600;
    plan.doors.forEach(({ at: [x, y], wall, flip }, i) => {
      if (!open[i]) return;
      const side = flip ? 1 : -1;
      // 矮的手機，門和房名靠得很近：字小一號、箭頭貼著數字
      const low = phone && p.ux < 52;
      const s = low ? 12 : phone ? 14 : 18;
      const sp = low ? '' : ' ';
      const half = GAP * p.ux * 0.5;
      const [go, come] = flows[i];
      // 公式的兩行各指一個方向；平常點哪個數字都算「兩邊」
      const o2 = { pen: 'pencil' as const, size: s, part: p.lit === 'there' ? 'there' : 'flow' };
      const o3 = { ...o2, part: p.lit === 'here' ? 'here' : 'flow' };
      if (wall === 'v') {
        p.text(`${go}${sp}→`, [x, y], { ...o2, dy: -half - s * 0.8, align: 'center' });
        p.text(`←${sp}${come}`, [x, y], { ...o3, dy: half + s * 0.8, align: 'center' });
      } else {
        p.text(`↓${sp}${go}`, [x, y], { ...o2, dx: side * (half + (low ? 5 : 7)), dy: s * 1.05, align: flip ? 'left' : 'right' });
        // 直的平面圖，另一側緊貼著中間那道牆，兩個數字寫在同一邊
        const up = plan === TALL ? side : -side;
        p.text(`↑${sp}${come}`, [x, y], { ...o3, dx: up * (half + (low ? 5 : 7)), dy: -s * 1.05, align: up > 0 ? 'left' : 'right' });
      }
    });
  }

  // 轉螢幕或拉視窗：換圖，人留在原本那一間
  new ResizeObserver(() => {
    const next = stage.clientWidth < 600 ? TALL : WIDE;
    if (next === plan) return;
    plan = next;
    people = redraw(plan, people, rng.next);
    paper.pad = pad();
    paper.refit();
  }).observe(stage);

  sync();
  debug({ ...((window as { __work?: object }).__work ?? {}), rooms: { gather, state: () => ({ open, now: headcount(people), avg: sums.map((s) => s / seconds), flows }) } });
}
