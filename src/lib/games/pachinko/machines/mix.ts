/**
 * 混合機（1種2種）：平常和數字機一樣抽籤，中了必進連莊區。
 * 連莊區換成兩關：先抽籤決定 V 的門開不開，再看那顆珠子過不過得了 V。前一關早就決定，後一關沒有。
 */
import { backToNormal, draw, limitOf, openJackpot, type Machine } from '../core';

const spec = {
  id: 'mix',
  name: '混合機（1種2種混合）',
  startBalls: 250,
  insertAmount: 250,

  startProb: 0.072,
  startReward: 1,
  hitProb: 1 / 99.9,

  ballsPerRound: 10,
  attackerProb: 0.9,
  attackerReward: 7,
  firstRounds: [{ rounds: 4, weight: 100 }],

  stSpins: 4,
  tulipProb: 0.95,
  tulipReward: 5,
  gateProb: 1 / 3, // 連莊區每一轉，V 的門打開的機率
  vProb: 0.78, // 門開了，珠子過 V 的機率
  rushRounds: [
    { rounds: 4, weight: 70 },
    { rounds: 10, weight: 30 },
  ],
};

const LIMIT = limitOf(spec.hitProb);
const GATE_LIMIT = limitOf(spec.gateProb);

const mix: Machine & { spec: typeof spec } = {
  spec,

  aim(s) {
    if (s.phase === 'NORMAL') return { port: 'start', odds: spec.startProb };
    if (s.phase === 'JACKPOT') return { port: 'attacker', odds: spec.attackerProb };
    return s.vOpen ? { port: 'v', odds: spec.vProb } : { port: 'tulip', odds: spec.tulipProb };
  },

  land(core, port) {
    const s = core.state;
    if (port === 'start') {
      s.balls += spec.startReward;
      return draw(core, 'NORMAL', LIMIT, spec.firstRounds, 1);
    }
    if (port === 'tulip') {
      s.balls += spec.tulipReward;
      return draw(core, 'ST', GATE_LIMIT, spec.rushRounds, 1);
    }
    if (port === 'v' || port === 'vMiss') {
      const ticket = s.pending;
      if (!ticket) return null;
      s.pending = null;
      s.vOpen = false;
      if (port === 'v') {
        core.emit('v-hit');
        openJackpot(core, ticket);
      } else {
        core.emit('v-miss');
        endOfRush(core);
      }
      return null;
    }
    s.balls += spec.attackerReward;
    if (++s.ballsInRound < spec.ballsPerRound) return null;
    if (s.round < s.totalRounds) {
      s.round++;
      s.ballsInRound = 0;
      core.emit('round');
    } else {
      s.phase = 'ST';
      s.stRemaining = spec.stSpins;
      core.emit(s.consecutiveWins === 1 ? 'rush-in' : 'jackpot-end');
    }
    return null;
  },

  play(core, ticket) {
    const s = core.state;
    if (ticket.phase === 'NORMAL') {
      if (ticket.hit) openJackpot(core, ticket);
      else core.emit('spin-miss');
      return;
    }
    s.stRemaining--;
    if (ticket.hit) {
      s.vOpen = true;
      s.pending = ticket;
      core.emit('v-open');
    } else {
      core.emit('spin-miss');
      endOfRush(core);
    }
  },

  shoot(core) {
    const s = core.state;
    const { port, odds } = mix.aim(s);
    if (core.rng() >= odds) return core.emit('miss');
    const ticket = core.land(port);
    if (!ticket) return;
    core.play(ticket);
    if (s.vOpen) core.land(core.rng() < spec.vProb ? 'v' : 'vMiss');
  },
};

function endOfRush(core: Parameters<Machine['shoot']>[0]) {
  if (core.state.stRemaining > 0) return;
  backToNormal(core);
  core.emit('rush-end');
}

export default mix;
