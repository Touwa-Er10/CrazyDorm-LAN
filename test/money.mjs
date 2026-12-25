// 德州、炸金花的随机测试：多间房同时开，乱点、乱填数字、掉线、离开、中途加入，每一步都对账。
// 服务器要用公网模式启动。用法：node money.mjs 端口 每间手数 [人数,人数…]
const [, , port, hands = 60, sizes = '2,3,5,8'] = process.argv;
const rnd = n => Math.floor(Math.random() * n), sleep = ms => new Promise(r => setTimeout(r, ms));
const stats = {}, count = k => stats[k] = (stats[k] || 0) + 1;
const fail = (m, s) => { console.error('失败：' + m, JSON.stringify(s)); process.exit(1); };
const CAP = { HOLDEM: 5000, GOLDEN: 8100 };

class Phone {
  constructor(room) { this.room = room; this.token = 'token-' + Math.random(); this.name = '客' + rnd(99); this.connect(); }
  connect() {
    this.again = true;
    const ws = this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', token: this.token, name: this.name, ...(this.room ? { room: this.room } : { create: true }) }));
    ws.onmessage = e => { if (this.ws === ws) this.on(JSON.parse(e.data)); };
  }
  send(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ seq: this.s?.seq, ...m })); }
  on(m) {
    if (m.t === 'error') return count('拒绝：' + m.msg.replace(/\d+/g, 'N'));
    if (m.t === 'noroom') fail('房间不见了', this.room);
    if (m.t !== 'state') return;
    this.room = m.room;
    const fresh = this.again || this.s?.seq !== m.seq;
    this.again = false;
    this.check(m);
    this.s = m;
    if (fresh) setTimeout(() => this.s.seq === m.seq && this.act(m), rnd(8));
  }
  check(m) {
    if (!m.m) return;
    const g = m.m, sum = m.players.reduce((n, p) => n + p.score, 0) + (g.result ? 0 : g.pot), key = m.round + m.players.map(p => p.id).join();
    if (this.key === key && this.sum !== sum) fail(`总分变了 ${this.sum} → ${sum}`, m);
    this.key = key; this.sum = sum;
    if (JSON.stringify(m.players).includes('hand')) fail('泄露手牌', m);
    if (m.mode === 'GOLDEN' && !g.seen && !g.result && g.hand.some(c => c !== '?')) fail('没看牌就知道牌', m);
    for (const p of m.players) if (p.put > CAP[m.mode] || p.put < 0 || !Number.isInteger(p.score)) fail('超过封顶', m);
    if (m.phase === 'PLAY') { const t = m.players.find(p => p.id === m.turn); if (!t || t.fold || t.gone) fail('轮到了不该动的人', m); }
    if (g.versus && (!g.versus.some(v => v.id === m.you) || g.versus.length !== 2)) fail('别人比牌的结果泄露了', m);
    if (g.board && ![0, 3, 4, 5].includes(g.board.length)) fail('公共牌张数不对', m);
    if (g.result) {
      if (g.result.reduce((n, r) => n + r.d, 0) !== 0) fail('输赢加起来不是 0', m);
      if (!g.result.some(r => r.win)) fail('没有赢家', m);
      for (const r of g.result) if (r.cards && m.players.find(p => p.id === r.id)?.fold && m.mode === 'HOLDEM') fail('亮了弃掉的牌', m);
      const best = Math.max(...g.result.filter(r => r.cards && !r.out).map(r => r.value));
      for (const r of g.result) if (r.cards && !r.out && r.win !== (r.value === best)) fail('赢的不是最大的牌', m);
      const all = g.result.flatMap(r => r.cards || []).concat(g.board || []); if (new Set(all).size !== all.length) fail('有重复的牌', m);
    }
  }
  act(m) {
    if (!rnd(150)) { this.ws.close(); count('掉线重连'); setTimeout(() => this.connect(), rnd(60)); return; }
    if (m.phase !== 'PLAY' || !m.m) return;
    const g = m.m, others = m.players.filter(p => p.id !== m.you && p.put && !p.fold);
    if (!rnd(6)) this.send({ t: 'look' });
    if (m.turn !== m.you) { if (!rnd(6)) this.send({ t: 'fold' }); return; }
    if (!rnd(5)) this.send([{ t: 'raise', to: -500 }, { t: 'raise', to: 1e12 }, { t: 'raise', to: 333 }, { t: 'raise', to: 'abc' }, { t: 'duel', target: m.you }, { t: 'liar' }][rnd(6)]);
    const x = rnd(10);
    if (x < 1) this.send({ t: 'fold' });
    else if (x < 5 && m.mode === 'HOLDEM' && g.bet < g.max) this.send({ t: 'raise', to: [g.min, g.max, Math.min(g.max, g.min + rnd(40) * 50)][rnd(3)] });
    else if (x < 4 && m.mode === 'GOLDEN' && g.unit < 500) this.send({ t: 'raise', to: g.units[rnd(4)] });
    else if (x < 6 && g.duel && others.length) this.send({ t: 'duel', target: others[rnd(others.length)].id });
    else this.send({ t: 'call' });
    setTimeout(() => this.s.seq === m.seq && this.send({ t: 'call' }), 25);
  }
}

async function room(mode, n) {
  const host = new Phone(); while (!host.s) await sleep(5);
  const boss = () => all.find(p => p.s?.host) || host, all = [host];
  for (let i = 1; i < Math.max(2, Math.ceil(n * .7)); i++) all.push(new Phone(host.room));
  while (host.s.players.length < all.length) await sleep(5);
  host.send({ t: 'mode', mode }); for (let i = all.length; i < n; i++) host.send({ t: 'bot' });
  await sleep(50);
  let seen = 0, last = 0, t0 = Date.now(), low = 0;
  while (seen < hands) {
    const b = boss();
    if (b.s.phase === 'LOBBY') b.send({ t: 'start' });
    if (b.s.round !== last && b.s.phase === 'SHOW') { last = b.s.round; seen++; t0 = Date.now(); count(mode + ' 手'); for (const p of b.s.players) low = Math.min(low, p.score);
      if (!rnd(25) && all.length > 2) { const p = all.splice(1 + rnd(all.length - 1), 1)[0]; p.send({ t: 'leave' }); count('离开'); setTimeout(() => all.push(new Phone(host.room)), 40); }
      if (!rnd(25)) { b.send({ t: 'settle' }); await sleep(20); if (!b.s.winner && b.s.phase === 'OVER') fail('结算没有第一名', b.s); b.send({ t: 'again' }); count('收摊再开'); } }
    if (Date.now() - t0 > 20000) fail('卡住了', b.s);
    await sleep(4);
  }
  return `${mode} ${n} 人 ${seen} 手，最低 ${low} 分`;
}
console.log((await Promise.all(['HOLDEM', 'GOLDEN'].flatMap(m => sizes.split(',').map(n => room(m, +n))))).join('\n'));
console.log(stats);
process.exit(0);
