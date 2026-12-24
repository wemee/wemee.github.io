import { copyButton, createIntake, download, say } from '@/components/tools/shared';
import { clamp, createLoop, createSpring, damp, debug, ease, fitCanvas, lerp, mountMuteButton, onDrag, read, reducedMotion, shareCanvas, sound, write, type Voice } from '@/lib/kit';
import { contentOf, wifiText } from '@/lib/qrcode/content';
import { blinded, capacity, damage, narrowDown, settle, type Damage } from '@/lib/qrcode/damage';
import { encode, LEVELS, QUIET, type Level, type Qr } from '@/lib/qrcode/encode';
import { toCanvas, toSvg } from '@/lib/qrcode/output';
import type { Found } from '@/lib/qrcode/read';
import { fitUrl, isUrlLike } from '@/lib/qrcode/wrap';
import { around, draw, drawCode, drawStroke, fitPhoto, fold, INK, RED, SPILL, toSticker, toWall, trace, YELLOW, type Photo, type Place, type Point, type Quad, type Scene } from './_scene';
import { DEMO } from './_demo';
import { scanPhoto, scanSticker } from './_scanner';

const root = document.querySelector<HTMLElement>('#qr')!;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
const button = (name: string) => $<HTMLButtonElement>(`[data-do="${name}"]`);

const input = $<HTMLTextAreaElement>('#qr-text');
const ssid = $<HTMLInputElement>('#qr-ssid');
const pass = $<HTMLInputElement>('#qr-pass');
const chip = $('.chip');
const why = $('.why');
const note = $('.note');
const hint = $('.hint');
const HINT = hint.textContent!;
const gauge = $('.gauge');
const spot = $('.spot');
const pad = $('.pad');
const video = $<HTMLVideoElement>('video');

const calm = reducedMotion();
/** 還沒打字的時候，貼紙上是這一頁自己的網址：拿手機一掃就能在手機上打開 */
const HOME = 'https://wemee.github.io/tools/qrcode/';
/** 量尺最上面是幾 % */
const TOP = 0.36;
const REST: Point = { x: 0.935, y: 0.945 };

/* ==== 狀態 ==== */

let mode: 'make' | 'photo' | 'camera' = 'make';
type Kind = 'text' | 'wifi';
let kind: Kind = 'text';
let wanted: Level = 'M';
/** 現在貼紙上的內容，四種等級各一張；裝不下的是 null */
let sheets: Record<Level, Qr | null>;
let source = '';
let qr: Qr;

let strokes: Point[][] = [];
let peel = { ...REST };
let health: Damage = { hurt: 0, limit: 0, left: Infinity, eyes: [0, 0, 0] };
/** 真的掃過的結果。null 是還沒掃 */
let alive: boolean | null = null;
/** 掛掉之後，拉到哪一級救得回來，也是真的掃過才說。null 是都試過了沒救，undefined 是還沒試完 */
let rescue: Level | null | undefined;

const typed = () => (kind === 'wifi' ? (ssid.value.trim() ? wifiText({ name: ssid.value.trim(), password: pass.value }) : '') : input.value.trim());
const peeled = () => Math.hypot(peel.x - REST.x, peel.y - REST.y) > 0.01;
const touched = () => strokes.length > 0 || peeled();

/* ==== 畫布 ==== */

const view = fitCanvas($<HTMLCanvasElement>('.scene'), { onResize: () => arrange() });
const code = document.createElement('canvas');
const codeCtx = code.getContext('2d')!;
const paint = document.createElement('canvas');
const paintCtx = paint.getContext('2d')!;
const place: Place = { x: 0, y: 0, side: 0, angle: 0 };
let penRest = { x: 0, y: 0, angle: 0 };
let dirty = true;
let narrow = false;

function arrange() {
  const box = root.getBoundingClientRect();
  const r = spot.getBoundingClientRect();
  const wide = box.width >= 900;
  Object.assign(place, { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, side: r.width, angle: wide ? -0.035 : -0.02 });
  narrow = !wide;
  penRest = wide
    ? { x: r.left - box.left - 62, y: r.bottom - box.top + 6, angle: -0.1 }
    : { x: r.right - box.left - 74, y: r.bottom - box.top + 44, angle: 1.72 };
  input.placeholder = wide ? '貼上網址，\n或直接打字' : '貼上網址，或直接打字';
  fitText();
  // 摸得到的範圍只比貼紙大一點，旁邊留給捲動
  const edge = wide ? 34 : 8;
  pad.style.setProperty('--edge', `${edge}px`);
  pad.style.setProperty('--tilt', `${place.angle}rad`);
  Object.assign(pad.style, { left: `${r.left - box.left - edge}px`, top: `${r.top - box.top - edge}px`, width: `${r.width + edge * 2}px`, height: `${r.height + edge * 2}px` });
  const ratio = Math.min(devicePixelRatio || 1, 2);
  paint.width = paint.height = Math.round(place.side * (1 + SPILL * 2) * ratio);
  repaint();
  render();
}

const unitPaint = () => {
  const s = paint.width / (1 + SPILL * 2);
  paintCtx.setTransform(s, 0, 0, s, SPILL * s, SPILL * s);
};
function repaint() {
  paintCtx.setTransform(1, 0, 0, 1, 0, 0);
  paintCtx.clearRect(0, 0, paint.width, paint.height);
  unitPaint();
  for (const line of strokes) line.forEach((p, i) => drawStroke(paintCtx, line[Math.max(0, i - 1)], p));
}

/* ==== 產生 ==== */

let reprint = { start: 0, before: null as Qr | null };
const pop = createSpring({ value: 1, hz: 4.5, damping: 0.45 });

function build(text: string) {
  source = text || HOME;
  const tryLevel = (level: Level) => {
    try {
      return encode(source, level);
    } catch {
      return null;
    }
  };
  sheets = { L: tryLevel('L'), M: tryLevel('M'), Q: tryLevel('Q'), H: tryLevel('H') };
  show();
}

/** 把目前的內容印成貼紙。想要的等級裝不下，就退到還裝得下的最高一級 */
function show() {
  const fits = [...LEVELS.slice(0, LEVELS.indexOf(wanted) + 1)].reverse().map((l) => sheets[l]).find(Boolean);
  root.classList.toggle('too-long', !fits);
  if (fits) {
    if (qr && qr.size !== fits.size && !calm) pop.kick(0.9);
    reprint = { start: performance.now(), before: qr ?? null };
    qr = fits;
    alive = null;
    rescue = undefined;
    rescan();
  }
  paintGauge();
  refresh();
}

/** 重排時哪些格子要長出來、哪些要縮掉 */
function printCode(now: number): boolean {
  const m = Math.max(4, Math.min(24, Math.ceil((place.side * Math.min(devicePixelRatio || 1, 2)) / (qr.size + QUIET * 2))));
  const width = (qr.size + QUIET * 2) * m;
  if (code.width !== width) code.width = code.height = width;
  const { before, start } = reprint;
  const age = now - start;
  const slow = before && before.size !== qr.size;
  if (calm || !before || qr.size > 85 || age > (slow ? 420 : 240)) {
    drawCode(codeCtx, qr, m);
    return false;
  }
  const middle = (qr.size - 1) / 2;
  drawCode(codeCtx, qr, m, (i) => {
    const x = i % qr.size;
    const y = Math.floor(i / qr.size);
    if (slow) return qr.dark[i] ? ease.outBack(clamp((age - (Math.hypot(x - middle, y - middle) / middle) * 150) / 200, 0, 1)) : 0;
    const was = before.dark[i];
    if (was === qr.dark[i]) return was;
    const t = ease.outCubic(clamp((age - ((x * 7 + y * 13) % 9) * 11) / 130, 0, 1));
    return was ? 1 - t : t;
  });
  return true;
}
let printing = true;

/* ==== 掃：每塗一筆，真的拿 jsQR 重讀一次 ==== */

const scanCanvas = document.createElement('canvas');
const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true })!;
const mask = document.createElement('canvas');
mask.width = mask.height = 256;
const maskCtx = mask.getContext('2d', { willReadFrequently: true })!;

let wantScan = false;
let scanning = false;
const rescan = () => {
  wantScan = true;
};

/** 把漆和撕起來的角畫到一張不歪的貼紙上 */
function cover(ctx: CanvasRenderingContext2D, side: number, wall: string, back: string) {
  const s = paint.width / (1 + SPILL * 2);
  if (strokes.length) ctx.drawImage(paint, SPILL * s, SPILL * s, s, s, 0, 0, side, side);
  if (!peeled()) return; // 本來就翹著的那一點點不算壞
  const { gone, flap } = fold(peel);
  if (!gone.length) return;
  for (const [shape, color] of [[gone, wall], [flap, back]] as const) {
    trace(ctx, shape, side);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

/** 只看有沒有蓋到，還沒問過解碼器 */
function guess(sheet: Qr): Damage {
  maskCtx.clearRect(0, 0, 256, 256);
  cover(maskCtx, 256, '#000', '#000');
  const { data } = maskCtx.getImageData(0, 0, 256, 256);
  return damage(sheet, (u, v) => data[(Math.floor(v * 256) * 256 + Math.floor(u * 256)) * 4 + 3] > 127);
}

/** 把這一張連漆帶撕的樣子畫出來，真的拿去讀 */
function ask(sheet: Qr) {
  const full = sheet.size + QUIET * 2;
  const px = clamp(Math.floor(640 / full), 3, 12);
  const side = full * px;
  scanCanvas.width = scanCanvas.height = side;
  drawCode(scanCtx, sheet, px);
  scanCtx.globalCompositeOperation = 'destination-over';
  scanCtx.fillStyle = '#fff';
  scanCtx.fillRect(0, 0, side, side);
  scanCtx.globalCompositeOperation = 'source-over';
  cover(scanCtx, side, '#fff', '#dddce5');
  const at = (QUIET + sheet.size - 9) * px;
  return scanSticker(scanCtx.getImageData(0, 0, side, side), sheet.version > 1 ? { x: at, y: at, px } : undefined);
}

async function scan() {
  wantScan = false;
  scanning = true;
  const sheet = qr;
  const expected = source;
  const before = guess(sheet);
  try {
    const { text, fixed } = await ask(sheet);
    root.classList.remove('no-scan');
    // 等答案的時候換了一張，這個答案就不算
    if (sheet === qr) {
      const ok = text === expected;
      health = settle(before, sheet, ok, fixed);
      judge(ok);
      if (!ok) await findRescue(sheet, expected);
    }
  } catch {
    // 解碼程式載不到（離線）：碼還是能下載，只是沒辦法當場驗，量尺用估的
    root.classList.add('no-scan');
    alive = null;
    health = before;
    paintGauge();
    refresh();
  }
  scanning = false;
}

/** 掛了：同一片塗鴉，從低到高換每一級真的讀讀看。手一動就停，留給下一次 */
async function findRescue(sheet: Qr, expected: string) {
  if (blinded(health) || health.hurt <= health.limit) return; // 眼睛被蓋住，換哪一級都一樣
  const tried: Parameters<typeof narrowDown>[1] = [];
  for (const level of LEVELS.slice(LEVELS.indexOf(sheet.level) + 1)) {
    const higher = sheets[level];
    if (!higher) continue;
    const { text } = await ask(higher);
    if (wantScan || sheet !== qr) return;
    tried.push({ qr: higher, alive: text === expected });
    if (text === expected) break;
  }
  rescue = tried.at(-1)?.alive ? tried.at(-1)!.qr.level : null;
  health = narrowDown(health, tried);
  paintGauge();
  refresh();
}

function judge(ok: boolean) {
  const before = alive;
  alive = ok;
  rescue = undefined;
  if (ok && !demo.on && health.hurt > best) {
    best = health.hurt;
    broke = true;
    write('wemee:qrcode', { best: Math.round(best * 1000) / 1000 });
  }
  paintGauge();
  if (before !== null && before !== ok) {
    if (ok) {
      sound.tone({ freq: 2050, type: 'square', hold: 0.06, release: 0.03, gain: 0.05 });
      say('又掃得到了');
    } else {
      sound.tone({ freq: 240, to: 70, type: 'triangle', release: 0.26, gain: 0.35 });
      say('掃不到了');
      drop();
    }
  }
  refresh();
}

/* ==== 量尺 ==== */

/** 這一張破了紀錄 */
let broke = false;
let best = read<{ best: number }>('wemee:qrcode', { best: 0 }, (v) => typeof v?.best === 'number' && v.best >= 0 && v.best < 1).best;
const percent = (n: number) => `${Math.round(n * 100)}%`;

function paintGauge() {
  for (const level of LEVELS) {
    const label = $<HTMLLabelElement>(`[data-level="${level}"]`);
    const radio = label.querySelector('input')!;
    const sheet = sheets[level];
    radio.disabled = !sheet;
    radio.checked = level === qr.level;
    const limit = sheet ? capacity(sheet) : { L: 0.07, M: 0.15, Q: 0.25, H: 0.3 }[level];
    label.style.setProperty('--at', String(limit / TOP));
    label.querySelector('i')!.textContent = sheet ? percent(limit) : '裝不下';
    radio.setAttribute('aria-label', `容錯 ${level}，${sheet ? `壞到 ${percent(limit)} 還讀得到` : '內容太長，裝不下'}`);
  }
  const fill = clamp(health.hurt / TOP, 0, 1);
  gauge.style.setProperty('--fill', String(fill));
  gauge.dataset.over = String(health.hurt > health.limit);
  $('.hurt').textContent = health.hurt > 0.004 ? `壞 ${percent(Math.min(health.hurt, 0.99))}` : '';
  const flag = $('.best');
  flag.hidden = best < 0.03;
  flag.style.setProperty('--at', String(best / TOP));
}

function setLevel(level: Level) {
  if (level === qr.level && level === wanted) return;
  wanted = level;
  sound.click();
  show();
}
$('.gauge').addEventListener('change', (e) => {
  act(true);
  setLevel((e.target as HTMLInputElement).value as Level);
});
/** 直接抓著線拖。停在最近的一級 */
const nearest = (p: Point, box: DOMRect) => {
  const flat = box.width > box.height;
  const tube = $('.tube').getBoundingClientRect();
  const at = (flat ? (p.x - tube.left) / tube.width : (tube.bottom - p.y) / tube.height) * TOP;
  return LEVELS.filter((l) => sheets[l]).reduce((a, b) => (Math.abs(capacity(sheets[b]!) - at) < Math.abs(capacity(sheets[a]!) - at) ? b : a));
};
onDrag(gauge, {
  point: (e) => ({ x: e.clientX, y: e.clientY }),
  start(p) {
    act(true);
    setLevel(nearest(p, gauge.getBoundingClientRect()));
  },
  move: (p) => setLevel(nearest(p, gauge.getBoundingClientRect())),
});

/* ==== 畫面上的字 ==== */

const hide = (name: string, hidden: boolean) => {
  button(name).hidden = hidden;
};

/** 剛剛發生的事：沒開成、存好了。留到使用者做下一個動作為止，重掃和示範都不能洗掉它 */
let told: { text: string; at: 'do' | 'read'; keep?: boolean } | null = null;
/** 寫在他剛按的那顆按鈕旁邊 */
function tell(text: string, at: 'do' | 'read' = 'do') {
  told = { text, at };
  refresh();
}
function hush() {
  if (!told) return;
  told = null;
  refresh();
}
/** 使用者動手了。keep 是漆留著 */
function act(keep = false) {
  hush();
  handOver(keep);
}

function refresh() {
  dirty = true;
  root.dataset.mode = mode;
  const text = typed();
  const content = contentOf(text);
  const making = mode === 'make';
  const reading = mode === 'photo' && picked >= 0;
  const tooLong = root.classList.contains('too-long');

  hide('paste', !(making && !text));
  hide('png', !making || !text || tooLong);
  hide('svg', !making || !text || tooLong);
  hide('copy-image', !making || !text || tooLong || canShare);
  hide('share', !making || !text || tooLong || !canShare);
  hide('graffiti', !(making && text && strokes.length && alive && !demo.on));
  hide('open', !(reading && content.kind === 'url'));
  hide('copy-text', !reading);
  button('copy-text').classList.toggle('big', content.kind !== 'url');
  hide('remake', !reading);
  hide('camera', mode === 'camera');
  hide('wipe', !making || demo.on || !touched());
  hide('undo', !making || demo.on || !strokes.length);
  hide('close', making);
  button('close').textContent = mode === 'camera' ? '關掉相機' : '拿掉這張';
  if (content.kind === 'url') {
    const link = $<HTMLAnchorElement>('[data-do="open"]');
    link.href = content.href;
    link.textContent = `打開 ${content.host}`;
  }
  $('[data-do="copy-text"] [data-copy-label]').textContent = content.kind === 'url' ? '複製網址' : kind === 'wifi' ? '複製密碼' : '複製文字';

  put(note, told?.at === 'do', !making ? '' : tooLong ? '中文大約 980 個字是極限。' : text ? sizeNote() : '');
  put(hint, told?.at === 'read', HINT);

  const { state, label, more } = tag();
  chip.dataset.state = state;
  chip.firstElementChild!.textContent = label;
  why.textContent = more;
}

/** 有新消息就寫新消息，沒有就寫平常的 */
function put(line: HTMLElement, news: boolean, usual: string) {
  const text = news ? told!.text : usual;
  line.classList.toggle('news', news);
  if (line.textContent !== text) line.textContent = text;
}
const sizeNote = () => `${qr.size}×${qr.size} 格${qr.level !== wanted ? `，太長了，容錯先降到 ${qr.level}` : qr.version > 15 ? '，很密，別印太小' : ''}`;

/** 正拖著東西在視窗上面 */
let dragging: { text: boolean } | null = null;
/** 照片讀到哪了：正在找、找完了、解碼程式沒載到 */
let search: 'busy' | 'done' | 'broken' = 'done';

/** 碼下面那張籤：現在是什麼狀況就寫什麼，一律從這裡算出來 */
function tag(): { state: 'locked' | 'lost' | 'busy'; label: string; more: string } {
  if (dragging) return { state: 'busy', label: dragging.text ? '放手就變成碼' : '放手就讀', more: '' };
  if (mode === 'camera') return { state: 'busy', label: '對準 QR Code', more: '畫面只在這一頁裡看，不會傳出去。' };
  if (mode === 'photo') {
    if (search === 'busy') return { state: 'busy', label: '找找看…', more: '' };
    if (search === 'broken') return { state: 'lost', label: '讀不了', more: '解碼程式沒載下來，連上網路再試一次。' };
    if (picked < 0) return { state: 'lost', label: '沒讀到', more: '圖裡找不到完整的 QR Code。拍正一點、四周留一點白再試。' };
    const content = contentOf(found[picked].text);
    return {
      state: 'locked',
      label: content.kind === 'url' ? content.host : content.kind === 'wifi' ? `Wi-Fi：${content.name}` : '讀到了',
      more: found.length > 1 ? `一共 ${found.length} 個，點圖上的框換一個。` : content.kind === 'url' ? '先看清楚網址，再決定要不要開。' : '',
    };
  }
  if (root.classList.contains('too-long')) return { state: 'lost', label: '裝不下', more: '刪短一點，或把內容放上網頁，改放網址。' };
  return {
    state: alive === false ? 'lost' : 'locked',
    label: alive === false ? '掃不到了' : contentOf(source).kind === 'wifi' ? `Wi-Fi：${ssid.value.trim()}` : source.replace(/^https?:\/\//, '').slice(0, 80),
    more: root.classList.contains('no-scan') ? '解碼程式沒載到，現在沒辦法替你驗。碼一樣能下載。' : reason(),
  };
}

function reason(): string {
  const { hurt, limit, left, eyes } = health;
  if (alive === false) {
    if (blinded(health) || hurt <= limit) return Math.max(...eyes) > 0 ? '三個角是它的眼睛，蓋到就瞎了。' : '這樣塗，掃描器找不到它了。';
    const cheer = broke ? `撐到 ${percent(best)}，新紀錄。` : '';
    if (rescue) return `${cheer || '壞太多，補不回來。'}容錯拉到 ${rescue} 就活了。`;
    if (rescue === null) return cheer ? `${cheer}這下誰都救不了。` : '壞太多，拉到哪一級都救不了。';
    return cheer || '壞太多，補不回來。';
  }
  if (!touched()) return demo.on || !fine ? '塗花它，看它什麼時候才掃不到。' : '拿筆塗花它，或從右下角撕開。';
  if (hurt === 0) return '塗在白格上不算。';
  if (left <= 1) return '再一點點就掛了。';
  return fine ? '還掃得到。不信就拿手機對著螢幕掃。' : '還掃得到。不信就叫旁邊的人掃掃看。';
}
const fine = matchMedia('(pointer: fine)').matches;
const canShare = !fine && !!navigator.canShare?.({ files: [new File([], 'a.png', { type: 'image/png' })] });

/** 讀到的內容從框上掉下來 */
function drop() {
  if (calm) return;
  const ghost = chip.cloneNode(true) as HTMLElement;
  ghost.dataset.state = 'locked';
  ghost.classList.add('ghost');
  ghost.style.cssText = `left:${chip.offsetLeft}px;top:${chip.offsetTop}px`;
  chip.after(ghost);
  ghost
    .animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: 'translate(-6px, 14px) rotate(7deg)', opacity: 1, offset: 0.25 },
        { transform: 'translate(-18px, 210px) rotate(24deg)', opacity: 0 },
      ],
      { duration: 620, easing: 'cubic-bezier(.5,0,.9,.6)' },
    )
    .finished.finally(() => ghost.remove());
}

/* ==== 字變大變小、kind 切換 ==== */

const ruler = document.createElement('canvas').getContext('2d')!;
/** 字盡量大。網址照 wrap.ts 的排法，其他的放不下就一級一級縮，縮到最小再捲 */
function fitText() {
  const text = input.value || input.placeholder;
  const full = input.clientWidth;
  if (!full) return; // Wi-Fi 那一格開著，這裡量不到
  const style = getComputedStyle(input);
  const fontAt = (size: number) => `${style.fontWeight} ${size}px ${style.fontFamily}`;
  const base = narrow ? 30 : clamp(innerWidth * 0.042, 40, 84);
  root.style.setProperty('--type', `${base}px`);
  const room = base * 2.6;
  const url = text.trim();
  let size: number;
  let left = 0;
  let right = 0;

  if (isUrlLike(url)) {
    ruler.font = fontAt(100);
    // CSS 的字距縮了 0.01em
    const em = Array.from({ length: url.length + 1 }, (_, i) => ruler.measureText(url.slice(0, i)).width / 100 - i * 0.01);
    const fit = (width: number) => fitUrl(url, em, narrow ? { width, base, oneLine: 17, sizes: [20, 18] } : { width, base, oneLine: 18, sizes: [22, 20, 18] });
    let best = fit(full);
    // 行數多到會長到筆的旁邊，就讓開
    if (!narrow && best.starts.length * best.px * 1.45 > room) best = fit(full - 72);
    size = best.px;
    left = best.indent;
    right = full - best.width;
  } else {
    const measure = (px: number, line: string) => {
      ruler.font = fontAt(px);
      return ruler.measureText(line).width;
    };
    const sizes = [1, 0.85, 0.72, 0.62, 0.53].map((k) => Math.max(16, Math.round(base * k)));
    if (sizes.at(-1)! > 22) sizes.push(22, 18);
    // 只差一兩個字就會多一行的，用到箭頭那麼寬、或縮一級字，排成一行：中文的詞才不會被切開
    const single = text.includes('\n') ? undefined : sizes.slice(0, 2).find((px) => measure(px, text) * 1.01 <= full);
    const width = narrow || single ? full : full - 72;
    const small = Math.round(base * 0.53);
    size =
      single ??
      sizes.find((px) => {
        const lines = text.split('\n').map((line) => Math.max(1, Math.ceil((measure(px, line) * 1.03) / width)));
        // 句子裡夾著長網址，能少切一次是一次
        const cutsWord = lines.some((n) => n > 1) && /[!-~]{12,}/.test(text);
        return lines.reduce((a, b) => a + b, 0) * px * 1.24 <= room && (!cutsWord || px <= small);
      }) ?? sizes.at(-1)!;
    right = full - width;
  }
  Object.assign(input.style, {
    fontSize: `${size}px`,
    lineHeight: size <= 22 ? '1.45' : '1.24',
    lineBreak: isUrlLike(url) ? 'anywhere' : '',
    paddingLeft: `${left}px`,
    paddingRight: `${right}px`,
    textIndent: `${-left}px`,
  });
  input.rows = input.value ? 1 : narrow ? 1 : 2;
  input.style.height = 'auto';
  input.style.height = `${input.scrollHeight}px`;
}

function setKind(next: Kind) {
  kind = next;
  for (const b of root.querySelectorAll<HTMLElement>('[data-kind]')) b.setAttribute('aria-pressed', String(b.dataset.kind === next));
  for (const f of root.querySelectorAll<HTMLElement>('.field')) f.hidden = f.dataset.for !== next;
  if (next === 'text') fitText();
}

let later = 0;
function changed() {
  if (mode !== 'make') leavePhoto();
  draft = null;
  act();
  clean();
  const text = typed();
  clearTimeout(later);
  // 上千字的碼一次要算幾十毫秒，等手停一下再算
  if (text.length > 500) later = window.setTimeout(() => build(text), 140);
  else build(text);
}
input.addEventListener('input', () => {
  fitText();
  changed();
});
ssid.addEventListener('input', changed);
pass.addEventListener('input', changed);
for (const b of root.querySelectorAll<HTMLElement>('[data-kind]')) {
  b.addEventListener('click', () => {
    setKind(b.dataset.kind as Kind);
    changed();
    (kind === 'wifi' ? ssid : input).focus();
  });
}

/** 讀圖之前打到一半的字，拿掉圖就還回去 */
let draft: { kind: Kind; text: string; name: string; password: string } | null = null;
function setAside() {
  draft ??= { kind, text: input.value, name: ssid.value, password: pass.value };
  setKind('text');
  input.value = '';
  fitText();
}
function bringBack() {
  if (!draft) return;
  input.value = draft.text;
  ssid.value = draft.name;
  pass.value = draft.password;
  setKind(draft.kind);
  draft = null;
}

/** 內容填進左邊。讀到 Wi-Fi 就拆成兩格 */
function fill(text: string) {
  const content = contentOf(text);
  setKind(content.kind === 'wifi' ? 'wifi' : 'text');
  if (content.kind === 'wifi') {
    ssid.value = content.name;
    pass.value = content.password;
  } else {
    input.value = text;
    fitText();
  }
}

/* ==== 塗、撕 ==== */

const pen = { x: 0, y: 0, angle: 0, lift: 1, held: false };
let fade = 1;
/** 正在擦掉的那一批：先淡掉再真的清 */
let fading = false;
let scratch: Voice | null = null;

function clean(quiet = true) {
  if (!strokes.length && peel.x === REST.x && peel.y === REST.y) return;
  strokes = [];
  broke = false;
  fading = !quiet && !calm;
  if (!fading) repaint();
  peel = { ...REST };
  alive = alive === false ? false : null;
  rescan();
  refresh();
}

function stroke(p: Point, fresh = false) {
  if (fresh || !strokes.length) {
    if (fading) {
      fading = false;
      fade = 1;
      repaint();
    }
    strokes.push([p]);
    unitPaint();
    drawStroke(paintCtx, p, p);
  } else {
    const line = strokes.at(-1)!;
    const from = line.at(-1)!;
    if (Math.hypot(p.x - from.x, p.y - from.y) < 0.002) return;
    line.push(p);
    unitPaint();
    drawStroke(paintCtx, from, p);
  }
  dirty = true;
  rescan();
}

const wallPoint = (e: PointerEvent) => view.point(e);
/** 抓到翹起來的那一角了嗎 */
const onCorner = (s: Point) => {
  const tip = peel;
  const { crease, toward } = fold(peel);
  const beyond = (s.x - crease.x) * toward.x + (s.y - crease.y) * toward.y;
  return s.x < 1.08 && s.y < 1.08 && (Math.hypot(s.x - tip.x, s.y - tip.y) < 0.1 || (beyond > -0.05 && Math.hypot(1 - tip.x, 1 - tip.y) < 0.3 && s.x > 0.86 && s.y > 0.86));
};

let peeling: Point | null = null;
onDrag(pad, {
  point: wallPoint,
  start(p) {
    act();
    if (mode !== 'make') return pick(p);
    const s = toSticker(place, p.x, p.y);
    if (onCorner(s)) {
      peeling = { x: peel.x - s.x, y: peel.y - s.y };
      pad.dataset.grab = 'yes';
      scratch = sound.noise({ hold: Infinity, gain: 0.0001, filter: { type: 'bandpass', freq: 1400, q: 0.7 } });
      return;
    }
    pen.held = true;
    movePen(p);
    stroke(s, true);
    scratch = sound.noise({ hold: Infinity, gain: 0.0001, filter: { type: 'bandpass', freq: 3200, q: 2.4 } });
  },
  move(p) {
    const s = toSticker(place, p.x, p.y);
    const speed = Math.min(1, Math.hypot(p.dx, p.dy) / 26);
    scratch?.volume(0.004 + speed * (peeling ? 0.22 : 0.11), 0.03);
    if (peeling) {
      const to = { x: s.x + peeling.x, y: s.y + peeling.y };
      const away = Math.hypot(1 - to.x, 1 - to.y);
      const reach = Math.min(1, 1.15 / away);
      peel = { x: Math.min(0.985, 1 - (1 - to.x) * reach), y: Math.min(0.985, 1 - (1 - to.y) * reach) };
      dirty = true;
      rescan();
    } else {
      scratch?.glide(2500 + speed * 1900, 0.05);
      movePen(p);
      stroke(s);
    }
  },
  end() {
    scratch?.stop(0.05);
    scratch = null;
    pen.held = false;
    if (peeling) {
      peeling = null;
      delete pad.dataset.grab;
      // 只掀一點點就放手：黏回去
      if (Math.hypot(1 - peel.x, 1 - peel.y) < 0.17) {
        peel = { ...REST };
        rescan();
      }
    }
    refresh();
  },
});

/** 滑鼠在貼紙上時，筆就是游標 */
let hover: Point | null = null;
const movePen = (p: Point) => {
  hover = { x: p.x, y: p.y };
};
pad.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const p = wallPoint(e);
  hover = p;
  if (mode === 'make') {
    if (demo.on) handOver();
    pad.dataset.corner = String(!pen.held && onCorner(toSticker(place, p.x, p.y)));
  }
  dirty = true;
});
for (const type of ['pointerleave', 'pointerup', 'pointercancel']) {
  pad.addEventListener(type, (e) => {
    if (type === 'pointerleave' || (e as PointerEvent).pointerType !== 'mouse') hover = null;
  });
}

/** 鍵盤：隨手一筆。避開三個角，不然第一筆就瞎了 */
function scribble() {
  const y = 0.32 + Math.random() * 0.55;
  const left = 0.32 + Math.random() * 0.12;
  const right = 0.7 + Math.random() * 0.2;
  const line = Array.from({ length: 12 }, (_, i) => ({ x: lerp(left, right, i / 11), y: y + Math.sin(i * 0.8) * 0.02 }));
  line.forEach((p, i) => stroke(p, i === 0));
  sound.noise({ release: 0.18, gain: 0.08, filter: { type: 'bandpass', freq: 3000, q: 2 } });
  refresh();
}
function undo() {
  if (!strokes.length) return;
  strokes.pop();
  repaint();
  rescan();
  refresh();
}
function wipe() {
  sound.noise({ release: 0.3, gain: 0.12, filter: { type: 'bandpass', freq: 900, to: 2600, q: 0.8 } });
  clean(false);
}
pad.addEventListener('keydown', (e) => {
  if (mode !== 'make' || e.altKey) return;
  const undoing = e.key.toLowerCase() === 'z';
  if (e.key !== ' ' && !undoing && e.key !== 'Delete' && e.key !== 'Backspace') return;
  e.preventDefault();
  act();
  if (e.key === ' ') scribble();
  else if (undoing) undo();
  else wipe();
});

/* ==== 沒人動的時候自己演 ==== */

const demo = { on: false, t: 0, drawn: 0, round: 0 };
let idle = 0;

function startDemo() {
  if (calm) {
    // 不要動畫的人：直接擺一張塗花了但還掃得到的
    demo.on = true;
    const line = DEMO.slice(0, Math.floor(DEMO.length * 0.45));
    line.forEach((p, i) => stroke(p, i === 0));
    return;
  }
  Object.assign(demo, { on: true, t: 0, drawn: 0 });
}

/** 使用者動手了：示範收掉，把乾淨的貼紙交出去。keep 是只想拉容錯線，漆留著給他玩 */
function handOver(keep = false) {
  idle = 0;
  if (!demo.on) return;
  demo.on = false;
  if (keep) return refresh();
  clean();
  if (wanted !== 'M') {
    wanted = 'M';
    show();
  }
  refresh();
}

const DRAW_FROM = 1.5;
const DRAW_FOR = 3.4;
function playDemo(dt: number) {
  const before = demo.t;
  demo.t += dt;
  const at = (t: number) => before < t && demo.t >= t;
  if (demo.t > DRAW_FROM && demo.drawn < DEMO.length) {
    const upTo = Math.ceil(clamp((demo.t - DRAW_FROM) / DRAW_FOR, 0, 1) * DEMO.length);
    while (demo.drawn < upTo) stroke(DEMO[demo.drawn], demo.drawn++ === 0);
  }
  if (at(6.7)) {
    wanted = 'H';
    show();
  }
  if (demo.round >= 2) return; // 演三次就停在「拉到 H 又活了」，不要一直在旁邊動
  if (at(10.6)) {
    clean(false);
    wanted = 'M';
    show();
  }
  if (at(12)) {
    demo.t = 0;
    demo.drawn = 0;
    demo.round++;
  }
}

/* ==== 讀別人的碼 ==== */

let photo: Photo | null = null;
let found: Found[] = [];
let picked = -1;
let shown = 0;

const ACCEPT = 'image/*,.heic,.heif';
const intake = createIntake({
  tool: 'qrcode',
  accept: ACCEPT,
  onFiles: ([file]) => void openFile(file),
  onText: (text) => {
    leavePhoto();
    fill(text.trim());
    changed();
  },
  onReject: (_, some) => {
    tell(some ? '不是圖片的沒有讀。' : '這個不是圖片，讀不了。');
    told!.keep = some; // 圖還在開，讀到字的時候要留著
  },
  onDrag: (h) => {
    if (!dragging === !h) return;
    dragging = h && { text: h.text };
    root.classList.toggle('dragging', !!h);
    refresh();
  },
});

async function openFile(file: Blob) {
  act();
  if (mode === 'camera') leavePhoto();
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    tell('瀏覽器打不開這張圖，多半是 HEIC。先截一張圖再貼上來就行。');
    return;
  }
  await readFrom({ image: bitmap, width: bitmap.width, height: bitmap.height, live: false }, bitmap);
}

/** 手機上按鈕在下面，圖和讀到的字在上面，要自己捲過去 */
function lookHere() {
  if (narrow) root.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
}

async function readFrom(next: Photo, source: ImageBitmap | HTMLCanvasElement, known?: Found[]) {
  setAside();
  mode = 'photo';
  photo = next;
  found = [];
  picked = -1;
  shown = performance.now();
  if (!calm) pop.kick(1.2);
  sound.thud({ freq: 150 });
  search = 'busy';
  if (!told?.keep) told = null;
  refresh();
  lookHere();
  const mine = photo;
  try {
    const list = known ?? (await scanPhoto(source));
    if (photo !== mine) return;
    found = list;
  } catch {
    if (photo !== mine) return;
    search = 'broken';
    return refresh();
  }
  search = 'done';
  shown = performance.now();
  if (found.length) {
    sound.tone({ freq: 2050, type: 'square', hold: 0.08, release: 0.03, gain: 0.05 });
    choose(0);
    return;
  }
  sound.tone({ freq: 240, to: 90, type: 'triangle', release: 0.24, gain: 0.3 });
  say('沒讀到 QR Code');
  refresh();
}

function choose(i: number) {
  picked = i;
  fill(found[i].text);
  say(`讀到了：${found[i].text}`);
  refresh();
}

/** 照片上第 i 個碼的四個角，換成牆上的座標 */
function quadOf(f: Found): Quad {
  const { w, h, scale } = fitPhoto(place, photo!);
  const at = (p: Point) => toWall(place, (p.x * scale - w / 2) / place.side + 0.5, (p.y * scale - h / 2) / place.side + 0.5);
  const quad = f.corners.map(at) as Quad;
  const cx = quad.reduce((s, p) => s + p.x, 0) / 4;
  const cy = quad.reduce((s, p) => s + p.y, 0) / 4;
  // 小碼的框要離遠一點，不然糊成一團
  const grow = 1.12 + 26 / sizeOf(quad);
  return quad.map((p) => ({ x: cx + (p.x - cx) * grow, y: cy + (p.y - cy) * grow })) as Quad;
}
const sizeOf = (q: Quad) => Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y);
function pick(p: Point): false {
  const hit = found.findIndex((f) => {
    const xs = quadOf(f).map((q) => q.x);
    const ys = quadOf(f).map((q) => q.y);
    return p.x > Math.min(...xs) && p.x < Math.max(...xs) && p.y > Math.min(...ys) && p.y < Math.max(...ys);
  });
  if (hit >= 0 && hit !== picked) {
    sound.click();
    choose(hit);
  }
  return false;
}

/** 拿掉照片，回到做貼紙。左邊的字留著 */
function leavePhoto() {
  stopCamera();
  if (mode === 'make') return;
  mode = 'make';
  photo = null;
  found = [];
  picked = -1;
  if (!calm) pop.kick(1);
}

/* ==== 相機 ==== */

let stream: MediaStream | null = null;
let looking = 0;
let opening = false;

async function startCamera() {
  if (opening) return; // 連按兩下會開兩次，第一次的燈就關不掉了
  act();
  tell('正在開相機…', 'read');
  opening = true;
  let opened: MediaStream;
  try {
    opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } } });
  } catch {
    return tell(navigator.mediaDevices ? '相機沒開成。到瀏覽器設定允許相機，或改用「選圖片讀」。' : '這個瀏覽器不給用相機，改用「選圖片讀」。', 'read');
  } finally {
    opening = false;
  }
  // 真的開了才收掉圖；沒開成的話，剛讀到的網址還要留著
  if (mode !== 'make') actions.close();
  stream = opened;
  told = null;
  setAside();
  mode = 'camera';
  picked = -1;
  video.srcObject = stream;
  await video.play().catch(() => {});
  refresh();
  lookHere();
  void look(++looking);
}

async function look(id: number) {
  const frame = document.createElement('canvas');
  const ctx = frame.getContext('2d', { willReadFrequently: true })!;
  while (stream && id === looking) {
    const { videoWidth: w, videoHeight: h } = video;
    if (w && h) {
      // 只看畫面上看得到的正方形
      const side = Math.min(w, h);
      frame.width = frame.height = Math.min(side, 960);
      ctx.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, frame.width, frame.height);
      const hits = await scanPhoto(frame, true).catch(() => []);
      if (id !== looking) return;
      if (hits.length) {
        navigator.vibrate?.(40);
        stopCamera();
        mode = 'photo';
        await readFrom({ image: frame, width: frame.width, height: frame.height, live: true }, frame, hits);
        return;
      }
    }
    await new Promise((r) => setTimeout(r, 90));
  }
}

function stopCamera() {
  looking++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}
// 切到別的分頁就關相機，燈一直亮著很嚇人
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'camera') actions.close();
});

/* ==== 按鈕 ==== */

const outName = () => {
  const c = contentOf(source);
  const base = c.kind === 'url' ? c.host : c.kind === 'wifi' ? `wifi-${c.name}` : '';
  return `qrcode${base && `-${base.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40)}`}`;
};
const png = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('存不成 PNG'))), 'image/png'));

/** 連漆一起的平面版，和螢幕上掃的是同一張 */
function graffiti() {
  const canvas = toCanvas(qr);
  const s = paint.width / (1 + SPILL * 2);
  canvas.getContext('2d')!.drawImage(paint, SPILL * s, SPILL * s, s, s, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const actions = {
  async paste() {
    handOver();
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const image = item.types.find((t) => t.startsWith('image/'));
        if (image) return await openFile(await item.getType(image));
      }
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return tell('剪貼簿是空的。');
      fill(text);
      changed();
    } catch {
      // 手機一聚焦就跳出鍵盤、捲到最上面，訊息反而看不到
      if (fine) input.focus();
      tell(fine ? '瀏覽器不給讀剪貼簿，按 ⌘V 或 Ctrl+V 貼上。' : '瀏覽器不給讀剪貼簿，長按最上面的輸入框貼上。');
    }
  },
  async png() {
    download(await png(toCanvas(qr)), `${outName()}.png`);
    tell('存好了，已經含白邊。');
  },
  svg() {
    download(new Blob([toSvg(qr)], { type: 'image/svg+xml' }), `${outName()}.svg`);
    tell('存好了，放多大都是利的。');
  },
  async share() {
    await shareCanvas(toCanvas(qr), { text: '', name: `${outName()}.png` });
  },
  async graffiti() {
    download(await png(graffiti()), `${outName()}-塗鴉.png`);
    tell('存好了。要印之前拿手機掃一次。');
  },
  camera: startCamera,
  pick: () => intake.pick(),
  remake() {
    draft = null;
    leavePhoto();
    clean();
    build(typed());
  },
  close() {
    leavePhoto();
    bringBack();
    build(typed());
  },
  undo,
  wipe,
};
for (const [name, run] of Object.entries(actions) as [string, () => unknown][]) {
  button(name).addEventListener('click', () => {
    hush();
    void run();
  });
}
copyButton(button('copy-text'), () => (kind === 'wifi' ? pass.value : input.value));
copyButton(button('copy-image'), () => png(toCanvas(qr)));
for (const name of ['copy-text', 'copy-image']) button(name).addEventListener('click', hush);
mountMuteButton($<HTMLButtonElement>('.mute'));

/* ==== 每一格 ==== */

const lock = createSpring({ value: 1, hz: 3.4, damping: 0.42 });
let clock = 0;

function update(dt: number) {
  clock += dt;
  const making = mode === 'make';
  if (making && demo.on && !calm) playDemo(dt);
  // 走開一陣子、什麼都沒留下，就再演
  if (making && !demo.on && !calm && !hover && !typed() && !touched() && (idle += dt) > 14) startDemo();
  if (wantScan && !scanning && making) void scan();

  if (fading) {
    fade -= dt / 0.28;
    dirty = true;
    if (fade <= 0) {
      fading = false;
      fade = 1;
      repaint();
    }
  }

  lock.target = alive === false ? 0 : 1;
  const wasLock = lock.value;
  lock.update(dt);
  const wasPop = pop.value;
  pop.update(dt);

  // 筆：示範時跟著路線，滑鼠在上面時就是游標，其他時候掛回去
  const goal = { ...penRest, lift: 0.12 };
  // 手機上那個位置塗過之後要讓給「擦乾淨」
  if (narrow && !demo.on && touched()) goal.x += 220;
  let snap = false;
  if (demo.on && !calm && demo.t > DRAW_FROM - 0.6 && demo.t < DRAW_FROM + DRAW_FOR + 0.25) {
    const last = DEMO[Math.min(demo.drawn, DEMO.length - 1)];
    const drawing = demo.t > DRAW_FROM && demo.drawn < DEMO.length;
    Object.assign(goal, toWall(place, last.x, last.y), { angle: 0.62, lift: drawing ? 0 : 0.7 });
    snap = drawing;
  } else if (hover && making && pad.dataset.corner !== 'true' && !peeling) {
    Object.assign(goal, hover, { angle: 0.62, lift: pen.held ? 0 : 0.45 });
    snap = true;
  }
  const wasX = pen.x;
  const wasY = pen.y;
  pen.x = snap && Math.hypot(goal.x - pen.x, goal.y - pen.y) < 60 ? goal.x : damp(pen.x, goal.x, snap ? 30 : 9, dt);
  pen.y = snap && Math.hypot(goal.x - pen.x, goal.y - pen.y) < 60 ? goal.y : damp(pen.y, goal.y, snap ? 30 : 9, dt);
  pen.angle = damp(pen.angle, goal.angle, 10, dt);
  pen.lift = damp(pen.lift, goal.lift, 18, dt);

  const moving =
    Math.abs(lock.value - wasLock) > 1e-4 || Math.abs(pop.value - wasPop) > 1e-5 || Math.hypot(pen.x - wasX, pen.y - wasY) > 0.02 || Math.abs(pen.lift - goal.lift) > 0.01 ||
    Math.abs(pen.angle - goal.angle) > 0.002;
  if (moving || alive === false || mode === 'camera' || nervous() || performance.now() - shown < 700) dirty = true;
}

/** 快掛了：框開始抖 */
const nervous = () => !calm && mode === 'make' && alive === true && health.hurt > 0 && health.left <= 1;

function finders(now: number): Scene['finders'] {
  if (root.classList.contains('dragging')) {
    const m = 14;
    const [w, h] = [view.width, Math.min(view.height, innerHeight - 60)];
    return [{ quad: [{ x: m, y: m }, { x: w - m, y: m }, { x: w - m, y: h - m }, { x: m, y: h - m }], color: YELLOW, width: 14, edge: INK }];
  }
  const { side } = place;
  const thick = Math.max(5, side * 0.0135);
  if (mode === 'make') {
    const shake = nervous() ? Math.sin(clock * 47) * 1.8 : 0;
    const lost = 1 - lock.value;
    // 找不到的時候框會散開、飄來飄去。只往上和兩旁飄，下面是籤，不能壓到字
    const drift = calm ? 0 : lost * side * 0.012;
    const gap = side * lerp(0.046, 0.026, lock.value);
    const quad = around(place, gap).map((p) => ({
      x: p.x + shake + Math.sin(clock * 2.3) * drift,
      y: p.y + (Math.cos(clock * 1.7) - 1) * drift,
    })) as Quad;
    return [{ quad, color: alive === false ? RED : INK, width: thick }];
  }
  if (mode === 'camera') return [{ quad: around(place, -side * (0.12 + (calm ? 0 : Math.sin(clock * 3) * 0.012))), color: '#fff', width: thick }];
  const t = calm ? 1 : ease.outBack(clamp((now - shown) / 420, 0, 1));
  if (!found.length) return [{ quad: around(place, side * 0.03), color: chip.dataset.state === 'lost' ? RED : INK, width: thick }];
  const from = around(place, side * 0.03);
  return found
    .map((f, i) => {
      const quad = quadOf(f).map((p, k) => ({ x: lerp(from[k].x, p.x, t), y: lerp(from[k].y, p.y, t) })) as Quad;
      const width = Math.min(thick, sizeOf(quad) * 0.035);
      return { quad, color: i === picked ? YELLOW : '#fff', width: i === picked ? width : width * 0.7, edge: INK };
    })
    .sort((a, b) => a.width - b.width);
}

function render() {
  if (!place.side || !qr) return;
  const now = performance.now();
  if (printing || reprint.start) {
    printing = printCode(now);
    if (!printing) reprint.start = 0;
  }
  if (mode === 'camera') photo = video.videoWidth ? { image: video, width: video.videoWidth, height: video.videoHeight, live: true } : null;
  view.clear();
  draw(view.ctx, {
    place,
    code,
    paint: strokes.length || fading ? paint : null,
    paintAlpha: ease.outCubic(clamp(fade, 0, 1)),
    peel,
    photo: mode === 'make' ? null : photo,
    finders: finders(now),
    pen: mode === 'make' ? { x: pen.x, y: pen.y, angle: pen.angle, lift: pen.lift, scale: clamp(place.side / 560, 0.62, 1.05) } : null,
    pop: pop.value,
  });
  dirty = printing || fading;
}

/* ==== 開始 ==== */

build('');
arrange();
new ResizeObserver(() => arrange()).observe(spot);
// 字變多，箭頭往下移到筆的高度，就縮短一點讓開
new ResizeObserver(() => root.classList.toggle('tall', $('.flow').offsetTop > spot.offsetTop + place.side * 0.42)).observe($('.words'));
Object.assign(pen, penRest);
fitText();
document.fonts?.addEventListener('loadingdone', fitText); // 換了字型，寬度就不一樣
if (fine) input.focus({ preventScroll: true });
// 上一頁回來時瀏覽器會把字填回去
if (typed()) build(typed());
else startDemo();

const loop = createLoop({ element: spot, update, render: () => dirty && render() });
loop.start();

debug({
  loop,
  demo,
  handOver,
  setLevel,
  stroke,
  scribble,
  wipe,
  openFile,
  get state() {
    return { mode, kind, source, level: qr.level, version: qr.version, alive, health, strokes: strokes.length, peel, best, found };
  },
  set peel(p: Point) {
    handOver();
    peel = p;
    rescan();
  },
});
