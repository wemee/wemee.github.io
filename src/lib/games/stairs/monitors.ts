/**
 * 管理室的四台監視器：用舊版規則同時跑四個人，猜哪一台是強化學習 AI，再當場各跑一百局。
 * 舊規則與模型一行沒動，成績是現場算的，不是寫死的。
 */
import { createLoop, fitCanvas, lerp, type FittedCanvas } from '@/lib/kit';
import { StairsWeightsAgent } from '@/lib/ai/agents/StairsWeightsAgent';
import { StairsGameCore, type StairsGameState } from '../StairsGameCore';
import { createLegacyPlayer, legacyRun, median, type LegacyPlayer } from './legacy';
import { Pen } from './paint/pen';
import { you } from './paint/people';

/** 從左到右、上到下。順序每次打亂 */
const PLAYERS: LegacyPlayer[] = ['model', 'rules', 'random', 'still'];
export const NAMES: Record<LegacyPlayer, string> = {
  model: '強化學習 AI',
  rules: '寫死規則的 AI',
  random: '亂按',
  still: '沒有人在按',
};
const ROUNDS = 100;
/** 橫軸到幾秒 */
const SPAN = 10;

interface Screen {
  kind: LegacyPlayer;
  view: FittedCanvas;
  core: StairsGameCore;
  act: (state: StairsGameState) => 'left' | 'right' | 'none';
  before: StairsGameState;
  now: StairsGameState;
  stride: number;
  face: number;
  steps: number;
  /** 出局之後雜訊還要閃幾步 */
  snow: number;
}

export function mountMonitors(root: HTMLElement) {
  const agent = new StairsWeightsAgent();
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-monitor]')];
  const order = PLAYERS.slice().sort(() => Math.random() - 0.5);
  let screens: Screen[] = [];
  let answered = false;

  const restart = (screen: Screen) => {
    screen.core.setSeed(Math.floor(Math.random() * 1e6));
    screen.now = screen.before = screen.core.reset();
    screen.act = createLegacyPlayer(screen.kind, agent);
    screen.steps = 0;
  };

  const loop = createLoop({
    element: root,
    update() {
      for (const screen of screens) {
        if (screen.snow > 0) {
          if (--screen.snow === 0) restart(screen);
          continue;
        }
        const action = screen.act(screen.now);
        screen.before = screen.now;
        screen.now = screen.core.step(action).observation;
        screen.steps++;
        if (action !== 'none') {
          screen.face = action === 'left' ? -1 : 1;
          screen.stride += 0.4;
        }
        if (screen.now.gameOver) screen.snow = 48;
      }
    },
    render(alpha) {
      screens.forEach((screen, i) => paint(screen, alpha, i));
    },
  });

  const begin = async () => {
    await agent.load();
    screens = buttons.map((button, i) => {
      const core = new StairsGameCore();
      const screen = { kind: order[i], view: fitCanvas(button.querySelector<HTMLElement>('[data-screen]')!, { world: { width: 400, height: 600 } }), core, stride: 0, face: 1, snow: 0 } as Screen;
      restart(screen);
      return screen;
    });
    loop.start();
  };
  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      begin().catch(() => (root.querySelector('[data-verdict]')!.textContent = '監視器沒訊號，重新整理看看。'));
    },
    { rootMargin: '400px' },
  );
  near.observe(root);

  const answer = async (picked: number) => {
    if (answered || !screens.length) return;
    answered = true;
    root.classList.add('answered');
    buttons.forEach((button, i) => {
      button.querySelector('[data-label]')!.textContent = NAMES[order[i]];
      button.setAttribute('aria-label', `${i + 1} 號監視器：${NAMES[order[i]]}`);
      button.classList.toggle('model', order[i] === 'model');
      button.classList.toggle('picked', i === picked);
    });
    const right = order[picked] === 'model';
    root.querySelector('[data-verdict]')!.textContent = right ? '對，就是它。不過你怎麼看出來的？' : `那台是「${NAMES[order[picked]]}」。練過的在 ${order.indexOf('model') + 1} 號。`;
    const table = root.querySelector<HTMLElement>('[data-table]')!;
    table.hidden = false;
    await race(table, agent);
  };
  buttons.forEach((button, i) => button.addEventListener('click', () => void answer(i)));

  return { loop, answer, order };
}

/** 各跑一百局，邊跑邊把每一局畫成一根線 */
async function race(table: HTMLElement, agent: StairsWeightsAgent) {
  const rows = PLAYERS.map((kind) => {
    const row = table.querySelector<HTMLElement>(`[data-row="${kind}"]`)!;
    return { kind, lines: row.querySelector('[data-lines]')!, middle: row.querySelector<HTMLElement>('[data-middle]')!, value: row.querySelector('[data-value]')!, seconds: [] as number[] };
  });
  let slice = performance.now();
  for (let i = 0; i < ROUNDS; i++) {
    for (const row of rows) {
      const seconds = legacyRun(row.kind, agent, 1000 + i * 37);
      row.seconds.push(seconds);
      const line = document.createElement('i');
      line.style.left = `${Math.min(seconds / SPAN, 1) * 100}%`;
      row.lines.append(line);
      const m = median(row.seconds);
      row.middle.style.left = `${Math.min(m / SPAN, 1) * 100}%`;
      row.value.textContent = `${m.toFixed(1)} 秒`;
      if (performance.now() - slice > 10) {
        await new Promise(requestAnimationFrame);
        slice = performance.now();
      }
    }
    table.querySelector('[data-count]')!.textContent = String(i + 1);
  }
  table.classList.add('done');
}

/** 黑白監視器的畫面。顏色由 CSS 的 filter 去掉，這裡只管明暗 */
function paint(screen: Screen, alpha: number, index: number) {
  const { view, now, before } = screen;
  const g = view.ctx;
  const p = new Pen(g);
  const { x, y, width, height } = view.bounds;
  p.box(x, y, width, height, '#5c6b62');
  if (screen.snow > 0) {
    for (let i = 0; i < 260; i++) p.box(Math.random() * 400, Math.random() * 600, 8 + Math.random() * 60, 3, Math.random() > 0.5 ? '#dfe8e2' : '#26302b');
    p.box(90, 262, 220, 68, '#101512').text(`${(screen.steps / 60).toFixed(1)} 秒`, 200, 298, 40, '#eef5f0');
    return;
  }
  // 背景的樓梯間，跟著一起捲
  const scroll = (screen.steps * 1.4) % 200;
  for (let i = -1; i < 4; i++) {
    const top = i * 200 - scroll;
    p.box(0, top, 400, 7, '#4a5850').box(300, top + 46, 58, 70, '#7d8d83').box(306, top + 52, 46, 58, '#39443e').box(40, top + 40, 66, 160, '#4f5e55');
  }
  for (const [i, stair] of now.stairs.entries()) {
    if (stair.broken) continue;
    const old = before.stairs.length === now.stairs.length ? before.stairs[i] : stair;
    const [sx, sy] = [Math.abs(old.x - stair.x) < 20 ? lerp(old.x, stair.x, alpha) : stair.x, Math.abs(old.y - stair.y) < 20 ? lerp(old.y, stair.y, alpha) : stair.y];
    p.box(sx - 3, sy - 3, stair.width + 6, 18, '#141a17', 3).box(sx, sy, stair.width, 12, { normal: '#e6efe9', bounce: '#c5d2ca', fragile: '#94a39a', moving: '#d2ddd6' }[stair.type], 2);
    if (stair.type === 'fragile') p.line('#39443e', 3, sx + stair.width * 0.3, sy, sx + stair.width * 0.38, sy + 7, sx + stair.width * 0.5, sy + 2, sx + stair.width * 0.6, sy + 12);
    if (stair.type === 'bounce') for (let k = 8; k < stair.width - 6; k += 12) p.line('#39443e', 2.4, sx + k, sy + 10, sx + k + 4, sy + 3, sx + k + 8, sy + 10);
    if (stair.type === 'moving') p.line('#39443e', 2.6, sx + 14, sy + 2, sx + 8, sy + 6, sx + 14, sy + 10).line('#39443e', 2.6, sx + stair.width - 14, sy + 2, sx + stair.width - 8, sy + 6, sx + stair.width - 14, sy + 10);
  }
  const { player } = now;
  const running = Math.abs(player.vx) > 1;
  p.at(lerp(before.player.x, player.x, alpha), lerp(before.player.y, player.y, alpha) + 16, () => you(p, { mood: player.onStair ? (running ? 'run' : 'stand') : 'fall', face: screen.face, stride: screen.stride, swing: 0.3, squash: 1, bag: false, t: screen.steps / 60 }), { scale: 1.35 });
  for (let i = 0; i < 20; i++) p.poly('#101512', i * 20, 0, i * 20 + 20, 0, i * 20 + 10, 22);
  p.text(`CAM ${index + 1}`, 16, 44, 24, '#f4fbf6', { align: 'left' }).text(`${(screen.steps / 60).toFixed(1)}`, 384, 44, 24, '#f4fbf6', { align: 'right' });
}
