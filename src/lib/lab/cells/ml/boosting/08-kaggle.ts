import { damp } from '@/lib/kit';
import { sound } from '@/lib/kit/sound';
import data from '@/lib/lab/boosting/data/kaggle.json';
import { folk, leafGreen } from '@/lib/lab/boosting/folk';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num } from '@/lib/lab/live/params';
import { SANS, type Ctx } from '@/lib/lab/plot';

export const TEAMS = data.cv.length;
/** 由高到低排，回傳每一組的名次（0 是第一名） */
export function rank(scores: readonly number[]): number[] {
  const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  const out: number[] = [];
  order.forEach((team, place) => (out[team] = place));
  return out;
}
export const CV_RANK = rank(data.cv);
/** 名次 → 第幾組 */
export const BY_CV = CV_RANK.reduce<number[]>((a, place, team) => ((a[place] = team), a), []);
/** 第 0 份是真的測試集，之後是從同一批 1600 人重抽的考卷 */
export const examRank = (k: number) => rank(data.exams[k]);
/** 按第幾次考的是哪一份。真的測試集只考第一次，兩百份重抽的用完就從頭再輪 */
const paperOf = (open: number) => (open === 1 ? 0 : 1 + ((open - 2) % (data.exams.length - 1)));
/** 第 open 次考的冠軍，原本是驗證第幾名（1 起算） */
export const champion = (open: number) => CV_RANK[examRank(paperOf(open)).indexOf(0)] + 1;
/** 重抽的 200 份裡，每一組拿過幾次冠軍 */
export const CROWNS = data.exams.slice(1).reduce<number[]>((a, e) => ((a[rank(e).indexOf(0)] += 1), a), new Array(TEAMS).fill(0));

/** 拆開考卷之後那句話。冠軍有沒有換人，要跟上一份比過才能說 */
export function remark(open: number, place: number): string {
  const now = champion(open);
  if (open === 1) {
    if (now === place) return '押中了！再按一次換份考卷，看它守不守得住。';
    return `你押的考第 ${examRank(0)[BY_CV[place - 1]] + 1}，冠軍原本排第 ${now}。再按一次，換份考卷。`;
  }
  const held = now === champion(open - 1);
  if (now === place) {
    const hit = now === 1 ? `驗證第一名${held ? '守住了' : '這次真的第一'}` : held ? `原本第 ${now} 名連兩次拿冠軍` : `冠軍就是原本第 ${now} 名`;
    return `押中了！${hit}。重抽 200 份，它${now === 1 ? '只' : ''}拿過 ${CROWNS[BY_CV[now - 1]]} 次冠軍。`;
  }
  const turn = open === 2 ? '換人了' : '又換人了';
  const news =
    held
      ? now === 1 ? '這次守住了，還是驗證第一名。' : `冠軍沒換，還是原本第 ${now} 名。`
      : now === 1 ? `${turn}，輪到驗證第一名。` : `${turn}，換成原本第 ${now} 名。`;
  return `${news}重抽 200 份，驗證第一名只拿過 ${CROWNS[BY_CV[0]]} 次冠軍。`;
}

interface Runner {
  x: number;
  /** 0 站在起點（CV 名次），1 站在上面（測試名次） */
  up: number;
  hop: number;
}
export interface View {
  runners: Runner[];
  /** 押的是哪一組 */
  bet: number;
  /** 考了幾次；0 是還沒拆封 */
  exam: number;
  now: number[];
  /** 封條還蓋著多少 1～0 */
  seal: number;
}

export function layout(w: number, h: number) {
  const wide = w >= 640;
  const edge = 7; // 兩邊留一點，冠軍舉手才不會被切掉
  const pitch = (w - edge * 2) / TEAMS;
  const high = Math.min(wide ? 46 : 40, pitch * (wide ? 1.12 : 1.72));
  return { wide, pitch, high, X: (place: number) => edge + (place + 0.5) * pitch, top: (wide ? 80 : 74) + high, bottom: h - (wide ? 34 : 32) };
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, high, X, top, bottom } = layout(w, h);
  const open = v.exam > 0;
  const me = CV_RANK[v.bet];
  ctx.textBaseline = 'alphabetic';

  // 上排的台階：這次考試的名次
  const deck = (y: number, on: boolean) => {
    ctx.fillStyle = on ? '#0f4b52' : INK.raise;
    ctx.fillRect(0, y, w, 4);
    ctx.font = `12px ${SANS}`;
    ctx.fillStyle = on ? INK.text : INK.faint;
    for (let p = 0; p < TEAMS; p++) {
      ctx.textAlign = 'center';
      if (wide || p === 0 || (p + 1) % 5 === 0) ctx.fillText(String(p + 1), X(p), y + 18);
    }
  };
  deck(top, open);
  deck(bottom, true);

  // 名次連線：平的就是沒洗牌
  if (open) {
    v.runners.forEach((r, t) => {
      if (r.up < 0.02) return;
      const mine = t === v.bet;
      ctx.strokeStyle = mine ? INK.white : '#3b7480';
      ctx.lineWidth = mine ? 4 : 2;
      ctx.beginPath();
      const a = X(CV_RANK[t]);
      const y0 = bottom - 4;
      const y1 = y0 + (top + 26 - y0) * r.up;
      ctx.moveTo(a, y0);
      ctx.bezierCurveTo(a, y0 - (y0 - y1) * 0.5, r.x, y1 + (y0 - y1) * 0.5, r.x, y1);
      ctx.stroke();
    });
  }

  // 封條：拆開的時候從中間裂成兩半，往兩邊收
  if (v.seal > 0.01) {
    const half = w / 2;
    const y = top - high - 8;
    const bh = high + 8;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y - 20, w, bh + 40);
    ctx.clip();
    for (const side of [-1, 1]) {
      const dx = side * half * (1 - v.seal);
      ctx.fillStyle = '#c8bb93';
      ctx.beginPath();
      // 中間的裂口是鋸齒
      const out = side < 0 ? 0 : w;
      ctx.moveTo(out + dx, y);
      for (let i = 0; i <= 6; i++) ctx.lineTo(half + dx + (v.seal < 0.999 ? (i % 2 ? 5 : -5) : 0), y + (bh * i) / 6);
      ctx.lineTo(out + dx, y + bh);
      ctx.fill();
      ctx.fillStyle = '#4a4128';
      ctx.font = `700 ${wide ? 17 : 13}px ${SANS}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(side < 0 ? '測試集' : '1600 人', half + dx + side * (wide ? 150 : 86), y + bh / 2 + 1);
    }
    if (v.seal > 0.9) {
      ctx.fillStyle = '#c2413b';
      ctx.beginPath();
      ctx.arc(half, y + bh / 2, bh * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK.white;
      ctx.font = `900 ${bh * 0.42}px ${SANS}`;
      ctx.fillText('封', half, y + bh / 2 + 1);
    }
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  const winner = v.now.indexOf(0);
  // 押的那棵最後畫，才不會被擋住
  const order = v.runners.map((_, t) => t).sort((a, b) => Number(a === v.bet) - Number(b === v.bet));
  for (const t of order) {
    const r = v.runners[t];
    const mine = t === v.bet;
    const y = bottom + (top - bottom) * r.up - Math.sin(r.up * Math.PI) * 14;
    const settled = open && r.up > 0.98;
    folk(ctx, {
      x: r.x, y: y - Math.abs(Math.sin(r.hop)) * 7, h: mine ? high * 1.16 : high, kind: t % 4,
      color: mine ? INK.touch : leafGreen(t * 3), edge: INK.bg,
      mood: settled && t === winner ? 'happy' : settled && mine && v.now[t] > me ? 'worry' : 'calm',
      both: settled && t === winner, up: settled && t === winner ? 1 : 0,
      stride: r.up > 0.02 && r.up < 0.98 ? r.up * 14 : undefined,
    });
  }

  ctx.textAlign = 'left';
  ctx.font = `${wide ? 15 : 13}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  const head = wide ? 20 : 15;
  if (!open) {
    ctx.fillText('20 組參數照驗證分數排隊，你押黃色那棵。', 0, head);
    ctx.font = `900 ${wide ? 30 : 22}px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(`驗證 ${data.cv[v.bet].toFixed(4)}`, 0, head + (wide ? 36 : 28));
    ctx.font = `${wide ? 15 : 13}px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'right';
    ctx.fillText(`第 1 名和第 10 名只差 ${(data.cv[BY_CV[0]] - data.cv[BY_CV[9]]).toFixed(4)}`, w, head + (wide ? 36 : 28));
  } else {
    ctx.fillText(v.exam === 1 ? '第一次考：真正的測試集' : `第 ${v.exam} 次考：同樣 1600 人，重抽一份考卷`, 0, head);
    ctx.font = `900 ${wide ? 30 : 22}px ${SANS}`;
    ctx.fillStyle = INK.white;
    const line = `第 ${me + 1} 名 → 第 ${v.now[v.bet] + 1} 名`;
    ctx.fillText(line, 0, head + (wide ? 36 : 28));
    ctx.font = `${wide ? 15 : 13}px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'right';
    ctx.fillText(winner === v.bet ? '你押的那棵拿冠軍' : `冠軍原本第 ${CV_RANK[winner] + 1} 名`, w, head + (wide ? 36 : 28));
  }
}

export default defineCell({
  ask: '驗證第一名，上場還是第一嗎？',
  invite: '選一棵押它，再按黃色那行拆開測試集。',
  code: `
    pick = [[place]]  # 先押驗證分數第幾名
    search = RandomizedSearchCV(
        XGBClassifier(random_state=7),
        param_dist, n_iter=20, cv=4, scoring="roc_auc", random_state=7, n_jobs=-1,
    )
    search.fit(X_train, y_train)
    [[open|roc_auc_score(y_test, y_proba)]]
  `,
  params: {
    place: num(1, { min: 1, max: TEAMS, label: '押驗證分數第幾名' }),
    open: call({ label: '拆開測試集，再按就換一份考卷' }),
  },
  height: 340,
  demo: [{ set: 'open', to: 1, hold: 3200 }],
  note: '20 組參數都照 notebook 的方法調、重訓、考過測試集，先在 Mac 上跑好。第二次以後的考卷，是從同一批 1600 人裡抽 1600 次、抽完放回，看名次有多靠運氣。',
  leaves: '表格資料，樹就很夠用了。可是影像、文字要怎麼切？',

  run(out) {
    const view: View = { runners: Array.from({ length: TEAMS }, () => ({ x: 0, up: 0, hop: 0 })), bet: BY_CV[0], exam: 0, now: CV_RANK, seal: 1 };
    let placed = false;
    let cheer = 0;
    const stage = out.canvas({ height: (w) => (w >= 640 ? [300, 400] : [284, 370]), label: '二十組參數的排名' }, (ctx, w, h) => {
      const { X } = layout(w, h);
      if (!placed) view.runners.forEach((r, t) => (r.x = X(CV_RANK[t])));
      placed = true;
      draw(ctx, w, h, view);
    });

    out.loop((dt) => {
      const { X } = layout(stage.width, stage.height);
      let busy = false;
      const k = out.reduced ? 1e3 : 5.5;
      view.runners.forEach((r, t) => {
        const up = view.exam ? 1 : 0;
        const to = X(view.exam ? view.now[t] : CV_RANK[t]);
        // 名次好的晚一點到，冠軍最後揭曉
        const lag = out.reduced ? 1 : 0.55 + (0.45 * view.now[t]) / TEAMS;
        r.up = damp(r.up, up, k * lag, dt);
        r.x = damp(r.x, to, k * lag, dt);
        busy ||= Math.abs(r.up - up) > 0.004 || Math.abs(r.x - to) > 0.3;
      });
      const shut = view.exam ? 0 : 1;
      view.seal = damp(view.seal, shut, out.reduced ? 1e3 : 7, dt);
      busy ||= Math.abs(view.seal - shut) > 0.004;
      if (cheer > 0) {
        busy = true;
        cheer -= dt;
        const winner = view.runners[view.now.indexOf(0)];
        winner.hop = cheer > 0 && !out.reduced ? winner.hop + dt * 11 : 0;
      }
      if (!busy) return false;
    });

    stage.tap((p) => {
      const { pitch, X, top, bottom } = layout(stage.width, stage.height);
      // 拆開以後樹都上去了，點下排的數字就是點驗證名次
      if (view.exam && p.y > (top + bottom) / 2) return out.set('place', Math.round((p.x - X(0)) / pitch) + 1);
      let best = { d: pitch * 1.1, t: -1 };
      view.runners.forEach((r, t) => {
        const d = Math.abs(p.x - r.x);
        if (d < best.d) best = { d, t };
      });
      if (best.t >= 0) out.set('place', CV_RANK[best.t] + 1);
    });
    stage.hover((p) => {
      stage.canvas.style.cursor = p ? 'pointer' : '';
    });

    /** 封條是示範拆的，不是使用者拆的 */
    let staged = false;
    return ({ place, open }, changed) => {
      if (!out.el.closest('[data-touched]')) staged = open > 0;
      else if (staged) {
        // 示範拆的不算：換人來的時候封條貼回去，他親手拆的第一份才是真的測試集
        staged = false;
        const again = changed.includes('open');
        if (open && again) {
          view.seal = 1;
          view.runners.forEach((r, t) => Object.assign(r, { x: layout(stage.width, stage.height).X(CV_RANK[t]), up: 0 }));
        }
        if (open) return out.set('open', again ? 1 : 0);
      }
      view.bet = BY_CV[place - 1];
      view.exam = open;
      view.now = open ? examRank(paperOf(open)) : CV_RANK;
      view.runners.forEach((r) => (r.hop = 0));
      const mine = view.now[view.bet] + 1;
      stage.label = open ? `押驗證第 ${place} 名，這次考第 ${mine} 名；冠軍原本是第 ${champion(open)} 名` : `二十組照驗證分數排隊，押第 ${place} 名`;
      if (changed.includes('open') && open) {
        cheer = 1.8;
        sound.noise({ release: 0.5, gain: 0.05, filter: { freq: 900, to: 2600 }, id: 'drum' });
        sound.chord(mine === 1 ? ['C5', 'E5', 'G5', 'C6'] : ['A4', 'E5'], { strum: 0.07, gain: 0.05 });
      }
      if (!open) out.say(place === 1 ? null : `押第 ${place} 名。按黃色那行，看它上場考第幾。`);
      else if (changed.includes('place') && changed.length === 1) out.say('看過答案才換人押，這份測試集就不算「沒看過」了。');
      else out.say(remark(open, place));
    };
  },
});
