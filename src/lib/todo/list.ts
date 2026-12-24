/**
 * 清單的資料。只有這個檔案碰 localStorage。
 *
 * `wemee_todos` 是舊版就有的 key，格式一個字都不能動：純陣列，新的在最前面。
 * 筆跡和插在針上的紙是新的，另外存在 `wemee:todo`，舊資料不會因此變樣。
 */
import { createStore, write } from '@/lib/kit/store';
import type { Stroke } from './ink';

export interface SubItem {
  text: string;
  completed: boolean;
}

export interface Todo {
  id: string;
  title: string;
  completed: boolean;
  notes: string;
  subItems: SubItem[];
}

/** 一件事上面的筆跡。沒有記錄但已完成的，由 autoStroke 代筆 */
export interface Mark {
  /** 使用者劃掉它的那一筆 */
  s?: Stroke;
  /** 反悔過：壓在立可帶底下的那一筆，代筆的記 1 */
  t?: Stroke | 1;
}
export type Marks = Record<string, Mark>;

/** 撕下來插在針上的一張 */
export interface Slip {
  at: number;
  items: Todo[];
  marks: Marks;
}

export interface Board {
  todos: Todo[];
  marks: Marks;
  slips: Slip[];
}

/** 針上最多插幾張，再多就從最舊的開始掉 */
const MAX_SLIPS = 400;

/** 改 board，回傳怎麼改回去。復原是「反著做一次」而不是蓋回舊的整份，另一個分頁剛寫的才不會被蓋掉 */
export type Change = (board: Board) => (board: Board) => void;

export const KEY = 'wemee_todos';
export const DRAFT = 'wemee:todo:draft';
const extra = createStore<Pick<Board, 'marks' | 'slips'>>({ key: 'wemee:todo', version: 1, fallback: { marks: {}, slips: [] } });

/** 細項沒有 id，用字認；字一樣的加上第幾個（細項不會有換行，拿來隔開不會撞） */
export function subKeys({ id, subItems }: Pick<Todo, 'id' | 'subItems'>): string[] {
  const seen = new Map<string, number>();
  return subItems.map(({ text }) => {
    const nth = (seen.get(text) ?? 0) + 1;
    seen.set(text, nth);
    return `${id}/${text}${nth > 1 ? `\n${nth}` : ''}`;
  });
}

const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** 看得懂的留下（連不認得的欄位也留著），看不懂的丟掉。回傳 null 代表整份都不是清單 */
export function parse(raw: string | null): { todos: Todo[]; lost: number } | null {
  if (raw === null) return { todos: [], lost: 0 };
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const ids = new Set<string>();
  const todos: Todo[] = [];
  for (const item of list) {
    if (typeof item !== 'object' || item === null || !text(item.title).trim()) continue;
    let id = text(item.id) || String(todos.length);
    while (ids.has(id)) id += '_';
    ids.add(id);
    const subs = Array.isArray(item.subItems) ? item.subItems : [];
    todos.push({
      ...item,
      id,
      title: text(item.title),
      completed: item.completed === true,
      notes: text(item.notes),
      subItems: subs.filter((s: any) => text(s?.text).trim()).map((s: any) => ({ ...s, text: text(s.text), completed: s.completed === true })),
    });
  }
  return { todos, lost: list.length - todos.length };
}

/** 讀不懂的原文先備份再說。同一份只備一次，不同的不互相蓋掉 */
function keepBroken(raw: string): void {
  try {
    const key = `${KEY}:broken`;
    const kept = localStorage.getItem(key);
    if (kept === raw) return;
    localStorage.setItem(kept === null ? key : `${key}:${Date.now()}`, raw);
  } catch {
    // 連備份都寫不進去，後面的存檔也寫不進去，原文還在
  }
}

export function createList() {
  /** 瀏覽器不給存的時候，至少這一頁開著的期間還能用 */
  let memory: Board | null = null;
  let warned = false;

  function load(): Board & { trouble?: string } {
    if (memory) return memory;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      return (memory = { todos: [], marks: {}, slips: [] });
    }
    const got = parse(raw);
    const { marks, slips } = extra.load();
    if (got && !got.lost) return { todos: got.todos, marks, slips };
    keepBroken(raw!);
    const trouble = warned ? undefined : got ? `有 ${got.lost} 件讀不懂，原文幫你留著了` : '舊清單壞掉了，原文幫你留著了';
    warned = true;
    return { todos: got?.todos ?? [], marks, slips, trouble };
  }

  function save({ todos, marks, slips }: Board): boolean {
    if (memory) {
      memory = { todos, marks, slips };
      return false;
    }
    if (!write(KEY, todos)) {
      memory = { todos, marks, slips };
      return false;
    }
    // 清單本身已經存好了。空間不夠就從最舊的紙開始丟
    while (!extra.save({ marks, slips }) && slips.length) slips = slips.slice(0, Math.floor(slips.length / 2));
    return true;
  }

  return {
    load,
    /** 每次都先讀最新的再改，兩個分頁開著也不會互相蓋掉 */
    change(edit: Change): { undo: Change; saved: boolean } {
      const board = load();
      const back = edit(board);
      const saved = save(board);
      return { saved, undo: (b) => (back(b), edit) };
    },
    /** 完全沒來過：沒有清單，也沒撕過紙 */
    fresh(): boolean {
      try {
        return localStorage.getItem(KEY) === null && localStorage.getItem('wemee:todo') === null;
      } catch {
        return true;
      }
    },
  };
}

/* ── 動作 ───────────────────────────────────────────── */

const take = <T>(record: Record<string, T>, keys: string[]) => {
  const out: Record<string, T> = {};
  for (const key of keys) {
    if (key in record) out[key] = record[key];
    delete record[key];
  }
  return out;
};
const keysOf = (todo: Todo) => [todo.id, ...subKeys(todo)];
const nothing = () => {};

/** 給新的一件事。id 照舊版用時間，同一毫秒加很多件時往後排 */
export function make(board: Board, title: string, more: Partial<Todo> = {}, now = Date.now()): Todo {
  let id = now;
  const used = new Set(board.todos.map((t) => t.id));
  while (used.has(String(id))) id++;
  return { id: String(id), title, completed: false, notes: '', subItems: [], ...more };
}

/** items 照寫的順序；存的時候新的在前面 */
export const add =
  (items: (Pick<Todo, 'title'> & Partial<Todo>)[]): Change =>
  (board) => {
    const ids = items.map((item) => {
      const todo = make(board, item.title.trim(), item);
      board.todos.unshift(todo);
      return todo.id;
    });
    return (b) => {
      for (const todo of b.todos.filter((t) => ids.includes(t.id))) take(b.marks, keysOf(todo));
      b.todos = b.todos.filter((t) => !ids.includes(t.id));
    };
  };

/** key 指的那一段：id 是這件事本身，subKeys 裡的是細項 */
const part = (todo: Todo | undefined, key: string): Todo | SubItem | undefined => (todo && key !== todo.id ? todo.subItems[subKeys(todo).indexOf(key)] : todo);

/** 劃掉，或用立可帶蓋回來。劃細項的話 key 給 subKeys 裡的那個 */
export const mark =
  (id: string, done: boolean, stroke?: Stroke, key = id): Change =>
  (board) => {
    const target = part(board.todos.find((t) => t.id === id), key);
    if (!target || target.completed === done) return nothing;
    const before = board.marks[key];
    target.completed = done;
    const after: Mark = done ? { ...before, s: stroke } : { t: before?.s ?? 1 };
    if (!after.s) delete after.s;
    if (after.s || after.t) board.marks[key] = after;
    return (b) => {
      const it = part(b.todos.find((t) => t.id === id), key);
      if (!it) return;
      it.completed = !done;
      if (before) b.marks[key] = before;
      else delete b.marks[key];
    };
  };

export const remove =
  (id: string): Change =>
  (board) => {
    const at = board.todos.findIndex((t) => t.id === id);
    if (at < 0) return nothing;
    const [todo] = board.todos.splice(at, 1);
    const marks = take(board.marks, keysOf(todo));
    // 刪掉之後可能又寫了幾件、刪了別件，所以記鄰居，不記第幾個
    const older = board.todos.slice(at).map((t) => t.id);
    const newer = board.todos.slice(0, at).map((t) => t.id).reverse();
    return (b) => {
      const find = (ids: string[]) => ids.map((other) => b.todos.findIndex((t) => t.id === other)).find((i) => i >= 0);
      const after = find(newer);
      b.todos.splice(find(older) ?? (after === undefined ? b.todos.length : after + 1), 0, todo);
      Object.assign(b.marks, marks);
    };
  };

export const edit =
  (id: string, next: Partial<Omit<Todo, 'id'>>): Change =>
  (board) => {
    const at = board.todos.findIndex((t) => t.id === id);
    if (at < 0) return nothing;
    const before = board.todos[at];
    const marks = { ...board.marks };
    board.todos[at] = { ...before, ...next };
    // 字改了，劃在舊字上的那一筆就不合身了，改由程式代筆
    if (next.title !== undefined && next.title !== before.title) delete board.marks[id];
    const alive = new Set(keysOf(board.todos[at]));
    for (const key of keysOf(before)) if (!alive.has(key)) delete board.marks[key];
    return (b) => {
      const i = b.todos.findIndex((t) => t.id === id);
      if (i < 0) return;
      // 只還原這次改的欄位：改完之後才劃掉、才蓋回來的不算在內
      const old = Object.fromEntries(Object.keys(next).map((field) => [field, before[field as keyof Todo]]));
      b.todos[i] = { ...b.todos[i], ...old };
      for (const key of keysOf(before)) if (marks[key]) b.marks[key] = marks[key];
    };
  };

/** 撕掉：劃掉的跟著紙走，沒劃的抄到下一張（留在清單裡） */
export const tear =
  (now = Date.now()): Change =>
  (board) => {
    const items = board.todos.filter((t) => t.completed);
    if (!items.length) return nothing;
    const slip: Slip = { at: now, items, marks: take(board.marks, items.flatMap(keysOf)) };
    const order = board.todos.map((t) => t.id);
    board.todos = board.todos.filter((t) => !t.completed);
    board.slips = [slip, ...board.slips].slice(0, MAX_SLIPS);
    return (b) => {
      b.slips = b.slips.filter((s) => s.at !== now);
      putBack(b, slip, order);
    };
  };

function putBack(board: Board, slip: Slip, order: string[] = []): void {
  const have = new Set(board.todos.map((t) => t.id));
  board.todos.push(...slip.items.filter((t) => !have.has(t.id)));
  // 撕掉之後才寫的不在 order 裡，算最新的，排前面
  if (order.length) board.todos.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  Object.assign(board.marks, slip.marks);
}

/** 從針上拿回來 */
export const unpin =
  (at: number): Change =>
  (board) => {
    const slip = board.slips.find((s) => s.at === at);
    if (!slip) return nothing;
    board.slips = board.slips.filter((s) => s !== slip);
    putBack(board, slip);
    return (b) => {
      for (const t of slip.items) take(b.marks, keysOf(t));
      b.todos = b.todos.filter((t) => !slip.items.some((s) => s.id === t.id));
      b.slips = [...b.slips, slip].sort((x, y) => y.at - x.at);
    };
  };

export const toss =
  (at: number): Change =>
  (board) => {
    const slip = board.slips.find((s) => s.at === at);
    if (!slip) return nothing;
    board.slips = board.slips.filter((s) => s !== slip);
    return (b) => {
      b.slips = [...b.slips, slip].sort((x, y) => y.at - x.at);
    };
  };

/* ── 文字進出 ─────────────────────────────────────────── */

const BULLET = /^(?:[-*+•・‧●○■]\s*|\d{1,3}(?:[.)]\s+|、\s*))/;
const BOX = /^(?:\[( |x|X|v|V|✓)?\]|([□☐])|([☑☒✓✔]))\s*/;

function strip(line: string): { title: string; completed: boolean; bullet: boolean } {
  const bare = line.replace(BULLET, '');
  const box = BOX.exec(bare);
  const title = (box ? bare.slice(box[0].length) : bare).trim();
  return { title, completed: !!box && (!!box[3] || !!box[1]?.trim()), bullet: !!box || bare !== line };
}

/** 一行一件。縮排而且有符號的是細項，縮排沒符號的是備註——跟 toText 抄出去的一樣，貼得回來 */
export function fromText(source: string): (Pick<Todo, 'title'> & Partial<Todo>)[] {
  const items: (Pick<Todo, 'title' | 'completed' | 'notes' | 'subItems'>)[] = [];
  for (const row of source.replace(/\r\n?/g, '\n').split('\n')) {
    if (!row.trim()) continue;
    const { title, completed, bullet } = strip(row.trim());
    if (!title) continue;
    const last = items.at(-1);
    if (/^(?:\t| {2,}|　)/.test(row) && last) {
      if (bullet) last.subItems.push({ text: title, completed });
      else last.notes += (last.notes ? '\n' : '') + row.trim();
    } else items.push({ title, completed, notes: '', subItems: [] });
  }
  return items;
}

/** 照畫面的順序：先寫的在上面 */
export function toText(todos: Todo[]): string {
  const box = (done: boolean) => `- [${done ? 'x' : ' '}] `;
  return [...todos]
    .reverse()
    .map((t) =>
      [
        box(t.completed) + t.title,
        ...t.subItems.map((s) => `  ${box(s.completed)}${s.text}`),
        ...(t.notes.trim() ? t.notes.trim().split('\n').map((n) => `  ${n}`) : []),
      ].join('\n'),
    )
    .join('\n');
}
