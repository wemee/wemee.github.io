/**
 * 下半頁：576 桌流水席。每一桌是三個人的一種喜好組合，亮的才有得選。
 * 桌子的位置只看後兩個人（core 的 seat），所以改了任何一個人的喜好，都找得到自己坐哪一桌。
 */
import { fitCanvas, sound } from '@/lib/kit';
import { dinner, ORDERS, reachable, seat, seatOf, SHOPS, sitAt, TRICKY, type Shop, type Table } from './core';

const N = ORDERS.length;
/** 四周留一點，坐在最邊邊那桌的圈才不會被切掉 */
const SPAN = N + 1.4;
/** [列][行] → 這桌有幾家吃得到 */
const CHOICES = ORDERS.map((_, row) => ORDERS.map((__, col) => reachable(seat(row, col)).length));
const LIT = CHOICES.flatMap((line, row) => line.flatMap((n, col) => (n > 1 ? [{ row, col }] : [])));

export function startBanquet(root: HTMLElement, takeOut: (table: Table) => void) {
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const box = $('.floor');
  const verdict = $('[data-verdict]');
  const strip = $('[data-routes]');
  const menus = [0, 1, 2].map((p) => [...root.querySelectorAll<HTMLButtonElement>(`[data-taste="${p}"] button`)]);

  let table: Table = TRICKY;
  let held: { p: number; i: number } | undefined;

  const view = fitCanvas(box, { onResize: () => draw() });
  view.canvas.setAttribute('aria-hidden', 'true');

  function draw() {
    const { ctx, width, height } = view;
    view.clear('#5b1712');
    const cell = Math.min(width, height) / SPAN;
    const [ox, oy] = [(width - cell * N) / 2, (height - cell * N) / 2];
    const me = seatOf(table);
    for (let row = 0; row < N; row++) {
      for (let col = 0; col < N; col++) {
        const n = CHOICES[row][col];
        const [x, y] = [ox + (col + 0.5) * cell, oy + (row + 0.5) * cell];
        ctx.fillStyle = n === 1 ? '#8d2a20' : n === 3 ? '#ff9a3d' : '#ffe27a';
        ctx.beginPath();
        ctx.arc(x, y, cell * (n === 1 ? 0.33 : 0.42), 0, 7);
        ctx.fill();
        // 桌子中間的轉盤
        ctx.fillStyle = n === 1 ? '#a53a2d' : '#fff6d8';
        ctx.beginPath();
        ctx.arc(x, y, cell * 0.14, 0, 7);
        ctx.fill();
      }
    }
    const [x, y] = [ox + (me.col + 0.5) * cell, oy + (me.row + 0.5) * cell];
    ctx.lineWidth = Math.max(3, cell * 0.2);
    ctx.strokeStyle = '#1c1a2b';
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.95, 0, 7);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.5, cell * 0.12);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }

  function show() {
    const can = reachable(table);
    table.forEach((taste, p) =>
      taste.forEach((s, i) => {
        const el = menus[p][i];
        el.textContent = SHOPS[s];
        el.dataset.shop = String(s);
        el.setAttribute('aria-pressed', String(held?.p === p && held.i === i));
      }),
    );
    strip.replaceChildren(
      ...ORDERS.map((r) => dinner(table, r)).sort().map((s) => {
        const el = document.createElement('i');
        el.dataset.shop = String(s);
        return el;
      }),
    );
    const names = can.map((s) => SHOPS[s]).join('、');
    verdict.textContent = can.length === 1 ? `怎麼走都是${names}。這桌輪不到主揪作主。` : `${can.length} 家都走得到：${names}。這桌主揪說了算。`;
    draw();
  }

  function sit(next: Table) {
    table = next;
    held = undefined;
    show();
  }

  /** 手指比桌子大一圈：碰到的附近有亮桌就算點它 */
  const REACH = 20;

  function pickAt(event: PointerEvent | MouseEvent, finger: boolean) {
    const p = view.point(event as PointerEvent);
    const cell = Math.min(view.width, view.height) / SPAN;
    const [x, y] = [(p.x - (view.width - cell * N) / 2) / cell - 0.5, (p.y - (view.height - cell * N) / 2) / cell - 0.5];
    let [row, col] = [Math.round(y), Math.round(x)];
    if (row < 0 || col < 0 || row >= N || col >= N) return;
    if (finger && CHOICES[row][col] === 1) {
      const far = (t: { row: number; col: number }) => Math.hypot(t.col - x, t.row - y) * cell;
      const near = LIT.reduce((best, t) => (far(t) < far(best) ? t : best));
      if (far(near) < REACH) ({ row, col } = near);
    }
    const now = seatOf(table);
    if (row === now.row && col === now.col) return;
    if (CHOICES[row][col] > 1) sound.pluck('A4', { gain: 0.14, id: 'table' });
    sit(sitAt(row, col, table[0]));
  }

  // 直著滑要能捲頁（CSS 是 touch-action: pan-y）。瀏覽器接手捲動之前會先漏幾個 pointermove 進來，
  // 所以手指要明顯橫著走才算在選桌
  let from: { x: number; y: number; finger: boolean; sweeping: boolean } | undefined;
  view.canvas.addEventListener('pointerdown', (e) => {
    const finger = e.pointerType !== 'mouse';
    from = { x: e.clientX, y: e.clientY, finger, sweeping: !finger };
  });
  view.canvas.addEventListener('pointermove', (e) => {
    if (!from || !(e.buttons & 1)) return;
    const [dx, dy] = [Math.abs(e.clientX - from.x), Math.abs(e.clientY - from.y)];
    if (dx > 10 && dx > dy * 1.5) from.sweeping = true;
    if (from.sweeping) pickAt(e, false);
  });
  view.canvas.addEventListener('pointercancel', () => (from = undefined));
  view.canvas.addEventListener('click', (e) => {
    if (!from?.finger || !from.sweeping) pickAt(e, !!from?.finger);
  });

  menus.forEach((column, p) =>
    column.forEach((el, i) =>
      el.addEventListener('click', () => {
        if (held?.p === p && held.i !== i) {
          const taste = [...table[p]] as Shop[];
          [taste[held.i], taste[i]] = [taste[i], taste[held.i]];
          sit(table.map((t, k) => (k === p ? taste : t)) as unknown as Table);
        } else {
          held = held?.p === p ? undefined : { p, i };
          show();
        }
        sound.click();
      }),
    ),
  );

  const any = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
  $('[data-any]').addEventListener('click', () => {
    sit([any(ORDERS), any(ORDERS), any(ORDERS)]);
    sound.click();
  });
  $('[data-lit]').addEventListener('click', () => {
    const { row, col } = any(LIT);
    sit(sitAt(row, col, any(ORDERS)));
    sound.pluck('A4', { gain: 0.14 });
  });
  $('[data-out]').addEventListener('click', () => takeOut(table));

  show();
  return { sit, get table() { return table; } };
}
