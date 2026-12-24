/** 接線：把 show.ts 的狀態畫到板子、放大鏡和按鍵上，把手指交給它。 */
import { createLoop, fitCanvas, onDrag, reducedMotion } from '@/lib/kit';
import { debug } from '@/lib/kit/debug';
import { phrases } from '@/lib/physics/bench/phrases';
import { createCrew } from './crew';
import { boardOf, drawBoard, drawLens, toPx, toWorld, type Path } from './draw';
import { compute, type Field } from './field';
import { createHum } from './hum';
import { SPAN } from './pendulum';
import { Plate } from './plate';
import { Show } from './show';
import type { Swing } from './swing';
import { MAX_POWER, wide, type Who } from './words';

const $ = <T extends Element = HTMLElement>(q: string) => document.querySelector<T>(q)!;

export function openMagnets() {
  const bench = $('#mg-bench');
  const small = innerWidth < 861;

  const show = new Show<Plate>({
    crew: createCrew(),
    still: reducedMotion(),
    base: small ? 24 : 36,
    lensBase: small ? 12 : 18,
    ink(field: Field, lens) {
      if (!lens) return new Plate(field);
      // 先在這裡把最粗的一層算好（不到 5 毫秒），才知道這一塊的明暗範圍
      const task = { view: field.view, base: field.base, level: 0, chunks: [...field.due.keys()] };
      field.put(task, compute(task));
      return Plate.fitted(field);
    },
  });

  /* ---------------- 畫 ---------------- */

  const board = fitCanvas($('#mg-board'), { onResize: () => loop.step(0) });
  const lens = fitCanvas($('#mg-lens'), { onResize: () => loop.step(0) });
  const line = (swing: Swing, alpha: number): Path => ({ points: swing.trail, who: swing.who, cut: swing.landed, alpha });

  function render() {
    const b = boardOf(board.width);
    const { swing, last, hold, swarm } = show;
    const paths: Path[] = [];
    if (last) paths.push(line(last, 0.5));
    if (swing) paths.push(line(swing, 1));
    drawBoard(board.ctx, b, {
      map: { image: show.boardInk.canvas, alpha: show.reveal },
      paths,
      bob: hold ?? swing?.at,
      bet: show.bet,
      crowd: swarm ? { bobs: swarm.bobs, now: swarm.now } : undefined,
      aim: swarm ? null : { ...show.aim, r: SPAN / 10 ** show.power / 2 },
      told: hold ? show.ask(hold).who : null,
    });

    const maps = [];
    if (show.old && show.zoom < 1) maps.push({ image: show.old.ink.canvas, view: show.old.field.view, alpha: 1 });
    if (show.lens) maps.push({ image: show.lens.ink.canvas, view: show.lens.field.view, alpha: 1 });
    drawLens(lens.ctx, lens.width, { view: show.seen, maps, dots: show.drops, hair: show.hair > 0 ? { ...show.origin, alpha: show.hair } : null });
    callout(b);
    words();
  }

  /** 從板子上那個圈拉兩條線到放大鏡 */
  const wires = $<SVGSVGElement>('#mg-wires');
  function callout(b: ReturnType<typeof boardOf>) {
    if (!wires.clientWidth) return;
    const box = wires.getBoundingClientRect();
    const from = board.canvas.getBoundingClientRect();
    const to = lens.canvas.getBoundingClientRect();
    const p = toPx(b, show.aim);
    const r = Math.max(7, (SPAN / 10 ** show.power / 2 / SPAN) * (b.size - b.rim * 2));
    const [x1, y1] = [from.left - box.left + p.x, from.top - box.top + p.y];
    const R = to.width / 2;
    const [x2, y2] = [to.left - box.left + R, to.top - box.top + R];
    // 兩個圓的外公切線
    const d = Math.hypot(x2 - x1, y2 - y1);
    const a = Math.atan2(y2 - y1, x2 - x1);
    const t = Math.acos((r - R) / d);
    const ends = [a + t, a - t].map((v) => `M${(x1 + Math.cos(v) * r).toFixed(1)} ${(y1 + Math.sin(v) * r).toFixed(1)}L${(x2 + Math.cos(v) * R).toFixed(1)} ${(y2 + Math.sin(v) * R).toFixed(1)}`);
    const path = ends.join('');
    for (const el of wires.children) if (el.getAttribute('d') !== path) el.setAttribute('d', path);
    wires.toggleAttribute('data-off', show.phase === 'swarm');
  }

  /* ---------------- 字和按鍵 ---------------- */

  const text = (el: HTMLElement, value: string) => {
    if (el.dataset.now === value) return;
    el.dataset.now = value;
    el.replaceChildren(...phrases(value).flatMap((part, i) => (i ? [document.createElement('wbr'), part] : [part])));
  };
  const say = $('#mg-say');
  const note = $('#mg-note');
  const times = $('#mg-times');
  const width = $('#mg-wide');
  const bets = [...document.querySelectorAll<HTMLButtonElement>('[data-bet]')];
  const closer = $<HTMLButtonElement>('#mg-closer');
  const back = $<HTMLButtonElement>('#mg-back');
  function words() {
    text(say, show.say);
    text(note, show.lensNote || (show.phase === 'map' ? '' : show.turn ? '兩次放手的地方，中間隔一根頭髮。' : '放手的地方，放大來看。'));
    text(times, `×${10 ** show.power}`);
    // 自己演的時候不要一直打斷讀螢幕的人
    if (say.ariaLive !== (show.attract ? 'off' : 'polite')) say.ariaLive = show.attract ? 'off' : 'polite';
    text(width, wide(show.power));
    if (bench.dataset.phase !== show.phase) bench.dataset.phase = show.phase;
    for (const el of bets) {
      const on = String(show.bet === +el.dataset.bet!);
      if (el.getAttribute('aria-pressed') !== on) el.setAttribute('aria-pressed', on);
    }
    const map = show.phase === 'map';
    closer.disabled = !map || show.power >= MAX_POWER;
    back.disabled = !map || show.power <= 1;
  }

  for (const el of bets) el.addEventListener('click', () => show.press(+el.dataset.bet! as Who));
  $('#mg-pour').addEventListener('click', () => { show.touch(); show.pour(); });
  $('#mg-again').addEventListener('click', () => { show.touch(); show.pour(); });
  $('#mg-cover').addEventListener('click', () => show.cover());
  closer.addEventListener('click', () => show.closer(1));
  back.addEventListener('click', () => show.closer(-1));

  /* ---------------- 手指 ---------------- */

  const edge = SPAN / 2 - 0.02;
  const pin = (v: number) => Math.min(edge, Math.max(-edge, v));
  const world = (p: { x: number; y: number }) => {
    const at = toWorld(boardOf(board.width), p);
    return { x: pin(at.x), y: pin(at.y) };
  };
  /** 手指點過以後瀏覽器會補一個 click；拖過球的那次不要再放一次 */
  let handled = false;
  onDrag(board.canvas, {
    point: board.point,
    start(p) {
      handled = false;
      if (show.phase === 'swarm') return false;
      // 手指要抓到球才算拖，不然讓它捲頁；點一下由下面的 click 接
      if (p.event.pointerType !== 'mouse') {
        const at = show.hold ?? show.swing?.at;
        const bob = at && toPx(boardOf(board.width), at);
        if (!bob || Math.hypot(bob.x - p.x, bob.y - p.y) > 30) return false;
      }
      handled = true;
      show.carry(world(p));
    },
    move: (p) => show.carry(world(p)),
    end: (p) => show.drop(world(p)),
  });
  board.canvas.addEventListener('click', (event) => {
    if (!handled) show.drop(world(board.point(event)));
    handled = false;
  });
  board.canvas.addEventListener('keydown', (event) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (!by && event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    const at = show.hold ?? show.swing?.start ?? show.origin;
    const step = event.shiftKey ? 0.01 : 0.1;
    if (by) show.carry({ x: pin(at.x + by[0] * step), y: pin(at.y + by[1] * step) });
    else show.drop(at);
  });

  lens.canvas.addEventListener('click', (event) => {
    const p = lens.point(event);
    const R = lens.width / 2 - lens.width * 0.052;
    const [dx, dy] = [(p.x - lens.width / 2) / R, (p.y - lens.width / 2) / R];
    if (dx * dx + dy * dy > 1) return;
    const { x, y, span } = show.view;
    show.dropInLens({ x: x + (dx * span) / 2, y: y - (dy * span) / 2 });
  });

  const hum = createHum();
  const loop = createLoop({
    element: bench,
    update(dt) {
      show.tick(dt);
      hum(show, dt);
    },
    render,
  });
  loop.start();
  debug({ show, loop });
}
