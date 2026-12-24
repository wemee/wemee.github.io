/** 第 4 課的接線：抓水龍頭、抓鴨子、兩題考試、水聲。算在 ftc.ts，畫在 ftc.draw.ts */
import { reducedMotion, sound } from '@/lib/kit';
import { createPaper, quiz, reveal, revealed } from '@/lib/math/paper';
import { CAP, DT, FLOW, FLOW_EXAM, LEVEL_EXAM, Tank, score, slip, type Driver, type Exam } from './ftc';
import { drawFtc, poseOf, rigOf, yOf, type FtcLook, type Rig } from './ftc.draw';

type Voice = ReturnType<typeof sound.noise>;

/**
 * 沒人碰的時候水龍頭自己開開關關。水只在缸底附近上下：不管手什麼時候接過去，
 * 往上推到底都還有兩秒以上可以漲（ftc.test.ts 守著），不會才剛抓住就滿了。
 */
export const idle = (t: number): number => 0.92 * Math.sin(1.7 * t) + 0.35 * Math.sin(2.5 * t + 0.3);

/** 先跑過幾秒：打開頁面、回到「隨便玩」的時候，紙上就有畫好的線，水龍頭也正開著 */
const HEAD = 8;
export function warm(): Tank {
  const tank = new Tank(0.6);
  while (tank.time < HEAD) tank.valve(idle(tank.time));
  return tank;
}

export function mountFtc(stage: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => stage.querySelector<T>(q)!;
  const margin = stage.closest('[data-sheet]')!.querySelector<HTMLElement>('[data-margin]')!;
  const test = quiz();
  const look: FtcLook = { tank: warm(), exam: null, clock: HEAD, graded: null, mark: 0 };
  let r: Rig;
  /** 誰在帶、手想去哪（公升／秒，或公升） */
  let driver: Driver | null = null;
  let want = 0;

  const paper = createPaper(stage, {
    label: '兩條記錄紙。上面的筆跟著水龍頭的把手，下面的筆跟著浮在玻璃缸裡的黃色小鴨',
    view: ({ w, h }) => ({ x: [0, w], y: [-h, 0], free: true }),
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    draw(p) {
      const box = margin.getBoundingClientRect();
      r = rigOf(p.w, p.h, p.w < 700 || box.width > p.w * 0.6 ? 0 : box.width);
      drawFtc(p, r, look);
      const { flow, level } = poseOf(look);
      valve.at = p.inv([r.tank, yOf.flow(r, flow)]);
      duck.at = p.inv([r.tank, yOf.level(r, level) - belly()]);
    },
  });

  /* ---------------------------------------------- 時間：手握著才走 */

  /** 手抓在鴨子身上，不是水線上 */
  const belly = () => (r.small ? 8 : 12);
  let going = false;
  /** 水龍頭開過、又關上之後過了幾秒 */
  let closed = 0;
  let opened = false;
  /** 手一直往上推，可是缸已經滿了多久 */
  let brim = 0;
  const used = { valve: 0, duck: 0 };

  function tick(dt: number): boolean {
    const { tank, exam } = look;
    if (!driver) return false;
    if (exam && tank.time >= exam.seconds) {
      finish(exam);
      return false;
    }
    if (driver === 'valve') tank.valve(want);
    else tank.duck(want);
    look.clock += dt;
    water();
    used[driver] += dt;
    if (Math.abs(tank.flow) > 0.5) opened = true;
    closed = opened && driver === 'valve' && Math.abs(tank.flow) < 0.06 ? closed + dt : 0;
    if (used.valve > 1.6) reveal('valve');
    if (closed > 0.7) reveal('stop');
    if (used.duck > 1.8) reveal('duck');
    if (!exam) full();
    return true;
  }
  function go(): void {
    if (going) return;
    going = true;
    paper.play((dt) => {
      if (tick(dt)) return;
      going = false;
      hush();
      return false;
    });
  }
  /**
   * who 放手了。換手的時候，瀏覽器會先讓新的抓住、再告訴舊的「焦點走了」，
   * 所以只有正在帶的那一個說放手才算數。
   */
  const letGo = (who = driver) => {
    if (!driver || who !== driver) return;
    driver = null;
    const [other, name] = who === 'valve' ? [used.duck, '鴨子'] : [used.valve, '把手'];
    // 這一邊看懂了、另一邊還沒碰過，就叫他換手
    tell(`手放開，時間就停。${!look.exam && !other && used[who] > 1.6 ? `換抓${name}看看` : '再抓住接著跑'}`);
    paper.redraw();
  };

  /** 滿了、空了，水龍頭自己關 */
  function full(): void {
    const { level } = look.tank;
    const top = level > CAP - 0.06 && want > 0.2 && driver === 'valve';
    brim = top ? brim + DT : 0;
    if (top) tell(brim < 2 ? '滿了，自己關起來。馬桶水箱也是這樣' : '滿了就推不上去。往下推，放掉一點');
    else if (level < 0.06 && want < -0.2 && driver === 'valve') tell('沒水可以放了，往上推');
    else if (driver === 'duck' && Math.abs(look.tank.flow) >= FLOW - 0.01) tell('鴨子跑太快，水龍頭開到底也跟不上');
    else tell('');
  }

  const said = $('[data-said]');
  /** aside 只給報讀軟體聽：已經畫在紙上的分數 */
  const tell = (text: string, aside = '') => {
    if (said.textContent === text + aside) return;
    const more = document.createElement('span');
    more.className = 'sr';
    more.textContent = aside;
    said.replaceChildren(text, more);
  };

  /* ---------------------------------------------- 水聲：開越大越響，越滿音越高 */

  let hiss: Voice | null = null;
  let drip = 0;
  function water(): void {
    const { flow, level } = look.tank;
    const pitch = flow >= 0 ? 420 * 2 ** (level * 0.36) : 260;
    hiss ??= sound.noise({ hold: Infinity, gain: 0.0002, attack: 0.05, filter: { type: 'bandpass', freq: pitch, q: 1.1 } });
    hiss.volume(Math.abs(flow) < 0.03 ? 0.0002 : 0.05 + 0.16 * Math.abs(flow / FLOW), 0.08);
    hiss.glide(pitch, 0.1);
    drip -= DT * Math.max(flow, 0);
    if (drip > 0) return;
    drip = 0.05 + Math.random() * 0.09;
    if (flow > 0.05) sound.tone({ id: 'plop', freq: pitch * (1.1 + Math.random() * 0.5), to: pitch * 2.1, attack: 0.002, release: 0.05, gain: 0.05 });
  }
  function hush(): void {
    hiss?.stop(0.15);
    hiss = null;
  }
  const quack = () => {
    sound.tone({ freq: 760, to: 1180, type: 'triangle', attack: 0.01, release: 0.09, gain: 0.2, id: 'q1' });
    sound.tone({ freq: 1180, to: 700, type: 'triangle', attack: 0.01, release: 0.11, gain: 0.16, delay: 0.09, id: 'q2' });
  };

  /* ---------------------------------------------- 兩個可以抓的 */

  const grab = (who: Driver) => {
    driver = who;
    tell('');
    go();
  };
  const reading = () => `水龍頭每秒 ${look.tank.flow.toFixed(2)} 公升，缸裡 ${look.tank.level.toFixed(2)} 公升`;
  const flowAt = (y: number) => (r.zero + y) / r.unit;
  const levelAt = (y: number) => (r.floor + y - belly()) / r.unit;

  const valve = paper.grip({
    at: [0, 0],
    label: '水龍頭的把手，往上開大、往下放水。方向鍵動一下就開始跑，空白鍵停',
    sound: false,
    start() {
      // 考完的那隻手要先放開，再按一次才是重考
      if (look.graded) enter(look.exam);
      want = look.tank.flow;
      sound.click({ freq: 700, gain: 0.16 });
      grab('valve');
    },
    move(at) {
      want = Math.min(Math.max(flowAt(at[1]), -FLOW), FLOW);
      // 靠近「關」就卡一下，不然手很難剛好停在 0。手機的尺小，至少留 5px
      if (Math.abs(want) < Math.max(0.07, 5 / r.unit)) want = 0;
    },
    end: () => letGo('valve'),
    say: reading,
  });
  const duck = paper.grip({
    at: [0, 0],
    label: '黃色小鴨，拉高拉低。方向鍵動一下就開始跑，空白鍵停',
    sound: false,
    start() {
      if (look.graded) enter(look.exam);
      want = look.tank.level;
      quack();
      grab('duck');
    },
    move(at) {
      want = Math.min(Math.max(levelAt(at[1]), 0), CAP);
    },
    end: () => letGo('duck'),
    say: reading,
  });
  for (const g of [valve, duck]) {
    const who: Driver = g === valve ? 'valve' : 'duck';
    g.el.classList.add('bare');
    g.el.addEventListener('blur', () => letGo(who));
    // 用鍵盤玩的人：方向鍵一格一格推，時間自己走；空白鍵停一下、再走
    const [low, high, notch] = g === valve ? [-FLOW, FLOW, 0.2] : [0, CAP, 0.3];
    g.el.addEventListener('keydown', (e) => {
      const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, ' ': 0, Enter: 0 }[e.key];
      if (dir === undefined) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      paper.touch();
      // 考完還在連按方向鍵是一定的，所以只有空白鍵會翻新的一張
      if (look.graded) return dir || e.repeat ? undefined : enter(look.exam);
      if (!dir && driver) return letGo();
      if (driver !== who) {
        want = g === valve ? look.tank.flow : look.tank.level;
        grab(who);
      }
      want = Math.min(Math.max(Math.round((want + dir * notch * (e.shiftKey ? 3 : 1)) * 10) / 10, low), high);
    }, { capture: true });
  }

  /* ---------------------------------------------- 考試 */

  const buttons = [...stage.querySelectorAll<HTMLButtonElement>('[data-mode]')];
  const names = buttons.map((b) => b.textContent);
  /** 考完，正在考的那個按鈕改成「重考」 */
  const label = () => buttons.forEach((b, i) => (b.textContent = look.graded && b.dataset.mode === look.exam?.driver ? '重考' : names[i]));
  function enter(exam: Exam | null): void {
    paper.touch();
    driver = null;
    look.exam = exam;
    look.graded = null;
    look.mark = 0;
    look.tank = exam ? new Tank(exam.start) : warm();
    // 章是蓋在上一張紙上的
    stage.querySelector('.stage-stamp')?.remove();
    label();
    valve.show(exam?.driver !== 'duck');
    duck.show(exam?.driver !== 'valve');
    stage.dataset.exam = exam?.driver ?? '';
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === (exam?.driver ?? 'free'))));
    tell(!exam ? '抓把手，或抓鴨子' : exam.driver === 'valve' ? '只能動水龍頭。讓鴨子走在黃色的路上' : '只能動鴨子。讓水龍頭走在黃色的路上');
    paper.redraw();
  }
  buttons.forEach((b) => b.addEventListener('click', () => enter(b.dataset.mode === 'valve' ? LEVEL_EXAM : b.dataset.mode === 'duck' ? FLOW_EXAM : null)));

  function finish(exam: Exam): void {
    driver = null;
    const off = score(look.tank, exam);
    const passed = off <= exam.pass;
    const mine = {
      passed,
      score: passed ? `平均只差 ${off.toFixed(2)}，過關` : `平均差 ${(Math.ceil(off * 100) / 100).toFixed(2)}，要 ${exam.pass} 以內`,
      slip: slip(look.tank, exam),
    };
    look.graded = mine;
    label();
    // 整題縮進來看，錯的地方才不會已經捲走
    void paper.tween(900, (k) => look.graded === mine && (look.mark = k));
    if (!passed) {
      tell(mine.slip.text, `。${mine.score}`);
      return test.say(`${mine.score}。${mine.slip.text}`);
    }
    const valve = exam.driver === 'valve';
    test.check(valve ? 0 : 1);
    tell(test.passed ? '兩題都過了' : valve ? '換考鴨子' : '換考水龍頭', `。${mine.score}`);
    quack();
  }

  /* ---------------------------------------------- 沒人碰的時候 */

  if (!reducedMotion()) paper.attract((t) => {
    while (look.tank.time < HEAD + t) look.tank.valve(idle(look.tank.time));
    look.clock = HEAD + t;
    paper.redraw();
  });
  paper.onTouch(() => tell(''));
  // 切到別的分頁、按 Esc：手當作放開了
  addEventListener('pagehide', hush);
  document.addEventListener('visibilitychange', () => document.hidden && letGo());

  return { look, paper, enter, quiz: test, revealed, rig: () => r, LEVEL_EXAM, FLOW_EXAM };
}
