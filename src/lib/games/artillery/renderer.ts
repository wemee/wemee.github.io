/**
 * 《彈道對決》的畫面。一個純函式 draw(ctx, view)，不碰 DOM、不記狀態，
 * 所以同一份程式可以在瀏覽器跑，也可以離線輸出成圖。
 *
 * 由後往前疊：天空 → 四張山 → 天氣 → 戰場 → 縫線（打過的彈道）→ 人物 → 爆炸 → 指尖的量角扇。
 */
import { drawBanner, drawCannon, drawDog, drawFoe, type Ink, type Mood } from './actors';
import { drawBackdrop, type Backdrop } from './backdrop';
import type { Field } from './field';
import { FOES, type FoeId } from './foes';
import { growOf, LABEL_H, labelDrop } from './layout';
import { alpha, mix, skyLantern, type Ctx } from './paper';
import type { Fix } from './plan';
import { clamp, lerp, mulberry32, smoothstep } from './random';
import type { Side, Vec2 } from './types';

export const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';
export const YELLOW = '#ffc61a';
export const RED = '#e2321f';
const CREAM = '#fff4d6';

export interface Camera {
    /** 畫面正中央對著哪裡（世界座標）、一單位幾 CSS px */
    x: number;
    y: number;
    zoom: number;
}

export interface ActorView {
    x: number;
    groundY: number;
    lift: number;
    tilt: number;
    /** 砲管仰角（度）、拉弓 0~1、輪子轉角 */
    angle: number;
    stretch: number;
    wheel: number;
    /** 0~1 */
    hp: number;
    mood: Mood;
    moodTime: number;
    look: number;
    stare: number;
}

/** 打過的一發：天上一條縫線，底下紙上刻著差多少 */
export interface Trace {
    side: Side;
    points: Vec2[];
    apex: Vec2;
    impact: Vec2 | null;
    /** 目標當時在哪 */
    targetX: number;
    /** 落點那裡的地面高度。直接打中砲台時落點在半空，字還是要剪在地上 */
    floor: number;
    label: string;
    /** 被山擋住：不量離對手多遠，改畫一個箭頭指要往哪改 */
    blocked: boolean;
    fix: Fix | null;
    /** 第幾新，0 是最近一發（用來決定深淺與標籤位置），可以是小數，換手時平滑移動 */
    rank: number;
}

export interface Boom {
    x: number;
    y: number;
    age: number;
    size: number;
    seed: number;
    wet: boolean;
}

export interface Bit {
    x: number;
    y: number;
    size: number;
    rotation: number;
    color: string;
    /** 壽命走到哪，0~1 */
    t: number;
}

export interface FanMark {
    angle: number;
    power: number;
    label: string;
    rank: number;
    fix: Fix | null;
}

/** 畫面座標的一塊方形 */
export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Fan {
    /** 手機：固定攤在下半部的黑紙上，不跟著手指跑 */
    docked: boolean;
    /** 按下的那一點與手指現在的位置（CSS px）；沒按著的時候 pointer 是 null，只是攤在那裡 */
    x: number;
    y: number;
    pointer: Vec2 | null;
    radius: number;
    angle: number;
    power: number;
    marks: FanMark[];
    /** 0~1，淡入 */
    show: number;
}

export interface View {
    width: number;
    height: number;
    /** 前景黑紙從哪個高度開始（CSS px） */
    apron: number;
    /** 結局那張紙的上緣，還沒結束是 null */
    sheet: number | null;
    camera: Camera;
    rest: Camera;
    shake: Vec2;
    time: number;
    backdrop: Backdrop;
    field: Field;
    enter: (index: number) => number;
    foe: FoeId;
    actors: Record<Side, ActorView>;
    traces: Trace[];
    /** 正在天上的那一發 */
    shell: { x: number; y: number; side: Side; ribbon: Vec2[]; slow: number } | null;
    preview: Vec2[];
    booms: Boom[];
    /** 正在擴散的聲音 */
    rings: { x: number; y: number; radius: number }[];
    bits: Bit[];
    bubble: { side: Side; text: string; age: number } | null;
    /** 壓在畫面上的名牌，對話框和紙條要讓開 */
    plates: Box[];
    fan: Fan | null;
    /** 還沒學會之前，示範手勢的幽靈（0~1 循環） */
    ghost: number | null;
    /** 閃電 0~1 */
    flash: number;
}

export const toScreen = (view: Pick<View, 'width' | 'height' | 'camera'>, x: number, y: number): Vec2 => ({
    x: view.width / 2 + (x - view.camera.x) * view.camera.zoom,
    y: view.height / 2 + (y - view.camera.y) * view.camera.zoom,
});

export function draw(ctx: Ctx, view: View): void {
    const { width, height, camera, rest, backdrop, field } = view;
    const { scene } = backdrop;
    const zoom = camera.zoom;
    const ink: Ink = { ink: scene.ink, rim: scene.rim, glow: mix(scene.sky[0], scene.light.color, 0.6) };

    ctx.save();
    drawBackdrop(ctx, backdrop, {
        shiftX: (camera.x - rest.x) * zoom,
        shiftY: (camera.y - rest.y) * zoom,
        zoom: zoom / rest.zoom,
        enter: view.enter,
    });
    drawWeather(ctx, view, true);
    if (view.flash > 0.01) {
        ctx.fillStyle = alpha('#eaf6ff', view.flash * 0.75);
        ctx.fillRect(0, 0, width, height);
        drawBolt(ctx, view);
    }

    // ── 世界座標 ──
    const enter = view.enter(scene.sheets.length);
    ctx.save();
    ctx.translate(width / 2 + view.shake.x, height / 2 + view.shake.y + (1 - enter) * height * 0.5);
    ctx.scale(zoom, zoom);
    ctx.translate(-camera.x, -camera.y);

    drawTraces(ctx, view);
    drawField(ctx, view, field, ink);
    drawRings(ctx, view, ink);
    drawPreview(ctx, view);

    const grow = growOf(zoom);
    for (const side of ['enemy', 'player'] as Side[]) drawActor(ctx, view, side, ink, grow);
    drawShell(ctx, view, ink);
    for (const boom of view.booms) drawBoom(ctx, boom, ink);
    for (const bit of view.bits) drawBit(ctx, bit);
    ctx.restore();

    const labels = placeLabels(ctx, view);
    drawLabels(ctx, view, ink, labels);
    drawWeather(ctx, view, false);
    drawApron(ctx, view, ink);
    drawValance(ctx, view, ink);
    if (view.bubble) drawBubble(ctx, view, view.bubble, labels);
    if (view.ghost !== null) drawGhost(ctx, view, view.ghost);
    if (view.fan && view.fan.show > 0.01) drawFan(ctx, view.fan, ink, scene.carve);
    ctx.restore();
}

/** 最前面那張黑紙：尺和量角扇都剪在這上面，鏡頭怎麼動它都不動 */
function drawApron(ctx: Ctx, view: View, ink: Ink): void {
    const { width, height, apron } = view;
    const top = apron + (1 - view.enter(1)) * (height - apron + 30);
    // 撕出來的邊：三個不成比例的波疊起來，就不會看出週期
    const edge = (x: number) => top + Math.sin(x / 97 + 1) * 4 + Math.sin(x / 41) * 2.2 + Math.sin(x / 11.3) * 0.9;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-20, height + 40);
    for (let x = -20; x <= width + 20; x += 6) ctx.lineTo(x, edge(x));
    ctx.lineTo(width + 20, height + 40);
    ctx.closePath();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = -2;
    ctx.fillStyle = ink.ink;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = alpha(ink.rim, 0.42);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
}

/** 燈箱上緣的黑紙花邊。網站的細條疊在上面，任何天色都讀得到 */
function drawValance(ctx: Ctx, view: View, ink: Ink): void {
    const { width } = view;
    const [bar, step] = [52, 46];
    const n = Math.ceil(width / step);
    const w = width / n;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-20, -20);
    ctx.lineTo(-20, bar);
    ctx.lineTo(0, bar);
    for (let i = 0; i < n; i++) ctx.quadraticCurveTo(w * (i + 0.5), bar + 17, w * (i + 1), bar);
    ctx.lineTo(width + 20, bar);
    ctx.lineTo(width + 20, -20);
    ctx.closePath();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = ink.ink;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = alpha(ink.rim, 0.7);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = view.backdrop.scene.carve;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
        const x = w * (i + 0.5);
        ctx.moveTo(x - 9, bar - 2.5);
        ctx.quadraticCurveTo(x, bar + 7.5, x + 9, bar - 2.5);
        ctx.quadraticCurveTo(x, bar + 2, x - 9, bar - 2.5);
    }
    ctx.fill();
    ctx.restore();
}

// ── 戰場 ─────────────────────────────────────────

function drawField(ctx: Ctx, view: View, field: Field, ink: Ink): void {
    const { scene } = view.backdrop;
    ctx.drawImage(field.image, field.left, field.top, field.width, field.height);
    ctx.fillStyle = ink.ink;
    ctx.fillRect(field.left, field.top + field.height - 1, field.width, 1200);

    if (field.sea) {
        // 水面透著光，浪一條一條慢慢移
        const y = 464;
        ctx.save();
        ctx.clip(field.sea);
        for (let i = 0; i < 7; i++) {
            ctx.strokeStyle = alpha(mix(scene.rim, scene.carve, i / 7), 0.9 - i * 0.12);
            ctx.lineWidth = Math.max(1.6 - i * 0.12, 1 / view.camera.zoom);
            ctx.setLineDash([26 + i * 9, 12 + i * 7]);
            ctx.lineDashOffset = Math.sin(view.time * 0.5 + i * 1.3) * 16 + i * 23;
            ctx.beginPath();
            for (let x = 100; x <= 900; x += 14) ctx.lineTo(x, y + 1.5 + i * 3.6 + Math.sin(x / 26 + view.time * 1.2 + i) * 0.9);
            ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
    }
}

function drawRings(ctx: Ctx, view: View, ink: Ink): void {
    for (const ring of view.rings) {
        const fade = clamp(1 - ring.radius / 900, 0, 1);
        ctx.strokeStyle = alpha(ink.glow, 0.5 * fade);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = alpha(ink.glow, 0.16 * fade);
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, Math.max(0, ring.radius - 7), 0, Math.PI * 2);
        ctx.stroke();
    }
}

// ── 縫線 ─────────────────────────────────────────

function drawTraces(ctx: Ctx, view: View): void {
    const { scene } = view.backdrop;
    const px = 1 / view.camera.zoom;
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const trace of [...view.traces].sort((a, b) => b.rank - a.rank)) {
        const strength = trace.side === 'enemy' ? 0.55 * clamp(1.4 - trace.rank, 0, 1) : clamp(1 - trace.rank * 0.34, 0, 1);
        if (strength <= 0 || trace.points.length < 2) continue;
        const line = new Path2D();
        trace.points.forEach((p, i) => (i ? line.lineTo(p.x, p.y) : line.moveTo(p.x, p.y)));
        const thread = trace.side === 'enemy' ? RED : scene.text;
        // 底下墊一條淺的，線經過深色的山時才看得到
        ctx.setLineDash([]);
        ctx.strokeStyle = alpha(contrastOf(scene.text), 0.3 * strength);
        ctx.lineWidth = 4.6 * px;
        ctx.stroke(line);
        ctx.setLineDash([9 * px, 6 * px]);
        ctx.strokeStyle = alpha(thread, 0.92 * strength);
        ctx.lineWidth = (trace.rank < 0.5 ? 2.3 : 1.7) * px;
        ctx.stroke(line);
        ctx.setLineDash([]);
        if (trace.side === 'player') {
            // 別在最高點的一根針
            const { x, y } = trace.apex;
            ctx.fillStyle = alpha(thread, strength);
            ctx.beginPath();
            ctx.moveTo(x, y - 3 * px);
            ctx.lineTo(x - 4.5 * px, y - 12 * px);
            ctx.lineTo(x + 4.5 * px, y - 12 * px);
            ctx.fill();
        }
    }
}

/** 深字配淺底、淺字配深底 */
const contrastOf = (hex: string) => (parseInt(hex.slice(1, 3), 16) > 140 ? '#000000' : '#ffffff');

interface Label extends Box {
    trace: Trace;
    /** 落點在畫面上的位置 */
    from: Vec2;
    fresh: boolean;
    size: number;
    /** 快要被名牌或結局的紙蓋到時先淡掉，0~1。半截字比沒有字更糟 */
    show: number;
}

/** 紙條裡箭頭佔的寬度 */
const ARROW = 20;

/** 差多少，直接剪在落點底下的黑紙上。新的那張一定在，舊的讓位；沒地方就不擠。x、y 是中心 */
export function placeLabels(ctx: Pick<Ctx, 'font' | 'measureText'>, view: Pick<View, 'width' | 'height' | 'camera' | 'traces' | 'actors' | 'apron' | 'sheet' | 'plates'>): Label[] {
    const shown = view.traces.filter((t) => t.impact && t.label && t.rank < (t.side === 'player' ? 2.6 : 0.9)).sort((a, b) => a.rank - b.rank);
    const placed: Label[] = [];
    const ui = clamp(view.width / 1500, 1, 1.3);
    const { zoom } = view.camera;
    const grow = growOf(zoom) * zoom;
    const { player, enemy } = view.actors;
    /** 這個高度會不會壓到那支旗子，0~1 */
    const besideFlag = (a: ActorView, y: number) => {
        const foot = toScreen(view, a.x, a.groundY).y;
        return smoothstep((y + 27 - (foot - 104 * grow)) / 20) * smoothstep((foot + 26 - y) / 20);
    };
    for (const trace of shown) {
        const from = toScreen(view, trace.impact!.x, trace.floor);
        const fresh = trace.rank < 0.5;
        // 鏡頭跟著剛落地的那一發走，別的標籤落點不在畫面裡的話，貼在邊上只會讓人看錯地方
        if (trace !== view.traces.at(-1) && (from.x < 0 || from.x > view.width)) continue;
        // 撞山的那句比較長，手機上小一號才放得下
        const size = (!fresh ? 14 : trace.fix && view.width < 600 ? 17 : 20) * ui;
        ctx.font = `900 ${size}px ${SERIF}`;
        const w = ctx.measureText(trace.label).width + 16 + (trace.fix ? ARROW : 0);
        let y = from.y + labelDrop(zoom);
        // 兩邊的旗子之間放得下就不要蓋住旗子
        const [mine, theirs] = [toScreen(view, player.x, 0).x + 14 * grow, toScreen(view, enemy.x, 0).x - 14 * grow];
        let [left, right] = [8, view.width - 8];
        if (mine > 0) left = lerp(left, Math.max(left, mine), besideFlag(player, y));
        if (theirs < view.width) right = lerp(right, Math.min(right, theirs), besideFlag(enemy, y));
        if (right - left < w) left = right = (left + right) / 2;
        // 打在旗子旁邊的那種（近了 12 公尺）本來就該寫在它腳下
        const outside = from.x < mine || from.x > theirs;
        const x = outside ? clamp(from.x, w / 2 + 8, view.width - w / 2 - 8) : left === right ? left : clamp(from.x, left + w / 2, right - w / 2);
        const clash = () => placed.some((t) => Math.abs(t.x - x) < (t.w + w) / 2 && Math.abs(t.y - y) < 25);
        while (clash() && y < from.y + 62) y += 26;
        if (clash() || (y > view.apron - 14 && !fresh)) continue;
        if (view.sheet === null && y > view.apron - 14) {
            y = view.apron - 14;
            // 夾回黑紙上面又疊到別張：整張不畫，不要留半截字
            if (clash()) continue;
        }
        const [halfW, halfH] = [w / 2, LABEL_H / 2];
        const room = view.plates.reduce(
            (gap, p) => Math.min(gap, Math.max(p.x - (x + halfW), x - halfW - (p.x + p.w), y - halfH - (p.y + p.h), p.y - (y + halfH))),
            (view.sheet ?? Infinity) - (y + halfH)
        );
        const show = smoothstep(room / 6);
        if (show > 0) placed.push({ trace, x, y, w, h: LABEL_H, from, fresh, size, show });
    }
    return placed;
}

function drawLabels(ctx: Ctx, view: View, ink: Ink, placed: Label[]): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 位子先給新的，畫的時候新的最後畫，才不會被舊的那根線劃過去
    for (const { trace, x, y, w, h, from, fresh, size, show } of [...placed].reverse()) {
        const strength = clamp(1 - trace.rank * (trace.side === 'player' ? 0.32 : 1.1), 0, 1) * show;
        const target = toScreen(view, trace.targetX, trace.floor);
        ctx.strokeStyle = alpha(ink.glow, 0.8 * strength);
        ctx.lineWidth = fresh ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y + 5);
        ctx.lineTo(clamp(from.x, x - w / 2 + 4, x + w / 2 - 4), y - (fresh ? 15 : 10));
        ctx.stroke();
        if (fresh && !trace.blocked && Math.abs(target.x - from.x) > 24) {
            // 量到目標的那一段
            const s = Math.sign(target.x - from.x);
            const yy = from.y + 12;
            ctx.beginPath();
            ctx.moveTo(from.x, yy);
            ctx.lineTo(target.x - s * 2, yy);
            ctx.moveTo(target.x - s * 8, yy - 4);
            ctx.lineTo(target.x - s * 2, yy);
            ctx.lineTo(target.x - s * 8, yy + 4);
            ctx.stroke();
        }
        ctx.font = `900 ${size}px ${SERIF}`;
        ctx.fillStyle = alpha(ink.ink, 0.9 * strength);
        ctx.fillRect(x - w / 2, y - h / 2, w, h);
        if (trace.fix) {
            // 往上：丟高；斜上：又高又大力；往前：大力
            const { up, more } = trace.fix;
            const turn = up < 0 ? Math.PI / 2 : up === 0 ? 0 : more > 6 ? -Math.PI / 4 : -Math.PI / 2;
            drawArrow(ctx, x - w / 2 + 8 + ARROW / 2 - 2, y, turn, 8, alpha(YELLOW, strength));
        }
        ctx.fillStyle = alpha(ink.glow, strength);
        ctx.fillText(trace.label, x + (trace.fix ? ARROW / 2 : 0), y + 0.5);
    }
}

/** 以 (x, y) 為中心、半長 r 的箭頭；turn 是畫面上的方向，0 往右 */
function drawArrow(ctx: Ctx, x: number, y: number, turn: number, r: number, color: string): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(r - 5.5, -5);
    ctx.lineTo(r, 0);
    ctx.lineTo(r - 5.5, 5);
    ctx.stroke();
    ctx.restore();
}

function drawPreview(ctx: Ctx, view: View): void {
    const n = view.preview.length;
    if (n < 2) return;
    const px = 1 / view.camera.zoom;
    const color = view.backdrop.scene.text;
    view.preview.forEach((p, i) => {
        const k = 1 - i / n;
        ctx.fillStyle = alpha(contrastOf(color), 0.35 * k);
        ctx.beginPath();
        ctx.arc(p.x, p.y, (3.4 * k + 1.9) * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = alpha(color, 0.35 + 0.65 * k);
        ctx.beginPath();
        ctx.arc(p.x, p.y, (2.4 * k + 1) * px, 0, Math.PI * 2);
        ctx.fill();
    });
}

// ── 人物 ─────────────────────────────────────────

function drawActor(ctx: Ctx, view: View, side: Side, ink: Ink, grow: number): void {
    const a = view.actors[side];
    const out = side === 'player' ? -1 : 1;
    const foe = FOES[view.foe];
    ctx.save();
    ctx.translate(a.x, a.groundY - a.lift + 1.5);
    ctx.scale(grow, grow);

    // 旗插在後面，不跟著車身晃
    ctx.save();
    ctx.translate(out * 21, 2);
    drawBanner(ctx, ink, side === 'player' ? '勇' : foe.mark, side === 'player' ? YELLOW : RED, a.hp, SERIF);
    ctx.restore();

    ctx.save();
    ctx.rotate(a.tilt);
    ctx.save();
    ctx.translate(out * (side === 'player' ? 41 : 44), 0);
    const pose = { time: view.time + (side === 'enemy' ? 7 : 0), mood: a.mood, moodTime: a.moodTime, look: a.look, stare: a.stare };
    if (side === 'player') drawDog(ctx, ink, pose);
    else drawFoe(ctx, view.foe, ink, pose);
    ctx.restore();
    // 車身順著坡傾斜，砲管要扣掉這個傾斜：畫面上的角度必須等於真正的射角
    const facing = side === 'player' ? 1 : -1;
    drawCannon(ctx, ink, facing, a.angle + ((a.tilt * 180) / Math.PI) * facing, a.stretch, a.wheel);
    ctx.restore();
    ctx.restore();
}

// ── 砲彈與爆炸 ───────────────────────────────────

function drawShell(ctx: Ctx, view: View, ink: Ink): void {
    const shell = view.shell;
    if (!shell) return;
    const px = 1 / view.camera.zoom;
    const color = shell.side === 'player' ? YELLOW : RED;
    const n = shell.ribbon.length;
    const r = Math.max(5, 4.2 * px);
    if (n > 2) {
        // 後面拖一條紙帶
        const left: Vec2[] = [];
        const right: Vec2[] = [];
        for (let i = 0; i < n; i++) {
            const [p, q] = [shell.ribbon[Math.max(0, i - 1)], shell.ribbon[Math.min(n - 1, i + 1)]];
            const [dx, dy] = [q.x - p.x, q.y - p.y];
            const l = Math.hypot(dx, dy) || 1;
            const w = (i / n) * r * 0.82;
            const c = shell.ribbon[i];
            left.push({ x: c.x - (dy / l) * w, y: c.y + (dx / l) * w });
            right.push({ x: c.x + (dy / l) * w, y: c.y - (dx / l) * w });
        }
        ctx.beginPath();
        [...left, ...right.reverse()].forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    }
    if (shell.slow > 0.02) {
        // 慢下來的那一瞬間，周圍靜得只剩一圈光
        const halo = ctx.createRadialGradient(shell.x, shell.y, r, shell.x, shell.y, r * 7);
        halo.addColorStop(0, alpha(ink.glow, 0.75 * shell.slow));
        halo.addColorStop(1, alpha(ink.glow, 0));
        ctx.fillStyle = halo;
        ctx.fillRect(shell.x - r * 7, shell.y - r * 7, r * 14, r * 14);
    }
    ctx.beginPath();
    ctx.arc(shell.x, shell.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = ink.rim;
    ctx.lineWidth = 2 * Math.max(1, px);
    ctx.stroke();
    ctx.fillStyle = ink.ink;
    ctx.fill();
}

/** 一層層往外彈出來的紙花，然後縮回去（紙不會淡出，只會收起來） */
function drawBoom(ctx: Ctx, boom: Boom, ink: Ink): void {
    const rng = mulberry32(boom.seed);
    const { age, size } = boom;
    const colors = boom.wet ? [ink.ink, '#7fb6d6', '#cfe8f2', '#ffffff'] : [ink.ink, RED, '#ff8a2b', YELLOW, CREAM];
    colors.forEach((color, i) => {
        const t = clamp((age - i * 0.035) / 0.2, 0, 1);
        const gone = smoothstep((age - 0.34 - (colors.length - i) * 0.05) / 0.32);
        if (t <= 0 || gone >= 1) return;
        const pop = 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
        const r = size * (1 - i * 0.2) * pop * (1 - gone);
        const teeth = 11 + (i % 2) * 2;
        const turn = rng() * 6;
        ctx.beginPath();
        for (let k = 0; k < teeth * 2; k++) {
            const a = turn + (k / (teeth * 2)) * Math.PI * 2;
            const rr = r * (k % 2 ? 0.62 : 0.86 + rng() * 0.28);
            // 水花往上、往兩旁，不往下
            const flat = boom.wet && Math.sin(a) > 0 ? 0.15 : 1;
            const [px, py] = [boom.x + Math.cos(a) * rr * (boom.wet ? 0.62 : 1), boom.y + Math.sin(a) * rr * flat * (boom.wet ? 1.35 : 1)];
            k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.restore();
    });
    if (boom.wet) return;
    // 煙：幾團黑紙往上飄、越縮越小
    for (let i = 0; i < 7; i++) {
        const t = clamp((age - 0.16 - rng() * 0.12) / (1.1 + rng() * 0.6), 0, 1);
        const [dx, up, r] = [(rng() - 0.5) * size * 1.1, 24 + rng() * 46, size * (0.16 + rng() * 0.2)];
        if (t <= 0 || t >= 1) continue;
        ctx.beginPath();
        ctx.arc(boom.x + dx * (0.5 + t * 0.6), boom.y - 6 - up * (1 - (1 - t) ** 2), r * Math.sin(Math.min(1, t * 2.4) * Math.PI * 0.5) * (1 - t * t), 0, Math.PI * 2);
        ctx.fillStyle = mix(ink.ink, ink.rim, 0.14 + (i % 3) * 0.05);
        ctx.fill();
    }
}

function drawBit(ctx: Ctx, bit: Bit): void {
    const s = bit.size * (bit.t > 0.7 ? 1 - (bit.t - 0.7) / 0.3 : 1);
    ctx.save();
    ctx.translate(bit.x, bit.y);
    ctx.rotate(bit.rotation);
    // 紙片翻面：寬度隨轉動變窄
    ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(bit.rotation * 1.7)));
    ctx.fillStyle = bit.color;
    ctx.beginPath();
    ctx.moveTo(-s, -s * 0.6);
    ctx.lineTo(s * 0.8, -s * 0.75);
    ctx.lineTo(s, s * 0.55);
    ctx.lineTo(-s * 0.7, s * 0.7);
    ctx.fill();
    ctx.restore();
}

// ── 天氣 ─────────────────────────────────────────

/** behind：畫在戰場後面的那一半 */
function drawWeather(ctx: Ctx, view: View, behind: boolean): void {
    const { width, height, time, backdrop } = view;
    const { scene, layout } = backdrop;
    const shift = (view.camera.x - view.rest.x) * view.camera.zoom;
    if (scene.weather === 'rain') {
        // 雨是直直落下來的，因為沒有風
        const rng = mulberry32(behind ? 11 : 77);
        const n = Math.round((width * height) / (behind ? 9000 : 16000));
        ctx.fillStyle = alpha(scene.rim, behind ? 0.34 : 0.5);
        for (let i = 0; i < n; i++) {
            const depth = behind ? 0.4 : 0.9;
            const [fx, speed, l] = [rng(), 700 + rng() * 500, (behind ? 16 : 30) + rng() * 22];
            const x = (((fx * width * 1.2 - shift * depth) % width) + width) % width;
            const y = ((rng() * height + time * speed) % (height + 80)) - 60;
            ctx.fillRect(x, y, behind ? 1.1 : 1.7, l);
        }
    } else if (scene.weather === 'fog' && behind) {
        // 霧是描圖紙：半透明、邊緣剪成圓的，一條一條慢慢飄
        const rng = mulberry32(5);
        for (let i = 0; i < 4; i++) {
            const y = layout.horizon + (-150 + i * 58) * layout.unit;
            const drift = Math.sin(time * 0.045 + i * 2.1) * 90 - shift * (0.25 + i * 0.08);
            const strip = new Path2D();
            const from = -200 + rng() * width * 0.4;
            for (let x = from, lane = 0; x < from + width * (0.75 + rng() * 0.5); lane++) {
                const l = 150 + rng() * 190;
                const h = (13 + rng() * 13) * layout.unit;
                strip.roundRect(x + drift, y + ((lane % 3) - 1) * h * 0.8, l, h * 2, h);
                x += l * 0.62;
            }
            ctx.fillStyle = alpha(scene.haze, 0.42);
            ctx.fill(strip);
        }
    } else if (scene.weather === 'lanterns' && behind) {
        const rng = mulberry32(99);
        const n = Math.round(12 + width / 60);
        for (let i = 0; i < n; i++) {
            const size = 7 + rng() * rng() * 34;
            const depth = 0.04 + size * 0.006;
            const span = layout.horizon + 120;
            const x = rng() * width * 1.1 - shift * depth + Math.sin(time * 0.4 + i) * 6;
            const y = layout.horizon + 20 - ((rng() * span + time * (3 + size * 0.28)) % span);
            const glow = ctx.createRadialGradient(x, y - size * 0.4, 0, x, y - size * 0.4, size * 2.4);
            glow.addColorStop(0, alpha('#ffb24d', 0.42));
            glow.addColorStop(1, alpha('#ffb24d', 0));
            ctx.fillStyle = glow;
            ctx.fillRect(x - size * 2.4, y - size * 2.8, size * 4.8, size * 4.8);
            const body = new Path2D();
            skyLantern(body, x, y, size);
            const paper = ctx.createLinearGradient(0, y - size, 0, y);
            paper.addColorStop(0, '#f0703a');
            paper.addColorStop(0.6, '#ffb347');
            paper.addColorStop(1, '#fff0b0');
            ctx.fillStyle = paper;
            ctx.fill(body);
        }
    }
}

/** 閃電：一張剪成鋸齒的亮紙，亮一下就抽走 */
function drawBolt(ctx: Ctx, view: View): void {
    const strike = Math.floor(view.time / 3);
    const rng = mulberry32(strike * 7919 + 3);
    let x = view.width * (0.15 + rng() * 0.7);
    let y = view.height * 0.02;
    const end = view.backdrop.layout.horizon - 40;
    const left: Vec2[] = [];
    const right: Vec2[] = [];
    while (y < end) {
        const w = lerp(11, 1.5, y / end);
        left.push({ x: x - w, y });
        right.push({ x: x + w, y: y + 5 });
        y += 34 + rng() * 52;
        x += (rng() - 0.5) * 96;
    }
    ctx.beginPath();
    [...left, { x, y: end }, ...right.reverse()].forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = alpha('#ffffff', clamp(view.flash * 1.6, 0, 1));
    ctx.fill();
}

// ── 說話、示範、量角扇（畫面座標） ──────────────────

/** 兩段橫向範圍重疊的程度，0~1。用漸變的，鏡頭移動時對話框才不會一格一格跳 */
const overlapX = (a: Box, b: Box) => smoothstep((Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + 10) / 24);

function drawBubble(ctx: Ctx, view: View, bubble: NonNullable<View['bubble']>, labels: Label[]): void {
    const a = view.actors[bubble.side];
    const out = bubble.side === 'player' ? -1 : 1;
    const zoom = view.camera.zoom;
    const grow = growOf(zoom);
    const head = toScreen(view, a.x + out * 44 * grow, a.groundY - 58 * grow);
    const pop = clamp(bubble.age / 0.18, 0, 1);
    const k = 1 + 2.7 * (pop - 1) ** 3 + 1.7 * (pop - 1) ** 2;
    const size = view.width < 600 ? 16 : 18;
    ctx.save();
    ctx.font = `700 ${size}px ${SERIF}`;
    const w = ctx.measureText(bubble.text).width + 28;
    const h = size + 20;
    const tall = h + 13;
    const box: Box = { x: clamp(head.x - out * w * 0.32, w / 2 + 10, view.width - w / 2 - 10) - w / 2, y: head.y - 48 * grow * zoom - 12 - h, w, h: tall };
    // 平常浮在頭上。和「這一發差多少」撞到就往上讓，最上面是名牌就停在名牌下面
    for (const l of [...labels].sort((p, q) => q.y - p.y)) {
        const strip = { x: l.x - l.w / 2, y: l.y - l.h / 2, w: l.w, h: l.h };
        if (l.y > box.y + h / 2 - 44) box.y = Math.min(box.y, lerp(box.y, strip.y - 8 - tall, overlapX(box, strip)));
    }
    box.y = Math.max(box.y, 72);
    for (const plate of view.plates) box.y = Math.max(box.y, lerp(box.y, plate.y + plate.h + 8, overlapX(box, plate)));
    // 站得太高、頭上沒有位子了，就改在旁邊說，不要蓋住臉
    box.x -= out * (w / 2 + 44) * smoothstep((box.y + tall - head.y + 8) / 36);
    const [x, y] = [box.x + w / 2, box.y + h / 2];
    const tail = clamp(head.x, x - w / 2 + 14, x + w / 2 - 14);
    ctx.translate(tail, y + h / 2 + 12);
    ctx.scale(k, k);
    ctx.rotate(Math.sin(bubble.age * 3) * 0.006 - 0.012 * out);
    ctx.translate(-tail, -(y + h / 2 + 12));
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y - h / 2 + 2);
    ctx.lineTo(x + w / 2 - 2, y - h / 2 - 2);
    ctx.lineTo(x + w / 2 + 1, y + h / 2 - 1);
    ctx.lineTo(tail + 9, y + h / 2);
    ctx.lineTo(tail + 1, y + h / 2 + 13);
    ctx.lineTo(tail - 6, y + h / 2 + 1);
    ctx.lineTo(x - w / 2 + 2, y + h / 2 + 1);
    ctx.closePath();
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = CREAM;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#1c1a2b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bubble.text, x, y + 1);
    ctx.restore();
}

/** 示範手勢：一根手指按住、往左下拉、放開 */
function drawGhost(ctx: Ctx, view: View, t: number): void {
    if (!view.fan) return;
    const { x, y, radius } = view.fan;
    const pull = smoothstep(clamp((t - 0.12) / 0.5, 0, 1));
    const fade = t < 0.12 ? t / 0.12 : t > 0.78 ? clamp(1 - (t - 0.78) / 0.1, 0, 1) : 1;
    const a = (50 * Math.PI) / 180;
    const d = radius * 0.62 * pull;
    const [hx, hy] = [x - Math.cos(a) * d, y + Math.sin(a) * d];
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.strokeStyle = YELLOW;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = alpha(YELLOW, 0.28);
    ctx.beginPath();
    ctx.arc(hx, hy, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = YELLOW;
    ctx.beginPath();
    ctx.arc(hx, hy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

/**
 * 量角扇：從按下的那一點往左下展開的一片黑紙，上面剪著角度和力道。
 * 前幾發拉到哪裡都留一個洞，所以「比上一發多拉一點」是看得見的。
 */
function drawFan(ctx: Ctx, fan: Fan, ink: Ink, carve: string): void {
    const { x, y, radius: R, show, docked } = fan;
    const live = fan.pointer !== null;
    const open = docked ? 1 : smoothstep(show);
    const at = (angle: number, power: number): Vec2 => {
        const a = (angle * Math.PI) / 180;
        return { x: x - Math.cos(a) * (power / 100) * R, y: y + Math.sin(a) * (power / 100) * R };
    };
    ctx.save();
    ctx.globalAlpha = show;

    if (live && !docked) {
        ctx.beginPath();
        ctx.moveTo(x + 10, y - 10);
        ctx.arc(x, y, R + 22, Math.PI, Math.PI - (Math.PI / 2) * open, true);
        ctx.closePath();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 16;
        ctx.fillStyle = alpha(ink.ink, 0.9);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = alpha(ink.rim, 0.8);
        ctx.lineWidth = 1.4;
        ctx.stroke();
    }

    const line = live ? mix(carve, ink.glow, 0.35) : carve;
    ctx.strokeStyle = line;
    for (const p of [25, 50, 75, 100]) {
        ctx.lineWidth = p === 100 ? 2 : 1.2;
        ctx.setLineDash(p === 100 ? [] : [5, 5]);
        ctx.beginPath();
        ctx.arc(x, y, (p / 100) * R, Math.PI, Math.PI - (Math.PI / 2) * open, true);
        ctx.stroke();
    }
    ctx.setLineDash([]);
    for (let a = 0; a <= 90 * open + 0.01; a += 5) {
        const major = a % 15 === 0;
        const [p, q] = [at(a, 100), at(a, major ? 92 : 96)];
        ctx.lineWidth = major ? 1.8 : 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 12px ${SERIF}`;
    ctx.fillStyle = live ? ink.glow : mix(carve, ink.glow, 0.45);
    for (const a of [30, 45, 60]) {
        const p = at(a, 100 + (12 / R) * 100);
        ctx.fillText(`${a}`, p.x, p.y);
    }

    for (const mark of fan.marks) {
        const k = clamp(1 - mark.rank * 0.3, 0.2, 1);
        const p = at(mark.angle, mark.power);
        ctx.globalAlpha = show * k;
        ctx.strokeStyle = ink.glow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.stroke();
        if (mark.rank < 0.5 && mark.label) {
            // 扇子小的時候會壓到刻度上的數字，墊一塊同色的紙
            ctx.font = `700 13px ${SERIF}`;
            const w = ctx.measureText(mark.label).width;
            ctx.fillStyle = ink.ink;
            ctx.fillRect(p.x - 13 - w, p.y - 9, w + 4, 18);
            ctx.fillStyle = ink.glow;
            ctx.textAlign = 'right';
            ctx.fillText(mark.label, p.x - 11, p.y);
            ctx.textAlign = 'center';
        }
        if (mark.rank < 0.5 && mark.fix) {
            // 下一發的手指該往哪邊挪：近了往外、遠了往內、撞山往下
            const { up, more } = mark.fix;
            const to = at(mark.angle + Math.sign(up) * 8, mark.power + clamp(more, -12, 12));
            const turn = Math.atan2(to.y - p.y, to.x - p.x);
            drawArrow(ctx, p.x + Math.cos(turn) * 21, p.y + Math.sin(turn) * 21, turn, 8, YELLOW);
        }
    }
    ctx.globalAlpha = show;

    ctx.fillStyle = live ? YELLOW : line;
    ctx.beginPath();
    ctx.arc(x, y, live ? 6 : 8, 0, Math.PI * 2);
    ctx.fill();

    if (live && !docked) {
        ctx.font = `900 22px ${SERIF}`;
        ctx.textAlign = 'right';
        const text = `${Math.round(fan.angle)}°  ${Math.round(fan.power * 2) / 2}`;
        const w = ctx.measureText(text).width + 20;
        ctx.fillStyle = ink.ink;
        ctx.fillRect(x + 10 - w, y - 46, w, 32);
        ctx.fillStyle = ink.glow;
        ctx.fillText(text, x, y - 29);
    }
    if (live) {
        const knob = at(fan.angle, fan.power);
        ctx.strokeStyle = YELLOW;
        ctx.lineCap = 'round';
        ctx.lineWidth = lerp(5, 2.4, fan.power / 100);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(knob.x, knob.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(knob.x, knob.y, 10, 0, Math.PI * 2);
        ctx.fillStyle = YELLOW;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = ink.ink;
        ctx.stroke();
    }
    ctx.restore();
}
