/**
 * 快照亭的流程。三種狀態：
 *   demo   沒人用的時候，畫的人自己在裡面被退件，直到坐好
 *   photo  使用者的照片。頭對好就一路跟著：換用途只重算裁切，不必再裁一次
 *   camera 開著鏡頭，對準了自己倒數
 * 畫面只有兩張 canvas（取景窗、相紙），其他是一般 DOM。
 */
import { createIntake, download, say as announce, type Intake } from '@/components/tools/shared';
import { createLoop, createSpring, createStore, damp, debug, ease, lerp, mountMuteButton, reducedMotion } from '@/lib/kit';
import { inspect, worst, type Verdict } from '@/lib/idphoto/check';
import { chin, cover, crown, fitHead, measure, spill, toImage, toPhoto, type Head, type Point, type View } from '@/lib/idphoto/fit';
import { drawFinder, frameFor, type Frame } from '@/lib/idphoto/finder-view';
import { judgeBackdrop } from '@/lib/idphoto/head';
import { setJpegDpi } from '@/lib/idphoto/jpeg';
import { DPI, layoutSheet, MEASURED, px, RULER, sheetPixels, type Sheet } from '@/lib/idphoto/layout';
import { drawSheet, renderPhoto } from '@/lib/idphoto/sheet';
import { drawSitter, SITTER, sitterHead, STILL, type Pose } from '@/lib/idphoto/sitter';
import { cmText, customSpec, paperById, specById, type Paper, type Spec } from '@/lib/idphoto/specs';
import { cameraTrouble, closeCamera, coach, createWatcher, openCamera, type Facing } from './camera';
import * as noise from './noises';
import { ACCEPT, loadFinder, MAX_BYTES, openFile, scaleView, study, type Photo } from './photo';

type Tone = 'plain' | 'bad' | 'ok';
type Flow = Generator<number, void, void>;

interface Saved {
  spec: string;
  paper: Paper['id'];
  custom: { w: number; h: number };
  /** 每種印表機各記各的：那把 10 公分的尺，上次量到幾公釐 */
  measured: Partial<Record<Paper['id'], number>>;
}

/** 示範的人會怎麼亂來。每一輪挑幾個，最後一定回到證件照臉 */
const ANTICS: { say: string; pose: Partial<Pose>; seconds: number }[] = [
  { say: '手放下。', pose: { peace: 1, grin: 1, tilt: -0.13, lid: 0.1, brow: 0.7 }, seconds: 1.45 },
  { say: '太近了，退後。', pose: { near: 1.45, dy: 0.1, lid: 0.05, brow: 0.8 }, seconds: 1.35 },
  { say: '墨鏡拿掉。', pose: { shades: 1, grin: 0.7, tilt: 0.06 }, seconds: 1.45 },
  { say: '舌頭收起來。', pose: { tongue: 1, lid: 0, brow: 1, lookX: 0.6, lookY: -0.6 }, seconds: 1.3 },
  { say: '頭歪了 16 度。', pose: { tilt: 0.28, lookX: 1, lid: 0.25, brow: 0.3 }, seconds: 1.35 },
  { say: '眼睛張開。', pose: { lid: 1 }, seconds: 1.2 },
  { say: '人咧？', pose: { dy: 0.86, lid: 0.05, brow: 1, lookY: -1 }, seconds: 1.5 },
];
const PASSED = ['對，就是這個臉。', '很好，像你又不像你。', '可以，印了。'];

export function mountBooth(root: HTMLElement): void {
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const $$ = <T extends HTMLElement>(q: string) => [...root.querySelectorAll<T>(q)];
  const stage = $('.stage');
  const finder = $<HTMLCanvasElement>('.finder');
  const g = finder.getContext('2d')!;
  const sheetBox = $('.sheet');
  const paperCanvas = $<HTMLCanvasElement>('.sheet canvas');
  const tray = $('.tray');
  const signText = $('.sign span');
  const count = $('.count');
  const tabs = { crown: $('[data-mark=crown]'), chin: $('[data-mark=chin]') };
  const calm = reducedMotion();
  const narrow = matchMedia('(max-width: 899px)');

  const store = createStore<Saved>({ key: 'wemee:id-photo', version: 1, fallback: { spec: 'passport', paper: 'lab', custom: { w: 35, h: 45 }, measured: {} } });
  const saved = store.load();
  const keep = () => store.save(saved);

  let spec: Spec = saved.spec === 'custom' ? customSpec(saved.custom.w, saved.custom.h) : specById(saved.spec);
  let paper = paperById(saved.paper);
  let sheet: Sheet = layoutSheet(spec, paper, saved.measured[paper.id]);

  let mode: 'demo' | 'photo' | 'camera' = 'demo';
  let photo: Photo | null = null;
  let head: Head | null = null;
  let view: View = cover(spec, SITTER);
  let video: HTMLVideoElement | null = null;
  let facing: Facing = 'user';
  let verdicts: Verdict[] = [];

  let size = { w: 0, h: 0, dpr: 1 };
  let frame: Frame = { x: 0, y: 0, w: 1, h: 1, k: 1 };
  let good = 0;
  let passed = false;
  let guide = 0;
  let tape = 0;
  let dirty = true;
  let sheetDirty = true;
  let printed = false;

  /* ---------- 示範的人 ---------- */
  const actor: { pose: Pose; speed: Pose; goal: Pose } = { pose: { ...STILL, dy: 0.9 }, speed: zero(), goal: { ...STILL } };
  const live = canvasOf(SITTER.w * 0.75, SITTER.h * 0.75);
  /** 拍下去那一刻的樣子，相紙上印的是這張 */
  const still = canvasOf(SITTER.w, SITTER.h);
  drawSitter(still.getContext('2d')!, STILL);
  const tuft = createSpring({ hz: 3.4, damping: 0.16 });
  let blink = 2;

  function act(pose: Partial<Pose>): void {
    actor.goal = { ...STILL, ...pose };
  }
  function moveActor(dt: number): void {
    const { pose, speed, goal } = actor;
    const before = pose.tilt * 2 + pose.dy + pose.near;
    for (const key of Object.keys(pose) as (keyof Pose)[]) {
      if (key === 'tuft') continue;
      const pull = key === 'lid' || key === 'lookX' || key === 'lookY' ? 420 : 150;
      speed[key] += ((goal[key] - pose[key]) * pull - speed[key] * Math.sqrt(pull) * 1.35) * dt;
      pose[key] += speed[key] * dt;
    }
    tuft.kick((before - (pose.tilt * 2 + pose.dy + pose.near)) * 34);
    tuft.update(dt);
    pose.tuft = Math.max(-1.1, Math.min(1.1, tuft.value));
    blink -= dt;
    if (blink < 0 && goal.lid < 0.9) {
      pose.lid = 1;
      blink = 2.2 + Math.random() * 2.6;
    }
  }

  /* ---------- 說話 ---------- */
  function sign(text: string, tone: Tone = 'plain', aloud = false): void {
    if (signText.textContent !== text) signText.textContent = text;
    root.dataset.tone = tone;
    if (aloud) announce(text);
  }

  /* ---------- 布簾、閃光、出紙 ---------- */
  function curtain(open: boolean): void {
    if (stage.classList.contains('open') === open) return;
    stage.classList.toggle('open', open);
    noise.curtain(open);
  }
  function shoot(): void {
    noise.flash();
    if (calm) return;
    const light = $('.flash');
    light.classList.remove('go');
    void light.offsetWidth;
    light.classList.add('go');
  }

  let moving: Animation | null = null;
  const away = () => (narrow.matches ? 'translateY(-104%)' : 'translateX(-104%)');
  /** 相紙一格一格吐出來 */
  function print(seconds = 1.05): void {
    drawPaper();
    printed = true;
    sheetBox.classList.add('there');
    moving?.cancel();
    if (calm) return;
    const steps = 14;
    const axis = narrow.matches ? 'Y' : 'X';
    const frames: Keyframe[] = [];
    for (let i = 0; i <= steps; i++) {
      const at = i / steps;
      frames.push({ transform: `translate${axis}(${(at - 1) * 104}%)`, offset: Math.max(0, at - 0.03) }, { transform: `translate${axis}(${(at - 1) * 104}%)`, offset: at });
    }
    moving = sheetBox.animate(frames, { duration: seconds * 1000 });
    noise.motor(seconds);
  }
  /** 上一個人的相紙先收走 */
  function retract(): void {
    if (!printed) return;
    printed = false;
    moving?.cancel();
    const gone = () => !printed && sheetBox.classList.remove('there');
    if (calm) return void gone();
    moving = sheetBox.animate([{ transform: 'none' }, { transform: away() }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
    moving.onfinish = gone;
  }
  /** 換了用途或相紙：收回去，重印一張 */
  function reprint(): void {
    if (!printed || calm) return print(0.6);
    moving?.cancel();
    const back = sheetBox.animate([{ transform: 'none' }, { transform: away() }], { duration: 170, easing: 'ease-in' });
    moving = back;
    back.onfinish = () => print(0.6);
  }

  /* ---------- 判定 ---------- */
  /** 頭的位置是找到的或使用者拉的，不是先擺著的猜測 */
  const known = () => !!head && (!!photo?.head || touched);
  function judge(): void {
    if (mode !== 'photo' || !photo) return;
    const box = { w: photo.w, h: photo.h };
    verdicts = inspect(spec, {
      measure: known() ? measure(head!, view, spec) : null,
      spill: spill(view, spec, box),
      dpi: view.perMm * photo.up * 25.4,
      backdrop: judgeBackdrop(photo.small, scaleView(view, photo.down), spec, photo.mask),
    });
    const bad = worst(verdicts);
    const framed = ['head', 'place', 'tilt', 'edge'].every((id) => verdicts.find((v) => v.id === id)?.ok ?? false);
    if (framed && !passed && !busyFlow) noise.aligned();
    passed = framed;
    if (!known()) sign(placed ? '看不出頭在哪，照你擺的印。' : '找不到臉。兩條線幫我拉一下。', placed ? 'plain' : 'bad');
    else if (bad) sign(bad.say, bad.soft ? 'plain' : 'bad');
    else if (!photo.sure && !touched) sign('頭頂是用猜的，看一下線對不對。', 'plain');
    else sign(`過了，${sheet.cells.length} 張都是你。`, 'ok');
    const list = $('.checks');
    list.replaceChildren(
      ...verdicts
        .filter((v) => v.id !== 'edge' || !v.ok)
        .map((v) => {
          const li = document.createElement('li');
          li.dataset.ok = v.ok ? 'yes' : v.soft ? 'soft' : 'no';
          li.textContent = v.say.split('。')[0];
          return li;
        }),
    );
  }

  /* ---------- 流程：一步一步，畫面看不到就停 ---------- */
  let flow: Flow | null = null;
  let pause = 0;
  let busyFlow = false;
  function run(next: Flow | null): void {
    flow = next;
    pause = 0;
    busyFlow = !!next;
  }
  function advance(dt: number): void {
    pause -= dt;
    while (flow && pause <= 0) {
      const step = flow.next();
      if (step.done) {
        flow = null;
        busyFlow = false;
        if (mode === 'photo') judge();
      } else pause += step.value;
    }
  }

  function* demo(): Flow {
    if (calm) {
      curtain(true);
      Object.assign(actor.pose, STILL);
      passed = true;
      sign('對，就是這個臉。', 'ok');
      print();
      return;
    }
    yield 0.75;
    curtain(true);
    yield 0.35;
    // 第一輪只鬧一次：先讓人看到這台會吐相紙
    const rest = ANTICS.slice(1);
    let bits = ANTICS.slice(0, 1);
    for (let round = 0; round < 4; round++) {
      passed = false;
      for (const bit of bits) {
        act(bit.pose);
        sign(bit.say, 'bad');
        noise.rejected();
        yield bit.seconds;
      }
      act({});
      sign('坐好。');
      yield 0.55;
      passed = true;
      noise.aligned();
      sign(PASSED[round % PASSED.length], 'ok');
      yield 0.35;
      noise.charge();
      yield 0.45;
      shoot();
      yield 0.2;
      if (round) reprint();
      else print();
      yield 5;
      bits = rest.splice(0, 2);
    }
  }

  /** 新照片進來：先看到原本的樣子，再看它自己對進框裡 */
  function* develop(): Flow {
    const to = goalView();
    if (photo?.head) sign('找到你的頭了，擺正。');
    curtain(true);
    if (!calm) {
      yield 0.28;
      glide(to, 0.65);
      yield 0.7;
    } else view = to;
    judge();
    // 不知道頭在哪就先不印，等使用者拉過線或擺過照片
    if (!photo?.head) return announce(signText.textContent ?? '');
    if (passed) noise.aligned();
    yield 0.3;
    noise.charge();
    yield 0.4;
    shoot();
    yield 0.18;
    print();
    yield 1.05;
    announce(signText.textContent ?? '');
  }

  /* ---------- 對齊 ---------- */
  let gliding: { from: View; to: View; t: number; seconds: number } | null = null;
  /** 使用者拉過頭頂或下巴 */
  let touched = false;
  /** 找不到臉，但使用者自己把照片擺好了 */
  let placed = false;
  function goalView(): View {
    const box = photo ? { w: photo.w, h: photo.h } : SITTER;
    if (mode === 'demo') return fitHead(sitterHead(STILL), spec, SITTER);
    return head ? fitHead(head, spec, box) : cover(spec, box);
  }
  function glide(to: View, seconds = 0.35): void {
    if (calm) {
      view = to;
      gliding = null;
    } else gliding = { from: view, to, t: 0, seconds };
    dirty = sheetDirty = true;
  }

  function useSpec(next: Spec): void {
    spec = next;
    sheet = layoutSheet(spec, paper, saved.measured[paper.id]);
    describe();
    if (mode === 'camera') view = cameraView();
    else {
      // 線還沒拉過就當作頭在建議的位置，換了用途也要重擺
      if (photo && !known()) head = guessHead(cover(spec, photo));
      glide(goalView());
    }
    layout();
    if (printed) reprint();
    judge();
  }
  /** 找不到臉時，兩條線先擺在應該在的地方 */
  function guessHead(v: View): Head {
    const at = toImage(v, spec, { x: spec.w / 2, y: spec.aim.top + spec.aim.head / 2 });
    return { ...at, length: spec.aim.head * v.perMm, tilt: v.turn };
  }
  function usePaper(next: Paper): void {
    paper = next;
    sheet = layoutSheet(spec, paper, saved.measured[paper.id]);
    describe();
    layout();
    if (printed) reprint();
    judge();
  }

  /* ---------- 照片進來 ---------- */
  let ticket = 0;
  async function take(file: File): Promise<void> {
    const mine = ++ticket;
    stopCamera();
    run(null);
    curtain(false);
    retract();
    root.dataset.mood = 'shuffle';
    sign('等一下，在裡面整理頭髮。');
    if (file.size > MAX_BYTES) return refuse(`這張有 ${Math.round(file.size / 1e6)} MB，太大了。先縮小再來。`);
    // 讓布簾先拉上再開始算，不然會卡在一半
    await new Promise((r) => setTimeout(r, calm ? 0 : 380));
    try {
      const next = await openFile(file);
      if (mine === ticket) receive(next);
    } catch {
      if (mine === ticket) refuse('這個檔案打不開，可能壞了。換一張。');
    }
  }
  function refuse(text: string): void {
    root.dataset.mood = 'still';
    curtain(true);
    noise.rejected();
    if (mode === 'camera') {
      setMode(photo ? 'photo' : 'demo');
      view = goalView();
    }
    if (mode === 'demo') act({});
    dirty = true;
    if (!printed && (mode === 'demo' || known() || placed)) print();
    sign(text, 'bad', true);
  }
  function receive(next: Photo): void {
    photo = next;
    head = next.head;
    touched = placed = passed = false;
    setMode('photo');
    head ??= guessHead(cover(spec, next));
    view = contain(next);
    root.dataset.mood = 'still';
    dirty = sheetDirty = true;
    run(develop());
  }
  /** 整張照片都看得到 */
  function contain(p: Photo): View {
    const v = cover(spec, p);
    return { ...v, perMm: Math.max(p.w / spec.w, p.h / spec.h) };
  }

  function setMode(next: typeof mode): void {
    mode = next;
    root.dataset.mode = next;
    for (const k of $$('.knobs')) k.hidden = next !== 'photo';
    $('.checks').hidden = next !== 'photo';
    for (const b of $$('[data-do=refit]')) b.hidden = next !== 'photo';
    for (const b of $$('[data-do=flip]')) b.hidden = next !== 'camera';
    const label = (what: string, text: string) => $$(`[data-do=${what}] span`).forEach((s) => (s.textContent = text));
    label('pick', next === 'photo' ? '換一張' : '選一張照片');
    label('camera', next === 'camera' ? '拍' : next === 'photo' ? '重拍' : '開鏡頭');
    for (const t of Object.values(tabs)) t.tabIndex = next === 'photo' ? 0 : -1;
    stage.style.touchAction = next === 'photo' ? 'none' : '';
    if (next !== 'camera') count.textContent = '';
  }

  /* ---------- 鏡頭 ---------- */
  let watch: ReturnType<typeof createWatcher> | null = null;
  /** 鏡頭裡的頭；照片的那顆另外留著，鏡頭打不開還要回去 */
  let seen: Head | null = null;
  let lookIn = 0;
  let steady = 0;
  const cameraView = (): View => cover(spec, { w: video!.videoWidth, h: video!.videoHeight });

  async function startCamera(): Promise<void> {
    const mine = ++ticket;
    stopCamera();
    run(null);
    curtain(false);
    retract();
    root.dataset.mood = 'shuffle';
    sign('等一下，在開鏡頭。');
    try {
      const [cam, find] = await Promise.all([openCamera(facing), loadFinder()]);
      if (mine !== ticket) return closeCamera(cam);
      video = cam;
      watch = find && createWatcher(find);
      steady = 0;
      seen = null;
      passed = false;
      setMode('camera');
      view = cameraView();
      root.dataset.mood = 'still';
      curtain(true);
      lookIn = 1.6; // 這句先讓人看完，再開始指揮
      sign(watch ? '架遠一點拍，臉才不會變形。' : '對準框，自己按「拍」。', 'plain', true);
    } catch (error) {
      if (mine === ticket) refuse(cameraTrouble(error));
    }
  }
  function stopCamera(): void {
    if (video) closeCamera(video);
    video = null;
    count.textContent = '';
  }
  function watchCamera(dt: number): void {
    if (!video || !watch) return;
    lookIn -= dt;
    if (lookIn <= 0) {
      lookIn = 0.12;
      seen = watch(video);
      const tip = coach(seen, video, spec, facing === 'user');
      if (tip.ok) {
        if (!passed) noise.tick();
        passed = true;
      } else {
        passed = false;
        steady = 0;
        count.textContent = '';
      }
      sign(tip.say, tip.ok ? 'ok' : 'plain');
    }
    if (!passed) return;
    const before = steady;
    steady += dt;
    // 先穩住 0.8 秒，再數三下
    const left = Math.ceil((3.2 - steady) / 0.8);
    if (steady > 0.8 && left !== Math.ceil((3.2 - before) / 0.8) && left > 0) {
      count.textContent = String(left);
      noise.beep(left === 1);
    }
    if (steady > 3.2) snap();
  }
  function snap(): void {
    if (!video?.videoWidth) return;
    const shot = canvasOf(video.videoWidth, video.videoHeight);
    shot.getContext('2d')!.drawImage(video, 0, 0); // 存的是別人看到的你，不是鏡子裡的
    const mine = ++ticket;
    shoot();
    stopCamera();
    void study(shot, shot.width, shot.height, '亭子拍的').then((next) => {
      if (mine === ticket) receive(next);
    });
  }

  /* ---------- 存檔 ---------- */
  function nudge(): void {
    sign('這張是示範的。先放你的照片。', 'bad', true);
    noise.rejected();
    for (const b of $$('[data-do=pick]')) {
      b.classList.remove('nudge');
      void b.offsetWidth;
      b.classList.add('nudge');
    }
  }
  async function makeFile(what: 'sheet' | 'single'): Promise<File> {
    const p = photo!;
    const shot = { image: p.full, view: scaleView(view, p.up) };
    let canvas: HTMLCanvasElement;
    let dpi = DPI;
    if (what === 'sheet') {
      const out = sheetPixels(paper);
      canvas = canvasOf(out.w, out.h);
      const cell = renderPhoto(shot, spec, Math.round(px(sheet.w)), Math.round(px(sheet.h)));
      drawSheet(canvas.getContext('2d')!, sheet, cell, out.w / paper.w);
    } else {
      // 不放大：原圖有多少像素就給多少，最多 600 DPI
      dpi = Math.round(Math.min(600, shot.view.perMm * 25.4));
      canvas = renderPhoto(shot, spec, px(spec.w, dpi), px(spec.h, dpi));
    }
    const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('存不出圖檔'))), 'image/jpeg', 0.95));
    const bytes = setJpegDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
    const name = what === 'sheet' ? `證件照_${spec.name}_${paper.id === 'a4' ? 'A4' : '4x6'}_${sheet.cells.length}張.jpg` : `證件照_${spec.name}_單張.jpg`;
    return new File([bytes as BlobPart], name, { type: 'image/jpeg' });
  }
  async function save(what: 'sheet' | 'single'): Promise<void> {
    if (mode !== 'photo' || !photo) return nudge();
    let file: File;
    try {
      file = await makeFile(what);
    } catch {
      return sign('存不出來，記憶體可能不夠。換一張小一點的照片。', 'bad', true);
    }
    // iPhone 直接下載會掉進「檔案」，用分享面板才能存進相簿、再傳給印相機
    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        if ((error as DOMException).name === 'AbortError') return;
        download(file, file.name);
      }
    } else download(file, file.name);
    noise.pull();
    if (what === 'sheet' && !calm) {
      moving?.cancel();
      const off = sheetBox.animate([{ transform: 'none' }, { transform: narrow.matches ? 'translateY(30%) rotate(3deg)' : 'translate(30%, 6%) rotate(4deg)', opacity: 0 }], { duration: 320, easing: 'ease-in' });
      moving = off;
      off.onfinish = () => print(0.8);
    }
    sign(what === 'sheet' ? '存好了。印出來先量那把尺。' : '單張存好了。', 'ok', true);
  }

  /* ---------- 畫 ---------- */
  function layout(): void {
    const box = stage.getBoundingClientRect();
    const dpr = Math.min(3, devicePixelRatio || 1);
    size = { w: box.width, h: box.height, dpr };
    finder.width = Math.round(box.width * dpr);
    finder.height = Math.round(box.height * dpr);
    const css = getComputedStyle(stage);
    const n = (name: string) => parseFloat(css.getPropertyValue(name)) || 0;
    frame = frameFor(spec, size.w, size.h, n('--left'), n('--right'), n('--pad'));
    stage.style.setProperty('--squash', String((n('--left') * 0.74) / size.w));
    // 4×6 和 ibon 用同一個比例尺，看得出 ibon 比較小張；A4 太大才縮
    const room = tray.getBoundingClientRect();
    const lab = paperById('lab');
    const k = Math.min(room.width / Math.max(lab.w, paper.w), room.height / Math.max(lab.h, paper.h));
    sheetBox.style.width = `${paper.w * k}px`;
    sheetBox.style.height = `${paper.h * k}px`;
    paperCanvas.width = Math.round(paper.w * k * dpr);
    paperCanvas.height = Math.round(paper.h * k * dpr);
    dirty = sheetDirty = true;
  }
  function drawPaper(): void {
    sheetDirty = false;
    const k = paperCanvas.width / paper.w;
    const shot = mode === 'photo' && photo ? { image: photo.proxy, view } : { image: still, view: fitHead(sitterHead(STILL), spec, SITTER) };
    drawSheet(paperCanvas.getContext('2d')!, sheet, renderPhoto(shot, spec, sheet.w * k, sheet.h * k), k);
  }
  function placeTabs(head: Head | null, view: View): void {
    if (!head) return;
    for (const [name, at] of [['crown', crown(head)], ['chin', chin(head)]] as const) {
      const y = frame.y + toPhoto(view, spec, at).y * frame.k;
      tabs[name].style.transform = `translate(${frame.x + frame.w + 48}px, ${Math.min(size.h - 22, Math.max(22, y))}px)`;
    }
    const m = measure(head, view, spec);
    tabs.crown.setAttribute('aria-valuenow', m.top.toFixed(1));
    tabs.crown.setAttribute('aria-valuetext', `離上緣 ${(m.top / 10).toFixed(1)} 公分`);
    tabs.chin.setAttribute('aria-valuenow', m.head.toFixed(1));
    tabs.chin.setAttribute('aria-valuetext', `頭長 ${(m.head / 10).toFixed(1)} 公分`);
  }

  const loop = createLoop({
    element: root,
    update(dt) {
      advance(dt);
      if (mode === 'demo') {
        moveActor(dt);
        dirty = true;
      }
      if (mode === 'camera') {
        watchCamera(dt);
        dirty = true;
      }
      if (gliding) {
        gliding.t = Math.min(1, gliding.t + dt / gliding.seconds);
        const { from, to } = gliding;
        const e = ease.inOutCubic(gliding.t);
        view = { x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), perMm: from.perMm * (to.perMm / from.perMm) ** e, turn: lerp(from.turn, to.turn, e) };
        if (gliding.t === 1) gliding = null;
        dirty = sheetDirty = true;
        if (!gliding && !busyFlow) judge();
      }
      const to = (now: number, goal: number, rate: number) => {
        if (Math.abs(goal - now) < 0.004) return goal;
        dirty = true;
        return damp(now, goal, rate, dt);
      };
      good = to(good, passed ? 1 : 0, 16);
      guide = to(guide, mode === 'camera' ? 0.9 : 0, 10);
      tape = to(tape, mode === 'camera' ? 0 : 1, 10);
    },
    render() {
      if (dirty) {
        dirty = false;
        let image: CanvasImageSource | null = null;
        let at = view;
        let shown = head;
        if (mode === 'demo') {
          const pen = live.getContext('2d')!;
          pen.setTransform(0.75, 0, 0, 0.75, 0, 0);
          drawSitter(pen, actor.pose);
          image = live;
          at = scaleView(gliding ? view : goalView(), 0.75);
          const h = sitterHead(actor.pose);
          shown = { ...h, x: h.x * 0.75, y: h.y * 0.75, length: h.length * 0.75 };
        } else if (mode === 'camera') {
          image = video;
          shown = seen;
        }
        else image = photo?.proxy ?? null;
        g.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
        drawFinder(g, size.w, size.h, frame, spec, { image, view: at, head: shown, good, guide, tape, mirror: mode === 'camera' && facing === 'user' });
        if (mode !== 'camera') placeTabs(shown, at);
      }
      if (sheetDirty && printed && mode === 'photo') drawPaper();
    },
  });

  /* ---------- 手：拖、捏、滾輪、鍵盤 ---------- */
  const fingers = new Map<number, Point>();
  const spot = (e: { clientX: number; clientY: number }): Point => {
    const box = stage.getBoundingClientRect();
    return { x: (e.clientX - box.left - frame.x) / frame.k, y: (e.clientY - box.top - frame.y) / frame.k };
  };
  /** 照片上 from 這一點移到 to，順便以它為中心放大、轉 */
  function adjust(from: Point, to: Point, zoom = 1, turn = 0): void {
    gliding = null;
    const pinned = toImage(view, spec, from);
    const whole = cover(spec, photo!).perMm;
    const perMm = Math.min(whole * 2, Math.max(whole * 0.05, view.perMm / zoom));
    view = { ...view, perMm, turn: view.turn - turn };
    const now = toImage(view, spec, to);
    view = { ...view, x: view.x + pinned.x - now.x, y: view.y + pinned.y - now.y };
    if (!known()) {
      head = guessHead(view);
      placed = true;
    }
    dirty = sheetDirty = true;
    judge();
  }
  const middle = (): Point => ({ x: spec.w / 2, y: spec.h / 2 });

  stage.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('button')) return;
    if (mode === 'demo') return poke();
    if (mode !== 'photo' || busyFlow || e.button !== 0) return;
    stage.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, spot(e));
    stage.classList.add('held');
  });
  stage.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const now = spot(e);
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    if (!other) adjust(was, now);
    else {
      const [a, b] = [{ x: was.x - other.x, y: was.y - other.y }, { x: now.x - other.x, y: now.y - other.y }];
      const [la, lb] = [Math.hypot(a.x, a.y), Math.hypot(b.x, b.y)];
      const mid = (p: Point) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
      let turn = Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x);
      if (Math.abs(turn) > Math.PI) turn -= Math.sign(turn) * Math.PI * 2;
      if (la > 1 && lb > 1) adjust(mid(was), mid(now), lb / la, turn);
    }
    fingers.set(e.pointerId, now);
  });
  const release = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    stage.classList.remove('held');
    if (placed && !printed) print();
    announce(signText.textContent ?? '');
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  stage.addEventListener(
    'wheel',
    (e) => {
      if (mode !== 'photo' || busyFlow) return;
      e.preventDefault();
      const at = spot(e);
      adjust(at, at, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
    },
    { passive: false },
  );
  stage.addEventListener('keydown', (e) => {
    if (mode !== 'photo' || busyFlow || e.target !== stage || e.metaKey || e.ctrlKey || e.altKey) return;
    const d = e.shiftKey ? 2 : 0.5;
    const from = middle();
    const moves: Record<string, () => void> = {
      ArrowLeft: () => adjust(from, { x: from.x - d, y: from.y }),
      ArrowRight: () => adjust(from, { x: from.x + d, y: from.y }),
      ArrowUp: () => adjust(from, { x: from.x, y: from.y - d }),
      ArrowDown: () => adjust(from, { x: from.x, y: from.y + d }),
      '+': () => deeds.bigger(),
      '=': () => deeds.bigger(),
      '-': () => deeds.smaller(),
      '[': () => deeds.left(),
      ']': () => deeds.right(),
    };
    if (!moves[e.key]) return;
    e.preventDefault();
    moves[e.key]();
  });

  /* 頭頂、下巴的標籤：線是對的，剩下亭子自己算 */
  let refitSoon = 0;
  function moveMark(mark: 'crown' | 'chin', mm: number): void {
    if (!head) return;
    const d = mm * view.perMm * (mark === 'crown' ? -1 : 1);
    const length = Math.max(head.length * 0.3, head.length + d);
    const shift = ((length - head.length) / 2) * (mark === 'crown' ? -1 : 1);
    head = { ...head, length, x: head.x - Math.sin(head.tilt) * shift, y: head.y + Math.cos(head.tilt) * shift };
    touched = true;
    dirty = true;
    judge();
  }
  function settle(): void {
    if (mode !== 'photo') return;
    glide(goalView(), 0.45);
    noise.tick();
    if (!printed) print();
  }
  for (const mark of ['crown', 'chin'] as const) {
    const tab = tabs[mark];
    let lastY: number | null = null;
    tab.addEventListener('pointerdown', (e) => {
      if (busyFlow) return;
      tab.setPointerCapture(e.pointerId);
      lastY = e.clientY;
      clearTimeout(refitSoon);
      gliding = null;
      noise.knob();
    });
    tab.addEventListener('pointermove', (e) => {
      if (lastY === null) return;
      const mm = (e.clientY - lastY) / frame.k;
      moveMark(mark, mm);
      lastY = e.clientY;
    });
    const drop = () => {
      if (lastY === null) return;
      lastY = null;
      settle();
    };
    tab.addEventListener('pointerup', drop);
    tab.addEventListener('pointercancel', drop);
    tab.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowUp' ? -0.5 : e.key === 'ArrowDown' ? 0.5 : 0;
      if (!step || busyFlow) return;
      e.preventDefault();
      moveMark(mark, step);
      clearTimeout(refitSoon);
      refitSoon = window.setTimeout(settle, 700);
    });
  }

  function poke(): void {
    if (busyFlow && !printed) return;
    act({ lid: 0, brow: 1, near: 0.94, lookX: 0, lookY: -0.3 });
    actor.speed.dy -= 2.4;
    tuft.kick(9);
    noise.knob();
    setTimeout(() => mode === 'demo' && act({}), 700);
  }

  /* ---------- 按鈕 ---------- */
  const step = (by: number) => {
    const now = saved.measured[paper.id] ?? RULER;
    const next = Math.min(MEASURED[1], Math.max(MEASURED[0], Math.round(now + by)));
    saved.measured[paper.id] = next;
    keep();
    sheet = layoutSheet(spec, paper, next);
    describe();
    layout();
    if (printed) drawPaper();
    judge();
    noise.knob();
  };
  const zoomBy = (k: number) => mode === 'photo' && !busyFlow && (noise.knob(), adjust(middle(), middle(), k));
  const turnBy = (deg: number) => mode === 'photo' && !busyFlow && (noise.knob(), adjust(middle(), middle(), 1, (deg * Math.PI) / 180));
  let intake: Intake;
  const deeds = {
    pick: () => intake.pick(),
    camera: () => (mode === 'camera' ? snap() : void startCamera()),
    flip: () => {
      facing = facing === 'user' ? 'environment' : 'user';
      void startCamera();
    },
    refit: () => {
      noise.knob();
      glide(goalView(), 0.45);
    },
    save: () => void save('sheet'),
    single: () => void save('single'),
    less: () => step(-1),
    more: () => step(1),
    bigger: () => zoomBy(1.03),
    smaller: () => zoomBy(1 / 1.03),
    left: () => turnBy(-1),
    right: () => turnBy(1),
  };
  root.addEventListener('click', (e) => {
    const what = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
    if (what) deeds[what as keyof typeof deeds]();
  });
  /* 按著不放就一直走 */
  let holding = 0;
  root.addEventListener('pointerdown', (e) => {
    const what = (e.target as Element).closest<HTMLElement>('.knobs [data-do]')?.dataset.do as keyof typeof deeds | undefined;
    if (!what) return;
    holding = window.setTimeout(function again() {
      deeds[what]();
      holding = window.setTimeout(again, 70);
    }, 420);
  });
  for (const end of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(end, () => clearTimeout(holding));

  /* ---------- 用途與相紙 ---------- */
  const select = $<HTMLSelectElement>('.who-small select');
  const wide = $<HTMLInputElement>('[data-size=w]');
  const tall = $<HTMLInputElement>('[data-size=h]');
  function choose(id: string): void {
    saved.spec = id;
    keep();
    for (const r of $$<HTMLInputElement>('[name=idp-spec]')) r.checked = r.value === id;
    select.value = id;
    noise.knob();
    useSpec(id === 'custom' ? customSpec(saved.custom.w, saved.custom.h) : specById(id));
  }
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t === (select as unknown)) choose(t.value);
    else if (t.name === 'idp-spec') choose(t.value);
    else if (t.name === 'idp-paper') {
      saved.paper = t.value as Paper['id'];
      keep();
      noise.knob();
      usePaper(paperById(t.value));
    }
  });
  for (const field of [wide, tall]) {
    field.addEventListener('input', () => {
      const [w, h] = [Number(wide.value) * 10, Number(tall.value) * 10];
      if (!(w >= 15 && w <= 90 && h >= 15 && h <= 90)) return;
      saved.custom = { w, h };
      keep();
      useSpec(customSpec(w, h));
    });
  }

  function describe(): void {
    const custom = spec.id === 'custom';
    $('.size').hidden = custom;
    $('.custom').hidden = !custom;
    $('.size b').textContent = cmText(spec);
    const facts = [
      spec.head ? `頭 ${spec.head.map((n) => +(n / 10).toFixed(2)).join('–')} 公分` : '',
      spec.months ? (spec.months >= 24 ? `${spec.months / 12} 年內拍的` : `${spec.months} 個月內拍的`) : '',
      spec.mind,
    ].filter(Boolean);
    const more = $('.more');
    more.replaceChildren(document.createTextNode(`${facts.join('、')}。${spec.loose ?? ''} `));
    if (spec.source.url) {
      const a = document.createElement('a');
      a.href = spec.source.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `${spec.source.short}寫的`;
      more.append(a);
    }

    $('.many b').textContent = String(sheet.cells.length);
    const notes: Record<Paper['id'], string> = {
      lab: '選 4×6、光面相紙。價錢看機台。',
      ibon: `一張 ${paper.price} 元，雷射印的厚紙。`,
      a4: '要買相片紙。列印時選「實際大小」，不要選「符合紙張」。',
    };
    const warn = paper.id === 'ibon' ? (spec.glossy ? '官網寫明不能辦護照這類證件。' : '先問收件的人收不收。') : paper.id === 'a4' && spec.glossy ? '家裡印的光面不一定過。' : '';
    const note = $('.note');
    note.replaceChildren(document.createTextNode(notes[paper.id]));
    if (paper.source) {
      const a = document.createElement('a');
      a.href = paper.source.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = '2026-12-24 查的';
      note.append(a);
    }
    if (warn) {
      const b = document.createElement('b');
      b.textContent = warn;
      b.dataset.hard = String(paper.id === 'ibon' && !!spec.glossy);
      note.append(b);
    }

    const mm = saved.measured[paper.id] ?? RULER;
    $('.fix output').textContent = (mm / 10).toFixed(1);
    $('.fixed-by').textContent = mm === RULER ? '剛好 10 就是準的。' : `下一張先${mm < RULER ? '放大' : '縮小'} ${Math.abs((RULER / mm - 1) * 100).toFixed(1)}% 就準了。`;
    const out = sheetPixels(paper);
    paperCanvas.setAttribute('aria-label', `排好的相紙：${spec.name}${sheet.cells.length} 張，${out.w}×${out.h} 像素`);
  }

  /* ---------- 開門 ---------- */
  for (const r of $$<HTMLInputElement>('[name=idp-spec]')) r.checked = r.value === spec.id;
  for (const r of $$<HTMLInputElement>('[name=idp-paper]')) r.checked = r.value === paper.id;
  select.value = spec.id;
  wide.value = String(saved.custom.w / 10);
  tall.value = String(saved.custom.h / 10);
  mountMuteButton($<HTMLButtonElement>('.mute'));
  describe();
  setMode('demo');
  layout();
  view = goalView();
  const watchSize = new ResizeObserver(() => {
    layout();
    if (printed) drawPaper();
  });
  for (const box of [stage, tray]) watchSize.observe(box);
  document.fonts?.ready.then(() => printed && drawPaper());
  intake = createIntake({
    tool: 'id-photo',
    accept: ACCEPT,
    onFiles: ([file]) => void take(file),
    onReject: () => refuse('這不是照片。JPG、PNG、HEIC、TIFF 都可以。'),
    onDrag: (hover) => {
      const over = !!hover && !hover.text;
      if (over === (root.dataset.drop === 'yes')) return;
      root.dataset.drop = over ? 'yes' : 'no';
      if (over) sign('放手，進來坐。', 'ok');
      else if (mode === 'photo') judge();
    },
  });
  window.addEventListener('pagehide', stopCamera);
  run(demo());
  loop.start();
  debug({
    loop,
    take,
    choose,
    makeFile,
    state: () => ({ mode, spec, paper, sheet, head, view, verdicts, photo, sign: signText.textContent }),
  });
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}
const zero = (): Pose => Object.fromEntries(Object.keys(STILL).map((k) => [k, 0])) as unknown as Pose;
