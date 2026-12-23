/**
 * 地形產生：一維 midpoint displacement（fractal 山稜），可以再疊上一種山形。
 *
 * 產出的是一條「地表 y 座標」高度陣列（Canvas 座標，y 往下為正），
 * 均勻分佈在 0 ~ width 之間，中間位置用線性內插取值。
 * 地形不可破壞，所以整局只在 reset() 產生一次。
 *
 * 山形不只是好看：高山與峽谷逼你高高丟，山谷可以平射，竹林的對手站得比你高。
 */

import { TERRAIN } from './config';
import { clamp, lerp, smoothstep, type Rng } from './random';

/** 茶山、惡地、高山、海邊、峽谷、竹林、山谷 */
export type TerrainKind = 'tea' | 'badland' | 'peak' | 'coast' | 'canyon' | 'bamboo' | 'valley';

interface Shape {
    /** 抽一次亂數決定這座山，回傳「橫向位置 0~1 → 地表高度比例」（0 是畫布頂、1 是底） */
    profile(rng: Rng): (t: number) => number;
    /** 疊上去的細碎起伏：幅度（畫布高比例）與每次細分的衰減率 */
    amplitude: number;
    roughness: number;
    smoothing: number;
    minYRatio: number;
    maxYRatio: number;
}

/** 海平面高度比例；海邊的地表到這裡為止，再低就是水面 */
export const SEA_RATIO = 0.86;

const spread = (rng: Rng, center: number, range: number) => center + (rng() - 0.5) * 2 * range;
const hump = (t: number, center: number, width: number) => Math.exp(-(((t - center) / width) ** 2));
/** 0→1 的緩坡，中心在 center、寬 width */
const ramp = (t: number, center: number, width: number) => smoothstep((t - center) / width + 0.5);

export const SHAPES: Record<TerrainKind, Shape> = {
    tea: {
        profile(rng) {
            const [a, b, c] = [spread(rng, 0.3, 0.03), spread(rng, 0.52, 0.04), spread(rng, 0.73, 0.03)];
            const [ha, hb, hc] = [spread(rng, 0.17, 0.05), spread(rng, 0.31, 0.05), spread(rng, 0.15, 0.05)];
            return (t) => 0.8 - ha * hump(t, a, 0.1) - hb * hump(t, b, 0.12) - hc * hump(t, c, 0.09);
        },
        amplitude: 0.05, roughness: 0.4, smoothing: 10, minYRatio: 0.4, maxYRatio: 0.88,
    },
    badland: {
        profile(rng) {
            const phase = rng();
            const teeth = 8 + Math.floor(rng() * 4);
            const top = spread(rng, 0.27, 0.04);
            // 雨水切出來的溝：尖頂、窄谷，用三角波疊兩層
            const saw = (x: number) => 1 - 2 * Math.abs((x % 1) - 0.5);
            return (t) => {
                const middle = ramp(t, 0.26, 0.14) * (1 - ramp(t, 0.74, 0.14));
                return 0.8 - middle * (top + 0.1 * saw(t * teeth + phase) + 0.035 * saw(t * teeth * 2.7 + phase));
            };
        },
        amplitude: 0.05, roughness: 0.6, smoothing: 1, minYRatio: 0.36, maxYRatio: 0.88,
    },
    peak: {
        profile(rng) {
            const center = spread(rng, 0.5, 0.05);
            const shoulder = spread(rng, 0.68, 0.04);
            const top = spread(rng, 0.54, 0.03);
            return (t) =>
                0.84 - top * Math.exp(-Math.abs(t - center) / 0.14) - 0.12 * hump(t, shoulder, 0.05);
        },
        amplitude: 0.1, roughness: 0.56, smoothing: 1, minYRatio: 0.27, maxYRatio: 0.88,
    },
    coast: {
        profile(rng) {
            const mine = spread(rng, 0.68, 0.04);
            const theirs = spread(rng, 0.58, 0.05);
            const island = spread(rng, 0.5, 0.07);
            const rise = spread(rng, 0.2, 0.05);
            return (t) =>
                0.95 - (0.95 - mine) * (1 - ramp(t, 0.23, 0.07)) - (0.95 - theirs) * ramp(t, 0.77, 0.06)
                - rise * hump(t, island, 0.045);
        },
        amplitude: 0.05, roughness: 0.52, smoothing: 2, minYRatio: 0.45, maxYRatio: SEA_RATIO,
    },
    canyon: {
        profile(rng) {
            const top = spread(rng, 0.43, 0.03);
            const gorge = spread(rng, 0.5, 0.08);
            return (t) => {
                const mesa = ramp(t, 0.235, 0.05) * (1 - ramp(t, 0.765, 0.05));
                return 0.82 - mesa * (0.82 - top) + 0.4 * mesa * hump(t, gorge, 0.028) - 0.2 * (1 - ramp(t, 0.02, 0.05)) - 0.2 * ramp(t, 0.98, 0.05);
            };
        },
        amplitude: 0.035, roughness: 0.55, smoothing: 1, minYRatio: 0.36, maxYRatio: 0.88,
    },
    bamboo: {
        profile(rng) {
            const [a, b, c] = [spread(rng, 0.27, 0.02), spread(rng, 0.5, 0.05), spread(rng, 0.74, 0.02)];
            const rise = spread(rng, 0.1, 0.02);
            return (t) => 0.83 - rise * (ramp(t, a, 0.07) + ramp(t, b, 0.07) + ramp(t, c, 0.07));
        },
        amplitude: 0.05, roughness: 0.45, smoothing: 5, minYRatio: 0.42, maxYRatio: 0.88,
    },
    valley: {
        profile(rng) {
            const left = spread(rng, 0.6, 0.05);
            const right = spread(rng, 0.6, 0.05);
            const knoll = spread(rng, 0.5, 0.08);
            return (t) =>
                0.86 - (0.86 - left) * (1 - ramp(t, 0.3, 0.3)) - (0.86 - right) * ramp(t, 0.7, 0.3) - 0.07 * hump(t, knoll, 0.05);
        },
        amplitude: 0.05, roughness: 0.48, smoothing: 4, minYRatio: 0.42, maxYRatio: 0.88,
    },
};

export interface TerrainOptions {
    height: number;
    /** 地表最高處（畫布高度比例） */
    minYRatio?: number;
    /** 地表最低處 */
    maxYRatio?: number;
    roughness?: number;
    points?: number;
}

/**
 * 產生地形高度陣列。
 * @param rng 已設定種子的亂數來源
 */
export function generateTerrain(rng: Rng, options: TerrainOptions): number[] {
    const {
        height,
        minYRatio = TERRAIN.minYRatio,
        maxYRatio = TERRAIN.maxYRatio,
        roughness = TERRAIN.roughness,
        points = TERRAIN.points,
    } = options;

    const minY = height * minYRatio;
    const maxY = height * maxYRatio;
    const ys = new Array<number>(points);

    // 兩端點先隨機，再逐層對半細分
    ys[0] = lerp(minY, maxY, 0.35 + rng() * 0.5);
    ys[points - 1] = lerp(minY, maxY, 0.35 + rng() * 0.5);

    let step = points - 1;
    let amplitude = (maxY - minY) * 0.62;

    while (step > 1) {
        const half = step >> 1;
        for (let i = half; i < points; i += step) {
            const midpoint = (ys[i - half] + ys[i + half]) / 2;
            ys[i] = midpoint + (rng() - 0.5) * amplitude;
        }
        amplitude *= roughness;
        step = half;
    }

    smoothInPlace(ys, 2);

    for (let i = 0; i < points; i++) {
        ys[i] = clamp(ys[i], minY, maxY);
    }

    return ys;
}

/** 指定山形的地表。先抽山形再抽起伏，同一顆種子永遠是同一座山 */
export function generateShape(rng: Rng, height: number, kind: TerrainKind): number[] {
    const { profile, amplitude, roughness, smoothing, minYRatio, maxYRatio } = SHAPES[kind];
    const points = TERRAIN.points;
    const base = profile(rng);
    const noise = new Array<number>(points).fill(0);

    let swing = amplitude;
    for (let step = points - 1; step > 1; step >>= 1) {
        const half = step >> 1;
        for (let i = half; i < points; i += step) {
            noise[i] = (noise[i - half] + noise[i + half]) / 2 + (rng() - 0.5) * 2 * swing;
        }
        swing *= roughness;
    }

    const ys = noise.map((n, i) => height * (base(i / (points - 1)) + n));
    smoothInPlace(ys, smoothing);
    return ys.map((y) => clamp(y, height * minYRatio, height * maxYRatio));
}

/** 場外的地表：從邊緣緩緩往下降，打過頭的砲彈才有地方落 */
export function outerGroundY(edgeY: number, distance: number, height: number): number {
    return lerp(edgeY, Math.max(edgeY, height * TERRAIN.maxYRatio), smoothstep(distance / 220) * 0.7);
}

/** 移動平均，磨掉 midpoint displacement 留下的鋸齒 */
function smoothInPlace(ys: number[], passes: number): void {
    for (let pass = 0; pass < passes; pass++) {
        const source = ys.slice();
        for (let i = 1; i < ys.length - 1; i++) {
            ys[i] = (source[i - 1] + source[i] * 2 + source[i + 1]) / 4;
        }
    }
}

/**
 * 把砲台底下壓平成平台，邊緣做平滑融合避免出現直角斷崖。
 * @returns 平台高度（砲台的地面 y）
 */
export function flattenPad(ys: number[], width: number, padX: number): number {
    const spacing = width / (ys.length - 1);
    const half = TERRAIN.padHalfWidth;
    const blend = TERRAIN.padBlend;

    const from = Math.max(0, Math.floor((padX - half) / spacing));
    const to = Math.min(ys.length - 1, Math.ceil((padX + half) / spacing));

    let sum = 0;
    for (let i = from; i <= to; i++) sum += ys[i];
    const padY = sum / (to - from + 1);

    const outerFrom = Math.max(0, Math.floor((padX - half - blend) / spacing));
    const outerTo = Math.min(ys.length - 1, Math.ceil((padX + half + blend) / spacing));

    for (let i = outerFrom; i <= outerTo; i++) {
        const distance = Math.abs(i * spacing - padX);
        if (distance <= half) {
            ys[i] = padY;
        } else {
            const t = smoothstep((distance - half) / blend);
            ys[i] = lerp(padY, ys[i], t);
        }
    }

    return padY;
}

/** 取得任意 x 的地表 y（線性內插） */
export function groundYAt(ys: number[], width: number, x: number): number {
    const spacing = width / (ys.length - 1);
    const position = clamp(x / spacing, 0, ys.length - 1);
    const index = Math.floor(position);
    if (index >= ys.length - 1) return ys[ys.length - 1];
    return lerp(ys[index], ys[index + 1], position - index);
}
