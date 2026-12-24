/**
 * 把一尊戲偶組起來。零件烤成貼圖，姿勢用角度控制，
 * 所以動起來是「木頭關節」：頭會點、袖子會甩、整尊會歪，但零件本身不變形。
 */
import type { Dir } from '../core';
import { backdrop, boots, crackers, hand, robe, sleeve, weapon } from './bodies';
import { bake, stamp, type G } from './brush';
import { HEADS, type Mood, type Role, type Turn } from './heads';

export type { Mood, Role };

export interface Pose {
  /** 整尊的傾斜、上下、翻滾（弧度），壓扁（1 是原樣） */
  lean: number;
  lift: number;
  roll: number;
  squash: number;
  /** 頭的歪斜與前後 */
  nod: number;
  /** 拿兵器的手、另一隻手的角度；0 是朝面對的方向伸直 */
  arm: number;
  off: number;
  /** 兵器相對手的角度 */
  wrist: number;
  /** 走路的步伐相位 */
  step: number;
  /** 背旗、飄帶、翎子的擺動 -1～1 */
  sway: number;
  mood: Mood;
}

/** 每個人舉著招式等你的樣子 */
export const READY: Record<Role, Pick<Pose, 'arm' | 'off' | 'wrist' | 'lean'>> = {
  hero: { arm: 0.75, off: 0.95, wrist: 0, lean: 0 },
  blade: { arm: -1.75, off: 0.9, wrist: -0.35, lean: -0.05 },
  spear: { arm: 0.05, off: 0.5, wrist: 0, lean: 0.05 },
  dart: { arm: -0.95, off: 0.9, wrist: 0.5, lean: -0.04 },
  ram: { arm: 1.35, off: 1.7, wrist: 0, lean: 0.16 },
  palm: { arm: -0.08, off: 0.8, wrist: 0, lean: -0.04 },
  spin: { arm: -0.3, off: -0.3, wrist: -0.5, lean: 0 },
  bomb: { arm: 0.35, off: 0.35, wrist: 0, lean: 0 },
};

export const rest = (role: Role): Pose => ({
  ...READY[role], lift: 0, roll: 0, squash: 1, nod: 0, step: 0, sway: 0, mood: 'calm',
});

const part = (g: G, density: number, key: string, box: readonly [number, number, number, number], paint: (g: G) => void) =>
  stamp(g, bake(key, density, box, paint));

/** g 的原點已經在腳底，一個單位是戲偶座標（站著大約 125 高）。density：一個單位幾個實體像素 */
export function drawPuppet(g: G, role: Role, dir: Dir, pose: Pose, density: number): void {
  const turn: Turn = dir === 2 ? 0 : dir === 0 ? -1 : 1;
  const size = role === 'bomb' ? 0.86 : 1;
  g.save();
  g.translate(0, -pose.lift);
  // 翻滾繞著腰轉
  if (pose.roll) {
    g.translate(0, -50);
    g.rotate(pose.roll);
    g.translate(0, 50);
  }
  g.scale((dir === 3 ? -1 : 1) * size * (2 - pose.squash), size * pose.squash);
  const lean = turn > 0 ? pose.lean : pose.lean * 0.4;

  const cloak = () => {
    g.save();
    g.rotate(lean);
    backdrop(g, role, pose.sway);
    g.restore();
  };
  const arm = (side: -1 | 1, angle: number, armed: boolean) => {
    g.save();
    const x = turn > 0 ? (side > 0 ? -10 : role === 'spin' ? 2 : 14) : side * 20;
    g.rotate(lean);
    g.translate(x, -58);
    if (turn > 0) g.rotate(role === 'spin' && !armed ? Math.PI - angle : angle);
    else {
      // 正面和背面：手往兩邊張，角度是抬多高
      const up = turn < 0;
      const reach = armed ? angle : angle * 0.9;
      g.scale(side, 1);
      g.rotate(role === 'hero' || role === 'ram' || role === 'spin' || role === 'bomb' || !armed ? reach * 0.9 : armed ? frontal(role, reach, up) : reach);
    }
    part(g, density, `${role}/sleeve`, [-12, -34, 64, 68], (c) => sleeve(c, role));
    const long = role === 'ram' || role === 'bomb' ? 35 : 42;
    g.translate(long, 0);
    if (armed || role === 'spin') {
      g.save();
      g.rotate(pose.wrist + (turn > 0 ? 0 : wristTurn(role, turn)));
      part(g, density, `${role}/weapon`, [-50, -34, 150, 68], (c) => weapon(c, role));
      g.restore();
    }
    if (role === 'palm' && !armed) part(g, density, 'hero/hand', [-8, -12, 26, 24], (c) => hand(c, 'hero'));
    else part(g, density, `${role}/hand`, [-10, -34, 54, 56], (c) => hand(c, role));
    g.restore();
  };
  const head = () => {
    g.save();
    g.rotate(lean);
    g.translate(turn > 0 ? 3 : 0, -69);
    g.rotate(pose.nod);
    part(g, density, `${role}/head${turn}${pose.mood}`, [-44, -102, 88, 152], (c) => HEADS[role](c, turn, pose.mood));
    g.restore();
  };
  const body = () => {
    g.save();
    g.rotate(lean * 0.7);
    part(g, density, `${role}/robe${turn}`, [-50, -80, 100, 90], (c) => robe(c, role, turn));
    g.restore();
  };

  if (turn >= 0) {
    cloak();
    boots(g, role, pose.step);
    if (turn > 0) arm(-1, pose.off, false);
    body();
    if (role === 'bomb') {
      if (!turn) arm(-1, pose.off, false);
      g.save();
      g.rotate(lean);
      g.translate(turn > 0 ? 14 : 0, 0);
      head();
      crackers(g, pose.sway * 0.5 + 0.5);
      g.restore();
      arm(1, pose.arm, true);
    } else {
      if (!turn) arm(-1, pose.off, false);
      if (!turn && role !== 'palm') arm(1, pose.arm, true);
      // 高舉的手要從頭後面伸出去，不然會擋住臉
      const raised = turn > 0 && pose.arm < -0.75;
      if (raised) arm(1, pose.arm, true);
      head();
      if ((turn > 0 && !raised) || role === 'palm') arm(1, pose.arm, true);
    }
  } else {
    if (role === 'bomb') crackers(g, pose.sway * 0.5 + 0.5);
    arm(1, pose.arm, true);
    arm(-1, pose.off, false);
    boots(g, role, pose.step);
    body();
    head();
    cloak();
  }
  g.restore();
}

/** 正面／背面時，兵器要指向觀眾或後台，不能橫著 */
function frontal(role: Role, reach: number, up: boolean): number {
  if (role === 'blade') return reach * 0.62;
  if (role === 'spear') return up ? -0.5 : 0.55;
  if (role === 'palm') return up ? -0.9 : 0.35;
  return reach * 0.6;
}
function wristTurn(role: Role, turn: Turn): number {
  if (role === 'spear') return turn < 0 ? -1.07 : 1.02;
  if (role === 'blade') return 0.2;
  if (role === 'dart') return turn < 0 ? -0.6 : 1.4;
  return 0;
}
