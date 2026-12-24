import { clamp, createLoop, damp, fitCanvas, reducedMotion, sound } from '@/lib/kit';
import { HAND } from '../paper/pen';
import { num } from '../paper/plot';
import { tap } from '../paper/sounds';
import { onHoldButton, onPress } from './press';
import { WHO, ZOOM_MAX, drawFlat, slopeAt, spanOf, zoomRate, type FlatState, type FlatType } from './flat';

const PRINT = "'Huninn', 'PingFang TC', sans-serif";
/** 沒人碰的時候輪流站在這幾個地方 */
const SPOTS = [1.9, -2.2, 3.6, -0.6];

/** 260000 → 26 萬 */
export const times = (z: number) => (z >= 10000 ? `${num(z / 10000, z < 100000 ? 1 : 0)} 萬` : Math.round(z).toLocaleString('en-US'));

export function mountFlat(stage: HTMLElement, button: HTMLButtonElement, live: HTMLElement) {
  const styles = getComputedStyle(stage);
  const css = (name: string) => styles.getPropertyValue(name).trim();
  const look = { sky: css('--cover'), ground: css('--stock'), mark: css('--mark') };
  const still = reducedMotion();
  const s: FlatState = { x: SPOTS[0], zoom: 1, step: 0 };
  let to = s.x;
  let holding = false;
  let touched = false;
  let clock = 0;
  let spot = 0;
  let spoke = -1;

  const view = fitCanvas(stage, { onResize: () => paint() });
  view.canvas.setAttribute('role', 'img');
  view.canvas.setAttribute('aria-label', '一座山的剖面。按住就一直放大，會看到山坡上站了一個人，他覺得腳下是平的');

  const words = (): FlatType[] => {
    const { width: w, height: h } = view;
    const small = w < 600;
    const pad = small ? 16 : Math.max(w * 0.03, 28);
    const size = small ? w * 0.29 : Math.min(w * 0.205, h * 0.37);
    const q = small ? 29 : Math.min(w * 0.034, 46);
    const far = s.zoom < 2.5;
    const lines = far ? ['再彎的線，', '一直放大會變成什麼？'] : [`放大 ${times(s.zoom)} 倍`, `斜率 ${num(slopeAt(s.x))}`];
    return [
      { text: '微積分', x: pad - size * 0.04, y: small ? h - 128 : h - size * 0.2, size, font: PRINT, bold: 0.022 },
      ...lines.map((text, i) => ({ text, x: pad, y: (small ? 24 : 40) + q * (1 + i * 1.32), size: q, font: HAND })),
    ];
  };
  const paint = () => drawFlat(view.ctx, view.width, view.height, s, look, words());

  const limit = () => spanOf(view.width) / 2 - 0.5;
  const walk = (x: number) => (to = clamp(x, -limit(), limit()));
  const wake = () => {
    if (touched) return;
    touched = true;
    stage.dataset.touched = '';
  };
  const hold = (on: boolean) => {
    if (on === holding) return;
    holding = on;
    button.toggleAttribute('data-held', on);
    if (on) tap();
    else live.textContent = `放大 ${times(s.zoom)} 倍，斜率 ${num(slopeAt(s.x))}`;
  };

  const loop = createLoop({
    element: stage,
    update(dt) {
      clock += dt;
      if (!touched && !still) {
        // 示範：站好、放大到他說話、退回來、換個地方
        const phase = clock % 7.5;
        holding = phase > 1.1 && phase < 5.2 && s.zoom < WHO[0].zoom * 1.25;
        if (phase < dt * 1.5) to = SPOTS[spot++ % SPOTS.length];
      }
      const before = s.x;
      // 放大之後走一步只是一點點，斜率也就不會變：這正是重點
      s.x = damp(s.x, to, 9, dt);
      const went = Math.abs(s.x - before) * s.zoom;
      s.step = (s.step + Math.min(went * 0.9, dt * 3.2)) % 1;
      if (holding && Math.abs(to - s.x) < 0.25) s.zoom = Math.min(s.zoom * Math.exp(zoomRate(s.zoom) * dt), ZOOM_MAX);
      else if (!holding) {
        const waiting = !touched && clock % 7.5 < 5.2 && clock % 7.5 > 1.1;
        if (!waiting) s.zoom = Math.max(Math.exp(Math.log(s.zoom) * Math.exp(-3.4 * dt)) - dt * 0.02, 1);
      }
      const now = WHO.findIndex((c) => Math.abs(Math.log(s.zoom / c.zoom)) < 0.5);
      if (now !== spoke && now >= 0 && touched) sound.tone({ freq: [330, 620, 990][now], to: [250, 500, 930][now], type: 'triangle', release: 0.16, gain: 0.2 });
      spoke = now;
    },
    render: paint,
  });
  if (still) {
    s.zoom = WHO[0].zoom;
    paint();
  }
  loop.start();

  const unit = () => view.width / spanOf(view.width);
  const at = (sx: number) => (sx - view.width / 2) / unit();
  onPress(view.canvas, {
    point: view.point,
    down(p) {
      wake();
      if (s.zoom < 2) walk(at(p.x));
      hold(true);
    },
    move: (dx) => walk(to + dx / unit() / s.zoom),
    up: () => hold(false),
  });
  // 滑鼠移到哪，人就走到哪（還沒放大的時候）
  view.canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons || s.zoom > 2) return;
    wake();
    walk(at(view.point(e).x));
  });
  onHoldButton(button, {
    down() {
      wake();
      hold(true);
    },
    up: () => hold(false),
    arrow(dir) {
      wake();
      walk(to + (dir * 0.25) / s.zoom);
    },
  });
  document.fonts?.addEventListener('loadingdone', paint);
  return { state: s, hold, walk, wake, loop };
}
