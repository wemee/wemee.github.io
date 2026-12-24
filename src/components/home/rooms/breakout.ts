/** 打字，字就變成磚牆，還有一顆球在下面等著 */
import { GLYPHS } from '@/lib/games/breakout/glyphs';
import { buildWall, capText, cleanText, drawGlyph, fitText, toGlyphs, type Wall } from '@/lib/games/breakout/wall';
import { clamp, ease } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { paper, type Room } from '../room';

const INK = '#1c1a2b';
/** 沒人打字的時候自己換 */
const IDLE = ['早八', '加班', '塞車', '挫屎'];

export function mount(box: HTMLElement): Room {
  box.closest('[data-room]')!.removeAttribute('aria-hidden');
  box.style.background = '#ffc61a';
  const form = document.createElement('form');
  form.action = '/game/breakout/';
  form.style.cssText = 'position:absolute;z-index:2;left:14px;right:14px;bottom:12px;display:flex;gap:8px';
  form.innerHTML = `<input name="t" autocomplete="off" enterkeyhint="go" placeholder="你想打爛什麼" aria-label="打一個詞，它會變成一面磚牆" style="flex:1;min-width:0;height:44px;padding:0 12px;border:0;border-radius:0;background:#fff;color:${INK};font:400 18px/1 var(--home-round)"><button style="height:44px;padding:0 16px;border:0;background:${INK};color:#ffc61a;font:400 18px/1 var(--home-round);cursor:pointer">去打</button>`;
  box.append(form);
  const input = form.querySelector('input')!;

  let wall: Wall;
  let text = '';
  let born = 0;
  let clock = 0;
  let next = 0;
  const ball = { x: 60, y: 0, vx: 210, vy: 170 };
  const glyph = drawGlyph();
  const build = (word: string) => {
    if (word === text) return;
    text = word;
    wall = buildWall(fitText(toGlyphs(word, GLYPHS, glyph), box.clientWidth * 0.86, box.clientHeight * 0.52).mask);
    born = clock;
  };
  build(IDLE[0]);

  const sheet = paper(box, {
    maxDpr: 2,
    update(dt) {
      clock += dt;
      if (!input.value && document.activeElement !== input && clock - born > 3.4) build(IDLE[++next % IDLE.length]);
      const { width: w, height: h } = sheet;
      const low = h - 74;
      const { cell, x0, y0 } = place();
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.x < 6 || ball.x > w - 6) ball.vx = Math.abs(ball.vx) * (ball.x < 6 ? 1 : -1);
      if (ball.y > low) ball.vy = -Math.abs(ball.vy);
      // 牆是還沒開打的，球碰到只會彈回來
      const [cx, cy] = [Math.floor((ball.x - x0) / cell), Math.floor((ball.y - y0) / cell)];
      const hit = cx >= 0 && cy >= 0 && cx < wall.cols && cy < wall.rows && wall.at[cy * wall.cols + cx] >= 0;
      if (ball.y < 6 || (hit && ball.vy < 0)) ball.vy = Math.abs(ball.vy);
    },
    render(g) {
      const { width: w, height: h } = sheet;
      g.clearRect(0, 0, w, h);
      const { cell, x0, y0 } = place();
      const gap = Math.max(1, cell * 0.1);
      const age = clock - born;
      for (const b of wall.bricks) {
        // 一塊一塊從上面疊進來，左邊先到
        const t = clamp((age - (b.x / wall.cols) * 0.32 - (1 - b.y / wall.rows) * 0.2) / 0.22, 0, 1);
        if (!t) continue;
        const y = y0 + b.y * cell - (1 - ease.outCubic(t)) * h * 0.4;
        g.fillStyle = 'rgba(28,26,43,.2)';
        g.fillRect(x0 + b.x * cell + 3, y + 4, b.w * cell - gap, cell - gap);
        g.fillStyle = INK;
        g.fillRect(x0 + b.x * cell, y, b.w * cell - gap, cell - gap);
      }
      g.fillStyle = '#e2321f';
      g.beginPath();
      g.arc(ball.x, ball.y, 6, 0, 7);
      g.fill();
      g.fillStyle = INK;
      g.fillRect(clamp(ball.x - 34, 8, w - 76), h - 70, 68, 9);
    },
  });
  function place() {
    const { width: w, height: h } = { width: box.clientWidth, height: box.clientHeight };
    const cell = Math.min((w * 0.86) / wall.cols, (h * 0.52) / wall.rows);
    return { cell, x0: (w - wall.cols * cell) / 2, y0: (h - 80 - wall.rows * cell) / 2 + 4 };
  }

  // 注音還沒選字之前 value 會一直變，等組完字再砌
  let composing = false;
  const typed = () => {
    if (composing) return;
    const short = capText(input.value);
    if (short !== input.value) input.value = short;
    const word = cleanText(input.value);
    if (!word) return;
    build(word);
    if (audible()) sound.click({ freq: 320, gain: 0.14 });
  };
  input.addEventListener('compositionstart', () => (composing = true));
  input.addEventListener('compositionend', () => { composing = false; typed(); });
  input.addEventListener('input', typed);
  box.style.cursor = 'text';
  box.addEventListener('click', (e) => {
    if (e.target !== input && !form.contains(e.target as Node)) input.focus({ preventScroll: true });
  });
  form.addEventListener('submit', (e) => {
    if (cleanText(input.value)) return;
    e.preventDefault();
    location.href = '/game/breakout/';
  });
  return {};
}
