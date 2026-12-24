import { expect, it } from 'vitest';
import { compareModes, LONGFAST } from '../MeshSim';
import { PEOPLE, topologyOf } from './mesh';

const topo = topologyOf(PEOPLE);
const at = (rules = {}, seed = 1) => Object.fromEntries(compareModes(() => topo, 200, { ...LONGFAST, ...rules }, seed).map((r) => [r.mode, r]));

it('各喊 200 次：亂喊幾乎到不了、只閉嘴一半、兩條都訂幾乎都到', () => {
  for (const seed of [1, 50_000]) {
    const r = at({}, seed);
    console.table(r);
    expect(r.dedupe.targetRatio).toBeLessThan(0.03);
    expect(r.counter.targetRatio).toBeGreaterThan(0.35);
    expect(r.counter.targetRatio).toBeLessThan(0.65);
    expect(r.meshtastic.targetRatio).toBeGreaterThan(0.92);
    expect(r.meshtastic.transmissions).toBeLessThan(r.dedupe.transmissions / 3);
  }
}, 60_000);

// 頁面上說：反應差多少、強多少聽得懂，這兩個假設改了結論也一樣
it('換掉假設的數字，搶著喊還是到不了', () => {
  for (const rules of [{ jitterMs: 30 }, { jitterMs: 400 }, { captureDb: 3 }, { captureDb: 10 }, { captureDb: Infinity }]) {
    const r = at(rules);
    expect(r.dedupe.targetRatio, JSON.stringify(rules)).toBeLessThan(0.1);
    expect(r.meshtastic.targetRatio, JSON.stringify(rules)).toBeGreaterThan(0.9);
  }
}, 60_000);
