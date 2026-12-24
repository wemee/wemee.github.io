import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosave, createJournal, pack, recover, unpack } from './autosave';
import type { Note } from './note';

/** 資料庫的替身：寫入要一點時間，而且可以弄壞 */
function fakeShelf(notes: Note[] = []) {
  const rows = new Map(notes.map((n) => [n.id, n]));
  const shelf = {
    rows,
    puts: 0,
    broken: false,
    slow: 5,
    get: async (id: string) => rows.get(id),
    put: async (note: Note) => {
      await new Promise((r) => setTimeout(r, shelf.slow));
      if (shelf.broken) throw new DOMException('滿了', 'QuotaExceededError');
      shelf.puts++;
      rows.set(note.id, note);
    },
    remove: async (id: string) => {
      await new Promise((r) => setTimeout(r, 1));
      rows.delete(id);
    },
  };
  return shelf;
}

const A: Note = { id: 'note_1', content: '原本', updatedAt: 100 };
const B: Note = { id: 'note_2', content: '別張', updatedAt: 50 };

function desk(notes: Note[] = [A, B]) {
  const shelf = fakeShelf(notes);
  const journal = createJournal(localStorage);
  const states: string[] = [];
  let paper = '';
  const auto = createAutosave({ shelf, journal, read: () => paper, onState: (s, n) => states.push(n ? `${s}:${n.id}` : s) });
  return {
    shelf, journal, auto, states,
    lay(note: Note) {
      void auto.flush();
      paper = note.content;
      auto.hold(note);
    },
    type(html: string) {
      paper = html;
      auto.changed();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('打字', () => {
  it('停 0.2 秒就在資料庫裡，草稿也擦掉了', async () => {
    const d = desk();
    d.lay(A);
    d.type('改過');
    await vi.advanceTimersByTimeAsync(220);
    expect(d.shelf.rows.get('note_1')?.content).toBe('改過');
    expect(d.journal.all()).toEqual([]);
    expect(d.states.at(-1)).toBe('saved:note_1');
  });

  it('一直打不停，最多一秒也會存一次', async () => {
    const d = desk();
    d.lay(A);
    for (let i = 0; i < 24; i++) {
      d.type(`打到第 ${i} 個字`);
      await vi.advanceTimersByTimeAsync(50);
    }
    expect(d.shelf.rows.get('note_1')?.content).toMatch(/^打到第/);
  });

  it('只是點開來看，不寫、時間不動', async () => {
    const d = desk();
    d.lay(A);
    d.lay(B);
    d.lay(A);
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.shelf.puts).toBe(0);
    expect(d.shelf.rows.get('note_1')).toBe(A);
  });

  it('改了又改回來，也不寫', async () => {
    const d = desk();
    d.lay(A);
    d.type('原本 ');
    d.type('原本');
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.shelf.puts).toBe(0);
    expect(d.journal.all()).toEqual([]);
  });

  it('新的空白紙不寫，打了字才寫', async () => {
    const d = desk([]);
    d.lay({ id: 'note_9', content: '', updatedAt: 0 });
    d.type('<br>');
    await vi.advanceTimersByTimeAsync(2000);
    d.auto.leave();
    await vi.advanceTimersByTimeAsync(2000);
    expect(d.shelf.rows.size).toBe(0);
    expect(d.journal.all()).toEqual([]);
    d.type('字');
    await vi.advanceTimersByTimeAsync(300);
    expect(d.shelf.rows.get('note_9')?.content).toBe('字');
  });
});

describe('停打不到一秒就走', () => {
  it('打完立刻關分頁、資料庫完全沒寫到，下次打開還是在', async () => {
    const d = desk();
    d.shelf.broken = true; // 頁面死掉，寫到一半的都不算
    d.lay(A);
    d.type('原本，加上最後一個字');
    d.auto.leave();
    await vi.advanceTimersByTimeAsync(50);

    const reopened = fakeShelf([A, B]);
    vi.useRealTimers();
    expect(await recover(createJournal(localStorage), reopened)).toBe(1);
    expect(reopened.rows.get('note_1')?.content).toBe('原本，加上最後一個字');
    expect(createJournal(localStorage).all()).toEqual([]);
  });

  it('連離開的事件都沒有（當掉、被系統殺掉），也還是在', async () => {
    const d = desk([]);
    d.lay({ id: 'note_9', content: '', updatedAt: 0 });
    d.type('救命');
    // 什麼都沒發生，直接重開
    vi.useRealTimers();
    const reopened = fakeShelf();
    await recover(createJournal(localStorage), reopened);
    expect(reopened.rows.get('note_9')?.content).toBe('救命');
  });

  it('資料庫裡的比草稿新，就不要蓋回去', async () => {
    const journal = createJournal(localStorage);
    journal.set({ ...A, content: '舊草稿', updatedAt: 10 }, '');
    const shelf = fakeShelf([A]);
    vi.useRealTimers();
    expect(await recover(journal, shelf)).toBe(0);
    expect(shelf.rows.get('note_1')).toBe(A);
  });

  it('壞掉的草稿跳過，別人的 key 不碰', async () => {
    localStorage.setItem('wemee:notepad:draft:x', '{壞');
    localStorage.setItem('office-keys', '別人的');
    expect(createJournal(localStorage).all()).toEqual([]);
    expect(localStorage.getItem('office-keys')).toBe('別人的');
  });
});

describe('換張與揉掉（舊版的兩個競態）', () => {
  it('打完馬上換張：字寫進原本那張，不會寫到新的那張', async () => {
    const d = desk();
    d.lay(A);
    d.type('A 的新字');
    d.lay(B);
    await vi.advanceTimersByTimeAsync(2000);
    expect(d.shelf.rows.get('note_1')?.content).toBe('A 的新字');
    expect(d.shelf.rows.get('note_2')).toBe(B);
  });

  it('打完馬上揉掉：不會過一秒又活過來', async () => {
    const d = desk();
    d.lay(A);
    d.type('hello');
    const note = d.auto.toss();
    d.lay(B);
    await vi.advanceTimersByTimeAsync(5000);
    expect(d.shelf.rows.has('note_1')).toBe(false);
    expect(d.journal.all()).toEqual([]);
    expect(note?.content).toBe('hello');
  });

  it('正在寫的時候揉掉：寫完才刪，也不會回報存好了', async () => {
    const d = desk();
    d.lay(A);
    d.shelf.slow = 100;
    d.type('hello');
    await vi.advanceTimersByTimeAsync(220);
    d.auto.toss();
    d.lay(B);
    d.states.length = 0;
    await vi.advanceTimersByTimeAsync(1000);
    expect(d.shelf.rows.has('note_1')).toBe(false);
    expect(d.states).toEqual([]);
  });

  it('攤平：原樣回來，時間也沒動', async () => {
    const d = desk();
    d.lay(A);
    const note = d.auto.toss()!;
    d.lay(B);
    void d.auto.put({ ...note, creases: 7 });
    await vi.advanceTimersByTimeAsync(100);
    expect(d.shelf.rows.get('note_1')).toEqual({ ...A, creases: 7 });
  });
});

describe('釘住', () => {
  it('不動時間，也不會吃掉剛打的字', async () => {
    const d = desk();
    d.lay(A);
    d.auto.patch({ pinned: true });
    await vi.advanceTimersByTimeAsync(50);
    expect(d.shelf.rows.get('note_1')).toEqual({ ...A, pinned: true });
    d.type('改');
    d.auto.patch({ pinned: false });
    await vi.advanceTimersByTimeAsync(50);
    expect(d.shelf.rows.get('note_1')).toMatchObject({ content: '改', pinned: false });
  });
});

describe('存不進去', () => {
  it('說出來，草稿留著，空間有了自己再存', async () => {
    const d = desk();
    d.lay(A);
    d.shelf.broken = true;
    d.type('很重要');
    await vi.advanceTimersByTimeAsync(300);
    expect(d.states.at(-1)).toBe('failed:note_1');
    expect(d.journal.all()[0].content).toBe('很重要');
    d.shelf.broken = false;
    await vi.advanceTimersByTimeAsync(6000);
    expect(d.shelf.rows.get('note_1')?.content).toBe('很重要');
    expect(d.states.at(-1)).toBe('saved:note_1');
  });
});

describe('草稿裡的圖', () => {
  const big = `data:image/png;base64,${'A'.repeat(5000)}`;
  const saved = `<div>一</div><img src="${big}">`;

  it('已經存過的圖只記編號，補回來一模一樣', () => {
    const now = `<div>一二</div><img src="${big}"><img src="data:image/gif;base64,NEW">`;
    const packed = pack(now, saved);
    expect(packed.length).toBeLessThan(200);
    expect(unpack(packed, saved)).toBe(now);
  });

  it('還沒真的寫進資料庫的圖不能用編號', async () => {
    const d = desk([{ ...A, content: '' }]);
    d.lay({ ...A, content: '' });
    d.shelf.broken = true;
    d.type(`<img src="${big}">`);
    await vi.advanceTimersByTimeAsync(300);
    d.type(`<img src="${big}">字`);
    expect(d.journal.all()[0].content).toContain('AAAA');
  });
});
