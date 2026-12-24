import { describe, expect, it } from 'vitest';
import { product, readNumbers, wantsNext } from './parse';

const read = (s: string) => readNumbers(s).numbers.map(String);

describe('讀數字', () => {
  it.each([
    ['1920×1080', ['1920', '1080']],
    ['1920x1080', ['1920', '1080']],
    ['1920 * 1080', ['1920', '1080']],
    ['12, 18、30', ['12', '18', '30']],
    ['12,18,30', ['12', '18', '30']],
    ['12\n18\r\n30\n', ['12', '18', '30']],
    ['12\t18\t30', ['12', '18', '30']],
    ['12 和 18', ['12', '18']],
    ['16:9', ['16', '9']],
    ['１２，１８', ['12', '18']],
    ['  42  ', ['42']],
    ['-12 18', ['-12', '18']],
    ['−12', ['-12']],
    ['007', ['7']],
    ['0', ['0']],
    ['', []],
  ])('%j', (text, want) => {
    expect(read(text)).toEqual(want);
    expect(readNumbers(text).bad).toEqual([]);
  });

  it('三位一撇：單獨一個當成一個數，但是把另一種讀法也交出去', () => {
    expect(readNumbers('1,920')).toEqual({ numbers: [1920n], bad: [], other: [1n, 920n] });
    expect(read('1,920 × 1,080')).toEqual(['1920', '1080']);
    expect(read('1,234,567 89')).toEqual(['1234567', '89']);
    // 有一段不是三位一撇，那一撇就是分隔
    expect(read('12,180 5,6')).toEqual(['12', '180', '5', '6']);
  });

  it('次方', () => {
    expect(read('2^67-1')).toEqual(['147573952589676412927']);
    expect(read('2⁶⁷ − 1')).toEqual(['147573952589676412927']);
    expect(read('2**10')).toEqual(['1024']);
    expect(read('10^20+39 7')).toEqual(['100000000000000000039', '7']);
  });

  it('看不懂的說出來，太大的不要把瀏覽器卡死', () => {
    expect(readNumbers('12 abc').bad).toEqual(['abc']);
    expect(readNumbers('3.5').bad).toEqual(['3.5']);
    expect(readNumbers('9^999999').bad).toEqual(['9^999999']);
    expect(readNumbers('9^99999999999').bad).toHaveLength(1);
    expect(readNumbers('9'.repeat(3000)).bad).toHaveLength(1);
  });

  it('超過 2^53 不會走樣', () => expect(read('9007199254740993')).toEqual(['9007199254740993']));

  it('打到分隔就換下一格', () => {
    for (const s of ['12 ', '12,', '12，', '12、', '12x', '12×']) expect(wantsNext(s)).toBe(true);
    for (const s of ['12', ' ', '', '-', '2^']) expect(wantsNext(s)).toBe(false);
  });

  it('寫成 2³ × 5', () => expect(product([{ prime: 2n, power: 3 }, { prime: 5n, power: 1 }, { prime: 7n, power: 12 }])).toBe('2³ × 5 × 7¹²'));
});
