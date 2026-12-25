/**
 * 展品二：寄一句密語。寫一句、鎖起來、變成連結；或是打開別人寄來的，得自己把鎖拆開。
 * 整封信都在網址 # 後面，瀏覽器不會把那一段送出去。
 */
import { createParticles, createShake, ease, lerp, share, sound } from '@/lib/kit';
import { NIGHT, box, person, text, type G } from '../night';
import { crack, type Crack } from './crack';
import { BODY, HOOP, hall, lock } from './draw';
import type { first } from './first';
import { $, grow, openRoom, type Room } from '../room';
import { LONGEST, clock, mailIn, makeLock, pack, say, seal, unseal, type Lock, type Mail } from './rsa';

/** 最大 48 位：朋友的手機要在一分鐘內拆得開 */
const LEAST = 12, MOST = 48;
/** 最多拆這麼久，不要把別人的電池吃光 */
const CAP = 60_000;
const SAMPLE = '冰箱裡的布丁是我吃的。';

type State = 'write' | 'sealed' | 'got' | 'cracking' | 'read' | 'broken';

export function letter(root: HTMLElement, bench: ReturnType<typeof first>) {
  const status = $(root, '.status'), main = $<HTMLButtonElement>(root, '.main'), again = $<HTMLButtonElement>(root, '.again');
  const words = $<HTMLInputElement>(root, '.words'), out = $<HTMLInputElement>(root, '.link');
  const foot = $(root, '.foot'), size = $(root, '.size'), sizeSay = $(root, '.size b');
  const [less, more] = root.querySelectorAll<HTMLButtonElement>('.size button');

  let state: State = 'write';
  let mine: Lock | null = null;
  let mail: Mail | null = null;
  let note = '';
  let job: Crack | null = null;
  let timer = 0;
  let digits = 36;
  let own = false;
  /** 什麼時候讀到信的。連點「硬拆」的那一下不能把信收掉 */
  let readAt = 0;
  /** 紙條：0 在外面，1 整張塞進鎖裡 */
  let inside = 0, open = 1, tried = 0;
  let floor = 0;
  const sparks = createParticles(90), shake = createShake({ max: 7 });

  const tell = (s: string) => { status.textContent = s; };
  const lockNow = (): Lock => {
    if (!own && bench.lock) { mine = bench.lock; digits = mine.digits; }
    return (mine = mine?.digits === digits ? mine : makeLock(digits));
  };

  function to(next: State, said: string) {
    state = next;
    tell(said);
    words.hidden = state !== 'write';
    out.hidden = state !== 'sealed';
    size.hidden = state !== 'write';
    sizeSay.textContent = `${digits} 位的鎖`;
    less!.disabled = digits <= LEAST;
    more!.disabled = digits >= MOST;
    main.textContent = { write: '鎖起來，做成連結', sealed: '傳給朋友', got: '沒有鑰匙，硬拆', cracking: '放棄', read: '回一句', broken: '自己寫一句' }[state];
    main.classList.toggle('yellow', state !== 'cracking');
    again.hidden = state !== 'sealed';
  }

  function write() {
    clearTimeout(timer);
    job?.stop();
    job = null;
    note = '';
    lockNow();
    to('write', '寫一句話，或貼上別人給你的連結。');
  }

  function put() {
    const found = mailIn(words.value);
    if (found !== undefined) return receive(found);
    const whole = [...(words.value.trim() || SAMPLE)];
    note = whole.slice(0, LONGEST).join('');
    const { n } = lockNow();
    out.value = `${location.origin}${location.pathname}#m=${pack({ n, blocks: seal(note, n) })}`;
    if (room.calm) { inside = 1; open = 0; }
    const ms = bench.timeOf(digits);
    to('sealed', `${whole.length > LONGEST ? `紙條只寫得下前 ${LONGEST} 個字，鎖好了` : '鎖好了'}。朋友打開連結，得自己把這 ${digits} 位拆開才讀得到${ms ? `，你這台大約要 ${say(ms)}` : ''}。`);
  }

  /** 收到一封信。null 是連結壞了 */
  function receive(found: Mail | null) {
    clearTimeout(timer);
    job?.stop();
    job = null;
    note = '';
    words.value = '';
    mail = found;
    if (!found) return to('broken', '這條連結壞了，多半是少複製了一截。請對方再傳一次。');
    inside = 1;
    open = 0;
    digits = String(found.n).length;
    to('got', `有人寄了一把鎖給你，裡面夾著一句話。沒有鑰匙，只看得到鎖上這 ${digits} 位數。`);
  }

  function pry() {
    const { n, blocks } = mail!;
    tried = 0;
    to('cracking', '電腦在拆了。運氣好一下就開，運氣不好就等。');
    timer = window.setTimeout(() => { job?.stop(); job = null; to('got', '拆了一分鐘還是不開，先放過它。真的想看，就再試一次。'); }, CAP);
    job = crack(n, (keys, ms) => {
      clearTimeout(timer);
      job = null;
      const said = keys && unseal(blocks, ...keys);
      if (!said) return to('broken', '鎖拆開了，裡面的字卻是壞的。請對方再傳一次。');
      note = said;
      readAt = performance.now();
      shake.hit(0.6);
      const c = hero();
      sparks.burst({ x: c.x, y: c.top, count: 26, speed: [120, 380], life: [0.4, 0.9], size: [3, 7], gravity: 700, color: [NIGHT.yellow, NIGHT.cream] });
      sound.thud({ freq: 110 });
      sound.chord(['G4', 'C5', 'E5', 'G5'], { strum: 0.06 });
      to('read', `${say(ms)}拆開，紙條上寫著：「${said}」`);
    });
  }

  main.addEventListener('click', async () => {
    if (state === 'read' && performance.now() - readAt < 900) return;
    if (state === 'write') put();
    else if (state === 'got') pry();
    else if (state === 'cracking') { clearTimeout(timer); job?.stop(); job = null; to('got', '先放過它。想到再來拆。'); }
    else if (state === 'read' || state === 'broken') { digits = Math.min(digits, 36); write(); words.focus({ preventScroll: true }); }
    else {
      const how = await share({ text: '我寄了一句話給你，鎖起來了，沒有鑰匙，你自己拆。', url: out.value });
      if (state !== 'sealed') return; // 分享面板關掉之前又按了別的
      if (how === 'copied') tell('連結複製好了，貼給朋友就行。');
      if (how === 'failed') { out.focus(); out.select(); tell('這個瀏覽器不讓我複製，連結在下面，麻煩自己來。'); }
    }
  });
  again.addEventListener('click', () => receive(mailIn(out.value) ?? null));
  out.addEventListener('focus', () => out.select());
  words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); put(); } });
  // 貼上的是連結就直接收下，不用再按一次
  words.addEventListener('input', () => { const found = mailIn(words.value); if (found !== undefined) receive(found); });
  for (const [b, d] of [[less, -6], [more, 6]] as const) b!.addEventListener('click', () => { own = true; digits = Math.min(MOST, Math.max(LEAST, digits + d)); write(); });

  const hero = () => {
    const most = Math.min(room.w * 0.52, (floor - 250) / (BODY + HOOP), 270), s = Math.max(120, most) * lerp(0.7, 1, Math.min(1, (digits - LEAST) / (MOST - LEAST)));
    return { s, x: room.w / 2, top: floor - s * BODY };
  };

  const room: Room = openRoom(root, {
    resize(room) { floor = room.at(foot).y - 14; },
    update(dt) {
      // 在展品一換了一把鎖，這裡就跟著換
      if (state === 'write' && !own && bench.lock && bench.lock !== mine) write();
      const goIn = state === 'sealed' || state === 'got' || state === 'cracking' ? 1 : 0;
      const wasOpen = open;
      if (goIn) {
        inside = grow(inside, dt, 0.45, room.calm);
        if (inside === 1) open = Math.max(0, open - (room.calm ? 1 : dt / 0.16));
        if (wasOpen > 0 && open === 0) { sound.thud({ freq: 80 }); sound.click(); shake.hit(0.4); }
      } else if (state !== 'broken') {
        open = grow(open, dt, 0.22, room.calm);
        if (open === 1) inside = Math.max(0, inside - (room.calm ? 1 : dt / 0.6));
      }
      if (job && job.tries > tried) {
        tried = job.tries;
        const c = hero();
        sparks.burst({ x: c.x, y: floor - c.s * 0.25, count: 3, angle: -Math.PI / 2, spread: 2.4, speed: [90, 240], life: [0.2, 0.5], size: [2, 4], gravity: 600, color: [NIGHT.cream, NIGHT.yellow] });
        shake.hit(0.13);
        sound.tone({ freq: 150 + (tried % 5) * 14, type: 'square', release: 0.05, gain: 0.05, id: 'pick', gap: 110 });
      }
      sparks.update(dt);
      shake.update(dt);
    },
    draw(room) {
      const { g, w, h } = room, c = hero();
      hall(g, w, h, floor, [{ x: c.x, r: c.s * 0.9 }]);
      person(g, Math.max(28, c.x - c.s / 2 - (w < 700 ? 40 : 80)), floor, { size: w < 700 ? 0.85 : 1.15 });
      g.save();
      g.translate(shake.x, shake.y);
      const wide = Math.min(w - 40, 460);
      paper(g, state === 'write' ? words.value || SAMPLE : note, c.x, c.top, c.s * 0.74, wide, ease.inOutCubic(inside), state === 'write' && !words.value);
      const n = state === 'write' || state === 'sealed' ? mine?.n : mail?.n;
      lock(g, c.x, floor, c.s, { open: ease.outBack(open), digits: String(n ?? '') || undefined });
      if (job?.ms) {
        const [value, unit] = clock(job.ms);
        text(g, value, c.x, c.top - c.s * 0.17, c.s * 0.16, NIGHT.cream);
        text(g, unit, c.x, c.top - c.s * 0.04, c.s * 0.075, '#b3b0cf');
      }
      g.restore();
      sparks.each((p, t) => { g.globalAlpha = 1 - t; box(g, p.x, p.y, p.size, p.size, p.color); g.globalAlpha = 1; });
    },
  });

  /** 頁面一打開、或同一頁換了 #：有信就收下，然後把網址清乾淨，信改記在這筆瀏覽紀錄裡，重新整理還在 */
  function look() {
    const found = mailIn(location.hash);
    const kept = found === undefined ? mailIn((history.state as { mail?: string } | null)?.mail ?? '') : undefined;
    if (found !== undefined) history.replaceState({ mail: location.hash }, '', location.pathname + location.search);
    const got = found !== undefined ? found : kept;
    if (got === undefined) return false;
    receive(got);
    root.scrollIntoView({ behavior: 'instant' });
    return true;
  }
  addEventListener('hashchange', look);

  write();
  const arrived = look();
  room.loop.start();
  return { room, arrived, debug: { get state() { return state; }, get link() { return out.value; }, receive, look } };
}

/** 一張紙條，從鎖口 mouth 冒出來，字寫在鎖環上面（clear 那麼高）。inside 1 是整張沉到鎖後面 */
function paper(g: G, words: string, x: number, mouth: number, clear: number, wide: number, inside: number, ghost: boolean) {
  if (inside >= 1 || !words) return;
  const chars = [...words], size = chars.length > 24 ? 22 : 28, per = Math.floor((wide - 48) / size);
  g.font = `${size}px Huninn, "PingFang TC", sans-serif`;
  const lines: string[] = [''];
  for (const c of chars) {
    if (g.measureText(lines[lines.length - 1] + c).width > per * size && !/[，。、！？：；」』）,.!?]/.test(c)) lines.push('');
    lines[lines.length - 1] += c;
  }
  const w = Math.max(150, Math.max(...lines.map((l) => g.measureText(l).width)) + 48);
  const tall = lines.length * size * 1.4 + 30, h = tall + clear + 10;
  const top = lerp(mouth - clear - tall, mouth + 10, inside);
  const narrow = lerp(1, 0.42, Math.min(1, inside * 1.6));
  g.save();
  g.translate(x, top);
  g.rotate(-0.02 * (1 - inside));
  g.scale(narrow, 1);
  // 沉下去的部分不要從鎖底下露出來
  box(g, -w / 2, 0, w, lerp(h, 40, inside), NIGHT.cream);
  box(g, -w / 2, 0, w, 8, NIGHT.red);
  g.globalAlpha = ghost ? 0.55 : 1;
  lines.forEach((l, i) => text(g, l, 0, 30 + i * size * 1.4, size, NIGHT.ink));
  g.restore();
}
