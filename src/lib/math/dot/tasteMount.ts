/** 第一幕的接線：拖箭頭、推三角板、拉到一樣遠、三題挑戰。規則在 taste.ts，畫面在 tasteDraw.ts */
import { createSpring, ease, onDrag, reducedMotion, sound } from '@/lib/kit';
import { createPaper, quiz, reveal, revealed, sfx, type Grip, type Paper, type Pt } from '../paper';
import { OPENING, POP, SHORT, handleAt, longest, plateOf, roomy, slotOf, tastePad, tasteView, type Box, type TasteState } from './layout';
import { FOODS, WATER, createStretch, degrees, long, placed, ranking, shadow, square } from './taste';
import { createSeats } from './seats';
import { drawSum, drawTaste, drawTitle } from './tasteDraw';

const at = (id: string) => FOODS.findIndex((f) => f.id === id);
const TOFU = at('tofu');
const EGG = at('egg');
/** 名次越後面音越低，推進去像音樂盒 */
const NOTES = ['E6', 'D6', 'B5', 'A5', 'G5', 'E5', 'D5', 'B4', 'A4', 'G4', 'E4', 'D4', 'B3', 'A3', 'G3', 'E3'];

const ting = () => {
  sound.tone({ freq: 2093, release: 0.9, gain: 0.12, id: 'glass' });
  sound.tone({ freq: 5274, release: 0.35, gain: 0.04, id: 'glass2' });
};
const round = (v: number) => Math.round(v * 20) / 20;

export function mountTaste(stage: HTMLElement) {
  const test = quiz();
  const button = stage.querySelector<HTMLButtonElement>('[data-do="ring"]')!;
  const springs = FOODS.map(() => createSpring({ value: 1, hz: 4.2, damping: 0.42 }));
  const s: TasteState = { tip: OPENING, pull: 0, edge: 0, focus: TOFU, size: springs.map((x) => x.value), buttons: [], grab: null };
  /** 三角板頂著第幾名 */
  let depth = 1;
  /** 正被手推著：邊在哪由手決定，不吸到盤子上 */
  let pushing = false;
  /** 點過的那一盤，箭頭怎麼轉都只說它 */
  let picked: number | null = null;
  /** 那一盤的題目做完了，下次抓箭頭就放掉它 */
  let done = false;
  /** 箭頭剛好和臭豆腐垂直 */
  let flat = false;
  let tossing: (() => void) | null = null;
  let first = -1;
  /** 三角板離該在的地方還差多少，抓箭頭時從深處退回來用 */
  let behind = 0;

  const reach = (i: number) => shadow(s.tip, placed(FOODS[i].at, s.pull));

  const seats = createSeats();
  let painted = 0;

  const room = () => ({ w: stage.clientWidth, h: stage.clientHeight });
  const paper: Paper = createPaper(stage, {
    grid: 'square',
    view: tasteView,
    pad: tastePad(room()),
    label: '一張口味地圖：橫的是甜到鹹，直的是清爽到重口味，十五盤小吃散在上面，正中間是一杯白開水。一枝箭頭從白開水出發，一把三角板垂直頂著它',
    draw(p) {
      const left = leftOf();
      const now = performance.now();
      const slow = seats.step(p, s, left, reducedMotion() ? Infinity : Math.min((now - painted) / 1000, 0.05));
      painted = now;
      if (slow) paper.redraw();
      handle.at = handleAt(p, s);
      drawTaste(p, s, left);
      drawTitle(p, s, left);
      drawSum(p, s, left);
    },
  });
  /** 紙邊蓋掉左邊多少 px */
  const leftOf = () => {
    const margin = stage.closest('[data-sheet]')?.querySelector('[data-margin]')?.getBoundingClientRect();
    const own = stage.getBoundingClientRect();
    return margin && margin.width < own.width * 0.6 ? margin.right - own.left : 0;
  };

  /** 疊在圖上的按鈕在哪。還沒出現的也算，免得它一出現大家才跳開 */
  const survey = () => {
    const own = stage.getBoundingClientRect();
    s.buttons = [...stage.querySelectorAll('button:not(.paper-grip)')].map((el): Box => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return { x: left - own.left, y: top - own.top, w: width, h: height };
    });
  };
  survey();

  /* ---------------------------------------------- 彈一下 */

  const wake = () => {
    if (tossing) return paper.redraw();
    tossing = paper.play((dt) => {
      let busy = false;
      springs.forEach((spring, i) => {
        spring.target = i === s.focus && i !== WATER ? POP : 1;
        spring.update(dt);
        if (Math.abs(spring.value - spring.target) > 0.002 || Math.abs(spring.velocity) > 0.02) busy = true;
        else spring.value = spring.target;
      });
      s.size = springs.map((x) => x.value);
      if (busy) return;
      tossing = null;
      return false;
    });
  };
  const hop = (i: number, how = 5) => {
    if (!reducedMotion()) springs[i].kick(how);
    wake();
  };

  /* ---------------------------------------------- 三角板跟上來 */

  const square90 = () => paper.touched && Math.abs(degrees(s.tip, FOODS[TOFU].at) - 90) < 0.01;

  /** 箭頭或盤子動了：三角板沿著箭頭滑，頂住第 depth 名 */
  function settle(): void {
    const order = ranking(s.tip, s.pull);
    depth = Math.min(Math.max(depth, 1), order.length);
    const now = order[depth - 1];
    if (!pushing) s.edge = reach(now) + behind;
    // 剛好垂直就改說臭豆腐：影子縮成一點、0 分，這時候才看得到
    const was = flat;
    flat = depth === 1 && !pushing && square90();
    s.focus = picked ?? (flat ? TOFU : now);
    if (now !== first || flat !== was) {
      first = now;
      if (paper.touched) sfx.snap();
      hop(flat ? s.focus : now);
    }
    handle.put(handleAt(paper, s));
    paper.redraw();
  }

  /** 手推著三角板：碰到幾盤就是第幾名 */
  function push(edge: number): void {
    const order = ranking(s.tip, s.pull);
    const far = reach(order[0]);
    const near = reach(order[order.length - 1]);
    s.edge = Math.min(Math.max(edge, near - 0.15), far + 0.5);
    const count = Math.max(order.filter((i) => reach(i) >= s.edge - 1e-6).length, 1);
    if (count !== depth) {
      const deeper = count > depth;
      depth = count;
      first = order[count - 1];
      if (deeper) {
        if (first === WATER) ting();
        else sound.pluck(NOTES[count - 1], { gain: 0.3 });
        if (count >= 3) reveal('push');
      } else sfx.tap();
      s.focus = first;
      picked = null;
      hop(first, deeper ? 6 : 2);
    }
    paper.redraw();
  }

  /** 放手：退回去，剛好頂著最後碰到的那一盤 */
  function release(): void {
    pushing = false;
    s.grab = null;
    const from = s.edge;
    const to = reach(ranking(s.tip, s.pull)[depth - 1]);
    if (Math.abs(from - to) > 0.02) sfx.snap();
    void paper.tween(160, (k) => {
      if (pushing) return;
      s.edge = from + (to - from) * k;
      handle.put(handleAt(paper, s));
    }, { ease: ease.outCubic });
  }

  /** 抓起箭頭：三角板退到最外面，重新等第一個碰到的 */
  function retreat(): void {
    if (done) picked = null;
    done = false;
    if (depth === 1) return;
    depth = 1;
    const gap = s.edge - reach(ranking(s.tip, s.pull)[0]);
    void paper.tween(260, (k) => {
      behind = gap * (1 - k);
      if (!pushing) settle();
    }, { ease: ease.outCubic });
  }

  /* ---------------------------------------------- 箭頭 */

  /** 箭頭該有多長 */
  let wish = long(s.tip);
  /** 手拉出來的長度。站到圓上時箭頭自己縮進圓裡，放回原位再長回來 */
  let home = wish;
  let held = false;
  /** 手指真正的位置：箭頭到底了，手還可以繼續往外 */
  let hand = s.tip;
  let pulled = createStretch(s.tip);
  /** 這一次抓著箭頭，算不算拉長或縮短 */
  let stretched = false;
  const stretch = (size = wish) => {
    const k = size / long(s.tip);
    tip.put([s.tip[0] * k, s.tip[1] * k]);
    s.tip = tip.at;
  };
  const tip = paper.grip({
    at: s.tip,
    label: '箭頭的尖端：我現在想吃的',
    part: 'a',
    step: 0.1,
    lock: ([x, y]) => {
      hand = [x, y];
      const r = Math.hypot(x, y) || 1;
      const k = Math.min(Math.max(r, SHORT), longest(paper, s.pull)) / r;
      const p: Pt = [x * k, y * k];
      if (!paper.touched) return p;
      // 快要和臭豆腐垂直的時候，三角板會卡一下。方向鍵一步很小，卡太緊會走不出來
      const tofu = FOODS[TOFU].at;
      return Math.abs(degrees(p, tofu) - 90) < (held ? 2.2 : 0.8) ? square(p, tofu) : p;
    },
    say: () => `第一名${FOODS[ranking(s.tip, s.pull)[0]].name}${flat ? '，和臭豆腐垂直，臭豆腐 0 分' : ''}`,
    start: () => {
      held = true;
      pulled.grab(s.tip);
      retreat();
    },
    move: (p) => {
      if (!held) pulled.grab(s.tip);
      stretched = pulled.move(hand);
      s.tip = p;
      settle();
      // 分數正在變的當下就寫出來。第一次放手之前先不要，一次只說一件事
      if (stretched && revealed('first')) reveal('long');
    },
    end: (p) => {
      // 方向鍵不會經過 start
      if (!held) retreat();
      if (Math.abs(degrees(p, FOODS[TOFU].at) - 90) > 0.01) tip.put([round(p[0]), round(p[1])]);
      s.tip = tip.at;
      wish = home = long(s.tip);
      settle();
      reveal('first');
      if (stretched) reveal('long');
      stretched = false;
      button.hidden = false;
      held = false;
      judge();
    },
  });

  /* ---------------------------------------------- 三角板 */

  /** 抓起來的那一刻，邊和手各在哪 */
  let from: { edge: number; at: Pt } = { edge: 0, at: [0, 0] };
  /** 手的位置 → 邊推到哪 */
  const edgeOf = (p: Pt) => from.edge + shadow(s.tip, p) - shadow(s.tip, from.at);
  const grab = () => {
    pushing = true;
    behind = 0;
    from = { edge: s.edge, at: handle.at };
    s.grab = slotOf(paper, s, handle.at);
  };
  let byHand = false;
  const handle: Grip = paper.grip({
    at: handleAt(paper, s),
    label: '三角板：沿著箭頭往裡推，依序碰到每一盤',
    sound: false,
    step: 0.4,
    say: () => `碰到第 ${depth} 名，${FOODS[s.focus].name}`,
    start: () => {
      byHand = true;
      grab();
      picked = null;
      sfx.tap();
    },
    move: (p) => {
      if (byHand) {
        push(edgeOf(p));
        handle.at = handleAt(paper, s);
        return;
      }
      // 方向鍵：往裡一下就多碰一盤
      const order = ranking(s.tip, s.pull);
      const inward = shadow(s.tip, p) < shadow(s.tip, handleAt(paper, s));
      const next = Math.min(Math.max(depth + (inward ? 1 : -1), 1), order.length);
      push(reach(order[next - 1]));
      handle.at = handleAt(paper, s);
    },
    end: () => {
      byHand = false;
      release();
    },
  });

  /* ---------------------------------------------- 三角板的身體也能推；點一盤就只看那一盤 */

  const dish = (x: number, y: number): number | null => {
    const r = plateOf(paper) * paper.ux;
    let best: number | null = null;
    let near = Math.max(r * 1.15, 22);
    FOODS.forEach((f, i) => {
      const [fx, fy] = paper.px(placed(f.at, s.pull));
      const d = Math.hypot(fx - x, fy - y);
      if (d < near) [best, near] = [i, d];
    });
    return best;
  };
  const pick = (i: number) => {
    paper.touch();
    picked = picked === i ? null : i;
    sfx.tap();
    settle();
    hop(s.focus, 4);
  };
  const far = (p: Pt, x: number, y: number) => {
    const [gx, gy] = paper.px(p);
    return Math.hypot(gx - x, gy - y) > 42;
  };
  let slid = 0;
  let caughtAt = 0;
  const point = (e: PointerEvent) => {
    const box = paper.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  onDrag(paper.canvas, {
    point,
    start: ({ x, y }) => {
      if (!far(tip.at, x, y) || !far(handle.at, x, y)) return false;
      const p = paper.inv([x, y]);
      const out = shadow(s.tip, p) - s.edge - plateOf(paper);
      const aside = Math.abs(p[0] * s.tip[1] - p[1] * s.tip[0]) / long(s.tip);
      // 等腰直角三角形：離邊越遠越窄
      if (out < 0 || out + aside > 5) return false;
      paper.touch();
      grab();
      slid = 0;
    },
    move: ({ dx, dy }) => {
      slid += Math.hypot(dx, dy);
      push(s.edge + (dx * s.tip[0] - dy * s.tip[1]) / long(s.tip) / paper.ux);
      handle.put(handleAt(paper, s));
      sfx.scratch(Math.hypot(dx, dy) / 14);
    },
    end: ({ x, y }) => {
      caughtAt = performance.now();
      if (slid < 6) {
        pushing = false;
        s.grab = null;
        const i = dish(x, y);
        if (i !== null) return pick(i);
        return settle();
      }
      release();
    },
  });
  // 先攔下來：點盤子不要順便點到底下的線
  stage.addEventListener('click', (e) => {
    if (e.target !== paper.canvas) return;
    if (performance.now() - caughtAt < 80) return e.stopPropagation();
    const { x, y } = point(e as PointerEvent);
    const i = dish(x, y);
    if (i === null) return;
    e.stopPropagation();
    pick(i);
  }, true);
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.target !== paper.canvas) return;
    const { x, y } = point(e);
    if (dish(x, y) !== null) paper.canvas.style.cursor = 'pointer';
  });

  /* ---------------------------------------------- 拉到一樣遠 */

  let ring = false;
  function gather(on: boolean): void {
    ring = on;
    picked = null;
    depth = 1;
    button.textContent = on ? '放回原位' : '拉到一樣遠';
    survey();
    paper.touch();
    const from = s.pull;
    const size = long(s.tip);
    wish = on ? Math.min(home, roomy(paper)) : home;
    sound.sweep(on ? 260 : 620, on ? 620 : 260, 0.45, { gain: 0.08 });
    void paper.tween(780, (k) => {
      if (ring !== on) return;
      s.pull = from + ((on ? 1 : 0) - from) * k;
      stretch(size + (wish - size) * k);
      settle();
    }).then(() => {
      if (ring !== on) return;
      // 箭頭自己縮的不算手拉的
      pulled = createStretch(s.tip);
      if (on) reveal('ring');
      judge();
    });
  }
  button.addEventListener('click', () => gather(!ring));

  /* ---------------------------------------------- 挑戰 */

  let missed = 0;
  function judge(): void {
    const order = ranking(s.tip, s.pull);
    const facing = degrees(s.tip, FOODS[EGG].at);
    if (order[0] === TOFU) test.check(0);
    if (square90()) {
      // 正在看別盤也換過來：打勾的時候，圖上一定要有那個 0
      if (s.focus !== TOFU) {
        picked = TOFU;
        settle();
        hop(TOFU);
      }
      picked = TOFU;
      done = true;
      test.check(1);
    }
    if (order[0] === EGG) return test.check(2);
    if (facing < 14 && s.pull < 0.5) {
      missed++;
      test.say(missed < 2 ? `都指著茶葉蛋了，三角板還是先碰到${FOODS[order[0]].name}。` : '它離中間太近，轉到哪裡都有別人擋在外面。除非大家站得一樣遠。');
    }
  }

  // 沒人碰的時候自己轉，三角板就沿著整堆小吃滾
  paper.attract((t) => {
    const a = 0.98 - t * 0.42;
    s.tip = [Math.cos(a) * wish, Math.sin(a) * wish];
    tip.put(s.tip);
    s.tip = tip.at;
    settle();
  }, 0.6);
  settle();
  paper.onTouch(() => {
    tip.put([round(s.tip[0]), round(s.tip[1])]);
    s.tip = tip.at;
    wish = home = long(s.tip);
    settle();
  });

  addEventListener('resize', () => {
    paper.pad = tastePad(room());
    seats.reset();
    survey();
    paper.refit();
    stretch();
    settle();
  });
  // 手寫字體後來才載好，按鈕會變寬
  void document.fonts?.ready.then(survey);

  return {
    paper,
    state: s,
    aim(x: number, y: number) {
      paper.touch();
      tip.put([x, y]);
      s.tip = tip.at;
      wish = home = long(s.tip);
      settle();
      judge();
    },
    gather,
    win() {
      this.aim(2.2, 1.9);
      this.aim(-1.75, 1.5);
      gather(true);
      setTimeout(() => this.aim(2.4, -0.8), 900);
    },
  };
}
