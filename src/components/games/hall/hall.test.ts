import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { Box3, Vector3, type Mesh } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { works, type Work } from '@/data/works';
import { build, FONT, SHAPES } from './cabinets';
import { spread } from './layout';
import { lineup, machines } from './machines';
import { recordOf } from './records';
import { PARTS } from './tune';

const PUBLIC = path.join(process.cwd(), 'public');
const has = (file: string) => existsSync(path.join(PUBLIC, file));
const row = lineup(works, has);

describe('機台清單', () => {
  it('每一件「玩」的作品都有一台，一台不多', () => {
    const ids = row.map((m) => m.id);
    for (const w of works.filter((w) => w.door === 'play')) expect(ids).toContain(w.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('借放的作品（yaya、fishbanks）不會出現', () => {
    expect(JSON.stringify(row)).not.toMatch(/yaya|fishbanks/i);
  });

  it('標題、說明、顏色、網址都和 works.ts 一樣', () => {
    for (const m of row) {
      const w = works.find((w) => w.id === m.id)!;
      expect([m.title, m.blurb, m.color, m.href]).toEqual([w.title, w.blurb, w.color, w.href]);
    }
  });

  it('works.ts 多了一件，不用改這裡也會有一台', () => {
    const fake = { ...works.find((w) => w.id === 'snake')!, id: 'brand-new', title: '剛做好的' } as Work;
    const added = lineup([...works, fake], has).find((m) => m.id === 'brand-new')!;
    expect(added).toMatchObject({ title: '剛做好的', shape: 'standard' });
    expect(added.poster).toBeUndefined();
  });

  it('works.ts 拿掉一件，機台跟著消失，不會壞掉', () => {
    expect(lineup(works.filter((w) => w.id !== 'snake'), has).some((m) => m.id === 'snake')).toBe(false);
  });

  it('「隨便一台」抽得到遊戲、神諭、迷宮，抽不到停車和皮克敏計時器', () => {
    expect(row.filter((m) => m.tool).map((m) => m.id).sort()).toEqual(['parking', 'pikmin-t3']);
  });

  it('外形、字體、聲部都真的存在，聲部不重複', () => {
    for (const m of machines) {
      expect(SHAPES).toHaveProperty(m.shape);
      expect(FONT).toHaveProperty(m.font);
      expect(PARTS).toHaveProperty(m.part);
    }
    expect(new Set(machines.map((m) => m.part)).size).toBe(machines.length);
  });
});

describe('畫面檔', () => {
  it('清單裡每一台都有自己的短片，螢幕上不會貼紙條', () => {
    const known = new Set(machines.map((m) => m.id));
    expect(row.filter((m) => known.has(m.id) && !(m.poster && m.video)).map((m) => m.title)).toEqual([]);
  });

  it('寫了 clip 的都有短片和第一格的圖', () => {
    for (const m of machines.filter((m) => m.clip)) {
      expect(has(`/works/hall/${m.id}.mp4`), m.id).toBe(true);
      expect(has(`/works/hall/${m.id}.webp`), m.id).toBe(true);
    }
  });

  it('整個資料夾不超過 3MB，單支短片不超過 260KB', () => {
    const dir = path.join(PUBLIC, 'works/hall');
    const sizes = readdirSync(dir).map((f) => [f, statSync(path.join(dir, f)).size] as const);
    expect(sizes.reduce((s, [, n]) => s + n, 0)).toBeLessThan(3e6);
    for (const [f, n] of sizes) expect(n, f).toBeLessThan(260_000);
  });
});

describe('外殼', () => {
  // jsdom 沒有畫布；這裡只量尺寸，畫什麼不重要
  beforeAll(() => {
    const pen: any = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 100, actualBoundingBoxAscent: 80, actualBoundingBoxDescent: 10, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 100 }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : typeof k === 'string' && /^create/.test(k) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen);
  });

  it.each(row.map((m) => [m.title, m] as const))('%s：蓋得出來、有螢幕、站在地上', (_, m) => {
    const model = build(m.shape, m);
    const box = new Box3().setFromObject(model.group);
    expect(model.screen.w * model.screen.h).toBeGreaterThan(0.12);
    expect(model.screen.normal.z).toBeGreaterThan(0.5);
    expect(box.min.y).toBeGreaterThan(-0.05);
    expect(box.max.y).toBeLessThan(3.05);
  });

  it('從左到右排開，連雜物算進去也不會撞到隔壁，都在牆裡面', () => {
    const { at, from, to } = spread(row);
    // 屋簷在上、方塊堆在腳邊，外框會疊但其實沒碰到，所以每 25 公分一層分開量
    const slices = row.map((m, i) => {
      const { group } = build(m.shape, m);
      group.position.x = at[i];
      group.updateMatrixWorld(true);
      const layers = new Map<number, [number, number]>();
      const v = new Vector3();
      group.traverse((o) => {
        const points = (o as Mesh).geometry?.getAttribute('position');
        for (let k = 0; k < (points?.count ?? 0); k++) {
          v.fromBufferAttribute(points, k).applyMatrix4(o.matrixWorld);
          const y = Math.floor(v.y / 0.25);
          const [lo, hi] = layers.get(y) ?? [Infinity, -Infinity];
          layers.set(y, [Math.min(lo, v.x), Math.max(hi, v.x)]);
        }
      });
      return layers;
    });
    const hits: string[] = [];
    slices.slice(1).forEach((right, i) => {
      for (const [y, [lo]] of right) if (lo < (slices[i].get(y)?.[1] ?? -Infinity)) hits.push(`${row[i].title}→${row[i + 1].title} 高 ${y * 0.25}m`);
    });
    expect(hits).toEqual([]);
    const ends = slices.flatMap((l) => [...l.values()]);
    expect(Math.min(...ends.map((e) => e[0]))).toBeGreaterThan(from);
    expect(Math.max(...ends.map((e) => e[1]))).toBeLessThan(to);
    row.forEach((m, i) => {
      if (i) expect(at[i] - m.width / 2).toBeGreaterThan(at[i - 1] + row[i - 1].width / 2 + 0.2);
      expect(at[i] - m.width / 2).toBeGreaterThan(from);
      expect(at[i] + m.width / 2).toBeLessThan(to);
    });
  });
});

describe('你上次打到哪', () => {
  const box = (saves: Record<string, unknown>) => ({ getItem: (k: string) => (k in saves ? JSON.stringify(saves[k]) : null) });

  it('沒玩過就不寫，不會出現 0', () => {
    for (const m of row) expect(recordOf(m.id, box({}))).toBe('');
    expect(recordOf('office-smash', box({ 'office-best-60-restock': { manual: 0, auto: 0 } }))).toBe('');
    expect(recordOf('artillery', box({ artilleryBestStage: 0 }))).toBe('');
  });

  it('讀得懂各遊戲自己的存檔', () => {
    expect(recordOf('office-smash', box({ 'office-best-60-restock': { manual: 1200, auto: 12340 } }))).toBe('你最高砸了 12,340 分');
    expect(recordOf('snake', box({ 'wemee:snake': { v: 1, data: { best: 42 } } }))).toBe('你最長養到 42 節');
    expect(recordOf('tetris', box({ 'wemee.tetris': { v: 1, data: { wins: { easy: 2, hard: 1 } } } }))).toBe('你贏過機器 3 次');
    expect(recordOf('tetris', box({ tetrisHighScore: 900 }))).toBe('你的最高分 900');
    expect(recordOf('tasting', box({ 'tasting:best': 1200 }))).toBe('你最多省過 1,200 元');
    expect(recordOf('artillery', box({ artilleryBestStage: 7 }))).toBe('你打到第 7 關');
    expect(recordOf('stairs', box({ stairsDeepest: 30 }))).toMatch(/^你最深到/);
  });

  it('壞掉的存檔當作沒有，不會讓頁面掛掉', () => {
    for (const m of row) expect(recordOf(m.id, { getItem: () => '{壞掉' })).toBe('');
    for (const m of row) expect(typeof recordOf(m.id, { getItem: () => '{"data":{"wins":3,"best":"x","results":1}}' })).toBe('string');
  });
});
