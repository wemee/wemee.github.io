/** 換你當樓管：早會發牌子、開店看戲、下班看成績。班表與算法在 days.ts */
import { read, write } from '@/lib/kit';
import type { Act } from './act';
import { DAYS, GAMES, luckOf, queueOf, rankOf, rateOf, spread, type Day } from './days';
import type { Hud } from './hud';
import { ORDER_ICON } from './icons';
import { CLERKS, type Grid } from './maps';
import { codeOf } from './odds';
import { TICKS } from './rules';
import type { CueName } from './sound';
import type { Duty } from './TastingCore';
import type { ClerkId, Order, PlayFrame, View } from './types';
import { DUTY, floorOf, LUCK, NAME, OFF, ORDER, sceneOf, TIP, WHEN } from './words';

interface Hooks {
  cue(name: CueName): void;
  say(text: string, seconds: number): void;
  tell(text: string): void;
  perform(script: (a: Act) => Promise<void>): Promise<void>;
  stageAt(level: number, duty: Duty): Promise<void>;
  open(level: number, duty: Duty): void;
  mode(next: 'brief' | 'done'): void;
  leave(): void;
  frame(): PlayFrame;
  grid(): Grid;
}

/** 三個以上排成一串，撐這麼久才講 */
const LINE_UP = { people: 3, seconds: 1.5 };

export function createOffice(sheet: HTMLElement, el: Hud['el'], view: View, hooks: Hooks) {
  let index = 0;
  let day: Day = DAYS[0];
  let orders: Duty = {};
  let level = 0;
  /** 開店幾秒了、排隊排了幾秒、這一場有沒有看到他們排隊 */
  let secs = 0;
  let began = 0;
  let lined = 0;
  let queued = false;
  let ended: { caught: boolean; rate: number; rank: number; of: number } | null = null;

  /** 攔到過的那幾天 */
  const done = new Set<number>(read<number[]>('tasting:duty', [], Array.isArray));

  const click = (name: string, run: (b: HTMLButtonElement, i: number) => void) =>
    sheet.querySelectorAll<HTMLButtonElement>(`[data-${name}]`).forEach((b, i) => (b.onclick = () => run(b, i)));
  const show = (kind: string, html: string) => {
    sheet.className = `ta-sheet ta-office ${kind}`;
    sheet.innerHTML = html;
    sheet.hidden = false;
  };

  /* ---------- 早會 ---------- */

  const face = (id: ClerkId) => {
    const src = view.portrait(id);
    return src ? `<img src="${src}" alt="" width="96" height="96">` : `<i class="noface">${NAME[id][0]}</i>`;
  };
  const card = (id: ClerkId) => {
    const order = orders[id];
    return order ? `${ORDER_ICON[order]}<b>${ORDER[order]}</b>` : `<b>${OFF}</b>`;
  };
  function brief(): void {
    hooks.mode('brief');
    show('brief', `
      <header><h2>${DUTY.title}</h2>
        <nav>${DUTY.days.map((d, i) => `<button type="button" data-day ${done.has(i) ? 'data-done' : ''} aria-pressed="${i === index}">${d}</button>`).join('')}</nav></header>
      <p class="note"><b>${floorOf(level)} ${WHEN[sceneOf(level)]}</b>${DUTY.brief[index]}</p>
      <ul class="crew">${CLERKS.map((id) => `<li data-who="${id}" ${orders[id] ? '' : 'class="off"'}>${face(id)}<span>${NAME[id]}</span>
        <button type="button" data-card="${id}" ${day.staff.includes(id) ? '' : 'disabled'} aria-label="${NAME[id]}：${orders[id] ? ORDER[orders[id]!] : OFF}">${card(id)}</button></li>`).join('')}</ul>
      <p class="how">${DUTY.how}</p>
      <div class="acts"><button type="button" class="go" data-open>${DUTY.open}</button>
        ${day.free ? `<button type="button" data-level>${DUTY.floor}</button>` : ''}<button type="button" class="thin" data-leave>${DUTY.leave}</button></div>`);
    click('day', (_, i) => void go(i));
    click('card', (b) => deal(b.dataset.card as ClerkId, 1));
    click('open', () => start());
    click('leave', hooks.leave);
    click('level', () => void hooks.perform(async () => {
      // 先收起來，不然鍵盤連按會再搭一次，門就卡在半路
      sheet.hidden = true;
      level = (level + 1) % 3;
      await hooks.stageAt(level, orders);
      brief();
      sheet.querySelector<HTMLElement>('[data-level]')!.focus({ preventScroll: true });
    }));
    // 牌子一排，左右換人、上下換牌
    sheet.querySelector<HTMLElement>('.crew')!.onkeydown = (e) => {
      const cards = [...sheet.querySelectorAll<HTMLButtonElement>('[data-card]:not(:disabled)')];
      const at = cards.indexOf(document.activeElement as HTMLButtonElement);
      if (at < 0) return;
      const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      const turn = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!move && !turn) return;
      e.preventDefault();
      if (move) cards[(at + move + cards.length) % cards.length].focus();
      if (turn) deal(cards[at].dataset.card as ClerkId, turn);
    };
    sheet.querySelector<HTMLElement>('[data-card]')!.focus({ preventScroll: true });
  }

  /** 換下一張牌子；自由排班多一張「放假」，但至少留兩個人 */
  function deal(id: ClerkId, step: number): void {
    const deck: (Order | null)[] = [...day.deck];
    if (day.free) deck.push(null);
    let next = deck[(deck.indexOf(orders[id] ?? null) + step + deck.length) % deck.length];
    const others = CLERKS.filter((c) => c !== id && orders[c]).length;
    if (!next && others < 2) {
      hooks.say(DUTY.few, 2);
      next = deck[(deck.indexOf(null) + step + deck.length) % deck.length];
    }
    orders = { ...orders, [id]: next ?? undefined };
    if (!next) delete orders[id];
    hooks.cue('card');
    const button = sheet.querySelector<HTMLButtonElement>(`[data-card="${id}"]`)!;
    button.innerHTML = card(id);
    button.setAttribute('aria-label', `${NAME[id]}：${next ? ORDER[next] : OFF}`);
    button.parentElement!.classList.toggle('off', !next);
    button.style.animation = 'none';
    void button.offsetWidth;
    button.style.animation = '';
    hooks.tell(`${NAME[id]}：${next ? ORDER[next] : OFF}`);
  }

  async function enter(next: number, given?: Duty): Promise<void> {
    index = next;
    day = DAYS[index];
    level = day.level;
    orders = { ...(given ?? day.orders) };
    sheet.hidden = true;
    await hooks.stageAt(level, orders);
    brief();
    if (given) start();
  }

  const go = (next: number, given?: Duty) => hooks.perform(() => enter(next, given));

  /* ---------- 開店 ---------- */

  function start(): void {
    sheet.hidden = true;
    ended = null;
    secs = lined = 0;
    queued = false;
    hooks.open(level, orders);
    el.ran.textContent = DUTY.ran(0);
  }

  /** 每一幀看一眼：逃了幾秒、有沒有在排隊 */
  function watch(dt: number): void {
    const f = hooks.frame();
    if (f.phase === 'ready') began = f.tick;
    secs = (f.tick - began) / TICKS;
    el.ran.textContent = DUTY.ran(secs);
    lined = queueOf(f, hooks.grid()) >= LINE_UP.people ? lined + dt : Math.max(0, lined - dt * 2);
    if (queued || lined < LINE_UP.seconds) return;
    queued = true;
    hooks.say(DUTY.queue, 2.6);
  }

  /* ---------- 下班 ---------- */

  function finish(caught: boolean, by: ClerkId | null): void {
    const f = hooks.frame();
    const all = spread(orders, level, day.deck);
    const rate = rateOf(orders, level);
    const rank = rankOf(all, rate);
    ended = { caught, rate, rank, of: all.length };
    if (caught) write('tasting:duty', [...done.add(index)]);
    const line = caught ? DUTY.caught(secs, by!) : DUTY.lost[f.left ? 1 : 0];
    // 已經有結果了，這時候收工會跟成績單打架
    el.quit.hidden = el.fast.hidden = true;
    void hooks.perform(async (a) => {
      a.scene();
      hooks.cue(caught ? 'win' : 'lose');
      hooks.say(line, 1.9);
      await a.wait(1.9);
      result(caught, line);
    });
  }

  function tip(rate: number, rank: number, all: readonly { rate: number }[]): string {
    const count = (o: Order) => CLERKS.filter((id) => orders[id] === o).length;
    if (count('chase') >= 3 && queued) return TIP.queue;
    if (count('shy') >= 2 && rate >= 50) return TIP.close;
    if (rank === 1) return TIP.best;
    const good = all.filter((x) => x.rate > 70).length;
    return good && good * 10 < all.length ? TIP.few(good, all.length) : '';
  }

  /** 每種派法一點，照攔到的機率排開，疊起來就看得出多數派法在哪 */
  function chart(all: readonly { code: number; rate: number }[], mine: number): string {
    const columns = all.length > 100 ? 50 : 25;
    const size = 400 / columns;
    const stacks: number[] = Array(columns).fill(0);
    const col = (rate: number) => Math.min(columns - 1, Math.floor((rate / 100) * columns));
    const dots: string[] = [];
    let you = { x: 0, n: 0 };
    for (const { code, rate } of [...all].sort((a, b) => Number(a.code === mine) - Number(b.code === mine))) {
      const x = (col(rate) + 0.5) * size;
      const n = stacks[col(rate)]++;
      if (code === mine) you = { x, n };
      else dots.push(`<circle cx="${x}" cy="${-(n + 0.5) * size}" r="${size * 0.42}"/>`);
    }
    const high = Math.max(...stacks, 3) * size;
    const y = -(you.n + 0.5) * size;
    const side = you.x > 300 ? 'end' : you.x < 100 ? 'start' : 'middle';
    return `<svg class="chart" viewBox="-4 ${-high - 40} 408 ${high + 64}" role="img" aria-label="${DUTY.rank(rankOf(all, rateOf(orders, level)), all.length)}">
      <g class="dots">${dots.join('')}</g><path d="M0 2H400" class="axis"/>
      <text x="0" y="20">${DUTY.axis[0]}</text><text x="400" y="20" text-anchor="end">${DUTY.axis[1]}</text>
      <g class="you"><path d="M${you.x} ${y}V${y - 16}"/><circle cx="${you.x}" cy="${y}" r="${Math.max(7, size * 0.6)}"/><text x="${you.x}" y="${y - 21}" text-anchor="${side}">${DUTY.you}</text></g></svg>`;
  }

  function result(caught: boolean, line: string): void {
    hooks.mode('done');
    const all = spread(orders, level, day.deck);
    const { rate, rank } = ended!;
    const more = tip(rate, rank, all);
    show('done', `
      <b class="stamp ${caught ? 'win' : 'lose'}">${caught ? DUTY.stampWin : DUTY.stampLose}</b>
      <h2>${line}</h2>
      <p class="rate">${DUTY.rate(GAMES, rate)}<b>${LUCK[luckOf(caught, rate)]}</b></p>
      ${chart(all, codeOf(orders))}
      <p class="one">${DUTY.one}<b>${DUTY.rank(rank, all.length)}</b></p>
      ${more ? `<p class="tip">${more}</p>` : ''}
      <div class="acts"><button type="button" class="go" data-change>${DUTY.change}</button>
        ${index < 3 ? `<button type="button" data-next>${DUTY.next[index]}</button>` : ''}
        <button type="button" data-open>${DUTY.again}</button><button type="button" class="thin" data-leave>${DUTY.leave}</button></div>`);
    hooks.cue('stamp');
    hooks.tell(`${line} ${DUTY.rate(GAMES, rate)} ${LUCK[luckOf(caught, rate)]}`);
    click('change', () => brief());
    click('next', () => void go(index + 1));
    click('open', () => start());
    click('leave', hooks.leave);
    sheet.querySelector<HTMLElement>('.go')!.focus({ preventScroll: true });
  }

  return {
    enter: go,
    finish,
    watch,
    abort: () => brief(),
    get state() {
      return { day: index + 1, level, orders, secs: +secs.toFixed(1), queued, ended };
    },
  };
}
