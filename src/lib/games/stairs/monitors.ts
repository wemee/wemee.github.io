/**
 * 管理室的四台監視器：同一款遊戲同時跑四個人，猜哪一台是強化學習練出來的，再當場各跑幾十局。
 * 成績是現場算的，不是寫死的。
 */
import { createLoop, fitCanvas, lerp, type FittedCanvas } from '@/lib/kit';
import { BODY, GAP, ROOF_Y, boardX, createBuilding, randomNo, storeyName, storeyOf } from './building';
import { FIELD, StairwellCore } from './StairwellCore';
import { loadBrain, type Brain } from './learner';
import { Pen } from './paint/pen';
import { you } from './paint/people';
import { board, ceiling } from './paint/things';
import { createPilot, median, type Pilot, type Player } from './players';

/** 從左到右、上到下。順序每次打亂 */
const PLAYERS: Player[] = ['model', 'rules', 'random', 'still'];
export const NAMES: Record<Player, string> = {
  model: '強化學習 AI',
  rules: '規則 AI',
  random: '亂按',
  still: '沒有人在按',
};
const ROUNDS = 30;
/** 橫軸到幾秒，也是一局最多跑多久 */
const SPAN = 180;

interface Screen {
  kind: Player;
  view: FittedCanvas;
  core: StairwellCore;
  pilot: Pilot;
  before: { x: number; y: number; cam: number };
  stride: number;
  face: number;
  /** 出局之後雜訊還要閃幾步 */
  snow: number;
}

export function mountMonitors(root: HTMLElement) {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-monitor]')];
  const order = PLAYERS.slice().sort(() => Math.random() - 0.5);
  let brain: Brain;
  let screens: Screen[] = [];
  let answered = false;

  const keep = ({ core }: Pick<Screen, 'core'>) => ({ x: core.you.x, y: core.you.y, cam: core.cam });
  const enter = (kind: Player) => {
    const core = new StairwellCore(createBuilding(randomNo()));
    return { core, pilot: createPilot(kind, core, brain), before: keep({ core }) };
  };

  const loop = createLoop({
    element: root,
    update() {
      for (const screen of screens) {
        if (screen.snow > 0) {
          if (--screen.snow === 0) Object.assign(screen, enter(screen.kind));
          continue;
        }
        const { core } = screen;
        const dir = screen.pilot.next();
        screen.before = keep(screen);
        core.step(dir);
        if (dir) screen.face = dir;
        screen.stride += Math.abs(core.you.vx) * 0.085;
        if (core.you.dead) screen.snow = 48;
      }
    },
    render(alpha) {
      screens.forEach((screen, i) => paint(screen, alpha, i));
    },
  });

  const begin = async () => {
    brain = await loadBrain();
    screens = buttons.map((button, i) => ({
      kind: order[i],
      view: fitCanvas(button.querySelector<HTMLElement>('[data-screen]')!, { world: { width: 400, height: FIELD } }),
      stride: 0,
      face: 1,
      snow: 0,
      ...enter(order[i]),
    }));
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
    const near = order[picked] === 'rules' ? '很接近，那台是規則 AI，路是算出來的。' : `那台是「${NAMES[order[picked]]}」。`;
    root.querySelector('[data-verdict]')!.textContent = right ? '對，就是它。沒有人教過它怎麼走。' : `${near}練過的在 ${order.indexOf('model') + 1} 號。`;
    const table = root.querySelector<HTMLElement>('[data-table]')!;
    table.hidden = false;
    await race(table, brain);
  };
  buttons.forEach((button, i) => button.addEventListener('click', () => void answer(i)));

  return { loop, answer, order };
}

/** 各跑幾十局，邊跑邊把每一局畫成一根線。四個人每一輪走的是同一棟樓 */
async function race(table: HTMLElement, brain: Brain) {
  const rows = PLAYERS.map((kind) => {
    const row = table.querySelector<HTMLElement>(`[data-row="${kind}"]`)!;
    return { kind, lines: row.querySelector('[data-lines]')!, middle: row.querySelector<HTMLElement>('[data-middle]')!, value: row.querySelector('[data-value]')!, seconds: [] as number[] };
  });
  let slice = performance.now();
  for (let i = 0; i < ROUNDS; i++) {
    const building = createBuilding(10000 + i * 449);
    for (const row of rows) {
      const core = new StairwellCore(building);
      const pilot = createPilot(row.kind, core, brain);
      while (!core.you.dead && core.t < SPAN * 60) {
        core.step(pilot.next());
        // 強的那兩個一局要跑一萬步，中間要把畫面讓出來
        if (core.t % 60 === 0 && performance.now() - slice > 10) {
          await new Promise(requestAnimationFrame);
          slice = performance.now();
        }
      }
      const seconds = core.t / 60;
      row.seconds.push(seconds);
      const line = document.createElement('i');
      line.style.left = `${(seconds / SPAN) * 100}%`;
      row.lines.append(line);
      const m = median(row.seconds);
      row.middle.style.left = `${(m / SPAN) * 100}%`;
      row.value.textContent = m >= SPAN ? '3 分鐘' : `${m.toFixed(0)} 秒`;
      row.value.classList.toggle('full', m >= SPAN);
    }
    table.querySelector('[data-count]')!.textContent = String(i + 1);
  }
  table.classList.add('done');
}

/** 黑白監視器的畫面。顏色由 CSS 的 filter 去掉，這裡只管明暗。四台都畫同一個人，才不會一眼看穿 */
function paint(screen: Screen, alpha: number, index: number) {
  const { view, core, before } = screen;
  const g = view.ctx;
  const p = new Pen(g);
  const { x, y, width, height } = view.bounds;
  p.box(x, y, width, height, '#5c6b62');
  if (screen.snow > 0) {
    for (let i = 0; i < 260; i++) p.box(Math.random() * 400, Math.random() * 600, 8 + Math.random() * 60, 3, Math.random() > 0.5 ? '#dfe8e2' : '#26302b');
    p.box(90, 262, 220, 68, '#101512').text(`${(core.t / 60).toFixed(0)} 秒`, 200, 298, 40, '#eef5f0');
    return;
  }
  const { building, t } = core;
  const runner = core.you;
  const cam = lerp(before.cam, core.cam, alpha);
  const now = t - 1 + alpha;
  g.save();
  g.translate(0, -cam);
  // 背景的樓梯間，跟著一起捲
  for (let i = Math.floor(cam / 200); i * 200 < cam + FIELD; i++) {
    const top = i * 200;
    p.box(0, top, 400, 7, '#4a5850').box(300, top + 46, 58, 70, '#7d8d83').box(306, top + 52, 46, 58, '#39443e').box(40, top + 40, 66, 160, '#4f5e55');
  }
  const first = Math.max(0, Math.floor((cam - ROOF_Y) / GAP));
  for (let row = first; row <= first + 9; row++) {
    for (const b of building.row(row)) {
      if (b.kind === 'box' && runner.gone.includes(b)) continue;
      board(p, b, boardX(b, now), now, runner.on === b && b.kind === 'box' ? 1 - runner.box / 24 : 0);
    }
  }
  const mood = runner.on ? (Math.abs(runner.vx) > 0.7 ? 'run' : 'stand') : runner.vy < 0 ? 'rise' : 'fall';
  p.at(lerp(before.x, runner.x, alpha), lerp(before.y, runner.y, alpha), () => you(p, { mood, face: screen.face, stride: screen.stride, swing: 0.3, squash: 1, bag: true, t: t / 60 }), {
    scale: 1.25,
    alpha: runner.safe > 0 && Math.floor(runner.safe / 5) % 2 === 1 ? 0.4 : 1,
  });
  ceiling(p, cam + building.sag(now), cam - 20, now, building.rumble(now));
  g.restore();
  const label = '#f4fbf6';
  p.box(0, FIELD - BODY, 400, BODY, 'rgba(16,21,18,.72)').text(`CAM ${index + 1}`, 14, FIELD - 21, 23, label, { align: 'left' });
  p.text(`${storeyName(storeyOf(runner.deepest))}　${Math.floor(t / 60)} 秒`, 386, FIELD - 21, 23, label, { align: 'right' });
}
