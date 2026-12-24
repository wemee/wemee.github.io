/** 「我現在在哪」只從這裡拿，而且只拿得到還算數的。畫面不自己留座標 */
import { sampleHere, type LocateProblem } from './locate';
import { fixAt } from './trust';
import type { Fix } from './wayfind';

export function createSpotter(onChange: () => void, geo?: Geolocation) {
  let here: Fix | null = null;
  let trouble: LocateProblem | null = null;
  let sampling = false;
  let lookedAt = 0;
  let stop = () => {};

  function quit() { stop(); stop = () => {}; sampling = false; }

  function look(onFix?: (fix: Fix) => void, onEnd?: (problem: LocateProblem | null) => void) {
    quit();
    sampling = true;
    let over = false;
    const cancel = sampleHere({
      geo,
      onBetter(fix) { here = fix; trouble = null; onFix?.(fix); onChange(); },
      onEnd(problem) {
        over = true;
        sampling = false;
        lookedAt = Date.now();
        trouble = problem;
        onEnd?.(problem);
        onChange();
      },
    });
    if (!over) stop = cancel;
    onChange();
  }

  return {
    /** 給人看的：誤差是抓到那時候的。收不到了就不再說抓到了 */
    get here() { return !trouble && fixAt(here, Date.now()) ? here : null; },
    get trouble() { return trouble; },
    get sampling() { return sampling; },
    /** 上次抓完到現在多久 */
    get idle() { return sampling ? 0 : Date.now() - lookedAt; },
    look: () => look(),
    /**
     * 停好了：先給手上還算數的，之後抓到更可靠的再給。
     * 遲到太久的（手機收進口袋，幾小時後才醒）不給。
     */
    park(moment: number, onSpot: (fix: Fix) => void, onEnd: (problem: LocateProblem | null) => void) {
      const before = fixAt(here, moment);
      if (before) onSpot(before);
      look((fix) => {
        const then = fixAt(fix, moment);
        // 抓的過程裡後一筆一定比前一筆可靠，只需要跟按下去之前那筆比
        if (then && (!before || then.accuracy < before.accuracy)) onSpot(then);
      }, onEnd);
    },
    quit,
    /** 換地方了：手上的全部不算 */
    forget() { quit(); here = trouble = null; },
  };
}
