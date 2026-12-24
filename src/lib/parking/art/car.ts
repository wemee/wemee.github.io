/** 從正上方看下去的車。車頭朝下，原點在車頭正中央、車身往上長；寬 1，長約 2.25 */
import type { Ctx } from './letters';

export const CAR_LENGTH = 2.3;

const INK = '#1c1a2b';

const mirrored = (g: Ctx, draw: () => void) => {
  draw();
  g.save();
  g.scale(-1, 1);
  draw();
  g.restore();
};

const trace = (g: Ctx, d: string) => new Path2D(d);

export function drawCar(g: Ctx, width: number) {
  g.save();
  g.scale(width, width);
  const fill = (d: string, style: string | CanvasGradient) => { g.fillStyle = style; g.fill(trace(g, d)); };
  const line = (d: string, style: string, w: number) => { g.strokeStyle = style; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(trace(g, d)); };

  // 輪胎露一點出來
  mirrored(g, () => {
    g.fillStyle = '#17151f';
    g.beginPath(); g.roundRect(0.425, -0.56, 0.055, 0.29, 0.02); g.fill();
    g.beginPath(); g.roundRect(0.425, -1.92, 0.055, 0.29, 0.02); g.fill();
  });

  const body = 'M0 0C.17 0 .33-.018 .405-.07C.452-.104 .468-.17 .472-.26L.474-.62C.474-.86 .462-1.1 .462-1.34L.468-1.84C.468-2.02 .455-2.15 .425-2.205C.385-2.27 .2-2.29 0-2.29C-.2-2.29-.385-2.27-.425-2.205C-.455-2.15-.468-2.02-.468-1.84L-.462-1.34C-.462-1.1-.474-.86-.474-.62L-.472-.26C-.468-.17-.452-.104-.405-.07C-.33-.018-.17 0 0 0Z';
  const side = g.createLinearGradient(-0.474, 0, 0.474, 0);
  side.addColorStop(0, '#d99a00');
  side.addColorStop(0.07, '#f3b30c');
  side.addColorStop(0.2, '#ffc61a');
  side.addColorStop(0.5, '#ffd550');
  side.addColorStop(0.8, '#ffc61a');
  side.addColorStop(0.93, '#eeac06');
  side.addColorStop(1, '#c98c00');
  fill(body, side);

  // 引擎蓋：兩道隆起，中間微凹，前緣往下收
  const nose = g.createLinearGradient(0, 0, 0, -0.2);
  nose.addColorStop(0, 'rgba(150,98,0,.62)');
  nose.addColorStop(0.35, 'rgba(180,120,0,.22)');
  nose.addColorStop(1, 'rgba(180,120,0,0)');
  fill('M0 0C.17 0 .33-.018 .405-.07C.452-.104 .468-.17 .472-.26L-.472-.26C-.468-.17-.452-.104-.405-.07C-.33-.018-.17 0 0 0Z', nose);
  mirrored(g, () => {
    fill('M.17-.1C.2-.3 .235-.5 .25-.735L.3-.72C.31-.5 .275-.27 .235-.085Z', 'rgba(255,240,190,.55)');
    line('M.165-.1C.19-.3 .222-.5 .236-.735', 'rgba(168,110,0,.5)', 0.006);
    // 引擎蓋縫
    line('M.335-.085C.375-.2 .4-.42 .405-.7', 'rgba(110,70,0,.75)', 0.007);
  });
  line('M-.335-.085C-.2-.062 .2-.062 .335-.085', 'rgba(110,70,0,.75)', 0.007);

  // 水箱罩與牌照架
  fill('M-.22-.004C-.12 .002 .12 .002 .22-.004L.205-.036C.1-.03-.1-.03-.205-.036Z', INK);
  // 頭燈
  mirrored(g, () => {
    fill('M.25-.018C.33-.026 .4-.05 .432-.1C.45-.13 .456-.16 .458-.2C.42-.185 .38-.15 .345-.125C.31-.1 .275-.082 .245-.076Z', '#2a2838');
    fill('M.265-.03C.33-.038 .39-.06 .42-.1C.437-.124 .444-.145 .447-.172C.415-.158 .385-.135 .352-.112C.32-.09 .29-.075 .262-.07Z', '#fff7d6');
    fill('M.29-.04C.33-.045 .37-.058 .395-.082C.37-.082 .335-.072 .295-.062Z', '#fff');
  });

  // 玻璃：前擋、車頂、後擋、側窗
  const glass = g.createLinearGradient(0, -0.72, 0, -1.02);
  glass.addColorStop(0, '#2b2940');
  glass.addColorStop(1, '#15131f');
  fill('M-.4-.72C-.25-.655 .25-.655 .4-.72C.385-.82 .355-.93 .33-1.03C.2-1.075-.2-1.075-.33-1.03C-.355-.93-.385-.82-.4-.72Z', glass);
  fill('M-.18-.69L-.02-.684L-.13-1.052L-.26-1.042Z', 'rgba(255,255,255,.13)');
  fill('M.02-.684L.06-.684L-.05-1.056L-.09-1.055Z', 'rgba(255,255,255,.13)');
  mirrored(g, () => {
    fill('M.418-.76C.43-.98 .43-1.42 .42-1.72C.4-1.76 .375-1.74 .362-1.7C.372-1.45 .372-1.22 .35-1.03Z', '#211f30');
    line('M.372-1.33L.428-1.33', '#f3b30c', 0.018);
    // 後照鏡
    fill('M.44-.8C.48-.815 .545-.81 .556-.775C.56-.74 .52-.715 .46-.722Z', '#e2a406');
    fill('M.462-.733C.51-.728 .545-.74 .552-.76L.548-.742C.535-.718 .5-.713 .462-.72Z', INK);
    // 門縫與門把
    line('M.468-.74C.462-1 .456-1.2 .456-1.33C.456-1.5 .46-1.66 .455-1.8', 'rgba(110,70,0,.55)', 0.006);
    // 雨刷
  });
  line('M-.3-.69L-.02-.735', '#0c0b12', 0.012);
  line('M.02-.683L.29-.725', '#0c0b12', 0.012);

  const roof = g.createLinearGradient(-0.36, 0, 0.36, 0);
  roof.addColorStop(0, '#e6a507');
  roof.addColorStop(0.25, '#ffcc33');
  roof.addColorStop(0.5, '#ffe07a');
  roof.addColorStop(0.75, '#ffcc33');
  roof.addColorStop(1, '#e0a004');
  fill('M-.33-1.03C-.2-1.075 .2-1.075 .33-1.03C.352-1.22 .354-1.45 .345-1.68C.2-1.72-.2-1.72-.345-1.68C-.354-1.45-.352-1.22-.33-1.03Z', roof);
  fill('M-.33-1.72C-.2-1.755 .2-1.755 .33-1.72C.345-1.8 .36-1.87 .37-1.93C.2-1.975-.2-1.975-.37-1.93C-.36-1.87-.345-1.8-.33-1.72Z', '#211f30');
  for (let i = 0; i < 5; i++) line(`M${-0.33 - i * 0.007}-${1.765 + i * 0.035}C-.2-${1.8 + i * 0.035} .2-${1.8 + i * 0.035} ${0.33 + i * 0.007}-${1.765 + i * 0.035}`, 'rgba(255,190,60,.16)', 0.005);
  fill('M-.018-1.64L.018-1.64L.01-1.72L-.01-1.72Z', INK);

  // 後車廂與尾燈
  line('M-.37-1.95C-.36-2.05-.34-2.18-.32-2.22M.37-1.95C.36-2.05 .34-2.18 .32-2.22', 'rgba(110,70,0,.6)', 0.007);
  mirrored(g, () => fill('M.24-2.28C.33-2.272 .39-2.26 .422-2.21C.44-2.18 .45-2.14 .456-2.08C.42-2.12 .39-2.18 .345-2.21C.31-2.232 .27-2.238 .238-2.24Z', '#e2321f'));
  g.restore();
}

/** 車底的影子：晴天正午偏一點 */
export function drawCarShadow(g: Ctx, width: number, blur: number) {
  g.save();
  // 只留影子：本體畫在畫面外面
  g.shadowColor = 'rgba(8,6,14,.72)';
  g.shadowBlur = blur;
  g.shadowOffsetX = 10000 + width * 0.02;
  g.shadowOffsetY = width * 0.03;
  g.fillStyle = '#000';
  g.beginPath();
  g.roundRect(-10000 - width * 0.47, -width * 2.28, width * 0.94, width * 2.28, width * 0.1);
  g.fill();
  g.restore();
}
