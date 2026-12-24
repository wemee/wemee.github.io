/**
 * 好不好玩先不說，至少要公平：每座山都打得到、照著畫面上的字修真的會中，
 * 而且難度是慢慢變難，不是某一關突然撞牆。
 */
import { describe, expect, test, vi } from 'vitest';
import { ArtilleryAgent } from '@/lib/ai/agents/ArtilleryAgent';
import { ArtilleryCore } from './ArtilleryCore';
import { createCoach } from './coach';
import { FIELD, METRES_PER_UNIT } from './config';
import { FOES, type AimContext, type FoeId } from './foes';
import { SCENES } from './scenes';
import { fixFor, metres, powerFor, readShot, rulerNotes, shotToward } from './plan';
import { gaussian, mulberry32 } from './random';
import { aiSigmaForStage, enemyHpForStage, planStage } from './stage';
import type { TerrainKind } from './terrain';

// 一場對戰要試打好幾千發，機器忙的時候預設的 5 秒不夠
vi.setConfig({ testTimeout: 180_000 });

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

    test('海邊的砲台不會被推下水，也不會掛在崖壁上', () => {
        for (const seed of SEEDS) {
            const core = new ArtilleryCore({ seed, terrain: 'coast', enemyMaxHp: 400 });
            const { seaY } = core.getState();
            expect(seaY).not.toBeNull();
            while (!core.getState().over) {
                const side = core.getState().turn;
                // 打在牠背後，把牠往海的那邊推
                const target = core.centerOf(side === 'player' ? 'enemy' : 'player').x + 24 * core.facingOf(side);
                core.step(shotToward(core, side, target, [58]));
                for (const t of Object.values(core.getState().turrets)) {
                    expect(t.y).toBeLessThan(seaY!);
                    expect(Math.abs(core.groundAt(t.x + 13) - core.groundAt(t.x - 13)) / 26, `種子 ${seed}`).toBeLessThan(1.1);
                }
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

    /** 打一發，回傳標籤、提示和讀數 */
    const fire = (core: ArtilleryCore, angle: number, power: number, count = 1) => {
        const { lastShot } = core.step({ angle, power }).observation;
        const reading = readShot(core, lastShot!);
        return { ...reading, tip: createCoach(true).mine({ reading, hit: lastShot!.damage.enemy > 0, count, drift: 0 }) };
    };

    test.each(['badland', 'peak', 'canyon'] as TerrainKind[])('%s：第一發就撞山，標籤和提示都叫你丟高，不報公尺數', (terrain) => {
        for (const seed of SEEDS) {
            const core = new ArtilleryCore({ seed, terrain });
            const steep = powerFor(core, 'player', 45) === null;
            const { label, tip, blocked } = fire(core, 45, 50);
            expect(blocked).toBe(true);
            expect(label).not.toMatch(/公尺/);
            expect(tip).toMatch(/^撞山了/);
            if (steep) {
                expect(label).toMatch(/要(高|更高)/);
                expect(tip).toMatch(/往下多拉/);
            }
        }
    });

    test('連撞幾次就提醒幾次，輪到自己的時候還看得到', () => {
        const coach = createCoach(true);
        const core = new ArtilleryCore({ seed: 42, terrain: 'canyon' });
        for (let count = 1; count <= 5; count++) {
            const { lastShot } = core.step({ angle: 45, power: 50 }).observation;
            expect(coach.mine({ reading: readShot(core, lastShot!), hit: false, count, drift: 0 })).toMatch(/^撞山了/);
            core.step({ angle: 62, power: 100 });
            coach.pushed(-9);
            expect(coach.turn()).toMatch(/^撞山了/);
        }
    });

    test('同一個角度就過得去的話，叫你大力，不叫你丟高', () => {
        const core = new ArtilleryCore({ seed: 42, terrain: 'tea' });
        const { label, tip } = fire(core, 50, 50);
        expect(powerFor(core, 'player', 50)).not.toBeNull();
        expect(label).toMatch(/要大力/);
        expect(tip).toMatch(/再大力/);
        expect(rulerNotes({ short: '撞山', blocked: true, fix: { up: 0, more: 12 } })).toEqual({ angle: '', power: '要大力' });
    });

    test('丟太高飛不到，會叫你放低', () => {
        const core = new ArtilleryCore({ seed: 42, terrain: 'coast' });
        expect(fire(core, 86, 100, 3).tip).toMatch(/放低一點/);
    });

    test('照提示的方向改，一定找得到打得中的力道', () => {
        for (const terrain of PLACES) {
            for (const seed of SEEDS) {
                const core = new ArtilleryCore({ seed, terrain });
                for (const [angle, power] of [[45, 50], [30, 90], [60, 60], [80, 100]]) {
                    const fix = fixFor(core, 'player', angle, power);
                    expect(fix, `${terrain} ${seed} ${angle}`).not.toBeNull();
                    const shot = core.simulate('player', angle + fix!.up, power + fix!.more);
                    expect(ArtilleryCore.damageAt(shot.impact!, core.centerOf('enemy'), shot.hitTurret === 'enemy')).toBeGreaterThan(0);
                }
            }
        }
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

/**
 * 第一次玩的人。規則：只准讀畫面上寫出來的字（標籤和提示），字沒教的他就不會。
 * 要是哪天提示不說「丟高」了，他就會一直加力道撞同一面牆，下面的勝率會掉到 0。
 */
function novice(rng: () => number) {
    let angle = 45;
    let power = 50;
    let knowsRuler = false;
    const shake = (size: number) => gaussian(rng) * size;
    const degree = (word: string, [little, some, lots]: number[]) => (word === '一點點' ? little : word === '一點' ? some : lots);
    return {
        aim() {
            angle = Math.max(0, Math.min(88, angle + shake(0.8)));
            power = Math.max(8, Math.min(100, power + shake(0.6)));
            return { angle, power };
        },
        read(label: string, tip: string) {
            if (/力道差 1，大約差 10 公尺/.test(tip)) knowsRuler = true;
            const high = /要高(一點點|一點|很多)/.exec(label);
            const hard = /要大力(一點點|一點|很多)/.exec(label);
            const off = /(近|遠)了 (\d+) 公尺/.exec(label);
            if (/要更高、更大力/.test(label)) {
                angle += 6;
                power += 9;
            } else if (/放低一點/.test(tip)) angle -= 6;
            else if (high) angle += degree(high[1], [2.5, 5, 10]);
            else if (hard) power += degree(hard[1], [3, 8, 15]);
            else if (off) {
                const d = Number(off[2]);
                power += (off[1] === '近' ? 1 : -1) * (knowsRuler ? d / 10 : Math.min(12, d / 14));
                if (/丟高一點/.test(tip)) angle += 5;
            } else if (/飛出去/.test(label)) power -= 12;
        },
    };
}

async function duel(stage: number, seed: number) {
    const { foe, place } = planStage(stage);
    const core = new ArtilleryCore({ seed, terrain: place, enemyMaxHp: enemyHpForStage(stage) });
    const agent = new ArtilleryAgent({ core, foe: FOES[foe], rng: mulberry32(seed ^ 0x55), ...aiSigmaForStage(stage) });
    const player = novice(mulberry32(seed ^ 0x77));
    const coach = createCoach(true);
    const drift = ({ from, to }: { from: { x: number }; to: { x: number } }) => Math.sign(to.x - from.x) * metres(to.x - from.x);
    let shots = 0;
    let firstHit = 0;
    while (!core.getState().over && shots < 40) {
        const mine = core.step(player.aim()).observation.lastShot!;
        shots++;
        const reading = readShot(core, mine);
        const hit = mine.damage.enemy > 0;
        if (hit) firstHit ||= shots;
        coach.mine({ reading, hit, count: shots, drift: drift(mine.knockback.enemy) });
        if (core.getState().over) break;
        const theirs = core.step((await agent.predict(core.getState())).action).observation.lastShot!;
        if (theirs.damage.player > 0) coach.pushed(drift(theirs.knockback.player));
        player.read(reading.label, coach.turn() ?? '');
    }
    return { won: core.getState().winner === 'player', shots, firstHit: firstHit || shots };
}

describe('難度曲線：只看畫面上的字', () => {
    const play = async (stage: number, n: number) => {
        const games = [];
        for (let i = 0; i < n; i++) games.push(await duel(stage, 100 + stage * 31 + i * 7919));
        const hits = games.map((g) => g.firstHit).sort((a, b) => a - b);
        return { rate: games.filter((g) => g.won).length / n, shots: mean(games.map((g) => g.shots)), firstHit: hits[n >> 1] };
    };

    // 下限都比實測（各 120 場）低一截，擋的是「整關打不過」，不是抽樣的運氣
    test.each([
        [1, 0.75],
        [2, 0.6],
        [3, 0.55],
        [4, 0.5],
        [5, 0.5],
        [6, 0.35],
    ])('第 %i 關，新手的勝率至少 %f，而且前四發就打得到牠', async (stage, floor) => {
        const { rate, firstHit, shots } = await play(stage, 16);
        expect(rate).toBeGreaterThanOrEqual(floor);
        expect(firstHit).toBeLessThanOrEqual(4);
        expect(shots).toBeLessThan(10);
    });

    test('後面會輸，但不會沒機會', async () => {
        const late = [];
        for (const stage of [9, 10, 11, 12]) late.push((await play(stage, 6)).rate);
        expect(mean(late)).toBeGreaterThan(0.12);
        expect(mean(late)).toBeLessThan(0.7);
    });
});
