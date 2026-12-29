import { describe, expect, it } from 'vitest';
import { decode, dinner, encode, ORDERS, reachable, routeTo, seat, seatOf, sitAt, TRICKY, unanimous, vote, walk, wins, type Table } from './core';

const all = ORDERS.flatMap((_, row) => ORDERS.map((__, col) => seat(row, col)));

describe('難搞的那一桌', () => {
  it('頁面上寫的數字：24 種走法裡 火鍋 6、牛肉麵 10、熱炒 6、自助餐 2', () => {
    expect(ORDERS).toHaveLength(24);
    expect(wins(TRICKY)).toEqual([6, 10, 6, 2]);
  });

  it('自助餐只有兩條路，都是火鍋第三、自助餐壓軸', () => {
    const routes = ORDERS.filter((r) => dinner(TRICKY, r) === 3).map((r) => r.join(''));
    expect(routes).toEqual(['1203', '2103']);
  });

  it('三個人都覺得熱炒比自助餐好；別家沒有這種事', () => {
    expect(unanimous(TRICKY, 3)).toBe(2);
    expect([0, 1, 2].map((s) => unanimous(TRICKY, s))).toEqual([undefined, undefined, undefined]);
  });

  it('火鍋、牛肉麵、熱炒繞成一圈，都是 2 比 1', () => {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const v = vote(TRICKY, a, b);
      expect(v.winner).toBe(a);
      expect(v.hands.filter((h) => h === a)).toHaveLength(2);
      expect(vote(TRICKY, b, a).winner).toBe(a);
    }
  });

  it('自助餐只贏得了火鍋', () => {
    expect([0, 1, 2].filter((s) => vote(TRICKY, s, 3).winner === 3)).toEqual([0]);
  });

  it('走一趟剛好表決三次，留下來的一路帶著走', () => {
    const votes = walk(TRICKY, [1, 2, 0, 3]);
    expect(votes.map((v) => [v.held, v.fresh, v.winner])).toEqual([[1, 2, 1], [1, 0, 0], [0, 3, 3]]);
  });
});

describe('576 桌', () => {
  it('頁面上寫的數字：512 桌怎麼走都一樣，剩下 64 桌剛好九分之一', () => {
    const count = [0, 0, 0, 0, 0];
    for (const t of all) count[reachable(t).length]++;
    expect(count).toEqual([0, 512, 0, 34, 30]);
    expect((34 + 30) / 576).toBe(1 / 9);
  });

  it('晚一點出場不會更糟：往後挪一格，本來贏的還是贏', () => {
    for (const t of all) {
      for (const route of ORDERS) {
        const won = dinner(t, route);
        const at = route.indexOf(won);
        if (at === 3) continue;
        const later = [...route];
        [later[at], later[at + 1]] = [later[at + 1], later[at]];
        expect(dinner(t, later)).toBe(won);
      }
    }
  });

  it('吃得到的店都有一條壓軸的路，吃不到的沒有', () => {
    for (const t of all) for (const s of [0, 1, 2, 3]) expect(!!routeTo(t, s)).toBe(reachable(t).includes(s));
  });

  it('每一格來回對得上，換過店名也一樣', () => {
    for (let row = 0; row < 24; row++) {
      for (let col = 0; col < 24; col++) {
        for (const first of [ORDERS[0], ORDERS[17]]) {
          const t = sitAt(row, col, first);
          expect(t[0]).toEqual(first);
          expect(seatOf(t)).toEqual({ row, col });
          expect(reachable(t)).toHaveLength(reachable(seat(row, col)).length);
        }
      }
    }
  });
});

describe('網址', () => {
  it('來回一樣', () => {
    expect(encode(TRICKY)).toBe('0123-1230-2301');
    expect(decode(encode(TRICKY))).toEqual(TRICKY);
  });

  it('亂寫的都不收', () => {
    for (const bad of [null, '', '0123', '0123-1230-2301-0123', '0023-1230-2301', '0123-1230-<b>', '0123-1230-']) {
      expect(decode(bad), String(bad)).toBeUndefined();
    }
  });

  it('每一桌都寫得進網址', () => {
    for (const t of all) expect(decode(encode(t)) as Table).toEqual(t);
  });
});
