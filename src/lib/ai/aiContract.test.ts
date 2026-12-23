import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { StairsGameCore } from '@/lib/games/StairsGameCore';
import { StairsWeightsAgent } from '@/lib/ai/agents/StairsWeightsAgent';
import { LidarExtractor, SnakeAI } from '@/lib/games/SnakeAI';

const file = (p: string) => readFileSync(`public/models/${p}`);
const json = (p: string) => JSON.parse(file(p).toString());

test.each([
    ['mnist/model.json', '7aded364ce7699b1'],
    ['mnist/group1-shard1of1.bin', '6ab1b4000aef9b80'],
    ['stairs/model_weights.json', '16ab559172892a7c'],
    ['snake/snake_lidar_weights.json', 'b60c3c6623023dbb'],
    ['snake/snake_weights.json', '9125df39605c4cfa'],
])('模型檔沒被動過：%s', (p, sha) => {
    expect(createHash('sha256').update(file(p)).digest('hex').slice(0, 16)).toBe(sha);
});

describe('下樓梯 RL：觀察向量＋規則＋權重三者都沒變', () => {
    const w = json('stairs/model_weights.json').weights;
    const dense = (x: number[], l: { kernel: number[][]; bias: number[] }) =>
        l.bias.map((b, j) => x.reduce((s, v, i) => s + v * l.kernel[i][j], b));
    const agent = new StairsWeightsAgent() as any;
    agent.tf = { tensor2d: (d: number[][]) => d[0] };
    const act = (state: unknown) => {
        const h1 = dense(agent.observationToTensor(state), w.policy_layer1).map(Math.tanh);
        const logits = dense(dense(h1, w.policy_layer2).map(Math.tanh), w.action_logits);
        return (['left', 'right', 'none'] as const)[logits.indexOf(Math.max(...logits))];
    };
    test('種子 42 走 60 步，軌跡完全相同', () => {
        const core = new StairsGameCore();
        core.setSeed(42);
        let state = core.reset();
        let seq = '';
        for (let i = 0; i < 60; i++) {
            const a = act(state);
            seq += a[0];
            state = core.step(a).observation;
        }
        expect(seq).toBe('rlrlrlrlrlrlrrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlrlr');
        expect(state.player.x).toBeCloseTo(210, 3);
        expect(state.player.y).toBeCloseTo(217.5, 3);
        expect(state.score).toBe(13);
    });
});

test('貪吃蛇：28 維特徵與動作', async () => {
    const snake: [number, number][] = [[5, 5], [4, 5], [3, 5]];
    const f = new LidarExtractor().extract({ snake, food: [7, 2], direction: 3, gridWidth: 10, gridHeight: 10 });
    expect(f.map((v) => +v.toFixed(3))).toEqual([
        0.6, 0.5, 0.1, 0.5, 0.6, 0.5, 0.5, 0.5, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0.03, 0.002, 0.2, -0.3,
    ]);
    const ai = new SnakeAI({ extractor: new LidarExtractor() }) as any;
    ai.weights = json('snake/snake_lidar_weights.json');
    expect(ai.predict(snake, [7, 2], 3, 10, 10)).toBe(3);
});
