/**
 * 盤面物理：珠子、釘子、風車、會開合的門、會轉的輪子。純計算，node 裡可以空跑幾百萬顆。
 * 固定步長（一次 1/240 秒），同一個種子永遠跑出同一條路徑。
 * 座標：盤面 440 寬，往下是正；外軌是圓心 (CX, CY)、半徑 R 的圓。
 */
import type { Port } from './core';

export const CX = 220;
export const CY = 222;
export const R = 212;
export const BALL = 5.2;
export const PIN = 1.9;
/** 內軌的半徑與兩端角度（度，0 向右、順時針）。珠子夾在內外軌之間往上滾 */
export const LANE = { r: R - 14, from: 116, to: 197 };
export const LAUNCH_ANGLE = 124;
export const OUT_Y = CY + R - 6;

const G = 900;
export const DT = 1 / 240;
const CELL = 16;
const COLS = Math.ceil(440 / CELL) + 1;
const ROWS = Math.ceil(460 / CELL) + 1;
const rad = (deg: number) => (deg * Math.PI) / 180;

export type Vec = [number, number];

export interface Segment {
  a: Vec;
  b: Vec;
  /** 彈性，預設 0.35 */
  e?: number;
  /** 厚度的一半，預設 0 */
  pad?: number;
}

export interface Pocket {
  port: Port | 'drain';
  x: number;
  y: number;
  /** 洞口寬 */
  w: number;
}

export type DeviceId = 'tulip' | 'attacker' | 'wings' | 'drain';

/** 會開合的零件：開和關各是一組線段 */
export interface Device {
  id: DeviceId;
  open: Segment[];
  closed: Segment[];
  /** 只有開著才收珠子的洞 */
  pockets?: Pocket[];
  /** 開合花幾秒，畫面用；物理是過半就算 */
  seconds: number;
}

/** 立著轉的輪子，珠子掉到輪頂時，正上方是哪一段就算哪一段 */
export interface Wheel {
  x: number;
  y: number;
  r: number;
  /** 幾秒一圈 */
  period: number;
  /** V 佔一圈的比例 */
  v: number;
}

/** 液晶框左邊的小洞：珠子鑽進去，從下面的舞台滾出來 */
export interface Warp {
  /** 洞口在直立的框邊 x 上，從 top 到 bottom */
  x: number;
  top: number;
  bottom: number;
  /** 管子的路線，最後一點是舞台上的出口 */
  path: Vec[];
  seconds: number;
}

export interface Windmill {
  x: number;
  y: number;
  r: number;
}

export interface BoardSpec {
  pins: Vec[];
  /** 密密一排的釘子（道釘）。珠子在上面是用滾的，所以物理上當成一條斜坡 */
  fences: [Vec, Vec][];
  walls: Segment[];
  pockets: Pocket[];
  /** 珠子經過會通報，但不會把珠子收走 */
  sensor?: Pocket & { port: Port };
  devices: Device[];
  windmills: Windmill[];
  wheel?: Wheel;
  warp?: Warp;
  /** V 的門開著時，掉進大口的珠子順著這條管子滾到輪子上（混合機） */
  chute?: { path: Vec[]; seconds: number };
  /** 抓得最準的力道（0～1） */
  sweet: number;
  /** 往右打的力道；沒有就代表這台不用換方向 */
  right?: number;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 上一個 1/60 秒的位置，畫面插值用 */
  px: number;
  py: number;
  /** 還在發射軌道裡 */
  lane: boolean;
  /** 已經被感應過 */
  sensed: boolean;
  /** 卡住多久了（秒）、被拍過幾次 */
  idle: number;
  taps: number;
  /** 被輪子帶著走：進去時的輪子角度 */
  riding: { start: number; v: boolean } | null;
  /** 在管子裡：從什麼時候開始、走哪一條 */
  tube: { start: number; path: Vec[]; seconds: number; wheel: boolean } | null;
  dead: boolean;
}

export type BoardEvent =
  | { type: 'pin' | 'wall' | 'mill'; x: number; y: number; speed: number }
  | { type: 'port'; port: Port; x: number; y: number; ball: Ball }
  | { type: 'wheel'; v: boolean; x: number; y: number; ball: Ball }
  /** drain：掉進肚子兩邊的漏洞，沒碰到輪子。out：掉到最底下 */
  | { type: 'drain' | 'out'; x: number; y: number; ball: Ball }
  | { type: 'warp'; x: number; y: number }
  | { type: 'return' };

/** 力道 0～1 → 發射速度。最左邊那一小段刻意不夠力，珠子上到一半會滾回來 */
export const launchSpeed = (power: number) => 690 + power * 360 - Math.max(0, 0.1 - power) * 1300;

export function createBoard(spec: BoardSpec, rng: () => number) {
  const balls: Ball[] = [];
  let nextId = 1;
  let time = 0;
  let events: BoardEvent[] = [];
  const open = { tulip: false, attacker: false, wings: false, drain: true, v: false };
  const mills = spec.windmills.map(() => ({ angle: 0, spin: 0 }));

  const walls: Segment[] = [
    ...spec.walls,
    ...spec.fences.map(([a, b]) => ({ a, b, e: 0.3, pad: PIN })),
  ];

  // ── 固定的東西丟進格子，每顆珠子只檢查附近 ──
  const pinCells: number[][] = Array.from({ length: COLS * ROWS }, () => []);
  const wallCells: number[][] = Array.from({ length: COLS * ROWS }, () => []);
  const each = (x0: number, y0: number, x1: number, y1: number, add: (cell: number) => void) => {
    for (let c = Math.max(0, Math.floor(x0 / CELL)); c <= Math.min(COLS - 1, Math.floor(x1 / CELL)); c++) {
      for (let r = Math.max(0, Math.floor(y0 / CELL)); r <= Math.min(ROWS - 1, Math.floor(y1 / CELL)); r++) {
        add(r * COLS + c);
      }
    }
  };
  const reach = BALL + PIN;
  const pinX = Float64Array.from(spec.pins, (p) => p[0]);
  const pinY = Float64Array.from(spec.pins, (p) => p[1]);
  spec.pins.forEach(([x, y], i) => each(x - reach, y - reach, x + reach, y + reach, (c) => pinCells[c].push(i)));
  walls.forEach(({ a, b }, i) =>
    each(
      Math.min(a[0], b[0]) - reach, Math.min(a[1], b[1]) - reach,
      Math.max(a[0], b[0]) + reach, Math.max(a[1], b[1]) + reach,
      (c) => wallCells[c].push(i),
    ),
  );

  // 門的上緣，離得遠的珠子不必檢查
  const top = spec.devices.map(
    (d) => Math.min(...[...d.open, ...d.closed].flatMap(({ a, b }) => [a[1], b[1]])) - reach,
  );

  const hit = (type: 'pin' | 'wall' | 'mill', x: number, y: number, speed: number) => {
    if (speed > 25) events.push({ type, x, y, speed });
  };

  /** 沿著法線 (nx, ny) 把珠子彈開；depth 是陷進去多少 */
  const bounce = (b: Ball, nx: number, ny: number, depth: number, e: number): number => {
    b.x += nx * depth;
    b.y += ny * depth;
    const into = b.vx * nx + b.vy * ny;
    if (into >= 0) return 0;
    // 慢慢貼著的時候不彈，不然會一直抖
    const k = -into < 30 ? 1 : 1 + e;
    b.vx -= k * into * nx;
    b.vy -= k * into * ny;
    return -into;
  };

  const collideSegment = (b: Ball, s: Segment) => {
    const dx = s.b[0] - s.a[0];
    const dy = s.b[1] - s.a[1];
    let t = ((b.x - s.a[0]) * dx + (b.y - s.a[1]) * dy) / (dx * dx + dy * dy);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ox = b.x - (s.a[0] + dx * t);
    const oy = b.y - (s.a[1] + dy * t);
    const d2 = ox * ox + oy * oy;
    const r = BALL + (s.pad ?? 0);
    if (d2 >= r * r || d2 === 0) return;
    const d = Math.sqrt(d2);
    const speed = bounce(b, ox / d, oy / d, r - d, s.e ?? 0.35);
    if (speed > 60) hit(s.pad ? 'pin' : 'wall', b.x, b.y, speed);
  };

  /** 外軌（從裡面撞）與內軌（只有軌道上的珠子從外面撞） */
  const collideRails = (b: Ball) => {
    const ox = b.x - CX;
    const oy = b.y - CY;
    const d = Math.sqrt(ox * ox + oy * oy);
    if (d < LANE.r - BALL) {
      b.lane = false;
      return;
    }
    if (d > R - BALL) bounce(b, -ox / d, -oy / d, d - (R - BALL), 0.25);
    const angle = (Math.atan2(oy, ox) * 180) / Math.PI;
    const a = angle < 0 ? angle + 360 : angle;
    if (a > LANE.from && a < LANE.to) {
      if (b.lane) {
        if (d < LANE.r + BALL) bounce(b, ox / d, oy / d, LANE.r + BALL - d, 0.2);
      } else if (d > LANE.r - BALL) {
        // 出了軌道就回不去，內軌對它是一面牆
        bounce(b, -ox / d, -oy / d, d - (LANE.r - BALL), 0.3);
      }
    }
    if (b.lane && a >= LANE.to + 4 && a < 350) b.lane = false;
    if (b.lane && (a < LAUNCH_ANGLE - 2 || (a < LAUNCH_ANGLE + 3 && b.vy > 0))) {
      b.dead = true;
      events.push({ type: 'return' });
    }
  };

  let wheelV = spec.wheel?.v ?? 0;
  const wheelAngle = () => (spec.wheel ? (time / spec.wheel.period) % 1 : 0);

  const move = (b: Ball) => {
    b.vy += G * DT;
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    collideRails(b);
    if (b.dead || b.lane) return;

    const cell = Math.floor(b.y / CELL) * COLS + Math.floor(b.x / CELL);
    const near = pinCells[cell];
    if (near) {
      for (let k = 0; k < near.length; k++) {
        const x = pinX[near[k]];
        const y = pinY[near[k]];
        const ox = b.x - x;
        const oy = b.y - y;
        const d2 = ox * ox + oy * oy;
        if (d2 >= reach * reach) continue;
        const d = Math.sqrt(d2) || 1;
        // 真的釘子會晃，每次彈的角度都差一點點；這也是同一個力道打不出同一條路的原因
        const tilt = (rng() - 0.5) * 0.3;
        const nx = ox / d - (oy / d) * tilt;
        const ny = oy / d + (ox / d) * tilt;
        const n = Math.hypot(nx, ny);
        hit('pin', x, y, bounce(b, nx / n, ny / n, reach - d, 0.5));
      }
      const wallsHere = wallCells[cell];
      for (let k = 0; k < wallsHere.length; k++) collideSegment(b, walls[wallsHere[k]]);
    }

    for (let i = 0; i < mills.length; i++) {
      const m = spec.windmills[i];
      const ox = b.x - m.x;
      const oy = b.y - m.y;
      const d2 = ox * ox + oy * oy;
      if (d2 >= (m.r + BALL) ** 2) continue;
      const d = Math.sqrt(d2);
      const nx = ox / d;
      const ny = oy / d;
      const mill = mills[i];
      hit('mill', b.x, b.y, bounce(b, nx, ny, m.r + BALL - d, 0.25));
      // 珠子推葉片，葉片也甩珠子
      const slide = -b.vx * ny + b.vy * nx;
      const push = (slide - mill.spin * m.r) * 0.3;
      mill.spin += push / m.r;
      b.vx += push * ny * 0.8;
      b.vy -= push * nx * 0.8;
    }

    for (let k = 0; k < top.length; k++) {
      if (b.y < top[k] || b.y > top[k] + 90) continue;
      const device = spec.devices[k];
      const isOpen = open[device.id];
      const parts = isOpen ? device.open : device.closed;
      for (let i = 0; i < parts.length; i++) collideSegment(b, parts[i]);
      if (isOpen && device.pockets) {
        for (const pocket of device.pockets) {
          catchBall(b, pocket);
          if (b.dead || b.tube) return;
        }
      }
    }
    for (let i = 0; i < spec.pockets.length; i++) {
      catchBall(b, spec.pockets[i]);
      if (b.dead) return;
    }

    const eye = spec.sensor;
    if (eye && !b.sensed && inside(b, eye)) {
      b.sensed = true;
      events.push({ type: 'port', port: eye.port, x: b.x, y: b.y, ball: b });
    }

    const hole = spec.warp;
    if (hole && b.x > hole.x - BALL - 1 && b.x < hole.x && b.y > hole.top && b.y < hole.bottom) {
      b.tube = { start: time, path: hole.path, seconds: hole.seconds, wheel: false };
      events.push({ type: 'warp', x: b.x, y: b.y });
      return;
    }

    const w = spec.wheel;
    if (w && !spec.chute && Math.abs(b.x - w.x) < 15 && b.y > w.y - w.r - BALL && b.y < w.y) {
      mount(b);
      return;
    }
    if (b.y > OUT_Y - BALL - 1 && Math.abs(b.x - CX) < 16) {
      b.dead = true;
      events.push({ type: 'out', x: b.x, y: b.y, ball: b });
    }
  };

  /** 掉到輪頂的那一刻，正上方是哪一段就算哪一段 */
  const mount = (b: Ball) => {
    const v = wheelAngle() < wheelV;
    b.riding = { start: time, v };
    events.push({ type: 'wheel', v, x: b.x, y: b.y, ball: b });
  };

  const crawl = (b: Ball) => {
    const { start, path, seconds, wheel } = b.tube!;
    const t = Math.min(((time - start) / seconds) * (path.length - 1), path.length - 1);
    const i = Math.min(Math.floor(t), path.length - 2);
    b.x = path[i][0] + (path[i + 1][0] - path[i][0]) * (t - i);
    b.y = path[i][1] + (path[i + 1][1] - path[i][1]) * (t - i);
    if (t < path.length - 1) return;
    b.tube = null;
    b.vx = 40 + rng() * 110;
    b.vy = 0;
    if (wheel) mount(b);
  };

  const inside = (b: Ball, p: Pocket) => b.y > p.y && b.y < p.y + 7 && Math.abs(b.x - p.x) < p.w / 2;

  const catchBall = (b: Ball, p: Pocket) => {
    if (!inside(b, p)) return;
    if (open.v && spec.chute && p.port === 'attacker') {
      open.v = false;
      b.tube = { start: time, ...spec.chute, wheel: true };
      return;
    }
    b.dead = true;
    events.push(
      p.port === 'drain'
        ? { type: 'drain', x: b.x, y: b.y, ball: b }
        : { type: 'port', port: p.port, x: p.x, y: p.y, ball: b },
    );
  };

  /** 難免有珠子剛好停在兩根釘子上。真的店裡是店員來拍一下玻璃 */
  const unstick = (b: Ball) => {
    b.idle = Math.hypot(b.x - b.px, b.y - b.py) < 0.15 ? b.idle + 1 / 60 : 0;
    if (b.idle < 0.35) return;
    b.idle = 0;
    b.taps++;
    b.vx += (rng() - 0.5) * 120 * (1 + b.taps);
    b.vy -= 40 * (1 + b.taps);
  };

  const ride = (b: Ball) => {
    const w = spec.wheel!;
    const turn = (time - b.riding!.start) / w.period;
    if (turn > 0.4) {
      b.dead = true;
      return;
    }
    const a = -Math.PI / 2 + turn * Math.PI * 2;
    b.x = w.x + Math.cos(a) * (w.r - 3);
    b.y = w.y + Math.sin(a) * (w.r - 3);
  };

  /** 軌道裡的不算：滾回來的那顆會和下一顆撞在一起，然後整條軌道塞死 */
  const free = (b: Ball) => !b.lane && !b.riding && !b.tube;

  const collideBalls = () => {
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (!free(a)) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (!free(b)) continue;
        const dx = b.x - a.x;
        if (dx > 2 * BALL || dx < -2 * BALL) continue;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * BALL * BALL || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const push = (2 * BALL - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (v <= 0) continue;
        a.vx -= v * 0.9 * nx;
        a.vy -= v * 0.9 * ny;
        b.vx += v * 0.9 * nx;
        b.vy += v * 0.9 * ny;
        hit('wall', b.x, b.y, v);
      }
    }
  };

  return {
    spec,
    balls,
    mills,
    open,
    get time() {
      return time;
    },
    /** 輪子轉到哪（0～1 圈），V 段的起點 */
    get wheel() {
      return wheelAngle();
    },
    launch(power: number): Ball {
      const a = rad(LAUNCH_ANGLE);
      const x = CX + Math.cos(a) * (R - BALL);
      const y = CY + Math.sin(a) * (R - BALL);
      const v = launchSpeed(power) * (1 + (rng() + rng() + rng() - 1.5) * 0.008);
      const ball: Ball = {
        id: nextId++, x, y, px: x, py: y,
        vx: Math.sin(a) * -v, vy: Math.cos(a) * v,
        lane: true, sensed: false, idle: 0, taps: 0, riding: null, tube: null, dead: false,
      };
      balls.push(ball);
      return ball;
    },
    /** 直接放一顆在 V 的缺口上（快轉之後接著演用） */
    rideV() {
      const w = spec.wheel!;
      balls.push({
        id: nextId++, x: w.x, y: w.y - w.r, px: w.x, py: w.y - w.r, vx: 0, vy: 0,
        lane: false, sensed: true, idle: 0, taps: 0, riding: { start: time, v: true }, tube: null, dead: false,
      });
    },
    /** 往前 1/60 秒，回傳這段時間發生的事 */
    step(): BoardEvent[] {
      events = [];
      for (const b of balls) {
        b.px = b.x;
        b.py = b.y;
      }
      for (let k = 0; k < 4; k++) {
        time += DT;
        for (const b of balls) {
          if (b.dead) continue;
          if (b.riding) ride(b);
          else if (b.tube) crawl(b);
          else move(b);
        }
        collideBalls();
        for (let i = balls.length - 1; i >= 0; i--) if (balls[i].dead) balls.splice(i, 1);
      }
      for (const b of balls) if (!b.riding && !b.tube) unstick(b);
      for (const m of mills) {
        m.angle += m.spin / 60;
        m.spin *= 0.985;
      }
      return events;
    },
  };
}

export type Board = ReturnType<typeof createBoard>;
