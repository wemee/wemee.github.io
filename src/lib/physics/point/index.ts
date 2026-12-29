/** 紐約在哪邊？五幕：指、跳、挖、轉、擦。這裡只管換幕、共用的字和手勢；每一幕各自一個檔。 */
import { createLoop, debug, fitCanvas, mountMuteButton, read, share, write } from '@/lib/kit';
import { createDig } from './dig';
import { createFloor } from './floor';
import { createJump } from './jump';
import { createPoint } from './point';
import { goalSpot, HOMES, way } from './core';
import { isWide } from './figure';
import { createScene } from './scene';
import { VERBS, type Act, type Btn, type Stage, type Verb } from './stage';
import { createTurn } from './turn';

const root = document.querySelector<HTMLElement>('#point')!;
const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
const box = $('.stage'), header = $('header'), panel = $('.panel'), h1 = $('h1'), buttons = $('.acts'), pick = $<HTMLSelectElement>('select');
const lines = { big: $('.big'), say: $('.say'), fact: $('.fact') };
const steps = [...root.querySelectorAll<HTMLButtonElement>('[data-go]')];
const query = new URLSearchParams(location.search);

const fit = fitCanvas(box, { onResize: () => { act?.resize?.(); act?.draw(); } });
const scene = createScene(fit);
const startHome = HOMES.find((h) => h.name === read('point:home', '')) ?? HOMES[0];
/** ?debug&now=2026-12-29T23:40 假裝現在是臺灣時間幾點 */
const shift = query.has('debug') && query.get('now') ? Date.parse(query.get('now') + ':00+08:00') - Date.now() : 0;

function put(w: { big?: string; say?: string; fact?: string }) {
  for (const k of ['big', 'say', 'fact'] as const) { const text = w[k] ?? ''; if (lines[k].textContent !== text) lines[k].textContent = text; }
}
/** 最後一次按下去是按在哪裡、什麼時候 */
let pressed: { on: EventTarget | null; at: number; gap: number } = { on: null, at: -1e9, gap: 1e9 };
addEventListener('pointerdown', (e) => { const at = performance.now(); pressed = { on: e.target, at, gap: at - pressed.at }; }, true);

const stage: Stage = {
  fit, scene, home: startHome, way: way(startHome, goalSpot('紐約', startHome)), mine: null, phone: false,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  touch: matchMedia('(pointer: coarse)').matches,
  now: () => Date.now() + shift,
  title(text) { h1.textContent = text; },
  tell: put,
  words(w) {
    put(w);
    buttons.replaceChildren(...(w.acts ?? []).map((b) => {
      const el = document.createElement('button');
      el.type = 'button'; el.dataset.act = b.id; el.textContent = b.text; el.disabled = !!b.off; el.classList.toggle('ghost', !!b.ghost);
      const born = performance.now();
      el.onclick = (e) => {
        // 按鈕剛好長在手指底下時，同一下（或連點的下一下）會按到它。要按在它身上、它出現半秒了、而且不是在連點，才算。打開頁面的第一下和鍵盤不受影響
        const now = performance.now(), mine = pressed.on === el;
        if (e.detail && now - pressed.at < 3000 && (!mine || pressed.gap < 260 || (pressed.at - born < 400 && pressed.gap < 1e8))) return;
        b.run();
      };
      return el;
    }));
    buttons.hidden = !w.acts?.length;
  },
  look({ side = false, night = false, pale = false }) { root.classList.toggle('side', side); root.classList.toggle('night', night); root.classList.toggle('pale', pale); },
  room() {
    const all = box.getBoundingClientRect(), side = root.classList.contains('side') && isWide();
    return { top: header.getBoundingClientRect().bottom - all.top, bottom: side ? 24 : all.bottom - panel.getBoundingClientRect().top };
  },
  go,
  shareButton(text, label = '換朋友指') {
    const b: Btn = { id: 'share', text: label, ghost: true, run: async () => {
      // 網址帶著他第一幕指的角度，朋友打開會看到，然後換朋友指
      const url = location.origin + location.pathname + (stage.mine === null ? '' : `#p=${Math.round(stage.mine)}`);
      const result = await share({ text: text(), url }), el = buttons.querySelector<HTMLButtonElement>('[data-act="share"]');
      if (result === 'copied' && el) { el.textContent = '複製好了'; setTimeout(() => (el.textContent = label), 1600); }
    } };
    return b;
  },
};

const acts: Record<Verb, Act> = { point: createPoint(stage, root), jump: createJump(stage), dig: createDig(stage), turn: createTurn(stage), floor: createFloor(stage) };
let now: Verb = 'point', act: Act | null = null;
/** 玩到第幾幕了，右邊那排字只露出到過的 */
let reached = Math.min(VERBS.length, Math.max(0, read('point:reached', 0)));

function go(verb: Verb) {
  const from = act ? now : null;
  act?.leave?.();
  now = verb; act = acts[verb]; root.dataset.verb = verb; held = -1;
  if (verb !== 'point') root.dataset.phase = '';
  const n = VERBS.indexOf(verb);
  if (n > 0 && n + 1 > reached) write('point:reached', (reached = n + 1));
  steps.forEach((b, i) => { b.hidden = i >= reached; b.toggleAttribute('aria-current', i === n); });
  act.enter(from); act.resize?.(); act.draw();
  if (from) box.focus({ preventScroll: true });
}

const loop = createLoop({ element: box, update: (dt) => act?.update(dt), render: () => act?.draw() });

let held = -1;
box.addEventListener('pointerdown', (e) => {
  if (e.button || held >= 0) return;
  held = e.pointerId;
  try { box.setPointerCapture(e.pointerId); } catch { /* 手指已經離開了 */ }
  act?.down?.(fit.point(e), e);
});
box.addEventListener('pointermove', (e) => { if (e.pointerId === held || (held < 0 && e.pointerType === 'mouse')) act?.move?.(fit.point(e), e, e.pointerId === held); });
box.addEventListener('pointerup', (e) => { if (e.pointerId === held) { held = -1; act?.up?.(fit.point(e), e); } });
box.addEventListener('pointercancel', (e) => { if (e.pointerId === held) { held = -1; act?.up?.(fit.point(e), e); } });
box.addEventListener('keydown', (e) => { if (act?.key?.(e.key)) e.preventDefault(); });
for (const b of steps) b.onclick = () => go(b.dataset.go as Verb);

pick.value = startHome.name;
pick.onchange = () => {
  stage.home = HOMES.find((h) => h.name === pick.value) ?? HOMES[0];
  stage.way = way(stage.home, goalSpot('紐約', stage.home));
  write('point:home', stage.home.name);
  go('point');
};
mountMuteButton($<HTMLButtonElement>('[data-mute]'));
document.fonts?.ready.then(() => { act?.resize?.(); act?.draw(); });

const on = debug({ stage, loop, acts, go, get verb() { return now; }, get act() { return act; } });
go((on && VERBS.find((v) => v === query.get('at'))) || 'point');
loop.start();
