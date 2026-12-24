import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { NO_WISHES, wordsOf } from '@/pages/tools/test-data/_wishes';
import { FIELDS, type FieldId, generateBatch, serialize, spoil } from './batch';
import { BRAND_IDS, CARD_BRANDS, brandOf, cardLabel, generateCard, groupStarts, isLuhnValid, luhnCheckDigit } from './creditCard';
import { type Kind, changeOf, choicesAt, explain, holeKey, holes, isValid, noteHole, replaceAt, sniff, swapAt, waysToChange, whyNot } from './explain';
import { NAMES, NASTY_NAMES, generatePerson, rocDate } from './people';
import { generateTaxId, isValidTaxId } from './taxId';
import { REGION_LETTERS, generateTwId, isValidTwId } from './twId';

/* 另外寫一份，刻意用不同的寫法，不共用任何表格：兩邊同時寫錯同一個地方的機會才小 */
const judge: Record<Kind, (n: string) => boolean> = {
  card: (n) => [...n].reverse().reduce((s, d, i) => s + Number(i % 2 ? '0246813579'[Number(d)] : d), 0) % 10 === 0,
  id: (n) => {
    // 官方對照表是照這個順序從 10 編到 35
    const letter = String('ABCDEFGHJKLMNPQRSTUVXYWZIO'.indexOf(n[0]) + 10);
    const weights = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1];
    return [...(letter + n.slice(1))].reduce((s, d, i) => s + Number(d) * weights[i], 0) % 10 === 0;
  },
  tax: (n) => {
    // 照財政部的直式：乘積的每一個字元都加，第 7 碼的 10 再拆一次，取 1 或 0
    const rows = [...n].map((d, i) => String(Number(d) * Number('12121241'[i])));
    const add = (text: string) => [...text].reduce((s, d) => s + Number(d), 0);
    const rest = rows.filter((_, i) => i !== 6).reduce((s, r) => s + add(r), 0);
    const seventh = add(rows[6]);
    return (seventh === 10 ? [1, 0] : [seventh]).some((v) => (rest + v) % 5 === 0);
  },
};

const rng = createRng(20261224);
const make: Record<Kind, () => string> = {
  card: () => generateCard(rng).number,
  id: () => generateTwId(rng, { holders: ['male', 'female', 'foreignMale', 'foreignFemale'] }),
  tax: () => generateTaxId(rng),
};

describe('公開的例子', () => {
  it('財政部說明文件裡的統編', () => {
    for (const id of ['04595257', '10458575', '10458574']) {
      expect(isValidTaxId(id), id).toBe(true);
      expect(isValidTaxId(id, 10), id).toBe(true);
    }
    for (const id of ['04595252', '10458570']) {
      expect(isValidTaxId(id), id).toBe(true);
      expect(isValidTaxId(id, 10), id).toBe(false);
    }
    expect(isValidTaxId('04595253')).toBe(false);
  });

  it('教科書上的身分證字號與新式居留證號', () => {
    expect(isValidTwId('A123456789')).toBe(true);
    expect(isValidTwId('A800000014')).toBe(true);
    expect(isValidTwId('A123456788')).toBe(false);
    expect(isValidTwId('A323456789')).toBe(false);
  });

  it('金流公司公布的測試卡號', () => {
    for (const n of ['4242424242424242', '4111111111111111', '5555555555554444', '2223003122003222', '378282246310005', '3566002020360505']) {
      expect(isLuhnValid(n), n).toBe(true);
    }
    expect([brandOf('2223003122003222'), brandOf('378282246310005'), brandOf('3566002020360505'), brandOf('6011')]).toEqual(['mastercard', 'amex', 'jcb', null]);
  });

  it('綠界文件上的一般信用卡測試卡號過不了 Luhn（說明文字有寫）', () => {
    // https://developers.ecpay.com.tw/2856/ ，2026-12 查
    for (const n of ['4311952222222222', '4311951111111111', '4000201111111111']) {
      expect(isLuhnValid(n), n).toBe(false);
      expect(judge.card(n), n).toBe(false);
    }
  });
});

describe.each(['card', 'id', 'tax'] as const)('%s', (kind) => {
  it('產生的每一組，另外寫的檢查程式都說對', () => {
    for (let i = 0; i < 500; i++) {
      const n = make[kind]();
      expect(judge[kind](n), n).toBe(true);
      expect(isValid(kind, n), n).toBe(true);
    }
  });

  it('亂湊的號碼，兩份程式的判斷一致', () => {
    const template = kind === 'card' ? 16 : 8;
    let passed = 0;
    for (let i = 0; i < 500; i++) {
      let n = kind === 'id' ? rng.pick(REGION_LETTERS) + rng.pick(['1', '2', '8', '9']) : '';
      while (n.length < (kind === 'id' ? 10 : template)) n += rng.int(0, 9);
      expect(isValid(kind, n), n).toBe(judge[kind](n));
      passed += Number(isValid(kind, n));
    }
    // 不會全部都對或全部都錯，代表上面真的有比到兩種結果
    expect(passed).toBeGreaterThan(25);
    expect(passed).toBeLessThan(170);
  });

  it('攤開的直式：每一格加起來就是總和，能整除就是通過', () => {
    for (let i = 0; i < 100; i++) {
      const n = i % 2 ? make[kind]() : spoil(rng, kind, make[kind]());
      const w = explain(kind, n);
      const add = (pick: 0 | 1) => w.columns.reduce((s, c) => {
        const parts = c.gives.includes('/') ? [c.gives.split('/')[pick]] : c.gives.split('+');
        return s + parts.reduce((a, b) => a + Number(b), 0);
      }, 0);
      expect(w.sums).toContain(add(0));
      expect(w.sums).toContain(add(1));
      if (!w.broken) expect(w.sums.some((s) => s % w.divisor === 0), n).toBe(w.pass);
      // 照它說的改最後一碼就會過
      if (!w.broken) expect(w.fixes.length).toBeGreaterThan(0);
      for (const d of w.fixes) expect(judge[kind](n.slice(0, -1) + d)).toBe(true);
    }
  });

  it('漏洞清單和另外窮舉的一樣', () => {
    for (let i = 0; i < 40; i++) {
      const n = make[kind]();
      const mine = holes(kind, n).map((h) => `${h.at}${h.to}`);
      const theirs: string[] = [];
      for (let at = 0; at < n.length; at++) {
        for (const d of kind === 'id' && !at ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : '0123456789') {
          if (d === n[at] || (kind === 'id' && at === 1 && !'1289'.includes(d))) continue;
          if (judge[kind](n.slice(0, at) + d + n.slice(at + 1))) theirs.push(`${at}${d}`);
        }
      }
      expect(mine).toEqual(theirs);
    }
  });

  it('把每一格都改過一輪：找到的數量剛好等於總數，中途不會提早說找齊，也不會超過', () => {
    for (let i = 0; i < 15; i++) {
      const n = make[kind]();
      const total = holes(kind, n).length;
      // 身分證從字母開始改，之前就是壞在這裡
      let found: readonly string[] = [];
      let tried = 0;
      for (let at = 0; at < n.length; at++) {
        for (const to of choicesAt(kind, at)) {
          if (to === n[at]) continue;
          tried++;
          const now = replaceAt(n, at, to);
          const before = found.length;
          found = noteHole(kind, n, now, found);
          expect(found.length - before, `${n} → ${now}`).toBe(judge[kind](now) && !(kind === 'id' && at === 1 && !'1289'.includes(to)) ? 1 : 0);
          expect(found.length).toBeLessThanOrEqual(total);
          // 同一種再改一次不會多算
          expect(noteHole(kind, n, now, found)).toBe(found);
        }
      }
      expect(tried).toBe(waysToChange(kind, n));
      expect([...found].sort()).toEqual(holes(kind, n).map(holeKey).sort());
    }
  });

  it('改兩格、對調、原本就不對的號碼，都不算找到漏洞', () => {
    const n = make[kind]();
    const wrong = spoil(rng, kind, n);
    expect(noteHole(kind, wrong, n, [])).toEqual([]);
    expect(noteHole(kind, n, n, [])).toEqual([]);
    expect(noteHole(kind, n, swapAt(n, n.length - 2), [])).toEqual([]);
  });
});

describe('頁面上寫的那幾個數字', () => {
  it('卡號：改一碼一定抓得到；對調相鄰兩碼只漏 09 和 90', () => {
    for (let i = 0; i < 60; i++) {
      const n = make.card();
      expect(holes('card', n)).toEqual([]);
      for (let at = 0; at < n.length - 1; at++) {
        const pair = n.slice(at, at + 2);
        if (pair[0] === pair[1]) continue;
        expect(isLuhnValid(swapAt(n, at)), `${n} ${pair}`).toBe(pair === '09' || pair === '90');
      }
    }
  });

  it('身分證：改數字的 81 種固定漏 7 種，字母再多漏 1、2 種；最後兩碼對調永遠抓不到', () => {
    expect(waysToChange('id', 'A123456789')).toBe(81 + 25);
    for (const letter of REGION_LETTERS) {
      const n = generateTwId(rng, { region: letter });
      const letters = holes('id', n).filter((h) => h.at === 0).length;
      expect([1, 2], n).toContain(letters);
      expect(holes('id', n), n).toHaveLength(7 + letters);
    }
    // 退件時的例子：苗栗縣換成臺中縣，總和的個位數一樣
    expect(holes('id', generateTwId(rng, { region: 'K' })).filter((h) => !h.at).map((h) => h.to)).toEqual(['L', 'Y']);
    for (let i = 0; i < 60; i++) {
      const n = make.id();
      // 乘 5 的那一格（第 5 碼）最鬆，一格就漏 4 種
      expect(holes('id', n).filter((h) => h.at === 4)).toHaveLength(4);
      expect(isValidTwId(swapAt(n, 8)), n).toBe(true);
    }
  });

  it('統編：除以 10 的時候幾乎不漏，改成除以 5 之後大約每 7 種漏 1 種', () => {
    let oldMiss = 0;
    let newMiss = 0;
    const N = 250;
    for (let i = 0; i < N; i++) {
      const n = generateTaxId(rng, 'old');
      newMiss += holes('tax', n).length;
      for (let at = 0; at < 8; at++) for (const d of '0123456789') if (d !== n[at] && isValidTaxId(n.slice(0, at) + d + n.slice(at + 1), 10)) oldMiss++;
    }
    expect(oldMiss / N / 72).toBeLessThan(0.03);
    expect(newMiss / N / 72).toBeGreaterThan(0.13);
    expect(newMiss / N / 72).toBeLessThan(0.17);
  });

  it('身分證字號一共有 5.2 億種，兩千三百多萬人在用，大約每 22 組撞到一個', () => {
    // 26 個字母 × 男女 × 後面七碼隨便 × 檢查碼固定
    expect(26 * 2 * 10 ** 7 / 23_300_000).toBeCloseTo(22.3, 1);
  });
});

describe('產生的條件', () => {
  it('卡別、長度、安全碼、還沒過期', () => {
    const now = new Date(2026, 11, 24);
    for (const brand of BRAND_IDS) {
      for (let i = 0; i < 80; i++) {
        const card = generateCard(rng, [brand], now);
        expect(brandOf(card.number)).toBe(brand);
        expect(card.number).toHaveLength(CARD_BRANDS[brand].length);
        expect(card.cvv).toHaveLength(brand === 'amex' ? 4 : 3);
        expect(card.exp).toMatch(/^(0[1-9]|1[0-2])\/(27|28|29|30|31)$/);
      }
    }
    expect(groupStarts('378282246310005')).toEqual([0, 4, 10]);
    expect(groupStarts('4242424242424242')).toEqual([0, 4, 8, 12]);
    expect(luhnCheckDigit('424242424242424')).toBe('2');
  });

  it('存在的卡不會被說成沒有這種卡', () => {
    const known: Record<string, string[]> = {
      Visa: ['4242424242424242'],
      Mastercard: ['5555555555554444', '2223003122003222'],
      JCB: ['3566002020360505'],
      美國運通: ['378282246310005', '371449635398431'],
      // 前兩組是 Stripe 的測試卡，後面是綠界的
      銀聯: ['6200000000000005', '6205500000000000004', '6213111111111', '6216111111111111', '8116111111111111'],
      Discover: ['6011111111111117', '6011000990139424', '6445644564456445'],
      大來卡: ['30569309025904', '3056930009020004', '36227206271667', '38520000023237'],
      不認得的卡別: ['1234567890123456', '9792000000000001'],
    };
    for (const [label, numbers] of Object.entries(known)) for (const n of numbers) expect(cardLabel(n), n).toBe(label);
    expect(groupStarts('30569309025904')).toEqual([0, 4, 10]);
  });

  it('只有新規則會過的統編，舊規則一定不過', () => {
    for (let i = 0; i < 300; i++) {
      expect(isValidTaxId(generateTaxId(rng, 'new'), 10)).toBe(false);
      expect(isValidTaxId(generateTaxId(rng, 'old'), 10)).toBe(true);
    }
  });

  it('指定縣市與性別', () => {
    expect(generateTwId(rng, { region: 'Z', holders: ['foreignFemale'] })).toMatch(/^Z9\d{8}$/);
    expect(generateTwId(rng)).toMatch(/^[A-Z][12]\d{8}$/);
  });

  it('人：滿 18 歲、Email 都在 example.com、名字不重複', () => {
    const now = new Date(2026, 11, 24);
    for (let i = 0; i < 200; i++) {
      const p = generatePerson(rng, { nasty: true, now });
      const age = 2026 - Number(p.birthday.slice(0, 4));
      expect(age).toBeGreaterThanOrEqual(19);
      expect(p.email).toMatch(/^[a-z]+(\.[a-z]+)?\d{4}@example\.com$/);
    }
    const all = [...NAMES, ...NASTY_NAMES];
    expect(new Set(all.map((n) => n[0])).size).toBe(all.length);
    expect(rocDate('1989-03-12')).toBe('78/03/12');
  });
});

describe('整批', () => {
  const every = FIELDS.map((f) => f.id) as FieldId[];

  it('說 10% 錯就剛好 10%，錯的那一格真的不會過，其他的都會過', () => {
    const rows = generateBatch(rng, { count: 1000, wrong: 10 }, every);
    expect(rows).toHaveLength(1000);
    expect(rows.filter((r) => r.bad)).toHaveLength(100);
    for (const row of rows) {
      expect(isValidTwId(row.id)).toBe(row.bad !== 'id');
      expect(judge.tax(row.tax)).toBe(row.bad !== 'tax');
      expect(judge.card(row.card.number)).toBe(row.bad !== 'card');
    }
    for (const key of [(r: any) => r.id, (r: any) => r.tax, (r: any) => r.email, (r: any) => r.card.number]) {
      expect(new Set(rows.map(key)).size).toBe(1000);
    }
  });

  it('數量亂填不會壞', () => {
    expect(generateBatch(rng, { count: NaN }, every)).toHaveLength(0);
    expect(generateBatch(rng, { count: -5 }, every)).toHaveLength(0);
    expect(generateBatch(rng, { count: 3, wrong: 100 }, ['name']).every((r) => r.bad === null)).toBe(true);
  });

  it('JSON 讀得回來，號碼都是字串', () => {
    const rows = generateBatch(rng, { count: 20, wrong: 50 }, every);
    const back = JSON.parse(serialize(rows, { format: 'json', fields: every, answers: true }));
    expect(back).toHaveLength(20);
    expect(back[0]).toEqual({
      name: rows[0].name, birthday: rows[0].birthday, national_id: rows[0].id, email: rows[0].email, tax_id: rows[0].tax,
      card_brand: rows[0].card.brand, card_number: rows[0].card.number, card_exp: rows[0].card.exp, card_cvv: rows[0].card.cvv,
      expect: back[0].expect,
    });
    expect(back.filter((r: any) => r.expect === 'accept')).toHaveLength(10);
  });

  it('CSV 的逗號與引號、SQL 的單引號', () => {
    const row = { ...generateBatch(rng, { count: 1 }, every)[0], name: `O'Null, "Jr"` };
    const csv = serialize([row], { format: 'csv', fields: ['name', 'id'], bom: true });
    expect(csv).toBe(`\uFEFFname,national_id\r\n"O'Null, ""Jr""",${row.id}\r\n`);
    const sql = serialize([row], { format: 'sql', fields: ['name'] });
    expect(sql).toContain(`VALUES\n  ('O''Null, "Jr"');`);
    const many = serialize(generateBatch(rng, { count: 1001 }, ['name']), { format: 'sql', fields: ['name'] });
    expect(many.match(/INSERT INTO/g)).toHaveLength(3);
  });
});

it('貼上來的東西認得出是哪一種', () => {
  expect(sniff(' a123456789\n')).toEqual({ kind: 'id', number: 'A123456789' });
  expect(sniff('4242-4242 4242 4242')).toEqual({ kind: 'card', number: '4242424242424242' });
  expect(sniff('04595257')).toEqual({ kind: 'tax', number: '04595257' });
  expect(sniff('0912345678')).toBeNull();
  expect(sniff('https://example.com')).toBeNull();
  // 手機上常常連旁邊的字、全形、看不見的字一起複製到
  expect(sniff('統一編號：04595257。')).toEqual({ kind: 'tax', number: '04595257' });
  expect(sniff('身分證字號 A123456789（本人）')).toEqual({ kind: 'id', number: 'A123456789' });
  expect(sniff('４２４２　４２４２　４２４２　４２４２')).toEqual({ kind: 'card', number: '4242424242424242' });
  expect(sniff('\u202d04595257\u202c')).toEqual({ kind: 'tax', number: '04595257' });
  expect(sniff('04595257\n10458575')).toBeNull();
  expect(sniff('AC01234567')).toBeNull();
  expect(whyNot('AC01234567')).toContain('舊式');
  expect(whyNot('  ')).toContain('空的');
  expect(whyNot('身分證字號：A123456789 卡號 4242424242424242')).toContain('不只一組');
});

it('看得出動了哪裡', () => {
  expect(changeOf('1234', '1234')).toEqual({ type: 'none' });
  expect(changeOf('1234', '1934')).toEqual({ type: 'one', at: 1, from: '2', to: '9' });
  expect(changeOf('1234', '1324')).toEqual({ type: 'swap', at: 1 });
  expect(changeOf('1234', '3214')).toEqual({ type: 'many' });
  expect(changeOf('1234', '1564')).toEqual({ type: 'many' });
});

it('領據上會寫出真的有在限制的條件', () => {
  const every = FIELDS.map((f) => f.id) as FieldId[];
  expect(wordsOf(NO_WISHES, every)).toEqual([]);
  expect(wordsOf({ ...NO_WISHES, sexes: ['male', 'female'], brands: [...BRAND_IDS], taxRules: ['old', 'new'] }, every)).toEqual([]);
  const picky = { sexes: ['female'], resident: true, region: 'Z', brands: ['amex' as const], taxRules: ['new'] };
  expect(wordsOf(picky, every)).toEqual(['女', '居留證', '連江縣', '只有新規則過的統編', '美國運通']);
  expect(wordsOf(picky, ['name', 'card'])).toEqual(['美國運通']);
});
