/**
 * 檔案怎麼進來：拖放、貼上、選檔、從洞洞板帶過來，四條路都走同一個 onFiles。
 *   const intake = createIntake({ tool: 'image-lab', accept: 'image/*,.heic', onFiles: open });
 *   button.onclick = intake.pick;
 */
import { takeHandoff, type Handed } from '@/lib/tools/handoff';

export type From = 'drop' | 'paste' | 'pick' | 'wall';

export interface Hover {
  /** 每個檔案的 MIME，瀏覽器認不得的是空字串。放手之前拿不到檔名；Safari 連有幾個都不說，會是空陣列 */
  types: string[];
  /** 拖的是文字或連結，不是檔案 */
  text: boolean;
  /** 視窗座標 */
  x: number;
  y: number;
}

export interface IntakeOptions {
  /** works.ts 的 id。給了就會接洞洞板交過來的東西 */
  tool?: string;
  /** 和 <input accept> 同一套寫法。拖進來、貼上的也會照它過濾 */
  accept?: string;
  /** 預設一次只拿第一個 */
  multiple?: boolean;
  /** 哪裡可以放，預設整頁 */
  zone?: HTMLElement;
  /** 自己處理貼上的（例如 contenteditable）設 false */
  paste?: boolean;
  onFiles?(files: File[], from: From): void;
  /** 拖進來或貼上的純文字。正在輸入框裡貼的不會送到這裡 */
  onText?(text: string, from: From): void;
  /** 不符合 accept 的那幾個。some：同一批裡也有收下的，已經先交給 onFiles 了，不要把它蓋掉 */
  onReject?(files: File[], some: boolean): void;
  /** 拖在上面時一直叫，離開或放手時給 null */
  onDrag?(hover: Hover | null): void;
}

export interface Intake {
  /** 打開選檔視窗，要在點擊的處理函式裡呼叫 */
  pick(): void;
  destroy(): void;
}

/** 副檔名或 MIME 有一個符合就算：HEIC 的 type 常常是空的，只看 type 會誤擋 */
export function accepts(file: { name: string; type: string }, accept?: string): boolean {
  if (!accept) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return accept
    .split(',')
    .map((rule) => rule.trim().toLowerCase())
    .some((rule) =>
      rule.startsWith('.') ? name.endsWith(rule) : rule.endsWith('/*') ? type.startsWith(rule.slice(0, -1)) : type === rule,
    );
}

const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || (target.matches('input,textarea') && !target.matches('[type=file],[type=button],[type=checkbox],[type=radio],[type=range]')));

/** 領一次就沒了，所以同一頁不管建立幾次 intake（React 重新掛載）都共用同一份，真的送出去才算用掉 */
const claims = new Map<string, { waiting: Promise<Handed | null>; used: boolean }>();

export function createIntake(options: IntakeOptions): Intake {
  const { tool, accept, multiple = false, zone = document.documentElement, onFiles, onText, onReject, onDrag } = options;
  const events = new AbortController();
  const on = { signal: events.signal };
  let over = false;

  const receive = (all: File[], from: From) => {
    if (!all.length || !onFiles) return false;
    const files = all.filter((f) => accepts(f, accept));
    if (files.length) onFiles(multiple ? files : files.slice(0, 1), from);
    if (files.length < all.length) onReject?.(all.filter((f) => !files.includes(f)), files.length > 0);
    return true;
  };

  /* ---- 拖放 ---- */
  const leave = () => {
    if (!over) return;
    over = false;
    onDrag?.(null);
  };
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  const wants = (e: DragEvent) => {
    if (!(e.target instanceof Node && zone.contains(e.target))) return false;
    return hasFiles(e) ? !!onFiles : !!onText && !!e.dataTransfer?.types.includes('text/plain') && !editable(e.target);
  };
  const hover = (e: DragEvent) => {
    // 檔案掉在沒人接的地方，瀏覽器會直接開它，等於把使用者做到一半的東西關掉
    if (hasFiles(e)) e.preventDefault();
    if (!wants(e)) return leave();
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    over = true;
    const types = [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file').map((i) => i.type);
    onDrag?.({ types, text: !hasFiles(e), x: e.clientX, y: e.clientY });
  };

  // dragenter 也要擋：底下的東西會動時，游標一直換元素；剛換到新元素、還沒等到 dragover 就放手，
  // 瀏覽器只看 dragenter 有沒有人要，沒人要就不送 drop
  document.addEventListener('dragenter', hover, on);
  document.addEventListener('dragover', hover, on);
  // 離開視窗時 relatedTarget 是 null；在子元素之間移動也會有 dragleave，那些不算
  document.addEventListener('dragleave', (e) => e.relatedTarget === null && leave(), on);
  // 拖曳途中不會有 pointermove。有了就代表已經結束，只是瀏覽器沒說
  document.addEventListener('pointermove', leave, on);
  document.addEventListener(
    'drop',
    (e) => {
      hover(e); // 甩著放手時，最後一次 dragover 的位置已經舊了
      if (over) {
        const text = e.dataTransfer?.getData('text/plain') ?? '';
        if (!receive([...(e.dataTransfer?.files ?? [])], 'drop') && text.trim()) onText?.(text, 'drop');
      }
      leave();
    },
    on,
  );

  /* ---- 貼上 ---- */
  if (options.paste !== false) {
    document.addEventListener(
      'paste',
      (e) => {
        const files = [...(e.clipboardData?.files ?? [])];
        if (receive(files, 'paste')) return e.preventDefault();
        const text = e.clipboardData?.getData('text/plain') ?? '';
        if (!onText || !text.trim() || editable(e.target)) return;
        e.preventDefault();
        onText(text, 'paste');
      },
      on,
    );
  }

  /* ---- 選檔 ---- */
  const input = document.createElement('input');
  input.type = 'file';
  input.hidden = true;
  input.multiple = multiple;
  if (accept) input.accept = accept;
  input.addEventListener('change', () => {
    receive([...(input.files ?? [])], 'pick');
    input.value = ''; // 不清掉的話，連選兩次同一個檔案不會有反應
  });

  /* ---- 洞洞板 ---- */
  if (tool) {
    let claim = claims.get(tool);
    if (!claim) claims.set(tool, (claim = { waiting: takeHandoff(tool), used: false }));
    const mine = claim;
    void mine.waiting.then((handed) => {
      if (!handed || mine.used || events.signal.aborted) return;
      mine.used = true;
      if (!receive(handed.files, 'wall') && handed.text) onText?.(handed.text, 'wall');
    });
  }

  return {
    pick() {
      document.body.append(input); // 沒掛在頁面上的 input，舊版 iOS Safari 選完檔不會送 change
      input.click();
    },
    destroy() {
      events.abort();
      input.remove();
    },
  };
}
