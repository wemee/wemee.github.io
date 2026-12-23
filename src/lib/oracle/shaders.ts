/**
 * 石室的 shader。整面牆（磚、石柱、壁龕、頭、刻字）是一張高度圖：
 *   STATIC 只在版面改變時烘一次 → DYNAMIC 每次表情或刻字變了才重烘 → WALL 用它算法線、陰影、縫裡的暗。
 * 陰影是真的：從牆上每一點往油燈走過去，看有沒有被更高的石頭擋住。
 */

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;

/** 所有會被照亮的東西共用：燈、月光、眼睛的光、兩片筊的影子、收尾調色 */
const LIGHT = `
uniform vec3 uEye;
uniform vec3 uLamp;
uniform float uFlame;
uniform float uTime;
uniform vec2 uScreen;
uniform vec4 uBalls[16];
uniform vec4 uGaze[2];      // 兩隻眼睛在世界的位置，w 是亮度
uniform vec3 uGazeColor;
uniform float uFlash;       // 三個聖筊時整間亮一下

const vec3 WARM = vec3(1.0,.53,.2);
const vec3 MOON = vec3(.42,.62,.72);

// 燈有大小，所以離遮住它的東西越遠，影子邊緣越糊
float blockShade(vec3 p, vec3 to, float size){
  float far=length(to); vec3 dir=to/far; float lit=1.;
  for(int k=0;k<2;k++){
    // 八顆球用平滑的最小值接起來，影子才是一片月牙，不是一串珠子
    float gap=0., soft=.012;
    for(int i=k*8;i<k*8+8;i++){
      vec3 oc=uBalls[i].xyz-p; float t=dot(oc,dir);
      if(t<=0.||t>=far) continue;
      gap+=exp(-(sqrt(max(dot(oc,oc)-t*t,0.))-uBalls[i].w)*34.);
      soft=max(soft,.012+size*t/max(far-t,.05));
    }
    if(gap>0.) lit*=smoothstep(-soft,soft,-log(gap)/34.);
  }
  return lit;
}
float blockHug(vec3 p, vec3 n){
  float dark=0.;
  for(int i=0;i<16;i++){
    vec3 oc=uBalls[i].xyz-p; float d2=dot(oc,oc); float r=uBalls[i].w;
    dark+=max(dot(n,oc)/sqrt(d2),0.)*r*r/max(d2,r*r);
  }
  return 1./(1.+dark*1.25);
}
vec3 gazeLight(vec3 p, vec3 n){
  vec3 sum=vec3(0);
  for(int i=0;i<2;i++){ vec3 d=uGaze[i].xyz-p; float r2=dot(d,d); sum+=uGazeColor*uGaze[i].w*max(dot(n,d)/sqrt(r2)*.6+.4,0.)*.05/(.035+r2); }
  return sum;
}
vec3 finish(vec3 c){
  vec2 s=gl_FragCoord.xy/uScreen-.5;
  c*=1.-dot(s,s)*.85;
  c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
  c=pow(clamp(c,0.,1.),vec3(1./2.2));
  // 一點底片顆粒，暗部的漸層才不會一圈一圈
  return c+(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.018;
}
`;

/** 滿版，uRect 是這次要蓋的世界範圍（x0,y0,寬,高） */
export const QUAD_VS = `${HEAD}
in vec2 aAt;
uniform vec4 uRect;
out vec2 vP;
void main(){ vP=uRect.xy+aAt*uRect.zw; gl_Position=vec4(aAt*2.-1.,0,1); }`;

/** 可以重複貼的石頭細紋：x 大塊明暗、y 坑洞、zw 斜率 */
export const NOISE_FS = `${HEAD}
in vec2 vP; out vec4 o;
float h2(vec2 p,float n){ p=mod(p,n); p=fract(p*vec2(.1031,.1130)+.17); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.y*37.); }
float tile(vec2 p,float n){ p*=n; vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i,n),h2(i+vec2(1,0),n),f.x),mix(h2(i+vec2(0,1),n),h2(i+vec2(1,1),n),f.x),f.y); }
float rough(vec2 p){ return tile(p,16.)*.34+tile(p,32.)*.26+tile(p,64.)*.2+tile(p,128.)*.2; }
void main(){
  float e=1./512.;
  float a=rough(vP), b=rough(vP+vec2(e,0)), c=rough(vP+vec2(0,e));
  float big=tile(vP,4.)*.5+tile(vP,8.)*.3+tile(vP,16.)*.2;
  float pit=smoothstep(.72,.9,tile(vP+.37,96.))*smoothstep(.35,.7,tile(vP,12.));
  o=vec4(big,pit,(vec2(b,c)-a)*6.+.5);
}`;

/** 牆的底：砌石、壁龕、石柱、橫批的石板 */
export const STATIC_FS = `${HEAD}${NOISE}
in vec2 vP; out vec4 o;
uniform vec4 uQ,uA,uL;   // x0,y0,x1,y1
uniform vec2 uNiche;     // 半寬、頂
uniform float uPortrait;
float inBox(vec2 p, vec4 b){ vec2 c=(b.xy+b.zw)*.5, h=(b.zw-b.xy)*.5; vec2 d=h-abs(p-c); return min(d.x,d.y); }
float slab(float d, float up){
  // 邊緣敲掉一點的斜邊，往內一圈細線
  float h=up*smoothstep(-.01,.06,d);
  h-=.026*smoothstep(.02,.0,abs(d-.085));
  return h;
}
void main(){
  vec2 p=vP;
  // 砌石：一層一層錯開，每塊前後不齊
  float tall=1.16, wide=2.5;
  float row=floor((p.y+.1)/tall);
  float x=p.x+wide*.5*mod(row,2.)+hash(vec2(row,3.))*.7; float col=floor(x/wide);
  vec2 cell=vec2(x-col*wide,p.y+.1-row*tall);
  float joint=min(min(cell.x,wide-cell.x),min(cell.y,tall-cell.y))+(vnoise(p*7.)-.5)*.02;
  float id=hash(vec2(col,row)+7.);
  float h=(id-.5)*.06+(fbm(p*1.7)-.5)*.10+(fbm(p*9.)-.5)*.03;
  h-=.05*smoothstep(.028,.004,joint);
  // 一道從上面裂下來的縫
  float crack=abs(p.x+3.9+(fbm(vec2(p.y*1.3,2.))-.5)*1.5+p.y*.12);
  h-=.045*smoothstep(.03,.0,crack)*step(.8,p.y);
  float tone=.32+id*.36;

  // 壁龕：上緣是淺淺的拱
  float arch=uNiche.y-(uPortrait>.5?0.:.10*pow(abs(p.x)/uNiche.x,2.4));
  float n=min(uNiche.x-abs(p.x),arch-p.y)+(vnoise(p*7.)-.5)*.025;
  float inside=smoothstep(-.03,.07,n);
  float back=-.46+(fbm(p*4.3+5.)-.5)*.12+(fbm(p*17.)-.5)*.03;
  h=mix(h+.05*smoothstep(-.14,-.02,n),back,inside);
  tone=mix(tone,.3,inside);

  float d=max(inBox(p,uQ),inBox(p,uA));
  d+=(vnoise(p*13.)-.5)*.018*smoothstep(.12,.0,abs(d));
  if(d>-.01){ h=slab(d,.17)+(fbm(p*6.)-.5)*.022; tone=.62+(fbm(p*2.)-.5)*.3; }
  float l=inBox(p,uL)+(vnoise(p*13.+9.)-.5)*.018;
  if(l>-.01){ h=slab(l,.3)+(fbm(p*6.+3.)-.5)*.02; tone=.66+(fbm(p*2.+4.)-.5)*.3; }
  o=vec4(h,0,0,tone);
}`;

/** 頭的鑿面：直接把三角形的高度畫進高度圖，稜線才會是銳利的 */
export const FACET_VS = `${HEAD}
in vec4 aVertex;
uniform vec4 uRect;
uniform vec2 uHead;      // 放大倍率、頭頂高度
out float vZ; flat out float vTone; out vec2 vF;
void main(){
  vec2 w=vec2((aVertex.x-200.)/100.*uHead.x, uHead.y-aVertex.y/100.*uHead.x);
  vF=aVertex.xy; vZ=aVertex.z/100.*uHead.x; vTone=aVertex.w;
  gl_Position=vec4((w-uRect.xy)/uRect.zw*2.-1.,0,1);
}`;
export const FACET_FS = `${HEAD}${NOISE}
in float vZ; flat in float vTone; in vec2 vF; out vec4 o;
void main(){ o=vec4(vZ+(fbm(vF*.05)-.5)*.045+(fbm(vF*.21)-.5)*.016,0,0,vTone); }`;

/** 疊上會動的五官與刻字 */
export const DYNAMIC_FS = `${HEAD}
in vec2 vP; out vec4 o;
uniform sampler2D uBase,uText;
uniform vec4 uRect;
uniform vec2 uHead;
uniform vec4 uEyeA[2]; uniform vec3 uEyeB[2];
uniform vec4 uBrowA[2]; uniform float uBrowM[2];
uniform vec4 uMouthA; uniform vec4 uMouthB;   // 中心、半寬、左右嘴角 / 上緣、下緣、咬牙、弧度
uniform vec3 uTear;
float quad(float a,float c,float b,float t){ return mix(mix(a,c,t),mix(c,b,t),t); }
// 眼睛和嘴的外形：裡面是正的，離邊緣幾個單位
float lens(vec2 f, vec4 a, vec2 c){
  float t=clamp((f.x-a.x+a.y)/(2.*a.y),0.,1.);
  float y0=quad(a.z,c.x,a.w,t), y1=quad(a.z,c.y,a.w,t);
  float s0=mix(c.x-a.z,a.w-c.x,t)/a.y, s1=mix(c.y-a.z,a.w-c.y,t)/a.y;
  float over=abs(f.x-a.x)-a.y;
  if(over>0.) return -length(vec2(over,f.y-y0));
  return min((f.y-y0)/sqrt(1.+s0*s0),(y1-f.y)/sqrt(1.+s1*s1));
}
float hill(vec2 f, vec2 c, vec2 r){ vec2 e=(f-c)/r; return exp(-dot(e,e)); }
void main(){
  vec2 uv=(vP-uRect.xy)/uRect.zw;
  vec4 b=texture(uBase,uv);
  float h=b.r;
  float px=uHead.x/100.;
  vec2 f=vec2(200.+vP.x/px, (uHead.y-vP.y)/px);

  if(f.x>90.&&f.x<310.&&f.y>90.&&f.y<430.){
    float add=0.;
    // 笑：顴骨被推上去；嘴角往下：下巴皺起來
    float smile=uMouthB.w;
    for(float s=-1.;s<2.;s+=2.){
      add+=max(smile,0.)*13.*hill(f,vec2(200.+s*66.,302.),vec2(26.,24.));
      add-=abs(smile)*6.*hill(f,vec2(200.+s*78.,346.-smile*10.),vec2(9.,26.));
    }
    add+=max(-smile,0.)*7.*hill(f,vec2(200.,398.),vec2(30.,12.));

    for(int i=0;i<2;i++){
      float d=lens(f,uEyeA[i],uEyeB[i].xy);
      vec2 e=(f-vec2(uEyeA[i].x,222.))/vec2(uEyeA[i].y+10.,30.);
      float ball=max(1.-dot(e,e),0.);
      add+=ball*10.;                                        // 眼皮包著眼球，邊界要融進臉裡
      float above=smoothstep(4.,-4.,f.y-mix(uEyeA[i].z,uEyeA[i].w,clamp((f.x-uEyeA[i].x)/uEyeA[i].y*.5+.5,0.,1.))-2.);
      float lid=mix(3.6,6.5,above);                         // 上眼皮厚、下眼皮薄
      add+=lid*max(1.-abs(d+lid*.55)/(lid*.9),0.)*step(d,0.);
      add-=4.5*above*max(1.-abs(d+11.5)/3.6,0.)*smoothstep(1.,.5,abs(f.x-uEyeA[i].x)/uEyeA[i].y*.92);   // 雙眼皮那條縫
      float open=smoothstep(-.4,1.8,d);
      add-=open*(13.-ball*5.);

      // 眉毛：一條有稜角的石條
      vec4 q=uBrowA[i];
      float t=(f.x-q.x)/(q.z-q.x), tc=clamp(t,0.,1.);
      float y=quad(q.y,uBrowM[i],q.w,tc);
      float ends=max(abs(t-.5)-.5,0.)*abs(q.z-q.x);
      float thick=mix(6.5,12.5,tc);
      // 端點是斜切的，不是圓頭
      float dist=max(abs(f.y-y)*(f.y>y?1.12:.85)+ends*.55,ends*1.5);
      add+=18.*clamp((1.-dist/thick)*1.9,0.,1.);
    }

    float m=lens(f,uMouthA,uMouthB.xy);
    float lip=max(1.-abs(m+7.)/9.,0.)*step(m,0.);
    add+=lip*(f.y<362.?8.:10.);
    float slope=clamp((uMouthB.y-uMouthB.x)*.16,3.5,9.);              // 張大的時候口腔斜斜地凹進去
    float gape=smoothstep(-.5,slope,m);
    float teeth=uMouthB.z*smoothstep(0.,3.,m);
    float gap=smoothstep(1.6,.4,abs(fract((f.x-200.)/14.)-.5)*14.-5.4+1.6);
    add-=gape*mix(26.,6.+7.*(1.-gap),teeth);

    if(uTear.z>.01){
      // 淚溝：從眼角滑下來的一道，前端是一滴
      float w=abs(f.x-uTear.x-1.5*sin(f.y*.09));
      add+=uTear.z*7.*smoothstep(8.,0.,length((f-vec2(uTear.x,uTear.y))*vec2(1.,.8)));
      add-=uTear.z*2.*smoothstep(4.,1.,w)*step(238.,f.y)*step(f.y,uTear.y);
    }
    h+=add*px;
  }

  vec2 text=texture(uText,vec2(uv.x,1.-uv.y)).rg;
  h-=text.r*.046;
  o=vec4(h,text.r,text.g*255./60.,b.a);
}`;

export const WALL_VS = `${HEAD}
in vec2 aAt;
uniform sampler2D uH;
uniform vec4 uRect;   // 高度圖蓋住的範圍
uniform vec4 uPatch;  // 這次畫哪一塊
uniform mat4 uVP;
out vec2 vP;
void main(){
  vP=uPatch.xy+aAt*uPatch.zw;
  float h=textureLod(uH,(vP-uRect.xy)/uRect.zw,0.).r;
  gl_Position=uVP*vec4(vP,h,1);
}`;

export const WALL_FS = `${HEAD}${LIGHT}
in vec2 vP; out vec4 o;
uniform sampler2D uH,uGrain;
uniform vec4 uRect;
uniform vec4 uSkip;        // 頭另外用細的網格畫，粗的這次要讓開
uniform vec2 uHead;
uniform vec4 uEyeA[2]; uniform vec3 uEyeB[2];
uniform vec4 uPupil[2];    // 瞳孔 x,y,半徑,亮度（臉的座標）
uniform vec3 uTear;
uniform vec3 uCaret;       // 輸入游標：x,y,邊長
uniform float uSeal;       // 允字印：0 沒有
uniform vec3 uSealAt;
uniform sampler2D uSealTex;
uniform vec4 uBoxes[3];
float quad(float a,float c,float b,float t){ return mix(mix(a,c,t),mix(c,b,t),t); }
float lens(vec2 f, vec4 a, vec2 c){
  float t=clamp((f.x-a.x+a.y)/(2.*a.y),0.,1.);
  if(abs(f.x-a.x)>a.y) return -1.;
  return min(f.y-quad(a.z,c.x,a.w,t),quad(a.z,c.y,a.w,t)-f.y);
}
vec2 uvOf(vec2 p){ return (p-uRect.xy)/uRect.zw; }
void main(){
  if(vP.x>uSkip.x&&vP.x<uSkip.z&&vP.y>uSkip.y&&vP.y<uSkip.w) discard;
  vec2 uv=uvOf(vP);
  vec4 H=texture(uH,uv);
  float h=H.r;
  vec2 size=vec2(textureSize(uH,0)); vec2 e=1./size; vec2 world=uRect.zw*e;
  vec2 g=vec2(texture(uH,uv+vec2(e.x,0)).r-texture(uH,uv-vec2(e.x,0)).r,
              texture(uH,uv+vec2(0,e.y)).r-texture(uH,uv-vec2(0,e.y)).r)/(2.*world);
  vec4 g1=texture(uGrain,vP*.31), g2=texture(uGrain,vP*1.13+.37);
  float carved=H.g;
  g*=1.-carved*.35;
  g+=((g1.zw-.5)*.5+(g2.zw-.5)*.55)*(1.-carved*.8);
  g+=vec2(g2.y)*.25;
  vec3 n=normalize(vec3(-g,1.));
  vec3 p=vec3(vP,h);

  // 縫裡比較暗：和周圍的平均高度比
  float around=textureLod(uH,uv,3.5).r*.5+textureLod(uH,uv,5.2).r*.5;
  float ao=exp(-max(around-h,0.)*5.5*(1.-carved));
  ao*=1.-smoothstep(.7,.0,vP.y)*.45;

  // 石頭：觀音石的灰綠，帶一點白點與深色水痕
  float tone=H.a;
  vec3 stone=mix(vec3(.155,.170,.160),vec3(.335,.335,.300),clamp(tone+(g1.x-.5)*.9,0.,1.));
  stone*=.82+.36*g2.x;
  stone=mix(stone,vec3(.52,.52,.47),smoothstep(.76,.86,texture(uGrain,vP*2.7).x)*.35);
  stone*=1.-g2.y*.35;
  float wet=smoothstep(.45,.85,texture(uGrain,vec2(vP.x*.62,vP.y*.07)).x)*smoothstep(5.5,1.,abs(vP.y-3.));
  stone*=1.-wet*.32;
  stone=mix(stone,vec3(.10,.145,.075),smoothstep(.9,.05,vP.y+(g1.x-.5)*1.4)*.55*smoothstep(.2,.6,g2.x));

  // 刻痕裡的顏色
  float gloss=.05+wet*.10;
  if(carved>.01){
    float k=smoothstep(.02,.16,carved);
    float worn=smoothstep(.12,.5,g2.x+g1.x*.3);
    vec3 paint=H.b<1.5?vec3(1.25,.80,.26):H.b<2.5?vec3(1.15,.10,.05):vec3(.80,.80,.74);
    stone=mix(stone,mix(paint*.6,paint,worn),k*.94);
    if(H.b<1.5) gloss=mix(gloss,.55,k);
  }

  // 燈
  vec3 to=uLamp-p; float far2=dot(to,to); vec3 dir=to/sqrt(far2);
  float lit=1.;
  float reach=to.z>0.?min((1.62-h)/to.z,1.):1.;
  float jitter=fract(sin(dot(gl_FragCoord.xy+fract(uTime*7.)*37.,vec2(12.9898,78.233)))*43758.5453);
  if(reach>0.){
    for(int i=0;i<32;i++){
      // 靠近起點取密一點：石柱才凸出來一點點，太疏會整個跳過去
      float t=reach*pow((float(i)+jitter*.8+.3)/32.,2.);
      vec3 q=p+to*t;
      float gap=q.z-textureLod(uH,uvOf(q.xy),0.).r;
      lit=min(lit,(gap+.02)/(.016+t*.12));
    }
    lit=smoothstep(0.,1.,clamp(lit,0.,1.));
  }
  lit*=blockShade(p,to,.06);
  float lambert=max(dot(n,dir),0.);
  float fall=uFlame/(.32+far2);
  vec3 c=stone*WARM*lambert*lit*fall*3.1;
  c+=stone*WARM*fall*(.055+carved*.07)*ao;                          // 燈光在石室裡彈回來的
  vec3 view=normalize(uEye-p); vec3 half_=normalize(dir+view);
  c+=WARM*pow(max(dot(n,half_),0.),26.)*gloss*lit*fall*1.6*(carved>.01&&H.b<1.5?vec3(1.,.72,.3):vec3(1.));

  // 沒有燈的地方：上面漏下來的一點月光，和它自己眼睛的光
  c+=stone*MOON*(.030+.070*max(n.y*.8+.25,0.)+carved*.13)*ao*ao;
  c+=stone*gazeLight(p,n)*ao*1.55;
  c+=stone*WARM*uFlash*(.25+.75*max(n.y,0.))*ao*1.6;

  if(H.b>1.5) c+=vec3(.050,.006,.003)*smoothstep(.02,.16,carved)*step(H.b,2.5);   // 朱砂在冷光底下會死掉，補一點

  // 印：朱砂蓋在下聯的落款處
  if(uSeal>0.){
    vec2 s=(vP-uSealAt.xy)/uSealAt.z;
    if(all(lessThan(abs(s),vec2(.5)))){
      vec2 mark=texture(uSealTex,vec2(s.x+.5,.5-s.y)).rg;
      float ink=smoothstep(.3,.7,mark.r)*smoothstep(.16,.42,g2.x+.24);
      vec3 pigment=mix(vec3(.62,.035,.02),vec3(.80,.70,.52),smoothstep(.35,.65,mark.g));
      c=mix(c,pigment*(WARM*(lambert*lit*fall*2.6+fall*.12)+MOON*.16+vec3(uFlash)),ink*uSeal*.95);
    }
  }

  // 眼睛
  vec2 f=vec2(200.+vP.x/uHead.x*100.,(uHead.y-vP.y)/uHead.x*100.);
  for(int i=0;i<2;i++){
    float inside=smoothstep(.6,2.6,lens(f,uEyeA[i],uEyeB[i].xy));
    float r=length((f-uPupil[i].xy)*vec2(1.,1.));
    float rad=uPupil[i].z;
    float core=smoothstep(rad,rad-2.2,r);
    float ring=smoothstep(rad+3.4,rad+1.,r)*(1.-core);
    float dot_=smoothstep(3.4,1.6,r);
    c=mix(c,c*.35,inside*.8);
    c+=uGazeColor*uPupil[i].w*inside*(core*(1.55+.9*dot_)+ring*.25+.10);
    c+=uGazeColor*uPupil[i].w*.055*exp(-r*r/900.);       // 光暈漏到眼皮上
  }
  if(uTear.z>.01){
    float trail=smoothstep(4.5,1.5,abs(f.x-uTear.x-1.5*sin(f.y*.09)))*step(236.,f.y)*step(f.y,uTear.y);
    float bead=smoothstep(8.,5.,length((f-uTear.xy)*vec2(1.,.8)));
    float w=max(trail*.7,bead)*uTear.z;
    c=mix(c,c*.55+uGazeColor*.10*w,w);
    c+=(WARM*fall*lit*pow(max(dot(n,half_),0.),40.)*3.+vec3(.5,.8,.85)*.14*bead)*w;
  }

  // 打字的游標：一道還熱著的鑿痕
  if(uCaret.z>0.){
    vec2 s=(vP-uCaret.xy)/uCaret.z;
    float bar=smoothstep(.5,.4,abs(s.x))*smoothstep(.05,.02,abs(s.y));
    c+=vec3(1.,.62,.22)*bar*1.1*(.62+.38*sin(uTime*7.))+vec3(1.,.45,.12)*.05*exp(-dot(s,s)*3.);
  }
  o=vec4(finish(c),1);
}`;

export const FLOOR_VS = `${HEAD}
in vec2 aAt;
uniform vec4 uPatch;  // x0,z0,寬,深
uniform mat4 uVP;
out vec3 vP;
void main(){ vec2 q=uPatch.xy+aAt*uPatch.zw; vP=vec3(q.x,0.,q.y); gl_Position=uVP*vec4(vP,1); }`;

export const FLOOR_FS = `${HEAD}${LIGHT}
in vec3 vP; out vec4 o;
uniform sampler2D uGrain;
uniform vec4 uPool;     // 月光落在地上的位置與半徑
uniform vec2 uHead;
void main(){
  vec2 q=vP.xz;
  // 石板：往裡走一排一排
  float row=floor((q.y+.1)/.92); float x=q.x+.86*mod(row,2.)+.31*row; float col=floor(x/1.72);
  vec2 cell=vec2(x-col*1.72,q.y+.1-row*.92);
  vec4 g1=texture(uGrain,q*.29+.1), g2=texture(uGrain,q*.97);
  float joint=min(min(cell.x,1.72-cell.x),min(cell.y,.92-cell.y))+(g2.x-.5)*.02;
  float seam=smoothstep(.022,.004,joint)*.75;
  float id=fract(sin(dot(vec2(col,row),vec2(12.7,78.2)))*437.5);
  vec2 g=(g1.zw-.5)*.42+(g2.zw-.5)*.38;
  g+=vec2(id-.5,fract(id*7.)-.5)*.05;
  vec3 n=normalize(vec3(-g.x,1.,-g.y));
  vec3 stone=mix(vec3(.105,.118,.112),vec3(.245,.245,.222),clamp(id*.7+(g1.x-.5)*1.1+.2,0.,1.))*(.78+.44*g2.x);
  stone*=1.-seam*.8;
  stone*=1.-g2.y*.3;
  float split=smoothstep(.012,.0,abs(texture(uGrain,q*.11+.6).x-.52))*smoothstep(.45,.7,g1.x);
  stone*=1.-split*.55;
  // 磨亮的地方：大家都站在這裡丟
  float worn=smoothstep(2.1,.3,length((q-uPool.xz)*vec2(.8,1.3)));
  float gloss=mix(.16,.55,worn)*(1.-seam)*(.6+.8*g1.x);

  float hug=blockHug(vP,vec3(0,1,0));
  float wall=smoothstep(-.1,.75,q.y);                     // 牆腳與下巴底下
  wall*=mix(.12,1.,smoothstep(.9,1.75,length(q/vec2(.62,.78)/uHead.x)));
  vec3 to=uLamp-vP; float far2=dot(to,to); vec3 dir=to/sqrt(far2);
  float lit=blockShade(vP,to,.055);
  float fall=uFlame/(.32+far2);
  vec3 c=stone*WARM*max(dot(n,dir),0.)*lit*fall*3.1*mix(.35,1.,wall);
  c+=stone*WARM*fall*.10*hug*wall;
  vec3 view=normalize(uEye-vP);
  // 地面有點濕，倒映著燈與它的眼睛
  vec3 bounce=reflect(-view,normalize(mix(vec3(0,1,0),n,.38)));
  float toward=max(dot(bounce,dir),0.);
  c+=WARM*(pow(toward,90.)*1.8+pow(toward,14.)*.16)*gloss*fall*lit*2.2;
  for(int i=0;i<2;i++){ vec3 d=normalize(uGaze[i].xyz-vP); c+=uGazeColor*uGaze[i].w*pow(max(dot(bounce,d),0.),130.)*gloss*1.5; }

  float pool=smoothstep(1.,.15,length((q-uPool.xz)/vec2(uPool.w,uPool.w*.62)));
  float over=blockShade(vP,vec3(-.5,3.4,-.7),.10);
  c+=stone*MOON*(.030+pool*.55*over)*hug*mix(.35,1.,wall);
  c+=stone*gazeLight(vP,n)*.8*wall;
  c+=stone*WARM*uFlash*1.3*hug;
  o=vec4(finish(c),1);
}`;

export const BLOCK_VS = `${HEAD}
in vec3 aAt; in vec3 aNormal; in vec3 aKind;   // u, v, 0 平面 1 凸面
uniform mat4 uVP; uniform vec3 uAt; uniform vec4 uTurn;
out vec3 vP,vN,vKind,vLocal;
vec3 turn(vec3 v){ return v+2.*cross(uTurn.xyz,cross(uTurn.xyz,v)+uTurn.w*v); }
void main(){ vP=uAt+turn(aAt); vN=turn(aNormal); vKind=aKind; vLocal=aAt; gl_Position=uVP*vec4(vP,1); }`;

export const BLOCK_FS = `${HEAD}${LIGHT}
in vec3 vP,vN,vKind,vLocal; out vec4 o;
uniform sampler2D uGrain;
uniform vec4 uPool;
uniform float uPick;    // 滑鼠靠近時亮一點
float ggx(vec3 n, vec3 h, float r){ float a=r*r; float d=max(dot(n,h),0.); float k=d*d*(a*a-1.)+1.; return a*a/(3.14159*k*k); }
void main(){
  vec3 n=normalize(vN);
  vec4 g=texture(uGrain,vLocal.xz*1.3+vLocal.y), fine=texture(uGrain,vLocal.xz*4.1);
  float edge=abs(vKind.y); float dome=vKind.z;
  // 木頭：年輪順著月牙的長邊走
  float ring=texture(uGrain,vec2(vKind.x*.12+.3,vKind.y*.55+g.x*.05)).x;
  float line=.5+.5*sin((vKind.y*8.+ring*15.)*2.4);
  vec3 wood=mix(vec3(.62,.37,.16),vec3(.80,.55,.28),line*.7+fine.x*.3)*(.8+.4*g.x);
  // 朱漆：稜邊與最凸的地方被手磨掉，露出木頭
  float rub=smoothstep(.66,.93,edge+(g.x-.5)*.5)*.55+smoothstep(.62,.78,fine.x*.6+g.x*.55)*.5;
  vec3 lacquer=mix(vec3(.50,.022,.014),vec3(.26,.010,.008),g.x*.8);
  vec3 base=mix(lacquer,wood*.72,clamp(rub,0.,1.)*.62);
  float rough=mix(.26,.6,clamp(rub,0.,1.));
  if(dome<.5){
    float rim=smoothstep(.80,.90,edge+(g.x-.5)*.12);
    base=mix(wood,lacquer*.9,rim*.85); rough=.52;
  }
  n=normalize(n+vec3(fine.z-.5,0,fine.w-.5)*.22);

  vec3 view=normalize(uEye-vP);
  float ground=mix(.35,1.,smoothstep(0.,.22,vP.y+max(n.y,0.)*.2));
  vec3 to=uLamp-vP; float far2=dot(to,to); vec3 dir=to/sqrt(far2);
  float fall=uFlame/(.32+far2);
  vec3 c=base*WARM*(max(dot(n,dir),0.)*3.1+.16)*fall*ground;
  vec3 h=normalize(dir+view);
  c+=WARM*ggx(n,h,rough)*max(dot(n,dir),0.)*fall*.16;
  // 月光從上面來，不管燈在哪都看得出哪一面朝上
  float pool=smoothstep(1.15,.2,length((vP.xz-uPool.xz)/vec2(uPool.w,uPool.w*.7)));
  vec3 up=normalize(vec3(-.14,1.,-.1));
  c+=base*vec3(.62,.70,.74)*(max(dot(n,up),0.)*.85+.07)*mix(.25,1.,pool)*ground;
  c+=vec3(.55,.7,.75)*ggx(n,normalize(up+view),rough)*.028*pool;
  c+=base*gazeLight(vP,n)*2.;
  c+=uGazeColor*pow(1.-max(dot(n,view),0.),3.)*.10*ground;
  c+=base*WARM*uFlash*1.4;
  c+=base*uPick*.35+WARM*uPick*.10*pow(1.-max(dot(n,view),0.),2.);
  o=vec4(finish(c),1);
}`;

/** 火焰、燈座、光暈：正對螢幕的一張 */
export const LAMP_VS = `${HEAD}
in vec2 aAt;
uniform mat4 uVP; uniform vec3 uCenter; uniform vec2 uSize;
out vec2 vS;
void main(){ vS=aAt*2.-1.; gl_Position=uVP*vec4(uCenter+vec3(vS*uSize,0.),1); }`;

export const LAMP_FS = `${HEAD}${NOISE}
in vec2 vS; out vec4 o;
uniform float uTime,uFlame,uLean; uniform int uKind;
void main(){
  if(uKind==0){
    // 光暈（加色）
    float r=length(vS);
    float a=pow(max(1.-r,0.),2.6);
    float dust=.75+.5*fbm(vS*2.6+vec2(uTime*.05,-uTime*.09));
    o=vec4(vec3(1.,.5,.17)*a*.20*uFlame*dust+vec3(1.,.60,.26)*pow(max(1.-r*3.4,0.),2.)*.5*uFlame,0.);
    return;
  }
  vec2 p=vS;
  vec4 c=vec4(0);
  float live=smoothstep(.02,.3,uFlame);
  // 燈座：一只厚厚的陶碟，邊上捏出一個嘴
  vec2 b=(p-vec2(0.,-.50))/vec2(.50,.25);
  float bowl=max(length(b)-1.,(p.y+.50)*4.);
  float inBowl=smoothstep(.04,-.02,bowl);
  float foot=smoothstep(.02,-.02,max(abs(p.x)-.17,abs(p.y+.745)-.045));
  float round_=sqrt(max(1.-b.x*b.x,0.));
  vec3 clay=vec3(.30,.13,.055)*(.18+.5*round_*round_+.5*pow(max(round_,0.),8.))*(.8+.4*fbm(p*9.));
  clay+=vec3(1.,.5,.2)*.16*pow(max(1.-abs(p.y+.53)*9.,0.),2.)*live;
  c=vec4(clay*(.25+.85*uFlame),1.)*max(inBowl,foot);
  vec2 m=(p-vec2(0.,-.495))/vec2(.50,.075);
  float lip=smoothstep(1.04,.96,length(m));
  float oilIn=smoothstep(.86,.78,length(m));
  vec3 rim=vec3(.42,.19,.08)*(.35+.9*uFlame);
  vec3 oil=mix(vec3(.10,.035,.01),vec3(1.,.56,.18),exp(-m.x*m.x*5.-m.y*m.y*.6)*live);
  c=mix(c,vec4(mix(rim,oil,oilIn),1.),lip);
  // 火焰：底圓、尖端被風扯著走，外面一圈橘、裡面一團白熱
  float y=(p.y+.50)/(1.08*mix(.45,1.,min(uFlame,1.)));
  float sway=(fbm(vec2(p.y*1.5-uTime*1.7,uTime*.45))-.5)*.36*y*y+uLean*y*y*.5;
  float t=clamp(y,0.,1.);
  float w=.235*pow(t,.42)*pow(1.-t,.85)*1.75;
  float d=(abs(p.x-sway)-w);
  float body=smoothstep(.05,-.045,d)*smoothstep(.0,.05,y)*step(y,1.)*live;
  float core=smoothstep(-.02,-.13,d+.05*t)*smoothstep(1.,.35,t);
  vec3 fire=mix(vec3(1.,.42,.07),vec3(1.,.72,.26),smoothstep(.02,-.07,d));
  fire=mix(fire,vec3(1.,.95,.76),core);
  fire=mix(vec3(.20,.30,.80),fire,smoothstep(.02,.16,y));
  float wick=smoothstep(.028,.012,abs(p.x-sway*.4))*step(-.52,p.y)*step(p.y,-.36);
  c=mix(c,vec4(fire*1.05,1.),body*.95);
  c=mix(c,vec4(.08,.03,.015,1.),wick*(1.-body*.45));
  o=c;
}`;

/** 飄在空中的灰塵，與掉下來的石屑和沙 */
export const DUST_VS = `${HEAD}
in vec4 aAt;          // 位置與大小
in float aAlpha;      // 負的代表飄浮的灰塵
uniform mat4 uVP; uniform vec3 uLamp; uniform float uFlame,uTime,uDpr,uFlash;
uniform vec4 uBoxD;   // 灰塵飄在多大的範圍
uniform vec4 uGaze[2]; uniform vec3 uGazeColor;
out vec4 vC; out float vSolid;
void main(){
  vec3 p=aAt.xyz; vSolid=aAlpha<0.?.35:1.;   // 灰塵會透光，沙不會
  float a=aAlpha;
  if(aAlpha<0.){
    float s=-aAlpha*40.;
    p.x+=sin(uTime*.13+s)*.35+uTime*.02; p.y+=sin(uTime*.09+s*1.7)*.3+uTime*.035; p.z+=cos(uTime*.11+s)*.2;
    p.xy=mod(p.xy,uBoxD.zw)+uBoxD.xy;
    a=.5+.5*sin(uTime*.7+s*3.);
  }
  vec3 d=uLamp-p; float light=uFlame/(.18+dot(d,d));
  vec3 g=vec3(0); for(int i=0;i<2;i++){ vec3 e=uGaze[i].xyz-p; g+=uGazeColor*uGaze[i].w*.05/(.05+dot(e,e)); }
  float shade=.65+.7*fract(sin(dot(aAt.xz,vec2(91.7,37.3)))*4375.);        // 每粒沙深淺不一
  vec3 dusty=vec3(1.,.62,.3)*light*.30+vec3(.042,.052,.056);
  vec3 sand=(vec3(.95,.72,.44)*min(light,1.3)*.8+vec3(.33,.31,.25))*shade;
  vC=vec4((aAlpha<0.?dusty:sand)+g+vec3(1.,.7,.4)*uFlash*.4,a);
  gl_Position=uVP*vec4(p,1);
  gl_PointSize=clamp(aAt.w*uDpr*8./gl_Position.w,1.,40.);
}`;
export const DUST_FS = `${HEAD}
in vec4 vC; in float vSolid; out vec4 o;
void main(){ float r=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,mix(.15,.6,step(.5,vSolid)),r)*vC.a; o=vec4(vC.rgb*a,a*vSolid); }`;
