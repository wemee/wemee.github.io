/**
 * 戰場那張紙：最前面、幾乎全黑，只有剪掉的花紋透光。
 * 花紋沿著地形走，每座山一種：茶行、雨溝、松針、浪、岩層、竹葉、花磚。
 * 地形整關不變，所以開關時就剪好畫成一張圖，每一格只要貼上去。
 */
import { FIELD } from './config';
import { mulberry32 } from './random';
import { alpha as fade, bamboo, grainOver, makeCanvas, mix, palm, pine, tree } from './paper';
import type { Scene } from './scenes';
import type { TerrainKind } from './terrain';

export interface Field {
    /** 畫好的那張紙，與它蓋住的世界範圍 */
    image: HTMLCanvasElement;
    left: number;
    top: number;
    width: number;
    height: number;
    /** 海面（海邊才有） */
    sea: Path2D | null;
}

interface Cut {
    /** 地表線以下整片 */
    body: Path2D;
    edge: Path2D;
    /** 由淺到深一層層的鏤空，越深越暗 */
    carve: { path: Path2D; alpha: number }[];
    sea: Path2D | null;
}

/** 紙的範圍：鏡頭再怎麼跟著打過頭的砲彈跑也看不到邊 */
export const SHEET = { left: -480, top: 40, width: FIELD.width + 960, height: 740 };
/** 再大 iPhone 就不給畫了 */
const MAX_PIXELS = 15e6;

const LEFT = -760;
const RIGHT = FIELD.width + 760;
const BOTTOM = FIELD.height + 900;

type Stamp = (path: Path2D, x: number, y: number, tilt: number, k: number, rng: () => number) => void;

const place = (x: number, y: number, tilt: number) => {
    const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
    return (px: number, py: number) => [x + px * c - py * s, y + px * s + py * c] as const;
};

const poly = (path: Path2D, at: (x: number, y: number) => readonly [number, number], points: [number, number][]) => {
    points.forEach(([x, y], i) => (i ? path.lineTo(...at(x, y)) : path.moveTo(...at(x, y))));
    path.closePath();
};

/** 鋸齒紋與月牙紋是剪紙最基本的兩刀 */
const tooth: Stamp = (path, x, y, tilt) => poly(path, place(x, y, tilt), [[-2.6, 0], [2.6, 0], [0, 5.4]]);
const crescent: Stamp = (path, x, y, tilt, k) => {
    const at = place(x, y, tilt);
    path.moveTo(...at(-7 * k, 0));
    path.quadraticCurveTo(...at(0, 9 * k), ...at(7 * k, 0));
    path.quadraticCurveTo(...at(0, 3.6 * k), ...at(-7 * k, 0));
    path.closePath();
};
const dash: Stamp = (path, x, y, tilt, k) => {
    const at = place(x, y, tilt);
    path.moveTo(...at(-5.4, 0));
    path.quadraticCurveTo(...at(0, -2.5 * k), ...at(5.4, 0));
    path.quadraticCurveTo(...at(0, 2.5 * k), ...at(-5.4, 0));
    path.closePath();
};
const leaf: Stamp = (path, x, y, tilt, k) => {
    for (const side of [-1, 1]) {
        const at = place(x, y, tilt + side * 0.9 + Math.PI / 2);
        path.moveTo(...at(0, 0));
        path.quadraticCurveTo(...at(6 * k, -3.6 * k), ...at(15 * k, 0));
        path.quadraticCurveTo(...at(6 * k, 2 * k), ...at(0, 0));
        path.closePath();
    }
};
const gully: Stamp = (path, x, y, _tilt, k, rng) => {
    const h = (16 + rng() * 40) * k;
    const lean = (rng() - 0.5) * 9;
    path.moveTo(x - 1.6, y);
    path.lineTo(x + 1.6, y + 1);
    path.quadraticCurveTo(x + 2.4 + lean * 0.4, y + h * 0.6, x + lean, y + h);
    path.quadraticCurveTo(x - 1 + lean * 0.4, y + h * 0.5, x - 1.6, y);
    path.closePath();
};
const scale: Stamp = (path, x, y, _tilt, k) => {
    for (const r of [9.4, 5.6]) {
        path.moveTo(x - r * k, y);
        path.arc(x, y, r * k, Math.PI, 0);
        path.lineTo(x + (r - 1.9) * k, y);
        path.arc(x, y, (r - 1.9) * k, 0, Math.PI, true);
        path.closePath();
    }
};
const tile: Stamp = (path, x, y, tilt, k) => {
    const at = place(x, y, tilt);
    for (let i = 0; i < 4; i++) {
        const turn = place(0, 0, (i * Math.PI) / 2);
        const q = (px: number, py: number) => at(...turn(px * k, py * k));
        path.moveTo(...q(0, -1.4));
        path.quadraticCurveTo(...q(-4.4, -5), ...q(0, -10));
        path.quadraticCurveTo(...q(4.4, -5), ...q(0, -1.4));
        path.closePath();
    }
};

interface Band {
    depth: number;
    step: number;
    size: number;
    stamp: Stamp;
}

const BANDS: Record<TerrainKind, Band[]> = {
    tea: [
        ...[12, 22, 32, 42, 53, 65, 78, 92, 108].map((depth) => ({ depth, step: 14, size: 1, stamp: dash })),
    ],
    badland: [
        { depth: 13, step: 11, size: 0.8, stamp: gully },
        { depth: 46, step: 15, size: 1.1, stamp: gully },
        { depth: 92, step: 21, size: 1.2, stamp: gully },
    ],
    peak: [
        { depth: 14, step: 18, size: 0.9, stamp: crescent },
        { depth: 30, step: 18, size: 0.9, stamp: crescent },
        { depth: 52, step: 26, size: 1, stamp: leaf },
        { depth: 82, step: 34, size: 1.5, stamp: crescent },
        { depth: 112, step: 44, size: 1.7, stamp: crescent },
    ],
    coast: [
        { depth: 24, step: 21, size: 1, stamp: scale },
        { depth: 37, step: 21, size: 1, stamp: scale },
        { depth: 50, step: 21, size: 1, stamp: scale },
        { depth: 63, step: 21, size: 1, stamp: scale },
        { depth: 76, step: 21, size: 1, stamp: scale },
        { depth: 89, step: 21, size: 1, stamp: scale },
    ],
    canyon: [],
    bamboo: [
        { depth: 14, step: 24, size: 0.8, stamp: leaf },
        { depth: 40, step: 34, size: 1.1, stamp: leaf },
        { depth: 72, step: 46, size: 1.5, stamp: leaf },
        { depth: 112, step: 60, size: 1.8, stamp: leaf },
    ],
    valley: [
        { depth: 26, step: 27, size: 0.95, stamp: tile },
        { depth: 53, step: 27, size: 0.95, stamp: tile },
        { depth: 80, step: 27, size: 0.95, stamp: tile },
        { depth: 107, step: 27, size: 0.95, stamp: tile },
    ],
};

export interface FieldOptions {
    scene: Scene;
    seed: number;
    groundAt: (x: number) => number;
    seaY: number | null;
    /** 兩座砲台的位置，那附近不長草 */
    pads: number[];
    /** 一單位要幾個像素才夠細 */
    detail: number;
    /** 光源在世界座標的哪裡，離它近的洞比較亮 */
    light: { x: number; y: number };
}

export function buildField(o: FieldOptions): Field {
    const { left, top, width, height } = SHEET;
    const { scene } = o;
    const { body, edge, carve, sea } = cutField(scene.id, o.seed, o.groundAt, o.seaY, o.pads);
    const k = Math.min(o.detail, Math.sqrt(MAX_PIXELS / (width * height)));
    const image = makeCanvas(width * k, height * k);
    const g = image.getContext('2d')!;
    g.scale(k, k);
    g.translate(-left, -top);
    g.lineJoin = 'round';

    g.save();
    g.shadowColor = fade(mix(scene.ink, '#000000', 0.3), 0.7);
    g.shadowBlur = 17 * k;
    g.shadowOffsetY = -3 * k;
    g.fillStyle = scene.ink;
    g.fill(body);
    g.restore();
    g.strokeStyle = scene.rim;
    g.lineWidth = 2.2;
    g.stroke(body);
    g.fillStyle = scene.ink;
    g.fill(body);

    const lit = g.createRadialGradient(o.light.x, o.light.y, 40, o.light.x, o.light.y, 620);
    lit.addColorStop(0, mix(scene.carve, mix(scene.sky[0], scene.light.color, 0.6), 0.55));
    lit.addColorStop(1, scene.carve);
    g.fillStyle = lit;
    for (const { path, alpha } of carve) {
        g.globalAlpha = alpha;
        g.fill(path);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-atop';
    g.setTransform(1, 0, 0, 1, 0, 0);
    grainOver(g, 0, 0, image.width, image.height, 0.35);
    void edge;
    return { image, left, top, width, height, sea };
}

function cutField(kind: TerrainKind, seed: number, groundAt: (x: number) => number, seaY: number | null, pads: number[]): Cut {
    const rng = mulberry32(seed ^ 0x2f9b);
    const body = new Path2D();
    const edge = new Path2D();
    body.moveTo(LEFT, BOTTOM);
    for (let x = LEFT; x <= RIGHT; x += x < -10 || x > FIELD.width + 10 ? 8 : 1.875) {
        const y = groundAt(x);
        body.lineTo(x, y);
        x === LEFT ? edge.moveTo(x, y) : edge.lineTo(x, y);
    }
    body.lineTo(RIGHT, BOTTOM);
    body.closePath();

    const wet = (x: number) => seaY !== null && groundAt(x) >= seaY - 0.5;
    const near = (x: number, d: number) => pads.some((p) => Math.abs(p - x) < d);
    const tiltAt = (x: number, span: number) => Math.atan2(groundAt(x + span) - groundAt(x - span), span * 2);

    // 地表上的草木，只是裝飾，所以矮：砲彈會直接穿過去
    for (let x = LEFT; x < RIGHT; x += 5 + rng() * 16) {
        if (near(x, 44) || wet(x)) continue;
        const y = groundAt(x) + 1;
        const outside = x < -70 || x > FIELD.width + 70;
        if (outside && rng() > 0.72) {
            const h = 46 + rng() * 60;
            if (kind === 'peak' || kind === 'canyon') pine(body, x, y, h, rng);
            else if (kind === 'bamboo') bamboo(body, x, y, h * 2.2, rng);
            else if (kind === 'valley') tree(body, x, y, h * 0.7, rng);
            else palm(body, x, y, h, rng);
        } else if (rng() > 0.5) {
            for (let i = -1; i <= 1; i++) {
                const [h, lean] = [3 + rng() * 6, i * 2.4 + (rng() - 0.5) * 2];
                body.moveTo(x + i * 1.6 - 0.9, y + 2);
                body.quadraticCurveTo(x + i * 1.6, y - h * 0.5, x + i * 1.6 + lean, y - h);
                body.quadraticCurveTo(x + i * 1.6 + 1, y - h * 0.4, x + i * 1.6 + 0.9, y + 2);
                body.closePath();
            }
        }
    }

    const carve: Cut['carve'] = [];
    const first = new Path2D();
    if (kind !== 'coast') {
        for (let x = LEFT; x < RIGHT; x += 7.4) {
            const tilt = tiltAt(x, 3);
            if (Math.abs(tilt) > 1.15) continue;
            tooth(first, x, groundAt(x) + 5, tilt, 1, rng);
        }
        carve.push({ path: first, alpha: 0.8 });
    }

    const bands = BANDS[kind];
    bands.forEach((band, i) => {
        const path = new Path2D();
        for (let x = LEFT + (i % 2) * band.step * 0.5; x < RIGHT; x += band.step) {
            // 往下幾層就放鬆一點，不要死死跟著每個小起伏
            const span = 6 + band.depth * 0.5;
            const y = Math.max(groundAt(x), (groundAt(x - span) + groundAt(x + span)) / 2) + band.depth;
            const tilt = band.stamp === scale ? 0 : Math.max(-0.9, Math.min(0.9, tiltAt(x, span)));
            if (band.stamp === scale && !wet(x)) {
                // 海浪只剪在水裡；岸上是岩石，用月牙
                if (i % 2 === 0) crescent(path, x, y - 6, Math.max(-0.7, Math.min(0.7, tiltAt(x, span))), 0.9, rng);
                continue;
            }
            band.stamp(path, x, y, tilt, band.size, rng);
        }
        carve.push({ path, alpha: 0.72 * Math.exp(-band.depth / 62) + 0.05 });
    });

    if (kind === 'canyon') {
        // 岩層是水平的，跟地表無關：被切開的山才看得到
        for (let y = 200, row = 0; y < 640; y += 15, row++) {
            const path = new Path2D();
            for (let x = LEFT + rng() * 60; x < RIGHT; ) {
                const l = 26 + rng() * 90;
                const middle = x + l / 2;
                const roof = Math.max(groundAt(x), groundAt(x + l), groundAt(middle));
                if (y > roof + 14) {
                    path.moveTo(x, y);
                    path.quadraticCurveTo(middle, y - 2.2 - rng() * 1.6, x + l, y);
                    path.quadraticCurveTo(middle, y + 1.8 + rng() * 1.6, x, y);
                    path.closePath();
                }
                x += l + 9 + rng() * 26;
            }
            carve.push({ path, alpha: Math.max(0.04, 0.5 - row * 0.021) });
        }
    }

    let sea: Path2D | null = null;
    if (seaY !== null) {
        sea = new Path2D();
        for (let x = LEFT; x < RIGHT; x += 1) {
            if (!wet(x)) continue;
            const from = x;
            while (x < RIGHT && wet(x)) x += 4;
            sea.rect(from, seaY - 1, x - from, BOTTOM - seaY);
        }
    }
    return { body, edge, carve, sea };
}
