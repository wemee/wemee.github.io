/**
 * 上半頁：一條街四家店。拖招牌排順序，主揪帶三個人從左走到右。
 * 規則都問 core，這裡只管演。
 *
 * 走一趟是一段 async 流程，隨時會被拖招牌打斷，所以：每次 await 之後都要問 alive()；
 * 進度在流程裡更新，但按鈕要不要出現一律由 buttons() 看狀態決定，被打斷也不會漏。
 */
import { PEOPLE } from '@/components/games/dinner/people';
import { share, sound } from '@/lib/kit';
import { encode, reachable, routeTo, SHOPS, TRICKY, unanimous, vote, walk, wins, type Route, type Shop, type Table, type Vote } from './core';

const HOST = 3;
/** 一開場的排法。24 種裡有 10 種會走到牛肉麵，先看最常見的結局 */
const OPENING: Route = [0, 2, 1, 3];
const BUFFET = 3;
const COUNT = ['', '一', '兩', '三', '四'];

/** 贏的是他的第一志願、只是還可以、墊底，各說各的 */
const FIRST = ['就是要吃這家！', '走走走，餓死了。', '我早就說這家了。'];
const FINE = ['這家也行啦。', '可以，不要再走了。', '我沒意見。'];
const LAST = ['好吧，我喝湯就好。', '我不餓，真的。', '我坐著陪你們。'];

export function startStreet(root: HTMLElement, onDone: () => void) {
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const scene = $('.scene');
  const crew = $('.crew');
  const talk = $('.talk');
  const status = $('[data-status]');
  const eatenBox = $('.eaten');
  const banner = $('.banner');
  const go = $<HTMLButtonElement>('[data-go]');
  const hint = $<HTMLButtonElement>('[data-hint]');
  const send = $<HTMLButtonElement>('[data-share]');
  const why = $<HTMLAnchorElement>('[data-why]');
  const shops = SHOPS.map((_, s) => $<HTMLButtonElement>(`.shop[data-shop="${s}"]`));
  const people = PEOPLE.map((_, p) => $(`.person[data-who="${p}"]`));
  const stamps = SHOPS.map((_, s) => $(`.eaten [data-shop="${s}"]`));
  const chips = new Map([...root.querySelectorAll<HTMLElement>('[data-pair]')].map((el) => [el.dataset.pair!, el]));

  let table: Table = TRICKY;
  let route: Shop[] = [...OPENING];
  let goal: Shop[] = reachable(table);
  const eaten = new Set<Shop>();
  let runs = 0;
  /** 連續幾趟都走到吃過的店 */
  let stuck = 0;
  /** 提示鈕出現過就留著，不然吃到新的一家又要重新卡兩趟 */
  let helped = false;
  let tips = 0;
  let turn = 0;
  let busy = false;
  let startedAt = 0;
  let fast = false;
  let skip: (() => void) | undefined;
  /** 碰過畫面：不要再自己示範 */
  let touched = false;
  /** 真的換過順序：不用再教怎麼排店 */
  let arranged = false;
  let lifted: Shop | undefined;
  let spot = 1;
  let seen = true;

  /* ---------- 小動作 ---------- */

  new IntersectionObserver(([entry]) => (seen = entry.isIntersecting)).observe(scene);
  const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
  /** 分頁切走或捲到看不見就停在原地，不要演給空氣看 */
  const back = async () => {
    while (document.hidden || !seen) await sleep(200);
  };
  const pace = () => (fast ? 0.35 : runs < 2 ? 1 : 0.7);
  const beat = (ms: number) => sleep(ms * pace()).then(back);
  /** 台詞要讀得完，快轉只縮到 0.9 秒；再按一下才整句跳過 */
  const read = (ms: number) =>
    Promise.race([sleep(fast ? 900 : ms), new Promise<void>((done) => (skip = done))])
      .then(() => (skip = undefined))
      .then(back);
  const tell = (text: string) => (status.textContent = text);
  const done = () => goal.every((s) => eaten.has(s));

  function place() {
    route.forEach((s, at) => {
      shops[s].style.setProperty('--at', String(at));
      shops[s].setAttribute('aria-label', `${SHOPS[s]}，第 ${at + 1} 家。左右鍵換位置，或按兩家對調`);
    });
  }
  const ready = () => tell(`路線：${route.map((s) => SHOPS[s]).join('、')}。`);

  function stand(at: number) {
    spot = at;
    crew.style.setProperty('--spot', String(at));
  }

  const point = (p: number, side?: 'l' | 'r') => {
    if (side) people[p].dataset.point = side;
    else delete people[p].dataset.point;
  };
  const mood = (p: number, how: 'flat' | 'glad' | 'sour' = 'flat') => (people[p].dataset.mood = how);

  function hush() {
    talk.hidden = true;
  }
  function say(p: number, text: string) {
    talk.textContent = text;
    talk.dataset.who = String(p);
    talk.hidden = false;
    // 對話框比四個人寬，站在街頭街尾時推回畫面裡
    const center = (spot * scene.clientWidth) / 4;
    const half = talk.offsetWidth / 2 + 6;
    const nudge = Math.max(half, Math.min(scene.clientWidth - half, center)) - center;
    talk.style.setProperty('--nudge', `${nudge}px`);
  }

  function reopen() {
    for (const el of shops) el.classList.remove('shut', 'won');
    for (const p of [0, 1, 2]) {
      point(p);
      mood(p);
    }
    scene.classList.remove('feast');
    banner.hidden = true;
    hush();
  }

  function buttons() {
    hint.hidden = busy || done() || !helped;
    send.hidden = busy || !done() || goal.length === 1;
    // 海報講的是一開始那三個人，換了桌就不要往那裡帶
    why.hidden = busy || !done() || encode(table) !== encode(TRICKY);
    go.textContent = busy ? '快一點' : runs ? '再走一趟' : '帶他們走';
  }

  /** 停下手上的戲，回到可以排店的樣子 */
  function stop() {
    turn++;
    busy = false;
    crew.classList.remove('walking');
    reopen();
    stand(1);
    buttons();
  }

  function lift(s?: Shop) {
    lifted = s;
    shops.forEach((el, i) => {
      el.classList.toggle('lift', i === s);
      el.setAttribute('aria-pressed', String(i === s));
    });
    look(s);
  }

  /** 手上拿著哪家，小抄就只亮跟它有關的三格 */
  function look(s?: Shop) {
    for (const [pair, chip] of chips) {
      const mine = pair.includes(String(s));
      chip.classList.toggle('near', mine);
      chip.classList.toggle('far', s !== undefined && !mine);
    }
  }

  /* ---------- 小抄 ---------- */

  const tag = (s: Shop, how: string) => `<b class="${how}" data-shop="${s}">${SHOPS[s]}</b>`;

  function note(v: Vote) {
    const chip = chips.get([v.held, v.fresh].sort().join(''))!;
    const all = v.hands.every((h) => h === v.winner);
    chip.innerHTML = `${tag(v.winner, 'win')}<i>贏<small>${all ? '3:0' : '2:1'}</small></i>${tag(v.loser, 'lose')}`;
    chip.classList.add('known');
  }

  function clearNotes() {
    for (const [pair, chip] of chips) {
      chip.classList.remove('known');
      const [a, b] = [...pair].map((c) => tag(Number(c) as Shop, ''));
      chip.innerHTML = `${a}<i>？</i>${b}`;
    }
  }

  function count() {
    const got = goal.filter((s) => eaten.has(s));
    $('[data-count]').textContent = `${got.length}／${goal.length}`;
    eatenBox.setAttribute('aria-label', `吃到 ${got.length}／${goal.length}${got.length ? `：${got.map((s) => SHOPS[s]).join('、')}` : ''}`);
  }

  /* ---------- 走一趟 ---------- */

  async function run() {
    const mine = ++turn;
    const alive = () => mine === turn;
    const votes = walk(table, route);
    busy = true;
    startedAt = performance.now();
    lift();
    reopen();
    buttons();
    // 每一趟都從街口走進來
    crew.style.transition = 'none';
    stand(-0.6);
    void crew.offsetWidth;
    crew.style.transition = '';

    for (const [i, v] of votes.entries()) {
      scene.style.setProperty('--pace', String(pace()));
      hush();
      crew.classList.add('walking');
      stand(i + 1);
      sound.thud({ freq: 70, gain: 0.12 });
      await beat(300);
      if (!alive()) return;
      sound.thud({ freq: 62, gain: 0.1 });
      tell(`${SHOPS[v.held]}，還是${SHOPS[v.fresh]}？`);
      await beat(380);
      if (!alive()) return;
      crew.classList.remove('walking');
      for (const p of [0, 1, 2]) {
        point(p, v.hands[p] === v.held ? 'l' : 'r');
        mood(p, v.hands[p] === v.winner ? 'glad' : 'flat');
        sound.pluck(['E4', 'G4', 'B4'][p], { gain: 0.22 });
        await beat(170);
        if (!alive()) return;
      }
      await beat(420);
      if (!alive()) return;
      note(v);
      shops[v.loser].classList.add('shut');
      sound.noise({ release: 0.34, gain: 0.14, filter: { freq: 2400, to: 500 } });
      sound.thud({ freq: 90, gain: 0.2 });
      const n = v.hands.filter((h) => h === v.winner).length;
      tell(`${n} 比 ${3 - n}，${SHOPS[v.loser]}拉下鐵門。`);
      await beat(760);
      if (!alive()) return;
      for (const p of [0, 1, 2]) point(p);
    }
    await arrive(votes.at(-1)!.winner, alive);
  }

  async function arrive(ate: Shop, alive: () => boolean) {
    const isNew = !eaten.has(ate);
    runs++;
    stuck = isNew ? 0 : stuck + 1;
    if (stuck >= 2) helped = true;
    if (isNew) tips = 0;
    eaten.add(ate);
    count();
    stamps[ate].classList.add('done');
    if (done()) onDone();

    stand(Math.min(3, Math.max(1, route.indexOf(ate) + 0.5)));
    shops[ate].classList.add('won');
    sound.chord(['C4', 'E4', 'G4', 'C5'], { strum: 0.07, gain: 0.16 });
    tell(`今晚吃${SHOPS[ate]}。`);
    await beat(700);
    if (!alive()) return;

    const better = unanimous(table, ate);
    const lines: [number, string][] = [];
    if (better !== undefined) {
      for (const p of [0, 1, 2]) mood(p, 'sour');
      lines.push([0, `其實我比較想吃${SHOPS[better]}。`], [1, '我也是。'], [2, '我也是啊。'], [HOST, ate === BUFFET ? '（默默去拿餐盤）' : '（假裝在看手機）']);
    } else {
      const rank = (p: number) => table[p].indexOf(ate);
      const [happy, sad] = [0, 1, 2].reduce(([h, s], p) => [rank(p) < rank(h) ? p : h, rank(p) > rank(s) ? p : s], [0, 0]);
      mood(happy, 'glad');
      lines.push([happy, (rank(happy) ? FINE : FIRST)[runs % 3]]);
      if (rank(sad) === 3) {
        mood(sad, 'sour');
        lines.push([sad, LAST[runs % 3]]);
      }
    }
    for (const [p, text] of lines) {
      say(p, text);
      sound.click();
      await read(1300);
      if (!alive()) return;
    }

    busy = false;
    buttons();
    settle(ate, better, isNew);
  }

  /** 走完以後要說什麼 */
  function settle(ate: Shop, better: Shop | undefined, isNew: boolean) {
    const rest = goal.filter((s) => !eaten.has(s)).map((s) => SHOPS[s]).join('、');
    const odd = better !== undefined && `三個人都覺得${SHOPS[better]}比較好，`;
    if (goal.length === 1) {
      tell(`這桌怎麼走都是${SHOPS[ate]}。主揪只負責訂位。`);
    } else if (!rest) {
      tell(odd ? `${odd}卻坐在${SHOPS[ate]}裡。沒有人說謊，你只是帶路。` : '沒有人改變心意，也沒有人說謊。你只是換了路。');
      if (isNew) feast();
    } else if (!arranged) {
      if (touched) tell(`今晚吃${SHOPS[ate]}。再走一次還是${SHOPS[ate]}，拖招牌換個順序看看。`);
      else {
        tell(`換你帶路。拖招牌換順序，${COUNT[goal.length]}家都吃得到。`);
        say(1, '點我，問我想吃什麼。');
      }
    } else {
      tell(`${odd ? `${odd}你卻帶他們吃了${SHOPS[ate]}。` : `今晚吃${SHOPS[ate]}。`}還沒吃到：${rest}。`);
    }
  }

  /** 全部吃到：鐵門一起拉開，整條街亮回來，掛紅布條。只有這時候看得到 */
  function feast() {
    hush();
    for (const el of shops) el.classList.remove('shut');
    for (const s of goal) shops[s].classList.add('won');
    for (const p of [0, 1, 2]) mood(p, 'glad');
    scene.classList.add('feast');
    banner.textContent = `${COUNT[goal.length]}家都吃到了`;
    banner.hidden = false;
    sound.chord(['C4', 'G4', 'C5', 'E5', 'G5'], { strum: 0.09, gain: 0.18 });
    sound.noise({ release: 0.5, gain: 0.1, filter: { freq: 500, to: 2600 } });
  }

  /* ---------- 提示：一次多給一點 ---------- */

  function tip() {
    const odds = wins(table);
    const target = goal.filter((s) => !eaten.has(s)).sort((a, b) => odds[a] - odds[b])[0];
    if (target === undefined) return;
    const path = routeTo(table, target)!;
    const beats = [0, 1, 2, 3].filter((s) => s !== target && vote(table, s, target).winner === target);
    const rival = walk(table, path)[2].held;
    for (const s of beats) note(vote(table, s, target));
    tell([
      `${SHOPS[target]}只贏得了${beats.map((s) => SHOPS[s]).join('和')}。`,
      `${SHOPS[target]}放最後一家。走到它門口時，得剩下${SHOPS[rival]}才行。`,
      `照這樣走：${path.map((s) => SHOPS[s]).join('、')}。`,
    ][Math.min(tips++, 2)]);
  }

  /* ---------- 排店 ---------- */

  /** 訪客動手了：演到一半的就讓開，鐵門全部打開 */
  function take() {
    touched = true;
    if (!busy && !shops.some((el) => el.classList.contains('shut') || el.classList.contains('won'))) return;
    stop();
    ready();
  }

  function move(s: Shop, to: number) {
    const from = route.indexOf(s);
    const at = Math.min(3, Math.max(0, to));
    if (from === at) return;
    if (busy) take();
    route.splice(from, 1);
    route.splice(at, 0, s);
    arranged = true;
    place();
    ready();
    sound.click();
  }

  function tap(s: Shop) {
    take();
    if (lifted === undefined) {
      lift(s);
      tell(`${SHOPS[s]}要跟哪一家對調？`);
    } else if (lifted === s) {
      lift();
      ready();
    } else {
      const [a, b] = [route.indexOf(lifted), route.indexOf(s)];
      [route[a], route[b]] = [route[b], route[a]];
      arranged = true;
      place();
      lift();
      ready();
    }
    sound.click();
  }

  shops.forEach((el, s) => {
    let drag: { id: number; x: number; from: number; on: boolean; changed: boolean; slack: number } | undefined;
    let swallow = false;

    el.addEventListener('pointerdown', (e) => {
      if (e.button || drag) return;
      swallow = false;
      drag = { id: e.pointerId, x: e.clientX, from: route.indexOf(s), on: false, changed: false, slack: e.pointerType === 'mouse' ? 6 : 10 };
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== drag?.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.on) {
        if (Math.abs(dx) < drag.slack) return;
        drag.on = true;
        el.setPointerCapture(e.pointerId);
        take();
        drag.from = route.indexOf(s);
        el.classList.add('drag');
        look(s);
      }
      const slot = el.offsetWidth;
      const to = Math.round(drag.from + dx / slot);
      if (to !== drag.from && !drag.changed) {
        drag.changed = true;
        lift();
        look(s);
      }
      move(s, to);
      el.style.setProperty('--dx', `${dx - (route.indexOf(s) - drag.from) * slot}px`);
    });
    const drop = (e: PointerEvent) => {
      // 觸控時瀏覽器會先把指標綁在招牌裡的字上，換綁到按鈕那一刻，字會冒一個 lostpointercapture 上來，那不是放手
      if (e.pointerId !== drag?.id || (e.type === 'lostpointercapture' && e.target !== el)) return;
      // 只是手晃了一下、店沒換位置，就當成點一下
      swallow = drag.changed;
      drag = undefined;
      el.classList.remove('drag');
      el.style.setProperty('--dx', '0px');
      look(lifted);
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(type, drop);

    el.addEventListener('click', (e) => {
      // 剛拖完放手也會有一次 click；鍵盤按的 detail 是 0，不能吞
      if (!swallow || !e.detail) tap(s);
      swallow = false;
    });
    el.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      take();
      move(s, route.indexOf(s) + step);
    });
  });

  people.slice(0, HOST).forEach((el, p) => {
    el.addEventListener('click', () => {
      if (busy) return;
      touched = true;
      say(p, table[p].map((s) => SHOPS[s]).join('＞'));
      sound.pluck(['E4', 'G4', 'B4'][p], { gain: 0.2 });
    });
  });

  go.addEventListener('click', () => {
    touched = true;
    if (!busy) return void run();
    // 剛按「帶他們走」的手還沒離開，連點兩下不算要快轉
    if (performance.now() - startedAt < 400) return;
    fast = true;
    scene.style.setProperty('--pace', String(pace()));
    skip?.();
  });
  hint.addEventListener('click', tip);
  send.addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}?t=${encode(table)}`;
    const names = goal.map((s) => SHOPS[s]).join('、');
    const how = await share({ text: `同樣三個人，我帶路就吃得到${names}。換你帶帶看。`, url });
    if (how === 'copied') tell('連結複製好了，貼給下一個主揪。');
    if (how === 'failed') tell('這個瀏覽器不給分享，直接複製網址吧。');
  });

  /** 換一桌人，從頭來。網址跟著換，重新整理或複製網址都還是這一桌 */
  function seat(next: Table, from: 'link' | 'banquet') {
    touched = true;
    if (from === 'banquet') {
      if (encode(next) === encode(table)) return;
      history.replaceState(history.state, '', encode(next) === encode(TRICKY) ? location.pathname : `?t=${encode(next)}`);
    }
    table = next;
    goal = reachable(table);
    route = [...OPENING];
    eaten.clear();
    runs = stuck = tips = 0;
    helped = false;
    stop();
    lift();
    place();
    clearNotes();
    stamps.forEach((el, s) => {
      el.classList.remove('done');
      el.classList.toggle('never', !goal.includes(s));
    });
    count();
    const many = goal.length > 1;
    if (from === 'link') tell(many ? `朋友留了一桌給你。拖招牌換順序，點人問他想吃什麼，有${COUNT[goal.length]}家吃得到。` : '朋友留了一桌給你。拖招牌換順序，看你能帶他們吃到幾家。');
    else tell(many ? `這桌坐好了。拖招牌換順序，點人問他想吃什麼，有${COUNT[goal.length]}家吃得到。` : '這桌聽說很好搞定。走一趟看看。');
  }

  place();
  clearNotes();
  count();
  stand(1);

  return {
    run,
    seat,
    /** 沒人碰就自己先走一趟 */
    demo: async () => {
      await back();
      if (!touched && !busy) void run();
    },
    get state() {
      return { route: [...route], eaten: [...eaten], goal, busy, runs, table };
    },
    arrange(next: Route) {
      take();
      arranged = true;
      route = [...next];
      place();
    },
  };
}
