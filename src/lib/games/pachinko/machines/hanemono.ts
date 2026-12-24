/**
 * 羽根機（羽根物、2種）：沒有籤可以抽。
 * 珠子進小洞 → 翅膀張開一下 → 剛好有珠子掉進肚子、又剛好碰上缺口轉到上面 → 進 V，大當。
 * 大當時翅膀一直開合，每回合要再有一顆進 V 才有下一回合。
 */
import { backToNormal, type Machine } from '../core';

const spec = {
  id: 'hanemono',
  name: '羽根機（羽根物、2種）',
  startBalls: 250,
  insertAmount: 250,

  chuckerProb: 0.12, // 一發進小洞、翅膀張開的機率
  chuckerReward: 3,
  vProb: 1 / 50, // 翅膀張開一次，有珠子進 V 的機率

  ballsPerRound: 10,
  bellyProb: 0.85, // 大當時一發被翅膀接住的機率
  bellyReward: 10,
  continueProb: 0.6, // 一回合 10 顆裡至少一顆進 V 的機率
  maxRounds: 15,
};

const hanemono: Machine & { spec: typeof spec } = {
  spec,

  aim(s) {
    if (s.phase === 'NORMAL') return { port: 'chucker', odds: spec.chuckerProb };
    return { port: 'belly', odds: spec.bellyProb };
  },

  land(core, port) {
    const s = core.state;
    if (port === 'chucker') {
      if (s.phase === 'NORMAL') s.balls += spec.chuckerReward;
    } else if (port === 'v') {
      if (s.phase === 'NORMAL') {
        s.phase = 'JACKPOT';
        s.totalRounds = spec.maxRounds;
        s.round = 1;
        s.ballsInRound = 0;
        s.vThisRound = false;
        s.consecutiveWins = 1;
        core.emit('jackpot');
      } else {
        s.vThisRound = true;
        core.emit('v-hit');
      }
    } else if (port === 'belly' && s.phase === 'JACKPOT') {
      s.balls += spec.bellyReward;
      s.ballsInRound++;
    }
    return null;
  },

  // 這台沒有籤，不會有東西要兌現
  play() {},

  shoot(core) {
    const s = core.state;
    if (s.phase === 'NORMAL') {
      if (core.rng() >= spec.chuckerProb) return core.emit('miss');
      core.land('chucker');
      if (core.rng() < spec.vProb) core.land('v');
      return;
    }
    if (core.rng() >= spec.bellyProb) return core.emit('miss');
    core.land('belly');
    if (s.ballsInRound < spec.ballsPerRound) return;
    if (core.rng() < spec.continueProb) core.land('v');
    endRound(core);
  },
};

/** 十顆都落定之後結算這一回合。物理版要等肚子裡最後一顆滾完才叫 */
export function endRound(core: Parameters<Machine['shoot']>[0]) {
  const s = core.state;
  if (s.vThisRound && s.round < spec.maxRounds) {
    s.round++;
    s.ballsInRound = 0;
    s.vThisRound = false;
    core.emit('round');
  } else {
    backToNormal(core);
    core.emit('jackpot-end');
  }
}

export default hanemono;
