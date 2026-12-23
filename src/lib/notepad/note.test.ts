import { describe, expect, it } from 'vitest';
import { decode, find, flatten, fromFile, fromText, headline, inOrder, isBlank, parse, safeName, snippet, split, textOf, titleSize, toFile, toSlip, type Note } from './note';

const note = (content: string, more: Partial<Note> = {}): Note => ({ id: 'note_1766505600000', content, updatedAt: 1766505600000, ...more });

describe('讀出文字', () => {
  it.each([
    ['Chrome 打出來的：第一行沒有包 div', '買牛奶<div>低脂</div><div><br></div><div>兩瓶</div>', '買牛奶\n低脂\n\n兩瓶'],
    ['每行一個 div', '<div>一</div><div>二</div>', '一\n二'],
    ['br 換行', '一<br>二', '一\n二'],
    ['div 結尾的 br 不多算一行', '<div>一<br></div><div>二</div>', '一\n二'],
    ['行內標籤不斷行', '這<b>很</b>重<i>要</i>', '這很重要'],
    ['清單與段落', '<p>a</p><ul><li>b</li><li>c</li></ul>', 'a\nb\nc'],
    ['表格用定位字元隔開', '<table><tbody><tr><td>米</td><td>50</td></tr><tr><td>油</td><td>90</td></tr></tbody></table>', '米\t50\n油\t90'],
    ['原始碼裡的縮排不算內容', '<div>\n    <p>\n  一   二\n</p>\n</div>', '一 二'],
    ['pre 照原樣', '<pre>if x:\n\ty = 1</pre>', 'if x:\n\ty = 1'],
    ['&nbsp; 換回空白', 'a&nbsp;&nbsp;b', 'a  b'],
    ['夾帶的樣式不是內容', '<style>.a{}</style>x', 'x'],
  ])('%s', (_, html, text) => expect(textOf(html)).toBe(text));

  it('每個字都對得回原本的節點', () => {
    const root = parse('<div>買 \n <b>牛</b>奶</div><div>兩瓶</div>');
    const { text, runs } = flatten(root);
    for (const r of runs) {
      const got = r.node.data.slice(r.from, r.from + r.len);
      expect(got.replace(/[ \t\n]/g, ' ')).toBe(text.slice(r.at, r.at + r.len));
    }
    expect(text).toBe('買 牛奶\n兩瓶\n');
  });
});

describe('第一行', () => {
  it.each([
    ['第一行沒有包 div', '買牛奶<div>低脂</div>', '買牛奶'],
    ['每行一個 div', '<div>一</div><div>二</div>', '一'],
    ['br 換行', '<div>一<br>二</div>', '一'],
    ['行內標籤算同一行', '<div>這<b>很</b>重<i>要</i></div><div>二</div>', '這很重要'],
    ['貼一整段', '<p>一段很長的話，中間有<a href="#">連結</a>，還沒完</p><p>第二段</p>', '一段很長的話，中間有連結，還沒完'],
    ['清單的第一項', '<ul>\n <li>a</li><li>b</li></ul>', 'a'],
    ['pre 只到換行', '<pre>\nif x:\n  y</pre>', 'if x:'],
    ['pre 裡有標籤', '<pre><b>if</b> x<i>:</i>\n  y</pre>', 'if x:'],
    ['第一行空著', '<div><br></div><div>二</div>', ''],
    ['什麼都沒有', '', ''],
  ])('%s', (_, html, text) => expect(headline(parse(html))?.text).toBe(text));

  it.each(['<img src="data:,"><div>二</div>', '<div>看這張<img src="data:,"></div>', '<table><tbody><tr><td>一</td></tr></tbody></table>'])('%s 裡有圖或表格，當不了標題', (html) =>
    expect(headline(parse(html))).toBeNull(),
  );
  it('圖在第二行就沒關係', () => expect(headline(parse('<div>收據</div><div><img src="data:,"></div>'))?.text).toBe('收據'));

  it('寫不下就變小，小到跟內文一樣還擠不下就不當標題', () => {
    // 手機：一行 328px，標題 32px，內文 19px。中文字寬等於字級
    const at = (chars: number) => titleSize(chars, 328, 32, 19);
    expect([5, 10, 11, 14, 17, 18, 200].map(at)).toEqual([32, 32, 29, 23, 19, null, null]);
    for (let n = 1; n < 18; n++) expect(at(n)! * n).toBeLessThanOrEqual(328);
  });
});

describe('空白的紙', () => {
  it.each(['', '<br>', '<div><br></div>', '<div><b></b>&nbsp;</div>', ' \n '])('%j 是空白', (html) => expect(isBlank(html)).toBe(true));
  it.each(['a', '<div>0</div>', '<img src="data:image/png;base64,X">', '<hr>'])('%j 不是', (html) => expect(isBlank(html)).toBe(false));
});

describe('紙頭', () => {
  it('讀得懂舊版存的紀錄', () => {
    const old = JSON.parse('{ "id": "note_1766505600000", "content": "<div>買牛奶</div><div><img src=\\"data:image/png;base64,iVBOR\\"></div>", "updatedAt": 1766505600000 }');
    expect(toSlip(old)).toMatchObject({ id: 'note_1766505600000', title: '買牛奶', text: '買牛奶', images: 1, pinned: false, updatedAt: 1766505600000 });
  });
  it('標題是第一行有字的，不是前二十個字', () => {
    expect(toSlip(note('<div><br></div><div> 開會 </div><div>三點</div>')).title).toBe('開會');
  });
  it('釘住的在上面，其他新的在上面', () => {
    const slips = [toSlip(note('舊', { updatedAt: 1 })), toSlip(note('新', { updatedAt: 3 })), toSlip(note('釘', { updatedAt: 0, pinned: true }))];
    expect(slips.sort(inOrder).map((s) => s.title)).toEqual(['釘', '新', '舊']);
  });
});

describe('找字', () => {
  it('內文也找得到', () => {
    const slip = toSlip(note(`<div>${'很長的第一行'.repeat(5)}</div><div>鑰匙在鞋櫃第二層</div>`));
    expect(find(slip.text, '鞋櫃')).toHaveLength(1);
  });
  it('大小寫、全形、臺台都一樣，而且位置是原文的位置', () => {
    expect(find('ＡＢＣ臺北 iPhone', 'abc')).toEqual([[0, 3]]);
    expect(find('ＡＢＣ臺北', '台北')).toEqual([[3, 5]]);
    expect(find('iPhone', 'IPHONE')).toEqual([[0, 6]]);
  });
  it('空格隔開的詞都要有', () => {
    expect(find('買牛奶和蛋', '蛋 牛奶')).toEqual([[1, 3], [4, 5]]);
    expect(find('買牛奶和蛋', '蛋 豆漿')).toBeNull();
  });
  it('重疊的合成一段', () => expect(find('aaab', 'aaa ab')).toEqual([[0, 4]]));
  it('沒打字就是全部', () => expect(find('x', '  ')).toEqual([]));
  it('切出來的字接回去等於原文', () => {
    const parts = split('買牛奶和蛋', find('買牛奶和蛋', '牛奶 蛋')!);
    expect(parts.map((p) => p.s).join('')).toBe('買牛奶和蛋');
    expect(parts.filter((p) => p.hit).map((p) => p.s)).toEqual(['牛奶', '蛋']);
  });
  it('第二行換成有中的那一行', () => {
    const slip = toSlip(note('<div>搬家</div><div>網路要移機</div><div>押金收據在藍色資料夾第三頁背面，房東姓陳</div>'));
    expect(snippet(slip, '').map((p) => p.s).join('')).toBe('網路要移機');
    expect(snippet(slip, '房東').find((p) => p.hit)?.s).toBe('房東');
    expect(snippet(slip, '房東')[0].s.startsWith('…')).toBe(true);
  });
});

describe('帶走再拿回來', () => {
  const stack = [
    note('<div>買牛奶</div><div><img src="data:image/png;base64,iVBOR"></div>', { pinned: true }),
    note('a &lt; b &amp;&amp; c<div>第二行</div>', { id: 'note_2', updatedAt: 5, creases: 42 }),
  ];
  it('整疊原樣回來', () => expect(fromFile(toFile(stack, new Date(0)))).toEqual(stack));
  it('一張也是同一種檔', () => expect(fromFile(toFile([stack[1]], new Date(0)))).toEqual([stack[1]]));
  it('別人的 HTML 不認', () => expect(fromFile('<article data-id="x">y</article>')).toBeNull());
});

describe('純文字檔', () => {
  it('一行一個 div，空行留著，標籤不會變成真的', () => {
    expect(fromText('a\r\n\r\n<b>\n')).toBe('<div>a</div><div><br></div><div>&lt;b&gt;</div>');
    expect(textOf(fromText('a\n\n<b>'))).toBe('a\n\n<b>');
  });
  it('對齊好的東西原樣進出', () => {
    const code = 'def f():\n\treturn  1\n    # x';
    expect(textOf(fromText(code))).toBe(code);
  });
  it('UTF-8、有 BOM 的、UTF-16、Big5 都讀得懂', () => {
    const buf = (...b: number[]) => new Uint8Array(b).buffer;
    expect(decode(new TextEncoder().encode('記事').buffer as ArrayBuffer)).toBe('記事');
    expect(decode(buf(0xef, 0xbb, 0xbf, 0x61))).toBe('a');
    expect(decode(buf(0xff, 0xfe, 0x18, 0x8a))).toBe('記');
    expect(decode(buf(0xa4, 0xa4, 0xa4, 0xe5))).toBe('中文');
  });
  it('檔名不含 Windows 不收的字', () => {
    expect(safeName('12/24 開會：A?')).toBe('12 24 開會：A');
    expect(safeName('...')).toBe('筆記');
  });
});
