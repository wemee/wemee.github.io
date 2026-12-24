/**
 * 一台正在運轉的機器：盤面物理＋抽籤核心＋演出。不碰 DOM，可以在 node 裡空跑。
 *
 * 珠子進哪個洞由釘子決定；進洞那一刻籤就抽好、劇本就排好；演完才兌現。
 * 沒打進該進的洞、或還在飛的珠子夠用了，機台會先停手，免得白白浪費珠子。
 */
import { createRng } from '@/lib/kit/rng';
import { digipachiBoard, hanemonoBoard, mixBoard } from './boards';
import { createCore, type Core, type Draw, type Machine, type PachinkoEvent, type Port } from './core';
import { digipachi, hanemono, mix } from './index';
import { endRound } from './machines/hanemono';
import { createBoard, type Ball, type Board, type BoardEvent, type BoardSpec } from './physics';
import { beatAt, writePlay, type Beat, type Cast, type Play } from './show';

export type MachineId = 'digipachi' | 'hanemono' | 'mix';

const MACHINES: Record<MachineId, { machine: Machine; board: () => BoardSpec; cast: Cast | null }> = {
  digipachi: { machine: digipachi, board: digipachiBoard, cast: 'cai' },
  hanemono: { machine: hanemono, board: hanemonoBoard, cast: null },
  mix: { machine: mix, board: mixBoard, cast: 'nezha' },
};

/** 幾格（1/60 秒）打一顆 */
export const FIRE_EVERY = 16;
/** 平常翅膀張開多久；大當時張多久、合多久（秒） */
export const WING = { peek: 0.3, open: 2, shut: 0.25 };
/** 快轉停在中獎那一刻時，手上至少留幾顆。大口一顆還七顆，有這些就滾得起來 */
const RESERVE = 50;
/** 準頭看最近幾顆 */
const AIM_WINDOW = 250;
/** 初次大當打完，進不進連莊區要賣多久關子 */
const JUDGE = 3.4;

export interface Ticket {
  no: number;
  draw: Draw;
  play: Play;
  /** 進洞的時刻（機台時間，秒） */
  at: number;
}

/**
 * 一打開就要有戲看：先在背後空轉到「再一秒多就有一顆進洞，而且演的是最會騙人的那齣」。
 * 種子是用 createSession 一個一個試出來的（測試守著）。別的瀏覽器引擎算出來不一樣也沒關係，只是晚一點才有戲。
 */
export const OPENING: Record<MachineId, { seed: number; skip: number }> = {
  digipachi: { seed: 28, skip: 256 },
  mix: { seed: 60, skip: 233 },
  hanemono: { seed: 2, skip: 170 },
};

export type SessionEvent =
  | { type: 'ticket'; ticket: Ticket }
  | { type: 'show'; ticket: Ticket }
  | { type: 'beat'; beat: Beat; ticket: Ticket }
  | { type: 'done'; ticket: Ticket }
  | { type: 'core'; name: PachinkoEvent }
  | { type: 'pay'; port: Port; x: number; y: number }
  | { type: 'fire' }
  | { type: 'board'; event: BoardEvent };

export interface SessionOptions {
  machine: MachineId;
  seed?: number | string;
  onEvent?(event: SessionEvent): void;
}

export function createSession({ machine: id, seed, onEvent }: SessionOptions) {
  const { machine, board: makeBoard, cast } = MACHINES[id];
  let rng = createRng(seed);
  const next = () => rng.next();
  const core: Core = createCore(machine, next);
  const board: Board = createBoard(makeBoard(), next);
  const s = core.state;
  const { sweet, right = sweet } = board.spec;

  const queue: Ticket[] = [];
  let show: { ticket: Ticket; t: number; beat: number } | null = null;
  /** 賣關子：最後一顆進了，還不說進不進連莊 */
  let judge: { t: number; rush: boolean } | null = null;
  /** 快轉到中之後，等那齣戲演完：反正會中，先停手把珠子留給大口 */
  let saving = false;
  let frame = 0;
  let tickets = 0;
  let cooldown = 0;
  let wingsUntil = -1;
  let wingClock = 0;
  /** 每顆珠子瞄的是哪個洞，拿來算「還在飛的夠不夠」 */
  const goals = new Map<number, Port>();
  /** 羽根機：每顆進肚子的珠子算在第幾回合。第 11 顆以後的，要等確定有下一回合才算數 */
  const belly = new Map<number, number>();
  let overflow = 0;
  let nextV = false;
  let lastDraw: Ticket | null = null;
  /** 最後一張上過台的籤。兩齣戲中間沒有戲，畫面和紙就停在這張，不能跳去還沒演的 */
  let played: Ticket | null = null;
  /** 這一趟連莊演過的籤，最後一張可能正在演 */
  let run: Ticket[] = [];
  let runs = 0;
  /** 平常打出去、還沒有下文的珠子 */
  const plain = new Set<number>();
  /** 準頭：平常打的最近幾顆，每顆進洞是 1、沒進是 0 */
  let aims: number[] = [];
  const arrivals: { angle: number; v: boolean; at: number }[] = [];

  const emit = (event: SessionEvent) => onEvent?.(event);

  const time = () => frame / 60;
  const flying = (port: Port) => board.balls.reduce((n, b) => n + Number(goals.get(b.id) === port), 0);
  const inBelly = () => board.balls.some((b) => b.riding || b.sensed);
  /** 大當剛開始，等之前打出去的珠子先落完，翅膀才開 */
  const settling = () => s.round === 1 && s.ballsInRound === 0 && board.balls.some((b) => goals.get(b.id) === 'chucker' && b.y < 175);
  const waiting = () => queue.filter((t) => t.draw.phase === s.phase).length + Number(show?.ticket.draw.phase === s.phase);

  /** 現在該不該停手：再打也只是浪費 */
  const holding = (): boolean => {
    if (judge || saving) return true;
    const { port } = machine.aim(s);
    if (s.vOpen) return flying('tulip') > 0 || flying('v') > 0 || board.balls.some((b) => b.tube || b.riding);
    if (port === 'attacker') {
      const last = s.round >= s.totalRounds;
      return last && s.ballsInRound + flying(port) >= 10;
    }
    if (port === 'tulip') return waiting() + flying(port) >= s.stRemaining;
    if (port === 'belly') return settling() || (!s.vThisRound && s.ballsInRound + overflow + flying(port) >= 10);
    return false;
  };

  core.on((name) => {
    if (name === 'launch' || name === 'land' || name === 'miss') return;
    if (name === 'jackpot') saving = false;
    if (name === 'rush-in' || name === 'jackpot-end') {
      run = [];
      runs++;
    }
    // 第一次大當打完，先賣關子再說（結果早就在籤上）
    if ((name === 'rush-in' || name === 'rush-fail') && id === 'digipachi') {
      judge = { t: 0, rush: name === 'rush-in' };
      return;
    }
    emit({ type: 'core', name });
  });

  const land = (port: Port, x: number, y: number) => {
    const before = s.balls;
    const draw = core.land(port);
    if (s.balls > before) emit({ type: 'pay', port, x, y });
    if (!draw) return;
    const gate = id === 'mix' && draw.phase === 'ST';
    const play = writePlay(draw, cast!, next, gate);
    const ticket: Ticket = { no: ++tickets, draw, play, at: time() };
    queue.push(ticket);
    lastDraw = ticket;
    emit({ type: 'ticket', ticket });
  };

  /** 平常打的珠子有了下文就記一筆。大當和連莊那段本來就不瞄這個洞，一顆都不算 */
  const score = (event: BoardEvent) => {
    if (event.type !== 'port' && event.type !== 'out' && event.type !== 'drain') return;
    if (!plain.delete(event.ball.id) || s.phase !== 'NORMAL') return;
    aims.push(Number(event.type === 'port' && event.port === machine.aim(s).port));
    if (aims.length > AIM_WINDOW) aims.shift();
  };

  const onBoard = (event: BoardEvent) => {
    emit({ type: 'board', event });
    score(event);
    if (event.type === 'return') core.returnBall();
    if (event.type === 'port') {
      const { port, x, y } = event;
      if (port === 'chucker') {
        land('chucker', x, y);
        if (s.phase === 'NORMAL') wingsUntil = time() + WING.peek;
      } else if (port === 'belly') {
        if (s.phase !== 'JACKPOT') return;
        belly.set(event.ball.id, s.round + Number(s.ballsInRound >= 10));
        if (s.ballsInRound < 10) land('belly', x, y);
        else overflow++;
      } else if (port === 'start') {
        land('start', x, y);
      } else if (port === 'tulip' ? s.phase === 'ST' : s.phase === 'JACKPOT') {
        land(port as Port, x, y);
      }
    }
    if (event.type === 'wheel') {
      arrivals.push({ angle: board.wheel, v: event.v, at: time() });
      if (arrivals.length > 60) arrivals.shift();
      if (id === 'mix') land(event.v ? 'v' : 'vMiss', event.x, event.y);
      else if (event.v) {
        const round = belly.get(event.ball.id);
        if (s.phase === 'NORMAL' || round === s.round) land('v', event.x, event.y);
        else if (round === s.round + 1) nextV = true;
      }
    }
  };

  /** 把門、花、翅膀擺到現在該有的位置 */
  const setDevices = () => {
    const { open } = board;
    if (id === 'hanemono') {
      const jackpot = s.phase === 'JACKPOT';
      open.drain = !jackpot;
      if (jackpot) {
        wingClock = (wingClock + 1 / 60) % (WING.open + WING.shut);
        open.wings = wingClock < WING.open && !settling();
      } else {
        wingClock = 0;
        open.wings = time() < wingsUntil;
      }
      return;
    }
    // V 開門時先把還在飛的收完，下一顆才輪到 V
    open.tulip = s.phase === 'ST' && !judge && waiting() < s.stRemaining && (!s.vOpen || flying('tulip') > 0);
    open.v = s.vOpen && flying('tulip') === 0 && !board.balls.some((b) => b.tube?.wheel || b.riding);
    open.attacker = !judge && (s.phase === 'JACKPOT' || open.v);
  };

  /** 換下一齣上台。上一齣演完的同一格就接著換，中間不留空檔 */
  const raise = () => {
    if (show || judge || s.phase === 'JACKPOT' || s.vOpen) return;
    // 連莊區裡先不兌現平常抽到的籤，回到平常再繼續
    const i = queue.findIndex((t) => t.draw.phase === s.phase);
    if (i < 0) return;
    const ticket = queue.splice(i, 1)[0];
    show = { ticket, t: 0, beat: -1 };
    played = ticket;
    if (s.phase === 'ST') run.push(ticket);
    emit({ type: 'show', ticket });
  };

  /** 後面排太多張，沒什麼好看的就快轉帶過 */
  const pace = (play: Play) => {
    const crowd = queue.length >= 6 ? 2 : queue.length >= 3 ? 1 : 0;
    return play.id === 'plain' ? [1, 2.2, 3.4][crowd] : play.id === 'near' && crowd === 2 ? 1.6 : 1;
  };

  const stepShow = () => {
    if (judge) {
      judge.t += 1 / 60;
      if (judge.t >= JUDGE) {
        const { rush } = judge;
        judge = null;
        emit({ type: 'core', name: rush ? 'rush-in' : 'rush-fail' });
      }
      return;
    }
    raise();
    if (!show) return;
    const { play } = show.ticket;
    show.t += pace(play) / 60;
    const beat = beatAt(play, show.t);
    while (show.beat < beat) {
      show.beat++;
      emit({ type: 'beat', beat: play.beats[show.beat], ticket: show.ticket });
    }
    if (show.t < play.seconds) return;
    const { ticket } = show;
    show = null;
    core.play(ticket.draw);
    emit({ type: 'done', ticket });
    raise();
  };

  const session = {
    id,
    cast,
    core,
    board,
    queue,
    arrivals,
    get show() {
      return show;
    },
    get judge() {
      return judge;
    },
    get saving() {
      return saving;
    },
    /** 沒珠子可打，也沒有還在滾的。機台本來就叫你停手的時候不算 */
    get broke() {
      return s.balls <= 0 && !board.balls.length && !holding();
    },
    /** 晶片最後抽的那張，可能還沒輪到它演 */
    get lastDraw() {
      return lastDraw;
    },
    /** 台上那張：正在演的，或剛演完的 */
    get onStage() {
      return played;
    },
    /** 台上那張會待幾秒 */
    get stay() {
      return played ? played.play.seconds / pace(played.play) : 0;
    },
    /** 這一趟連莊：演過的（最後一張可能正在演），和抽好了排隊等的，看到中的為止 */
    get run() {
      const next = queue.filter((t) => t.draw.phase === 'ST');
      const hit = next.findIndex((t) => t.draw.hit);
      return { no: runs, played: run, next: run.at(-1)?.draw.hit ? [] : hit < 0 ? next : next.slice(0, hit + 1) };
    },
    /** 平常打的最近幾顆，進洞的是 1 */
    get aims() {
      return aims;
    },
    get time() {
      return time();
    },
    get holding() {
      return holding();
    },
    /** 現在該用多少力道 */
    get target() {
      return s.phase === 'NORMAL' ? sweet : right;
    },
    power: sweet,
    /** 正在打 */
    firing: true,
    /** 銅板卡著：力道自己跟著狀態走 */
    auto: true,

    step() {
      frame++;
      if (session.auto) {
        const gap = session.target - session.power;
        session.power += Math.sign(gap) * Math.min(Math.abs(gap), 0.03);
      }
      cooldown--;
      const aiming = !session.auto || Math.abs(session.power - session.target) < 0.01;
      if (session.firing && aiming && cooldown <= 0 && !holding()) {
        cooldown = FIRE_EVERY;
        if (core.launch()) {
          const ball: Ball = board.launch(session.power);
          goals.set(ball.id, s.vOpen ? 'v' : machine.aim(s).port);
          if (s.phase === 'NORMAL') plain.add(ball.id);
          emit({ type: 'fire' });
        }
      }
      setDevices();
      for (const event of board.step()) onBoard(event);
      if (goals.size > 60) {
        const alive = new Set(board.balls.map((b) => b.id));
        for (const key of goals.keys()) if (!alive.has(key)) goals.delete(key);
        for (const key of plain) if (!alive.has(key)) plain.delete(key);
      }
      if (id === 'hanemono' && s.phase === 'JACKPOT' && s.ballsInRound >= 10 && (s.vThisRound || !inBelly())) {
        endRound(core);
        if (nextV && (s.phase as string) === 'JACKPOT') core.land('v');
        nextV = false;
        const carry = (s.phase as string) === 'JACKPOT' ? Math.min(overflow, 10) : 0;
        overflow -= carry;
        for (let i = 0; i < carry; i++) land('belly', 220, 172);
        if ((s.phase as string) !== 'JACKPOT') {
          overflow = 0;
          belly.clear();
        }
      }
      stepShow();
    },

    /** 換人坐下：帳本歸零，珠子與正在演的那齣照舊 */
    takeOver() {
      rng = createRng();
      const keep = { ...s };
      core.reset();
      const { balls, invested, totalLaunched } = s;
      Object.assign(s, keep, { balls, invested, totalLaunched });
      plain.clear();
      aims = [];
    },

    /**
     * 快轉到下一次中獎。用同一顆核心、同樣的機率一發一發打完，回報代價。
     * 中獎的那張籤留給畫面演，演的時候先停手。
     */
    skipToHit(): { shots: number; inserted: number } | null {
      if (s.phase !== 'NORMAL' || judge) return null;
      const from = s.totalLaunched;
      const paid = s.invested;
      // 正在演的或排在後面的就有一張中，不必再打
      saving = !!show?.ticket.draw.hit;
      if (show && !saving) {
        core.play(show.ticket.draw);
        show = null;
      }
      while (!saving && queue.length) {
        const { draw } = queue[0];
        if (draw.hit && draw.phase === 'NORMAL') saving = true;
        else core.play(queue.shift()!.draw);
      }
      const { odds, port } = machine.aim(s);
      while (s.phase === 'NORMAL' && !saving) {
        if (!core.launch()) {
          core.insert();
          continue;
        }
        if (next() >= odds) continue;
        if (id === 'hanemono') {
          core.land(port);
          if (next() < hanemono.spec.vProb) {
            board.rideV();
            core.land('v');
          }
          continue;
        }
        const draw = core.land(port)!;
        tickets++;
        if (!draw.hit) continue;
        const ticket = { no: tickets, draw, play: writePlay(draw, cast!, next), at: time() };
        queue.push(ticket);
        lastDraw = ticket;
        emit({ type: 'ticket', ticket });
        saving = true;
      }
      // 中了卻沒珠子打大口，等於沒中。真的坐在那裡也會先去換
      if (s.balls < RESERVE) core.insert();
      return { shots: s.totalLaunched - from, inserted: s.invested - paid };
    },
  };
  setDevices();
  return session;
}

export type Session = ReturnType<typeof createSession>;
