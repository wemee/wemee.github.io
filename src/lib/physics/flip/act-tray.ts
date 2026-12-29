/** 第四幕：圈出會自己扭的，五樣一次甩上天 */
import { sound } from '@/lib/kit';
import { at, flatten, hamSide, handTilt, reach, slerp, THINGS, toss, type Quat, type Track } from './core';
import { $, FLAT, sfx, type Act, type Shop } from './shop';

const PLACE: Record<string, [number, number]> = { phone: [-8.6, 0], remote: [-0.7, 0], stick: [4.6, 0], radish: [10, 4.6], egg: [10, -4.4] };
const TIME = 0.75;
type Phase = 'pick' | 'air' | 'land' | 'done';

export function trayAct(shop: Shop, next: () => void) {
  const { scene } = shop;
  const picks = [...document.querySelectorAll<HTMLButtonElement>('[data-thing]')];
  const tags = $('.tags');
  let phase: Phase = 'pick';
  let clock = 0;
  let flight: { id: string; track: Track; high: number; pose: Quat; z: number; twisted: boolean }[] = [];
  const picked = (id: string) => picks.find((b) => b.dataset.thing === id)!.getAttribute('aria-pressed') === 'true';

  function reset() {
    phase = 'pick';
    clock = 0;
    tags.innerHTML = '';
    flight = THINGS.map((t) => ({ id: t.id, track: { q: [FLAT], time: TIME }, high: 16, pose: FLAT, z: reach(FLAT, t.size), twisted: false }));
    for (const b of picks) { b.setAttribute('aria-pressed', 'false'); delete b.dataset.mark; }
    $('.ruleline').textContent = '圈完往上甩，五樣一起飛。';
    shop.offer(null);
    scene.look('tray');
    shop.tell('哪幾個會自己扭？\n圈起來');
  }
  function score() {
    phase = 'done';
    let right = 0;
    flight.forEach((f, i) => {
      const b = picks.find((p) => p.dataset.thing === f.id)!;
      const hit = picked(f.id) === f.twisted;
      if (hit) right++;
      b.dataset.mark = hit ? 'hit' : 'miss';
      const tag = document.createElement('span');
      tag.textContent = f.twisted ? '扭了' : '沒扭';
      if (f.twisted) tag.className = 'bad';
      tags.append(tag);
      tag.dataset.at = String(i);
    });
    if (right === 5) sfx.yes(); else sfx.ok();
    shop.tell(right === 5 ? '五個全對' : picked('stick') ? `對 ${right} 個\n筷子再長也不扭` : `對 ${right} 個`, true);
    $('.ruleline').textContent = '圓的、方的，有兩邊一樣長，就沒有中間。';
    shop.offer('客人回來了', next);
  }

  for (const b of picks) b.addEventListener('click', () => {
    if (phase === 'done') return reset();
    if (phase !== 'pick') return;
    sound.click();
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    shop.hint('flip');
  });

  const act: Act = {
    enter() {
      scene.tidy();
      scene.present(false);
      scene.show(false);
      scene.sides(false);
      for (const t of THINGS) scene.things[t.id].visible = true;
      reset();
    },
    leave() {
      for (const t of THINGS) scene.things[t.id].visible = false;
      scene.show(true);
      scene.sides(true);
      tags.innerHTML = '';
    },
    press() {
      if (phase === 'done') reset();
      return phase === 'pick' ? 'flick' : false;
    },
    weak() { if (phase === 'pick') { shop.tell('往上甩，五樣一起'); shop.hint('flip'); } },
    flick(f) {
      if (phase !== 'pick') return;
      if (f.way === 'roll') return act.weak(99);
      phase = 'air';
      clock = 0;
      shop.hint(null);
      shop.offer(null);
      shop.tell('');
      const tilt = handTilt(f.slant) * (f.slant < 0 ? -1 : 1);
      flight = THINGS.map((t, i) => {
        const track = toss('flip', tilt, 1.1 * f.sign, TIME, t.inertia);
        return { id: t.id, track, high: 15 + f.power * 4 + [0, 2.4, 1.2, -1.5, 0.8][i], pose: FLAT, z: 0, twisted: hamSide(track.q.at(-1)!) === 'right' };
      });
      sfx.whoosh();
    },
    draw(frame) {
      let top = 0;
      if (phase === 'air') {
        clock += frame * 0.36;
        const k = Math.min(clock / TIME, 1);
        flight.forEach((f, i) => {
          f.pose = at(f.track, clock);
          f.z = Math.max(4 * f.high * k * (1 - k) + 0.6, reach(f.pose, THINGS[i].size));
          top = Math.max(top, f.z);
        });
        if (k >= 1) {
          phase = 'land';
          clock = 0;
          scene.splash(1, [11, 7]);
          sfx.land();
          for (const [i, freq] of [1500, 2600, 3400, 700, 1900].entries()) shop.later(i * 0.045, () => sound.noise({ attack: 0.001, release: 0.14, gain: 0.2, id: `t${i}`, filter: { type: 'bandpass', freq, q: 3 } }));
        }
      } else if (phase === 'land') {
        clock += frame;
        const k = Math.min(clock / 0.17, 1);
        flight.forEach((f, i) => {
          const last = f.track.q.at(-1)!;
          f.pose = slerp(last, flatten(last), k * k);
          f.z = reach(f.pose, THINGS[i].size);
        });
        if (clock > 0.9) score();
      } else if (phase === 'pick') {
        shop.held(frame);
        flight.forEach((f, i) => { f.pose = shop.pose; f.z = reach(f.pose, THINGS[i].size); });
      }
      for (const tag of tags.children as Iterable<HTMLElement>) {
        const { id, size } = THINGS[Number(tag.dataset.at)];
        const [x, y] = PLACE[id];
        const spot = scene.spot(x, id === 'radish' ? y + size[1] / 2 + 3 : y - size[1] / 2 - 0.8, 0);
        tag.style.translate = `calc(${spot.x}px - 50%) ${shop.above(spot.y)}px`;
      }
      for (const f of flight) scene.place(scene.things[f.id], f.pose, PLACE[f.id][0], PLACE[f.id][1], f.z);
      return top;
    },
  };
  return Object.assign(act, { state: () => ({ phase, flight: flight.map((f) => [f.id, f.twisted, hamSide(f.pose)]) }) });
}
