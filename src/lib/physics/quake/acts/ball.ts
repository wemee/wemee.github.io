/** 第三幕：牛媽媽打呼，只有三十樓晃。樓頂掛一顆球，由你調繩子：拖球，或拖底下那條尺。 */
import { onDrag } from '@/lib/kit/input';
import { sound } from '@/lib/kit/sound';
import { BALL_TALK, STORY, type Tune } from '../chat';
import { BALL, cord, offDial, onDial, SNORE, Street, swing } from '../core';
import { near, noises, type Play, type Stage } from '../stage';

const part = (rope: number) => (rope - BALL.shortest) / (BALL.longest - BALL.shortest);
const BEST = cord(SNORE.period);
/** 差這麼一點（秒）就幫他對準，手指沒那麼細。調成三十樓自己的 2.2 秒也算 */
const SNAP = 0.18;
/** 這顆球讓三十樓怎麼樣。1.9 秒以下比沒掛還晃 */
export function tune(rope: number): Tune {
  const off = swing(rope) - SNORE.period;
  return Math.abs(off) <= SNAP ? 'snug' : off > 0 ? 'long' : off > -0.42 ? 'close' : 'short';
}

export function ball(S: Stage): Play & { readonly solved: boolean; readonly ready: boolean; rope(m: number): void } {
  const { $, street, chat, look, spots } = S;
  let at = 0, dropped = 0, solved = false, from = 0, breath = 0, first = true;
  /** 手還抓著嗎；停手多久了；停在對的地方多久了；這次動完講過話了沒 */
  let held = false, idle = 0, snug = 0, told = true, turn: Record<Tune, number>;
  const keys = { up: false, down: false };
  /** 另一棟一直掛著球的三十樓：球吊上去的時候就已經照這樣在盪，不然頭幾秒樓反而比較不晃 */
  let twin = new Street();
  const dial = $('.dial'), line = $('.dial .line'), dot = $('.bob');

  function rope(m: number) {
    street.rope = Math.min(BALL.longest, Math.max(BALL.shortest, m));
    if (look.ball) look.ball.rope = part(street.rope);
    dot.style.left = `${onDial(swing(street.rope))}%`;
    dot.querySelector('small')!.textContent = `球 ${swing(street.rope).toFixed(1)} 秒`;
  }
  /** 手動的：之前講的都不算了 */
  function pull(m: number) { rope(m); idle = 0; told = false; if (solved && tune(street.rope) !== 'snug') S.say(''); }

  // 尺上的圓點也抓得動。點在別的地方就直接跳過去
  onDrag(dial, {
    point: (e) => { const r = line.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 100, y: 0 }; },
    start(p) {
      if (look.act !== 'ball' || !look.ball || look.ball.high) return false;
      const now = onDial(swing(street.rope));
      from = Math.abs(p.x - now) < 9 ? p.x - now : 0;
      held = true; pull(cord(offDial(p.x - from)));
    },
    move(p) { pull(cord(offDial(Math.min(96, Math.max(4, p.x - from))))); },
    end() { held = false; },
  });

  return {
    get solved() { return solved; }, get ready() { return dropped > 0 && at - dropped > 0.6; }, rope: pull,
    enter() {
      S.clock('04:26');
      at = dropped = breath = idle = snug = 0; solved = held = false; told = true; turn = { short: 0, close: 0, snug: 0, long: 0 };
      look.px = 14; look.cam = 0; look.ball = null; look.cat = { on: 0, held: null, nap: 'sleep', hop: 0 };
      street.rope = 0; street.snore(true);
      twin = new Street(); twin.rope = BALL.start; twin.snore(true);
      // 已經打呼兩個小時了，進來就是晃的
      for (let i = 0; i < 60 * 24; i++) { street.step(1 / 60); twin.step(1 / 60); }
      dial.classList.remove('hung');
      S.say('牛媽媽睡著了，在打呼。\n只有三十樓在晃。'); look.snoring = true;
      chat.tell(street.time, first ? STORY.snore : STORY.snore.slice(-3));
      first = false;
    },
    leave() { look.ball = solved ? look.ball : null; if (!solved) street.rope = 0; street.snoring = look.snoring = false; held = false; },
    down(p) {
      if (!dropped) { chat.hush(); return false; }
      if (!look.ball || look.ball.high) return false;
      // 球一直在晃，抓那棟樓也算
      const lot = spots.lots[2], b = spots.ball, onTower = Math.abs(p.x - lot.x) < lot.w / 2 + 16 && p.y > lot.top - 30 && p.y < spots.base;
      if (!near(p, b, 58) && !onTower) return false;
      from = p.y - b.y; held = true;
      return true;
    },
    move(p) { const len = p.y - from - spots.ball.top - 52; pull(BALL.shortest + (len / spots.ball.span) * (BALL.longest - BALL.shortest)); },
    up() { held = false; },
    key(name, down) { if (name === 'up' || name === 'down') keys[name] = down; },
    update(dt) {
      at += dt; idle += dt;
      if (look.ball && (keys.up || keys.down)) pull(street.rope + (+keys.down - +keys.up) * 0.7 * dt);
      const b = Math.floor((at / SNORE.period) * 2);
      if (b !== breath) { breath = b; noises.snore(b % 2 === 0); }
      S.talk(false);
      if (!dropped) {
        twin.step(dt);
        if (at > 1 && !chat.busy) { dropped = at; street.z = twin.z; street.zv = twin.zv; look.ball = { rope: 0, z: 0, high: 1 }; rope(BALL.start); dial.classList.add('hung'); S.say(''); }
        return;
      }
      const fall = at - dropped;
      if (look.ball!.high > 0) {
        look.ball!.high = Math.max(0, 1 - (fall / 0.55) ** 2);
        if (look.ball!.high === 0) { noises.thud(); S.say('上下拖那顆球，調到樓不晃'); chat.tell(street.time, STORY.worse); }
      }
      look.ball!.z = street.z;

      const now = tune(street.rope), rest = idle > (held ? 0.7 : 0.15);
      if (now === 'snug' && rest) {
        snug += dt;
        if (Math.abs(street.rope - BEST) > 0.002) rope(street.rope + (BEST - street.rope) * Math.min(1, dt * 6));
        if (solved && snug > 1) S.say(DONE);
      } else snug = 0;
      if (!solved && snug > 1.2 && street.feel[2] < 2.4) {
        solved = told = true; chat.hush();
        chat.tell(street.time, STORY.calm);
        sound.chord(['C4', 'E4', 'G4', 'B4'], { strum: 0.12, gain: 0.12 });
        S.say(DONE);
        S.next('天快亮了', () => S.go('home'));
        return;
      }
      // 每動一次，住在上面的人回一句；一直拖著不放也會講
      if (!told && rest && (idle > (now === 'snug' ? 0.2 : 0.9)) && !(solved && now === 'snug')) {
        told = true; chat.hush();
        const pool = BALL_TALK[now];
        chat.tell(street.time, [pool[turn[now]++ % pool.length]]);
      }
    },
  };
}
const DONE = '樓不晃了，換球在晃。\n節奏對上，晃就被它搶走。';
