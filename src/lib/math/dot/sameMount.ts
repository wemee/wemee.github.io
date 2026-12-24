/** 第二幕的接線：轉一枝箭頭、換三張圖 */
import { createPaper, reveal, sfx, type Paper } from '../paper';
import { COSTUMES, FIXED, arm, cosOf, tell, type Costume } from './same';
import { drawSame, sameView, type SameState } from './sameDraw';
import { isSmall } from './tasteDraw';

const START = 0.72;

export function mountSame(stage: HTMLElement) {
  const buttons = [...stage.querySelectorAll<HTMLButtonElement>('[data-costume]')];
  const base = Math.atan2(FIXED[1], FIXED[0]);
  const at = (turn: number) => arm([Math.cos(base + turn), Math.sin(base + turn)]);
  const s: SameState = { tip: at(START), costume: 'pull', before: 'pull', shown: 1 };

  const padOf = () => (stage.clientWidth < 600 ? { top: 88, bottom: 58, left: 6, right: 6 } : { top: 24, bottom: isSmall({ w: stage.clientWidth, h: stage.clientHeight }) ? 8 : 24 });

  const paper: Paper = createPaper(stage, {
    grid: 'square',
    view: sameView,
    pad: padOf(),
    label: '兩枝一樣長的箭頭從同一點出發，一枝固定，一枝可以轉。底下的圖有三張可以換：拉行李上坡、太陽能板對太陽、兩個人約吃飯',
    draw: (p) => drawSame(p, s),
  });

  function wear(costume: Costume): void {
    if (costume === s.costume) return;
    s.before = s.costume;
    s.costume = costume;
    s.shown = 0;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.costume === costume));
    void paper.tween(420, (k) => {
      if (s.costume !== costume) return;
      s.shown = k;
      if (k >= 1) s.before = costume;
    });
  }

  const tip = paper.grip({
    at: s.tip,
    label: '會轉的那枝箭頭',
    part: 'a',
    lock: arm,
    step: 0.2,
    say: () => {
      const { big, line } = tell(s.costume, s.tip);
      return `${big}，${line}`;
    },
    move: (p) => {
      const was = cosOf(s.tip);
      s.tip = p;
      const now = cosOf(p);
      if (now !== was && (Math.abs(now) < 1e-9 || Math.abs(now) > 1 - 1e-9)) sfx.snap();
      if (Math.abs(now) < 1e-9) reveal('zero');
    },
  });

  for (const b of buttons)
    b.addEventListener('click', () => {
      paper.touch();
      if (b.dataset.costume !== s.costume) sfx.flip();
      wear(b.dataset.costume as Costume);
      reveal('same');
    });

  // 沒人碰的時候：箭頭慢慢擺，圖自己換
  paper.attract((t) => {
    tip.put(at(1.25 - 0.85 * Math.cos(t * 0.55)));
    s.tip = tip.at;
    wear(COSTUMES[Math.floor(t / 4.6) % 3].id);
  }, 0);

  addEventListener('resize', () => {
    paper.pad = padOf();
    paper.refit();
  });

  return { paper, state: s, wear, turn: (deg: number) => { paper.touch(); tip.put(at((deg * Math.PI) / 180)); s.tip = tip.at; } };
}
