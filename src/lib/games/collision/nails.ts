/** 第二站：把每次碰撞釘成一根釘子。拖過去就一根一根釘，換條件就重釘 */
import { fitCanvas } from '../../kit/canvas';
import { clamp, reducedMotion } from '../../kit/juice';
import { createLoop } from '../../kit/loop';
import { sound } from '../../kit/sound';
import { drawNails, paintPlywood, type NailLayout } from './nailArt';
import { trace, type Trace, type World } from './PiCore';
import { onSlide } from './slide';
import { steady } from './steady';
import { FONT } from './yardArt';

export const WORLDS = {
  perfect: {},
  dull: { bounce: 0.9 },
  rough: { friction: 0.055 },
} satisfies Record<string, Omit<World, 'ratio'>>;
export type WorldId = keyof typeof WORLDS;

/** 換算成一句話 */
export function verdict(ratio: number, world: WorldId, result: Trace): string {
  const { hits, end } = result;
  if (world === 'dull') {
    if (end === 'stuck') return '撞不完。每次都少一點，最後兩塊一起黏在牆上，越撞越密。';
    return `${hits} 下。速度每撞一次少一成，線就越纏越裡面，跟圓周率沒關係了。`;
  }
  if (world === 'rough') return hits ? `${hits} 下就停在半路。速度一路被磨掉，釘子全掉進圓裡面。` : '還沒碰到就停了。';
  if (ratio === 1) return `${hits} 下。π × 1 大約 3.1，所以撞到第 ${hits} 下就沒了。`;
  const root = Math.sqrt(ratio);
  const times = `${ratio} 開根號是 ${+root.toFixed(1)}，π × ${+root.toFixed(1)} 大約 ${(Math.PI * root).toFixed(1)}`;
  if (Number.isInteger(Math.log10(root))) return `${hits} 下。${times}，剛好只是把小數點往後推。`;
  return `${hits} 下。${times}。π 還在裡面，只是認不出來了。`;
}

export interface NailUi {
  section: HTMLElement;
  /** 圓要畫在哪一格 */
  cell: HTMLElement;
  verdict: HTMLElement;
  ratios: HTMLInputElement[];
  worlds: HTMLInputElement[];
}

export function startNails(ui: NailUi) {
  let layout!: NailLayout;
  let wood!: HTMLCanvasElement;
  const view = fitCanvas(ui.section, {
    onResize() {
      build();
      loop.step(0);
    },
  });
  function build() {
    const outer = view.canvas.getBoundingClientRect();
    const cell = ui.cell.getBoundingClientRect();
    // 圓的左右留給直寫的字，下面留給示意圖
    const r = Math.min(cell.width / 2.3, cell.height / 2.92);
    layout = { w: view.width, h: view.height, cx: cell.left - outer.left + cell.width / 2, cy: cell.top - outer.top + r * 1.2, r };
    const seam = cell.right - outer.left + 26;
    wood = paintPlywood(view.width, view.height, view.canvas.width / view.canvas.clientWidth, seam < view.width - 200 ? [seam] : []);
  }
  build();

  let ratio = 100;
  let world: WorldId = 'perfect';
  let result = trace({ ratio });
  let at = 0;
  let target = result.hits;
  let knock = 0;
  let dragging = false;
  let rest = 0;
  /** 放著自己重釘的時候不出聲 */
  let quiet = false;
  /** 撞不完的那種：釘子已經擠成一點，數字還是要一直往上跳，不能停在一個像答案的數字 */
  const endless = () => result.end === 'stuck' && at >= result.hits;
  const count = () => Math.floor(at) + (endless() ? Math.floor((result.hits / 4.2) * (rest + rest * rest)) : 0);

  function change() {
    ratio = Number(ui.ratios.find((input) => input.checked)!.value);
    world = ui.worlds.find((input) => input.checked)!.value as WorldId;
    // 撞不完的那種，釘到擠成一點就好
    result = trace({ ratio, ...WORLDS[world] }, 6000, 0.012);
    at = 0;
    target = result.hits;
    rest = 0;
    quiet = false;
    ui.verdict.textContent = verdict(ratio, world, result);
    if (reducedMotion()) at = target;
    loop.step(0);
  }

  function update(dt: number) {
    knock = Math.max(0, knock - dt * 7);
    const before = Math.floor(at);
    if (dragging) at += clamp(target - at, -1, 1) * Math.min(1, dt * 60) * Math.max(1, Math.abs(target - at) * 0.3);
    else if (at < target) at = Math.min(target, at + dt * clamp(result.hits / 4.2, 2.4, 600));
    else if ((rest += dt) > 7 && !reducedMotion()) {
      // 放著不管就重釘一次
      at = 0;
      rest = 0;
      quiet = true;
    }
    if (endless()) knock = 0.5 + Math.random() * 0.5;
    const now = Math.floor(at);
    if (now > before) {
      knock = 1;
      if (quiet) return;
      const p = result.points[now];
      const pan = clamp(p.x * 0.5 - 0.2, -0.8, 0.8);
      sound.thud({ freq: 210 + p.y * 40, gain: 0.16, release: 0.07, pan, id: 'nail', gap: 34 });
      sound.tone({ freq: 1500 + (now % 2) * 260, type: 'triangle', attack: 0.001, release: 0.045, gain: 0.07, pan, id: 'nail-ring', gap: 34 });
    }
  }

  const loop = createLoop({
    // 用圓那一格判斷，不用整個區塊：區塊上緣剛好貼著第一屏的底，瀏覽器會當成看得到
    element: ui.cell,
    update,
    render: steady(view.ctx, () => {
      view.ctx.drawImage(wood, 0, 0, view.width, view.height);
      drawNails(view.ctx, layout, { trace: result, at, knock, ratio, count: count(), endless: endless(), still: reducedMotion(), ...FONT });
    }),
  });

  // 釘子由左往右釘，所以手指的左右就是進度
  const nearest = (x: number) => {
    const want = (x - layout.cx) / layout.r;
    let best = 0;
    result.points.forEach((p, i) => {
      if (Math.abs(p.x - want) < Math.abs(result.points[best].x - want)) best = i;
    });
    return best;
  };
  onSlide(view.canvas, {
    point: view.point,
    start(p) {
      if (Math.hypot(p.x - layout.cx, p.y - layout.cy) > layout.r * 1.08) return false;
      dragging = true;
      quiet = false;
      target = nearest(p.x);
      return true;
    },
    move: (p) => (target = nearest(p.x)),
    end() {
      dragging = false;
      target = result.hits;
      rest = 0;
    },
  });
  view.canvas.addEventListener('pointermove', (event) => {
    const p = view.point(event);
    view.canvas.style.cursor = Math.hypot(p.x - layout.cx, p.y - layout.cy) < layout.r * 1.08 ? 'ew-resize' : '';
  });
  for (const input of [...ui.ratios, ...ui.worlds]) input.addEventListener('change', change);

  change();
  loop.start();
  document.fonts.ready.then(() => {
    build();
    loop.step(0);
  });
  return { loop, change, get state() { return { at, target, hits: result.hits, end: result.end, count: count() }; } };
}
