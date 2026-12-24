/**
 * 背景的紙：天空一張（中間挖洞透光、一圈一圈往外暗），山四張。
 * 開關時先各自畫成一張圖，之後每一格只是把它們照景深錯開貼上去，
 * 所以可以放心用陰影與漸層，不影響幀率。
 */
import { clamp, lerp, mulberry32, smoothstep } from './random';
import {
    alpha, bamboo, blob, burst, cloudRing, grainOver, house, makeCanvas, mix, noise1D, palm, pine, pylon, temple, tree,
    windmill, type Ctx,
} from './paper';
import type { Scene, SheetSpec } from './scenes';

export interface BackdropLayout {
    /** 畫面大小（CSS px）與地平線在畫面上的高度 */
    width: number;
    height: number;
    horizon: number;
    /** 一個背景單位等於幾 CSS px */
    unit: number;
    /** 點陣圖解析度倍率（devicePixelRatio） */
    res: number;
}

interface Sheet {
    image: HTMLCanvasElement;
    depth: number;
    /** 圖的左上角相對於「畫面中央、地平線」 */
    left: number;
    top: number;
    width: number;
    height: number;
    floor: string;
}

export interface Backdrop {
    scene: Scene;
    layout: BackdropLayout;
    sky: HTMLCanvasElement;
    sheets: Sheet[];
    /** 光源在畫面上的位置，戰場的紙邊與山的透光都朝著它 */
    light: { x: number; y: number };
}

/** 天空圖比畫面大一圈，鏡頭移動時才不會露邊 */
const SKY_PAD = 48;

/** 手機的畫面窄，光源要往中間靠才看得到 */
export function lightAt(scene: Scene, layout: BackdropLayout): { x: number; y: number } {
    const squeeze = Math.min(1, (layout.width / layout.unit) / 1000);
    return {
        x: layout.width / 2 + scene.light.x * layout.unit * squeeze,
        y: layout.horizon + scene.light.y * layout.unit,
    };
}

function drawSky(scene: Scene, layout: BackdropLayout, seed: number): HTMLCanvasElement {
    const { width, height, unit, res } = layout;
    const [w, h] = [width + SKY_PAD * 2, height + SKY_PAD * 2];
    const image = makeCanvas(w * res, h * res);
    const g = image.getContext('2d')!;
    g.scale(res, res);
    const at = lightAt(scene, layout);
    const [cx, cy] = [at.x + SKY_PAD, at.y + SKY_PAD];
    const reach = Math.hypot(Math.max(cx, w - cx), Math.max(cy, layout.horizon + SKY_PAD - cy));
    const n = scene.sky.length;

    g.fillStyle = scene.sky[0];
    g.fillRect(0, 0, w, h);
    const r0 = Math.max(scene.light.r, 70) * unit;

    if (scene.light.r > 0) {
        const glow = g.createRadialGradient(cx, cy, r0 * 0.6, cx, cy, r0 * 2.1);
        glow.addColorStop(0, alpha(scene.light.color, 0.95));
        glow.addColorStop(1, alpha(scene.light.color, 0));
        g.fillStyle = glow;
        g.fillRect(0, 0, w, h);
        const disc = new Path2D();
        blob(disc, cx, cy, scene.light.r * unit, seed + 9, 0.006);
        g.fillStyle = scene.light.color;
        g.fill(disc);
        if (scene.id === 'canyon') moonFace(g, cx, cy, scene.light.r * unit, scene.sky[0]);
    }

    for (let i = 1; i < n; i++) {
        const t = i / (n - 1);
        const r = lerp(r0 * 1.62, reach * 0.92, Math.pow(t, 1.25));
        const hole = new Path2D();
        hole.rect(-50, -50, w + 100, h + 100);
        const radius = i === 1 ? r0 * 1.62 : r;
        if (scene.id === 'badland') burst(hole, cx, cy, radius * (i === 1 ? 1.32 : 1.1), 26 - i * 2, i === 1 ? 0.24 : 0.1, i * 0.05);
        else if (scene.id === 'peak' || scene.id === 'valley') cloudRing(hole, cx, cy, radius, seed + i * 31, scene.id === 'valley' ? 1.9 : 1.35);
        else blob(hole, cx, cy, radius, seed + i * 31, scene.id === 'canyon' ? 0.004 : 0.016);

        const color = scene.sky[i];
        const fill = g.createRadialGradient(cx, cy, radius * 0.9, cx, cy, radius * 1.7);
        fill.addColorStop(0, mix(color, scene.sky[i - 1], 0.22));
        fill.addColorStop(1, color);
        g.save();
        g.shadowColor = alpha(mix(scene.sky[n - 1], '#000000', 0.35), 0.42);
        g.shadowBlur = 20 * unit * res;
        g.shadowOffsetY = 5 * unit * res;
        g.fillStyle = fill;
        g.fill(hole, 'evenodd');
        g.restore();
        // 紙的厚度：洞緣受光的那一線
        g.strokeStyle = alpha(mix(color, scene.light.color, 0.6), 0.55);
        g.lineWidth = 1.1;
        g.stroke(hole);
    }

    if (scene.weather === 'stars' || scene.weather === 'lanterns') {
        const rng = mulberry32(seed ^ 0x51ab);
        g.fillStyle = scene.light.color;
        const count = Math.round((w * h) / 16000);
        for (let i = 0; i < count; i++) {
            const [x, y, s] = [rng() * w, rng() * h * 0.62, 0.8 + rng() * rng() * 2.6];
            if (Math.hypot(x - cx, y - cy) < r0 * 2.4) continue;
            g.globalAlpha = 0.35 + rng() * 0.6;
            // 針戳出來的洞是菱形
            g.beginPath();
            g.moveTo(x, y - s * 1.5);
            g.lineTo(x + s * 0.7, y);
            g.lineTo(x, y + s * 1.5);
            g.lineTo(x - s * 0.7, y);
            g.fill();
        }
        g.globalAlpha = 1;
    }
    grainOver(g, 0, 0, w, h, 0.9);
    return image;
}

/** 月亮上的兔子 */
function moonFace(g: Ctx, x: number, y: number, r: number, color: string): void {
    const rabbit = new Path2D();
    const oval = (cx: number, cy: number, rx: number, ry: number, turn = 0) => {
        rabbit.moveTo(x + cx * r + Math.cos(turn) * rx * r, y + cy * r + Math.sin(turn) * rx * r);
        rabbit.ellipse(x + cx * r, y + cy * r, rx * r, ry * r, turn, 0, Math.PI * 2);
    };
    oval(0.1, 0.28, 0.34, 0.25, -0.15);
    oval(0.3, 0.4, 0.2, 0.17);
    oval(-0.24, 0.02, 0.17, 0.15, 0.3);
    oval(-0.1, -0.32, 0.075, 0.25, 0.42);
    oval(-0.28, -0.32, 0.07, 0.24, 0.05);
    oval(-0.16, 0.5, 0.17, 0.06);
    oval(0.47, 0.22, 0.08, 0.08);
    g.fillStyle = alpha(color, 0.75);
    g.fill(rabbit);
}

/** 稜線：背景單位的 x → 高度（往上為正） */
function ridgeOf(spec: SheetSpec, seed: number): (x: number) => number {
    const sharp = spec.style === 'jag' || spec.style === 'peak' || spec.style === 'mesa';
    const big = noise1D(seed, sharp);
    const mid = noise1D(seed + 1, sharp);
    const fine = noise1D(seed + 2, true);
    const { rise, swing, hero } = spec;

    const heroAt = (x: number): number => {
        if (!hero) return -Infinity;
        const d = (x - hero.x) / hero.width;
        const lift = hero.height;
        if (spec.style === 'round') return lift * Math.exp(-d * d * 1.6);
        if (spec.style === 'island') return lift * Math.exp(-d * d * (d < 0 ? 2.6 : 1.1)) * (1 + 0.05 * mid(x / 30));
        if (spec.style === 'mesa') {
            // 平頂的山：上半是直的崖，下半是斜的碎石坡
            const a = Math.abs(d) + mid(x / 24) * 0.02;
            if (a < 0.42) return lift + mid(x / 40) * 3;
            if (a < 0.47) return lift * (1 - (a - 0.42) * 7);
            return lift * Math.max(0, 0.65 - (a - 0.47) * 0.75);
        }
        return lift * (1 - Math.abs(d) * 0.78) * (Math.abs(d) < 1.25 ? 1 : 0);
    };

    return (x) => {
        let base: number;
        switch (spec.style) {
            case 'round':
                base = rise + swing * (big(x / 210) * 0.8 + mid(x / 95) * 0.25);
                break;
            case 'island':
                base = rise + swing * 0.3 * big(x / 160);
                break;
            case 'mesa': {
                // 台地：一階一階，階跟階之間是陡坡而不是直角
                const v = (big(x / 170) + 1) * 1.6;
                const step = Math.floor(v) + smoothstep(clamp((v % 1) * 4 - 1.2, 0, 1));
                base = rise + swing * (step - 1.2) * 0.8 + fine(x / 26) * 2.4;
                break;
            }
            case 'jag':
                base = rise + swing * (big(x / 130) * 0.6 + (1 - 2 * Math.abs(mid(x / 46))) * 0.5) + fine(x / 15) * swing * 0.1;
                break;
            default:
                base = rise + swing * (big(x / 170) * 0.75 + mid(x / 62) * 0.35);
        }
        const height = Math.max(base, heroAt(x) + (sharp && spec.style !== 'mesa' ? fine(x / 34) * swing * 0.16 + mid(x / 62) * swing * 0.2 : 0));
        return height + (sharp ? fine(x / 11) * 1.6 : 0);
    };
}

function drawSheet(scene: Scene, spec: SheetSpec, index: number, layout: BackdropLayout, seed: number): Sheet {
    const { width, horizon, unit, res } = layout;
    const ridge = ridgeOf(spec, seed + index * 977);
    const rng = mulberry32(seed + index * 131);

    const half = (width / 2 + 110 + 620 * spec.depth) / unit;
    const tallest = Math.max(...(spec.props ?? []).map((p) => (p.kind === 'rows' ? 0 : p.size * 1.25)), 0);
    let peak = 0;
    for (let x = -half; x <= half; x += 8) peak = Math.max(peak, ridge(x));
    const up = peak + tallest + 34;
    const down = 230;

    const w = half * 2 * unit;
    const h = (up + down) * unit;
    const image = makeCanvas(w * res, h * res);
    const g = image.getContext('2d')!;
    g.scale(res * unit, res * unit);
    g.translate(half, up);

    const edge = new Path2D();
    const paper = new Path2D();
    paper.moveTo(-half - 20, down + 20);
    for (let x = -half - 20, first = true; x <= half + 20; x += 3, first = false) {
        const y = -ridge(x);
        paper.lineTo(x, y);
        first ? edge.moveTo(x, y) : edge.lineTo(x, y);
    }
    paper.lineTo(half + 20, down + 20);
    paper.closePath();

    const lights = new Path2D();
    let terraces = 0;
    for (const { kind, count, size } of spec.props ?? []) {
        if (kind === 'rows') {
            terraces = size;
            continue;
        }
        if (kind === 'pylon') {
            for (let i = 0; i < count; i++) {
                const x = lerp(-half * 0.8, half * 0.9, (i + 0.5) / count);
                pylon(paper, x, -ridge(x), size * (0.85 + i * 0.08));
            }
            continue;
        }
        for (let i = 0; i < count; i++) {
            const x = kind === 'temple' ? spec.hero?.x ?? -150 : lerp(-half, half, (i + rng() * 0.9) / count);
            const y = -ridge(x);
            const s = size * (0.7 + rng() * 0.5);
            if (kind === 'pine') pine(paper, x, y, s, rng);
            else if (kind === 'tree') tree(paper, x, y, s, rng);
            else if (kind === 'palm') palm(paper, x, y, s, rng);
            else if (kind === 'bamboo') bamboo(paper, x, y, s, rng);
            else if (kind === 'house') house(paper, lights, x, y, s, rng);
            else if (kind === 'temple') temple(paper, lights, x, y, size);
            else if (kind === 'windmill') windmill(paper, x, y, s, rng);
        }
    }

    const at = lightAt(scene, layout);
    const [lx, ly] = [(at.x - width / 2) / unit, (at.y - horizon) / unit];
    // 逆光：離光源近的地方紙會透
    const through = g.createRadialGradient(lx, ly, 20, lx, ly, 520);
    through.addColorStop(0, mix(spec.color, scene.light.color, 0.42 * (1 - spec.depth)));
    through.addColorStop(0.45, mix(spec.color, scene.light.color, 0.12 * (1 - spec.depth)));
    through.addColorStop(1, spec.color);

    g.save();
    g.shadowColor = alpha(mix(spec.color, '#000000', 0.6), 0.5);
    g.shadowBlur = 15 * unit * res;
    g.shadowOffsetY = -3 * unit * res;
    g.fillStyle = through;
    g.fill(paper);
    g.restore();

    g.save();
    g.clip(paper);
    if (terraces) {
        g.strokeStyle = alpha(mix(spec.color, scene.haze, 0.5), 0.55);
        g.lineWidth = 1.5;
        g.setLineDash([7, 3.2]);
        for (let k = 1; k < 16; k++) {
            g.lineDashOffset = k * 4.7;
            g.beginPath();
            for (let x = -half; x <= half; x += 8) g.lineTo(x, -ridge(x) * (1 - k * 0.012) + k * terraces);
            g.stroke();
        }
        g.setLineDash([]);
    }
    const mist = g.createLinearGradient(0, -spec.rise * 0.75, 0, 70);
    mist.addColorStop(0, alpha(scene.haze, 0));
    mist.addColorStop(1, alpha(scene.haze, 0.62 - spec.depth * 0.42));
    g.fillStyle = mist;
    g.fillRect(-half, -up, half * 2, up + down);
    g.strokeStyle = alpha(mix(spec.color, scene.rim, 0.75), 0.75);
    g.lineWidth = 1.6;
    g.stroke(edge);
    g.restore();

    g.fillStyle = mix(scene.sky[0], scene.light.color, 0.5);
    g.fill(lights);

    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.setTransform(1, 0, 0, 1, 0, 0);
    grainOver(g, 0, 0, w * res, h * res, 0.9);
    g.restore();

    return {
        image,
        depth: spec.depth,
        left: -half * unit,
        top: -up * unit,
        width: w,
        height: h,
        floor: mix(spec.color, scene.haze, 0.62 - spec.depth * 0.42),
    };
}

export function buildBackdrop(scene: Scene, layout: BackdropLayout, seed: number): Backdrop {
    return {
        scene,
        layout,
        sky: drawSky(scene, layout, seed),
        sheets: scene.sheets.map((spec, i) => drawSheet(scene, spec, i, layout, seed)),
        light: lightAt(scene, layout),
    };
}

export interface BackdropView {
    /** 鏡頭離開平常位置多少（CSS px），與放大幾倍 */
    shiftX: number;
    shiftY: number;
    zoom: number;
    /** 進場：每張紙 0（還沒進來）~1（就定位） */
    enter: (index: number) => number;
}

export function drawBackdrop(ctx: Ctx, backdrop: Backdrop, view: BackdropView): void {
    const { width, height, horizon } = backdrop.layout;
    const skyShift = Math.max(-SKY_PAD, Math.min(SKY_PAD, -view.shiftX * 0.035));
    const skyRise = Math.max(-SKY_PAD, Math.min(SKY_PAD, -view.shiftY * 0.05));
    ctx.drawImage(backdrop.sky, -SKY_PAD + skyShift, -SKY_PAD + skyRise, width + SKY_PAD * 2, height + SKY_PAD * 2);

    backdrop.sheets.forEach((sheet, i) => {
        const k = 1 + (view.zoom - 1) * sheet.depth * 0.7;
        const t = view.enter(i);
        // 進場時左右交錯著插進來，像一張張放進燈箱
        const slide = (1 - t) * (i % 2 ? 1 : -1) * width * 0.5;
        const sink = (1 - t) * 60;
        const x = width / 2 + sheet.left * k - view.shiftX * sheet.depth + slide;
        const y = horizon + sheet.top * k - view.shiftY * sheet.depth + sink;
        ctx.drawImage(sheet.image, x, y, sheet.width * k, sheet.height * k);
        const bottom = y + sheet.height * k;
        if (bottom < height) {
            ctx.fillStyle = sheet.floor;
            ctx.fillRect(0, bottom - 1, width, height - bottom + 1);
        }
    });
}
