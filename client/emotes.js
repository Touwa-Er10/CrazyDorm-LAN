// 表情系统：左下角的按钮、选表情的面板、牌桌上弹出来的大贴纸。怎么画在 emote-art.js。
import { GROUPS, EMOTES, sticker } from './emote-art.js';

/** 快捷语。发出去的是 q0、q1……，只能往后加，别改前面的顺序 */
const SAYS = ['你看我像骗子吗', '信我，就这一次', '谁心虚谁知道', '你不对劲', '你敢开吗', '别看我，看牌', '就这？', '这把稳了', '先欠着', '谁输谁带早饭', '明天还有早八', '小声点，有宿管'];
const TABS = [...GROUPS.map(g => tr(g[0])), tr('快捷语')];
const SHOW_MS = 2600, REST_MS = 900;
const div = (cls, ...kids) => { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; };
const btn = (cls, label, fn) => { const e = document.createElement('button'); e.className = cls; e.setAttribute('aria-label', label); e.onclick = fn; return e; };

/** get 里是牌桌的现状：state() 当前状态，spot(id) 这个人脑袋在屏幕上的位置，size() 屏幕宽高，other(id, 文字) 不认识的表情怎么显示 */
export function setupEmotes(frame, send, get) {
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = 'emotes.css';
  document.head.append(css);
  const layer = div('emoLayer'), open = btn('emoOpen', tr('发表情'), () => panel.childElementCount ? close() : show()), panel = div('emoPanel');
  frame.append(layer, open, panel);
  const live = new Map();
  let tab = 0, face = '', rested = 0;
  const mine = () => { const s = get.state(), p = s && s.players.find(x => x.id === s.you); return p && p.av || 'toast'; };
  const put = async (to, av, id, px, both) => { const f = await sticker(av, id, px).catch(() => null); if (f) to.replaceChildren(...(both ? f : f.slice(0, 1)).map(c => { const k = document.createElement('canvas'); k.width = k.height = px; k.getContext('2d').drawImage(c, 0, 0); return k; })); };

  function close() { panel.replaceChildren(); }
  function show() {
    const av = mine(), talk = tab === GROUPS.length, grid = div(talk ? 'emoSays' : 'emoGrid');
    if (talk) SAYS.map(s => tr(s)).forEach((text, i) => { const b = btn('emoItem', text, () => pick('q' + i)); b.textContent = text; grid.append(b); });
    else for (const e of GROUPS[tab][1]) {
      const pic = div('emoPic'), b = btn('emoItem', tr(e.name), () => pick(e.id)), name = document.createElement('span');
      name.textContent = tr(e.name);
      b.append(pic, name);
      grid.append(b);
      put(pic, av, e.id, 160);
    }
    const tabs = div('emoTabs', ...TABS.map((name, i) => { const b = btn('emoTab' + (i === tab ? ' on' : ''), name, () => { tab = i; show(); }); b.textContent = name; return b; }));
    const back = div('emoBack');
    back.onclick = close;
    panel.replaceChildren(back, div('emoBox', tabs, grid));
  }
  function pick(id) {
    close();
    if (performance.now() < rested) return;
    rested = performance.now() + REST_MS;
    open.classList.add('rest');
    setTimeout(() => open.classList.remove('rest'), REST_MS);
    send({ t: 'emote', e: id });
  }
  const drop = id => { const o = live.get(id); if (o) { clearTimeout(o.timer); o.el.remove(); live.delete(id); } };

  return {
    /** 有人发了表情 */
    got(id, e) {
      const s = get.state(), p = s && s.players.find(x => x.id === id), def = EMOTES.get(e), text = /^q\d+$/.test(e) && tr(SAYS[e.slice(1)] || '');
      if (!p) return;
      if (text) {
        drop(id);
        const el = div('emoSay' + (id === s.you ? ' me' : ''), text);
        layer.append(el);
        live.set(id, { el, ready: true, say: true, timer: setTimeout(() => drop(id), SHOW_MS) });
        return this.place();
      }
      if (!def) return get.other(id, e);
      drop(id);
      const pic = div('emoPic ' + def.move), name = div('emoName'), el = div('emoBig', pic, name);
      name.textContent = tr(def.name);
      el.style.visibility = 'hidden';
      layer.append(el);
      const o = { el, ready: false, timer: 0 };
      live.set(id, o);
      put(pic, p.av || 'toast', e, 320, true).then(() => {
        if (live.get(id) !== o) return;
        o.ready = true;
        o.timer = setTimeout(() => drop(id), SHOW_MS);
        this.place();
      });
    },
    /** 每帧跟着人走 */
    place() {
      if (!live.size) return;
      const [w, h] = get.size(), k = Math.max(104, Math.min(170, h * 0.34)), me = get.state().you, box = document.querySelector('.breaker');
      for (const [id, o] of live) {
        if (o.say && id === me) continue; // 自己的话固定在左下角的小脸旁边
        const at = id === me ? [k * 0.5 + 14, h - 128 - k * 0.5] : get.spot(id);
        o.el.style.visibility = at && o.ready ? 'visible' : 'hidden';
        if (!at) continue;
        let x = at[0];
        const wide = o.say ? o.el.offsetWidth : k;
        if (box) { const half = box.offsetWidth / 2 + wide / 2; x = x < w / 2 ? Math.min(x, w / 2 - half) : Math.max(x, w / 2 + half); } // 让开电箱上的按键
        if (o.say) { o.el.style.transform = `translate(${Math.max(4, Math.min(w - wide - 4, x - wide / 2))}px, ${Math.min(h - 60, Math.max(at[1] - 20, (at[2] || 0) + 10))}px)`; continue; }
        o.el.style.width = k + 'px';
        o.el.style.transform = `translate(${Math.max(k * 0.5 + 4, Math.min(w - k * 0.5 - 4, x)) - k / 2}px, ${Math.max(k * 0.5 + 4, Math.min(h - k * 0.6, Math.max(at[1], (at[2] || 0) + k * 0.45))) - k / 2}px)`;
      }
    },
    /** 换了角色，按钮上的脸也跟着换 */
    refresh(on) {
      open.style.display = on ? '' : 'none';
      if (!on) close();
      if (face !== mine()) { face = mine(); put(open, face, 'smug', 112); if (panel.childElementCount) show(); }
    },
  };
}
