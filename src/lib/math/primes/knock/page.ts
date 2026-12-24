/** 91 那一頁的接線：按鈕、鍵盤、拉寬度、聲音，還有沒人碰時自己敲給你看 */
import { createKeys, createLoop, debug, fitCanvas, onDrag, reducedMotion, sound } from '@/lib/kit';
import { inView, lampTone, layout } from '../night';
import { draw } from './draw';
import { BIG, Knock, LIST, type Noise } from './game';

const NOISES: Record<Noise, (n: number) => void> = {
  crack: () => sound.tone({ freq: 210, to: 70, type: 'square', gain: 0.28, release: 0.13 }),
  clang: () => sound.tone({ freq: 900, to: 700, type: 'triangle', gain: 0.1, release: 0.12 }),
  thump: () => sound.tone({ freq: 1300, to: 900, type: 'triangle', gain: 0.1, release: 0.16 }),
  lose: () => sound.tone({ freq: 110, to: 45, type: 'square', gain: 0.28, release: 0.4 }),
  lamp: (n) => sound.tone({ freq: lampTone(n), gain: 0.22, release: 0.9 }),
  boom: () => sound.tone({ freq: 70, to: 28, type: 'square', gain: 0.4, release: 1.2 }),
  open: () => sound.tone({ freq: 260, to: 620, type: 'triangle', gain: 0.12, release: 0.25 }),
  // 越寬音越高，排滿的那一格由 full 出聲
  tick: (w) => { if (w) sound.tone({ freq: 240 + Math.min(w, 60) * 9, type: 'triangle', gain: 0.07, release: 0.05, id: 'tick' }); },
  full: () => sound.chord([392, 494, 587, 784], { strum: 0.05, gain: 0.3 }),
};

/** 試演：敲 12，再把 51 攤開拉到 17。一步是 [第幾秒, 做什麼]，pull 是拉寬一欄 */
const DEMO = [12, 51];
const SCRIPT: [number, string][] = [[2.4, '2'], [3.5, '2'], [5.2, 'sheet'], ...Array.from({ length: 8 }, (_, i): [number, string] => [6 + i * 0.18, 'pull'])];
/** 演三次就好，再演就是吵 */
const ROUNDS = 3;

export function start(root: HTMLElement): void {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const canvas = $<HTMLCanvasElement>('canvas'), panel = $('.panel'), msg = $('.msg'), now = $('.now');
  const buttons = [...panel.querySelectorAll<HTMLButtonElement>('[data-do]')];
  const spread = $<HTMLButtonElement>('[data-do="sheet"]'), left = $('.left');
  const lives = $('.lives'), hearts = [...lives.children];
  const won = $('.won'), lost = $('.lost');
  const calm = reducedMotion();

  const view = fitCanvas(canvas, { onResize: () => { game.resize(layout(view.width, view.height)); loop.step(0); } });
  let touched = false, prefix = '';
  let round = 0, clock = 0, cue = 0, rest = 0;
  let shown = '';

  const hooks = {
    say(text: string, ...want: string[]) {
      msg.textContent = prefix + text;
      prefix = '';
      for (const b of buttons) b.classList.toggle('want', want.includes(b.dataset.do!));
    },
    play: (noise: Noise, n = 0) => { NOISES[noise](n); },
    end(win: boolean) {
      const end = win ? won : lost;
      $('.count').textContent = `點亮了 ${game.lamps.length} 盞燈。`;
      $('[data-again="here"]').textContent = `從 ${game.failed?.was} 那顆繼續`;
      end.hidden = false;
      panel.inert = true;
      keys.enabled = false;
      end.querySelector<HTMLElement>('.key')!.focus({ preventScroll: true });
    },
  };
  const fresh = (list: readonly number[] = LIST, from = 0) => new Knock(layout(view.width, view.height), hooks, list, from, calm);
  // ?from=6 直接從 51 開始，14 是 91，15 是最後那顆
  const from = Number(new URLSearchParams(location.search).get('from')) || 0;
  let game = from ? fresh(LIST, from) : fresh(calm ? LIST : DEMO);
  game.hover = !from;
  touched = from > 0;

  /** 有人來了。石頭留在原地直接換手，不用重來 */
  function takeOver() {
    if (touched) return;
    touched = true;
    game.hover = false;
    if (!game.lamps.length && !game.target?.i) game.adopt(LIST);
  }

  function act(what: string) {
    const b = buttons.find((b) => b.dataset.do === what);
    b?.classList.add('hit');
    setTimeout(() => b?.classList.remove('hit'), 110);
    if (what === 'lamp') game.light();
    else if (what === 'sheet') game.spread();
    else if (what === 'pull') game.nudge(1);
    else game.hit(Number(what));
  }
  for (const b of buttons) b.addEventListener('click', () => { takeOver(); act(b.dataset.do!); });

  function reset(end: HTMLElement) {
    end.hidden = true;
    panel.inert = false;
    keys.enabled = true;
    // 焦點放在用不到空白鍵的地方，接下來的空白鍵才是點燈
    (document.activeElement as HTMLElement | null)?.blur();
  }
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-again]')) b.addEventListener('click', () => {
    reset(b.closest<HTMLElement>('.end')!);
    if (b.dataset.again === 'here') game.resume();
    else { game = fresh(); hooks.say(''); }
  });

  const codes = (...names: string[]) => names.flatMap((n) => [`Digit${n}`, `Numpad${n}`]);
  let arrow = 0;
  const keys = createKeys({ '2': codes('2'), '3': codes('3'), '5': codes('5'), '7': codes('7'), lamp: ['Space'], sheet: ['KeyT'], fold: ['Escape'], left: ['ArrowLeft'], right: ['ArrowRight'] }, {
    press(what) {
      if (away()) return;
      if (what === 'left' || what === 'right') { if (game.sheet) { takeOver(); game.nudge(what === 'left' ? -1 : 1); arrow = -0.3; } return; }
      if (what === 'fold') { if (game.sheet) { takeOver(); act('sheet'); } return; }
      takeOver();
      // 還沒教到攤開就先不理它
      if (what !== 'sheet' || game.canSpread) act(what);
    },
  });

  // 只有攤開的時候抓，其他時候手指往上滑就是捲頁
  onDrag(canvas, {
    point: view.point,
    start: (p) => !!game.sheet && p.y < game.scene.ground + 60,
    move(p) { takeOver(); game.drag(p.dx); },
    end() { game.release(); },
  });

  /** 捲下去看說明、開著搜尋視窗：石頭停住，不能趁人不在扣槌子 */
  const away = () => !inView(canvas) || !!document.querySelector('dialog[open]');

  function rehearse(dt: number) {
    if (touched || calm || round >= ROUNDS) return;
    clock += dt;
    while (cue < SCRIPT.length && SCRIPT[cue]![0] <= clock) act(SCRIPT[cue++]![1]);
  }

  /** 試演的兩顆敲完了：有人接手就從頭來真的，沒有就再演一次，演夠了停在第一顆等 */
  function next(dt: number) {
    if (!game.done || (rest += dt) < (touched ? 1.2 : 2.6)) return;
    rest = clock = cue = 0;
    round++;
    if (touched) prefix = '換你從頭來。';
    game = fresh(touched || round >= ROUNDS ? LIST : DEMO);
    game.hover = !touched;
    if (touched) round = ROUNDS;
  }

  function sync() {
    const s = game.target, boss = !!s?.big;
    const key = `${s?.i}|${s?.n}|${game.lives}|${game.sheets}|${!!game.sheet}|${game.canSpread}|${game.over}`;
    if (key === shown) return;
    shown = key;
    now.textContent = boss ? `現在這顆：${BIG.n}` : s ? `現在這顆：${s.n}` : '';
    lives.classList.toggle('off', boss || game.over === 'won');
    lives.setAttribute('aria-label', `剩下 ${game.lives} 把槌子`);
    hearts.forEach((h, i) => h.classList.toggle('gone', i >= game.lives));
    spread.classList.toggle('off', !game.canSpread);
    spread.classList.toggle('empty', !game.sheets && !game.sheet && !boss);
    spread.firstChild!.textContent = game.sheet ? '收起來' : '攤開';
    left.textContent = boss ? '' : game.sheets ? `還有 ${game.sheets} 次` : '用完了';
    canvas.classList.toggle('pull', !!game.sheet);
  }

  const loop = createLoop({
    element: canvas,
    update(dt) {
      if (away()) return;
      rehearse(dt);
      const way = keys.axis('left', 'right');
      if (way && game.sheet && (arrow += dt) > 0.07) { arrow = 0; game.nudge(way as 1 | -1); }
      game.step(dt);
      next(dt);
      sync();
    },
    render: (alpha) => draw(view.ctx, game, alpha),
  });
  debug({ loop, get play() { return game; }, touch: takeOver, act });
  void document.fonts.load('20px Huninn', '0123456789×+=');
  loop.start();
}
