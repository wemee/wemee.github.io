import { describe, expect, it } from 'vitest';
import { BANDS, cutTo, HANDS, hump, mastFor, measure, peakGap, POLES, shareOf, tallest, TAIPEI_101_M } from '@/lib/rf/lessons/fresnel';
import { PLACES } from '@/lib/rf/map/places';
import { LORA_MHZ } from '@/lib/rf/map/sight';
import { doneText, gateText, GLYPHS, hillAria, pullText, pushText, puzzled, SENDING, sentText, span, START, type Push } from './words';

const cut = cutTo(PLACES.hut);
const gate = cutTo(PLACES.trailhead);
const hill = hump(cut);
const TOP = 27;
/** 山尖從最低推到最高 */
const climb = (step = 0.5) => Array.from({ length: Math.floor((TOP - hill.u) / step) + 1 }, (_, i) => hill.u + i * step);
const at = (u: number, more: Partial<Push> = {}, mhz = LORA_MHZ): Push => {
  const setup = { ...POLES, mhz, peak: { d: hill.d, u } };
  return { cut, setup, reading: measure(cut, setup), last: 'hill', dimmed: true, witnessed: true, ...more };
};
/** 句子裡那個「幾公尺」 */
const spoken = (text: string) => Number(/(\d+) 公尺/.exec(text)?.[1]);
const told = (p: Push) => pushText(p);
const read = ({ setup, reading }: Push) => hillAria(cut, setup, reading);

describe('山離視線幾公尺', () => {
  it('一開頁山在最低的地方：旁白和把手都說 31', () => {
    const start = at(hill.u, { dimmed: false, witnessed: false });
    expect(told(start)).toBe('山離視線 31 公尺，電一點都沒少。再推。');
    expect(read(start)).toContain('比視線低 31 公尺');
  });

  it('旁白和把手念的永遠是同一個數字，也就是山尖真的離視線多遠', () => {
    for (const { mhz } of BANDS) {
      for (const u of climb()) {
        const p = at(u, {}, mhz);
        const real = Math.abs(peakGap(cut, p.setup, p.setup.peak));
        expect(spoken(told(p))).toBe(spoken(read(p)));
        expect(Math.abs(spoken(told(p)) - real)).toBeLessThanOrEqual(real < 0.5 ? 1 : 0.5 + 1e-9);
      }
    }
  });

  it('往上推只會變小，碰到視線之後才開始變大', () => {
    const said = climb(0.1).map((u) => at(u)).map((p) => ({ clear: p.reading.clear, far: spoken(told(p)) }));
    const low = said.filter((s) => s.clear).map((s) => s.far);
    const high = said.filter((s) => !s.clear).map((s) => s.far);
    expect([low[0], low.at(-1), high[0], high.at(-1)]).toEqual([31, 1, 1, 17]);
    low.slice(1).forEach((far, i) => expect([0, 1]).toContain(low[i] - far));
    high.slice(1).forEach((far, i) => expect([0, 1]).toContain(far - high[i]));
  });

  it('說擋到的時候，擋到的就是手上推的這座', () => {
    for (const u of climb()) {
      const { setup, reading } = at(u);
      expect(reading.clear).toBe(peakGap(cut, setup, setup.peak) >= 0);
      if (!reading.clear) expect(tallest(cut, setup).d).toBeCloseTo(hill.d, 6);
    }
  });
});

describe('旁白不說反話', () => {
  it('剛碰到視線的時候就只剩 1/17，不管現在推到多高', () => {
    for (const u of [11, 15, 27]) expect(told(at(u))).toMatch(/^現在山才擋到視線，高出 \d+ 公尺。剛碰到的時候，電就只剩 1\/17 了。$/);
  });

  it('捏過之後說誰贏，剩得多的真的是他；差不多的時候不分勝負', () => {
    for (let mhz = 145; mhz <= 2437; mhz *= 1.13) {
      for (const u of climb(1)) {
        const p = at(u, { last: 'pinch' }, mhz);
        const text = told(p);
        const mine = shareOf(p.reading.lossDb);
        const lora = shareOf(measure(cut, { ...p.setup, mhz: LORA_MHZ }).lossDb);
        if (/鑽得過去|比較會繞/.test(text)) expect(mine).toBeGreaterThan(lora);
        if (/老遠就被啃到|比較慘/.test(text)) expect(mine).toBeLessThan(lora);
        const [, a, b] = /(一點都沒少|剩 [^，]+)，LoRa (一點都沒少|剩 [^。]+)。/.exec(text) ?? [, 1, 2];
        expect(a).not.toBe(b);
        if (/胖瘦都過不去/.test(text)) expect(Math.max(mine, lora)).toBeLessThan(0.55);
      }
    }
  });

  it('山屋的人只有看得到、卻收不到的時候才納悶', () => {
    for (const { mhz } of BANDS) {
      for (const u of climb()) {
        const { reading } = at(u, {}, mhz);
        if (!reading.clear || reading.lossDb < 0.05) expect(puzzled(reading, 3)).toBe(false);
      }
    }
    expect(climb().some((u) => puzzled(at(u).reading))).toBe(true);
  });

  it('往登山口擋著的是「還有一座」', () => {
    const { d, over } = tallest(gate, { ...HANDS, fromM: 4 });
    const p = { x: gate.from.x + ((gate.to.x - gate.from.x) * d) / gate.km, y: gate.from.y + ((gate.to.y - gate.from.y) * d) / gate.km };
    const away = (id: 'another' | 'blocker') => Math.hypot(PLACES[id].x - p.x, PLACES[id].y - p.y);
    expect(away('another')).toBeLessThan(0.2);
    expect(away('blocker')).toBeGreaterThan(1);
    expect(gateText(gate, { mastM: 4, standing: 4, towers: 0, need: 1600 })).toContain(`「還有一座」比視線高 ${Math.round(over)} 公尺`);
  });
});

it('每一個字都跟 Google 要過字體', () => {
  const need = mastFor(gate);
  const lines = [START, SENDING, sentText({ ...HANDS, fromM: 4 }), doneText({ ...HANDS, fromM: 4 })];
  for (const m of [1.5, 2.4, 3, 4, 9]) lines.push(pullText({ ...HANDS, fromM: m }, measure(cut, { ...HANDS, fromM: m })));
  for (const towers of [0, 1, 2, 3]) lines.push(gateText(gate, { mastM: 4, standing: towers * TAIPEI_101_M, towers, need }));
  lines.push(gateText(gate, { mastM: 4, standing: need, towers: 3, need }));
  for (let mhz = 145; mhz <= 2437; mhz *= 1.2) {
    for (const u of climb(2)) for (const last of ['hill', 'pinch'] as const) for (const witnessed of [true, false]) lines.push(told(at(u, { last, witnessed }, mhz)));
  }
  const missing = new Set([...lines.join('')].filter((c) => /\p{Script=Han}/u.test(c) && !GLYPHS.includes(c)));
  expect([...missing]).toEqual([]);
});
