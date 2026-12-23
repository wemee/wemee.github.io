import { describe, expect, it } from 'vitest';
import { trailSpots } from '../map/basemap';
import { distanceKm } from '../map/sight';
import { LONGFAST, reachable, simulate, type MeshMode } from '../MeshSim';
import { hears, HOPS, PEOPLE, relay, topologyOf } from './mesh';
import { lanes } from './mesh-view';

const topo = topologyOf(PEOPLE);
const goal = PEOPLE.length - 1;
const who = (name: string) => PEOPLE.findIndex((p) => p.name === name);
const run = (mode: MeshMode, seed: number) => simulate(topo, { ...LONGFAST, mode }, seed);

describe('山上的人', () => {
  it('站在山徑上，名字不重複', () => {
    expect(new Set(PEOPLE.map((p) => p.name)).size).toBe(PEOPLE.length);
    for (const p of PEOPLE) expect(Math.min(...trailSpots.map((s) => distanceKm(p, s)))).toBeLessThan(0.15);
  });

  it('稜線喊不到登山口，五個人喊得到；不撞的話全山都到得了', () => {
    expect(hears(topo, 0, goal)).toBe(false);
    expect(PEOPLE.filter((_, i) => hears(topo, i, goal))).toHaveLength(5);
    expect(reachable(topo, HOPS).every(Boolean)).toBe(true);
  });

  it('排班：膝蓋痛的大哥，再請走錯路的人，就到了', () => {
    const has = new Set([0]);
    for (const [hop, from] of [0, who('膝蓋痛的大哥'), who('走錯路的人')].entries()) {
      expect(has.has(from)).toBe(true);
      relay(topo, from, has, 0, hop).fresh.forEach((i) => has.add(i));
    }
    expect(has.has(goal)).toBe(true);
  });

  it('只轉一次一定到不了', () => {
    const near = relay(topo, 0, new Set([0]), 0, 0).fresh;
    for (const i of near) expect(hears(topo, i, goal)).toBe(false);
  });
});

// 頁面第一次喊的那幾場是挑過的，文案照著它們寫，規則一改這裡要先知道
describe('第一次喊', () => {
  it('搶著喊：十三個人聽到，只有留守人沒有', () => {
    const { shouts, heardAt } = run('dedupe', 1);
    expect(shouts).toHaveLength(14);
    expect([...heardAt].map((t, i) => (t < Infinity ? -1 : i)).filter((i) => i >= 0)).toEqual([goal]);
    expect(shouts.some((s) => s.lost.includes(goal))).toBe(true);
  });
  it('只有閉嘴：先轉的人站在你旁邊，等於白轉', () => {
    const { shouts, heardAt } = run('counter', 1);
    expect(PEOPLE[shouts[1].from].name).toBe('拍雲海的人');
    expect(shouts[1].fresh).toEqual([]);
    expect(heardAt[goal]).toBe(Infinity);
  });
  it('兩條都訂：聽得最小聲的先轉，三棒送到，不到三秒', () => {
    const { shouts, heardAt } = run('meshtastic', 4);
    const first = shouts[1].from;
    expect(topo.snr[0][first]).toBe(Math.min(...[...topo.snr[0]].filter((v) => v > -Infinity)));
    expect(heardAt[goal]).toBeLessThan(3000);
    expect(shouts.length).toBe(4);
  });
  it('只有排順序：送得到，可是每個人都要講一次', () => {
    const { shouts, heardAt } = run('queue', 17);
    expect(heardAt[goal]).toBeLessThan(Infinity);
    expect(shouts).toHaveLength(15);
  });
});

it('時間帶：沒人搶就佔滿一條，搶的時候疊在一起', () => {
  const s = (start: number, end: number) => ({ start, end });
  expect(lanes([s(0, 5), s(6, 10), s(7, 11), s(12, 14)])).toEqual([{ at: 0, of: 1 }, { at: 0, of: 2 }, { at: 1, of: 2 }, { at: 0, of: 1 }]);
});
