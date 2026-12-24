import { describe, expect, it } from 'vitest';
import CLOCK from '@/lib/lab/agent/clock.json';
import EXAM from '@/lib/lab/agent/exam.json';
import FAN from '@/lib/lab/agent/fan.json';
import REACT from '@/lib/lab/agent/react.json';
import RELAY from '@/lib/lab/agent/relay.json';
import SCROLL from '@/lib/lab/agent/scroll.json';
import SWITCH from '@/lib/lab/agent/switchboard.json';
import { calculator, lastNumber, misread, oneStep, parseAction, readTime, route, taipeiTime, wordCount } from '@/lib/lab/agent/tools';
import { ask, count } from './01-what-is-agent';
import { scan, spoken } from './02-tool-calling';
import { right, runReact } from './03-react-loop';
import { connect, TOOLS } from './04-tool-routing';
import { remember, sentChars, TOTAL as ALL_CHARS } from './05-memory';
import { judge, ranked, scores } from './06-rag';
import { gist, near, relay } from './07-multi-agent';
import { key, pass, points, sit, TOTAL, trail } from './08-project';

const SIMPLIFIED = /[们这为来时国会对发说过还没问题点钟网页实现开关闭数据]/;

describe('工具：跟 notebook 的 Python 算得一模一樣', () => {
  // 右邊是用 Python 的 eval 真的跑出來的字
  it.each([
    ['65*7', '455'],
    ['455*0.8', '364.0'],
    ['23725/45', '527.2222222222222'],
    ['19760 / 3', '6586.666666666667'],
    ['7830 + 7830 * 0.1', '8613.0'],
    ['2**100', '1267650600228229401496703205376'],
    ['-7//2', '-4'],
    ['-7%3', '2'],
    ['7.5%2', '1.5'],
    ['10/2', '5.0'],
    ['0.1+0.2', '0.30000000000000004'],
    ['-2**2', '-4'],
    ['2**-1', '0.5'],
    ['9999999999999999*3', '29999999999999997'],
    ['350-186.6', '163.4'],
    ['508/101', '5.02970297029703'],
    ['100000*(1+0.017)**3', '105187.19129999996'],
    ['1/3000000', '3.3333333333333335e-07'],
    ['1/0', '錯誤：division by zero'],
    ["len('a')", '錯誤：只接受數字與 + - * / ( ) . %'],
    ['1e5', '錯誤：只接受數字與 + - * / ( ) . %'],
  ])('calculator(%s) = %s', (expression, out) => expect(calculator(expression)).toBe(out));

  it('len() 數的是字，不是位元組', () => {
    expect(wordCount('床前明月光')).toBe('5 個字元');
    expect(wordCount('😀a')).toBe('2 個字元');
  });

  it('台北時間不管訪客在哪個時區都一樣', () => expect(taipeiTime(Date.UTC(2026, 11, 24, 16, 5, 9))).toBe('2026-12-25 00:05:09'));

  it('參數給錯時，訊息跟 Python 一樣', () => {
    expect(route('calculator', { text: '1' })).toBe("參數錯誤：calculator() got an unexpected keyword argument 'text'");
    expect(route('word_count', {})).toBe("參數錯誤：word_count() missing 1 required positional argument: 'text'");
    expect(route('weather', {})).toContain('沒有名為 weather 的工具');
    expect(route('calculator', { expression: '1234*5678' })).toBe('7006652');
  });

  it('解析：少了冒號、全形冒號都抓不到', () => {
    expect(parseAction('Action: calculator\nAction Input: {"expression": "1+1"}')).toEqual({ name: 'calculator', args: { expression: '1+1' } });
    expect(parseAction('Action:calculator').name).toBe('calculator');
    for (const bad of ['Action calculator', 'Action：calculator', 'action: calculator', 'Action: 現在', '']) expect(parseAction(bad).name).toBeNull();
    expect(parseAction('Action: calculator\nAction Input: {壞掉}')).toEqual({ name: 'calculator', args: {} });
  });

  it('one_step 只留第一個動作', () => {
    expect(oneStep('Thought: 想\nAction: a\nAction Input: {"x": 1}\nThought: 又想\nAction: b\nFinal Answer: 3')).toBe('Thought: 想\nAction: a\nAction Input: {"x": 1}');
    expect(oneStep('Thought: 想\nFinal Answer: 3')).toBe('Thought: 想\nFinal Answer: 3');
  });

  it('一句話裡最後一個數字', () => {
    expect(lastNumber('4 × 3 = 12')).toBe(12);
    expect(lastNumber('等於 70,8512。')).toBe(708512);
    expect(lastNumber('我不知道')).toBeNull();
  });
});

describe('01 停住的鐘', () => {
  it.each([
    ['目前時間為14:30。', 14, 30],
    ['現在台北時間是晚上10:49（UTC+8）。', 22, 49],
    ['6:30 PM', 18, 30],
    ['目前時間為晚上10點30分。', 22, 30],
    ['早上8點', 8, 0],
  ])('%s', (said, h, m) => expect(readTime(said)).toEqual({ h, m }));
  it('說不出來就是 null', () => expect(readTime('目前無法直接提供台北時間，請查看您的時鐘。')).toBeNull());

  it('溫度 0 一百次都是 14:30；溫度 1 是 72 種', () => {
    expect(count(ask(0, 100), '09:00:00')).toEqual({ said: 100, kinds: 1, silent: 0, right: 0 });
    expect(count(ask(0, 100), '14:30:59').right).toBe(100);
    expect(count(ask(1, 100), '99:99')).toMatchObject({ said: 81, kinds: 72, silent: 19 });
  });
  it('每個溫度都錄滿一百句，沒有簡體字', () => {
    for (const [t, tape] of CLOCK as [number, string[]][]) {
      expect(tape.length).toBe(t ? 100 : 1);
      expect(tape.join('')).not.toMatch(SIMPLIFIED);
    }
  });
});

describe('02 讀帶機', () => {
  it('讀到哪裡、斷在哪裡', () => {
    expect(scan('Action: get_current_time')).toEqual({ literal: [0, 7], name: [8, 24], stuck: null });
    expect(scan('Action get_current_time')).toEqual({ literal: [0, 6], name: null, stuck: 6 });
    expect(scan('Action：get')).toMatchObject({ name: null, stuck: 6 });
    expect(scan('Action: 時鐘')).toMatchObject({ literal: [0, 7], name: null, stuck: 8 });
    expect(scan('').stuck).toBe(0);
  });
  it('一天的每一分鐘都換得出一句完整的話', () => {
    for (let m = 0; m < 1440; m++) {
      const p = (n: number) => String(n).padStart(2, '0');
      const said = spoken(`2026-12-24 ${p(Math.floor(m / 60))}:${p(m % 60)}:07`);
      expect(said).not.toMatch(/[{}]|undefined/);
      expect(said).not.toMatch(SIMPLIFIED);
    }
  });
  it('課文說的：中午 12 點那個小時，23 次被說成下午 2 點', () => {
    const noon = Array.from({ length: 60 }, (_, m) => spoken(`2026-12-24 12:${String(m).padStart(2, '0')}:07`));
    expect(noon.filter((s) => s.includes('下午2點')).length).toBe(23);
  });
  it('唸錯的才標紅：一天 24 次，都是真的唸錯', () => {
    const p = (n: number) => String(n).padStart(2, '0');
    const wrong = Array.from({ length: 1440 }, (_, m) => `2026-12-24 ${p(Math.floor(m / 60))}:${p(m % 60)}:07`).filter((t) => misread(spoken(t), t));
    expect(wrong.length).toBe(24);
    expect(wrong.filter((t) => t.slice(11, 13) === '12').length).toBe(23);
    expect(wrong.filter((t) => t.slice(11, 13) !== '12').map((t) => [t.slice(11, 16), spoken(t)])).toEqual([['21:05', '現在台北時間是晚上9點55分7秒。']]);
    expect(readTime('早上3點2分7秒')).toEqual({ h: 3, m: 2 });
    // 只說到幾點、或說下午 1:05，都不算錯
    expect([misread('現在台北時間是早上8點。', '2026-12-24 08:40:00'), misread('現在台北時間是下午1:05。', '2026-12-24 13:05:00')]).toEqual([false, false]);
  });
});

describe('03 來回穿線', () => {
  const tapes = REACT as any[];
  it('瀏覽器算出來的，和錄音那時 Python 算出來的一樣', () => {
    const real = [['19760', '6586.666666666667'], ['527.2222222222222'], ['455', '364.0'], ['12600.0']];
    tapes.forEach((t, i) => expect(runReact(t, true, 6).turns.map((x) => x.obs).filter((x) => x !== null)).toEqual(real[i]));
  });
  it('切斷就答對前三題；不切斷只有飲料那題矇對，工具一次都沒跑', () => {
    const marks = (cut: boolean) => tapes.map((t) => right(runReact(t, cut, 6).answer!, t.truth));
    expect(marks(true)).toEqual([true, true, true, false]);
    expect(marks(false)).toEqual([false, false, true, false]);
    for (const t of tapes) expect(runReact(t, false, 6).turns.every((x) => x.obs === null)).toBe(true);
  });
  it('課文說的：不切斷，它自己編了 6300 和 55.0', () => {
    expect([0, 1].map((i) => runReact(tapes[i], false, 6).turns[0].fake)).toEqual(['6300', '55.0']);
  });
  it('步數不夠就沒有答案', () => expect(runReact(tapes[0], true, 2)).toMatchObject({ answer: null, turns: [{ obs: '19760' }, { obs: '6586.666666666667' }] }));
  it('沒有簡體字', () => expect(JSON.stringify(tapes)).not.toMatch(SIMPLIFIED));
});

describe('04 電話總機', () => {
  const [CALC, WC, WEATHER] = SWITCH.desc;
  const marks = (a: string, b: string) => connect(a, b).map((l) => l.right);
  it('說明寫對全對；計算機說成查天氣，四題全錯', () => {
    expect(marks(CALC, WC)).toEqual([true, true, true, true]);
    expect(marks(WEATHER, WC)).toEqual([false, false, false, false]);
  });
  it('兩張說明對調：兩支都打不通，跑去看時鐘', () => {
    const lines = connect(WC, CALC);
    expect(lines.filter((l) => l.right).length).toBe(1);
    expect(lines.some((l) => l.calls.some((c) => c.tool === TOOLS.indexOf('get_current_time')))).toBe(true);
    expect(lines.flatMap((l) => l.calls).filter((c) => !c.ok).length).toBeGreaterThan(0);
  });
  it('十六種搭配都錄了，沒有簡體字', () => {
    expect(Object.keys(SWITCH.runs).length).toBe(SWITCH.desc.length ** 2);
    expect(JSON.stringify(SWITCH)).not.toMatch(SIMPLIFIED);
  });
});

describe('05 紙捲', () => {
  const [peanut, name, when] = SCROLL.asks.map((a) => a.q);
  it('剪掉過敏那句就說可以吃；換成摘要又說不可以', () => {
    for (const n of [10, 12]) expect(remember(peanut, n, false)).toMatchObject({ knows: true, answer: '不可以，因為你對花生過敏。' });
    for (const n of [2, 4, 6, 8]) expect(remember(peanut, n, false).knows).toBe(false);
    for (const n of [2, 4, 6, 8, 10]) expect(remember(peanut, n, true).knows).toBe(true);
    expect(remember(peanut, 8, false).answer).toBe('可以，花生糖是安全的零食。');
  });
  it('名字和時間在第一則，少寄任何一則都答不出來', () => {
    for (const q of [name, when])
      for (const n of [2, 4, 6, 8, 10]) {
        expect(remember(q, n, false).knows).toBe(false);
        expect(remember(q, n, true).knows).toBe(true);
      }
  });
  it('課文的字數：全部 181，最近八則 101，摘要 40', () => {
    expect([ALL_CHARS, sentChars(0), sentChars(4), [...SCROLL.summary['8']].length, sentChars(12)]).toEqual([181, 181, 101, 40, 0]);
  });
  it('課文說的：小明沒講過公園，摘要裡卻有', () => {
    expect(SCROLL.history.filter((m) => m.role === 'user').map((m) => m.content).join('')).not.toContain('公園');
    expect(SCROLL.history[1].content).toContain('公園');
    expect(SCROLL.summary['8']).toContain('公園');
  });
  it('沒有簡體字', () => expect(JSON.stringify(SCROLL)).not.toMatch(SIMPLIFIED));
});

describe('06 扇形', () => {
  it('瀏覽器算的內積，和 Python 的 kb_vecs @ q 一樣', () => {
    // sentence-transformers 算出來的，壓成 int16 之後誤差在萬分之一以內
    const python = [0.37389, 0.13289, 0.33838, 0.20153, 0.35519, 0.10305, 0.0929, 0.14276, 0.09141, 0.01963];
    scores(0).forEach((s, i) => expect(s).toBeCloseTo(python[i], 3));
    expect(ranked(scores(0)).slice(0, 3).map((i) => FAN.cards[i][0])).toEqual(['玉山', '台北101', '日月潭']);
  });
  it('兩張不知道，三張答對；拿掉規定就編一個', () => {
    const said = (key: string) => judge((FAN.runs as Record<string, string>)[key], '748');
    expect(['0-1-1', '0-2-1', '0-3-1', '0-4-1', '0-2-0'].map(said)).toEqual(['unknown', 'unknown', 'right', 'right', 'wrong']);
  });
  it('課文說的：不給卡片、也不叫它說不知道，它答 72 公尺還附出處', () => {
    expect((FAN.runs as Record<string, string>)['0-0-0']).toContain('72 公尺 [1]');
    for (const tape of [FAN.runs, EXAM.runs, SWITCH.runs]) expect(JSON.stringify(tape)).not.toMatch(/\d\s?米|函數/);
  });
  it('給分：千分位的逗號不影響', () => {
    expect(judge('海拔是 3,952 公尺 [1]。', '3952')).toBe('right');
    expect(judge('海拔是 3,992 公尺 [1]。', '3952')).toBe('wrong');
  });
  it('每題每種 k 都有錄音，沒有簡體字', () => {
    expect(Object.keys(FAN.runs).length).toBe(FAN.asks.length * 6 * 2);
    expect(JSON.stringify([FAN.cards, FAN.runs])).not.toMatch(SIMPLIFIED);
  });
});

describe('07 交接', () => {
  const tasks = RELAY.map((t) => t.task);
  it('同一份計畫：沒交接四題全錯，有交接對三題，連整件任務也交又全錯', () => {
    const score = (known: boolean, whole: boolean) => tasks.map((t) => relay(t, known, whole).ok);
    expect(score(false, false)).toEqual([false, false, false, false]);
    expect(score(true, false)).toEqual([true, true, true, false]);
    expect(score(true, true)).toEqual([false, false, false, false]);
  });
  it('課文的數字：5888 → 4889 → 698.43；沒交接是 0.857', () => {
    expect(relay(tasks[0], true, false).legs.map((l) => gist(l.result))).toEqual(['5888', '4889', '698.43']);
    expect(relay(tasks[0], true, false).truth).toBe('698.43');
    expect(relay(tasks[0], false, false).final).toContain('0.857142857142857');
    expect(relay(tasks[0], false, false).legs[1].calls[0]).toMatchObject({ text: 'get_current_time()', obs: '2026-12-24 14:05:33' });
  });
  it('課文說的：整件任務也交出去，兩題是少了括號、兩題是第一位就做完了', () => {
    const all = tasks.map((t) => relay(t, true, true));
    expect(all[0].legs[0].calls).toEqual([{ text: 'calculator("128 * 46 - 999 / 7")', brief: '128 * 46 - 999 / 7', obs: '5745.285714285715' }]);
    expect(gist(all[0].legs[1].result)).toBe('4746.29');
    expect(all.map((r) => r.early)).toEqual([false, true, true, false]);
  });
  it('課文說的：最後一個任務，第三位拿到 2500 卻沒有減 100', () => {
    const { legs, truth } = relay(tasks[3], true, false);
    expect([legs[2].step, legs[2].baton, gist(legs[2].result), truth]).toEqual(['最後減掉 100', '2500', '2500', '2400']);
  });
  it('日期不能當成數字給分', () => {
    expect(near('2026-12-24 14:05:33 - 999 = 2016-12-24 14:05:33', '33')).toBe(false);
    expect(near('4889 / 7 = 698.4285714285714', '4889/7')).toBe(true);
  });
  it('沒有簡體字', () => expect(JSON.stringify(RELAY)).not.toMatch(SIMPLIFIED));
});

describe('08 考卷', () => {
  it('給分：正解四捨五入來的才算', () => {
    expect(EXAM.exam.map((e) => key(e.truth))).toEqual(['3444', '350', '364', '748', '163.4', '7006652', '5.03', '90', '1.17', '16']);
    expect(['5', '5.03', '約 5.0 公尺', '5.04', '4.37', '508'].map((a) => pass(a, '508/101'))).toEqual([true, true, true, false, false, false]);
    // 心算的 7000152 只差 0.09%，還是錯
    expect([pass('7,006,652', '1234*5678'), pass('7000152', '1234*5678'), pass(null, '16')]).toEqual([true, false, false]);
    // 163.4 寫成 163 可以，寫成 160 不行
    expect([pass('163 公里', '350-186.6'), pass('160 公里', '350-186.6')]).toEqual([true, false]);
  });
  it('三個模型、四種工具，每題都有錄音', () => {
    expect(Object.keys(EXAM).sort()).toEqual(['exam', 'models', 'runs']);
    expect(EXAM.models).toEqual(['0.5B', '1.5B', '3B']);
    expect(Object.keys(EXAM.runs).length).toBe(12);
    for (const run of Object.values(EXAM.runs)) expect(run.length).toBe(TOTAL);
    expect(JSON.stringify(EXAM)).not.toMatch(SIMPLIFIED);
  });
  it('錄到的工具結果，和這裡的計算機一樣', () => {
    for (const { steps } of Object.values(EXAM.runs).flat()) for (const [tool, input, got] of steps) if (tool === 'calculator' && /^\d/.test(got)) expect(calculator(input)).toBe(got);
  });
  it('課文的分數：0、40、60；兩支工具收走剩 0、30、0', () => {
    expect(EXAM.models.map((m) => points(m, true, true))).toEqual([0, 40, 60]);
    expect(EXAM.models.map((m) => points(m, false, false))).toEqual([0, 30, 0]);
    expect(points('1.5B', true, false)).toBe(50);
  });
  it('0.5B 怎麼關工具都是 0 分，可是交了幾題不一樣：那句話要分開說', () => {
    const given = (search: boolean, calc: boolean) => sit('0.5B', search, calc).filter((r) => r.answer !== null).length;
    for (const [s, c] of [[true, true], [true, false], [false, true], [false, false]]) expect(points('0.5B', s, c)).toBe(0);
    expect([given(true, true), given(false, false)]).toEqual([0, 3]);
  });
  it('課文說的：1.5B 只有兩題用工具，3B 題題都用；3B 那四題是步數用完', () => {
    const used = (m: string) => sit(m, true, true).filter((r) => r.steps.length).length;
    expect([used('1.5B'), used('3B')]).toEqual([2, 10]);
    expect(sit('1.5B', true, true)[5]).toMatchObject({ steps: [], answer: '1234 乘以 5678 等於 700012。' });
    const lost = sit('3B', true, true).filter((r) => !r.ok);
    expect(lost.map((r) => [r.answer, r.steps.length])).toEqual(Array(4).fill([null, 5]));
    expect(sit('3B', true, true)[5].steps).toEqual(Array(5).fill(['calculator', '1234*5678', '7006652']));
    expect([2, 5].map((i) => sit('0.5B', true, true)[i].steps[0][2])).toEqual(['364.0', '7006652']);
    expect(sit('0.5B', true, true).every((r) => r.answer === null)).toBe(true);
    expect([trail(sit('3B', true, true)[5].steps), trail(sit('0.5B', true, true)[2].steps), trail([])]).toEqual(['calculator ×5', 'calculator → 沒照格式寫 ×4', '']);
  });
});
