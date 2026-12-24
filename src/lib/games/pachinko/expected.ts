/**
 * 期望值的解析解。畫面上印的回收率、繼續率都從這裡算，不手打；
 * pachinko.test.ts 會拿大量模擬來對答案。
 *
 * 進洞率可以換成別的數字（例如從釘子實測出來的），所以參數是攤開的。
 */
import { digipachi, hanemono, mix } from './index';
import { limitOf, RANGE, type WeightedRounds } from './core';

export interface Expected {
  /** 每打 100 顆拿回幾顆（0～1） */
  rtp: number;
  /** 平均打幾發才第一次中 */
  shotsToHit: number;
  /** 進了連莊區之後，下一次再中的機率 */
  streak: number;
  /** 中一次（連同後面的連莊）平均淨賺幾顆 */
  perHit: number;
}

const meanRounds = (table: WeightedRounds[]) =>
  table.reduce((sum, t) => sum + t.rounds * t.weight, 0) / table.reduce((sum, t) => sum + t.weight, 0);

/** 一次大當：打幾發、拿幾顆 */
const jackpot = (rounds: number, balls: number, odds: number, reward: number) => ({
  shots: (rounds * balls) / odds,
  gain: rounds * balls * reward,
});

function summarize(shotsToHit: number, entryGain: number, shots: number, gain: number, streak: number): Expected {
  const net = gain - shots;
  return {
    rtp: 1 + (entryGain - shotsToHit + net) / (shotsToHit + shots),
    shotsToHit,
    streak,
    perHit: net,
  };
}

export function expectDigipachi(over: Partial<typeof digipachi.spec> = {}): Expected {
  const s = { ...digipachi.spec, ...over };
  const hit = limitOf(s.hitProb) / RANGE;
  const again = limitOf(s.stHitProb) / RANGE;
  const streak = 1 - (1 - again) ** s.stSpins;
  const visits = s.rushProb / (1 - streak);
  const spins = streak / again;
  const first = jackpot(meanRounds(s.firstRounds), s.ballsPerRound, s.attackerProb, s.attackerReward);
  const more = jackpot(meanRounds(s.rushRounds), s.ballsPerRound, s.attackerProb, s.attackerReward);
  return summarize(
    1 / (s.startProb * hit),
    s.startReward / hit,
    first.shots + visits * (spins / s.tulipProb + streak * more.shots),
    first.gain + visits * (spins * s.tulipReward + streak * more.gain),
    streak,
  );
}

export function expectHanemono(over: Partial<typeof hanemono.spec> = {}): Expected {
  const s = { ...hanemono.spec, ...over };
  const rounds = (1 - s.continueProb ** s.maxRounds) / (1 - s.continueProb);
  const win = jackpot(rounds, s.ballsPerRound, s.bellyProb, s.bellyReward);
  return summarize(1 / (s.chuckerProb * s.vProb), s.chuckerReward / s.vProb, win.shots, win.gain, s.continueProb);
}

export function expectMix(over: Partial<typeof mix.spec> = {}): Expected {
  const s = { ...mix.spec, ...over };
  const hit = limitOf(s.hitProb) / RANGE;
  const again = (limitOf(s.gateProb) / RANGE) * s.vProb;
  const streak = 1 - (1 - again) ** s.stSpins;
  const visits = 1 / (1 - streak);
  const spins = streak / again;
  const first = jackpot(meanRounds(s.firstRounds), s.ballsPerRound, s.attackerProb, s.attackerReward);
  const more = jackpot(meanRounds(s.rushRounds), s.ballsPerRound, s.attackerProb, s.attackerReward);
  return summarize(
    1 / (s.startProb * hit),
    s.startReward / hit,
    first.shots + visits * (spins / s.tulipProb + streak * more.shots),
    first.gain + visits * (spins * s.tulipReward + streak * more.gain),
    streak,
  );
}

export const expected: Record<string, Expected> = {
  digipachi: expectDigipachi(),
  hanemono: expectHanemono(),
  mix: expectMix(),
};
