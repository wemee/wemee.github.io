import { describe, expect, it } from 'vitest';
import { PLACES } from '@/lib/rf/map/places';
import { distanceKm } from '@/lib/rf/map/sight';
import { bodyBox, frame, touches, toX, toY, type Box, type View } from '@/lib/rf/map/view';
import { FIRST_KM, TOLLS_KM } from '@/lib/rf/lessons/link-budget';
import { arrange, atGate, KEEPER_PX, NAME_PX, tagBox, tagSide, type Ring } from './labels';

const RIDGE = PLACES.you;
const GATE = PLACES.trailhead;
const HOME = distanceKm(RIDGE, GATE);
const along = (km: number) => ({ x: RIDGE.x + ((GATE.x - RIDGE.x) * km) / HOME, y: RIDGE.y + ((GATE.y - RIDGE.y) * km) / HOME });
const TOWARD = Math.atan2(GATE.y - RIDGE.y, GATE.x - RIDGE.x);
/** 中文字方方的，數字半格；量個大概就夠比位置 */
const width = (text: string, size: number) => [...text].reduce((sum, c) => sum + size * (c > '⺀' ? 1 : 0.56), 0);
const walked = (km: number): Ring[] => TOLLS_KM.map((r) => ({ km: r, paid: r > FIRST_KM && km >= r ? 1 : null, angle: TOWARD }));
const PHONE: View = { ...frame([RIDGE, along(1.72)], 390, 421, { top: 78, right: 44, bottom: 34, left: 44 }) };
const FAR: View = { ...frame([RIDGE, GATE], 390, 421, { top: 78, right: 44, bottom: 34, left: 44 }) };
const STAMP: Box = { left: 0, right: 100, top: 421 - 74, bottom: 421 };

describe('地圖上的字', () => {
  const lay = (view: View, km: number, reach: number, taken: Box[] = [STAMP], pointer: string[] | null = ['登山口', '6.4 公里']) =>
    arrange({ view, from: RIDGE, to: GATE, toward: TOWARD, rings: walked(km), reach, edgeText: '1.55 公里，錢花光', pointer, taken, people: [], width });

  it('示範走到底：票根、箭頭、站名、蓋章都不互相壓到', () => {
    const { stubs, names, pointer } = lay(PHONE, 1.66, 1.55);
    expect(pointer).not.toBeNull();
    // 400、800、1600 公尺，一張都不能少
    expect(stubs.length).toBe(3);
    const all = [STAMP, pointer!.box, ...stubs.map((s) => s.box), ...names.map((n) => n.box)];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(touches(a, b)).toBe(false)));
  });

  it('錢花光那行字讓開蓋章的位置，也不跑出畫面', () => {
    const { edge } = lay(PHONE, 1.66, 1.55);
    const r = 1.55 * PHONE.scale - 14;
    const y = PHONE.height / 2 + (RIDGE.y - PHONE.cy) * PHONE.scale + Math.sin(edge!) * r;
    const x = PHONE.width / 2 + (RIDGE.x - PHONE.cx) * PHONE.scale + Math.cos(edge!) * r;
    expect(x > STAMP.right || y < STAMP.top).toBe(true);
    expect(x).toBeLessThan(PHONE.width - 10);
  });

  it('票根放好之後不會因為再踩一圈就換地方', () => {
    const before = lay(PHONE, 0.9, 1.55).stubs;
    const rings = walked(1.66).map((ring) => ({ ...ring, spot: before.find((s) => s.km === ring.km)?.spot }));
    const after = arrange({ view: PHONE, from: RIDGE, to: GATE, toward: TOWARD, rings, reach: 1.55, edgeText: '1.55 公里，錢花光', pointer: null, taken: [STAMP], people: [], width }).stubs;
    for (const s of before) expect(after.find((t) => t.km === s.km)).toMatchObject({ x: s.x, y: s.y });
  });
});

describe('稜線的名牌', () => {
  /** 稜線那台無線電 44 px、名牌 44 px 寬；帶著「拖我」的人 56 px */
  const seat = (view: View) => {
    const [x, y] = [toX(view, RIDGE.x), toY(view, RIDGE.y)];
    return { left: tagBox(x, y, 44, 44, 'left'), right: tagBox(x, y, 44, 44, 'right') };
  };
  const walker = (view: View, km: number): Box[] => {
    const [x, y] = [toX(view, along(km).x), toY(view, along(km).y)];
    return [bodyBox(x, y, 56, 56 * 0.4), tagBox(x, y, 56, 44, 'right')];
  };
  const SMALL: View = frame([RIDGE, along(1.72)], 360, 380, { top: 58, right: 33, bottom: 25, left: 33 });

  it.each([['390', PHONE], ['360', SMALL]] as const)('%s：人在起點的時候，「稜線」和「拖我」都看得到', (_, view) => {
    const side = tagSide('right', seat(view), walker(view, FIRST_KM), view);
    expect(side).toBe('left');
    for (const box of walker(view, FIRST_KM)) expect(touches(box, seat(view)[side!])).toBe(false);
  });
  it('人走遠了也不會換來換去；繞到左邊擋住才換回去', () => {
    for (const km of [0.1, 0.2, 0.5, 1.6]) expect(tagSide('left', seat(PHONE), walker(PHONE, km), PHONE)).toBe('left');
    const beside: Box = { ...seat(PHONE).left };
    expect(tagSide('left', seat(PHONE), [beside], PHONE)).toBe('right');
    // 兩邊都被蓋住就先不印，不要露出半個字
    expect(tagSide('left', seat(PHONE), [beside, seat(PHONE).right], PHONE)).toBeNull();
  });
});

describe('走到登山口了嗎', () => {
  /** 腳放在離登山口幾 px 的地方 */
  const drop = (view: View, dx: number, dy: number, reach = 44) => atGate(view, GATE, { x: GATE.x + dx / view.scale, y: GATE.y + dy / view.scale }, reach);
  const DESK: View = { ...FAR, width: 1280, height: 673, scale: 100 };

  it.each([['手機', FAR], ['桌機', DESK]] as const)('%s：放在留守人、地名上或旁邊一個手指寬都算', (_, view) => {
    for (const [dx, dy] of [[0, 0], [KEEPER_PX, 0], [KEEPER_PX + 30, 0], [KEEPER_PX - 42, 0], [NAME_PX, 18], [NAME_PX - 38, 30], [KEEPER_PX, 24], [-40, 0]]) expect(drop(view, dx, dy)).toBe(true);
  });
  it('還差一大段的時候不會自己飛過去', () => {
    for (const [dx, dy] of [[-120, 0], [0, -130], [200, 0]]) expect(drop(FAR, dx, dy)).toBe(false);
  });
});
