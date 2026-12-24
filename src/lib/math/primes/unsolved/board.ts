/** 告示牌的接線：每張單子一個 worker，看得到的才在算 */
import { split, type HuntId, type Reports } from './hunts';
import type { Message } from './hunt.worker';
import { write } from './lines';
import { isPrime } from '../numbers';
import { debug, reducedMotion, sound } from '@/lib/kit';

/** 找了幾秒之後才講「所以呢」，太早講速度也估不準 */
const SO_AFTER = 2500;

interface Slip {
  id: HuntId;
  name: string;
  el: HTMLElement;
  button: HTMLButtonElement;
  worker?: Worker;
  on: boolean;
  seen: boolean;
  last?: Message;
}

export function start(board: HTMLElement, live: HTMLElement): void {
  const calm = reducedMotion();
  const slips = [...board.querySelectorAll<HTMLElement>('[data-hunt]')].map((el): Slip => ({
    id: el.dataset.hunt as HuntId, name: el.querySelector('h2')!.textContent!, el,
    button: el.querySelector<HTMLButtonElement>('.go')!, on: false, seen: false,
  }));
  const slip = (id: HuntId) => slips.find((s) => s.id === id)!;
  let touched = false;

  /** 主角按鈕一次只有一顆：先是第一張，找了一陣子沒結果就換那張舊的 */
  const point = (id?: HuntId) => { for (const s of slips) s.button.classList.toggle('main', s.id === id); };

  const steer = (s: Slip) => s.worker?.postMessage(s.on && s.seen && !document.hidden);

  function show(s: Slip) {
    if (!s.last) return;
    const { report, ms } = s.last;
    const lines = write(s.id, report as Reports[typeof s.id], ms);
    const put = (at: string, text: string) => { s.el.querySelector(at)!.textContent = text; };
    put('.verb', lines.verb);
    put('.big', lines.big);
    put('.now', lines.now);
    if (report.found || ms > SO_AFTER) put('.so', lines.so);
  }

  function toggle(s: Slip, on = !s.on) {
    if (s.last?.report.found) { // 結案的再按一次，從頭再找
      s.worker?.terminate();
      s.worker = s.last = undefined;
      s.el.classList.remove('found');
      s.el.querySelector('.so')!.textContent = '';
      on = true;
    }
    if (on && !s.worker) {
      s.worker = new Worker(new URL('./hunt.worker.ts', import.meta.url), { type: 'module', name: s.id });
      s.worker.onmessage = ({ data }: MessageEvent<Message>) => got(s, data);
      s.worker.onerror = () => { toggle(s, false); s.el.querySelector('.now')!.textContent = '這台電腦不肯找，換一張試試。'; };
    }
    s.on = on;
    if (on) s.el.classList.add('run');
    s.button.textContent = on ? '先停' : '繼續找';
    steer(s);
  }

  function got(s: Slip, data: Message) {
    const before = s.last;
    s.last = data;
    show(s);
    if (data.report.found) return found(s);
    if (data.ms > SO_AFTER && (before?.ms ?? 0) <= SO_AFTER) {
      live.textContent = `${s.name}：找到 ${write(s.id, data.report as Reports[typeof s.id], data.ms).big}，${s.id === 'twin' || s.id === 'chowla' ? '還在往下查' : '還沒有反例'}。`;
      if (s.id !== 'polya' && !slip('polya').worker) point('polya');
    }
  }

  function found(s: Slip) {
    s.on = false;
    s.button.textContent = '再找一次';
    s.el.classList.add('found');
    if (s.id === 'polya') point();
    sound.thud({ freq: 80, gain: 0.5 });
    const { big, now, so } = write(s.id, s.last!.report as Reports[typeof s.id], s.last!.ms);
    live.textContent = `${s.name}找到反例了：${big}，${now}。${so}`;
  }

  for (const s of slips) s.button.addEventListener('click', () => {
    touched = true;
    sound.click();
    toggle(s);
    if (s.on) live.textContent = `${s.name}，開始找了。`;
  });

  /* 翻面：背面寫現況和出處，一次只翻一張 */
  const flip = (el?: HTMLElement) => {
    for (const s of slips) {
      const open = s.el === el && !s.el.classList.contains('flip');
      s.el.classList.toggle('flip', open);
      s.el.querySelector('.turn')!.setAttribute('aria-expanded', String(open));
    }
  };
  for (const s of slips) {
    s.el.querySelector('.turn')!.addEventListener('click', () => { flip(s.el); s.el.querySelector<HTMLElement>('.back-turn')!.focus({ preventScroll: true }); });
    s.el.querySelector('.back-turn')!.addEventListener('click', () => { flip(); s.el.querySelector<HTMLElement>('.turn')!.focus({ preventScroll: true }); });
  }
  addEventListener('keydown', (e) => {
    const open = e.key === 'Escape' && slips.find((s) => s.el.classList.contains('flip'));
    if (open) { flip(); open.el.querySelector<HTMLElement>('.turn')!.focus(); }
  });

  /* 看不到的就不要算：捲走、切分頁都停，回來接著找 */
  const eye = new IntersectionObserver((entries) => {
    for (const e of entries) { const s = slips.find((x) => x.el === e.target)!; s.seen = e.isIntersecting; steer(s); }
  });
  for (const s of slips) eye.observe(s.el);
  document.addEventListener('visibilitychange', () => slips.forEach(steer));

  /* 沒人碰的時候，自己一個一個慢慢拆給你看 */
  const demo = slip('goldbach').el.querySelector<HTMLElement>('.demo')!;
  let n = 4;
  const next = () => {
    if (touched) { demo.textContent = ''; return; }
    if (!document.hidden) {
      const p = split(n, isPrime);
      demo.textContent = `${n} = ${p} + ${n - p}`;
      n = n < 998 ? n + 2 : 4;
    }
    setTimeout(next, n < 24 ? 420 : 150);
  };
  if (calm) demo.textContent = '100 = 3 + 97';
  else next();

  point('goldbach');
  debug({ slips, toggle: (id: HuntId) => toggle(slip(id)), touch: () => { touched = true; } });
}
