/** 頁面上會跟著數字變的 HTML。建置時（gcdlcm.astro）和瀏覽器裡（app.ts）用同一份，第一眼就有答案 */
import { abs, countDivisors, divisors, euclid, gcdAll, ladder, lcmAll, shares } from './arith';
import type { Job } from './jobs';
import type { Factor } from './prime';

/** 三位一撇。撇是用 CSS 畫的，選起來複製才會是乾淨的數字；也讓很長的數字有地方可以折行 */
export function digits(n: bigint | string): string {
  const s = String(n);
  const [sign, body] = s.startsWith('-') ? ['−', s.slice(1)] : ['', s];
  if (body.length < 5) return sign + body;
  const head = body.length % 3 || 3;
  const groups = [body.slice(0, head), ...(body.slice(head).match(/\d{3}/g) ?? [])];
  const last = groups.pop();
  return sign + groups.map((g) => `<i class="k">${g}</i><wbr>`).join('') + last;
}

/** 字太長就縮小，分幾級就好，打字的時候才不會一直跳 */
export const sizeOf = (text: string): 'xl' | 'l' | 'm' | 's' | 'xs' => {
  const n = text.length;
  return n <= 7 ? 'xl' : n <= 12 ? 'l' : n <= 22 ? 'm' : n <= 48 ? 's' : 'xs';
};

/** 長到要在框框裡捲的時候，先說有幾位 */
const howLong = (n: bigint): string | undefined => (sizeOf(String(n)) === 'xs' ? `${String(n).length} 位數` : undefined);

export const cellHTML = (value: string, i: number): string => `
<div class="cell" data-size="${sizeOf(value)}">
  <label class="blank" data-v="${value.replace(/[&"<]/g, '')}"><span class="sr">第 ${i + 1} 個數</span><input type="text" inputmode="numeric" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${value.replace(/[&"<]/g, '')}" /></label>
  <button type="button" class="parts"></button>
</div>`;

/** 質因數分解寫成 HTML，次方用真的上標 */
export const factorsHTML = (job: Job): string => {
  const parts = job.factors.map((f) => digits(f.prime) + (f.power > 1 ? `<sup>${f.power}</sup>` : ''));
  if (job.rest > 1n) parts.push(`<span class="rest">（還有 ${String(job.rest).length} 位數沒拆開）</span>`);
  return parts.join(' × ');
};

export interface Answer {
  label: string;
  /** HTML */
  value: string;
  /** 複製用的純文字；沒有就不能複製 */
  copy?: string;
  /** 按下去看哪一張圖 */
  view?: 'floor' | 'stack' | 'common' | 'all';
  /** 底下一小行 */
  small?: string;
  busy?: boolean;
}

export const isPrimeJob = (job: Job): boolean => job.state === 'done' && job.factors.length === 1 && job.factors[0].power === 1;

/** 一個數：是不是質數、怎麼拆 */
export function answersOne(n: bigint, job: Job): Answer[] {
  if (n < 2n && n >= 0n)
    return [
      { label: '質數檢查', value: '不是質數', small: n ? '1 自己一國：不是質數，也不是合數' : '質數從 2 開始算' },
      { label: '質因數分解', value: '沒得拆', small: n ? '一個質因數都沒有' : '什麼數都整除 0' },
    ];
  const prime = isPrimeJob(job);
  const known = prime || job.factors.length > 0 || job.curves > 0 || job.state === 'done';
  const minus = n < 0n ? '−1 × ' : '';
  const verdict: Answer = { label: '質數檢查', value: n < 0n ? '不是質數' : prime ? (job.sure ? '是質數' : '幾乎一定是質數') : known ? '不是質數' : '算算看' };
  if (n < 0n) verdict.small = '質數只算正的';
  else if (prime && !job.sure) verdict.small = '超過 3.3 × 10²⁴ 就不敢打包票：隨機檢查 40 輪都過關，看走眼的機會不到 10²⁴ 分之一';
  else if (prime) verdict.small = '除了 1 和自己，誰都除不盡';
  const split: Answer = { label: '質因數分解', value: minus + (factorsHTML(job) || digits(abs(n))) };
  if (job.state === 'done') split.copy = `${n} = ${n < 0n ? '-1 × ' : ''}${job.factors.map((f) => `${f.prime}${f.power > 1 ? `^${f.power}` : ''}`).join(' × ')}`;
  else if (job.state !== 'stopped') split.busy = true;
  return [verdict, split];
}

export function answersMany(ns: readonly bigint[]): Answer[] {
  const [g, l] = [gcdAll(ns), lcmAll(ns)];
  const two = ns.length === 2;
  const zeros = ns.filter((n) => !n).length;
  const ratio = two && g ? ns.map((n) => abs(n) / g).join(' : ') : '';
  const small = zeros === ns.length ? '每個數都整除 0，沒有最大的，習慣上寫 0'
    : zeros ? '什麼數都整除 0，所以 0 不影響'
    : g === 1n ? (two ? '互質：沒有共同的質因數' : '沒有大家都有的質因數')
    : ratio && ratio.length < 24 ? `約分之後 ${ratio}` : howLong(g);
  return [
    { label: '最大公因數', value: digits(g), copy: String(g), view: two ? 'floor' : 'common', small },
    { label: '最小公倍數', value: digits(l), copy: String(l), view: two ? 'stack' : 'all', small: zeros ? '0 的倍數只有 0' : howLong(l) },
  ];
}

const COPY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 8.5h11v12h-11zM15.5 8V3.5h-11v12H8" /></svg>';

export const answerHTML = (a: Answer, i: number): string => {
  const text = a.value.replace(/<[^>]+>/g, '');
  const body = `<small>${a.label}</small><b data-size="${sizeOf(text)}">${a.value}</b>`;
  const tail = a.busy
    ? '<button type="button" class="stop">不等了</button>'
    : a.copy !== undefined ? `<button type="button" class="copy" data-copy="${a.copy}" aria-label="複製${a.label}">${COPY}<span>好了</span></button>` : '';
  return `<div class="ans" data-i="${i}">${a.view ? `<button type="button" class="ans-go" data-view="${a.view}" aria-pressed="false">${body}</button>` : `<div class="ans-go">${body}</div>`}${tail}${a.small ? `<p>${a.small}</p>` : ''}</div>`;
};

/** 短除法 */
export function ladderHTML(ns: readonly bigint[]): string {
  const { rows, last } = ladder(ns.map(abs));
  const cells = (nums: readonly bigint[]) => nums.map((n) => `<td>${n}</td>`).join('');
  return `<table class="ladder"><caption class="sr">短除法</caption>${rows
    .map((r) => `<tr class="${r.common ? 'common' : 'some'}"><th scope="row">${r.by}</th>${cells(r.nums)}</tr>`)
    .join('')}<tr class="last"><th></th>${cells(last)}</tr></table>`;
}

/** 短除法底下那兩行：大家都除得盡的乘起來、整個 L 乘起來 */
export function ladderSums(ns: readonly bigint[]): { common: string; all: string } {
  const { rows, last } = ladder(ns.map(abs));
  const common = rows.filter((r) => r.common).map((r) => r.by);
  const all = [...rows.map((r) => r.by), ...last].filter((n) => n !== 1n);
  const say = (list: bigint[], total: bigint) => (list.length > 1 ? `${list.join(' × ')} = ${total}` : String(total));
  return { common: say(common, gcdAll(ns)), all: say(all, lcmAll(ns)) };
}

/**
 * 兩個數，算給你看：輾轉相除法和短除法。公因數、公倍數兩行一直都寫著，現在圖上是哪一個，就用 data-part-now 塗哪一行；
 * 換圖的時候才不會多一行、少一行，把底下的公式從手底下推走。太長的數不寫短除法。
 */
export function pairHTML(ns: readonly bigint[]): string {
  const [a, b] = ns.map(abs);
  const euclidean = `<h2>一直切正方形<small>輾轉相除法</small></h2>${euclidHTML(a, b)}`;
  if ([a, b].some((n) => String(n).length > 8)) return euclidean;
  const apart = gcdAll([a, b]) === 1n;
  const sum = ladderSums(ns);
  const line = (part: 'common' | 'all', how: string, text: string) => `<p class="sum"><small>${how}</small><span data-sum="${part}">${text}</span></p>`;
  return `${euclidean}<h2>學校教的寫法<small>短除法</small></h2>${
    // 互質的話一行都寫不出來，畫一張空的短除法沒有意思
    apart
      ? `<p>沒有一個質數能同時除盡兩個，左邊是空的。</p>${line('common', '最大公因數', '1')}${line('all', '最小公倍數：直接乘起來', `${a} × ${b} = ${a * b}`)}`
      : `<div class="small-ladder">${ladderHTML(ns)}</div>${line('common', '最大公因數：左邊乘起來', sum.common)}${line('all', '最小公倍數：整個 L 乘起來', sum.all)}`
  }`;
}

/**
 * 數字太多、短除法寫不下的時候：兩條質因數的算式，公倍數的每一項底下寫是誰出的。
 * most：公倍數最多列幾個質數，後面的只說還有幾個
 */
export function sharesHTML(ns: readonly bigint[], all: readonly (readonly Factor[])[], most = 40): string {
  const list = shares(all);
  const term = (prime: bigint, power: number, who = '') => `<span class="term"><b>${prime}${power > 1 ? `<sup>${power}</sup>` : ''}</b>${who && `<small>${who}的</small>`}</span>`;
  const row = (sum: string, title: string, how: string, terms: string[], none: string, more = 0) =>
    `<div class="row" data-sum="${sum}"><p><b>${title}</b>${how}</p><p class="terms">${terms.length ? terms.join('<i>×</i>') : `<span class="term"><b>${none}</b></span>`}${more ? `<i>× ⋯ 還有 ${more} 個質數</i>` : ''}</p></div>`;
  const who = (i: number) => (String(abs(ns[i])).length > 9 ? `第 ${i + 1} 個` : `${abs(ns[i])} `);
  const common = list.filter((s) => s.least);
  return `<div class="shares">${row('common', '最大公因數', '大家都有的', common.slice(0, most).map((s) => term(s.prime, s.least)), '1', Math.max(common.length - most, 0))}${row(
    'all', '最小公倍數', '每個質數，誰最多就用誰的', list.slice(0, most).map((s) => term(s.prime, s.most, who(s.by))), '1', Math.max(list.length - most, 0))}</div>`;
}

/** 輾轉相除的每一行。data-part 和圖上那一種磚同名，滑過去就一起亮 */
export function euclidHTML(a: bigint, b: bigint): string {
  const steps = euclid(abs(a), abs(b));
  const row = (i: number) => {
    const s = steps[i];
    const end = i === steps.length - 1;
    return `<li data-part="s${i}" role="button" tabindex="0"${end ? ' class="end"' : ''}><span>${s.big}</span> = <b>${s.small}</b> × ${s.times}${s.rest ? ` + ${s.rest}` : ''}</li>`;
  };
  const many = steps.length > 9;
  const ids = steps.map((_, i) => i);
  const head = many ? ids.slice(0, 5) : ids;
  return `<ol class="euclid">${head.map(row).join('')}${many ? `<li class="skip">⋯ 中間還有 ${steps.length - 8} 行</li>${ids.slice(-3).map(row).join('')}` : ''}</ol>`;
}

/** 全部的因數，太多就只列頭幾個 */
export function divisorsHTML(job: Job, most = 60): string {
  const count = countDivisors(job.factors);
  if (count === 2n && String(job.n).length > 40) return '<p>因數有 2 個：1 和它自己。</p>';
  if (count > 5000n || String(job.n).length > 40) return `<p>因數有 ${digits(count)} 個，這張紙寫不下。</p>`;
  const all = divisors(job.factors);
  const list = all.length > most ? all.slice(0, most) : all;
  return `<p>因數有 ${count} 個：</p><p class="divisors">${list.map((d, i) => `<span>${d}${i < all.length - 1 ? '、' : ''}</span>`).join('')}${all.length > most ? '⋯⋯' : ''}</p>`;
}
