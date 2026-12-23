import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { best, createStore, read, write } from './store';

beforeEach(() => localStorage.clear());
afterEach(() => void vi.restoreAllMocks());

const breakStorage = () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('擋住', 'SecurityError');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('滿了', 'QuotaExceededError');
  });
};

describe('read／write', () => {
  it('沒有、壞掉、格式不對都回預設值', () => {
    expect(read('a', 7)).toBe(7);
    localStorage.setItem('a', '{壞掉');
    expect(read('a', 7)).toBe(7);
    localStorage.setItem('a', '{"x":1}');
    expect(read<number[]>('a', [], Array.isArray)).toEqual([]);
  });

  it('瀏覽器不給存也不炸', () => {
    breakStorage();
    expect(read('a', 'x')).toBe('x');
    expect(write('a', 1)).toBe(false);
    expect(best('a', 5)).toEqual({ value: 5, isNew: true });
  });
});

describe('best', () => {
  it('接手舊站存的純數字，寫回去的格式不變', () => {
    localStorage.setItem('stairsHighScore', '120');
    expect(best('stairsHighScore')).toEqual({ value: 120, isNew: false });
    expect(best('stairsHighScore', 120)).toEqual({ value: 120, isNew: false });
    expect(best('stairsHighScore', 121)).toEqual({ value: 121, isNew: true });
    expect(localStorage.getItem('stairsHighScore')).toBe('121');
  });

  it('越小越好；第一次一定是新紀錄；亂七八糟的分數不算', () => {
    expect(best('time', 30, { lower: true })).toEqual({ value: 30, isNew: true });
    expect(best('time', 31, { lower: true }).isNew).toBe(false);
    expect(best('time', 29.5, { lower: true })).toEqual({ value: 29.5, isNew: true });
    expect(best('time', NaN, { lower: true })).toEqual({ value: 29.5, isNew: false });
    expect(best('none')).toEqual({ value: null, isNew: false });
  });
});

describe('createStore', () => {
  type Save = { coins: number; items: string[] };
  const make = () =>
    createStore<Save>({
      key: 'farm',
      version: 2,
      fallback: { coins: 0, items: [] },
      migrate(old, from) {
        if (from === 0) return { coins: Number(old), items: [] };
        if (from === 1) return { ...old, items: [] };
        throw new Error('不認得');
      },
    });

  it('存了再讀', () => {
    make().save({ coins: 3, items: ['鋤頭'] });
    expect(make().load()).toEqual({ coins: 3, items: ['鋤頭'] });
  });

  it('從裸資料與舊版本升級，並且存回去', () => {
    localStorage.setItem('farm', '42');
    expect(make().load()).toEqual({ coins: 42, items: [] });
    expect(JSON.parse(localStorage.getItem('farm')!).v).toBe(2);
    localStorage.setItem('farm', '{"v":1,"data":{"coins":9}}');
    expect(make().load()).toEqual({ coins: 9, items: [] });
  });

  it('壞資料、比自己新的版本：備份原文再回預設值', () => {
    for (const raw of ['{壞掉', '{"v":9,"data":{}}']) {
      localStorage.setItem('farm', raw);
      expect(make().load()).toEqual({ coins: 0, items: [] });
      expect(localStorage.getItem('farm:broken')).toBe(raw);
    }
  });

  it('改到讀出來的預設值，不會污染下一次', () => {
    const store = make();
    store.load().items.push('x');
    expect(store.load().items).toEqual([]);
  });
});
