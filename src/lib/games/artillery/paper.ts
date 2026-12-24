/**
 * 剪紙的基本功：顏色混合、紙紋、手剪的線、樹和房子的輪廓。
 * 輪廓都加進同一條 Path2D，一張紙一次填滿，才不會看到疊在一起的接縫。
 */
import { clamp, lerp, mulberry32, type Rng } from './random';

export type Ctx = CanvasRenderingContext2D;

export function mix(a: string, b: string, t: number): string {
    const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    const out = [0, 1, 2].map((i) => Math.round(lerp(channel(a, i), channel(b, i), clamp(t, 0, 1))));
    return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function alpha(hex: string, a: number): string {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return `rgba(${r},${g},${b},${a})`;
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    return canvas;
}

let grainTile: HTMLCanvasElement | null = null;
/** 紙紋：明暗各半的細點加幾根纖維，平均是零，疊上去不會改變顏色 */
export function paperGrain(): HTMLCanvasElement {
    if (grainTile) return grainTile;
    const size = 256;
    const tile = makeCanvas(size, size);
    const g = tile.getContext('2d')!;
    const image = g.createImageData(size, size);
    const rng = mulberry32(20260910);
    for (let i = 0; i < image.data.length; i += 4) {
        const v = rng();
        const light = v > 0.5;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = light ? 255 : 0;
        image.data[i + 3] = Math.abs(v - 0.5) * 34;
    }
    g.putImageData(image, 0, 0);
    g.lineWidth = 0.7;
    for (let i = 0; i < 70; i++) {
        const [x, y, a, l] = [rng() * size, rng() * size, rng() * Math.PI, 6 + rng() * 16];
        g.strokeStyle = rng() > 0.45 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.6) * l * 1.6, y + Math.sin(a + 0.6) * l * 1.6);
        g.stroke();
    }
    return (grainTile = tile);
}

export function grainOver(ctx: Ctx, x: number, y: number, w: number, h: number, strength = 1): void {
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.fillStyle = ctx.createPattern(paperGrain(), 'repeat')!;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
}

/** 一維雜訊，同一個 x 永遠同一個值，回傳 -1~1。corner 讓它轉折是尖的，像刀子切的 */
export function noise1D(seed: number, corner = false): (x: number) => number {
    const at = (i: number) => mulberry32((Math.imul(i, 374761393) ^ seed) >>> 0)() * 2 - 1;
    return (x) => {
        const i = Math.floor(x);
        const t = x - i;
        return lerp(at(i), at(i + 1), corner ? t : t * t * (3 - 2 * t));
    };
}

/** 不太圓的圓：剪刀轉出來的弧 */
export function blob(path: Path2D, x: number, y: number, r: number, seed: number, wobble = 0.012): void {
    const rng = mulberry32(seed);
    const waves = [2, 3, 5, 8].map((n) => ({ n, a: (rng() - 0.5) * 2, p: rng() * 7 }));
    const steps = 96;
    for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const k = 1 + wobble * waves.reduce((sum, w) => sum + (w.a * Math.sin(a * w.n + w.p)) / Math.sqrt(w.n / 2), 0);
        const [px, py] = [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k];
        i === 0 ? path.moveTo(px, py) : path.lineTo(px, py);
    }
    path.closePath();
}

/** 一圈尖角，正午的太陽 */
export function burst(path: Path2D, x: number, y: number, r: number, teeth: number, bite: number, turn = 0): void {
    for (let i = 0; i <= teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2 + turn;
        const k = i % 2 ? 1 - bite : 1;
        const [px, py] = [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k];
        i === 0 ? path.moveTo(px, py) : path.lineTo(px, py);
    }
    path.closePath();
}

/** 一圈雲邊：弧往外鼓 */
export function cloudRing(path: Path2D, x: number, y: number, r: number, seed: number, stretch = 1.5): void {
    const rng = mulberry32(seed);
    let a = rng() * 6;
    const end = a + Math.PI * 2;
    const point = (angle: number, k = 1) => [x + Math.cos(angle) * r * stretch * k, y + Math.sin(angle) * r * k] as const;
    path.moveTo(...point(a));
    while (a < end) {
        const next = Math.min(end, a + 0.2 + rng() * 0.28);
        const bulge = 1 + (next - a) * 0.62;
        const [c1, c2, p] = [point(a + (next - a) * 0.12, bulge), point(next - (next - a) * 0.12, bulge), point(next)];
        path.bezierCurveTo(...c1, ...c2, ...p);
        a = next;
    }
    path.closePath();
}

// ── 山上的東西。(x, y) 是腳底，h 是高度 ──────────────────

const polygon = (path: Path2D, points: [number, number][]) => {
    points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
};

export function pine(path: Path2D, x: number, y: number, h: number, rng: Rng): void {
    const w = h * (0.2 + rng() * 0.06);
    const tiers = 4;
    polygon(path, [[x - h * 0.02, y + 4], [x - h * 0.02, y - h * 0.3], [x + h * 0.02, y - h * 0.3], [x + h * 0.02, y + 4]]);
    for (let i = 0; i < tiers; i++) {
        const bottom = y - h * (0.12 + i * 0.2);
        const top = y - h * (0.45 + i * 0.185);
        const half = w * (1 - i * 0.23);
        path.moveTo(x, top);
        path.quadraticCurveTo(x + half * 0.35, bottom - h * 0.09, x + half, bottom);
        path.quadraticCurveTo(x, bottom - h * 0.05, x - half, bottom);
        path.quadraticCurveTo(x - half * 0.35, bottom - h * 0.09, x, top);
        path.closePath();
    }
}

export function tree(path: Path2D, x: number, y: number, h: number, rng: Rng): void {
    polygon(path, [[x - h * 0.05, y + 4], [x - h * 0.025, y - h * 0.5], [x + h * 0.025, y - h * 0.5], [x + h * 0.05, y + 4]]);
    for (let i = 0; i < 4; i++) {
        const a = rng() * Math.PI * 2;
        const r = h * (0.2 + rng() * 0.12);
        const [cx, cy] = [x + Math.cos(a) * h * 0.17, y - h * 0.66 + Math.sin(a) * h * 0.13];
        path.moveTo(cx + r, cy);
        path.arc(cx, cy, r, 0, Math.PI * 2);
    }
}

/** 檳榔樹：很高、很瘦、頭上一小撮 */
export function palm(path: Path2D, x: number, y: number, h: number, rng: Rng): void {
    const lean = (rng() - 0.5) * h * 0.12;
    const top = y - h * 0.86;
    path.moveTo(x - h * 0.022, y + 4);
    path.quadraticCurveTo(x - h * 0.012, y - h * 0.45, x + lean - h * 0.012, top);
    path.lineTo(x + lean + h * 0.012, top);
    path.quadraticCurveTo(x + h * 0.02, y - h * 0.45, x + h * 0.022, y + 4);
    path.closePath();
    const fronds = 7;
    for (let i = 0; i < fronds; i++) {
        const a = -Math.PI * (0.02 + (i / (fronds - 1)) * 0.96);
        const l = h * (0.24 + rng() * 0.05);
        const [cx, cy] = [x + lean, top];
        const [tx, ty] = [cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.75 + l * 0.3];
        const [mx, my] = [cx + Math.cos(a) * l * 0.55, cy + Math.sin(a) * l * 0.95];
        path.moveTo(cx, cy);
        path.quadraticCurveTo(mx, my - l * 0.09, tx, ty);
        path.quadraticCurveTo(mx, my + l * 0.13, cx, cy + l * 0.04);
        path.closePath();
    }
}

export function bamboo(path: Path2D, x: number, y: number, h: number, rng: Rng): void {
    const w = Math.max(2, h * (0.02 + rng() * 0.012));
    const lean = (rng() - 0.5) * h * 0.1;
    const joints = Math.max(4, Math.round(h / 38));
    for (let i = 0; i < joints; i++) {
        const [t0, t1] = [i / joints, (i + 1) / joints];
        const [x0, x1] = [x + lean * t0 * t0, x + lean * t1 * t1];
        const [y0, y1] = [y + 6 - h * t0, y + 6 - h * t1];
        const k = 1 - t0 * 0.45;
        polygon(path, [[x0 - w * k * 0.56, y0], [x1 - w * k * 0.44, y1 + 1.4], [x1 + w * k * 0.44, y1 + 1.4], [x0 + w * k * 0.56, y0]]);
    }
    const leaves = Math.round(5 + h / 34);
    for (let i = 0; i < leaves; i++) {
        const t = 0.42 + rng() * 0.58;
        const [cx, cy] = [x + lean * t * t, y - h * t];
        const side = rng() > 0.5 ? 1 : -1;
        const l = 12 + h * (0.05 + rng() * 0.05);
        const drop = l * (0.25 + rng() * 0.7);
        path.moveTo(cx, cy);
        path.quadraticCurveTo(cx + side * l * 0.6, cy - l * 0.05, cx + side * l, cy + drop);
        path.quadraticCurveTo(cx + side * l * 0.35, cy + drop * 0.35 + l * 0.12, cx, cy);
        path.closePath();
    }
}

/** 高壓電塔。台灣的山幾乎都有 */
export function pylon(path: Path2D, x: number, y: number, h: number): void {
    const bar = (x0: number, y0: number, x1: number, y1: number, w: number) => {
        const [dx, dy] = [x1 - x0, y1 - y0];
        const l = Math.hypot(dx, dy) || 1;
        const [nx, ny] = [(-dy / l) * w, (dx / l) * w];
        polygon(path, [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]);
    };
    const w = Math.max(0.55, h * 0.012);
    for (const s of [-1, 1]) {
        bar(x + s * h * 0.15, y + 3, x + s * h * 0.045, y - h * 0.62, w);
        bar(x + s * h * 0.045, y - h * 0.62, x, y - h, w);
    }
    for (let i = 0; i < 4; i++) {
        const [t0, t1] = [i * 0.155, (i + 1) * 0.155];
        const half = (t: number) => h * lerp(0.15, 0.045, t / 0.62);
        bar(x - half(t0), y - h * t0, x + half(t1), y - h * t1, w * 0.7);
        bar(x + half(t0), y - h * t0, x - half(t1), y - h * t1, w * 0.7);
    }
    for (const [t, l] of [[0.66, 0.2], [0.78, 0.17], [0.9, 0.12]]) bar(x - h * l, y - h * t, x + h * l, y - h * t, w);
}

export function house(path: Path2D, lights: Path2D, x: number, y: number, h: number, rng: Rng): void {
    const w = h * (0.7 + rng() * 0.5);
    const wall = h * 0.52;
    polygon(path, [[x - w / 2, y + 6], [x - w / 2, y - wall], [x + w / 2, y - wall], [x + w / 2, y + 6]]);
    path.moveTo(x - w * 0.66, y - wall + 1);
    path.quadraticCurveTo(x - w * 0.3, y - wall - h * 0.1, x, y - h);
    path.quadraticCurveTo(x + w * 0.3, y - wall - h * 0.1, x + w * 0.66, y - wall + 1);
    path.closePath();
    const s = h * 0.15;
    lights.rect(x - w * 0.24 - s / 2, y - wall * 0.72, s, s * 1.2);
    if (rng() > 0.35) lights.rect(x + w * 0.2 - s / 2, y - wall * 0.72, s, s * 1.2);
}

/** 廟：燕尾脊，兩層屋簷 */
export function temple(path: Path2D, lights: Path2D, x: number, y: number, h: number): void {
    const w = h * 1.25;
    const roof = (cy: number, half: number, rise: number) => {
        path.moveTo(x - half * 1.12, cy - rise * 0.75);
        path.quadraticCurveTo(x - half * 0.8, cy + rise * 0.1, x - half * 0.62, cy - rise * 0.62);
        path.quadraticCurveTo(x, cy - rise * 1.02, x + half * 0.62, cy - rise * 0.62);
        path.quadraticCurveTo(x + half * 0.8, cy + rise * 0.1, x + half * 1.12, cy - rise * 0.75);
        path.quadraticCurveTo(x + half * 1.02, cy + rise * 0.12, x + half * 0.92, cy + rise * 0.34);
        path.lineTo(x - half * 0.92, cy + rise * 0.34);
        path.quadraticCurveTo(x - half * 1.02, cy + rise * 0.12, x - half * 1.12, cy - rise * 0.75);
        path.closePath();
    };
    polygon(path, [[x - w * 0.46, y + 8], [x - w * 0.46, y - h * 0.4], [x + w * 0.46, y - h * 0.4], [x + w * 0.46, y + 8]]);
    polygon(path, [[x - w * 0.28, y - h * 0.4], [x - w * 0.28, y - h * 0.72], [x + w * 0.28, y - h * 0.72], [x + w * 0.28, y - h * 0.4]]);
    roof(y - h * 0.42, w * 0.6, h * 0.24);
    roof(y - h * 0.76, w * 0.4, h * 0.24);
    for (const i of [-2, -1, 0, 1, 2]) {
        const s = i === 0 ? h * 0.13 : h * 0.09;
        lights.rect(x + i * w * 0.165 - s / 2, y - h * (i === 0 ? 0.3 : 0.27), s, h * (i === 0 ? 0.3 : 0.17));
    }
    for (const i of [-1, 0, 1]) lights.rect(x + i * w * 0.15 - h * 0.035, y - h * 0.62, h * 0.07, h * 0.11);
}

/** 風力發電機。葉片不轉，因為這裡真的沒有風 */
export function windmill(path: Path2D, x: number, y: number, h: number, rng: Rng): void {
    polygon(path, [[x - h * 0.018, y + 4], [x - h * 0.008, y - h * 0.62], [x + h * 0.008, y - h * 0.62], [x + h * 0.018, y + 4]]);
    const turn = rng() * 2;
    for (let i = 0; i < 3; i++) {
        const a = turn + (i * Math.PI * 2) / 3;
        const l = h * 0.38;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const p = (along: number, across: number): [number, number] => [x + c * along - s * across, y - h * 0.62 + s * along + c * across];
        path.moveTo(...p(0, -h * 0.006));
        path.quadraticCurveTo(...p(l * 0.25, -h * 0.03), ...p(l, 0));
        path.lineTo(...p(0, h * 0.008));
        path.closePath();
    }
    path.moveTo(x + h * 0.016, y - h * 0.62);
    path.arc(x, y - h * 0.62, h * 0.016, 0, Math.PI * 2);
}

/** 天燈 */
export function skyLantern(path: Path2D, x: number, y: number, h: number): void {
    const w = h * 0.78;
    path.moveTo(x - w * 0.3, y);
    path.quadraticCurveTo(x - w * 0.56, y - h * 0.5, x - w * 0.44, y - h * 0.8);
    path.quadraticCurveTo(x, y - h * 1.16, x + w * 0.44, y - h * 0.8);
    path.quadraticCurveTo(x + w * 0.56, y - h * 0.5, x + w * 0.3, y);
    path.closePath();
}
