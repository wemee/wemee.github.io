/**
 * 561「法庭」的接線：出題、敲槌、下一位，還有沒人碰時自己審第一案給你看。
 * 規矩在 cases.ts，畫法在 draw.ts，這裡只管現在演到哪裡。
 */
import { clamp, debug, sound } from '@/lib/kit';
import { createJobs } from '@/lib/math/numbers/jobs';
import { factor, isPrime, type Factor } from '@/lib/math/numbers/prime';
import { inView, lampTone } from '../night';
import { $, openRoom, type Room } from '../room';
import { DOCKET, STAND_IN, bigOne, draw as pick, opening, report, shoot, verdict, type Case, type Shot, type Trial } from './cases';
import { CURTAIN, chance, coat, crowd, film, frame, gavel, length, light, plan, room as hall, type Plan } from './draw';

/** 木槌落下、大衣掉下來的時間。放人的時候燈先亮著，等一下才知道有沒有放錯 */
const HIT = 0.16, FALL = { guilty: 0.5, honest: 0.85, fooled: 1.25 }, SLIP = 0.24;
/** 剛換人或剛揭曉的這幾秒，連點過來的不算 */
const DEAF = 0.6;

const noise = {
  step: (i: number) => sound.tone({ freq: i % 2 ? 150 : 180, type: 'triangle', release: 0.05, gain: 0.1, id: 'step', gap: 60 }),
  pass: () => sound.tone({ freq: 523, type: 'triangle', release: 0.25, gain: 0.12 }),
  caught: () => sound.tone({ freq: 160, to: 90, type: 'square', release: 0.35, gain: 0.16 }),
  glass() { sound.noise({ release: 0.35, gain: 0.22, filter: { freq: 5000, to: 1800, type: 'highpass' } }); for (const [i, f] of [880, 660, 880, 660].entries()) setTimeout(() => sound.tone({ freq: f, type: 'square', release: 0.12, gain: 0.07 }), 90 + i * 130); },
  curtain: () => sound.tone({ freq: 130, to: 420, type: 'triangle', release: 0.45, gain: 0.14 }),
  gavel() { sound.thud({ freq: 120, gain: 0.7 }); sound.tone({ freq: 420, to: 180, type: 'square', release: 0.07, gain: 0.2 }); },
  lamp: (n: bigint) => sound.tone({ freq: lampTone(Number(n % 10n)), release: 0.9, gain: 0.22 }),
  free: () => sound.chord(['G4', 'C5', 'E5', 'G5'], { strum: 0.05, gain: 0.3 }),
  tumble: (k: number) => { for (let i = 0; i < Math.min(k, 6); i++) setTimeout(() => sound.tone({ freq: 330 - i * 45, to: 220 - i * 30, type: 'triangle', release: 0.16, gain: 0.2 }), 950 + i * 130); },
  sorry: () => sound.tone({ freq: 330, to: 196, type: 'triangle', release: 0.7, gain: 0.2 }),
};

const spread = (list: readonly Factor[]): bigint[] => list.flatMap((f) => Array<bigint>(f.power).fill(f.prime));

export function start(root: HTMLElement): void {
  const status = $(root, '.status'), foot = $(root, '.foot'), header = $(root, 'header');
  const asks = $(root, '.asks'), type = $<HTMLFormElement>(root, '.type'), call = $<HTMLFormElement>(root, '.call');
  const judge = $(root, '.judge'), prime = $(judge, '.prime'), fake = $(judge, '.fake'), next = $<HTMLButtonElement>(root, '.next'), draw = $<HTMLButtonElement>(root, '.draw');
  const chips = [...asks.querySelectorAll<HTMLButtonElement>('[data-ask]')], own = $<HTMLButtonElement>(root, '.own');

  /** DOCKET 的第幾案；審完之後就一直是 DOCKET.length */
  let index = 0;
  let trial: Trial & { factors: bigint[]; shots: Shot[] };
  /** 還在拆，不知道大衣裡是誰 */
  let waiting = false;
  let shot: Shot | undefined, at = 0, told = true, heard = -1;
  /** 上台幾秒、敲槌幾秒（-1 還沒敲）、大衣掉下來幾秒（-1 還沒掉） */
  let age = 0, struck = -1, fell = -1, guilty = false, hit = false;
  let stage: Plan;
  /** 沒人碰的時候：審到第幾步、等了幾秒 */
  let demo = 0, idle = 0;
  /** 焦點在按鈕這一區。按鈕一藏起來瀏覽器就把焦點丟掉，鍵盤的人會從頁首重來，所以自己記著、換按鈕時接回去 */
  let held = false;

  const tell = (s: string) => { status.textContent = s; };
  const caught = () => trial.shots.some((s) => s.end !== 'home');
  const over = () => index >= DOCKET.length;

  const jobs = createJobs((job) => {
    if (job.n !== trial.n || !waiting || job.state === 'running') return;
    trial.factors = job.state === 'done' ? spread(job.factors) : spread(factor(job.n));
    waiting = false;
  });
  function who(n: bigint): bigint[] {
    if (isPrime(n) !== 'no') return [n];
    const job = jobs.want([n])[0]!;
    waiting = job.state !== 'done';
    return spread(job.factors);
  }

  /** 請一個人上台。say 是接在前面的話 */
  function seat(c: Case, say = '', factors?: bigint[]) {
    waiting = false;
    trial = { ...c, factors: [], shots: [] };
    trial.factors = factors ?? who(c.n);
    shot = undefined;
    told = true;
    age = at = 0;
    struck = fell = -1;
    hit = false;
    tell(say + opening(c, over() ? -1 : index));
    face();
  }
  function big() {
    const { n, factors } = bigOne();
    seat({ n, way: 'new', big: true }, '', factors);
  }

  /** 按鈕現在該長什麼樣 */
  function face() {
    const done = fell >= 0;
    type.hidden = true;
    call.hidden = !(done && over());
    asks.hidden = !call.hidden;
    asks.classList.toggle('off', struck >= 0);
    judge.hidden = done;
    judge.classList.toggle('off', struck >= 0);
    // 都露餡了，黃色就不該還停在「是質數」
    prime.classList.toggle('main', !caught());
    fake.classList.toggle('main', caught());
    next.hidden = !done;
    for (const b of [...chips, own]) b.hidden = !!trial.big;
    draw.hidden = !trial.big;
    for (const b of chips) {
      const a = BigInt(b.dataset.ask!), seen = trial.shots.find((s) => s.a === a);
      b.disabled = a > trial.n - 2n;
      b.classList.toggle('bad', !!seen && seen.end !== 'home');
      b.querySelector('small')!.textContent = seen ? (seen.end === 'home' ? '過' : '露餡') : '';
    }
    const { n, way } = trial;
    next.textContent = over() || (n === 561n && way === 'new') ? (over() ? '再來一個大的' : '來個大的')
      : way === 'old' && (n === STAND_IN || (n === 561n && !caught())) ? '換個問法，再審 561' : '下一位';
    const now = document.activeElement;
    if (held && (done || struck < 0) && (!foot.contains(now) || now!.closest('[hidden], .off'))) (done ? next : trial.big ? draw : chips[0]!).focus({ preventScroll: true });
  }

  function ask(a: bigint) {
    if (struck >= 0) return;
    finish();
    shot = shoot(a, trial.n, trial.way);
    at = 0;
    told = false;
    heard = -1;
    tell(trial.big ? '抽了一題，看他怎麼走。' : `拿 ${a} 考他，看他走去哪裡。`);
    if (room.calm) finish();
  }
  /** 這一題直接看結果 */
  function finish() {
    if (told || !shot) return;
    told = true;
    at = Math.max(at, length(shot) + (room.calm ? 1 : 0));
    const before = caught();
    if (!trial.shots.some((s) => s.a === shot!.a)) trial.shots.push(shot);
    tell(before && shot.end === 'home' ? '這題過了，可是他已經露餡過，一次就夠了。' : report(shot, trial.big ? trial.shots.length : 0, trial.shots.length > 1));
    if (shot.end === 'home') noise.pass(); else if (shot.end === 'window') noise.glass(); else noise.caught();
    face();
  }

  /** 561 再審：第二台攝影機剛裝上來 */
  const fresh = () => index === DOCKET.length - 1 && !shot && !room.calm;

  function strike(as: boolean) {
    if (struck >= 0 || age < DEAF) return;
    finish();
    guilty = as;
    struck = 0;
    // 示範的時候不是「你」判的
    tell(`${room.touched ? '你' : ''}判他是${guilty ? '冒牌貨。' : '質數，放人。'}`);
    face();
    if (room.calm) { bang(); struck = 9; }
  }
  function bang() { hit = true; noise.gavel(); if (!guilty) noise.lamp(trial.n); }
  function reveal() {
    fell = room.calm ? 9 : 0;
    tell(verdict(trial, guilty));
    if (trial.factors.length > 1) noise.tumble(trial.factors.length); else if (guilty) noise.sorry(); else noise.free();
    face();
  }

  function forward(say = '') {
    const old = trial;
    if (over()) return big();
    if (old.n === 561n && old.way === 'old' && caught()) return seat({ n: STAND_IN, way: 'old' });
    index++;
    if (over()) big(); else seat(DOCKET[index]!, say);
  }

  /* 按鈕 */
  const touch = () => { room.touched = true; };
  foot.addEventListener('focusin', () => { held = true; });
  foot.addEventListener('focusout', (e) => { if (e.relatedTarget && !foot.contains(e.relatedTarget as Node)) held = false; });
  // 捲到下面看文章時，空白鍵是捲頁。剛按過的按鈕還拿著焦點的話，會變成替上面出題
  addEventListener('scroll', () => {
    const now = document.activeElement;
    if (!(now instanceof HTMLButtonElement) || !foot.contains(now) || inView(root)) return;
    held = false;
    now.blur();
  }, { passive: true });
  foot.addEventListener('pointerdown', touch);
  foot.addEventListener('keydown', touch);
  for (const b of chips) b.addEventListener('click', () => { touch(); ask(BigInt(b.dataset.ask!)); });
  draw.addEventListener('click', () => { touch(); ask(pick(trial.n)); });
  prime.addEventListener('click', () => { touch(); strike(false); });
  fake.addEventListener('click', () => { touch(); strike(true); });
  next.addEventListener('click', () => { touch(); if (fell > DEAF) forward(); });

  const field = $<HTMLInputElement>(type, 'input'), named = $<HTMLInputElement>(call, 'input');
  own.addEventListener('click', () => { touch(); asks.hidden = true; type.hidden = false; field.value = ''; field.focus({ preventScroll: true }); });
  $(type, '.close').addEventListener('click', () => { face(); own.focus({ preventScroll: true }); });
  const number = (s: string): bigint | null => { const t = s.normalize('NFKC').replace(/[\s,，]/g, ''); return /^\d+$/.test(t) ? BigInt(t) : null; };
  type.addEventListener('submit', (e) => {
    e.preventDefault();
    const a = number(field.value), most = trial.n - 2n;
    if (a === null || a < 2n || a > most) return tell(String(most).length > 6 ? '挑 2 以上、比他小的整數。' : `挑 2 到 ${most} 之間的整數。`);
    field.blur();
    face();
    ask(a);
  });
  call.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = number(named.value);
    if (n === null || n < 5n || String(n).length > 24) return tell('要 5 以上、24 位以內的整數。');
    named.blur();
    named.value = '';
    seat({ n, way: 'new' });
  });

  /** 沒人碰：自己考 119 一題、敲槌，換 113 上台就停下來等人 */
  function rehearse(dt: number) {
    if (room.touched || room.calm || demo > 2) return;
    idle += dt;
    if (demo === 0 && idle > 1.6) { demo = 1; idle = 0; ask(2n); }
    else if (demo === 1 && told && idle > 4.2) { demo = 2; idle = 0; strike(true); }
    else if (demo === 2 && fell > 3) { demo = 3; forward('換你。'); }
  }

  const place = (r: Room) => { stage = plan(r.w, r.h, r.at(header).bottom + 14, Math.round(r.at(foot).y - 14)); };
  const room: Room = openRoom(root, {
    resize: place,
    update(dt) {
      rehearse(dt);
      age += dt;
      if (fresh() && age >= CURTAIN.wait && age - dt < CURTAIN.wait) noise.curtain();
      if (shot && !told) {
        at += dt;
        const f = shot.way === 'old' || at < 0.4 ? Math.floor(at * 9) : 100 + frame(shot, at);
        if (f !== heard) { heard = f; noise.step(f); }
        if (at >= length(shot)) finish();
      } else at += dt;
      if (struck < 0) return;
      struck += dt;
      if (!hit && struck >= HIT) bang();
      const truth = trial.factors.length === 1;
      if (fell < 0) { if (!waiting && struck > (guilty ? FALL.guilty : truth ? FALL.honest : FALL.fooled)) reveal(); }
      else fell += dt;
    },
    draw({ g, now }) {
      const p = stage, honest = trial.factors.length === 1, on = fell < 0 ? 1 : clamp(1 - fell / SLIP, 0, 1);
      const shake = hit && struck < 0.4 && !room.calm ? (0.4 - struck) * 14 : 0;
      hall(g, p);
      g.translate(0, Math.sin(struck * 70) * shake);
      // 判了質數燈就亮。放錯人的話，大衣掉下來之前閃兩下就熄
      let glow = hit && !guilty ? 1 : fell > 0.3 && honest ? 1 : 0;
      if (glow && !honest && !waiting) glow = struck < FALL.fooled - 0.5 ? 1 : fell >= 0 ? 0 : Math.sin(struck * 42) > 0 ? 0.8 : 0.1;
      light(g, p, glow);
      film(g, p.screen, { way: trial.way, n: trial.n, shot, t: at, wake: fresh() ? age : undefined });
      if (trial.big && trial.shots.length && fell < 0 && !caught()) chance(g, p, trial.shots.length, told ? clamp((at - (shot ? length(shot) : 0)) / 0.5, 0, 1) : 1);
      // 舉起來、落下，落到底就是 HIT
      const up = HIT * 0.6, swing = struck < 0 || struck > HIT ? 0 : struck < up ? Math.sin((struck / up) * Math.PI * 0.5) : 1 - (struck - up) / (HIT - up);
      gavel(g, p, swing, hit ? (struck - HIT) / 0.3 : 0);
      const coming = room.calm ? 1 : clamp(age / 0.45, 0, 1);
      if (fell >= 0) {
        if (on <= 0.02) coat(g, p.x, p.floor, p.tall, { on: 0, under: trial.factors.length });
        crowd(g, p, trial.factors, fell, !guilty && !honest);
        if (on > 0.02) coat(g, p.x, p.floor, p.tall, { on });
      } else {
        const nervous = !guilty && !honest && struck > FALL.fooled - 0.5 ? Math.sin(struck * 34) : trial.n === 341n ? Math.sin(now * 7) * 0.22 : Math.sin(now * 1.7) * 0.12;
        coat(g, p.x - (1 - coming) ** 2 * (p.x + p.tall), p.floor, p.tall, { n: String(trial.n), sway: room.calm ? 0 : nervous, stride: coming < 1 ? age * 5 : undefined });
      }
    },
  });

  // 畫布上的字要先叫字型來，不然第一次畫會用系統字
  void document.fonts.load('20px Huninn', '0123456789每步乘走拿考他這一段沒拍到過露餡第撐得過的假貨最多不到一兆分之…−×/').then(() => room.loop.step(0));
  seat(DOCKET[0]!);
  place(room);
  room.loop.start();
  debug({ loop: room.loop, touch, play: { ask: (a: number) => ask(BigInt(a)), strike, forward, big, seat, get trial() { return trial; }, get index() { return index; }, get fell() { return fell; } } });
}
