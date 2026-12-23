import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFullscreen, keepAwake, watchOrientation } from './fullscreen';

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="game" style="width: 300px; color: red"></div>';
  el = document.getElementById('game')!;
});
afterEach(() => void vi.unstubAllGlobals());

describe('createFullscreen', () => {
  it('不支援時（iPhone）改用固定定位填滿，離開後原本的樣式還在', async () => {
    const onChange = vi.fn();
    const full = createFullscreen(el, { onChange });
    await full.toggle();
    expect(full.active).toBe(true);
    expect([el.style.position, el.style.width]).toEqual(['fixed', '100%']);
    expect(document.documentElement.style.overflow).toBe('hidden');
    await full.toggle();
    expect(full.active).toBe(false);
    expect([el.style.position, el.style.width, el.style.color]).toEqual(['', '300px', 'red']);
    expect(document.documentElement.style.overflow).toBe('');
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('填滿時按 Esc 離開；原生被拒絕也會改用填滿', async () => {
    el.requestFullscreen = () => Promise.reject(new TypeError('不准'));
    const full = createFullscreen(el);
    await full.enter();
    expect(el.style.position).toBe('fixed');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await Promise.resolve();
    expect(full.active).toBe(false);
  });

  it('支援時用原生，不動樣式；使用者自己按 Esc 離開也會通知', async () => {
    let current: Element | null = null;
    Object.defineProperty(document, 'fullscreenElement', { get: () => current, configurable: true });
    el.requestFullscreen = async () => void (current = el);
    const onChange = vi.fn();
    const full = createFullscreen(el, { onChange });
    await full.enter();
    expect([full.active, el.style.position]).toEqual([true, '']);
    current = null;
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(onChange.mock.calls).toEqual([[true], [false]]);
    Reflect.deleteProperty(document, 'fullscreenElement');
  });
});

describe('watchOrientation', () => {
  it('先報一次現況，轉向時再報', () => {
    const query = { matches: true, change: () => {}, addEventListener: (_: string, f: () => void) => (query.change = f), removeEventListener: vi.fn() };
    const media = vi.fn(() => query);
    vi.stubGlobal('matchMedia', media);
    const show = vi.fn();
    const off = watchOrientation('landscape', show);
    expect(media).toHaveBeenCalledWith('(orientation: portrait) and (pointer: coarse)');
    query.matches = false;
    query.change();
    expect(show.mock.calls).toEqual([[true], [false]]);
    off();
    expect(query.removeEventListener).toHaveBeenCalled();
  });
});

describe('keepAwake', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('拿鎖、切回分頁重拿、放掉', async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({ release }));
    vi.stubGlobal('navigator', { wakeLock: { request } });
    const off = keepAwake();
    await settle();
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    off();
    expect(release).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('不支援或被拒絕都沒關係', async () => {
    vi.stubGlobal('navigator', {});
    keepAwake()();
    vi.stubGlobal('navigator', { wakeLock: { request: () => Promise.reject(new Error('低電量')) } });
    const off = keepAwake();
    await settle();
    off();
  });
});
