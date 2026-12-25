// 比大小的提示：摊牌后的排名和理由，还有随时能看的牌型表。大小由服务器算好，这里只负责说清楚。
const RED = 'hd', SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
const face = c => c[0] === 'T' ? '10' : c[0];
// 花色后面的 \uFE0E 是让手机按文字画，不要变成彩色表情
const card = (c, key) => h('span', { class: 'card' + (RED.includes(c[1]) ? ' r' : '') + (key ? ' key' : '') }, face(c), h('i', null, SUIT[c[1]] + '\uFE0E'));
const cards = (list, key = -1) => h('span', { class: 'cards' }, list.map((c, i) => card(c, i === key)));

/** list：{ id, win, out, name, text, best, value }，out 表示中途比牌已经输掉 */
export function compareBox(list, nameOf) {
  const order = [...list].sort((a, b) => b.win - a.win || b.value - a.value), top = order[0];
  const wins = order.filter(x => x.win), next = order.find(x => !x.win && x.value <= top.value);
  let why = '', key = -1;
  if (wins.length > 1) why = tr('一样大，平分');
  else if (next && next.value === top.value) why = tr('一样大，主动比的人输');
  else if (next && next.name !== top.name) why = tr('{0}大过{1}', tr(top.name), tr(next.name));
  else if (next) {
    key = top.best.findIndex((c, i) => c[0] !== next.best[i][0]);
    why = tr('都是{0}，{1} 大过 {2}', tr(top.name), face(top.best[key]), face(next.best[key]));
  }
  let place = 0, count = 0;
  const rows = order.map((x, i) => {
    // 牌比赢家大却没赢，只可能是先跟别人比输了，不排名次
    const early = x.value > top.value;
    if (!early) { count++; if (!i || x.value !== order[i - 1].value || x.win !== order[i - 1].win) place = count; }
    return h('div', { class: 'line' + (x.win ? ' top' : '') }, h('span', null, early ? '–' : place), h('b', null, nameOf(x.id)), h('span', null, early ? tr('先比输了') : trServer(x.text)), cards(x.best, x === top || x === next ? key : -1));
  });
  return why ? [...rows, h('p', null, why)] : rows;
}

const CHART = {
  HOLDEM: [['皇家同花顺', 'As Ks Qs Js Ts'], ['同花顺', '9h 8h 7h 6h 5h'], ['四条', 'Ks Kh Kd Kc 3s'], ['葫芦', 'Qs Qh Qd 8s 8h'], ['同花', 'Ad Jd 8d 5d 2d'], ['顺子', '9s 8h 7d 6c 5s'], ['三条', '7s 7h 7d Kc 2s'], ['两对', 'Js Jh 4d 4c As'], ['一对', 'Ts Th Ad 8c 3s'], ['高牌', 'As Jh 8d 5c 2s']],
  GOLDEN: [['豹子', '8s 8h 8d'], ['同花顺', '7h 6h 5h'], ['金花', 'Kd 9d 4d'], ['顺子', '9s 8h 7d'], ['对子', 'Qs Qh 5d'], ['单张', 'As Jh 6d']],
};
export function chartRows(mode, now) {
  return [h('div', { class: 'chart' }, CHART[mode].map(([name, list], i) => h('div', { class: name === now ? 'now' : '' }, h('span', null, i + 1), h('b', null, tr(name) + (name === now ? tr('（你）') : '')), cards(list.split(' '))))),
    h('p', null, tr('牌型一样就从最大的一张开始比，点数从大到小是 A K Q J 10 到 2，花色不分大小。') + (mode === 'HOLDEM' ? tr('桌上加手里一共七张，只算最大的五张。') : tr('A23 是最小的顺子。')))];
}
