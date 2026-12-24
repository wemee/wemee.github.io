/** 黑板的互動：下筆、每一格重算、十個數字搶答、第二名求情、騙到了收進錯題本 */
import { createIntake } from '@/components/tools/shared';
import { clamp, createLoop, createParticles, createStore, debug, fitCanvas, mountMuteButton, reducedMotion, shareCanvas, sound } from '@/lib/kit';
import { count, drop, keep, nextTarget, pack, readBook, unpack, worst, type Book } from '@/lib/digits/book';
import { suggest, type Hint } from '@/lib/digits/hint';
import { BOARD, ink, look, STROKE_WIDTH, wipe, type Sight, type Stroke } from '@/lib/digits/ink';
import { loadNet, type Net } from '@/lib/digits/net';
import { polylines, resample } from '@/lib/digits/path';
import { copyOut, lift, type Lifted } from '@/lib/digits/photo';
import { plan, reach, reachAlong, reachOver, type Detour, type Reach } from '@/lib/digits/reach';
import * as say from '@/lib/digits/words';
import { drawArm, drawBoard, drawEraser, drawGhost, drawStick, type Rect } from './_board';
import { createChalk, createGrain, drawSight, drawTiny, type Chalk } from './_chalk';
import { centerOf, createCrew, drawMember, heightOf, stretch, type Stand } from './_crew';
import { drawPoster } from './_poster';

const root = document.querySelector<HTMLElement>('#dr')!;
const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
const make = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const calm = reducedMotion();

/* ---- 狀態 ---- */
const store = createStore<Book>({ key: 'wemee:digits', version: 1, fallback: {} });
let book = readBook(store.load());
let target = nextTarget(book, 3);
let strokes: Stroke[] = [];
let photo: Lifted | null = null;
let pen: { id: number; stroke: Stroke } | null = null;
let net: Net | null = null;
let sight: Sight | null = null;
let odds: Float32Array | null = null;
let lead = -1;
let dirty = false;
/** 示範還在演：碰一下就收掉 */
let demo: Generator<number, void> | null = null;
let demoWait = 0;
/** 黑板上是擺給不要動畫的人看的那個 4 */
let posed = false;
let time = 0;
/** 停筆多久了 */
let rest = 0;
/** 黑板空著多久了 */
let away = 0;
/** 正在想要補哪裡 */
let thinking: { to: number | null; job: Generator<undefined, Hint | null> } | null = null;
let beg: (Hint & { at: number }) | null = null;
/** 伸手前先想好怎麼繞（數字 → 路線）。版面、按鈕或要補的地方變了就重想 */
let detours: Record<number, Detour> = {};
/** 這個字已經替誰想過了，不要一直重想 */
let begged = false;
/** 這個字它認得過（所以現在喊錯是真的被騙，不是你寫了別的） */
let known = false;
/** 騙到之後那一秒半：真正的數字在跳腳 */
let shock: { left: number; target: number; said: number; kept: boolean; fresh: boolean } | null = null;
/** 騙到的字縮小、飛進它那一格。fresh：這一格本來是空的 */
let fly: { strokes: Stroke[]; slot: number; t: number; fresh: boolean } | null = null;
/** 剛收進去的那個，按錯了可以整個放回來。下一筆落下就算數了 */
let regret: { book: Book; target: number; strokes: Stroke[]; photo: Lifted | null; at: number } | null = null;
/** 點了錯題本的哪一格來看 */
let picked = -1;
/** 十個都騙到了：全體跳一輪、垂頭喪氣，再把那張圖遞過來 */
let finale: { t: number; next: number; given: boolean } | null = null;
let rubbing: { path: Stroke; t: number; at: number } | null = null;
let tip = { x: BOARD / 2, y: BOARD * 0.7, shown: false, down: false, keyboard: false };
let glance = { x: 0, y: 0, left: 0 };
let mouse: { x: number; y: number } | null = null;

const crew = createCrew();
const dust = createParticles(140);

/* ---- 畫布 ---- */
const boardCtx = make(BOARD, BOARD).getContext('2d', { willReadFrequently: true })!;
const scratch = make(BOARD, BOARD).getContext('2d', { willReadFrequently: true })!;
const small = make(28, 28).getContext('2d', { willReadFrequently: true })!;
wipe(boardCtx);
const grains = createGrain(make);
let chalk: Chalk;
let stand: Stand;
let slate: Rect;
let ratio = 1;
let frameTop = 18;
/** 擺法：wide、tall、flat，由 _digits.css 決定 */
let shape = 'wide';
/** 手機上手臂不能蓋住的：題目裡的數字、進度、問你的那兩顆按鈕 */
let keepOut: Rect[] = [];
let plain = 'sans-serif';
const actors = fitCanvas($<HTMLCanvasElement>('.actors'), { onResize: () => { layout(); loop.step(0); } });
const chalkCtx = $<HTMLCanvasElement>('.chalk').getContext('2d')!;
const sightCanvas = $<HTMLCanvasElement>('.sight canvas');

function layout() {
  ratio = Math.min(devicePixelRatio || 1, 2);
  plain = getComputedStyle(root).fontFamily;
  const origin = root.getBoundingClientRect();
  const rect = (el: Element): Rect => {
    const r = el.getBoundingClientRect();
    return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
  };
  const style = getComputedStyle(root);
  shape = style.getPropertyValue('--shape').trim();
  const frame = parseFloat(style.getPropertyValue('--frame'));
  const ledge = parseFloat(style.getPropertyValue('--ledge'));
  /** 把幾塊內容一起框起來，四邊加木框；下緣是粉筆溝的已經算在內容裡 */
  const around = (list: string[], foot = frame): Rect => {
    const all = list.map((one) => rect($(one)));
    const x = Math.min(...all.map((o) => o.x)) - frame;
    const y = Math.min(...all.map((o) => o.y)) - frame;
    return { x, y, w: Math.max(...all.map((o) => o.x + o.w)) + frame - x, h: Math.max(...all.map((o) => o.y + o.h)) + foot - y };
  };
  slate = rect($('.slate'));
  frameTop = frame;

  const wood = $<HTMLCanvasElement>('.wood');
  const w = rect(wood);
  wood.width = Math.round(w.w * ratio);
  wood.height = Math.round(w.h * ratio);
  const ctx = wood.getContext('2d')!;
  ctx.scale(ratio, ratio);
  ctx.translate(-w.x, -w.y);
  let perched: Rect; // 數字站在哪一塊上面
  if (shape === 'wide') {
    perched = rect($('.board'));
    drawBoard(ctx, { board: perched, frame, ledge, slate, seams: [slate.x, slate.x + slate.w] });
  } else {
    perched = around(['.ask', '.act', '.ledge'], 0);
    const lower = around(['.sight', '.book']);
    // 它看到的和錯題本是另一塊小的，用繩子吊在下面
    ctx.strokeStyle = '#8d8570';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const x of [0.14, 0.86]) {
      ctx.moveTo(lower.x + lower.w * x, lower.y - 60);
      ctx.lineTo(lower.x + lower.w * x, lower.y + frame * 0.5);
    }
    ctx.stroke();
    drawBoard(ctx, { board: lower, frame, ledge: frame, slate: null, seams: [] });
    drawBoard(ctx, { board: perched, frame, ledge, slate: shape === 'tall' ? slate : null, seams: [] });
    if (shape === 'flat') drawBoard(ctx, { board: around(['.slate']), frame, ledge: frame, slate, seams: [] });
  }

  const small = shape !== 'wide';
  const head = perched.y;
  const slot = (perched.w - frame * 2) / 10;
  stand = {
    floor: perched.y + 2,
    left: perched.x + frame,
    slot,
    fat: small ? 1.34 : 1.06,
    squat: Math.min(slot * (small ? 1.05 : 0.8), head * 0.42),
    tall: Math.min(head - (small ? 12 : 30), slot * (small ? 3.1 : 2.1)),
  };
  if (finale) boast();
  if (finale?.given) surrender(); // 手機轉了方向，換人拿
  measure();

  const pixels = Math.round(slate.w * ratio);
  if (chalk?.pixels !== pixels) {
    chalkCtx.canvas.width = chalkCtx.canvas.height = pixels;
    chalk = createChalk(make, grains, pixels, ratio / 1.4);
    repaint();
  }
  const side = Math.floor(sightCanvas.clientWidth / 28) * 28;
  sightCanvas.width = sightCanvas.height = side * ratio + 2;
  paintSight();
  paintBook();
}

function measure() {
  detours = {};
  const origin = root.getBoundingClientRect();
  const text = askSpans[0].firstChild;
  const at = text?.textContent!.search(/\d/) ?? -1;
  const number = document.createRange();
  if (text && at >= 0) {
    number.setStart(text, at);
    number.setEnd(text, at + 1);
  }
  const tally = document.createRange();
  tally.selectNodeContents(countEl);
  keepOut = [number, tally, claimEl, otherEl]
    .map((thing) => thing.getBoundingClientRect())
    .filter((r) => r.width > 0)
    .map((r) => ({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }));
}

/** 整塊重畫（換大小、退一筆） */
function repaint() {
  chalk.clear();
  if (photo) chalk.paste((ctx, scale) => copyOut(photo!, ctx, scale, make));
  for (const s of strokes) chalk.stroke(s);
  chalk.show(chalkCtx);
}
/** 給網路看的那張也整塊重畫 */
function rewrite() {
  wipe(boardCtx);
  if (photo) copyOut(photo, boardCtx, 1, make);
  for (const s of strokes) ink(boardCtx, s);
  repaint();
  dirty = true;
}

function paintSight() {
  const ctx = sightCanvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, sightCanvas.width, sightCanvas.height);
  drawSight(ctx, sight?.pixels ?? null, 0, 0, sightCanvas.width - 2);
}

function paintBook() {
  // 還在飛的那個，落進格子才算
  const done = count(book) - (fly?.fresh ? 1 : 0);
  tallyEl.textContent = countEl.querySelector('b')!.textContent = `${done}/10`;
  $('.poster').hidden = done === 0;
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-slot]')) {
    const n = Number(button.dataset.slot);
    const got = book[n];
    button.setAttribute('aria-pressed', String(n === target));
    button.setAttribute('aria-label', got ? `${n}：它說 ${got.said}，${say.percent(got.sure)}。再騙一次` : `${n}：還沒騙到。換成這一題`);
    const canvas = button.querySelector('canvas')!;
    const side = Math.min(button.clientWidth, button.clientHeight);
    canvas.width = Math.round(button.clientWidth * ratio);
    canvas.height = Math.round(button.clientHeight * ratio);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(ratio, ratio);
    ctx.translate((button.clientWidth - side) / 2, (button.clientHeight - side) / 2);
    ctx.font = `700 ${side * 0.62}px ${getComputedStyle(root).getPropertyValue('--hand')}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if (!got || fly?.slot === n) {
      ctx.fillStyle = 'rgba(246,244,234,.4)';
      ctx.fillText(String(n), side / 2, side * 0.54);
      continue;
    }
    if (got.ink.length) drawTiny(ctx, got.ink, side * 0.06, side * 0.08, side * 0.62);
    else drawSight(ctx, unpack(got.seen), side * -0.02, side * 0.02, side * 0.76, false);
    // 右下角紅粉筆：它的答案
    ctx.font = `700 ${side * 0.46}px ${getComputedStyle(root).getPropertyValue('--hand')}`;
    ctx.fillStyle = '#ff8f7d';
    ctx.fillText(String(got.said), side * 0.8, side * 0.74);
  }
}

/* ---- 說話 ---- */
const noteEl = $('.note');
const claimEl = $<HTMLButtonElement>('.claim');
const otherEl = $<HTMLButtonElement>('.other');
const countEl = $<HTMLButtonElement>('.count');
const tallyEl = $('.tally');
const prizeEl = $('.prize');
const askSpans = root.querySelectorAll<HTMLElement>('.ask span');
/** 數字和前後的字黏在一起，放不下的時候才會斷在標點後面，不會拆成「不是／5？」 */
const glue = (text: string) => text.replaceAll(' ', '\u00a0');
function note(line: string, hot = false) {
  const text = glue(line);
  if (noteEl.textContent !== text) noteEl.textContent = text;
  noteEl.classList.toggle('hot', hot);
}
/** 模型還沒到（或到不了）時要說的話 */
let absent: string = say.LINES.loading;

function ask([a, b]: readonly string[]) {
  askSpans[0].textContent = a;
  askSpans[1].textContent = b;
}
function setTarget(n: number) {
  target = n;
  known = false;
  ask(say.ask(n, !!book[n]));
  claimEl.textContent = `${say.LINES.claim} ${n}`;
  paintBook();
  judge();
}

/** 寫夠大了才算數，不然剛下筆的一點也會叫你承認 */
const enough = () => !!sight && Math.max(sight.crop.ink.w, sight.crop.ink.h) > 60;
/** 它喊的不是這一題，要問你到底寫了什麼 */
const asking = () => !demo && !posed && !shock && !pen && !!odds && enough() && lead !== target;

/** 旁邊有兩顆按鈕的時候位置很小，話要說短一點 */
const brief = () => shape !== 'wide' && asking();

/** 停筆之後：它認對還是認錯 */
function judge() {
  choices();
  if (demo || shock || finale || pen) return;
  $('.odds').textContent = odds && enough() ? `${say.shout(odds)}${say.percent(odds[lead])}` : '';
  if (!net) note(absent, absent === say.LINES.broken);
  else if (!sight) note(picked >= 0 && book[picked] ? say.kept(book[picked]!.said, book[picked]!.sure) : count(book) === 10 ? say.LINES.all : say.LINES.empty);
  else if (!enough()) note(say.LINES.small);
  // 手還指著：題目換了也繼續講照著補會怎樣
  else if (beg) note(say.bribe(beg.to, beg.sure, beg.flips, brief()), true);
  else if (asking()) note(known ? say.turned(lead) : say.fell(lead), true);
  else if (lead === target) note(say.knew(target), true);
  if (lead === target && enough()) known = true;
}

/** 黃色那顆永遠是「這明明是 4」；旁邊那顆看情況：不是照題目寫的、收錯了、想拿掉一格 */
let other: (() => void) | null = null;
function choices() {
  const idle = !demo && !posed && !pen && !sight && !shock && !finale;
  const [label, run]: [string, (() => void) | null] = asking()
    ? [say.agree(lead), agree]
    : finale?.given
      ? [say.LINES.go, () => (endFinale(), setTarget(target))]
      : regret && (idle || shock)
        ? [say.LINES.regret, takeBack]
        : idle && picked >= 0 && book[picked]
          ? [say.LINES.erase, erase]
          : idle && count(book) === 10
            ? [say.LINES.poster, () => startFinale(true)]
            : ['', null];
  other = run;
  // 用鍵盤按的，按鈕收掉之後焦點回到黑板
  if (document.activeElement?.matches('.picks button:focus-visible')) slateEl.focus({ preventScroll: true });
  claimEl.hidden = !asking();
  otherEl.hidden = !run;
  if (run) otherEl.textContent = label;
  $<HTMLButtonElement>('.undo').disabled = !strokes.length && !photo && !regret;
}

/** 「對，是 7」：不想照題目寫，那題目就跟著你 */
function agree() {
  if (!asking()) return;
  sound.click();
  crew[lead].hopSpeed = calm ? 0 : 130;
  begged = false;
  setTarget(lead);
  rest = 0.9; // 按完馬上就有手伸過來
}

function erase() {
  book = drop(book, picked);
  store.save(book);
  sound.noise({ hold: 0.12, release: 0.1, gain: 0.16, filter: { freq: 900, to: 500 } });
  setTarget(picked);
}

/** 收錯了：那一格回到原樣，字也放回黑板上 */
function takeBack() {
  // 剛按完「這明明是 4」手快多點了一下，不算反悔
  if (!regret || time - regret.at < 0.6) return;
  const back = regret;
  regret = null;
  if (shock) calmDown();
  endFinale();
  finishRub();
  fly = null;
  ({ book, strokes, photo } = back);
  store.save(book);
  sound.click();
  rewrite();
  rethink();
  begged = true;
  setTarget(back.target);
}

/* ---- 聲音 ---- */
const NOTES = [196, 220, 247, 294, 330, 370, 440, 494, 587, 659];
/** 放著不動又演起示範時不要自己出聲 */
function voice(n: number, sure = 1) {
  if (demo) return;
  const freq = NOTES[n];
  sound.tone({ freq: freq * 0.94, to: freq, glide: 0.05, type: 'sawtooth', attack: 0.012, hold: 0.04, release: 0.16, gain: 0.05 + sure * 0.07, filter: { freq: 700 + sure * 1500, to: 500, q: 4 }, id: 'voice', gap: 90 });
  sound.tone({ freq: freq / 2, type: 'triangle', release: 0.18, gain: 0.1, id: 'voice-low', gap: 90 });
}
let scrape: ReturnType<typeof sound.noise> | null = null;
function tap() {
  if (demo) return;
  sound.noise({ release: 0.03, gain: 0.22, filter: { type: 'bandpass', freq: 2600, q: 1.2 }, id: 'tap' });
  sound.tone({ freq: 210, to: 120, release: 0.05, gain: 0.16, id: 'tap-low' });
}

/* ---- 下筆 ---- */
function begin(stroke: Stroke) {
  hushBeg();
  begged = false;
  strokes.push(stroke);
  ink(boardCtx, stroke);
  chalk.stroke(stroke);
  chalk.show(chalkCtx);
  tap();
  dirty = true;
}
function extend(stroke: Stroke, x: number, y: number) {
  const n = stroke.length;
  const far = Math.hypot(x - stroke[n - 2], y - stroke[n - 1]);
  if (far < 0.8) return;
  stroke.push(x, y);
  const from = stroke.length / 2 - 1;
  ink(boardCtx, stroke, from);
  chalk.stroke(stroke, from);
  scraped += far;
  dirty = true;
}
let scraped = 0;
let shownScrape = 0;

function clearAll(rub: boolean) {
  const had = strokes.length > 0 || photo;
  if (rub && had && !calm && sight) {
    const { x, y, w, h } = sight.crop.ink;
    const rows = Math.max(2, Math.ceil(h / 62));
    const path: Stroke = [];
    for (let i = 0; i <= rows; i++) path.push(i % 2 ? x + w + 14 : x - 14, y + (h * i) / rows);
    rubbing = { path: resample(path, 9), t: 0, at: 0 };
    sound.noise({ hold: 0.26, release: 0.14, gain: 0.2, filter: { freq: 900, to: 500 } });
  } else {
    rubbing = null;
    chalk.clear();
    chalk.show(chalkCtx);
  }
  strokes = [];
  photo = null;
  posed = arrived = known = false;
  sight = null;
  odds = null;
  lead = -1;
  begged = false;
  hushBeg();
  wipe(boardCtx);
  paintSight();
  hear();
}
/** 板擦還在走就要寫了：直接擦完 */
function finishRub() {
  if (!rubbing) return;
  rubbing = null;
  chalk.clear();
  for (const s of strokes) chalk.stroke(s);
  chalk.show(chalkCtx);
}

function undo() {
  if (regret && (shock || !strokes.length) && !pen) return takeBack();
  if (demo || shock || finale || pen) return;
  if (strokes.length) strokes.pop();
  else if (photo) photo = null;
  else return;
  hushBeg();
  begged = false;
  sound.click();
  if (!strokes.length && !photo) return clearAll(false), judge();
  rewrite();
}

/* ---- 換手與騙到 ---- */
/** from：從哪裡下筆。不要動畫的人看到的是寫好的 4，照著提示補就留著它，不然就換一面乾淨的 */
function takeOver(from?: [number, number]) {
  if (shock) endShock();
  if (finale) endFinale(), setTarget(target);
  const patch = posed && from && beg && [0, 1].some((i) => Math.hypot(beg!.stroke[i * 2] - from[0], beg!.stroke[i * 2 + 1] - from[1]) < 36);
  if (patch) posed = false;
  if (!demo && !posed) return;
  demo = null;
  tip.shown = tip.down = false;
  $('.yours').hidden = true;
  clearAll(false);
  setTarget(target);
}

function claim() {
  if (!sight || !odds || lead === target || shock) return;
  const said = lead;
  const sure = odds[said];
  const entry = { said, sure, ink: photo ? [] : strokes.map((s) => s.map(Math.round)), seen: pack(sight.pixels) };
  const result = keep(book, target, entry);
  regret = result.kept ? { book, target, strokes, photo, at: time } : null;
  book = result.book;
  store.save(book);
  hushBeg();
  begged = true;
  shock = { left: calm ? 1.2 : 1.9, target, said, kept: result.kept, fresh: !result.before };
  choices();
  if (shock.fresh && count(book) === 10) void preparePoster();
  crew[target].mad = shock.left;
  crew[said].shame = shock.left;
  crew[target].height.target = 0.9;
  crew[said].height.target = -0.35;
  note(!result.before ? say.caught(said, sure) : result.kept ? say.better(result.before.sure, sure, shape !== 'wide') : say.same(result.before.sure), true);
  // 蓋章、下面那個數字跳起來罵、另一個縮下去
  sound.thud({ freq: 90, gain: 0.5 });
  sound.chord(['G4', 'B4', 'D5', 'G5'], { strum: 0.07, gain: 0.16, delay: 0.08 });
  sound.tone({ freq: NOTES[said], to: NOTES[said] * 0.45, type: 'sawtooth', release: 0.5, gain: 0.07, delay: 0.3, filter: { freq: 900, to: 260, q: 3 } });
  hear();
  sayEl.classList.add('mad');
  sayText.textContent = say.LINES.mine;
  sayMore.textContent = '';
  talker = target;
}
function calmDown() {
  shock = null;
  sayEl.classList.remove('mad');
  for (const m of crew) m.mad = m.shame = m.reach = 0;
}
function endShock() {
  if (!shock) return;
  const { kept, fresh, target: slot } = shock;
  if (kept && strokes.length && !calm) fly = { strokes, slot, t: 0, fresh };
  calmDown();
  clearAll(false);
  setTarget(nextTarget(book, target));
  if (!fly && kept) landed();
  if (fresh && count(book) === 10) startFinale();
}
/** 落進格子，數字跳一下 */
function landed() {
  fly = null;
  paintBook();
  if (calm) return;
  sound.click();
  for (const el of [tallyEl, countEl.querySelector('b')!]) {
    el.classList.remove('bump');
    void el.offsetWidth; // 讓動畫重來
    el.classList.add('bump');
  }
}

/* ---- 十個都騙到了 ---- */
let poster: { book: Book; canvas: HTMLCanvasElement } | null = null;
/** 錯題本沒變就用上次畫好的：遞過來的時候不卡，手機也來得及在點下去的當下分享 */
async function preparePoster(): Promise<HTMLCanvasElement> {
  if (poster?.book === book) return poster.canvas;
  await Promise.allSettled([document.fonts.load('700 40px "LXGW WenKai TC"', say.CHALK_TEXT), document.fonts.load('900 40px "Digit Shout"', say.SHOUT_TEXT)]);
  const canvas = make(1080, 1350);
  drawPoster(canvas.getContext('2d')!, book, getComputedStyle(root).getPropertyValue('--hand'), make, grains);
  poster = { book, canvas };
  return canvas;
}
async function savePoster() {
  const result = await shareCanvas(await preparePoster(), { name: 'digits.png', text: `我騙過 AI ${count(book)} 個數字`, url: location.href });
  if (result === 'shared' || result === 'downloaded') note(say.LINES.saved, true);
}

/** quick：之前就騙完了，回來看那張圖，不用再跳一輪 */
function startFinale(quick = false) {
  hushBeg();
  picked = -1;
  finale = { t: quick || calm ? 9 : 0, next: quick || calm ? 10 : 0, given: false };
  boast();
  choices();
  measure();
}
function boast() {
  const n = worst(book);
  const { said, sure } = book[n]!;
  // 直的手機上兩隻手會從題目那一行垂下來，字改放到下面
  const tall = shape === 'tall';
  ask(tall ? ['', ''] : say.LINES.askAll);
  note((tall ? `${say.LINES.all}\n` : '') + say.worst(n, said, sure, tall), true);
}
/** 0 到 9 輪流跳、一起垮下來，再派兩個把圖遞過來 */
function runFinale(dt: number) {
  const f = finale!;
  f.t += dt;
  while (f.next < 10 && f.t > 0.75 + f.next * 0.1) {
    const m = crew[f.next++];
    m.hopSpeed = 260;
    m.height.kick(9);
    voice(m.digit, 1);
  }
  if (f.given || f.t < 2.3) return;
  f.given = true;
  if (!calm) sound.tone({ freq: 440, to: 110, type: 'sawtooth', release: 0.7, gain: 0.08, filter: { freq: 900, to: 240, q: 3 } });
  surrender();
  choices();
  void preparePoster().then((full) => {
    if (finale !== f) return;
    prizeEl.hidden = false;
    const view = prizeEl.querySelector('canvas')!;
    view.width = Math.round(view.clientWidth * ratio);
    view.height = Math.round(view.clientHeight * ratio);
    const ctx = view.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(full, 0, 0, view.width, view.height);
  });
}
function surrender() {
  for (const m of crew) {
    const holds = HOLDERS[shape].includes(m.digit);
    m.height.target = holds ? 0.12 : -0.3;
    m.shame = holds ? 0 : Infinity;
  }
  talker = HOLDERS[shape][1];
  sayText.textContent = say.LINES.surrender;
  sayMore.textContent = '';
}
/** 哪兩個負責拿那張圖 */
const HOLDERS: Record<string, number[]> = { wide: [3, 6], tall: [2, 7], flat: [0, 2] };
function endFinale() {
  if (!finale) return;
  finale = null;
  prizeEl.hidden = true;
  for (const m of crew) m.shame = m.reach = 0;
  hear();
}

/* ---- 求情 ---- */
/** to 是 null：誰都好，能讓它改口的來 */
function ponder(to: number | null) {
  if (!net || !sight) return;
  hushBeg();
  thinking = { to, job: suggest(net, boardCtx, scratch, small, to) };
}
function hushBeg() {
  thinking = null;
  beg = null;
}
function answer(hint: Hint | null, to: number | null) {
  thinking = null;
  if (!hint) {
    if (to !== null) note(say.hopeless(to, brief()), true);
    return;
  }
  beg = { ...hint, at: time };
  voice(hint.to, 0.7);
  crew[hint.to].height.kick(3);
  measure();
  if (!demo) note(say.bribe(hint.to, hint.sure, hint.flips, brief()), true);
}

/* ---- 每次重算 ---- */
/** 照片剛抄上來，還沒認過 */
let arrived = false;
function rethink() {
  dirty = false;
  sight = look(boardCtx, small);
  if (net && sight) odds = net.run(sight.pixels);
  paintSight();
  hear();
  if (arrived && odds) {
    // 帶照片來的人是想知道那是幾，不是在玩這一題：題目跟著它認出來的走
    arrived = false;
    begged = true; // 先別急著求情，讓人看完這句
    setTarget(lead);
    note(say.copied(lead), true);
  } else if (!pen) judge();
}

const sayEl = $('.say');
const sayText = sayEl.querySelector('span')!;
const sayMore = sayEl.querySelector('small')!;
const begEl = $('.beg');
let talker = -1;

/** 把新的機率交給十個數字 */
function hear() {
  $('.why').textContent = glue(say.why(sight?.crop ?? null, strokes, odds));
  if (shock || finale) return;
  const top = odds ? say.rank(odds)[0] : -1;
  for (const m of crew) {
    m.odds = odds?.[m.digit] ?? 0;
    m.height.target = stretch(m.odds);
  }
  if (top !== lead) {
    if (lead >= 0) crew[lead].height.kick(-3);
    if (top >= 0) {
      voice(top, odds![top]);
      crew[top].height.kick(5);
      crew[top].hopSpeed = 90;
      crew[top].lids = 1;
    }
    lead = top;
  }
  talker = top;
  sayText.textContent = odds ? say.shout(odds) : '';
  sayMore.textContent = odds ? say.percent(odds[top]) : '';
}

/* ---- 示範 ---- */
const HAND = {
  four: 'M30 14C29 30 26 44 26 54C44 56 60 54 74 52M66 14C65 40 63 66 62 92',
  heart: 'M50 86C30 66 12 50 16 30C20 12 44 12 50 32C56 12 80 12 84 30C88 50 70 66 50 86',
  zero: 'M55 12C25 8 18 40 20 60C22 88 50 94 66 80C86 62 84 22 60 13',
};
const handwriting = (path: string, size: number, x: number, y: number): Stroke[] =>
  polylines(path).map((s) => resample(s.map((v, i) => (i % 2 ? y : x) + (v * size) / 100), 4));

function* write(stroke: Stroke, speed = 1): Generator<number> {
  // 先走過去，再落下
  const from = { ...tip };
  for (let t = 0; t < 1; t += 0.07) {
    const e = t * t * (3 - 2 * t);
    tip.x = from.x + (stroke[0] - from.x) * e;
    tip.y = from.y + (stroke[1] - from.y) * e - Math.sin(t * Math.PI) * 10;
    yield 1 / 60;
  }
  const line = stroke.slice(0, 2);
  begin(line);
  tip.down = true;
  for (let i = 2; i < stroke.length; i += 2) {
    extend(line, stroke[i], stroke[i + 1]);
    [tip.x, tip.y] = [stroke[i], stroke[i + 1]];
    yield 1 / (62 * speed);
  }
  tip.down = false;
  yield 0.06;
}

function* show(): Generator<number, void> {
  tip.shown = true;
  for (;;) {
    note(say.LINES.never);
    yield 0.4;
    for (const s of handwriting(HAND.four, 180, 50, 50)) yield* write(s);
    tip.x += 40;
    yield 0.55;
    note(say.LINES.first, true);
    if (odds) {
      ponder(9);
      while (thinking) yield 0.02;
      yield 1.5;
      if (beg) {
        note(say.bribe((beg as Hint).to, (beg as Hint).sure, (beg as Hint).flips), true);
        yield 1.1;
        const [ax, ay, bx, by] = (beg as Hint).stroke;
        yield* write(resample([ax, ay, bx, by], 4), 0.7);
        note(say.LINES.flipped, true);
        $('.yours').hidden = false;
      }
    }
    tip.y += 40;
    yield 3.2;
    clearAll(true);
    yield 0.7;
    note(say.LINES.heart, true);
    for (const s of handwriting(HAND.heart, 200, 40, 40)) yield* write(s, 1.5);
    tip.y += 34;
    yield 1.6;
    note(say.LINES.never, true);
    yield 2.6;
    clearAll(true);
    yield 0.7;
    note(say.LINES.slash, true);
    for (const s of handwriting(HAND.zero, 190, 45, 42)) yield* write(s, 1.3);
    yield 0.4;
    yield* write(resample([112, 168, 166, 112], 4));
    tip.y += 50;
    yield 3;
    clearAll(true);
    yield 0.8;
  }
}
/** 不要動畫的人：直接看到寫好的結果 */
function still() {
  posed = true;
  strokes = handwriting(HAND.four, 180, 50, 50);
  rewrite();
  rethink();
  note(say.LINES.never);
  $('.yours').hidden = false;
}

/* ---- 迴圈 ---- */
const loop = createLoop({
  element: root,
  update(dt) {
    time += dt;
    if (demo) {
      demoWait -= dt;
      while (demo && demoWait <= 0) {
        const next = demo.next();
        if (next.done) demo = null;
        else demoWait += next.value;
      }
    }
    if (thinking) {
      const { job, to } = thinking;
      const step = job.next();
      if (step.done) answer(step.value, to);
    }
    // 停筆一下、又被它認出來了：第二名忍不住伸手
    rest = pen || !sight ? 0 : rest + dt;
    // 寫的不是這一題也會伸手，只是先給你一點時間回答；真的騙到了就別再吵
    if (!demo && !shock && !begged && !thinking && !beg && odds && enough() && (lead === target ? rest > 1.1 : !known && rest > 2.4)) {
      begged = true;
      ponder(null);
    }
    if (shock) {
      shock.left -= dt;
      if (shock.left <= 0) endShock();
    }
    if (rubbing) rubStep(dt);
    if (fly && (fly.t += dt / 0.5) >= 1) landed();
    if (finale) runFinale(dt);
    // 走開了：黑板自己再演一輪
    away = pen || strokes.length || photo || shock || finale ? 0 : away + dt;
    if (away > 30 && !demo && net && !calm) {
      regret = null;
      picked = -1;
      demo = show();
      choices();
    }
    moveCrew(dt);
    dust.update(dt);
  },
  render(_alpha, frame) {
    if (dirty) rethink();
    if (scraped > 0) chalk.show(chalkCtx);
    hiss(frame);
    paintActors();
  },
});

function rubStep(dt: number) {
  const r = rubbing!;
  r.t += dt / 0.42;
  const goal = Math.min(r.path.length / 2 - 1, Math.floor(r.t * (r.path.length / 2)));
  for (; r.at < goal; r.at++) chalk.rub(r.path[r.at * 2], r.path[r.at * 2 + 1], r.path[r.at * 2 + 2], r.path[r.at * 2 + 3], 84);
  chalk.show(chalkCtx);
  if (r.t >= 1) finishRub();
}

/** 沙沙聲跟著粉筆的速度 */
function hiss(frame: number) {
  const speed = frame > 0 ? scraped / frame : 0;
  scraped = 0;
  shownScrape += (clamp(speed / 700, 0, 1) - shownScrape) * 0.35;
  if (shownScrape > 0.02 && !demo) {
    scrape ??= sound.noise({ hold: Infinity, gain: 0.001, filter: { type: 'bandpass', freq: 3200, q: 0.8 } });
    scrape.volume(0.02 + shownScrape * 0.16, 0.03);
    scrape.glide(2300 + shownScrape * 2600, 0.04);
  } else if (scrape) {
    scrape.stop(0.05);
    scrape = null;
  }
}

function moveCrew(dt: number) {
  glance.left -= dt;
  if (glance.left < 0) glance = { x: Math.random(), y: Math.random(), left: 1 + Math.random() * 2 };
  const bored = !!odds && !pen && rest > 0.25;
  for (const m of crew) {
    if (calm) {
      m.height.value = m.height.target;
      m.height.velocity = 0;
    } else m.height.update(dt);
    m.mad = Math.max(0, m.mad - dt);
    m.shame = Math.max(0, m.shame - dt);
    const lit = shock ? m.digit === shock.target : finale ? !finale.given && m.hop > 0 : m.digit === lead;
    m.glow += ((lit ? 1 : 0) - m.glow) * Math.min(1, dt * 20);
    // 有把握的往粉筆那邊靠，被騙的歪到一邊
    m.lean.target = m.shame ? (m.digit < 5 ? -0.1 : 0.1) : m.odds > 0.15 && m.digit !== lead ? (4.5 - m.digit) * 0.02 : 0;
    if (!calm) m.lean.update(dt);
    if (m.mad && m.hop <= 0 && !calm) {
      m.hopSpeed = 190;
      voice(m.digit, 1);
      m.height.kick(4);
    }
    m.hop += m.hopSpeed * dt;
    m.hopSpeed -= 1100 * dt;
    if (m.hop <= 0) m.hop = m.hopSpeed = 0;
    m.blink -= dt;
    if (m.blink < -0.13) m.blink = 1.5 + Math.random() * 4;
    const open = m.shame ? 0.4 : m.mad ? 1 : m.digit === lead || m.odds > 0.12 || beg?.to === m.digit ? 1 : bored ? 0.52 : 0.94;
    m.lids += (open - m.lids) * Math.min(1, dt * 9);
    const wanted = finale ? !prizeEl.hidden && HOLDERS[shape].includes(m.digit) : beg?.to === m.digit && !pen;
    m.reach += ((wanted ? 1 : 0) - m.reach) * Math.min(1, dt * (calm ? 60 : 9));
  }
}

const unit = (x: number, y: number) => ({ x: slate.x + (x / BOARD) * slate.w, y: slate.y + (y / BOARD) * slate.h });

function paintActors() {
  const { ctx } = actors;
  actors.clear();
  const nib = unit(tip.x, tip.y);
  const watching = tip.shown || pen;
  const idle = { x: stand.left + glance.x * stand.slot * 10, y: slate.y + (glance.y - 0.2) * slate.h };
  const behind = shape === 'flat'; // 橫放時手從大家背後伸過去，不蓋住旁邊的字
  if (behind) paintArms(ctx);
  for (const m of crew) {
    const eyes = shock && m.digit !== shock.said
      ? { x: centerOf(stand, shock.said), y: stand.floor - stand.squat * 0.5 }
      : shock || (finale?.given && m.shame) ? { x: centerOf(stand, m.digit), y: stand.floor + 400 }
      : watching ? nib : (mouse ?? idle);
    drawMember(ctx, m, stand, eyes);
  }
  // 木框上刻著每個數字的把握
  const size = clamp(stand.slot * 0.12, 10, 15);
  ctx.font = `800 ${size}px ${plain}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1c1a2b';
  if (!shock)
    for (const m of crew) if (m.odds >= 0.005 && m.digit !== lead) ctx.fillText(say.percent(m.odds), centerOf(stand, m.digit), stand.floor + frameTop * 0.5 - 1);
  if (!behind) paintArms(ctx);

  dust.each((p, t) => {
    ctx.globalAlpha = (1 - t) * 0.8;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, p.size, p.size);
  });
  ctx.globalAlpha = 1;
  if (pen || (demo && tip.down)) {
    if (scrapedNow() && !calm) dust.burst({ x: nib.x, y: nib.y, count: 1, angle: Math.PI / 2, spread: 1.6, speed: [10, 60], life: [0.3, 0.8], size: [1, 2.6], gravity: 260, color: '#f6f4ea' });
  }
  if (fly) {
    // 錯題本在畫面外的話，飛進題目旁邊的進度
    const cell = root.querySelector(`[data-slot='${fly.slot}']`)!.getBoundingClientRect();
    const r = cell.bottom > innerHeight && countEl.offsetWidth ? countEl.getBoundingClientRect() : cell;
    const o = root.getBoundingClientRect();
    const e = fly.t * fly.t * (3 - 2 * fly.t);
    const size = slate.w * 0.7 + (r.width * 0.62 - slate.w * 0.7) * e;
    const x = slate.x + slate.w * 0.15 + (r.left - o.left - slate.x - slate.w * 0.15) * e;
    const y = slate.y + slate.h * 0.15 + (r.top - o.top - slate.y - slate.h * 0.15) * e - Math.sin(fly.t * Math.PI) * slate.h * 0.16;
    drawTiny(ctx, fly.strokes, x, y, size);
  }
  if (rubbing) {
    const i = Math.min(rubbing.at, rubbing.path.length / 2 - 1) * 2;
    const p = unit(rubbing.path[i], rubbing.path[i + 1]);
    drawEraser(ctx, p.x, p.y, slate.w * 0.34, Math.sin(rubbing.t * 14) * 0.12);
  } else if (tip.shown) drawStick(ctx, nib.x, nib.y, slate.w * 0.21, tip.down || !!pen);

  begEl.textContent = beg && !pen ? (beg.flips ? say.LINES.here : say.LINES.start) : '';
  placeSay();
  placeBeg();
}

const handSize = () => clamp(slate.w * 0.062, 19, 32);
/** 第 n 個數字沿著 ends 這幾個點來回比，現在比到 (x, y) */
function route(m: (typeof crew)[number], x: number, y: number, ends: [number, number][], size: number, tilt = 0): Reach {
  const cx = centerOf(stand, m.digit);
  if (shape === 'flat') return reachOver(cx, stand.floor - stand.squat * 0.5, x, y, size, overhead(), stand.left - frameTop * 0.5, tilt);
  const ax = cx + (m.digit < 5 ? 1 : -1) * stand.slot * 0.1;
  const ay = stand.floor - heightOf(stand, m) * 0.42;
  if (shape === 'wide') {
    // 兩旁的板子上都是字：站在那邊的沿著黑板上緣滑過來，不從上面橫過去
    const edge = ax < slate.x ? slate.x : ax > slate.x + slate.w ? slate.x + slate.w : null;
    return edge === null ? reach(ax, ay, x, y, size) : reachAlong(ax, ay, x, y, size, slate.y + size * 0.25, edge, ends);
  }
  const detour = (detours[m.digit] ??= plan(ax, stand.floor - stand.squat * 0.42, ends, size, keepOut, root.clientWidth));
  return reach(ax, ay, x, y, size, detour);
}
/** 橫放時手臂從大家頭頂上這個高度過去 */
const overhead = () => stand.floor - stand.squat * 1.28;

function paintArms(ctx: CanvasRenderingContext2D) {
  const size = handSize();
  if (finale) {
    if (prizeEl.hidden) return;
    const o = root.getBoundingClientRect();
    const r = prizeEl.querySelector('canvas')!.getBoundingClientRect();
    HOLDERS[shape].forEach((n, i) => {
      if (crew[n].reach < 0.02) return;
      // 平常抓上面兩個角；橫放時數字在右邊，就抓右邊
      const [x, y, tilt] = shape === 'flat'
        ? [r.right - o.left - size * 1.05, r.top - o.top + r.height * (i ? 0.62 : 0.2), Math.PI / 2]
        : [r.left - o.left + r.width * (i ? 0.9 : 0.1), r.top - o.top + size * 1.05, 0];
      drawArm(ctx, route(crew[n], x, y, [[x, y]], size, tilt), size, crew[n].reach, true);
    });
    return;
  }
  if (!beg) return;
  const [ax, ay, bx, by] = beg.stroke;
  const a = unit(ax, ay);
  const b = unit(bx, by);
  const width = (STROKE_WIDTH / BOARD) * slate.w;
  const m = crew[beg.to];
  ctx.globalAlpha = pen ? 0.75 : clamp(m.reach * 1.5 - 0.5, 0, 1);
  drawGhost(ctx, a.x, a.y, b.x, b.y, width, calm ? 0 : time * 0.8);
  ctx.globalAlpha = 1;
  if (m.reach < 0.02) return;
  // 指頭沿著要補的那一筆來回比，停在它的上緣，不要把它蓋住
  const at = (t: number): [number, number] => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - width * 0.4];
  drawArm(ctx, route(m, ...at(calm ? 1 : 0.5 - 0.5 * Math.cos((time - beg.at) * 3.4)), [at(0), at(0.5), at(1)], size), size, m.reach);
}
let lastPoints = 0;
/** 這一格粉筆有沒有真的在動 */
function scrapedNow() {
  const n = strokes.at(-1)?.length ?? 0;
  const moved = n !== lastPoints;
  lastPoints = n;
  return moved;
}

const putAt = (el: HTMLElement, x: number, y: number) => {
  el.style.opacity = '1';
  el.style.transform = `translate(${x.toFixed(1)}px, ${Math.max(2, y).toFixed(1)}px)`;
};
/** 大喊的那句和下面小小的把握現在在哪裡，「補這裡」要讓開 */
let sayBoxes: Rect[] = [];
/** 話放在頭的旁邊，底下有別人站得比較高就往上讓 */
function placeSay() {
  sayBoxes = [];
  sayMore.style.visibility = '';
  if (talker < 0 || !sayEl.textContent) return void (sayEl.style.opacity = '0');
  const m = crew[talker];
  const w = sayEl.offsetWidth;
  const h = sayEl.offsetHeight;
  const head = stand.floor - heightOf(stand, m) - m.hop;
  const cx = centerOf(stand, talker);
  let x = clamp(cx - w / 2, 6, root.clientWidth - w - 6);
  let y = head - h - 2;
  const gap = stand.slot * (stand.fat > 1.2 ? 0.6 : 0.42);
  const clear = (from: number) => {
    const near = crew.filter((o) => o !== m && Math.abs(centerOf(stand, o.digit) - from - w / 2) < w / 2 + stand.slot * 0.3);
    return Math.min(head + stand.slot * 0.05, stand.floor - Math.max(0, ...near.map((o) => heightOf(stand, o))) - h - 2);
  };
  const spots = [cx + gap, cx - gap - w].filter((from) => from > 6 && from + w < root.clientWidth - 6);
  if (spots.length) {
    x = spots.reduce((a, b) => (clear(b) > clear(a) + 14 ? b : a));
    y = clear(x);
    sayEl.classList.toggle('left', x < cx);
  }
  const low = sayMore.offsetHeight;
  // 矮的手機上，大家頭頂到這句話中間要留一行給「補這裡」
  if (beg && !pen) {
    const under = shape === 'flat' ? overhead() - handSize() * 0.4 : stand.floor - settled(crew[beg.to]);
    y = Math.min(y, under - begEl.offsetHeight - 3 - (h - low));
  }
  y = Math.max(2, y);
  const short = sayMore.offsetWidth;
  sayBoxes = [
    { x, y, w, h: h - low },
    { x: sayEl.classList.contains('left') ? x + w - short : x, y: y + h - low, w: short, h: low },
  ];
  putAt(sayEl, x, y);
}

/** 那個數字站定之後多高。不用現在的高度，字才不會跟著彈簧抖 */
const settled = (m: (typeof crew)[number]) => Math.max(stand.squat * 0.4, stand.squat + (stand.tall - stand.squat) * m.height.target) + 5;

/** 「補這裡！」放在頭頂，旁邊有人站得高或正在大喊就挪開 */
function placeBeg() {
  if (!beg || !begEl.textContent) return void (begEl.style.opacity = '0');
  const w = begEl.offsetWidth;
  const h = begEl.offsetHeight;
  const half = stand.slot * 0.31 * stand.fat + 3;
  const blocks: Rect[] = crew.filter((o) => o.digit !== beg!.to).map((o) => ({ x: centerOf(stand, o.digit) - half, y: stand.floor - settled(o), w: half * 2, h: settled(o) }));
  const cx = centerOf(stand, beg.to);
  if (shape === 'flat') blocks.push({ x: stand.left, y: overhead() - handSize() * 0.4, w: cx - stand.left + handSize() * 0.6, h: handSize() * 0.8 });
  const top = stand.floor - settled(crew[beg.to]) - h - 1;
  const find = (avoid: Rect[]) => {
    const free = (x: number, y: number) => avoid.every((b) => x + w < b.x || x > b.x + b.w || y + h < b.y || y > b.y + b.h);
    for (let up = 0; top - up > 2; up += 3)
      for (let shift = 0; shift <= w / 2 + stand.slot * 0.3; shift += 4)
        for (const x of [cx - w / 2 + shift, cx - w / 2 - shift]) if (x > 4 && x + w < root.clientWidth - 4 && free(x, top - up)) return [x, top - up] as const;
  };
  let spot = find([...blocks, ...sayBoxes]);
  if (!spot && sayBoxes.length) {
    // 真的擠不下，把握那個小字先收起來
    sayMore.style.visibility = 'hidden';
    spot = find([...blocks, sayBoxes[0]]);
  }
  putAt(begEl, ...(spot ?? ([clamp(cx - w / 2, 4, root.clientWidth - w - 4), top] as const)));
}

/* ---- 手 ---- */
const slateEl = $('.slate');
const toUnits = (e: PointerEvent): [number, number] => {
  const r = slateEl.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * BOARD, ((e.clientY - r.top) / r.height) * BOARD];
};
/** 照著求情的那一筆補：就算題目不是這個字，也當作你承認寫的是它認出來的那個 */
function follow(x: number, y: number) {
  if (!beg || lead < 0 || lead === target) return;
  const [ax, ay, bx, by] = beg.stroke;
  const long = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
  const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long, 0, 1);
  if (Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y) < 30) setTarget(lead);
}
function press(id: number, x: number, y: number) {
  regret = null;
  picked = -1;
  follow(x, y);
  pen = { id, stroke: [x, y] };
  begin(pen.stroke);
  choices();
}
slateEl.addEventListener('pointerdown', (e) => {
  if (pen || e.button > 0) return;
  e.preventDefault();
  slateEl.setPointerCapture(e.pointerId);
  const [x, y] = toUnits(e);
  takeOver([x, y]);
  finishRub();
  $('.yours').hidden = true;
  tip = { x, y, shown: e.pointerType !== 'touch', down: true, keyboard: false };
  press(e.pointerId, x, y);
});
slateEl.addEventListener('pointermove', (e) => {
  if (pen && e.pointerId !== pen.id) return;
  if (!pen) {
    if (demo || e.pointerType === 'touch') return;
    const [x, y] = toUnits(e);
    tip = { x, y, shown: true, down: false, keyboard: false };
    return;
  }
  // 一格畫面之間的點也要，快寫才不會變多邊形
  const all = e.getCoalescedEvents?.() ?? [];
  for (const point of all.length ? all : [e]) extend(pen.stroke, ...toUnits(point));
  [tip.x, tip.y] = toUnits(e);
});
const lifted = (e: PointerEvent) => {
  if (e.pointerId !== pen?.id) return;
  pen = null;
  tip.down = false;
  rest = 0;
  if (dirty) rethink();
  else judge();
};
slateEl.addEventListener('pointerup', lifted);
slateEl.addEventListener('pointercancel', lifted);
slateEl.addEventListener('pointerleave', () => {
  if (!pen && !demo) tip.shown = false;
});
root.addEventListener('pointermove', (e) => {
  const r = root.getBoundingClientRect();
  mouse = e.pointerType === 'touch' ? null : { x: e.clientX - r.left, y: e.clientY - r.top };
});
root.addEventListener('pointerleave', () => (mouse = null));

/* ---- 鍵盤 ---- */
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
slateEl.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const way = ARROWS[e.key];
  if (!way && e.key !== ' ') return;
  e.preventDefault();
  if (!way) takeOver([tip.x, tip.y]);
  else if (demo || shock || finale) takeOver();
  finishRub();
  tip.shown = tip.keyboard = true;
  if (way) {
    const step = e.shiftKey ? 2 : 8;
    tip.x = clamp(tip.x + way[0] * step, 8, BOARD - 8);
    tip.y = clamp(tip.y + way[1] * step, 8, BOARD - 8);
    if (pen) extend(pen.stroke, tip.x, tip.y);
  } else if (pen) {
    pen = null;
    tip.down = false;
    rest = 0;
    judge();
  } else if (!e.repeat) {
    tip.down = true;
    press(-1, tip.x, tip.y);
  }
});
slateEl.addEventListener('blur', () => {
  if (pen?.id === -1) pen = null;
});
addEventListener('keydown', (e) => {
  const on = document.activeElement;
  if (e.metaKey || e.ctrlKey || e.altKey || (on && on !== document.body && !root.contains(on))) return;
  if (e.key === 'z' || e.key === 'Z') undo();
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    $('.wipe').click();
  }
});

/* ---- 按鈕 ---- */
$('.wipe').addEventListener('click', () => {
  if (demo) return takeOver();
  if (shock) return endShock();
  if (finale) return endFinale(), setTarget(target);
  clearAll(true);
  judge();
});
$('.undo').addEventListener('click', undo);
claimEl.addEventListener('click', claim);
otherEl.addEventListener('click', () => other?.());
countEl.addEventListener('click', () => $('.book').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' }));
mountMuteButton($<HTMLButtonElement>('.mute'));
for (const button of root.querySelectorAll<HTMLButtonElement>('[data-digit]'))
  button.addEventListener('click', () => {
    const n = Number(button.dataset.digit);
    if (shock || finale) return;
    if (!calm) crew[n].hopSpeed = 130;
    voice(n);
    if (demo || !sight || n === lead) return;
    begged = true;
    ponder(n);
  });
for (const button of root.querySelectorAll<HTMLButtonElement>('[data-slot]'))
  button.addEventListener('click', () => {
    takeOver();
    sound.click();
    regret = null;
    picked = Number(button.dataset.slot);
    setTarget(picked);
    if (shape !== 'wide') root.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  });
$('.poster').addEventListener('click', savePoster);
prizeEl.querySelector('button')!.addEventListener('click', savePoster);

/* ---- 照片 ---- */
const intake = createIntake({
  tool: 'digit-recognition',
  accept: 'image/*,.heic,.heif,.tif,.tiff',
  onFiles: ([file]) => void open(file),
  // 混著丟的時候照片已經在讀了，等一下就換成照片的話，不要搶著說
  onReject: (_, some) => some || (takeOver(), note(say.LINES.notPhoto, true)),
});
$('.photo').addEventListener('click', intake.pick);
async function open(file: File) {
  takeOver();
  let found: Lifted | null = null;
  let broken = false;
  try {
    const { decodeFile } = await import('@/lib/image');
    const bitmap = await createImageBitmap(await decodeFile(file));
    const zoom = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    const ctx = make(bitmap.width * zoom, bitmap.height * zoom).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, ctx.canvas.width, ctx.canvas.height);
    bitmap.close();
    found = lift(ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height));
  } catch {
    broken = true;
  }
  takeOver(); // 讀圖的時候模型剛好載完，示範會開演，別讓它寫在照片上
  if (broken) return note(say.LINES.cantOpen, true);
  clearAll(false);
  regret = null;
  if (!found) return note(say.LINES.blank, true);
  photo = found;
  arrived = true;
  rewrite();
  rethink();
}

/* ---- 開始 ---- */
layout();
setTarget(target);
loop.start();
document.fonts.load('700 20px "LXGW WenKai TC"', '0123456789').then(() => (paintBook(), measure()), () => {});
loadNet().then(
  (loaded) => {
    net = loaded;
    if (strokes.length || photo) dirty = true; // 模型還沒到就先寫了
    else if (calm) still();
    else demo = show();
  },
  () => {
    absent = say.LINES.broken;
    judge();
  },
);

debug({
  loop, crew, claim, suggest: ponder,
  get state() { return { lead, odds: odds && [...odds], target, book, demo: !!demo, beg, note: noteEl.textContent, finale, keepOut, detours, stand, slate, sight: sight && [...sight.pixels], strokes }; },
  /** 直接寫：[[x, y, x, y, …], …]，黑板座標 0–280 */
  draw(list: Stroke[]) { takeOver(); clearAll(false); strokes = list; rewrite(); rethink(); },
});
