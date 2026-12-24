import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accepts, copy, copyButton, createIntake, fileName, formatBytes, type Hover, type Intake } from '.';

const file = (name: string, type = '') => new File(['x'], name, { type });

/** jsdom 沒有 DataTransfer，照規格做一個夠用的 */
function transfer(files: File[], text = '') {
  return {
    files,
    types: [...(files.length ? ['Files'] : []), ...(text ? ['text/plain'] : [])],
    items: files.map((f) => ({ kind: 'file', type: f.type })),
    getData: (type: string) => (type === 'text/plain' ? text : ''),
    dropEffect: '',
  };
}
function fire(type: string, target: EventTarget, data: object, extra = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, type === 'paste' ? { clipboardData: data } : { dataTransfer: data, clientX: 5, clientY: 6 }, extra);
  target.dispatchEvent(event);
  return event;
}

describe('accepts', () => {
  it('副檔名或 MIME 有一個符合就算', () => {
    const rule = 'image/*, .heic,text/plain';
    expect(accepts(file('IMG.HEIC'), rule)).toBe(true);
    expect(accepts(file('a.png', 'image/png'), rule)).toBe(true);
    expect(accepts(file('a.txt', 'text/plain'), rule)).toBe(true);
    expect(accepts(file('a.pdf', 'application/pdf'), rule)).toBe(false);
    expect(accepts(file('a.pdf'), undefined)).toBe(true);
  });
});

describe('createIntake', () => {
  let intake: Intake;
  const got: [string, unknown][] = [];
  const hovers: (Hover | null)[] = [];
  const options = {
    accept: 'image/*',
    onFiles: (files: File[], from: string) => got.push([from, files.map((f) => f.name)]),
    onText: (text: string, from: string) => got.push([`${from} 文字`, text]),
    onReject: (files: File[], some: boolean) => got.push([some ? '跳過' : '拒絕', files.map((f) => f.name)]),
    onDrag: (h: Hover | null) => hovers.push(h),
  };
  beforeEach(() => {
    document.body.innerHTML = '<div id="zone"><p>放</p></div><input id="name"><div id="other"></div>';
    got.length = hovers.length = 0;
  });
  afterEach(() => intake.destroy());

  const png = file('a.png', 'image/png');
  const png2 = file('b.png', 'image/png');

  it('拖放：預設只拿第一個，multiple 全拿，不收的不混進來，但會說一聲', () => {
    intake = createIntake(options);
    fire('drop', document.body, transfer([png, png2]));
    intake.destroy();
    intake = createIntake({ ...options, multiple: true });
    fire('drop', document.body, transfer([png, file('x.pdf'), png2]));
    fire('drop', document.body, transfer([file('x.pdf')]));
    expect(got).toEqual([['drop', ['a.png']], ['drop', ['a.png', 'b.png']], ['跳過', ['x.pdf']], ['拒絕', ['x.pdf']]]);
  });

  it('掉在放置區外面：不收，但也不讓瀏覽器把它打開', () => {
    intake = createIntake({ ...options, zone: document.querySelector<HTMLElement>('#zone')! });
    const event = fire('drop', document.querySelector('#other')!, transfer([png]));
    expect(event.defaultPrevented).toBe(true);
    expect(got).toEqual([]);
    fire('drop', document.querySelector('#zone p')!, transfer([png]));
    expect(got).toEqual([['drop', ['a.png']]]);
  });

  it('dragenter 也要擋：游標剛換到新元素就放手，瀏覽器只看這一個', () => {
    intake = createIntake({ ...options, zone: document.querySelector<HTMLElement>('#zone')! });
    expect(fire('dragenter', document.querySelector('#zone p')!, transfer([png])).defaultPrevented).toBe(true);
    expect(hovers).toHaveLength(1);
    // 放置區外面：不收，但檔案還是不能掉下去被瀏覽器打開
    expect(fire('dragenter', document.querySelector('#other')!, transfer([png])).defaultPrevented).toBe(true);
    expect(hovers.at(-1)).toBeNull();
    // 不要的東西（這裡沒接文字）就不擋，瀏覽器該怎樣就怎樣
    intake.destroy();
    intake = createIntake({ onFiles: options.onFiles });
    expect(fire('dragenter', document.body, transfer([], '哈囉')).defaultPrevented).toBe(false);
  });

  it('放手的位置和最後一次 dragover 不同時，先回報新位置再交檔案', () => {
    const order: unknown[] = [];
    intake = createIntake({ onFiles: () => order.push('檔案'), onDrag: (h) => order.push(h && h.x) });
    fire('dragover', document.body, transfer([png]), { clientX: 10 });
    fire('drop', document.body, transfer([png]), { clientX: 90 });
    expect(order).toEqual([10, 90, '檔案', null]);
  });

  it('拖曳結束瀏覽器卻沒說：滑鼠一動就當作離開，不會卡在拖曳中', () => {
    intake = createIntake(options);
    fire('dragover', document.body, transfer([png]));
    fire('pointermove', document.body, transfer([]));
    fire('pointermove', document.body, transfer([]));
    expect(hovers).toHaveLength(2);
    expect(hovers[1]).toBeNull();
  });

  it('Safari 放手前不給 items：還是檔案，不能當成文字', () => {
    intake = createIntake(options);
    fire('dragover', document.body, { ...transfer([png]), items: [] });
    expect(hovers[0]).toMatchObject({ types: [], text: false });
  });

  it('拖在上面會回報種類與位置，離開視窗給 null，在裡面換元素不算離開', () => {
    intake = createIntake(options);
    fire('dragover', document.body, transfer([png]));
    fire('dragleave', document.body, transfer([]), { relatedTarget: document.querySelector('#zone') });
    fire('dragleave', document.body, transfer([]), { relatedTarget: null });
    expect(hovers).toEqual([{ types: ['image/png'], text: false, x: 5, y: 6 }, null]);
  });

  it('貼上：圖片哪裡都收；文字只有不在輸入框裡才收', () => {
    intake = createIntake(options);
    const input = document.querySelector('#name')!;
    expect(fire('paste', input, transfer([], '哈囉')).defaultPrevented).toBe(false);
    fire('paste', input, transfer([png]));
    fire('paste', document.body, transfer([], '哈囉'));
    expect(got).toEqual([['paste', ['a.png']], ['paste 文字', '哈囉']]);
  });

  it('destroy 之後什麼都不收', () => {
    intake = createIntake(options);
    intake.destroy();
    fire('drop', document.body, transfer([png]));
    fire('paste', document.body, transfer([png]));
    expect(got).toEqual([]);
  });
});

describe('fileName', () => {
  it('副檔名跟著真正的格式走', () => {
    expect(fileName('IMG_2041.HEIC', { type: 'image/jpeg' }, '-small')).toBe('IMG_2041-small.jpg');
    expect(fileName('照片.webp', { type: 'image/png' })).toBe('照片.png'); // Safari 說好給 WebP 卻給 PNG
    expect(fileName('a.jpeg', { type: 'image/jpeg' })).toBe('a.jpeg');
    expect(fileName('v1.2 截圖', { type: 'image/png' })).toBe('v1.2 截圖.png');
    expect(fileName('.env', { type: 'application/x-unknown' })).toBe('.env');
    expect(fileName('資料.csv', { type: 'text/csv;charset=utf-8' })).toBe('資料.csv');
  });
});

describe('formatBytes', () => {
  it.each([[0, '0 B'], [999, '999 B'], [1000, '1 KB'], [312_400, '312 KB'], [999_499, '999 KB'], [999_500, '1.0 MB'], [4_800_000, '4.8 MB'], [123_000_000, '123 MB'], [1_200_000_000, '1.2 GB']])('%d → %s', (n, text) => {
    expect(formatBytes(n)).toBe(text);
  });
});

describe('copy', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('有 Clipboard API 就用；被擋時文字改走老方法；兩個都不行才回 false', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await copy('甲')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('甲');

    writeText.mockRejectedValue(new Error('NotAllowedError'));
    document.execCommand = vi.fn(() => true);
    expect(await copy('乙')).toBe(true);
    document.execCommand = vi.fn(() => false);
    expect(await copy('丙')).toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('copyButton 換字再換回來，連按兩下也不會把「已複製」當成原本的字', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    document.body.innerHTML = '<button><i></i><span data-copy-label>複製</span></button>';
    const button = document.querySelector('button')!;
    copyButton(button, () => 'x');
    button.click();
    await vi.advanceTimersByTimeAsync(500);
    button.click();
    await vi.advanceTimersByTimeAsync(500);
    expect(button.textContent).toBe('已複製');
    expect(button.dataset.copied).toBe('yes');
    await vi.advanceTimersByTimeAsync(2000);
    expect(button.textContent).toBe('複製');
    expect(button.dataset.copied).toBeUndefined();
    expect(button.querySelector('i')).not.toBeNull();
    vi.useRealTimers();
  });
});
