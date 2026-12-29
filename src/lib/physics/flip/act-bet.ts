/** 最後：客人回來拿手機，跟你賭遙控器翻一圈按鈕朝哪。賭完換他去跟別人賭 */
import { share, sound } from '@/lib/kit';
import { at, caught, flatten, handTilt, reach, slerp, THINGS, toss, turn, type Track } from './core';
import { $, FLAT, sfx, type Act, type Shop } from './shop';

const REMOTE = THINGS.find((t) => t.id === 'remote')!;
const TIME = 0.75;
type Phase = 'talk' | 'pick' | 'ready' | 'air' | 'land' | 'over';

export function betAct(shop: Shop) {
  const { scene } = shop;
  const remote = scene.things.remote;
  const [ask, real] = [$('.wager'), $('.real')];
  const picks = [...document.querySelectorAll<HTMLButtonElement>('[data-bet]')];
  const send = $<HTMLButtonElement>('[data-dare]');
  let phase: Phase = 'talk';
  let pick: 'up' | 'down' | null = null;
  let clock = 0;
  let high = 18;
  /** 奶茶推過來，遙控器讓開一點 */
  let aside = 0;
  let track: Track = { q: [FLAT], time: TIME };

  function panel(done: boolean) {
    ask.hidden = done;
    real.hidden = !done;
    for (const b of picks) b.setAttribute('aria-pressed', String(b.dataset.bet === pick));
  }
  function finish() {
    phase = 'over';
    panel(true);
    shop.offer('為什麼會這樣', () => $('#why').scrollIntoView({ behavior: shop.calm ? 'auto' : 'smooth' }));
  }
  function pay() {
    if (pick === 'up') return shop.guest(['欸，朝下。', '那奶茶我自己喝。'], () => { scene.treat('him'); finish(); });
    shop.guest(['……', '給你。'], () => {
      scene.treat('you');
      scene.look('table');
      shop.later(0.35, () => sound.thud({ freq: 180, gain: 0.4 }));
      shop.later(1.1, () => shop.guest(['我喝過了喔。'], finish, false));
    });
  }

  for (const b of picks) b.addEventListener('click', () => {
    if (phase === 'talk') { shop.quiet(); shop.hush(); scene.look('table'); } // 不想聽他講完
    else if (phase !== 'pick' && phase !== 'ready') return;
    sound.click();
    pick = b.dataset.bet as 'up' | 'down';
    phase = 'ready';
    panel(false);
    shop.tell('往上甩');
    shop.hint('flip');
  });
  send.addEventListener('click', async () => {
    const got = await share({ text: '賭你一杯奶茶：遙控器按鈕朝上放在手上，往前翻一整圈，接住。按鈕還朝上算你贏。', url: `${location.origin}${location.pathname}` });
    if (got === 'copied') send.textContent = '複製好了，貼給他';
  });

  const act: Act = {
    enter(how) {
      scene.tidy();
      scene.treat(null);
      scene.show(false);
      scene.noPhone(true);
      scene.present(true);
      scene.sides(true);
      scene.guest.wake(1);
      remote.visible = true;
      scene.tape(false);
      pick = null;
      clock = 0;
      phase = 'talk';
      panel(false);
      shop.pose = FLAT;
      shop.z = reach(FLAT, REMOTE.size);
      const play = () => { phase = 'pick'; scene.look('table'); shop.tell('你賭哪邊？'); };
      if (how === 'play') play();
      else shop.guest(['我的手機咧。', '遙控器翻一圈，\n按鈕一樣朝上啊。', '賭一杯奶茶。'], play);
    },
    leave() {
      remote.visible = false;
      scene.tape(true);
      scene.show(true);
      scene.noPhone(false);
      scene.treat(null);
    },
    press() { return phase === 'pick' || phase === 'ready' ? 'flick' : false; },
    weak() {
      if (phase === 'pick') { shop.tell('先押一邊'); return; }
      shop.lift = 1.2;
      sound.click();
      shop.tell('往上甩');
      shop.hint('flip');
    },
    flick(f) {
      if (phase === 'pick' || f.way === 'roll') return act.weak(99);
      if (phase !== 'ready') return;
      phase = 'air';
      clock = 0;
      high = 17 + f.power * 4;
      track = caught('flip', toss('flip', handTilt(f.slant) * (f.slant < 0 ? -1 : 1), 2 * f.sign, (2 * TIME) / 1.1, REMOTE.inertia), TIME);
      shop.hint(null);
      shop.tell('');
      scene.look('slow');
      sfx.whoosh();
    },
    draw(frame) {
      if (phase === 'air') {
        clock += frame * 0.34;
        const k = Math.min(clock / track.time, 1);
        shop.pose = slerp(shop.pose, at(track, clock), Math.min(1, clock / 0.09));
        shop.z = Math.max(4 * high * k * (1 - k) + 1, reach(shop.pose, REMOTE.size));
        if (k >= 1) { phase = 'land'; clock = 0; scene.splash(1, [3, 10]); sfx.land(); }
      } else if (phase === 'land') {
        const before = clock;
        clock += frame;
        const from = track.q.at(-1)!;
        const k = Math.min(clock / 0.17, 1);
        shop.pose = slerp(from, flatten(from), k * k);
        shop.z = reach(shop.pose, REMOTE.size);
        if (before < 0.4 && clock >= 0.4) { scene.look('table'); shop.tell(turn(shop.pose, [0, 0, 1])[2] < 0 ? '按鈕朝下' : '按鈕朝上', true); if (pick === 'down') sfx.yes(); else sfx.ok(); }
        if (before < 1.9 && clock >= 1.9) pay();
      } else if (phase !== 'over') shop.held(frame, REMOTE.size);
      aside += ((phase === 'over' || clock > 1.9 ? -2.7 : 0) - aside) * (1 - Math.exp(-frame * 6));
      scene.place(remote, shop.pose, aside, -1, shop.z);
      return phase === 'air' ? shop.z : 0;
    },
  };
  return Object.assign(act, { state: () => ({ phase, pick, up: turn(shop.pose, [0, 0, 1])[2] }) });
}
