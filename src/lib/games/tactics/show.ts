/** 一小套演出排程：用 generator 寫「先這樣、再那樣」，由遊戲迴圈每一步推進，快轉和暫停都免費 */
export type Act = Generator<void, void, number>;

/** 等幾秒 */
export function* wait(seconds: number): Act {
  for (let t = 0; t < seconds; ) t += yield;
}

/** 從 0 走到 1，每一步呼叫 frame。最後一定會停在 1 */
export function* tween(seconds: number, frame: (t: number) => void, curve: (t: number) => number = (t) => t): Act {
  for (let t = 0; t < seconds; ) {
    frame(curve(t / seconds));
    t += yield;
  }
  frame(curve(1));
}

/** 同時演，全部演完才算完 */
export function* together(...acts: Act[]): Act {
  let live = acts.filter((a) => !a.next().done);
  while (live.length) {
    const dt = yield;
    live = live.filter((a) => !a.next(dt).done);
  }
}

/** 晚一點才開始 */
export function* after(seconds: number, act: Act): Act {
  yield* wait(seconds);
  yield* act;
}

export function* call(fn: () => void): Act {
  fn();
}

/** 目前正在演的東西。cut() 直接中斷，不會跑完剩下的 */
export function createShow() {
  let main: { act: Act; done?: () => void } | null = null;
  const extras = new Set<Act>();
  const start = (act: Act) => !act.next().done;
  return {
    get busy() {
      return main !== null;
    },
    /** 主戲，一次一齣 */
    play(act: Act, done?: () => void) {
      if (start(act)) main = { act, done };
      else {
        main = null;
        done?.();
      }
    },
    /** 旁邊的小動作，不擋操作 */
    also(act: Act) {
      if (start(act)) extras.add(act);
    },
    cut() {
      main = null;
      extras.clear();
    },
    update(dt: number) {
      for (const act of extras) if (act.next(dt).done) extras.delete(act);
      if (main?.act.next(dt).done) {
        const { done } = main;
        main = null;
        done?.();
      }
    },
  };
}
export type Show = ReturnType<typeof createShow>;
