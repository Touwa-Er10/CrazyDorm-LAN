// 德州和炸金花：筹码、公共牌、下注和摊牌的动作。规则和算分都在服务器。
import { THREE, V, Kit, canvasTexture, ring, scribble, crayonMat, paint } from './gfx.js';
import { TABLE_Y } from './room.js';
import { Card } from './cards.js';
import { run, later, ease } from './anim.js';
import { sfx } from './sound.js';

const VALUE = [[5000, '#8f6fe0'], [1000, '#ffcf3d'], [500, '#49b3f2'], [100, '#f0654a'], [50, '#fff3d6']];
const POT = V(0, TABLE_Y + 0.02, 0.6), BOARD_Z = 0.1, DECK = V(0, TABLE_Y + 0.08, -0.1);
export const num = n => n.toLocaleString('en-US');

const chipMesh = new Map();
function chip(color) {
  if (!chipMesh.has(color)) {
    const k = new Kit().cyl(0.085, 0.085, 0.032, color, [0, 0, 0], [0, 0, 0], 18).cyl(0.05, 0.05, 0.036, '#fffaf0', [0, 0, 0], [0, 0, 0], 14);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; k.box(0.026, 0.034, 0.034, '#fffaf0', [Math.cos(a) * 0.076, 0, Math.sin(a) * 0.076], [0, -a, 0], 0.004); }
    chipMesh.set(color, k.mesh({ gap: 0.02, scale: 1.2, paper: '#fff6e0', glow: 0.12 }, 1.5));
  }
  return chipMesh.get(color).clone();
}
/** 把一个数额堆成筹码，最多四摞，每摞不超过 8 个 */
function stack(n) {
  const g = new THREE.Group();
  let col = 0;
  for (const [v, c] of VALUE) {
    const k = Math.min(8, Math.floor(n / v));
    n %= v;
    if (!k || col > 3) continue;
    const x = (col % 2) * 0.19, z = Math.floor(col / 2) * 0.19;
    for (let i = 0; i < k; i++) { const m = chip(c); m.position.set(x + Math.sin(i * 7) * 0.006, 0.016 + i * 0.034, z + Math.cos(i * 5) * 0.006); m.rotation.y = i * 1.3; g.add(m); }
    col++;
  }
  g.children.forEach(m => { m.position.x -= Math.min(1, col - 1) * 0.095; });
  g.scale.setScalar(1.3);
  return g;
}
function button() {
  const m = new Kit().cyl(0.1, 0.1, 0.04, '#fffaf0', [0, 0.02, 0], [0, 0, 0], 20).mesh({ gap: 0, glow: 0.15 }, 1.8);
  const face = new THREE.Mesh(paint(new THREE.PlaneGeometry(0.17, 0.17), '#ffffff'), crayonMat({ gap: -0.1, glow: 0.2, cut: 0.4, map: canvasTexture(96, 96, g => { g.fillStyle = '#d8417e'; g.font = '66px Doodle'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tr('庄'), 48, 50); scribble(g, ring(48, 48, 43), 4, '#d8417e', 1, 1); }) }));
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.044;
  m.add(face);
  return m;
}

export class Money {
  constructor(table) { this.t = table; this.reset(); }
  reset() { this.bets = new Map(); this.pot = null; this.potSum = 0; this.board = []; this.event = 0; this.on = false; }
  edge(id) { return this.t.spot(id, 1.25); }
  betSpot(id) { const p = this.t.spot(id, 0.93); if (!this.t.seats.has(id)) p.set(-0.62, p.y, 0.86); return p; }
  put(n, at) { const g = stack(n); g.position.copy(at); this.t.props.add(g); return g; }
  fly(g, from, to, delay = 0, done) { later(delay, () => sfx('chip')); g.visible = delay === 0; run(0.4, t => { g.visible = true; g.position.lerpVectors(from, to, t); g.position.y += Math.sin(t * Math.PI) * 0.22; }, { delay, done }); }

  /** 发牌、下底注 */
  deal(s, quick) {
    const T = this.t, m = s.m;
    T.clearRound();
    this.reset();
    this.on = true;
    T.shot('money');
    const others = [...T.seats.values()].filter(x => x.p.fold === false), n = Math.max(...s.players.map(p => p.cards || 0), 2);
    let k = 0;
    for (let i = 0; i < n; i++) {
      for (const seat of others) T.giveCard(seat, i, n, quick ? 0 : 0.06 * k++, quick);
      if (m.hand[i]) T.takeCard(m.hand[i] === '?' ? 'back' : m.hand[i], quick ? 0 : 0.06 * k++, quick);
    }
    const d = button(), dp = T.spot(m.dealer, 1.12), seat = T.seats.get(m.dealer);
    d.position.copy(dp).add(seat ? V(Math.cos(seat.a), 0, Math.sin(seat.a)).multiplyScalar(-0.42) : V(-0.95, 0, -0.25));
    T.props.add(d);
    this.event = m.act ? m.act.no : 0;
    this.sync(s, true, !quick);
    if (m.board) m.board.forEach((c, i) => this.flip(c, i, 0, true));
    const open = m.hand[0] && m.hand[0] !== '?';
    if (quick) { T.handUp = open; T.hand.forEach(h => { h.flip = open ? 0 : 1; }); if (this.mine(s).fold) T.stow = 0.75; }
    else if (open) later(0.06 * k + 0.5, () => T.lift(true));
  }
  mine(s) { return s.players.find(p => p.id === s.you) || {}; }

  /** 桌上的筹码和状态对齐 */
  sync(s, still, intro) {
    const flat = s.mode === 'GOLDEN'; // 炸金花直接往中间扔
    let out = 0;
    for (const p of s.players) {
      const want = flat ? 0 : p.bet || 0, old = this.bets.get(p.id), have = old ? old.n : 0;
      out += want;
      if (want === have) continue;
      if (old) { if (want < have && !still) this.fly(old.g, old.g.position.clone(), POT, 0, () => old.g.removeFromParent()); else if (want < have || still) old.g.removeFromParent(); }
      this.bets.delete(p.id);
      if (!want) continue;
      const to = this.betSpot(p.id), g = this.put(want, to);
      if (!still || intro) { this.fly(g, this.edge(p.id), to, 0, old ? () => old.g.removeFromParent() : null); }
      else if (old) old.g.removeFromParent();
      this.bets.set(p.id, { g, n: want });
    }
    const pot = s.m.pot - out;
    if (pot === this.potSum) return;
    const grow = () => { if (this.pot) this.pot.removeFromParent(); this.pot = pot ? this.put(pot, POT) : null; };
    this.potSum = pot;
    if (still && !intro) return grow();
    if (flat) {
      const ids = intro ? s.players.filter(p => p.put).map(p => p.id) : s.m.act ? [s.m.act.id] : [];
      ids.forEach(id => { const g = this.put(intro ? 100 : Math.max(50, s.m.act.n), POT); this.fly(g, this.edge(id), POT, 0, () => g.removeFromParent()); });
    }
    later(0.4, grow);
  }

  /** 翻开第 i 张公共牌 */
  flip(kind, i, delay, quick) {
    const c = new Card(kind, 0.3), to = V((i - 2) * 0.43, TABLE_Y + 0.2, BOARD_Z), end = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, 0, 0)), start = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.95, Math.PI, 0));
    c.scale.setScalar(1.12);
    c.position.copy(to);
    c.quaternion.copy(end);
    this.t.props.add(c);
    this.board[i] = c;
    if (quick) return;
    c.visible = false;
    later(delay, () => sfx('flip'));
    run(0.45, t => { c.visible = true; c.position.lerpVectors(DECK, to, Math.min(1, t * 1.4)); c.position.y += Math.sin(t * Math.PI) * 0.2; c.quaternion.slerpQuaternions(start, end, t); }, { delay });
  }

  /** 同一手牌里的新状态：演出动作，翻新的公共牌 */
  step(s) {
    const T = this.t, m = s.m, a = m.act;
    this.sync(s);
    if (a && a.no !== this.event) { this.event = a.no; this.act(s, a); }
    for (const p of s.players) if (p.fold && !(a && a.k === 'duel' && a.lose === p.id)) this.fold(p.id, s);
    if (m.board) for (let i = this.board.length, k = 0; i < m.board.length; i++, k++) this.flip(m.board[i], i, 0.45 + k * (m.runout ? 0.9 : 0.22));
    this.look(s);
  }
  /** 炸金花：自己看牌 */
  look(s) {
    const T = this.t;
    if (!T.hand.length || T.hand[0].kind !== 'back' || s.m.hand[0] === '?') return;
    T.hand.forEach((h, i) => { h.kind = s.m.hand[i]; h.card.show(h.kind); });
    T.lift(true);
  }
  act(s, a) {
    const T = this.t, m = s.m, ui = T.ui, seat = T.seats.get(a.id), gold = s.mode === 'GOLDEN';
    const text = { check: tr('过'), call: tr('跟 {0}', num(a.n)), raise: tr(gold ? '加注 {0}' : '加到 {0}', num(a.n)), cap: tr('封顶！{0}', num(a.n)), fold: tr('不要了'), look: tr('看牌了'), duel: tr('比牌 {0}', num(a.n)) }[a.k];
    ui.bubble(a.id, text, a.k === 'cap' || a.k === 'duel');
    if (seat && ['call', 'raise', 'cap', 'check'].includes(a.k)) {
      const rest = seat.actor.hands[1].clone(), out = V(0.12, 0.74, 1.0);
      run(0.55, t => { seat.actor.hands[1] = rest.clone().lerp(out, Math.sin(t * Math.PI)); });
    }
    if (seat && a.k === 'look') run(1, t => { seat.actor.nod = 0.28 * Math.sin(t * Math.PI); });
    if (a.k === 'check' || a.k === 'fold') sfx(a.k === 'check' ? 'tick' : 'card');
    if (a.k === 'cap') ui.buzz([60]);
    if (a.k === 'duel') {
      T.point(a.id, a.at);
      if (m.versus) later(0.95, () => ui.versus(m.versus));
      later(0.95, () => { sfx('bad'); ui.bubble(a.lose, tr('比输了…')); T.shock(a.lose); if (a.lose === s.you) ui.buzz([120]); });
      later(1.5, () => { this.fold(a.lose, s); if (seat) seat.actor.hands[1] = V(0.17, 0.7, 0.58); });
    }
  }
  fold(id, s) {
    const T = this.t, seat = T.seats.get(id);
    if (!seat) { if (id === s.you) T.stow = 0.75; return; }
    if (!seat.fan.length) return;
    const cards = seat.fan;
    seat.fan = [];
    cards.forEach((c, i) => {
      T.scene.attach(c);
      const from = c.position.clone(), to = V(0.1 * i, TABLE_Y + 0.05, -0.35), r = c.rotation.clone();
      run(0.4, t => { c.position.lerpVectors(from, to, t); c.rotation.set(r.x + (Math.PI / 2 - r.x) * t, r.y, r.z + t * 2); c.scale.setScalar(0.72 * (1 - t * 0.6)); }, { delay: i * 0.05, done: () => c.removeFromParent() });
    });
    seat.actor.hands = seat.actor.restHands();
    seat.actor.nod = 0;
  }

  /** 一手打完：亮牌、报牌型、分池 */
  show(s, quick) {
    const T = this.t, m = s.m, r = m.result, shown = r.filter(x => x.cards), wins = r.filter(x => x.win), duel = m.act && m.act.k === 'duel';
    const t0 = quick ? 0 : (m.runout ? 0.6 + m.runout * 0.9 : 0.5) + (duel ? 1.3 : 0), small = T.seats.size > 4 ? 0.78 : 1;
    if (T.hand.length && T.hand[0].kind === 'back') later(t0, () => this.look(s));
    if (shown.some(x => x.id === s.you)) later(t0, () => { T.stow = 0; T.lift(true); });
    shown.forEach((x, k) => {
      const seat = T.seats.get(x.id), d = t0 + 0.25 + k * 0.35;
      later(d + 0.35, () => T.ui.bubble(x.id, tr(x.name), x.win, 5));
      if (!seat) return;
      later(d, () => { sfx('flip'); seat.fan.forEach(c => c.removeFromParent()); seat.fan = []; seat.actor.hands = seat.actor.restHands(); });
      const base = T.spot(x.id, 1.02), n = x.cards.length;
      x.cards.forEach((kind, i) => {
        const c = new Card(kind, 0.35), to = base.clone().add(V((i - (n - 1) / 2) * 0.33 * small, 0.45 * small, i * 0.012)), q = aimCam(to, T), q0 = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI));
        c.scale.setScalar(small);
        c.visible = false;
        T.props.add(c);
        run(quick ? 0 : 0.4, t => { c.visible = true; c.position.copy(to); c.position.y += Math.sin(t * Math.PI) * 0.2; c.quaternion.slerpQuaternions(q0, q, t); }, { delay: d + i * 0.06 });
      });
    });
    const t1 = t0 + 0.7 + shown.length * 0.35;
    later(t1, () => {
      const me = r.find(x => x.id === s.you), names = wins.map(x => T.ui.name(x.id)).join(tr('、')), kind = wins[0].name;
      T.ui.say(tr(wins.length > 1 ? '{0}平分了 {1}' : '{0}赢了 {1}', names, num(m.pot)) + (kind ? ' · ' + tr(kind) : ''), me && me.win ? 'ok' : me && me.d < 0 ? 'bad' : '', 3.2);
      sfx(me && me.win ? 'win' : me && me.d < 0 ? 'bad' : 'good');
      T.ui.scored();
      for (const b of this.bets.values()) b.g.removeFromParent();
      this.bets.clear();
      if (this.pot) this.pot.removeFromParent();
      this.pot = null; this.potSum = 0;
      wins.forEach(w => { const g = this.put(Math.floor(m.pot / wins.length), POT); if (quick) g.position.copy(this.betSpot(w.id)); else this.fly(g, POT, this.betSpot(w.id)); });
      const top = T.seats.get(wins[0].id);
      if (top) T.cheer = top;
      if (me && me.win) T.ui.buzz([60, 60, 60]);
    });
  }
}
/** 牌面正对镜头 */
function aimCam(p, T) { return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(T.cam.pos, p, V(0, 1, 0))); }
