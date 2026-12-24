/**
 * 結局的構圖：紙插進來之後，狗、旗子和最後一發的紙條都要完整露在外面。
 * 放不下的紙條整張不畫，畫面上不會有半截字。
 */
import { describe, expect, test } from 'vitest';
import { ArtilleryCore } from './ArtilleryCore';
import { endingCamera, growOf, LABEL_H, layoutOf } from './layout';
import { placeLabels, toScreen, type ActorView, type Box, type Trace } from './renderer';
import { planStage } from './stage';

const STAGES = [1, 2, 3, 4, 5, 6, 7];
const SEEDS = [42, 7, 2026, 31337];
/** 尺寸、紙的上緣、兩張名牌。紙的上緣是在瀏覽器裡量到的，寫字或按鈕多一排就會變 */
const phonePlates = (w: number): Box[] => [{ x: 12, y: 62, w: 132, h: 50 }, { x: w - 188, y: 62, w: 176, h: 72 }];
const PHONES = [
    { width: 390, height: 844, sheet: 596 },
    { width: 390, height: 664, sheet: 416 },
    { width: 375, height: 560, sheet: 312 },
    { width: 360, height: 640, sheet: 390 },
];
const WIDE = [
    { width: 1280, height: 800, sheet: 560, plates: [{ x: 38, y: 74, w: 210, h: 56 }, { x: 1002, y: 74, w: 240, h: 78 }] },
    { width: 844, height: 390, sheet: 218, plates: [{ x: 25, y: 74, w: 143, h: 55 }, { x: 643, y: 74, w: 176, h: 78 }] },
];
/** 近了一點、近很多、卡在半路、自己腳邊、打過頭 */
const LANDINGS = [-24, -105, -240, -420, -640, 60, 210];

const ctx = {
    font: '',
    measureText: (text: string) => ({ width: [...text].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 1 : 0.6), 0) * Number(/([\d.]+)px/.exec(ctx.font)?.[1]) }) as TextMetrics,
};

const cores = new Map<string, ArtilleryCore>();
const coreOf = (stage: number, seed: number) => {
    const key = `${stage}:${seed}`;
    if (!cores.has(key)) cores.set(key, new ArtilleryCore({ seed, terrain: planStage(stage).place }));
    return cores.get(key)!;
};

function lose(size: { width: number; height: number; sheet: number }, plates: Box[], stage: number, seed: number, miss: number, label: string) {
    const core = coreOf(stage, seed);
    const { player, enemy } = core.getState().turrets;
    const layout = layoutOf(size.width, size.height, core.getState());
    const x = enemy.x + miss;
    const floor = core.groundAt(x);
    const camera = endingCamera({ ...size, plates, wish: layout.rest, actors: [player, enemy], landing: { x, y: floor } });
    const trace = { side: 'player', points: [], apex: { x, y: 0 }, impact: { x, y: floor }, targetX: enemy.x, floor, label, blocked: false, fix: null, rank: 0 } as Trace;
    const view = { ...size, camera, plates, apron: layout.apron, traces: [trace], actors: { player: { x: player.x, groundY: player.y }, enemy: { x: enemy.x, groundY: enemy.y } } as Record<'player' | 'enemy', ActorView> };
    const size1 = growOf(camera.zoom) * camera.zoom;
    const feet = [player, enemy].map((t) => toScreen(view, t.x, t.y));
    return { view, labels: placeLabels(ctx, view), feet, poles: feet.map((f) => f.y - 94 * size1), zoom: camera.zoom / layout.rest.zoom };
}

describe('輸掉的畫面', () => {
    test.each(PHONES)('手機 $width×$height：狗、旗子、紙條都沒被蓋到', (size) => {
        const plates = phonePlates(size.width);
        for (const stage of STAGES) for (const seed of SEEDS) for (const miss of LANDINGS) {
            const at = `第 ${stage} 關 種子 ${seed} 差 ${miss}`;
            const { labels, feet, poles } = lose(size, plates, stage, seed, miss, '落海，近了 52 公尺');
            expect(labels, at).toHaveLength(1);
            const [{ x, y, w, show }] = labels;
            expect(show, at).toBe(1);
            expect(y + LABEL_H / 2, at).toBeLessThanOrEqual(size.sheet - 6);
            expect(x - w / 2, at).toBeGreaterThanOrEqual(0);
            expect(x + w / 2, at).toBeLessThanOrEqual(size.width);
            for (const foot of feet) expect(foot.y, at).toBeLessThan(size.sheet - 6);
            expect(poles[0], at).toBeGreaterThan(plates[0].y + plates[0].h);
            expect(poles[1], at).toBeGreaterThan(plates[1].y + plates[1].h);
        }
    });

    test.each(WIDE)('$width×$height：紙條完整、腳沒被蓋到', (size) => {
        for (const stage of STAGES) for (const seed of SEEDS) for (const miss of LANDINGS) {
            const at = `第 ${stage} 關 種子 ${seed} 差 ${miss}`;
            const { labels, feet } = lose(size, size.plates, stage, seed, miss, '落海，近了 52 公尺');
            for (const l of labels) expect(l.y + LABEL_H / 2, at).toBeLessThanOrEqual(size.sheet);
            for (const foot of feet) expect(foot.y, at).toBeLessThan(size.sheet);
            if (size.height > 500) expect(labels[0]?.show, at).toBe(1);
        }
    });

    test('紙高到放不下的時候，紙條整張不畫', () => {
        const { view } = lose(PHONES[1], phonePlates(390), 6, 42, -105, '近了 52 公尺');
        const [{ y }] = placeLabels(ctx, view);
        expect(placeLabels(ctx, { ...view, sheet: y })).toHaveLength(0);
        expect(placeLabels(ctx, { ...view, plates: [{ x: 0, y: y - 60, w: 390, h: 60 }] })).toHaveLength(0);
    });
});
