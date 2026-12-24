/** 圖片處理工廠的總機：檔案進來 → 夾 → 看 → 存。算圖都在 lib/imagelab（worker 裡），這裡只管畫面 */
import { createIntake, download, fileName, formatBytes, say } from '@/components/tools/shared';
import { createEngine } from '@/lib/imagelab/engine';
import { BLURRY, type Made, type Opened, type Recipe } from '@/lib/imagelab/core';
import { ACCEPT, FORMAT_NAME, KIND_NAME, type Format } from '@/lib/imagelab/formats';
import { FULL, croppedSize, flipped, noEdit, turned, upright, type Edit } from '@/lib/imagelab/geometry';
import { parseSize } from '@/lib/imagelab/squeeze';
import { makeZip } from '@/lib/imagelab/zip';
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { onDrag } from '@/lib/kit/input';
import { clamp, createCounter, createSpring, ease, lerp, reducedMotion } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { mountMuteButton } from '@/lib/kit/sound';
import { createBelt } from './belt';
import { createCompare } from './compare';
import { createCropper } from './crop';
import * as noise from './noises';
import { drawPress, gapAt, MAX_GAP } from './press';
import { makeSample } from './sample';

type Result = Omit<Made, 'view'>;
interface Item {
  id: string;
  file: File;
  edit: Edit;
  info?: Opened;
  opening?: Promise<Opened>;
  made?: Result;
  /** made 是照哪一套設定壓的。跟現在的設定對不上，那個檔案就不能存出去 */
  madeAs?: string;
  /** 在輸送帶上壓過、進箱子了 */
  boxed: boolean;
  error?: string;
}
/** hand：這是用手拉出來的，只有手上這張照辦（糊了就糊了）；別張沒人看著，糊了要自動縮尺寸 */
type Aim = { by: 'look' } | { by: 'bytes'; max: number; hand?: string };

const phone = matchMedia('(max-width: 820px)');
const coarse = matchMedia('(pointer: coarse)').matches;
/** 手機開太大的檔案，整個分頁會被系統關掉 */
const MAX_FILE = coarse ? 60e6 : 300e6;

const spans = (parts: string[]) => parts.map((textContent) => Object.assign(document.createElement('span'), { textContent }));

export function startLab(root: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const engine = createEngine({ pixels: coarse ? 16.7e6 : 1e8, keep: 2 });

  let items: Item[] = [];
  let current: Item | null = null;
  let demo: Item | null = null;
  let format: Format | 'auto' = 'auto';
  let edge: number | null = null;
  /** 長邊是按建議縮的，不是自己打的：玩範例時縮過，不該帶到自己的照片上 */
  let played = false;
  let aim: Aim = { by: 'look' };
  let nextId = 0;
  const batch = () => items.length > 1;

  const recipe = (item: Item, quick = false): Recipe => ({
    edit: item.edit, edge, format,
    aim: aim.by === 'look' ? { by: 'look' } : quick ? { by: 'bytes', max: aim.max, quick } : { by: 'bytes', max: aim.max, shrink: aim.hand !== item.id },
  });
  const tag = (r: Recipe) => JSON.stringify(r);
  /** 手上這份是不是現在的設定壓出來的。畫面上的數字、存、傳、裝箱都只認這個 */
  const fresh = (item: Item) => !!item.made && item.madeAs === tag(recipe(item));

  /* ---------------- 夾子 ---------------- */
  const pressBox = $('.press');
  const pressCanvas = pressBox.querySelector('canvas')!;
  const press = fitCanvas(pressCanvas, { onResize: () => (dirty = true) });
  const jaw = createSpring({ value: 1, hz: 5.5, damping: 0.62 });
  const wobble = createSpring({ value: 0, hz: 4.5, damping: 0.22 });
  const slab = document.createElement('canvas');
  slab.width = slab.height = 1;
  let dirty = true;
  let hot = false;
  let pulling = false;
  /** 有檔案懸在視窗上：夾口全開、清空，等著接 */
  let waiting = false;
  let ticks: { at: number; label: string }[] = [];
  let floorGap = 0.02;

  const gapOf = (bytes: number) => Math.sqrt(bytes / (current?.file.size || 1));
  const bytesOf = (gap: number) => gap * gap * (current?.file.size ?? 1);

  const loop = createLoop({
    element: pressCanvas,
    update(dt) {
      if (touring) tour(dt);
      const before = jaw.value;
      if (!pulling && !touring) jaw.update(dt);
      wobble.update(dt);
      if (Math.abs(jaw.value - before) > 1e-5 || Math.abs(wobble.value) > 1e-3 || Math.abs(jaw.target - jaw.value) > 1e-4) dirty = true;
    },
    render() {
      if (!dirty) return;
      dirty = false;
      press.clear();
      const made = current?.made;
      drawPress(press.ctx, press, {
        lying: phone.matches,
        gap: jaw.value,
        wobble: wobble.value,
        strain: made && !waiting ? clamp((made.damage - 1.6) / 6, 0, 1) : 0,
        photo: slab.width > 1 && !waiting ? slab : null,
        photoSize: { w: slab.width, h: slab.height },
        ticks,
        limit: made && made.limit.q < 100 ? Math.min(1, gapOf(made.limit.bytes)) : null,
        hot,
      });
    },
  });
  phone.addEventListener('change', () => { dirty = true; ruler(); });

  /** 刻度：從大到小挑好記的數字，太擠的就只剩一條線 */
  function ruler() {
    const size = current?.file.size ?? 0;
    const room = phone.matches ? Math.max(0.27, 57 / press.height) : 0.085; // 字不會跟著夾子變小
    let last = 9;
    ticks = [2e7, 1e7, 5e6, 2e6, 1e6, 5e5, 2e5, 1e5, 5e4, 2e4, 1e4, 5e3, 2e3]
      .filter((b) => b < size * 1.05)
      .map((b) => {
        const at = gapOf(b);
        const clear = last - at > room && at > (phone.matches ? 0.12 : 0.06);
        if (clear) last = at;
        return { at, label: clear ? (b >= 1e6 ? `${b / 1e6}M` : `${b / 1e3}K`) : '' };
      })
      .filter((t, i, all) => t.at > 0.03 && (t.label || !i || all[i - 1].at - t.at > room * 0.35));
    dirty = true;
  }

  function shot(bitmap: ImageBitmap) {
    const k = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
    slab.width = Math.max(1, Math.round(bitmap.width * k));
    slab.height = Math.max(1, Math.round(bitmap.height * k));
    const g = slab.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; // 透明的圖印在白紙上；不然夾扁時一片一片疊著畫，半透明的地方會出現條紋
    g.fillRect(0, 0, slab.width, slab.height);
    g.drawImage(bitmap, 0, 0, slab.width, slab.height);
    dirty = true;
  }

  let grab = 0;
  let clicked = 1;
  const pull = (gap: number) => {
    const g = clamp(gap, floorGap, MAX_GAP);
    if (gap < floorGap - 0.02) noise.stuck();
    jaw.value = jaw.target = g;
    jaw.velocity = 0;
    if (Math.abs(g - clicked) > 0.022) {
      clicked = g;
      noise.ratchet(g);
    }
    dirty = true;
    calm();
    aim = { by: 'bytes', max: Math.round(bytesOf(g)), hand: current?.id };
    words();
    void refresh(true);
  };
  onDrag(pressCanvas, {
    start(p) {
      if (!current?.info || (phone.matches && p.y > press.height * 0.74)) return false;
      takeOver();
      pulling = hot = true;
      grab = jaw.value - gapAt(p, press, phone.matches);
      clicked = jaw.value;
      pressBox.classList.add('pulled');
      dirty = true;
    },
    move: (p) => pull(gapAt(p, press, phone.matches) + grab),
    end() {
      pulling = hot = false;
      dirty = true;
      settle();
    },
  });
  pressCanvas.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && ((hot = true), (dirty = true)));
  pressCanvas.addEventListener('pointerleave', () => pulling || ((hot = false), (dirty = true)));
  let settling = 0;
  pressCanvas.addEventListener('keydown', (e) => {
    const k = { ArrowDown: 0.93, ArrowLeft: 0.93, ArrowUp: 1.08, ArrowRight: 1.08, PageDown: 0.7, PageUp: 1.4, Home: 0, End: 9 }[e.key];
    if (k === undefined || !current?.made) return;
    e.preventDefault();
    takeOver();
    const from = aim.by === 'bytes' ? aim.max : current.made.blob.size;
    pull(gapOf(Math.max(from * k, 1)));
    clearTimeout(settling);
    settling = window.setTimeout(settle, 350);
    status();
  });

  /* ---------------- 照片 ---------------- */
  const compare = createCompare($('.compare'), {
    onTouch: () => takeOver(),
    onZoom(zoom) {
      const b = $('[data-do="zoom"]');
      b.setAttribute('aria-pressed', String(zoom > 1));
      b.querySelector('span')!.textContent = zoom > 1 ? '看整張' : '放大看';
    },
  });

  /* ---------------- 數字和那句話 ---------------- */
  const nowBox = $('.now');
  const counter = createCounter(
    (text) => {
      const [n, unit] = text.split(' ');
      nowBox.querySelector('b')!.textContent = n;
      nowBox.querySelector('small')!.textContent = unit;
    },
    { ms: 520, format: (n) => formatBytes(Math.max(0, Math.round(n))) },
  );
  const fix = $<HTMLButtonElement>('.fix');
  let onFix = () => {};
  fix.addEventListener('click', () => { takeOver(); onFix(); });
  const tell = (text: string, action?: string, act?: () => void) => {
    // 一句一段，換行只斷在句號後面
    $('.say').replaceChildren(...spans(text.split(/(?<=。)/)));
    fix.hidden = !action;
    fix.textContent = action ?? '';
    onFix = act ?? (() => {});
  };

  function verdict(item: Item, made: Result) {
    if (sorry) return tell(sorry);
    const cut = item.info ? croppedSize(item.info, item.edit) : made;
    const wanted = Math.min(edge ?? Infinity, Math.max(cut.w, cut.h));
    const long = Math.max(made.w, made.h);
    const { damage: harm, better } = made;
    // 小到不成比例時，縮尺寸也救不回來，不如鬆一點
    const cure = better && better > long * 0.3
      ? { label: `縮到 ${better} px 就清楚了`, act: () => { aim = { by: 'bytes', max: made.blob.size, hand: item.id }; edge = better; played = true; changed(); } }
      : { label: '鬆回剛好看不出來', act: () => setMax(null) };
    if (made.over) {
      const e = Math.max(16, Math.round((long * 0.6) / 10) * 10);
      return tell('夾到底了，要再小只能縮尺寸。', `縮到 ${e} px`, () => { edge = e; played = true; changed(); });
    }
    if (long < wanted * 0.98) {
      return tell('尺寸也縮了，不然會糊。', '不要縮', () => { if (aim.by === 'bytes') aim = { ...aim, hand: item.id }; changed(); });
    }
    if (harm > 4.5) return tell('糊成馬賽克了。', cure.label, cure.act);
    if (harm > BLURRY) return tell('開始糊了。', cure.label, cure.act);
    if (harm > 1) return tell('放大才看得出來，一般人不會發現。');
    if (item.info?.kind === 'svg') return tell(`SVG 沒有固定大小，先畫成 ${long} px。要小一點就改長邊。`);
    if (made.blob.size > item.file.size * 1.02) {
      return tell(item.info?.kind === 'heic' ? 'HEIC 本來就很會壓，換成 JPG 會胖一點，但到哪都打得開。' : `變胖了：原檔本來就壓得很緊，再存一次 ${FORMAT_NAME[made.format]} 不會更小。`);
    }
    if (made.limit.q >= 100) return tell('顏色很少，無損存就好，一點都沒掉。');
    if (made.blob.size > made.limit.bytes * 1.12) return tell('看不出差別，還可以再緊一點。');
    tell('看不出差別。再夾下去就會糊。');
  }

  function fine(item: Item, made: Result) {
    const how = made.format === 'png' ? (made.colors ? `減到 ${made.colors} 色` : '無損') : `品質 ${made.q}`;
    const rate = made.blob.size / item.file.size;
    $('.fine').replaceChildren(...spans([`${made.w}×${made.h}`, `${FORMAT_NAME[made.format]} ${how}`, rate < 0.98 ? `剩 ${rate < 0.095 ? (rate * 100).toFixed(1) : Math.round(rate * 100)}%` : rate < 1.05 ? '跟原檔一樣大' : `原檔的 ${rate.toFixed(1)} 倍`].map((t) => `${t} `)));
  }

  function notes(item: Item) {
    const i = item.info!;
    const s = i.secrets;
    const found = [s.camera, s.when, s.gps && `拍照地點 ${s.gps.lat.toFixed(4)}, ${s.gps.lng.toFixed(4)}`].filter(Boolean);
    const lines = [
      i.animated && '會動的圖只留得下第一格。',
      i.pages > 1 && `這份 TIFF 有 ${i.pages} 頁，只處理第 1 頁。`,
      i.shrunkFrom && `原本 ${i.shrunkFrom.w}×${i.shrunkFrom.h}，${coarse ? '手機' : '瀏覽器'}一次吃不下，先縮成 ${i.w}×${i.h}。`,
      found.length && `原檔裡還寫著：${found.join('，')}。存出來的不會有這些。`,
    ].filter(Boolean) as string[];
    $('.secrets').hidden = !lines.length;
    $('.secrets').textContent = lines.join(' ');
  }

  /* ---------------- 設定那一句 ---------------- */
  const pick = $<HTMLSelectElement>('.pick select');
  const edgeInput = $<HTMLInputElement>('[data-edge]');
  const maxInput = $<HTMLInputElement>('[data-max]');
  function words() {
    const made = current?.made;
    const auto = made && format === 'auto' ? FORMAT_NAME[made.format] : null;
    pick.options[0].text = auto ? `自動（${auto}）` : '自動';
    pick.value = format;
    $('[data-format]').textContent = format === 'auto' ? auto ?? 'JPG' : FORMAT_NAME[format];
    // 還沒壓好就先寫要求的長邊；壓好了寫真的長邊（可能為了塞進上限又縮過）
    const long = made && fresh(current!) ? Math.max(made.w, made.h) : current?.info ? Math.min(edge ?? Infinity, longSide()) : null;
    if (document.activeElement !== edgeInput) edgeInput.value = long ? String(long) : '';
    if (document.activeElement !== maxInput) maxInput.value = aim.by === 'bytes' ? String(Math.max(1, Math.round(aim.max / 1000))) : '';
    maxInput.size = clamp(maxInput.value.length, 3, 7);
    $('[data-each]').textContent = batch() ? '每張小於' : '小於';
  }
  pick.addEventListener('change', () => {
    takeOver();
    format = pick.value as Format | 'auto';
    changed();
  });
  void engine.canSave('webp').then((ok) => {
    if (!ok) pick.querySelector<HTMLOptionElement>('[value=webp]')?.remove(); // Safari 不會存 WebP，選了只會默默給 PNG
  });

  /** 手上這張裁好之後、還沒縮的長邊 */
  function longSide() {
    const s = current?.info && croppedSize(current.info, current.edit);
    return s ? Math.max(s.w, s.h) : 0;
  }
  const setEdge = (px: number | null) => {
    const long = longSide();
    played = false;
    edge = px && px < long ? Math.max(16, Math.round(px)) : null;
    if (px && long && px > long && !batch()) say('不放大：放大不會變清楚，只會變胖');
    changed();
  };
  const setMax = (bytes: number | null) => {
    aim = bytes ? { by: 'bytes', max: bytes } : { by: 'look' };
    changed();
  };
  const field = (input: HTMLInputElement, box: HTMLElement, options: () => [string, () => void][], commit: (text: string) => void) => {
    let typed = false;
    let pause = 0;
    const done = () => {
      clearTimeout(pause);
      if (typed) commit(input.value);
      typed = false;
    };
    input.addEventListener('focus', () => {
      takeOver();
      typed = false;
      input.select();
      box.replaceChildren(
        ...options().map(([label, act]) => {
          const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label });
          b.addEventListener('pointerdown', (e) => e.preventDefault()); // 不搶焦點，不然還沒點到選單就收起來了
          b.addEventListener('click', () => { typed = false; input.blur(); act(); });
          return b;
        }),
      );
      box.classList.add('open');
    });
    input.addEventListener('input', () => {
      typed = true;
      clearTimeout(pause);
      pause = window.setTimeout(done, 700); // 打完停一下就開始夾，不用按 Enter
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { typed = false; input.blur(); } });
    input.addEventListener('blur', (e) => {
      if (box.contains(e.relatedTarget as Node)) return;
      box.classList.remove('open');
      done();
      words();
    });
    box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget as Node) && e.relatedTarget !== input) box.classList.remove('open'); });
  };
  field(
    edgeInput,
    $('[data-for=edge]'),
    () => {
      const long = longSide();
      const list = [Math.round(long / 2), 2048, 1600, 1080, 800, 400].filter((n, i, a) => n < long && a.indexOf(n) === i);
      return [[`原本 ${long || ''}`, () => setEdge(null)], ...list.map((n, i): [string, () => void] => [i || long < 2 ? String(n) : `一半 ${n}`, () => setEdge(n)])];
    },
    (text) => setEdge(parseInt(text.normalize('NFKC').replace(/\D/g, ''), 10) || null),
  );
  field(
    maxInput,
    $('[data-for=max]'),
    () => [
      ['看不出差別就好', () => setMax(null)],
      ...([1e5, 2e5, 5e5, 1e6, 2e6].map((b) => [formatBytes(b).replace('1000 KB', '1 MB').replace('.0', ''), () => setMax(b)]) as [string, () => void][]),
    ],
    (text) => setMax(parseSize(text)),
  );

  /* ---------------- 壓 ---------------- */
  const ensure = async (item: Item): Promise<Opened> => {
    if (item.info && (await engine.has(item.id))) return item.info;
    item.opening ??= engine.open(item.id, item.file).finally(() => (item.opening = undefined));
    return (item.info = await item.opening);
  };
  /** 機房一次只放得下兩張，等的時候可能被別張擠掉，那就重開再做一次。要動用一張圖都從這裡走 */
  const using = async <T>(item: Item, act: () => Promise<T>): Promise<T> => {
    for (;;) {
      await ensure(item);
      try {
        return await act();
      } catch (error) {
        const gone = item !== demo && !items.includes(item);
        if (gone || (await engine.has(item.id))) throw error;
      }
    }
  };
  const make = (item: Item, r: Recipe) => using(item, () => engine.make(item.id, r));
  const viewOf = (item: Item, whole = false) => using(item, () => engine.view(item.id, item.edit, whole));

  let job: Promise<void> | null = null;
  let wanted: 'quick' | 'full' | null = null;
  let harmBefore = 0;
  /** 壓手上這張。只留最新的要求：手指已經走遠了，中間那幾格不用算。全部算完才 resolve */
  function refresh(quick = false): Promise<void> {
    wanted = quick ? 'quick' : 'full';
    status();
    return (job ??= Promise.resolve().then(work));
  }
  async function work() {
    while (wanted) {
      const item = current;
      const quick = wanted === 'quick';
      wanted = null;
      if (!item) break;
      try {
        const r = recipe(item, quick);
        const made = await make(item, r);
        if (item !== current || (!quick && tag(r) !== tag(recipe(item)))) { made.view.close(); continue; }
        show(item, made, tag(r), quick);
      } catch (error) {
        if (item === current) fail(item, error);
      }
    }
    job = null;
  }

  let slow = 0;
  /** 設定改了、新的還沒壓好：舊的數字和評語都不算數，要看得出來。很快就好的不用閃一下 */
  function status() {
    const busy = !!current && !current.error && !touring && !pulling && !settling && !fresh(current);
    if (busy && !slow) {
      slow = window.setTimeout(() => {
        root.classList.add('pending');
        if (!sorry) tell('正在夾，等一下。');
        $('.fine').textContent = '';
      }, 140);
    } else if (!busy) {
      clearTimeout(slow);
      slow = 0;
      root.classList.remove('pending');
    }
  }
  /** 存、傳、裝箱都從這裡拿檔案：手上這份是舊設定壓的，就等新的。打不開的回傳 null */
  async function latest(item: Item): Promise<Result | null> {
    const typing = document.activeElement;
    if (typing instanceof HTMLInputElement && root.contains(typing)) typing.blur(); // iPhone 點按鈕不會離開輸入框，打的數字要在這裡收下
    if (settling) settle();
    while (items.includes(item) && !item.error && !fresh(item)) await (item === current ? refresh() : pump());
    return items.includes(item) && !item.error ? item.made! : null;
  }

  function show(item: Item, { view, ...made }: Made, as: string, quick: boolean) {
    item.made = made;
    item.madeAs = as;
    status();
    shot(view);
    if (batch()) {
      belt.thumb(item.id, slab);
      if (item.boxed) belt.size(item.id, made.blob.size);
    }
    compare.after(view);
    floorGap = clamp(gapOf(made.floor), 0.02, 0.9);
    if (!pulling && !touring) {
      const to = waiting ? MAX_GAP : Math.min(gapOf(made.blob.size), MAX_GAP);
      if (Math.abs(to - jaw.target) > 0.02) wobble.kick(2.4);
      jaw.target = to;
      if (reducedMotion()) jaw.value = to;
      counter.to(made.blob.size);
    } else counter.set(made.blob.size);
    if (made.damage > BLURRY && harmBefore <= BLURRY && (pulling || touring)) {
      if (pulling) { noise.crack(); navigator.vibrate?.(12); }
      nowBox.animate([{ translate: '0 0' }, { translate: '-5px 2px' }, { translate: '4px -2px' }, { translate: '0 0' }], { duration: reducedMotion() ? 0 : 160 });
    }
    harmBefore = made.damage;
    root.classList.toggle('broken', made.damage > BLURRY);
    verdict(item, made);
    fine(item, made);
    words();
    pressCanvas.setAttribute('aria-valuenow', String(Math.min(100, Math.round((made.blob.size / item.file.size) * 100))));
    pressCanvas.setAttribute('aria-valuetext', formatBytes(made.blob.size));
    if (!quick && !touring) say(`${formatBytes(made.blob.size)}。${$('.say').textContent}`);
    mainButton();
    dirty = true;
  }

  function broken(item: Item, error: unknown) {
    const reason = (error as Error)?.message ?? '';
    // 記憶體不夠時瀏覽器給的英文訊息對使用者沒有用
    item.error = /[\u4e00-\u9fff]/.test(reason) ? reason : '這張圖處理到一半失敗了，可能太大。關掉幾個分頁再試一次。';
    if (batch()) belt.stamp({ id: item.id, name: item.file.name, before: item.file.size, error: item.error }, true, () => {});
  }
  function fail(item: Item, error: unknown) {
    if (item.error) return;
    broken(item, error);
    status();
    if (item === demo) return console.error(error);
    oops(`${item.file.name}：${item.error}`);
    if (!batch()) return remove(item.id);
    totals();
    const other = items.find((i) => !i.error);
    if (other) void open(other);
  }
  /** 壞消息。寫上去就留著，等使用者自己做了下一件事才收掉——不然背後算好的結果會馬上把它蓋掉 */
  let sorry = '';
  const oops = (text: string) => {
    tell((sorry = text));
    root.classList.add('oops');
    say(text);
  };
  const calm = () => {
    if (!sorry) return;
    sorry = '';
    root.classList.remove('oops');
    if (current && fresh(current)) verdict(current, current.made!);
  };

  /** 手放開、選單選好：認真壓一次，輸送帶上受影響的也重來 */
  function settle() {
    clearTimeout(settling);
    settling = 0;
    for (const i of items) if (!i.error && !fresh(i)) { i.boxed = false; belt.waiting(i.id); }
    void refresh().then(pump);
    totals();
  }
  function changed() {
    calm();
    words();
    settle();
  }

  /* ---------------- 開檔 ---------------- */
  async function open(item: Item) {
    current = item;
    belt.current(item.id);
    root.classList.toggle('demo', item === demo);
    $('.poster').hidden = item !== demo;
    if (item !== demo) {
      $('.was').textContent = formatBytes(item.file.size);
      counter.set(fresh(item) ? item.made!.blob.size : item.file.size);
      if (fresh(item)) {
        verdict(item, item.made!);
        fine(item, item.made!);
      }
    }
    mainButton();
    words();
    status();
    const busy = $('.busy');
    const wait = setTimeout(() => {
      busy.hidden = false;
      busy.querySelector('span')!.textContent = /\.(heic|heif|tiff?)$/i.test(item.file.name) ? '這種格式瀏覽器自己不會開，我來拆' : '打開中';
    }, 250);
    try {
      const view = await viewOf(item);
      const info = item.info!;
      if (item !== current) return view.close();
      $('.was').textContent = formatBytes(item.file.size);
      $('.compare').dataset.name = item.file.name;
      root.classList.toggle('see-through', info.alpha);
      if (item !== demo) {
        // 新的照片塞進來，夾口先全開，等壓好了才落下
        jaw.value = jaw.target = 1.04;
        jaw.velocity = 0;
      }
      shot(view);
      compare.before(view);
      compare.after(null);
      $('.poster').hidden = true;
      ruler();
      notes(item);
      harmBefore = 0;
      await refresh();
      if (item !== demo && item.made && !item.error) noise.slam();
      mainButton();
    } catch (error) {
      if (item === current) fail(item, error);
    } finally {
      clearTimeout(wait);
      busy.hidden = true;
    }
  }

  async function add(files: File[]) {
    takeOver();
    calm();
    closeCrop(false);
    const fits = files.filter((f) => f.size <= MAX_FILE && f.size > 0);
    const bad = files.find((f) => !fits.includes(f));
    if (bad) oops(bad.size ? `${bad.name} 有 ${formatBytes(bad.size)}，${coarse ? '手機' : '瀏覽器'}開不動，請換小一點的。` : `${bad.name} 是空的。`);
    if (!fits.length) return;
    if (demo) {
      void engine.drop(demo.id);
      demo = null;
      if (aim.by === 'bytes' && aim.hand) aim = { by: 'look' };
      if (played) edge = null;
    }
    const added = fits.map((file): Item => ({ id: `i${nextId++}`, file, edit: noEdit(), boxed: false }));
    const wasOne = items.length === 1;
    items.push(...added);
    for (const i of batch() ? (wasOne ? items : added) : []) belt.add({ id: i.id, name: i.file.name, before: i.file.size });
    if (wasOne && batch() && current) belt.thumb(current.id, slab);
    $('.belt').hidden = !batch();
    root.classList.toggle('batch', batch());
    totals();
    await open(added[0]);
    void pump();
  }

  function remove(id: string) {
    const at = items.findIndex((i) => i.id === id);
    if (at < 0) return;
    const [gone] = items.splice(at, 1);
    void engine.drop(gone.id);
    belt.remove(id);
    if (items.length === 1) {
      belt.remove(items[0].id);
      $('.belt').hidden = true;
      root.classList.remove('batch');
    }
    if (current === gone) {
      current = null;
      const next = items[Math.min(at, items.length - 1)];
      if (next) void open(next);
      else void backToDemo();
    }
    totals();
    words();
  }

  /* ---------------- 輸送帶 ---------------- */
  /** 手機的在第一屏那排按鈕裡（帶子有一半在畫面外），桌機的在箱子旁邊 */
  const zips = root.querySelectorAll<HTMLButtonElement>('.zip');
  const belt = createBelt($('.belt'), {
    pick: (id) => { const item = items.find((i) => i.id === id); if (item && !item.error && item !== current) { calm(); closeCrop(false); void open(item); } },
    remove: (id) => { calm(); remove(id); },
    box: () => (phone.matches ? zips[0] : $('.crate svg')),
  });
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  let line: Promise<void> | null = null;
  const undone = (i: Item) => !i.error && !(i.boxed && fresh(i));
  /** 開動輸送帶：還沒壓的、設定改過的，一張張來 */
  const pump = () => (line ??= Promise.resolve().then(run).catch((error) => { line = null; console.error(error); }));
  async function run() {
    let count = 0;
    for (let item; batch() && (item = items.find(undone)); ) {
      if (pulling) { await sleep(120); continue; }
      count++;
      belt.bring(item.id);
      const arrived = sleep(reducedMotion() ? 0 : items.length > 12 ? 120 : 320);
      if (item === current) await (fresh(item) || refresh());
      else if (!fresh(item)) {
        try {
          const r = recipe(item);
          const { view, ...made } = await make(item, r);
          if (items.includes(item)) belt.thumb(item.id, view);
          view.close();
          Object.assign(item, { made, madeAs: tag(r) });
        } catch (error) {
          if (items.includes(item)) broken(item, error);
        }
        if (item !== current) void engine.drop(item.id);
      }
      if (item.error) totals();
      if (item.error || !items.includes(item) || !fresh(item)) continue; // 壓的時候設定又改了，重來
      await arrived;
      const ms = belt.stamp({ id: item.id, name: item.file.name, before: item.file.size, after: item.made!.blob.size, over: item.made!.over }, items.length > 12, noise.stamp);
      item.boxed = true;
      totals();
      await sleep(ms);
    }
    line = null;
    if (!count || !batch()) return;
    belt.finish();
    say($('.load').textContent!.replace(/\n/g, '，'));
  }

  function totals() {
    const good = items.filter((i) => !i.error && !undone(i));
    const left = items.filter(undone).length;
    const over = good.filter((i) => i.made!.over).length;
    const before = good.reduce((s, i) => s + i.file.size, 0);
    const after = good.reduce((s, i) => s + i.made!.blob.size, 0);
    const count = `${items.length - left} / ${items.length}`;
    $('.load').innerHTML = left ? `<b>${count}</b> 張` : `<b>${good.length}</b> 張，${formatBytes(before)} → <b>${formatBytes(after)}</b>${over ? `，${over} 張壓不到那麼小` : ''}`;
    for (const b of zips) {
      b.disabled = !left && !good.length;
      b.classList.toggle('filling', left > 0);
      b.style.setProperty('--full', String(1 - left / (items.length || 1)));
      if (!labels.has(b)) b.innerHTML = `整箱<i>下載</i><span>${left ? count : good.length} 張</span>`;
    }
  }
  for (const b of zips)
    b.addEventListener('click', () =>
      hold(b, '壓完就下載', async () => {
        for (let i; (i = items.find((x) => !x.error && !fresh(x))); ) await latest(i);
        const files = items.filter((i) => !i.error).map((i) => ({ name: fileName(i.file.name, i.made!.blob), blob: i.made!.blob }));
        return files.length ? { zip: await makeZip(files), count: files.length } : null;
      }, ({ zip, count }) => {
        download(zip, `圖片 ${count} 張.zip`);
        noise.saved();
        return '下載了';
      }),
    );
  $('.clear').addEventListener('click', () => {
    for (const i of items) { void engine.drop(i.id); belt.remove(i.id); }
    items = [];
    $('.belt').hidden = true;
    root.classList.remove('batch');
    void backToDemo();
  });

  /* ---------------- 存 ---------------- */
  const go = $<HTMLButtonElement>('.main');
  const share = $<HTMLButtonElement>('.share');
  /** 按鈕上暫時換一句話。不給 text 就換回來 */
  const labels = new Map<HTMLElement, number>();
  function note(button: HTMLElement, text?: string, ms = 0) {
    clearTimeout(labels.get(button));
    labels.delete(button);
    if (text) {
      labels.set(button, ms && window.setTimeout(() => note(button), ms));
      button.textContent = text;
    } else {
      mainButton();
      totals();
    }
  }
  /** 按下去可能要等新的壓好：等的時候按鈕自己說在等什麼，再按一次不會重來。做完要說的話由 act 回傳 */
  async function hold<T>(button: HTMLButtonElement, waiting: string, job: () => Promise<T>, act: (got: T & {}) => Promise<string | void> | string) {
    if (button.ariaBusy) return;
    button.ariaBusy = 'true';
    const late = setTimeout(() => note(button, waiting), 120);
    const got = await job().catch((error) => {
      console.error(error);
      oops('存到一半失敗了，可能太大。分幾次存再試試。');
      return null;
    });
    clearTimeout(late);
    button.ariaBusy = null;
    note(button);
    const said = got && (await act(got));
    if (said) note(button, said, 1600);
  }
  const outName = (item: Item, { blob }: Result) => {
    const name = fileName(item.file.name, blob);
    // 名字一樣的話，存回同一個資料夾會分不出哪張是原檔
    return name.toLowerCase() === item.file.name.toLowerCase() ? fileName(item.file.name, blob, '-small') : name;
  };
  const canShare = coarse && !!navigator.canShare?.({ files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] });
  function mainButton() {
    const own = current && current !== demo && !current.error;
    if (!labels.has(go)) go.textContent = own ? (batch() ? '存這張' : '存起來') : '選你的圖';
    if (!labels.has(share)) share.textContent = '傳出去';
    $('.more').hidden = !own;
    $('.hint').hidden = !!own;
    share.hidden = !own || !canShare;
  }
  const intake = createIntake({
    tool: 'image-lab', accept: ACCEPT, multiple: true,
    onFiles: (files) => void add(files),
    onReject: (files) => { takeOver(); closeCrop(false); oops(`${files[0].name} 不是圖片，夾子夾不動。`); },
    onDrag: (hover) => {
      waiting = !!hover;
      root.classList.toggle('dragging', waiting);
      if (hover) { takeOver(); jaw.target = MAX_GAP; }
      else if (current?.made) jaw.target = Math.min(gapOf(current.made.blob.size), MAX_GAP);
      dirty = true;
    },
  });
  go.addEventListener('click', () => {
    const item = current;
    if (!item || item === demo || item.error) return labels.has(go) || intake.pick();
    void hold(go, '夾好就存', () => latest(item), (made) => {
      download(made.blob, outName(item, made));
      noise.saved();
      return '存好了';
    });
  });
  $('.more').addEventListener('click', intake.pick);
  share.addEventListener('click', () => {
    const item = current!;
    void hold(share, '夾好就傳', () => latest(item), async (made) => {
      try {
        await navigator.share({ files: [new File([made.blob], outName(item, made), { type: made.blob.type })] });
      } catch (error) {
        // 等太久，瀏覽器會忘了是你按的，不讓傳。自己按取消是 AbortError，不用理
        if ((error as Error).name === 'NotAllowedError') return '好了，再按一次';
      }
    });
  });

  /* ---------------- 裁、轉、翻 ---------------- */
  const cropBar = $('.crop-bar');
  const cropper = createCropper($('.crop'), (c) => {
    if (!current?.info) return;
    const s = croppedSize(current.info, { ...current.edit, crop: c });
    $('.crop-size b').textContent = `${s.w}×${s.h}`;
  });
  let beforeCrop: Edit | null = null;
  async function openCrop() {
    const item = current;
    if (!item?.info || item === demo && !item.made) return;
    if (beforeCrop) return closeCrop(true);
    beforeCrop = item.edit;
    const view = await viewOf(item, true);
    if (item !== current || beforeCrop !== item.edit) return view.close(); // 等的時候換了一張，或已經取消了
    root.classList.add('cropping');
    compare.before(view);
    compare.after(null);
    compare.line = 1;
    cropBar.hidden = $('.crop-size').hidden = false;
    $('[data-do=crop]').setAttribute('aria-pressed', 'true');
    setRatio('0');
    cropper.open(item.edit.crop, upright(item.info, item.edit.turns));
  }
  function closeCrop(keep: boolean) {
    if (!beforeCrop || !current) return;
    const crop = cropper.close();
    cropBar.hidden = $('.crop-size').hidden = true;
    $('[data-do=crop]').setAttribute('aria-pressed', 'false');
    root.classList.remove('cropping');
    compare.line = 0.5;
    current.edit = { ...beforeCrop, crop: keep ? crop : beforeCrop.crop };
    beforeCrop = null;
    void edited();
  }
  function setRatio(value: string) {
    for (const b of cropBar.querySelectorAll<HTMLElement>('[data-ratio]')) b.setAttribute('aria-pressed', String(b.dataset.ratio === value));
    const s = current?.info && upright(current.info, current.edit.turns);
    cropper.aspect(value === 'same' && s ? s.w / s.h : Number(value) || null);
  }
  cropBar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    calm();
    if (b.dataset.ratio) setRatio(b.dataset.ratio);
    else if (b.dataset.do === 'crop-done') closeCrop(true);
    else {
      cropper.open({ ...FULL }, upright(current!.info!, current!.edit.turns));
      closeCrop(true);
    }
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && beforeCrop) closeCrop(false); });

  /** 形狀變了：左邊那張也要重畫 */
  async function edited() {
    const item = current;
    if (!item) return;
    const view = await viewOf(item);
    if (item !== current) return view.close();
    compare.before(view);
    words();
    settle();
  }
  $('.tabs').addEventListener('click', (e) => {
    const what = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.do;
    if (!what || !current?.info) return;
    takeOver();
    if (what === 'zoom') return compare.toggleZoom();
    calm();
    if (what === 'crop') return void openCrop();
    if (beforeCrop) closeCrop(true);
    current.edit = what === 'turn' ? turned(current.edit) : flipped(current.edit);
    noise.ratchet(0.6);
    void edited();
  });

  mountMuteButton($<HTMLButtonElement>('.mute'));

  /* ---------------- 沒人碰的時候，自己演給你看 ---------------- */
  let touring = false;
  let clock = 0;
  let asked = 0;
  /** [秒, 夾口, 黃線]。夾口 -1 代表「這張照片的極限」 */
  const SCRIPT: [number, number, number][] = [
    [0, 1, 0.5], [0.7, 1, 0.5], [2.5, -1, 0.5], [3, -1, 0.5], [3.9, -1, 0.9], [5.4, -1, 0.1], [6.3, -1, 0.5], [6.6, -1, 0.5],
    [8.4, 0.072, 0.5], [9, 0.072, 0.5], [9.9, 0.072, 0.22], [11, 0.072, 0.5], [12.2, 1, 0.5],
  ];
  function tour(dt: number) {
    if (!demo?.made) return;
    clock = (clock + dt) % SCRIPT[SCRIPT.length - 1][0];
    const i = SCRIPT.findIndex(([t]) => t > clock);
    const [t0, g0, l0] = SCRIPT[i - 1], [t1, g1, l1] = SCRIPT[i];
    const k = ease.inOutCubic((clock - t0) / (t1 - t0));
    const limit = gapOf(demo.made.limit.bytes);
    const gap = lerp(g0 < 0 ? limit : g0, g1 < 0 ? limit : g1, k);
    compare.line = lerp(l0, l1, k);
    if (Math.abs(gap - jaw.value) > 1e-4) {
      jaw.value = jaw.target = gap;
      dirty = true;
      if (Math.abs(gap - asked) > 0.02 || gap === g1) {
        asked = gap;
        aim = { by: 'bytes', max: Math.round(bytesOf(gap)) };
        void refresh(true);
      }
    }
  }
  function takeOver() {
    if (!touring) return;
    touring = false;
    root.classList.remove('touring');
    aim = { by: 'look' };
    if (demo) void refresh();
  }
  root.addEventListener('focusin', (e) => { if ((e.target as HTMLElement).matches(':focus-visible')) takeOver(); });

  async function backToDemo() {
    edge = null;
    aim = { by: 'look' };
    current = null;
    $('.secrets').hidden = true;
    root.classList.add('demo');
    if (!sorry) tell('把夾子往緊的方向拉，看它什麼時候開始糊。');
    try {
      const item: Item = { id: 'demo', file: await makeSample(root.dataset.sample!), edit: noEdit(), boxed: false };
      if (items.length) return; // 範例還沒做好，使用者的圖已經進來了
      demo = item;
      await open(item);
      if (demo === item && !sorry && !reducedMotion() && !root.matches(':focus-within')) {
        clock = 0;
        jaw.value = 1;
        touring = true;
        root.classList.add('touring');
      }
    } catch (error) {
      console.error(error);
      mainButton(); // 範例壞了不影響正事，照樣可以選檔
    }
  }

  loop.start();
  mainButton();
  void backToDemo();
  debug({
    engine, loop, compare, add,
    get items() { return items; },
    get current() { return current; },
    get aim() { return aim; },
    get touring() { return touring; },
    get idle() { return touring || (!job && !line && !!current && (!!current.error || fresh(current)) && !(batch() && items.some(undone))); },
    takeOver, setMax, setEdge,
    kinds: KIND_NAME,
  });
}
