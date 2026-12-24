/** 第 4 課的接線：抓水龍頭、抓鴨子、兩題考試、水聲。算在 ftc.ts，畫在 ftc.draw.ts */
import { reducedMotion, sound } from '@/lib/kit';
import { createPaper, quiz, reveal, revealed } from '@/lib/math/paper';
import { CAP, DT, FLOW, FLOW_EXAM, LEVEL_EXAM, Tank, score, type Driver, type Exam } from './ftc';
import { drawFtc, rigOf, yOf, type FtcLook, type Rig } from './ftc.draw';

type Voice = ReturnType<typeof sound.noise>;

/** 沒人碰的時候水龍頭自己開開關關：不會滿也不會空 */
export const idle = (t: number): number => 1.05 * Math.sin(1.05 * t) + 0.45 * Math.sin(2.35 * t + 0.4);

export function mountFtc(stage: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => stage.querySelector<T>(q)!;
  const margin = stage.closest('[data-sheet]')!.querySelector<HTMLElement>('[data-margin]')!;
  const test = quiz();
  const look: FtcLook = { tank: new Tank(2.4), exam: null, clock: 0, graded: false };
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
      valve.at = p.inv([r.tank, yOf.flow(r, look.tank.flow)]);
      duck.at = p.inv([r.tank, yOf.level(r, look.tank.level) - belly()]);
    },
  });

  /* ---------------------------------------------- 時間：手握著才走 */

  /** 手抓在鴨子身上，不是水線上 */
  const belly = () => (r.small ? 8 : 12);
  /** 是不是用手指／滑鼠按著的。用鍵盤的人沒有「按住」，要按空白鍵才停 */
  let pressed = false;
  let going = false;
  /** 水龍頭開過、又關上之後過了幾秒 */
  let closed = 0;
  let opened = false;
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
  const letGo = () => {
    pressed = false;
    if (!driver) return;
    driver = null;
    if (!look.graded) tell('手放開，時間就停。再抓住接著跑');
    paper.redraw();
  };

  /** 滿了、空了，水龍頭自己關 */
  function full(): void {
    const { level } = look.tank;
    if (level > CAP - 0.06 && want > 0.2 && driver === 'valve') tell('滿了，自己關起來。馬桶水箱也是這樣');
    else if (level < 0.06 && want < -0.2 && driver === 'valve') tell('沒水可以放了');
    else if (driver === 'duck' && Math.abs(look.tank.flow) >= FLOW - 0.01) tell('鴨子跑太快，水龍頭開到底也跟不上');
    else tell('');
  }

  const said = $('[data-said]');
  const tell = (text: string) => {
    if (said.textContent !== text) said.textContent = text;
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
    if (look.graded) enter(look.exam);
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
      pressed = true;
      want = look.tank.flow;
      sound.click({ freq: 700, gain: 0.16 });
      grab('valve');
    },
    move(at) {
      want = Math.min(Math.max(flowAt(at[1]), -FLOW), FLOW);
      // 靠近「關」就卡一下，不然手很難剛好停在 0
      if (Math.abs(want) < 0.07) want = 0;
      if (driver !== 'valve') grab('valve');
    },
    end: () => pressed && letGo(),
    say: reading,
  });
  const duck = paper.grip({
    at: [0, 0],
    label: '黃色小鴨，拉高拉低。方向鍵動一下就開始跑，空白鍵停',
    sound: false,
    start() {
      pressed = true;
      want = look.tank.level;
      quack();
      grab('duck');
    },
    move(at) {
      want = Math.min(Math.max(levelAt(at[1]), 0), CAP);
      if (driver !== 'duck') grab('duck');
    },
    end: () => pressed && letGo(),
    say: reading,
  });
  for (const g of [valve, duck]) {
    g.el.classList.add('bare');
    g.el.addEventListener('blur', letGo);
    // 用鍵盤玩的人：方向鍵一格一格推，時間自己走；空白鍵停一下、再走
    const who: Driver = g === valve ? 'valve' : 'duck';
    const [low, high, notch] = g === valve ? [-FLOW, FLOW, 0.2] : [0, CAP, 0.3];
    g.el.addEventListener('keydown', (e) => {
      const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, ' ': 0, Enter: 0 }[e.key];
      if (dir === undefined) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      paper.touch();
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
  function enter(exam: Exam | null): void {
    paper.touch();
    driver = null;
    look.exam = exam;
    look.graded = false;
    look.tank = new Tank(exam ? exam.start : 2.4);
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
    look.graded = true;
    const off = score(look.tank, exam);
    const which = exam.driver === 'valve' ? 0 : 1;
    const unit = exam.driver === 'valve' ? '公升' : '公升／秒';
    if (off <= exam.pass) {
      test.check(which);
      tell(`平均只差 ${off.toFixed(2)} ${unit}，過關`);
      quack();
      return;
    }
    const text = advice(exam);
    tell(`平均差 ${off.toFixed(2)}，要 ${exam.pass} 以內。${text}`);
    test.say(text);
  }

  /** 錯在哪裡：最常見的是把「多高」和「多快」搞混 */
  function advice(exam: Exam): string {
    const valve = exam.driver === 'valve';
    const [mine, right] = valve ? [look.tank.F, exam.F] : [look.tank.f, exam.f];
    let worst = 0;
    let at = 0;
    for (let i = 0; i < right.length; i++) if (Math.abs(mine[i] - right[i]) > worst) [worst, at] = [Math.abs(mine[i] - right[i]), i];
    const slope = exam.f[Math.min(at, exam.f.length - 1)];
    if (valve) return Math.abs(slope) < 0.15 ? '路是平的，就要關' : slope > 0 ? '看路多陡，不是多高' : '路往下，就要放水';
    return Math.abs(slope) < 0.15 ? '要關著，鴨子就別動' : slope > 0 ? '要一直開，鴨子就一路往上' : '要一直放，鴨子就一路往下';
  }

  /* ---------------------------------------------- 沒人碰的時候 */

  // 先跑過一段，打開頁面的時候紙上就有畫好的線
  const HEAD = 7.4;
  for (let i = 0; i < HEAD / DT; i++) look.tank.valve(idle(i * DT));
  look.clock = HEAD;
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
