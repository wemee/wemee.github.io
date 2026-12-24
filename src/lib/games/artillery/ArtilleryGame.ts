/**
 * 《彈道對決》瀏覽器層 — 把 Core 的回合制邏輯接上鏡頭、時間、聲音與輸入。
 *
 * Core 的 step() 是瞬間完成的（一次 = 一整發）。這裡沿著它記下的彈道把那一發「演」出來：
 * 往上衝得快、最高點慢下來、快落地時再慢一次；先看到火光，隔著山的距離才聽到爆炸。
 * 畫面在 renderer.ts，這裡只準備它要的 View。
 */
import { createLoop, type Loop } from '@/lib/kit/loop';
import { fitCanvas, type FittedCanvas } from '@/lib/kit/canvas';
import { onDrag } from '@/lib/kit/input';
import { createParticles, createShake, damp, ease, reducedMotion } from '@/lib/kit/juice';
import { ArtilleryAgent, type ArtilleryPlan } from '@/lib/ai/agents/ArtilleryAgent';
import type { Mood } from './actors';
import { ArtilleryCore } from './ArtilleryCore';
import { createAudio, type Audio } from './audio';
import { buildBackdrop, type Backdrop } from './backdrop';
import { AIM, FIELD, PHYSICS, SPEED_OF_SOUND } from './config';
import { buildField, type Field } from './field';
import { FOES, type Foe } from './foes';
import { endingCamera, layoutOf, worldOf, type Layout } from './layout';
import { LINES, type Cue } from './lines';
import { apexOf, metres, readShot, shotToward, type Reading } from './plan';
import { clamp, lerp, smoothstep } from './random';
import { draw, RED, YELLOW, type Boom, type Box, type Camera, type Fan, type Trace, type View } from './renderer';
import { SCENES, type Scene } from './scenes';
import { aiSigmaForStage, enemyHpForStage, planStage, type StagePlan } from './stage';
import type { ShotOutcome, Side, Vec2 } from './types';

export type Phase = 'entering' | 'opening' | 'aiming' | 'flying' | 'impact' | 'foeAiming' | 'over';

export interface StageEnd {
    cleared: boolean;
    stage: number;
    shots: number;
    hits: number;
    next: StagePlan;
}

/** 打過的一發，留在尺和量角扇上 */
export interface Mark extends Pick<Reading, 'short' | 'blocked' | 'fix'> {
    angle: number;
    power: number;
    rank: number;
}

export interface GameHooks {
    /** 換了一座山（含示範）。畫面外的字要跟著換顏色 */
    onStage?(info: { plan: StagePlan; scene: Scene; foe: Foe; demo: boolean; first: boolean }): void;
    onHp?(hp: Record<Side, number>, max: Record<Side, number>): void;
    onAim?(aim: { angle: number; power: number }, marks: Mark[]): void;
    onPhase?(phase: Phase, demo: boolean): void;
    /** 打完一發的說明，給提示與報讀用。drift 是被打的那邊移了幾公尺，正的是往右 */
    onShot?(info: { side: Side; reading: Reading; hit: boolean; drift: number; count: number }): void;
    /** 打完了：先把結局那張紙寫好，還不要拿出來 */
    onEnd?(end: StageEnd): void;
    /** 可以把紙插進來了 */
    onSheet?(): void;
    /** 寫好的那張紙，上緣會在哪個高度（CSS px）。鏡頭照這個讓開 */
    sheetTop?(): number;
    /** 名牌這些壓在畫面上的紙在哪，對話框和紙條才知道要讓開 */
    plates?(): Box[];
}

/** 記錄點一秒幾個 */
const POINTS_PER_SECOND = 1 / (PHYSICS.dt * PHYSICS.recordEvery);
/** 第一次來一定是這座山：中間一個圓丘，45 度就過得去 */
const FIRST_SEED = 42;
/** 沒人碰的話，多久之後自己示範 */
const DEMO_WAIT = 4.2;
/** 示範輪流上場的山。海邊和山谷的砲台站得高，會跟標題打架 */
const DEMO_STAGES = [1, 2, 3, 5, 6];
const FOE_AIM_TIME = 1.15;
/** 拉不到這麼遠（CSS px）放手就當作取消 */
const CANCEL_PX = 12;

interface Actor {
    /** 畫面上的位置。Core 開火當下就把震退算完了，要等砲彈落地才演過去 */
    x: number;
    fromX: number;
    toX: number;
    push: number;
    hop: number;
    angle: number;
    kick: number;
    wheel: number;
    hp: number;
    mood: Mood;
    moodTime: number;
    moodFor: number;
    look: number;
    stare: number;
}

interface Flight {
    outcome: ShotOutcome;
    cursor: number;
    apex: number;
    launch: number;
    /** 打得到或差一點點：落地前要再慢一次 */
    close: boolean;
}

const newActor = (x: number): Actor => ({
    x, fromX: x, toX: x, push: 1, hop: 0, angle: 45, kick: 0, wheel: 0, hp: 1,
    mood: 'idle', moodTime: 0, moodFor: Infinity, look: 0, stare: 0,
});

export class ArtilleryGame {
    readonly loop: Loop;
    readonly audio: Audio = createAudio();
    private readonly view: FittedCanvas;
    private readonly hooks: GameHooks;
    private readonly bits = createParticles(160);
    private readonly shake = createShake({ max: 16, seconds: 0.7 });
    private readonly calm = reducedMotion();
    private readonly offs: (() => void)[] = [];

    private core!: ArtilleryCore;
    private agent!: ArtilleryAgent;
    private plan!: StagePlan;
    private scene!: Scene;
    private seed = FIRST_SEED;
    private backdrop!: Backdrop;
    private field!: Field;
    private layout!: Layout;
    private camera!: Camera;
    /** 前景黑紙的上緣。結局那張紙比較矮的時候，它要跟著沉下去 */
    private apron = 0;
    /** 結局：紙的上緣，和配合它的取景。還沒結束是 null */
    private ending: { sheet: number; camera: Camera } | null = null;

    private phase: Phase = 'entering';
    private demo = true;
    private time = 0;
    private phaseTime = 0;
    private enterTime = 0;

    private aim = { angle: 45, power: 50 };
    private actors!: Record<Side, Actor>;
    private flight: Flight | null = null;
    private foePlan: ArtilleryPlan | null = null;
    private traces: Trace[] = [];
    private marks: Mark[] = [];
    private history: Trace[] = [];
    private booms: Boom[] = [];
    private rings: { x: number; y: number; radius: number }[] = [];
    private bubble: View['bubble'] = null;
    private bubbleFor = 0;
    private plates: Box[] = [];
    private flash = 0;
    private nextFlash = 5;
    private later: { at: number; run: () => void }[] = [];

    private drag: { x: number; y: number; pointer: Vec2; before: { angle: number; power: number } } | null = null;
    private fanShow = 0;
    /** 手機打開「微調」時，尺會蓋在量角扇的位子上，扇子就收起來 */
    fanHidden = false;
    private lastRatchet = 0;
    private preview: Vec2[] = [];
    private previewKey = '';
    /** 真的由玩家打出去的次數；0 的時候手勢示範會一直在 */
    private fired = 0;
    private hits = 0;
    private lifetime = 0;
    /** 示範自己拉到哪（0~1） */
    private demoPull = -1;
    private demoAim = { angle: 52, power: 60 };
    private demoShots = 0;

    constructor(box: HTMLElement, hooks: GameHooks = {}) {
        this.hooks = hooks;
        this.view = fitCanvas(box, { onResize: () => this.resize() });
        this.view.canvas.setAttribute('aria-hidden', 'true');
        this.loop = createLoop({
            element: this.view.canvas,
            update: (dt) => this.update(dt),
            render: (_alpha, frame) => this.render(frame),
        });
        this.offs.push(
            onDrag(this.view.canvas, {
                point: this.view.point,
                start: (p) => this.dragStart(p.x, p.y, p.event),
                move: (p) => this.dragMove(p.x, p.y, p.event),
                end: (_p, cancelled) => this.dragEnd(cancelled),
            })
        );
        this.load(1, { demo: true, seed: FIRST_SEED });
        this.loop.start();
    }

    // ── 關卡 ─────────────────────────────────────

    get canvas(): HTMLCanvasElement {
        return this.view.canvas;
    }
    get stage(): number {
        return this.plan.stage;
    }
    get isDemo(): boolean {
        return this.demo;
    }
    /** 前景黑紙現在的上緣（CSS px） */
    get apronTop(): number {
        return this.apron;
    }
    get currentPhase(): Phase {
        return this.phase;
    }

    /** 換一座山。keepTraces：同一座山再打一次，上次的線還在，因為答案沒有變 */
    load(stage: number, { demo = false, seed, keepTraces = false }: { demo?: boolean; seed?: number; keepTraces?: boolean } = {}): void {
        this.plan = planStage(stage);
        this.scene = SCENES[this.plan.place];
        this.seed = seed ?? Math.floor(Math.random() * 0xffffffff);
        this.demo = demo;
        this.buildMatch(keepTraces);
        this.actorsHome();
        this.rebuild();
        this.camera = { ...this.layout.rest };
        this.apron = this.layout.apron;
        this.enterTime = 0;
        this.setPhase('entering');
        this.audio.ambience(this.scene.ambience);
        for (let i = 0; i < 5; i++) this.audio.shuffle(i * 0.13);
        this.audio.opening();
        this.hooks.onStage?.({ plan: this.plan, scene: this.scene, foe: this.foe, demo, first: this.lifetime === 0 });
        this.measurePlates();
        this.emitHp();
        this.emitAim();
    }

    /** 同一座山再來一次。上次打過的線留在天上：地形和答案都沒有變 */
    retry(): void {
        const mine = this.history.slice(-3).map((t, i, all) => ({ ...t, rank: all.length - 1 - i }));
        const marks = this.marks;
        this.load(this.plan.stage, { seed: this.seed, keepTraces: true });
        this.traces = mine;
        this.marks = marks;
        this.emitAim();
    }

    private get foe(): Foe {
        return FOES[this.plan.foe];
    }

    private buildMatch(keepTraces: boolean): void {
        this.core = new ArtilleryCore({ seed: this.seed, terrain: this.plan.place, enemyMaxHp: enemyHpForStage(this.plan.stage) });
        this.agent = new ArtilleryAgent({ core: this.core, foe: this.foe, ...aiSigmaForStage(this.plan.stage) });
        this.flight = null;
        this.foePlan = null;
        this.booms = [];
        this.rings = [];
        this.later = [];
        this.bubble = null;
        this.drag = null;
        this.ending = null;
        this.history = [];
        this.fired = this.hits = this.demoShots = 0;
        this.demoPull = -1;
        this.preview = [];
        this.previewKey = '';
        this.bits.clear();
        this.audio.endWhistle();
        this.audio.hush(1);
        if (!keepTraces) {
            this.traces = [];
            this.marks = [];
            this.aim = { angle: 45, power: 50 };
        } else {
            this.traces = this.traces.filter((t) => t.side === 'player');
        }
    }

    private actorsHome(): void {
        const { player, enemy } = this.core.getState().turrets;
        this.actors = { player: newActor(player.x), enemy: newActor(enemy.x) };
        this.actors.player.angle = this.aim.angle;
    }

    /** 背景與戰場的紙：跟畫面大小有關，換關或改大小時重剪 */
    private rebuild(): void {
        const { width, height } = this.view;
        const state = this.core.getState();
        const res = Math.min(window.devicePixelRatio || 1, 2);
        this.layout = layoutOf(width, height, state);
        this.backdrop = buildBackdrop(this.scene, { ...this.layout.backdrop, res }, this.seed);
        this.field = buildField({
            scene: this.scene,
            seed: this.seed,
            groundAt: (x) => this.core.groundAt(x),
            seaY: state.seaY,
            pads: [state.turrets.player.x, state.turrets.enemy.x],
            detail: this.layout.rest.zoom * res * 1.8,
            light: worldOf(this.backdrop.light, width, height, this.layout.rest),
        });
    }

    private resize(): void {
        if (!this.core) return;
        const portrait = this.layout.portrait;
        this.rebuild();
        this.measurePlates();
        this.apron = this.layout.apron;
        if (this.ending) {
            this.compose();
            this.camera = { ...this.ending.camera };
        } else if (this.phase !== 'flying' || portrait !== this.layout.portrait) this.camera = { ...this.layout.rest };
        this.loop.step(0);
    }

    /** 從示範換手成真的。如果正好在第一座山，就地開始，手上這一拉直接算數 */
    takeOver(): boolean {
        if (!this.demo) return false;
        if (this.plan.stage === 1) {
            this.demo = false;
            this.buildMatch(false);
            this.actorsHome();
            this.camera = { ...this.layout.rest };
            this.enterTime = 9;
            this.setPhase('aiming');
            this.audio.ambience(this.scene.ambience);
            this.hooks.onStage?.({ plan: this.plan, scene: this.scene, foe: this.foe, demo: false, first: true });
            this.emitHp();
            this.emitAim();
            this.say('enemy', 'hello', 1);
        } else {
            this.load(1, { seed: FIRST_SEED });
        }
        return true;
    }

    // ── 輸入 ─────────────────────────────────────

    /** 對手的回合也可以先把下一發調好，只是還不能放 */
    get canAim(): boolean {
        return !this.demo && this.phase !== 'over' && this.phase !== 'entering';
    }
    get canFire(): boolean {
        return !this.demo && this.phase === 'aiming';
    }

    setAim(patch: { angle?: number; power?: number }): void {
        if (this.demo) this.takeOver();
        if (!this.canAim) return;
        this.applyAim({ ...this.aim, ...patch });
    }

    private applyAim(aim: { angle: number; power: number }): void {
        this.aim = { angle: clamp(aim.angle, AIM.minAngle, AIM.maxAngle), power: clamp(aim.power, AIM.minPower, AIM.maxPower) };
        const notch = Math.floor(this.aim.power / 4);
        if (notch !== this.lastRatchet) this.audio.ratchet(this.aim.power);
        this.lastRatchet = notch;
        this.emitAim();
    }

    fire(): void {
        if (this.demo) this.takeOver();
        if (!this.canFire || this.aim.power < 3) return;
        this.fired++;
        this.lifetime++;
        this.shoot(this.aim);
    }

    private dragStart(x: number, y: number, event: PointerEvent): boolean {
        // 已經往下捲了就是在看頁面，不是在拉弓
        if (event.pointerType === 'touch' && window.scrollY > 8) return false;
        if (this.demo) this.takeOver();
        if (!this.canAim) return false;
        event.preventDefault();
        this.drag = { x, y, pointer: { x, y }, before: { ...this.aim } };
        return true;
    }

    private dragMove(x: number, y: number, event: PointerEvent): void {
        if (!this.drag) return;
        this.drag.pointer = { x, y };
        const [dx, dy] = [this.drag.x - x, y - this.drag.y];
        const pull = Math.hypot(dx, dy);
        if (pull < CANCEL_PX) return;
        if (event.pointerType === 'touch' && -dy > 48 && -dy > Math.abs(dx) * 1.6) {
            // 整個畫面都是拉弓的地方，往上滑只可能是想看下面的內容
            this.applyAim(this.drag.before);
            this.drag = null;
            window.scrollTo({ top: this.view.height, behavior: this.calm ? 'auto' : 'smooth' });
            return;
        }
        // 往左、往下以外的方向沒有意義，貼到最近的那一邊
        const angle = clamp((Math.atan2(Math.max(dy, 0), Math.max(dx, 0.001)) * 180) / Math.PI, 0, 90);
        this.applyAim({ angle, power: (pull / this.layout.fan.radius) * 100 });
    }

    private dragEnd(cancelled: boolean): void {
        const drag = this.drag;
        this.drag = null;
        if (!drag) return;
        const pull = Math.hypot(drag.pointer.x - drag.x, drag.pointer.y - drag.y);
        if (cancelled || pull < CANCEL_PX) {
            this.applyAim(drag.before);
            return;
        }
        if (this.canFire) this.fire();
    }

    // ── 回合 ─────────────────────────────────────

    private setPhase(phase: Phase): void {
        this.phase = phase;
        this.phaseTime = 0;
        this.hooks.onPhase?.(phase, this.demo);
    }

    private shoot(action: ArtilleryPlan): void {
        const outcome = this.core.step(action).observation.lastShot;
        if (outcome) this.launch(outcome);
    }

    private launch(outcome: ShotOutcome): void {
        const { shooter, points } = outcome;
        const actor = this.actors[shooter];
        actor.angle = outcome.angle;
        actor.kick = 1;
        const foe: Side = shooter === 'player' ? 'enemy' : 'player';
        const target = outcome.knockback[foe].from;
        const top = apexOf(points);
        const rise = points.length > 1 ? (points[0].y - points[1].y) * POINTS_PER_SECOND : 1;
        this.flight = {
            outcome,
            cursor: 0,
            apex: points.indexOf(top),
            launch: Math.max(Math.abs(rise), 240),
            close: !!outcome.impact && Math.abs(outcome.impact.x - target.x) < 150,
        };
        const muzzle = points[0];
        const facing = this.core.facingOf(shooter);
        this.bits.burst({
            x: muzzle.x, y: muzzle.y, count: 12, angle: facing > 0 ? -outcome.angle * (Math.PI / 180) : Math.PI + outcome.angle * (Math.PI / 180),
            spread: 0.7, speed: [60, 240], life: [0.25, 0.6], size: [2, 4.5], spin: [-9, 9], drag: 3, color: [YELLOW, RED, '#fff4d6'],
        });
        if (shooter === 'player') {
            this.marks = [{ angle: outcome.angle, power: outcome.power, short: '', blocked: false, fix: null, rank: 0 }, ...this.marks.map((m) => ({ ...m, rank: m.rank + 1 }))].slice(0, 4);
            this.emitAim();
            this.audio.fire(true);
            this.shake.hit(0.34);
        } else {
            // 先看到對面的火光，聲音晚一點才到
            const distance = Math.abs(muzzle.x - this.actors.player.x);
            this.rings.push({ x: muzzle.x, y: muzzle.y, radius: 0 });
            this.after(distance / SPEED_OF_SOUND, () => this.audio.fire(false));
        }
        this.bubble = null;
        this.setPhase('flying');
    }

    private land(flight: Flight): void {
        const { outcome } = flight;
        const { shooter, impact, damage } = outcome;
        const foe: Side = shooter === 'player' ? 'enemy' : 'player';
        this.flight = null;
        this.audio.endWhistle();
        this.audio.hush(1);
        this.measurePlates();

        const { trace, reading } = this.stitch(outcome);
        if (shooter === 'player') {
            this.marks = this.marks.map((m, i) => (i === 0 ? { ...m, short: reading.short, blocked: reading.blocked, fix: reading.fix } : m));
            this.audio.pin();
        }

        const hurt = damage[foe] > 0;
        const direct = outcome.hitTurret === foe;
        if (impact) {
            const { seaY } = this.core.getState();
            const wet = seaY !== null && impact.y >= seaY - 1 && !outcome.hitTurret;
            const size = direct ? 78 : hurt ? 64 : 52;
            this.booms.push({ x: impact.x, y: impact.y, age: 0, size, seed: Math.floor(Math.random() * 1e6), wet });
            this.bits.burst({
                x: impact.x, y: impact.y - 4, count: this.calm ? 8 : direct ? 34 : 18, angle: -Math.PI / 2, spread: 2.5, speed: [90, 420], life: [0.7, 1.9],
                size: [2, 6], spin: [-10, 10], gravity: 430, drag: 1.3,
                color: wet ? ['#cfe8f2', '#ffffff', this.scene.carve] : [this.scene.ink, this.scene.ink, RED, YELLOW, this.scene.carve],
            });
            if (hurt || direct) this.loop.freeze(direct ? 110 : 60);
            // 聲音從落點走到你耳朵，要一段時間
            const distance = Math.abs(impact.x - this.actors.player.x);
            this.rings.push({ x: impact.x, y: impact.y, radius: 0 });
            this.after(distance / SPEED_OF_SOUND, () => {
                if (wet) this.audio.splash(distance);
                else this.audio.boom(distance, direct ? 1 : 0.6);
                this.shake.hit(clamp(1 - distance / 800, 0.16, 1) * (direct ? 1 : 0.8));
                if (distance > 300) this.after(0.1, () => this.audio.flutter());
            });
        }

        for (const side of ['player', 'enemy'] as Side[]) {
            if (damage[side] <= 0) continue;
            const actor = this.actors[side];
            actor.fromX = outcome.knockback[side].from.x;
            actor.toX = outcome.knockback[side].to.x;
            actor.push = 0;
            actor.hop = 6 + damage[side] * 0.34;
            this.mood(side, 'hurt', 1.1);
            this.audio.tear();
            const cloth = side === 'player' ? YELLOW : RED;
            this.bits.burst({ x: actor.x, y: this.core.groundAt(actor.x) - 62, count: 9, speed: [30, 130], life: [0.9, 2], size: [3, 6], spin: [-6, 6], gravity: 130, drag: 1.6, color: cloth });
        }
        if (shooter === 'enemy' && hurt) {
            // 你比較想知道的是自己被推去哪，不是牠差了幾公尺
            const { from, to } = outcome.knockback.player;
            const slid = metres(to.x - from.x);
            trace.label = `傷 ${damage.player}${slid ? `，你往${to.x < from.x ? '後' : '前'}滑 ${slid} 公尺` : ''}`;
        }

        if (shooter === 'player') {
            if (hurt) this.hits++;
            this.after(0.35, () => {
                if (this.phase === 'over') return;
                if (hurt) {
                    this.mood('player', 'happy', 1.1);
                    if (direct) this.audio.bark();
                } else {
                    this.mood('enemy', 'happy', 1.3);
                    if (Math.random() < 0.75) this.say('enemy', 'youMiss');
                }
            });
            if (hurt && !this.core.getState().over) this.after(0.7, () => Math.random() < 0.7 && this.say('enemy', 'hurt'));
        } else if (!this.core.getState().over) {
            this.after(0.4, () => {
                if (hurt) this.mood('enemy', 'happy', 1);
                if (Math.random() < 0.6) this.say('enemy', hurt ? 'hit' : 'miss');
            });
        }

        this.emitHp();
        if (!this.demo) {
            this.hooks.onShot?.({
                side: shooter, reading, hit: hurt, count: this.lifetime,
                drift: Math.sign(outcome.knockback[foe].to.x - outcome.knockback[foe].from.x) * metres(outcome.knockback[foe].to.x - outcome.knockback[foe].from.x),
            });
        }
        this.emitAim();
        this.setPhase('impact');
        this.missed = shooter === 'player' && !hurt;
    }

    /** 把打完的一發縫到天上，舊的往後退一格 */
    private stitch(outcome: ShotOutcome): { trace: Trace; reading: Reading } {
        const { shooter, impact, points } = outcome;
        const targetX = outcome.knockback[shooter === 'player' ? 'enemy' : 'player'].from.x;
        const reading = readShot(this.core, outcome);
        const { label, blocked, fix } = reading;
        const thin = points.filter((_, i) => i % 3 === 0 || i === points.length - 1);
        const trace: Trace = { side: shooter, points: thin, apex: apexOf(points), impact, targetX, floor: this.core.groundAt(impact?.x ?? targetX), label, fix: blocked ? fix : null, blocked, rank: 0 };
        this.traces = this.traces.filter((t) => t.side !== shooter || t.rank < 2.5).map((t) =>
            // 舊的那幾發，「要怎麼改」已經過時了，只留發生過什麼
            (t.side === shooter ? { ...t, rank: Math.round(t.rank) + 1, label: t.blocked ? '撞山' : t.label, fix: null } : t));
        this.traces.push(trace);
        if (shooter === 'player') this.history.push(trace);
        return { trace, reading };
    }

    private measurePlates(): void {
        this.plates = this.hooks.plates?.() ?? [];
    }

    private missed = false;

    /** 落地之後停多久再換手：你的要等爆炸聲傳回來，牠的可以快一點 */
    private holdTime(): number {
        return this.traces.at(-1)?.side === 'player' ? 1.75 : 1.15;
    }

    private afterImpact(): void {
        const state = this.core.getState();
        // 有人被震退了，兩邊都要還在畫面裡
        this.layout.rest = layoutOf(this.view.width, this.view.height, state).rest;
        if (this.demo) return this.demoNext(state.over);
        if (state.over) return this.finish(state.winner === 'player');
        if (state.turn === 'enemy') this.foeTurn();
        else this.setPhase('aiming');
    }

    private foeTurn(): void {
        this.setPhase('foeAiming');
        this.mood('enemy', 'aim', FOE_AIM_TIME + 0.3);
        if (Math.random() < 0.65) this.say('enemy', 'aim');
        this.foePlan = null;
        void this.agent
            .predict(this.core.getState())
            .then(({ action }) => (this.foePlan = action))
            // 找不到解也要有東西打，不然回合會卡住
            .catch(() => (this.foePlan = { angle: 50, power: 60 }));
    }

    private finish(cleared: boolean): void {
        this.setPhase('over');
        this.hooks.onEnd?.({ cleared, stage: this.plan.stage, shots: this.fired, hits: this.hits, next: planStage(this.plan.stage + 1) });
        this.after(cleared ? 1.5 : 1.3, () => this.hooks.onSheet?.());
        this.mood(cleared ? 'enemy' : 'player', 'down', Infinity);
        this.mood(cleared ? 'player' : 'enemy', 'happy', Infinity);
        if (cleared) {
            for (const trace of this.traces) if (trace.rank > 0.5) trace.label = '';
            this.say('enemy', 'bye');
            this.audio.won();
            this.after(0.5, () => this.audio.bark(3));
        } else {
            this.audio.lost();
            this.after(0.8, () => this.audio.whine());
            // 把這一場打過的每一條線都攤開來看
            this.traces = this.history.map((t, i) => ({ ...t, rank: i === this.history.length - 1 ? 0 : 1, label: i === this.history.length - 1 ? t.label : '' }));
        }
        this.measurePlates();
        this.compose();
    }

    /** 結局的取景：贏了推近看牠投降，輸了退到看得見每一條線。紙多高是量的，所以寫什麼都不會蓋到人和字 */
    private compose(): void {
        const { width, height } = this.view;
        const { rest, closest, portrait } = this.layout;
        const { player, enemy } = this.actors;
        const close = this.core.getState().winner === 'player' && !this.calm;
        const last = this.traces.at(-1);
        const sheet = this.hooks.sheetTop?.() ?? height;
        this.ending = {
            sheet,
            camera: endingCamera({
                width,
                height,
                sheet,
                plates: this.plates,
                wish: close ? { x: enemy.x - (portrait ? 0 : 60), zoom: closest } : rest,
                actors: (close ? [enemy] : [player, enemy]).map(({ x }) => ({ x, y: this.core.groundAt(x) })),
                landing: last?.impact && last.label ? { x: last.impact.x, y: last.floor } : null,
            }),
        };
    }

    // ── 示範：沒人碰的時候自己打 ──────────────────

    /** 對面先開一砲，故意飛過你頭上 */
    private openingShot(): void {
        const me = this.actors.player.x;
        this.demoScripted('enemy', me - 125);
        this.say('enemy', 'hello', 0.4);
    }

    private demoScripted(side: Side, x: number): void {
        const { angle, power } = shotToward(this.core, side, x);
        if (side === 'player') {
            this.demoAim = { angle, power };
            this.demoPull = 0;
            return;
        }
        // 只演給你看，不進 Core：示範的砲彈不會扣血
        const shot = this.core.simulate('enemy', angle, power);
        const { player, enemy } = this.core.getState().turrets;
        const still = (t: { x: number; y: number }) => ({ from: { x: t.x, y: t.y }, to: { x: t.x, y: t.y } });
        this.launch({ ...shot, hitTurret: null, shooter: 'enemy', angle, power, damage: { player: 0, enemy: 0 }, knockback: { player: still(player), enemy: still(enemy) } });
    }

    private demoNext(over: boolean): void {
        if (over) {
            this.setPhase('over');
            this.mood('enemy', 'down', Infinity);
            this.say('enemy', 'bye');
            this.after(2.6, () => this.load(DEMO_STAGES[(DEMO_STAGES.indexOf(this.plan.stage) + 1) % DEMO_STAGES.length], { demo: true }));
            return;
        }
        // 示範不讓對手回擊：讓 Core 換回玩家
        if (this.core.getState().turn === 'enemy') this.core.step({ angle: 62, power: 100 });
        this.setPhase('aiming');
    }

    private updateDemo(dt: number): void {
        if (this.phase !== 'aiming') return;
        if (this.demoPull < 0) {
            if (this.phaseTime < (this.demoShots === 0 ? DEMO_WAIT : 0.9)) return;
            const target = this.actors.enemy.x;
            this.demoScripted('player', this.demoShots === 0 ? target - 84 : target);
            return;
        }
        this.demoPull += dt / 1.25;
        const t = ease.inOutCubic(clamp(this.demoPull, 0, 1));
        this.applyAim({ angle: lerp(38, this.demoAim.angle, t), power: this.demoAim.power * t });
        if (this.demoPull > 1.25) {
            this.demoPull = -1;
            this.demoShots++;
            this.shoot(this.demoAim);
        }
    }

    // ── 每一步 ───────────────────────────────────

    private after(delay: number, run: () => void): void {
        this.later.push({ at: this.time + delay, run });
    }

    private update(dt: number): void {
        this.time += dt;
        this.phaseTime += dt;
        this.enterTime += dt;
        this.audio.update(dt);

        const due = this.later.filter((job) => job.at <= this.time);
        if (due.length) {
            this.later = this.later.filter((job) => job.at > this.time);
            for (const job of due) job.run();
        }

        switch (this.phase) {
            case 'entering':
                if (this.enterTime > (this.calm ? 0.2 : 1.35)) {
                    if (this.demo && this.plan.stage === 1) {
                        this.setPhase('opening');
                    } else {
                        this.setPhase('aiming');
                        if (!this.demo) this.say('enemy', 'hello', 0.2);
                    }
                }
                break;
            case 'opening':
                if (this.phaseTime > 0.15) this.openingShot();
                break;
            case 'flying':
                this.updateFlight(dt);
                break;
            case 'impact':
                if (this.phaseTime > this.holdTime()) this.afterImpact();
                break;
            case 'foeAiming':
                if (this.foePlan) {
                    this.actors.enemy.angle = damp(this.actors.enemy.angle, this.foePlan.angle, 5, dt);
                    if (this.phaseTime > FOE_AIM_TIME) this.shoot(this.foePlan);
                }
                break;
        }
        if (this.demo) this.updateDemo(dt);

        this.updateActors(dt);
        this.updateCamera(dt);
        this.bits.update(dt);
        for (const boom of this.booms) boom.age += dt;
        this.booms = this.booms.filter((b) => b.age < 2.4);
        for (const ring of this.rings) ring.radius += SPEED_OF_SOUND * dt;
        this.rings = this.rings.filter((r) => r.radius < 950);
        if (this.bubble && (this.bubble.age += dt) > this.bubbleFor) this.bubble = null;
        for (const trace of this.traces) {
            if (trace.side === 'enemy' && trace.rank < 1 && this.phase === 'aiming') trace.rank = Math.min(1, trace.rank + dt * 0.8);
        }
        this.updateWeather(dt);

        // 手機的下半部本來就是量角扇的位子，一直攤著；桌機要拉的時候才展開
        const wantFan = this.fanHidden ? 0 : this.drag || this.demoPull >= 0 ? 1 : this.layout.portrait && this.phase !== 'over' ? (this.phase === 'aiming' || this.phase === 'opening' ? 1 : 0.55) : 0;
        this.fanShow = damp(this.fanShow, wantFan, this.drag ? 22 : 9, dt);
        this.updatePreview();
    }

    private updateFlight(dt: number): void {
        const flight = this.flight;
        if (!flight) return;
        const { points, shooter, impact } = flight.outcome;
        const last = points.length - 1;
        const i = Math.min(Math.floor(flight.cursor), last - 1);
        const vy = i >= 0 && last > 0 ? (points[i + 1].y - points[i].y) * POINTS_PER_SECOND : 0;
        const lift = clamp(-vy / flight.launch, -1.6, 1);

        // 往上衝得快，最高點慢下來——那是你知道結果的時候
        const mine = shooter === 'player';
        const slowest = mine ? 0.3 : 0.62;
        const long = Math.sqrt(Math.max(1, last / POINTS_PER_SECOND / 1.6));
        let rate = lerp(slowest, 1.35, smoothstep(clamp(Math.abs(lift) / 0.6, 0, 1))) * long;
        const left = (last - flight.cursor) / POINTS_PER_SECOND;
        if (flight.close && impact && left < 0.13) rate = Math.min(rate, 0.3);
        flight.cursor += dt * rate * POINTS_PER_SECOND;

        const pan = clamp((points[Math.max(0, i)].x / FIELD.width) * 1.2 - 0.6, -0.7, 0.7);
        this.audio.whistle(lift, pan);
        this.audio.hush(clamp(Math.abs(lift) * 1.5 - 0.1, 0.04, 1));
        if (flight.cursor >= last) this.land(flight);
    }

    private shellAt(flight: Flight): Vec2 {
        const { points } = flight.outcome;
        const i = clamp(Math.floor(flight.cursor), 0, points.length - 1);
        const [a, b] = [points[i], points[Math.min(i + 1, points.length - 1)]];
        const t = flight.cursor - i;
        return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
    }

    private updateActors(dt: number): void {
        const shell = this.flight ? this.shellAt(this.flight) : null;
        for (const side of ['player', 'enemy'] as Side[]) {
            const a = this.actors[side];
            a.moodTime += dt;
            if (a.moodTime > a.moodFor) this.mood(side, 'idle', Infinity);
            a.kick = Math.max(0, a.kick - dt * 3.2);
            if (a.push < 1) {
                a.push = Math.min(1, a.push + dt / 0.6);
                const x = lerp(a.fromX, a.toX, ease.outCubic(a.push));
                a.wheel += (x - a.x) / 11;
                a.x = x;
            }
            const hp = this.core.getState().turrets[side];
            // Core 在開火那一刻就扣血了，布要等砲彈落地才撕
            const known = this.flight ? a.hp : hp.hp / hp.maxHp;
            a.hp = damp(a.hp, known, 9, dt);
            if (Math.abs(a.hp - known) < 0.004) a.hp = known;

            const facing = this.core.facingOf(side);
            const y = this.core.groundAt(a.x) - 30;
            const look = shell ? Math.atan2(shell.y - y, Math.abs(shell.x - a.x) * (Math.sign(shell.x - a.x) === facing ? 1 : 0.4) + 30) : 0;
            a.look = damp(a.look, clamp(look, -1.2, 0.4), 8, dt);
        }
        const me = this.actors.player;
        me.angle = damp(me.angle, this.flight?.outcome.shooter === 'player' ? this.flight.outcome.angle : this.aim.angle, 26, dt);
        // 打偏了，狗會轉過來看你
        const staring = (this.missed && !this.flight && (this.phase === 'foeAiming' || (this.phase === 'impact' && this.phaseTime > 0.95))) || (this.phase === 'over' && me.mood === 'down');
        if (staring && me.stare < 0.05 && this.phase !== 'over') this.audio.whine();
        me.stare = damp(me.stare, staring ? 1 : 0, 14, dt);
        if (!staring && this.phase === 'aiming') this.missed = false;
    }

    private updateCamera(dt: number): void {
        const { rest, portrait, closest } = this.layout;
        const { width, height } = this.view;
        let goal: Camera = rest;
        let rate = 3.4;

        // 結局的紙邊是鋸齒的，前景的黑紙要沉到最深的那個缺口底下，不然會露出兩條邊
        this.apron = damp(this.apron, Math.max(this.layout.apron, this.ending ? this.ending.sheet + 44 : 0), 5, dt);

        if (this.ending) {
            goal = this.ending.camera;
            rate = 2.8;
        } else if (this.demo) {
            // 示範的時候畫面就是海報：山不能動到蓋住標題
            if (this.flight) goal = { ...rest, x: rest.x + (this.shellAt(this.flight).x - rest.x) * 0.06, zoom: rest.zoom * (portrait ? 1 : 1.05) };
        } else if (this.calm) {
            // 減少動態：鏡頭不跟，只有丟得比天還高時往上讓一點
        } else if (this.flight) {
            const { outcome, cursor, apex } = this.flight;
            const shell = this.shellAt(this.flight);
            const foe: Side = outcome.shooter === 'player' ? 'enemy' : 'player';
            const target = { x: outcome.knockback[foe].from.x, y: outcome.knockback[foe].from.y - 20 };
            // 過了最高點，鏡頭就把「砲彈」和「目標」一起放進來：這時候你已經看得出來了
            const w = smoothstep(clamp((cursor / Math.max(1, apex) - 0.55) / 0.5, 0, 1));
            const [dx, dy] = [Math.abs(shell.x - target.x), Math.abs(shell.y - target.y)];
            const both = Math.min((width * (portrait ? 0.62 : 0.5)) / Math.max(dx, 1), (height * 0.42) / Math.max(dy, 1), closest);
            const follow = rest.zoom * (portrait ? 1.75 : 1.28);
            goal = {
                x: lerp(shell.x + this.core.facingOf(outcome.shooter) * 40, (shell.x + target.x) / 2, w),
                y: lerp(shell.y + 40, (shell.y + target.y) / 2, w),
                zoom: lerp(follow, Math.max(both, rest.zoom), w),
            };
            rate = 4.6;
        } else if (this.phase === 'impact' && this.phaseTime < (this.traces.at(-1)?.side === 'player' ? 1.15 : 0.8)) {
            const last = this.traces.at(-1);
            if (last?.impact) {
                const x = Math.abs(last.targetX - last.impact.x) < 380 ? (last.targetX + last.impact.x) / 2 : last.impact.x;
                const span = Math.abs(last.targetX - last.impact.x) + 210;
                goal = { x, y: last.impact.y - (portrait ? 0 : 40), zoom: Math.min(closest, Math.max(rest.zoom, width / span)) };
                rate = 5;
            }
        }

        // 手機把戰場擺在畫面上半部，鏡頭跟彈時也一樣。示範不行：山一升上來就蓋住標題
        const lowered = portrait && goal !== rest && !this.demo && !this.ending ? { ...goal, y: goal.y + (height * 0.12) / goal.zoom } : goal;
        const halfW = width / 2 / lowered.zoom;
        const x = clamp(lowered.x, -440 + halfW, FIELD.width + 440 - halfW);
        const floor = rest.y + height / 2 / rest.zoom;
        const y = this.ending ? goal.y : Math.min(lowered.y, floor + 150 - height / 2 / lowered.zoom);
        this.camera.x = damp(this.camera.x, halfW > 900 ? rest.x : x, rate, dt);
        this.camera.y = damp(this.camera.y, y, rate, dt);
        this.camera.zoom = damp(this.camera.zoom, lowered.zoom, rate * 0.8, dt);
    }

    private updateWeather(dt: number): void {
        this.flash = Math.max(0, this.flash - dt * 3.4);
        if (this.scene.weather !== 'rain' || this.time < this.nextFlash) return;
        this.nextFlash = this.time + 5 + Math.random() * 7;
        if (this.calm) return;
        this.flash = 1;
        this.after(0.12, () => (this.flash = Math.max(this.flash, 0.7)));
        this.after(0.9 + Math.random(), () => this.audio.thunder());
    }

    /** 只畫開頭一小段。用的是跟開火同一支 simulate，所以貼得準，剩下的要靠你記得上一發 */
    private updatePreview(): void {
        const show = (this.phase === 'aiming' && (this.drag || !this.demo || this.demoPull >= 0)) || (this.phase === 'foeAiming' && this.drag);
        if (!show || this.actors.player.push < 1) {
            this.preview = [];
            this.previewKey = '';
            return;
        }
        const key = `${this.aim.angle.toFixed(1)}:${this.aim.power.toFixed(1)}:${this.actors.player.x.toFixed(0)}`;
        if (key === this.previewKey) return;
        this.previewKey = key;
        const { points } = this.core.simulate('player', this.aim.angle, this.aim.power);
        const reach = Math.min(points.length * 0.24, 46);
        this.preview = points.filter((_, i) => i > 1 && i < reach && i % 3 === 0);
    }

    private mood(side: Side, mood: Mood, seconds: number): void {
        const a = this.actors[side];
        if (a.mood === 'down' && mood !== 'idle') return;
        a.mood = mood;
        a.moodTime = 0;
        a.moodFor = seconds;
    }

    private say(side: Side, cue: Cue, delay = 0): void {
        const lines = LINES[this.plan.foe][cue];
        const text = lines[Math.floor(Math.random() * lines.length)];
        const speak = () => {
            this.bubble = { side, text, age: 0 };
            this.measurePlates();
            this.bubbleFor = cue === 'bye' ? 5 : 1.3 + text.length * 0.09;
            this.audio.talk(this.plan.foe, text);
        };
        delay ? this.after(delay, speak) : speak();
    }

    private emitHp(): void {
        const { player, enemy } = this.core.getState().turrets;
        this.hooks.onHp?.({ player: player.hp, enemy: enemy.hp }, { player: player.maxHp, enemy: enemy.maxHp });
    }

    private emitAim(): void {
        this.hooks.onAim?.({ ...this.aim }, this.marks);
    }

    // ── 畫面 ─────────────────────────────────────

    private render(frame: number): void {
        this.shake.update(frame);
        const { width, height } = this.view;
        const { rest, fan } = this.layout;
        const n = this.scene.sheets.length;
        const enter = (i: number) => (this.calm ? 1 : ease.outCubic(clamp((this.enterTime - i * 0.13) / 0.62, 0, 1)));
        const shell = this.flight ? this.shellAt(this.flight) : null;
        const flight = this.flight;

        const pose = (side: Side) => {
            const a = this.actors[side];
            const groundY = this.core.groundAt(a.x);
            const wobble = a.push < 1 ? Math.sin(a.push * 40) * (1 - a.push) * 2.4 : 0;
            const slope = Math.atan2(this.core.groundAt(a.x + 13) - this.core.groundAt(a.x - 13), 26);
            const pulling = side === 'player' && (this.drag || this.demoPull >= 0) && this.phase !== 'flying';
            return {
                x: a.x + wobble,
                groundY,
                lift: a.push < 1 ? Math.sin(a.push * Math.PI) * a.hop : 0,
                tilt: clamp(slope, -0.5, 0.5) + (a.mood === 'down' ? (side === 'player' ? -0.16 : 0.16) : 0),
                angle: a.angle - (a.mood === 'down' ? 38 : 0),
                stretch: (pulling ? this.aim.power / 100 : 0) + a.kick * 1.3,
                wheel: a.wheel,
                hp: a.hp,
                mood: a.mood,
                moodTime: a.moodTime,
                look: a.look,
                stare: a.stare,
            };
        };

        const live = this.drag ?? (this.demoPull >= 0 ? { x: fan.x, y: fan.y, pointer: fan } : null);
        const docked = this.layout.portrait;
        const fanView: Fan = {
            docked,
            x: docked ? fan.x : (live?.x ?? fan.x),
            y: docked ? fan.y : (live?.y ?? fan.y),
            pointer: live ? live.pointer : null,
            radius: fan.radius,
            angle: this.aim.angle,
            power: this.aim.power,
            marks: this.marks.map((m) => ({ angle: m.angle, power: m.power, label: m.short, rank: m.rank, fix: m.fix })),
            show: this.fanShow,
        };
        const teach = !this.fanHidden && this.phase === 'aiming' && this.lifetime === 0 && !this.drag && this.demoPull < 0;

        const ribbon: Vec2[] = [];
        if (flight && shell) {
            for (let i = Math.max(0, Math.floor(flight.cursor) - 30); i <= flight.cursor; i++) ribbon.push(flight.outcome.points[i]);
            ribbon.push(shell);
        }
        const bits: View['bits'] = [];
        this.bits.each((p, t) => bits.push({ x: p.x, y: p.y, size: p.size, rotation: p.rotation, color: p.color, t }));

        draw(this.view.ctx, {
            width,
            height,
            apron: this.apron,
            sheet: this.ending?.sheet ?? null,
            camera: this.camera,
            rest,
            shake: this.shake,
            time: this.time,
            backdrop: this.backdrop,
            field: this.field,
            enter: (i) => (i > n ? 1 : enter(i)),
            foe: this.plan.foe,
            actors: { player: pose('player'), enemy: pose('enemy') },
            traces: this.traces,
            shell: shell && flight ? {
                ...shell,
                side: flight.outcome.shooter,
                ribbon,
                slow: flight.outcome.shooter === 'player' ? clamp(1 - Math.abs(flight.cursor - flight.apex) / 26, 0, 1) : 0,
            } : null,
            preview: this.preview,
            booms: this.booms,
            rings: this.rings,
            bits,
            bubble: this.bubble,
            plates: this.plates,
            fan: fanView,
            ghost: teach ? (this.phaseTime % 2.6) / 2.6 : null,
            flash: this.flash,
        });
    }

    // ── 驗收用 ───────────────────────────────────

    /** 直接打完這一關。輸的那邊每一發都差 miss 個單位，跟真的打輸一樣有線、有標籤 */
    settle(winner: Side, miss = 120): void {
        if (this.demo) this.takeOver();
        let guard = 0;
        while (!this.core.getState().over && guard++ < 60) {
            const side = this.core.getState().turn;
            const target = this.core.centerOf(side === 'player' ? 'enemy' : 'player').x;
            const shot = shotToward(this.core, side, side === winner ? target : target - miss * this.core.facingOf(side));
            const outcome = this.core.step(shot).observation.lastShot;
            if (!outcome) continue;
            this.stitch(outcome);
            if (side === 'player') {
                this.fired++;
                if (outcome.damage.enemy > 0) this.hits++;
            }
        }
        for (const side of ['player', 'enemy'] as Side[]) this.actors[side].x = this.core.getState().turrets[side].x;
        this.layout.rest = layoutOf(this.view.width, this.view.height, this.core.getState()).rest;
        this.flight = null;
        this.emitHp();
        this.finish(this.core.getState().winner === 'player');
    }

    destroy(): void {
        this.audio.endWhistle();
        this.audio.ambience(null);
        this.offs.forEach((off) => off());
        this.loop.destroy();
        this.view.destroy();
    }
}
