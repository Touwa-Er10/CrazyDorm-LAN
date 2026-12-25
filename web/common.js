'use strict';
// 首页和牌桌共用的小工具
const Native = window.LightsOut || null; // 安装包提供的接口；用浏览器打开时没有

/** 建元素。文字一律走文本节点，昵称里写什么都不会变成网页代码。 */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
}

const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 无痕模式存不了，不影响玩 */ } },
};

function applyShade() {
  document.getElementById('shade').style.opacity = store.get('shade', '0') / 100;
}

