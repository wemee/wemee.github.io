import { describe, test, expect } from 'vitest';
import { ArtilleryCore } from './ArtilleryCore';
import { ArtilleryAgent } from '@/lib/ai/agents/ArtilleryAgent';
import { mulberry32 } from './random';

const makeCore = (seed: number) => new ArtilleryCore({ seed });

describe('AI 對手', () => {
    test('固定誤差下的命中率落在合理區間 — 不會一發入魂也不會永遠打不到', async () => {
        const core = makeCore(42);
        const agent = new ArtilleryAgent({ core, rng: mulberry32(20260910) });
        const playerCenter = core.centerOf('player');

        let hits = 0;
        const samples = 120;
        for (let i = 0; i < samples; i++) {
            const plan = (await agent.predict(core.getState())).action;
            const shot = core.simulate('enemy', plan.angle, plan.power, false);
            if (!shot.impact) continue;
            const damage = ArtilleryCore.damageAt(shot.impact, playerCenter, shot.hitTurret === 'player');
            if (damage > 0) hits++;
        }

        const rate = hits / samples;
        expect(rate).toBeGreaterThan(0.15);
        expect(rate).toBeLessThan(0.75);
    });
});
