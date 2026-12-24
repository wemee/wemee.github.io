/**
 * 紙偶：砲、旗、你的狗、六種對手。全部是黑紙剪影，眼睛和花紋是剪出來的洞，透出後面的光。
 * 用圓和「由粗到細的管子」拼成一條 Path2D，姿勢只是改幾個端點，不需要骨架系統。
 *
 * 座標是世界單位，原點在腳底，往上是負的。對手一律畫成面向左。
 */
import type { FoeId } from './foes';
import { lerp } from './random';
import type { Ctx } from './paper';

export type Mood = 'idle' | 'aim' | 'happy' | 'hurt' | 'down';

export interface Pose {
    /** 秒，給呼吸與小動作用 */
    time: number;
    mood: Mood;
    /** 這個情緒維持多久了（秒） */
    moodTime: number;
    /** 視線方向（弧度，0 是正前方、負的往上） */
    look: number;
    /** 狗轉過來看著你，0~1 */
    stare?: number;
}

export interface Ink {
    ink: string;
    rim: string;
    glow: string;
}

type P = [number, number];

/** 由粗到細的彎管，兩端是圓的 */
function tube(path: Path2D, a: P, c: P, b: P, w0: number, w1: number): void {
    const steps = 10;
    const left: P[] = [];
    const right: P[] = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        const x = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0];
        const y = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1];
        const dx = 2 * u * (c[0] - a[0]) + 2 * t * (b[0] - c[0]);
        const dy = 2 * u * (c[1] - a[1]) + 2 * t * (b[1] - c[1]);
        const l = Math.hypot(dx, dy) || 1;
        const w = lerp(w0, w1, t);
        left.push([x - (dy / l) * w, y + (dx / l) * w]);
        right.push([x + (dy / l) * w, y - (dx / l) * w]);
    }
    shape(path, [...left, ...right.reverse()]);
    dot(path, a[0], a[1], w0);
    dot(path, b[0], b[1], w1);
}

function dot(path: Path2D, x: number, y: number, r: number): void {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2);
}

function oval(path: Path2D, x: number, y: number, rx: number, ry: number, turn = 0): void {
    path.moveTo(x + Math.cos(turn) * rx, y + Math.sin(turn) * rx);
    path.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
}

/** 多邊形。統一轉成跟圓同一個方向，疊在一起時才會聯集而不是互相挖洞 */
function shape(path: Path2D, points: P[]): void {
    let area = 0;
    points.forEach(([x, y], i) => {
        const [nx, ny] = points[(i + 1) % points.length];
        area += x * ny - nx * y;
    });
    if (area < 0) points = [...points].reverse();
    points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
}

/** 先描一圈透光的紙邊再填黑，剪影才不會跟後面的深色山黏在一起 */
function cut(ctx: Ctx, body: Path2D, c: Ink, holes?: Path2D, marks?: Path2D, width = 1.5): void {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = c.rim;
    ctx.lineWidth = width;
    ctx.stroke(body);
    ctx.fillStyle = c.ink;
    ctx.fill(body);
    if (holes) {
        ctx.fillStyle = c.glow;
        ctx.fill(holes);
    }
    if (marks) {
        ctx.fillStyle = c.ink;
        ctx.fill(marks);
    }
}

/** 以某一點為軸心轉過之後的座標 */
const spin = (cx: number, cy: number, a: number) => {
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    return (x: number, y: number): P => [cx + x * cos - y * sin, cy + x * sin + y * cos];
};

// ── 砲 ─────────────────────────────────────────────

/** facing 1 朝右；angle 是仰角（度）；stretch 0~1 拉弓時砲管往後縮；kick 後座力 */
export function drawCannon(ctx: Ctx, c: Ink, facing: 1 | -1, angle: number, stretch: number, wheelTurn: number): void {
    ctx.save();
    ctx.scale(facing, 1);
    const carriage = new Path2D();
    tube(carriage, [6, -13], [-10, -13], [-27, -2], 4.2, 2.6);
    shape(carriage, [[-31, 0], [-24, -4], [-21, 0]]);

    const barrel = new Path2D();
    const at = spin(0, -17, (-angle * Math.PI) / 180);
    const back = -stretch * 7;
    const profile: P[] = [
        [-15, -3], [-13, -6.4], [-9, -7.4], [2, -6.6], [3, -7.6], [6, -7.6], [7, -6.2], [23, -4.7], [24, -6.4], [30, -6.4],
        [30, 6.4], [24, 6.4], [23, 4.7], [7, 6.2], [6, 7.6], [3, 7.6], [2, 6.6], [-9, 7.4], [-13, 6.4], [-15, 3],
    ];
    shape(barrel, profile.map(([x, y]) => at(x + back, y)));
    dot(barrel, ...at(-17 + back, 0), 3);

    cut(ctx, carriage, c);
    cut(ctx, barrel, c);
    const bands = new Path2D();
    for (const x of [-7, 9, 12]) shape(bands, [at(x + back, -4.4), at(x + 1.3 + back, -4.4), at(x + 1.3 + back, 4.4), at(x + back, 4.4)]);
    ctx.fillStyle = c.glow;
    ctx.globalAlpha *= 0.85;
    ctx.fill(bands);
    ctx.globalAlpha /= 0.85;

    const wheel = new Path2D();
    dot(wheel, 1, -11, 11.5);
    const holes = new Path2D();
    for (let i = 0; i < 8; i++) {
        const [a0, a1] = [wheelTurn + (i * Math.PI) / 4 + 0.14, wheelTurn + ((i + 1) * Math.PI) / 4 - 0.14];
        const m = (a0 + a1) / 2;
        holes.moveTo(1 + Math.cos(m) * 3.8, -11 + Math.sin(m) * 3.8);
        holes.lineTo(1 + Math.cos(a0) * 8.6, -11 + Math.sin(a0) * 8.6);
        holes.arc(1, -11, 8.6, a0, a1);
        holes.closePath();
    }
    cut(ctx, wheel, c, holes);
    ctx.restore();
}

/**
 * 直幡。上面有一根橫桿撐著，所以沒有風也看得到字。
 * 血量就是布的長度：少了就從下面撕掉，撕口是不規則的。
 */
export function drawBanner(ctx: Ctx, c: Ink, mark: string, cloth: string, hp: number, font: string): void {
    const [w, full, top] = [21, 52, -88];
    const pole = new Path2D();
    shape(pole, [[-1.3, 0], [-1, top - 5], [1, top - 5], [1.3, 0]]);
    shape(pole, [[-w / 2 - 3, top - 1.1], [w / 2 + 3, top - 1.1], [w / 2 + 3, top + 1.1], [-w / 2 - 3, top + 1.1]]);
    dot(pole, 0, top - 6, 2.4);
    cut(ctx, pole, c, undefined, undefined, 1.2);

    const length = full * Math.max(0, Math.min(1, hp));
    if (length < 3) return;
    const teeth = [0.2, 0.9, 0.35, 1, 0.1, 0.75, 0.3, 0.85, 0.15];
    const torn = hp > 0.995;
    const flag = new Path2D();
    flag.moveTo(-w / 2, top);
    flag.lineTo(w / 2, top);
    if (torn) {
        flag.lineTo(w / 2, top + length);
        flag.lineTo(0, top + length - 7);
        flag.lineTo(-w / 2, top + length);
    } else {
        teeth.forEach((k, i) => flag.lineTo(w / 2 - (i / (teeth.length - 1)) * w, top + length - k * 6));
    }
    flag.closePath();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = cloth;
    ctx.fill(flag);
    ctx.restore();
    ctx.save();
    ctx.clip(flag);
    ctx.fillStyle = c.ink;
    ctx.font = `900 16.5px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mark, 0, top + 15);
    ctx.restore();
}

// ── 你的狗 ─────────────────────────────────────────

/** 台灣土狗：立耳、鐮刀尾。面向右 */
export function drawDog(ctx: Ctx, c: Ink, p: Pose): void {
    const body = new Path2D();
    const holes = new Path2D();
    const marks = new Path2D();
    const t = p.time;
    const stare = p.stare ?? 0;
    const down = p.mood === 'down' || p.mood === 'hurt';
    const happy = p.mood === 'happy';
    const hop = happy ? Math.abs(Math.sin(t * 9)) * 7 : 0;
    const crouch = down ? 7 : 0;
    const wag = Math.sin(t * (happy ? 22 : 3)) * (happy ? 5 : 1.2);
    const breathe = Math.sin(t * 2.4) * 0.35;

    // 坐著：前腳撐直、屁股著地
    const chest: P = [5, -17 - hop + crouch];
    oval(body, -6, -9 - hop, 10, 9 + breathe);
    tube(body, [-6, -10 - hop], [0, -20 - hop + crouch], chest, 9, 6.4);
    tube(body, [4, -15 - hop + crouch], [6, -8 - hop], [6, -1.6 - hop * 0.7], 3.6, 2);
    tube(body, [8, -15 - hop + crouch], [10, -8 - hop], [10.5, -1.6 - hop * 0.6], 3.2, 2);
    oval(body, 8, -1.6 - hop * 0.7, 3.4, 1.7);
    oval(body, 12.4, -1.6 - hop * 0.6, 3.4, 1.7);
    oval(body, -5, -1.8 - hop, 8, 2);
    tube(body, [-13, -7 - hop], [-24, -10 - hop + wag * 0.4], [-19 + wag * 0.5, -22 - hop], 3, 1.6);
    tube(body, [-19 + wag * 0.5, -22 - hop], [-15 + wag, -28 - hop], [-10 + wag, -23 - hop], 1.7, 0.7);

    // 頭：平常側面看砲彈，打偏了就轉過來看你
    const [hx, hy] = [9, -28 - hop + crouch * 1.5];
    const flat = down ? 0.5 : 0;
    if (stare < 0.5) {
        const at = spin(hx, hy, Math.max(-1.1, Math.min(0.6, p.look)) * (1 - stare));
        tube(body, chest, [7, -23 - hop + crouch], [hx, hy], 6, 5);
        dot(body, ...at(0, 0), 7);
        tube(body, at(2, 0.6), at(7, 1), at(11, 2.2), 5, 2.9);
        dot(body, ...at(13, 0.6), 1.7);
        shape(body, [at(-6.4, -2), at(-6.4 - flat * 7, -13.4 + flat * 9), at(0.6, -6)]);
        shape(body, [at(-1.4, -5), at(0.8 - flat * 8, -13.4 + flat * 9), at(4.6, -4.4)]);
        dot(holes, ...at(4.2, -1.8), 1.2);
        if (happy) shape(holes, [at(8, 3.4), at(12, 3), at(8.6, 5.4)]);
    } else {
        tube(body, chest, [6, -23 - hop + crouch], [hx - 1, hy], 6, 6);
        oval(body, hx - 1, hy - 0.5, 9, 7.2);
        oval(body, hx - 1, hy + 4.6, 5.6, 4.6);
        shape(body, [[hx - 10, hy - 1], [hx - 12.4, hy - 11.6], [hx - 3, hy - 6]]);
        shape(body, [[hx + 8, hy - 1], [hx + 10.4, hy - 11.6], [hx + 1, hy - 6]]);
        const blink = Math.sin(t * 1.7) > 0.985 ? 0.15 : 1;
        // 半閉的眼睛，什麼都不說
        for (const s of [-1, 1]) {
            const ex = hx - 1 + s * 4;
            holes.moveTo(ex - 2.1, hy - 1.4);
            holes.lineTo(ex + 2.1, hy - 1.4);
            holes.ellipse(ex, hy - 1.4, 2.1, 2.1 * blink, 0, 0, Math.PI);
            holes.closePath();
        }
        oval(holes, hx - 1, hy + 3.6, 2, 1.3);
        shape(holes, [[hx - 3.6, hy + 7.3], [hx + 1.6, hy + 7.3], [hx + 1.6, hy + 6.6], [hx - 3.6, hy + 6.6]]);
        for (const s of [-1, 1]) dot(marks, hx - 1 + s * 4, hy - 1, 0.95);
    }
    cut(ctx, body, c, holes, marks);
}

// ── 對手 ───────────────────────────────────────────

/** body 是紙、holes 是剪掉的洞、marks 是洞裡留下來沒剪斷的紙（眼珠） */
type Draw = (body: Path2D, holes: Path2D, marks: Path2D, p: Pose, bob: number) => void;

const goat: Draw = (body, holes, marks, p, bob) => {
    const nod = p.mood === 'happy' ? Math.sin(p.time * 12) * 0.12 : p.mood === 'aim' ? 0.16 : 0;
    const drop = p.mood === 'down' ? 9 : 0;
    oval(body, 3, -19 - bob + drop, 14, 8.6);
    oval(body, 10, -18 - bob + drop, 8.6, 8.4);
    for (const [x, k] of [[-6, 0], [-2, 1], [11, 0], [15, 1]] as const) tube(body, [x, -16 - bob + drop], [x + (k ? 1.4 : -1), -8], [x + (k ? 1 : -0.6), -1], 3, 1.7);
    tube(body, [17, -23 - bob + drop], [22, -25 - bob + drop], [22, -20 - bob + drop], 2.2, 1);
    // 頸上的長鬃
    tube(body, [-3, -22 - bob + drop], [-9, -28 - bob + drop], [-12, -33 - bob + drop], 7.4, 5.4);
    shape(body, [[-2, -30 - bob + drop], [5, -26 - bob + drop], [2, -23 - bob + drop], [6, -20 - bob + drop], [-4, -16 - bob + drop]]);
    const at = spin(-13, -35 - bob + drop, nod - p.look * 0.25);
    dot(body, ...at(0, 0), 6);
    tube(body, at(-2, 1), at(-7, 2), at(-12, 5), 4.8, 3);
    shape(body, [at(-9, 7), at(-4, 5), at(-6.5, 17)]);
    tube(body, at(2, -4), at(5, -13), at(13, -14), 2.7, 0.6);
    tube(body, at(-1, -5), at(1, -15), at(9, -17), 2.4, 0.5);
    shape(body, [at(4, -3), at(13, -4), at(5, 1)]);
    // 老花眼鏡，滑到鼻子上
    dot(body, ...at(-6.4, 0), 4.7);
    dot(holes, ...at(-6.4, 0), 3.7);
    dot(marks, ...at(-7.2, 0.6), 1.2);
    tube(marks, at(-2.9, -0.8), at(0, -1.6), at(3.4, -2), 0.01, 0.01);
};

const monkey: Draw = (body, holes, marks, p, bob) => {
    const wild = p.mood === 'happy' ? 1 : p.mood === 'aim' ? 0.6 : 0.25;
    const jump = Math.abs(Math.sin(p.time * (p.mood === 'idle' ? 3 : 8))) * (p.mood === 'down' ? 0 : wild * 7);
    const y = -jump - bob * 0.5 + (p.mood === 'down' ? 6 : 0);
    oval(body, 3, -13 + y, 8.6, 10.5);
    tube(body, [3, -20 + y], [0, -24 + y], [-1, -27 + y], 7, 6);
    tube(body, [6, -7 + y], [15, -9 + y * 0.6], [9, -1.4 + y * 0.3], 4, 2.4);
    tube(body, [0, -7 + y], [-10, -10 + y * 0.6], [-5, -1.4 + y * 0.3], 4, 2.4);
    oval(body, -7, -1.4 + y * 0.3, 4, 1.7);
    oval(body, 8, -1.4 + y * 0.3, 4, 1.7);
    // 兩手亂揮
    const swing = Math.sin(p.time * 11) * wild;
    tube(body, [-3, -22 + y], [-15, -24 + y + swing * 5], [-15 - swing * 3, -36 + y - swing * 5], 3.2, 2.1);
    tube(body, [7, -22 + y], [18, -22 + y - swing * 5], [16 + swing * 3, -34 + y + swing * 5], 3.2, 2.1);
    dot(body, -15 - swing * 3, -37 + y - swing * 5, 2.9);
    dot(body, 16 + swing * 3, -35 + y + swing * 5, 2.9);
    tube(body, [9, -6 + y], [24, -4], [23, -18 + y * 0.5], 2.2, 1.2);
    tube(body, [23, -18 + y * 0.5], [22, -25 + y * 0.5], [28, -24 + y * 0.5], 1.3, 0.8);
    dot(body, -2, -34 + y, 8.8);
    dot(body, 6.4, -35 + y, 3.4);
    oval(body, -8, -31.5 + y, 4.6, 3.8);
    dot(body, -4, -42 + y, 3);
    dot(body, 1, -42.4 + y, 2.6);
    // 獼猴的臉是光的
    dot(holes, -7.2, -35.2 + y, 3.1);
    dot(holes, -2.6, -35.2 + y, 3.1);
    oval(holes, -7.4, -31.4 + y, 4.2, 3.3);
    dot(marks, -7.6, -35.4 + y, 1.2);
    dot(marks, -3, -35.4 + y, 1.2);
    dot(marks, -9, -32.6 + y, 0.55);
    dot(marks, -7, -32.6 + y, 0.55);
    oval(marks, -7.8, -30.4 + y, 2.2, p.mood === 'happy' || p.mood === 'aim' ? 0.7 + wild : 0.35);
};

const magpie: Draw = (body, holes, _marks, p, bob) => {
    const flap = p.mood === 'happy' || p.mood === 'hurt' ? Math.sin(p.time * 18) : 0;
    const y = -bob * 0.6 + (p.mood === 'down' ? 6 : 0);
    // 站在木樁上，尾巴比身體還長
    shape(body, [[-5, 0], [-4, -12], [5, -12], [6, 0]]);
    oval(body, 1, -22 + y, 10.5, 7.4, 0.5);
    tube(body, [-4, -26 + y], [-8, -30 + y], [-9, -34 + y], 6.4, 5);
    tube(body, [8, -17 + y], [20, -10 + y + flap], [31, -1 + y * 0.4], 4.4, 2);
    tube(body, [8, -16 + y], [18, -8 + y], [25, 0], 3.4, 1.4);
    tube(body, [-1, -16 + y], [-1, -13 + y], [-2, -11.6], 1.2, 1);
    tube(body, [3, -16 + y], [3, -13 + y], [2.6, -11.6], 1.2, 1);
    if (Math.abs(flap) > 0.01 || p.mood === 'aim') {
        const up = p.mood === 'aim' ? 0.25 : 0.6 + flap * 0.6;
        for (let i = 0; i < 4; i++) {
            const reach = 25 - i * 3.4;
            const rise = up * (22 - i * 6.5);
            tube(body, [1 + i * 1.6, -24 + i * 1.4 + y], [reach * 0.45, -28 - rise * 0.9 + i * 2 + y], [reach, -26 - rise + i * 2.6 + y], 4.2, 1.3);
        }
    }
    const at = spin(-9.5, -35 + y, -p.look * 0.4 + (p.mood === 'aim' ? 0.12 : 0));
    dot(body, ...at(0, 0), 5.8);
    shape(body, [at(-4, -2.6), at(-14.5, 1.2), at(-4, 3)]);
    // 眼睛是一條橫線，在瞪你
    shape(holes, [at(-4.6, -2.6), at(0.6, -0.6), at(-3.4, 0.6)]);
    // 尾羽的白點
    for (const [x, yy] of [[17, -11.4], [22, -7.8], [27, -4.2]]) oval(holes, x, yy + y * 0.6, 1.9, 1.1, 0.7);
    shape(holes, [[-1, -24 + y], [8, -21.6 + y], [1, -19.6 + y]]);
};

const pangolin: Draw = (body, holes, _marks, p, bob) => {
    const curl = p.mood === 'hurt' || p.mood === 'down' ? 1 : p.mood === 'happy' ? 0 : 0.25;
    const y = -bob * 0.4;
    if (curl === 1) {
        // 縮成一顆球，只露一隻眼睛
        const roll = Math.sin(p.time * 5) * 0.12;
        dot(body, 2, -13, 13.5);
        tube(body, [12, -5], [18, -1], [6, -1.4], 4, 1.4);
        const at = spin(2, -13, roll);
        for (let ring = 0; ring < 3; ring++) {
            for (let i = 0; i < 9 - ring * 2; i++) {
                const a = (i / (9 - ring * 2)) * Math.PI * 2 + ring * 0.3;
                const r = 10.6 - ring * 3.5;
                const q = at(Math.cos(a) * r, Math.sin(a) * r);
                holes.moveTo(q[0] + 1.9, q[1]);
                holes.arc(q[0], q[1], 1.9, a - 1.1, a + 1.1);
                holes.closePath();
            }
        }
        return;
    }
    // 站起來、兩隻前爪捧在胸前，很緊張
    const shake = Math.sin(p.time * 24) * (p.mood === 'aim' ? 0.7 : 0.25);
    oval(body, 4 + shake, -15 + y, 9.4, 13, -0.12);
    tube(body, [9, -8 + y], [22, -2], [31, -2.4], 6.4, 1);
    tube(body, [1 + shake, -24 + y], [-3 + shake, -30 + y], [-8 + shake, -31 + y], 6.6, 4.2);
    const at = spin(-8 + shake, -31 + y, -p.look * 0.4);
    tube(body, at(0, 0), at(-6, 0.4), at(-14, 4), 4.6, 1.5);
    shape(body, [at(1, -3), at(5.6, -7.6), at(5, -1.4)]);
    tube(body, [-3 + shake, -20 + y], [-11 + shake, -20 + y], [-9 + shake, -15 + y], 2.6, 1.5);
    tube(body, [0, -5 + y], [-2, -3], [-4, -1.4], 4, 2);
    tube(body, [8, -5 + y], [9, -3], [6, -1.4], 4, 2);
    dot(holes, ...at(-3.4, -0.8), 1.3);
    // 鱗片
    for (let row = 0; row < 5; row++) {
        for (let i = 0; i < 3; i++) {
            const [sx, sy] = [2.5 + i * 4.2 + (row % 2) * 2 + shake + row * 0.5, -25 + row * 4.8 + i * 1.2 + y];
            holes.moveTo(sx - 1.7, sy);
            holes.quadraticCurveTo(sx, sy + 3.8, sx + 1.7, sy);
            holes.quadraticCurveTo(sx, sy + 1.4, sx - 1.7, sy);
            holes.closePath();
        }
    }
    for (let i = 0; i < 4; i++) {
        const sx = 16 + i * 4;
        const sy = -6.4 + i * 1.1;
        holes.moveTo(sx - 1.6, sy);
        holes.quadraticCurveTo(sx, sy + 3, sx + 1.6, sy);
        holes.quadraticCurveTo(sx, sy + 1.1, sx - 1.6, sy);
        holes.closePath();
    }
};

const mynah: Draw = (body, holes, marks, p, bob) => {
    const talk = p.mood === 'happy' || p.mood === 'aim' ? Math.abs(Math.sin(p.time * 13)) : 0;
    const y = -bob * 0.7 + (p.mood === 'down' ? 7 : 0);
    const tilt = p.mood === 'idle' ? Math.sin(p.time * 1.3) * 0.2 : 0;
    shape(body, [[-7, 0], [-5.4, -9], [6.4, -9], [8, 0]]);
    oval(body, 2, -21 + y, 9.6, 8.8, 0.7);
    tube(body, [7, -16 + y], [13, -9 + y], [17, -4 + y * 0.5], 4.6, 2.6);
    tube(body, [-3, -26 + y], [-6, -31 + y], [-6, -35 + y], 7, 6);
    tube(body, [-1, -14 + y], [-1, -11 + y], [-2, -8.6], 1.3, 1.2);
    tube(body, [4, -14 + y], [4, -11 + y], [4, -8.6], 1.3, 1.2);
    const at = spin(-6.4, -37 + y, tilt - p.look * 0.4);
    dot(body, ...at(0, 0), 6.6);
    // 額頭那撮毛
    for (const [x, h] of [[-5.4, 6], [-3.4, 8], [-1, 8.6], [1.6, 7]]) shape(body, [at(x - 1.6, -3.6), at(x - 2.6, -4.4 - h), at(x + 2, -4.2)]);
    shape(body, [at(-4, -2.4), at(-14.6, 0.4 - talk * 2), at(-4, 1.4)]);
    shape(body, [at(-4, 0.4), at(-13, 1.8 + talk * 4.4), at(-3, 3.6)]);
    dot(holes, ...at(-2.6, -1), 2.1);
    dot(marks, ...at(-3.1, -1), 0.9);
    // 翅膀上的白斑
    shape(holes, [[2, -22 + y], [11, -17.6 + y], [9, -13.6 + y], [4, -17 + y]]);
};

const bear: Draw = (body, holes, _marks, p, bob) => {
    const y = -bob * 0.5 + (p.mood === 'down' ? 9 : 0);
    const roar = p.mood === 'happy' ? 1 : 0;
    oval(body, 4, -21 + y, 15.4, 19);
    tube(body, [-4, -8 + y], [-7, -4], [-7, -2.4], 7.4, 5);
    tube(body, [12, -8 + y], [14, -4], [14, -2.4], 7.4, 5);
    oval(body, -9, -2, 7, 2.4);
    oval(body, 13, -2, 7.4, 2.4);
    tube(body, [-6, -32 + y], [-18, -28 + y - roar * 14], [-15 - roar * 3, -17 + y - roar * 30], 5.4, 4.2);
    tube(body, [15, -31 + y], [25, -25 + y - roar * 14], [19 + roar * 6, -16 + y - roar * 30], 5.6, 4.4);
    const at = spin(-1, -46 + y, -p.look * 0.2);
    oval(body, ...at(0, 0), 10.6, 9.6);
    dot(body, ...at(-7.4, -8), 3.8);
    dot(body, ...at(7.6, -8), 3.8);
    oval(body, ...at(-7, 3), 6.2, 4.6);
    dot(holes, ...at(-6.4, -1.8), 1.15);
    dot(holes, ...at(0.6, -1.8), 1.15);
    // 胸前的 V，是整張紙上剪得最大的洞
    shape(holes, [[-10, -34 + y], [-6.6, -35.4 + y], [0, -26 + y], [9, -36 + y], [12.4, -34.4 + y], [0.4, -20.4 + y]]);
};

const DRAW: Record<FoeId, Draw> = { goat, monkey, magpie, pangolin, mynah, bear };

export function drawFoe(ctx: Ctx, id: FoeId, c: Ink, p: Pose): void {
    const body = new Path2D();
    const holes = new Path2D();
    const marks = new Path2D();
    const bob = (Math.sin(p.time * 2.1) + 1) * 0.4;
    DRAW[id](body, holes, marks, p, bob);
    cut(ctx, body, c, holes, marks);
}
