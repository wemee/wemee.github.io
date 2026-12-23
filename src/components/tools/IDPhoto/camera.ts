/** 鏡頭：開關、一邊看一邊找臉、告訴你該往哪裡坐。 */
import type { Finder } from '@/lib/idphoto/face';
import { cover, measure, type Head } from '@/lib/idphoto/fit';
import { backdrop, findHead, toGray } from '@/lib/idphoto/head';
import type { Spec } from '@/lib/idphoto/specs';
import { pixels, scaleHead, shrink } from './photo';

export type Facing = 'user' | 'environment';

export async function openCamera(facing: Facing): Promise<HTMLVideoElement> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotSupportedError');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 2560 }, height: { ideal: 1920 } } });
  const video = document.createElement('video');
  video.playsInline = true;
  video.muted = true;
  video.srcObject = stream;
  await video.play();
  return video;
}
export function closeCamera(video: HTMLVideoElement): void {
  (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

export const cameraTrouble = (error: unknown): string => {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return '瀏覽器沒讓我用鏡頭。選一張照片也行。';
  if (name === 'NotFoundError') return '這台沒有鏡頭。選一張照片也行。';
  return '鏡頭打不開。選一張照片也行。';
};

/** 每次叫都看一眼現在的畫面。回傳平滑過的頭，看不到就 null */
export function createWatcher(find: Finder) {
  let last: Head | null = null;
  let misses = 0;
  return (video: HTMLVideoElement): Head | null => {
    const w = video.videoWidth;
    if (!w) return null;
    const small = pixels(shrink(video, w, video.videoHeight, 300));
    const face = find(toGray(small), { smallest: 0.2, stride: 0.13, tilts: false });
    if (!face) {
      if (++misses > 4) last = null;
      return last;
    }
    misses = 0;
    const now = scaleHead(findHead(face, small, backdrop(small)).head, w / small.width);
    const near = last && Math.hypot(now.x - last.x, now.y - last.y) < now.length * 0.5;
    const mix = (a: number, b: number) => a + (b - a) * 0.45;
    last = near && last ? { x: mix(last.x, now.x), y: mix(last.y, now.y), length: mix(last.length, now.length), tilt: 0 } : now;
    return last;
  };
}

/** 拍完還會自動對齊，所以這裡只要夠大、整顆頭在框裡就放行。mirror 時左右要反過來講 */
export function coach(head: Head | null, video: HTMLVideoElement, spec: Spec, mirror: boolean): { ok: boolean; say: string } {
  if (!head) return { ok: false, say: '看不到你的臉。坐到燈前面。' };
  const m = measure(head, cover(spec, { w: video.videoWidth, h: video.videoHeight }), spec);
  if (m.head > spec.aim.head * 1.16) return { ok: false, say: '太近了，退後一點。' };
  if (m.head < spec.aim.head * 0.6) return { ok: false, say: '太遠了，靠近一點。' };
  if (Math.abs(m.aside) > spec.w * 0.14) return { ok: false, say: m.aside > 0 !== mirror ? '往左一點。' : '往右一點。' };
  if (m.top < 0.5) return { ok: false, say: '頭頂出去了，坐低一點。' };
  if (m.bottom < 2) return { ok: false, say: '下巴出去了，坐高一點。' };
  return { ok: true, say: '好，別動。' };
}
