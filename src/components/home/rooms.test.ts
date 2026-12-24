import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { workById } from '@/data/works';
import { TRIOS } from '@/lib/home/trios';
import { plan, ROOMS } from './rooms';

describe('公寓的格局', () => {
  const { seats, rows } = plan(ROOMS);

  it('每一間都是 works.ts 裡的作品，沒有重複；別人的作品不會出現', () => {
    expect(new Set(ROOMS.map((r) => r.id)).size).toBe(ROOMS.length);
    for (const { id } of ROOMS) expect(workById(id), id).toBeTruthy();
    for (const { id } of TRIOS.flat()) expect(ROOMS.some((r) => r.id === id), id).toBe(true);
    expect(ROOMS.some((r) => ['yaya', 'fishbanks'].includes(r.id))).toBe(false);
  });

  it('兩邊一樣高、每一格都有人住、樓梯從頭通到底', () => {
    for (const column of [1, 3]) {
      const taken = seats.filter((s) => s.column === column).flatMap((s) => Array.from({ length: s.span }, (_, i) => s.row + i));
      expect(taken.sort((a, b) => a - b)).toEqual(Array.from({ length: rows }, (_, i) => i + 1));
    }
    expect(seats.find((s) => s.column === 2)).toMatchObject({ row: 1, span: rows });
  });

  it('兩邊的樓板錯開，不會排成一格一格的表', () => {
    const edges = (column: number) => new Set(seats.filter((s) => s.column === column && s.row > 1).map((s) => s.row));
    const right = [...edges(3)];
    expect([...edges(1)].filter((e) => right.some((r) => Math.abs(r - e) < 2)).length).toBeLessThanOrEqual(1);
  });

  it('少一間、多一間都排得起來', () => {
    for (let n = 3; n < ROOMS.length; n++) {
      const { seats: some, rows: tall } = plan(ROOMS.slice(0, n));
      for (const column of [1, 3]) expect(some.filter((s) => s.column === column).reduce((sum, s) => sum + s.span, 0)).toBe(tall);
    }
  });

  it('每一間都有等活的畫面載好之前先墊著的圖', () => {
    for (const { id } of ROOMS) expect(existsSync(`public/works/home/${id}.webp`) || existsSync(`public/works/${id}.webp`), id).toBe(true);
  });

  it('開場牆後的每一戶都有裁好的窄圖，桌機、手機各一張', () => {
    const missing = TRIOS.flat().flatMap(({ id }) => [`door-${id}.webp`, `door-${id}-slim.webp`]).filter((f) => !existsSync(`public/works/home/${f}`));
    expect(missing, '跑 node scripts/home-doors.mjs').toEqual([]);
  });
});
