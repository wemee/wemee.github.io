/** 輸送帶：多張的時候才出現。每張停在夾頭底下、被壓扁、影子飛進箱子 */
import { formatBytes } from '@/components/tools/shared';
import { reducedMotion } from '@/lib/kit/juice';

export interface Piece {
  id: string;
  name: string;
  before: number;
  after?: number;
  /** 壓到底還是超過上限 */
  over?: boolean;
  error?: string;
}

export function createBelt(root: HTMLElement, on: { pick(id: string): void; remove(id: string): void; box(): Element }) {
  const run = root.querySelector<HTMLElement>('.run')!;
  const head = root.querySelector<HTMLElement>('.head i')!;
  const nodes = new Map<string, { li: HTMLElement; thumb: HTMLCanvasElement; size: HTMLElement }>();
  let touched = 0;
  for (const type of ['pointerdown', 'wheel', 'keydown'] as const) run.addEventListener(type, () => (touched = performance.now()), { passive: true });

  run.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    const id = button?.closest('li')?.dataset.id;
    if (id) (button!.className === 'away' ? on.remove : on.pick)(id);
  });

  const squash = (piece: Piece) => (piece.after ? Math.min(1.1, Math.max(0.1, Math.sqrt(piece.after / piece.before))) : 1);

  return {
    add(piece: Piece) {
      const li = document.createElement('li');
      li.dataset.id = piece.id;
      li.innerHTML = '<button type="button" class="piece"><canvas width="96" height="72"></canvas></button><p><b></b><button type="button" class="away"><svg viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19"/></svg></button></p>';
      const [open, away] = li.querySelectorAll('button');
      open.setAttribute('aria-label', piece.name);
      open.title = piece.name;
      away.setAttribute('aria-label', `拿掉 ${piece.name}`);
      const node = { li, thumb: li.querySelector('canvas')!, size: li.querySelector('b')! };
      node.size.textContent = formatBytes(piece.before);
      nodes.set(piece.id, node);
      run.append(li);
    },
    remove(id: string) {
      nodes.get(id)?.li.remove();
      nodes.delete(id);
    },
    thumb(id: string, image: CanvasImageSource & { width: number; height: number }) {
      const canvas = nodes.get(id)?.thumb;
      if (!canvas) return;
      const k = Math.min(192 / image.width, 144 / image.height, 1);
      canvas.width = Math.max(1, Math.round(image.width * k));
      canvas.height = Math.max(1, Math.round(image.height * k));
      const g = canvas.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(image, 0, 0, canvas.width, canvas.height);
    },
    current(id: string) {
      for (const [key, { li }] of nodes) li.toggleAttribute('data-current', key === id);
    },
    waiting(id: string) {
      const node = nodes.get(id);
      node?.li.removeAttribute('data-done');
      node?.thumb.style.removeProperty('scale');
    },
    size(id: string, bytes: number) {
      const node = nodes.get(id);
      if (node) node.size.textContent = formatBytes(bytes);
    },
    /** 送到夾頭底下 */
    bring(id: string, smooth = true) {
      const li = nodes.get(id)?.li;
      root.classList.remove('done');
      // 使用者正在自己翻輸送帶，別跟他搶
      if (!li || performance.now() - touched < 2500) return;
      const x = li.offsetLeft + li.offsetWidth / 2 - (head.parentElement!.offsetLeft - run.offsetLeft + head.parentElement!.offsetWidth / 2);
      run.scrollTo({ left: x, behavior: smooth && !reducedMotion() ? 'smooth' : 'instant' });
    },
    /** 全部壓完：從第一張開始排好給人看 */
    finish() {
      const first = run.querySelector('li');
      root.classList.add('done');
      if (first && performance.now() - touched > 2500) run.scrollTo({ left: first.offsetLeft - run.offsetLeft - 10, behavior: reducedMotion() ? 'instant' : 'smooth' });
    },
    /** 壓下去，回傳值是壓完要等多久 */
    stamp(piece: Piece, fast: boolean, loud: () => void) {
      const node = nodes.get(piece.id);
      if (!node) return 0;
      node.li.dataset.done = piece.error || piece.over ? 'bad' : 'yes';
      node.size.textContent = piece.error ? '打不開' : formatBytes(piece.after!);
      const to = squash(piece);
      if (reducedMotion() || piece.error) {
        node.thumb.style.scale = `1 ${to}`;
        return 0;
      }
      const ms = fast ? 200 : 460;
      const down = node.thumb.offsetHeight * (1 - to);
      const head1 = head.animate([{ translate: '0 0' }, { translate: `0 ${down + 16}px`, offset: 0.35, easing: 'cubic-bezier(.2,.8,.4,1)' }, { translate: `0 ${down + 16}px`, offset: 0.5 }, { translate: '0 0' }], { duration: ms, easing: 'cubic-bezier(.6,0,1,.6)' });
      node.thumb.animate([{ scale: '1 1' }, { scale: '1 1', offset: 0.2 }, { scale: `1.12 ${to * 0.8}`, offset: 0.36 }, { scale: `1 ${to}` }], { duration: ms });
      node.thumb.style.scale = `1 ${to}`;
      setTimeout(loud, ms * 0.33);
      void head1.finished.then(() => fly(node.thumb, on.box(), to), () => {});
      return ms;
    },
  };
}

/** 壓好的那張，影子拋進箱子裡 */
function fly(thumb: HTMLCanvasElement, crate: Element, flat: number) {
  const a = thumb.getBoundingClientRect(), b = crate.getBoundingClientRect();
  if (!a.width || !b.width) return;
  const ghost = document.createElement('canvas');
  ghost.width = thumb.width;
  ghost.height = thumb.height;
  ghost.getContext('2d')!.drawImage(thumb, 0, 0);
  ghost.style.cssText = `position:fixed;z-index:30;left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${thumb.offsetHeight * flat}px;pointer-events:none`;
  document.body.append(ghost);
  const dx = b.left + b.width / 2 - a.left - a.width / 2;
  const dy = b.top + b.height * 0.3 - a.top;
  ghost
    .animate(
      [
        { translate: '0 0', scale: 1, easing: 'cubic-bezier(.2,.7,.6,1)' },
        { translate: `${dx * 0.55}px ${Math.min(0, dy) - 70}px`, rotate: '40deg', scale: 0.7, offset: 0.5, easing: 'cubic-bezier(.5,0,.8,.4)' },
        { translate: `${dx}px ${dy}px`, rotate: '110deg', scale: 0.3 },
      ],
      { duration: 420 },
    )
    .finished.finally(() => {
      ghost.remove();
      crate.animate([{ scale: '1 1' }, { scale: '1.08 .9' }, { scale: '.98 1.04' }, { scale: '1 1' }], { duration: 220 });
    });
}
