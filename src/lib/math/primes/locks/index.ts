/** 爛鎖展那一頁的接線 */
import { debug } from '@/lib/kit';
import { first } from './first';
import { letter } from './letter';
import { near } from './near';
import { wall } from './wall';

export function start(): void {
  const el = (id: string) => document.getElementById(id)!;
  // 畫布上的字要先叫字型來，不然第一次畫會用系統字
  void document.fonts.load('20px Huninn', '0123456789剩位同一個質數第格奈毫秒放棄√');
  const a = first(el('one')), b = letter(el('letter'), a), c = wall(el('wall')), d = near(el('near'));
  debug({ loop: a.room.loop, touch: a.debug.take, play: { first: a.debug, letter: b.debug, wall: c.debug, near: d.debug }, rooms: [a.room, b.room, c.room, d.room] });
}
