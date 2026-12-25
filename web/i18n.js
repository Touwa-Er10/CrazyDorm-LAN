'use strict';
// 多语言。中文原文就是键：tr('出 {0} 张', 2) 在 web/lang/<语言>.js 里找译文，找不到就显示中文。
// 加一种语言：照着 web/lang/en.js 翻一份，再到 LANGS 里加一行。改中文原文时，各语言文件里的键要一起改。
const LANGS = [['zh', '简体中文'], ['zh-Hant', '繁體中文'], ['en', 'English'], ['ja', '日本語'], ['ko', '한국어'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['ru', 'Русский']];

/** 先看地址里带的和选过的，再看手机的语言；都对不上就用英文 */
const LANG = (() => {
  const known = c => LANGS.some(l => l[0] === c);
  let saved = new URLSearchParams(location.search).get('lang');
  try {
    if (known(saved)) localStorage.setItem('lang', saved);
    else saved = localStorage.getItem('lang');
  } catch { /* 无痕模式存不了，不影响玩 */ }
  if (known(saved)) return saved;
  for (const tag of navigator.languages || [navigator.language]) {
    if (/^zh/i.test(tag)) return /hant|tw|hk|mo/i.test(tag) ? 'zh-Hant' : 'zh';
    const c = tag.slice(0, 2).toLowerCase();
    if (known(c)) return c;
  }
  return 'en';
})();
document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : LANG;

let WORDS = {};
/** 语言文件用它交出译文 */
function addWords(words) { WORDS = words; }
if (LANG !== 'zh') document.write(`<script src="lang/${LANG}.js"></` + 'script>');

// 快乐体缺这些语言的字，缺的从补字字体里拿。字体名和原来一样，所以画布上的字也管用
const FONT = { 'zh-Hant': ['zh-Hant', 'U+2E80-9FFF'], ja: ['ja', 'U+2E80-9FFF, U+FF00-FFEF'], ko: ['ko', 'U+1100-11FF, U+3130-318F, U+AC00-D7AF'], en: ['latin', 'U+20-24F, U+400-4FF, U+2010-2026'] };
for (const c of ['es', 'fr', 'de', 'ru']) FONT[c] = FONT.en;
if (FONT[LANG] && window.FontFace) for (const family of ['Doodle', 'd']) document.fonts.add(new FontFace(family, `url(lang/${FONT[LANG][0]}.woff2)`, { unicodeRange: FONT[LANG][1], display: 'swap' }));

const has = text => typeof WORDS[text] === 'string';
/** 翻译一句，{0} {1} 依次换成后面的参数 */
function tr(text, ...args) {
  const s = has(text) ? WORDS[text] : text;
  return args.length ? s.replace(/\{(\d)\}/g, (_, i) => args[i]) : s;
}
/** 名字：电脑玩家和没起名的人要翻译，自己起的名字原样显示 */
function trName(name, bot) {
  if (LANG === 'zh') return name;
  if (bot) return tr(name);
  const m = /^舍友(\d+)$/.exec(name);
  return m ? tr('舍友{0}', m[1]) : name;
}
// 服务器只会说中文，带数字、名字的几句在这里认出来
const SERVER = [
  [/^加注要在 (\d+) 到 (\d+) 之间，按 (\d+) 加$/, '加注要在 {0} 到 {1} 之间，按 {2} 加'],
  [/^(.+) 离开了，这一轮重新开始$/, '{0} 离开了，这一轮重新开始'],
  [/^(葫芦) (\S+) 带 (\S+)$/, '{0} {1} 带 {2}'],
  [/^(两对) (\S+) 和 (\S+)$/, '{0} {1} 和 {2}'],
  [/^(顺子|同花顺)到 (\S+)$/, '{0}到 {1}'],
  [/^(高牌|一对|三条|同花|四条|单张|对子|金花|豹子) (\S+)$/, '{0} {1}'],
];
function trServer(text) {
  if (LANG === 'zh' || has(text)) return tr(text);
  for (const [re, key] of SERVER) {
    const m = re.exec(text);
    if (m) return tr(key, trName(m[1], true), ...m.slice(2));
  }
  return text;
}

// 在安装包里进了别人的房间就不能重新载入页面，只能在首页换语言
const LOCKED = new URLSearchParams(location.search).has('app');
/** 选语言的按钮。换了就重新载入页面，座位会自动认回来 */
function langButton() {
  if (LOCKED) return '';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'langOpen';
  b.setAttribute('aria-label', 'Language');
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M4.5 7.5h15M4.5 16.5h15"/></svg>';
  b.append(LANGS.find(l => l[0] === LANG)[1]);
  b.onclick = () => {
    const back = document.createElement('div');
    back.className = 'langBack';
    back.onclick = () => back.remove();
    const box = document.createElement('div');
    box.className = 'langBox';
    for (const [code, name] of LANGS) {
      const o = document.createElement('button');
      o.type = 'button';
      o.lang = code;
      o.textContent = name;
      if (code === LANG) o.className = 'on';
      o.onclick = () => code !== LANG && setLang(code);
      box.append(o);
    }
    back.append(box);
    (b.closest('#frame') || document.body).append(back);
  };
  return b;
}
function setLang(code) {
  try { localStorage.setItem('lang', code); } catch { history.replaceState(null, '', '?lang=' + code); }
  const app = window.Launcher || window.LightsOut; // 安装包也要记住，系统弹窗跟着换，页面由它重新载入
  if (app && app.lang) app.lang(code); else location.reload();
}

/** 网页里写死的字：标了 data-t 的元素 */
document.addEventListener('DOMContentLoaded', () => {
  if (LANG === 'zh') return;
  for (const e of document.querySelectorAll('[data-t]')) {
    if (e.placeholder) { e.placeholder = tr(e.placeholder); e.setAttribute('aria-label', tr(e.getAttribute('aria-label'))); } else e.textContent = tr(e.textContent);
  }
});
