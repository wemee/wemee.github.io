/**
 * 把手和字換位置的時候用滑的。
 * layout.ts 只回答「現在該在哪」，箭頭一轉答案就會換；直接照著畫，東西會在畫面上閃現。
 */
import type { Plot } from '../paper/plot';
import { platesOf, slotFor, tagsOf, type Label, type Memo, type Tag, type TasteState } from './layout';

const KINDS = ['name', 'rank'] as const;
/** 每秒追上多少，大約 0.2 秒到位 */
const HASTE = 15;
/** 再遠也不超過這麼快，px／秒，眼睛才跟得上 */
const FASTEST = 1200;

export function createSeats() {
  let memo: Memo = { picks: new Map() };
  /** 字現在離自己的盤子多遠：跟著盤子走，只有換邊的時候才滑 */
  let shown = new Map<string, { dx: number; dy: number; size: number }>();

  return {
    /** 全部忘掉，下一次直接到位。視窗改大小的時候用 */
    reset(): void {
      memo = { picks: new Map() };
      shown = new Map();
    },

    /** 往該在的地方滑 dt 秒，寫進 s.slot、s.tags。還沒到就回傳 true。dt 給 Infinity 就直接到 */
    step(p: Plot, s: TasteState, left: number, dt: number): boolean {
      const k = 1 - Math.exp(-dt * HASTE);
      let moving = false;
      const toward = (now: number, goal: number): number => {
        if (Math.abs(goal - now) < 0.4) return goal;
        moving = true;
        const go = (goal - now) * k;
        return now + Math.sign(go) * Math.min(Math.abs(go), FASTEST * dt);
      };

      if (typeof s.grab === 'number') memo.slot = s.slot = { t: s.grab, d: 0 };
      else {
        const goal = slotFor(p, s, memo.slot);
        s.slot = memo.slot && s.slot ? { t: toward(s.slot.t, goal.t), d: toward(s.slot.d, goal.d) } : goal;
        memo.slot = goal;
      }

      const plates = platesOf(p, s);
      const next: typeof shown = new Map();
      s.tags = tagsOf(p, s, left, memo).map((tag, i) => {
        const [x, y] = plates[i].at;
        const now: Tag = {};
        for (const kind of KINDS) {
          const goal: Label | undefined = tag[kind];
          if (!goal) continue;
          const was = shown.get(kind + i) ?? { dx: goal.x - x, dy: goal.y - y, size: goal.size };
          const at = { dx: toward(was.dx, goal.x - x), dy: toward(was.dy, goal.y - y), size: toward(was.size, goal.size) };
          next.set(kind + i, at);
          now[kind] = { text: goal.text, x: x + at.dx, y: y + at.dy, size: at.size };
        }
        return now;
      });
      shown = next;
      return moving;
    },
  };
}
