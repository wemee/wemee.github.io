/** 玩學用讀四個字的點陣（圓體描的，和 breakout 的 packMask 同一種格式），砌成磚用 */
import { buildWall, unpackMask } from '@/lib/games/breakout/wall';
import type { DoorId } from '@/data/works';

const PACKED: Record<DoorId, string> = {
  play: '26:0,0,jyhh4,jyhh4,xpmo,xpmo,xpmo,xpmo,xpmo,282da,jz6ri,9wx4w,xuio,xuio,xuio,xuio,xuio,128jk,2greu,jwzwm,irgzq,2mzy,aw3i,9u2g,0,0',
  learn: '26:0,krgg,4xo1k,4dzbs,4epeg,4z5dk,4dqns,4dzbs,4xb08,1wt2w,1w5co,9zldo,9zldq,7hp1q,8qn72,8qn72,32c,buo,9hc,jz6ri,9zldo,9hc,m4g,2pz4,2mtc,0',
  use: '26:0,0,2hwc8,4zsoo,4dl3s,3r40o,3r40o,4dl3s,4zsoo,4zsoo,3r40o,3r40o,3r40o,3r40o,4zsoo,4zsoo,3r40o,3r40o,3r40o,8qwpk,8qwpk,7hyjc,hhk3c,eznqw,0,0',
  read: '26:0,lc,9tzpc,9y6ta,lc,pa4,jyhh8,jwdmo,1eke,9v3k6,9xz3y,153a,1eke,9ws8w,9uoe0,izg,4uvp8,9xhj0,7qnfg,7qtq4,7qnf0,7qtq0,9wtwg,9vc70,2pzy,0',
};

export const doorBricks = (door: DoorId) => buildWall(unpackMask(PACKED[door])).bricks;
