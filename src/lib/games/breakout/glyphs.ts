/**
 * 主線用到的字，先描好的點陣（Noto Sans TC 700，20 格高）。
 * 第一個畫面不用等字體下載，每台機器的關卡也一模一樣，測試才有東西可以量。
 * 要加字：網址加 ?debug，在主控台跑 __work.bake('新的字')，把結果貼進來。
 */
import { unpackMask, type Mask } from './wall';

const PACKED: Record<string, string> = {
  星: '20:0,2t4o,2t4o,23vc,2t4o,2t4o,2gjc,2t4o,2t4o,2hog,2t4s,5m9o,am80,9wxs,2t4o,1ek8,16o,b8ji,b8ji,0',
  期: '20:4cg0,4cu6,52wu,b8i6,b8hy,4csm,5l32,5l32,4csm,5l1i,5l1q,524e,52wu,mh1i,mgzq,28w6,58cm,a07y,8hlq,7w',
  一: '20:0,0,0,0,0,0,0,0,0,mh33,mh33,0,0,0,0,0,0,0,0,0',
  開: '20:0,b7cu,9z0u,9z0u,b7cu,9z0u,b7cu,b7cu,9tzi,aj8u,aj8u,9z0u,9z0u,aj8u,aj8u,9z0u,a3ri,agfy,ada4,0',
  會: '20:16o,2yo,680,o2o,2t4s,b8in,b8ji,2t4o,2eoo,2eoo,2eoo,2t4o,0,1ek0,18c0,1ek0,1ek0,18a8,1ek0,18c0',
  報: '20:11xc,12pq,b7r2,b7ny,18xy,18zi,mh1a,b7nk,4jjy,4hz2,b7qe,b7qm,190s,1918,mh18,mh14,12nw,12pr,12p2,12kg',
  表: '20:16o,16o,5m9q,5m9q,16o,2t4s,2t4s,16o,b8ji,b8ji,cjk,oek,2qam,b2m0,b2eo,3ckw,1egs,1ee7,1czy,11xc',
  加: '20:23uo,2ghs,2ghs,2gvy,b85a,b83y,2mdq,26ku,26ku,26ku,26ku,26ku,26ku,52vi,52vi,4dmm,9zwe,kc1q,93gu,0',
  班: '20:lc,lc,mbjy,mbjy,4xlk,50rc,52c8,534o,ayvs,az26,axha,4ye0,4ye0,4y6w,4y6w,5iqg,md5k,lerj,bgf,35s',
  房: '20:g,cmw,2t4g,2mtc,2t4s,2t4s,23v0,2t4s,2t4s,24jk,24jk,2t4v,5m9q,4zr4,5054,4e0o,a5ug,b708,9r08,cts',
  租: '20:0,2rjw,b6yk,axh8,2hwc,2hwc,mfi4,mfi4,2i2k,2o7w,5hcs,5kik,b6yk,m60s,jcpo,8464,2hwc,2mtb,2mtb,11xc',
  週: '20:0,a0am,53b2,28r2,1kvy,b27y,b0su,2a66,4e0u,9yq6,lxbi,b1bi,2rzi,2fou,2e4e,5j4s,5fyo,aj9b,k0lb,5m9s',
  末: '20:16o,16o,16o,b8ji,b8ji,b8ji,16o,16o,1ds,5m9o,5m9o,680,clc,p9c,1cog,5h6k,akgv,9v66,2ubo,16o',
  主: '20:0,2dc,5xc,1hc,1hc,5m9o,5m9o,16o,16o,16o,2yo,2t4o,2t4o,16o,16o,16o,16o,b8ji,b8ji,b8ji',
  管: '20:23y8,2gu8,5lvj,b8ji,agqg,8mxk,b8ji,b8ji,9tza,b8ji,1ek0,11yo,1ek0,1ek0,188w,1ekc,189o,189o,1ekc,189o',
  改: '20:3k,5c,b7b4,b7b4,bgf,bun,bri,bri,b8gc,b8ik,9uqk,9u60,9u60,9u2g,a54g,b75k,b5rw,aktb,8gsu,e8',
  版: '20:47pc,4hz2,4hz2,4hs0,4hs0,4hs0,5jwe,5jwe,48hq,48ge,5jv2,b65o,ahks,a4xk,8qbc,8q60,8q9q,k0kv,5yva,9hc',
  卡: '20:2rk,2rk,2rk,35o,35o,2rk,2rk,2rk,b8jj,b8jj,2rk,2rk,340,35c,2yk,2sc,2rk,2rk,2rk,2rk',
  費: '20:534,5m9o,5m9o,2fa4,5m9o,58e8,5m9q,1bri,5jha,b8jg,59o8,2t4o,2gjc,2t4o,2gjc,2t4o,2t4o,2q60,b28u,47pg',
  失: '20:16o,1340,2hog,2jgg,2t4s,5m9o,am0w,9v5s,2ubk,2yo,b8ji,b8ji,2yo,680,c74,o2o,2q60,b2bj,aja6,2t52',
  眠: '20:0,b5dq,b5dq,915a,915a,b5dq,b5dq,afsg,9180,afsg,b5dr,b5dr,9168,9168,b50w,b517,8ijf,8lpb,2ry,0',
  挫: '20:23uo,2400,24so,26do,b4rg,mdb0,b55o,2a5a,2a66,2sc7,5jaa,m4lc,luym,270e,2474,2400,2400,avwf,avwf,9tz4',
  屎: '20:0,5m9o,5m9o,4wzw,4x0c,5m9o,5m9o,50g8,58cs,521o,521k,5m9r,5m9r,48gg,49lc,9z20,a5cs,kzny,8yo6,0',
  勇: '20:0,5m9k,5m9k,cm8,69s,2t4s,2t4s,2t4s,2t4s,2t4s,2t4s,254s,254o,5m9o,5m9o,bvg,nq4,b5ks,aw3c,0',
};

export const GLYPHS: Record<string, Mask> = Object.fromEntries(
  Object.entries(PACKED).map(([char, packed]) => [char, unpackMask(packed)]),
);
