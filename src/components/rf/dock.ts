/** 現在是不是直排（條件和 RfLayout 開頭那串同一個，要改一起改）。畫布上的東西要跟著排法走時用 */
const DOCK = '(max-width: 859px), (max-width: 1199px) and (max-aspect-ratio: 6/5)';
export const docked = (): boolean => typeof matchMedia === 'function' && matchMedia(DOCK).matches;
