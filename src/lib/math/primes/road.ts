/** 質數路那一頁的接線：一張畫布、一個迴圈，把輸入交給現在那種玩法 */
import { createLoop, debug, fitCanvas, reducedMotion } from '@/lib/kit';
import { inView, layout } from './night';
import { PLAYS, type MakePlay, type Play, type PlayId, type Stage, type Touch } from './play';

const MAKERS: Record<PlayId, () => Promise<{ make: MakePlay }>> = {
  walk: () => import('./walk'),
  switches: () => import('./switches'),
  fold: () => import('./fold'),
  ruler: () => import('./ruler'),
  color: () => import('./color'),
  jump: () => import('./jump'),
  coil: () => import('./coil'),
};

/** 手指晃不到這麼多 px 就算點 */
const TAP = 8;

export function start(root: HTMLElement): void {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas')!;
  const ask = root.querySelector<HTMLElement>('.ask')!;
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.plays a')];
  const view = fitCanvas(canvas, { onResize: () => { scene = layout(view.width, view.height); play?.resize?.(); loop.step(0); } });
  let scene = layout(view.width, view.height);
  let now = 0;
  let touched = false;
  const calm = reducedMotion();
  const stage: Stage = {
    g: view.ctx, calm,
    get scene() { return scene; },
    get now() { return now; },
    get touched() { return touched; },
    ask(text) { ask.textContent = text ?? PLAYS.find((p) => p.id === wanted)!.ask; },
  };

  const ready = new Map<PlayId, Play>();
  let play: Play | undefined;
  let wanted: PlayId | undefined;

  async function open(id: PlayId) {
    if (wanted === id) return;
    wanted = id;
    for (const a of links) if (a.hash === `#${id}`) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    const panels = [...root.querySelectorAll<HTMLElement>('[data-panel]')];
    const { make } = await MAKERS[id]();
    if (wanted !== id) return; // 載入時又換了
    play?.leave?.();
    const panel = panels.find((p) => p.dataset.panel === id)!;
    for (const p of panels) p.hidden = p !== panel;
    root.dataset.play = id;
    stage.ask(null);
    play = ready.get(id) ?? make(stage, panel);
    ready.set(id, play);
    play.enter?.();
    work.play = play.debug;
    loop.step(0);
  }

  const loop = createLoop({
    element: canvas,
    update(dt) { now += dt; play?.update(dt); },
    render(alpha) { if (!play) return; view.ctx.save(); play.draw(alpha); view.ctx.restore(); },
  });

  /* 不用 kit 的 onDrag：這張畫布佔滿第一屏，手機往上滑要捲得到下面。
     touch-action: pan-y 讓瀏覽器管直的，橫的才會進來 */
  let touch: Touch | null = null;
  const point = (e: PointerEvent) => view.point(e);
  canvas.addEventListener('pointerdown', (e) => {
    if (touch || e.button !== 0) return;
    touched = true;
    const { x, y } = point(e);
    const p: Touch = { x, y, dx: 0, dy: 0, startX: x, startY: y, time: e.timeStamp };
    if (play?.down?.(p) === false) return;
    touch = p;
    canvas.setPointerCapture(e.pointerId);
  });
  const follow = (e: PointerEvent) => {
    const { x, y } = point(e);
    touch = { ...touch!, x, y, dx: x - touch!.x, dy: y - touch!.y, time: e.timeStamp };
    return touch;
  };
  canvas.addEventListener('pointermove', (e) => { if (touch) play?.move?.(follow(e)); });
  canvas.addEventListener('pointerup', (e) => {
    if (!touch) return;
    const p = follow(e);
    touch = null;
    play?.up?.(p, Math.hypot(p.x - p.startX, p.y - p.startY) < TAP);
  });
  canvas.addEventListener('pointercancel', () => { touch = null; play?.cancel?.(); });
  canvas.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault(); // 不然 Mac 會變成上一頁
    touched = true;
    play?.wheel?.(e.deltaX);
  }, { passive: false });

  const busy = (e: KeyboardEvent) => e.metaKey || e.ctrlKey || e.altKey || !inView(canvas) // 捲到下面看文章時，空白鍵是捲頁
    || !!document.querySelector('dialog[open]') || (e.target as Element).closest?.('input, textarea, select, [contenteditable]');
  addEventListener('keydown', (e) => {
    if (e.repeat || busy(e)) return;
    // 焦點在按鈕上時，空白和 Enter 是按那顆按鈕
    if ((e.code === 'Space' || e.code === 'Enter') && (e.target as Element).closest?.('button, a')) return;
    if (play?.key?.(e.code, true)) { touched = true; e.preventDefault(); }
  });
  addEventListener('keyup', (e) => { play?.key?.(e.code, false); });
  addEventListener('blur', () => { play?.cancel?.(); });
  root.addEventListener('click', () => { touched = true; });

  const fromHash = () => (PLAYS.find((p) => `#${p.id}` === location.hash)?.id ?? 'walk');
  addEventListener('hashchange', () => open(fromHash()));
  // 換玩法只換網址、不留瀏覽紀錄，不然按上一頁要按好幾次才離得開
  for (const a of links) a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    history.replaceState(history.state, '', a.hash);
    void open(fromHash());
  });

  const work: Record<string, unknown> = { loop, touch: () => { touched = true; } };
  debug(work);
  // 畫布上的字要先叫字型來，不然第一次畫會用系統字
  void document.fonts.load('20px Huninn', '0123456789×敲看');
  loop.start();
  void open(fromHash());
}
