/** 頁面上的東西：匾額、劇本卷軸、招式、鑼、戲單與結算。遊戲本身在 game.ts */
import { mountMuteButton, share, taipeiDate } from '@/lib/kit';
import type { Card, Kind, Move } from './core';
import { face, figure } from './art/portrait';
import * as snd from './audio';
import { createGame, type View } from './game';
import { LAMPS_MAX, LAMPS_START, TRUNK, WARMUPS, daily, newRun, offers, oldBest, store, streakOn, tour, warmup, winDaily, type Episode, type Run } from './program';
import { CAST, MOVES, NUMERALS, numeral } from './words';

const HAND = '"LXGW WenKai TC", "Kaiti TC", "BiauKai", "DFKai-SB", serif';
const SIGN = '"WDXL Lubrifont TC", "Kaiti TC", "PingFang TC", sans-serif';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};

export function mount(root: HTMLElement): void {
  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const [plaque, label, title, lampRow] = [$('plaque'), $('label'), $('title'), $('lamps')];
  const [script, caption, speaker, line] = [$<HTMLOListElement>('script'), $('caption'), $('speaker'), $('line')];
  const [moves, gong, gongLabel] = [$('moves'), $<HTMLButtonElement>('gong'), $('gong-label')];
  const [undo, restart, hint] = [$<HTMLButtonElement>('undo'), $<HTMLButtonElement>('restart'), $<HTMLButtonElement>('hint')];
  const [menu, note] = [$<HTMLDialogElement>('menu'), $<HTMLDialogElement>('note')];

  let save = store.load();
  const keep = () => store.save(save);
  let episode: Episode;
  let today = taipeiDate();
  let closing = 0;

  const game = createGame($('stage'), {
    view: draw,
    caption(text, who) {
      speaker.textContent = who ?? '';
      line.textContent = text;
      caption.classList.toggle('empty', !text);
      caption.classList.toggle('long', text.length + (who?.length ?? 0) > 20);
    },
    won,
    ng() {
      if (episode.mode === 'daily') {
        const log = todayLog();
        save.daily = { ...log, ng: log.ng + (log.won ? 0 : 1) };
        keep();
      }
      if (episode.mode !== 'tour' || !save.run) return true;
      save.run.lamps--;
      const { lamps, n } = save.run;
      showLamps(lamps, true);
      if (lamps > 0) {
        keep();
        return true;
      }
      const record = n > save.best;
      save = { ...save, run: null, best: Math.max(save.best, n) };
      keep();
      closing = window.setTimeout(() => curtain(n, record), 1500);
      return false;
    },
    prompt() {
      if (episode.mode === 'daily') {
        const log = todayLog();
        save.daily = { ...log, hints: log.hints + (log.won ? 0 : 1) };
        keep();
      }
      if (episode.mode === 'tour' && save.run) {
        if (save.run.lamps < 2) return '只剩一盞燈了，自己想。';
        save.run.lamps--;
        showLamps(save.run.lamps, true);
        keep();
      }
      return null;
    },
    strike() {
      gong.classList.remove('hit');
      void gong.offsetWidth;
      gong.classList.add('hit');
    },
    layout(l) {
      const pillar = l.mouth.left - (l.short ? 56 : 40) * l.unit;
      root.style.setProperty('--lintel', `${l.mouth.top}px`);
      root.style.setProperty('--under', `${l.mouth.top + 128 * l.unit}px`);
      root.style.setProperty('--side', `${Math.max(0, pillar)}px`);
      root.style.setProperty('--apron', `${l.front + (l.tall ? 26 : l.short ? 17 : 44 * l.unit)}px`);
      // 大螢幕戲台會變大，旁邊的東西跟著放大
      root.style.setProperty('--zoom', `${l.tall ? 1 : Math.min(1.6, Math.max(1, l.unit))}`);
      root.classList.toggle('tall', l.tall);
      root.classList.toggle('short', l.short);
      root.classList.toggle('compact', l.tall || l.short);
    },
  }, { hand: HAND, sign: SIGN });

  // ── 換戲 ──

  function open(next: Episode): void {
    episode = next;
    // 燈剛熄就換戲的話，散場那張紙不能跟到別齣上
    clearTimeout(closing);
    for (const d of [menu, note]) if (d.open) d.close();
    label.textContent = next.label;
    title.textContent = next.title;
    plaque.setAttribute('aria-label', `${next.label}：${next.title}。換一齣`);
    lampRow.hidden = next.mode !== 'tour';
    if (next.mode === 'tour') showLamps(save.run!.lamps);
    game.setGong(null);
    build(next);
    game.load(next);
  }
  const todayLog = () => (save.daily?.date === today ? save.daily : { date: today, ng: 0, hints: 0, won: false });
  function openDaily(): void {
    today = taipeiDate();
    const play = daily(today);
    // 從朋友的連結直接進來、還沒暖過場的人
    open(save.warm ? play : { ...play, coach: '沒演過？點上面的匾額，先去暖場。' });
  }
  function openTour(run?: Run): void {
    save.run = run ?? save.run ?? newRun(Math.floor(Math.random() * 1e9));
    keep();
    const next = tour(save.run.seed, save.run.n);
    open({ ...next, scene: { ...next.scene, cards: [...save.run.cards] } });
    if (save.run.reward) reward();
  }

  function won(state: View['state']): void {
    if (episode.mode === 'warm') {
      save.warm = Math.max(save.warm, episode.n);
      keep();
      const last = episode.n === WARMUPS.length;
      const { n } = episode;
      next(() => (last ? openDaily() : open(warmup(n + 1))));
      line.textContent = last ? '會的都教你了。今天的戲在等你。' : '';
      return;
    }
    if (episode.mode === 'daily') {
      const log = todayLog();
      const first = !log.won;
      if (first) {
        save = { ...winDaily(save, today), daily: { ...log, won: true } };
        keep();
      }
      next(() => openTour());
      bill(first);
      return;
    }
    const run = save.run!;
    run.cards = [...state.cards];
    run.reward = true;
    save.best = Math.max(save.best, run.n);
    keep();
    next(reward);
    reward();
  }
  function next(go: () => void): void {
    gong.classList.add('ready');
    game.setGong(go);
    speaker.textContent = '';
    line.textContent = '';
  }

  // ── 台上的狀態 ──

  let rows: { li: HTMLLIElement; order: HTMLElement; remark: HTMLElement }[] = [];
  function build({ scene }: Episode): void {
    script.replaceChildren();
    rows = scene.actors.map(({ kind }, id) => {
      const part = CAST[kind];
      const li = make('li');
      const button = make('button', 'part');
      button.type = 'button';
      button.setAttribute('aria-label', `${NUMERALS[id]}：${part.name}，${part.does}`);
      const order = make('b', 'order', NUMERALS[id]);
      const words = make('span', 'words');
      const remark = make('em', 'remark');
      words.append(make('strong', '', part.name), make('span', 'say', part.line), remark);
      button.append(order, face(kind, 44), words);
      button.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && game.focus(id));
      button.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && game.focus(null));
      button.addEventListener('focus', () => button.matches(':focus-visible') && game.focus(id));
      button.addEventListener('blur', () => game.focus(null));
      button.addEventListener('click', () => game.focus(id));
      li.append(button);
      script.append(li);
      return { li, order, remark };
    });
  }

  function draw(v: View): void {
    const { state } = v;
    // 出場順序會被「搶戲」改掉，卷軸要跟著重排
    const wanted = state.script.map((id) => rows[id].li);
    if (wanted.some((li, i) => script.children[i] !== li)) script.append(...wanted);
    state.actors.forEach((a, id) => {
      const { li, order, remark } = rows[id];
      order.textContent = a.mute ? '忘' : NUMERALS[state.script.indexOf(id)];
      li.classList.toggle('out', a.out);
      li.classList.toggle('cue', v.cue === id);
      li.classList.toggle('focus', v.focus === id);
      li.classList.toggle('left', v.culprits.includes(id));
      const text = v.remarks[id] ?? (a.out ? '被你推下台' : a.mute ? '忘詞' : a.encore ? '安可，演兩次' : '');
      if (remark.textContent !== text) remark.textContent = text;
    });

    const first = v.episode.scene;
    const list: [Move, number, number][] = [
      ...(first.pushes ? [['push', state.pushes, first.pushes] as [Move, number, number]] : []),
      ...[...new Set(first.cards)].map((c): [Move, number, number] => [c, state.cards.filter((x) => x === c).length, first.cards.filter((x) => x === c).length]),
    ];
    const key = list.map((x) => x.join()).join('|') + v.move;
    if (moves.dataset.key !== key) {
      moves.dataset.key = key;
      moves.replaceChildren(...list.map(([m, left, total], i) => {
        const b = make('button', `move ${m}`);
        b.type = 'button';
        b.disabled = !left;
        b.setAttribute('aria-pressed', String(v.move === m && left > 0));
        b.setAttribute('aria-label', `${MOVES[m].name}，${MOVES[m].does}，還有 ${left} 次`);
        const beads = make('i', 'beads');
        for (let n = 0; n < total; n++) beads.append(make('u', n < left ? 'on' : ''));
        b.append(make('b', '', MOVES[m].name), beads, make('small', '', MOVES[m].does));
        b.addEventListener('click', () => game.choose(m));
        b.style.setProperty('--i', String(i));
        return b;
      }));
    }
    root.dataset.phase = v.phase;
    undo.disabled = restart.disabled = !v.canUndo;
    undo.classList.toggle('call', v.dead);
    hint.disabled = v.phase !== 'plan';
    gong.disabled = v.phase === 'perform' || v.phase === 'show' || v.phase === 'over';
    if (v.phase === 'won') gongLabel.textContent = { warm: v.episode.n === WARMUPS.length ? '開工' : '下一幕', daily: '連本戲', tour: '領賞' }[v.episode.mode];
    else {
      gongLabel.textContent = '開演';
      gong.classList.toggle('ready', v.ready && !v.dead);
    }
  }

  function showLamps(n: number, blow = false): void {
    lampRow.setAttribute('aria-label', `還有 ${n} 盞燈籠`);
    while (lampRow.children.length < Math.max(n, LAMPS_START)) lampRow.append(make('i'));
    [...lampRow.children].forEach((el, i) => {
      const lit = i < n;
      if (blow && el.classList.contains('lit') && !lit) el.classList.add('blown');
      el.classList.toggle('lit', lit);
    });
  }

  // ── 紅紙：戲單、打賞、結算 ──

  function sheet(kicker: string, heading: string, body: (Node | string)[], buttons: [string, () => void, boolean?][]): void {
    const h = make('h2', '', heading);
    h.id = 'note-title';
    const row = make('div', 'row');
    buttons.forEach(([text, go, main]) => {
      const b = make('button', main ? 'main' : '', text);
      b.type = 'button';
      b.addEventListener('click', () => go());
      row.append(b);
    });
    note.replaceChildren(make('p', 'kicker', kicker), h, ...body, row);
    if (!note.open) note.showModal();
  }

  function reward(): void {
    const run = save.run!;
    const pick = (take: () => void) => {
      take();
      save.run = { ...run, n: run.n + 1, reward: false };
      keep();
      snd.smallGong(0.3);
      openTour();
    };
    const full = run.cards.length >= TRUNK;
    const list = make('div', 'gifts');
    const gift = (name: string, does: string, kind: string, ok: boolean, take: () => void) => {
      const b = make('button', `gift ${kind}`);
      b.type = 'button';
      b.disabled = !ok;
      b.append(make('b', '', name), make('small', '', does));
      b.addEventListener('click', () => pick(take));
      list.append(b);
    };
    for (const c of offers(run)) gift(MOVES[c].name, full ? '戲箱滿了' : MOVES[c].does, 'card', !full, () => run.cards.push(c as Card));
    const top = run.lamps >= LAMPS_MAX;
    gift('添燈', top ? '燈籠掛滿了' : '可以多 NG 一次', 'lamp', !top, () => run.lamps++);
    const leave: [string, () => void][] = full && top ? [['不拿了', () => pick(() => {})]] : [];
    sheet(`第${numeral(run.n)}幕演完`, '班主打賞', [make('p', '', '挑一樣。招用掉就沒了。'), list], leave);
  }

  function bill(first: boolean): void {
    const log = todayLog();
    const clean = !log.ng && !log.hints;
    const facts = make('dl', 'facts');
    const fact = (k: string, v: string) => {
      const d = make('div');
      d.append(make('dt', '', k), make('dd', '', v));
      facts.append(d);
    };
    fact('NG', `${log.ng} 次`);
    fact('提詞', log.hints ? `${log.hints} 次` : '沒看');
    fact('連續', `${save.streak} 天`);
    const send = make('button', 'main', '貼給朋友');
    const shareText = `推演・${episode.label.replace('　', ' ')}《${episode.title}》\n${clean ? '一次就過，沒看提詞。' : `NG ${log.ng} 次，${log.hints ? `看了 ${log.hints} 次提詞` : '沒看提詞'}。`}`;
    send.type = 'button';
    send.addEventListener('click', async () => {
      const result = await share({ text: shareText, url: 'https://wemee.github.io/game/tactics/?daily' });
      if (result === 'copied') send.textContent = '複製好了';
      if (result === 'failed') send.textContent = '複製不了，截圖吧';
    });
    sheet(episode.title, clean ? '一次就過' : log.ng > 5 ? '總算演完' : '滿堂彩', [
      facts,
      make('p', '', first ? '半夜十二點換下一齣。全站的人演的都是這一齣。' : '今天的成績已經記下來了。'),
      send,
    ], [['去演連本戲', () => openTour()], ['留在台上', () => note.close()]]);
  }

  function curtain(n: number, record: boolean): void {
    sheet('燈籠熄了', '散場', [
      make('p', 'big', `演到第${numeral(n)}幕`),
      make('p', '', record ? '這是你演最遠的一次。' : `最遠演到第${numeral(save.best)}幕。`),
    ], [
      ['重開一台', () => openTour(newRun(Math.floor(Math.random() * 1e9))), true],
      ['這幕該怎麼演', () => {
        note.close();
        game.reveal(() => curtain(n, record));
      }],
      ['看戲單', openMenu],
    ]);
  }

  function openMenu(): void {
    if (note.open) note.close();
    const log = todayLog();
    $('warm-state').textContent = save.warm >= WARMUPS.length ? '六幕都演完了' : `演完 ${save.warm}／6`;
    const chapters = $('chapters');
    chapters.replaceChildren(...WARMUPS.map((w, i) => {
      const b = make('button', i < save.warm ? 'done' : '', NUMERALS[i]);
      b.type = 'button';
      b.disabled = i > save.warm;
      b.setAttribute('aria-label', `暖場第${NUMERALS[i]}幕：${w.title}`);
      b.title = w.title;
      b.addEventListener('click', () => open(warmup(i + 1)));
      return b;
    }));
    $('daily-state').textContent = log.won ? `演完了，NG ${log.ng} 次` : log.ng ? `NG ${log.ng} 次，還沒過` : '還沒演';
    const streak = streakOn(save, taipeiDate());
    $('daily-more').textContent = save.days ? `演過 ${save.days} 天${streak > 1 ? `，連續 ${streak} 天` : ''}` : '';
    $('tour-state').textContent = save.run ? `第${numeral(save.run.n)}幕，剩 ${save.run.lamps} 盞燈` : '還沒開台';
    const old = oldBest();
    $('tour-more').textContent = [save.best ? `最遠第${numeral(save.best)}幕` : '', old ? `舊版紀錄：第 ${old} 層` : ''].filter(Boolean).join('　');
    $('tour-again').hidden = !save.run || save.run.n < 2;
    if (!menu.open) menu.showModal();
  }

  // ── 接線 ──

  plaque.addEventListener('click', openMenu);
  $('go-warm').addEventListener('click', () => open(warmup(Math.min(save.warm + 1, WARMUPS.length))));
  $('go-daily').addEventListener('click', openDaily);
  $('go-tour').addEventListener('click', () => openTour());
  $('tour-again').addEventListener('click', () => openTour(newRun(Math.floor(Math.random() * 1e9))));
  gong.addEventListener('click', game.gong);
  undo.addEventListener('click', game.undo);
  restart.addEventListener('click', game.restart);
  hint.addEventListener('click', game.prompt);
  mountMuteButton($<HTMLButtonElement>('mute'));
  for (const d of [menu, note]) d.addEventListener('click', (e) => e.target === d && (d === menu || episode.mode !== 'tour') && d.close());

  // 班底的全身照捲到才畫
  const cast = document.querySelector('#cast');
  if (cast) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      cast.querySelectorAll<HTMLElement>('[data-kind]').forEach((el) => el.prepend(figure(el.dataset.kind as Kind | 'hero', 184)));
    }, { rootMargin: '200px' });
    io.observe(cast);
  }

  void document.fonts?.ready.then(game.refresh);
  for (const [font, text] of [[`700 20px ${HAND}`, '出將入相一二三四五六七八忘'], [`40px ${SIGN}`, '推演']] as const) void document.fonts?.load(font, text).then(game.refresh);

  if (new URLSearchParams(location.search).has('daily')) openDaily();
  else if (save.warm < WARMUPS.length) open(warmup(save.warm + 1));
  else if (!todayLog().won) openDaily();
  else openTour();
  game.start();
  game.debugTools(open);
}
