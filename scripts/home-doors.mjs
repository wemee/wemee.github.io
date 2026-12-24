/**
 * 首頁牆後面那三間房的窄版圖：從 public/works/<id>.webp 裁一條，手機與桌機各一張。
 * 開場三間各只露出一條，拿整張 1200×750 去填要多抓三倍。
 *   node scripts/home-doors.mjs            （src/lib/home/trios.ts 或那些圖改了就重跑）
 */
import sharp from 'sharp';
import { TRIOS } from '../src/lib/home/trios.ts';

const HIGH = 750;
/** 寬度涵蓋到的最寬的門：桌機 2560 寬、直的平板 */
const CUTS = [{ tail: '', wide: 720, quality: 62 }, { tail: '-slim', wide: 300, quality: 60 }];

let total = 0;
for (const door of TRIOS.flat()) {
  const { id } = door;
  for (const { tail, wide, quality } of CUTS) {
    const at = tail ? door.slim : door.at;
    const out = `public/works/home/door-${id}${tail}.webp`;
    const { size } = await sharp(`public/works/${id}.webp`)
      .resize(1200, HIGH, { fit: 'cover' })
      .extract({ left: Math.round(((1200 - wide) * at) / 100), top: 0, width: wide, height: HIGH })
      .webp({ quality, effort: 6 })
      .toFile(out);
    total += size;
    console.log(`${out}  ${Math.round(size / 1024)} KB`);
  }
}
console.log(`共 ${Math.round(total / 1024)} KB`);
