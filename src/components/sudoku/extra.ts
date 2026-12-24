/** 號外：填完之後落在盤面上的那張長條，和拿去分享的圖。 */
import { reducedMotion } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { shareCanvas } from '@/lib/kit/share';
import type { Game } from '@/lib/sudoku/game';
import { headline, rocDate } from './copy';
import { drawStroke, loop, makeGrain } from './ink';
import { drawPencil } from './pencil';
import * as noise from './noises';

interface Edition {
  game: Game;
  date: string;
  dish: string;
  again(): void;
  /** 落定之後，鉛筆把花掉的時間圈起來 */
  circle(strip: HTMLElement, time: HTMLElement): void;
}

export function showExtra(el: HTMLElement, board: HTMLElement, { game, date, dish, again, circle }: Edition) {
  const { main, sub, line, parts } = headline(game.level, game.seconds, game.asks);
  const day = rocDate(date);
  const text = (tag: string, className: string, content: string) => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = content;
    return node;
  };
  const button = (className: string, content: string, act: () => void) => {
    const node = text('button', className, content) as HTMLButtonElement;
    node.type = 'button';
    node.addEventListener('click', act);
    return node;
  };

  const sheet = document.createElement('div');
  sheet.className = 'strip';
  const head = text('div', 'head', '');
  const tail = text('div', 'tail', '');
  tail.append(...game.givens.map((v) => text('i', v ? 'ink' : '', '')));
  head.append(text('p', 'tag', '號外'), tail);
  const title = text('p', 'main', '');
  title.style.setProperty('--n', String(parts[0].length));
  const who = text('span', '', parts[0].slice(0, 2));
  const time = text('b', 'time', parts[0].slice(2));
  who.append(time);
  title.append(who, text('span', '', parts[1]));
  sheet.append(
    head,
    title,
    text('p', 'sub', sub),
    text('p', 'line', line),
    text('p', 'from', `九宮日報　${day.date.replace(/^.*年/, '')}　${dish}`),
  );
  const share = button('share', '分享號外', async () => {
    const canvas = document.createElement('canvas');
    drawExtra(canvas, game, { parts, sub, line, day: day.date.replace(/^.*年/, ''), dish });
    const url = `${location.origin}/game/sudoku/`;
    const result = await shareCanvas(canvas, { text: `【號外】${main}，${sub.replace('　', '，')}。`, url, name: 'sudoku-extra.png' });
    if (result === 'downloaded') share.textContent = '存好了';
    if (result === 'failed') share.textContent = '沒存成，再按一次';
  });
  const acts = document.createElement('div');
  acts.className = 'acts';
  acts.append(share, button('again', '再點一份', again));
  const close = button('close', '收起來', () => (el.hidden = true));
  el.replaceChildren(sheet, acts, close);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', '號外');

  const root = el.parentElement!.getBoundingClientRect();
  const box = board.getBoundingClientRect();
  el.style.left = `${box.left - root.left + box.width / 2}px`;
  el.style.top = `${box.top - root.top + box.height / 2}px`;
  el.hidden = false;
  noise.paper();
  noise.bell(0.35);
  if (!reducedMotion()) {
    el.animate(
      [
        { transform: 'translate(-50%, -140%) rotate(13deg)', opacity: 0 },
        { transform: 'translate(-50%, -48%) rotate(-3.5deg)', opacity: 1, offset: 0.72 },
        { transform: 'translate(-50%, -50%) rotate(-1.6deg)', opacity: 1 },
      ],
      { duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
  }
  acts.querySelector<HTMLButtonElement>('.again')!.focus({ preventScroll: true });
  setTimeout(() => !el.hidden && sheet.isConnected && circle(sheet, time), reducedMotion() ? 0 : 620);
}

interface Copy {
  parts: string[];
  sub: string;
  line: string;
  day: string;
  dish: string;
}

/** 1080×1350。盤面只畫黑白格，不會洩漏今天的答案 */
export function drawExtra(canvas: HTMLCanvasElement, game: Game, { parts, sub, line: remark, day, dish }: Copy) {
  const [W, H] = [1080, 1350];
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const [ink, stock, red] = ['#1b1a1c', '#dedad0', '#bf2416'];
  const serif = '"Noto Serif TC", "Songti TC", serif';
  g.fillStyle = '#8fbfa9';
  g.fillRect(0, 0, W, H);
  g.save();
  g.translate(W / 2, H / 2);
  g.rotate(-0.018);
  g.translate(-W / 2, -H / 2);
  g.shadowColor = 'rgba(27,40,34,.4)';
  g.shadowBlur = 40;
  g.shadowOffsetY = 18;
  g.fillStyle = stock;
  g.beginPath();
  for (let x = 70; x <= 1010; x += 20) g.lineTo(x, x % 40 === 10 ? 60 : 72);
  for (let x = 1010; x >= 70; x -= 20) g.lineTo(x, x % 40 === 10 ? 1290 : 1278);
  g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = ink;
  g.lineWidth = 9;
  g.strokeRect(106, 108, 868, 1134);
  g.lineWidth = 2.5;
  g.strokeRect(121, 123, 838, 1104);

  /** 直排：一個字一個字往下放，回傳下一個字的位置 */
  const column = (text: string, x: number, y: number, size: number, step: number, weight = 900) => {
    g.font = `${weight} ${size}px ${serif}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const ch of text) {
      if (ch !== '　') g.fillText(ch, x, y + step / 2);
      y += ch === '　' ? step * 0.5 : step;
    }
    return y;
  };
  g.fillStyle = red;
  g.fillRect(720, 156, 206, 424);
  g.fillStyle = stock;
  column('號外', 823, 168, 184, 200);
  g.fillStyle = ink;
  const [who, solved] = parts;
  const step = Math.min(116, 1010 / (who.length + solved.length));
  const middle = column(who, 610, 160, step * 0.95, step);
  column(solved, 610, middle + 14, step * 0.95, step);
  column(sub, 480, 172, 48, 56);
  column(remark, 398, 172, 31, 37, 500);

  // 鉛筆把時間圈起來，然後躺在旁邊
  const grain = makeGrain((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), 0.6);
  const time = who.length - 2;
  drawStroke(g, loop(610, 160 + step * (2 + time / 2), step * 1.34, step * time + 24, createRng(5), 'red', 9, 0.95, true), grain);
  g.save();
  g.translate(276, 905);
  g.rotate(-1.24);
  g.shadowColor = 'rgba(27,26,28,.45)';
  g.shadowBlur = 16;
  g.shadowOffsetX = 9;
  g.shadowOffsetY = 14;
  drawPencil(g, 660, 40);
  g.restore();

  const cell = 24;
  for (let c = 0; c < 81; c++) {
    const [x, y] = [709 + (c % 9) * cell + Math.floor((c % 9) / 3) * 5, 650 + Math.floor(c / 9) * cell + Math.floor(c / 27) * 5];
    g.fillStyle = game.givens[c] ? ink : 'rgba(27,26,28,.2)';
    g.fillRect(x, y, cell - 3, cell - 3);
  }
  g.fillStyle = ink;
  g.textAlign = 'left';
  g.font = `900 52px ${serif}`;
  g.fillText('九宮日報', 708, 962);
  g.font = `500 27px ${serif}`;
  g.fillText(day, 709, 1022);
  g.fillText(dish, 709, 1062);
  g.font = `500 24px ${serif}`;
  g.fillText('wemee.github.io', 709, 1180);
  g.restore();
}
