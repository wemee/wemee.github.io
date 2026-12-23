/** 讓圖廓上的比例尺（Margin.astro）跟著鏡頭走。scale 是一公里幾 px */
export function setScale(el: HTMLElement, scale: number): void {
  const nice = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5];
  const km = nice.findLast((n) => n * scale <= 150) ?? nice[0];
  el.style.setProperty('--ruler', `${km * scale}px`);
  const text = (v: number) => (km >= 1 ? `${v}` : `${Math.round(v * 1e5) / 100}`);
  const [, mid, end] = el.querySelectorAll('.nums b');
  mid.textContent = text(km / 2);
  end.textContent = `${text(km)} ${km >= 1 ? '公里' : '公尺'}`;
}
