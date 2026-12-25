/** 收一個數，邊猜邊把猜過的一批一批送回去，最後一個是中的 */
import { guesses, type Guess } from './number';

self.onmessage = ({ data }: MessageEvent<string>) => {
  let batch: Guess[] = [], from = performance.now();
  for (const guess of guesses(data)) {
    batch.push(guess);
    if (guess.by && performance.now() - from < 60) continue;
    (self as unknown as Worker).postMessage(batch);
    batch = [];
    from = performance.now();
  }
};
