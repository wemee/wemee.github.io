/**
 * 自動存。目標是「一個字都不會掉」，不管是停打就關分頁、切走，還是瀏覽器當掉。
 *
 * 兩層：打字當下先同步記一份草稿在 localStorage（只有字，圖用編號代替），
 * 停 0.2 秒再寫進 IndexedDB；寫成功就把草稿擦掉。下次打開時還有草稿，代表上次沒寫完，補回去。
 *
 * 身分（這是哪一張）和內容永遠在同一刻一起取出來，寫入與刪除排同一條隊，所以不會有
 * 「內容寫到別張」或「刪掉的又活過來」——舊版踩過這兩個坑，見部落格 notepad-indexeddb-races。
 */
import { isBlank, type Note } from './note';

/** 停多久就存；一直打不停的話最多拖多久。帶圖的紙一次要寫好幾 MB，放慢一點 */
const QUICK = { wait: 200, max: 1000 };
const HEAVY = { wait: 900, max: 4000 };
const HEAVY_SIZE = 1_000_000;
const RETRY = 5000;

/* ---------------------------------- 草稿 ---------------------------------- */

const PREFIX = 'wemee:notepad:draft:';
const IMG = /(\ssrc=")(data:[^"]*)/g;
const REF = /(\ssrc=")wemee-img:(\d+)/g;

/** 已經存進資料庫的圖換成編號，草稿才塞得進 localStorage 的 5 MB */
export function pack(content: string, saved: string): string {
  const known = [...saved.matchAll(IMG)].map((m) => m[2]);
  return content.replace(IMG, (all, src, data) => {
    const at = known.indexOf(data);
    return at < 0 ? all : `${src}wemee-img:${at}`;
  });
}

export function unpack(packed: string, saved: string): string {
  const known = [...saved.matchAll(IMG)].map((m) => m[2]);
  return packed.replace(REF, (_, src, at) => src + (known[Number(at)] ?? ''));
}

export interface Journal {
  set(note: Note, saved: string): void;
  /** 只擦掉這個時間以前的，免得把之後新打的字也擦了 */
  clear(id: string, upTo?: number): void;
  all(): Note[];
}

/** store 傳 localStorage；測試傳假的 */
export function createJournal(store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>): Journal {
  const read = (key: string): Note | null => {
    try {
      const note = JSON.parse(store.getItem(key) ?? 'null');
      return typeof note?.id === 'string' && typeof note.content === 'string' && Number.isFinite(note.updatedAt) ? note : null;
    } catch {
      return null;
    }
  };
  return {
    set(note, saved) {
      try {
        store.setItem(PREFIX + note.id, JSON.stringify({ ...note, content: pack(note.content, saved) }));
      } catch {
        // 剛貼的大圖塞不下；IndexedDB 那一層還在，不要讓打字的人看到錯誤
      }
    },
    clear(id, upTo = Infinity) {
      try {
        const old = read(PREFIX + id);
        if (!old || old.updatedAt <= upTo) store.removeItem(PREFIX + id);
      } catch {
        // 無痕視窗不給用 localStorage
      }
    },
    all() {
      try {
        const keys = Array.from({ length: store.length }, (_, i) => store.key(i)!).filter((k) => k?.startsWith(PREFIX));
        return keys.map(read).filter((n): n is Note => !!n);
      } catch {
        return [];
      }
    },
  };
}

/** 開頁時呼叫：把上次沒寫完的補進資料庫，回傳救回來的張數 */
export async function recover(journal: Journal, shelf: { get(id: string): Promise<Note | undefined>; put(note: Note): Promise<void> }): Promise<number> {
  let saved = 0;
  for (const draft of journal.all()) {
    const old = await shelf.get(draft.id);
    const content = unpack(draft.content, old?.content ?? '');
    if (!isBlank(content) && draft.updatedAt > (old?.updatedAt ?? 0) && content !== old?.content) {
      await shelf.put({ ...old, ...draft, content });
      saved++;
    }
    journal.clear(draft.id, draft.updatedAt);
  }
  return saved;
}

/* --------------------------------- 自動存 --------------------------------- */

export type SaveState = 'saving' | 'saved' | 'failed';

export interface AutosaveOptions {
  shelf: { put(note: Note): Promise<void>; remove(id: string): Promise<void> };
  journal: Journal;
  /** 現在紙上的 HTML */
  read(): string;
  /** note 是剛寫進去的那一份 */
  onState(state: SaveState, note?: Note, error?: unknown): void;
}

export function createAutosave({ shelf, journal, read, onState }: AutosaveOptions) {
  /**
   * saved：剛放上紙、或上次送去寫的樣子。一樣就不寫，不然光是點開來看，順序就會亂掉。
   * stored：確定已經在資料庫裡的內容，草稿裡的圖只能用它來編號。
   */
  let open: { note: Note; saved: string; stored: string } | null = null;
  /** 已經揉掉的。還在排隊的寫入回報時，畫面才不會把它放回去 */
  const gone = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let since = 0;
  let queue: Promise<unknown> = Promise.resolve();
  let last = 0;
  /** 同一毫秒也要分得出先後 */
  const now = () => (last = Math.max(Date.now(), last + 1));

  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    since = 0;
  };
  const enqueue = (work: () => Promise<void>) => {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  };

  const put = (note: Note) => {
    gone.delete(note.id);
    return enqueue(() => shelf.put(note)).then(
      () => {
        journal.clear(note.id, note.updatedAt);
        if (open?.note.id === note.id) open.stored = note.content;
        if (!gone.has(note.id)) onState('saved', note);
      },
      (error) => {
        // 沒存進去就不能當作存過了。草稿還在，過一會再試
        if (open?.note.id === note.id) {
          if (open.saved === note.content) open.saved = '\0';
          timer ??= setTimeout(flush, RETRY);
        }
        onState('failed', note, error);
      },
    );
  };

  /** 有改過就寫。內容與身分在這一刻就取好，之後紙上換成別張也不影響 */
  const flush = (): Promise<void> => {
    cancel();
    if (!open) return Promise.resolve();
    const content = read();
    if (content === open.saved || (isBlank(content) && !open.note.updatedAt)) return Promise.resolve();
    open.note = { ...open.note, content, updatedAt: now() };
    open.saved = content;
    return put(open.note);
  };

  return {
    /** 換了一張紙。順序是：flush() → 把新的內容放上紙 → hold(note)。還沒存過的 updatedAt 給 0 */
    hold(note: Note, saved = read()): void {
      cancel();
      open = { note, saved, stored: note.content };
    },
    get note() {
      return open?.note ?? null;
    },
    /** 紙上的字變了 */
    changed(): void {
      if (!open) return;
      const { note, saved, stored } = open;
      const heavy = saved.length > HEAVY_SIZE;
      if (!heavy) {
        const content = read();
        if (content === saved) {
          cancel();
          journal.clear(note.id);
          return onState('saved');
        }
        if (!isBlank(content) || note.updatedAt) journal.set({ ...note, content, updatedAt: now() }, stored);
      }
      const { wait, max } = heavy ? HEAVY : QUICK;
      since ||= Date.now();
      clearTimeout(timer);
      timer = setTimeout(flush, Math.max(0, Math.min(wait, since + max - Date.now())));
      onState('saving');
    },
    flush,
    /** 頁面要不見了：草稿是同步的，一定寫得完；資料庫也同時寫，多半來得及 */
    leave(): void {
      if (!open) return;
      const content = read();
      if (content === open.saved || (isBlank(content) && !open.note.updatedAt)) return;
      journal.set({ ...open.note, content, updatedAt: now() }, open.stored);
      void flush();
    },
    /** 釘住、摺痕：不是寫字，所以不動時間，順序才不會跳 */
    patch(fields: Partial<Pick<Note, 'pinned' | 'creases'>>): void {
      if (!open) return;
      void flush();
      open.note = { ...open.note, ...fields };
      if (open.note.updatedAt) void put({ ...open.note });
    },
    /** 揉掉：回傳最後的樣子，放手之後這張就沒有了 */
    toss(): Note | null {
      cancel();
      if (!open) return null;
      const content = read();
      const note = content === open.saved && open.note.updatedAt ? open.note : { ...open.note, content, updatedAt: open.note.updatedAt || now() };
      open = null;
      gone.add(note.id);
      void enqueue(() => shelf.remove(note.id)).then(
        () => journal.clear(note.id),
        (error) => onState('failed', note, error),
      );
      return note;
    },
    /** 剛放上來就帶著字的新紙（丟進來的檔案），現在就存，不等它被改 */
    adopt(): Promise<void> {
      if (open) open.saved = '\0';
      return flush();
    },
    /** 直接放進櫃子，不經過紙面（匯入、攤平） */
    put,
    /** 全部寫完 */
    settled: () => queue,
    now,
  };
}
