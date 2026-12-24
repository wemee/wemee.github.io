/**
 * 數字機（デジパチ、1種 ST）：進洞 → 抽籤 → 大當 → 45% 進連莊區 → 100 轉內再中就繼續。
 * 數值對標真機的甘デジ規格，繼續率改用實質值，讓回收率落在真機的水準（來龍去脈見文章）。
 */
import { backToNormal, draw, limitOf, openJackpot, type Machine } from '../core';

const spec = {
  id: 'digipachi',
  name: '數字機（デジパチ、1種 ST）',
  startBalls: 250,
  insertAmount: 250,

  startProb: 0.072, // 一發進中央洞的機率，約 250 顆進 18 次
  startReward: 1,
  hitProb: 1 / 99.9,

  ballsPerRound: 10,
  attackerProb: 0.9,
  attackerReward: 7,

  firstRounds: [
    { rounds: 10, weight: 0.5 },
    { rounds: 3, weight: 99.5 },
  ],
  rushProb: 0.45,
  rushRounds: [
    { rounds: 3, weight: 80 },
    { rounds: 9, weight: 5 },
    { rounds: 10, weight: 15 },
  ],

  stSpins: 100,
  stHitProb: 1 / 62, // 100 轉內再中的機率約八成
  tulipProb: 0.95,
  tulipReward: 5,
};

const LIMIT = limitOf(spec.hitProb);
const ST_LIMIT = limitOf(spec.stHitProb);

const digipachi: Machine & { spec: typeof spec } = {
  spec,

  aim(s) {
    if (s.phase === 'NORMAL') return { port: 'start', odds: spec.startProb };
    if (s.phase === 'ST') return { port: 'tulip', odds: spec.tulipProb };
    return { port: 'attacker', odds: spec.attackerProb };
  },

  land(core, port) {
    const s = core.state;
    if (port === 'start') {
      s.balls += spec.startReward;
      return draw(core, 'NORMAL', LIMIT, spec.firstRounds, spec.rushProb);
    }
    if (port === 'tulip') {
      s.balls += spec.tulipReward;
      return draw(core, 'ST', ST_LIMIT, spec.rushRounds, 1);
    }
    s.balls += spec.attackerReward;
    if (++s.ballsInRound < spec.ballsPerRound) return null;
    if (s.round < s.totalRounds) {
      s.round++;
      s.ballsInRound = 0;
      core.emit('round');
    } else if (s.rush) {
      s.phase = 'ST';
      s.stRemaining = spec.stSpins;
      core.emit(s.consecutiveWins === 1 ? 'rush-in' : 'jackpot-end');
    } else {
      backToNormal(core);
      core.emit('rush-fail');
    }
    return null;
  },

  play(core, ticket) {
    const s = core.state;
    if (ticket.phase === 'ST') s.stRemaining--;
    if (ticket.hit) {
      openJackpot(core, ticket);
      return;
    }
    core.emit('spin-miss');
    if (ticket.phase === 'ST' && s.stRemaining <= 0) {
      backToNormal(core);
      core.emit('rush-end');
    }
  },

  shoot(core) {
    const { port, odds } = digipachi.aim(core.state);
    if (core.rng() >= odds) return core.emit('miss');
    const ticket = core.land(port);
    if (ticket) core.play(ticket);
  },
};

export default digipachi;
