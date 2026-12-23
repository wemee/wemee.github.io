import { afterEach, expect, it } from 'vitest';
import { debug } from './debug';

afterEach(() => {
  history.replaceState(null, '', '/');
  delete window.__work;
});

it('只有網址帶 ?debug 才掛到 window.__work', () => {
  const work = { win() {} };
  expect(debug(work)).toBe(false);
  expect(window.__work).toBeUndefined();
  history.replaceState(null, '', '/game/?seed=1&debug');
  expect(debug(work)).toBe(true);
  expect(window.__work).toBe(work);
});
