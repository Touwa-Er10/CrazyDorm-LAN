// 模拟多台手机连上真服务器，随机操作（含非法操作、掉线重连、中途离开），检查每局都能打完。
// 用法：node fuzz.mjs 端口 每种人数的局数 模式 [人数]
const port = process.argv[2], games = Number(process.argv[3] || 10);
const url = `ws://127.0.0.1:${port}/ws`;
const rnd = n => Math.floor(Math.random() * n);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stats = {};
const count = k => stats[k] = (stats[k] || 0) + 1;
const fail = m => { console.error('失败：' + m); process.exit(1); };

class Phone {
  constructor(name, host) { this.name = name; this.host = host; this.token = 'token-' + name + '-' + Math.random(); this.connect(); }
  connect() {
    const ws = this.ws = new WebSocket(url);
    this.again = true;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', token: this.token, name: this.name, avatar: '🌙', key: this.host ? 'testhost' : '' }));
    ws.onmessage = e => { if (this.ws === ws) this.on(JSON.parse(e.data)); };
  }
  send(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ seq: this.s?.seq, ...m })); }
  on(m) {
    if (m.t === 'kicked') { this.out = true; return; }
    if (m.t !== 'state') { if (m.t === 'error') count('拒绝：' + m.msg); return; }
    this.check(m);
    const fresh = this.again || this.s?.seq !== m.seq;
    this.again = false;
    this.s = m;
    if (fresh) setTimeout(() => this.act(m), rnd(6));
  }
  check(m) {
    const open = ['REVEAL', 'AIM', 'SWITCH', 'VERDICT'].includes(m.phase);
    for (const p of m.players) if (p.hand || p.dice && !open) fail('泄露了别人的牌');
    if (m.reveal && !open) fail('提前亮牌');
    if (m.phase === 'PLAY') {
      const t = m.players.find(p => p.id === m.turn);
      if (!t.alive) fail('轮到了已出局的人');
      if (!m.dice && !t.cards) fail('轮到了没牌的人');
    }
    if (m.phase === 'OVER') {
      const alive = m.players.filter(p => p.alive);
      if (alive.length > 1 || (alive[0]?.id || 0) !== m.winner) fail('赢家不对');
      if (!m.winner && m.mode !== 'CHAOS') fail('只有「小心也没用」模式能平局');
    }
  }
  act(m) {
    if (m !== this.s && this.s.seq !== m.seq) return;
    if (m.phase === 'VERDICT' && this.host) {
      const p = m.players.find(x=>x.id===m.chooser);
      if (!(p.used & (1 << (m.key-1))) || (p.alive === m.shocked && !p.gone)) fail('电箱状态不符');
      count(m.mode + (m.shocked ? ' 触电' : ' 安全'));
    }
    if (m.phase==='SWITCH' && m.chooser===m.you) {
      const mask=m.players.find(x=>x.id===m.you).used;
      const keys=[1,2,3,4,5,6].filter(k=>!(mask & 1<<(k-1)));
      const key=keys[rnd(keys.length)];
      this.send({t:'press',key:0});
      this.send({t:'press',key});
      this.send({t:'press',key});
      return;
    }
    if (rnd(60) === 0) { this.ws.close(); count('掉线重连'); setTimeout(() => this.connect(), rnd(30)); return; }
    if (m.phase === 'AIM' && m.aim.includes(m.you)) { const o = m.players.filter(p => p.alive && p.id !== m.you); this.send({ t: 'aim', target: rnd(9) ? o[rnd(o.length)].id : m.you }); setTimeout(() => this.send({ t: 'aim', target: o[0].id }), 3); }
    if (m.phase === 'REVEAL' && this.host) count(m.mode + ' ' + m.reveal.kind);
    if (m.phase !== 'PLAY' || m.turn !== m.you) { if (!rnd(5)) this.send({ t: 'liar' }); return; }
    if (rnd(5) === 0) this.send({ t: 'play', cards: [0, 0, 99] });
    if (m.dice) {
      if (m.bid && (m.must || rnd(5) === 0)) return this.send({ t: m.mode === 'DICE_WILD' && rnd(2) ? 'spot' : 'liar' });
      const b = m.bid || { q: 0, f: 6 };
      return this.send(b.f < 6 ? { t: 'bid', q: b.q, f: b.f + 1 } : { t: 'bid', q: b.q + 1, f: 1 + rnd(6) });
    }
    if (m.must || m.last && rnd(4) === 0) return this.send({ t: 'liar' });
    const n = m.mode === 'CHAOS' ? 1 : 1 + rnd(Math.min(3, m.hand.length));
    const idx = m.hand.map((_, i) => i).sort(() => Math.random() - .5).slice(0, n);
    this.send({ t: 'play', cards: idx });
    setTimeout(() => { if (this.s.seq === m.seq) this.send({ t: 'play', cards: [idx[0]] }); }, 5);
  }
}

const host = new Phone('房主', true);
while (!host.s) await sleep(10);
for (const mode of process.argv[4].split(',')) {
  for (const n of (process.argv[5] || '2,3,5,8').split(',').map(Number)) {
    for (let g = 0; g < games; g++) {
      while (host.s.phase !== 'LOBBY') { host.send({ t: 'lobby' }); await sleep(10); }
      host.send({ t: 'mode', mode });
      const guests = Array.from({ length: Math.ceil((n - 1) / 2) }, (_, i) => new Phone('客' + i, false));
      while (host.s.players.length < 1 + guests.length) await sleep(5);
      while (host.s.players.length < n) { host.send({ t: 'bot' }); await sleep(8); }
      // 房主自己也会随机掉线，点击可能丢，所以和真人一样再点一次
      while (host.s.phase === 'LOBBY') { host.send({ t: 'start' }); await sleep(20); }
      if (g % 4 === 3) setTimeout(() => { guests[0].send({ t: 'leave' }); count('中途离开'); }, 100 + rnd(300));
      const t0 = Date.now();
      while (host.s.phase !== 'OVER') { await sleep(10); if (Date.now() - t0 > 45000) fail(`${mode} ${n} 人卡住了：` + JSON.stringify(host.s)); }
      count(mode + ' 打完');
      while (host.s.phase !== 'LOBBY') { host.send({ t: 'lobby' }); await sleep(20); }
      for (const p of host.s.players) if (!p.host) host.send({ t: 'kick', id: p.id });
      while (host.s.players.length > 1) { for (const p of host.s.players) if (!p.host) host.send({ t: 'kick', id: p.id }); await sleep(10); }
      guests.forEach(x => x.ws.close());
    }
  }
}
console.log(stats);
process.exit(0);
