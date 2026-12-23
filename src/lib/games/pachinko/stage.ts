/** 把機台、畫面、把手和按鈕接在一起。規則在 session，怎麼畫在 draw/ */
import {
  clamp, createLoop, createParticles, createShake, damp, debug, ease, fitCanvas, mountMuteButton, onDrag, reducedMotion,
} from '@/lib/kit';
import { INK, THEMES } from './draw/theme';
import { createPainter, layoutOf, type Anim, type Layout } from './draw/scene';
import { createPaper } from './paper';
import { digipachi, hanemono, mix } from './index';
import { createSession, OPENING, type MachineId, type Session, type SessionEvent } from './session';
import { sfx } from './sounds';

/** 一顆 4 圓：1,000 圓換 250 顆 */
const YEN = 4;
const SKIP_SECONDS = 1.3;
const IRIS_SECONDS = 0.55;
/** 把手轉過這裡就算打得到右邊。量過：0.65 以上，進大口和開花的機率就不再變了 */
const RIGHT = 0.7;
const num = (n: number) => Math.round(n).toLocaleString('zh-TW').replace('-', '−');

export function mountStage(root: HTMLElement) {
  const $ = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const face = $<HTMLCanvasElement>('.pk-face');
  const film = $('.pk-film');
  const say = $('.pk-say');
  const see = $<HTMLButtonElement>('.pk-see');
  const go = $<HTMLButtonElement>('.pk-go');
  const coin = $<HTMLButtonElement>('.pk-coin');
  const handle = $('.pk-handle');
  const picks = [...root.querySelectorAll<HTMLButtonElement>('[data-pick]')];
  const meter = (name: string) => $(`[data-meter="${name}"]`);
  const still = reducedMotion();

  const painter = createPainter((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }));
  const paper = createPaper($('.pk-paper'));
  const sparks = createParticles(260);
  const shake = createShake();
  const fonts = { ready: false };

  let session: Session;
  /** 有人坐下來打了。在那之前是前一位客人的銅板在打 */
  let owned = false;
  let clock = 0;
  let layout: Layout;
  const anim: Anim = { tulip: 0, attacker: 0, wings: 0, pocket: 0, pulse: 0, shown: 250, still };
  let pops: { x: number; y: number; text: string; t: number }[] = [];
  /** 最近 250 發，每一發後面進了幾次洞 */
  let recent: number[] = [];
  let skip: { t: number; shots: number; inserted: number; from: number } | null = null;
  let seen = false;
  let iris = 0;
  let line = '';
  /** 下面那塊銘板，狀態圖會跟著亮 */
  let plate: HTMLElement | null = null;
  /** 這句話至少留到什麼時候，留著的時候不被狀態提示蓋掉 */
  let hold = 0;

  // ── 一句話 ──

  const tell = (text: string, seconds = 0) => {
    if (seconds) hold = clock + seconds;
    if (text === line) return;
    line = text;
    // 一小句一塊，換行就不會把一個詞切成兩半
    say.replaceChildren(...(text.match(/[^，。？！]+[，。？！]*/g) ?? []).map((part) => Object.assign(document.createElement('span'), { textContent: part })));
  };

  const hint = () => {
    const s = session.core.state;
    const broke = owned && session.broke;
    // 門開著卻沒珠子可打，比什麼話都急
    if (broke && s.phase !== 'NORMAL') {
      return tell(s.phase === 'JACKPOT' ? '大當開著，你卻一顆都不剩。再投 1,000 圓，才接得到。'
        : s.vOpen ? 'V 的門開著，你卻一顆都不剩。再投 1,000 圓，才有珠子去賭。'
          : '連莊還沒完，珠子先沒了。再投 1,000 圓，才接得下去。');
    }
    if (clock < hold) return;
    const right = session.auto || session.power >= RIGHT ? '' : '把手轉到底，往右打。';
    if (broke && !session.show && !session.queue.length) return tell('珠子打完了。再投一張千圓？還是先看看一直投下去會怎樣。');
    if (session.saving) return tell('已經中了，等牠演完。珠子先留著，等一下打大口。');
    if (session.judge) return tell('進不進連莊？機台早就知道了。');
    if (s.vOpen) return tell(`V 的門開著。這顆進不進，連機台都不知道。${right}`);
    if (s.phase === 'JACKPOT') {
      if (session.id === 'hanemono' && !session.auto && session.power > 0.72) return tell('太大力，全飛過頭了。這台中了大當，力道也不用變。');
      if (session.id === 'hanemono') return tell('大當。翅膀一直開，每回合要再有一顆進 V 才有下一回合。');
      return tell(`大當。大口開了，進去一顆還你 ${digipachi.spec.attackerReward} 顆。${right}`);
    }
    if (s.phase === 'ST') {
      return tell(session.id === 'mix'
        ? `連莊區，只有 ${mix.spec.stSpins} 次機會。${right}`
        : `連莊區，${digipachi.spec.stSpins} 轉裡再中一次就繼續。${right}`);
    }
    if (!session.firing) return tell('停手了。把手往右轉就會打。');
    if (owned && !session.auto && session.power > (session.id === 'hanemono' ? 0.72 : 0.5)) return tell('太大力，全跑到右邊去了。平常要打左邊。');
    if (session.id === 'hanemono') return tell(seen ? '' : '進小洞，翅膀開一下。剛好有珠子掉進肚子、再滾到 V 才算數。');
    if (session.show && session.show.ticket.play.reach !== null) {
      return tell(seen ? '下一句台詞都寫好了。你現在還緊張嗎？' : '聽牌了。要信牠，還是看穿？');
    }
    if (seen) return tell(session.queue.length ? '還沒演的也早就抽好了，排在晶片旁邊。' : '晶片只在珠子進洞的時候動一下，其他都是演的。');
    tell(owned ? '找得到準頭嗎？打進中間那個洞，才抽得到一張籤。' : '前一位客人把銅板卡在把手上，人不見了。你要轉轉看嗎？');
  };

  // ── 機台 ──

  const onEvent = (event: SessionEvent) => {
    const quiet = clock === 0;
    switch (event.type) {
      case 'fire':
        // 往右打的那些不算準頭
        if (session?.core.state.phase === 'NORMAL') recent.push(0);
        if (recent.length > 250) recent.shift();
        if (!quiet) sfx.fire();
        break;
      case 'pay': {
        const { port, x, y } = event;
        if (port === 'start' || port === 'chucker') {
          if (recent.length) recent[recent.length - 1]++;
          anim.pocket = 1;
          if (!quiet) sfx.pocket();
        }
        const gain = {
          start: digipachi.spec.startReward, tulip: digipachi.spec.tulipReward, attacker: digipachi.spec.attackerReward,
          chucker: hanemono.spec.chuckerReward, belly: hanemono.spec.bellyReward, v: 0, vMiss: 0,
        }[port];
        if (gain > 1) pops.push({ x, y: y - 14, text: `+${gain}`, t: 0 });
        if (!quiet) sfx.pay(gain);
        break;
      }
      case 'ticket':
        anim.pulse = 1;
        break;
      case 'beat': {
        if (quiet) break;
        const { beat, ticket } = event;
        if (beat.stop !== undefined) sfx.stop(beat.stop);
        if (beat.hit === 'reach') {
          sfx.reach();
          see.classList.add('call');
        }
        if (beat.hit === 'drum') {
          sfx.drum();
          if (!still) shake.hit(0.16);
          if (ticket.play.stick !== null) sfx.music('chase');
        }
        if (beat.hit === 'stick') sfx.stick();
        if (beat.hit === 'dark') sfx.dark();
        if (beat.hit === 'lose' && ticket.play.reach !== null) {
          sfx.music('none');
          sfx.lose();
        }
        if (beat.hit === 'win') win();
        break;
      }
      case 'done': {
        see.classList.remove('call');
        const { play, draw } = event.ticket;
        if (!draw.hit) sfx.music('none');
        if (!draw.hit && play.stick !== null && !seen) tell(`演了 ${Math.round(play.seconds)} 秒，其實進洞那一刻就沒中了。`, 5);
        break;
      }
      case 'core':
        if (event.name === 'jackpot') {
          sfx.music('party');
          if (session.id === 'hanemono') win();
        }
        if (event.name === 'v-hit') {
          sfx.v();
          if (!still) shake.hit(0.3);
        }
        if (event.name === 'v-miss') tell('沒過 V。劇本寫不到這一段。', 3);
        if (event.name === 'rush-in') win();
        if (event.name === 'rush-fail') tell('沒進連莊，回到平常。', 4);
        if (event.name === 'rush-end') tell('連莊結束。機率又變回 1/99.9。', 4);
        if (event.name === 'jackpot-end' && session.id === 'hanemono') tell('這回合沒有珠子進 V，大當結束。', 4);
        if (session.core.state.phase === 'NORMAL') sfx.music('none');
        break;
      case 'board': {
        if (quiet) break;
        const e = event.event;
        if (e.type === 'pin') sfx.pin(e.x, e.speed);
        if (e.type === 'wall') sfx.wall(e.x);
        if (e.type === 'return') {
          sfx.back();
          if (!session.auto) tell('太小力，珠子又滾回來了。', 1.5);
        }
        break;
      }
    }
  };

  function win() {
    sfx.music('none');
    sfx.win();
    if (still) return;
    shake.hit(0.55);
    const { trim, accent, bulb } = THEMES[session.id];
    sparks.burst({ x: 220, y: 170, count: 90, speed: [120, 420], life: [0.7, 1.6], size: [3, 7], gravity: 420, drag: 0.6, spin: [-9, 9], color: [trim, accent, bulb, '#fff'] });
  }

  const sit = (id: MachineId) => {
    clock = 0;
    recent = [];
    pops = [];
    skip = null;
    line = '';
    hold = 0;
    see.classList.remove('call');
    sfx.music('none');
    const { seed, skip: warm } = OPENING[id];
    session = createSession({ machine: id, seed: owned ? undefined : seed, onEvent });
    if (!owned) for (let i = 0; i < warm; i++) session.step();
    anim.shown = session.core.state.balls;
    root.dataset.machine = id;
    delete plate?.dataset.phase;
    plate = document.querySelector<HTMLElement>(`.plate[data-machine="${id}"]`);
    for (const pick of picks) pick.setAttribute('aria-pressed', String(pick.dataset.pick === id));
    meter('rate-name').textContent = id === 'hanemono' ? '250 顆開幾次' : '250 顆進幾次';
    showPower();
    updateAuto();
  };

  /** 有人動手了：銅板掉出來，帳本從 250 顆算起 */
  const takeOver = (text = '銅板掉出來了。換你打：250 顆，1,000 圓。') => {
    if (owned) return;
    owned = true;
    recent = [];
    session.takeOver();
    anim.shown = session.core.state.balls;
    tell(text, 4.5);
  };

  // ── 把手 ──

  function showPower() {
    const p = session.power;
    handle.style.setProperty('--turn', `${(p * 240 - 120).toFixed(1)}deg`);
    handle.style.setProperty('--power', (p * 100).toFixed(1));
    const now = String(Math.round(p * 100));
    if (handle.getAttribute('aria-valuenow') !== now) handle.setAttribute('aria-valuenow', now);
  }
  function updateAuto() {
    root.toggleAttribute('data-auto', session.auto);
    coin.setAttribute('aria-pressed', String(session.auto));
  }
  const setAuto = (on: boolean) => {
    takeOver(on ? '你也卡了一枚銅板。店家看到會來講你。' : undefined);
    if (session.auto === on) return;
    session.auto = on;
    session.firing = on || session.power >= 0.02;
    sfx.coin();
    updateAuto();
  };
  const turn = (power: number) => {
    if (session.auto) setAuto(false);
    const before = session.power;
    session.power = clamp(power, 0, 1);
    if (session.target > RIGHT && before < RIGHT && session.power >= RIGHT) tell('對，就是這樣。珠子全往右邊走。', 2.5);
    session.firing = session.power >= 0.02;
    showPower();
  };

  onDrag(handle, {
    start: () => {
      if (session.auto) setAuto(false);
      handle.classList.add('held');
    },
    move(p) {
      const half = handle.clientWidth / 2;
      const rx = p.x - half;
      const ry = p.y - half;
      const r = Math.max(Math.hypot(rx, ry), half * 0.45);
      // 只算繞著軸心轉的那一份，抓哪裡都不會跳
      const angle = (rx * p.dy - ry * p.dx) / (r * Math.max(Math.hypot(rx, ry), 1));
      turn(session.power + (angle * 180) / Math.PI / 240);
    },
    end: () => handle.classList.remove('held'),
  });

  const onScreen = () => root.getBoundingClientRect().bottom > innerHeight * 0.45;
  addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || !onScreen()) return;
    const at = event.target as HTMLElement;
    if (at.matches('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    const step = event.shiftKey ? 0.1 : 0.02;
    const on = at.closest('button, a');
    if (event.code === 'ArrowRight' || (event.code === 'ArrowUp' && at === handle)) turn(session.power + step);
    else if (event.code === 'ArrowLeft' || (event.code === 'ArrowDown' && at === handle)) turn(session.power - step);
    else if (event.code === 'Space' && !on) setAuto(!session.auto);
    else if (event.code === 'KeyX') peel(!seen);
    else return;
    event.preventDefault();
  });

  // ── 按鈕 ──

  const peel = (on: boolean) => {
    if (seen === on) return;
    seen = on;
    if (still) iris = on ? 1 : 0;
    sfx.muffle(on);
    sfx.peel(on);
    root.toggleAttribute('data-seen', on);
    film.setAttribute('aria-hidden', String(!on));
    see.setAttribute('aria-pressed', String(on));
    see.firstElementChild!.textContent = on ? '蓋回去' : '看穿';
    see.classList.remove('call');
    if (clock > hold) line = '';
  };
  see.addEventListener('click', () => peel(!seen));
  coin.addEventListener('click', () => setAuto(!session.auto));

  go.addEventListener('click', () => {
    takeOver(' ');
    hold = 0;
    const s = session.core.state;
    if (session.broke) {
      session.core.insert();
      sfx.bill();
      tell('又一張千圓。', 2.5);
      return;
    }
    const from = s.totalLaunched;
    const result = session.skipToHit();
    if (!result) return;
    const bills = result.inserted / session.core.spec.insertAmount;
    if (!result.shots) {
      return tell(`不用快轉，早就中了，只是還沒演完。${bills ? '你快沒珠子了，先換一張千圓等著。' : '先停手，珠子留著打大口。'}`, 8);
    }
    skip = { t: 0, from, ...result };
    sfx.music('none');
    sfx.whirr(SKIP_SECONDS);
    const cost = `打了 ${num(result.shots)} 發才中${bills ? `，中間又餵了 ${num(bills)} 張千圓` : '，運氣不錯'}。`;
    tell(session.saving ? `${cost}先停手，等牠演完。` : cost, 8);
  });

  for (const pick of picks) {
    pick.addEventListener('click', () => {
      if (pick.dataset.pick !== session.id) sit(pick.dataset.pick as MachineId);
    });
  }
  document.querySelectorAll<HTMLButtonElement>('[data-sit]').forEach((button) =>
    button.addEventListener('click', () => {
      owned = true;
      sit(button.dataset.sit as MachineId);
      root.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
    }),
  );
  mountMuteButton($<HTMLButtonElement>('.pk-mute'));

  // ── 畫面 ──

  const relayout = () => {
    layout = layoutOf(root.clientWidth, root.clientHeight);
    root.toggleAttribute('data-wide', layout.wide);
    const { panel, sign } = layout;
    const px = { px: panel.x, py: panel.y, pw: panel.w, ph: panel.h, sx: sign.x, sy: sign.y, sw: sign.w, sh: sign.h };
    root.style.setProperty('--u', layout.unit.toFixed(3));
    for (const [key, value] of Object.entries(px)) root.style.setProperty(`--${key}`, `${value.toFixed(1)}px`);
  };
  relayout();
  sit('digipachi');
  const front = fitCanvas(face, { onResize: () => { relayout(); loop.step(0); } });
  const back = fitCanvas(film.querySelector('canvas')!);

  const dprOf = (view: typeof front) => view.canvas.width / view.width;
  const onBoard = (g: CanvasRenderingContext2D, paint: () => void) => {
    g.save();
    g.translate(layout.bx, layout.by);
    g.scale(layout.k, layout.k);
    paint();
    g.restore();
  };
  const word = (g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, fill: string) => {
    g.font = `${size}px 'Pachinko', 'PingFang TC', sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = size * 0.3;
    g.strokeStyle = INK;
    g.strokeText(s, x, y);
    g.fillStyle = fill;
    g.fillText(s, x, y);
  };

  const paintFace = (alpha: number) => {
    const g = front.ctx;
    g.save();
    g.translate(shake.x * 14, shake.y * 14);
    painter.face(g, layout, dprOf(front), session, anim, clock, alpha, fonts.ready);
    onBoard(g, () => {
      for (const p of pops) {
        g.globalAlpha = 1 - p.t / 0.9;
        word(g, p.text, p.x, p.y - ease.outCubic(p.t / 0.9) * 34, 17, '#fff36b');
      }
      g.globalAlpha = 1;
      sparks.each((p, t) => {
        g.globalAlpha = Math.min(1, (1 - t) * 2);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rotation);
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 3, p.size, p.size / 1.5);
        g.restore();
      });
      g.globalAlpha = 1;
      if (skip) {
        const k = ease.inOutCubic(Math.min(skip.t / (SKIP_SECONDS - 0.2), 1));
        g.fillStyle = INK;
        g.fillRect(8, 128, 424, 78);
        g.fillStyle = THEMES[session.id].trim;
        g.fillRect(8, 128, 424, 4);
        g.fillRect(8, 202, 424, 4);
        word(g, `第 ${num(skip.from + skip.shots * k)} 發`, 220, 168, 38, '#fff36b');
      }
    });
    g.restore();
  };

  const paintFilm = (alpha: number) => {
    painter.film(back.ctx, layout, dprOf(back), session, anim, clock, alpha, fonts.ready);
    if (skip) onBoard(back.ctx, () => word(back.ctx, `第 ${num(skip!.from + skip!.shots * Math.min(skip!.t / SKIP_SECONDS, 1))} 發`, 220, 168, 34, '#ffc61a'));
  };

  const updateMeters = () => {
    const s = session.core.state;
    const put = (name: string, text: string) => {
      const el = meter(name);
      if (el.textContent !== text) el.textContent = text;
    };
    put('balls', num(anim.shown));
    const yen = (Math.round(anim.shown) - s.invested) * YEN;
    put('yen', num(yen));
    meter('yen').toggleAttribute('data-down', yen < 0);
    // 不到八十發量不出東西，先不要騙人
    put('rate', recent.length < 80 ? '--' : ((recent.reduce((a, b) => a + b, 0) / recent.length) * 250).toFixed(0));
    const empty = owned && session.broke;
    const label = empty ? '再投 1,000\u00a0圓' : '快轉到中';
    if (go.textContent !== label) go.textContent = label;
    go.classList.toggle('call', empty);
    root.toggleAttribute('data-broke', empty);
    if (plate && plate.dataset.phase !== s.phase) plate.dataset.phase = s.phase;
    go.disabled = !empty && (s.phase !== 'NORMAL' || !!session.judge || !!skip || session.saving);
  };

  const loop = createLoop({
    element: root,
    // 捲走了機台會停，配樂也要停
    onVisible: (visible) => sfx.music(visible && session.core.state.phase === 'JACKPOT' ? 'party' : 'none'),
    update(dt) {
      clock += dt;
      if (skip) {
        skip.t += dt;
        if (skip.t < SKIP_SECONDS) return;
        skip = null;
      }
      // 前一位客人的珠子用不完
      if (!owned && session.core.state.balls < 40) session.core.insert();
      session.step();
      const { open } = session.board;
      anim.tulip = damp(anim.tulip, Number(open.tulip ?? false), 14, dt);
      anim.attacker = damp(anim.attacker, Number(open.attacker ?? false), 14, dt);
      anim.wings = damp(anim.wings, Number(open.wings ?? false), 24, dt);
      anim.pocket = Math.max(0, anim.pocket - dt * 2.2);
      anim.pulse = Math.max(0, anim.pulse - dt * 0.9);
      const { balls } = session.core.state;
      anim.shown = Math.abs(balls - anim.shown) < 0.6 ? balls : damp(anim.shown, balls, 9, dt);
      for (const p of pops) p.t += dt;
      pops = pops.filter((p) => p.t < 0.9);
      sparks.update(dt);
    },
    render(alpha, frame) {
      shake.update(frame);
      const goal = seen ? 1 : 0;
      if (iris !== goal) iris = clamp(iris + (Math.sign(goal - iris) * frame) / IRIS_SECONDS, 0, 1);
      if (session.auto) showPower();
      if (iris < 1) paintFace(alpha);
      if (iris > 0) {
        const box = see.getBoundingClientRect();
        const at = root.getBoundingClientRect();
        const x = box.left - at.left + box.width / 2;
        const y = box.top - at.top + box.height / 2;
        const reach = Math.hypot(Math.max(x, layout.w - x), Math.max(y, layout.h - y)) + 20;
        const r = ease.inOutCubic(iris) * reach;
        film.style.clipPath = iris < 1 ? `circle(${r.toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)` : 'none';
        paintFilm(alpha);
        paper.update(session);
        if (iris < 1) {
          front.ctx.beginPath();
          front.ctx.arc(x, y, r + 7, 0, Math.PI * 2);
          front.ctx.lineWidth = 16;
          front.ctx.strokeStyle = '#fff6d8';
          front.ctx.stroke();
        }
      } else film.style.clipPath = 'circle(0)';
      updateMeters();
      hint();
    },
  });

  document.fonts.load("20px 'Pachinko'", '柏財神到').finally(() => {
    fonts.ready = true;
    loop.step(0);
  });
  root.dataset.ready = '';
  loop.start();

  debug({
    loop,
    get session() { return session; },
    peel,
    sit,
    /** 直接給一張中的籤 */
    win() {
      takeOver();
      session.skipToHit();
    },
  });

  return {
    get machine(): MachineId {
      return session.id;
    },
  };
}
