/**
 * 好不好玩先不說，至少要公平：每座山都打得到、讀得到誤差、照著誤差修真的會中，
 * 而且難度是慢慢變難，不是某一關突然撞牆。
 */
import { describe, expect, test, vi } from 'vitest';
import { ArtilleryAgent } from '@/lib/ai/agents/ArtilleryAgent';
import { ArtilleryCore } from './ArtilleryCore';
import { FIELD, METRES_PER_UNIT } from './config';
import { FOES, type AimContext, type FoeId } from './foes';
import { SCENES } from './scenes';
import { readShot, shotToward } from './plan';
import { gaussian, mulberry32 } from './random';
import { aiSigmaForStage, enemyHpForStage, planStage } from './stage';
import type { TerrainKind } from './terrain';

// 一場對戰要試打好幾千發，機器忙的時候預設的 5 秒不夠
vi.setConfig({ testTimeout: 90_000 });

const PLACES = Object.keys(SCENES) as TerrainKind[];
const SEEDS = [42, 7, 1234, 2026, 99999, 31337];
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

describe('七座山', () => {
    test.each(PLACES)('%s：雙方都有打得中的角度與力道', (terrain) => {
        for (const seed of SEEDS) {
            const core = new ArtilleryCore({ seed, terrain });
            for (const side of ['player', 'enemy'] as const) {
                const foe = side === 'player' ? 'enemy' : 'player';
                const x = core.centerOf(foe).x;
                const shot = core.simulate(side, ...Object.values(shotToward(core, side, x)) as [number, number]);
                expect(shot.impact, `${terrain} ${seed} ${side}`).not.toBeNull();
                expect(Math.abs(shot.impact!.x - x)).toBeLessThan(24);
            }
        }
    });

    test('打到畫面外也有落點，讀得到差多少', () => {
        const core = new ArtilleryCore({ seed: 42, terrain: 'tea' });
        const { observation } = core.step({ angle: 45, power: 74 });
        expect(observation.lastShot!.impact!.x).toBeGreaterThan(FIELD.width);
        expect(readShot(core, observation.lastShot!).label).toMatch(/^遠了 \d+ 公尺$/);
    });

    test('海邊的砲台不會被推下水', () => {
        for (const seed of SEEDS.slice(0, 3)) {
            const core = new ArtilleryCore({ seed, terrain: 'coast', enemyMaxHp: 400 });
            const { seaY } = core.getState();
            expect(seaY).not.toBeNull();
            while (!core.getState().over) {
                const side = core.getState().turn;
                const target = core.centerOf(side === 'player' ? 'enemy' : 'player').x;
                core.step(shotToward(core, side, target, [58]));
                for (const t of Object.values(core.getState().turrets)) expect(t.y).toBeLessThan(seaY!);
            }
        }
    });

    test('六種對手配七座山，42 關不重複', () => {
        const seen = new Set(Array.from({ length: 42 }, (_, i) => planStage(i + 1)).map((p) => `${p.foe}:${p.place}`));
        expect(seen.size).toBe(42);
    });
});

describe('提示說的話是真的', () => {
    test('力道差 1，大約差 10 公尺', () => {
        const gains: number[] = [];
        for (const seed of SEEDS) {
            const core = new ArtilleryCore({ seed, terrain: 'tea' });
            const { angle, power } = shotToward(core, 'player', core.centerOf('enemy').x + 60, [52]);
            const [a, b] = [power, power + 2].map((p) => core.simulate('player', angle, p, false).impact!.x);
            gains.push(((b - a) / 2) * METRES_PER_UNIT);
        }
        expect(mean(gains)).toBeGreaterThan(8);
        expect(mean(gains)).toBeLessThan(12);
    });

    test('把牠往後推，同一組數字就不夠遠；炸過來就太遠', () => {
        const seen = new Set<number>();
        for (const offset of [-34, 34]) {
            const core = new ArtilleryCore({ seed: 42, terrain: 'tea' });
            const aim = shotToward(core, 'player', core.centerOf('enemy').x + offset);
            const { observation } = core.step(aim);
            const drift = observation.turrets.enemy.x - observation.lastShot!.knockback.enemy.from.x;
            expect(Math.abs(drift)).toBeGreaterThan(2);
            seen.add(Math.sign(drift));
            const before = observation.lastShot!.impact!.x - observation.lastShot!.knockback.enemy.from.x;
            const again = core.simulate('player', aim.angle, aim.power, false).impact!.x - observation.turrets.enemy.x;
            expect(Math.sign(again - before)).toBe(-Math.sign(drift));
        }
        expect(seen.size).toBe(2);
    });

    test('撞到山會說撞山，不會叫你少拉一點', () => {
        const core = new ArtilleryCore({ seed: 42, terrain: 'peak' });
        const { observation } = core.step({ angle: 20, power: 95 });
        expect(readShot(core, observation.lastShot!).label).toMatch(/^撞山/);
    });
});

describe('六種脾氣', () => {
    const context = (over: Partial<AimContext>): AimContext => ({
        ideal: { angle: 50, power: 60 }, angleSigma: 4, powerSigma: 8, shot: 0, hurt: 0, playerError: null, gauss: () => 0, ...over,
    });
    /** 用固定種子抽很多次，看誤差的大小 */
    const spread = (id: FoeId, over: Partial<AimContext>) => {
        const rng = mulberry32(5);
        return Math.sqrt(mean(Array.from({ length: 600 }, () => (FOES[id].aim(context({ ...over, gauss: () => gaussian(rng) })).power - 60) ** 2)));
    };

    test('老花羊：角度準，力道飄', () => {
        const aim = FOES.goat.aim(context({ gauss: () => 1 }));
        expect(Math.abs(aim.angle - 50) / 4).toBeLessThan(0.4);
        expect(Math.abs(aim.power - 60) / 8).toBeGreaterThan(0.9);
    });
    test('急性子獼猴：一發比一發大力，然後從頭來', () => {
        const powers = [0, 1, 2, 3, 4, 5].map((shot) => FOES.monkey.aim(context({ shot })).power);
        for (let i = 1; i < 5; i++) expect(powers[i]).toBeGreaterThan(powers[i - 1]);
        expect(powers[5]).toBe(powers[0]);
    });
    test('記仇藍鵲：越打越準，中過彈更準', () => {
        expect(spread('magpie', { shot: 5 })).toBeLessThan(spread('magpie', { shot: 0 }) * 0.6);
        expect(spread('magpie', { shot: 2, hurt: 2 })).toBeLessThan(spread('magpie', { shot: 2 }) * 0.75);
    });
    test('學人精八哥：你偏多少，牠就偏多少', () => {
        expect(FOES.mynah.aim(context({ playerError: 7 })).power).toBe(67);
        expect(FOES.mynah.aim(context({ playerError: -4 })).power).toBe(56);
    });
    test('膽小穿山甲：丟得比別人都高', async () => {
        const angles: Partial<Record<FoeId, number>> = {};
        for (const id of ['pangolin', 'goat'] as FoeId[]) {
            const core = new ArtilleryCore({ seed: 42, terrain: 'coast' });
            core.step({ angle: 62, power: 100 });
            const agent = new ArtilleryAgent({ core, foe: FOES[id], angleSigma: 0, powerSigma: 0 });
            angles[id] = (await agent.predict(core.getState())).action.angle;
        }
        expect(angles.pangolin!).toBeGreaterThan(angles.goat! + 10);
    });
});

/** 一個會看標籤修彈道的普通人：第一發亂猜，之後照差的公尺數修，手有點抖 */
function human(core: ArtilleryCore, rng: () => number) {
    let angle = 52;
    let power = 62 + gaussian(rng) * 9;
    return () => {
        const { lastPlayer } = memory.get(core) ?? {};
        if (lastPlayer) {
            const { error, label } = lastPlayer;
            if (label.startsWith('撞山')) {
                angle = Math.min(75, angle + 7);
                power += 3;
            } else if (error !== null) power -= (error * METRES_PER_UNIT) / 10 + gaussian(rng) * 1.1;
            else power -= 8;
        }
        power = Math.max(20, Math.min(100, power));
        return { angle, power };
    };
}
const memory = new WeakMap<ArtilleryCore, { lastPlayer?: ReturnType<typeof readShot> }>();

async function duel(stage: number, seed: number) {
    const { foe, place } = planStage(stage);
    const core = new ArtilleryCore({ seed, terrain: place, enemyMaxHp: enemyHpForStage(stage) });
    const agent = new ArtilleryAgent({ core, foe: FOES[foe], rng: mulberry32(seed ^ 0x55), ...aiSigmaForStage(stage) });
    const player = human(core, mulberry32(seed ^ 0x77));
    let shots = 0;
    while (!core.getState().over && shots < 40) {
        const { observation } = core.step(player());
        shots++;
        memory.set(core, { lastPlayer: readShot(core, observation.lastShot!) });
        if (!observation.over) core.step((await agent.predict(core.getState())).action);
    }
    return { won: core.getState().winner === 'player', shots };
}

describe('難度曲線', () => {
    const play = async (stages: number[], n: number) => {
        const games = [];
        for (const stage of stages) for (let i = 0; i < n; i++) games.push(await duel(stage, 100 + stage * 31 + i * 7919));
        return { rate: games.filter((g) => g.won).length / games.length, shots: mean(games.map((g) => g.shots)) };
    };

    test('照著標籤修，第一關幾乎都過得去，後面會輸但不會沒機會', async () => {
        const first = await play([1], 16);
        const late = await play([8, 9, 10, 11, 12], 4);
        expect(first.rate).toBeGreaterThan(0.75);
        expect(first.shots).toBeLessThan(9);
        expect(late.rate).toBeLessThan(first.rate);
        expect(late.rate).toBeGreaterThan(0.15);
    });
});
