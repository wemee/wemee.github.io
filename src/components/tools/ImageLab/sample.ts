/**
 * 範例照。檔案本身只有兩百多 KB；載進來之後補上相機的雜訊、用幾乎不壓的品質存一次，
 * 就會變回好幾 MB——真的照片之所以大，也大半是雜訊佔的。畫面上寫的大小都是這個檔案真的大小。
 */
export async function makeSample(url: string): Promise<File> {
  const blob = await (await fetch(url)).blob();
  const image = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const g = canvas.getContext('2d')!;
  g.drawImage(image, 0, 0);
  image.close();

  const grain = document.createElement('canvas');
  grain.width = grain.height = 384;
  const n = grain.getContext('2d')!;
  const px = n.createImageData(384, 384);
  for (let i = 0; i < px.data.length; i += 4) {
    const v = 128 + (Math.random() + Math.random() + Math.random() - 1.5) * 74;
    for (let c = 0; c < 3; c++) px.data[i + c] = v + (Math.random() - 0.5) * 34;
    px.data[i + 3] = 255;
  }
  n.putImageData(px, 0, 0);
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.2;
  g.fillStyle = g.createPattern(grain, 'repeat')!;
  g.fillRect(0, 0, canvas.width, canvas.height);

  const out = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 1));
  canvas.width = canvas.height = 1;
  if (!out) throw new Error('範例照存不出來');
  return new File([out], '範例.jpg', { type: 'image/jpeg' });
}
