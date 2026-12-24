/** 真正交到使用者手上的檔案：用原圖重畫一次，300 DPI，DPI 也寫進檔頭。 */
import type { View } from '@/lib/idphoto/fit';
import { setJpegDpi } from '@/lib/idphoto/jpeg';
import { DPI, px, sheetPixels, type Sheet } from '@/lib/idphoto/layout';
import { drawSheet, renderPhoto } from '@/lib/idphoto/sheet';
import { canvasOf, scaleView, type Photo } from './photo';

export async function exportFile(what: 'sheet' | 'single', p: Photo, view: View, sheet: Sheet): Promise<File> {
  const { spec, paper } = sheet;
  const shot = { image: p.full, view: scaleView(view, p.up) };
  let canvas: HTMLCanvasElement;
  let dpi = DPI;
  if (what === 'sheet') {
    const out = sheetPixels(paper);
    canvas = canvasOf(out.w, out.h);
    const cell = renderPhoto(shot, spec, Math.round(px(sheet.w)), Math.round(px(sheet.h)));
    drawSheet(canvas.getContext('2d')!, sheet, cell, out.w / paper.w);
  } else {
    // 不放大：原圖有多少像素就給多少，最多 600 DPI
    dpi = Math.round(Math.min(600, shot.view.perMm * 25.4));
    canvas = renderPhoto(shot, spec, px(spec.w, dpi), px(spec.h, dpi));
  }
  const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('存不出圖檔'))), 'image/jpeg', 0.95));
  const bytes = setJpegDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
  const name = what === 'sheet' ? `證件照_${spec.name}_${paper.id === 'a4' ? 'A4' : '4x6'}_${sheet.cells.length}張.jpg` : `證件照_${spec.name}_單張.jpg`;
  return new File([bytes as BlobPart], name, { type: 'image/jpeg' });
}
