import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasToFile, share, shareCanvas, shareFile } from './share';

const writeText = vi.fn(async (_: string) => {});
const nav = (extra: object = {}) => vi.stubGlobal('navigator', { clipboard: { writeText }, ...extra });
const fail = (name: string) => () => Promise.reject(new DOMException('', name));

beforeEach(() => void vi.clearAllMocks());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('share', () => {
  const content = { text: '我活了 312 層', url: 'https://example.com/' };

  it('有系統面板就用；使用者關掉時不要偷偷複製', async () => {
    nav({ share: async () => {} });
    expect(await share(content)).toBe('shared');
    nav({ share: fail('AbortError') });
    expect(await share(content)).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('沒有面板或被擋就複製，連複製都不行才算失敗', async () => {
    nav();
    expect(await share(content)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('我活了 312 層\nhttps://example.com/');
    nav({ share: fail('NotAllowedError') });
    expect(await share(content)).toBe('copied');
    vi.stubGlobal('navigator', {});
    expect(await share(content)).toBe('failed');
  });

  it('要給的是檔案、面板又收不了：不要去複製文字，蓋掉人家剪貼簿裡的東西', async () => {
    nav({ share: async () => {}, canShare: () => false });
    expect(await share({ ...content, files: [new File(['x'], 'a.gif')] })).toBe('failed');
    expect(writeText).not.toHaveBeenCalled();
  });
});

describe('shareFile', () => {
  const gif = new File(['x'], 'fourier.gif', { type: 'image/gif' });

  it('手機開面板，使用者關掉就算了；收不了才下載，檔名照檔案自己的', async () => {
    const systemShare = vi.fn(async (_: ShareData) => {});
    nav({ share: systemShare, canShare: () => true });
    expect(await shareFile(gif, { text: 'x' })).toBe('shared');
    expect(systemShare.mock.calls[0][0].files).toEqual([gif]);
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} });
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
    nav({ share: fail('AbortError'), canShare: () => true });
    expect(await shareFile(gif, { text: 'x' })).toBe('cancelled');
    expect(saved).toEqual([]);
    nav({ share: systemShare, canShare: () => false });
    expect(await shareFile(gif, { text: 'x' })).toBe('downloaded');
    expect(saved).toEqual(['fourier.gif']);
    expect(writeText).not.toHaveBeenCalled();
  });
});

describe('shareCanvas', () => {
  const canvas = document.createElement('canvas');
  const toBlob = (type?: string) =>
    vi.spyOn(canvas, 'toBlob').mockImplementation((callback, wanted) => callback(type === '' ? null : new Blob(['x'], { type: wanted })));

  it('副檔名決定格式；轉不出來會失敗', async () => {
    toBlob();
    expect((await canvasToFile(canvas, 'a.jpg')).type).toBe('image/jpeg');
    const png = await canvasToFile(canvas);
    expect([png.name, png.type]).toEqual(['share.png', 'image/png']);
    toBlob('');
    nav();
    expect(await shareCanvas(canvas, { text: 'x' })).toBe('failed');
  });

  it('能分享檔案就分享，不能就下載', async () => {
    toBlob();
    const systemShare = vi.fn(async (_: ShareData) => {});
    nav({ share: systemShare, canShare: () => true });
    expect(await shareCanvas(canvas, { text: 'x', name: 'stairs.png' })).toBe('shared');
    expect(systemShare.mock.calls[0][0].files![0].name).toBe('stairs.png');

    nav({ share: systemShare, canShare: () => false });
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    expect(await shareCanvas(canvas, { text: 'x' })).toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);

    // 用滑鼠的裝置就算有面板也直接下載
    systemShare.mockClear();
    nav({ share: systemShare, canShare: () => true });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(await shareCanvas(canvas, { text: 'x' })).toBe('downloaded');
    expect(systemShare).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(2);
  });
});
