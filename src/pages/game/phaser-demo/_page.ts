/**
 * 遊戲旁邊的一切：面板、那幾句話、收據、分隔線。遊戲本身在 lib/games/phaser/games/demo。
 */
import { debug } from '@/lib/kit/debug';
import { onDrag } from '@/lib/kit/input';
import { shareCanvas } from '@/lib/kit/share';
import { mountMuteButton, sound } from '@/lib/kit/sound';
import type { Juice } from '@/lib/games/phaser/games/demo';
import { FLAVORS } from '@/lib/games/phaser/games/demo/art';
import { fullness, type GameEvent } from '@/lib/games/phaser/games/demo/core';
import { createBoard, SWITCHES, switchById, type SwitchId } from '@/lib/games/phaser/games/demo/switches';
import { createDock } from './_dock';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const $$ = <T extends HTMLElement = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];
const ALL = SWITCHES.map((s) => s.id);
/** 滑鼠點過的按鈕不要留著焦點，不然一按空白鍵出拳，瀏覽器就在它外面畫一圈框 */
const onPress = (button: HTMLElement, run: () => void) =>
  button.addEventListener('click', (event) => {
    if (event.detail > 0) button.blur();
    run();
  });

export function openShop() {
  const board = createBoard();
  let juice: Juice | undefined;

  /* ---------------- 顏色：頁面和遊戲同一刻變 ---------------- */
  const paint = () => {
    const on = board.is('color');
    const { body } = document;
    body.classList.toggle('colored', on);
    body.classList.toggle('dark', !board.power);
    const F = FLAVORS[board.value('color') - 1];
    body.style.setProperty('--awning', F.awning);
    body.style.setProperty('--juice', F.juice);
    $<HTMLMetaElement>('meta[name="theme-color"]').content = on ? '#241326' : '#c4c4c4';
  };

  /* ---------------- 中間那一條：現在在講哪個開關 ---------------- */
  const strip = $('.strip');
  const master = $<HTMLButtonElement>('.master');
  const slot = $('.strip-knob');
  const stripCode = $('.strip-code');
  /** 「打十下看看」：真的打了十下之後要接的話 */
  let trial: { hits: number; line: string } | null = null;
  const tell = (name: string, line: string, id?: SwitchId) => {
    trial = null;
    master.classList.remove('call');
    $('.strip-name').textContent = name;
    $('.strip-line').textContent = line;
    strip.classList.toggle('plain', !id);
    slot.replaceChildren();
    stripCode.replaceChildren();
    if (!id) return;
    const item = $(`[data-item="${id}"]`);
    const knob = item.querySelector<HTMLElement>('.knob')!.cloneNode(true) as HTMLElement;
    knob.style.setProperty('--c', switchById(id).color);
    slot.append(knob);
    bindKnob(knob, id);
    stripCode.innerHTML = item.querySelector('pre')!.innerHTML;
    showValue(id);
  };
  const explain = (id: SwitchId) => tell(switchById(id).name, switchById(id).line, id);

  /* ---------------- 可以拖的數字 ---------------- */
  const dock = createDock($('.stage'), $('#game'), () => juice?.stage);
  const showValue = (id: SwitchId) => {
    const s = switchById(id);
    const value = board.value(id);
    for (const knob of $$(`[data-knob="${id}"]`)) {
      knob.querySelector('b')!.textContent = String(value);
      knob.style.setProperty('--at', `${((value - s.min) / (s.max - s.min)) * 100}%`);
      knob.setAttribute('aria-valuenow', String(value));
      knob.setAttribute('aria-valuetext', `${value} ${s.unit}`);
    }
    $(`[data-value="${id}"]`).textContent = `${value} ${s.unit}`;
    const inCode = String(s.per ? value / s.per : value);
    for (const v of $$(`[data-code="${id}"] var`)) v.textContent = inCode;
    const knob = slot.querySelector<HTMLElement>('.knob');
    if (knob?.dataset.knob === id) for (const v of stripCode.querySelectorAll('var')) v.textContent = inCode;
  };
  function bindKnob(knob: HTMLElement, id: SwitchId) {
    const s = switchById(id);
    let from = 0;
    /** 手在拖數字就沒空出拳，讓電腦打；遊戲不在眼前就搬過來 */
    const start = () => {
      leaveDemo();
      juice?.lend();
      dock.dock(knob);
      if (!slot.contains(knob)) explain(id);
    };
    const tune = (value: number) => {
      if (!board.is(id)) board.pick(id, true);
      board.tune(id, value);
    };
    onDrag(knob, {
      start: () => {
        start();
        from = board.value(id);
      },
      // 拖 220px 走完全程；數字太靠螢幕邊，就算拖到邊上到底
      move: (p) => {
        const dx = p.x - p.startX;
        const start = p.event.clientX - dx;
        const [end, space] = dx > 0 ? [s.max, innerWidth - 16 - start] : [s.min, start - 16];
        const left = Math.abs(end - from);
        const travel = Math.max(24, Math.min((220 * left) / (s.max - s.min), space));
        tune(from + Math.sign(dx) * Math.min(1, Math.abs(dx) / travel) * left);
      },
    });
    knob.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[event.key];
      const value = event.key === 'Home' ? s.min : event.key === 'End' ? s.max : step ? board.value(id) + step * s.step : null;
      if (value === null) return;
      event.preventDefault();
      event.stopPropagation();
      start();
      tune(value);
    });
  }
  for (const knob of $$('.menu .knob')) bindKnob(knob, knob.dataset.knob as SwitchId);

  /* ---------------- 按鍵與總開關 ---------------- */
  const keys = $$<HTMLButtonElement>('.key');
  const back = $<HTMLButtonElement>('.back');
  const full = () => board.count === ALL.length;
  const refresh = () => {
    const playing = juice?.mode === 'play';
    // 不管是箱子開的還是自己按的，湊滿十個就算開滿過
    if (playing && full()) finished = true;
    const next = playing ? board.gift() : undefined;
    for (const key of keys) {
      const id = key.dataset.id as SwitchId;
      key.setAttribute('aria-pressed', String(board.pressed(id)));
      key.classList.toggle('next', id === next);
    }
    const off = !board.power || board.count === 0;
    master.disabled = board.count === 0 && !finished;
    master.querySelector('b')!.textContent = off && !master.disabled ? '打開' : '全關';
    master.querySelector('small')!.textContent = master.disabled
      ? '什麼都沒開'
      : !off
        ? `現在開了 ${board.count} 個`
        : full() || board.count === 0
          ? '全部接回去'
          : `接回那 ${board.count} 個`;
    master.setAttribute('aria-label', off ? '打開' : '全部關掉');
    // 自己挑過之後箱子就不插手了，給一條回去的路
    back.hidden = !playing || !board.power || board.giving || full();
    back.textContent = finished ? '十個全開' : '回去開箱';
    paint();
  };
  board.onChange((id) => {
    if (id) showValue(id);
    refresh();
  });

  const press = (id: SwitchId) => {
    leaveDemo();
    const { name } = switchById(id);
    const gray = !board.power;
    board.pick(id);
    const turn = board.pressed(id);
    if (board.is('sound')) juice?.audio.key(turn);
    if (gray) tell(name, `只接回${name}，其他都還關著。`, id);
    else if (!turn) tell(name, '關掉了。打兩下，看少了什麼。', id);
    else {
      explain(id);
      opened(id);
    }
  };
  for (const key of keys) onPress(key, () => press(key.dataset.id as SwitchId));

  /** 十個一起回來，順便把分隔線交出去 */
  const fullOn = () => {
    board.only(ALL);
    juice?.audio.lever(true);
    splitter.hidden = false;
    juice?.prepareSplit();
    tell('全開', '灰的還在。拉開左邊黃色那塊，底下就是。');
  };
  const pull = () => {
    if (master.disabled) return;
    leaveDemo();
    if (board.power && board.count > 0) {
      juice?.audio.lever(false);
      board.setPower(false);
      offHits = 0;
      tell('全關', '同一場遊戲，規則一個數字都沒改。下面點哪一顆，就只接回哪一顆。');
    } else if (finished && (full() || board.count === 0)) fullOn();
    else {
      board.setPower(true);
      juice?.audio.lever(true);
      tell('打開', '接回去了，繼續打。');
    }
  };
  onPress(master, pull);
  onPress(back, () => {
    if (finished) return fullOn();
    board.resume(earned);
    juice?.audio.lever(true);
    tell('開箱', '有顏色的箱子又會掉下來了，打中它。');
  });

  /* 數字鍵 1～0 切開關，X 拉總開關 */
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable], dialog')) return;
    if (event.code === 'KeyX') pull();
    const digit = /^Digit(\d)$/.exec(event.code);
    if (digit) press(ALL[(Number(digit[1]) + 9) % 10]);
  });

  /* ---------------- 收據 ---------------- */
  type Row = { label: string; hits: number; kind?: 'free' | 'off' };
  const rows: Row[] = [{ label: '什麼都沒開', hits: 0 }];
  let journey = rows[0];
  const free: Row = { label: '十個全開', hits: 0, kind: 'free' };
  const dark: Row = { label: '全部關掉之後', hits: 0, kind: 'off' };
  const some: Row = { label: '自己挑幾個開', hits: 0 };
  /** 這一路上打開過的，去做完實驗還要接得回來 */
  const earned = new Set<SwitchId>();
  let total = 0;
  let finished = false;
  let offHits = 0;
  /** 只算人打的，電腦代打的不列入收據 */
  let streak = 0;
  let best = 0;
  const cups: string[] = [];

  const opened = (id: SwitchId) => {
    if (earned.has(id)) return;
    earned.add(id);
    const label = `＋${switchById(id).name}`;
    // 最後打開的那一個和「全開」是同一件事，寫成一行
    if (full()) {
      if (free.hits === 0) free.label = `${label}，十個全開`;
      return;
    }
    journey = { label, hits: 0 };
    rows.push(journey);
  };
  const lines = () => {
    const paid = [...rows, free, some, dark].filter((r) => r.hits > 0);
    return paid.length ? paid : [rows[0]];
  };
  const cupText = () => (cups.length ? `${cups.length} 杯` : '0 杯');
  let billStale = true;
  const printBill = () => {
    if (!billStale) return;
    billStale = false;
    $('.bill-rows').replaceChildren(
      ...lines().map((row) => {
        const li = document.createElement('li');
        if (row.kind) li.className = row.kind;
        const label = document.createElement('span');
        label.textContent = row.label;
        const count = document.createElement('b');
        count.textContent = `${row.hits} 下`;
        li.append(label, count);
        return li;
      }),
    );
    $('[data-bill="hits"]').textContent = `${total} 下`;
    $('[data-bill="best"]').textContent = String(best);
    $('[data-bill="cups"]').textContent = cupText();
    $<HTMLButtonElement>('.take').disabled = total === 0;
  };
  const stamp = () => new Date().toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short', hour12: false });
  $('.bill-time').textContent = stamp();

  $('.take').addEventListener('click', async () => {
    const { drawBill } = await import('./_bill');
    await document.fonts.load('40px "Dela Gothic One"', '現打果汁').catch(() => {});
    const canvas = drawBill({ time: stamp(), rows: lines(), total, best, cups, juice: FLAVORS[board.value('color') - 1].juice });
    const result = await shareCanvas(canvas, { name: 'juice.png', text: `我打了 ${total} 下灰方塊`, url: location.href });
    $('.take-note').textContent = { shared: '', copied: '已複製', downloaded: '存成圖片了', cancelled: '', failed: '這個瀏覽器存不了圖' }[result];
  });

  /* ---------------- 遊戲裡發生的事 ---------------- */
  const onEvent = (event: GameEvent, human: boolean) => {
    if (!human || event.type === 'miss') streak = 0;
    if (!human) return;
    coach(event);
    if (event.type === 'cup') {
      cups.push(fullness(event.fill));
      billStale = true;
    }
    if (event.type !== 'hit') return;
    total++;
    best = Math.max(best, ++streak);
    billStale = true;
    const row = !board.power ? dark : full() ? free : board.giving ? journey : some;
    row.hits++;
    if (trial && ++trial.hits === 10) $('.strip-line').textContent = trial.line;
    if (row === free && free.hits === 24) {
      tell('十個', `都開了。這之後你又打了 ${free.hits} 下，沒有人叫你打。現在，把它們全部關掉。`);
      master.classList.add('call');
    }
    if (!board.power && ++offHits === 10) {
      tell('全關', '還想打嗎？');
      master.classList.add('call');
    }
  };

  /* ---------------- 抓不到節奏的人 ---------------- */
  /** 最近五箱有沒有打到 */
  let recent: boolean[] = [];
  let early = 0;
  let late = 0;
  let punches = 0;
  let coaching = false;
  const coach = (event: GameEvent) => {
    if (event.type === 'swing') {
      punches++;
      if (event.off === 'early') early++;
      else if (event.off === 'late') late++;
    }
    if (event.type !== 'hit' && event.type !== 'miss') return;
    recent = [...recent, event.type === 'hit'].slice(-5);
    const forget = () => {
      recent = [];
      early = late = punches = 0;
    };
    if (coaching && recent.slice(-3).filter(Boolean).length === 3) {
      coaching = false;
      forget();
      if (board.gift()) tell('對', '就是這樣。再打中幾個，會掉下來一個有顏色的。');
      return;
    }
    if (recent.filter((hit) => !hit).length < 3) return;
    // 自己挑開關、或全關的時候，那一行字在講別的事
    if (board.gift()) {
      const spot = board.is('color') ? '拳頭前面' : '虛線框';
      const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
      if (punches === 0) tell('換你打', `箱子掉進${spot}的那一刻，${touch ? '點一下畫面' : '按一下空白鍵'}。`);
      else if (punches > recent.length * 1.8) tell('慢慢來', `一直按反而打不到，揮空的手要收回來才能再打。等它掉進${spot}，打一下就好。`);
      else if (late > early) tell('太晚了', `早一點點，碰到${spot}就可以按了。`);
      else tell('太早了', `等它掉進${spot}再按。`);
      coaching = true;
    }
    forget();
  };

  /* ---------------- 還沒有人碰的時候，它自己演一遍 ---------------- */
  const hello = $('.hello');
  const claim = $('#claim');
  const say = (...words: string[]) => {
    if (claim.textContent === words.join('')) return;
    claim.replaceChildren(...words.map((word) => Object.assign(document.createElement('span'), { textContent: word })));
  };
  const idle = () => tell('開關', '下面十個，現在全關著。打中有顏色的箱子，就會打開一個。');
  let demoStep = 0;
  const demo = () => {
    if (!juice || juice.mode !== 'demo') return;
    // 先無聊兩小節，之後每半小節開一個，全開再演四小節
    const step = Math.floor((juice.core.tick - 64) / 64) - 3;
    if (step === demoStep) return;
    demoStep = step;
    if (step > 0 && step <= ALL.length) {
      const { id, name, line } = SWITCHES[step - 1];
      board.set(id, true);
      tell(name, line);
    }
    if (step === ALL.length + 2) tell('一樣的遊戲', '規則一行都沒改，只是十個開關都打開了。');
    if (step > ALL.length + 10) {
      board.resume();
      juice.replay();
      demoStep = 0;
      idle();
    }
    if (board.count >= 5) say('沒那麼', '無聊的', '遊戲。');
    else say('很無聊的', '遊戲。');
  };
  const leaveDemo = () => {
    if (juice?.mode === 'demo') juice.takeOver();
  };
  const onStart = () => {
    board.resume();
    hello.hidden = true;
    $('.strip-line').ariaLive = 'polite';
    tell('開關', '三拳之後會掉下來一個有顏色的箱子。打中它。');
    refresh();
  };

  /* ---------------- 分隔線 ---------------- */
  const splitter = $('.split');
  const setSplit = (ratio: number) => {
    const clean = ratio < 0.03 ? 0 : Math.min(1, ratio);
    juice?.setSplit(clean);
    splitter.style.left = `${clean * 100}%`;
    splitter.classList.toggle('closed', clean === 0);
    splitter.setAttribute('aria-valuenow', String(Math.round(clean * 100)));
    if (clean > 0.15 && !compared) {
      compared = true;
      tell('對照', '左邊右邊是同一拳、同一個箱子、同一刻。你按一下，兩邊一起動。');
    }
  };
  let compared = false;
  splitter.classList.add('closed');
  onDrag(splitter, {
    move: (p) => {
      const rect = $('.stage').getBoundingClientRect();
      setSplit((p.event.clientX - rect.left) / rect.width);
    },
    end: () => splitter.blur(),
  });
  splitter.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 0.05, ArrowLeft: -0.05 }[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    setSplit((juice?.split ?? 0) + step + (juice?.split === 0 && step > 0 ? 0.1 : 0));
  });

  /* ---------------- 只開幾個 ---------------- */
  const only = (ids: SwitchId[], name: string, line: string, id?: SwitchId, after?: string) => {
    leaveDemo();
    dock.undock();
    board.only(ids);
    tell(name, line, id);
    if (after) trial = { hits: 0, line: after };
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  for (const button of $$('[data-solo]')) {
    const id = button.dataset.solo as SwitchId;
    onPress(button, () => only([id], switchById(id).name, `只開了${switchById(id).name}，其他九個都關著。`, id));
  }
  onPress($('[data-try="color"]'), () => only(['color'], '上色', '很漂亮吧。打十下看看。', 'color', '十下了。還想打嗎？'));
  onPress($('[data-try="gray"]'), () => only(ALL.filter((id) => id !== 'color'), '沒上色', '灰的。打十下看看。', undefined, '十下了，而且你還在打。'));

  /* ---------------- 開店 ---------------- */
  mountMuteButton($<HTMLButtonElement>('.mute'));
  for (const id of ALL) showValue(id);
  refresh();

  const badge = $('.auto');
  const boot = async () => {
    const [{ createJuice }] = await Promise.all([
      import('@/lib/games/phaser/games/demo'),
      document.fonts.load('40px "Dela Gothic One"', '現打果汁0').catch(() => {}),
      document.fonts.load('900 40px "Juice Black"', '頓格').catch(() => {}),
    ]);
    juice = createJuice($('#game'), board, {
      onEvent,
      onStart,
      onOpen: (id) => {
        explain(id);
        opened(id);
      },
      onFrame: () => {
        demo();
        printBill();
        const helping = juice!.auto && (juice!.mode === 'play' || board.is('color'));
        if (badge.hidden === helping) badge.hidden = !helping;
      },
    });
    debug({ juice, board, sound, skip: juice.skip });
  };
  boot();
}
