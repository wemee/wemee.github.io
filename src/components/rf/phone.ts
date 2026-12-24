/**
 * 手機收訊畫面（Phone.astro）。
 *   const phone = mountPhone(document.querySelector('#phone')!);
 *   phone.signal(link.marginDb);           // 格數；null 是沒有服務
 *   phone.message('failed', '未送達');      // idle｜sending｜failed｜sent
 *   phone.reply('收到，路上小心。');
 * 沒有訊號卻送達了，就是別人幫忙傳的：左上角自己換成「有人接力」，不畫空的格子。
 */
export type MessageState = 'idle' | 'sending' | 'failed' | 'sent';

/**
 * 餘裕 dB → 幾格。每家手機的算法都不一樣，沒有標準，這是我們自己訂的：
 * 0 dB 以下沒有，之後每多大約 12 dB 多一格。
 */
export function signalBars(marginDb: number | null): 0 | 1 | 2 | 3 | 4 {
  if (marginDb === null || marginDb < 0) return 0;
  return Math.min(4, 1 + Math.floor(marginDb / 12)) as 1 | 2 | 3 | 4;
}

const WORDS: Record<MessageState, string> = { idle: '', sending: '傳送中', failed: '未送達', sent: '已送達' };

export function mountPhone(el: HTMLElement) {
  const $ = (s: string) => el.querySelector<HTMLElement>(s)!;
  const [service, bars, bubble, word, reply] = ['.service', '.bars', '.bubble', '.state b', '.reply'].map($);
  let named = '';
  const status = () => {
    const relayed = !named && el.dataset.state === 'sent';
    el.toggleAttribute('data-relayed', relayed);
    service.textContent = named || (relayed ? '有人接力' : '沒有服務');
  };
  return {
    el,
    signal(marginDb: number | null, name = '有訊號') {
      const n = signalBars(marginDb);
      bars.dataset.bars = String(n);
      named = n ? name : '';
      status();
    },
    text(message: string) {
      bubble.textContent = message;
    },
    message(state: MessageState, note = WORDS[state]) {
      el.dataset.state = state;
      word.textContent = note;
      status();
    },
    reply(text: string | null) {
      reply.hidden = !text;
      reply.textContent = text ?? '';
    },
  };
}

export type Phone = ReturnType<typeof mountPhone>;
