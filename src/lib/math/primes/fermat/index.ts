/** 17 那一頁的接線：第一間跟費馬賭，第二間圓規和直尺 */
import { chase, createKeys, debug, sound } from '@/lib/kit';
import { inView } from '../night';
import { $, openRoom, type Room } from '../room';
import { Bet, type Noise, type Phase } from './bet';
import { draw } from './draw';
import { LAST, glue } from './numbers';
import { polygon } from './polygon';

/** 一盞比一盞高，第六盞聽起來像要收尾了，然後垮掉 */
const RISE = [392, 494, 587, 784, 988, 1175];
const NOISES: Record<Noise, (n: number) => void> = {
  step: () => sound.tone({ freq: 300, to: 380, type: 'triangle', gain: 0.1, release: 0.08 }),
  lamp: (n) => sound.tone({ freq: RISE[n]!, gain: 0.24, release: n === LAST ? 1.6 : 0.9 }),
  run: () => sound.tone({ freq: 150, to: 190, type: 'triangle', gain: 0.07, release: 0.05, id: 'run', gap: 70 }),
  lap: (n) => sound.tone({ freq: 220 + n * 7, type: 'triangle', gain: 0.08, release: 0.06, id: 'lap', gap: 45 }),
  flicker: () => { for (let i = 0; i < 4; i++) sound.tone({ freq: 118, type: 'sawtooth', gain: 0.08, release: 0.07, at: sound.ctx ? sound.ctx.currentTime + i * 0.16 : undefined }); },
  out: () => sound.tone({ freq: 740, to: 38, type: 'sawtooth', gain: 0.16, release: 1.1 }),
  dig: () => sound.tone({ freq: 52, to: 90, type: 'square', gain: 0.2, release: 0.5 }),
  swing: () => sound.tone({ freq: 240, to: 420, type: 'triangle', gain: 0.06, release: 0.12 }),
  clang: () => sound.tone({ freq: 900, to: 700, type: 'triangle', gain: 0.14, release: 0.16 }),
  crack: () => { sound.tone({ freq: 110, to: 30, type: 'square', gain: 0.36, release: 0.7 }); sound.chord([392, 494, 587, 784], { strum: 0.06, gain: 0.25 }); },
};

/** 哪一段放哪一組按鈕。燈滅的時候手上什麼都沒有 */
const HANDS: Partial<Record<Phase, string>> = { fade: 'none', out: 'none', dig: 'rack', knock: 'rack', open: 'open', after: 'after' };

function bet(root: HTMLElement) {
  const status = $(root, '.status'), foot = $(root, '.foot'), header = $(root, 'header'), status34 = root.dataset.status!;
  const yes = $<HTMLButtonElement>(root, '[data-bet="1"]'), no = $<HTMLButtonElement>(root, '[data-bet="0"]');
  const rack = [...root.querySelectorAll<HTMLButtonElement>('[data-hammer]')];
  let target = 0, ground = 0, top = 0, shown = '', held = false;
  let game: Bet | undefined;

  function turn(phase: Phase) {
    const hand = HANDS[phase] ?? 'bet';
    if (foot.dataset.hand !== hand) {
      // 用鍵盤的人，按鈕換掉之後焦點要接到新的那一組。燈滅的那幾秒沒有按鈕，先記著
      held = foot.contains(document.activeElement) || (held && foot.dataset.hand === 'none' && document.activeElement === document.body);
      foot.dataset.hand = hand;
      if (held) foot.querySelector<HTMLElement>(`[data-in="${hand}"] .key`)?.focus({ preventScroll: true });
    }
    if (phase === 'after') status.textContent = status34;
  }
  const hooks = { say: (s: string) => { status.textContent = glue(s); }, play: (noise: Noise, n = 0) => { NOISES[noise](n); }, turn };

  const room: Room = openRoom(root, {
    resize(room) {
      top = room.at(header).bottom;
      target = room.at(foot).y - 54;
      if (!ground) ground = target;
    },
    update(dt, room) {
      ground = room.calm ? target : chase(ground, target, 9, dt, 0.4);
      game?.step(dt);
      sync();
    },
    draw: (room) => { if (game) draw(room.g, { w: room.w, h: room.h, top, ground, now: room.now }, game); },
  });
  game = new Bet(hooks, room.calm);

  /** 押了哪一邊、哪幾把槌子敲過，按鈕上看得到 */
  function sync() {
    if (!game) return;
    const mine = game.early ?? (game.phase === 'walk' || game.phase === 'lit' ? game.bet : null);
    const key = `${mine}|${game.canBet}|${game.tried.size}`;
    if (key === shown) return;
    shown = key;
    yes.classList.toggle('mine', mine === true);
    no.classList.toggle('mine', mine === false);
    foot.classList.toggle('wait', !game.canBet);
    for (const b of rack) b.classList.toggle('used', game.tried.has(Number(b.dataset.hammer)));
  }

  const place = (on: boolean) => { room.touched = true; game?.place(on); };
  yes.addEventListener('click', () => place(true));
  no.addEventListener('click', () => place(false));
  for (const b of rack) b.addEventListener('click', () => { room.touched = true; game?.hit(Number(b.dataset.hammer)); });
  $(root, '[data-do="look"]').addEventListener('click', () => game?.look());
  $(root, '[data-do="again"]').addEventListener('click', () => game?.again());

  const move = (d: 1 | -1) => {
    const hand = foot.dataset.hand;
    if (!inView($(root, 'canvas')) || document.querySelector('dialog[open]')) return;
    if (hand === 'bet') return place(d < 0);
    if (hand !== 'rack') return;
    const i = rack.indexOf(document.activeElement as HTMLButtonElement);
    rack[i < 0 ? 0 : (i + d + rack.length) % rack.length]!.focus({ preventScroll: true });
  };
  createKeys({ left: ['ArrowLeft'], right: ['ArrowRight'] }, { press: (way) => move(way === 'left' ? -1 : 1) });

  room.loop.start();
  return { room, get game() { return game!; } };
}

export function start(): void {
  const el = (id: string) => document.getElementById(id)!;
  // 畫布上的字要先叫字型來，不然第一次畫會用系統字
  void document.fonts.load('20px Huninn', '0123456789,×=+−?餘滅了會亮一定看吧！⋯咦當然還用問繞地球第圈步是費馬的燈FAEJK');
  const one = bet(el('bet')), two = polygon(el('compass'));
  // 滑鼠和手指點過的按鈕不留焦點，不然捲下去讀文章時按空白鍵，會再按到它一次
  for (const id of ['bet', 'compass']) el(id).addEventListener('click', (e) => { if (e.detail) (document.activeElement as HTMLElement | null)?.blur(); }, true);
  debug({ loop: one.room.loop, get play() { return one.game; }, polygon: two.debug, rooms: [one.room, two.room] });
}
