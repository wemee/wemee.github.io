import { afterEach, describe, expect, it } from 'vitest';
import { RELAY } from '@/components/rf/home/lenses';
import { shortestWalk } from '@/components/rf/home/shortest';
import { signalBars } from '@/components/rf/phone';
import { lessonsOf } from '@/data/works';
import { timing } from './air';
import { trailSpots } from './basemap';
import { PLACES, ROUTE, type PlaceId } from './places';
import { link } from './sight';
import { LESSONS, neighbours } from './story';
import { trek } from './trek';
import { frame, mixView, toSpot, toX, toY } from './view';
import { walkField } from './walk';

const margin = (a: PlaceId, b: PlaceId) => link(PLACES[a], PLACES[b]).marginDb;

describe('故事走得通', () => {
  it('README 表上的八條鏈路', () => {
    const table: [PlaceId, PlaceId, number][] = [
      ['you', 'trailhead', -7.6], ['you', 'hut', 46.0], ['saddle', 'hut', 45.5], ['hut', 'trailhead', -6.4],
      ['hut', 'cliff', 2.7], ['cliff', 'forest', 23.7], ['cliff', 'trailhead', -2.2], ['forest', 'trailhead', 6.9],
    ];
    for (const [a, b, db] of table) expect(margin(a, b), `${a} → ${b}`).toBeCloseTo(db, 0);
  });

  it('接力每一棒都通，跳過任何一棒都不通，中間剛好轉三次', () => {
    expect(RELAY).toHaveLength(5);
    for (let i = 1; i < RELAY.length; i++) expect(margin(RELAY[i - 1], RELAY[i])).toBeGreaterThan(0);
    for (let i = 2; i < RELAY.length; i++) expect(margin(RELAY[i - 2], RELAY[i])).toBeLessThan(0);
  });

  it('換成快十倍的 SF7（門檻高 10 dB），最後一棒就斷', () => {
    expect(link(PLACES.forest, PLACES.trailhead, { extraDb: 10 }).ok).toBe(false);
  });

  it('首頁那一題有解：走不到一小時就送得到，而且真的通', () => {
    const best = shortestWalk(walkField(PLACES.you, { every: 4, trail: trailSpots }), PLACES.trailhead);
    expect(best.hours).toBeGreaterThan(0.5);
    expect(best.hours).toBeLessThan(1);
    expect(link(best.at, PLACES.trailhead).ok).toBe(true);
  });
});

describe('六課', () => {
  it('對得上 works.ts，地點照路線排', () => {
    const ids = lessonsOf('rf').map((w) => w.id).sort();
    expect(LESSONS.map((l) => l.work.id).sort()).toEqual(ids);
    expect(LESSONS.map((l) => l.place)).toEqual([...ROUTE]);
    expect(neighbours('link-budget').prev).toBeUndefined();
    expect(neighbours('antenna')).toMatchObject({ index: 2, prev: { slug: 'fresnel' }, next: { slug: 'multipath' } });
  });

  it('頻道都在台灣的 920–925 MHz 裡，間隔夠開不會同時聽到兩個人', () => {
    LESSONS.forEach((l, i) => {
      expect(l.mhz).toBeGreaterThan(920);
      expect(l.mhz).toBeLessThan(925);
      if (i) expect(l.mhz - LESSONS[i - 1].mhz).toBeGreaterThan(0.7);
    });
  });

  it('咕噥聲的字數和字幕一樣多，每句四秒內講完', () => {
    for (const l of LESSONS) {
      const words = timing(l.sound);
      expect(words.length, l.says).toBe(l.says.replace(/[，。？！…、]/g, '').length);
      expect(words.at(-1)!.at).toBeLessThan(4.2);
    }
  });
});

describe('進度', () => {
  afterEach(() => localStorage.removeItem('wemee:rf:trek'));

  it('要照順序解開，訊息才會往下走', () => {
    expect(trek.legs).toBe(0);
    trek.finish('link-budget');
    expect(trek.legs).toBe(0);
    trek.finish('antenna');
    expect(trek.legs).toBe(0);
    expect(trek.finish('fresnel')).toBe(true);
    expect(trek.finish('fresnel')).toBe(false);
    expect(trek.legs).toBe(2);
    for (const l of LESSONS) trek.finish(l.slug);
    expect(trek.legs).toBe(5);
    expect(trek.done('mesh')).toMatch(/^\d{4}-\d\d-\d\d$/);
  });

  it('帶著走的東西，型別不對就用預設值', () => {
    trek.keep('mast', 6);
    expect(trek.recall('mast', 1.5)).toBe(6);
    expect(trek.recall('mast', 'x')).toBe('x');
    expect(trek.recall('沒放過', 11)).toBe(11);
  });

  it('存檔壞掉也不會讓頁面掛掉', () => {
    localStorage.setItem('wemee:rf:trek', '{"v":1,"data":{"done":null}}');
    expect(trek.legs).toBe(0);
    expect(trek.done('mesh')).toBeUndefined();
    expect(trek.recall('mast', 1.5)).toBe(1.5);
    expect(trek.finish('mesh')).toBe(true);
  });
});

describe('鏡頭與訊號格', () => {
  it('所有點都在沒被面板蓋住的地方，換算可逆', () => {
    const spots = ROUTE.map((id) => PLACES[id]);
    const v = frame(spots, 1280, 748, { left: 370, right: 310, top: 78, bottom: 34 });
    for (const p of spots) {
      expect(toX(v, p.x)).toBeGreaterThan(369);
      expect(toX(v, p.x)).toBeLessThan(971);
      expect(toY(v, p.y)).toBeGreaterThan(77);
      expect(toY(v, p.y)).toBeLessThan(715);
      const back = toSpot(v, toX(v, p.x), toY(v, p.y));
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });

  it('飛過去的頭尾就是兩個鏡頭', () => {
    const a = frame([PLACES.you], 800, 600, {}, 200);
    const b = frame([PLACES.cliff], 800, 600, {}, 4000);
    expect(mixView(a, b, 0)).toMatchObject({ cx: a.cx, cy: a.cy, scale: a.scale });
    expect(mixView(a, b, 1).cx).toBeCloseTo(b.cx, 9);
    expect(mixView(a, b, 1).scale).toBeCloseTo(b.scale, 6);
  });

  it('訊號格', () => {
    expect([null, -1, 0, 12, 30, 46, 90].map(signalBars)).toEqual([0, 0, 1, 2, 3, 4, 4]);
  });
});
