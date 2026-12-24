import { reducedMotion } from '@/lib/kit';

/**
 * 圖一直黏在畫面上，題目和老師的話卻在會捲的紙邊，常常剛好在畫面外。出題、講評的時候叫一次：
 * 三題和評語有一個看不到，就捲過去。手機捲到圖的正下方，桌機捲到紙邊的上半部。
 */
export function showQuiz(stage: HTMLElement): void {
  // 手機橫拿的圖不黏，捲過去反而看不到圖
  if (getComputedStyle(stage).position !== 'sticky') return;
  const sheet = stage.closest<HTMLElement>('[data-sheet]')!;
  const quiz = document.querySelector<HTMLElement>('[data-quiz]')!;
  const phone = getComputedStyle(sheet).display === 'flex';
  const free = phone ? stage.offsetHeight : 0;
  const { top } = quiz.getBoundingClientRect();
  const { bottom } = quiz.querySelector('.quiz-say')!.getBoundingClientRect();
  if (top >= free - 2 && bottom <= innerHeight) return;
  // 捲過這張紙的盡頭，圖會被推出畫面
  const most = sheet.getBoundingClientRect().bottom - stage.offsetHeight;
  scrollBy({ top: Math.min(top - (phone ? free : innerHeight * 0.25), most), behavior: reducedMotion() ? 'auto' : 'smooth' });
}
