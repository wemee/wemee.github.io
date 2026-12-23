/** 文章頁的互動：讀到哪裡的線、頁角翻頁、程式碼複製與展開、圖片放大、記住上次讀到哪裡。 */
import { clamp, reducedMotion } from '@/lib/kit/juice';
import { debug } from '@/lib/kit/debug';
import { write } from '@/lib/kit/store';
import { mountFlip, mountLoop, type Flip } from './flip/flipbook';
import { allProgress, DONE, progressOf, saveProgress } from './progress';

export function openBook(page: HTMLElement): void {
  const slug = page.dataset.article!;
  const prose = page.querySelector<HTMLElement>('.prose')!;
  const margin = page.querySelector<HTMLElement>('.margin')!;
  codeBlocks(prose);
  zoom(page);
  stages(page);
  const position = track(page, prose, margin, slug);
  debug({ position, slug });
}

/* ------------------------------------------------ 讀到哪裡 */

function track(page: HTMLElement, prose: HTMLElement, margin: HTMLElement, slug: string) {
  const toc = margin.querySelector<HTMLElement>('.toc')!;
  const links = [...toc.querySelectorAll<HTMLAnchorElement>('li a')];
  const heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))!);
  const where = margin.querySelector<HTMLElement>('[data-where]');
  const folio = margin.querySelector<HTMLElement>('.folio')!;
  const resume = margin.querySelector<HTMLAnchorElement>('.resume')!;
  const wide = matchMedia('(min-width: 1200px)');

  /** 每一節在文件裡的位置，和它在目錄線上的位置 */
  let stops: { y: number; mark: number }[] = [];
  let top = 0;
  let span = 1;
  let pages = 1;
  let current = -1;
  let flip: Flip | undefined;

  function measure() {
    const box = prose.getBoundingClientRect();
    top = box.top + scrollY;
    span = Math.max(1, box.height);
    pages = Math.max(1, Math.round(span / (innerHeight * 0.82)));
    const base = toc.getBoundingClientRect().top - toc.scrollTop;
    stops = heads.map((h, i) => {
      const r = links[i]!.getBoundingClientRect();
      return { y: h.getBoundingClientRect().top + scrollY, mark: r.top - base + 12 };
    });
    const list = links.at(-1)?.getBoundingClientRect();
    if (list) stops.push({ y: top + span, mark: list.bottom - base });
    if (stops.length) stops.unshift({ y: top, mark: 0 });
    update();
  }

  /** 眼睛大約在畫面上方三分之一；讀到最後一行時剛好到底 */
  const eye = () => {
    const seen = clamp((scrollY + innerHeight - top) / (span + innerHeight * 0.25), 0, 1);
    return scrollY + innerHeight * (0.3 + 0.6 * seen);
  };
  const markAt = (y: number) => {
    const k = stops.findIndex((s, i) => i > 0 && y < s.y);
    if (k < 0) return stops.at(-1)?.mark ?? 0;
    const a = stops[k - 1]!, b = stops[k]!;
    return a.mark + (b.mark - a.mark) * clamp((y - a.y) / Math.max(1, b.y - a.y), 0, 1);
  };

  let progress = 0;
  function update() {
    const y = eye();
    progress = clamp((y - top) / span, 0, 1);
    toc.style.setProperty('--read', `${markAt(y)}px`);
    margin.style.setProperty('--progress', String(progress));
    folio.textContent = `${Math.min(pages, Math.floor(progress * pages) + 1)} / ${pages}`;

    let k = -1;
    heads.forEach((_, i) => { if (stops[i + 1]!.y <= y) k = i; });
    if (k !== current) {
      current = k;
      links.forEach((a, i) => (i === k ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
      if (where) where.textContent = links[k]?.textContent ?? '目錄';
      const a = links[k];
      // 目錄太長被切掉時，讓目前這節保持看得到
      if (a && wide.matches && toc.scrollHeight > toc.clientHeight + 2) toc.scrollTop = a.offsetTop - toc.clientHeight / 2;
    }
    // 頁角的塗鴉從第一次捲動就開始翻，跟「讀到哪裡」分開算
    const length = Math.max(1, top + span - innerHeight * 0.9);
    flip?.show(clamp(scrollY / length, 0, 1), length);
    margin.classList.toggle('away', page.getBoundingClientRect().bottom < innerHeight - 70);
  }

  /* 上次停的地方，先讀出來再開始記這一次的 */
  const [last = 0, section = ''] = allProgress()[slug] ?? [];
  let timer = 0;
  /** 停下來看了一陣子的地方才算讀過，只留最遠的。上下搓著看塗鴉不算 */
  const save = () => {
    if (scrollY > 200 && progress > progressOf(slug)) saveProgress(slug, progress, links[current]?.hash.slice(1) ?? '');
  };

  let queued = false;
  addEventListener('scroll', () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        update();
      });
    }
    clearTimeout(timer);
    timer = window.setTimeout(save, 2500);
  }, { passive: true });
  new ResizeObserver(measure).observe(prose);
  addEventListener('resize', measure);
  document.fonts?.ready.then(measure);
  measure();

  if (last > 0.06 && last < DONE) {
    resume.hidden = false;
    resume.title = '上次讀到這裡';
    const place = () => resume.style.setProperty('--at', `${markAt(top + span * last)}px`);
    place();
    document.fonts?.ready.then(() => { measure(); place(); });
    resume.addEventListener('click', (e) => {
      e.preventDefault();
      scrollTo({ top: top + span * last - innerHeight * 0.4, behavior: reducedMotion() ? 'auto' : 'smooth' });
    });
    bookmark(page, () => resume.click(), links.find((a) => a.hash.slice(1) === section)?.textContent ?? '');
  }

  /* 手機的目錄抽屜 */
  const opener = margin.querySelector<HTMLButtonElement>('.open-toc');
  const drawer = (open: boolean) => opener?.setAttribute('aria-expanded', String(open));
  opener?.addEventListener('click', () => drawer(opener.getAttribute('aria-expanded') !== 'true'));
  toc.addEventListener('click', (e) => (e.target as Element).closest('a') && drawer(false));
  document.addEventListener('pointerdown', (e) => margin.contains(e.target as Node) || drawer(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && opener?.getAttribute('aria-expanded') === 'true') {
      drawer(false);
      opener.focus();
    }
  });

  const button = margin.querySelector<HTMLButtonElement>('.flip')!;
  mountFlip(button.querySelector('canvas')!).then((f) => {
    flip = f;
    button.addEventListener('click', () => f.riffle());
    // 一進來自己翻幾頁又彈回來，讓人知道那個角落會動
    if (scrollY < 40 && !reducedMotion()) {
      setTimeout(() => {
        if (scrollY >= 40) return;
        f.show(0.1, 6000);
        setTimeout(update, 1300);
      }, 900);
    } else update();
  });

  return { go: (p: number) => scrollTo(0, top + span * p - innerHeight * 0.5), get progress() { return progress; } };
}

/** 夾在書名頁上的書籤：上次沒讀完才有 */
function bookmark(page: HTMLElement, jump: () => void, chapter: string) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'bookmark no-print';
  const label = document.createElement('span');
  label.textContent = chapter ? `上次讀到「${chapter}」` : '接著上次的地方讀';
  b.append(label);
  b.addEventListener('click', jump);
  page.querySelector('.meta')!.append(b);
}

/* ------------------------------------------------ 程式碼 */

function codeBlocks(prose: HTMLElement) {
  for (const code of prose.querySelectorAll<HTMLElement>('.code')) {
    const pre = code.querySelector('pre')!;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'no-print';
    copy.textContent = '複製';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.innerText.replace(/\n$/, ''));
        copy.textContent = '複製好了';
      } catch {
        // 瀏覽器不給剪貼簿時，幫忙選起來讓人自己按
        getSelection()?.selectAllChildren(pre);
        copy.textContent = '選好了，自己按複製';
      }
      setTimeout(() => (copy.textContent = '複製'), 1800);
    });
    code.querySelector('.code-head')!.append(copy);

    if (code.classList.contains('long')) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'unfold no-print';
      more.textContent = `全部 ${code.dataset.lines} 行`;
      more.addEventListener('click', () => {
        code.classList.add('open');
        pre.focus({ preventScroll: true });
        // 會想看完整程式碼的人，下一篇也不必再點一次
        write('wemee:read:code', 'open');
      });
      code.append(more);
    }

    const shade = () => code.classList.toggle('more-right', pre.scrollWidth - pre.clientWidth - pre.scrollLeft > 4);
    pre.addEventListener('scroll', shade, { passive: true });
    new ResizeObserver(shade).observe(pre);
  }
}

/* ------------------------------------------------ 圖片放大 */

function zoom(page: HTMLElement) {
  let dialog: HTMLDialogElement | undefined;
  page.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('a.plate');
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    dialog ??= build();
    const img = dialog.querySelector('img')!;
    img.src = link.href;
    img.alt = link.querySelector('img')!.alt;
    dialog.classList.remove('full');
    dialog.showModal();
  });
  function build() {
    const d = document.createElement('dialog');
    d.className = 'zoom';
    d.innerHTML = '<button type="button" aria-label="關掉"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 5l14 14M19 5 5 19"/></svg></button><div><img alt=""></div>';
    // 點圖切換原寸（手機上字才看得清楚），點旁邊關掉
    d.addEventListener('click', (e) => {
      if ((e.target as Element).tagName !== 'IMG') return d.close();
      const img = e.target as HTMLImageElement;
      const box = img.getBoundingClientRect();
      const [fx, fy] = [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height];
      if (d.classList.toggle('full')) {
        const frame = d.querySelector('div')!;
        frame.scrollTo(img.offsetWidth * fx - frame.clientWidth / 2, img.offsetHeight * fy - frame.clientHeight / 2);
      }
    });
    document.body.append(d);
    return d;
  }
}

/* ------------------------------------------------ 文末的塗鴉色塊 */

function stages(page: HTMLElement) {
  for (const canvas of page.querySelectorAll<HTMLCanvasElement>('canvas[data-stage]')) {
    const colors = () => {
      const css = getComputedStyle(canvas);
      const on = css.getPropertyValue('--on').trim();
      return { ink: on, red: on === '#1c1a2b' ? '#fffdf5' : '#ffc61a', paper: css.getPropertyValue('--c').trim() };
    };
    mountLoop(canvas, { colors, fps: 16 }).then((loop) => loop.play(canvas.dataset.doodle!));
  }
}
