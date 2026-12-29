/**
 * 電線桿知道你在哪：牌子、鍵盤、說明列，和地圖接起來。
 *
 * 狀態只有兩串字：`plate` 是牌子上寫的，`code` 是現在衝到第幾碼（一定是 plate 的開頭）。
 * 打一碼、點牌子的一段、點地圖、定位，最後都變成「把 code 走到某個長度」，走的過程在 dive()。
 */
import { debug, mountMuteButton, share, sound } from '@/lib/kit';
import { centerOf, clean, codeAt, nextKeys, pretty, rectOf, toGrid, toLatLng, toUV, type LatLng } from './grid';
import { startMap, stopOf, type Scene } from './map';
import { near, type Pole, type Poles } from './pack';

/** 基隆信義區禮東里，基瑞幹線 16 號。資料裡真的有這一根 */
export const SAMPLE = 'B9560AD43';
const SEGMENTS = [1, 5, 7, 9];

const WHERE: Record<string, string> = {
  A: '桃園和新竹的海邊', B: '桃園、雙北和基隆', C: '東北角', D: '新竹、苗栗', E: '桃園、新竹靠山的一邊，到宜蘭', F: '宜蘭的海邊',
  G: '臺中、彰化、南投、苗栗', H: '中橫到花蓮', J: '雲林的海邊', K: '彰化、雲林、南投、嘉義', L: '花蓮', M: '嘉義、臺南的海邊',
  N: '嘉義、臺南、高雄山區', O: '花蓮到臺東', P: '臺南、高雄的海邊', Q: '臺南、高雄、屏東', R: '臺東', T: '高雄、屏東到大武',
  V: '恆春半島', W: '蘭嶼', X: '澎湖北邊', Y: '澎湖', Z: '金門', S: '馬祖',
};
const NTH = ['一', '二', '三', '四', '五', '六', '七', '八'];

const metres = (n: number) => (n < 1000 ? `${Math.max(1, Math.round(n))} 公尺` : `${(n / 1000).toFixed(1)} 公里`);
const COMPASS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
const toward = (du: number, dv: number) => `${COMPASS[(Math.round(Math.atan2(du, dv) / (Math.PI / 4)) + 8) % 8]}方`;

export function start() {
  const root = document.querySelector<HTMLElement>('#pole')!;
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const tell = $('.tell');
  const pad = $('.pad');
  const line = $('.line');
  const slots = [...root.querySelectorAll<HTMLElement>('.slot')];
  const segments = [...root.querySelectorAll<HTMLButtonElement>('.seg')];
  const act = (name: string) => $<HTMLButtonElement>(`[data-act="${name}"]`);
  const walk = $<HTMLAnchorElement>('[data-walk]');

  let plate = SAMPLE;
  let code = '';
  /** tour：看範例；own：自己打；found：從地圖或定位來的，牌子是我們填的 */
  let mode: 'tour' | 'own' | 'found' = 'tour';
  let pole: Pole | undefined;
  let me: Scene['me'];
  let level: number | undefined;
  /** 每次重新出發加一，還在路上的舊流程看到號碼變了就自己停 */
  let trip = 0;
  let toured = false;
  /** 正在一段一段衝的是哪一趟 */
  let flying = 0;

  const map = startMap($('.map'), (picked) => {
    sound.click();
    mode = 'found';
    plate = picked;
    // 點桿子時不要從頭再衝一次：從和現在一樣的那一層接下去
    let same = 0;
    while (same < code.length && same < picked.length && code[same] === picked[same]) same++;
    code = picked.slice(0, stopOf(same));
    void dive(picked.length, true);
  }, () => {
    // 衝到一半伸手去拖：停在這裡，牌子還在，再點就能繼續
    if (!flying || flying !== trip) return;
    trip++;
    level = undefined;
    render();
    tell.textContent = say();
  });

  const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

  /* ---------- 畫面 ---------- */

  function render() {
    const next = SEGMENTS.find((n) => n > code.length);
    const inPad = pad.contains(document.activeElement);
    slots.forEach((slot, i) => {
      slot.textContent = plate[i] ?? '';
      slot.classList.toggle('on', i < code.length);
      slot.classList.toggle('next', mode === 'own' && i === code.length);
    });
    segments.forEach((seg, i) => {
      const [from, to] = [SEGMENTS[i - 1] ?? 0, SEGMENTS[i]];
      const word = plate.slice(from, to);
      seg.disabled = plate.length < to;
      seg.classList.toggle('turn', mode !== 'own' && to === next && plate.length >= to);
      seg.setAttribute('aria-label', word ? `第 ${i + 1} 段 ${word}` : `第 ${i + 1} 段，還沒打`);
    });
    // 線路名不在資料檔裡，只有範例這根寫得出來
    line.textContent = plate === SAMPLE && mode !== 'own' ? '基瑞幹線 16' : '○○○○ ○○';
    root.dataset.mode = mode;
    root.dataset.depth = String(code.length);
    keys();
    const there = code.length >= 9;
    walk.hidden = act('share').hidden = !there;
    if (there) {
      const at = pole ? toLatLng(pole.letter, pole.u, pole.v) : centerOf(code);
      walk.href = `https://www.google.com/maps/search/?api=1&query=${at.lat.toFixed(6)},${at.lng.toFixed(6)}`;
    }
    // 自己打完一根之後：退一碼、打另一根
    const typed = mode === 'own' && there;
    act('undo').hidden = !typed;
    act('type').hidden = mode === 'own' && !typed;
    act('type').textContent = typed ? '打另一根' : '打我看到的那根';
    act('type').classList.toggle('main', !typed);
    act('here').hidden = typed;
    act('sample').hidden = mode !== 'own' || typed;
    if (typed && inPad) act('type').focus({ preventScroll: true });
    map.show({ code, pole, me, level });
  }

  let shown = '';
  function keys() {
    const want = mode === 'own' && code.length < 9 ? nextKeys(code) : '';
    pad.hidden = !want;
    if (!want || want === shown) return;
    shown = want;
    const inside = pad.contains(document.activeElement);
    pad.style.setProperty('--cols', String(want.length > 12 ? 7 : 5));
    pad.replaceChildren(...[...want].map((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = k;
      b.dataset.key = k;
      return b;
    }));
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'back';
    back.dataset.key = 'back';
    back.setAttribute('aria-label', '退一碼');
    back.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11v14H9l-6-7zM12 9.500l5 5m0-5-5 5"/></svg>';
    pad.append(back);
    // 換了一組鍵，用 Tab 或螢幕閱讀器的人要留在鍵盤裡
    if (inside) (pad.firstElementChild as HTMLElement).focus({ preventScroll: true });
  }

  /* ---------- 說明 ---------- */

  /** 衝到這裡，剩下多大一塊 */
  function say(): string {
    const nth = (c: string) => NTH[c.charCodeAt(0) - 65];
    const c = code;
    // 金門的 50–99 接在 00 的西邊
    const west = c[0] === 'Z' && c[1] >= '5';
    switch (c.length) {
      case 0: return mode === 'own' ? '找一根電線桿，照牌子上打。第一碼是英文字母。' : '全臺灣 297 萬根電線桿，亮的地方都有。點牌子上的 B，看這串字說的是哪一根。';
      case 1: return `${c} 這一塊，80 × 50 公里：${WHERE[c]}。`;
      case 2: return west ? '金門的 5 到 9 字頭，接在西邊。' : `往東數，${c[1]} 字頭。`;
      case 3: return west ? `第 ${c.slice(1)} 格，在西邊。` : `往東數到第 ${c.slice(1)} 格。`;
      case 4: return `往北數，${c[3]} 字頭。`;
      case 5: return `${west ? '西邊第' : '往東'} ${c.slice(1, 3)}${west ? ' 格' : ''}、往北 ${c.slice(3, 5)}。剩下 800 × 500 公尺。`;
      case 6: return `${c[5]}，由西往東第${nth(c[5])}格。`;
      case 7: return `${c[5]} 往東第${nth(c[5])}格，${c[6]} 往北第${nth(c[6])}格。剩下 100 公尺見方。`;
      case 8: return `往東數到第 ${c[7]} 格，一格 10 公尺。`;
      default: return `往東 ${c[7]}、往北 ${c[8]}。剩下 10 公尺見方。`;
    }
  }

  function arrive(data: Awaited<ReturnType<typeof map.find>>): string {
    if (!data) return `就在這 10 公尺見方裡。桿子的資料沒載到，點牌子最後一段再查一次。`;
    pole = data.pole;
    if (pole) {
      if (!toured && code === SAMPLE) { toured = true; return '到了，紅圈就是它，在基隆。換你：家門口那根寫什麼？'; }
      if (mode === 'own') return '有，紅圈就是這一根。點旁邊的桿子，牌子會跟著換。';
      return `這一根的牌子寫 ${pretty(code)}。`;
    }
    const r = rectOf(code), [close] = near(data.poles, r.u + 5, r.v + 5, 300);
    if (mode === 'found') return close ? `這一格叫 ${pretty(code)}，沒有桿子。最近的是 ${pretty(close.pole.code)}，${metres(close.far)}外。` : `這一格叫 ${pretty(code)}，方圓 300 公尺沒有電線桿。`;
    return `台電的資料裡，這一格沒有電線桿。如果你看的是變電箱，位置一樣在這裡；是電線桿的話，可能抄錯一碼。${close ? `最近的是 ${pretty(close.pole.code)}，${metres(close.far)}外。` : ''}`;
  }

  /* ---------- 往下衝 ---------- */

  const tick = (i: number) => sound.pluck(['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5'][i] ?? 'E5', { gain: 0.2, release: 0.14 });
  const whoosh = (seconds: number) => {
    sound.noise({ attack: seconds * 0.5, release: seconds * 0.5, gain: 0.1, filter: { freq: 300, to: 2400 } });
  };

  /** 把 code 一碼一碼走到 plate 的第 to 碼。quick：不逐碼停，只停在換鏡頭的地方 */
  async function dive(to: number, quick = false, beside?: LatLng) {
    const mine = ++trip, alive = () => mine === trip;
    to = Math.min(to, plate.length);
    flying = mine;
    level = undefined;
    if (code.length > to) {
      code = plate.slice(0, to);
      pole = undefined;
      render();
      tell.textContent = say();
      await map.go(code, 1);
      return;
    }
    pole = undefined;
    if (plate) void map.load(plate[0]);
    render();
    if (code.length === to) {
      tell.textContent = say();
      await map.go(code, 0.8);
      if (!alive()) return;
    }
    while (code.length < to) {
      const from = stopOf(code.length);
      code = plate.slice(0, code.length + 1);
      tick(code.length - 1);
      const stop = SEGMENTS.includes(code.length);
      level = from;
      render();
      if (stop || !quick) tell.textContent = say();
      if (!stop) { await sleep(quick ? 90 : 420); if (!alive()) return; continue; }
      await sleep(quick ? 160 : code.length === 1 ? 250 : code.length === 9 && mode === 'tour' ? 1200 : 700);
      if (!alive()) return;
      level = undefined;
      render();
      const seconds = quick ? 1 : code.length === 9 ? 0.9 : 1.7;
      whoosh(seconds);
      await map.go(code, seconds);
      if (!alive()) return;
    }
    flying = 0;
    if (code.length < 9) return;
    const slow = setTimeout(() => { if (alive()) tell.textContent = '位置就在這裡，正在查有沒有這一根…'; }, 600);
    const data = await map.find(code);
    clearTimeout(slow);
    if (!alive()) return;
    tell.textContent = arrive(data);
    if (pole) sound.thud({ freq: 90, gain: 0.3 });
    render();
    // 桿子離自己那一格有點遠，或是剛定位完：退後一點，讓桿子和你都在畫面裡
    const cell = centerOf(code), off = (p: LatLng) => Math.hypot((p.lat - cell.lat) * 111320, (p.lng - cell.lng) * 102000);
    const there = data?.pole, also: LatLng[] = [];
    if (there) also.push(toLatLng(there.letter, there.u, there.v));
    if (beside && off(beside) < 1500) also.push(beside);
    if (also.some((p) => off(p) > 20)) await map.go(code, 0.8, also);
  }

  /* ---------- 操作 ---------- */

  /** 打滿 9 碼鍵盤就收掉，牌子和按鈕移到手指底下；接著按的那幾下不能算數 */
  let guard = 0;
  $('.post').addEventListener('click', (e) => {
    if (!e.detail || performance.now() > guard || !(e.target as HTMLElement).closest('.seg, .acts')) return;
    e.stopPropagation();
    e.preventDefault();
    guard = performance.now() + 600;
  }, true);

  function type(k: string) {
    // 牌子有 11 碼的人會接著打第 10、11 碼：不合的鍵什麼都不動
    const fresh = mode !== 'own' || code.length >= 9;
    if (!nextKeys(fresh ? '' : code).includes(k)) return;
    if (fresh) { mode = 'own'; code = ''; me = undefined; }
    plate = code + k;
    if (plate.length === 9) guard = performance.now() + 600;
    const from = code.length;
    if (SEGMENTS.includes(plate.length)) return void dive(plate.length);
    // 半段不換鏡頭，只亮那一條；上一段還在飛也不用等它
    trip++;
    level = undefined;
    code = plate;
    pole = undefined;
    tick(from);
    render();
    tell.textContent = say();
    if (stopOf(from) === from && from) void map.go(code.slice(0, from), 0.4);
  }

  function erase() {
    // 一碼都沒有還按退格，就是不打了
    if (!code) return act('sample').click();
    trip++;
    level = undefined;
    const was = stopOf(code.length);
    code = plate = code.slice(0, -1);
    pole = undefined;
    sound.click();
    render();
    tell.textContent = say();
    if (stopOf(code.length) !== was) void map.go(code, 0.8);
  }

  /** 整串一次給：貼上、分享連結 */
  function follow(text: string) {
    const c = clean(text).slice(0, 9);
    if (!c) return false;
    const mine = ++trip;
    level = undefined;
    mode = 'own';
    plate = c;
    code = '';
    pole = me = undefined;
    render();
    void map.go('', 0.6).then(() => { if (mine === trip) void dive(c.length); });
    return true;
  }

  segments.forEach((seg, i) => seg.addEventListener('click', () => void dive(SEGMENTS[i])));

  pad.addEventListener('click', (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key;
    if (k === 'back') erase();
    else if (k) type(k);
  });

  addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    const on = document.activeElement;
    if (on?.matches('input, textarea, select, [contenteditable]') || scrollY > innerHeight * 0.6) return;
    if (e.key === 'Backspace' && mode === 'own') { e.preventDefault(); return erase(); }
    if (/^[0-9a-z]$/i.test(e.key)) type(e.key.toUpperCase());
  });
  addEventListener('paste', (e) => {
    if ((e.target as HTMLElement).closest?.('input, textarea')) return;
    follow(e.clipboardData?.getData('text') ?? '');
  });

  act('undo').addEventListener('click', erase);
  act('type').addEventListener('click', (e) => {
    trip++;
    level = undefined;
    mode = 'own';
    plate = code = '';
    pole = me = undefined;
    render();
    tell.textContent = say();
    if (!e.detail) pad.querySelector('button')?.focus({ preventScroll: true });
    void map.go('', 1.2);
  });
  act('sample').addEventListener('click', () => {
    trip++;
    level = undefined;
    mode = 'tour';
    plate = SAMPLE;
    code = '';
    pole = me = undefined;
    render();
    tell.textContent = say();
    void map.go('', 1.2);
  });
  act('in').addEventListener('click', () => map.zoomBy(1));
  act('out').addEventListener('click', () => map.zoomBy(-1));

  act('share').addEventListener('click', async () => {
    const how = await share({ text: `這根電線桿在這裡：${pretty(code)}`, url: `${location.origin}${location.pathname}#${code}` });
    if (how === 'copied') tell.textContent = '連結複製好了。';
    if (how === 'failed') tell.textContent = `這個瀏覽器不給分享，直接給他這串：${pretty(code)}`;
  });

  /* ---------- 我腳下 ---------- */

  act('here').addEventListener('click', () => {
    if (!navigator.geolocation) return void (tell.textContent = '這個瀏覽器不能定位。');
    const mine = ++trip;
    tell.textContent = '正在找你在哪…';
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => mine === trip && void land({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
      (e) => { if (mine === trip) tell.textContent = e.code === e.PERMISSION_DENIED ? '沒有拿到定位的權限。到瀏覽器設定打開，或直接照牌子打。' : '收不到定位。到窗邊或戶外再試一次。'; },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 },
    );
  });

  async function land(here: LatLng & { accuracy: number }) {
    const g = toGrid(here);
    if (!g) return void (tell.textContent = '你不在臺灣，這套格子畫不到你那裡。');
    me = here;
    mode = 'found';
    const mine = ++trip;
    const poles = await map.load(g.letter);
    if (mine !== trip) return;
    const nearest = await closest(here, poles);
    if (mine !== trip) return;
    plate = nearest ? nearest.pole.code : codeAt(g.letter, g.u, g.v);
    code = '';
    await map.go('', 0.5);
    if (mine !== trip) return;
    await dive(9, true, here);
    if (trip !== mine + 1) return;
    if (!nearest && !poles) tell.textContent = `你腳下這一格叫 ${pretty(plate)}。桿子的資料沒載到，再按一次試試。`;
    else if (!nearest) tell.textContent = `你腳下這一格叫 ${pretty(plate)}。方圓 300 公尺沒有電線桿。找找路邊的變電箱，上面印的是同一套。`;
    else {
      tell.textContent = `離你最近的在${nearest.to}，${metres(nearest.far)}外，牌子應該寫 ${pretty(plate)}。走過去對對看。`
        + (here.accuracy > 40 ? `手機這次定位誤差約 ${metres(here.accuracy)}，也可能是旁邊那根。` : '');
    }
  }

  /** 最近的一根。站在兩塊的交界時，隔壁那塊也要找 */
  async function closest(here: LatLng, home?: Poles): Promise<{ pole: Pole; far: number; to: string } | undefined> {
    const found: { pole: Pole; far: number; to: string }[] = [];
    const letters = new Set([home?.letter]);
    for (const [dy, dx] of [[0.003, 0.003], [0.003, -0.003], [-0.003, 0.003], [-0.003, -0.003]]) letters.add(toGrid({ lat: here.lat + dy, lng: here.lng + dx })?.letter);
    for (const letter of letters) {
      const poles = letter && (letter === home?.letter ? home : await map.load(letter));
      if (!poles) continue;
      const { u, v } = toUV(letter, here);
      const [hit] = near(poles, u, v, 300);
      if (hit) found.push({ ...hit, to: toward(hit.pole.u - u, hit.pole.v - v) });
    }
    return found.sort((a, b) => a.far - b.far)[0];
  }

  /* ---------- 開場 ---------- */

  mountMuteButton($<HTMLButtonElement>('[data-mute]'));
  render();
  tell.textContent = say();
  map.ready.then(
    () => { if (plate) void map.load(plate[0]); },
    () => { tell.textContent = '桿子的資料沒載到，重新整理試試。牌子還是可以照著打。'; },
  );
  // 分享用 #：井號後面的字不會送到伺服器，也不會進流量統計。頁面自己的錨點（#main）不到九碼，不會誤認
  const hash = () => { const c = clean(location.hash); return c.length >= 9 ? c : ''; };
  addEventListener('hashchange', () => { const c = hash(); if (c) follow(c); });
  const sent = hash() || new URLSearchParams(location.search).get('p');
  if (sent) setTimeout(() => trip || follow(sent), 900);

  debug({
    map, land, follow, type,
    get state() { return { code, plate, mode, pole, me, trip }; },
  });
}
