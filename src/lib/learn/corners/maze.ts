/**
 * 迷宮：線的盡頭。波走到這裡就變成水，拉得多用力就淹多少（能量是拉開的平方）。
 * 淹滿了會自己重挖一座，換下一種挖法；挖法和水的顏色都直接用 /maze/ 那一套。
 */
import { CREW } from '@/lib/maze/crew';
import { startDig, type Job } from '@/lib/maze/diggers';
import { E, pour, S, W, type Flow, type Maze } from '@/lib/maze/maze';
import { SOILS, wetColor } from '@/lib/maze/soils';
import { createRng } from '@/lib/kit/rng';
import { grow, layer, trace, type Corner, type Moment, type Room } from './corner';

const { soil, ink, dug, top } = SOILS[0];
const FONT = "'Chiron GoRound TC', 'Huninn', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
/** 拉到底放一次，淹掉幾成 */
export const PER_PULL = 0.34;
const YARN = '#e2321f';

export interface Grid { x: number; y: number; cell: number; cols: number; rows: number; /** 水從哪一格進來 */ door: number }

export function grid(room: Room): Grid {
  const { w, h, tall, mid } = room;
  const cell = Math.round(11 * Math.sqrt(grow(room)));
  if (tall) {
    const cols = Math.floor((w - 128 - 12) / cell);
    const rows = Math.floor((h - 20) / cell);
    const x = w - 12 - cols * cell;
    return { x, y: h - 8 - rows * cell, cell, cols, rows, door: Math.floor((mid - x) / cell) };
  }
  const cols = Math.floor((w - 32) / cell);
  const rows = Math.floor((h - 88 - 46) / cell);
  const y = 88;
  return { x: w - 12 - cols * cell, y, cell, cols, rows, door: Math.floor((mid - y) / cell) * cols };
}

/** 照水流到的先後排好的格子 */
export function order(flow: Flow): number[] {
  return Array.from(flow.dist, (d, c) => [d, c] as const).filter(([d]) => d >= 0).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
}

export default function maze(): Corner {
  let at: Grid;
  let room: Room;
  let ground: ReturnType<typeof layer>;
  let dry: ReturnType<typeof layer>;
  let wet: ReturnType<typeof layer>;
  let shade: ReturnType<typeof layer>;
  let job: Job;
  let flow: Flow;
  let line: number[] = [];
  /** 該淹的、已經畫出來的，單位是格 */
  let level = 0;
  let shown = 0;
  let turn = -1;
  let full = 0;
  let state: 'dig' | 'open' | 'full' = 'open';
  const rng = createRng(20261224);

  const channels = (m: Maze) => {
    const path = new Path2D();
    const { x, y, cell } = at;
    const pad = cell * 0.17;
    const bore = cell - pad * 2;
    for (let c = 0; c < m.cells.length; c++) {
      if (!m.cells[c]) continue;
      const cx = x + (c % m.w) * cell + pad;
      const cy = y + Math.floor(c / m.w) * cell + pad;
      path.rect(cx, cy, bore + (m.cells[c] & E ? pad * 2 : 0), bore);
      if (m.cells[c] & S) path.rect(cx, cy, bore, bore + pad * 2);
    }
    const [dx, dy] = [x + (at.door % m.w) * cell + pad, y + Math.floor(at.door / m.w) * cell + pad];
    if (room.tall) path.rect(dx, -4, bore, dy + 4 + bore);
    else path.rect(-4, dy, dx + 4 + bore, bore);
    return path;
  };

  /** 挖開的槽：左上有影子，右下的邊緣反光 */
  const carve = () => {
    const path = channels(job.dig.maze);
    const g = dry.g;
    g.clearRect(0, 0, room.w, room.h);
    g.save();
    g.translate(0.9, 1.3);
    g.fillStyle = '#f3a57f';
    g.fill(path);
    g.restore();
    g.fillStyle = dug;
    g.fill(path);
    const s = shade.g;
    s.clearRect(0, 0, room.w, room.h);
    s.save();
    s.fillStyle = 'rgb(66 14 6 / .55)';
    s.fill(path);
    s.globalCompositeOperation = 'destination-out';
    s.fillStyle = '#000';
    s.translate(1.5, 2.3);
    s.fill(path);
    s.restore();
  };

  const settle = () => {
    flow = pour(job.dig.maze, at.door);
    line = order(flow);
    state = 'open';
  };
  const next = (instant: boolean) => {
    turn = (turn + 1) % CREW.length;
    job = startDig(CREW[turn].id, at.cols, at.rows, { rng });
    level = shown = full = 0;
    wet.g.clearRect(0, 0, room.w, room.h);
    if (instant) job.advance(Infinity);
    carve();
    if (instant) settle();
    else state = 'dig';
  };

  const wetten = (c: number) => {
    const { cell, x, y } = at;
    const pad = cell * 0.17;
    const g = wet.g;
    const cx = x + (c % at.cols) * cell;
    const cy = y + Math.floor(c / at.cols) * cell;
    g.fillStyle = wetColor(soil, flow.dist[c], flow.reach);
    g.fillRect(cx + pad, cy + pad, cell - pad * 2, cell - pad * 2);
    // 接到水來的那一格
    const from = flow.from[c];
    if (from === E) g.fillRect(cx + cell - pad - 0.5, cy + pad, pad * 2 + 1, cell - pad * 2);
    else if (from === W) g.fillRect(cx - pad - 0.5, cy + pad, pad * 2 + 1, cell - pad * 2);
    else if (from === S) g.fillRect(cx + pad, cy + cell - pad - 0.5, cell - pad * 2, pad * 2 + 1);
    else if (from) g.fillRect(cx + pad, cy - pad - 0.5, cell - pad * 2, pad * 2 + 1);
    else if (room.tall) g.fillRect(cx + pad, -4, cell - pad * 2, cy + pad + 4);
    else g.fillRect(-4, cy + pad, cx + pad + 4, cell - pad * 2);
  };

  return {
    fit(next_) {
      const keep = at ? level / Math.max(1, line.length) : 0;
      room = next_;
      at = grid(room);
      dry = layer(room);
      wet = layer(room);
      shade = layer(room);
      ground = layer(room, (g) => {
        g.fillStyle = top;
        g.fillRect(0, 0, room.w, room.h);
        const speck = createRng(5);
        for (let i = 0; i < (room.w * room.h) / 22; i++) {
          g.fillStyle = speck.chance(0.5) ? 'rgb(120 40 20 / .1)' : 'rgb(255 214 180 / .13)';
          g.fillRect(speck.next() * room.w, speck.next() * room.h, 1.6, 1.6);
        }
      });
      if (turn >= 0) turn--;
      next(true);
      level = keep * line.length;
    },

    draw(m: Moment) {
      const { g, w, h, tall, dt } = m;
      if (state === 'dig') {
        const slow = m.calm ? Infinity : Math.max(1, Math.round((CREW[turn].id === 'aldous' ? 5200 : 1500) * dt));
        if (job.advance(slow)) settle();
        carve();
      }
      level = Math.min(line.length, level + m.water * PER_PULL * line.length);
      if (state === 'open') {
        // 水頭有自己的速度，一口氣倒很多也要流一下
        const goal = Math.min(level, shown + Math.max(40, (level - shown) * 5) * dt);
        for (let i = Math.floor(shown); i < Math.floor(goal); i++) wetten(line[i]);
        shown = goal;
        if (shown >= line.length - 0.5) state = 'full';
      } else if (state === 'full' && (full += dt) > 1.9) next(m.calm);

      g.drawImage(ground.canvas, 0, 0, w, h);
      g.drawImage(dry.canvas, 0, 0, w, h);
      g.drawImage(wet.canvas, 0, 0, w, h);
      if (state !== 'dig' && level - shown > 0.6) {
        // 水頭的泡沫
        g.fillStyle = '#fbfff2';
        for (let i = Math.max(0, Math.floor(shown) - 7); i < shown - 0.5; i++) {
          const c = line[i];
          g.beginPath();
          g.arc(at.x + ((c % at.cols) + 0.5) * at.cell, at.y + (Math.floor(c / at.cols) + 0.5) * at.cell, at.cell * 0.28, 0, 7);
          g.fill();
        }
      }
      g.drawImage(shade.canvas, 0, 0, w, h);
      if (state === 'full') {
        g.fillStyle = `rgb(251 255 242 / ${0.5 * Math.max(0, 1 - full * 1.6)})`;
        g.fillRect(at.x, at.y, at.cols * at.cell, at.rows * at.cell);
      }

      // 線頭塞進水道口
      const doorway = tall ? 13 / h : at.x / w;
      g.strokeStyle = YARN;
      g.lineCap = 'round';
      g.lineWidth = 3;
      g.beginPath();
      trace(g, { ...m, u: (t) => m.u(t) * Math.max(0, 1 - t / doorway) }, 0, doorway, 2);
      g.stroke();

      g.fillStyle = ink;
      const share = Math.round((shown / Math.max(1, line.length)) * 100);
      const says = state === 'dig' ? '重挖一座' : state === 'full' ? '滿了' : `淹了 ${share}%`;
      if (tall) {
        g.font = `700 14px ${FONT}`;
        g.fillText(says, 17, h - 22);
        return;
      }
      g.font = `700 14px ${FONT}`;
      // 最長的名字有七個字，窄的時候和水量排不進同一行
      const stack = w < 215;
      g.fillText(CREW[turn].name, at.x, h - (stack ? 30 : 18));
      g.textAlign = stack ? 'left' : 'right';
      g.fillText(says, stack ? at.x : w - 13, h - (stack ? 12 : 18));
      g.textAlign = 'left';
    },
  };
}
