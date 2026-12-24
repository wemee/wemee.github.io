import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bet, type BetOptions } from './bet';
import { toggle } from './controls';
import { writeNumber } from './numeral';
import { createRests } from './rests';

const $ = <T extends HTMLElement = HTMLButtonElement>(q: string) => document.querySelector<T>(q)!;
beforeEach(() => {
  document.body.innerHTML = `<section id="b"><p class="ask"><span class="ph-phrases">舊的問題</span></p><p class="how">舊的說明</p>
    <button id="b-go" disabled><span data-text>量</span></button><button data-skip></button><p data-told></p></section>`;
});
afterEach(() => vi.restoreAllMocks());

const open = (options: Partial<BetOptions<number, number>> = {}) => {
  let mine: number | null = null;
  const states: string[] = [];
  const game = bet<number, number>('b', { guess: () => mine, measure: () => 7, verdict: (g, t) => `${g} 對 ${t}`, reset: () => (mine = null), onState: (s) => states.push(s), ...options });
  return { game, states, guess: (n: number) => { mine = n; game.arm(); } };
};

describe('先下注再量', () => {
  it('猜、量、說話、再賭一次', async () => {
    const { game, states, guess } = open();
    expect($('#b-go').disabled).toBe(true);
    guess(3);
    await game.go();
    expect($('[data-told]').textContent).toBe('3 對 7');
    expect($('#b-go').textContent).toBe('再賭一次');
    $('#b-go').click();
    expect(states).toEqual(['armed', 'running', 'told', 'ask']);
  });

  it.each([
    ['量到一半壞了', { measure: async () => { throw new Error('壞了'); } }],
    ['還沒開始量就壞了', { measure: () => { throw new Error('壞了'); } }],
    ['判語壞了', { verdict: () => { throw new Error('壞了'); } }],
  ])('%s：講得出是誰，按鍵退回能再按的樣子，不會一直「…」', async (_, broken) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { game, guess } = open(broken);
    guess(3);
    await game.go();
    expect(game.state).toBe('armed');
    expect($('#b-go')).toMatchObject({ disabled: false, textContent: '量' });
    expect(log).toHaveBeenCalledOnce();
    // 不猜直接量的，退回去還是可以不猜直接量
    const blank = open(broken);
    $('[data-skip]').click();
    await new Promise((done) => setTimeout(done));
    expect(blank.game.state).toBe('ask');
  });

  it('壞過一次，再按就是重新量', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let first = true;
    const { game, guess } = open({ measure: async () => { if (first) { first = false; throw new Error('壞了'); } return 7; } });
    guess(3);
    await game.go();
    await game.go();
    expect(game.state).toBe('told');
  });

  it('換一題，問題和說明一起換', () => {
    open().game.pose('新的問題', '新的說明');
    expect($('.ask').textContent).toBe('新的問題');
    expect($('.how').textContent).toBe('新的說明');
  });

  it('量的時候按鍵撐著原來的寬度，量完就放開', async () => {
    Object.defineProperty($('#b-go'), 'offsetWidth', { value: 110 });
    let done = (_: number) => {};
    const { game, guess } = open({ measure: () => new Promise<number>((r) => (done = r)) });
    guess(3);
    const run = game.go();
    expect($('#b-go').style.minWidth).toBe('110px');
    done(7);
    await run;
    expect($('#b-go').style.minWidth).toBe('');
  });
});

describe('零件的小地方', () => {
  it('撥桿也可以鎖住，鎖住就扳不動', () => {
    document.body.innerHTML = '<button id="t" aria-checked="false"></button>';
    const flips: boolean[] = [];
    const t = toggle('t', (on) => flips.push(on));
    t.disabled = true;
    t.el.click();
    t.disabled = false;
    t.el.click();
    expect(flips).toEqual([true]);
  });

  it('小數點包起來，讀到的字不變', () => {
    const el = document.createElement('b');
    for (const [text, dots] of [['1.2 N/m', 1], ['v1.2.3', 2], ['.5', 1], ['完。', 0], ['3. 說明', 0], ['沒有點', 0]] as const) {
      writeNumber(el, text);
      expect(el.textContent).toBe(text);
      expect(el.querySelectorAll('.ph-dot')).toHaveLength(dots);
    }
  });

  it('等的時間跟著 dt 走：舞台停了就一直等，回來從原地接下去', async () => {
    const rests = createRests();
    let up = false;
    void rests.rest(0.5).then(() => (up = true));
    for (let i = 0; i < 20; i++) rests.tick(1 / 60);
    await Promise.resolve();
    expect(up).toBe(false);
    for (let i = 0; i < 11; i++) rests.tick(1 / 60);
    await Promise.resolve();
    expect(up).toBe(true);
  });
});
