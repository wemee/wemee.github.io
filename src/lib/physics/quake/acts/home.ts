/** 第四幕：群組發現你一直已讀不回。拉出你家那棟，猜一次是近的還是遠的，然後那台車是你的。 */
import { share } from '@/lib/kit/share';
import { STORY, mine, type Script } from '../chat';
import { feels, felt, home as build, MAX_FLOORS, type Level } from '../core';
import { floorsAt } from '../layout';
import { noises, type Play, type Stage } from '../stage';
import { quake, type Which } from '../waves';

type Phase = 'called' | 'build' | 'wait' | 'guess' | 'plate' | 'drive' | 'result';
export interface Address { floors: number; floor: number }
const SAYS = ['沒感覺', '好像有一下', '有一點', '有地震！！'];

export function reading({ floors, floor }: Address) {
  const b = build(floors), gal = { near: feels(b, floor, quake('near')), far: feels(b, floor, quake('far')) };
  const level = { near: felt(gal.near, b.loud), far: felt(gal.far, b.loud) } as Record<Which, Level>;
  const lean = gal.near > gal.far * 1.25 ? 'near' : gal.far > gal.near * 1.25 ? 'far' : 'both';
  return { gal, level, lean, /** 至少一種會讓他大叫 */ wakes: level.near === 3 || level.far === 3, period: b.period, loud: b.loud } as const;
}
/** 傳出去、跟結果第一行，都用這一句 */
export function verdict(a: Address) {
  const { lean, level, wakes } = reading(a);
  if (lean === 'both') return wakes ? '近的遠的，你都有感' : '兩種都只有一點點，跟淑芬一樣';
  return `${lean === 'near' ? '近的小地震' : '遠的大地震'}${level[lean] === 3 ? '會叫醒你' : '，你比較有感'}`;
}
/** 收到網址的人：他家在叫的那種地震，你家怎麼樣 */
export function compare(his: Address, my: Address) {
  const he = reading(his), me = reading(my), who = `傳來的那家住 ${his.floor} 樓。`;
  if (he.lean === 'both') return `${who}${he.wakes ? '近的遠的他都有感。' : '兩種都只有一點點。'}`;
  const loud = he.level[he.lean] === 3, mine = me.level[he.lean];
  return `${who}${loud ? '他在叫的時候，' : '他有一點感覺時，'}${mine === 3 ? '你也在叫。' : mine === 2 ? (loud ? '你只有一點點。' : '你也有一點。') : '你多半說「哪有」。'}`;
}
export const parse = (hash: string): Address | null => {
  const m = /^#(\d{1,2})-(\d{1,2})$/.exec(hash);
  if (!m) return null;
  const floors = +m[1], floor = +m[2];
  return floors >= 1 && floors <= MAX_FLOORS && floor >= 1 && floor <= floors ? { floors, floor } : null;
};

export function home(S: Stage): Play & { readonly phase: Phase; readonly which: Which; set(a: Partial<Address>): void; settle(): void; force: Which | null } {
  const { root, $, street, chat, look, spots } = S;
  const { guest } = S, box = $('.build'), result = $('.result'), poke = $<HTMLButtonElement>('.poke');
  let phase: Phase = 'called', at = 0, grab: 'roof' | 'floor' | null = null, off = 0, which: Which = 'far', answered = -1, first = true, kevin = false;
  const mineIs: Address = { floors: 5, floor: 5 };
  const api = { force: null as Which | null };
  const to = (p: Phase) => { phase = p; at = 0; root.dataset.home = p; };

  function set({ floors = mineIs.floors, floor }: Partial<Address>) {
    const top = mineIs.floor === mineIs.floors, was = mineIs.floors;
    mineIs.floors = Math.min(MAX_FLOORS, Math.max(1, floors));
    mineIs.floor = Math.min(mineIs.floors, Math.max(1, floor ?? (top ? mineIs.floors : mineIs.floor)));
    if (mineIs.floors !== was) noises.brick(mineIs.floors);
    look.home = { ...mineIs };
    $('.floors').textContent = `${mineIs.floors} 層樓`;
    $('.mine').textContent = `住 ${mineIs.floor} 樓`;
    S.root.dispatchEvent(new Event('resettle'));
  }
  for (const b of box.querySelectorAll<HTMLButtonElement>('[data-floors]')) b.onclick = () => set({ floors: mineIs.floors + +b.dataset.floors! });
  for (const b of box.querySelectorAll<HTMLButtonElement>('[data-floor]')) b.onclick = () => set({ floor: mineIs.floor + +b.dataset.floor! });
  $<HTMLButtonElement>('.done').onclick = () => settle();
  for (const b of result.querySelectorAll<HTMLButtonElement>('[data-which]')) b.onclick = () => { if (!street.wave) shake(b.dataset.which as Which); };
  poke.onclick = () => S.go('cow');
  $<HTMLButtonElement>('.again').onclick = () => { street.calm(); chat.hush(); to('build'); S.say('抓住屋頂往上拉，拉到你家那麼高'); };
  $<HTMLButtonElement>('.send').onclick = async (e) => {
    const el = e.currentTarget as HTMLButtonElement, { floors, floor } = mineIs;
    const { lean, level, wakes } = reading(mineIs), kind = lean === 'near' ? '近的小地震' : '遠的大地震';
    const text = lean === 'both' ? (wakes ? '近的遠的地震我都有感' : '兩種地震都只有一點點') : level[lean] === 3 ? `${kind}才叫得醒我` : `${kind}我比較有感`;
    const done = await share({ text: `我家 ${floors} 層樓的 ${floor} 樓，${text}。你家幾樓？`, url: `${location.origin}${location.pathname}#${floors}-${floor}` });
    if (done === 'copied') { el.textContent = '複製好了，去貼給家人'; setTimeout(() => (el.textContent = '問家人幾樓'), 2400); }
  };

  function shake(w: Which, done?: () => void) { look.px = w === 'near' ? 40 : 13; S.quake(w, { done }); }
  function settle() {
    street.settle(build(mineIs.floors), mineIs.floor);
    if (!first) return show();
    first = false; answered = -1; kevin = false;
    which = api.force ?? (Math.random() < 0.5 ? 'near' : 'far');
    to('wait');
    S.say(S.seen.has('cow') ? '這次不說是哪一隻。看誰在叫。' : '地底下有兩隻牛，一近一遠。\n看誰在叫，猜是哪一隻。');
  }
  function answer(n: 0 | 1) {
    const right = (n === 0) === (which === 'near');
    answered = at; look.reveal = { which, go: 0 };
    S.reply(null);
    S.post(mine(['近的，小隻的', '遠的，很大隻'][n]));
    chat.hush();
    chat.tell(street.time, right ? STORY.right : STORY.wrong);
    S.say(which === 'near' ? '是近的小牛。\n樓下跳起來，樓上沒感覺。' : '是遠的牛媽媽。\n樓下沒感覺，樓上晃很久。');
  }
  function plate() {
    to('plate'); chat.tell(street.time, STORY.plate);
  }
  function show() {
    to('result'); S.say('');
    const r = reading(mineIs), top = Math.max(r.gal.near, r.gal.far, r.loud);
    $('.verdict').textContent = verdict(mineIs);
    $('.self').textContent = `自己晃一趟大約 ${r.period.toFixed(1)} 秒。粗估，跟安不安全無關。`;
    for (const w of ['near', 'far'] as const) {
      const row = result.querySelector<HTMLElement>(`[data-which=${w}]`)!;
      row.querySelector('u')!.style.width = `${Math.max(4, (r.gal[w] / top) * 100)}%`;
      row.querySelector('em')!.textContent = SAYS[r.level[w]];
    }
    const other = $('.other');
    other.hidden = !guest;
    if (guest) other.textContent = compare(guest, mineIs);
    // 從網址直接來的還沒見過那兩隻牛
    poke.hidden = S.seen.has('cow');
  }

  return {
    get phase() { return phase; }, get which() { return which; }, set, settle,
    get force() { return api.force; }, set force(w) { api.force = w; },
    enter() {
      S.clock('05:41');
      look.px = 13; look.cam = 0; look.paper = null; look.cat = { on: 0, held: null, nap: 'sleep', hop: 0 }; look.car = { away: 0, beep: false };
      first = true; kevin = false;
      look.home = { ...mineIs }; set({});
      to('called'); S.say(guest ? '' : '淑芬在點名');
      const opening: Script = !guest ? STORY.you : [...(guest.told ? [] : [[0.5, '10', `有人說他家 ${guest.floors} 層，住 ${guest.floor} 樓`]] as Script), [0.8, '01', verdict(guest).replace('你', '他')], [1.3, '10', '你從頭到尾已讀'], [0.9, '10', '你家呢？']];
      if (guest) guest.told = true;
      chat.tell(street.time, opening);
    },
    leave() { street.settle(null); look.home = null; look.car = { away: 0, beep: false }; look.dawn = 0; look.reveal = null; grab = null; delete root.dataset.home; },
    down(p) {
      if (phase === 'called') { chat.hush(); start(); }
      if (phase !== 'build' && phase !== 'result') return false;
      const lot = spots.lots[3];
      if (!lot || Math.abs(p.x - lot.x) > lot.w / 2 + 34 || p.y > spots.base + 6 || p.y < lot.top - 60) return false;
      if (phase === 'result') { street.calm(); to('build'); S.say('抓住屋頂往上拉，拉到你家那麼高'); }
      grab = p.y < lot.top + Math.min(26, lot.h * 0.4) ? 'roof' : 'floor';
      off = grab === 'roof' ? p.y - lot.top : 0;
      if (grab === 'floor') pick(p.y);
      return true;
    },
    move(p) { if (grab === 'roof') set({ floors: floorsAt((spots.base - p.y + off) / spots.tall) }); else if (grab) pick(p.y); },
    up() { grab = null; },
    key(name, down) { if (!down || phase !== 'build') return; if (name === 'up') set({ floors: mineIs.floors + 1 }); if (name === 'down') set({ floors: mineIs.floors - 1 }); if (name === 'left') set({ floor: mineIs.floor - 1 }); if (name === 'right') set({ floor: mineIs.floor + 1 }); if (name === 'poke') settle(); },
    update(dt) {
      at += dt;
      if (look.reveal) look.reveal.go = Math.min(1, look.reveal.go + dt * 3);
      look.dawn += (0.75 - look.dawn) * Math.min(1, dt * 0.8);
      if (phase === 'called' && !chat.busy) start();
      if (phase === 'wait' && at > (S.seen.has('cow') ? 1.4 : 2.6)) { to('guess'); shake(which); }
      if (phase === 'guess') {
        const loud = street.level(0) === 3 || street.level(2) === 3;
        // 有人叫了才問他
        if (answered < 0 && at > 2.2 && (loud || at > 8) && !$('.replies').classList.contains('on')) S.reply(['近的，小隻的', '遠的，很大隻'], answer);
        // 球還掛著，可是對翻身幫不上什麼忙
        if (!kevin && look.ball && which === 'far' && street.wave && street.level(2) === 3) { kevin = true; chat.tell(street.time, STORY.hung); }
        if (!street.wave) S.talk(false);
        // 答案至少留四秒多給他看；樓還在晃也沒關係，淑芬只在乎那台車
        if (answered >= 0 && at - answered > 4.6 && !chat.busy) plate();
      } else if (phase === 'plate') {
        if (at > 1.5 && look.reveal) { look.reveal = null; S.say(''); }
        if (!street.wave) S.talk(false);
        if (at > 1 && !chat.busy && !$('.replies').classList.contains('on')) S.reply(['不是我的', '我現在去移'], (n) => {
          S.reply(null); S.post(mine(['不是我的', '我現在去移'][n]));
          chat.tell(street.time, n ? STORY.sorry : STORY.no); to('drive');
        });
      } else if (phase === 'drive') {
        if (!street.wave) S.talk(false);
        const q = Math.min(1, Math.max(0, at - 0.9) / 2.4);
        look.car.away = q * q;
        if (at > 0.9 && at - dt <= 0.9) noises.whoosh(1.6);
        if (at > 3.4 && !chat.busy) show();
      } else if (!street.wave) S.talk(false);
      if (look.ball) look.ball.z = street.z;
    },
  };

  function start() { to('build'); S.say('抓住屋頂往上拉，拉到你家那麼高'); }
  function pick(y: number) { const lot = spots.lots[3]; set({ floor: Math.ceil(((spots.base - y) / lot.h) * mineIs.floors) }); }
}
