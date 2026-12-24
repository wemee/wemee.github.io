import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoStroke, coverage, lengthOf, pack, seedOf, unpack, wetness, type Dot } from './ink';
import { KEY, add, createList, edit, fromText, mark, parse, remove, subKeys, tear, toText, toss, unpin, type Todo } from './list';

/** 舊版 _TodoApp.tsx 寫進去的樣子，一個字都沒改 */
const OLD =
  '[{"id":"1766505600002","title":"回信給阿明","completed":false,"notes":"問他週末的事","subItems":[]},' +
  '{"id":"1766505600001","title":"倒垃圾","completed":true,"notes":"","subItems":[]},' +
  '{"id":"1766505600000","title":"買牛奶","completed":false,"notes":"","subItems":[{"text":"低脂","completed":true},{"text":"看一下日期","completed":false}]}]';
/** 舊版每次存檔都是這樣讀、這樣寫 */
const oldRead = (): Todo[] => JSON.parse(localStorage.getItem(KEY)!);

const line = (from: number, to: number, y = 0): Dot[] => Array.from({ length: 21 }, (_, i) => [from + ((to - from) * i) / 20, y, 0.5]);

beforeEach(() => localStorage.clear());
afterEach(() => void vi.restoreAllMocks());

describe('舊資料', () => {
  it('舊版存的每一件、每個欄位都在，順序不變；只是打開不會改寫它', () => {
    localStorage.setItem(KEY, OLD);
    const list = createList();
    expect(list.load().todos).toEqual(JSON.parse(OLD));
    expect(localStorage.getItem(KEY)).toBe(OLD);
    expect(list.fresh()).toBe(false);
  });

  it('改過之後還是舊格式：純陣列、新的在前面、欄位一樣，舊版讀得回去', () => {
    localStorage.setItem(KEY, OLD);
    const list = createList();
    list.change(add([{ title: '繳電話費' }]));
    list.change(mark('1766505600000', true, pack(line(0, 3), 0, 3)));
    const now = oldRead();
    expect(now.map((t) => t.title)).toEqual(['繳電話費', '回信給阿明', '倒垃圾', '買牛奶']);
    expect(now.map((t) => t.completed)).toEqual([false, false, true, true]);
    for (const t of now) expect(Object.keys(t).sort()).toEqual(['completed', 'id', 'notes', 'subItems', 'title']);
    expect(now[0].id).toMatch(/^\d{13}$/);
    expect(now[3].subItems).toEqual([{ text: '低脂', completed: true }, { text: '看一下日期', completed: false }]);
  });

  it('整份壞掉：原文先備份，再寫也不會弄丟', () => {
    localStorage.setItem(KEY, '[{"id":"1","title":"買牛');
    const list = createList();
    expect(list.load().todos).toEqual([]);
    expect(list.load().trouble).toBeUndefined(); // 只說一次
    list.change(add([{ title: '新的' }]));
    expect(localStorage.getItem(`${KEY}:broken`)).toBe('[{"id":"1","title":"買牛');
    expect(oldRead()).toHaveLength(1);
  });

  it('壞一半：看得懂的留下，原文也備份；第二次壞掉不會蓋掉第一次的備份', () => {
    localStorage.setItem(KEY, '[null,{"title":"沒有 id 也沒有其他欄位"},{"id":2,"title":""}]');
    const { todos, trouble } = createList().load();
    expect(todos).toMatchObject([{ title: '沒有 id 也沒有其他欄位', completed: false, notes: '', subItems: [] }]);
    expect(trouble).toContain('2 件');
    localStorage.setItem(KEY, '"別的壞法"');
    createList().load();
    const kept = Object.keys(localStorage).filter((k) => k.startsWith(`${KEY}:broken`));
    expect(kept).toHaveLength(2);
  });

  it('不認得的欄位照樣留著，撞號的 id 分開', () => {
    const got = parse('[{"id":"1","title":"a","due":"明天"},{"id":"1","title":"b"}]')!;
    expect(got.todos[0]).toMatchObject({ due: '明天' });
    expect(new Set(got.todos.map((t) => t.id)).size).toBe(2);
  });

  it('瀏覽器不給存，這一頁開著的期間還是能用', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('滿了', 'QuotaExceededError');
    });
    const list = createList();
    expect(list.change(add([{ title: 'a' }])).saved).toBe(false);
    list.change(add([{ title: 'b' }]));
    expect(list.load().todos.map((t) => t.title)).toEqual(['b', 'a']);
  });
});

describe('兩個分頁', () => {
  it('輪流改，誰都不會蓋掉誰', () => {
    const [a, b] = [createList(), createList()];
    a.load();
    b.load();
    a.change(add([{ title: 'A 寫的' }]));
    b.change(add([{ title: 'B 寫的' }]));
    a.change(mark(a.load().todos.find((t) => t.title === 'B 寫的')!.id, true));
    expect(oldRead().map((t) => [t.title, t.completed])).toEqual([['B 寫的', true], ['A 寫的', false]]);
  });

  it('復原只收回自己那一步，另一頁剛寫的還在', () => {
    localStorage.setItem(KEY, OLD);
    const [a, b] = [createList(), createList()];
    const { undo } = a.change(remove('1766505600001'));
    b.change(add([{ title: 'B 剛寫的' }]));
    a.change(undo);
    expect(oldRead().map((t) => t.title).sort()).toEqual(['B 剛寫的', '倒垃圾', '回信給阿明', '買牛奶'].sort());
  });
});

describe('動作都能復原', () => {
  const start = () => {
    localStorage.setItem(KEY, OLD);
    const list = createList();
    list.change(mark('1766505600002', true, pack(line(0, 5), 0, 5)));
    return list;
  };
  const stroke = pack(line(0, 3), 0, 3);
  it.each([
    ['加', add([{ title: 'x' }, { title: 'y' }])],
    ['劃掉', mark('1766505600000', true, stroke)],
    ['劃細項', mark('1766505600000', true, stroke, '1766505600000/看一下日期')],
    ['立可帶', mark('1766505600002', false)],
    ['刪', remove('1766505600002')],
    ['改字', edit('1766505600002', { title: '別的', notes: '', subItems: [{ text: 'z', completed: false }] })],
    ['撕', tear(5)],
  ])('%s', (_, change) => {
    const list = start();
    const before = structuredClone(list.load());
    const { undo } = list.change(change);
    expect(list.load()).not.toEqual(before);
    list.change(undo);
    expect(list.load()).toEqual(before);
  });

  it('刪掉之後又寫了一件，再復原刪掉的：回到原本的位置，剛寫的還在', () => {
    for (const id of JSON.parse(OLD).map((t: Todo) => t.id)) {
      localStorage.setItem(KEY, OLD);
      const list = createList();
      const { undo } = list.change(remove(id));
      list.change(add([{ title: '倒垃圾二號' }]));
      list.change(undo);
      expect(oldRead().map((t) => t.title)).toEqual(['倒垃圾二號', '回信給阿明', '倒垃圾', '買牛奶']);
    }
  });

  it('連刪兩件，一件一件救回來，順序跟原本一樣', () => {
    const ids: string[] = JSON.parse(OLD).map((t: Todo) => t.id);
    for (const pair of [[0, 1], [1, 0], [1, 2], [2, 1], [0, 2]]) {
      localStorage.setItem(KEY, OLD);
      const list = createList();
      const undo = pair.map((i) => list.change(remove(ids[i])).undo);
      for (const back of undo.reverse()) list.change(back);
      expect(oldRead()).toEqual(JSON.parse(OLD));
    }
  });

  it('劃掉之後加了備註，再復原「劃掉」：備註還在；接著復原備註也不會又變回劃掉的', () => {
    localStorage.setItem(KEY, OLD);
    const list = createList();
    const id = '1766505600002';
    const it = () => oldRead().find((t) => t.id === id)!;
    const cross = list.change(mark(id, true, stroke));
    const note = list.change(edit(id, { title: '回信給阿明', notes: '寫好的備註', subItems: [] }));
    list.change(cross.undo);
    expect(it()).toMatchObject({ completed: false, notes: '寫好的備註' });
    list.change(note.undo);
    expect(it()).toMatchObject({ completed: false, notes: '問他週末的事' });
  });

  it('立可帶蓋過的，底下那一筆還記得；再劃一次兩筆都在', () => {
    const list = start();
    const first = list.load().marks['1766505600002'].s;
    list.change(mark('1766505600002', false));
    expect(list.load().marks['1766505600002']).toEqual({ t: first });
    list.change(mark('1766505600002', true, stroke));
    expect(list.load().marks['1766505600002']).toEqual({ t: first, s: stroke });
  });

  it('字一樣的細項是兩件：劃第二個不會劃到第一個', () => {
    const list = createList();
    list.change(add([{ title: '練琴', subItems: ['音階', '曲子', '音階'].map((text) => ({ text, completed: false })) }]));
    const done = () => list.load().todos[0].subItems.map((s) => s.completed);
    const [todo] = list.load().todos;
    const [first, , third] = subKeys(todo);
    const { undo } = list.change(mark(todo.id, true, stroke, third));
    expect(done()).toEqual([false, false, true]);
    list.change(mark(todo.id, true, undefined, first));
    expect(done()).toEqual([true, false, true]);
    expect(list.load().marks).toEqual({ [third]: { s: stroke } });
    list.change(undo);
    expect(done()).toEqual([true, false, false]);
  });

  it('改了字，劃在舊字上的筆跡就不要了；只改備註的話留著', () => {
    const list = start();
    list.change(edit('1766505600002', { notes: '改備註' }));
    expect(list.load().marks['1766505600002']).toBeDefined();
    list.change(edit('1766505600002', { title: '換一件事' }));
    expect(list.load().marks['1766505600002']).toBeUndefined();
  });
});

describe('撕掉', () => {
  it('劃掉的跟著紙走，沒劃的留在下一張；拿回來一件不少', () => {
    localStorage.setItem(KEY, OLD);
    const list = createList();
    const key = '1766505600000/低脂';
    list.change(mark('1766505600000', true));
    list.change(tear(111));
    expect(oldRead().map((t) => t.title)).toEqual(['回信給阿明']);
    const [slip] = list.load().slips;
    expect(slip.items.map((t) => t.title)).toEqual(['倒垃圾', '買牛奶']);
    expect(key in list.load().marks).toBe(false);
    list.change(unpin(111));
    expect(oldRead().map((t) => t.title).sort()).toEqual(['倒垃圾', '回信給阿明', '買牛奶'].sort());
    expect(list.load().slips).toEqual([]);
  });

  it('沒有劃掉的就沒東西可撕；丟掉的紙也能復原', () => {
    const list = createList();
    list.change(add([{ title: 'a' }]));
    list.change(tear(1));
    expect(list.load().slips).toEqual([]);
    list.change(mark(list.load().todos[0].id, true));
    list.change(tear(2));
    const { undo } = list.change(toss(2));
    expect(list.load().slips).toEqual([]);
    list.change(undo);
    expect(list.load().slips).toHaveLength(1);
  });

  it('一年份的紙，每張八件都是手劃的，不到 150 萬字（localStorage 大約能放 500 萬字）', () => {
    const list = createList();
    const zigzag: Dot[] = Array.from({ length: 60 }, (_, i) => [i * 0.1, i % 2 ? 0.3 : -0.3, 0.5]);
    for (let day = 0; day < 20; day++) {
      list.change(add(Array.from({ length: 8 }, (_, i) => ({ title: `第 ${day} 天的第 ${i} 件事` }))));
      list.load().todos.forEach((t, i) => list.change(mark(t.id, true, pack(i ? line(0, 6) : zigzag, 0, 6))));
      list.change(tear(day));
    }
    expect((localStorage.getItem('wemee:todo')!.length / 20) * 365).toBeLessThan(1_500_000);
  });
});

describe('貼上與抄出去', () => {
  it('抄出去再貼回來，一樣', () => {
    const todos = parse(OLD)!.todos;
    const back = fromText(toText(todos)).reverse();
    expect(back).toEqual(todos.map(({ id, ...rest }) => rest));
  });

  it.each([
    ['買牛奶', '買牛奶', false],
    ['- 買牛奶', '買牛奶', false],
    ['- [x] 買牛奶', '買牛奶', true],
    ['* [ ] 買牛奶', '買牛奶', false],
    ['1. 買牛奶', '買牛奶', false],
    ['2、買牛奶', '買牛奶', false],
    ['・買牛奶', '買牛奶', false],
    ['☑ 買牛奶', '買牛奶', true],
    ['3.5 公斤的米', '3.5 公斤的米', false],
    ['2026 年報稅', '2026 年報稅', false],
  ])('%s', (row, title, completed) => {
    expect(fromText(row)).toMatchObject([{ title, completed }]);
  });

  it('空行、Windows 換行、只有符號的行都不會變成一件事', () => {
    expect(fromText('a\r\n\r\n - \r\n\tb\r\nc').map((t) => t.title)).toEqual(['a', 'c']);
  });
});

describe('筆跡', () => {
  it('劃過多少算多少：來回塗不重複算，離字太遠的不算', () => {
    expect(coverage(line(0, 5), 5)).toBe(1);
    expect(coverage(line(0, 3.5), 5)).toBeCloseTo(0.7, 1);
    expect(coverage(line(5, 0), 5)).toBeGreaterThan(0.95);
    expect(coverage([...line(0, 2), ...line(2, 0), ...line(0, 2)], 5)).toBeLessThan(0.45);
    expect(coverage(line(0, 5, 1.2), 5)).toBe(0);
  });

  it('甩得很快、只有三個取樣點，也算得到', () => {
    expect(coverage([[0, 0, 0], [2.6, 0.1, 0], [5, 0, 0]], 5)).toBeGreaterThan(0.95);
  });

  it('越快越乾', () => {
    expect(wetness(3)).toBe(1);
    expect(wetness(20)).toBeLessThan(wetness(8));
    expect(wetness(500)).toBe(0);
  });

  it('存起來再讀，線還在原來的位置；行寬變了只拉字上面那段', () => {
    const dots = line(-0.3, 5.4, 0.1);
    const back = unpack(pack(dots, 0, 5));
    expect(back[0]).toEqual([-0.3, 0.1, 0.5]);
    expect(back.at(-1)).toEqual([5.4, 0.1, 0.5]);
    expect(lengthOf(back)).toBeCloseTo(5.7, 1);
    const wide = unpack(pack(dots, 0, 5), 10);
    expect(wide[0][0]).toBeCloseTo(-0.3);
    expect(wide.at(-1)![0]).toBeCloseTo(10.4);
  });

  it('手抖的地方也留著：滑鼠取樣再密，存起來的線離原本的線不超過 0.04 個字高', () => {
    const wave: Dot[] = Array.from({ length: 400 }, (_, i) => [i * 0.0125, Math.sin(i * 0.035) * 0.15, 0.5]);
    const back = unpack(pack(wave, 0, 5));
    for (const [x, y] of back) expect(Math.abs(y - Math.sin((x / 0.0125) * 0.035) * 0.15)).toBeLessThan(0.04);
    expect(Math.max(...back.map((d) => d[1]))).toBeGreaterThan(0.13);
    expect(lengthOf(back)).toBeCloseTo(lengthOf(wave), 0);
  });

  it('亂塗一通也不會存太多點', () => {
    const wild: Dot[] = Array.from({ length: 3000 }, (_, i) => [(i % 40) / 8, Math.sin(i), 0.4]);
    expect(pack(wild, 0, 5).p.length).toBeLessThanOrEqual(3 * 74);
  });

  it('代筆的線一定劃得完，而且同一件事永遠長一樣', () => {
    for (let i = 0; i < 300; i++) {
      const span = 0.8 + (i % 20);
      const dots = autoStroke(seedOf(`事${i}`), span);
      expect(coverage(dots, span)).toBe(1);
      expect(dots).toEqual(autoStroke(seedOf(`事${i}`), span));
    }
  });
});
