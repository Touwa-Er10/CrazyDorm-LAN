// 牌和骰子的样子
import { THREE, V, crayonMat, canvasTexture, scribble, ring, inked, paint } from './gfx.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const CARD_W = 0.36, CARD_H = 0.5;
const INK = '#26223e';

const art = {
  K(g) { // 戴皇冠的大叔
    scribble(g, [[70, 140], [62, 82], [98, 112], [128, 66], [158, 112], [194, 82], [186, 140], [70, 140]], 9, '#e0a21c'); fill(g, [[70, 140], [62, 82], [98, 112], [128, 66], [158, 112], [194, 82], [186, 140]], '#ffd23d');
    face(g, 128, 200, 58, '#ffd9b0'); scribble(g, [[128, 222], [100, 214], [82, 228]], 13, INK, 1); scribble(g, [[128, 222], [156, 214], [174, 228]], 13, INK, 1);
  },
  Q(g) { // 翻白眼的皇后
    fill(g, ring(128, 192, 80, 84), '#a8492c'); face(g, 128, 200, 56, '#ffe0c4');
    fill(g, [[88, 134], [84, 96], [112, 118], [128, 84], [144, 118], [172, 96], [168, 134]], '#ff8fc0'); scribble(g, [[88, 134], [84, 96], [112, 118], [128, 84], [144, 118], [172, 96], [168, 134], [88, 134]], 6, INK, 1);
    fill(g, ring(128, 232, 14, 8), '#e8433a');
  },
  A(g) { // 一颗嚣张的星星
    const p = Array.from({ length: 11 }, (_, i) => { const r = i % 2 ? 42 : 92, a = i * Math.PI / 5; return [128 + r * Math.sin(a), 178 - r * Math.cos(a)]; });
    fill(g, p, '#49b3f2'); scribble(g, p, 8, INK); eyes(g, 128, 170, 20); scribble(g, [[108, 196], [128, 206], [152, 192]], 6, INK, 1);
  },
  jack(g) { // 戴贝雷帽的小子
    fill(g, ring(118, 128, 78, 34), '#49b3f2'); scribble(g, ring(118, 128, 78, 34), 7, INK); fill(g, ring(122, 92, 10), '#49b3f2'); face(g, 128, 200, 56, '#ffe0c4'); scribble(g, [[104, 226], [126, 234], [152, 220]], 7, INK, 1);
  },
  J(g) { // 小丑王
    fill(g, [[60, 150], [40, 82], [92, 112], [128, 60], [164, 112], [216, 82], [196, 150]], '#8f6fe0'); scribble(g, [[60, 150], [40, 82], [92, 112], [128, 60], [164, 112], [216, 82], [196, 150], [60, 150]], 7, INK);
    for (const [x, y] of [[40, 82], [128, 60], [216, 82]]) fill(g, ring(x, y, 12), '#ffd23d');
    face(g, 128, 204, 58, '#fff3e0'); fill(g, ring(128, 208, 13), '#e8433a'); scribble(g, ring(128, 214, 32, 22, 0.2, 2.94), 7, '#e8433a', 1);
  },
  D(g) { // 恶魔
    fill(g, [[82, 150], [62, 84], [112, 132]], '#8a1f2c'); fill(g, [[174, 150], [194, 84], [144, 132]], '#8a1f2c'); face(g, 128, 194, 64, '#e8433a');
    scribble(g, [[88, 162], [116, 178]], 9, INK, 1); scribble(g, [[168, 162], [140, 178]], 9, INK, 1); scribble(g, [[96, 218], [112, 232], [128, 220], [144, 232], [160, 218]], 7, INK, 1);
  },
  C(g) { // 混乱
    for (const [c, r] of [['#f0654a', 92], ['#ffd23d', 66], ['#49b3f2', 40]]) scribble(g, Array.from({ length: 40 }, (_, i) => [128 + r * (i / 40) * Math.cos(i * 0.62 + r), 184 + r * (i / 40) * Math.sin(i * 0.62 + r)]), 10, c, 3);
    eyes(g, 128, 180, 26);
  },
  M(g) { // 主人：一只指人的手
    fill(g, [[60, 160], [150, 160], [150, 226], [60, 226]], '#ffd9b0'); fill(g, [[150, 162], [226, 166], [226, 188], [150, 190]], '#ffd9b0');
    scribble(g, [[60, 160], [150, 160], [226, 166], [226, 188], [150, 190], [150, 226], [60, 226], [60, 160]], 8, INK); scribble(g, [[112, 192], [150, 192]], 6, INK, 1); scribble(g, [[112, 208], [150, 208]], 6, INK, 1); fill(g, [[36, 152], [66, 152], [66, 234], [36, 234]], '#8f6fe0');
  },
};
/** 花色：s 黑桃 h 红心 d 方块 c 梅花，画在 (x, y)，r 是大小 */
function suit(g, k, x, y, r, c) {
  const at = p => p.map(([a, b]) => [x + a * r, y + b * r]);
  const heart = s => Array.from({ length: 25 }, (_, i) => { const t = i / 24 * Math.PI * 2; return [16 * Math.sin(t) ** 3 / 16, s * -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 15]; });
  if (k === 'h') return fill(g, at(heart(1)), c);
  if (k === 'd') return fill(g, at([[0, -1.1], [0.8, 0], [0, 1.1], [-0.8, 0]]), c);
  if (k === 's') fill(g, at(heart(-1).map(([a, b]) => [a, b - 0.12])), c);
  else for (const [a, b] of [[0, -0.5], [-0.52, 0.22], [0.52, 0.22]]) fill(g, ring(x + a * r, y + b * r, r * 0.47), c);
  fill(g, at([[-0.1, 0], [0.1, 0], [0.36, 1.05], [-0.36, 1.05]]), c);
}
/** 扑克牌：左上角的点数和花色画得很大，手机上一眼能看清 */
function poker(g, kind, w, h) {
  const [r, k] = kind, c = k === 'h' || k === 'd' ? '#d8302f' : INK, text = r === 'T' ? '10' : r;
  if ('JQK'.includes(r)) { g.save(); g.translate(52, 82); g.scale(0.86, 0.86); art[r === 'J' ? 'jack' : r](g); g.restore(); suit(g, k, 206, 58, 26, c); }
  else { suit(g, k, 156, 226, r === 'A' ? 82 : 66, c); if (r === 'A') eyes(g, 156, 226, 24); }
  g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${text === '10' ? 92 : 112}px Doodle`; g.fillText(text, 62, 74);
  suit(g, k, 60, 156, 27, c);
}
const LABEL = { K: 'K', Q: 'Q', A: 'A', J: tr('王'), D: tr('魔'), C: tr('乱'), M: tr('主') };
export const CARD_NAME = { J: tr('王，当什么都行'), D: tr('恶魔牌，只能单出'), C: tr('混乱牌'), M: tr('主人牌') };
const COLOR = { K: '#c98a10', Q: '#d8417e', A: '#2a7fd0', J: '#7a4fd6', D: '#c2272d', C: '#e8543a', M: '#7a4fd6' };

function fill(g, p, c) { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fill(); }
function eyes(g, x, y, d) { for (const s of [-1, 1]) { const r = s < 0 ? 15 : 11; fill(g, ring(x + s * d, y, r), '#fff'); scribble(g, ring(x + s * d, y, r), 4, INK, 1, 1); fill(g, ring(x + s * d + 3, y + 2, 5), INK); } }
function face(g, x, y, r, c) { fill(g, ring(x, y, r, r * 0.95), c); scribble(g, ring(x, y, r, r * 0.95), 7, INK); eyes(g, x, y - 10, 22); }
function sheet(g, w, h, bg, edge) {
  g.fillStyle = bg; g.beginPath(); g.roundRect ? g.roundRect(4, 4, w - 8, h - 8, 26) : g.rect(4, 4, w - 8, h - 8); g.fill();
  scribble(g, [[28, 12], [w - 28, 10], [w - 11, 30], [w - 12, h - 28], [w - 28, h - 11], [28, h - 12], [11, h - 30], [12, 28], [28, 12]], 8, edge, 2);
}

const mats = new Map();
/** glow 高一点是手里的牌，要在暗处也看得清 */
function cardMat(kind, glow) {
  const key = kind + glow;
  if (mats.has(key)) return mats.get(key);
  const t = canvasTexture(256, 356, (g, w, h) => {
    if (kind === 'back') {
      sheet(g, w, h, '#3c4fb0', INK);
      for (let i = -3; i < 8; i++) scribble(g, [[Math.max(24, i * 48), Math.max(24, 24 - i * 48 + 0)], [Math.min(w - 24, i * 48 + 330), Math.min(h - 24, 354 - Math.max(0, i * 48 + 330 - w + 24))]].map(([x, y]) => [x, y]), 5, '#6f86e0', 2, 1);
      fill(g, ring(128, 178, 62), '#ffe9a8'); fill(g, ring(106, 164, 54), '#3c4fb0'); scribble(g, ring(128, 178, 62, 62, -2.2, 2.2), 6, INK, 1);
      g.fillStyle = '#ffe9a8'; g.font = '40px Doodle'; g.fillText('z', 78, 150); g.font = '28px Doodle'; g.fillText('z', 62, 124);
      return;
    }
    sheet(g, w, h, kind === 'D' ? '#ffe3dc' : '#fffaf0', INK);
    if (kind.length === 2) return poker(g, kind, w, h);
    g.save(); g.translate(0, 24); art[kind](g); g.restore();
    g.fillStyle = COLOR[kind]; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${kind.length && LABEL[kind].charCodeAt(0) > 255 ? 60 : 76}px Doodle`;
    g.fillText(LABEL[kind], 48, 56);
    g.save(); g.translate(w - 48, h - 54); g.rotate(Math.PI); g.fillText(LABEL[kind], 0, 0); g.restore();
  });
  const m = crayonMat({ map: t, gap: -0.05, scale: 1.6, paper: '#e9dfc8', glow, cut: 0.5 });
  mats.set(key, m);
  return m;
}
const plane = paint(new THREE.PlaneGeometry(CARD_W, CARD_H), '#ffffff'), planeBack = plane.clone().rotateY(Math.PI);

/** 一张牌，正面朝 +z */
export class Card extends THREE.Group {
  constructor(kind = 'back', glow = 0) {
    super();
    this.glow = glow;
    this.front = new THREE.Mesh(plane, cardMat(kind, glow));
    this.back = new THREE.Mesh(planeBack, cardMat('back', glow));
    this.front.position.z = 0.002;
    this.back.position.z = -0.002;
    this.add(this.front, this.back);
    this.kind = kind;
  }
  show(kind) { this.kind = kind; this.front.material = cardMat(kind, this.glow); }
}

const dieTex = {};
function dieMat(n, glow, hit) {
  const k = `${n}${glow}${hit}`;
  if (!dieTex[k]) {
    const P = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[n];
    dieTex[k] = crayonMat({ gap: -0.05, paper: '#e9dfc8', scale: 1.4, glow, map: canvasTexture(128, 128, g => {
      g.fillStyle = hit ? '#ffd23d' : '#fffaf0'; g.fillRect(0, 0, 128, 128);
      for (const i of P) fill(g, ring(32 + (i % 3) * 32, 32 + Math.floor(i / 3) * 32, n === 1 ? 22 : 13), n === 1 ? '#e8433a' : INK);
    }) });
  }
  return dieTex[k];
}
const dieGeo = (() => { const g = paint(new RoundedBoxGeometry(1, 1, 1, 2, 0.14), '#ffffff'); return g; })();
/** 一颗骰子，n 点朝 +y */
export function makeDie(n, size, glow = 0, hit = false) {
  // 六个面的顺序：+x -x +y -y +z -z；对面相加为 7
  const side = [1, 2, 3, 4, 5, 6].filter(v => v !== n && v !== 7 - n);
  const faces = [side[0], 7 - side[0], n, 7 - n, side.find(v => v !== side[0] && v !== 7 - side[0]), 0];
  faces[5] = 7 - faces[4];
  const m = inked(dieGeo, faces.map(f => dieMat(f, glow, hit)), 1.8);
  m.scale.setScalar(size);
  return m;
}
