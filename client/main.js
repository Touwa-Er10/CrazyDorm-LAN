import { showBox } from './electric.js';
import { setupEmotes } from './emotes.js';
// 入口：画面循环、按钮和提示、把状态交给牌桌去演
import { THREE, setResolution } from './gfx.js';
import { Table } from './table.js';
import { Picker } from './pick.js';
import { CHARS, charOf } from './chars.js';
import { CARD_NAME } from './cards.js';
import * as anim from './anim.js';
import { num } from './chips.js';
import { compareBox, chartRows } from './ranks.js';
import { connect, send, room, leaveRoom } from './net.js';
import { sfx, toggle, musicOn, sfxOn, stopAudio } from './sound.js';

const MODES = {
  DECK: [tr('质疑扑克'), tr('默认')], DEVIL: [tr('质疑扑克'), tr('小心')], CHAOS: [tr('质疑扑克'), tr('小心也没用')], DICE: [tr('海盗骰子'), tr('默认')], DICE_WILD: [tr('海盗骰子'), tr('万能一')], HOLDEM: [tr('德州扑克')], GOLDEN: [tr('炸金花')],
};
const isMoney = m => m === 'HOLDEM' || m === 'GOLDEN';
const BOX_RULE = '每人一只六键电箱，整局只有一个键通电。受罚选一个红键，安全键按下后不再复位，触电就出局。15 秒不选则随机代按。';
const CARD_RULES = [
  '每轮翻出一种“真牌”（K、Q 或 A）。每人 5 张，轮流扣着打出 1 到 3 张，都说自己出的是真牌。王可以当任何真牌。',
  '下一家可以跟着出，也可以喊“骗子”翻开上一家刚出的牌。有一张不是真牌，出牌的人受罚；全是真牌，喊的人受罚。',
  BOX_RULE,
  '别人都出完、只剩你有牌时，你必须喊“骗子”。最后活着的人赢。',
];
const DICE_RULES = [
  '每人 5 颗骰子，只能看自己的。轮流叫“全场至少有几个几”，每次要比上一家大：数量更多，或数量一样但点数更大。',
  '不信就喊“骗子”，全部亮出来数。不够数，叫的人受罚；够数，喊的人受罚。',
  BOX_RULE,
  '最后活着的人赢。',
];
const RULES = {
  DECK: CARD_RULES,
  DEVIL: [...CARD_RULES, '有一张真牌是恶魔牌，只能单独打出。谁翻开它，除了出牌的人，喊的人和所有手里还有牌的人都要按一次自己的电箱。只剩两个人时没有恶魔牌。'],
  CHAOS: ['只有 K 和 Q，每人 3 张，每次出 1 张。另有“混乱”和“主人”。','翻到真牌，质疑的人受罚。翻到假牌，质疑的人点名一人受罚。','翻到“混乱”，每人点名一人。翻到“主人”，出牌的人点名一人。每被点一次，按一次自己的电箱，出局后跳过。', BOX_RULE],
  DICE: DICE_RULES,
  DICE_WILD: [...DICE_RULES, '1 点是万能点，可以当任何点数。如果叫的就是 1 点，那就只数 1。', '觉得上一家叫得刚刚好，可以喊“正好”。猜对了，其他所有人受罚；猜错了，自己受罚。'],
  HOLDEM: ['每人 10,000 分起，输赢记在分数上，可以一直输到负的。', '每人两张底牌，桌上最多翻五张公共牌，七张里挑最大的五张比大小。', '小盲 50，大盲 100。两人时庄家下小盲，翻牌前先行动。翻牌、转牌、河牌从庄家左边开始。', '不用补分可以过牌。跟注只补差额。下注至少 100，加注的增量不能低于上次的完整加注，每次按 50 调整，封顶时可不足最低加注。','加到指本轮总额。例如小盲已投 50，加到 200 只补 150。半池和一池按跟注后的底池计算，按 50 取整并限制在合法范围。','每人每手最多投 5,000，到顶就是封顶。因为封顶对大家都一样，所以没有边池。', '从大到小：同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌。一样大就平分。'],
  GOLDEN: ['每人 10,000 分起，输赢记在分数上，可以一直输到负的。', '每人三张牌，先交 100 底分。不看牌（闷牌）跟注只要一半的钱，看过牌要付两倍。', '单注分 100、200、300、500 四档，只能往上加。', '第二圈起，发起人付一次跟注分数进底池，对手不扣分。单注 100 时，闷比付 100，看过牌付 200。小的出局，同牌型同点数时发起人输。', '最多打 8 圈，到时候一起亮牌。一手最多输 8,100。', '从大到小：豹子、同花顺、金花、顺子、对子、单张。A23 是最小的顺子，没有 235 吃豹子。'],
};
const $ = id => document.getElementById(id);
const el = { frame: $('frame'), tags: $('tags'), say: $('say'), hint: $('hint'), acts: $('acts'), bid: $('bid'), panel: $('panel'), top: $('top'), sheet: $('sheet'), toast: $('toast'), flash: $('flash'), time: $('time'), pick: $('pick') };

let S = null, table = null, picker = null, renderer = null, mode = 'load', over = false;
let raising = false, raise = 0, dueling = false, hideWin = false;
let bid = { q: 1, f: 2 }, endAt = 0, fullTime = 1, wide = 1, high = 1;
const tags = new Map();

// ================= 牌桌要用到的界面 =================
const who = id => S.players.find(p => p.id === id) || { name: tr('有人') };
const ui = {
  name: id => S && id === S.you ? tr('你') : who(id).name,
  say(text, kind = '', sec = 1.6) {
    clearTimeout(ui.sayT);
    el.say.replaceChildren(h('div', { class: 'stamp ' + kind }, text));
    ui.sayT = setTimeout(() => el.say.replaceChildren(), sec * 1000);
  },
  hint(text) { el.hint.textContent = text; },
  bubble(id, text, loud, sec) {
    const tag = tags.get(id), b = h('div', { class: 'bubble' + (loud ? ' loud' : '') }, text);
    (tag ? tag.el : $('mine')).querySelector('.talk').replaceChildren(b);
    setTimeout(() => b.remove(), sec ? sec * 1000 : loud ? 2000 : 2600);
  },
  /** 分完池才更新分数，免得提前剧透 */
  scored() {
    hideWin = false;
    if (!S.m || !S.m.result) return; // 动画还没演完就换了状态，新状态自己会画
    syncTags(); draw(); showCompare(S.m.result.filter(x => x.cards));
  },
  /** 炸金花比完牌，只有比的两个人看得到 */
  versus(list) { showCompare(list, 6); },
  flash(v) { el.flash.style.opacity = v; },
  dropTag(id) { const t = tags.get(id); if (t) { t.el.remove(); tags.delete(id); } },
  changed() { actions(); },
  buzz(p) {
    if (store.get('buzz', '1') !== '1') return;
    if (Native) Native.vibrate(p.join(','));
    else if (navigator.vibrate) navigator.vibrate(p);
  },
};

// ================= 状态 =================
function onState(s) {
  const prev = S;
  S = s;
  for (const p of s.players) p.name = trName(p.name, p.bot);
  s.standings = s.phase === 'OVER' && isMoney(s.mode);
  toast('');
  const fresh = !prev || prev.seq !== s.seq, back = !prev || lost;
  lost = false;
  if (s.left >= 0) { endAt = performance.now() + s.left; if (fresh) fullTime = Math.max(1, s.left); } else endAt = 0;
  if (mode === 'load') enter(store.get('avatar', '') ? 'table' : 'pick');
  if (fresh || back) {
    anim.flush();
    if(table.selfCloseup){table.selfCloseup.root.removeFromParent();table.selfCloseup=null;}
    if (s.bid || s.dice) bid = lowestBid();
    hideWin = s.phase === 'SHOW';
    if (!s.m || s.phase === 'SHOW' || !prev || prev.round !== s.round) showCompare();
    dueling = false;
    raising = false;
    raise = s.m ? s.m.min || 0 : 0;
    if (s.phase === 'PLAY' && s.turn === s.you) { ui.buzz([90]); sfx('turn'); }
    else if (s.phase === 'AIM' && s.aim.includes(s.you)) ui.buzz([90]);
  }
  table.syncSeats(s);
  if (fresh || back) stage(s, prev, back);
  else if (s.m && s.phase === 'PLAY') table.money.step(s); // 看牌不换回合
  syncTags();
  draw();
}
let lost = false;

function stage(s, prev, back) {
  showBox(s,ui,send);
  const same = prev && prev.round === s.round && prev.phase !== 'LOBBY' && prev.phase !== 'OVER' && !back;
  table.focus = s.phase === 'PLAY' ? s.turn : s.reveal ? s.reveal.accused : 0;
  if (s.phase !== 'OVER') table.cheer = null;
  if (s.m) {
    if (!same) { table.settle(s); table.money.deal(s, back || s.phase !== 'PLAY'); } else table.money.step(s);
    if (s.phase === 'SHOW') table.money.show(s, back);
    return;
  }
  if (s.phase === 'LOBBY') { table.clearRound(); table.settle(s); table.shot('lobby'); if (s.notice) toast(trServer(s.notice)); return; }
  if (s.phase === 'PLAY') {
    if (!same) { table.settle(s); table.deal(s, back); if (back) table.restorePile(s); if (s.notice) ui.say(trServer(s.notice), '', 2); return; }
    if (s.last && (!prev.last || prev.pile !== s.pile)) table.play(s);
    if (s.bid && (!prev.bid || prev.bid.q !== s.bid.q || prev.bid.f !== s.bid.f)) sfx('pop'), ui.bubble(s.bid.by, tr('{0} 个 {1}', s.bid.q, s.bid.f));
    table.shot(table.me && table.me.alive ? 'table' : 'ghost');
    return;
  }
  if (!same && s.phase !== 'OVER') { table.settle(s); table.deal(s, true); table.restorePile(s); }
  if (s.phase === 'REVEAL') table.reveal(s, back);
  else if (s.phase === 'AIM') { table.shot(s.aim.includes(s.you) ? 'table' : 'ghost'); if (s.aim.includes(s.you)) ui.say(tr('点名一人按电箱'), 'bad', 2.5); }
  else if (s.phase === 'SWITCH') {
    table.focus=s.chooser; table.shot('table');
    if(s.chooser===s.you) ui.buzz([60,60,60]);
  }
  else if (s.phase === 'VERDICT') table.verdict(s, back);
  else if (s.phase === 'OVER') { table.clearRound(); table.settle(s); table.over(s); }
}

let compareT = 0;
function showCompare(list, sec) {
  clearTimeout(compareT);
  $('cmp').replaceChildren(...(list && list.length > 1 ? compareBox(list, ui.name) : []));
  if (sec) compareT = setTimeout(() => showCompare(), sec * 1000);
}

function lowestBid() {
  const b = S.bid;
  if (!b) return { q: 1, f: 2 };
  return b.f < 6 ? { q: b.q, f: b.f + 1 } : { q: b.q + 1, f: 2 };
}
const bidOk = () => bid.q <= S.total && (!S.bid || bid.q > S.bid.q || bid.q === S.bid.q && bid.f > S.bid.f);

// ================= 头顶的名牌 =================
function syncTags() {
  for (const p of S.players) {
    if (p.id === S.you || !table.seats.has(p.id)) continue;
    if (!tags.has(p.id)) { const e = h('div', { class: 'tag' }, h('div', { class: 'talk' }), h('div', { class: 'plate' })); el.tags.append(e); tags.set(p.id, { el: e }); }
    const t = tags.get(p.id);
    // 按键结果要等动画演到，名牌先不剧透
    const spoil = S.phase === 'VERDICT' && !p.alive && S.chooser === p.id && S.shocked;
    t.el.querySelector('.plate').replaceChildren(...plate(p, p.alive || spoil));
    t.el.className = 'tag' + (S.turn === p.id ? ' lit' : '') + (p.alive || spoil || S.phase === 'LOBBY' || isMoney(S.mode) ? '' : ' out') + (canPick(p) ? ' pick' : '') + (p.fold ? ' fold' : '');
  }
}
/** 现在能不能点这个人：「小心也没用」模式点名，或者炸金花比牌 */
const canPick = p => p.id !== S.you && (S.phase === 'AIM' ? S.aim.includes(S.you) && p.alive : dueling && S.phase === 'PLAY' && p.fold === false && !p.gone);
function scoreOf(p) {
  const x = hideWin && S.m && S.m.result ? S.m.result.find(y => y.id === p.id) : null, v = x ? p.score - x.d - p.put : p.score;
  return h('span', { class: 'score' + (v < 0 ? ' minus' : '') }, num(v));
}
function delta(p) {
  const x = S.m && S.m.result && !hideWin ? S.m.result.find(y => y.id === p.id) : null;
  return x && x.d ? h('small', { class: x.d > 0 ? 'up' : 'down' }, (x.d > 0 ? '+' : '') + num(x.d)) : null;
}
function plate(p, alive) {
  if (S.phase === 'LOBBY') return [h('b', null, p.name), h('small', null, [p.host && tr('房主'), p.bot && tr('电脑'), !p.on && tr('掉线'), isMoney(S.mode) ? num(p.score) : p.wins && tr('赢 {0}', p.wins)].filter(Boolean).join(' '))];
  if (isMoney(S.mode)) {
    const bet = S.mode === 'GOLDEN' ? 0 : p.bet;
    const note = p.gone ? tr('走了') : S.standings ? '' : p.fold === undefined ? tr('下一手加入') : p.fold ? tr('弃牌') : S.phase === 'PLAY' && bet ? tr('下 {0}', num(bet)) : '';
    return [h('b', null, p.name), scoreOf(p), delta(p) || note && h('small', null, note), S.mode === 'GOLDEN' && S.phase === 'PLAY' && p.fold === false && h('small', null, p.seen ? tr('看过') : tr('闷')), !p.on && !p.gone && h('small', null, tr('掉线'))].filter(Boolean);
  }
  return [h('b', null, p.name), alive ? marks(p) : h('small', null, p.gone ? tr('走了') : tr('出局了')), alive && !p.on && h('small', null, tr('掉线'))].filter(Boolean);
}
const marks = p => h('span', { class: 'drum', 'aria-label': tr('电箱状态') }, [0, 1, 2, 3, 4, 5].map(i => h('i', { class: p.used & (1 << i) ? 'done' : '' })));
const tmp = new THREE.Vector3();
function placeTags() {
  for (const [id, t] of tags) {
    const seat = table.seats.get(id), pos = seat && table.headPos(id, seat.actor.root.visible ? 1.95 : 0.7);
    if (!pos) continue;
    tmp.copy(pos).project(table.camera);
    const on = tmp.z < 1 && Math.abs(tmp.x) < 1.12 && tmp.y < 1.35, talk = t.el.firstChild.childElementCount;
    t.el.style.display = on ? '' : 'none';
    if (!on) continue;
    const half = t.el.offsetWidth / 2 + 6, x = Math.max(half, Math.min(wide - half, (tmp.x + 1) / 2 * wide)), tall = t.el.lastChild.offsetHeight + (talk ? 42 : 0);
    const under = x - half < 330 || x + half > wide - (S.m ? 265 : 175) ? 54 : 6; // 让开顶上的文字和按钮
    t.el.style.transform = `translate(${x}px, ${Math.max(tall + under, (1 - tmp.y) / 2 * high)}px) translate(-50%, -100%)`;
  }
}

// ================= 表情 =================
const headAt = new THREE.Vector3();
const emo = setupEmotes(el.frame, send, {
  state: () => S, size: () => [wide, high], other: (id, text) => ui.bubble(id, text, true),
  spot(id) {
    const seat = table.seats.get(id), pos = seat && table.headPos(id, seat.actor.root.visible ? 1.25 : 0.7);
    if (!pos) return null;
    headAt.copy(pos).project(table.camera);
    if (headAt.z >= 1) return null;
    const plate = /px, ([\d.]+)px/.exec(tags.has(id) ? tags.get(id).el.style.transform : ''); // 名牌的下沿，别盖住名字和分数
    return [(headAt.x + 1) / 2 * wide, (1 - headAt.y) / 2 * high, plate ? +plate[1] : 0];
  },
});

// ================= 按钮 =================
function draw() {
  emo.refresh(mode === 'table' && !!S && !S.standings);
  el.frame.dataset.mode = mode;
  el.frame.dataset.phase = S ? S.phase : '';
  el.frame.classList.toggle('standings', !!S && S.standings);
  el.frame.classList.toggle('many', !!S && S.players.length > 5);
  if (mode === 'pick') return drawPick();
  const lobby = S.phase === 'LOBBY';
  const m = MODES[S.mode];
  el.top.replaceChildren(...[
    h('span', { class: 'title' }, lobby ? tr('疯狂宿舍') : m.join(' · ')), h('small', null, lobby ? (S.room ? tr('房号 {0}', S.room) : '') : status()),
    h('span', { class: 'gap' }), isMoney(S.mode) && h('button', { class: 'mini', onclick: chartSheet }, tr('比大小')), h('button', { class: 'mini', onclick: rulesSheet }, tr('规则')), h('button', { class: 'mini', onclick: menuSheet }, tr('菜单'))].filter(Boolean));
  const p = who(S.you), spoil = S.phase === 'VERDICT';
  $('mineplate').replaceChildren(...(!lobby && p.in ? [h('b', null, tr('你')), ...(isMoney(S.mode) ? [scoreOf(p), delta(p), S.m && S.m.text && h('small', null, trServer(S.m.text))] : [p.alive || spoil ? marks(p) : h('small', null, tr('出局了，看他们玩吧'))])].filter(Boolean) : !lobby ? [h('small', null, tr('这局已经开始，下一局带上你'))] : []));
  $('mineplate').className = 'plate' + (S.turn === S.you ? ' lit' : '');
  el.panel.replaceChildren(...(lobby ? lobbyPanel() : S.standings ? standings() : []));
  actions();
}

/** 顶上一直留着的一句话：上一家出了什么、叫了多少 */
function status() {
  if (S.mode==='HOLDEM' && S.m) return `${tr(['翻牌前','','','翻牌','转牌','河牌'][S.m.board.length])} · ${tr('底池 {0}', num(S.m.pot))}`;
  if (S.m) return tr('底池 {0}', num(S.m.pot)) + (S.mode === 'GOLDEN' ? tr('，单注 {0}，第 {1}/{2} 圈', S.m.unit, S.m.round, S.m.rounds) : '');
  if (S.dice) return S.bid ? tr('{0}叫了 {1} 个 {2}（全场 {3} 颗）', ui.name(S.bid.by), S.bid.q, S.bid.f, S.total) : tr('全场 {0} 颗骰子', S.total);
  return S.last ? tr('{0}出了 {1} 张 {2}', ui.name(S.last.by), S.last.n, S.table) : S.table ? tr('真牌是 {0}', S.table) : '';
}

function actions() {
  if (!S || mode !== 'table') return;
  const turn = S.phase === 'PLAY' && S.turn === S.you, out = [];
  el.bid.replaceChildren();
  el.acts.classList.toggle('two', turn && !!S.m);
  el.bid.classList.toggle('side', !!S.m);
  el.frame.classList.toggle('holdemTurn', !!S.m && turn && S.mode==='HOLDEM');
  table.adjusting = !!S.m && turn && S.mode==='HOLDEM' && raising;
  if (S.m && S.phase !== 'OVER') return el.acts.replaceChildren(...moneyActs(turn));
  if (S.phase === 'OVER') {
    if (S.host) out.push(h('button', { onclick: () => send({ t: 'lobby' }) }, tr('回房间')), h('button', { class: 'main', onclick: () => send({ t: 'again' }) }, S.standings ? tr('接着打') : tr('再来一局')));
    else out.push(h('p', null, tr('等房主开下一局')));
  } else if (turn) {
    const act = (t, more) => () => send({ t, seq: S.seq, ...more });
    const liar = h('button', { class: 'red', onclick: act('liar') }, tr('骗子！'));
    if (S.dice) {
      if (S.bid) out.push(liar);
      if (S.bid && S.mode === 'DICE_WILD') out.push(h('button', { onclick: act('spot') }, tr('正好')));
      if (!S.must) {
        const set = b => { bid = b; actions(); };
        el.bid.replaceChildren(
          h('button', { class: 'pm', 'aria-label': tr('少一个'), disabled: bid.q <= (S.bid ? S.bid.q : 1), onclick: () => set({ ...bid, q: bid.q - 1 }) }, '−'),
          h('b', null, tr('{0} 个', bid.q)),
          h('button', { class: 'pm', 'aria-label': tr('多一个'), disabled: bid.q >= S.total, onclick: () => set({ ...bid, q: bid.q + 1 }) }, '+'),
          ...[1, 2, 3, 4, 5, 6].map(f => pip(f, bid.f === f, () => set({ ...bid, f }))));
        out.push(h('button', { class: 'main', disabled: !bidOk(), onclick: act('bid', bid) }, bidOk() ? tr('叫 {0} 个 {1}', bid.q, bid.f) : tr('要叫更大')));
      }
    } else {
      const sel = table.hand.map((x, i) => x.sel ? i : -1).filter(i => i >= 0);
      if (S.last) out.push(liar);
      if (!S.must) out.push(h('button', { class: 'main', disabled: !sel.length, onclick: act('play', { cards: sel }) }, sel.length ? tr('出 {0} 张', sel.length) : tr('选牌')));
    }
  }
  if (S.phase === 'PLAY' && table.hand.length) out.push(h('button', { class: 'mini', onclick: () => table.lift(!table.handUp) }, table.handUp ? tr('盖住牌') : tr('看牌')));
  el.acts.replaceChildren(...out);
}
/** 德州、炸金花的按钮 */
function moneyActs(turn) {
  const m = S.m, out = [], me = who(S.you), act = (t, more) => () => send({ t, seq: S.seq, ...more });
  const look = m.seen === false && !me.fold && S.phase === 'PLAY' && h('button', { onclick: act('look') }, tr('看牌'));
  if (!turn) return look ? [look] : [];
  const fold = h('button', { class: 'red', onclick: act('fold') }, tr('弃牌'));
  if (S.mode === 'GOLDEN') {
    if (dueling) { el.bid.replaceChildren(h('b', null, tr('选一个对手 · 你付 {0} 分', num(m.need)))); return [h('button', { onclick: () => { dueling = false; syncTags(); actions(); } }, tr('不比了'))]; }
    const foes = S.players.filter(p => p.id !== S.you && p.fold === false && !p.gone), k = m.seen ? 2 : 1;
    const duel = m.duel && h('button', { onclick: () => { if (foes.length === 1) return act('duel', { target: foes[0].id })(); dueling = true; syncTags(); actions(); } }, tr('比牌 {0}', num(m.need)));
    const ups = m.units.filter(u => u > m.unit);
    if (ups.length) el.bid.replaceChildren(h('span', null, tr('加注')), ...ups.map(u => h('button', { class: 'mini', onclick: act('raise', { to: u }) }, num(u * k))));
    return [look, duel, fold, h('button', { class: 'main', onclick: act('call') }, tr('跟 {0}', num(m.need)))].filter(Boolean);
  }
  const seq=S.seq, seatBet=me.bet || 0;
  const commit=(t,more={})=>{
    if(S.seq!==seq || S.turn!==S.you || S.phase!=='PLAY' || lost)return;
    send({t,seq,...more});
    el.acts.querySelectorAll('button').forEach(b=>b.disabled=true);
    setTimeout(()=>{if(S && S.seq===seq && !lost)actions();},1400);
  };
  const control=(label,cls,fn)=>h('button',{class:cls,onclick:fn},label);
  if(!raising || m.bet>=m.max){
    if(m.need)out.push(control(tr('弃牌'),'red',()=>commit('fold')));
    out.push(control(m.need?tr('跟注 {0}',num(m.need)):tr('过牌'),'main',()=>commit('call')));
    if(m.bet<m.max)out.push(control(m.bet?tr('加注'):tr('下注'),'raiseOpen',()=>{
      raising=true;raise=m.min;actions();
    }));
    return out;
  }
  const after=m.pot+m.need;
  const clamp=v=>Math.max(m.min,Math.min(m.max,Math.round(v/m.step)*m.step));
  const info=h('strong',{'aria-live':'polite'});
  const slider=h('input',{type:'range',min:m.min,max:m.max,step:m.step,value:raise,'aria-label':tr('本轮目标总额')});
  const less=control('−','pm',()=>set(raise-m.step)), more=control('+','pm',()=>set(raise+m.step));
  less.setAttribute('aria-label',tr('减 50'));more.setAttribute('aria-label',tr('加 50'));
  const confirm=control('','main',()=>commit('raise',{to:raise}));
  const set=v=>{
    raise=clamp(v);slider.value=raise;
    less.disabled=raise===m.min;more.disabled=raise===m.max;
    info.textContent=tr(m.bet?'加到 {0} · 本轮已投 {1}':'下注 {0} · 本轮已投 {1}',num(raise),num(seatBet));
    confirm.textContent=tr(raise===m.max?'确认封顶 · 付 {0}':'确认 · 付 {0}',num(raise-seatBet));
  };
  slider.oninput=()=>set(+slider.value);
  const presets=[[tr('最低'),m.min],[tr('半池'),m.bet+after/2],[tr('一池'),m.bet+after],[tr('封顶'),m.max]];
  el.bid.replaceChildren(info);
  if(m.max>m.min)el.bid.append(h('div',null,less,slider,more),
    h('div',null,...presets.map(([name,v])=>control(name,'mini',()=>set(v)))));
  set(raise);
  return [confirm,control(tr('取消'),'',()=>{raising=false;actions();})];

}
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const pip = (n, on, onclick) => h('button', { class: 'die' + (on ? ' on' : ''), 'aria-label': tr('{0} 点', n), onclick }, [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => h(PIPS[n].includes(i) ? 'i' : 'span')));

function tapHand(i) {
  const c = table.hand[i];
  if (S.m) { if (c.kind === 'back') toast(tr('点“看牌”才翻开，看过之后跟注要付两倍')); else table.lift(!table.handUp); return; }
  if (!table.handUp) { table.lift(true); return; }
  if (c.sel) c.sel = false;
  else {
    const max = S.mode === 'CHAOS' ? 1 : 3, picked = table.hand.filter(x => x.sel);
    // 恶魔牌只能单出；只能出一张的模式里直接换选
    if (max === 1 || c.kind === 'D' || picked.some(x => x.kind === 'D')) picked.forEach(x => { x.sel = false; });
    if (table.hand.filter(x => x.sel).length >= max) return toast(tr('一次最多出 3 张'));
    c.sel = true;
    if (CARD_NAME[c.kind]) toast(CARD_NAME[c.kind]);
  }
  actions();
}

// ================= 房间面板 =================
function lobbyPanel() {
  const n = S.players.length;
  const modeBtn = k => h('button', { class: 'mini' + (S.mode === k ? ' on' : ''), onclick: () => send({ t: 'mode', mode: k }) }, MODES[k][1] || MODES[k][0]);
  const skin = h('button', { class: 'mini', onclick: () => enter('pick') }, tr('换角色')), out = [];
  if (S.host) {
    out.push(h('div', { class: 'row' }, h('button', { class: 'mini', onclick: inviteSheet }, tr('叫舍友')), h('button', { class: 'mini', disabled: n >= 8, onclick: () => send({ t: 'bot' }) }, tr('加电脑')), skin));
    out.push(h('div', { class: 'row challenge' }, h('span', null, tr('质疑扑克')), ...['DECK', 'DEVIL', 'CHAOS'].map(modeBtn)));
    out.push(h('div', { class: 'row' }, h('span', null, tr('海盗骰子')), ...['DICE', 'DICE_WILD'].map(modeBtn)));
    out.push(h('div', { class: 'row' }, h('span', null, tr('记分')), ...['HOLDEM', 'GOLDEN'].map(modeBtn)));
    out.push(h('div', { class: 'row' }, h('span', null, tr('限时')), ...[[30, tr('30 秒')], [45, tr('45 秒')], [0, tr('不限')]].map(([s, t]) => h('button', { class: 'mini' + (S.timer === s ? ' on' : ''), onclick: () => send({ t: 'timer', s }) }, t))));
    out.push(h('button', { class: 'main', disabled: n < 2, onclick: () => send({ t: 'start' }) }, n < 2 ? tr('至少两个人') : tr('关灯，开始')));
  } else out.push(h('p', null, tr('{0} 个人在房间里', n)), skin, h('p', null, tr('玩法：{0}', MODES[S.mode].join(' · '))), h('p', null, tr('等房主开始')));
  return out;
}
/** 收摊后的总分榜 */
function standings() {
  const list = S.players.filter(p => !p.gone).sort((a, b) => b.score - a.score), low = list[list.length - 1];
  return [h('b', null, tr('总分')), ...list.map((p, i) => h('div', { class: 'row rank' + (p.id === S.you ? ' me' : '') }, h('span', null, i + 1), h('b', null, p.name), h('small', null, i === 0 ? tr('大赢家') : p === low && p.score < 10000 ? (p.score < 0 ? tr('倒欠大王') : tr('今晚最惨')) : ''), h('span', { class: 'score' + (p.score < 0 ? ' minus' : '') }, num(p.score))))];
}
function inviteSheet() {
  if (S.room) {
    const url = `${location.origin}/?r=${S.room}`;
    return sheet(h('div', { class: 'invite' }, qr(url), h('div', null, h('p', null, tr('舍友扫码，或者打开这个地址：')), h('p', { class: 'addr' }, url), h('p', null, tr('房号 {0}', S.room)))));
  }
  const addrs = Native ? JSON.parse(Native.addresses()) : [location.host];
  if (!addrs.length) return sheet(h('p', null, tr('这台手机还没连 Wi-Fi，也没开热点，别人进不来。打开手机热点后再点一次。')));
  sheet(h('div', { class: 'invite' }, qr('http://' + addrs[0] + '/'), h('div', null, h('p', null, tr('舍友连上同一个 Wi-Fi 或你的热点，扫码或打开：')), addrs.map(a => h('p', { class: 'addr' }, a)),
    Native && h('p', { class: 'dim' }, tr('没装游戏的安卓手机可打开 {0} 下载安装', addrs[0] + '/app.apk')))));
}
function qr(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), s = 6, c = h('canvas', { width: (n + 8) * s, height: (n + 8) * s, role: 'img', 'aria-label': tr('加入房间的二维码') }), g = c.getContext('2d');
  g.fillStyle = '#fff6dc';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * s, (y + 4) * s, s, s);
  return c;
}

// ================= 选角色 =================
function enter(m) {
  mode = m;
  if (m === 'pick') { picker = picker || new Picker(); picker.choose(store.get('avatar', '') || CHARS[Math.floor(Math.random() * CHARS.length)].id); }
  el.panel.replaceChildren(); el.acts.replaceChildren(); el.bid.replaceChildren(); el.hint.textContent = '';
  if (S) draw();
}
function drawPick() {
  const c = picker.char, used = S.players.filter(p => p.id !== S.you && p.av === c.id).map(p => p.name);
  const go = d => { picker.index += d; drawPick(); };
  el.top.replaceChildren(h('span', { class: 'title' }, tr('选一个角色')));
  el.pick.replaceChildren(h('button', { class: 'arrow', 'aria-label': tr('上一个'), onclick: () => go(-1) }, '‹'),
    h('div', { class: 'who' }, h('b', null, c.name), h('small', null, used.length ? tr('{0}也选了', used.join(tr('、'))) : c.line),
      h('button', { class: 'main', onclick: () => { store.set('avatar', c.id); send({ t: 'avatar', a: c.id }); enter('table'); } }, tr('就它了'))),
    h('button', { class: 'arrow', 'aria-label': tr('下一个'), onclick: () => go(1) }, '›'));
}

// ================= 弹层 =================
function closeSheet() { el.sheet.replaceChildren(); }
function sheet(...kids) {
  el.sheet.replaceChildren(h('div', { class: 'back', onclick: e => { if (e.target === e.currentTarget) closeSheet(); } }, h('div', { class: 'paper', role: 'dialog' }, ...kids, h('button', { onclick: closeSheet }, tr('关闭')))));
}
function rulesSheet() { sheet(h('h2', null, MODES[S.mode].join(' · ')), h('ul', null, RULES[S.mode].map(t => h('li', null, tr(t))))); }
function chartSheet() { sheet(h('h2', null, tr('{0}，从大到小', MODES[S.mode][0])), ...chartRows(S.mode, S.m && S.m.name)); }
function rightsSheet() {
  sheet(h('h2',null,tr('疯狂宿舍 · 版权与使用许可')),
    h('b',null,'© 2026 @Touwa-Er10'),
    h('p',null,tr('个人可免费游玩，舍友之间可免费分享未修改的完整安装包。')),
    h('p',null,tr('未经权利人书面许可，禁止将本应用、代码、角色形象、模型、贴图、表情或图标用于商业用途，包括售卖、广告变现、商业游戏和周边商品。')),
    h('p',null,tr('权利人保留自行商用及另行授权的权利。第三方素材与组件遵循各自许可。法律另有规定的，从其规定。')),
    h('small',null,'GitHub · github.com/Touwa-Er10'));
}
function menuSheet() {
  const lobby = S.phase === 'LOBBY', on = store.get('buzz', '1') === '1';
  const shade = h('input', { type: 'range', min: 0, max: 80, value: 80 - store.get('shade', '0'), 'aria-label': tr('画面亮度') });
  shade.addEventListener('input', () => { store.set('shade', 80 - shade.value); applyShade(); });
  const quit = h('button', { class: 'red', onclick: quitRoom }, tr('离开房间'));
  sheet(h('label', { class: 'row' }, h('span', null, tr('画面亮度')), shade),
    h('button', { onclick: () => { store.set('buzz', on ? '0' : '1'); menuSheet(); } }, on ? tr('震动提示：开') : tr('震动提示：关')),
    h('div', { class: 'row' }, ...[['music', tr('音乐'), musicOn()], ['sfx', tr('音效'), sfxOn()]].map(([k, name, yes]) => h('button', { onclick: () => { toggle(k); menuSheet(); } }, `${name}${yes ? tr('：开') : tr('：关')}`))),
    langButton(),
    h('button', {onclick:rightsSheet}, tr('版权与使用许可')),
    S.host && S.m && h('button', { onclick: () => { send({ t: 'settle' }); closeSheet(); } }, tr('收摊，看总分（这一手不算）')),
    S.host && lobby && isMoney(S.mode) && h('button', { onclick: () => { send({ t: 'reset' }); closeSheet(); } }, tr('所有人的分数回到 10,000')),
    S.host && !lobby && h('button', { onclick: () => { send({ t: 'lobby' }); closeSheet(); } }, tr('结束这局，回到房间')),
    S.host && S.players.filter(p => !p.host && !p.gone && (lobby || p.in && !p.on)).map(p => h('button', { onclick: () => { send({ t: 'kick', id: p.id }); closeSheet(); } }, tr('移出 {0}', p.name))),
    S.host && !S.room ? Native && h('button', { class: 'red', onclick: () => Native.home() }, tr('关掉房间')) : quit);
}
let toastT = 0;
function toast(msg, stay) {
  clearTimeout(toastT);
  el.toast.textContent = msg;
  if (msg && !stay) toastT = setTimeout(() => toast(''), 2300);
}
const guestApp = navigator.userAgent.includes('CrazyDormGuest/');
function goHome() {
  if (Native) Native.home();
  else if (guestApp) location.href = 'dorm-lan://home';
}
function quitRoom() {
  leaveRoom(() => {
    if (guestApp || Native) goHome();
    else stop(tr('你已经离开了房间'));
  });
}
// 安卓客人通过系统返回键离开时，也先通知房主释放座位。
if (guestApp) addEventListener('lan-leave', quitRoom);
function stop(msg) {
  over = true;
  toast('');
  stopAudio();
  closeSheet();
  el.frame.style.display = 'none';
  const home = h('div', { id: 'ask' }, h('h1', null, tr('疯狂宿舍')), h('p', { role: 'status' }, msg),
    (Native || guestApp) && h('button', { class: 'main', onclick: goHome }, tr('回到首页')),
    h('button', { class: Native || guestApp ? '' : 'main', onclick: () => location.reload() }, tr('重新加入')));
  document.body.append(home);
}

// ================= 画面循环 =================
/** 手机竖着拿时把整个画面转 90 度，不依赖系统的自动旋转（躺着玩时那个总是乱转） */
function resize() {
  const w = innerWidth, hh = innerHeight, turn = hh > w;
  wide = Math.max(w, hh); high = Math.min(w, hh);
  el.frame.style.cssText = `width:${wide}px;height:${high}px;` + (turn ? `transform:translateX(${w}px) rotate(90deg);` : '');
  const dpr = Math.min(devicePixelRatio || 1, quality);
  renderer.setPixelRatio(dpr);
  renderer.setSize(wide, high, false);
  setResolution(wide, high, 1);
  for (const c of [table && table.camera, picker && picker.camera]) if (c) { c.aspect = wide / high; c.updateProjectionMatrix(); }
}
let ticked = 0, quality = 1.75, lastT = 0, slow = 0, frames = 0;
function loop(t) {
  if (over && S) return;
  requestAnimationFrame(loop);
  const raw = (t - lastT) / 1000, dt = Math.min(0.05, raw);
  if (raw < 0.012) return;
  lastT = t;
  // 太卡就自动降低清晰度
  frames++; if (raw > 0.03) slow++;
  if (frames >= 120) { if (slow > 70 && quality > 1) { quality = Math.max(1, quality - 0.35); resize(); } frames = slow = 0; }
  anim.tick(Math.min(0.25, raw));
  if (mode === 'pick' && picker) {
    if (picker.camera.aspect !== wide / high) { picker.camera.aspect = wide / high; picker.camera.updateProjectionMatrix(); }
    picker.update(dt, anim.now());
    renderer.render(picker.scene, picker.camera);
  } else if (mode === 'table') { table.update(dt); renderer.render(table.scene, table.camera); placeTags(); emo.place(); }
  const left = endAt && S && ((S.phase === 'PLAY' && S.turn === S.you) || (S.chooser === S.you && S.phase === 'SWITCH')) ? Math.ceil((endAt - performance.now()) / 1000) : 0;
  if (left !== ticked) { ticked = left; if (left > 0 && left <= 5) sfx('tick'); }
  el.time.style.transform = `scaleX(${endAt && S && ['PLAY', 'AIM', 'SWITCH'].includes(S.phase) ? Math.max(0, Math.min(1, (endAt - performance.now()) / fullTime)) : 0})`;
}
function pointer(canvas) {
  let x0 = 0, i0 = -1;
  const ndc = e => new THREE.Vector2(e.offsetX / wide * 2 - 1, 1 - e.offsetY / high * 2);
  canvas.addEventListener('pointerdown', e => { x0 = e.offsetX; i0 = mode === 'table' ? table.pickHand(ndc(e)) : -1; });
  canvas.addEventListener('pointerup', e => {
    const dx = e.offsetX - x0;
    if (mode === 'pick') { if (Math.abs(dx) > 30) { picker.index += dx < 0 ? 1 : -1; drawPick(); } return; }
    if (!S || mode !== 'table') return;
    if (S.phase === 'AIM' && S.aim.includes(S.you)) { const id = table.pickSeat(ndc(e)); if (id && who(id).alive) send({ t: 'aim', seq: S.seq, target: id }); return; }
    if (dueling && S.phase === 'PLAY') { const id = table.pickSeat(ndc(e)); if (id && canPick(who(id))) send({ t: 'duel', seq: S.seq, target: id }); return; }
    if (i0 >= 0 && S.phase === 'PLAY' && table.pickHand(ndc(e)) === i0) tapHand(i0);
  });
}

function begin() {
  connect({
    state: onState, error: m => toast(trServer(m.msg)), emote: m => { sfx('pop'); emo.got(m.id, m.e); },
    closed: () => stop(tr('房主已关闭房间')),
    kicked: () => stop(tr('你已经离开了房间')), full: () => stop(tr('房间满了，最多 8 个人')), replaced: () => stop(tr('你在另一个页面打开了游戏')),
    noroom: () => start(tr('这个房间已经散了，或者房号不对')), busy: () => start(tr('服务器上的房间满了，过一会再试')),
    lost: () => { lost = true; toast(tr('连接断了，正在重连…'), true); },
  });
}
/** 进门：填昵称。公网服务器上还要选开房间还是输房号 */
let hall = false;
function start(note) {
  over = true;
  const input = h('input', { type: 'text', maxlength: 8, placeholder: tr('你的昵称'), 'aria-label': tr('昵称'), value: store.get('name', '') }), pickRoom = hall && (note || !room.code);
  const code = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: tr('四位房号'), 'aria-label': tr('房号') });
  const go = create => () => {
    if (pickRoom && !create && !/^\d{4}$/.test(code.value.trim())) { tip.textContent = tr('房号是四位数字'); return; }
    store.set('name', input.value.trim()); store.set('asked', '1');
    if (pickRoom) { room.create = create; room.code = create ? '' : code.value.trim(); }
    box.remove(); over = false; begin();
  };
  const tip = h('p', { role: 'status' }, note || (pickRoom ? tr('开一间，或者输入舍友给的房号') : tr('先起个名字，再挑角色')));
  const box = h('div', { id: 'ask' }, h('h1', null, tr('疯狂宿舍')), tip, input,
    ...(pickRoom ? [h('button', { class: 'main', onclick: go(true) }, tr('开房间')), h('div', { class: 'row' }, code, h('button', { onclick: go(false) }, tr('加入')))] : [h('button', { class: 'main', onclick: go(false) }, tr('进房间'))]));
  box.append(langButton());
  document.body.append(box);
}
async function boot() {
  applyShade();
  try { await document.fonts.load('40px Doodle', '真牌骗子' + tr('真牌骗子')); } catch { /* 字体没来就用系统字体 */ }
  renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
  table = new Table(ui);
  picker = null;
  resize();
  addEventListener('resize', resize);
  pointer(renderer.domElement);
  requestAnimationFrame(loop);
  try { hall = !!(await (await fetch('ping')).json()).hall; } catch { /* 问不到就当是手机开的房间 */ }
  if (hall ? room.code && store.get('asked', '') : store.get('name', '') || store.get('asked', '') || Native) begin(); else start();
}
boot();


