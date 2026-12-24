import type { MachineSpec } from './machines';

const GAP = 0.42;
const LOBBY = 2.4;

/** 每台中心站在哪（公尺）、兩端的牆、機台之間的空檔。平面圖和 3D 用同一份。 */
export function spread(row: Pick<MachineSpec, 'width'>[]) {
  const at: number[] = [];
  const gaps: number[] = [];
  let x = 0;
  row.forEach(({ width }, i) => {
    if (i) gaps.push(x + GAP / 2);
    if (i) x += GAP;
    at.push(x + width / 2);
    x += width;
  });
  return { at, gaps, from: -LOBBY, to: x + LOBBY * 0.8 };
}
