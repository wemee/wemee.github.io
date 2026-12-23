import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tracks } from '@/data/labTracks';
import { MATH_SECTIONS } from '@/lib/math/mathSections';
import { DOORS, doorOfPath, lessonsOf, nextDoors, workById, workByPath, works, worksByArea, worksByDoor } from './works';

const ROOT = path.resolve(__dirname, '../..');

/** href 對得到原始檔就算存在：頁面、動態路由的軌道、或 public/ 的整包靜態頁 */
function sourceOf(href: string): string | undefined {
  const p = href.replace(/^\/|\/$/g, '');
  const track = /^lab\/([^/]+)$/.exec(p)?.[1];
  if (track) return tracks.some((t) => t.id === track) ? `labTracks:${track}` : undefined;
  return [`src/pages/${p}.astro`, `src/pages/${p}/index.astro`, `public/${p}/index.html`].find((f) =>
    existsSync(path.join(ROOT, f)),
  );
}

describe('作品清單', () => {
  it('id 唯一，而且能當檔名', () => {
    expect(new Set(works.map((w) => w.id)).size).toBe(works.length);
    for (const w of works) expect(w.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('href 唯一', () => {
    expect(new Set(works.map((w) => w.href.replace(/\/$/, ''))).size).toBe(works.length);
  });

  it('href 都帶尾斜線，正式站才不會多一次 301', () => {
    expect([...works, ...DOORS].map((w) => w.href).filter((h) => !/^\/(.*\/)?$/.test(h))).toEqual([]);
  });

  it('每個站內 href 都對得到頁面', () => {
    const missing = works.filter((w) => !w.external && !sourceOf(w.href)).map((w) => w.href);
    expect(missing).toEqual([]);
  });

  it('external 只給別的 repo 發布的路徑，本站不能同時有那一頁', () => {
    for (const w of works.filter((x) => x.external)) expect(sourceOf(w.href)).toBeUndefined();
  });

  it('沒有別人的作品', () => {
    expect(JSON.stringify(works)).not.toMatch(/yaya|fishbanks/i);
  });

  it('欄位格式正確', () => {
    for (const w of works) {
      expect(w.since, w.id).toMatch(/^20\d\d-(0[1-9]|1[0-2])$/);
      expect(w.color, w.id).toMatch(/^#[0-9a-f]{6}$/);
      expect(w.topics.length, w.id).toBeGreaterThan(0);
      expect(w.blurb.length, w.id).toBeGreaterThan(5);
      expect(w.blurb.length, w.id).toBeLessThanOrEqual(45);
      expect(doorOfPath(w.href), w.id).toBe(w.door);
    }
  });

  it('數學、物理、電波的課和 mathSections 一課不差、順序相同', () => {
    for (const [id, section] of Object.entries(MATH_SECTIONS)) {
      expect(workById(id)?.href).toBe(section.indexHref);
      expect(lessonsOf(id).map((w) => w.href)).toEqual(section.pages.map((p) => p.href));
      expect(lessonsOf(id).map((w) => w.order)).toEqual(section.pages.map((_, i) => i + 1));
    }
  });

  it('程式實驗室八軌都在', () => {
    expect(worksByArea('lab').map((w) => w.href)).toEqual(expect.arrayContaining(tracks.map((t) => `/lab/${t.id}/`)));
    expect(worksByArea('lab')).toHaveLength(tracks.length);
  });

  it('用網址找作品時不管尾斜線', () => {
    expect(workByPath('/math/fourier/')?.id).toBe('fourier');
    expect(workByPath('/math/fourier')?.id).toBe('fourier');
    expect(workByPath('/tools/todo/index.html')?.id).toBe('todo');
    expect(workByPath('/sudoku/')?.id).toBe('sudoku');
    expect(workByPath('/')).toBeUndefined();
    expect(doorOfPath('/about/')).toBeUndefined();
  });

  it('玩、學、用三個入口都有作品', () => {
    for (const d of DOORS.filter((x) => x.id !== 'read')) expect(worksByDoor(d.id).length).toBeGreaterThan(5);
  });
});

describe('接著玩', () => {
  it('每件都有三扇門，不重複、不推薦自己、都在別區', () => {
    for (const w of works) {
      const doors = nextDoors(w.id);
      expect(doors, w.id).toHaveLength(3);
      expect(new Set(doors.map((d) => d.id)).size).toBe(3);
      for (const d of doors) {
        expect(d.id).not.toBe(w.id);
        expect(d.area, `${w.id} → ${d.id}`).not.toBe(w.area);
      }
    }
  });

  it('每件至少被一件推薦到，也沒有哪件霸佔全站', () => {
    const hits = new Map(works.map((w) => [w.id, 0]));
    for (const w of works) for (const d of nextDoors(w.id)) hits.set(d.id, hits.get(d.id)! + 1);
    expect([...hits].filter(([, n]) => n === 0)).toEqual([]);
    expect(Math.max(...hits.values())).toBeLessThanOrEqual(8);
  });

  it('每扇門都和這件有共同主題；失敗就是有作品的 topics 太少，去補', () => {
    const odd = works.flatMap((w) =>
      nextDoors(w.id).filter((d) => !d.topics.some((t) => w.topics.includes(t))).map((d) => `${w.title} → ${d.title}`),
    );
    expect(odd).toEqual([]);
  });

  it('結果固定；不認得的 id 給空陣列', () => {
    expect(nextDoors('fourier')).toEqual(nextDoors('fourier'));
    expect(nextDoors('nope')).toEqual([]);
  });
});
