/**
 * 塗掉、撕掉一塊之後還剩多少命。
 * 糾錯是一個字碼（8 格）一個字碼算的：壞一格，整個字碼就算壞；一個區塊壞超過上限，整張就讀不出來。
 */
import { QUIET, type Qr } from './encode';

export interface Damage {
  /** 壞掉的比例。超過 limit 就救不回來 */
  hurt: number;
  /** 這一張最多撐得住多少 */
  limit: number;
  /** 最慘的那個區塊還能再壞幾個字碼，負的就是超過了 */
  left: number;
  /** 左上、右上、左下三個定位點各被蓋掉多少，0～1 */
  eyes: [number, number, number];
}

/** 只看有沒有蓋到，算出來的是估計值，最後要用 settle 對過。covered(u, v)：這個位置被蓋住了嗎。u、v 是 0～1，範圍含四周的白邊 */
export function damage(qr: Qr, covered: (u: number, v: number) => boolean): Damage {
  const { size, dark, codeword, blockOf, blocks } = qr;
  const full = size + QUIET * 2;
  const bad = new Uint8Array(blockOf.length);
  const eyes: [number, number, number] = [0, 0, 0];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      // 漆和紙都是亮的，蓋在白格上等於沒蓋
      if (!dark[i] || !covered((x + QUIET + 0.5) / full, (y + QUIET + 0.5) / full)) continue;
      if (codeword[i] >= 0) bad[codeword[i]] = 1;
      else if (x < 7 && y < 7) eyes[0]++;
      else if (x >= size - 7 && y < 7) eyes[1]++;
      else if (x < 7 && y >= size - 7) eyes[2]++;
    }
  }

  const errors = blocks.map(() => 0);
  bad.forEach((b, i) => b && errors[blockOf[i]]++);
  let worst = 0;
  let left = Infinity;
  blocks.forEach((b, i) => {
    worst = Math.max(worst, errors[i] / b.fix);
    left = Math.min(left, b.fix - errors[i]);
  });
  const limit = capacity(qr);
  return { hurt: worst * limit, limit, left, eyes: eyes.map((n) => n / 33) as Damage['eyes'] };
}

/**
 * 以解碼器的答案為準：讀到了，就是它實際補的那幾個字碼；不是因為眼睛被蓋住而讀不到，就一定超過上限。
 * 掃描器先把整張變成黑白才讀，深色堆裡的漆常被看成黑的、等於沒壞，所以光看有沒有蓋到會多算幾個。
 */
export function settle(guess: Damage, qr: Qr, alive: boolean, fixed: number): Damage {
  const { fix } = qr.blocks[0]; // 同一張碼，每個區塊的糾錯字碼一樣多
  if (alive) return { ...guess, hurt: (fixed / fix) * guess.limit, left: fix - fixed };
  // 眼睛被蓋住時，它會把別的東西當成定位點，照樣硬讀一次；那不是壞太多
  if (fixed < 0 || blinded(guess) || guess.left < 0) return guess;
  return { ...guess, hurt: past(qr), left: -1 };
}

export const blinded = ({ eyes }: Damage) => Math.max(...eyes) > 0.1;
/** 比上限多壞一個字碼 */
const past = (qr: Qr) => capacity(qr) * (1 + 1 / qr.blocks[0].fix);

/**
 * 掛了之後，同一片塗鴉往上換等級再試，低到高，試到活了為止。
 * 補不回來的時候解碼器不會說壞了幾個，只能估；但壞的比例一定超過試了沒活的那條線，不超過活了的那條線。
 */
export function narrowDown(health: Damage, tried: { qr: Qr; alive: boolean }[]): Damage {
  const failed = tried.filter((t) => !t.alive).at(-1);
  const won = tried.find((t) => t.alive);
  const least = failed ? past(failed.qr) : 0;
  return { ...health, hurt: Math.min(won ? capacity(won.qr) : Infinity, Math.max(least, health.hurt)) };
}

/** 整張裡救得回來的比例，大約是 7%、15%、25%、30%，實際看是第幾型 */
export function capacity({ blocks }: Qr): number {
  return Math.min(...blocks.map((b) => b.fix / b.total));
}
