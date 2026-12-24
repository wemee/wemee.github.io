/** 一百零一個人各打一年。先算完大家的第一天，再一週一週往後送，畫面邊算邊畫 */
import { machines } from './index';
import { createPlayer, FIRST_POINTS, PEOPLE, play, SHOTS_PER_DAY, WEEK_POINTS, WEEKS } from './year';

self.onmessage = (event: MessageEvent<{ machine: string; seed: number }>) => {
  const machine = machines.find((m) => m.spec.id === event.data.machine)!;
  const players = Array.from({ length: PEOPLE }, (_, i) => createPlayer(machine, event.data.seed + i * 7919));
  for (let week = 0; week < WEEKS; week++) {
    const points = week === 0 ? FIRST_POINTS : WEEK_POINTS;
    const data = new Float32Array(PEOPLE * points);
    players.forEach((player, i) => play(player, SHOTS_PER_DAY, points, data, i * points));
    (self as unknown as Worker).postMessage({ week, points, data }, [data.buffer]);
  }
};
