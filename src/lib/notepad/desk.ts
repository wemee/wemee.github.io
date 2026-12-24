/**
 * 快速記事本的畫面：一本法律紙、左邊一疊紙、桌角的紙團。
 * 存檔與身分的規則在 autosave.ts，資料庫在 shelf.ts，揉紙怎麼畫在 crumple.ts。
 */
import { copy, createIntake, download, fileName, say, type Hover } from '@/components/tools/shared';
import { createRng, debug, ease, lerp, mountMuteButton, reducedMotion, sound } from '@/lib/kit';
import { createAutosave, createJournal, recover, type SaveState } from './autosave';
import { KEEP_STYLES_KEY, findSoleImage, pasteAs, safeFragment, sanitizeFragmentToHtml, sanitizePastedHtml, writeImageToClipboard } from './clipboard';
import { drawCreases, drawCrumple, drawShadow, makeCrumple, type Crumple } from './crumple';
import { createHeap } from './heap';
import { decode, find, flatten, fromFile, fromText, headline, inOrder, isBlank, safeName, snippet, split, textOf, titleSize, toFile, toSlip, type Note, type Slip } from './note';
import { openShelf, type Shelf } from './shelf';
import { skinOf } from './skin';

/** 上次停在哪張、哪個字。at 是前面有幾個字，-1 是最後面 */
const LAST = 'wemee:notepad:last';
const FILES = '.txt,.md,.markdown,.csv,.tsv,.json,.log,.srt,.yml,.yaml,.xml,.html,.htm,text/*,application/json,application/xml,image/*';
const MAX_TEXT = 3_000_000;
/** 揉掉的紙。跟著分頁走：重新整理、手機把分頁收掉再打開都還在，關掉分頁才真的倒掉 */
const BIN = 'wemee:notepad:bin';

interface Ball {
  note: Note;
  /** 同一個 seed、同樣大的紙，揉出來就是同一團 */
  seed: number;
  el: HTMLButtonElement;
}

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

export function openDesk(): void {
  const desk = $('desk');
  const [pile, slipsEl, seek, wipe, tally, nohit] = [$('pile'), $('slips'), $<HTMLInputElement>('seek'), $('wipe'), $('tally'), $('nohit')];
  const [pad, paper, folds, when, state, pencil, word] = [$('pad'), $('paper'), $<HTMLCanvasElement>('folds'), $('when'), $('state'), $('pencil'), $('word')];
  const [floor, hint, dig, fx, take, takeOpen, peek] = [$('floor'), $('hint'), $('dig'), $<HTMLCanvasElement>('fx'), $('take'), $('take-open'), $('peek')];
  /** 每換一張紙就換一個新的（見 lay），所以事件都掛在 paper 上 */
  let ink = $('ink');
  const glue = pad.querySelector<HTMLElement>('.glue')!;
  const head = paper.querySelector<HTMLElement>('.head')!;
  const stud = paper.querySelector('.stud')!;
  const tray = desk.querySelector<HTMLElement>('.tray')!;
  const pinButton = desk.querySelector<HTMLButtonElement>('.glue [data-do=pin]')!;
  const phone = matchMedia('(max-width: 760px)');
  /** 有滑鼠才自動把游標放上紙；手機硬要的話會跳鍵盤 */
  const mouse = matchMedia('(pointer: fine)');

  const slips = new Map<string, Slip>();
  let query = '';
  let first = false;
  const heap = createHeap<Ball>();
  const flights = new Set<() => void>();

  /* ------------------------------- 存 ------------------------------- */

  const journal = createJournal(localStorage);
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('wemee-notepad') : null;
  /** 資料庫打不開（少數無痕視窗）就先放在記憶體，至少這一頁還能用、還能帶走 */
  let memory = false;
  const ready: Promise<Shelf> = openShelf().catch((error) => {
    console.warn('[notepad] IndexedDB 打不開', error);
    memory = true;
    const rows = new Map<string, Note>();
    return {
      get: async (id) => rows.get(id),
      all: async () => [...rows.values()],
      each: async () => {},
      put: async (note) => void rows.set(note.id, note),
      remove: async (id) => void rows.delete(id),
    };
  });

  /** 圖片用 --snap 補到整數行，那是畫面的事，不要存進去 */
  const read = () => ink.innerHTML.replace(/ style="--snap: ?[\d.]+px;?"/g, '');
  const bare = () => !ink.textContent!.trim() && !ink.querySelector('img, hr, table, video, svg');

  const auto = createAutosave({
    shelf: { put: async (note) => (await ready).put(note), remove: async (id) => (await ready).remove(id) },
    journal,
    read,
    onState: (now, note, error) => {
      showState(now, error);
      if (now !== 'saved' || !note) return;
      slips.set(note.id, toSlip(note));
      channel?.postMessage(note.id);
      if (note.id !== auto.note?.id) layPile();
      persist();
    },
  });
  const blankNote = (): Note => ({ id: `note_${auto.now()}`, content: '', updatedAt: 0 });

  let persisted = false;
  function persist() {
    // 請瀏覽器空間不夠時別先清我們。Firefox 會跳出詢問視窗打斷寫字，就不問了
    if (persisted || /Firefox/.test(navigator.userAgent)) return;
    persisted = true;
    void navigator.storage?.persist?.().catch(() => {});
  }

  const clock = (at: number) => new Date(at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
  function showState(now: SaveState | 'new', error?: unknown) {
    state.dataset.now = now;
    if (now === 'saving') return;
    if (now === 'failed') {
      state.textContent = '沒存進去';
      const full = error instanceof DOMException && error.name === 'QuotaExceededError';
      return tell(full ? '這個瀏覽器的空間滿了，存不進去。先按「帶走」存成檔案，再揉掉幾張有圖的。' : '存不進去，我會一直再試。先別關這一頁，或按「帶走」存成檔案。', true);
    }
    const at = auto.note?.updatedAt;
    state.textContent = memory ? '這個視窗關掉就沒了' : now === 'saved' && at ? `已存 ${clock(at)}` : '';
  }

  let wordTimer = 0;
  /** 從膠頭底下滑出來說一句話 */
  function tell(text: string, bad = false) {
    clearTimeout(wordTimer);
    word.textContent = text;
    word.classList.toggle('bad', bad);
    word.hidden = false;
    wordTimer = window.setTimeout(() => (word.hidden = true), bad ? 9000 : 3200);
  }

  /* ------------------------------ 紙上的字 ------------------------------ */

  let type = { rule: 36, body: 20, big: 40, off: 55, drop: 7, family: '' };
  /** 標題會變大變小，每個字級只量一次 */
  const titleDrops = new Map<number, number>();
  const pen = document.createElement('canvas').getContext('2d')!;

  /** 量字真正的基線在行中線下面多少，橫線才會剛好在字腳下。字體每台裝置不同，不能寫死 */
  function dropOf(size: number, weight: string) {
    const probe = document.createElement('div');
    probe.style.font = getComputedStyle(ink).font;
    probe.style.cssText += `;position:absolute;visibility:hidden;white-space:nowrap;line-height:100px;font-size:${size}px;font-weight:${weight}`;
    probe.innerHTML = '<i style="display:inline-block"></i>字';
    ink.after(probe);
    const drop = probe.firstElementChild!.getBoundingClientRect().bottom - probe.getBoundingClientRect().top - 50;
    probe.remove();
    return drop;
  }

  /**
   * 第一行有多高、離紙頂多遠，它和下一行才會都踩在線上。
   * 最大的標題基線在線上 7px，內文 5px；線不動，標題變小就整行往下挪，補上矮掉的份。
   */
  function lead(size: number, drop: number) {
    const lift = 5 + (2 * (size - type.body)) / (type.big - type.body);
    const height = 2 * (type.rule / 2 + drop - type.drop + lift - 5);
    return { height, foot: height / 2 + drop + lift };
  }

  function measure() {
    const style = getComputedStyle(desk);
    const px = (name: string) => parseFloat(style.getPropertyValue(name));
    titleDrops.clear();
    type = { rule: px('--rule'), body: px('--size'), big: px('--big'), off: 0, drop: 0, family: getComputedStyle(ink).fontFamily };
    type.drop = dropOf(type.body, '500');
    const { height, foot } = lead(type.big, dropOf(type.big, '800'));
    type.off = foot;
    desk.style.setProperty('--lead', `${height.toFixed(2)}px`);
    desk.style.setProperty('--off', `${foot.toFixed(2)}px`);
    fitTitle();
  }

  /**
   * 第一行要多大。::first-line 只認畫面上折出來的第一行，寫太長會從詞中間斷成一大一小，
   * 所以量過再決定：越寫越小、擠在同一行，擠不下就整段用內文的字。
   */
  function fitTitle() {
    const first = headline(ink);
    let size: number | null = first && type.big;
    if (first?.start) {
      const from = document.createRange();
      from.selectNodeContents(first.start);
      const area = ink.getBoundingClientRect();
      const right = area.right - parseFloat(getComputedStyle(ink).paddingRight);
      pen.font = `800 100px ${type.family}`;
      size = titleSize(pen.measureText(first.text).width / 100, right - from.getBoundingClientRect().left, type.big, type.body);
    }
    if (size && !titleDrops.has(size)) titleDrops.set(size, dropOf(size, '800'));
    const { height, foot } = size ? lead(size, titleDrops.get(size)!) : lead(type.body, type.drop);
    ink.classList.toggle('plain', !size);
    ink.style.setProperty('--title', `${size ?? type.body}px`);
    ink.style.setProperty('--lead', `${height.toFixed(2)}px`);
    ink.style.setProperty('--rise', `${(type.off - foot).toFixed(2)}px`);
    // Chrome 不知道 <div> 裡的第一行要跟著變（::first-line 的字級改了卻不重排），
    // 動一下會往下繼承、看不出來的字距，逼它重排
    ink.style.wordSpacing = `${(size ?? 0) / 1e4}px`;
  }

  function snap() {
    const rule = parseFloat(getComputedStyle(ink).lineHeight);
    for (const img of ink.querySelectorAll('img')) {
      const own = img.getAttribute('style');
      if (!img.complete || (own && !own.startsWith('--snap'))) continue;
      img.style.setProperty('--snap', '0px');
      const tall = img.offsetHeight + 24;
      img.style.setProperty('--snap', `${((rule - (tall % rule)) % rule).toFixed(1)}px`);
    }
  }

  /** 字變了之後，畫面要跟上的那些 */
  function refresh() {
    const empty = bare();
    ink.classList.toggle('bare', empty);
    if (!empty && !pencil.hidden) pencil.hidden = true;
    fitTitle();
    paintHits();
  }

  const endOf = (node: Node): Range => {
    const range = document.createRange();
    let last = node;
    while (last.lastChild) last = last.lastChild;
    if (last === node || last.nodeType === 3) range.selectNodeContents(last);
    else if (last.nodeName === 'BR') range.setStartBefore(last);
    else range.setStartAfter(last);
    range.collapse(last.nodeName === 'BR');
    return range;
  };
  function putCaret(range: Range) {
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function caretAt(): number {
    const selection = getSelection();
    if (!selection?.rangeCount || !ink.contains(selection.focusNode)) return -1;
    const range = document.createRange();
    range.selectNodeContents(ink);
    range.setStart(selection.focusNode!, selection.focusOffset);
    if (!range.toString().trim()) return -1;
    range.setEnd(selection.focusNode!, selection.focusOffset);
    range.setStart(ink, 0);
    return range.toString().length;
  }
  function toCaret(at: number): Range {
    if (at < 0) return endOf(ink);
    const walker = document.createTreeWalker(ink, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (at <= node.length) {
        const range = document.createRange();
        range.setStart(node, at);
        return range;
      }
      at -= node.length;
    }
    return endOf(ink);
  }
  /** 游標在畫面上的位置。空的一行沒有字可以量，改量那一行 */
  function caretBox(): DOMRect | null {
    const selection = getSelection();
    const node = selection?.focusNode;
    if (!node || node === ink || !ink.contains(node)) return null;
    const range = document.createRange();
    range.setStart(node, selection.focusOffset);
    const line = node.nodeType === 1 ? ((node.childNodes[selection.focusOffset] ?? node) as Element) : node.parentElement!;
    return [...range.getClientRects()].at(-1) ?? (line.nodeType === 1 ? line.getBoundingClientRect() : null);
  }
  /**
   * 捲到看得見：膠頭下面，托盤和蓋在紙上的紙團上面。
   * 不用 CSS 的 scroll-padding：膠頭和紙團自己就黏在那個範圍裡，用 Tab 跳過去整頁會亂捲。
   * 手機的鍵盤蓋住頁面時不會改視窗大小，所以還要看 visualViewport。
   */
  function reveal(box: DOMRect, room = 0) {
    const page = document.documentElement;
    const view = visualViewport;
    const top = glue.getBoundingClientRect().bottom + 8;
    const right = ink.getBoundingClientRect().right;
    const low = [page.clientHeight - 24, view ? view.offsetTop + view.height - 8 : Infinity];
    if (phone.matches) low.push(tray.getBoundingClientRect().top - 2);
    for (const { el } of heap.spots) {
      const r = el.getBoundingClientRect();
      if (r.left < right) low.push(r.top - 12);
    }
    const bottom = Math.min(...low);
    if (box.bottom > bottom) scrollBy(0, box.bottom - bottom + room);
    else if (box.top < top) scrollBy(0, box.top - top - room);
  }
  function followCaret() {
    const box = document.activeElement === ink && caretBox();
    if (box) reveal(box);
  }

  function remember() {
    const note = auto.note;
    if (!note) return;
    try {
      localStorage.setItem(LAST, JSON.stringify({ id: note.id, at: caretAt() }));
    } catch {
      // 記不住就算了，下次從最後面開始
    }
  }
  const recall = (): { id?: string; at?: number } => {
    try {
      return JSON.parse(localStorage.getItem(LAST) ?? '{}') ?? {};
    } catch {
      return {};
    }
  };

  const day = (at: number) => {
    const d = new Date(at);
    const year = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()} 年 `;
    return `${year}${d.getMonth() + 1} 月 ${d.getDate()} 日　週${'日一二三四五六'[d.getDay()]}`;
  };

  /** 把一張紙放到本子上。上一張的字在這之前就要先 flush */
  function lay(note: Note, at = -1) {
    // 換掉整個元素而不只是內容：瀏覽器的復原紀錄跟著舊元素走，不然在這張按 ⌘Z 會跑出上一張的字
    const focused = document.activeElement === ink;
    const fresh = ink.cloneNode(false) as HTMLElement;
    fresh.append(safeFragment(note.content));
    ink.replaceWith(fresh);
    ink = fresh;
    snap();
    auto.hold(note);
    paper.classList.toggle('pinned', !!note.pinned);
    pinButton.setAttribute('aria-pressed', String(!!note.pinned));
    pinButton.textContent = note.pinned ? '拔掉' : '釘住';
    when.textContent = day(note.updatedAt || Date.now());
    showState(note.updatedAt ? 'saved' : 'new');
    showCreases(note.creases);
    refresh();
    if (mouse.matches || focused) {
      ink.focus({ preventScroll: true });
      putCaret(toCaret(at));
    }
  }

  /** 捲回紙頭。膠頭剛好貼著畫面頂端就停：它本來就黏在那裡，所以看起來只有紙在動 */
  const toHead = () => scrollTo({ top: scrollY + Math.min(0, pad.getBoundingClientRect().top), behavior: 'instant' });

  /**
   * 換成另一張，從紙頭看起。長的換成短的時，頁面還停在原來的高度，整本會跑到畫面上面去，
   * 所以撕、抽、揉、攤都走這裡，而且要在量位置、開始演之前。
   */
  function swap(note: Note) {
    lay(note);
    toHead();
  }

  function showCreases(seed?: number) {
    folds.hidden = !seed;
    if (!seed) return;
    const [w, h] = [paper.offsetWidth, Math.min(paper.offsetHeight, 900)];
    const k = Math.min(devicePixelRatio, 2);
    folds.width = w * k;
    folds.height = h * k;
    folds.style.width = `${w}px`;
    const ctx = folds.getContext('2d')!;
    ctx.scale(k, k);
    drawCreases(ctx, makeCrumple(w, h, seed));
  }

  /** 走之前收好手上這張：有字就留在疊裡，被清空的就當作不要了 */
  function putAway() {
    remember();
    const note = auto.note;
    if (note?.updatedAt && isBlank(read())) {
      auto.toss();
      slips.delete(note.id);
      channel?.postMessage(note.id);
      return;
    }
    void auto.flush();
    if (auto.note?.updatedAt) slips.set(auto.note.id, toSlip(auto.note));
  }

  /* ------------------------------ 左邊那一疊 ------------------------------ */

  const others = () => [...slips.values()].filter((s) => s.id !== auto.note?.id && (s.title || s.images)).sort(inOrder);
  const cards = new Map<string, HTMLLIElement>();

  const shortDate = (at: number) => {
    const d = new Date(at);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return clock(at);
    const md = `${d.getMonth() + 1}/${d.getDate()}`;
    return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}/${md}`;
  };
  const tiltOf = (id: string) => createRng(id).range(-1.1, 1.1);
  const marked = (parts: { s: string; hit: boolean }[]) =>
    parts.map(({ s, hit }) => {
      if (!hit) return document.createTextNode(s);
      const mark = document.createElement('mark');
      mark.textContent = s;
      return mark;
    });

  /** 手上這張現在的樣子。疊裡記的可能還沒跟上剛打的字 */
  const slipHere = (): Slip => toSlip({ ...auto.note!, content: read(), updatedAt: auto.note!.updatedAt || Date.now() });

  function fill(li: HTMLLIElement, slip: Slip) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'slip';
    button.dataset.id = slip.id;
    button.style.setProperty('--tilt', `${tiltOf(slip.id).toFixed(2)}deg`);
    button.style.setProperty('--nudge', `${createRng(`${slip.id}x`).int(-6, 6)}px`);
    const head = document.createElement('strong');
    const title = document.createElement('span');
    if (slip.title) title.append(...marked(split(slip.title, query ? (query.trim().split(/\s+/).flatMap((w) => find(slip.title, w) ?? []).sort((a, b) => a[0] - b[0])) : [])));
    else {
      title.className = 'none';
      title.textContent = '一張圖';
    }
    const time = document.createElement('time');
    time.dateTime = new Date(slip.updatedAt).toISOString();
    time.textContent = slip.id === auto.note?.id ? '正在寫' : shortDate(slip.updatedAt);
    head.append(title, time);
    const more = document.createElement('span');
    more.className = 'more';
    const line = document.createElement('i');
    const shown = snippet(slip, query);
    line.append(...marked(shown));
    more.append(line);
    const already = shown.map((p) => p.s).join('').replace(/^…/, '');
    // 後面幾行平常壓在下一張底下，只有最上面那張和抽出來的時候看得到
    const rest = slip.text.split('\n').filter((l) => l.trim()).slice(1).filter((l) => !already || !l.includes(already));
    for (const text of rest.slice(0, 6)) {
      const next = document.createElement('i');
      next.textContent = text.slice(0, 40);
      more.append(next);
    }
    const sheet = document.createElement('span');
    sheet.className = 'sheet';
    const face = document.createElement('span');
    face.className = 'face';
    face.append(head, more);
    sheet.append(face);
    button.append(sheet);
    if (slip.pinned) {
      sheet.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 30 36" aria-hidden="true"><path fill="#1c1a2b" fill-opacity=".2" d="m14 20 13 13 1-2-11-12z"/><circle cx="14" cy="15" r="9" fill="#a81f12"/><circle cx="13" cy="12" r="8" fill="#e2321f"/><circle cx="10.5" cy="9.5" r="2.5" fill="#ff8d7d"/></svg><span class="sr">，釘住的</span>');
    }
    li.replaceChildren(button);
  }

  /** 重排左邊那疊。留下的滑到新位置，沒中的往左滑走，新來的從本子底下滑出來 */
  function layPile() {
    const all = others();
    const seeking = !!query.trim();
    const here = seeking ? (find(flatten(ink).text, query)?.length ?? 0) : 0;
    const show = seeking ? all.filter((s) => find(s.text, query)) : all;
    // 手機找字時整疊蓋住紙，正在寫的這張也要列出來，不然像是沒找到
    const listed = here && phone.matches ? [slipHere(), ...show] : show;
    const still = reducedMotion() || (phone.matches && !pile.classList.contains('open'));
    const top = slipsEl.getBoundingClientRect().top - slipsEl.scrollTop;
    const before = new Map([...cards].map(([id, li]) => [id, li.getBoundingClientRect().top - top]));
    const keep = new Set(listed.map((s) => s.id));

    for (const [id, li] of cards) {
      if (keep.has(id)) continue;
      cards.delete(id);
      if (still || id === auto.note?.id || !slips.has(id)) {
        li.remove();
        continue;
      }
      li.style.cssText = `position:absolute;left:${li.offsetLeft}px;width:${li.offsetWidth}px;top:${li.offsetTop}px;height:72px;z-index:0`;
      li.inert = true;
      li.animate([{}, { transform: 'translateX(-105%) rotate(-5deg)' }], { duration: 240, easing: 'ease-in' }).onfinish = () => li.remove();
    }
    listed.forEach((slip, i) => {
      let li = cards.get(slip.id);
      const fresh = !li;
      if (!li) cards.set(slip.id, (li = document.createElement('li')));
      li.style.zIndex = String(i + 1);
      const focused = li.contains(document.activeElement);
      fill(li, slip);
      if (slipsEl.children[i] !== li) slipsEl.insertBefore(li, slipsEl.children[i] ?? null);
      if (focused) li.querySelector('button')!.focus({ preventScroll: true });
      if (fresh) before.delete(slip.id);
    });
    if (!still) {
      for (const [id, li] of cards) {
        const old = before.get(id);
        const now = li.getBoundingClientRect().top - top;
        if (old === undefined) li.animate([{ transform: 'translateX(60%)' }, {}], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
        else if (Math.abs(old - now) > 1) li.animate([{ transform: `translateY(${old - now}px)` }, {}], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    }

    pile.classList.toggle('nothing', !all.length && !seeking);
    wipe.hidden = !query;
    nohit.hidden = !seeking || !!listed.length;
    nohit.textContent = here ? '其他的紙都沒寫到。' : `沒有一張寫到「${query.trim()}」。`;
    tally.replaceChildren();
    if (here && !phone.matches) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.textContent = `這張 ${here} 處`;
      jump.onclick = () => toHit(hitAt + 1);
      tally.append(jump, show.length ? `另外 ${show.length} 張` : '');
    } else if (listed.length) tally.textContent = `${listed.length} 張`;
    $('peek-title').textContent = all[0]?.title || (all.length ? '一張圖' : '撕下來的紙，會疊在這裡');
    $('peek-count').textContent = all.length > 1 ? `和其他 ${all.length - 1} 張` : all.length ? '其他的紙' : '';
    peek.classList.toggle('none', !all.length);
    $('all-count').textContent = `${all.length + (bare() ? 0 : 1)} 張`;
  }

  let hits: Range[] = [];
  let hitAt = -1;
  /** 紙上符合的字用螢光筆標起來。用 Highlight API，不會動到內容，也就不會存進去 */
  function paintHits() {
    if ('highlights' in CSS) CSS.highlights.delete('seek');
    hits = [];
    if (!query.trim()) return;
    const { text, runs } = flatten(ink);
    for (const [from, to] of find(text, query) ?? []) {
      const range = document.createRange();
      for (const run of runs) {
        const [a, b] = [Math.max(from, run.at), Math.min(to, run.at + run.len)];
        if (a >= b) continue;
        if (a === from) range.setStart(run.node, run.from + a - run.at);
        range.setEnd(run.node, run.from + b - run.at);
      }
      hits.push(range);
    }
    if (hits.length && 'highlights' in CSS) CSS.highlights.set('seek', new Highlight(...hits));
  }

  /** 捲到第幾個標起來的字，游標也放過去。超過最後一個就回到第一個 */
  function toHit(at: number) {
    if (!hits.length) return;
    hitAt = at % hits.length;
    reveal(hits[hitAt].getBoundingClientRect(), innerHeight / 4);
    if (!mouse.matches) return;
    const caret = hits[hitAt].cloneRange();
    caret.collapse(false);
    ink.focus({ preventScroll: true });
    putCaret(caret);
  }

  function setQuery(text: string) {
    query = text;
    hitAt = -1;
    if (seek.value !== text) seek.value = text;
    paintHits();
    layPile();
    slipsEl.scrollTop = 0;
  }

  function openPile(open: boolean) {
    if (!phone.matches) return;
    pile.classList.toggle('open', open);
    peek.setAttribute('aria-expanded', String(open));
    pad.inert = open;
    document.documentElement.style.overflow = open ? 'hidden' : '';
    if (open) {
      // 手機每次拉上來都是整疊。上次找的字還留著的話，會只剩那一兩張，像是其他的不見了
      setQuery('');
      rustle();
    }
  }

  /* ------------------------------ 換紙的動作 ------------------------------ */

  /**
   * 抄一份現在看得到的，好讓它自己滑走，底下已經是新的一張。
   * 捲到哪就從哪抄起，滑走的才會是剛剛在看的那幾行；看不到的不抄，幾千行的筆記也撕得動。
   */
  function leaveBehind(): HTMLElement | null {
    if (reducedMotion()) return null;
    const box = paperBox();
    const kids = [...ink.childNodes];
    const span = document.createRange();
    const spot = (node: Node) => {
      span.selectNode(node);
      return span.getBoundingClientRect();
    };
    const seen = kids.map((node) => {
      const r = spot(node);
      return r.bottom > box.top && r.top < box.top + box.height;
    });
    let from = Math.max(0, seen.indexOf(true));
    // 從一行的中間開始抄會歪掉，退到上一個自己佔一整行的
    while (from && !(kids[from] instanceof HTMLElement && getComputedStyle(kids[from] as HTMLElement).display !== 'inline')) from--;

    const copyInk = ink.cloneNode(false) as HTMLElement;
    for (const name of ['id', 'contenteditable', 'role', 'aria-label']) copyInk.removeAttribute(name);
    if (from) {
      copyInk.classList.add('later');
      copyInk.style.paddingTop = `${spot(kids[from]).top - ink.getBoundingClientRect().top}px`;
    }
    copyInk.append(...kids.slice(from, seen.lastIndexOf(true) + 1).map((node) => node.cloneNode(true)));

    const leaf = document.createElement('div');
    leaf.className = 'leaf';
    leaf.style.height = `${box.height}px`;
    leaf.style.setProperty('--cut', `${paper.getBoundingClientRect().top - box.top}px`);
    if (!folds.hidden) {
      const copyFolds = folds.cloneNode() as HTMLCanvasElement;
      copyFolds.getContext('2d')!.drawImage(folds, 0, 0);
      leaf.append(copyFolds);
    }
    leaf.append(head.cloneNode(true), copyInk);
    if (paper.classList.contains('pinned')) leaf.append(stud.cloneNode(true));
    leaf.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));

    const was = document.createElement('div');
    was.className = 'was';
    was.inert = true;
    was.setAttribute('aria-hidden', 'true');
    was.append(leaf);
    pad.append(was);
    return was;
  }

  /**
   * 換下來的那張回到疊裡，從頭到尾看得到它去了哪。桌機縮進左邊自己那一格，手機滑到托盤底下。
   * torn：從打孔線撕下來的，蓋在新的一張上面，先裂開再走。
   */
  function slideAway(was: HTMLElement | null, id: string, torn: boolean) {
    if (!was) return;
    was.toggleAttribute('data-torn', torn);
    const duration = torn ? 560 : 360;
    const move = (end: string, offset = 1) =>
      was.animate(
        [
          { transform: 'none', easing: torn ? 'cubic-bezier(.3,0,.3,1)' : 'cubic-bezier(.4,0,.2,1)' },
          ...(torn ? [{ transform: 'translate(-2px, 17px) rotate(-1.9deg)', offset: 0.34, easing: 'cubic-bezier(.5,0,.3,1)' }] : []),
          { transform: end, offset },
          { transform: end },
        ],
        { duration, fill: 'forwards' },
      );

    if (phone.matches) {
      move(`translate(-10px, ${innerHeight}px) rotate(-5deg)`).onfinish = () => was.remove();
      peek.animate([{}, { transform: 'none', offset: 0.55 }, { transform: 'translateY(7px)', offset: 0.75 }, {}], { duration: duration + 120 });
      return;
    }

    const from = was.getBoundingClientRect();
    const [side, list] = [pile.getBoundingClientRect(), slipsEl.getBoundingClientRect()];
    const li = cards.get(id);
    const [left, width, height] = li ? [side.left + li.offsetLeft, li.offsetWidth, 72] : [list.left + 40, list.width - 40, 72];
    const top = Math.min(Math.max(li ? side.top + li.offsetTop - slipsEl.scrollTop : 0, list.top), list.bottom);
    const k = width / from.width;
    move(`translate(${left - from.left}px, ${top - from.top}px) rotate(${tiltOf(id).toFixed(2)}deg) scale(${k})`, 0.9).onfinish = () => was.remove();
    // 快到的時候，右邊塞進本子底下、下面塞進隔壁那張底下，剩露在外面的那一截
    const whole = 'inset(-30px)';
    const tucked = `inset(-2px ${Math.max(0, left + width - from.left) / k}px ${Math.max(0, from.height - height / k)}px -2px)`;
    was.animate([{ clipPath: whole }, { clipPath: whole, offset: 0.45 }, { clipPath: tucked, offset: 0.9 }, { clipPath: tucked }], { duration, fill: 'forwards' });
    was.animate([{ opacity: 1 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }], { duration, fill: 'forwards' });
    if (!li) return;
    li.getAnimations().forEach((a) => a.cancel());
    li.animate([{ opacity: 0 }, { opacity: 0, offset: 0.84 }, { opacity: 1, offset: 0.9 }, {}], { duration });
  }

  function shake(text: string) {
    tell(text);
    if (!reducedMotion()) paper.animate([{}, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, {}], { duration: 200 });
    ink.focus();
  }

  /** 沿著打孔線撕下來，底下就是新的一張 */
  function tear(content = ''): void {
    openPile(false);
    if (bare() && !content) return shake('這張還是空的，直接寫。');
    const was = bare() ? null : leaveBehind();
    const old = auto.note!.id;
    putAway();
    swap({ ...blankNote(), content });
    if (content) void auto.adopt();
    layPile();
    if (was) ripSound();
    slideAway(was, old, true);
    ink.focus({ preventScroll: true });
    if (!content) putCaret(endOf(ink));
  }

  /** 從疊裡抽一張上來 */
  async function pull(id: string) {
    if (id === auto.note?.id) {
      openPile(false);
      return toHit(0);
    }
    const note = await (await ready).get(id);
    if (!note) {
      slips.delete(id);
      return layPile();
    }
    const card = cards.get(id)?.getBoundingClientRect();
    const was = bare() ? null : leaveBehind();
    const old = auto.note!.id;
    putAway();
    swap(note);
    openPile(false);
    layPile();
    slideSound();
    slideAway(was, old, false);
    toHit(0);
    if (!reducedMotion()) {
      const from = paper.getBoundingClientRect();
      const start = phone.matches || !card ? 'translateY(70vh) rotate(3deg)' : `translate(${card.left - from.left}px, ${card.top - from.top}px) rotate(${tiltOf(id).toFixed(2)}deg)`;
      paper.animate([{ transform: start }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.75,.2,1)' });
    }
    say(`${slips.get(id)?.title || '一張圖'}，在紙上了`);
  }

  function pin() {
    if (!auto.note) return;
    if (bare()) return shake('先寫點什麼，再釘。');
    const pinned = !auto.note.pinned;
    auto.patch({ pinned });
    paper.classList.toggle('pinned', pinned);
    pinButton.setAttribute('aria-pressed', String(pinned));
    pinButton.textContent = pinned ? '拔掉' : '釘住';
    say(pinned ? '釘住了，會一直排在最上面' : '拔掉了，照時間排');
    if (pinned && !reducedMotion()) {
      paper.querySelector('.stud')!.animate([{ transform: 'translateY(-90px) scale(1.5)', opacity: 0 }, { transform: 'translateY(5px) scale(.95)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 230, easing: 'ease-in' });
      paper.animate([{ transform: 'none', offset: 0.6 }, { transform: 'translateY(4px)' }, { transform: 'none' }], { duration: 330 });
    }
    pinSound(pinned);
  }

  /* --------------------------------- 揉 --------------------------------- */

  const BALL_R = 40;
  const restAt = (ball: Ball) => {
    const r = ball.el.firstElementChild!.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: (BALL_R * r.width) / 96 };
  };

  /** 做一團紙，還沒放到桌上 */
  function rollUp(note: Note, seed: number, mesh: Crumple, skin: HTMLCanvasElement | null = null): Ball {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'ball';
    const title = toSlip(note).title;
    const name = title ? `「${title.length > 14 ? `${title.slice(0, 13)}…` : title}」` : '那張圖';
    el.setAttribute('aria-label', `攤平${name}`);
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const k = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.height = 96 * k;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(k, k);
    const ball: Ball = { note, seed, el };
    drawCrumple(ctx, mesh, skin, { t: 1, x: 48, y: 48, r: BALL_R, spin: seed % 6 });
    el.append(canvas);
    el.onclick = () => smoothOut(ball);
    // 揉成團就看不出是哪張了，滑過去說一聲
    el.onpointerenter = (event) => event.pointerType === 'mouse' && showHint(`攤平\n${name}`);
    el.onfocus = () => el.matches(':focus-visible') && showHint(`攤平\n${name}`);
    el.onpointerleave = el.onblur = () => hint.classList.remove('on');
    return ball;
  }

  let hintTimer = 0;
  function showHint(text: string, stay = 0) {
    clearTimeout(hintTimer);
    hint.textContent = text;
    hint.classList.add('on');
    if (stay) hintTimer = window.setTimeout(() => hint.classList.remove('on'), stay);
  }

  /** 桌上看得到的各就各位，壓在底下的收起來 */
  function arrange() {
    heap.spots.forEach((ball, i) => {
      const rising = ball.el.hidden;
      ball.el.hidden = false;
      ball.el.dataset.spot = String(i);
      if (rising && !reducedMotion()) ball.el.animate([{ transform: 'translateY(16px) scale(.4)' }, { transform: 'scale(1.12)', offset: 0.7 }, {}], { duration: 260, easing: 'ease-out' });
    });
    for (const ball of heap.under) ball.el.hidden = true;
    dig.hidden = !heap.under.length;
    dig.textContent = `翻出底下 ${heap.under.length} 團`;
    floor.dataset.rows = heap.spots.length > 2 ? '2' : '1';
  }

  function keepBin() {
    const rows = heap.all().map(({ note, seed }) => ({ note, seed }));
    for (;;) {
      try {
        return sessionStorage.setItem(BIN, JSON.stringify(rows));
      } catch {
        // 放不下就先放棄最大的（有圖的）那張：它還在桌上，只是重新整理之後會不見
        if (!rows.length) return;
        rows.splice(rows.reduce((big, row, i) => (row.note.content.length > rows[big].note.content.length ? i : big), 0), 1);
      }
    }
  }
  function openBin() {
    const { width, height } = paperBox();
    try {
      for (const { note, seed } of JSON.parse(sessionStorage.getItem(BIN) ?? '[]') as Pick<Ball, 'note' | 'seed'>[]) {
        const ball = rollUp(note, seed, makeCrumple(width, height, seed));
        heap.add(ball);
        floor.append(ball.el);
      }
    } catch {
      // 讀不懂就當作沒有
    }
    if (heap.spots.length) arrange();
  }

  function digUp() {
    flights.forEach((stop) => stop());
    heap.dig();
    arrange();
    rustle();
    showHint('按哪團就攤平哪張', 4000);
  }

  /** 在整個畫面上演一段。frame 拿到經過的毫秒，回 true 就結束 */
  function play(frame: (ctx: CanvasRenderingContext2D, ms: number) => boolean, end: () => void) {
    const k = Math.min(devicePixelRatio, 1.5);
    fx.width = innerWidth * k;
    fx.height = innerHeight * k;
    fx.hidden = false;
    const ctx = fx.getContext('2d')!;
    let start = 0;
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      flights.delete(finish);
      if (!flights.size) fx.hidden = true;
      end();
    };
    flights.forEach((stop) => stop()); // 連揉兩張：前一張直接到位
    flights.add(finish);
    fx.hidden = false;
    const tick = (now: number) => {
      if (over) return;
      start ||= now;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      if (frame(ctx, now - start)) finish();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(finish, 3000); // 分頁切走時 rAF 會停，不能讓紙團卡在半空中
  }

  /** 紙在畫面上看得到的那一塊：膠頭以下，手機到托盤為止 */
  function paperBox() {
    const r = paper.getBoundingClientRect();
    const top = Math.max(r.top, glue.getBoundingClientRect().bottom);
    const bottom = Math.min(r.bottom, phone.matches ? tray.getBoundingClientRect().top : innerHeight);
    return { left: r.left, top, width: r.width, height: Math.max(200, bottom - top) };
  }

  const cx = (box: { left: number; width: number }) => box.left + box.width / 2;
  const cy = (box: { top: number; height: number }) => box.top + box.height / 2;

  function crumple() {
    if (bare()) return shake('這張是空的，沒東西可揉。');
    const box = paperBox();
    const skin = skinOf({ head, ink, folds, box });
    const seed = 1 + Math.floor(Math.random() * 1e6);
    const mesh = makeCrumple(box.width, box.height, seed);
    const note = auto.toss()!;
    slips.delete(note.id);
    channel?.postMessage(note.id);

    const ball = rollUp(note, seed, mesh, skin);
    const { el } = ball;
    heap.add(ball);
    el.dataset.spot = String(heap.spots.indexOf(ball));
    floor.append(el);
    keepBin();

    swap(blankNote());
    layPile();
    say(`揉掉了。按「攤平」可以救回來`);
    const landed = () => {
      el.style.opacity = '';
      arrange(); // 被它壓住的那團，等它落地才收起來
      showHint(phone.matches ? '手滑了？按紙團攤平' : '手滑了？\n按它就攤平。', 7000);
    };
    if (reducedMotion()) return landed();

    el.style.opacity = '0';
    crumpleSound();
    const big = Math.min(box.width, box.height) * 0.17;
    let hit = false;
    play((ctx, ms) => {
      const to = restAt(ball);
      const squeeze = Math.min(ms / 620, 1);
      const fly = Math.min(Math.max((ms - 640) / 460, 0), 1);
      const hop = Math.min(Math.max((ms - 1100) / 240, 0), 1);
      if (fly === 1 && !hit) {
        hit = true;
        landSound();
      }
      const x = lerp(cx(box), to.x, fly);
      const y = lerp(cy(box), to.y, fly * fly) - Math.sin(fly * Math.PI) * 60 - Math.sin(hop * Math.PI) * 16;
      const r = lerp(big, to.r, ease.outQuad(fly));
      const pose = { t: ease.inOutQuad(squeeze), x, y, r, spin: (seed % 6) - (1 - fly) * 5 };
      drawShadow(ctx, mesh, pose, 6 + Math.sin(squeeze * Math.PI * 0.5) * 16 * (1 - fly) + Math.sin(fly * Math.PI) * 24 + Math.sin(hop * Math.PI) * 9);
      drawCrumple(ctx, mesh, skin, pose);
      return hop === 1;
    }, landed);
  }

  /** 攤平：飛回本子上打開，字一個都沒少，只多了摺痕 */
  function smoothOut(ball: Ball) {
    flights.forEach((stop) => stop());
    const from = restAt(ball);
    if (!heap.take(ball)) return;
    ball.el.remove();
    arrange();
    hint.classList.remove('on');
    const was = bare() ? null : leaveBehind();
    const old = auto.note!.id;
    putAway();
    const note: Note = { ...ball.note, updatedAt: ball.note.updatedAt || auto.now(), creases: ball.seed };
    slips.set(note.id, toSlip(note));
    void auto.put(note).then(keepBin); // 確定放回櫃子了，才從紙團裡拿掉
    swap(note);
    layPile();
    slideAway(was, old, false);
    say('攤平了');
    if (reducedMotion()) return;

    const box = paperBox();
    const big = Math.min(box.width, box.height) * 0.17;
    // 照現在的紙重新抄：揉的時候可能捲在中間，攤開來要是紙頭那幾行，摺痕也一起
    const skin = skinOf({ head, ink, folds, box });
    const mesh = makeCrumple(box.width, box.height, ball.seed);
    paper.style.opacity = '0';
    unfoldSound();
    play((ctx, ms) => {
      const fly = ease.outQuad(Math.min(ms / 320, 1));
      const open = Math.min(Math.max((ms - 260) / 560, 0), 1);
      const y = lerp(from.y, cy(box), fly) - Math.sin(fly * Math.PI) * 50;
      const pose = { t: 1 - ease.inOutQuad(open), x: lerp(from.x, cx(box), fly), y, r: lerp(from.r, big, fly), spin: (ball.seed % 6) + fly * 4 };
      drawShadow(ctx, mesh, pose, (6 + fly * 16) * (1 - open));
      drawCrumple(ctx, mesh, skin, pose);
      return open === 1;
    }, () => (paper.style.opacity = ''));
  }

  /* --------------------------------- 聲音 --------------------------------- */

  const hiss = (freq: number, gain: number, delay = 0, release = 0.06) => sound.noise({ id: `h${delay}`, delay, release, gain, filter: { type: 'bandpass', freq, q: 0.9 } });
  const rustle = () => hiss(3600, 0.05, 0, 0.12);
  const slideSound = () => sound.noise({ attack: 0.05, release: 0.2, gain: 0.07, filter: { type: 'bandpass', freq: 2400, to: 5200, q: 0.7 } });
  /** 一個孔一個孔斷開 */
  function ripSound() {
    for (let i = 0; i < 11; i++) hiss(2600 + i * 260 + Math.random() * 500, 0.1 + Math.random() * 0.05, i * 0.016, 0.03);
    sound.noise({ id: 'rip', attack: 0.02, release: 0.24, gain: 0.08, filter: { type: 'highpass', freq: 2800 } });
  }
  function crumpleSound() {
    for (let i = 0; i < 26; i++) {
      const t = (i / 26) ** 0.8 * 0.6 + Math.random() * 0.02;
      hiss(1500 + Math.random() * 5200, 0.05 + Math.random() * 0.12, t, 0.015 + Math.random() * 0.045);
    }
  }
  function unfoldSound() {
    for (let i = 0; i < 16; i++) hiss(1800 + Math.random() * 4200, 0.04 + Math.random() * 0.07, 0.24 + (i / 16) ** 1.2 * 0.5, 0.02 + Math.random() * 0.05);
  }
  const landSound = () => {
    sound.thud({ freq: 210, gain: 0.12, release: 0.07 });
    hiss(2600, 0.09, 0, 0.05);
    hiss(3400, 0.05, 0.2, 0.04);
  };
  function pinSound(down: boolean) {
    if (!down) return void sound.tone({ freq: 420, to: 900, type: 'triangle', release: 0.07, gain: 0.12 });
    sound.thud({ freq: 260, gain: 0.35, release: 0.07, delay: 0.15 });
    sound.click({ freq: 1500, gain: 0.12, delay: 0.15 });
  }

  /* ------------------------------ 貼上與複製 ------------------------------ */

  /** 還在用 execCommand，因為只有它不會弄壞瀏覽器自己的復原 */
  const insert = (kind: 'insertHTML' | 'insertText', value: string) => {
    if (document.activeElement !== ink) {
      ink.focus({ preventScroll: true });
      putCaret(endOf(ink));
    }
    document.execCommand(kind, false, value);
    touched();
  };

  async function insertImages(files: File[]) {
    for (const file of files) {
      try {
        // 先確定瀏覽器真的打得開，不然紙上會是一張破圖
        (await createImageBitmap(file)).close();
      } catch {
        tell(/hei[cf]/i.test(file.name + file.type) ? '這個瀏覽器打不開 HEIC。先丟到「圖片處理工廠」轉成 JPG 再來。' : `「${file.name}」打不開，可能不是圖片。`, true);
        continue;
      }
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      insert('insertHTML', `<img src="${url}">`);
    }
    void auto.flush(); // 圖貼上就馬上存，草稿裡放不下它
  }

  paper.addEventListener('paste', (event) => {
    const data = event.clipboardData!;
    const [html, text] = [data.getData('text/html'), data.getData('text/plain')];
    const images = [...data.files].filter((f) => f.type.startsWith('image/'));
    const kind = pasteAs(html, text, images.length);
    if (!kind) return;
    event.preventDefault();
    if (kind === 'images') void insertImages(images);
    else if (kind === 'html') insert('insertHTML', sanitizePastedHtml(html));
    // 逐行插入在幾萬字時會卡住好幾秒，長的直接整塊放
    else if (text.length > 20_000) insert('insertHTML', fromText(text));
    else insert('insertText', text);
  });
  // 從別的網頁拖一段字進來，和貼上一樣要洗過
  paper.addEventListener('beforeinput', (event) => {
    if (event.inputType !== 'insertFromDrop') return;
    const html = event.dataTransfer?.getData('text/html');
    const [target] = event.getTargetRanges();
    if (!html || !target) return;
    event.preventDefault();
    const range = document.createRange();
    range.setStart(target.startContainer, target.startOffset);
    range.setEnd(target.endContainer, target.endOffset);
    putCaret(range);
    insert('insertHTML', sanitizePastedHtml(html));
  });

  let keepStyles = localStorage.getItem(KEEP_STYLES_KEY) !== 'false';
  const stylesButton = take.querySelector('[data-do=styles]')!;
  const showStyles = () => stylesButton.setAttribute('aria-checked', String(keepStyles));
  showStyles();

  const plain = (text: string) => text.replace(/\u00a0/g, ' ');
  function onCopy(event: ClipboardEvent): boolean {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return false;
    const fragment = selection.getRangeAt(0).cloneContents();
    event.preventDefault();
    const box = document.createElement('div');
    box.append(fragment.cloneNode(true));
    box.innerHTML = box.innerHTML.replace(/ style="--snap: ?[\d.]+px;?"/g, '');
    const clean = document.createDocumentFragment();
    clean.append(...box.childNodes);
    event.clipboardData!.setData('text/plain', plain(selection.toString()));
    event.clipboardData!.setData('text/html', sanitizeFragmentToHtml(clean, keepStyles));
    const image = findSoleImage(clean);
    if (image) void writeImageToClipboard(image);
    return true;
  }
  paper.addEventListener('copy', onCopy);
  paper.addEventListener('cut', (event) => {
    if (onCopy(event)) document.execCommand('delete');
  });

  /* ------------------------------ 帶走、放回來 ------------------------------ */

  async function copyAll() {
    const html = read();
    const box = document.createDocumentFragment();
    box.append(safeFragment(html));
    tell((await copy({ text: textOf(html), html: sanitizeFragmentToHtml(box, keepStyles) })) || (await copy(textOf(html))) ? '整張複製好了。' : '複製不了，請自己選起來按複製。');
  }
  const htmlFile = (notes: Note[]) => new Blob([toFile(notes, new Date())], { type: 'text/html;charset=utf-8' });
  const today = () => new Date().toLocaleDateString('sv-SE');

  async function takeAway(what: 'txt' | 'html' | 'all') {
    if (what !== 'all' && bare()) return shake('這張還是空的。');
    const title = safeName(toSlip({ id: '', content: read(), updatedAt: 0 }).title);
    if (what === 'txt') return download(new Blob([textOf(read())], { type: 'text/plain;charset=utf-8' }), `${title}.txt`);
    void auto.flush();
    await auto.settled();
    if (what === 'html') {
      const blob = htmlFile([{ ...auto.note!, content: read() }]);
      return download(blob, fileName(`${title}.html`, blob));
    }
    const notes = (await (await ready).all()).filter((n) => !isBlank(n.content)).sort((a, b) => b.updatedAt - a.updatedAt);
    if (!notes.length) return shake('一張都還沒寫。');
    download(htmlFile(notes), `記事本 ${today()}.html`);
    tell(`${notes.length} 張都在這個檔案裡。丟回這一頁就會放回來。`);
  }

  /** 自己存的檔：放回整疊。已經有一模一樣的跳過；同一張但內容不同，兩份都留 */
  async function bringBack(notes: Note[]) {
    const shelf = await ready;
    await auto.flush();
    let [added, same] = [0, 0];
    for (const note of notes) {
      const clean = document.createElement('div');
      clean.append(safeFragment(note.content));
      const next = { ...note, content: clean.innerHTML };
      if (isBlank(next.content)) continue;
      const mine = await shelf.get(next.id);
      if (mine && textOf(mine.content) === textOf(next.content) && toSlip(mine).images === toSlip(next).images) {
        same++;
        continue;
      }
      if (mine) next.id = `note_${auto.now()}`;
      await auto.put(next);
      added++;
    }
    layPile();
    tell(added ? `放回來 ${added} 張${same ? `，另外 ${same} 張本來就有` : ''}。` : '這些紙本來就都在。');
  }

  async function onFiles(files: File[]) {
    const images = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(f.name));
    for (const file of files) {
      if (images.includes(file)) continue;
      if (file.size > MAX_TEXT) {
        tell(`「${file.name}」有 ${(file.size / 1e6).toFixed(0)} MB，這本記事本吃不下。`, true);
        continue;
      }
      const text = decode(await file.arrayBuffer());
      if (/\.html?$/i.test(file.name) || file.type === 'text/html') {
        const mine = fromFile(text);
        if (mine) await bringBack(mine);
        else tear(sanitizePastedHtml(new DOMParser().parseFromString(text, 'text/html').body.innerHTML));
      } else tear(`<div>${fromText(file.name).slice(5, -6)}</div>${fromText(text)}`);
    }
    if (images.length) await insertImages(images);
  }

  let dragAt: Hover | null = null;
  const intake = createIntake({
    tool: 'notepad',
    accept: FILES,
    multiple: true,
    paste: false,
    onFiles: (files, from) => {
      if (from === 'drop' && dragAt && files.every((f) => f.type.startsWith('image/'))) {
        const spot = document.caretPositionFromPoint?.(dragAt.x, dragAt.y);
        if (spot && ink.contains(spot.offsetNode)) {
          const range = document.createRange();
          range.setStart(spot.offsetNode, spot.offset);
          ink.focus({ preventScroll: true });
          putCaret(range);
        }
      }
      void ready.then(() => onFiles(files));
    },
    onText: (text) => void started.then(() => tear(fromText(text))),
    onReject: ([file]) => tell(`「${file.name}」我看不懂。文字檔和圖片可以。`, true),
    onDrag: (hover) => {
      if (hover) dragAt = hover;
      desk.classList.toggle('dropping', !!hover);
      if (hover) $('drop').textContent = hover.types.length && hover.types.every((t) => t.startsWith('image/')) ? '放手，貼在這張紙上' : '放手，開成新的一張';
    },
  });

  /* --------------------------------- 操作 --------------------------------- */

  function touched() {
    first = false;
    auto.changed();
    // 手機看不到找字那一格，開始寫就把螢光筆收掉
    if (query && phone.matches) setQuery('');
    refresh();
    followCaret();
    hint.classList.remove('on');
  }
  paper.addEventListener('input', touched);
  // 方向鍵走到邊邊，瀏覽器只捲到視窗的邊，那裡被膠頭和托盤蓋著
  paper.addEventListener('keydown', (event) => {
    if (event.key.startsWith('Arrow')) requestAnimationFrame(followCaret);
  });
  paper.addEventListener('focusout', remember);
  paper.addEventListener('load', snap, true); // 圖的 load 不會往上傳，要在下來的路上接
  paper.addEventListener('click', (event) => {
    const link = (event.target as Element).closest('a[href]');
    if (link && (event.metaKey || event.ctrlKey)) window.open((link as HTMLAnchorElement).href, '_blank', 'noopener');
  });

  const actions: Record<string, () => unknown> = {
    tear: () => tear(),
    pin,
    crumple,
    dig: digUp,
    copy: copyAll,
    styles: () => {
      keepStyles = !keepStyles;
      localStorage.setItem(KEEP_STYLES_KEY, String(keepStyles));
      showStyles();
    },
    txt: () => takeAway('txt'),
    html: () => takeAway('html'),
    all: () => takeAway('all'),
    bring: () => intake.pick(),
  };
  desk.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-do]');
    if (!button) return;
    actions[button.dataset.do!]();
    if (take.contains(button) && button.dataset.do !== 'styles') take.hidePopover();
  });
  take.addEventListener('beforetoggle', (event) => {
    if ((event as ToggleEvent).newState !== 'open') return;
    const r = takeOpen.getBoundingClientRect();
    take.style.top = `${r.bottom}px`;
    take.style.left = `${Math.max(12, Math.min(r.left, innerWidth - (phone.matches ? Math.min(300, innerWidth - 24) + 12 : 312)))}px`;
  });
  take.addEventListener('toggle', (event) => takeOpen.setAttribute('aria-expanded', String((event as ToggleEvent).newState === 'open')));
  addEventListener('scroll', () => take.matches(':popover-open') && take.hidePopover(), { passive: true });
  mountMuteButton($<HTMLButtonElement>('mute'));

  seek.addEventListener('input', () => setQuery(seek.value));
  wipe.addEventListener('click', () => {
    setQuery('');
    seek.focus();
  });
  seek.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    const list = [...slipsEl.querySelectorAll<HTMLElement>('li:not([inert]) .slip')];
    if (event.key === 'Enter' && query.trim() && (list[0] || hits.length)) list[0] ? void pull(list[0].dataset.id!) : toHit(hitAt + 1);
    else if (event.key === 'ArrowDown') list[0]?.focus();
    else if (event.key === 'Escape' && !seek.value) {
      openPile(false);
      ink.focus({ preventScroll: true });
    } else return;
    event.preventDefault();
  });
  slipsEl.addEventListener('click', (event) => {
    const slip = (event.target as Element).closest<HTMLElement>('.slip');
    if (slip) void pull(slip.dataset.id!);
  });
  slipsEl.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') openPile(false);
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const list = [...slipsEl.querySelectorAll<HTMLElement>('li:not([inert]) .slip')];
    const next = list.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1);
    (next < 0 ? seek : list[Math.min(next, list.length - 1)]).focus();
  });
  peek.addEventListener('click', () => openPile(true));
  $('back').addEventListener('click', () => openPile(false));

  addEventListener('keydown', (event) => {
    if (event.altKey && !event.metaKey && !event.ctrlKey && event.code === 'KeyN') {
      event.preventDefault();
      tear();
    } else if ((event.metaKey || event.ctrlKey) && !event.altKey && event.code === 'KeyS') {
      event.preventDefault();
      void auto.flush();
      tell(bare() ? '還沒寫字，不過你寫了我就會存。' : '早就存好了。');
    }
  });

  // 手機切到別的 App 後可能直接被殺掉，不會有 pagehide，所以兩個都要聽
  const leave = () => {
    remember();
    auto.leave();
  };
  addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => document.hidden && leave());
  // 手機鍵盤彈出來，別蓋住要寫的那一行。網址列收合也會叫這個，那時不能跟使用者搶捲動
  let tall = visualViewport?.height ?? 0;
  visualViewport?.addEventListener('resize', () => {
    const now = visualViewport!.height;
    if (tall - now > 120 && !mouse.matches) followCaret();
    tall = now;
  });

  // 另一個分頁改了：左邊那疊跟著換；剛好是同一張而且這邊沒有還沒存的字，就換成新的，
  // 不然在這邊接著打，會把那邊的字蓋掉
  if (channel) {
    channel.onmessage = async ({ data: id }) => {
      const note = await (await ready).get(id);
      if (note) slips.set(id, toSlip(note));
      else slips.delete(id);
      if (id === auto.note?.id && note && note.updatedAt > auto.note!.updatedAt && (!document.hasFocus() || read() === auto.note!.content)) {
        lay(note);
        // 那邊刪短了，這邊還停在原來的高度，紙可能整張在畫面上面
        if (paper.getBoundingClientRect().bottom < innerHeight / 2) toHead();
      }
      layPile();
    };
  }

  let resizing = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => {
      measure();
      snap();
      showCreases(auto.note?.creases);
      if (!phone.matches) {
        pile.classList.remove('open');
        pad.inert = false;
        document.documentElement.style.overflow = '';
      }
    });
  });

  /* --------------------------------- 開張 --------------------------------- */

  /** 第一次來的人：鉛筆字自己示範，一打字就擦掉 */
  function demo() {
    pencil.hidden = false;
    if (reducedMotion()) return;
    const letters: HTMLElement[] = [];
    for (const p of pencil.children) {
      p.replaceChildren(...[...p.textContent!].map((ch) => {
        const span = document.createElement('span');
        span.textContent = ch;
        span.className = 'off';
        letters.push(span);
        return span;
      }));
    }
    let i = 0;
    const write = () => {
      if (pencil.hidden || i >= letters.length) return;
      const letter = letters[i++];
      letter.className = '';
      const lineEnd = letter === letter.parentElement!.lastElementChild;
      setTimeout(write, lineEnd ? 420 : 55 + Math.random() * 45);
    };
    setTimeout(write, 500);
  }

  // 頁面還在載入就開始打的字也要算數，所以拿空白當底，不拿現在紙上的
  measure();
  auto.hold(blankNote(), '');
  when.textContent = day(Date.now());
  if (bare()) {
    ink.classList.add('bare');
    if (mouse.matches) ink.focus({ preventScroll: true });
  } else touched();

  const started = (async () => {
    const shelf = await ready;
    const saved = await recover(journal, shelf).catch(() => 0);
    if (bare()) {
      const last = recall();
      let note = last.id ? await shelf.get(last.id) : undefined;
      const found = !!note && !isBlank(note.content);
      if (!found) {
        note = undefined;
        await shelf.each((n) => isBlank(n.content) || ((note = n), false));
      }
      // 等資料庫的時候可能已經開始打字了，那就別把它蓋掉
      if (note && bare()) lay(note, found ? (last.at ?? -1) : -1);
      else if (!note) first = true;
    }
    if (saved) tell('上次沒存完的字，補回來了。');
    if (memory) showState('saved');
    await shelf.each((note) => void slips.set(note.id, toSlip(note)));
    openBin();
    if (first && bare()) demo();
    layPile();
    desk.dataset.ready = '';
  })();

  void document.fonts?.ready.then(measure);
  debug({ auto, slips, journal, heap, ready, tear, pull, pin, crumple, digUp, takeAway, bringBack, onFiles, layPile, uncrumple: () => heap.all().at(-1)?.el.click() });
}
