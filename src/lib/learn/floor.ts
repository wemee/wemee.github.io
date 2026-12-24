/**
 * 地板：選一個主題，相干的石頭浮上來、把話說完，其他的縮成碎石；紅線一顆一顆串過去。
 * 沒有 JS 的時候就是一地的連結，照樣能用。
 */
import { createRng } from '@/lib/kit/rng';
import { reducedMotion, sound } from '@/lib/kit';

/** 左上角在哪、縮成幾倍、轉多少（相對於 .ground） */
interface Pose { x: number; y: number; sx: number; sy: number; r: number }
interface Stone { el: HTMLElement; topics: string[]; kind: string; away: boolean; pose: Pose | null }
interface Rect { x: number; y: number; w: number; h: number }

const css = (p: Pose, bx: number, by: number) => `translate(${p.x - bx}px, ${p.y - by}px) rotate(${p.r}deg) scale(${p.sx}, ${p.sy})`;
/** 五聲音階一路往上，串到第幾顆就是第幾個音 */
const SCALE = [0, 2, 4, 7, 9];
const note = (i: number) => 261.6 * 2 ** ((SCALE[i % 5] + 12 * Math.min(Math.floor(i / 5), 2)) / 12);

/** 孔離石頭邊幾 px（和 Floor.astro 的 --hole 一樣） */
const HOLE = 15;

/**
 * 線怎麼穿過這些石頭。每顆兩個孔，線從一個孔鑽進去、背面走過、另一個孔出來，所以只畫石頭和石頭之間的那幾截：
 * 第 0 截是線頭到第一顆，最後一截是打在最後一顆後面的尾巴，中間第 i 截是第 i-1 顆到第 i 顆。
 * 橫排的孔在左右，換排就繞回左邊；手機疊成一欄，孔在左邊的上下。
 * start 是那句話的最後一行。edge 是畫面右緣：曲線的每個控制點都不超過它，線就一定整條都在畫面裡。
 */
export function hops(start: Rect, stones: Rect[], edge: number, column: boolean): string[] {
  if (!stones.length) return [];
  const f = (...n: number[]) => n.map((v) => v.toFixed(1)).join(' ');
  const from = { x: Math.min(start.x + start.w + 16, edge), y: start.y + start.h / 2 };
  /** 從句尾往右繞出去多遠 */
  const bend = Math.min(from.x + 42, edge);
  if (column) {
    const x = stones[0].x + HOLE + 5;
    const lane = stones[0].y - 6;
    const first = stones[0].y + HOLE;
    const out = [`M${f(from.x, from.y)}C${f(bend, from.y, bend, lane, from.x - 10, lane)}L${f(x + 14, lane)}Q${f(x, lane, x, first)}`];
    stones.forEach((s, i) => {
      const bottom = s.y + s.h - HOLE;
      const next = stones[i + 1];
      out.push(next ? `M${f(x, bottom)}C${f(x - 5, bottom + 12, x - 5, next.y + HOLE - 12, x, next.y + HOLE)}` : `M${f(x, bottom)}c0 26 14 34 26 26`);
    });
    return out;
  }
  const holes = (s: Rect) => ({ in: s.x + HOLE, out: s.x + s.w - HOLE, y: s.y + s.h / 2 });
  const first = holes(stones[0]);
  const top = stones[0].y - 9;
  // 從那句話的句尾出發，繞到第一顆的左邊
  const out = [`M${f(from.x, from.y)}C${f(bend, from.y, bend, top, from.x - 6, top)}L${f(first.in + 14, top)}C${f(first.in - 46, top, first.in - 46, first.y, first.in, first.y)}`];
  stones.forEach((s, i) => {
    const a = holes(s);
    const next = stones[i + 1];
    if (!next) {
      // 最後打一個圈。右邊不夠寬就打小一點
      const k = Math.min(1, (edge - a.out) / 46);
      return void out.push(`M${f(a.out, a.y)}c${f(34 * k, 4, 46 * k, 24, 34 * k, 34)}c${f(-10 * k, 8, -22 * k, -4, -12 * k, -12)}`);
    }
    const b = holes(next);
    if (next.x > s.x) {
      const sag = 13;
      out.push(`M${f(a.out, a.y)}C${f(a.out + 12, a.y + sag, b.in - 12, b.y + sag, b.in, b.y)}`);
      return;
    }
    // 換排：從兩排中間的縫走回來
    const lane = (Math.max(s.y + s.h, a.y) + next.y) / 2;
    const right = Math.min(a.out + 50, edge);
    const left = b.in - 48;
    out.push(`M${f(a.out, a.y)}C${f(right, a.y, right, lane, a.out - 20, lane)}L${f(b.in + 20, lane)}C${f(left, lane, left, b.y, b.in, b.y)}`);
  });
  return out;
}

export function openFloor(root: HTMLElement): void {
  const ground = root.querySelector<HTMLElement>('.ground')!;
  const list = root.querySelector<HTMLElement>('.stones')!;
  const told = root.querySelector<HTMLElement>('.told')!;
  const thread = root.querySelector<SVGSVGElement>('.thread')!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-topic]')];
  const still = reducedMotion();
  const stones: Stone[] = [...root.querySelectorAll<HTMLElement>('.stone')].map((el) => ({
    el, topics: el.dataset.topics!.split(' '), kind: el.dataset.kind!, away: el.classList.contains('away'), pose: null,
  }));
  let chosen: string | null = null;
  let timers: number[] = [];

  const rectOf = (el: HTMLElement): Rect => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });

  /** 碎石撒在哪。同一個主題每次撒的位置都一樣 */
  function scatter(dust: Stone[], topic: string) {
    const rng = createRng(`dust:${topic}`);
    const [w, h] = [list.offsetWidth, Math.max(list.offsetHeight, 120)];
    for (const s of dust) {
      const size = 8 + rng.next() ** 2 * 20;
      const { offsetWidth: ow, offsetHeight: oh } = s.el;
      s.pose = { x: rng.range(-24, w + 8), y: rng.range(-10, h + 34), sx: (size * rng.range(0.9, 1.7)) / ow, sy: size / oh, r: rng.range(-60, 60) };
    }
  }

  function string(animate: boolean) {
    const on = stones.filter((s) => s.el.classList.contains('on'));
    if (!chosen || !on.length) return void thread.replaceChildren();
    const g = ground.getBoundingClientRect();
    // 手機上這句話會換行，線要從最後一行的句尾出發
    const words = document.createRange();
    words.selectNodeContents(told.lastElementChild!);
    const t = [...words.getClientRects()].at(-1)!;
    const legs = hops({ x: t.left - g.left, y: t.top - g.top, w: t.width, h: t.height }, on.map((s) => rectOf(s.el)), document.documentElement.clientWidth - g.left - 5, matchMedia('(max-width: 760px)').matches);
    /** 每一截幾毫秒：站越多走越快 */
    const beat = Math.min(190, 2600 / legs.length);
    const drawn = legs.map((d) => ['under', 'over'].map((name) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', name);
      return path;
    }));
    thread.replaceChildren(...drawn.map((pair) => pair[0]), ...drawn.map((pair) => pair[1]));
    if (!animate) return;
    const wait = 340;
    drawn.forEach((pair, i) => {
      const long = pair[0].getTotalLength();
      for (const path of pair) path.animate([{ strokeDasharray: `0 ${long + 9}`, opacity: 0 }, { strokeDasharray: `1 ${long + 9}`, opacity: 1, offset: 0.02 }, { strokeDasharray: `${long} ${long + 9}`, opacity: 1 }], { duration: beat, delay: wait + i * beat, fill: 'backwards' });
    });
    on.forEach((s, i) => {
      timers.push(window.setTimeout(() => {
        sound.pluck(note(i), { gain: 0.16, pan: (rectOf(s.el).x / Math.max(list.offsetWidth, 1)) * 1.2 - 0.6 });
        s.el.animate([{ translate: '0 0' }, { translate: '0 -5px' }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
      }, wait + (i + 1) * beat));
    });
  }

  function choose(topic: string | null, { quiet = false } = {}) {
    timers.forEach(clearTimeout);
    timers = [];
    chosen = topic;
    const animate = !quiet && !still;
    for (const s of stones) if (!s.pose && !s.el.hidden) s.pose = { ...rectOf(s.el), sx: 1, sy: 1, r: 0 };
    const old = new Map(stones.map((s) => [s, s.el.hidden ? null : s.pose]));

    const dust: Stone[] = [];
    for (const s of stones) {
      const on = !!topic && s.topics.includes(topic);
      const crumb = !!topic && !on && !s.away;
      s.el.classList.toggle('on', on);
      s.el.classList.toggle('dust', crumb);
      s.el.inert = crumb;
      s.el.hidden = topic ? s.away && !on : s.away;
      s.el.style.transform = '';
      if (crumb) dust.push(s);
    }
    if (topic) scatter(dust, topic);
    const [w, h] = [list.offsetWidth, list.offsetHeight];
    stones.forEach((s, i) => {
      if (s.el.hidden) return void (s.pose = null);
      const crumb = s.el.classList.contains('dust');
      const base = crumb ? { x: 0, y: 0 } : rectOf(s.el);
      if (!crumb) s.pose = { ...base, sx: 1, sy: 1, r: 0 };
      const to = crumb ? css(s.pose!, 0, 0) : 'none';
      if (crumb) s.el.style.transform = to;
      if (!animate) return;
      // 外面來的石頭從地底下浮上來
      const from = old.get(s) ?? { x: s.pose!.x + (i % 2 ? 40 : -40), y: Math.max(h, s.pose!.y) + 90, sx: 0.3, sy: 0.3, r: i % 2 ? 24 : -24 };
      const far = Math.min(Math.abs(from.x - s.pose!.x) / Math.max(w, 1), 1);
      s.el.animate([{ transform: css(from, base.x, base.y) }, { transform: to === 'none' ? css(s.pose!, base.x, base.y) : to }], {
        duration: 380 + far * 260, delay: (i % 9) * 12, easing: 'cubic-bezier(.2,.9,.25,1.06)', fill: 'backwards',
      });
    });

    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.topic === topic));
    const on = stones.filter((s) => s.el.classList.contains('on'));
    const names = [...new Set(on.map((s) => s.el.querySelector('.kind')!.textContent!))];
    told.replaceChildren(...(topic ? [`${topic}，${on.length} 站：`, `${names.join('、')}。`] : []).map((text) => {
      const part = document.createElement('span');
      part.textContent = text;
      return part;
    }));
    if (!quiet) {
      for (let i = 0; i < 6; i++) sound.noise({ delay: 0.05 + i * 0.05, release: 0.03, gain: 0.07, id: `knock${i}`, filter: { type: 'bandpass', freq: 900 + ((i * 7) % 5) * 260, q: 5 }, pan: (i / 5) * 1.4 - 0.7 });
    }
    string(animate);
  }

  for (const b of buttons) {
    b.addEventListener('click', () => {
      const topic = b.dataset.topic === chosen ? null : b.dataset.topic!;
      choose(topic);
      history.replaceState(history.state, '', topic ? `#${topic}` : location.pathname + location.search);
      // 選的時候石頭還在畫面下面，就把地板拉上來
      const top = root.getBoundingClientRect().top;
      if (topic && top > innerHeight * 0.3) window.scrollBy({ top: top - 8, behavior: still ? 'auto' : 'smooth' });
    });
  }

  let width = list.offsetWidth;
  new ResizeObserver(() => {
    if (list.offsetWidth === width) return;
    width = list.offsetWidth;
    choose(chosen, { quiet: true });
  }).observe(list);
  document.fonts.ready.then(() => chosen && string(false));

  // 從作品按上一頁回來，或別人分享的連結：停在同一個主題
  const asked = decodeURIComponent(location.hash.slice(1));
  if (buttons.some((b) => b.dataset.topic === asked)) {
    choose(asked, { quiet: true });
    const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    if (entry?.type === 'navigate') root.scrollIntoView();
  }
}
