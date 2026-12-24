/**
 * 站上每一份字體子集：從哪一套字切、授權檔放哪、要收哪些字。
 *
 * 字一律從原始碼抓，不手抄：能匯入資料就匯入，不能的用 pick() 從頁面挑。pick() 挑不到東西會丟錯，
 * 所以頁面改寫到規則失效時會知道。抓的範圍寧可大一點，多幾個字才幾百 bytes，少一個字就會混進系統字體。
 *
 * 改完文案 `npm run fonts` 重切；忘了的話 src/lib/fonts.test.ts 會說缺哪幾個字。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { ROOMS } from '@/components/home/rooms';
import { DOORS, workById, works } from '@/data/works';
import { SHOUT_TEXT } from '@/lib/digits/words';
import { SWITCHES } from '@/lib/games/phaser/games/demo/switches';
import { THEMES } from '@/lib/games/pachinko/draw/theme';
import { TRIOS } from '@/lib/home/trios';
import { PLACES } from '@/lib/rf/map/places';
import { RESULTS } from '@/lib/oracle/mind';
import { BRAND_IDS, CARD_BRANDS } from '@/lib/testdata/creditCard';
import { NAMES, NASTY_NAMES } from '@/lib/testdata/people';
import { REGION_NAMES } from '@/lib/testdata/twId';

export interface Source {
  url: string;
  /** 確認抓到的和上次是同一版：版本不同，字會長得不一樣 */
  sha256: string;
  /** 網址是 zip 時，要裡面的哪一個 */
  member?: string;
}

const google = (path: string, sha256: string): Source => ({ url: `https://fonts.gstatic.com/s/${path}.ttf`, sha256 });
const github = (commit: string, path: string, sha256: string): Source => ({ url: `https://raw.githubusercontent.com/google/fonts/${commit}/ofl/${path}`, sha256 });

/** 來源字體不進 repo，第一次用到才下載。除了全字庫，都是 Google Fonts 上的，全部是 SIL OFL 1.1 */
export const SOURCES = {
  huninn: google('huninn/v9/OpNNnoINg9bQ4xkpjg', '2f361b882f45d5ecf1162b1726d4fd1148821368f25e63934bf989bf57cf0225'),
  iansui: google('iansui/v14/w8gbH2UoTuUp5bOajQ', '8b5f6441200e79cb66f5d8d5d0c8e6e0d3b745f87392188c0167347fc72cc0aa'),
  yujiBoku: google('yujiboku/v9/P5sAzZybeNzXsA9xj1FkjQ', '17877c1caac5c50fadc16aa96318c3ec6b747ff9640278bb7ca3a40e675e586d'),
  dela: google('delagothicone/v19/hESp6XxvMDRA-2eD0lXpDa6QkBAGRQ', 'e0aafdb03049609bf3a9cffd339449198d3b5432dcb722ad59e3a0ad59ce0d2b'),
  rocknroll: google('rocknrollone/v17/kmK7ZqspGAfCeUiW6FFlmEC9guU', '59fa658021ac3a7e02b050c9c58dc0507add25a31e4e5699f40eb72d22925bce'),
  lubrifont: google('wdxllubrifonttc/v7/nKKN-H4mPq1yJurnWXfJE8svQHonWc_-', '08ac77cef26e2b7e15c691c8512359277bccaea20001f72b01d339412e780d4b'),
  wenkaiBold: google('lxgwwenkaitc/v11/w8gAH20td8wNsI3f40DmtXZb4_M2Avkp', '92a4378a954f8f0dcda665415a2be35026ca51e613ea012ee11bed439dbb2038'),
  chocolate: google('chocolateclassicalsans/v17/nuFqD-PLTZX4XIgT-P2ToCDudWHHflqUpTpfjWdDPA', 'a11038037ce77c8b238fdac17dfc85da43fa594ee4e81904f09968a4d39a4c64'),
  notoBlack: google('notosanstc/v40/-nFuOG829Oofr2wohFbTp9ifNAn722rq0MXz7wm1_Co', 'be5212f485e78febd893acdd720573a086f9f2d53c8ecdf1b7664322d1e93e6e'),
  serifBlack: google('notoseriftc/v37/XLYzIZb5bJNDGYxLBibeHZ0BnHwmuanx8cUaGX_zN-pD', '5185750b53ce65f815389d38b3d2b6b575ac33b6925b75026f38e56ba16864f6'),
  serif: github('8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5', 'notoseriftc/NotoSerifTC%5Bwght%5D.ttf', '0077e18f57c6908f4a000969880940bdb0dad057c0e8d98b49dc364c3d1b09c6'),
  jetbrains: github('5b2a790a0441798066e4271b1052c4aa2237eeee', 'jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf', '48715a42ec242c21e9f02692891e147d022299a52e48d5e413e1a942193ffeda'),
  barlow: google('barlowcondensed/v13/HTxwL3I-JCGChYJ8VI-L6OO_au7B47b1_3E', '73bc9e17231e9073780d3c81574c7253cecd5645c93544df1a935054b39a364f'),
  shoulders: google('bigshoulders/v4/qFdk35CPh40oITJ69S3GFqy5-BQAcbz7z7beObrv_PytqyTi33thrko9yOT9AA', '9876f7710b0672f5283d617395e687b59d6f5ad52c9fb21f61dfa2728af6ca33'),
  lilita: google('lilitaone/v17/i7dPIFZ9Zz-WBtRtedDbUEY', '26ad0d77404141ff7af714353cdf23c980841829dd270fc26e6c2dfcf654bd6d'),
  twKai: { url: 'https://www.cns11643.gov.tw/opendata/Fonts_Kai.zip', member: 'TW-Kai-98_1.ttf', sha256: 'd5e8d7d8743c5cf816bdeb393a443f65105a8130266a04c19560e1d3401b28f0' },
} satisfies Record<string, Source>;

export interface Font {
  out: string;
  from: keyof typeof SOURCES;
  licence: string;
  /** 要收的字。多出來的空白、換行不要緊 */
  text: () => string;
  /** 來源字體有就收、沒有就算了的字，測試不查 */
  maybe?: () => string;
  /** 變數字體只留用得到的粗細 */
  wght?: string;
  /** 要留的 OpenType 功能，預設一個都不留 */
  features?: string;
  /** 這份字體的 unicode-range 寫在哪個 CSS，重切時一起更新 */
  rangeIn?: string;
}

/* ---------- 抓字 ---------- */

const read = (path: string) => readFileSync(path, 'utf8');

/** 檔案或資料夾（只看那一層）的程式碼，拿掉註解、CSS、測試，剩下的中文就是會出現在畫面上的字 */
function code(...paths: string[]): string {
  return paths
    .flatMap((p) => (/\.\w+$/.test(p) ? p : readdirSync(p).filter((f) => /\.(ts|tsx|astro)$/.test(f) && !/\.test\./.test(f)).map((f) => `${p}/${f}`)))
    .map((p) => read(p).replace(/<style\b[\s\S]*?<\/style>|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '').replace(/(^|\s)\/\/.*$/gm, ''))
    .join('\n');
}

/** 每一條規則挑到的東西（括號裡的）接起來；有一條什麼都沒挑到就丟錯 */
function pick(path: string, ...rules: RegExp[]): string {
  const text = code(path);
  return rules
    .map((rule) => {
      const found = [...text.matchAll(rule)].map((m) => m.slice(1).join(''));
      if (!found.join('').trim()) throw new Error(`字體：${path} 裡找不到 ${rule}，頁面改寫過的話要改 scripts/fonts/table.ts`);
      return found.join('').replace(/<[^>]*>/g, '');
    })
    .join('');
}

/** 只留中文、全形標點、符號，程式碼裡的英數字不算 */
const han = (text: string) => text.replace(/[\x00-\x7f]/g, '');

/** CSS 裡 unicode-range 寫的每一個字 */
export function rangeOf(css: string, file: string): string {
  const face = read(css).match(/@font-face\s*\{[^}]*\}/g)?.find((f) => f.includes(file));
  const range = face?.match(/unicode-range:([^;}]*)/)?.[1];
  if (!range) throw new Error(`字體：${css} 裡找不到 ${file} 的 unicode-range`);
  return [...range.matchAll(/U\+([\da-f]+)(?:-([\da-f]+))?/gi)]
    .flatMap(([, a, b = a]) => Array.from({ length: parseInt(b!, 16) - parseInt(a!, 16) + 1 }, (_, i) => String.fromCodePoint(parseInt(a!, 16) + i)))
    .join('');
}

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const DIGITS = '0123456789';
const title = (id: string) => workById(id)!.title;

const home = 'src/components/home';
const juice = 'src/lib/games/phaser/games/demo';
const articles = () => readdirSync('src/content/blog').filter((f) => f.endsWith('.md')).map((f) => /^title:(.*)$/m.exec(read(`src/content/blog/${f}`))![1]).join('');
/** 首屏：開場的字、牆後的門牌、樓下那行大字 */
const homeFirst = () => `${DIGITS} ${han(code(`${home}/Opening.astro`, 'src/lib/home/stage.ts'))}${TRIOS.flat().map((t) => title(t.id)).join('')}${han(pick(`${home}/Rooms.astro`, /<h2[^>]*>(.*?)<\/h2>/g))}`;
/** 一套門牌字：用它的那幾戶的名字，加上拿它在房間裡畫字的那幾間的程式 */
const doorplates = (face: string, family: string) => ROOMS.filter((r) => r.face === face).map((r) => title(r.id)).join('')
  + readdirSync(`${home}/rooms`).filter((f) => read(`${home}/rooms/${f}`).includes(family)).map((f) => han(code(`${home}/rooms/${f}`))).join('');

/** 使用者自己打、常常寫在停車場地上的字。這份不在原始碼裡，只能列 */
const ON_THE_GROUND = '樓層區號柱車位格地下室頂平面前後左右上中下旁邊對面門口路巷弄街段橋樹燈桿電線梯手扶入出收費亭停場機汽身障婦幼親子充電藍綠紅黃橘橙紫粉白黑灰棕咖啡金銀東西南北第一二三四五六七八九十百千根個棟館廳超商全聯家樂福便利店加油站學校醫院公園捷運高鐵火車廟市靠近最裡外側轉角牆週日一二三四五六昨今天，。、？！：；（）「」｜…';

/* ---------- 每一份 ---------- */

export const FONTS: Font[] = [
  /* 外殼 */
  {
    out: 'public/fonts/huninn-shell.woff2', from: 'huninn', licence: 'public/fonts/OFL.txt', rangeIn: 'src/styles/shell.css',
    text: () => DIGITS + DOORS.map((d) => d.label).join('')
      + pick('src/components/shell/Bar.astro', /class="home"[^>]*>([^<]+)</g, /<span>([^<{]+)<\/span><kbd>/g)
      + pick('src/pages/about.astro', /<b>(.)<\/b>/g)
      + pick('src/components/shell/Search.astro', /\.label \?\? '([^']+)'/g)
      + pick('src/components/shell/NextDoors.astro', /<h2[^>]*>([^<]+)</g)
      + han(pick('src/components/comments/Comments.tsx', /const count = (.*);/g, /<h2[^>]*>([^<{]+)/g))
      // 還沒有圖的作品，門縫裡寫它的第一個字
      + works.filter((w) => !existsSync(`public/works/${w.id}.webp`)).map((w) => [...w.title][0]).join(''),
  },

  /* 首頁 */
  { out: 'public/works/home/home-round-1.woff2', from: 'huninn', licence: 'public/works/home/OFL.txt', rangeIn: `${home}/fonts.css`, text: homeFirst },
  {
    out: 'public/works/home/home-round-2.woff2', from: 'huninn', licence: 'public/works/home/OFL.txt', rangeIn: `${home}/fonts.css`,
    text: () => {
      const first = new Set(homeFirst());
      const all = ASCII + works.map((w) => w.title).join('') + DOORS.map((d) => d.label + d.hint).join('') + articles()
        + han(code(home, `${home}/rooms`, 'src/lib/home', 'src/pages/index.astro'));
      return [...all].filter((c) => !first.has(c)).join('');
    },
  },
  {
    out: 'public/works/home/home-black.woff2', from: 'notoBlack', licence: 'public/works/home/OFL.txt',
    text: () => `${DIGITS}%${doorplates('black', 'Home Black')}${han(code('src/lib/home/turncoat.ts'))}`,
  },
  {
    // 貓的鏡框上刻的倍數也用它
    out: 'public/works/home/home-hand.woff2', from: 'iansui', licence: 'public/works/home/OFL.txt',
    text: () => doorplates('hand', 'Home Hand') + pick('src/lib/math/calculus/lessons/slope-tangent.draw.ts', /const LABELS = \['(.*)'\];/g).replace(/[', ]/g, ''),
  },
  { out: 'public/works/home/home-map.woff2', from: 'chocolate', licence: 'public/works/home/OFL.txt', text: () => Object.values(PLACES).map((p) => p.name).join('') },
  { out: 'public/works/home/home-brush.woff2', from: 'yujiBoku', licence: 'public/works/home/OFL.txt', text: () => doorplates('brush', 'Home Brush') },
  { out: 'public/works/home/home-serif.woff2', from: 'serifBlack', licence: 'public/works/home/OFL.txt', text: () => DIGITS + doorplates('serif', 'Home Serif') },
  { out: 'public/works/home/home-fat.woff2', from: 'dela', licence: 'public/works/home/OFL.txt', text: () => doorplates('fat', 'Home Fat') },

  /* 學、讀 */
  { out: 'public/fonts/noto-black-learn.woff2', from: 'notoBlack', licence: 'public/fonts/noto-OFL.txt', text: () => pick('src/pages/learn/index.astro', /area: 'lab', name: '([^']+)'/g) },
  {
    out: 'public/fonts/jetbrains-mono.woff2', from: 'jetbrains', licence: 'public/fonts/OFL-jetbrains-mono.txt', features: 'calt,ccmp,frac,locl,mark', wght: '400:800',
    text: () => ASCII, maybe: () => rangeOf('src/styles/themes/lab.css', 'jetbrains-mono.woff2'),
  },
  {
    out: 'public/fonts/noto-serif-tc-marks.woff2', from: 'serif', licence: 'public/fonts/noto-serif-tc-OFL.txt', features: 'ccmp,chws,halt,kern,liga,locl,palt,vchw,vert,vhal,vpal,vrt2',
    text: () => rangeOf('src/styles/themes/read.css', 'noto-serif-tc-marks.woff2'),
  },

  /* 玩 */
  {
    // 特粗的只給三台的名字、數字和 V
    out: 'public/fonts/pachinko.woff2', from: 'dela', licence: 'public/fonts/pachinko-OFL.txt', features: '*',
    text: () => `${ASCII}−？${Object.values(THEMES).map((t) => t.title).join('')}`,
  },
  {
    out: 'public/fonts/pachinko-small.woff2', from: 'rocknroll', licence: 'public/fonts/pachinko-OFL.txt',
    text: () => ASCII + han(code('src/lib/games/pachinko/draw', 'src/lib/games/pachinko/show.ts')
      // 幕後的劇本是用系統字印的
      .replace(/cue: ('[^']*'|`[^`]*`)/g, '').replace(/^\s*(plain|rush): .*$/gm, ''))
      + han(pick('src/lib/games/pachinko/stage.ts', /\bword\([^`\n]*`([^`]*)`/g, /text: (.*)/g, /see\.firstElementChild!\.textContent = (.*);/g)
      + pick('src/lib/games/pachinko/paper.ts', /const stamp = (.*);/g)
      + pick('src/pages/game/pachinko.astro', /class="pk-see"[^>]*><span>([^<]+)</g, /<h2[^>]*>(.*?)<\/h2>/g)),
  },
  {
    out: 'public/fonts/dela-juice.woff2', from: 'dela', licence: 'public/fonts/dela-OFL.txt',
    text: () => `${DIGITS}+%` + han(code(`${juice}/view.ts`, `${juice}/art.ts`)
      + pick(`${juice}/core.ts`, /export function fullness(.*?\n)\}/gs)
      + pick('src/pages/game/phaser-demo/index.astro', /<h1>([^<]+)</g, /<h2>([^<]+)</g, /<span id="claim">(.*?)<\/span><\/p>/g)
      + pick('src/pages/game/phaser-demo/_page.ts', /\bsay\((.*)\);/g)),
  },
  {
    out: 'public/fonts/noto-black-juice.woff2', from: 'notoBlack', licence: 'public/fonts/noto-OFL.txt',
    // 開關的名字，和左上角那塊牌子會寫的：說明的標題、提示的標題
    text: () => SWITCHES.map((s) => s.name).join('') + han(pick(`${juice}/view.ts`, /'([^']+)', \{ fontFamily: '"Juice Black"'/g)
      + pick('src/pages/game/phaser-demo/index.astro', /<b(?: class="strip-name")?>([^<{]+)</g, /<h2>([^<]+)</g)
      + pick('src/pages/game/phaser-demo/_page.ts', /\b(?:tell|interject)\('([^']+)'/g, /\bdoubt\((?:\[.*?\]|.*?'\)), '([^']+)'/g, /^\s*\w+: \['([^']+)', `/gm, /master\.querySelector\('b'\)!\.textContent = (.*);/g)),
  },
  {
    out: 'public/fonts/tetris-label.woff2', from: 'lubrifont', licence: 'public/fonts/OFL-tetris.txt',
    text: () => ASCII + han(code('src/lib/games/tetris', 'src/pages/game/tetris.astro')),
  },
  {
    out: 'public/fonts/tetris-poster.woff2', from: 'dela', licence: 'public/fonts/OFL-tetris.txt', features: 'kern',
    text: () => `${DIGITS},!${han(code('src/lib/games/tetris/game.ts', 'src/lib/games/tetris/poster.ts', 'src/lib/games/tetris/proof.ts'))}`,
  },
  {
    out: 'src/components/games/snake/sign.woff2', from: 'lubrifont', licence: 'src/components/games/snake/OFL.txt', features: '*',
    text: () => ASCII + han(code('src/lib/games/snake/play.ts', 'src/pages/game/snake/index.astro')),
  },
  {
    // 內文是宋體，不算
    out: 'public/fonts/warfront-brush.woff2', from: 'yujiBoku', licence: 'public/fonts/warfront-brush-OFL.txt', features: 'vert',
    text: () => './abcdefghijklmnopqrstuvwxyz ' + han(code('src/lib/games/warfront/game.ts', 'src/lib/games/warfront/view')
      + code('src/lib/games/warfront/talk.ts').split('export interface Review')[0] + pick('src/lib/games/warfront/talk.ts', /\bverdict: (.*),$/gm))
      + han(code('src/pages/game/warfront/index.astro').replace(/<dd>[\s\S]*?<\/dd>|<p>[\s\S]*?<\/p>|\b(title|description|label|aria-label)=("[^"]*"|\{`[^`]*`\})|label: '[^']*'/g, '')),
  },
  { out: 'public/fonts/yard-digits.woff2', from: 'shoulders', licence: 'public/fonts/OFL-yard.txt', features: 'kern', text: () => `${DIGITS}.` },
  {
    out: 'public/fonts/yard-gothic.woff2', from: 'notoBlack', licence: 'public/fonts/OFL-yard.txt', features: 'kern,palt',
    // 取整的括號這套沒有；它只在內文，內文是系統字體
    text: () => ASCII + han(code('src/lib/games/collision', 'src/pages/game/collision/index.astro')).replace(/[⌈⌉]/g, ''),
  },
  {
    out: 'public/fonts/oracle-kai.woff2', from: 'wenkaiBold', licence: 'public/fonts/oracle-kai-OFL.txt',
    text: () => `${DIGITS}.%${Object.values(RESULTS).map((r) => r.mark + r.name).join('')}` + han(
      // 橫批都是四個字；印章上的「允」在 scene.ts
      pick('src/lib/oracle/mind.ts', /'([一-龥]{4})'/g)
      + pick('src/lib/oracle/scene.ts', /fillText\('([^']+)'/g)
      + pick('src/lib/oracle/stage.ts', /DEMO = (\[.*?\])/g, /PLACEHOLDER = '(.*?)'/g, /granted \? '([^']+)' : r\.name/g)
      + pick('src/pages/oracle.astro', /<button id="fresh"[^>]*>([^<]+)</g, /<button id="toss"[^>]*><span>([^<]+)</g)
      + pick('src/components/face/OracleUnder.astro', /mark: '(.)'/g, /<h[12][^>]*>(.*?)<\/h/g, /<p class="big"><span>([^<]+)</g, /<p class="act">(.*?)<\/p>/g, /class="more"[^>]*>([^<]+)</g)
      + pick('src/lib/oracle/under.ts', /for \(const \[n, text, name\] of (.*)\) \{/g)),
  },

  /* 用 */
  { out: 'public/fonts/noto-black-tools.woff2', from: 'notoBlack', licence: 'public/fonts/noto-OFL.txt', rangeIn: 'src/components/tools/wall/wall.css', text: () => pick('src/pages/tools/index.astro', /<h1>([^<]+)</g) },
  {
    out: 'public/fonts/noto-black-id-photo.woff2', from: 'notoBlack', licence: 'public/fonts/noto-OFL.txt', features: 'kern',
    text: () => ASCII + han(code('src/components/tools/IDPhoto', 'src/lib/idphoto/specs.ts', 'src/lib/idphoto/check.ts', 'src/lib/idphoto/sheet.ts')),
  },
  { out: 'public/fonts/barlow-condensed-size.woff2', from: 'barlow', licence: 'public/fonts/barlow-OFL.txt', features: '*', text: () => `${DIGITS} %,-.<>~×BKMG` },
  { out: 'public/fonts/road-barlow.woff2', from: 'barlow', licence: 'public/fonts/road-barlow-OFL.txt', features: 'kern', text: () => `${ASCII}±×–` },
  {
    out: 'public/fonts/noto-black-parking.woff2', from: 'notoBlack', licence: 'public/fonts/noto-OFL.txt',
    text: () => ON_THE_GROUND + han(code('src/pages/tools/parking/_app.ts', 'src/pages/tools/parking/_map.ts', 'src/pages/tools/parking/_plate.ts', 'src/pages/tools/parking/_spray.ts', 'src/lib/parking', 'src/lib/parking/art')
      + pick('src/pages/tools/parking/index.astro', /(<div class="lot".*?)slot="about"/gs)),
  },
  { out: 'public/fonts/fat-digits.woff2', from: 'lilita', licence: 'public/fonts/fat-digits-OFL.txt', text: () => `${DIGITS}:+` },
  {
    out: 'public/fonts/noto-black-pikmin.woff2', from: 'notoBlack', licence: 'public/fonts/noto-OFL.txt', features: 'kern',
    text: () => pick('src/pages/tools/pikmin-t3/index.astro', /class="pk-headline">(.*?)<\/p>/g, /class="pk-more">([^<]+)</g, /class="pk-plant">([^<]+)</g)
      + pick('src/pages/tools/pikmin-t3/_app.ts', /setText\(big, '([^']+)'\)/g, /setText\(plantKey, .* \? '([^']+)' : '([^']+)'\)/g),
  },
  { out: 'src/pages/tools/digit-recognition/_shout.woff2', from: 'notoBlack', licence: 'public/fonts/noto-OFL.txt', features: 'halt,kern,locl,palt,vert,vhal,vpal,vrt2', text: () => ` ${SHOUT_TEXT}` },
  {
    out: 'public/fonts/tw-kai-form.woff2', from: 'twKai', licence: 'public/fonts/tw-kai-OFL.txt',
    // 𠮷 是故意拿來弄壞表單的字，正楷體沒有
    text: () => ASCII + [...NAMES, ...NASTY_NAMES].map(([n]) => n).join('').replace('𠮷', '') + Object.values(REGION_NAMES).join('') + BRAND_IDS.map((b) => CARD_BRANDS[b].label).join('')
      + pick('src/lib/testdata/batch.ts', /label: '([^']+)'/g)
      + pick('src/lib/testdata/creditCard.ts', /label: '([^']+)'/g, /\?\? '([^']+)'/g)
      + han(code('src/pages/tools/test-data/_wishes.ts'))
      + han(code('src/pages/tools/test-data/_Application.tsx', 'src/pages/tools/test-data/_Stub.tsx').replace(/note = [^;]*;|say\([^\n]*|aria-label=[^\n]*/g, '')),
  },
];
