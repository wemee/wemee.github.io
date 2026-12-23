/**
 * 平衡用機器人跑整局來證明。改了 config.ts 的數字就看這裡。
 * 2026-12 調好時的中位數（各 7 局）：亂放 7～8 波、只會一招最多 12 波、會組合 21～24 波。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { casualBot, comboBot, newbieBot, onlyBot, playOut, tryKitchen, type Bot, type Result } from './bots';
import { ITEMS, ITEM_KINDS, RECIPES, RECIPE_IDS } from './config';
import type { ItemKind } from './types';

const GAMES = 3;
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

for (const [name, aspect] of [['桌機的橫桌', 1.95], ['手機的直桌', 0.62]] as const) {
  describe(name, { timeout: 240_000 }, () => {
    const play = (make: (seed: number) => Bot): Result[] =>
      Array.from({ length: GAMES }, (_, i) => playOut(make(i + 1), { seed: `balance-${i}`, aspect, maxWave: 40 }));
    let combo: Result[];
    let casual: Result[];
    const waves = (r: Result[]) => median(r.map((x) => x.wave));

    beforeAll(() => {
      combo = play((seed) => comboBot({ seed }));
      casual = play((seed) => casualBot(seed));
    }, 240_000);

    it('會組合的人撐的波數，是亂放的兩倍以上', () => {
      expect(waves(combo)).toBeGreaterThanOrEqual(waves(casual) * 2);
      expect(waves(casual)).toBeGreaterThanOrEqual(5);
      expect(waves(casual)).toBeLessThanOrEqual(11);
    });

    it('只會一招走不遠：任何一種東西買再多，都不到組合的七成', () => {
      for (const kind of ITEM_KINDS) {
        expect(waves(play((seed) => onlyBot(kind, { seed }))), kind).toBeLessThanOrEqual(waves(combo) * 0.7);
      }
    });

    it('只擺三樣就坐著等，不可能破十二波', () => {
      for (const kind of ['zapper', 'salt'] as const) {
        expect(waves(play((seed) => onlyBot(kind, { max: 3, seed })))).toBeLessThan(12);
      }
    });

    it('新手第一局大概三到八分鐘，不會一下就沒了也不會拖', () => {
      const minutes = median(play((seed) => newbieBot(seed)).map((r) => r.minutes));
      expect(minutes).toBeGreaterThan(3);
      expect(minutes).toBeLessThan(8);
    });

    it('再會玩也有輸的一天', () => {
      for (const r of combo) expect(r.wave).toBeLessThan(40);
    });

    it('六道菜每一道擺對位置，都比花差不多錢只買一種守得住', () => {
      const good = (kinds: ItemKind[]) => {
        const leaks = tryKitchen(kinds, { aspect });
        return leaks[Math.floor(leaks.length / 4)];
      };
      const cost = (kinds: ItemKind[]) => kinds.reduce((sum, k) => sum + ITEMS[k].tiers[0].cost, 0);
      // 同一種買兩份大約就是一道菜的錢；便宜的醬油和方糖買三份
      const single = Math.min(...ITEM_KINDS.map((k) => good(cost([k, k]) < 40 ? [k, k, k] : [k, k])));
      for (const id of RECIPE_IDS) expect(good(RECIPES[id].of), RECIPES[id].name).toBeLessThanOrEqual(single * 0.6);
    });
  });
}
