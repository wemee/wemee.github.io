/** 上色的畫面：賽跑和兩排燈。拿到什麼畫什麼，不記狀態 */
import { clamp } from '@/lib/kit';
import { NIGHT, backdrop, box, dot, lamp, person, text, type G, type Scene } from '../night';
import { END } from '../numbers';
import { BACK, UPSET, WIDEST, score, teamOf } from './race';
import { LENGTH, twins, type Round } from './rows';

/** 藍和黃：哪一種色覺都分得開。紅色在這條路上是「破掉」，不拿來當隊色 */
export const BLUE = '#5fb8ff';
export const TEAM = { 1: NIGHT.yellow, 3: BLUE } as const;
const TAIL: Record<number, string> = { 1: NIGHT.yellow, 3: BLUE, 7: NIGHT.cream, 9: NIGHT.red };

export interface RaceView {
  /** 走到幾號，可以有小數 */
  pos: number;
  bet: 1 | 3 | null;
  /** 0～1，超前那一段鏡頭推多近 */
  focus: number;
  /** 超前那一下的閃光，1 → 0 */
  flash: number;
  running: boolean;
  /** 每秒走幾號 */
  speed: number;
  now: number;
}

/** 矮的手機要多讓一點給下面的按鈕 */
const floor = (s: Scene) => Math.min(s.ground, s.h - 224);

export function paintRace(g: G, s: Scene, v: RaceView) {
  const ground = floor(s);
  const n = Math.floor(v.pos);
  backdrop(g, s, v.pos * s.step, ground);

  g.save();
  const zoom = 1 + 0.15 * v.focus;
  g.translate(s.px, ground);
  g.scale(zoom, zoom);
  g.translate(-s.px, -ground);
  const first = Math.max(1, Math.floor(v.pos - s.px / s.step) - 1);
  const last = Math.ceil(v.pos + (s.w - s.px) / s.step) + 1;
  for (let i = first; i <= last; i++) {
    const x = s.px + (i - v.pos) * s.step;
    const team = teamOf(i), lit = i <= n;
    const color = team ? TEAM[team] : NIGHT.cream;
    if (team || i === 2) lamp(g, x, ground, { size: s.u * (i === UPSET ? 0.95 : 0.85), color, glow: lit ? (team ? 1 : 0.35) : 0, spread: 40 });
    text(g, i, x, ground + 18, i > 9999 ? 17 : 20, team && lit ? color : NIGHT.dim);
    if (team) text(g, `餘${team}`, x, ground + 37, 14, lit ? color : NIGHT.dim);
  }
  if (v.speed > 40) streaks(g, s, v, n, ground);
  person(g, s.px, ground, { size: s.u * 1.12, stride: v.running ? v.now * 9 : undefined });
  g.restore();

  board(g, s, v, ground);
}

/** 跑快的時候一盞燈一格畫面就過去了：剛走過的那幾盞拖著尾巴掠過路面 */
function streaks(g: G, s: Scene, v: RaceView, n: number, ground: number) {
  const fade = clamp((v.speed - 40) / 160, 0, 1), span = s.w + 160;
  const teams: (1 | 3)[] = [];
  for (let i = n; i > 2 && teams.length < 7; i--) { const t = teamOf(i); if (t) teams.push(t); }
  const base = g.globalAlpha;
  teams.forEach((team, j) => {
    const x = span - 80 - ((v.now * 620 + (j * span) / teams.length + (j % 3) * 23) % span);
    const y = ground - 162 * s.u + (j % 2) * 7, len = 90 * s.u;
    const tail = g.createLinearGradient(x, 0, x + len, 0);
    tail.addColorStop(0, TEAM[team]);
    tail.addColorStop(1, `${TEAM[team]}00`);
    g.globalAlpha = base * fade * 0.75;
    g.fillStyle = tail;
    g.fillRect(x, y - 3, len, 6);
    dot(g, x, y, 7 * s.u, TEAM[team]);
    g.globalAlpha = base * fade * 0.16;
    g.fillStyle = TEAM[team];
    g.beginPath();
    g.ellipse(x + len * 0.3, ground + 3, len * 0.7, 6, 0, 0, Math.PI * 2);
    g.fill();
  });
  g.globalAlpha = base;
}

/** 天上的記分板：兩隊盞數、拔河、整條路誰領先 */
function board(g: G, s: Scene, v: RaceView, ground: number) {
  const { one, three, diff } = score(v.pos);
  const top = s.w > 640 ? 170 : 148;
  const half = Math.min(s.w / 2 - 20, 300), cx = s.w / 2;

  for (const [team, count, side] of [[1, one, -1], [3, three, 1]] as const) {
    const x = cx + side * half * 0.6;
    text(g, `餘 ${team} 隊`, x - 40, top + 12, 18, TEAM[team]);
    text(g, count, x + 34, top + 12, 30, TEAM[team]);
    if (v.bet === team) text(g, '▲ 你押的', x, top + 34, 13, NIGHT.cream);
  }

  const y = top + 54;
  box(g, cx - half, y - 2, half * 2, 4, NIGHT.wall2);
  box(g, cx - 1, y - 11, 2, 22, NIGHT.cream);
  // 開根號：差 1 盞也要看得出歪哪邊
  const lean = -Math.sign(diff) * Math.sqrt(Math.min(1, Math.abs(diff) / WIDEST)) * (half - 12);
  const color = diff > 0 ? TEAM[1] : diff < 0 ? TEAM[3] : NIGHT.cream;
  if (diff) box(g, Math.min(cx, cx + lean), y - 3, Math.abs(lean), 6, color);
  if (v.flash > 0) { g.globalAlpha = v.flash * 0.6; dot(g, cx + lean, y, 14 + (1 - v.flash) * 60, NIGHT.yellow); g.globalAlpha = 1; }
  dot(g, cx + lean, y, 11, color);
  const upset = diff > 0;
  text(g, diff ? `餘 ${diff > 0 ? 1 : 3} 隊多 ${Math.abs(diff)} 盞` : '平手', cx, y + (upset ? 28 : 25), upset ? 27 : 18, color);

  trace(g, s, v.pos, y + 46, Math.max(y + 82, ground - 172 * s.u));
}

/** 整條路的領先紀錄：線在中線上面是餘 1 領先 */
function trace(g: G, s: Scene, pos: number, y0: number, y1: number) {
  const x0 = Math.max(16, s.w / 2 - 340), x1 = s.w - x0;
  const zero = y0 + (y1 - y0) * 0.28;
  const at = (n: number) => x0 + ((x1 - x0) * n) / END;
  const high = (d: number) => zero - Math.sign(d) * Math.sqrt(Math.abs(d) / WIDEST) * (y1 - zero);
  box(g, x0, zero, x1 - x0, 1, NIGHT.wall2);
  const path = new Path2D();
  path.moveTo(x0, zero);
  for (let n = 3; n <= pos; n += 2) if (teamOf(n)) path.lineTo(at(n), high(score(n).diff));
  path.lineTo(at(pos), high(score(pos).diff));
  g.lineWidth = 1.5;
  for (const [from, to, color] of [[y0 - 4, zero, TEAM[1]], [zero, y1 + 4, TEAM[3]]] as const) {
    g.save();
    g.beginPath();
    g.rect(x0, from, x1 - x0, to - from);
    g.clip();
    g.strokeStyle = color;
    g.stroke(path);
    g.restore();
  }
  dot(g, at(pos), high(score(pos).diff), 3, NIGHT.cream);
  if (pos >= UPSET) {
    g.strokeStyle = TEAM[1];
    g.beginPath();
    g.arc(at(UPSET), high(1), pos < BACK + 400 ? 9 : 6, 0, Math.PI * 2);
    g.stroke();
    text(g, UPSET, at(UPSET) + 32, high(1) - 4, 14, TEAM[1]);
  }
  text(g, '線往上：餘 1 領先', x0 + 56, zero - 10, 12, NIGHT.dim);
}

export interface Block { x: number; y: number; w: number; h: number; cols: number; cell: number }

/** 上下兩排各占哪裡。一排 60 顆，窄螢幕折成四行 */
export function blocks(s: Scene): [Block, Block] {
  const cols = s.w >= 900 ? 30 : s.w >= 640 ? 20 : 15;
  const lines = LENGTH / cols;
  const top = s.w > 640 ? 176 : 146, bottom = s.h - 206;
  const cell = clamp(Math.min((s.w - 28) / cols, (bottom - top - 76) / (lines * 2)), 16, 36);
  const w = cell * cols + 12, h = cell * lines + 34;
  const gap = clamp(bottom - top - h * 2, 8, 40);
  const y = top + Math.max(0, bottom - top - h * 2 - gap) / 2;
  const x = (s.w - w) / 2;
  return [{ x, y, w, h, cols, cell }, { x, y: y + h + gap, w, h, cols, cell }];
}

export interface RowsView {
  round: Round;
  guess: 0 | 1 | null;
  /** 揭曉跑到哪了：0～1，同色相鄰一處一處圈出來 */
  shown: number;
}

export function paintRows(g: G, s: Scene, v: RowsView) {
  backdrop(g, s, 0, s.h - 70);
  const { kind, rows, real, start } = v.round;
  blocks(s).forEach((b, k) => {
    const row = rows[k]!;
    const open = v.guess !== null;
    g.fillStyle = NIGHT.road;
    g.beginPath();
    g.roundRect(b.x, b.y, b.w, b.h, 10);
    g.fill();
    g.lineWidth = v.guess === k ? 3 : 1;
    // 你選的那排：猜中是黃框，猜錯是紅框（這條路上黃色是中了）
    g.strokeStyle = v.guess !== k ? NIGHT.steel : k === real ? NIGHT.yellow : NIGHT.red;
    g.stroke();

    const at = (i: number): [number, number] => [b.x + 6 + b.cell * ((i % b.cols) + 0.5), b.y + 28 + b.cell * (Math.floor(i / b.cols) + 0.5)];
    const found = twins(row);
    const count = Math.floor(v.shown * found.length + 1e-6);
    // 圈在燈下面：兩顆連成一顆膠囊。折行的那一對分兩邊各圈半顆
    if (open) for (const i of found.slice(0, count)) {
      const [ax, ay] = at(i), [bx, by] = at(i + 1);
      g.lineCap = 'round';
      // 只畫框：實心的白底會把 7 那顆米白的燈吃掉。先畫粗的白、再用底色蓋掉中間
      for (const [color, width] of [[NIGHT.cream, b.cell * 0.98], [NIGHT.road, b.cell * 0.98 - 4]] as const) {
        g.strokeStyle = color;
        g.lineWidth = width;
        for (const [p, q, y] of ay === by ? [[ax, bx, ay]] : [[ax, ax + b.cell * 0.2, ay], [bx - b.cell * 0.2, bx, by]]) {
          g.beginPath(); g.moveTo(p!, y!); g.lineTo(q!, y!); g.stroke();
        }
      }
    }
    const r = b.cell * 0.39;
    row.forEach((value, i) => {
      const [x, y] = at(i);
      if (kind === 'tail') {
        dot(g, x, y, r, TAIL[value]!);
        text(g, value, x, y + 1, Math.max(12, b.cell * 0.55), value === 9 ? NIGHT.cream : NIGHT.ink);
      } else if (value) box(g, x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7, BLUE);
      else dot(g, x, y, r, NIGHT.yellow);
    });

    const name = k === 0 ? '上面' : '下面';
    let label = name;
    // 哪排是真的等圈完才寫，數的時候還能自己猜
    if (open && v.shown < 1) label = `${name}　同色相鄰 ${count} 處`;
    else if (open) {
      const who = k === real ? (kind === 'tail' ? `真的，從 ${start} 那盞起` : `數學，從 ${start} 起`) : kind === 'tail' ? '打亂的' : '銅板';
      label = `${name}是${who}　同色相鄰 ${count} 處`;
    }
    text(g, label, b.x + b.w / 2, b.y + 14, s.w < 640 ? 14 : 17, v.shown >= 1 && open && k === real ? NIGHT.yellow : NIGHT.cream);
  });
}
