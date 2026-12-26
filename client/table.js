// 牌桌：把服务器发来的状态演成动作。规则不在这里。
import { THREE, V, light, inked, crayonMat, paint } from './gfx.js';
import { buildRoom, stool, TABLE_Y, SEAT_R, STOOL_Y } from './room.js';
import { Actor, CHARS } from './chars.js';
import { Card, CARD_W, CARD_H, makeDie } from './cards.js';
import { reaction, puff } from './electric.js';
import { Money } from './chips.js';
import { run, later, ease, now } from './anim.js';
import { sfx } from './sound.js';

const PILE = V(0, TABLE_Y + 0.02, 0.28), DECK = V(0, TABLE_Y + 0.08, -0.1);
const HAND_D = 1.25; // 手牌离镜头多远
const cupGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.34, 20);

export class Table {
  constructor(ui) {
    this.ui = ui;
    this.scene = new THREE.Scene();
    this.room = buildRoom(this.scene);
    this.camera = new THREE.PerspectiveCamera(50, 2, 0.05, 60);
    this.scene.add(this.camera);
    this.cam = { pos: V(0, 2.4, 3.6), look: V(0, 0.95, -0.7) };
    this.camNow = { pos: this.cam.pos.clone(), look: this.cam.look.clone() };
    this.seats = new Map();
    this.hand = []; // 我的牌 {card, sel, at}
    this.handUp = false;
    this.myDice = [];
    this.pile = [];
    this.props = new THREE.Group(); // 每轮清掉的小东西
    this.scene.add(this.props);
    this.lampLevel = 1;
    this.sign = new Card('back', 0.25); // 立在桌上的“真牌”
    this.sign.scale.setScalar(1.25);
    this.sign.visible = false;
    this.scene.add(this.sign);
    this.money = new Money(this);
    this.shot('table');
  }

  // ================= 镜头 =================
  shot(name, at) {
    const P = {
      table: [V(0, 2.32, 3.45), V(0, 0.9, -0.75)],
      lobby: [V(0.2, 2.35, 4.9), V(1.55, 0.95, -0.4)],
      pile: [V(0, 2.15, 1.75), V(0, 0.75, -0.1)],
      dice: [V(0, 4.0, 1.9), V(0, 0.7, -0.05)],
      money: [V(0, 2.72, 3.1), V(0, 0.82, -0.62)],
      ghost: [V(0, 2.9, 3.9), V(0, 0.8, -0.7)],
    }[name] || [V(at.x * 0.1, 2.0, 2.3), V(at.x * 0.8, 1.2, at.z * 0.8)];
    this.cam = { pos: P[0], look: P[1] };
  }

  // ================= 座位 =================
  syncSeats(s) {
    const lobby = s.phase === 'LOBBY';
    const list = s.players.filter(p => lobby || p.in);
    const mine = list.findIndex(p => p.id === s.you);
    const order = mine < 0 ? list : [...list.slice(mine + 1), ...list.slice(0, mine)];
    this.me = mine < 0 ? null : list[mine];
    const n = order.length, step = n > 1 ? Math.min(n < 4 ? 78 : 60, 212 / (n - 1)) : 0;
    const taken = new Set(list.map(p => p.av).filter(a => CHARS.some(c => c.id === a)));
    for (const [id, seat] of this.seats) if (!order.some(p => p.id === id)) { seat.root.removeFromParent(); this.ui.dropTag(id); this.seats.delete(id); }
    order.forEach((p, i) => {
      const a = (i - (n - 1) / 2) * step * Math.PI / 180;
      let av = p.av;
      if (!CHARS.some(c => c.id === av)) { // 电脑玩家：挑一个没人用的
        const free = CHARS.find(c => !taken.has(c.id)) || CHARS[p.id % CHARS.length];
        av = free.id;
        taken.add(av);
      }
      let seat = this.seats.get(p.id);
      if (!seat) {
        const root = new THREE.Group(), actor = new Actor(av);
        actor.root.position.y = STOOL_Y - 0.16;
        root.add(actor.root);
        this.scene.add(root);
        seat = { id: p.id, root, actor, fan: [], fanAt: new THREE.Group(), a };
        seat.fanAt.position.set(0, 0.86, 0.6);
        seat.fanAt.rotation.x = -0.25;
        actor.body.add(seat.fanAt);
        this.seats.set(p.id, seat);
        if (lobby) run(0.5, t => { actor.root.position.y = STOOL_Y - 0.16 + (1 - t) * 1.6; }, { e: ease.back });
      }
      if (seat.actor.id !== av || !seat.stool) {
        seat.actor.set(av);
        if (seat.stool) seat.stool.removeFromParent();
        seat.stool = stool(seat.actor.suit);
        seat.root.add(seat.stool);
      }
      seat.a = a;
      seat.p = p;
      seat.root.position.set(Math.sin(a) * SEAT_R, 0, -Math.cos(a) * SEAT_R);
      seat.root.rotation.y = -a;
      if (seat.p.in && !seat.actor.root.visible && this.money.on) this.stand(seat);
    });
  }
  /** 桌上属于某个人的位置（世界坐标） */
  spot(id, r = 0.98) {
    const seat = this.seats.get(id);
    return seat ? V(Math.sin(seat.a) * r, TABLE_Y + 0.02, -Math.cos(seat.a) * r) : V(0, TABLE_Y + 0.02, r);
  }
  headPos(id, up = 1.95) {
    const seat = this.seats.get(id);
    if (!seat) return null;
    const tall = { shroom: 0.1, tako: 0.3, tv: 0.25 }[seat.actor.id] || 0;
    return seat.root.localToWorld(V(0, up + tall, 0));
  }

  // ================= 每轮开头 =================
  clearRound() {
    this.props.clear();
    this.money.reset();
    for (const c of this.pile) c.removeFromParent();
    this.pile = [];
    for (const seat of this.seats.values()) { seat.fan.forEach(c => c.removeFromParent()); seat.fan = []; if (seat.dice) seat.dice = null; seat.actor.hands = seat.actor.restHands(); seat.actor.tilt = seat.actor.nod = 0; }
    this.hand.forEach(h => h.card.removeFromParent());
    this.hand = [];
    this.myDice.forEach(d => d.removeFromParent());
    this.myDice = [];
    this.sign.visible = false;
    this.handUp = false;
    this.stow = 0;
  }

  /** 发牌。quick 表示断线回来，直接摆好 */
  deal(s, quick) {
    this.clearRound();
    this.shot(this.me && this.me.alive ? 'table' : 'ghost');
    if (s.dice) return this.dealDice(s, quick);
    const others = [...this.seats.values()].filter(x => x.p.alive), most = Math.max(...s.players.map(p => p.cards));
    let k = 0;
    for (let i = 0; i < most; i++) {
      for (const seat of others) if (i < seat.p.cards) this.giveCard(seat, i, seat.p.cards, quick ? 0 : 0.045 * k++, quick);
      if (i < s.hand.length) this.takeCard(s.hand[i], quick ? 0 : 0.045 * k++, quick);
    }
    const t0 = quick ? 0 : 0.045 * k + 0.35;
    this.sign.show(s.table);
    this.sign.visible = true;
    this.sign.position.set(-0.5, TABLE_Y + 0.32, -0.12);
    this.sign.rotation.set(-0.2, Math.PI, 0);
    if (quick) { this.sign.rotation.y = 0; this.handUp = true; return; }
    run(0.55, t => { this.sign.rotation.y = Math.PI * (1 - t); this.sign.position.y = TABLE_Y + 0.32 + Math.sin(t * Math.PI) * 0.35; }, { delay: t0 });
    later(t0 + 0.3, () => this.ui.say(tr('这轮的真牌是 {0}', s.table), '', 1.4));
    if (s.hand.length) later(t0 + 0.5, () => { if (!this.handUp) this.ui.hint(tr('点一下牌，拿起来看')); });
    later(t0 + 2.3, () => this.lift(true)); // 忘了点也会自动拿起来
  }
  giveCard(seat, i, n, delay, quick) {
    const c = new Card('back');
    c.scale.setScalar(0.72);
    seat.fanAt.add(c);
    seat.fan.push(c);
    this.layFan(seat, n);
    if (quick) return;
    later(delay, () => sfx('card'));
    const to = c.position.clone(), rz = c.rotation.z, from = seat.fanAt.worldToLocal(DECK.clone());
    c.visible = false;
    run(0.32, t => { c.visible = true; c.position.lerpVectors(from, to, t); c.position.y += Math.sin(t * Math.PI) * 0.25; c.rotation.z = rz + (1 - t) * 4; }, { delay, e: ease.out });
  }
  layFan(seat, n = seat.fan.length) {
    seat.fan.forEach((c, i) => {
      const k = i - (n - 1) / 2;
      c.position.set(k * 0.105, -Math.abs(k) * 0.022, i * 0.006);
      c.rotation.set(0, Math.PI, k * 0.13); // 背面朝桌子
    });
    seat.actor.hands = n ? [V(-0.13 - n * 0.02, 0.7, 0.58), V(0.13 + n * 0.02, 0.7, 0.58)] : seat.actor.restHands();
  }
  takeCard(kind, delay, quick) {
    const card = new Card(kind, 0.78);
    this.camera.add(card);
    const h = { card, kind, sel: false, fly: quick ? 1 : 0, from: null, flip: quick ? 0 : 1 };
    this.hand.push(h);
    card.visible = quick;
    if (!quick) later(delay, () => sfx('card'));
    if (!quick) run(0.36, t => { if (!h.from) { this.camera.updateMatrixWorld(); h.from = this.camera.worldToLocal(DECK.clone()); card.visible = true; } h.fly = t; }, { delay, e: ease.out });
  }
  /** 拿起或盖下自己的牌 */
  lift(up) {
    if (this.handUp === up || !this.hand.length) return;
    this.handUp = up;
    sfx('flip');
    if (up) this.ui.hint('');
    else this.hand.forEach(h => { h.sel = false; });
    this.hand.forEach((h, i) => { const a = h.flip, b = up ? 0 : 1; run(0.32, t => { h.flip = a + (b - a) * t; }, { delay: i * 0.05 }); });
    this.ui.changed();
  }
  layHand(dt) {
    this.stowNow = (this.stowNow || 0) + ((this.stow || 0) - (this.stowNow || 0)) * (1 - Math.exp(-dt * 6));
    const c = this.camera, h = 2 * HAND_D * Math.tan(c.fov * Math.PI / 360), w = h * c.aspect, n = this.hand.length;
    const cw = Math.min(h * 0.235, w * 0.55 / Math.max(5, n)), scale = cw / CARD_W, ch = CARD_H * scale;
    this.hand.forEach((x, i) => {
      const k = i - (n - 1) / 2, low = x.flip;
      const y = -h / 2 + ch * (0.42 - 0.24 * low) - Math.abs(k) * cw * 0.05 + (x.sel ? ch * 0.24 : 0) - this.stowNow * ch;
      const to = V(k * cw * 0.9 - (this.money.on && n===2 && (!this.adjusting || c.aspect>=2.35) ? w*.067 : 0), y, -HAND_D + i * 0.004);
      if (x.fly < 1 && x.from) to.lerpVectors(x.from, to, x.fly);
      if (x.now === undefined || x.fly < 1) x.now = to; else x.now.lerp(to, 1 - Math.exp(-dt * 16));
      x.card.position.copy(x.now);
      x.card.scale.setScalar(scale * (0.55 + 0.45 * x.fly));
      x.card.rotation.set(0, Math.PI * low, -k * 0.055 * (1 - low));
    });
    const d = h * 0.17;
    this.myDice.forEach((m, i) => { m.position.set((i - (this.myDice.length - 1) / 2) * d * 1.3, -h / 2 + d * 0.72 + ((m.userData.up || 0) - this.stowNow * 0.4) * h, -HAND_D); m.rotation.set(Math.PI / 2 - 0.35, m.userData.spin || 0, 0); m.scale.setScalar(d); });
  }

  // ================= 骰子 =================
  dealDice(s, quick) {
    for (const seat of this.seats.values()) if (seat.p.alive) this.addCup(seat.id, quick);
    if (!s.dice.length) return;
    s.dice.forEach((n, i) => {
      const m = makeDie(n, 0.1, 0.7);
      this.camera.add(m);
      this.myDice.push(m);
      if (quick) return;
      m.userData.up = -0.5;
      run(0.5, t => { m.userData.up = -0.5 * (1 - t); m.userData.spin = (1 - t) * 6; }, { delay: 1.1 + i * 0.07, e: ease.back });
    });
    if (!quick) { sfx('dice'); this.ui.say(tr('摇骰子'), '', 1); }
  }
  addCup(id, quick) {
    const seat = this.seats.get(id), pos = this.spot(id, 0.95);
    const cup = new THREE.Group(), m = cupMesh(seat ? seat.actor.suit : '#ffcf3d');
    cup.add(m);
    cup.position.copy(pos).setY(TABLE_Y + 0.18);
    this.props.add(cup);
    if (seat) {
      seat.cup = cup;
      const inward = seat.actor.body.worldToLocal(cup.position.clone());
      const hold = [V(inward.x - 0.2, inward.y + 0.02, inward.z - 0.02), V(inward.x + 0.2, inward.y + 0.02, inward.z - 0.02)];
      seat.actor.hands = hold;
      if (!quick) run(1.2, t => {
        const w = t < 1 ? Math.sin(t * 40) * 0.06 : 0, up = Math.sin(Math.min(1, t) * Math.PI) * 0.22;
        cup.position.set(pos.x + w, TABLE_Y + 0.18 + up, pos.z);
        cup.rotation.z = w * 3;
        seat.actor.hands = hold.map(h => V(h.x + w, h.y + up, h.z));
      }, { delay: 0.1, e: ease.lin, done: () => { cup.rotation.z = 0; } });
      later(quick ? 0 : 1.6, () => { seat.actor.hands = seat.actor.restHands(); });
    }
  }

  // ================= 出牌 =================
  play(s) {
    const { by, n } = s.last, mine = by === s.you;
    const from = [];
    if (mine) {
      const gone = this.hand.filter(h => h.sel).slice(0, n);
      while (gone.length < n) gone.push(this.hand.find(h => !gone.includes(h)));
      for (const h of gone) { h.card.updateWorldMatrix(true, false); from.push(h.card.getWorldPosition(V(0, 0, 0))); h.card.removeFromParent(); }
      this.hand = this.hand.filter(h => !gone.includes(h));
    } else {
      const seat = this.seats.get(by);
      if (seat) {
        for (let i = 0; i < n; i++) { const c = seat.fan.pop(); if (c) { c.updateWorldMatrix(true, false); from.push(c.getWorldPosition(V(0, 0, 0))); c.removeFromParent(); } }
        this.layFan(seat);
        const rest = seat.actor.hands[1].clone(), out = V(0.05, 0.74, 1.05);
        run(0.6, t => { seat.actor.hands[1] = rest.clone().lerp(out, Math.sin(t * Math.PI)); });
        seat.actor.nod = 0.12;
        later(0.6, () => { seat.actor.nod = 0; });
      }
    }
    this.last = [];
    sfx('card');
    for (let i = 0; i < n; i++) this.toPile(from[i] || DECK, i, n, false);
    this.ui.bubble(by, tr('{0} 张 {1}', n, s.table));
  }
  toPile(from, i, n, quick) {
    const c = new Card('back'), k = this.pile.length;
    c.scale.setScalar(0.8);
    this.scene.add(c);
    this.pile.push(c);
    this.last.push(c);
    const to = V(PILE.x + (i - (n - 1) / 2) * 0.2 + Math.sin(k * 5.1) * 0.12, PILE.y + k * 0.004, PILE.z + Math.cos(k * 3.7) * 0.09), spin = Math.sin(k * 9.7) * 0.5;
    const put = t => { c.position.lerpVectors(from, to, t); c.position.y += Math.sin(t * Math.PI) * 0.3; c.rotation.set(Math.PI / 2, 0, spin * t); }; // 背面朝上
    put(quick ? 1 : 0);
    if (!quick) run(0.42, put, { delay: i * 0.08, e: ease.out });
  }
  restorePile(s) {
    this.last = [];
    if (!s.last) return;
    for (let i = 0; i < s.pile; i++) { if (i === s.pile - s.last.n) this.last = []; this.toPile(PILE, i % 3, 3, true); }
  }

  // ================= 质疑、翻牌 =================
  point(by, at) {
    const seat = this.seats.get(by);
    if (!seat) return;
    const to = at === undefined || !this.seats.get(at) ? V(0, 1.0, 3) : this.headPos(at, 1.2);
    const l = seat.actor.body.worldToLocal(to.clone()), d = l.sub(V(0.25, 0.8, 0)).normalize();
    const rest = seat.actor.hands[1].clone(), out = V(0.25, 0.8, 0).addScaledVector(d, 0.62);
    run(0.25, t => { seat.actor.hands[1] = rest.clone().lerp(out, t); seat.actor.nod = -0.1 * t; seat.actor.body.position.y = Math.sin(t * Math.PI) * 0.18; }, { e: ease.out });
  }
  reveal(s, quick) {
    const r = s.reveal, spot = r.kind.startsWith('spot');
    if (!quick) { this.ui.bubble(r.caller, spot ? tr('正好！') : tr('骗子！'), true); this.point(r.caller, r.accused); sfx('liar'); }
    if (s.dice) return this.revealDice(s, quick);
    this.stow = 0.3; // 手牌让开一点，但不翻过去
    later(quick ? 0 : 0.7, () => this.shot('pile'));
    const n = r.cards.length, t0 = quick ? 0 : 1.25;
    this.last.forEach((c, i) => {
      later(t0 + i * 0.5, () => sfx('flip'));
      c.show(r.cards[i]);
      const from = c.position.clone(), q0 = c.quaternion.clone(), to = V((i - (n - 1) / 2) * 0.52 + 0.3, TABLE_Y + 0.5, 0.55), q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.65, 0, 0));
      run(0.5, t => { c.position.lerpVectors(from, to, t); c.position.y += Math.sin(t * Math.PI) * 0.15; c.quaternion.slerpQuaternions(q0, q1, t); c.scale.setScalar(0.8 + 0.5 * t); }, { delay: t0 + i * 0.5, e: ease.io });
    });
    const text = { lie: [tr('假的！'), 'bad'], truth: [tr('真的…'), 'ok'], devil: [tr('恶魔牌！'), 'bad'], chaos: [tr('混乱牌！'), 'bad'], master: [tr('主人牌！'), 'bad'] }[r.kind];
    later(t0 + n * 0.5 + 0.25, () => { sfx(r.kind === 'truth' ? 'good' : 'bad'); this.ui.say(text[0], text[1], 1.9); this.shock(r.kind === 'truth' ? r.caller : r.accused); });
  }
  shock(id) {
    const seat = this.seats.get(id);
    if (seat) run(0.7, t => { seat.actor.tilt = Math.sin(t * 28) * 0.13 * (1 - t); });
  }
  revealDice(s, quick) {
    later(quick ? 0 : 0.6, () => this.shot('dice'));
    const list = s.players.filter(p => p.dice && p.dice.length);
    this.myDice.forEach(m => run(0.3, t => { m.userData.up = -0.5 * t; }, { delay: quick ? 0 : 0.5 }));
    list.forEach((p, j) => {
      const seat = this.seats.get(p.id), r = 0.98, c = this.spot(p.id, r), side = seat ? V(Math.cos(seat.a), 0, Math.sin(seat.a)) : V(1, 0, 0), out = c.clone().setY(0).normalize();
      const t0 = quick ? 0 : 0.9 + j * 0.12;
      if (seat && seat.cup) { const cup = seat.cup, y = cup.position.y; run(0.35, t => { cup.position.y = y + t * 1.1; cup.scale.setScalar(Math.max(0.001, 1 - t)); }, { delay: t0 }); }
      p.dice.forEach((n, i) => {
        const hit = n === s.bid.f || s.mode === 'DICE_WILD' && n === 1, m = makeDie(n, 0.2, 0.15, hit);
        const row = i < 3 ? 0 : 1, col = row ? i - 3.5 : i - 1, to = c.clone().addScaledVector(side, col * 0.24).addScaledVector(out, row ? 0.12 : -0.12);
        m.position.copy(to).setY(TABLE_Y + 0.12);
        m.rotation.y = seat ? -seat.a : 0;
        m.visible = quick;
        this.props.add(m);
        run(0.01, () => { m.visible = true; }, { delay: t0 });
        if (hit) run(0.4, t => { m.position.y = TABLE_Y + 0.12 + Math.sin(t * Math.PI) * 0.3; }, { delay: quick ? 0 : 2.1 + j * 0.12 + i * 0.03 });
      });
    });
    const text = { lie: [tr('吹牛！'), 'bad'], truth: [tr('真有这么多…'), 'ok'], spot_ok: [tr('真的正好！'), 'ok'], spot_bad: [tr('不是正好…'), 'bad'] }[s.reveal.kind];
    later(quick ? 0 : 3.1, () => { sfx(text[1] === 'ok' ? 'good' : 'bad'); this.ui.say(tr('一共 {0} 个，{1}', s.actual, text[0]), text[1], 2.1); });
  }

  verdict(s) {
    let seat = this.seats.get(s.chooser);
    this.hand.forEach(h=>h.card.visible=false);
    if (s.chooser===s.you) {
      const actor=new Actor(this.me.av || 'toast'), root=new THREE.Group();
      seat={id:s.you,actor,root,fan:[],stool:stool(actor.suit)};
      root.add(actor.root,seat.stool);
      this.stand(seat);
      root.position.set(0,0,SEAT_R);
      root.rotation.y=Math.PI;
      this.scene.add(root);
      this.selfCloseup=seat;
    }
    if (!seat) return;
    this.focus=s.chooser;
    if(this.selfCloseup) this.cam={pos:V(.64,1.88,SEAT_R-2.3),look:V(0,1.28,SEAT_R)};
    else this.shot('one',seat.root.position);
    later(0.85,()=>reaction(this,seat,s));
  }
  knock(id) {
    const seat = this.seats.get(id) || this.selfCloseup;
    if (!seat) return;
    const { actor } = seat, y0 = actor.root.position.y;
    seat.fan.forEach((c, i) => { this.scene.attach(c); const p = c.position.clone(), v = V(Math.sin(i * 2.3) * 0.7, 0, Math.cos(i * 1.7) * 0.5); run(0.8, t => { c.position.copy(p).addScaledVector(v, t); c.position.y = p.y + 1.1 * t - 1.9 * t * t; c.rotation.z += 0.12; }, { e: ease.lin, done: () => c.removeFromParent() }); });
    seat.fan = [];
    run(0.7, t => {
      seat.stool.rotation.x = -1.55*t; seat.stool.position.z = -0.45*t;
      actor.root.rotation.x = -1.62 * Math.min(1, t * 1.15);
      actor.root.position.set(0, y0 + Math.sin(Math.min(1, t * 1.6) * Math.PI) * 0.4 - (y0 - 0.42) * t, -0.75 * t);
      actor.hands = [V(-0.55, 1.0 + t * 0.2, 0.3), V(0.55, 1.0 + t * 0.2, 0.3)];
    }, { e: ease.lin, done: () => puff(seat.root, V(0, 0.45, -1.1)) });
  }
  stand(seat) { seat.stool.rotation.x=seat.stool.position.z=0; seat.actor.root.visible = true; seat.actor.root.position.set(0, STOOL_Y - 0.16, 0); seat.actor.root.rotation.set(0, 0, 0); seat.actor.body.position.y = 0; seat.actor.tilt = seat.actor.nod = 0; }
  /** 状态直接摆到位：出局的人不在凳子上 */
  settle(s) {
    for (const seat of this.seats.values()) if (s.phase === 'LOBBY' || s.m || s.standings || seat.p.alive) this.stand(seat); else seat.actor.root.visible = false;
    this.lampLevel = 1; this.ui.flash(0);
  }
  over(s) {
    this.shot('ghost');
    sfx(s.winner ? 'win' : 'lose');
    const seat = this.seats.get(s.winner);
    if (seat) { this.shot('one', seat.root.position); this.cheer = seat; }
    this.ui.say(s.standings ? tr('{0}是大赢家', this.ui.name(s.winner)) : s.winner ? (s.winner === s.you ? tr('你活到了最后！') : tr('{0}活到了最后', this.ui.name(s.winner))) : tr('一个都没剩'), s.winner ? 'ok' : 'bad', 4);
  }

  // ================= 每帧 =================
  update(dt) {
    const k = 1 - Math.exp(-dt * 4.2), c = this.camera, t = now();
    this.camNow.pos.lerp(this.cam.pos, k);
    this.camNow.look.lerp(this.cam.look, k);
    if (this.adjusting && c.aspect<2.35) {
      const dx=Math.max(0,Math.min(0.095,.218/c.aspect-.02));
      if(c.view?.offsetX!==dx*c.aspect || !c.view.enabled)c.setViewOffset(c.aspect,1,dx*c.aspect,0,c.aspect,1);
    } else if(c.view?.enabled)c.clearViewOffset();
    c.position.copy(this.camNow.pos);
    c.position.x += Math.sin(t * 0.5) * 0.02;
    c.position.y += Math.sin(t * 0.8) * 0.012;
    const shake = c.userData.shake || 0;
    if (shake > 0.01) { c.position.x += Math.sin(t * 90) * 0.05 * shake; c.position.y += Math.cos(t * 77) * 0.05 * shake; c.userData.shake = shake * Math.exp(-dt * 7); }
    c.lookAt(this.camNow.look);
    c.updateMatrixWorld();
    const swing = Math.sin(t * 0.9) * 0.05;
    this.room.lamp.rotation.z = swing;
    light.uLamp.value.set(swing * 1.2, 3.1, -0.1);
    light.uLampOn.value = this.lampLevel * (1 + Math.sin(t * 13) * 0.012);
    this.room.bulb.material.uniforms.uFade.value = 0.35 + 0.65 * this.lampLevel;
    for (const seat of this.seats.values()) {
      const A = seat.actor;
      if (!A.root.visible) continue;
      const look = this.focus && this.seats.get(this.focus);
      A.turn = (A.turn || 0) + ((look && look !== seat ? Math.max(-0.4, Math.min(0.4, (look.a - seat.a) * 0.45)) : 0) - (A.turn || 0)) * k * 0.6;
      if (this.cheer === seat) { A.body.position.y = Math.abs(Math.sin(t * 6)) * 0.22; A.hands = [V(-0.45, 1.15, 0.1), V(0.45, 1.15, 0.1)]; }
      A.update(t);
    }
    if(this.selfCloseup)this.selfCloseup.actor.update(t);
    this.layHand(dt);
  }
  pickHand(ndc) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hits = this.hand.map((h, i) => [ray.intersectObject(h.card, true)[0], i]).filter(x => x[0]).sort((a, b) => a[0].distance - b[0].distance);
    return hits.length ? hits[0][1] : -1;
  }
  pickSeat(ndc) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    let best = null;
    for (const seat of this.seats.values()) if (seat.actor.root.visible) { const h = ray.intersectObject(seat.actor.root, true)[0]; if (h && (!best || h.distance < best[0])) best = [h.distance, seat.id]; }
    return best ? best[1] : 0;
  }
}
const cupMesh = color => inked(paint(cupGeo.clone(), color), crayonMat({ gap: 0.05, paper: '#fff6e0' }), 2.2);



