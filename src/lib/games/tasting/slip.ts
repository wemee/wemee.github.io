/** 收據：從下面一行一行吐出來。分享圖照同一份 rowsOf() 畫，兩邊不會對不上 */
import { shareCanvas } from '@/lib/kit';
import type { Act } from './act';
import { nemesis, paid, rowsOf, type Ledger, type Row } from './receipt';
import type { CueName } from './sound';
import type { View } from './types';
import { PAPER, shareText, TITLE, UI, WHAT } from './words';

interface Hooks { cue(name: CueName): void; again(): void; duty(): void; rewatch(): void }

const html = ({ kind, name = '', count = '', money = '' }: Row, i: number) =>
  kind === 'line' ? `<li class="line" style="--i:${i}"></li>` : `<li class="${kind}" style="--i:${i}"><span>${name}</span><span>${count}</span><span>${money}</span></li>`;

export function createSlip(sheet: HTMLElement, view: View, hooks: Hooks) {
  let book: Ledger;
  let rows: Row[] = [];
  let face = '';

  async function share(button: HTMLButtonElement): Promise<void> {
    const text = shareText(book.bites, book.score, paid(book));
    const result = await shareCanvas(await paint(rows, face), { text: `${text}\n${location.origin}${location.pathname}`, name: 'tasting.png' });
    if (result === 'cancelled') return;
    button.textContent = result === 'downloaded' ? UI.saving : result === 'failed' ? UI.shareFail : UI.share;
  }

  return {
    async print(a: Act, ledger: Ledger, record: { value: number | null; isNew: boolean }, replay: boolean): Promise<void> {
      book = ledger;
      rows = rowsOf(ledger, record);
      const who = nemesis(ledger);
      face = who ? view.portrait(who.clerk) : '';
      sheet.className = 'ta-sheet ta-slip';
      sheet.innerHTML = `
        <div class="slot"><div class="paper">
          <h2>${PAPER.shop}</h2><p>${PAPER.slip}</p>
          <ul>${rows.map(html).join('')}</ul>
          ${face ? `<img src="${face}" alt="" width="84" height="84">` : ''}
          <p class="truth">${PAPER.truth}</p>
        </div></div>
        <div class="acts">
          <button type="button" class="go" data-again>${UI.again}</button>
          <button type="button" data-office>${UI.duty}</button>
          <button type="button" data-share>${UI.share}</button>
          ${replay ? `<button type="button" class="thin" data-rewatch>${WHAT}</button>` : ''}
        </div>`;
      const on = (name: string, run: (b: HTMLButtonElement) => void) => {
        const b = sheet.querySelector<HTMLButtonElement>(`[data-${name}]`);
        if (b) b.onclick = () => run(b);
      };
      on('again', hooks.again);
      on('office', hooks.duty);
      on('share', (b) => void share(b));
      on('rewatch', hooks.rewatch);
      delete sheet.dataset.done;
      sheet.hidden = false;
      const paper = sheet.querySelector<HTMLElement>('.paper')!;
      // 一格一格往上吐，像真的熱感紙
      const steps = rows.length + 3;
      let step = -1;
      await a.wait(1.7, (k) => {
        const s = Math.ceil(k * steps);
        if (s === step) return;
        step = s;
        paper.style.setProperty('--out', String(s / steps));
        if (k > 0 && k < 1) hooks.cue('print');
      });
      paper.style.setProperty('--out', '1');
      sheet.dataset.done = '';
      sheet.querySelector<HTMLElement>('[data-again]')!.focus({ preventScroll: true });
    },
  };
}

/* ---------- 分享圖 ---------- */

const W = 640;
const MONO = 'ui-monospace, Menlo, Consolas, monospace';
const SIGN = '"Tasting Sign", sans-serif';

async function paint(rows: readonly Row[], face: string): Promise<HTMLCanvasElement> {
  const height = { item: 46, note: 46, line: 30, sum: 62, big: 96 } as const;
  const H = 300 + rows.reduce((n, r) => n + height[r.kind], 0) + 205;
  const canvas = document.createElement('canvas');
  canvas.width = W + 120;
  canvas.height = H + 120;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffc51f';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.translate(60, 60);
  // 紙：上下兩邊是撕下來的鋸齒
  c.fillStyle = '#fffdf6';
  c.beginPath();
  const teeth = 32;
  c.moveTo(0, 10);
  for (let i = 0; i < teeth; i++) c.lineTo((W / teeth) * (i + 0.5), 0), c.lineTo((W / teeth) * (i + 1), 10);
  c.lineTo(W, H - 10);
  for (let i = teeth; i > 0; i--) c.lineTo((W / teeth) * (i - 0.5), H), c.lineTo((W / teeth) * (i - 1), H - 10);
  c.fill();
  const ink = '#2b1250';
  const text = (t: string, x: number, y: number, font: string, align: CanvasTextAlign = 'left', color = ink) => {
    c.font = font;
    c.textAlign = align;
    c.fillStyle = color;
    c.fillText(t, x, y);
  };
  text(TITLE, W / 2, 108, `900 76px ${SIGN}`, 'center', '#e5281f');
  text(`${PAPER.shop}　${PAPER.slip}`, W / 2, 158, `900 28px ${SIGN}`, 'center');
  let y = 210;
  const [left, right] = [48, W - 48];
  for (const r of rows) {
    y += height[r.kind];
    if (r.kind === 'line') {
      c.strokeStyle = ink;
      c.lineWidth = 2;
      c.setLineDash([8, 8]);
      c.beginPath();
      c.moveTo(left, y - 12);
      c.lineTo(right, y - 12);
      c.stroke();
      continue;
    }
    const big = r.kind === 'big';
    const size = big ? 62 : r.kind === 'sum' ? 40 : 30;
    text(r.name ?? '', left, y - 10, `900 ${size}px ${SIGN}`, 'left', big ? '#e5281f' : ink);
    if (r.count) text(r.count, r.kind === 'item' ? 380 : right, y - 10, `900 ${size}px ${SIGN}`, 'right');
    if (r.money) text(r.money, right, y - 10, big ? `900 72px ${SIGN}` : `700 ${size}px ${MONO}`, 'right', big ? '#e5281f' : ink);
  }
  if (face) {
    const img = new Image();
    img.src = face;
    await img.decode().catch(() => {});
    if (img.width) c.drawImage(img, right - 150, y + 20, 150, 150);
  }
  text(PAPER.truth, left, y + 110, `900 38px ${SIGN}`);
  text('wemee.github.io/game/tasting', left, y + 160, `700 20px ${MONO}`, 'left', '#6b5a86');
  return canvas;
}
