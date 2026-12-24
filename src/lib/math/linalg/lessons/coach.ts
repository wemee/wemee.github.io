import { reducedMotion } from '@/lib/kit';

/**
 * 手機的圖黏在畫面上面，題目和老師的話寫在圖的下面。看不到的時候，把「換你」捲到圖的正下方，
 * 三題和評語才會一起露出來。桌機的題目在圖的旁邊，手機橫拿圖不黏，都不用捲。
 */
export function showQuiz(stage: HTMLElement): void {
  const quiz = document.querySelector<HTMLElement>('[data-quiz]')!;
  const sheet = stage.closest('[data-sheet]')!;
  if (getComputedStyle(sheet).display !== 'flex' || getComputedStyle(stage).position !== 'sticky') return;
  const under = stage.offsetHeight;
  const { top } = quiz.getBoundingClientRect();
  const { bottom } = quiz.querySelector('.quiz-say')!.getBoundingClientRect();
  if (top >= under - 2 && bottom <= innerHeight) return;
  scrollBy({ top: top - under, behavior: reducedMotion() ? 'auto' : 'smooth' });
}
