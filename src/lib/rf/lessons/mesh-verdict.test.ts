import { describe, expect, it } from 'vitest';
import { trailSpots } from '../map/basemap';
import { distanceKm } from '../map/sight';
import { LONGFAST, simulate, type MeshMode, type Story, type Topology } from '../MeshSim';
import { mulberry32 } from '../radio';
import { hears, HOPS, moreOf, PEOPLE, topologyOf, type Person } from './mesh';
import { brokeAt, count, verdictOf } from './mesh-verdict';

const run = (topo: Topology, mode: MeshMode, seed: number) => simulate(topo, { ...LONGFAST, mode }, seed);
/** 頁面真的會擲到的那幾顆骰子 */
const dice = (n: number) => Array.from({ length: 40 }, (_, k) => 1000 + k * 7919 + n);

/** 講的每一句都要對得上流水帳 */
function check(text: string, story: Story, topo: Topology, people: Person[]) {
  const goal = people.length - 1;
  const { shouts, hushed, heardAt } = story;
  const relays = shouts.slice(1);
  const ok = heardAt[goal] < Infinity;
  const at = (i: number) => people[i].name;
  expect(ok, text).toBe(/送到了|才送到|往山下推|接得上/.test(text));
  if (text.includes('離你太近')) {
    // 轉的人喊得到的，在他開口之前就都聽過了；而且真的站在離你比較近的那一半
    for (const s of relays) {
      for (let i = 0; i < people.length; i++) if (hears(topo, s.from, i)) expect(heardAt[i], `${text}：${at(s.from)}→${at(i)}`).toBeLessThanOrEqual(s.start);
      expect(distanceKm(people[0], people[s.from]), text).toBeLessThan(distanceKm(people[0], people[goal]) / 2);
    }
  }
  if (/先轉，多(.+)個人聽到/.test(text)) expect(text).toContain(`多${count(relays[0].fresh.length)}個人`);
  if (text.includes('喊不到留守人')) for (const s of relays) expect(hears(topo, s.from, goal), text).toBe(false);
  if (text.includes('都閉嘴了') || text.includes('就閉嘴了')) {
    const spoke = new Set(shouts.map((s) => s.from));
    for (let i = 0; i < goal; i++) if (heardAt[i] < Infinity && !spoke.has(i)) expect(hushed.some((h) => h.node === i), `${text}：${at(i)}沒閉嘴`).toBe(true);
  }
  if (/撞在一起|同時開口/.test(text)) expect(shouts.some((s) => s.lost.length), text).toBe(true);
  if (text.includes('轉滿')) expect(Math.max(...shouts.map((s) => s.hop))).toBe(HOPS);
  if (text.includes('往山下推')) expect(relays[0].fresh.length, text).toBeGreaterThan(0);
  if (text.includes('白轉')) expect(relays[0].fresh.length, text).toBe(0);
}

describe('講評', () => {
  it('原本那十五個人、多來五個、十個、十五個人，講的都是真的發生的事', () => {
    const rnd = mulberry32(5);
    const seen = new Set<string>();
    for (let k = 0; k < 4; k++) {
      let people = PEOPLE;
      for (;;) {
        const topo = topologyOf(people);
        for (const mode of ['counter', 'meshtastic'] as const) {
          for (const seed of dice(people.length)) {
            const story = run(topo, mode, seed);
            check(verdictOf(mode, topo, story, people), story, topo, people);
            seen.add(story.heardAt[people.length - 1] < Infinity ? 'ok' : brokeAt(story));
          }
        }
        if (people.length >= 30) break;
        people = moreOf(people, trailSpots, rnd);
      }
    }
    // 兩種常見的斷法都有測到
    expect(seen).toContain('near');
    expect(seen).toContain('quiet');
  });

  it('先轉的人幫了忙卻沒送到，不會怪他離你太近', () => {
    const topo = topologyOf(PEOPLE);
    const seed = Array.from({ length: 4000 }, (_, k) => k).find((k) => {
      const s = run(topo, 'meshtastic', k);
      return s.heardAt[PEOPLE.length - 1] === Infinity && s.shouts[1].fresh.length > 0;
    })!;
    const story = run(topo, 'meshtastic', seed);
    const text = verdictOf('meshtastic', topo, story, PEOPLE);
    expect(text).not.toContain('太近');
    expect(text).toContain(`多${count(story.shouts[1].fresh.length)}個人聽到`);
  });

  it('數人頭', () => {
    expect([0, 2, 9, 10, 12, 20, 22, 30].map(count)).toEqual(['零', '兩', '九', '十', '十二', '二十', '二十二', '三十']);
  });
});
