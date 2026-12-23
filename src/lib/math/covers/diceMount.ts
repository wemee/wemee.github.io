import { createLoop, createRng, damp, fitCanvas, reducedMotion, sound } from '@/lib/kit';
import { FULL, Rolls, SUMS, combos, drawDie, drawMountain, layout, remark, ways, type Falling } from './dice';
import { onHoldButton, onPress } from './press';

export interface DiceParts {
  stage: HTMLElement;
  hand: HTMLButtonElement;
  count: HTMLElement;
  say: HTMLElement;
  open: HTMLElement;
  clear: HTMLButtonElement;
}

export function mountDice(el: DiceParts) {
  const styles = getComputedStyle(el.stage);
  const css = (name: string) => styles.getPropertyValue(name).trim();
  const look = { face: css('--stock'), dot: css('--cover'), bg: css('--cover'), mark: css('--mark'), from: -40 };
  const narrow = matchMedia('(max-width: 860px)');
  const still = reducedMotion();
  const rng = createRng();
  const rolls = new Rolls(() => rng.int(1, 6));
  const falling: Falling[] = [];
  let holding = false;
  let touched = false;
  let held = 0;
  let owed = 0;
  let tall = 14;
  let open = 0;
  let clock = 0;
  let shake = 0;

  const view = fitCanvas(el.stage, { onResize: () => paint() });
  view.canvas.setAttribute('role', 'img');
  view.canvas.setAttribute('aria-label', '兩顆骰子的點數和，從 2 到 12，每丟一次就往上疊一對');
  const big = fitCanvas(el.hand, { onResize: () => hand() });

  const paint = () => {
    view.clear();
    look.from = narrow.matches ? 26 : -40;
    drawMountain(view.ctx, view.width, view.height, rolls.piles, rolls.count - falling.length, falling, tall, open, look);
  };
  /** 手上那兩顆，永遠是剛丟出來的那一次 */
  const hand = () => {
    const { ctx: g, width: w, height: h } = big;
    big.clear();
    const s = Math.min(w * 0.4, h * 0.74);
    rolls.last.forEach((n, i) => {
      g.save();
      const j = shake * (still ? 0 : 1);
      g.translate(w * (i ? 0.73 : 0.27) + Math.sin(clock * 47 + i * 2) * 5 * j, h / 2 + Math.cos(clock * 39 + i) * 6 * j);
      g.rotate((i ? 0.1 : -0.13) + Math.sin(clock * 33 + i * 3) * 0.2 * j);
      drawDie(g, n, 0, 0, s, look.mark, '#3a1c4c');
      g.restore();
    });
  };

  const write = () => {
    el.count.textContent = rolls.count.toLocaleString('en-US');
    el.say.textContent = remark(rolls);
    el.clear.hidden = !rolls.count || !touched;
  };
  const roll = () => {
    if (rolls.count >= FULL) return;
    const pair = rolls.roll();
    const slot = rolls.piles.get(pair[0] + pair[1])!.length - 1;
    // 丟太快的時候不用每一對都演，直接疊上去
    if (!still && falling.length < 26) falling.push({ pair, slot, t: 0, spin: rng.next() * 2 - 1 });
    if (touched) sound.noise({ release: 0.03, gain: 0.13, filter: { type: 'bandpass', freq: 1500 + rng.next() * 1400, q: 2.5 }, id: 'dice', gap: 45 });
    write();
  };

  const loop = createLoop({
    element: el.stage,
    update(dt) {
      clock += dt;
      if (holding) {
        held += dt;
        // 第一下馬上有；越按越快，三秒後一秒四百次
        owed += dt * Math.min(6 * Math.exp(held * 1.45), 420);
      } else if (!touched && !still && rolls.count < 260) owed += dt * Math.min(5 + clock * 4, 26);
      while (owed >= 1) {
        owed--;
        roll();
      }
      shake = damp(shake, holding ? 1 : 0, 12, dt);
      for (let i = falling.length - 1; i >= 0; i--) if ((falling[i].t += dt / 0.42) >= 1) falling.splice(i, 1);
      tall = damp(tall, Math.max(rolls.tallest * 1.06, 14), 6, dt);
    },
    render() {
      paint();
      hand();
    },
  });
  if (still) for (let i = 0; i < 240; i++) roll();
  if (still) tall = rolls.tallest * 1.06;
  write();
  loop.start();

  const wake = () => {
    if (touched) return;
    touched = true;
    write();
  };
  const hold = (on: boolean) => {
    if (on === holding) return;
    holding = on;
    held = 0;
    el.hand.toggleAttribute('data-held', on);
    if (on) {
      wake();
      roll();
    }
  };
  onHoldButton(el.hand, { down: () => hold(true), up: () => hold(false), arrow: (d) => show(open ? Math.min(Math.max(open + d, 2), 12) : 7) });

  /** 攤開一疊：這個點數有哪幾種丟法 */
  const show = (sum: number) => {
    if (sum === open) return;
    open = sum;
    el.open.replaceChildren();
    if (!sum) return;
    const n = ways(sum);
    const text = document.createElement('p');
    text.innerHTML = `<b>${sum}</b> 有 ${n} 種丟法，每 36 次大約 ${n} 次。`;
    const row = document.createElement('div');
    for (const [a, b] of combos(sum)) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 64;
      const g = c.getContext('2d')!;
      drawDie(g, a, 32, 32, 54, look.face, look.dot);
      drawDie(g, b, 94, 32, 54, look.face, look.dot);
      row.append(c);
    }
    el.open.append(text, row);
  };
  const pile = (x: number) => SUMS[Math.min(Math.max(Math.floor(x / layout(view.width, view.height, tall).col), 0), 10)];
  view.canvas.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && !e.buttons && show(pile(view.point(e).x)));
  view.canvas.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && show(0));
  view.canvas.addEventListener('click', (e) => {
    wake();
    show(pile(view.point(e).x));
  });
  onPress(view.canvas, { point: view.point, down: () => hold(true), up: () => hold(false) });

  el.clear.addEventListener('click', () => {
    rolls.clear();
    falling.length = 0;
    sound.noise({ attack: 0.02, release: 0.5, gain: 0.3, filter: { type: 'bandpass', freq: 1800, to: 500, q: 0.8 }, id: 'pour' });
    write();
  });
  document.fonts?.addEventListener('loadingdone', paint);
  return { rolls, loop, hold, show };
}
