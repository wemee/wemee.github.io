import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMOTION_PRESETS } from '@/lib/face/emotions';
import { createRng } from '@/lib/kit/rng';
import type { Result } from './blocks';
import { Mind, answerable, normalize, rephrased, type Beat } from './mind';

const mind = (hour = 14) => new Mind({ rng: createRng(1), hour });
const lintel = (beats: Beat[]) => beats.map((b) => b.lintel).filter(Boolean);
const ask = (m: Mind, q: string, r: Result) => [...lintel(m.release(q)), '→', ...lintel(m.land(r))].join(' ');

describe('看懂問題', () => {
  it('標點、空白、句尾語助詞不影響是不是同一題', () => {
    expect(normalize('明天會下雨嗎？')).toBe(normalize(' 明天會下雨 '));
    expect(normalize('ＯＫ嗎')).toBe('ok');
  });
  it('加幾個字換說法看得出來，不同天是不同題', () => {
    expect(rephrased('我該不該離職', '我到底該不該離職')).toBe(true);
    expect(rephrased('今天會下雨', '明天會下雨')).toBe(false);
    expect(rephrased('加班', '今天要加班')).toBe(false);
  });
  it('只答是非', () => {
    for (const q of ['明天會下雨嗎', '該不該離職', '他有沒有喜歡我', '要不要買', '去澎湖好不好', '今天加班']) expect(answerable(q), q).toBe(true);
    for (const q of ['晚餐吃什麼', '誰偷吃我的布丁', '幾點下班', '為什麼又是我', '要怎麼變有錢']) expect(answerable(q), q).toBe(false);
  });
});

describe('反應', () => {
  it('連三個聖筊：還差一個 → 三筊皆聖 → 張嘴只掉出沙', () => {
    const m = mind();
    ask(m, '今天可以準時下班嗎', 'sheng');
    expect(ask(m, '今天可以準時下班嗎', 'sheng')).toContain('還差一個');
    const beats = [...m.release('今天可以準時下班嗎'), ...m.land('sheng')];
    expect(lintel(beats)).toEqual(['屏氣凝神', '三筊皆聖', '有口難言']);
    expect(beats.map((b) => b.cue).filter(Boolean)).toEqual(['gong', 'seal', 'mumble', 'sand']);
    expect(m.blessed).toBe(3);
  });

  it('聖筊之後再擲同一題不算凹（本來就要連三個）', () => {
    const m = mind();
    ask(m, '要買嗎', 'sheng');
    expect(lintel(m.release('要買嗎'))).toEqual([]);
  });

  it('陰筊之後一直問：方才問過 → 又是這題 → 充耳不聞但偷看，凹到就說被你凹到', () => {
    const m = mind();
    ask(m, '可以請假嗎', 'yin');
    expect(ask(m, '可以請假嗎', 'yin')).toBe('方才問過 → 說了不行');
    expect(ask(m, '可以請假嗎？', 'xiao')).toContain('又是這題');
    ask(m, '可以請假嗎', 'yin');
    const flying = m.release('可以請假嗎');
    expect(flying[0]).toMatchObject({ mood: 'ignore', lintel: '充耳不聞' });
    const landed = m.land('sheng');
    expect(landed[0].mood).toBe('peek');
    expect(lintel(landed)).toEqual(['被你凹到']);
  });

  it('筊還在空中就換題目：結果算上一題的，新的那題從頭來', () => {
    const m = mind();
    m.release('明天會下雨嗎');
    m.anew();
    m.turnTo('後天呢');
    expect(m.movedOn).toBe(true);
    m.land('sheng');
    expect(m.movedOn).toBe(false);
    expect(m.tosses).toEqual([]);
    m.turnTo('明天會下雨嗎');
    expect(m.tosses).toEqual(['sheng']);
  });

  it('心中默念的也能換一題：連兩個聖筊不會帶過去', () => {
    const m = mind();
    ask(m, '', 'sheng');
    ask(m, '', 'sheng');
    expect(m.blessed).toBe(2);
    m.anew();
    m.turnTo('');
    expect(m.blessed).toBe(0);
  });

  it('換湯不換藥會被看出來，而且沿用舊帳', () => {
    const m = mind();
    ask(m, '我該不該離職', 'yin');
    expect(lintel(m.release('我到底該不該離職'))).toEqual(['新瓶舊酒']);
    m.land('yin');
    expect(m.tosses).toEqual(['yin', 'yin']);
  });

  it('換題目，下聯就換一副；換回來舊帳還在', () => {
    const m = mind();
    ask(m, '甲可以嗎', 'yin');
    m.turnTo('乙可以嗎');
    expect(m.tosses).toEqual([]);
    ask(m, '乙可以嗎', 'xiao');
    m.turnTo('甲可以嗎');
    expect(m.tosses).toEqual(['yin']);
  });

  it('沒寫問題也能擲，而且不會被當成一直問同一題', () => {
    const m = mind();
    expect(ask(m, '', 'yin')).toContain('心中默念');
    expect(lintel(m.release(' '))).toEqual(['心中默念']);
    expect(m.tosses).toEqual([]);
  });

  it('沒寫問題，連三個聖筊照樣算數', () => {
    const m = mind();
    for (let i = 0; i < 3; i++) ask(m, '', 'sheng');
    expect(m.blessed).toBe(3);
  });

  it('連三個陰筊它陪你難過，連三個笑筊笑到流淚', () => {
    const m = mind();
    for (const r of ['yin', 'yin'] as Result[]) ask(m, '會中嗎', r);
    expect(ask(m, '會中嗎', 'yin')).toContain('陪你難過');
    for (const r of ['xiao', 'xiao'] as Result[]) ask(m, '會胖嗎', r);
    expect(ask(m, '會胖嗎', 'xiao')).toContain('笑到流淚');
  });

  it('半夜比較兇', () => {
    expect(mind(2).base).toBe('grumpy');
    expect(lintel(mind(2).greet())[0]).toBe('三更半夜');
    expect(ask(mind(2), '睡不著會怎樣嗎', 'yin')).toContain('回去睡覺');
    expect(mind(14).base).toBe('neutral');
  });

  it('鼻子戳三下就打噴嚏', () => {
    const m = mind();
    expect(m.poke(true)).not.toBe('sneeze');
    expect(m.poke(true)).not.toBe('sneeze');
    expect(m.poke(true)).toBe('sneeze');
  });

  it('橫批一定是四個字，用到的表情都存在，時間往前走', () => {
    const src = readFileSync(path.join(__dirname, 'mind.ts'), 'utf8');
    const inSource = [...src.matchAll(/lintel[:=]? ?[^\n]*/g)].flatMap((l) => [...l[0].matchAll(/'([一-龥]+)'/g)].map((x) => x[1]));
    expect(inSource.length).toBeGreaterThan(25);
    for (const line of inSource) expect([...line].length, line).toBe(4);

    const rng = createRng(9);
    const m = new Mind({ rng, hour: 3 });
    for (let i = 0; i < 300; i++) {
      const q = rng.pick(['甲', '乙可以嗎', '', '晚餐吃什麼']);
      for (const beats of [m.release(q), m.land(rng.pick(['sheng', 'xiao', 'yin']))]) {
        let last = -1;
        for (const b of beats) {
          expect(b.at).toBeGreaterThan(last);
          last = b.at;
          if (b.mood) expect(EMOTION_PRESETS[b.mood]).toBeDefined();
          if (b.lintel) expect([...b.lintel].length).toBe(4);
        }
      }
    }
  });
});
