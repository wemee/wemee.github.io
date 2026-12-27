/**
 * 訓練出來的 AI 看到什麼。必須和 ml-training/tank-rl/eyes.py 一模一樣（用那裡的 parity.py 核對）。
 *
 * 每一隊都看成「我家在正下方」。場地外面多包一圈鋼牆，21×21 變 23×23。
 */
import { bodyOf, canSee, type BattleState } from './TankCore';
import { at, Cell, DX, DY, N, RULES, toLocal } from './rules';

export const W = N + 2;
export const PLANES = 22;
export const SELF = 22;
export const RAYS = 20;
const AREA = W * W;
const FAR = N - 1;
const FRIEND = 3, ENEMY = 7, FRIEND_SHELL = 11, ENEMY_SHELL = 15, STRIKE = 19, MINE = 20, THEIRS = 21;

const pad = (x: number, y: number) => (y + 1) * W + x + 1;
/** 上下翻的方向換算，來回都是同一個 */
export const flipDir = (team: number, dir: number) => (team === 1 && dir % 2 === 0 ? 2 - dir : dir);

export interface Look {
  /** 22 層場地圖，每層 23×23 */
  board: Float32Array;
  /** 四台各自的 42 個數字 */
  tanks: Float32Array[];
}

/** 只支援兩隊 */
export function look(s: BattleState, team: number): Look {
  const board = new Float32Array(PLANES * AREA);
  const local = (x: number, y: number) => pad(...toLocal(2, team, x, y));
  const ground = new Uint8Array(AREA).fill(Cell.Steel);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = local(x, y);
    ground[i] = s.cells[at(x, y)];
    board[i] = s.hp[at(x, y)] / 2;
  }
  for (let i = 0; i < AREA; i++) {
    if (ground[i] === Cell.Steel) board[AREA + i] = 1;
    if (ground[i] === Cell.Grass) board[2 * AREA + i] = 1;
  }
  const foes = new Uint8Array(AREA);
  const pals = new Uint8Array(AREA);
  const shown = s.tanks.filter((t) => t.alive && canSee(s, team, t)).map((t) => {
    const [x, y] = bodyOf(t);
    const plane = ((t.team === team ? FRIEND : ENEMY) + flipDir(team, t.dir)) * AREA;
    return { t, plane, body: local(x, y), rest: local(t.x + t.fx - x, t.y + t.fy - y) };
  });
  for (const { plane, rest } of shown) board[plane + rest] = 0.5;
  for (const { t, plane, body } of shown) {
    board[plane + body] = 1;
    (t.team === team ? pals : foes)[body] = 1;
  }
  for (const b of s.shells) {
    board[((b.team === team ? FRIEND_SHELL : ENEMY_SHELL) + flipDir(team, b.dir)) * AREA + local(b.x, b.y)] = 1;
  }
  for (const k of s.strikes) {
    const c = local(k.x, k.y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const i = STRIKE * AREA + c + dy * W + dx;
      board[i] = Math.max(board[i], 1 - k.left / RULES.bombWarn);
    }
  }
  const mine = s.teams[team];
  const theirs = s.teams[1 - team];
  const target = local(theirs.x, theirs.y);
  board[MINE * AREA + local(mine.x, mine.y)] = mine.hp / s.law.baseHp;
  board[THEIRS * AREA + target] = theirs.hp / s.law.baseHp;

  const left = [team, 1 - team].map((i) => s.tanks.filter((t) => t.alive && t.team === i).length / 4);
  const tanks = s.tanks.filter((t) => t.team === team).map((t) => {
    const [x, y] = toLocal(2, team, t.x, t.y);
    const body = local(...bodyOf(t));
    const out = new Float32Array(SELF + RAYS);
    out.set([
      x / FAR, y / FAR, 0, 0, 0, 0,
      t.move / RULES.move, t.turn / RULES.turn, t.reload / RULES.reload, t.reveal / RULES.reveal,
      Number(ground[body] === Cell.Grass), mine.hp / s.law.baseHp, theirs.hp / s.law.baseHp,
      s.tick / RULES.endAt, Number(s.tick >= RULES.fastAt), Number(s.tick >= RULES.bombAt), left[0], left[1],
    ]);
    out[2 + flipDir(team, t.dir)] = 1;
    out[18 + t.slot] = 1;
    // 從砲口往四個方向看：走得了幾格、敵人、飛過來的砲彈、隊友、對方主堡
    for (let d = 0; d < 4; d++) {
      const o = SELF + d * 5;
      const incoming = (ENEMY_SHELL + ((d + 2) % 4)) * AREA;
      let clear = true;
      let bricks = 0;
      for (let k = 1, i = body; k <= FAR; k++) {
        i += DY[d] * W + DX[d];
        const cell = ground[i];
        if (cell === Cell.Steel) break;
        if (clear) {
          if (foes[i]) out[o + 1] = Math.max(out[o + 1], 1 / k);
          if (board[incoming + i]) out[o + 2] = Math.max(out[o + 2], 1 / k);
          if (pals[i]) out[o + 3] = Math.max(out[o + 3], 1 / k);
        }
        bricks += board[i] * 2;
        if (i === target && theirs.hp > 0) out[o + 4] = 1 / (1 + bricks);
        if (cell !== Cell.Empty && cell !== Cell.Grass) clear = false;
        if (clear) out[o] += 1 / FAR;
      }
    }
    return out;
  });
  return { board, tanks };
}
