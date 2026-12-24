/** 做完的日子：把針上的紙一張張攤開，當時怎麼劃的就怎麼留著 */
import { createRng } from '@/lib/kit/rng';
import { fitOver, linesOf, strike } from './lines';
import { subKeys, toss, unpin, type Change, type Slip } from './list';
import { pen } from './pen';

export interface DaysOptions {
  dialog: HTMLDialogElement;
  slips(): Slip[];
  change(change: Change): void;
  onClose(): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const button = (text: string, label: string, on: () => void) => {
  const node = el('button', 'plain', text);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.addEventListener('click', on);
  return node;
};

const dateOf = (at: number) => {
  const d = new Date(at);
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()} 年 `;
  return `${year}${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};

export function openDays({ dialog, slips, change, onClose }: DaysOptions): void {
  const pile = dialog.querySelector<HTMLElement>('.pile')!;
  const inks = new Map<Element, () => void>();
  const watch = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && inks.get(e.target)?.()), { rootMargin: '300px' });

  const count = () => {
    const all = slips();
    const things = all.reduce((sum, s) => sum + s.items.length, 0);
    dialog.querySelector('h2')!.innerHTML = `劃掉了 <b>${things}</b> 件事`;
    dialog.querySelector('.sum')!.textContent = all.length ? `${all.length} 張紙，${dateOf(all[all.length - 1].at)}開始` : '';
  };

  const card = (slip: Slip) => {
    const paper = el('article', 'slip');
    paper.style.setProperty('--turn', `${createRng(slip.at % 4294967291).range(-1.6, 1.6).toFixed(2)}deg`);
    paper.append(el('time', '', dateOf(slip.at)));
    const list = el('ol');
    const bits: { key: string; text: HTMLElement; done: boolean }[] = [];
    for (const todo of [...slip.items].reverse()) {
      const li = el('li');
      const text = el('span', '', todo.title);
      li.append(text);
      bits.push({ key: todo.id, text, done: true });
      const keys = subKeys(todo);
      todo.subItems.forEach((s, i) => {
        const sub = el('p');
        const inner = el('span', '', s.text);
        sub.append(inner);
        li.append(sub);
        bits.push({ key: keys[i], text: inner, done: s.completed });
      });
      if (todo.notes.trim()) li.append(el('small', '', todo.notes.trim()));
      list.append(li);
    }
    const canvas = el('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const tools = el('div', 'tools');
    tools.append(
      button('拿回來', `把 ${dateOf(slip.at)} 這張拿回來`, () => {
        change(unpin(slip.at));
        pen.rip();
        dialog.close();
      }),
      button('丟掉', `丟掉 ${dateOf(slip.at)} 這張`, () => {
        change(toss(slip.at));
        pen.tape(0.12);
        count();
        const gone = el('p', 'tossed', '丟掉了。');
        gone.append(
          button('復原', '復原', () => {
            change((board) => {
              board.slips = [...board.slips, slip].sort((a, b) => b.at - a.at);
              return (b) => void (b.slips = b.slips.filter((s) => s.at !== slip.at));
            });
            const back = card(slip);
            gone.replaceWith(back);
            watch.observe(back);
            count();
          }),
        );
        paper.replaceWith(gone);
        gone.querySelector('button')!.focus();
      }),
    );
    paper.append(list, tools, canvas);

    inks.set(paper, () => {
      // 紙是歪的，量之前先扶正
      paper.classList.add('flat');
      const base = paper.getBoundingClientRect();
      const ctx = fitOver(canvas, base.width, base.height, 0);
      for (const { key, text, done } of bits) if (done) strike(ctx, linesOf(text, base), parseFloat(getComputedStyle(text).fontSize), key, slip.marks[key]?.s);
      paper.classList.remove('flat');
    });
    return paper;
  };

  const all = slips();
  pile.replaceChildren(...all.map(card));
  count();
  dialog.showModal();
  dialog.scrollTop = 0;
  for (const paper of pile.children) watch.observe(paper);
  const redraw = () => inks.forEach((draw, paper) => paper.isConnected && draw());
  window.addEventListener('resize', redraw);
  document.fonts?.addEventListener('loadingdone', redraw);
  pen.fly();
  dialog.addEventListener(
    'close',
    () => {
      watch.disconnect();
      window.removeEventListener('resize', redraw);
      document.fonts?.removeEventListener('loadingdone', redraw);
      pile.replaceChildren();
      onClose();
    },
    { once: true },
  );
}
