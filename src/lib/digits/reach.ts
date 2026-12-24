import { clamp } from '@/lib/kit';

/** 橡皮手臂怎麼走：從數字身上伸到要補的那一筆，遇到不能蓋住的字就繞開。純幾何 */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 接在一起的三次貝茲：[x, y, 控制點, 控制點, 終點, 控制點, …] */
export type Curve = number[];

export interface Reach {
  /** 手臂，停在手腕 */
  curve: Curve;
  /** 手往哪邊歪（弧度），0 是直直往下指，正的是手腕在右邊 */
  tilt: number;
}
/** 怎麼繞。先決定好再伸手，指頭來回比的時候手臂才不會一下左一下右 */
export interface Detour {
  tilt: number;
  /** 一定要直直經過的點，由上到下 */
  turns: { x: number; y: number }[];
  /** 不能蓋的字就在腳底下：先往旁邊出去再下來 */
  sideways?: boolean;
}

/** 手臂離螢幕邊緣至少這麼多 px */
export const EDGE = 3;
/** 手腕離指尖多遠，單位是手的大小 */
export const WRIST = 1.8;

/** 從上面垂下來，指著 (bx, by)。size 是手的大小，手臂寬大約是它的 0.72 */
export function reach(ax: number, ay: number, bx: number, by: number, size: number, { tilt, turns, sideways }: Detour = { tilt: 0, turns: [] }): Reach {
  const [right, down] = [Math.sin(tilt), Math.cos(tilt)];
  const ex = bx + right * size * WRIST;
  const ey = by - down * size * WRIST;
  const curve = [ax, ay];
  let [x, y] = [ax, ay];
  for (const turn of turns) {
    const dy = turn.y - y;
    curve.push(x, y + dy * 0.4, turn.x, turn.y - dy * 0.55, turn.x, turn.y);
    ({ x, y } = turn);
  }
  const drop = Math.abs(by - y);
  const far = Math.max(size * 0.5, drop * 0.4 - size * 0.2);
  curve.push(x, y + drop * 0.55, ex + right * far - (bx - x) * 0.06, ey - down * far, ex, ey);
  if (sideways) [curve[2], curve[3]] = [ax + ((turns[0]?.x ?? ex) - ax) * 0.85, ay];
  return { curve, tilt };
}

/**
 * 從 (ax, ay) 伸到 targets 的每一個點，手和手臂都不蓋到 keepOut，也不跑出畫面（寬 0 到 width）。
 * 直直指下去不行，就歪著手從旁邊來
 */
export function plan(ax: number, ay: number, targets: [number, number][], size: number, keepOut: Area[], width: number): Detour {
  const margin = size * 0.36;
  const covers = (area: Area, detour: Detour, extra: number) =>
    targets.some(([bx, by]) => {
      const { curve } = reach(ax, ay, bx, by, size, detour);
      const [x, y] = curve.slice(-2);
      const hand = [0, 0.25, 0.5, 0.75].flatMap((t) => [bx + (x - bx) * t, by + (y - by) * t]);
      return touches(curve, area, margin + extra) || inside(hand, area, size * 0.45);
    });
  const leaves = (detour: Detour) => targets.some(([bx, by]) => strays(reach(ax, ay, bx, by, size, detour).curve, width, margin + EDGE));
  let best: Detour = { tilt: 0, turns: [] };
  let fewest = Infinity;
  const tilts = [0, 0.6, -0.6, 1, -1, 1.4, -1.4, 1.8, -1.8];
  for (const { tilt, sideways } of tilts.flatMap((tilt) => [{ tilt, sideways: false }, { tilt, sideways: true }])) {
    const detour: Detour = { tilt, turns: [], sideways };
    for (const area of [...keepOut].sort((a, b) => a.y - b.y)) {
      if (!covers(area, detour, 3)) continue;
      // 直直地從那個字的左邊或右邊過去，挑繞得少的，不夠就再多讓一點
      const turn = { x: 0, y: area.y + area.h / 2 };
      const bent = { ...detour, turns: [...detour.turns, turn] };
      const cost = (x: number) => Math.abs(x - ax) + Math.abs(x - targets[0][0]);
      let fits = false;
      for (let more = 4; more < 60 && !fits; more += 3)
        fits = [area.x - margin - more, area.x + area.w + margin + more].sort((a, b) => cost(a) - cost(b)).some((x) => ((turn.x = x), !covers(area, bent, 3) && !leaves(bent)));
      if (fits) detour.turns = bent.turns;
    }
    const left = keepOut.filter((area) => covers(area, detour, 0)).length + (leaves(detour) ? 1 : 0);
    if (left < fewest) [best, fewest] = [detour, left];
    if (!left) break;
  }
  return best;
}

/** 寫字那格在旁邊的時候：從大家背後伸過去，高度 level，過了 gate 才彎下來。tilt 給 90 度就是從右邊抓住 */
export function reachOver(ax: number, ay: number, bx: number, by: number, size: number, level: number, gate: number, tilt = 0): Reach {
  const [right, down] = [Math.sin(tilt), Math.cos(tilt)];
  const ex = bx + right * size * WRIST;
  const ey = by - down * size * WRIST;
  const corner = Math.min(ax - gate, 24);
  const bend = tilt ? Math.abs(gate - ex) * 0.4 : Math.max(30, Math.abs(gate - bx) * 0.5);
  const far = tilt ? bend : Math.max(0, ey - level) + 26;
  const curve = [
    ax, ay,
    ax, level, ax, level, ax - corner, level,
    ax - corner, level, gate, level, gate, level,
    gate - bend, level, ex + right * far, ey - down * far, ex, ey,
  ];
  return { curve, tilt };
}

/**
 * 數字站在寫字那格外面的時候：手臂先貼著黑板上緣（高度 level）滑過去，到了那格的邊 edge 才彎下來，
 * 兩旁的標題才不會被它橫過去。ends 是指頭來回比的那幾個點，歪多少一次決定好，手才不會邊比邊轉。
 */
export function reachAlong(ax: number, ay: number, bx: number, by: number, size: number, level: number, edge: number, ends: [number, number][] = [[bx, by]]): Reach {
  const way = edge < ax ? -1 : 1;
  const hand = size * WRIST;
  // 太貼近上緣就把手放平，從旁邊指；但太貼近這一邊的話，放平會伸到隔壁板子的字上
  const room = Math.min(...ends.map(([, y]) => y)) - level;
  const near = Math.min(...ends.map(([x]) => way * (x - edge)));
  const flat = Math.acos(clamp(room / hand - 0.3, 0, 1));
  const lean = Math.min(flat, Math.asin(clamp(near / hand, 0, 1)));
  const tilt = -way * lean;
  const down = Math.cos(lean);
  const ex = bx + Math.sin(tilt) * hand;
  const ey = by - down * hand;
  // 要補的地方緊貼著邊，就提早一點點開始彎。再早就碰到隔壁的字了
  const gate = edge - way * clamp(size * 1.6 - way * (ex - edge), 0, size * 0.5);
  const across = Math.abs(ex - gate);
  const corner = way * Math.min(Math.abs(gate - ax), size * 1.9);
  // 再高就會先拱起來，再折下去
  const far = Math.min(Math.hypot(across, ey - level) * 0.42, Math.max(0, ey - level) / Math.max(down, 0.01));
  const curve = [
    ax, ay,
    ax, ay + (level - ay) * 0.75, ax + corner * 0.3, level, ax + corner, level,
    ax + corner, level, gate, level, gate, level,
    gate + way * across * 0.62, level, ex + Math.sin(tilt) * far, ey - down * far, ex, ey,
  ];
  return { curve, tilt };
}

/** 取樣成折線，只留前面 part（0–1）那一段：手是沿著路伸出去的 */
export function trim(curve: Curve, part = 1, steps = 22): number[] {
  const points = curve.slice(0, 2);
  for (let i = 2; i < curve.length; i += 6) {
    const [ax, ay] = curve.slice(i - 2, i);
    const [bx, by, cx, cy, dx, dy] = curve.slice(i, i + 6);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const u = 1 - t;
      points.push(
        u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * dx,
        u * u * u * ay + 3 * u * u * t * by + 3 * u * t * t * cy + t * t * t * dy,
      );
    }
  }
  const long = (i: number) => Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
  let left = 0;
  for (let i = 2; i < points.length; i += 2) left += long(i);
  left *= part;
  for (let i = 2; i < points.length; i += 2) {
    const step = long(i);
    if (step >= left) {
      const t = step ? left / step : 0;
      return [...points.slice(0, i), points[i - 2] + (points[i] - points[i - 2]) * t, points[i - 1] + (points[i + 1] - points[i - 1]) * t];
    }
    left -= step;
  }
  return points;
}

/** 有沒有哪一段離左右邊緣不到 margin */
export const strays = (curve: Curve, width: number, margin: number) => trim(curve).some((v, i) => i % 2 === 0 && (v < margin || v > width - margin));
export const touches = (curve: Curve, area: Area, margin: number) => inside(trim(curve), area, margin);
function inside(points: number[], { x, y, w, h }: Area, margin: number): boolean {
  for (let i = 0; i < points.length; i += 2)
    if (points[i] > x - margin && points[i] < x + w + margin && points[i + 1] > y - margin && points[i + 1] < y + h + margin) return true;
  return false;
}
