/** 目錄頁：邊打邊找、主題、?tag=，以及頁邊跟著走的塗鴉。 */
import { mountLoop } from './flip/flipbook';
import { allProgress } from './progress';

interface Row { el: HTMLElement; title: string; tags: string[]; topics: string[]; about: string; by: string; why: HTMLElement }

const fold = (s: string) => s.toLowerCase().normalize('NFKC');

export function openContents(root: HTMLElement): void {
  const rows: Row[] = [...root.querySelectorAll<HTMLElement>('.row')].map((el) => ({
    el,
    title: el.dataset.title!,
    tags: el.dataset.tags!.split('|'),
    topics: el.dataset.topics!.split(' '),
    about: el.dataset.about!,
    by: el.querySelector('.by')?.textContent ?? '',
    why: el.querySelector<HTMLElement>('.why')!,
  }));
  const input = root.querySelector<HTMLInputElement>('input')!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-topic]')];
  const tally = root.querySelector<HTMLElement>('.tally')!;

  /* 讀過的地方，點線變紅線 */
  const progress = allProgress();
  for (const { el } of rows) {
    const done = progress[el.dataset.slug!]?.[0];
    if (done) {
      el.style.setProperty('--done', String(done));
      el.querySelector('a')!.insertAdjacentHTML('beforeend', `<span class="sr">（${done >= 0.97 ? '讀過了' : `讀到 ${Math.round(done * 100)}%`}）</span>`);
    }
  }

  const state = { topic: '', tag: '' };

  /** 標題和作者裡找不到、是描述或標籤對上的，把那一句印出來，不然看不出為什麼留下它 */
  function reason(row: Row, q: string): string {
    if (!q || fold(`${row.title}\n${row.by}`).includes(q)) return '';
    const tag = row.tags.find((t) => fold(t).includes(q));
    if (tag) return `標籤：${tag}`;
    const at = fold(row.about).indexOf(q);
    const from = Math.max(0, at - 14);
    return `${from ? '…' : ''}${row.about.slice(from, at + q.length + 20).replace(/^[，。、；：！？——\s]+/, '')}…`;
  }

  function apply() {
    const words = fold(input.value.trim()).split(/\s+/).filter(Boolean);
    const filtering = !!(words.length || state.topic || state.tag);
    let n = 0;
    for (const row of rows) {
      const hay = fold(`${row.title}\n${row.by}\n${row.about}\n${row.tags.join('\n')}`);
      const ok =
        words.every((w) => hay.includes(w)) &&
        (!state.topic || row.topics.includes(state.topic)) &&
        (!state.tag || row.tags.some((t) => fold(t) === fold(state.tag)));
      row.el.classList.toggle('shut', !ok);
      row.el.inert = !ok;
      if (ok) n++;
      const why = ok ? [...new Set(words.map((w) => reason(row, w)))].filter(Boolean).join('　') : '';
      row.why.textContent = why;
      row.why.hidden = !why;
    }
    for (const v of root.querySelectorAll('.volume')) v.classList.toggle('shut', !v.querySelector('.row:not(.shut)'));
    root.classList.toggle('filtering', filtering);
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.topic === state.topic));

    tally.replaceChildren();
    if (state.tag) {
      const off = document.createElement('button');
      off.type = 'button';
      off.className = 'untag';
      off.textContent = `標籤「${state.tag}」`;
      off.setAttribute('aria-label', `拿掉標籤「${state.tag}」`);
      off.addEventListener('click', () => {
        state.tag = '';
        apply();
        sync();
      });
      tally.append(off, ' ');
    }
    if (filtering) tally.append(n ? `${n} 篇` : '翻完了，沒有');
    root.classList.toggle('none', n === 0);
    highlight(words);
    root.dispatchEvent(new Event('filtered'));
  }

  /** 用螢光筆畫出對上的字。不改 DOM，字還是原來的字 */
  function highlight(words: string[]) {
    if (!('highlights' in CSS)) return;
    const ranges: Range[] = [];
    if (words.length) for (const { el } of rows) {
      if (el.classList.contains('shut')) continue;
      for (const part of el.querySelectorAll('.lead, .main, .by, .sub, .why')) {
        // 標題裡有 <wbr>，一個詞可能跨兩段文字，所以先接起來找，再換算回各段的位置
        const nodes: { node: Node; from: number }[] = [];
        let text = '';
        const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          nodes.push({ node, from: text.length });
          text += node.textContent!.toLowerCase();
        }
        const spot = (at: number) => {
          const k = nodes.findLast((n) => n.from <= at)!;
          return [k.node, at - k.from] as const;
        };
        for (const w of words) for (let at = text.indexOf(w); at >= 0; at = text.indexOf(w, at + w.length)) {
          const r = new Range();
          r.setStart(...spot(at));
          const [node, last] = spot(at + w.length - 1);
          r.setEnd(node, last + 1);
          ranges.push(r);
        }
      }
    }
    CSS.highlights.set('found', new Highlight(...ranges));
  }

  /** 主題與標籤寫進網址，才能分享與回上一頁。打到一半的字不寫 */
  function sync() {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(state)) value ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    history.replaceState(history.state, '', url);
  }

  input.addEventListener('input', apply);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; apply(); }
  });
  root.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const hits = rows.filter((r) => !r.el.classList.contains('shut'));
    // 只剩一篇時直接翻過去；還有好幾篇就把游標交給第一篇
    if (hits.length === 1) location.href = hits[0]!.el.querySelector('a')!.href;
    else hits[0]?.el.querySelector('a')!.focus();
  });
  for (const b of buttons) b.addEventListener('click', () => {
    state.topic = state.topic === b.dataset.topic ? '' : b.dataset.topic!;
    apply();
    sync();
  });

  const params = new URLSearchParams(location.search);
  const topic = params.get('topic') ?? '';
  if (buttons.some((b) => b.dataset.topic === topic)) state.topic = topic;
  // 舊連結的 ?tag= 不分大小寫；找不到的標籤當作沒寫
  const tag = fold(params.get('tag') ?? '');
  state.tag = rows.flatMap((r) => r.tags).find((t) => fold(t) === tag) ?? '';
  if (state.topic || state.tag || input.value) {
    root.classList.add('still');
    apply();
    requestAnimationFrame(() => root.classList.remove('still'));
  }

  margin(root, rows);
}

/* 頁邊的塗鴉：滑到哪一行就演哪一篇；沒人理它的時候，自己從第一篇開始一篇一篇演 */
function margin(root: HTMLElement, rows: Row[]) {
  const corner = root.querySelector<HTMLElement>('.corner')!;
  const canvas = corner.querySelector('canvas')!;
  const wide = matchMedia('(min-width: 1120px)');
  mountLoop(canvas, { fps: 20 }).then((loop) => {
    let turn = 0;
    let idle = 0;
    let now = '';
    const show = (el: HTMLElement) => {
      if (now === el.dataset.slug) return;
      now = el.dataset.slug!;
      root.querySelector('.row.showing')?.classList.remove('showing');
      el.classList.add('showing');
      if (wide.matches) {
        const y = el.getBoundingClientRect().top - root.getBoundingClientRect().top + el.offsetHeight / 2 - canvas.offsetHeight / 2 - 6;
        corner.style.setProperty('--y', `${Math.max(8, y)}px`);
      }
      void loop.play(now);
    };
    const auto = () => {
      const open = rows.filter((r) => !r.el.classList.contains('shut'));
      // 桌機只在看得到的行裡輪，塗鴉才不會跑到畫面外
      const seen = wide.matches ? open.filter((r) => { const b = r.el.getBoundingClientRect(); return b.top > 60 && b.bottom < innerHeight - 20; }) : open;
      const pick = seen[turn++ % Math.max(1, seen.length)];
      if (pick) show(pick.el);
      idle = window.setTimeout(auto, 9000);
    };
    const wait = () => {
      clearTimeout(idle);
      idle = window.setTimeout(auto, 6000);
    };
    for (const { el } of rows) {
      const go = () => { clearTimeout(idle); show(el); };
      el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && go());
      el.addEventListener('focusin', go);
      el.addEventListener('pointerleave', wait);
    }
    // 捲走之後，塗鴉跟到畫面中間那一篇
    let settle = 0;
    const follow = () => {
      if (!wide.matches) return;
      const open = rows.filter((r) => !r.el.classList.contains('shut'));
      const box = root.querySelector('.row.showing:not(.shut)')?.getBoundingClientRect();
      if (box && box.top > 40 && box.bottom < innerHeight - 40) return;
      const off = (r: Row) => { const b = r.el.getBoundingClientRect(); return Math.abs((b.top + b.bottom) / 2 - innerHeight * 0.45); };
      const near = open.sort((a, b) => off(a) - off(b))[0];
      if (near) show(near.el);
      wait();
    };
    addEventListener('scroll', () => {
      clearTimeout(settle);
      settle = window.setTimeout(follow, 180);
    }, { passive: true });
    // 篩選之後列都換了位置，等它收完再跟過去
    root.addEventListener('filtered', () => {
      clearTimeout(settle);
      settle = window.setTimeout(() => {
        const first = rows.find((r) => !r.el.classList.contains('shut'));
        now = '';
        if (first) show(first.el);
        wait();
      }, 380);
    });
    auto();
  });
}
