/** 第三幕：關掉重力。不掉下來的蛋餅會一直自己翻身，等它準備回到左邊再把重力打開 */
import { sound } from '@/lib/kit';
import { flatten, hamSide, handTilt, INERTIA, launch, reach, slerp, step, turn, type Body, type Vec } from './core';
import { nutInertia } from './props';
import { $, bill, FLAT, sfx, type Act, type Shop } from './shop';

const LAP = 0.62;
/** 正常往上丟：1.1 秒落地、最高 17 公分 */
const FLIGHT = 1.1, TOP = 17;
const G = (8 * TOP) / FLIGHT ** 2;
/** 記錄紙一秒走多長（px） */
const PACE = 27;
type Phase = 'ready' | 'air' | 'land' | 'done';

export function gravityAct(shop: Shop, on: { left: () => void }) {
  const { scene } = shop;
  const lever = $<HTMLButtonElement>('[data-gravity]');
  const canvas = $<HTMLCanvasElement>('.paper canvas');
  const pen = canvas.getContext('2d')!;
  let phase: Phase = 'ready';
  let body: Body = { q: FLAT, w: [0, 0, 0] };
  let speed = 0;
  let clock = 0;
  let off = false;
  let wasOff = false;
  let crossings = 0;
  /** 打開重力那一刻：印到哪裡、火腿在哪邊 */
  let opened: { t: number; side: number } | null = null;
  let down = 0;
  /** 客人說過要左邊了 */
  let told = false;
  let side = -1;
  let nut = false;
  let inertia: Vec = INERTIA;
  /** 火腿的位置一筆一筆印在紙上，新的在最上面 */
  let printed: { t: number; x: number }[] = [];
  let feed = 0;

  function paper() {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = '#d9d4c8';
    for (let y = (feed * PACE) % 12; y < h; y += 12) pen.fillRect(w / 2 - 0.5, y, 1, 5);
    if (printed.length < 2) return;
    pen.strokeStyle = '#2a2a33';
    pen.lineWidth = 3;
    pen.lineJoin = 'round';
    pen.beginPath();
    for (let i = printed.length - 1; i >= 0; i--) {
      const y = (feed - printed[i].t) * PACE + 3;
      if (y > h) break;
      pen.lineTo(w / 2 + printed[i].x * (w / 2 - 16), y);
    }
    pen.stroke();
    // 在哪裡打開、在哪裡落地：中間那一小段，它還在轉
    const line = (t: number, word: string, color: string, right: boolean) => {
      const y = Math.round((feed - t) * PACE + 3);
      if (y > h) return;
      pen.fillStyle = color;
      pen.fillRect(0, y - 1, w, 2);
      pen.font = '700 14px "Noto Sans TC", "PingFang TC", sans-serif';
      pen.textAlign = right ? 'right' : 'left';
      const wide = pen.measureText(word).width + 8;
      pen.fillRect(right ? w - wide : 0, y - 1, wide, 19);
      pen.fillStyle = '#fff';
      pen.fillText(word, right ? w - 4 : 4, y + 13);
    };
    if (opened) line(opened.t, '打開', '#1f45a8', true);
    if (down) line(down, '落地', '#c4342b', false);
  }
  function flip(to: boolean) {
    off = to;
    lever.setAttribute('aria-checked', String(!to));
    sound.click();
    sound.thud({ freq: 210, gain: 0.35 });
    if (to) {
      wasOff = true;
      opened = null;
      bill.gravity++;
      crossings = 0;
      sound.sweep(320, 70, 0.7, { gain: 0.16 });
      scene.look('float');
      scene.weight(false);
      shop.tell(nut ? '' : told ? '要落在左邊' : '不掉了\n也不停', false, true);
    } else {
      speed = 0;
      opened = { t: feed, side };
      shop.hush();
      sound.sweep(80, 260, 0.25, { gain: 0.16 });
      if (!nut) scene.dropPhone();
      scene.weight(true, () => sound.noise({ attack: 0.001, release: 0.12, gain: 0.16, filter: { type: 'bandpass', freq: 900 + Math.random() * 2600, q: 2.5 }, id: `clatter${Math.floor(Math.random() * 3)}` }));
      shop.tell('');
    }
  }
  function ready(ask = true) {
    phase = 'ready';
    off = wasOff = false;
    printed = [];
    opened = null;
    down = feed = 0;
    shop.pose = FLAT;
    lever.setAttribute('aria-checked', 'true');
    lever.classList.remove('now');
    shop.offer(null);
    shop.hush();
    scene.look('table');
    scene.weight(true);
    if (!nut) scene.dropPhone(true);
    if (ask) { shop.tell('往上甩\n在半空中把重力關掉'); shop.hint('flip'); }
  }
  function launchUp(slant: number, sign: number) {
    phase = 'air';
    clock = 0;
    side = -1;
    crossings = 0;
    body = launch('flip', handTilt(slant) * (slant < 0 ? -1 : 1), sign, LAP);
    speed = (G * FLIGHT) / 2;
    shop.hint(null);
    shop.tell('');
    shop.hush();
    lever.classList.add('now');
    scene.look('float');
    if (!nut) bill.flips++;
    sfx.whoosh();
  }
  function landed() {
    phase = 'done';
    lever.classList.remove('now');
    const where = hamSide(shop.pose);
    scene.look('table');
    if (nut) { shop.offer('再飄一次', () => act.enter('nut')); return; }
    if (!wasOff) { shop.tell('掉下來了\n在半空中就要關', true); shop.later(1.8, ready); return; }
    // 客人還沒開口，不算輸贏
    if (!told) { shop.tell('太快了\n再關久一點看看', true); shop.later(1.8, ready); return; }
    if (where === 'left') { sfx.yes(); shop.tell('左邊！', true); shop.later(1.5, on.left); return; }
    sound.pluck('A2', { gain: 0.3 });
    // 打開時還在左邊：掉下來那一段又翻過去了。打開時在右邊：還沒翻回來就落地
    shop.tell(opened!.side < 0 ? '掉下來又翻過去了\n早一點開' : '還沒翻回來就落地\n晚一點開', true);
    shop.later(2.8, ready);
  }

  lever.addEventListener('click', () => {
    if (shop.act !== act) return;
    if (phase === 'air') return flip(!off);
    if (phase === 'ready') { sound.click(); shop.tell('先往上甩'); shop.hint('flip'); }
  });

  const act: Act = {
    enter(how) {
      nut = how === 'nut';
      told = false;
      $('.paper div span:nth-child(2)').textContent = nut ? '紅圈' : '火腿';
      inertia = nut ? nutInertia() : INERTIA;
      scene.dropPhone(true);
      scene.tidy();
      scene.present(!nut);
      scene.guest.wake(0);
      scene.show(!nut);
      scene.nut.visible = nut;
      scene.trim(99);
      ready();
      if (nut) { launchUp(0, -1); shop.z = 12; flip(true); bill.gravity--; shop.tell('太空站那顆螺帽', false, true); }
    },
    leave() { scene.nut.visible = false; scene.show(true); scene.tidy(); lever.classList.remove('now'); },
    press() {
      if (phase === 'done') ready(false);
      return phase === 'ready' ? 'flick' : false;
    },
    weak() { if (phase === 'ready') { shop.lift = 1.2; sound.click(); shop.tell('往上甩\n在半空中把重力關掉'); shop.hint('flip'); } },
    flick(f) {
      if (phase !== 'ready') return;
      if (f.way === 'roll') { shop.lift = 1.2; shop.tell('要往前翻的'); shop.hint('flip'); return; }
      launchUp(f.slant, f.sign);
    },
    key(code) {
      if (phase !== 'air') return false;
      if (code === 'Space' || code === 'Enter') flip(!off);
      return true;
    },
    draw(frame) {
      if (phase === 'ready') shop.held(frame);
      else if (phase === 'air') {
        // 還沒關的時候，到最高點附近放慢，來得及按
        const waiting = !off && !wasOff && Math.abs(speed) < 26;
        const dt = frame * (off ? 0.55 : waiting ? 0.2 : 0.62);
        for (let left = dt; left > 0; left -= 1 / 240) body = step(body, Math.min(left, 1 / 240), inertia);
        clock += dt;
        if (off) { speed *= Math.exp(-frame * 5); shop.z += (14.5 - shop.z) * (1 - Math.exp(-frame * 1.6)) + speed * dt; }
        else { speed -= G * dt; shop.z += speed * dt; }
        shop.pose = clock < 0.09 && !nut ? slerp(shop.pose, body.q, clock / 0.09) : body.q;
        const x = turn(body.q, [-1, 0, 0])[0];
        if (wasOff) {
          // 照半空中的時間走，關著和掉下來的時候才對得起來
          feed += dt / 0.55;
          printed.push({ t: feed, x });
          if (printed.length > 1500) printed.splice(0, 500);
        }
        if (x * side < 0) {
          side = Math.sign(x);
          if (off) {
            crossings++;
            sound.pluck(side < 0 ? 'E4' : 'B4', { gain: 0.26, pan: side * 0.5 });
            if (!nut && !told && crossings === 2) {
              told = true;
              shop.guest(['左邊喔。'], () => {}, false);
              shop.tell('它會自己翻回來\n算準了，把重力打開', false, true);
            }
          }
        }
        const low = nut ? 3 : reach(shop.pose);
        if (!off && speed < 0 && shop.z <= low) { shop.z = low; phase = 'land'; clock = 0; if (wasOff) down = feed; scene.splash(1); sfx.land(); body.w = [0, 0, 0]; }
        shop.z = Math.max(shop.z, low);
      } else if (phase === 'land') {
        clock += frame;
        const k = Math.min(clock / 0.17, 1);
        shop.pose = slerp(body.q, flatten(body.q), k * k);
        shop.z = nut ? 0.6 + 2.4 * (1 - k) : reach(shop.pose);
        if (clock > 0.5) landed();
      }
      shop.y = 0;
      if (nut) scene.place(scene.nut, shop.pose, 0, 0, shop.z); else shop.show();
      paper();
    },
  };
  return Object.assign(act, { state: () => ({ phase, off, crossings, told, opened, side: hamSide(shop.pose), x: turn(shop.pose, [-1, 0, 0])[0] }), flip });
}
