/**
 * 翻蛋餅的物理：半空中不受力矩的長方體。尤拉方程（RK4）算角速度，四元數記方向。
 * 沒有任何「要翻面」的指令，會不會翻全看三個轉動慣量和一開始歪了幾度。
 * 座標：x 往右（寬）、y 往前（長）、z 往上（厚）。起點是平放、火腿在 −x。
 */
export type Vec = [number, number, number];
/** [w, x, y, z]，把蛋餅身上的座標轉到桌上的座標 */
export type Quat = [number, number, number, number];
export type Way = 'flip' | 'spin' | 'roll';

/** 一般手機的寬、長、厚（公分） */
export const SIZE: Vec = [7.16, 14.76, 0.78];
/** 均質長方體繞三邊的轉動慣量，質量當 1。切成什麼形狀就重算一次 */
export const box = ([w, l, t]: Vec): Vec => [(l ** 2 + t ** 2) / 12, (w ** 2 + t ** 2) / 12, (w ** 2 + l ** 2) / 12];
/** 長軸朝前的圓棒、蛋（旋轉橢球，a 是長的那個半徑） */
export const rod = (length: number, radius: number): Vec => [length ** 2 / 12 + radius ** 2 / 4, radius ** 2 / 2, length ** 2 / 12 + radius ** 2 / 4];
export const egg = (a: number, b: number): Vec => [(a * a + b * b) / 5, (2 * b * b) / 5, (a * a + b * b) / 5];
export const INERTIA = box(SIZE);
/** 每種翻法主要繞哪一根軸 */
export const AXIS: Record<Way, 0 | 1 | 2> = { flip: 0, roll: 1, spin: 2 };
/** 半空中轉幾圈。往前翻多一點點，落地時才接近平的 */
export const TURNS: Record<Way, number> = { flip: 1.1, roll: 1, spin: 1 };
/** 歪在哪一根軸上：往前翻歪到長軸，另外兩種歪到寬軸 */
const LEAN: Record<Way, 0 | 1 | 2> = { flip: 1, roll: 0, spin: 0 };

export const DT = 1 / 480;

export interface Track {
  /** 每 DT 秒一個方向 */
  q: Quat[];
  time: number;
}

export const mul = (a: Quat, b: Quat): Quat => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const unit = (q: Quat): Quat => {
  const n = Math.hypot(...q);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
};
export const about = (axis: Vec, angle: number): Quat => {
  const s = Math.sin(angle / 2) / (Math.hypot(...axis) || 1);
  return [Math.cos(angle / 2), axis[0] * s, axis[1] * s, axis[2] * s];
};
export function turn(q: Quat, v: Vec): Vec {
  const [, x, y, z] = mul(mul(q, [0, ...v]), [q[0], -q[1], -q[2], -q[3]]);
  return [x, y, z];
}
export function slerp(a: Quat, b: Quat, t: number): Quat {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = dot < 0 ? -1 : 1;
  dot = Math.min(1, dot * sign);
  const angle = Math.acos(dot);
  const near = angle < 1e-4;
  const ka = near ? 1 - t : Math.sin((1 - t) * angle) / Math.sin(angle);
  const kb = (near ? t : Math.sin(t * angle) / Math.sin(angle)) * sign;
  return unit([a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb, a[3] * ka + b[3] * kb]);
}

export interface Body {
  q: Quat;
  /** 蛋餅自己座標裡的角速度，弧度／秒 */
  w: Vec;
}
type Rate = { q: Quat; w: Vec };

/** 尤拉方程：沒有外力矩時 I₁ω₁' = (I₂ − I₃) ω₂ω₃，另外兩個輪著來 */
function rate({ q, w }: Body, [a, b, c]: Vec): Rate {
  const dq = mul(q, [0, ...w]);
  return {
    q: [dq[0] / 2, dq[1] / 2, dq[2] / 2, dq[3] / 2],
    w: [((b - c) / a) * w[1] * w[2], ((c - a) / b) * w[2] * w[0], ((a - b) / c) * w[0] * w[1]],
  };
}
const push = (s: Body, r: Rate, h: number): Body => ({
  q: s.q.map((v, i) => v + r.q[i] * h) as Quat,
  w: s.w.map((v, i) => v + r.w[i] * h) as Vec,
});
export function step(s: Body, h = DT, I = INERTIA): Body {
  const k1 = rate(s, I), k2 = rate(push(s, k1, h / 2), I), k3 = rate(push(s, k2, h / 2), I), k4 = rate(push(s, k3, h), I);
  const sum: Rate = {
    q: k1.q.map((v, i) => (v + 2 * k2.q[i] + 2 * k3.q[i] + k4.q[i]) / 6) as Quat,
    w: k1.w.map((v, i) => (v + 2 * k2.w[i] + 2 * k3.w[i] + k4.w[i]) / 6) as Vec,
  };
  const next = push(s, sum, h);
  return { q: unit(next.q), w: next.w };
}

/** 角動量（桌上的座標）與轉動能量，拿來檢查有沒有算歪 */
export const momentum = ({ q, w }: Body, I = INERTIA): Vec => turn(q, [I[0] * w[0], I[1] * w[1], I[2] * w[2]]);
export const energy = ({ w }: Body, I = INERTIA) => (I[0] * w[0] ** 2 + I[1] * w[1] ** 2 + I[2] * w[2] ** 2) / 2;

/** 剛離手：turns 圈在 time 秒內轉完，轉軸歪 tilt 度。負的 turns 往反方向 */
export function launch(way: Way, tilt: number, turns: number, time: number): Body {
  const speed = (turns * 2 * Math.PI) / time;
  const w: Vec = [0, 0, 0];
  w[AXIS[way]] = speed * Math.cos((tilt * Math.PI) / 180);
  w[LEAN[way]] = Math.abs(speed) * Math.sin((tilt * Math.PI) / 180);
  return { q: [1, 0, 0, 0], w };
}
export function toss(way: Way, tilt: number, turns = TURNS[way], time = 0.7, I = INERTIA): Track {
  let body = launch(way, tilt, turns, time);
  const q = [body.q];
  for (let i = Math.round(time / DT); i > 0; i--) q.push((body = step(body, DT, I)).q);
  return { q, time };
}

/** 自己扭過去的時刻（秒）：轉軸沿線的那一端（往前翻看火腿、滾看切口）換到另一邊 */
export function twists(way: Way, track: Track): number[] {
  const mark: Vec = [0, 0, 0];
  mark[AXIS[way]] = -1;
  const found: number[] = [];
  let before = -1;
  track.q.forEach((q, i) => {
    const now = turn(q, mark)[AXIS[way]];
    if (now * before < 0) found.push(i * DT);
    before = now;
  });
  return found;
}
/**
 * 本來要轉滿 time 秒才落地；中途扭了就提早接住：扭過去之後，最先轉滿整圈、攤得平的那一刻。
 * 不接的話它會再扭一次變回原樣，看起來像沒事。track 要給長一點，最後一刻才扭的也看得到它扭完
 */
export function caught(way: Way, track: Track, time: number): Track {
  const first = twists(way, track)[0] ?? Infinity;
  const cut = (i: number) => ({ q: track.q.slice(0, i + 1), time: i * DT });
  if (first > time) return cut(Math.round(time / DT));
  // 轉滿整圈：往前翻看遠的那頭有沒有回到遠處，滾看火腿有沒有回到左邊；換邊：看轉軸那一端
  const home: Vec = way === 'flip' ? [0, 1, 0] : [-1, 0, 0];
  const mark: Vec = way === 'flip' ? [-1, 0, 0] : [0, -1, 0];
  const how = (q: Quat) => Math.min(turn(q, home)[way === 'flip' ? 1 : 0] * (way === 'flip' ? 1 : -1), turn(q, mark)[AXIS[way]]);
  let [best, at] = [0, track.q.length - 1];
  for (let i = Math.round(first / DT); i < track.q.length; i++) {
    const good = how(track.q[i]);
    if (good > best) [best, at] = [good, i];
    else if (best > 0.7) break;
  }
  return cut(at);
}
/** 歪 tilt 度往前翻，翻幾圈之後火腿才跨過中線 */
export function lasts(tilt: number, most = 9): number {
  let body = launch('flip', tilt, 1, 1);
  for (let i = 1; i <= most / DT; i++) {
    body = step(body);
    if (turn(body.q, [-1, 0, 0])[0] > 0) return i * DT;
  }
  return Infinity;
}
/** 不長不短的是哪一邊（0 寬、1 長、2 厚）；兩邊差不到 slack 就算一樣長，沒有中間 */
export function middle(size: Vec, slack = 0.04): 0 | 1 | 2 | null {
  const [a, b, c] = ([0, 1, 2] as (0 | 1 | 2)[]).sort((i, j) => size[i] - size[j]);
  return size[b] / size[a] - 1 < slack || size[c] / size[b] - 1 < slack ? null : b;
}

export function at(track: Track, time: number): Quat {
  const i = Math.min(Math.max(time / DT, 0), track.q.length - 1);
  const low = Math.floor(i);
  return slerp(track.q[low], track.q[Math.min(low + 1, track.q.length - 1)], i - low);
}

/** 掉下來攤平：從最後那個姿勢倒向比較近的那一面，水平方向歪多少就留多少 */
export function flatten(q: Quat): Quat {
  const up = turn(q, [0, 0, 1]);
  const side = up[2] < 0 ? -1 : 1;
  const angle = Math.acos(Math.min(1, Math.abs(up[2])));
  const axis: Vec = [up[1] * side, -up[0] * side, 0];
  return angle < 1e-6 ? q : unit(mul(about(axis, angle), q));
}
export const hamSide = (q: Quat): 'left' | 'right' => (turn(q, [-1, 0, 0])[0] < 0 ? 'left' : 'right');
/** 最低的角離中心多深，才不會穿過鐵板 */
export function reach(q: Quat, size = SIZE): number {
  const [x, y, z] = [turn(q, [1, 0, 0])[2], turn(q, [0, 1, 0])[2], turn(q, [0, 0, 1])[2]];
  return (Math.abs(x) * size[0] + Math.abs(y) * size[1] + Math.abs(z) * size[2]) / 2;
}

// ── 檯面上的五樣東西 ──

export interface Thing { id: string; name: string; size: Vec; inertia: Vec }
export const THINGS: Thing[] = [
  { id: 'phone', name: '手機', size: SIZE, inertia: INERTIA },
  { id: 'remote', name: '遙控器', size: [4.5, 18, 2], inertia: box([4.5, 18, 2]) },
  { id: 'stick', name: '筷子', size: [0.8, 22, 0.8], inertia: rod(22, 0.4) },
  { id: 'radish', name: '蘿蔔糕', size: [6, 6, 1.5], inertia: box([6, 6, 1.5]) },
  { id: 'egg', name: '茶葉蛋', size: [4.4, 5.8, 4.4], inertia: egg(2.9, 2.2) },
];

/** 手指在螢幕上滑歪的度數 → 轉軸歪的度數。手本來就會抖，再直也算 3 度 */
export const handTilt = (slant: number) => Math.min(3 + Math.abs(slant) * 0.25, 9);

// ── 真的丟出去：手機記下的轉速 → 半空中的方向 ──

export interface Sample {
  /** 毫秒 */
  time: number;
  /** 度／秒，手機自己的座標 */
  spin: Vec;
}
export interface Throw {
  track: Track;
  /** 繞寬、長、厚三根軸各轉了幾圈。扭過去之後同一根軸會反號，所以加的是絕對值 */
  turns: Vec;
  side: 'left' | 'right';
  samples: number;
}
const fast = (s: Sample) => Math.hypot(...s.spin);
const FAST = 200;

/** 找出轉得很快的那一段接起來算；沒有丟、還在轉、或記太少筆都回 null */
export function readThrow(all: Sample[]): Throw | null {
  let end = all.length - 1;
  while (end >= 0 && fast(all[end]) < FAST) end--;
  let start = end;
  while (start > 0 && fast(all[start - 1]) >= FAST / 2) start--;
  if (end - start < 8 || all[end].time - all[start].time < 200) return null;
  // 手甩起來的那一小段也要算，不然起點就不是平的
  const from = all[start].time - 200;
  while (start > 0 && all[start - 1].time >= from) start--;

  const time = (all[end].time - all[start].time) / 1000;
  let q: Quat = [1, 0, 0, 0];
  let i = start;
  const track = [q];
  const turns: Vec = [0, 0, 0];
  for (let t = DT / 2; t < time; t += DT) {
    const now = all[start].time + t * 1000;
    while (i < end - 1 && all[i + 1].time < now) i++;
    const k = Math.min(Math.max((now - all[i].time) / (all[i + 1].time - all[i].time || 1), 0), 1);
    const w = all[i].spin.map((v, a) => ((v + (all[i + 1].spin[a] - v) * k) * Math.PI) / 180) as Vec;
    w.forEach((v, a) => (turns[a] += (Math.abs(v) * DT) / (2 * Math.PI)));
    q = unit(mul(q, about(w, Math.hypot(...w) * DT)));
    track.push(q);
  }
  return { track: { q: track, time }, turns, side: hamSide(flatten(q)), samples: end - start + 1 };
}
