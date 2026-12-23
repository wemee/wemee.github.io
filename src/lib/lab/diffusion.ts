/**
 * 不用神經網路的擴散模型：資料集只有幾張圖時，最好的去噪器有精確公式——
 * 看現在這團雜訊比較像哪幾張，就照相像的程度平均起來。
 *   const { alphabar, denoise, ddim } = exactDiffusion(images);
 * notebook 用的是訓練出來的 U-Net，兩者做的是同一件事。頁面上要寫明。
 */
export const schedule = (T: number, from = 1e-4, to = 0.02): Float64Array => {
  const out = new Float64Array(T);
  let p = 1;
  for (let t = 0; t < T; t++) out[t] = p *= 1 - (from + ((to - from) * t) / (T - 1));
  return out;
};

/** E[x0 | xt]：照機率加權平均所有的圖 */
export function denoise(images: Float32Array[], xt: Float32Array, ab: number): Float32Array {
  const a = Math.sqrt(ab);
  const logs = images.map((img) => {
    let d = 0;
    for (let i = 0; i < img.length; i++) d += (xt[i] - a * img[i]) ** 2;
    return -d / (2 * (1 - ab));
  });
  const top = Math.max(...logs);
  const w = logs.map((l) => Math.exp(l - top));
  const sum = w.reduce((x, y) => x + y, 0);
  const out = new Float32Array(xt.length);
  images.forEach((img, k) => {
    const p = w[k] / sum;
    if (p > 1e-6) for (let i = 0; i < out.length; i++) out[i] += p * img[i];
  });
  return out;
}

/** 從 ab 走到 next，確定性的 DDIM 一步 */
export function ddimStep(images: Float32Array[], xt: Float32Array, ab: number, next: number): Float32Array {
  const x0 = denoise(images, xt, ab);
  const s = Math.sqrt(1 - ab);
  return xt.map((v, i) => Math.sqrt(next) * x0[i] + Math.sqrt(1 - next) * ((v - Math.sqrt(ab) * x0[i]) / s));
}
