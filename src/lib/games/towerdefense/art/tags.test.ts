import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { ITEM_KINDS } from '../config';
import { TowerDefense } from '../core';
import type { AntKind } from '../types';
import { itemBox, overlap, placeTags, tagBox } from './tags';

/** 螢幕：桌子長寬比、縮放、看得到的範圍比桌子多出多少 css px */
const SCREENS = {
  '1280×800': { aspect: 1.95, scale: 1.24, side: 48, rim: 60, top: 32 },
  '1366×650': { aspect: 1.95, scale: 0.97, side: 238, rim: 60, top: 32 },
  '390×844': { aspect: 0.635, scale: 0.69, side: 8, rim: 8, top: 32 },
  '360×640': { aspect: 0.89, scale: 0.54, side: 8, rim: 8, top: 32 },
};

describe('下一波的紙條', () => {
  for (const [name, s] of Object.entries(SCREENS)) {
    it(`${name}：不管桌上擺成怎樣，都不出畫面、不蓋到擺好的東西、不互相疊`, () => {
      const css = 1 / s.scale;
      for (let seed = 0; seed < 30; seed++) {
        const rng = createRng(seed);
        const game = new TowerDefense({ aspect: s.aspect, seed: `tags-${seed}` });
        const { w, h, gates, cake } = game.layout;
        game.coins = 1e5;
        // 一半隨便擺，一半故意擺在門口附近
        for (let i = 0; i < 22; i++) {
          const g = rng.pick(gates);
          const [x, y] = i % 2 ? [rng.range(0, w), rng.range(0, h)] : [g.x - g.n.x * rng.range(50, 90) + g.n.y * rng.range(-70, 70), g.y - g.n.y * rng.range(50, 90) + g.n.x * rng.range(-70, 70)];
          const item = game.place(rng.pick(ITEM_KINDS), x, y);
          if (item && rng.chance(0.3)) game.upgrade(item.id);
        }
        const kinds: AntKind[] = ['worker', 'fire', 'soldier'];
        const groups = [0, 1, 2, 3].map((gate) => ({ gate, counts: kinds.slice(0, rng.int(1, 3)).map((k): [AntKind, number] => [k, rng.int(1, 40)]) }));
        const room = { x: Math.max(-s.side + 5, -s.rim) * css, y: 15 - s.top * css, width: 0, height: h - 15 + s.top * css };
        room.width = w - room.x * 2;
        const tags = placeTags({
          layout: game.layout, groups, items: game.items, taken: [], room, hem: { x: 17, top: 15 },
          trails: gates.map((g) => game.nav.trail(0, g, 8, cake.r)), cell: { w: 45 * css, h: 27 * css, gap: 9 * css },
        });
        expect(tags).toHaveLength(4);
        const boxes = tags.map(tagBox);
        boxes.forEach((b, i) => {
          expect(overlap(b, room) / (b.width * b.height), `種子 ${seed} 出畫面`).toBeGreaterThan(0.99);
          // 螢幕上不到 4×5 px 的邊角不算：框是方的，東西是圓的
          for (const item of game.items) expect(overlap(b, itemBox(item)) * s.scale ** 2, `種子 ${seed} 蓋到${item.kind}`).toBeLessThan(20);
          for (const o of boxes.slice(i + 1)) expect(overlap(b, o), `種子 ${seed} 疊到別張`).toBe(0);
        });
      }
    });
  }
});
