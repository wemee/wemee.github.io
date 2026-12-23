/** 第 2 課第一幕的接線：搖第一顆齒輪、把第二顆捏歪。算在 chain-rule.ts，畫在 chain-rule.draw.ts */
import { clamp, debug, ease, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, reveal, sfx, type Pt } from '@/lib/math/paper';
import { AVERAGE, BEND_MAX, LOBES, TAU, TEETH, Train } from './chain-rule';
import { NARROW, PULL, RING, STEP, WIDE, crankAt, drawTally, drawTrain, hubs, lobeAt, pullAt } from './chain-rule.draw';

/** 正字寫到這麼多圈就換一張新的：剛好 1、2、6 個正 */
const PAGE = 5;
/** 每一顆轉完一圈敲的鐘 */
const BELLS = [['C3', 0.5], ['G4', 0.3], ['E5', 0.2]] as const;

export function mountTrain(stage: HTMLElement) {
  const margin = stage.closest('[data-sheet]')!.querySelector<HTMLElement>('[data-margin]')!;
  const [showF, showG, showAll] = ['fy', 'gz', 'all'].map((n) => stage.querySelector<HTMLElement>(`[data-${n}]`)!);
  let layout = WIDE;
  let train = new Train(0, layout.a, layout.b);
  /** 第二顆轉到哪；x、z 都從它算 */
  let y = 0;
  /** 第一顆的轉速，每秒幾弧度 */
  let v = 0;
  /** 正字從哪裡開始數 */
  let base = [0, 0, 0];
  let lobe: number | null = null;

  const setBend = (bend: number) => (train = new Train(bend, layout.a, layout.b));
  const turned = () => {
    const m = train.at(y);
    return [m.x, m.y, m.z].map((t, i) => Math.abs(t - base[i]) / TAU);
  };
  const pullDir = () => (lobe === null ? lobeAt(train, y) : y + lobe);
  const resting = () => Math.abs(v) < 0.02 && !crank.held;

  const paper = createPaper(stage, {
    label: '三顆咬在一起的齒輪，一顆比一顆小。搖第一顆，第二顆轉兩倍快，第三顆轉六倍快',
    view: ({ w }) => {
      const next = w < 700 ? NARROW : WIDE;
      if (next !== layout) {
        layout = next;
        setBend(train.bend);
      }
      return layout.view;
    },
    draw(p) {
      const still = resting();
      drawTrain(p, train, y, { slices: 1, pull: still ? pullDir() : undefined });
      // 抓點跟著齒輪走，這裡只更新位置，不要叫 put（會一直重畫）
      crank.at = crankAt(train, train.at(y));
      pull.at = pullAt(train, pullDir());
      if (pull.el.hidden === still) pull.show(still);

      const free = p.w - (layout === WIDE ? margin.getBoundingClientRect().width : 0);
      const [size, gap] = layout === WIDE ? [30, 50] : [15, 25];
      const [left, top] = layout === WIDE ? [free - 270, p.h - 176] : [20, 82];
      p.text('轉了幾圈', p.inv([left, top - gap * 0.62]), { pen: 'pencil', size: layout === WIDE ? 19 : 16 });
      turned().forEach((n, i) => drawTally(p, [left, top + i * gap], size, n, (['ink', 'pencil', 'red'] as const)[i]));
    },
  });

  /* ---------------------------------------------- 轉 */

  let teeth = 0;
  /** 第一顆轉到 x */
  const turnTo = (x: number) => {
    const before = train.at(y);
    y = train.yOfX(x);
    const m = train.at(y);
    paper.redraw();
    read();
    if (Math.abs(m.x - base[0]) >= PAGE * TAU + 0.2) base = [m.x, m.y, m.z];
    if (!paper.touched) return;
    [m.x, m.y, m.z].forEach((now, i) => {
      const was = [before.x, before.y, before.z][i];
      if (Math.floor((now - base[i]) / TAU + 1e-6) === Math.floor((was - base[i]) / TAU + 1e-6)) return;
      const [note, gain] = BELLS[i];
      sound.pluck(note, { gain, release: 1.4 - i * 0.35 });
    });
    const tooth = Math.floor((m.z / TAU) * TEETH[2]);
    if (tooth !== teeth) sound.click({ freq: 2100, gain: 0.045, gap: 34 });
    teeth = tooth;
    if (Math.abs(m.x - base[0]) >= TAU) reveal('laps');
  };
  /** 倍率先四捨五入再相乘，拿紙筆驗算才會對 */
  const read = () => {
    const { fy, gz } = train.at(y);
    const show = (n: number) => (train.bend ? n.toFixed(2) : num(n));
    const [a, b] = [Number(fy.toFixed(2)), Number(gz.toFixed(2))];
    showF.textContent = show(a);
    showG.textContent = show(b);
    showAll.textContent = train.bend ? (a * b).toFixed(1) : num(a * b);
  };

  let rolling = false;
  let last = 0;
  const roll = () => {
    if (rolling) return;
    rolling = true;
    last = train.xOf(y);
    paper.play((dt) => {
      const x = train.xOf(y);
      if ('held' in crank.el.dataset) {
        v += ((x - last) / dt - v) * 0.2;
        last = x;
        return;
      }
      turnTo(x + v * dt);
      v *= Math.exp(-dt * 0.85);
      if (Math.abs(v) > 0.12) return;
      v = 0;
      rolling = false;
      return false;
    });
  };

  let angle = 0;
  const angleOf = ([px, py]: Pt) => {
    const [cx, cy] = hubs(train)[0];
    return Math.atan2(px - cx, py - cy);
  };
  const crank = paper.grip({
    at: [0, 0],
    label: '第一顆齒輪的把手，繞著圈搖',
    sound: false,
    start() {
      v = 0;
      angle = angleOf(crankAt(train, train.at(y)));
      sfx.tap();
      roll();
    },
    move(at) {
      if (!('held' in crank.el.dataset)) return;
      const now = angleOf(at);
      const d = now - angle - Math.round((now - angle) / TAU) * TAU;
      angle = now;
      turnTo(train.xOf(y) + d);
    },
    end() {
      if (reducedMotion()) v = 0;
      v = clamp(v, -9, 9);
    },
    say: () => {
      const [a, b, c] = turned().map((n) => num(n, 1));
      return `第一顆轉了 ${a} 圈，第二顆 ${b} 圈，第三顆 ${c} 圈`;
    },
  });
  // 繞圈的把手沒有左右，方向鍵改成：右、上往前轉，左、下往回轉
  crank.el.addEventListener('keydown', (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    paper.touch();
    v = 0;
    turnTo(train.xOf(y) + dir * STEP * (e.shiftKey ? 6 : 1));
  }, { capture: true });

  /* ---------------------------------------------- 捏 */

  const bendTo = (bend: number) => {
    setBend(clamp(bend, 0, BEND_MAX));
    read();
    paper.redraw();
  };
  const bent = () => {
    if (train.bend < 0.05) return;
    reveal('bent');
    // 放手就自己轉起來，歪齒輪要動才好看
    if (reducedMotion()) return;
    v = 2.4;
    roll();
  };
  const pull = paper.grip({
    at: [0, 0],
    label: '第二顆齒輪的邊，往外拉把它捏歪',
    start() {
      lobe = Math.round(((lobeAt(train, y) - y) / TAU) * LOBES) * (TAU / LOBES);
    },
    move(at) {
      if (lobe === null) return;
      const out = at[0] * Math.cos(y + lobe) + at[1] * Math.sin(y + lobe);
      const bend = (out - RING) / PULL;
      bendTo(bend < 0.012 ? 0 : bend);
    },
    end() {
      lobe = null;
      bent();
    },
    say: () => `捏歪了 ${num((train.bend / BEND_MAX) * 100, 0)}%`,
  });
  pull.el.addEventListener('keydown', (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    paper.touch();
    bendTo(Number((train.bend + dir * 0.02).toFixed(3)));
    if (train.bend >= 0.05) reveal('bent');
  }, { capture: true });

  /* ---------------------------------------------- 沒人碰的時候：先圓著轉，再歪著轉 */

  let before = 0;
  paper.attract((t) => {
    const k = t % 20;
    const bend = BEND_MAX * 0.85 * (ease.inOutCubic(clamp((k - 6) / 1.6, 0, 1)) - ease.inOutCubic(clamp((k - 17.5) / 1.6, 0, 1)));
    if (Math.abs(bend - train.bend) > 1e-4) setBend(bend);
    v = 0.9 * clamp(t / 1.2, 0, 1);
    turnTo(train.xOf(y) + v * Math.min(t - before, 0.1));
    before = t;
  }, 0);
  paper.onTouch(() => {
    v = 0;
    const m = train.at(y);
    base = [m.x, m.y, m.z];
    const bend = train.bend;
    if (bend) void paper.tween(400, (k) => bendTo(bend * (1 - k)));
  });
  read();

  debug({ paper, turnTo, bendTo, AVERAGE, get train() { return train; }, get y() { return y; }, get v() { return v; } });
}
