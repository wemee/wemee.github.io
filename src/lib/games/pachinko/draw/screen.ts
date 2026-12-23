/**
 * 液晶裡演的那一齣。畫在盤面座標系，範圍是 SCREEN。
 * 每一格都只由「哪張籤、演到第幾秒」決定，所以看穿之後可以把同一格畫成幕後的樣子。
 */
import { SCREEN } from '../boards';
import type { Session } from '../session';
import { beatAt, type Play, type Pose } from '../show';
import { drawCat } from './cat';
import { FONT, INK, SMALL } from './theme';

type G = CanvasRenderingContext2D;

const { x: X, y: Y, w: W, h: H } = SCREEN;
const CXS = X + W / 2;
const DIGIT = ['#ff4a35', '#1d6fd1', '#ff4a35', '#1d6fd1', '#ff4a35', '#1d6fd1', '#ff4a35', '#ffb700', '#ff4a35', '#1d6fd1'];

/** 特粗的招牌字只給機台名和大數字，國字用它會糊成一塊 */
export function text(
  g: G, s: string, x: number, y: number, size: number,
  { font = SMALL, fill = '#fff', stroke = INK, width = size * 0.22, align = 'center' as CanvasTextAlign, rotate = 0, scale = 1 } = {},
) {
  g.save();
  g.translate(x, y);
  g.rotate(rotate);
  g.scale(scale, scale);
  g.font = `${size}px ${font}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (width > 0) {
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.strokeText(s, 0, 0);
  }
  g.fillStyle = fill;
  g.fillText(s, 0, 0);
  g.restore();
}

// ── 轉輪 ──

/** 離停下還有 d 秒時，數字還差幾格。最後一段慢慢收 */
const remain = (d: number, speed: number, brake: number) => (d <= 0 ? 0 : (speed * d * d) / (d + brake));

/** 第 i 輪在第 t 秒停在哪（整數是正對中間，小數是滑到一半） */
export function reelAt(play: Play, i: 0 | 1 | 2, t: number): { value: number; stopped: boolean; since: number } {
  const stopBeat = play.beats.find((b) => b.stop === i);
  const final = play.digits[i];
  if (!stopBeat) return { value: final, stopped: true, since: 9 };
  const { t: ts } = stopBeat;
  if (i !== 1 || play.reach === null) {
    return { value: final - remain(ts - t, 16, 0.25), stopped: t >= ts, since: t - ts };
  }
  if (play.stick === null) return { value: final - remain(ts - t, 13, 3), stopped: t >= ts, since: t - ts };

  const grab = play.beats.find((b) => b.hit === 'stick')!.t;
  if (t < grab) return { value: play.stick - remain(grab - t, 13, 4), stopped: false, since: 0 };
  if (t < ts) return { value: play.stick + Math.sin(t * 46) * 0.035, stopped: false, since: 0 };
  const slipTo = play.id === 'revive' ? play.stick + 1 : final === play.stick ? final : play.stick + 1;
  const back = play.id === 'revive' ? play.beats[play.beats.length - 1].t : Infinity;
  if (t >= back) return { value: final, stopped: true, since: t - back };
  const k = Math.min((t - ts) / 0.3, 1);
  return { value: play.stick + (slipTo - play.stick) * k * k * (3 - 2 * k), stopped: k >= 1, since: t - ts };
}

function digit(g: G, n: number, x: number, y: number, size: number) {
  const d = ((Math.round(n) % 10) + 10) % 10;
  text(g, String(d), x, y + size * 0.05, size, { font: FONT, fill: INK, stroke: INK, width: size * 0.3 });
  text(g, String(d), x, y, size, { font: FONT, fill: DIGIT[d], stroke: '#fff', width: size * 0.17 });
}

/** 一輪數字，捲動方向往下。數字印在滾筒上，轉到上下兩端就壓扁、收掉 */
function reel(g: G, r: { value: number; stopped: boolean; since: number }, x: number, y: number, size: number) {
  const base = Math.floor(r.value);
  const f = r.value - base;
  g.save();
  if (r.stopped) {
    const pop = r.since < 0.25 ? 1 + 0.18 * Math.sin((r.since / 0.25) * Math.PI) : 1;
    g.translate(x, y);
    g.scale(pop, 2 - pop);
    digit(g, r.value, 0, 0, size);
  } else {
    // 離正面越遠的先畫，正面的疊在上面
    const seen = [-1, 0, 1, 2].map((k) => [k, (f - k) / 1.2] as const).filter(([, turn]) => Math.abs(turn) < 0.94);
    for (const [k, turn] of seen.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))) {
      const angle = (turn * Math.PI) / 2;
      g.save();
      g.translate(x, y + Math.sin(angle) * size * 0.86);
      g.scale(1, Math.cos(angle));
      digit(g, base + k, 0, 0, size);
      g.restore();
    }
  }
  g.restore();
}

// ── 背景 ──

function rays(g: G, cx: number, cy: number, turn: number, n: number, a: string, b: string) {
  g.fillStyle = a;
  g.fillRect(X, Y, W, H);
  g.fillStyle = b;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const t0 = turn + (i / n) * Math.PI * 2;
    const t1 = t0 + Math.PI / n;
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(t0) * 260, cy + Math.sin(t0) * 260);
    g.lineTo(cx + Math.cos(t1) * 260, cy + Math.sin(t1) * 260);
  }
  g.fill();
}

function stripes(g: G, shift: number, a: string, b: string) {
  g.fillStyle = a;
  g.fillRect(X, Y, W, H);
  g.fillStyle = b;
  g.beginPath();
  for (let i = -2; i < 12; i++) {
    const x = X + i * 36 + (shift % 36);
    g.moveTo(x, Y);
    g.lineTo(x + 18, Y);
    g.lineTo(x - 30, Y + H);
    g.lineTo(x - 48, Y + H);
  }
  g.fill();
}

function clouds(g: G, t: number, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const x = X + ((((i * 61 - t * (6 + i)) % (W + 80)) + W + 80) % (W + 80)) - 40;
    const y = Y + 22 + ((i * 53) % 110);
    g.beginPath();
    g.arc(x, y, 9, 0.4, Math.PI * 1.9);
    g.moveTo(x + 8, y + 9);
    g.arc(x + 20, y + 2, 7, Math.PI * 0.8, Math.PI * 2.2);
    g.moveTo(x - 24, y + 11);
    g.lineTo(x + 34, y + 11);
    g.stroke();
  }
}

function coins(g: G, t: number, n: number) {
  for (let i = 0; i < n; i++) {
    const k = (t * (0.5 + (i % 5) * 0.09) + i * 0.137) % 1;
    const x = X + ((i * 47.3) % W);
    const y = Y - 14 + k * (H + 28);
    const squash = Math.abs(Math.cos(t * 6 + i));
    g.beginPath();
    g.ellipse(x, y, 7.5 * squash + 1, 7.5, 0, 0, Math.PI * 2);
    g.fillStyle = '#ffd23a';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#8a4a00';
    g.stroke();
    if (squash > 0.4) g.strokeRect(x - 2.4 * squash, y - 2.4, 4.8 * squash, 4.8);
  }
}

type Mood = 'calm' | 'reach' | 'hot' | 'dark' | 'win' | 'rush';

function backdrop(g: G, cast: 'cai' | 'nezha', mood: Mood, t: number) {
  const cai = cast === 'cai';
  if (mood === 'dark') {
    g.fillStyle = '#0a0508';
    g.fillRect(X, Y, W, H);
  } else if (mood === 'hot') {
    rays(g, CXS, Y + 62, t * 0.9, 18, cai ? '#e0301c' : '#ff2d86', cai ? '#ffb21f' : '#ffe14a');
  } else if (mood === 'reach') {
    rays(g, CXS, Y + 70, t * 0.4, 14, cai ? '#f39a1d' : '#0b6b70', cai ? '#ffc742' : '#12918f');
  } else if (mood === 'win') {
    rays(g, CXS, Y + 80, t * 1.2, 16, '#ffd23a', '#fff3b8');
    coins(g, t, 22);
  } else if (mood === 'rush') {
    stripes(g, t * 120, cai ? '#ffc61a' : '#2ae6c8', cai ? '#ffb000' : '#18cdb0');
  } else if (cai) {
    rays(g, CXS, Y + 90, t * 0.05, 12, '#0f8a6d', '#128f72');
    clouds(g, t, 'rgba(255,241,207,.28)');
  } else {
    // 夜店的燈光掃過去
    g.fillStyle = '#17101d';
    g.fillRect(X, Y, W, H);
    for (let i = 0; i < 4; i++) {
      const a = Math.sin(t * 0.9 + i * 1.7) * 0.5;
      const x = X + 30 + i * 52;
      g.beginPath();
      g.moveTo(x, Y);
      g.lineTo(x + Math.tan(a) * H - 24, Y + H);
      g.lineTo(x + Math.tan(a) * H + 24, Y + H);
      g.closePath();
      g.fillStyle = ['rgba(42,230,200,.34)', 'rgba(255,45,134,.34)', 'rgba(232,255,58,.26)', 'rgba(255,45,134,.3)'][i];
      g.fill();
    }
  }
}

/** 全形驚嘆號佔一整格，排起來會鬆掉 */
const tight = (s: string) => s.replace(/！/g, '!').replace(/，/g, ' ');

function say(g: G, s: string, since: number, big: boolean) {
  if (!s) return;
  s = tight(s);
  // 喊完就收，不要一直擋著牠的臉
  const gone = Math.min(Math.max((since - 1.25) / 0.16, 0), 1);
  if (gone === 1) return;
  const pop = (1 - gone) * (since < 0.18 ? 0.4 + (since / 0.18) * 0.72 : 1 + 0.12 * Math.max(0, 1 - (since - 0.18) / 0.1));
  const size = Math.min(big ? 36 : 29, (W - 22) / s.length / 0.98);
  text(g, s, CXS, Y + H - 21, size, { fill: '#fff', stroke: INK, width: size * 0.34, rotate: -0.045, scale: pop });
}

const at = (g: G, x: number, y: number, s: number, draw: () => void) => {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  draw();
  g.restore();
};

/** 正面：很熱鬧的那一面 */
export function drawScreen(g: G, session: Session, t: number, still = false) {
  const { show, judge, core } = session;
  const s = core.state;
  const cast = session.cast ?? 'cai';
  g.save();
  g.beginPath();
  g.rect(X, Y, W, H);
  g.clip();

  if (judge) judgeScene(g, cast, judge, t);
  else if (s.phase === 'JACKPOT') jackpotScene(g, session, cast, t);
  else if (s.vOpen) vScene(g, cast, t);
  else if (show) playScene(g, session, show.ticket.play, show.t, t, still);
  else restScene(g, session, cast, t);

  if (s.phase === 'ST' && !judge) {
    marquee(g, '連莊中', `還有 ${s.stRemaining} 轉`);
  }
  g.restore();
}

/** 液晶上緣那一條：左邊說現在是什麼，右邊倒數。手機上整塊液晶不到四公分寬，字不能再小 */
function marquee(g: G, left: string, right: string) {
  g.fillStyle = INK;
  g.fillRect(X, Y, W, 26);
  text(g, left, X + 8, Y + 13.5, 17.5, { fill: '#ffd23a', width: 0, align: 'left' });
  text(g, right, X + W - 8, Y + 13.5, 17.5, { width: 0, align: 'right' });
}

/** 還沒進洞：上一次的數字停在那裡，貓在等。擺的位置要和演完那一格一樣，連莊區一秒空好幾次，差一點就會跳 */
function restScene(g: G, session: Session, cast: 'cai' | 'nezha', t: number) {
  const rush = session.core.state.phase === 'ST';
  backdrop(g, cast, rush ? 'rush' : 'calm', t);
  const last = session.onStage?.play.digits ?? [2, 5, 8];
  const digits = session.onStage?.play.id.startsWith('gate') ? null : last;
  at(g, CXS, Y + 134, 0.62, () => drawCat(g, { cast, pose: rush ? 'idle' : 'watch', t }));
  digits?.forEach((d, i) => digit(g, d, CXS + (i - 1) * 66, Y + 58 + (rush ? 18 : 0), 58));
}

function moodOf(play: Play, t: number, phase: string): Mood {
  const i = beatAt(play, t);
  const beat = play.beats[i];
  if (beat.hit === 'dark') return 'dark';
  if (beat.hit === 'win') return 'win';
  if (phase === 'ST') return 'rush';
  if (play.id === 'sure') return 'win';
  if (play.reach === null) return 'calm';
  const reached = play.beats.find((b) => b.hit === 'reach')!.t;
  if (t < reached) return 'calm';
  if (beat.hit === 'lose') return 'calm';
  return play.stick !== null && t >= 3.4 ? 'hot' : 'reach';
}

function poseAt(play: Play, t: number): Pose {
  for (let i = beatAt(play, t); i >= 0; i--) if (play.beats[i].pose) return play.beats[i].pose!;
  return 'idle';
}

function playScene(g: G, session: Session, play: Play, t: number, clock: number, still: boolean) {
  const cast = session.cast!;
  const phase = session.core.state.phase;
  const mood = moodOf(play, t, phase);
  backdrop(g, cast, mood, still ? 0 : clock);
  if (play.id === 'gate' || play.id === 'gateMiss') {
    gateScene(g, cast, play, t, clock);
    return;
  }

  const beat = play.beats[beatAt(play, t)];
  const pose = poseAt(play, t);
  const reach = play.reach !== null && t >= play.beats.find((b) => b.hit === 'reach')!.t;
  const flash = !still && beat.hit === 'win' && t - beat.t < 0.12;
  const top = phase === 'ST' ? 18 : 0;

  if (reach && mood !== 'win') {
    // 聽牌：兩邊退到角落，中間那個放大
    const k = Math.min((t - play.beats.find((b) => b.hit === 'reach')!.t) / 0.25, 1);
    const spread = 66 + k * 14;
    const small = 58 - k * 12;
    const y = Y + 58 + top - k * 22;
    const heavy = play.stick !== null && (pose === 'push' || pose === 'strain');
    at(g, CXS, Y + (heavy ? 118 : 124), heavy ? 0.72 : 0.66, () => drawCat(g, { cast, pose, t: clock }));
    reel(g, reelAt(play, 0, t), CXS - spread, y, small);
    reel(g, reelAt(play, 2, t), CXS + spread, y, small);
    g.save();
    const shake = pose === 'strain' ? Math.sin(clock * 50) * 1.6 : 0;
    reel(g, reelAt(play, 1, t), CXS + shake, Y + 40 + top * 0.8, 58 + k * 10);
    g.restore();
  } else if (mood === 'win' && play.digits[0] === play.digits[1] && reelAt(play, 1, t).stopped) {
    at(g, CXS, Y + 116, 0.7, () => drawCat(g, { cast, pose, t: clock }));
    play.digits.forEach((d, i) => digit(g, d, CXS + (i - 1) * 68, Y + 38 + top * 0.8 + Math.sin(clock * 9 - i) * 4, 60));
  } else {
    at(g, CXS, Y + 134, 0.62, () => drawCat(g, { cast, pose, t: clock }));
    for (const i of [0, 1, 2] as const) reel(g, reelAt(play, i, t), CXS + (i - 1) * 66, Y + 58 + top, 58);
  }
  if (beat.say) say(g, beat.say, t - beat.t, beat.hit === 'win' || pose === 'strain');
  if (flash) {
    g.fillStyle = 'rgba(255,255,255,.75)';
    g.fillRect(X, Y, W, H);
  }
}

/** 混合機的連莊區：三顆燈亮到底，門就開 */
function gateScene(g: G, cast: 'cai' | 'nezha', play: Play, t: number, clock: number) {
  const beat = beatAt(play, t);
  const open = play.id === 'gate' && t >= 1.5;
  text(g, 'V', CXS, Y + 74, 92, { font: FONT, fill: open ? '#ff2d86' : '#1b8f80', stroke: open ? '#fff' : '#0f6f63', width: 14, scale: open ? 1 + Math.sin(clock * 20) * 0.05 : 1 });
  for (let i = 0; i < 3; i++) {
    const lit = i <= beat && !(play.id === 'gateMiss' && t >= 1.5);
    g.beginPath();
    g.arc(X + 26 + i * 0, Y + 46 + i * 28, 10, 0, Math.PI * 2);
    g.fillStyle = lit ? '#fff36b' : '#0f6f63';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = INK;
    g.stroke();
  }
  at(g, X + W - 46, Y + 118, 0.56, () => drawCat(g, { cast, pose: open ? 'shout' : t >= 1.5 ? 'fall' : 'alert', t: clock }));
  const b = play.beats[beat];
  if (b.say) say(g, b.say, t - b.t, true);
  else if (play.id === 'gateMiss' && t >= 1.5) say(g, '門沒開', t - 1.5, false);
}

/** 門開了，等那顆珠子 */
function vScene(g: G, cast: 'cai' | 'nezha', t: number) {
  backdrop(g, cast, 'hot', t);
  text(g, 'V', CXS, Y + 66, 96, { font: FONT, fill: '#ff2d86', stroke: '#fff', width: 14, scale: 1 + Math.sin(t * 8) * 0.06 });
  at(g, CXS, Y + 150, 0.7, () => drawCat(g, { cast, pose: 'watch', t }));
  text(g, '看珠子', CXS, Y + H - 18, 26, { width: 9, rotate: -0.04 });
}

function jackpotScene(g: G, session: Session, cast: 'cai' | 'nezha', t: number) {
  const s = session.core.state;
  backdrop(g, cast, 'win', t);
  at(g, CXS, Y + 98, 0.86, () => drawCat(g, { cast, pose: 'win', t }));
  marquee(g, s.consecutiveWins > 1 ? `連莊 ${s.consecutiveWins} 次` : '大當', `${s.round}/${s.totalRounds} 回合`);
  // 這一回合收了幾顆
  for (let i = 0; i < 10; i++) {
    g.beginPath();
    g.arc(X + 18 + i * 20, Y + H - 13, 7, 0, Math.PI * 2);
    g.fillStyle = i < s.ballsInRound ? '#fff' : 'rgba(42,13,16,.35)';
    g.fill();
    g.lineWidth = 2.4;
    g.strokeStyle = INK;
    g.stroke();
  }
}

/** 第一次大當打完：進不進連莊，賣三秒關子 */
function judgeScene(g: G, cast: 'cai' | 'nezha', judge: { t: number; rush: boolean }, t: number) {
  const done = judge.t > 2.2;
  backdrop(g, cast, done ? (judge.rush ? 'win' : 'dark') : 'reach', t);
  at(g, CXS, Y + 104, 0.84, () => drawCat(g, { cast, pose: done ? (judge.rush ? 'win' : 'fall') : 'strain', t }));
  text(g, '進不進連莊？', CXS, Y + 20, 21, { width: 8 });
  if (done) say(g, judge.rush ? '進！' : '沒有。', judge.t - 2.2, true);
  else {
    for (let i = 0; i < 3; i++) {
      if (judge.t > 0.5 * (i + 1)) text(g, '？', CXS + (i - 1) * 40, Y + H - 20, 30, { fill: '#fff36b', width: 9 });
    }
  }
}

/** 看穿之後：同一格畫面的幕後。數字變成淡淡的鬼影，貓在照念 */
export function drawBackstage(g: G, session: Session, t: number) {
  const { show, judge } = session;
  const s = session.core.state;
  const cast = session.cast ?? 'cai';
  g.save();
  g.beginPath();
  g.rect(X, Y, W, H);
  g.clip();
  g.globalAlpha = 0.2;
  if (show && !show.ticket.play.id.startsWith('gate')) {
    const { play } = show.ticket;
    for (const i of [0, 1, 2] as const) reel(g, reelAt(play, i, show.t), CXS + (i - 1) * 70, Y + 44, 54);
  }
  g.globalAlpha = 1;
  at(g, CXS, Y + 84, 0.82, () => drawCat(g, { cast, pose: 'idle', t, backstage: true }));
  const line = judge ? '到底進不進連莊' : s.phase === 'JACKPOT' ? '恭喜恭喜' : show ? show.ticket.play.beats[beatAt(show.ticket.play, show.t)].say : '';
  if (line) {
    const flat = line.replace(/！/g, '').replace(/，/g, ' ');
    g.font = `17px ${SMALL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = g.measureText(flat).width + 20;
    g.fillStyle = '#eafdff';
    g.beginPath();
    g.roundRect(CXS - w / 2, Y + 5, w, 28, 4);
    g.moveTo(CXS - 5, Y + 32);
    g.lineTo(CXS, Y + 40);
    g.lineTo(CXS + 5, Y + 32);
    g.fill();
    g.fillStyle = '#04161b';
    g.fillText(flat, CXS, Y + 19.5);
  }
  g.restore();
}
