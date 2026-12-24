import { INK } from '@/lib/lab/colors';
import { chase } from '@/lib/kit';
import { actor, figure, nameTag, nearest, pack, paint, place, walk, type Actor } from '@/lib/lab/crowd';
import { defineCell } from '@/lib/lab/live/cell';
import { snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Box, type Ctx } from '@/lib/lab/plot';
import { steady } from '@/lib/lab/steady';
import { describe, MEDIAN_AGE, PEOPLE, rate, who, type Passenger } from '@/lib/lab/titanic';

/** 一群每一欄都一樣的人。pandas 留第一個，其他的算重複 */
export type Twins = Passenger[];

const age = (p: Passenger, filled: boolean) => p.age ?? (filled ? MEDIAN_AGE : null);
/** 少了 deck 之後剩下的欄位。class、alive 這些是換句話說的欄位，值一定跟著一樣；who 是照原本的年齡分的 */
const row = (p: Passenger, filled: boolean) => [p.alive, p.pclass, p.sex, age(p, filled), p.sibsp, p.parch, p.fare, p.port, who(p)].join();

/** 照 clean.duplicated() 的規則分組，人多的排前面 */
export function twins(filled: boolean): Twins[] {
  const by = new Map<string, Twins>();
  for (const p of PEOPLE) {
    const key = row(p, filled);
    const group = by.get(key);
    if (group) group.push(p);
    else by.set(key, [p]);
  }
  return [...by.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length || a[0].i - b[0].i);
}
export const duplicated = (groups: Twins[]): Passenger[] => groups.flatMap((g) => g.slice(1));

interface Line {
  group: Twins;
  /** 第一個人的腳底中點、每個人隔多遠、多高 */
  x: number;
  y: number;
  dx: number;
  h: number;
}
export interface View {
  crowd: Actor[];
  groups: Twins[];
  filled: boolean;
  dropped: boolean;
  gone: Set<number>;
  /** 正在跳動的數字 */
  shown: { rate: number; rows: number };
  lines: Line[];
  pick: Actor | null;
  hot: number;
}

const isBrothers = (g: Twins) => g[0].sibsp === 8 && g[0].sex === 'male';

/** 人多的組一組排一列，其他人站在旁邊那一塊（手機放不下，就只留隊伍） */
export function arrange(v: View, w: number, h: number) {
  const wide = w >= 640;
  const top = wide ? 26 : 54;
  const most = wide ? 11 : 8;
  const pitch = Math.min(wide ? 36 : 29, (h - top) / most);
  const rows = Math.min(most, Math.floor((h - top) / Math.min(pitch, 30)));
  const from = wide ? 196 : 126;
  const room = wide ? w * 0.6 : w;
  const dx = Math.min(pitch * 0.68, (room - from) / 15);
  v.lines = v.groups.slice(0, rows).map((group, k) => ({ group, x: from + dx / 2, y: top + (k + 1) * pitch - 4, dx, h: Math.min(pitch - 5, dx * 1.62) }));
  const queued = new Set<number>();
  for (const l of v.lines) {
    l.group.forEach((p, k) => {
      queued.add(p.i);
      const away = v.gone.has(p.i);
      // 走掉的人往右邊走出去，不是原地消失
      v.crowd[p.i].to = { x: l.x + k * l.dx + (away ? 60 + k * 6 : 0), y: l.y, h: l.h };
    });
  }
  const rest = v.crowd.filter((a) => !queued.has(a.p.i));
  if (wide) {
    const x = w * 0.6 + 36;
    const y = 118;
    const block = pack(rest.length, w - x, h - y);
    place(rest, { ...block, width: w - x }, x, y);
  }
  for (const a of v.crowd) a.stay = v.gone.has(a.p.i) || (!wide && !queued.has(a.p.i)) ? 0 : 1;
}

const label = (p: Passenger, filled: boolean) => {
  const a = age(p, filled);
  return [`${'一二三'[p.pclass - 1]}等${p.sex === 'female' ? '女' : '男'}`, a === null ? '不詳' : `${a}歲`, p.fare.toFixed(2)];
};

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 640;
  const size = wide ? 14 : 13;
  const cols = wide ? [0, 62, 176] : [0, 46, 118];
  ctx.textBaseline = 'middle';
  const write = (text: string, x: number, y: number, color: string, font = `${size}px ${MONO}`, align: CanvasTextAlign = 'left') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };

  if (wide) {
    write('艙等', cols[0], 8, INK.dim);
    write('年齡', cols[1], 8, INK.dim);
    write('票價', cols[2], 8, INK.dim, undefined, 'right');
    write('每一欄都一模一樣的人，站成一排', 196, 8, INK.dim, `14px ${SANS}`);
  }
  v.lines.forEach((l, k) => {
    const mid = l.y - l.h / 2;
    if (k === v.hot) {
      ctx.fillStyle = INK.raise;
      ctx.fillRect(-6, l.y - l.h - 3, (wide ? w * 0.6 : w) + 6, l.h + 7);
    }
    const [kind, years, fare] = label(l.group[0], v.filled);
    const color = k === v.hot ? INK.white : INK.text;
    write(kind, cols[0], mid, color);
    write(years, cols[1], mid, color);
    write(fare, cols[2], mid, color, undefined, 'right');
    // 走掉的人留下空位
    const holes = l.group.slice(1).map((_, i) => i + 1).filter((i) => v.gone.has(l.group[i].i));
    if (holes.length) {
      ctx.strokeStyle = '#35626f';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const i of holes) figure(ctx, l.x + i * l.dx, l.y, l.h, who(l.group[i]));
      ctx.stroke();
    }
    if (isBrothers(l.group)) {
      const x = l.x + l.group.length * l.dx + 4;
      write(v.dropped ? '四個兄弟，剩下一個' : wide ? '8 個手足、2 個父母，票價一樣' : '四個兄弟', x, mid, v.dropped ? INK.orange : INK.dim, `${v.dropped ? 700 : 400} ${size}px ${SANS}`);
    }
  });

  paint(ctx, v.crowd);

  const pct = `${(v.shown.rate * 100).toFixed(1)}%`;
  const left = `${Math.round(v.shown.rows)} 列`;
  if (wide) {
    const x = w * 0.6 + 36;
    // 平板比較窄，大字跟著縮，後面的「生還率」才放得下
    const big = `900 ${Math.min(68, Math.round((w - x) * 0.225))}px ${SANS}`;
    ctx.font = big;
    const after = x + ctx.measureText(pct).width + 8;
    write(pct, x - 3, 34, INK.white, big);
    write('生還率', after, 52, INK.dim, `15px ${SANS}`);
    write(v.dropped ? `剩 ${left}，少了 ${PEOPLE.length - Math.round(v.shown.rows)} 個人` : `${left}，其他人站在這裡`, x, 94, v.dropped ? INK.orange : INK.dim, `${v.dropped ? 700 : 400} 15px ${SANS}`);
  } else {
    write(pct, 0, 20, INK.white, `900 40px ${SANS}`);
    write(v.dropped ? `生還率，剩 ${left}` : `生還率，${left}`, w, 14, INK.dim, `13px ${SANS}`, 'right');
    write(v.dropped ? `少了 ${PEOPLE.length - Math.round(v.shown.rows)} 個人` : `另外還有 ${v.groups.length - v.lines.length} 組`, w, 34, v.dropped ? INK.orange : INK.dim, `${v.dropped ? 700 : 400} 13px ${SANS}`, 'right');
  }
  if (v.pick) nameTag(ctx, w, h, v.pick, describe(v.pick.p));
}

export default defineCell({
  ask: '兩列資料一模一樣，就是同一個人嗎？',
  invite: '點一下 `clean.drop_duplicates()`，看誰不見了。',
  code: `
    clean = clean.drop(columns=["deck"])  # 缺 77%，整欄拿掉
    [[fill|clean["age"] = clean["age"].fillna(clean["age"].median())]]
    print("重複列:", clean.duplicated().sum(), "筆")
    [[drop|clean = clean.drop_duplicates()]]
    print(f"生還率 {clean['survived'].mean():.1%}")
  `,
  params: {
    fill: snip(true, { label: '補值：年齡不詳的都補成中位數 28 歲' }),
    drop: snip(false, { label: '把重複的列刪掉' }),
  },
  height: 400,
  demo: [{ set: 'drop', to: true, hold: 2600 }],
  note: '這份資料沒有名字，也沒有票號，所以分不出誰是誰。隊伍只畫人最多的幾組；燈亮著的是活下來的人。',
  leaves: '人都留下來了。那麼，誰比較容易活下來？',

  run(out) {
    steady(out);
    const crowd = PEOPLE.map(actor);
    const view: View = { crowd, groups: [], filled: true, dropped: false, gone: new Set(), shown: { rate: 0, rows: 0 }, lines: [], pick: null, hot: -1 };
    let goal = { rate: rate(PEOPLE), rows: PEOPLE.length };
    view.shown = { ...goal };
    let size = '';
    /** 點過的人：手指放開、滑鼠離開，名牌都還留著 */
    let kept: Actor | null = null;
    const lay = () => {
      const now = `${stage.width}x${stage.height}`;
      if (now === size) return;
      size = now;
      arrange(view, stage.width, stage.height);
    };
    const stage = out.canvas({ height: out.thumb ? 410 : [270, 430], label: '資料一模一樣的乘客' }, (ctx, w, h) => {
      lay();
      draw(ctx, w, h, view);
    });

    out.loop((dt) => {
      lay();
      const k = out.reduced ? 1e3 : 5;
      view.shown.rate = chase(view.shown.rate, goal.rate, k, dt, 0.0001);
      view.shown.rows = chase(view.shown.rows, goal.rows, k, dt, 0.2);
      if (!walk(crowd, dt, out.reduced) && view.shown.rate === goal.rate && view.shown.rows === goal.rows) return false;
    });

    const lineAt = (p: { x: number; y: number }) =>
      p.x < stage.width * (stage.width >= 640 ? 0.6 : 1) ? view.lines.findIndex((l) => p.y <= l.y + 4 && p.y > l.y - l.h - 4) : -1;
    stage.hover((p) => {
      view.hot = p ? lineAt(p) : -1;
      view.pick = p ? (view.hot < 0 ? nearest(crowd, p) : null) : kept;
      stage.canvas.style.cursor = view.hot >= 0 ? 'pointer' : '';
    });
    stage.tap((p) => {
      kept = view.pick;
      const line = view.lines[lineAt(p)];
      if (!line) return;
      const { group } = line;
      const [a] = group;
      if (isBrothers(group)) out.say('8 個手足、2 個父母、同一個票價。這四列是一家的四兄弟，不是同一個人。');
      else out.say(`這 ${group.length} 個人都是${'一二三'[a.pclass - 1]}等艙的${a.sex === 'female' ? '女' : '男'}乘客。資料長得一樣，人不一樣。`);
    });

    return ({ fill, drop }) => {
      view.pick = kept = null;
      view.filled = fill;
      view.dropped = drop;
      view.groups = twins(fill);
      const extra = duplicated(view.groups);
      view.gone = new Set(drop ? extra.map((p) => p.i) : []);
      const left = PEOPLE.filter((p) => !view.gone.has(p.i));
      goal = { rate: rate(left), rows: left.length };
      size = '';
      stage.label = `有 ${extra.length} 列和別人一模一樣。${drop ? `刪掉之後剩 ${left.length} 列，` : ''}生還率 ${(goal.rate * 100).toFixed(1)}%`;
      if (drop && fill) out.say('116 個人不見了，生還率多出 2.9 個百分點。他們不是重複，只是沒留下名字。');
      else if (drop) out.say('不補年齡，只會刪 111 列。補成同一個 28 歲，又多出 5 列假的重複。');
      else if (!fill) out.say('年齡留白，還是有 111 列和別人一模一樣。');
      else out.say(null);
    };
  },
});
