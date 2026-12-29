/** 第二幕：近的小牛、五百公里外的牛媽媽各翻一次身。先把貓放到你覺得最安靜的屋頂。 */
import { STORY } from '../chat';
import { near, noises, type Play, type Stage } from '../stage';
import { quake, SPEED } from '../waves';

type Phase = 'bet' | 'roll' | 'near' | 'told' | 'bet2' | 'trip' | 'mom' | 'momroll' | 'ride' | 'far' | 'end';
const SLEPT = ['貓睡得很好。', '貓半睡半醒。', '貓沒得睡。', '貓搬完家就睡著了。'];

export function cow(S: Stage): Play & { readonly phase: Phase; place(on: number): void; poke(): void } {
  const { $, street, chat, look, spots } = S;
  let phase: Phase = 'bet', at = 0, scolded = [false, false, false], honked = false, leaned = false, sick = 0;
  const to = (next: Phase) => { phase = next; at = 0; };
  const betting = () => ['bet', 'told', 'bet2', 'end'].includes(phase);
  /** 正在晃的時候也可以去救貓 */
  const catching = () => betting() || phase === 'near' || phase === 'far';

  function place(on: number) {
    look.cat.held = null;
    if (look.cat.on === on) return;
    const woke = look.cat.nap !== 'sleep';
    look.cat.on = on; look.cat.nap = 'sleep';
    noises.meow();
    if (!scolded[on] && (on || woke)) { scolded[on] = true; chat.tell(street.time, [[0.4, on ? (on === 1 ? '10' : '21') : '01', STORY.catOn[on]]]); }
  }
  function poke() {
    if (phase === 'bet' || phase === 'told' || phase === 'bet2' || phase === 'end') {
      S.next(null); S.say('');
      again = phase !== 'bet';
      if (look.paper) look.paper.near = [];
      noises.moo(false); to('roll');
    } else if (phase === 'mom') { S.say(''); noises.moo(true); to('momroll'); }
  }
  /** 走過一次之後又回去戳小牛 */
  let again = false, back: Phase = 'told';

  const told = () => {
    to('told');
    if (!leaned) { leaned = true; chat.tell(street.time, STORY.lean); }
    S.say(`${SLEPT[S.cat]}\n近的又快又短，抖的是矮房子。`);
    S.next('牠在叫媽媽', () => { noises.moo(false); bet2(); });
  };
  const bet2 = () => {
    to('bet2');
    S.say('媽媽在 500 公里外，大很多。\n這次貓放哪？');
    S.next('去戳媽媽', () => { S.next(null); S.say(''); noises.whoosh(2); chat.hush(); to('trip'); });
  };
  const end = () => {
    to('end');
    S.say(`${S.cat === 3 ? '貓一抱下來就睡著了。' : SLEPT[S.cat]}\n遠的剩下慢的，晃的是高樓。`);
    S.next('兩小時後', () => S.go('ball'));
  };

  return {
    get phase() { return phase; }, place, poke,
    enter() {
      S.clock('02:16');
      look.px = 40; look.cam = 0; look.pan = 0; look.ride = look.rings = null;
      look.cow = { eye: 1, body: 1, roll: 0, breath: 0 }; look.mom = { eye: 0, body: 1, roll: 0, breath: 0 };
      look.cat = { on: 0, held: null, nap: 'sleep', hop: 0 }; look.paper = { near: [], far: [], now: null };
      scolded = [false, false, false]; honked = leaned = false; sick = 0;
      to('bet');
      S.say('貓抱去哪個屋頂才睡得著？\n放好就戳牛，牠要翻身。');
    },
    leave() { look.pan = 0; look.ride = look.rings = look.km = null; look.paper = null; look.car.beep = false; look.cat.held = null; look.cow.body = 0; look.cow.eye = 0; $('.log').classList.remove('away'); },
    down(p) {
      if (phase === 'mom') { if (p.y > spots.base) poke(); return false; }
      if (!catching()) return false;
      if (betting() && near(p, spots.cow, spots.cow.r)) { back = phase; poke(); return false; }
      if (!near(p, { x: spots.cat.x, y: spots.cat.y - 14 }, phase === 'far' || phase === 'near' ? 56 : 42)) return false;
      look.cat.held = { x: p.x, y: p.y }; noises.meow(true);
      return true;
    },
    move(p) { if (look.cat.held) look.cat.held = { x: p.x, y: p.y }; },
    up(p) {
      if (!look.cat.held) return;
      const gaps = spots.lots.map((l) => Math.abs(p.x - l.x));
      place(gaps.indexOf(Math.min(...gaps)));
    },
    key(name, down) {
      if (!down) return;
      if (name === 'poke') { back = phase; poke(); }
      else if ((name === 'left' || name === 'right') && catching()) place(Math.min(2, Math.max(0, look.cat.on + (name === 'left' ? -1 : 1))));
    },
    update(dt) {
      at += dt;
      const breath = Math.sin(street.time * 1.8);
      look.cow.breath = look.mom.breath = breath;
      if (phase === 'roll') {
        const q = Math.min(1, at / 1.1);
        look.cow.roll = q * q * (3 - 2 * q); look.rings = Math.min(1, Math.max(0, (at - 0.35) / 1.9));
        if (at > 1.25) {
          to('near'); look.cow.roll = 0; look.px = 40; look.rings = null;
          S.quake('near', { paper: true, done: () => { look.car.beep = false; if (!again) told(); else if (back === 'bet2') bet2(); else if (back === 'end') end(); else told(); } });
        }
      } else if (phase === 'near') {
        const loud = !!street.wave && street.levels[0] >= 3;
        if (loud) { look.car.beep = true; if (!honked) { honked = true; chat.tell(street.time, STORY.car); } }
        if (look.car.beep && Math.floor(at / 0.8) !== Math.floor((at - dt) / 0.8)) noises.honk();
      } else if (phase === 'far') {
        // 貓在三十樓頂暈船。沒人動手，群組就開口
        if (look.cat.nap === 'sick' && !look.cat.held && sick >= 0 && (sick += dt) > 2.4) { sick = -1; chat.tell(street.time, STORY.sick); }
      } else if (phase === 'trip') {
        const q = Math.min(1, at / 2.4);
        look.pan = q * q * (3 - 2 * q); look.km = Math.round(look.pan * 50) * 10;
        $('.log').classList.add('away');
        if (q === 1) { to('mom'); S.say('戳媽媽'); }
      } else if (phase === 'momroll') {
        look.mom.eye = Math.min(1, at * 3);
        const q = Math.min(1, Math.max(0, (at - 0.5) / 1.7));
        look.mom.roll = q * q * (3 - 2 * q);
        if (at > 2.1) { look.mom.roll = 0; to('ride'); noises.whoosh(4.6); }
      } else if (phase === 'ride') {
        const q = Math.min(1, at / 5.2);
        look.ride = q; look.pan = Math.max(0, 1 - q * 1.03);
        // 五百公里要走兩分二十三秒，這裡只給你五秒
        const seconds = Math.round((q * quake('far').km) / SPEED);
        S.clock(`02:${String(20 + Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`);
        look.km = Math.ceil((1 - q) * 50) * 10;
        S.say(q < 0.12 ? '' : '快的抖動，在路上越磨越小');
        if (q === 1) {
          to('far'); look.ride = look.km = null; look.pan = 0; look.px = 13; S.say(''); look.mom.eye = 0; if (look.paper) look.paper.far = [];
          $('.log').classList.remove('away');
          S.quake('far', { paper: true, done: end });
        }
      }
      if (phase !== 'near' && phase !== 'far' && phase !== 'trip' && phase !== 'ride') S.talk(false);
    },
  };
}
