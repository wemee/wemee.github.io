/**
 * 搪膠的材質與光：全部自己算，不用 three 的燈。
 * 白天是一盞硬太陽＋柔光箱；打烊後只剩櫥櫃漏出來的光（一張俯視的光色圖）；看穿時連那個也關了，只剩地上的線。
 * 陰影與遮蔽在換地圖時一次烤好（很多個方向各照一張再平均），平常每幀只多照一張會動的東西。
 */
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CustomBlending, DataTexture, DepthTexture, FloatType, HalfFloatType, LessEqualCompare, LinearFilter, Matrix4, Mesh, NearestFilter,
  NoBlending, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, RGBAFormat, RedFormat, Scene, ShaderMaterial, UnsignedByteType, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget,
  type IUniform, type ShaderMaterialParameters, type Texture, type WebGLRenderer,
} from 'three';
import { LIGHT, SUN, lin, water } from './light';
import type { Scene as Mood } from '../types';

/** 光照貼圖、漏光圖蓋到的範圍（格） */
export const AREA = { x: -13, z: -13, w: 44, h: 48 };
/** 會動的光（亮線、手電筒）的範圍 */
export const FIELD = { x: -4, z: -4, w: 26, h: 28 };
export const PARTS = 11;

const COMMON = /* glsl */ `
precision highp float; precision highp sampler2DShadow;
uniform float uTime, uXray, uDirect, uKey, uGlow, uSpill, uNight, uHaggle, uSolo;
uniform vec3 uSunDir, uSun, uAmbUp, uAmbDown, uEnv;
uniform sampler2D uField, uBounce, uWater; uniform vec4 uFieldBox, uArea, uWave;
uniform sampler2DShadow uStill, uMove; uniform mat4 uStillVP, uMoveVP;
/** 熄燈：從最裡面一排一排往鏡頭這邊關，每排關掉前閃兩下 */
float lamp(float z) {
  float row = floor(z / 3.5 + 1.);
  float t = clamp(row / 8., 0., 1.) * .5, k = clamp((uXray - t) / .07, 0., 1.);
  return k <= 0. ? 1. : k >= 1. ? 0. : (1. - k) * step(.45, fract(k * 2.6 + .5));
}
/** 會動的光。lod 越大越糊：同一張圖拿來當近光、遠光 */
vec3 field(vec2 p, float lod) { vec2 uv = (p - uFieldBox.xy) * uFieldBox.zw, e = smoothstep(vec2(0.), vec2(.05), uv) * smoothstep(vec2(0.), vec2(.05), 1. - uv); return textureLod(uField, uv, lod).rgb * e.x * e.y; }
/** 櫥櫃與招牌漏出來的光色 */
vec3 bounce(vec2 p, float lod) { return textureLod(uBounce, (p - uArea.xy) * uArea.zw, lod).rgb; }
/** 光穿過水面聚出來的網紋 */
float caustic(vec2 p) { return min(texture(uWater, p * .17 + vec2(uTime * .011, uTime * .008)).r, texture(uWater, p * .23 - vec2(uTime * .009, uTime * -.012) + .37).r) * 2.; }
/** 撿到折價券那一下的震波：經過哪裡哪裡就跳起來 */
float hop(vec2 p) { float d = length(p - uWave.xy) - uWave.z; return uWave.w * exp(-d * d * 1.1); }
float tap(sampler2DShadow map, mat4 vp, vec3 p, float bias) { vec3 q = (vp * vec4(p, 1.)).xyz; if (min(q.x, q.y) < 0. || max(q.x, q.y) > 1.) return 1.; return texture(map, vec3(q.xy, q.z - bias)); }
/** 壓高光但不褪色：一般的 tone mapping 會把橘色壓成土色 */
vec3 finish(vec3 c) {
  float m = max(c.r, max(c.g, c.b)), a = .86, k = m <= a ? m : a + (1. - a) * (1. - exp(-(m - a) / (1. - a) * 1.1));
  c = m > 0. ? c * (k / m) : c; c = mix(c, vec3(k), smoothstep(2.4, 8., m) * .8);
  return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
}
vec4 show(vec3 c, float a) { return vec4(uDirect > .5 ? finish(c) : c, a); }
`;

/** 棚拍：左上一只大柔光箱、右邊一條細的，反在亮漆上就是有棱有角的白塊 */
const STUDIO = /* glsl */ `
float panel(vec3 r, vec3 c, vec3 u, vec2 size, float soft) {
  float d = dot(r, c); if (d <= .02) return 0.;
  vec3 v = cross(c, u); vec2 p = vec2(dot(r, u), dot(r, v)) / d, q = abs(p) - size + .12;
  return smoothstep(soft, -soft * .4, length(max(q, 0.)) - .12);
}
vec3 studio(vec3 r, float gloss) {
  float soft = mix(.7, .07, gloss);
  vec3 key = normalize(vec3(-.55, .78, .12)), strip = normalize(vec3(.86, .42, .1));
  float a = panel(r, key, normalize(cross(vec3(0., 0., 1.), key)), vec2(.3, .42), soft);
  float b = panel(r, strip, normalize(cross(vec3(0., 0., 1.), strip)), vec2(.55, .1), soft);
  vec3 sky = mix(uAmbDown * .6, uEnv, smoothstep(-.25, .95, r.y));
  return sky * .5 * mix(uKey, 1., .3) + uEnv * uKey * (a * 3.2 + b * 1.5);
}`;

const TOY_VERTEX = COMMON + /* glsl */ `
attribute vec4 tint; attribute vec4 mat; attribute float part;
uniform float uFlip;
#ifdef RIG
uniform mat4 uParts[${PARTS}]; uniform float uChew;
#endif
#ifdef BAKED
uniform sampler2D uAo;
#endif
varying vec3 vP, vN; varying vec2 vUv; varying vec4 vTint, vMat; varying float vAo, vEdge;
void main() {
  vec3 p = position, n = normal; mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix;
  #endif
  #ifdef RIG
  if (part > .5 && part < 1.5) { // 腮幫子
    vec3 c = vec3(sign(p.x) * .31, -.16, .2); float k = uChew * exp(-dot(p - c, p - c) * 26.) * smoothstep(.02, .2, abs(p.x)); // 中線不動，臉才不會從中間裂開
    p += normalize(vec3(sign(p.x) * .8, -.1, .55)) * k * .17;
  }
  m = m * uParts[int(part + .5)];
  #endif
  #ifdef CLOTH
  p += n * sin(p.x * 1.1 + p.z * 1.5 - uTime * 2.6) * .2 * part;
  #endif
  vec4 w = m * vec4(p, 1.);
  vAo = 1.; vEdge = 0.;
  #ifdef BAKED
  vEdge = part;
  #ifndef BELOW
  vAo = texelFetch(uAo, ivec2(gl_VertexID % 512, gl_VertexID / 512), 0).r;
  #endif
  #endif
  #ifdef HEAP
  vAo = smoothstep(.1, .62, w.y); // 陷在櫃子裡的那一截暗下去
  #endif
  w.y += hop(w.xz);
  vP = w.xyz; vN = normalize(mat3(m) * (n / max(vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])), 1e-6)));
  vUv = uv; vTint = tint;
  #ifdef USE_INSTANCING_COLOR
  vTint.rgb *= instanceColor;
  #endif
  vMat = mat;
  w.y *= uFlip;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const TOY_FRAGMENT = COMMON + STUDIO + /* glsl */ `
uniform sampler2D uAtlas;
uniform float uFlip;
#ifdef RIG
uniform sampler2D uFaces; uniform vec2 uFace; uniform float uPale, uSelf, uCast, uLit; uniform vec3 uRim;
#endif
varying vec3 vP, vN; varying vec2 vUv; varying vec4 vTint, vMat; varying float vAo, vEdge;
void main() {
  if (uFlip < 0. && vP.y < 0.) discard;
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP); if (uFlip < 0.) V = normalize(cameraPosition * vec3(1., -1., 1.) - vP);
  vec3 ink = pow(vTint.rgb, vec3(2.2)), paint = texture(uAtlas, vUv).rgb;
  #ifdef RIG
  if (vTint.a < .5) paint = texture(uFaces, vUv + uFace).rgb;
  #endif
  vec3 alb = ink * paint; float gloss = vMat.x, sss = vMat.y, glow = vMat.z, ao = vAo;
  if (vMat.w > .01) { // 貼圖明暗當凹凸：果肉的水袋、肉乾的芝麻
    vec3 dx = dFdx(vP), dy = dFdy(vP); float h = dot(paint, vec3(.33)), hx = dFdx(h), hy = dFdy(h);
    vec3 r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
    vec3 g = abs(det) * N - sign(det) * (hx * r1 + hy * r2) * vMat.w * .16; if (dot(g, g) > 1e-24) N = normalize(g);
  }
  #ifdef RIG
  ao *= mix(.5, 1., smoothstep(-.05, .75, vP.y));
  alb = mix(alb, mix(vec3(dot(alb, vec3(.3, .5, .2))) * 1.1, alb, .25) * .52 + vec3(.30, .40, .52) * smoothstep(.03, .35, dot(alb, vec3(.4))), uPale * (vTint.a < .5 ? .8 : 1.));
  #endif
  float on = lamp(vP.z), ndl = dot(N, uSunDir), nv = max(dot(N, V), 0.), up = N.y * .5 + .5;
  // 透光的東西往光的方向偏一點再查陰影：光會從背面穿過來
  vec3 sp = vP + N * .035 + uSunDir * sss * sss * .3;
  vec3 o1 = vec3(.018, 0., -.012), o2 = vec3(.012, 0., .018);
  float still = (tap(uStill, uStillVP, sp + o1, .0012) + tap(uStill, uStillVP, sp - o1, .0012) + tap(uStill, uStillVP, sp + o2, .0012) + tap(uStill, uStillVP, sp - o2, .0012)) * .25, moving = tap(uMove, uMoveVP, sp, .002);
  #ifdef RIG
  still = mix(1., still, uCast); ndl = mix(ndl, dot(N, normalize(vec3(-.5, .62, .6))), .62); // 臉要看得見：人身上的主光偷偷往前繞
  #endif
  // 背光面不查陰影圖，查了只會有鋸齒；給一個固定的量，透光感才連續
  float sh = mix(.3, still * moving, smoothstep(-.02, .2, ndl)), wrap = mix(.08, .5, sss);
  float diff = clamp((ndl + wrap) / (1. + wrap), 0., 1.); diff *= diff * (3. - 2. * diff) * .35 + .65;
  vec3 rich = alb * alb * 1.5 + alb * .12;
  vec3 c = alb * uSun * diff * sh;
  // 明暗交界往飽和的那一側偏，像光在膠裡走了一小段
  c += rich * uSun * sss * .75 * smoothstep(0., .35, diff) * (1. - smoothstep(.3, .85, diff)) * mix(.4, 1., sh);
  c += rich * uSun * sss * sss * (.2 * mix(.35, 1., still) + max(-ndl, 0.) * 1.25 * mix(.3, 1., still));
  c += mix(alb, rich, .45) * mix(uAmbDown, uAmbUp, up) * ao * 1.12;
  float fres = pow(1. - nv, 4.);
  #ifdef RIG
  if (vTint.a < .5) fres *= .3; // 臉的邊緣不要被側燈洗白，會像長鬍子
  #endif
  vec3 R = reflect(-V, N), spec = studio(R, gloss);
  c += spec * gloss * (.03 + .5 * fres) * ao * mix(.55, 1., sh);
  c += spec * smoothstep(1.2, 3., dot(spec, vec3(.34))) * gloss * .16 * mix(.4, 1., sh);
  c += pow(max(dot(R, normalize(uSunDir + vec3(0., .2, .5))), 0.), mix(20., 420., gloss)) * uSun * gloss * sh * 1.3;
  c += mix(alb, uEnv, .55) * fres * (.35 + sss * .5) * ao * mix(uKey, 1., .25) * .6; // 邊緣光＋粉霧
  #ifdef BAKED
  if (vEdge > 1.5) glow *= mix(1., .22 + .95 * smoothstep(.45, .8, N.y), uNight); // 霓虹字：正面亮、側面暗，筆畫才分得開
  #endif
  c += alb * glow * uGlow * 1.6 * mix(.6, 1., ao);
  // 漏光圖當環境：往法線方向挪一步去查，就是「我這一面朝著的那邊有多亮」
  float low = exp(-max(vP.y - .4, 0.) * .5);
  vec3 around = bounce(vP.xz + N.xz * .45, 1.) * .8 + bounce(vP.xz + N.xz * 1.4, 3.) * 1.1;
  #if defined(HEAP)
  around *= mix(1., .25, uNight); c += uNight * alb * vTint.a * .55 * ao; // 櫃子裡有自己的白燈，不要整櫃染成一個顏色
  #elif defined(BAKED)
  around *= mix(1., vEdge > 1.5 ? .12 : .42, uNight);
  #endif
  c += (alb + .02) * around * uSpill * low * (1. - .5 * up) * ao * mix(.35, 1., uNight);
  #if !defined(RIG) && !defined(BAKED) && !defined(HEAP)
  c += uNight * alb * (.26 + .45 * max(N.z * .6 + N.y * .5, 0.)); // 走道上的試吃要認得出是什麼
  #endif
  c += bounce(vP.xz + R.xz * 1.5, 2.) * uSpill * gloss * uNight * (.05 + .8 * fres) * smoothstep(.8, -.2, R.y);
  #ifdef RIG
  // 打烊後人還是要看得見：一點點從鏡頭這邊來的光，像是螢幕前的人也拿著手機在照
  float front = max(dot(N, normalize(vec3(-.2, .72, .66))), 0.);
  c += uNight * (alb * uSelf * (.16 + .84 * front) * ao + uRim * fres * .5);
  #endif
  c *= on;
  // 熄燈之後
  float off = (1. - on) * smoothstep(.02, .3, uXray);
  vec3 dark;
  #ifdef RIG
  dark = (alb * uSelf * (.3 + 1.1 * max(dot(N, normalize(vec3(-.2, .72, .66))), 0.)) * ao + uRim * (fres * 1.9 + .045)) * uLit;
  #elif defined(BAKED)
  // 櫥櫃只剩黑剪影，靠上緣一圈細邊認出走道
  dark = alb * vec3(.006, .007, .016) + vec3(.028, .085, .30) * (vEdge > .5 && vEdge < 1.5 ? .22 + .9 * smoothstep(.25, .8, N.y) * smoothstep(1., .9, N.y) : 0.) * (1. - .6 * uSolo) + vec3(.05, .08, .26) * fres * .22;
  #elif defined(HEAP)
  dark = alb * vec3(.008, .009, .02);
  #else
  // 走道上的試吃在暗處自己亮一點點，像海裡一碰就亮的東西
  float twinkle = .75 + .25 * sin(uTime * 2.2 + floor(vP.x + .5) * 2.7 + floor(vP.z + .5) * 4.3);
  dark = (alb * vec3(.52, .56, .72) * twinkle * (.45 + .8 * up) + vec3(.1, .2, .34) * fres + alb * glow * 1.5) * (1. - .78 * uSolo);
  #endif
  c += dark * off;
  vec3 beam = (alb + .03) * (field(vP.xz + N.xz * .4, 0.) * .7 + field(vP.xz + N.xz * 1.1, 2.5) * .8) * (1. - up * .3) * exp(-max(vP.y - .2, 0.) * .75);
  #ifdef RIG
  beam *= .5; // 人要看得出衣服和臉，不要整個被自己的線染成一塊
  #endif
  c += beam;
  if (uFlip < -1.5) c *= 1.35 * smoothstep(-.1, .5, vP.y);
  gl_FragColor = show(c, 1.);
}`;

const DEPTH_VERTEX = /* glsl */ `
attribute float part;
#ifdef RIG
uniform mat4 uParts[${PARTS}];
#endif
void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix;
  #endif
  #ifdef RIG
  m = m * uParts[int(part + .5)];
  #endif
  gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.);
}`;

const FLOOR_FRAGMENT = COMMON + /* glsl */ `
uniform vec3 uMat, uMat2, uMatShade, uTable, uTableShade, uFringe, uRay, uRay2, uOut, uOut2, uMoon;
uniform sampler2D uBake, uUnder; uniform vec4 uMen[5]; uniform vec4 uSize; uniform vec2 uRes; uniform float uMirror;
varying vec3 vP;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 p = vP.xz, at = (p - uArea.xy) * uArea.zw, rim = abs(at - .5);
  vec2 b = max(rim.x, rim.y) > .5 ? vec2(1.) : texture(uBake, at).rg;
  float moving = tap(uMove, uMoveVP, vP, .002), sun = min(b.r, moving), sky = b.g, on = lamp(p.y), off = (1. - on) * smoothstep(.02, .3, uXray);
  // 走道是一塊墊子，外面是攝影棚的背景紙
  vec2 c = (uSize.xy - 1.) * .5, h = uSize.xy * .5 - .32;
  float mat = 1. - smoothstep(-.01, .01, max(abs(p.x - c.x) - h.x, abs(p.y - c.y) - h.y));
  mat = max(mat, step(abs(p.y - uSize.z), .5) * step(abs(p.x - c.x), c.x + 2.6) * step(0., uSize.z));
  vec2 cell = floor(p + .5); float check = mod(cell.x + cell.y, 2.);
  vec3 lit = mix(uTable, mix(uMat, uMat2, check), mat), shade = mix(uTableShade, uMatShade, mat);
  // 殺價：整個賣場變成傳單上的爆炸框
  vec2 d = p - uMen[0].xy; float me = length(d), ray = smoothstep(-.12, .12, sin(atan(d.y, d.x) * 11. + uTime * .9));
  ray = mix(.5, ray, smoothstep(.5, 1.6, me));
  float occ = 1.;
  for (int i = 0; i < 5; i++) { vec2 o = (p - uMen[i].xy) / (.34 * uMen[i].z); occ *= 1. - .62 * exp(-dot(o, o) * 1.3); }
  sky *= occ;
  vec2 rip = vec2(0.); float web = 0., pool = .5;
  if (uNight + uXray > .01) {
    rip = texture(uWater, p * .19 + vec2(uTime * .012, uTime * .009)).gb + texture(uWater, p * .31 - vec2(uTime * .010, uTime * -.013)).gb - 1.;
    web = caustic(p * 1.25); pool = texture(uWater, p * .037 + .21).a;
  }
  float wet = uNight * smoothstep(.42, .62, pool); // 剛拖過、還沒乾的地方
  vec3 col;
  if (uNight > .5) {
    vec3 a = lit * mix(1., .7, wet), grey = vec3(dot(a, vec3(.3, .5, .2)));
    vec2 tile = abs(fract(p + .5) - .5); a *= 1. - .4 * smoothstep(.485, .495, max(tile.x, tile.y)) * (1. - wet * .7);
    col = a * (bounce(p + rip * .14, 0.) * 1.5 + bounce(p, 2.5) * .5) * uSpill * (.4 + web * 1.3) * mix(.35, 1., sky);
    col += a * uMoon * (.35 + .65 * sky) * (.8 + .5 * web);
    col += mix(a, grey, .7) * (field(p + rip * .05, 0.) * 1.5 + field(p, 3.2) * .5) * occ;
    col = mix(col, col * .5 + uRay2 * (1. - ray) * (.05 + .34 * exp(-me * .16)) * (.5 + .5 * sky), uHaggle); // 打烊的殺價：從客人腳下射出去的金光，不要把整間店刷成黃的
  } else {
    lit = mix(lit, mix(uRay, uRay2, ray), uHaggle * mat); lit = mix(lit, mix(uOut, uOut2, ray), uHaggle * (1. - mat));
    shade = mix(shade, mix(vec3(.86, .22, .03), vec3(.80, .05, .05), ray), uHaggle * .85);
    col = mix(shade * mix(.52, 1.08, sky), lit * mix(.90, 1.06, sky), sun);
    col += uFringe * b.r * (1. - b.r) * 4. * .16 * sky;
    col += mix(lit, vec3(1.), .25) * bounce(p, 0.) * uSpill * mix(1., .35, sun);
    col += (mix(lit, vec3(1.), .35) * .55 + .03) * field(p, 0.);
    col += lit * .22 * smoothstep(1.1, .2, me) * sun; // 客人腳下一圈乾淨的光，永遠找得到他
  }
  // 震波：貼著地的一圈亮邊
  float edge = length(p - uWave.xy) - uWave.z; col += (uRay * .9 + .25) * uWave.w * 3.2 * smoothstep(.5, .0, abs(edge)) * mix(1., .3, smoothstep(0., -.5, edge));
  col *= on;
  if (off > 0.) {
    // 地板變成夜裡的海：線的光在水裡散開、結成網
    vec2 q = p + rip * .24; float net = web * web;
    vec3 near = field(q, 1.3), mid = field(q, 3.1), far = field(q, 4.6), deep = mix(vec3(.003, .030, .050), vec3(.010, .016, .062), smoothstep(.3, .7, pool));
    vec3 sea = (near * .55 + mid * .6 + far * .9) * (.16 + 1.7 * net) + deep * (.55 + 2.6 * net) * (1. - .72 * uSolo);
    vec2 g = p * 11., gc = floor(g); float gh = hash(gc);
    float star = step(.975, gh) * smoothstep(.34, .0, length(fract(g) - .5 - (vec2(hash(gc + 5.), hash(gc + 9.)) - .5) * .6)) * max(.4 + .6 * sin(uTime * (1. + gh * 2.) + gh * 300.), 0.);
    sea += star * (vec3(.05, .15, .20) * (1. - .7 * uSolo) + mid * 2.5 + near);
    col += sea * off * mix(.35, 1., sky);
  }
  #ifndef DRY
  // 倒影：沿著螢幕垂直方向拖長，濕地板就是這樣。白天只是壓克力桌面淡淡一層
  vec2 uv = gl_FragCoord.xy / uRes; float sea = max(uNight, off), k = uMirror * mix(.45, 1., max(mat, uNight)) * mix(1., mix(.62, 1.25, wet), uNight);
  uv += rip * vec2(.010, .017) * mix(.5, 1.2, max(wet, off));
  if (sea > .01) uv += (hash(floor(p * 70.)) - .5) * vec2(.0025, .005) * (1. - max(wet, off));
  float lod = sea > .01 ? mix(1.8, .3, max(wet, off)) : .6, pull = .007 * sea;
  vec3 r = textureLod(uUnder, uv, lod).rgb * .46 + textureLod(uUnder, uv + vec2(0., pull), lod + .5).rgb * .32 + textureLod(uUnder, uv + vec2(0., pull * 2.6), lod + 1.2).rgb * .22;
  r = min(r, vec3(3.)); k = mix(k, .38, off);
  col = uNight + off > .01 ? col + r * k * mix(1., occ, .6) : mix(col, r, k);
  #endif
  gl_FragColor = show(col, 1.);
}`;

const GLASS_FRAGMENT = COMMON + STUDIO + /* glsl */ `
varying vec3 vP, vN; varying vec2 vUv; varying vec4 vTint, vMat; varying float vAo, vEdge;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP); float nv = abs(dot(N, V)), on = lamp(vP.z);
  float fres = pow(1. - nv, 3.), flat_ = smoothstep(.97, .999, N.y); vec3 R = reflect(-V, N), led = pow(vTint.rgb, vec3(2.2));
  vec3 c = studio(R, .9) * (.03 + .5 * fres) * (1. - flat_);
  // 上蓋的斜反光，一格一格接不起來才像真的玻璃
  float s = vP.x * .9 + vP.z * .62; float glint = smoothstep(.0, .03, sin(s * 1.1) - .80) * .6 + smoothstep(.0, .03, sin(s * 1.1 + .75) - .965) * .5;
  c += uEnv * flat_ * (glint * .17 + .02) * mix(uKey, 1., .35);
  c += uEnv * smoothstep(.35, .95, N.y) * (1. - flat_) * .42 * mix(uKey, 1., .5); // 壓克力的亮邊
  c += led * uGlow * .07 * (1. - flat_);
  // 打烊後玻璃靠邊緣那一圈光認出來，四周的光色也會映在上面
  c += uNight * (led * smoothstep(.35, .95, N.y) * (1. - flat_) * .8 + bounce(vP.xz + R.xz * 1.2, 2.) * uSpill * (.01 + .35 * fres) * (1. - flat_) + led * flat_ * glint * .05);
  c *= on; c += mix(vec3(.05, .10, .34), led * .3, .35) * (1. - on) * (1. - flat_) * smoothstep(.02, .3, uXray) * (.12 + fres * .5) * (1. - .6 * uSolo);
  gl_FragColor = vec4(uDirect > .5 ? c * .9 : c, 0.);
}`;

const SCREEN_VERTEX = `varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

export type Uniforms = Record<string, IUniform>;

const depthTarget = (size: number) => {
  const t = new WebGLRenderTarget(size, size, { format: RedFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
  const d = new DepthTexture(size, size, UnsignedIntType); d.compareFunction = LessEqualCompare; d.minFilter = d.magFilter = LinearFilter; t.depthTexture = d;
  return t;
};
const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** 從 dir 往場景照的平行光相機 */
function aim(camera: OrthographicCamera, dir: Vector3, cx: number, cz: number, r: number, vp: Matrix4) {
  camera.left = camera.bottom = -r; camera.right = camera.top = r; camera.near = 1; camera.far = 120;
  camera.position.copy(dir).multiplyScalar(60); camera.position.x += cx; camera.position.z += cz; camera.up.set(0, Math.abs(dir.y) > 0.95 ? 0 : 1, Math.abs(dir.y) > 0.95 ? -1 : 0);
  camera.lookAt(cx, 0, cz); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  vp.copy(BIAS).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
}

export function createStage(renderer: WebGLRenderer, atlas: Texture, faces: Texture) {
  const still = depthTarget(2048), probe = depthTarget(1024);
  let move = depthTarget(1536);
  const bake = new WebGLRenderTarget(2048, 2182, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  let ao = new WebGLRenderTarget(512, 1, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter });
  const aoUniform: IUniform = { value: ao.texture };
  const u: Uniforms = {
    uTime: { value: 0 }, uXray: { value: 0 }, uDirect: { value: 0 }, uKey: { value: 1 }, uGlow: { value: 0 }, uSpill: { value: 0 }, uNight: { value: 0 }, uHaggle: { value: 0 }, uSolo: { value: 0 },
    uWater: { value: water() }, uArea: { value: new Vector4(AREA.x, AREA.z, 1 / AREA.w, 1 / AREA.h) }, /** 震波：圓心、半徑、多高 */ uWave: { value: new Vector4(0, 0, 0, 0) },
    uSunDir: { value: SUN }, uSun: { value: new Vector3() }, uAmbUp: { value: new Vector3() }, uAmbDown: { value: new Vector3() }, uEnv: { value: new Vector3() },
    uField: { value: null }, uBounce: { value: null }, uFieldBox: { value: new Vector4(FIELD.x, FIELD.z, 1 / FIELD.w, 1 / FIELD.h) },
    uStill: { value: still.depthTexture }, uMove: { value: move.depthTexture }, uStillVP: { value: new Matrix4() }, uMoveVP: { value: new Matrix4() },
    uAtlas: { value: atlas }, uFaces: { value: faces },
  };
  const floorU: Uniforms = {
    ...u, uMat: { value: lin('#fff') }, uMat2: { value: lin('#fff') }, uMatShade: { value: lin('#fff') }, uTable: { value: lin('#fff') }, uTableShade: { value: lin('#fff') }, uFringe: { value: lin('#fff') },
    uRay: { value: lin('#ffe94d') }, uRay2: { value: lin('#ffae00') }, uOut: { value: lin('#fff') }, uOut2: { value: lin('#fff') }, uBake: { value: bake.texture }, uMoon: { value: lin('#fff') },
    uMen: { value: Array.from({ length: 5 }, () => new Vector4(0, 0, 1, 0)) }, uSize: { value: new Vector4(19, 21, 9, 0) }, uMirror: { value: 0 }, uUnder: { value: null }, uRes: { value: new Vector2(1, 1) },
  };

  /** 搪膠。rig＝會動的人，baked＝不會動的整片場景，below＝它的倒影，heap＝櫥櫃裡的食物，cloth＝布條，loose＝其他；flip＝地板底下的倒影 */
  const toy = (kind: 'rig' | 'baked' | 'below' | 'heap' | 'cloth' | 'loose', extra: Uniforms = {}, flip = false, more: ShaderMaterialParameters = {}) => new ShaderMaterial({
    vertexShader: TOY_VERTEX, fragmentShader: TOY_FRAGMENT, defines: kind === 'loose' ? {} : { [kind.toUpperCase()]: 1, ...(kind === 'below' ? { BAKED: 1 } : {}) },
    uniforms: { ...u, uAo: aoUniform, uFlip: { value: flip ? -1 : 1 }, ...extra }, ...(flip ? { side: BackSide } : {}), ...more,
  });
  /** 貼紙似的一圈白邊，寬度固定幾個 px：再擠的畫面也認得出客人。深度往後推一截，只描外輪廓、不描衣服上的細節 */
  const outline = (rig: Uniforms, color: Vector3, px: IUniform) => new ShaderMaterial({
    vertexShader: TOY_VERTEX.replace('gl_Position = projectionMatrix * viewMatrix * w;', 'gl_Position = projectionMatrix * viewMatrix * w; vec2 dir = (projectionMatrix * viewMatrix * vec4(vN, 0.)).xy; gl_Position.xy += dir / max(length(dir), 1e-5) * uPx * gl_Position.w; vec4 back = viewMatrix * w; back.z -= .4; back = projectionMatrix * back; gl_Position.z = back.z / back.w * gl_Position.w;').replace('uniform float uFlip;', 'uniform float uFlip; uniform vec2 uPx;'),
    fragmentShader: `${COMMON} uniform vec3 uTone; varying vec3 vP; void main() { gl_FragColor = show(uTone, 1.); }`, defines: { RIG: 1 }, uniforms: { ...u, uFlip: { value: 1 }, ...rig, uTone: { value: color }, uPx: px }, side: BackSide,
  });
  const depth = (rig?: Uniforms) => new ShaderMaterial({ vertexShader: DEPTH_VERTEX, fragmentShader: 'void main() { gl_FragColor = vec4(1.); }', defines: rig ? { RIG: 1 } : {}, uniforms: rig ?? {}, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2, side: 2 });
  const floor = new ShaderMaterial({
    vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: FLOOR_FRAGMENT, uniforms: floorU,
  });
  const glass = new ShaderMaterial({ vertexShader: TOY_VERTEX, fragmentShader: GLASS_FRAGMENT, uniforms: { ...u, uFlip: { value: 1 } }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });

  const quad = new BufferGeometry(); quad.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const screen = new Mesh(quad), screenScene = new Scene(), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1), sunCamera = new OrthographicCamera();
  screen.frustumCulled = false; screenScene.add(screen);
  const pass = (material: ShaderMaterial, target: WebGLRenderTarget | null) => { screen.material = material; renderer.setRenderTarget(target); renderer.render(screenScene, flat); };
  const filter = (fragmentShader: string, uniforms: Uniforms, more: ShaderMaterialParameters = {}) => new ShaderMaterial({ vertexShader: SCREEN_VERTEX, fragmentShader: 'precision highp float; precision highp sampler2DShadow; varying vec2 vUv;' + fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, ...more });

  const clearTo = (target: WebGLRenderTarget) => { renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(); };
  const shadowScene = new Scene();

  // 烤光用的材質留著：換一層樓重編一次要多等好幾十毫秒
  const shared: Uniforms = { uProbe: { value: probe.depthTexture }, uVP: { value: new Matrix4() }, uWeight: { value: new Vector3() }, uDir: { value: new Vector3() }, uArea: { value: new Vector4(AREA.x, AREA.z, AREA.w, AREA.h) }, uWhere: { value: null }, uFacing: { value: null } };
  const add: ShaderMaterialParameters = { blending: AdditiveBlending, transparent: true };
  const onFloor = filter(`uniform sampler2DShadow uProbe; uniform mat4 uVP; uniform vec3 uWeight; uniform vec4 uArea;
    void main() { vec3 q = (uVP * vec4(uArea.x + vUv.x * uArea.z, 0.005, uArea.y + vUv.y * uArea.w, 1.)).xyz; float s = texture(uProbe, vec3(q.xy, q.z - .0008)); if (min(q.x, q.y) < 0. || max(q.x, q.y) > 1.) s = 1.; gl_FragColor = vec4(s * uWeight.xy, 0., 1.); }`, shared, add);
  const onVertex = filter(`uniform sampler2DShadow uProbe; uniform mat4 uVP; uniform vec3 uWeight, uDir; uniform sampler2D uWhere, uFacing;
    void main() { ivec2 c = ivec2(gl_FragCoord.xy); vec3 p = texelFetch(uWhere, c, 0).xyz, n = texelFetch(uFacing, c, 0).xyz; float w = max(dot(n, uDir), 0.);
    vec3 q = (uVP * vec4(p + n * .03 + uDir * .01, 1.)).xyz; gl_FragColor = vec4(texture(uProbe, vec3(q.xy, q.z - .0008)) * w * uWeight.z, 0., 0., 1.); }`, shared, add);
  const mold = depth();
  /** 把不會動的東西烤進地板與頂點：太陽取一小片（邊緣才會遠了變柔）、天空取整個半球 */
  function bakeStill(geometry: BufferGeometry, others: readonly Mesh[], quality: number, sunny: boolean) {
    const mesh = new Mesh(geometry, mold), before = others.map((m) => ({ m, home: m.parent, skin: m.material })); mesh.frustumCulled = false; shadowScene.clear(); shadowScene.add(mesh, ...others); for (const m of others) m.material = mold;
    const count = geometry.getAttribute('position').count, rows = Math.ceil(count / 512);
    const table = (name: string) => {
      const a = geometry.getAttribute(name).array, data = new Float32Array(512 * rows * 4);
      for (let i = 0; i < count; i++) { data[i * 4] = a[i * 3]; data[i * 4 + 1] = a[i * 3 + 1]; data[i * 4 + 2] = a[i * 3 + 2]; }
      const t = new DataTexture(data, 512, rows, RGBAFormat, FloatType); t.needsUpdate = true; return t;
    };
    const where = table('position'), facing = table('normal');
    ao.dispose(); ao = new WebGLRenderTarget(512, rows, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }); aoUniform.value = ao.texture;
    const sunN = sunny ? Math.round(28 * quality) : 1, skyN = Math.round(64 * quality);
    shared.uWhere.value = where; shared.uFacing.value = facing;
    clearTo(bake); clearTo(ao);
    const auto = renderer.autoClear;
    const cx = AREA.x + AREA.w / 2, cz = AREA.z + AREA.h / 2, dir = new Vector3(), side = new Vector3(0, 1, 0).cross(SUN).normalize(), up = new Vector3().crossVectors(SUN, side);
    const shoot = () => {
      aim(sunCamera, dir, cx, cz, 31, shared.uVP.value); shared.uDir.value.copy(dir);
      renderer.autoClear = true; renderer.setRenderTarget(probe); renderer.render(shadowScene, sunCamera); renderer.autoClear = false;
    };
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < sunN; i++) {
      const r = 0.05 * Math.sqrt((i + 0.5) / sunN), a = i * golden;
      dir.copy(SUN).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      shared.uWeight.value.set(1 / sunN, 0, 0); shoot(); pass(onFloor, bake);
    }
    for (let i = 0; i < skyN; i++) {
      const y = 0.06 + 0.94 * ((i + 0.5) / skyN), r = Math.sqrt(1 - y * y), a = i * golden;
      // 地板用餘弦加權；頂點自己再乘法線，權重讓全開的朝上面剛好是 1
      dir.set(Math.cos(a) * r, y, Math.sin(a) * r); shared.uWeight.value.set(0, (2 * y) / skyN / 1.06, 2 / skyN); shoot(); pass(onFloor, bake); pass(onVertex, ao);
    }
    renderer.autoClear = auto;
    aim(sunCamera, SUN, cx, cz, 31, u.uStillVP.value); renderer.setRenderTarget(still); renderer.clear(); renderer.render(shadowScene, sunCamera);
    renderer.setRenderTarget(null);
    for (const t of [where, facing]) t.dispose();
    shadowScene.clear(); for (const b of before) { b.m.material = b.skin; b.home?.add(b.m); }
  }

  function shadowMoving(scene: Scene, cx: number, cz: number, r: number) {
    aim(sunCamera, SUN, cx, cz, r, u.uMoveVP.value); renderer.setRenderTarget(move); renderer.clear(); renderer.render(scene, sunCamera);
  }

  return {
    u, floorU, toy, outline, depth, floor, glass, filter, pass, bakeStill, shadowMoving, clearTo,
    setMood(mood: Mood) {
      const l = LIGHT[mood];
      u.uSun.value = lin(l.sun, l.sunPower); u.uAmbUp.value = lin(l.up, l.upPower); u.uAmbDown.value = lin(l.down, l.downPower); u.uEnv.value = lin(l.env);
      u.uKey.value = l.key; u.uGlow.value = l.glow; u.uSpill.value = l.spill; u.uNight.value = l.night;
      for (const [k, v] of [['uMat', l.mat], ['uMat2', l.mat2], ['uMatShade', l.matShade], ['uTable', l.table], ['uTableShade', l.tableShade], ['uFringe', l.fringe], ['uOut', l.burst[0]], ['uOut2', l.burst[1]]]) floorU[k].value = lin(v);
      floorU.uMirror.value = l.mirror; floorU.uMoon.value = lin(l.up, l.upPower);
    },
    /** 沒有倒影的那兩檔，地板連查都不要查 */
    dry(on: boolean) { if (!!floor.defines?.DRY === on) return; floor.defines = on ? { DRY: 1 } : {}; floor.needsUpdate = true; },
    shrink() { move.dispose(); move = depthTarget(1024); u.uMove.value = move.depthTexture; },
    dispose() { for (const t of [still, probe, move, bake, ao]) { t.depthTexture?.dispose(); t.dispose(); } for (const m of [onFloor, onVertex, mold]) m.dispose(); quad.dispose(); floor.dispose(); glass.dispose(); atlas.dispose(); faces.dispose(); (u.uWater.value as Texture).dispose(); },
  };
}
export type Stage = ReturnType<typeof createStage>;
