/**
 * 平衡用機器人跑整局來證明。改了 config.ts 的數字就看這裡。
 * 2026-12 調好時的中位數（各 5 局）：亂放 6～8 波、只會一招最多 13 波、會組合 19～22 波。
 * 同樣約 45 元守 20 隻，第 6 波硬度漏掉幾隻：鴻門宴 4～5、煽風點火 3～5，只買一種最好也漏 16。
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

    describe('食譜擺對位置，漏掉的明顯比花差不多錢只買一種少', () => {
      // 二十四種隨機擺法由好到壞排，前四分之一當作「擺對位置」
      const good = (kinds: ItemKind[], hardness: number) => {
        const leaks = tryKitchen(kinds, { aspect, hardness });
        return leaks[Math.floor(leaks.length / 4)];
      };
      const cost = (kinds: ItemKind[]) => kinds.reduce((sum, k) => sum + ITEMS[k].tiers[0].cost, 0);
      // 同一種買兩份大約就是一道菜的錢；便宜的醬油和方糖買三份
      const single = (hardness: number) =>
        Math.min(...ITEM_KINDS.map((k) => good(cost([k, k]) < 40 ? [k, k, k] : [k, k], hardness)));

      it('第 6 波的硬度，六道都是', () => {
        const alone = single(6);
        for (const id of RECIPE_IDS) expect(good(RECIPES[id].of, 6), RECIPES[id].name).toBeLessThanOrEqual(alone * 0.6);
      });

      it('第 9 波的硬度，導電、鴻門宴、煽風點火還撐得住', () => {
        const alone = single(9);
        for (const id of ['conduct', 'trap', 'bellows'] as const) expect(good(RECIPES[id].of, 9), RECIPES[id].name).toBeLessThanOrEqual(alone * 0.6);
      });
    });
  });
}
