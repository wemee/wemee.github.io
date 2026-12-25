/** 頁面這一層：按鍵、手指、對講機面板、拾獲單。遊戲本身在 ../StairsGame */
import { best, createKeys, debug, mountMuteButton, read, share } from '@/lib/kit';
import { StairsGame, type Result, type Standing, type State } from '../StairsGame';
import { HELL, address, parseNo, randomNo, storeyName, storeyOf } from './building';
import { loadBrain } from './learner';
import { mountMonitors } from './monitors';
import { RIVALS } from './paint/frame';
import type { Dir } from './StairwellCore';

/** 新制：最遠踩到第幾塊。舊版的分數（stairsHighScore）算法不同，留著不動 */
const BEST = 'stairsDeepest';

const PLACES = ['頂樓', '電視開著的那戶', '神明廳隔壁', '廚房門口', '家庭理髮', '一樓門口', '停車場', '資源回收區', '卡拉 OK', '不該有的那一層', '地下夜市', '娃娃機店', '月台', '游泳池底', '海裡', '更深的海裡', '恐龍旁邊', '倒過來的五樓', '開會中的辦公室', '樓梯堆裡', '外太空', '貓的鼻子上', '還沒畫完的地方', '十八樓管委會'];
const CAUSES = { glass: '頭去碰到碎玻璃', cactus: '一屁股坐上仙人掌', fall: '底下沒有踏板了' } as const;

export function mountStairs(root: HTMLElement): void {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const [led, clock, bells, card, pause, stage] = [$('led'), $('clock'), $('bells'), $('card'), $<HTMLButtonElement>('pause'), $('stage')];
  const shared = parseNo(new URLSearchParams(location.search).get('no'));
  let last: Result | null = null;
  let hp = 10;

  const game = new StairsGame($('view'), {
    state(state: State) {
      stage.dataset.state = state;
      pause.setAttribute('aria-pressed', String(state === 'paused'));
      pause.setAttribute('aria-label', state === 'paused' ? '繼續' : '暫停');
      pause.disabled = state !== 'play' && state !== 'paused';
      card.hidden = state !== 'over';
      $('held').hidden = state !== 'paused';
      if (state === 'paused') hang();
      $('call').hidden = state !== 'demo';
      $('watching').hidden = state !== 'watch';
      if (state === 'watch') showRate();
    },
    hud(now) {
      led.textContent = storeyName(now.storey);
      clock.textContent = `${now.seconds} 秒`;
      if (now.hp !== hp) {
        bells.classList.remove('hit', 'up');
        void bells.offsetWidth;
        bells.classList.add(now.hp < hp ? 'hit' : 'up');
      }
      hp = now.hp;
      bells.setAttribute('aria-label', `體力 ${hp}，滿的是 10`);
      [...bells.children].forEach((bell, i) => bell.classList.toggle('on', i < hp));
    },
    over: show,
    rivals: standings,
  }, shared ?? randomNo());
  game.best = best(BEST).value ?? 0;
  loadBrain().then(
    (brain) => (game.brain = brain),
    (error) => console.warn('小孩今天沒來：', error),
  );

  /** 暫停的牌子掛在你頭上；上面掛不下（剛開局還在頂樓）就掛到腳下，繼續跑的時候才知道自己在哪 */
  function hang() {
    const held = $('held');
    const { feet, tall } = game.standing;
    const above = feet - tall - 22 - held.offsetHeight;
    held.style.top = `${above > 60 ? above : Math.min(feet + 30, $('view').clientHeight - held.offsetHeight - 12)}px`;
  }

  // ── 拾獲單 ──
  function show(result: Result) {
    last = result;
    const record = best(BEST, result.row);
    const before = game.best;
    game.best = record.value ?? 0;
    const put = (name: string, text: string) => ($(name).textContent = text);
    const where = PLACES[result.storey % PLACES.length];
    put('where', result.storey ? storeyName(result.storey) : '頂樓');
    put('place', result.storey >= PLACES.length ? `${where}，半夜的` : where);
    put('why', CAUSES[result.cause]);
    put('when', `第 ${Math.floor(result.seconds)} 秒`);
    put('trash', !result.delivered ? '還在手上' : result.storey === HELL ? '沒有，就停在十八樓' : `${storeyName(result.storey)}，${$('place').textContent}`);
    put('serial', `No. ${result.no}`);
    card.classList.toggle('delivered', result.delivered);
    put('owner', address(result.no));
    put('close', result.close ? `${result.close} 次，最近離玻璃 ${result.nearest} 公分` : '沒有，都很保守');
    const d = result.storey - result.chang.storey;
    put('chang', d > 0 ? `只到 ${storeyName(result.chang.storey)}，輸你 ${d} 層` : d < 0 ? `到了 ${storeyName(result.chang.storey)}，贏你 ${-d} 層` : '跟你掉在同一層');
    put('best', record.isNew && before ? `就是這次，原本是 ${storeyName(storeyOf(before))}` : storeyName(storeyOf(game.best)));
    card.classList.toggle('record', record.isNew && before > 0);
    card.hidden = false;
    card.scrollTop = 0;
    $('again').focus({ preventScroll: true });
  }

  /** 拾獲單上的「兩個 AI」，還有看別人跑的時候那塊看板 */
  function standings(list: Standing[]) {
    const aces = list.filter(({ id }) => id !== 'chang');
    const running = aces.filter((one) => one.alive);
    $('aces').textContent =
      aces.length > 1 && running.length === aces.length
        ? '都還在跑'
        : aces.map(({ id, alive, storey }) => `${RIVALS[id].name}${alive ? '還在跑' : `停在 ${storeyName(storey)}`}`).join('，');
    // 只剩張太太在跑就不用看了，她的成績單子上已經有
    $('watch').hidden = !running.length;
    for (const li of root.querySelectorAll<HTMLElement>('[data-who]')) {
      const one = list.find(({ id }) => id === li.dataset.who);
      li.hidden = !one;
      if (!one) continue;
      li.classList.toggle('out', !one.alive);
      li.querySelector('span')!.textContent = one.alive ? `${storeyName(one.storey)}，體力 ${one.hp}` : `${storeyName(one.storey)}，第 ${Math.floor(one.seconds)} 秒出局`;
    }
  }
  const showRate = () => ($('rate').textContent = `快轉 ${game.rate} 倍`);

  const start = (no?: number) => {
    if (game.state === 'rewind' || game.state === 'play') return;
    // 按下去的鍵可能還壓著，直接接手
    game.play(no);
    steer();
  };
  $('start').addEventListener('click', () => start(shared ?? game.no));
  $('again').addEventListener('click', () => start(randomNo()));
  $('same').addEventListener('click', () => start());
  $('resume').addEventListener('click', () => game.resume());
  $('watch').addEventListener('click', () => {
    game.watch();
    $('rate').focus({ preventScroll: true });
  });
  $('rate').addEventListener('click', () => {
    game.rate = game.rate === 4 ? 1 : game.rate * 2;
    showRate();
  });
  $('back').addEventListener('click', () => game.unwatch());
  $('leave').addEventListener('click', () => start(randomNo()));
  pause.addEventListener('click', () => (game.state === 'paused' ? game.resume() : game.pause()));
  $('share').addEventListener('click', async (event) => {
    if (!last) return;
    const button = event.currentTarget as HTMLButtonElement;
    const text = last.delivered
      ? `我把垃圾倒到地下十八樓了（${address(last.no)}）。同一座樓梯，換你。`
      : `我倒垃圾倒到 ${storeyName(last.storey)}（${address(last.no)}），張太太到 ${storeyName(last.chang.storey)}。同一座樓梯，換你。`;
    const result = await share({ text, url: `${location.origin}${location.pathname}?no=${last.no}` });
    const said = { copied: '複製好了', failed: '複製不了，抄門牌吧' }[result as string];
    if (!said) return;
    button.textContent = said;
    setTimeout(() => (button.textContent = '分享門牌'), 1800);
  });

  // ── 走路 ──
  const fingers = new Map<number, { x: number; dir: Dir }>();
  const steer = () => {
    const finger = [...fingers.values()].at(-1);
    game.dir = finger ? finger.dir : (keys.axis('left', 'right') as Dir);
    stage.dataset.dir = String(game.dir);
  };
  const keys = createKeys(
    { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], go: ['Space', 'Enter'], stop: ['Escape', 'KeyP'] },
    {
      press(key) {
        const { state } = game;
        if (key === 'stop') return state === 'paused' ? game.resume() : state === 'watch' ? game.unwatch() : game.pause();
        if (state === 'demo') start(shared ?? game.no);
        else if (state === 'paused') game.resume();
        else if (key === 'go' && state === 'play') game.pause();
        else if (key === 'go' && (state === 'over' || state === 'watch')) start(randomNo());
        steer();
      },
      release: steer,
    },
  );
  // 捲到下面看監視器的時候，方向鍵和空白鍵要還給網頁
  new IntersectionObserver(([entry]) => (keys.enabled = entry.intersectionRatio > 0.45), { threshold: [0, 0.45, 1] }).observe(stage);

  const isButton = (event: Event) => (event.target as Element).closest('button, a, [data-card], [data-watching]');
  stage.addEventListener('pointerdown', (event) => {
    if (isButton(event) || event.button !== 0 || (game.state !== 'play' && game.state !== 'rewind')) return;
    const box = stage.getBoundingClientRect();
    fingers.set(event.pointerId, { x: event.clientX, dir: event.clientX < box.left + box.width / 2 ? -1 : 1 });
    stage.setPointerCapture(event.pointerId);
    steer();
  });
  stage.addEventListener('pointermove', (event) => {
    // 不用抬手，往回搓一點點就換邊
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    const d = event.clientX - finger.x;
    if (Math.abs(d) > 14) finger.dir = d > 0 ? 1 : -1;
    if (d * finger.dir > 14) finger.x = event.clientX - 14 * finger.dir;
    steer();
  });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    stage.addEventListener(type, (event) => {
      if (fingers.delete(event.pointerId)) steer();
    });
  }
  // 用 click 而不是 pointerdown：手機上想往下捲頁的時候才不會被抓去跑樓梯
  stage.addEventListener('click', (event) => {
    if (!isButton(event) && game.state === 'demo') start(shared ?? game.no);
    if (!isButton(event) && game.state === 'paused') game.resume();
  });
  stage.addEventListener('contextmenu', (event) => event.preventDefault());

  root.querySelectorAll<HTMLButtonElement>('[data-mute]').forEach((button) => mountMuteButton(button));
  const old = read<number | null>('stairsHighScore', null, Number.isFinite);
  if (old) {
    $('old').hidden = false;
    $('old-score').textContent = String(old);
  }
  const monitors = mountMonitors($('monitors'));
  debug({ game, monitors, goto: (storey: number) => game.goto(storey), die: () => (game.core.you.hp = 1) });
}
