/**
 * X 光片上那張紙：晶片抽到幾號、劇本寫了什麼。只管把籤變成 HTML。
 *
 * 平常一張籤一張紙。數字機的連莊區一秒抽三張多，一張一張換沒有人讀得到，
 * 所以換成一整張號碼單：紙不動，一格一格印上去，演過的劃掉，抽好還沒演的也已經印在後面。
 */
import { ARRIVALS } from './arrivals';
import { hanemonoBoard } from './boards';
import { limitOf, RANGE } from './core';
import { digipachi, mix } from './index';
import type { Session, Ticket } from './session';
import { beatAt, confidence } from './show';

const num = (n: number) => n.toLocaleString('zh-TW');
const clock = (s: number) => `${s < 10 ? '0' : ''}${s.toFixed(1)}`;
const V_SLOT = hanemonoBoard().wheel!.v;
const SPINS = digipachi.spec.stSpins;
/** 號碼單最多露出幾列。一列幾格看 CSS */
const ROWS = 6;
/** 一張紙待不到這麼多秒，就原地換字，不重演吐紙 */
const WORTH_FEEDING = 1.5;

/** 這齣戲有幾成是真的 */
function believe(session: Session, ticket: Ticket): string {
  const { draw, play } = ticket;
  if (play.id.startsWith('gate')) return '這段只有三顆燈，不騙人';
  const p = draw.phase === 'ST' ? digipachi.spec.stHitProb : (session.id === 'mix' ? mix : digipachi).spec.hitProb;
  const c = confidence(play.id, p, draw.phase) * 100;
  if (c === 0) return '沒聽牌，不可能中';
  if (c > 99.9) return '只有中了才會演';
  return `演 100 次，真的中 ${c < 1.5 ? c.toFixed(1) : Math.round(c)} 次`;
}

function ticketPaper(session: Session, ticket: Ticket): string {
  const { draw, play, no } = ticket;
  const gate = play.id.startsWith('gate');
  const stamp = gate ? (draw.hit ? '會開' : '不開') : draw.hit ? '中' : '沒中';
  const at = (draw.n / RANGE) * 100;
  const zone = (draw.limit / RANGE) * 100;
  const after = draw.hit && draw.phase === 'NORMAL'
    ? `<p class="after">同一張籤上還寫了：大當 ${draw.rounds} 回合，打完${draw.rush ? '進' : '不進'}連莊</p>`
    : '';
  const rows = play.beats.map((b, i) => {
    const line = b.say ? `<b>貓：「${b.say.trim()}」</b>` : '';
    const cue = b.cue ? `<i>${b.cue}</i>` : '';
    return `<li data-beat="${i}"><time>${clock(b.t)}</time><span>${line}${cue}</span></li>`;
  }).join('');
  const second = gate && draw.hit
    ? '<li class="blank"><time>第二幕</time><span><i>（空白。珠子過不過 V，要看珠子）</i></span></li>'
    : '';
  return `
    <header><span>第 ${num(no)} 張籤</span><span class="ago"></span></header>
    <div class="draw">
      <strong>${String(draw.n).padStart(5, '0')}</strong>
      <span>小於 ${num(draw.limit)} 才${gate ? '開門' : '算中'}<br>最大 ${num(RANGE - 1)}</span>
      <em class="${draw.hit ? 'yes' : 'no'}">${stamp}</em>
    </div>
    <div class="ruler"><i style="width:${Math.max(zone, 0.6)}%"></i><b style="left:${at.toFixed(2)}%"></b></div>
    ${after}
    <h2>《${play.title}》<span>${believe(session, ticket)}</span></h2>
    <ol>${rows}${second}</ol>`;
}

/** 連莊區的號碼單，先印好一百個空格 */
const sheetPaper = () => `
    <header><span>連莊區的 ${SPINS} 張籤</span><span class="ago"></span></header>
    <div class="draw">
      <strong><b class="nth">0</b><small>／${SPINS}</small></strong>
      <span>小於 ${num(limitOf(digipachi.spec.stHitProb))} 才算中<br>最大 ${num(RANGE - 1)}</span>
      <em class="no">沒中</em>
    </div>
    <div class="ruler"><i style="width:${(limitOf(digipachi.spec.stHitProb) / RANGE) * 100}%"></i></div>
    <h2><b></b><span></span></h2>
    <div class="cells"><ol>${'<li></li>'.repeat(SPINS)}</ol></div>`;

/** 羽根機沒有籤。攤開輪子，把每顆珠子落在哪一格點出來 */
function wheelPaper(session: Session): string {
  const dot = (deg: number, r: number, cls: string) => {
    const a = (deg / 180) * Math.PI - Math.PI / 2;
    return `<circle class="${cls}" cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="1.7"/>`;
  };
  const slot = V_SLOT * 360;
  const old = ARRIVALS.angles.map((deg, i) => dot(deg, 62 + ((i * 7) % 5) * 5.6, deg < slot ? 'v' : '')).join('');
  const live = session.arrivals.map((a, i) => dot(a.angle * 360, 62 + ((i * 7) % 5) * 5.6, a.v ? 'now v' : 'now')).join('');
  const end = slot * (Math.PI / 180) - Math.PI / 2;
  const edge = (r: number) => `${(Math.cos(end) * r).toFixed(1)} ${(Math.sin(end) * r).toFixed(1)}`;
  const inV = ARRIVALS.angles.filter((deg) => deg < slot).length + session.arrivals.filter((a) => a.v).length;
  const all = ARRIVALS.angles.length + session.arrivals.length;
  return `
    <header><span>找不到晶片</span><span>找不到劇本</span></header>
    <div class="wheel">
      <svg viewBox="-94 -94 188 188" aria-hidden="true">
        <path class="slot" d="M0 0 L0 -90 A90 90 0 0 1 ${edge(90)} Z"/>
        <circle class="rim" r="54"/><circle class="rim" r="90"/>${old}${live}
        <text x="${(Math.cos((end - Math.PI / 2) / 2) * 40).toFixed(1)}" y="${(Math.sin((end - Math.PI / 2) / 2) * 40 + 5).toFixed(1)}">V</text>
      </svg>
      <div>
        <h2>這台沒有東西可以看穿</h2>
        <p>一個點是一顆珠子，畫在它掉到輪子上的那一格。</p>
        <p>缺口佔一圈的 ${(V_SLOT * 100).toFixed(1)}%。掉下來 ${num(all)} 顆，進 V ${num(inV)} 顆，${((inV / all) * 100).toFixed(1)}%。</p>
        <p>結果沒有藏起來，是真的還沒發生。</p>
      </div>
    </div>`;
}

export function createPaper(box: HTMLElement) {
  let key = '';
  let beat = -1;
  let shown = '';

  const write = (selector: string, text: string) => {
    const el = box.querySelector<HTMLElement>(selector)!;
    if (el.textContent !== text) el.textContent = text;
    return el;
  };

  /** 吐一張新的 */
  const feed = (html: string, animate = true) => {
    box.innerHTML = html;
    box.classList.remove('fresh');
    if (!animate) return;
    void box.offsetWidth;
    box.classList.add('fresh');
  };

  /** 露出幾列看紙有多高，正在演的那一列後面留兩列，先抽好的才看得到 */
  const scroll = (index: number) => {
    let rows = ROWS + 1;
    do box.style.setProperty('--rows', String(--rows));
    while (rows > 1 && box.scrollHeight > box.clientHeight + 1);
    const cols = getComputedStyle(box.querySelector('ol')!).gridTemplateColumns.split(' ').length;
    const top = Math.min(Math.max(Math.floor(index / cols) - Math.max(rows - 3, 0), 0), SPINS / cols - rows);
    box.style.setProperty('--top', String(top));
  };

  const updateSheet = (session: Session) => {
    const { played, next } = session.run;
    const showing = !!session.show;
    const now = played.at(-1);
    const state = `${played.length}:${next.length}:${showing}`;
    if (state === shown) return;
    shown = state;

    const cells = box.querySelectorAll<HTMLElement>('.cells li');
    const ruler = box.querySelector('.ruler')!;
    [...played, ...next].slice(0, SPINS).forEach((ticket, i) => {
      const { draw } = ticket;
      const li = cells[i];
      if (!li.textContent) {
        li.textContent = String(draw.n).padStart(5, '0');
        li.toggleAttribute('data-hit', draw.hit);
        ruler.insertAdjacentHTML('beforeend', `<b${draw.hit ? ' data-hit' : ''} style="left:${((draw.n / RANGE) * 100).toFixed(2)}%"></b>`);
      }
      const at = i < played.length - 1 || (i === played.length - 1 && !showing) ? 'done' : i === played.length - 1 ? 'now' : 'next';
      if (li.dataset.state !== at) li.dataset.state = at;
    });

    write('.nth', String(played.length));
    const stamp = write('.draw em', now?.draw.hit ? '中' : now ? '沒中' : '還沒抽');
    stamp.className = now?.draw.hit ? 'yes' : now ? 'no' : '';
    write('h2 b', now ? `《${now.play.title}》` : '等珠子進洞');
    write('h2 span', !now ? '' : now.draw.hit ? `大當 ${now.draw.rounds} 回合，打完再進連莊` : believe(session, now));
    const drawn = played.length + next.length;
    const ahead = !!next.at(-1)?.draw.hit;
    const over = now?.draw.hit || (played.length >= SPINS && !showing);
    write('.ago', over ? (now!.draw.hit ? `第 ${drawn} 張中了` : `${SPINS} 張都沒中`)
      : ahead ? `第 ${drawn} 張會中，還沒演到` : drawn ? `已經抽到第 ${drawn} 張` : '').toggleAttribute('data-ahead', ahead);
    scroll(Math.max(played.length - 1, 0));
  };

  return {
    /** 內容有變才動 DOM；每一格都可以叫 */
    update(session: Session) {
      if (session.id === 'hanemono') {
        const next = `wheel:${session.arrivals.length}:${session.arrivals.at(-1)?.at ?? 0}`;
        if (next !== key) {
          key = next;
          box.innerHTML = wheelPaper(session);
        }
        return;
      }
      const ticket = session.onStage;
      const { phase } = session.core.state;
      const sheet = session.id === 'digipachi' && !session.judge && (ticket?.draw.phase === 'ST' || (phase === 'ST' && !session.show));
      box.toggleAttribute('data-sheet', sheet);
      if (sheet) {
        // 中了以後再進連莊，是新的一百張
        const next = `sheet:${session.run.no}`;
        if (next !== key) {
          key = next;
          shown = '';
          feed(sheetPaper());
        }
        updateSheet(session);
        return;
      }
      const next = ticket ? `${session.id}:${ticket.no}:${ticket.at}` : 'none';
      if (next !== key) {
        // 排隊的太多、一張接一張帶過的時候，紙固定在原位只換內容
        const animate = !key || session.stay > WORTH_FEEDING;
        key = next;
        beat = -1;
        shown = '';
        feed(ticket ? ticketPaper(session, ticket) : '<header><span>等第一顆珠子進洞</span></header>', animate);
      }
      if (!ticket) return;
      const now = session.show?.ticket === ticket ? beatAt(ticket.play, session.show.t) : ticket.play.beats.length;
      if (now !== beat) {
        beat = now;
        box.querySelectorAll<HTMLElement>('[data-beat]').forEach((li) => {
          const i = Number(li.dataset.beat);
          li.dataset.state = i < now ? 'done' : i === now ? 'now' : 'next';
        });
        // 紙不夠長就把念過的收掉，留位子給還沒演的
        const list = box.querySelector<HTMLElement>('ol')!;
        if (now === ticket.play.beats.length) list.classList.remove('tight');
        else if (list.scrollWidth > list.clientWidth + 2 || list.scrollHeight > list.clientHeight + 2) list.classList.add('tight');
      }
      const ago = `${(session.time - ticket.at).toFixed(1)} 秒前就抽好了`;
      if (ago !== shown) {
        shown = ago;
        box.querySelector('.ago')!.textContent = ago;
      }
    },
  };
}
