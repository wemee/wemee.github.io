/** 第 2 課第二幕的接線：推 x，換函數，找 z 停住的地方 */
import { clamp, ease } from '@/lib/kit';
import { createPaper, num, quiz, sfx, type Pt } from '@/lib/math/paper';
import { liftStamp } from './stamp';
import { MACHINES, VIEW, drawWeave, slopes, span, stops, written, type Machine, type Stop } from './chain-weave';

/** 方向鍵一步 */
const STEP = 0.05;

const mix = (a: Machine, b: Machine, k: number): Machine => ({
  name: b.name,
  at: (v) => a.at(v) + (b.at(v) - a.at(v)) * k,
  slope: (v) => a.slope(v) + (b.slope(v) - a.slope(v)) * k,
});

export function mountWeave(stage: HTMLElement) {
  const test = quiz();
  const said = stage.querySelector<HTMLElement>('[data-said]')!;
  const now = () => `${pick.f.name} ${pick.g.name} ${look.x}`;
  /** 評語寫下去那一刻的樣子。推了、換函數了就擦掉，不然會和眼前的數字打架 */
  let spoken = '';
  /** 眼睛在圖上，紅字也寫在圖上 */
  const say = (text: string) => {
    spoken = text && now();
    said.textContent = text;
    test.say(text);
  };
  const pick = { f: MACHINES[0], g: MACHINES[1] };
  const look = { ...pick, x: 1, d: 0.12 };
  let halts = stops(look.f, look.g);

  const paper = createPaper(stage, {
    label: '三把平行的尺 x、y、z，中間拉滿了線。推 x 尺上的一小段，它經過線之後在 z 尺上變寬、變窄或左右對調',
    view: ({ w }) => {
      look.d = w < 700 ? 0.17 : 0.12;
      return VIEW;
    },
    pad: { top: 52, bottom: 26, left: 6, right: 6 },
    draw: (p) => drawWeave(p, look),
  });

  let stuck: Stop | undefined;
  let sign = 1;
  const go = (x: number) => {
    look.x = x;
    if (spoken && spoken !== now()) say('');
    const way = Math.sign(slopes(look.f, look.g, x).all);
    if (paper.touched && way && way !== sign) sfx.flip();
    if (way) sign = way;
    paper.redraw();
  };

  const tip = paper.grip({
    at: [look.x, 2],
    label: 'x 尺上的一小段，左右推',
    step: STEP,
    lock: ([x]) => {
      const u = clamp(x, ...span(look.f, look.g));
      // 拖的時候吸 7px；方向鍵只吸半步多一點，不然下一步又被吸回來，永遠走不過去
      const reach = stage.querySelector('.paper-grip[data-held]') ? 7 / paper.ux : STEP * 0.52;
      const near = halts.find((s) => Math.abs(s.x - u) < reach);
      return [near?.x ?? u, 2];
    },
    move: ([x]) => {
      const halt = halts.find((s) => s.x === x);
      if (halt && halt !== stuck) sfx.snap();
      stuck = halt;
      go(x);
    },
    end: () => judge(),
    say: ([x]) => {
      const m = slopes(look.f, look.g, x);
      return `x 是 ${num(x)}，倍率 ${num(m.f)} 乘 ${num(m.g)} 等於 ${num(written(m))}`;
    },
  });

  /** 蓋章的地方：y、z 兩把尺中間，按鈕到帶子、帶子加數字到紙邊，挑寬的那一塊 */
  const quiet = (): Pt => {
    const y = look.f.at(look.x);
    const [a, b] = [paper.px([y, 0.5]), paper.px([look.g.at(y), 0.5])];
    const button = buttons[1].getBoundingClientRect().right - stage.getBoundingClientRect().left;
    const half = look.f.slope(look.x) ? look.d * Math.abs(look.f.slope(look.x)) * paper.ux : 0;
    const before = [button, Math.min(a[0], b[0]) - half];
    const after = [Math.max(a[0], b[0]) + half + (paper.w < 700 ? 60 : 90), paper.w];
    const [from, to] = before[1] - before[0] > after[1] - after[0] ? before : after;
    return [(from + to) / 2, a[1]];
  };
  let first: Stop['why'] | null = null;
  function judge() {
    if (test.passed) return;
    if (!stuck) return say(`z 還在動，是 x 的 ${num(Math.abs(written(slopes(look.f, look.g, look.x))))} 倍`);
    const { why } = stuck;
    if (first === why) return say(why === 'f' ? '又是 y 先停的，找 y 還在動的' : '又是 g 壓平的，找 y 先停的');
    test.check(first ? 1 : 0);
    if (test.passed) liftStamp(stage, quiet());
    first ??= why;
    say(why === 'f' ? '對。y 先停了，後面怎麼乘都是 0' : '對。y 還在動，是 g 在這裡剛好是平的');
  }

  /* ---------------------------------------------- 換函數 */

  const buttons = (['f', 'g'] as const).map((slot) => {
    const b = stage.querySelector<HTMLButtonElement>(`[data-machine="${slot}"]`)!;
    const label = () => {
      const v = slot === 'f' ? 'x' : 'y';
      const name = pick[slot].name.replaceAll('●', v);
      const [head, power] = name.split('^');
      b.querySelector('span')!.replaceChildren(`${slot === 'f' ? 'y' : 'z'} ＝ ${head}`, ...(power ? [Object.assign(document.createElement('sup'), { textContent: power.replace(/[()]/g, '') })] : []));
      b.setAttribute('aria-label', `${slot} 是 ${name}，點一下換一個`);
    };
    b.addEventListener('click', () => {
      paper.touch();
      const old = look[slot];
      pick[slot] = MACHINES[(MACHINES.indexOf(pick[slot]) + 1) % MACHINES.length];
      say('');
      label();
      halts = [];
      stuck = undefined;
      sfx.flip();
      const [was, to] = [look.x, clamp(look.x, ...span(pick.f, pick.g))];
      const target = pick[slot];
      void paper.tween(700, (k) => {
        if (pick[slot] !== target) return;
        look[slot] = k < 1 ? mix(old, target, k) : target;
        tip.put([was + (to - was) * k, 2]);
        go(tip.at[0]);
        if (k === 1) halts = stops(pick.f, pick.g);
      }, { ease: ease.inOutCubic });
    });
    label();
    return b;
  });

  // 示範：慢慢來回推，經過變寬、縮成一點、翻面
  paper.attract((t) => {
    look.x = 0.95 - 0.75 * Math.cos(t * 0.55 + 1.2);
    tip.at = [look.x, 2];
    paper.redraw();
  }, 1.5);

  return { paper, look, tip, buttons, judge, halts: () => halts };
}
