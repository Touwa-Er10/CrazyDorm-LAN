// 表情的画法：角色的空白脸（web/emotes/*.png）+ 现画的五官和道具。
// 坐标都按 800×800 的画布写，空白脸贴在 (80, 112)，五官位置见 FACES。加新表情只要在 EMOTES 里加一条。
import { CHARS } from './chars.js';

export const SIZE = 800;
const OX = 80, OY = 112, INK = '#26223e', EYE = '#fffaeb', RED = '#962d3e', PINK = '#ff7d8c', SUN = '#ffcf5a', TAU = Math.PI * 2;
/** 左眼、右眼：x, y, 半径；嘴：x, y, 半宽；top：额头正中，chin：下巴 */
const FACES = {
  toast: { l: [215, 297, 84], r: [438, 287, 62], m: [330, 445, 84], top: [320, 150], chin: 575, cheek: [152, 492, 402] },
  duck: { l: [205, 352, 74], r: [440, 340, 62], m: [320, 455, 112], top: [320, 235], chin: 560, cheek: [132, 510, 442], beak: true },
  shroom: { l: [225, 420, 62], r: [418, 422, 50], m: [324, 520, 60], top: [320, 300], chin: 580, cheek: [165, 478, 492] },
  tako: { l: [208, 408, 72], r: [424, 402, 58], m: [314, 510, 72], top: [320, 300], chin: 575, cheek: [132, 494, 474] },
  tv: { l: [160, 380, 56], r: [308, 378, 48], m: [234, 480, 58], top: [214, 318], chin: 545, cheek: [112, 352, 448] },
};

// ================= 画笔 =================
/** 手抖的笔：同一个种子每次画出来一样，换个种子就是动画的下一帧 */
function Pen(c, seed) {
  let s = seed * 7919 + 17;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), j = k => (rnd() - 0.5) * k;
  let path;
  const trace = (pts, closed, jit) => {
    const p = pts.map(([x, y]) => [x + j(jit), y + j(jit)]), n = p.length, at = i => closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))];
    path = new Path2D();
    path.moveTo(...p[0]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      path.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]);
    }
    if (closed) path.closePath();
  };
  const poly = (pts, jit) => { path = new Path2D(); pts.forEach(([x, y]) => path.lineTo(x + j(jit), y + j(jit))); path.closePath(); };
  const ink = (w, col = INK) => { c.lineWidth = w; c.strokeStyle = col; c.lineCap = c.lineJoin = 'round'; c.stroke(path); };
  /** 蜡笔没涂满的白道子 */
  const wax = (x, y, w, h) => {
    c.save(); c.clip(path); c.globalAlpha = 0.22; c.strokeStyle = '#fffbe8'; c.lineCap = 'round';
    for (let i = 0; i < 4; i++) { const a = x + w * (0.1 + rnd() * 0.8), b = y + h * (0.1 + rnd() * 0.7); c.lineWidth = 3 + rnd() * 6; c.beginPath(); c.moveTo(a - w * 0.14, b - h * 0.12); c.lineTo(a + w * 0.14, b + h * 0.12); c.stroke(); }
    c.restore();
  };
  const fill = (pts, col, w) => {
    c.fillStyle = col; c.fill(path);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys);
    if (w) { wax(x, y, Math.max(...xs) - x, Math.max(...ys) - y); }
  };
  const P = {
    c, rnd,
    line(pts, w = 15, col = INK) { trace(pts, false, 3); ink(w, col); },
    blob(pts, col, w = 13, edge = INK) { trace(pts, true, 3); fill(pts, col, w); if (w) ink(w, edge); },
    poly(pts, col, w = 13, edge = INK) { poly(pts, 3); fill(pts, col, w); if (w) ink(w, edge); },
    oval(x, y, rx, ry, col, w = 13, rot = 0, edge = INK) {
      const pts = ring(x, y, rx, ry, 0, 360, 11).slice(0, -1).map(([a, b]) => spin(a, b, x, y, rot));
      if (col) P.blob(pts, col, w); else { trace(pts, true, 3); ink(w, edge); }
    },
    text(t, x, y, size, col, rot = 0) {
      c.save(); c.translate(x + j(3), y + j(3)); c.rotate(rot + j(0.03));
      c.font = `${size}px Doodle, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.lineWidth = size * 0.24; c.strokeStyle = INK; c.strokeText(t, 0, 0); c.fillStyle = col; c.fillText(t, 0, 0); c.restore();
    },
  };
  return P;
}
const spin = (x, y, ox, oy, a) => { const s = Math.sin(a), c = Math.cos(a); return [ox + (x - ox) * c - (y - oy) * s, oy + (x - ox) * s + (y - oy) * c]; };
/** 一段弧上的点，角度用度数，0 在右边，顺时针 */
const ring = (x, y, rx, ry, a0, a1, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [x + rx * Math.cos(a), y + ry * Math.sin(a)]; });

// ================= 眼睛：(笔, x, y, 半径, 左 -1 右 1) =================
/** 圆眼睛。px py 是眼珠位置，p 是眼珠大小，out in 是上眼皮在外侧、内侧的高度（-1 顶，1 底） */
const ball = ({ px = 0, py = 0, p = 0.4, out, in: inn, big, wet, brow } = {}) => (P, x, y, r, s) => {
  const { c } = P;
  if (big) r *= big;
  const lid = out !== undefined, yl = y + (s < 0 ? out : inn) * r, yr = y + (s < 0 ? inn : out) * r;
  c.save();
  if (lid) { c.beginPath(); c.moveTo(x - r * 1.4, yl + (yl - yr) * 0.2); c.lineTo(x + r * 1.4, yr + (yr - yl) * 0.2); c.lineTo(x + r * 1.4, y + r * 1.5); c.lineTo(x - r * 1.4, y + r * 1.5); c.clip(); }
  P.oval(x, y, r, r, EYE, 13);
  const ex = x + px * r, ey = y + py * r, pr = p * r;
  P.oval(ex, ey, pr, pr * 1.08, INK, 0);
  c.fillStyle = '#fff';
  const dot = (a, b, k) => { c.beginPath(); c.arc(ex + a * pr, ey + b * pr, k * pr, 0, TAU); c.fill(); };
  dot(-0.32, -0.36, p > 0.3 ? 0.27 : 0.34);
  if (wet) { dot(0.36, 0.34, 0.2); dot(-0.3, 0.42, 0.13); }
  c.restore();
  if (lid) P.line([[x - r * 1.12, yl], [x, (yl + yr) / 2 - 3], [x + r * 1.12, yr]], 16);
  if (brow !== undefined) P.line([[x - r * 0.85, y - r * 1.32 + (s < 0 ? -brow : brow) * r], [x, y - r * 1.48], [x + r * 0.85, y - r * 1.32 + (s < 0 ? brow : -brow) * r]], 15);
};
const EYES = {
  open: ball({ px: 0.1, py: 0.05 }), half: ball({ px: 0.25, py: 0.25, p: 0.38, out: -0.12, in: -0.12 }), sly: ball({ px: 0.42, py: 0.3, p: 0.36, out: -0.3, in: 0 }),
  mad: ball({ px: 0, py: 0.22, p: 0.36, out: -0.78, in: -0.02 }), sad: ball({ px: 0, py: 0.3, p: 0.42, out: 0, in: -0.72 }), tired: ball({ px: 0, py: 0.5, p: 0.34, out: 0.24, in: 0.16 }),
  tiny: ball({ p: 0.15, big: 1.12 }), shake: ball({ p: 0.2, px: 0.06, big: 1.05, brow: -0.3 }), up: ball({ px: 0.12, py: -0.62, p: 0.32 }), away: ball({ px: 0.55, py: -0.18, p: 0.32, brow: -0.25 }), side: ball({ px: 0.52, py: 0.1, p: 0.36 }),
  brow: ball({ px: 0.22, py: 0, p: 0.34, brow: 0.12 }), wet: ball({ p: 0.66, py: 0.06, big: 1.08, wet: true }), down: ball({ px: 0.05, py: 0.5, p: 0.38 }), fierce: ball({ py: 0.15, p: 0.3, out: -0.72, in: -0.12, big: 1.08 }),
  happy: (P, x, y, r) => P.line(ring(x, y + r * 0.35, r * 0.82, r * 0.85, 200, 340, 5), 20),
  shut: (P, x, y, r) => P.line(ring(x, y - r * 0.2, r * 0.82, r * 0.6, 20, 160, 5), 20),
  flat: (P, x, y, r) => P.line([[x - r * 0.8, y + 4], [x, y], [x + r * 0.8, y + 2]], 20),
  tight: (P, x, y, r, s) => { P.line([[x - s * -0.7 * r, y - r * 0.6], [x - s * 0.65 * r, y]], 20); P.line([[x - s * 0.65 * r, y], [x + s * 0.7 * r, y + r * 0.55]], 20); },
  cross: (P, x, y, r) => { P.line([[x - r * 0.6, y - r * 0.6], [x + r * 0.6, y + r * 0.6]], 21); P.line([[x + r * 0.6, y - r * 0.6], [x - r * 0.6, y + r * 0.6]], 21); },
  swirl: (P, x, y, r) => P.line(Array.from({ length: 26 }, (_, i) => [x + r * 0.037 * i * Math.cos(i * 0.68), y + r * 0.037 * i * Math.sin(i * 0.68)]), 13),
  heart: (P, x, y, r) => heart(P, x, y, r * 1.05), star: (P, x, y, r) => star(P, x, y, r * 1.12),
  cash: (P, x, y, r) => { P.oval(x, y, r, r, SUN, 13); P.line(ring(x, y - r * 0.24, r * 0.34, r * 0.25, 330, 90, 5), 11); P.line(ring(x, y + r * 0.26, r * 0.34, r * 0.25, 270, 510, 5), 11); P.line([[x, y - r * 0.68], [x, y + r * 0.7]], 10); },
  none() {},
};

// ================= 嘴：(笔, x, y, 半宽) =================
const open = (P, x, y, w, h, teeth, tongue = true) => {
  const { c } = P, top = [[x - w, y], [x - w * 0.4, y + 5], [x + w * 0.4, y + 3], [x + w, y - 2]], pts = [...top, ...ring(x, y, w * 0.93, h, 15, 165, 6)];
  P.blob(pts, RED, 0);
  c.save(); c.beginPath(); pts.forEach(p => c.lineTo(...p)); c.clip();
  if (tongue) P.oval(x + w * 0.05, y + h * 0.88, w * 0.5, h * 0.34, PINK, 0);
  if (teeth) { c.fillStyle = '#fff'; c.fillRect(x - w, y - 8, w * 2, h * 0.33 + 8); for (const k of [-0.45, 0, 0.45]) P.line([[x + k * w, y], [x + k * w, y + h * 0.3]], 7); }
  c.restore();
  P.blob(pts, '#0000', 14);
};
const MOUTHS = {
  flat: (P, x, y, w) => P.line([[x - w * 0.7, y + 4], [x, y], [x + w * 0.7, y + 2]], 17),
  skew: (P, x, y, w) => P.line([[x - w * 0.75, y + 14], [x - w * 0.1, y + 8], [x + w * 0.7, y - 12]], 17),
  smile: (P, x, y, w) => P.line(ring(x, y - w * 0.35, w * 0.8, w * 0.62, 18, 162, 6), 17),
  smirk: (P, x, y, w) => { P.line([[x - w * 0.8, y + 4], [x - w * 0.1, y + 14], [x + w * 0.55, y - 4], [x + w * 0.92, y - 34]], 17); },
  grin: (P, x, y, w) => open(P, x, y - 12, w * 1.02, w * 1.02, true), laugh: (P, x, y, w) => open(P, x, y - 26, w * 1.15, w * 1.45, true),
  shout: (P, x, y, w) => open(P, x, y - 26, w * 1.1, w * 1.3, true), small: (P, x, y, w) => open(P, x, y - 8, w * 0.55, w * 0.62),
  frown: (P, x, y, w) => P.line(ring(x, y + w * 0.5, w * 0.72, w * 0.55, 205, 335, 6), 17),
  wail: (P, x, y, w) => { const pts = [...ring(x, y + w * 0.4, w * 0.95, w * 0.95, 180, 360, 7), [x + w * 0.55, y + w * 0.6], [x, y + w * 0.48], [x - w * 0.55, y + w * 0.6]]; P.blob(pts, RED, 0); P.oval(x, y + w * 0.42, w * 0.42, w * 0.2, PINK, 0); P.blob(pts, '#0000', 14); },
  o: (P, x, y, w) => P.oval(x, y + 6, w * 0.3, w * 0.36, RED, 13), gasp: (P, x, y, w) => { P.oval(x, y + 12, w * 0.55, w * 0.82, RED, 14); P.oval(x, y + w * 0.62, w * 0.3, w * 0.2, PINK, 0); },
  yawn: (P, x, y, w) => { P.oval(x, y + 10, w * 0.7, w * 0.78, RED, 14); P.oval(x, y + w * 0.5, w * 0.4, w * 0.26, PINK, 0); },
  zig: (P, x, y, w) => { const n = 8; for (let i = 0; i < n; i++) P.line([[x - w + i * w * 2 / n, y + (i % 2 ? 13 : -13)], [x - w + (i + 1) * w * 2 / n, y + (i % 2 ? -13 : 13)]], 14); },
  pout: (P, x, y, w) => P.line([[x - w * 0.5, y + 16], [x - w * 0.25, y - 8], [x, y + 8], [x + w * 0.25, y - 8], [x + w * 0.5, y + 16]], 16),
  tongue: (P, x, y, w) => { P.line(ring(x, y - w * 0.4, w * 0.85, w * 0.55, 15, 165, 6), 17); const t = [[x + w * 0.02, y + 10], [x + w * 0.6, y], [x + w * 0.62, y + w * 0.62], [x + w * 0.34, y + w * 0.86], [x + w * 0.06, y + w * 0.62]]; P.blob(t, PINK, 13); P.line([[x + w * 0.32, y + 12], [x + w * 0.34, y + w * 0.5]], 8); },
  teeth: (P, x, y, w) => { const h = w * 0.32; P.blob([[x - w * 0.95, y], [x - w * 0.8, y - h], [x, y - h * 1.1], [x + w * 0.8, y - h], [x + w * 0.95, y], [x + w * 0.8, y + h], [x, y + h * 1.1], [x - w * 0.8, y + h]], '#fff', 14); P.line([[x - w * 0.9, y], [x + w * 0.9, y]], 8); for (const k of [-0.5, 0, 0.5]) P.line([[x + k * w, y - h], [x + k * w, y + h]], 8); },
  none() {}, sick() {}, // 吐的时候嘴画在彩虹上面
};
/** 鸭子的嘴是扁的：张多开 d、嘴角往上翘多少 k、宽度 w、波浪 z */
const BEAK = {
  flat: [0, 0], skew: [0, 0, 1, 0, 0.09], smile: [0, 20], smirk: [6, 14, 1, 0, -0.13], grin: [46, 18], laugh: [84, 20, 1.06], shout: [78, 2, 1.04], small: [34, 6, 0.7], frown: [0, -20], wail: [62, -26], o: [16, 0, 0.5], gasp: [92, -4, 0.72], yawn: [92, 4, 0.82],
  zig: [6, 0, 1, 9], pout: [6, -10, 0.62], tongue: [28, 12], teeth: [22, -6, 1.02], none: [0, 0],
};
function beak(P, x, y, w, kind) {
  const [d, k, sw = 1, z = 0, tilt = 0] = BEAK[kind], { c } = P, W = w * sw, UP = '#ff9430', LOW = '#ec7420';
  c.save(); c.translate(x, y - 6); c.rotate(tilt); 
  const lip = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((u, i) => [u * W, -k * u * u + (i % 2 ? z : -z)]);
  if (d) P.blob([...lip, [W * 0.72, d * 0.8 + 14], [0, d + 24], [-W * 0.72, d * 0.8 + 14]], RED, 0);
  if (kind === 'tongue') P.blob([[4, 4], [52, 4], [58, 66], [34, 92], [8, 68]], PINK, 12);
  else if (d > 40) P.oval(0, d * 0.78 + 4, W * 0.4, d * 0.2, PINK, 0);
  if (kind !== 'tongue') P.blob([[-W * 0.86, 4 - k * 0.7], [-W * 0.4, d * 0.86 + 10], [0, d + 9], [W * 0.4, d * 0.86 + 10], [W * 0.86, 4 - k * 0.7], [W * 0.62, d + 26], [0, d + 42], [-W * 0.62, d + 26]], LOW, 12);
  if (kind === 'teeth') P.poly([[-W * 0.8, 2], [W * 0.8, 2], [W * 0.7, 24], [-W * 0.7, 24]], '#fff', 9);
  P.blob([...lip, [W * 1.04, -14 - k], [W * 0.62, -36 - k * 0.3], [0, -46], [-W * 0.62, -36 - k * 0.3], [-W * 1.04, -14 - k]], UP, 13);
  for (const s of [-1, 1]) P.oval(s * W * 0.16, -28, 5, 4, INK, 0);
  c.restore();
}

// ================= 道具 =================
const heart = (P, x, y, r, col = '#ff4f68', rot = 0) => P.blob([[0, -0.45], [0.42, -0.92], [0.98, -0.55], [0.82, 0.15], [0, 0.95], [-0.82, 0.15], [-0.98, -0.55], [-0.42, -0.92]].map(([a, b]) => spin(x + a * r, y + b * r, x, y, rot)), col, Math.max(8, r * 0.2));
const star = (P, x, y, r, col = SUN, rot = 0) => P.poly(Array.from({ length: 10 }, (_, i) => { const a = rot - Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * 0.46 : r; return [x + k * Math.cos(a), y + k * Math.sin(a)]; }), col, Math.max(8, r * 0.2));
const drop = (P, x, y, r, rot = 0) => P.blob([[0, -1.5], [0.5, -0.4], [0.82, 0.35], [0, 1], [-0.82, 0.35], [-0.5, -0.4]].map(([a, b]) => spin(x + a * r, y + b * r, x, y, rot)), '#6fcaff', Math.max(7, r * 0.24));
const spark = (P, x, y, r, col = '#fff3b0') => P.poly(Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4, k = i % 2 ? r * 0.3 : r; return [x + k * Math.cos(a), y + k * Math.sin(a)]; }), col, 8);
/** 从 (x, y) 往外散的几道短线 */
const rays = (P, x, y, r0, r1, a0, a1, n, w = 13, col = INK) => { for (let i = 0; i < n; i++) { const a = (a0 + (a1 - a0) * i / Math.max(1, n - 1)) * Math.PI / 180; P.line([[x + r0 * Math.cos(a), y + r0 * Math.sin(a)], [x + r1 * Math.cos(a), y + r1 * Math.sin(a)]], w, col); } };
const vein = (P, x, y, r) => { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.2, q = (u, v) => spin(x + u * r, y + v * r, x, y, a); P.line([q(0.25, -1), q(0.3, -0.3), q(1, -0.25)], 17, '#e2283c'); } };
const bolt = (P, x, y, k, rot = 0) => P.poly([[-10, -70], [34, -70], [10, -16], [42, -16], [-26, 76], [-4, 8], [-38, 8]].map(([a, b]) => spin(x + a * k, y + b * k, x, y, rot)), SUN, 11);
const puff = (P, x, y, r, col = '#fff8e6') => P.blob([[-1, 0.2], [-0.8, -0.5], [-0.15, -0.8], [0.5, -0.65], [1, 0], [0.7, 0.6], [0, 0.75], [-0.65, 0.65]].map(([a, b]) => [x + a * r, y + b * r]), col, 11);
const coin = (P, x, y, r) => { P.oval(x, y, r, r, SUN, 11); P.oval(x, y, r * 0.6, r * 0.6, '#f0a52c', 0); };
const bubble = (P, x, y, w, h, tail) => { P.blob([[x - w, y], [x - w * 0.75, y - h * 0.85], [x, y - h], [x + w * 0.75, y - h * 0.85], [x + w, y], [x + w * 0.75, y + h * 0.85], [x, y + h], [x + tail, y + h * 0.95], [x + tail * 1.5, y + h * 1.6], [x + tail * 1.75, y + h * 0.7]], '#fffaf0', 12); };
/** 整组道具缩小，贴着下边放，别挡住嘴 */
const low = (P, fn, y = 128) => { P.c.save(); P.c.translate(58, y); P.c.scale(0.82, 0.82); fn(); P.c.restore(); };
// 手：和牌桌上一样的圆手套，颜色跟衣服走
const palm = (P, x, y, r, col) => P.oval(x, y, r, r, col, 14);
const finger = (P, x, y, len, w, a, col) => { const q = (u, v) => spin(x + u, y + v, x, y, a); P.blob([q(-w, 6), q(-w, -len * 0.75), q(0, -len), q(w, -len * 0.75), q(w, 6), q(0, 14)], col, 14); };
const HANDS = {
  point(P, x, y, col, a = 0, k = 1) { finger(P, ...spin(x, y - 40 * k, x, y, a), 100 * k, 23 * k, a, col); palm(P, x, y, 58 * k, col); for (const u of [-18, 14]) P.line([spin(x + u * k, y - 14 * k, x, y, a), spin(x + (u + 2) * k, y + 14 * k, x, y, a)], 9); },
  thumb(P, x, y, col) { finger(P, x - 22, y - 34, 98, 25, -0.12, col); P.blob([[x - 62, y - 30], [x + 40, y - 40], [x + 64, y - 4], [x + 56, y + 52], [x - 40, y + 58], [x - 70, y + 14]], col, 14); for (const v of [-6, 24]) P.line([[x + 8, y + v], [x + 52, y + v - 2]], 9); },
  open(P, x, y, col, a = 0) { for (const [u, d, l] of [[-40, -0.35, 66], [-14, -0.1, 80], [14, 0.1, 80], [40, 0.35, 64]]) finger(P, ...spin(x + u, y - 28, x, y, a), l, 17, a + d, col); finger(P, ...spin(x - 44, y + 12, x, y, a), 62, 17, a - 1.15, col); palm(P, x, y, 56, col); },
};
const cheeks = (P, f, col = '#ff7887', w = 11) => { const [a, b, y] = f.cheek; for (const x of [a, b]) for (let i = -1; i < 2; i++) P.line([[x + i * 19 - 7, y + 14], [x + i * 19 + 7, y - 14]], w, col); };
const tears = (P, f, k = 1) => { for (const [x, y, r] of [f.l, f.r]) { const w = r * 0.42 * k, b = Math.min(f.chin + 50, y + r * 4.4); P.blob([[x - w, y + r * 0.5], [x + w, y + r * 0.5], [x + w * 1.1, (y + b) / 2], [x + w * 1.5, b], [x, b + 16], [x - w * 1.5, b], [x - w * 1.1, (y + b) / 2]], '#6fcaff', 11); P.line([[x - w * 0.2, y + r], [x - w * 0.1, b - 40]], 9, '#d8f3ff'); } };

// ================= 表情表 =================
// eyes：两只一样写一个，不一样写 [左, 右]；back 画在脸后面，art 画在最上面。坐标系里脸已经挪好。
export const GROUPS = [
  ['骗局', [
    { id: 'liar', name: '骗子！', eyes: 'mad', mouth: 'shout', move: 'shake', art: (P, f, S) => { HANDS.point(P, 540, 560, S, 0.95, 1.05); rays(P, 655, 470, 24, 52, 270, 380, 3, 12); P.text('！', 40, 70, 150, '#ff5a4d', -0.2); } },
    { id: 'doubt', name: '我不信', eyes: ['half', 'brow'], mouth: 'skew', move: 'tilt', art: (P) => P.text('？', 600, 60, 130, SUN, 0.15) },
    { id: 'see', name: '看穿了', eyes: ['sly', 'none'], mouth: 'smirk', move: 'tilt', art(P, f, S) { const [x, y, r] = f.r, R = r * 1.5; P.line([[x + R * 0.75, y + R * 0.75], [x + R * 1.55, y + R * 1.65]], 40); P.line([[x + R * 0.8, y + R * 0.8], [x + R * 1.52, y + R * 1.6]], 18, '#c97a3c'); P.oval(x, y, R, R, '#d6f3ff', 22); ball({ p: 0.4, py: 0.05 })(P, x, y, R * 0.76, 1); palm(P, x + R * 1.6, y + R * 1.75, 48, S); } },
    { id: 'honest', name: '真的啊', eyes: 'wet', mouth: 'smile', move: 'bounce', blush: true, art(P, f) { P.oval(320, 0, 128, 32, null, 32); P.oval(320, 0, 128, 32, null, 14, 0, SUN); spark(P, 40, 120, 34); spark(P, 606, 200, 28); } },
    { id: 'guilty', name: '心虚', eyes: 'away', mouth: 'zig', move: 'shiver', art(P, f) { drop(P, 580, 120, 38, 0.3); drop(P, 60, 180, 32, -0.3); drop(P, 612, 260, 26, 0.25); } },
    { id: 'nose', name: '没吹牛', eyes: 'side', mouth: 'smirk', move: 'tilt', art(P, f) { const x = (f.l[0] + f.r[0]) / 2 + 6, y = (f.l[1] + f.m[1]) / 2 + (f.beak ? 6 : 16); P.blob([[x - 8, y - 32], [x + 150, y - 44], [x + 286, y - 60], [x + 318, y - 28], [x + 290, y + 4], [x + 150, y + 20], [x - 8, y + 32], [x - 26, y]], '#ffb38a', 14); P.blob([[x + 250, y - 58], [x + 262, y - 118], [x + 312, y - 134], [x + 296, y - 76]], '#8fd66a', 11); } },
    { id: 'shh', name: '嘘', eyes: ['open', 'happy'], mouth: 'o', move: 'nod', art(P, f, S) { const [x, y] = f.m; HANDS.point(P, x + 6, Math.min(604, y + 118), S, 0, 1.05); } },
    { id: 'sneak', name: '偷笑', eyes: 'happy', mouth: 'none', move: 'giggle', blush: true, art(P, f, S) { const [x, y] = f.m; HANDS.open(P, x + 16, y + 36, S, -1.1); P.text(tr('嘿'), 598, 80, 92, SUN, 0.2); P.text(tr('嘿'), 44, 130, 74, SUN, -0.2); } },
  ]],
  ['开心', [
    { id: 'laugh', name: '哈哈哈', eyes: 'tight', mouth: 'laugh', move: 'giggle', blush: true, art(P) { P.text(tr('哈'), 46, 96, 104, SUN, -0.22); P.text(tr('哈'), 602, 80, 122, SUN, 0.18); } },
    { id: 'lol', name: '笑哭', eyes: 'happy', mouth: 'laugh', move: 'giggle', art(P, f) { const y = f.l[1] + 40; drop(P, f.l[0] - f.l[2] * 1.25, y + 24, 42, 0.55); drop(P, f.r[0] + f.r[2] * 1.4, y + 14, 42, -0.55); } },
    { id: 'smug', name: '得意', eyes: 'half', mouth: 'smirk', move: 'tilt', blush: true, art(P) { spark(P, 590, 110, 56); spark(P, 630, 220, 28); spark(P, 40, 160, 34); } },
    { id: 'cool', name: '稳', eyes: 'none', mouth: 'smirk', move: 'drop', art(P, f) { const [ax, ay, ar] = f.l, [bx, by, br] = f.r; P.line([[ax - ar * 1.3, ay - ar * 0.55], [bx + br * 1.35, by - br * 0.6]], 26); for (const [x, y, r] of [f.l, f.r]) { P.blob([[x - r * 1.2, y - r * 0.6], [x, y - r * 0.68], [x + r * 1.2, y - r * 0.6], [x + r * 1.05, y + r * 0.4], [x, y + r * 0.85], [x - r * 1.05, y + r * 0.4]], '#1b1a2e', 13); P.line([[x - r * 0.6, y + r * 0.2], [x - r * 0.05, y - r * 0.4]], 11, '#8fb4e8'); P.line([[x - r * 0.15, y + r * 0.3], [x + r * 0.35, y - r * 0.25]], 7, '#8fb4e8'); } } },
    { id: 'love', name: '爱了', eyes: 'heart', mouth: 'grin', move: 'bounce', blush: true, art(P) { heart(P, 596, 90, 50, '#ff7d9c', 0.25); heart(P, 46, 130, 38, '#ff7d9c', -0.3); heart(P, 640, 210, 26, '#ff7d9c', 0.2); } },
    { id: 'clap', name: '鼓掌', eyes: 'happy', mouth: 'grin', move: 'clap', blush: true, art(P, f, S) { HANDS.open(P, 246, 588, S, 0.5); HANDS.open(P, 404, 588, S, -0.5); rays(P, 325, 540, 150, 196, 200, 220, 2); rays(P, 325, 540, 150, 196, 320, 340, 2); } },
    { id: 'thumb', name: '牛', eyes: ['open', 'happy'], mouth: 'grin', move: 'nod', art(P, f, S) { HANDS.thumb(P, 556, 530, S); spark(P, 640, 380, 30); } },
    { id: 'win', name: '赢麻了', eyes: 'star', mouth: 'laugh', move: 'bounce', art(P, f) { P.c.save(); P.c.translate(0, f.beak ? 74 : 40); P.poly([[190, 62], [170, -62], [246, -8], [318, -88], [390, -8], [468, -62], [446, 62]], SUN, 15); for (const [x, c] of [[172, '#ff5a4d'], [318, '#49b3f2'], [466, '#ff5a4d']]) P.oval(x, x === 318 ? -88 : -62, 17, 17, c, 9); P.c.restore(); for (const [x, y, c] of [[20, 90, '#8fd66a'], [52, 220, '#ff9fd0'], [612, 70, '#49b3f2'], [640, 190, '#ff7a59'], [590, 300, '#8fd66a'], [4, 340, SUN]]) P.poly([[x, y], [x + 34, y + 10], [x + 26, y + 32], [x - 8, y + 22]], c, 8); } },
  ]],
  ['难过', [
    { id: 'cry', name: '哇啊啊', eyes: 'shut', mouth: 'wail', move: 'shake', art: (P, f) => tears(P, f) },
    { id: 'hurt', name: '委屈', eyes: 'wet', mouth: 'pout', move: 'shiver', blush: true, art(P, f) { for (const [x, y, r] of [f.l, f.r]) drop(P, x + r * 0.2, y + r * 1.25, r * 0.28); } },
    { id: 'beg', name: '求求了', eyes: 'wet', mouth: 'pout', move: 'nod', art(P, f, S) { const y = 608; P.blob([[236, y + 36], [262, y - 50], [308, y - 92], [320, y - 30], [326, y + 60]], S, 14); P.blob([[404, y + 36], [378, y - 50], [332, y - 92], [320, y - 30], [314, y + 60]], S, 14); rays(P, 320, y - 30, 104, 140, 200, 225, 2); rays(P, 320, y - 30, 104, 140, 315, 340, 2); } },
    { id: 'split', name: '裂开', eyes: 'tiny', mouth: 'zig', move: 'shiver', split: true },
    { id: 'heart', name: '心碎', eyes: 'sad', mouth: 'frown', move: 'drop', art(P, f) { const x = 548, y = 520, r = 104, crack = [[x + 4, y - 48], [x - 24, y - 12], [x + 20, y + 14], [x - 8, y + 50], [x, y + 98]]; heart(P, x, y, r); P.line(crack, 30); P.line(crack, 12, '#fff6e0'); drop(P, f.l[0], f.l[1] + f.l[2] * 1.4, 24); } },
    { id: 'broke', name: '输光了', eyes: 'sad', mouth: 'zig', move: 'drop', art(P, f, S) { low(P, () => { P.blob([[190, 560], [320, 548], [450, 560], [470, 650], [320, 664], [170, 650]], '#8a5130', 15); P.blob([[196, 562], [320, 584], [444, 562], [420, 520], [320, 506], [220, 520]], '#5b331f', 13); P.line([[214, 634], [320, 642], [426, 634]], 7, '#e2b07a'); palm(P, 168, 604, 48, S); palm(P, 474, 604, 48, S); { const x = 590, y = 420; P.oval(x - 24, y - 8, 28, 20, '#efe4c8', 9, 0.5); P.oval(x + 24, y - 8, 28, 20, '#efe4c8', 9, -0.5); P.line([[x, y - 18], [x + 2, y + 24]], 12); } P.line([[470, 520], [510, 490], [530, 510], [560, 460]], 6, '#8b88a8'); }); } },
    { id: 'flag', name: '投降', eyes: 'shut', mouth: 'frown', move: 'wave', art(P, f, S) { P.line([[556, 640], [600, 250]], 26); P.line([[556, 636], [600, 254]], 11, '#d9a066'); P.blob([[598, 250], [520, 220], [450, 262], [372, 226], [354, 372], [430, 404], [506, 364], [584, 398]].map(([x, y]) => [x + 2, y - 130 + (600 - x) * 0.05]), '#fffaf0', 14); P.line([[597, 262], [606, 120]], 20); palm(P, 562, 570, 54, S); } },
    { id: 'gloom', name: '心累', eyes: 'tired', mouth: 'flat', move: 'drop', shade: '#2b3c8f', art(P, f) { const [x, y] = f.top; for (let i = 0; i < 6; i++) P.line([[x + 40 + i * 24, y - 50], [x + 40 + i * 24, y + 20 + (i % 3) * 18]], 8, '#33407f'); puff(P, 584, 560, 44); puff(P, 650, 530, 24); } },
  ]],
  ['情绪', [
    { id: 'angry', name: '气死我了', eyes: 'mad', mouth: 'teeth', move: 'shake', shade: '#ff2a1c', art(P) { vein(P, 520, 110, 52); puff(P, 14, 190, 48); puff(P, -26, 130, 26); puff(P, 634, 236, 48); puff(P, 668, 176, 26); } },
    { id: 'shock', name: '啊？！', eyes: 'tiny', mouth: 'gasp', move: 'pop', art(P) { P.text('？！', 580, 52, 118, '#ff5a4d', 0.14); rays(P, 320, 330, 340, 382, 196, 226, 3, 15); rays(P, 320, 330, 340, 382, 350, 374, 3, 15); } },
    { id: 'speechless', name: '无语', eyes: 'flat', mouth: 'flat', move: 'drop', art(P) { bubble(P, 540, 70, 116, 58, -44); for (const k of [-52, 0, 52]) P.oval(540 + k, 72, 12, 12, INK, 0); } },
    { id: 'dizzy', name: '懵了', eyes: 'swirl', mouth: 'zig', move: 'sway', art(P) { for (const [x, y, r] of [[150, 20, 30], [320, -26, 38], [490, 16, 30]]) star(P, x, y, r); P.text('？', 604, 190, 100, SUN, 0.3); } },
    { id: 'panic', name: '慌了', eyes: 'shake', mouth: 'wail', move: 'shiver', art(P, f, S) { for (const [x, a] of [[60, -0.25], [580, 0.25]]) HANDS.open(P, x, 540, S, a); drop(P, 590, 160, 34, 0.35); drop(P, 46, 170, 34, -0.35); drop(P, 540, 60, 26, 0.3); } },
    { id: 'roll', name: '呵呵', eyes: 'up', mouth: 'skew', move: 'tilt' },
    { id: 'palm', name: '没眼看', eyes: 'none', mouth: 'frown', move: 'nod', art(P, f, S) { const x = (f.l[0] + f.r[0]) / 2, y = (f.l[1] + f.r[1]) / 2; P.c.save(); P.c.translate(x, y + 14); P.c.scale(1.6, 1.45); HANDS.open(P, 0, 12, S, -0.18); P.c.restore(); drop(P, 580, 130, 36, 0.3); } },
    { id: 'sick', name: '吐了', eyes: 'cross', mouth: 'sick', move: 'nod', shade: '#5fae2e', art(P, f) { const [x, y, m] = f.m, w = m * (f.beak ? 0.62 : 0.8), b = 640; ['#ff5a4d', '#ff9b3d', '#ffdc4a', '#7fd65a', '#49b3f2'].forEach((c, i) => P.poly([[x - w + i * w * 0.4, y], [x - w + (i + 1) * w * 0.4, y], [x - w * 1.35 + (i + 1) * w * 0.54, b], [x - w * 1.35 + i * w * 0.54, b]], c, 0)); P.line([[x - w, y], [x - w * 1.35, b]], 13); P.line([[x + w, y], [x + w * 1.35, b]], 13); P.line(Array.from({ length: 7 }, (_, i) => [x - w * 1.45 + i * w * 0.48, b + (i % 2 ? 16 : -4)]), 13); if (f.beak) P.blob([[x - m, y - 2], [x, y + 8], [x + m, y - 2], [x + m * 0.6, y - 40], [x, y - 52], [x - m * 0.6, y - 40]], '#ff9430', 13); else P.line(ring(x, y + 8, w * 1.08, w * 0.6, 180, 360, 6), 17); } },
  ]],
  ['牌桌', [
    { id: 'hurry', name: '快点啊', eyes: 'mad', mouth: 'skew', move: 'shake', art(P, f, S) { const x = 530, y = 528; for (const s of [-1, 1]) { P.oval(x + s * 58, y - 92, 32, 24, '#ff5a4d', 12, s * 0.6); P.line([[x + s * 50, y + 76], [x + s * 72, y + 108]], 20); } P.oval(x, y, 98, 98, '#fffaf0', 17); P.line([[x, y], [x, y - 62]], 13); P.line([[x, y], [x + 42, y + 20]], 13); rays(P, x, y, 78, 82, 0, 270, 4, 9); rays(P, x, y, 130, 168, 325, 385, 3, 13); } },
    { id: 'think', name: '我想想', eyes: 'up', mouth: 'skew', move: 'tilt', art(P, f, S) { const [x] = f.m; HANDS.point(P, x + 74, f.chin + 26, S, -0.9, 0.9); bubble(P, 556, 60, 100, 54, -50); for (const k of [-44, 0, 44]) P.oval(556 + k, 62, 11, 11, INK, 0); } },
    { id: 'melon', name: '吃瓜', eyes: 'side', mouth: 'small', move: 'nod', art(P, f, S) { const y = 520; P.blob([[130, y], [320, y + 24], [510, y], [474, y + 88], [320, y + 132], [166, y + 88]], '#3f9a4b', 15); P.blob([[154, y + 4], [320, y + 24], [486, y + 4], [450, y + 66], [320, y + 100], [190, y + 66]], '#ff5a5a', 0); for (const [x, v] of [[230, 34], [300, 56], [370, 40], [340, 76], [262, 66], [426, 30]]) P.oval(x, y + v, 7, 11, INK, 0); palm(P, 140, y + 56, 46, S); palm(P, 500, y + 56, 46, S); } },
    { id: 'allin', name: '全下！', eyes: 'fierce', mouth: 'grin', move: 'pop', art(P, f, S) { for (const [x, n, c] of [[180, 3, '#49b3f2'], [320, 5, '#ff5a4d'], [460, 4, '#8fd66a']]) for (let i = 0; i < n; i++) { const y = 640 - i * 27; P.oval(x, y, 74, 28, c, 12); P.line([[x - 40, y + 12], [x - 28, y + 19]], 11, '#fff6e0'); P.line([[x + 28, y + 19], [x + 40, y + 12]], 11, '#fff6e0'); } } },
    { id: 'rich', name: '发财了', eyes: 'cash', mouth: 'grin', move: 'bounce', art(P) { for (const [x, y, r] of [[30, 110, 42], [596, 84, 48], [640, 220, 34], [4, 260, 30], [130, 12, 30], [520, 590, 46], [110, 600, 40]]) coin(P, x, y, r); } },
    { id: 'zap', name: '被电了', eyes: 'swirl', mouth: 'wail', move: 'shiver', shade: '#1c1c3c', art(P, f) { bolt(P, 20, 150, 1.1, 0.35); bolt(P, 620, 160, 1.2, -0.3); bolt(P, 588, 470, 0.9, -0.9); for (const [x, y, k] of [[250, 40, 40], [340, -16, 52], [420, 36, 34]]) puff(P, x, y, k, '#6b6a86'); } },
    { id: 'phew', name: '活下来了', eyes: 'shut', mouth: 'small', move: 'drop', blush: true, art(P, f, S) { drop(P, f.r[0] + f.r[2] * 0.7, f.r[1] - f.r[2] * 1.35, 32, 0.3); puff(P, f.m[0] + f.m[2] + 60, f.m[1] + 66, 44); puff(P, f.m[0] + f.m[2] + 134, f.m[1] + 92, 26); HANDS.open(P, 120, 590, S, 0.7); } },
    { id: 'taunt', name: '来啊', eyes: ['happy', 'sly'], mouth: 'tongue', move: 'sway', art(P, f, S) { HANDS.open(P, 50, 430, S, -0.4); HANDS.open(P, 590, 430, S, 0.4); } },
  ]],
  ['熄灯', [
    { id: 'hide', name: '宿管来了', eyes: 'tiny', mouth: 'zig', move: 'shiver', art(P, f, S) { const y = f.m[1] - f.m[2] * (f.beak ? 0.72 : 0.5); P.blob([[-30, y + 60], [100, y + 20], [320, y + 8], [540, y + 20], [670, y + 60], [676, 640], [320, 656], [-36, 640]], '#6d62c8', 16); P.blob([[-30, y + 60], [100, y + 20], [320, y + 8], [540, y + 20], [670, y + 60], [664, y + 108], [540, y + 72], [320, y + 58], [100, y + 72], [-24, y + 108]], '#efe4ff', 13); for (const [x, v] of [[90, 160], [250, 120], [420, 170], [570, 130]]) if (y + v < 620) star(P, x, y + v, 24); palm(P, 176, y + 34, 44, S); palm(P, 470, y + 34, 44, S); drop(P, 590, 120, 32, 0.3); } },
    { id: 'ghost', name: '讲鬼故事', eyes: 'fierce', mouth: 'grin', move: 'sway', torch: true, art(P, f, S) { low(P, () => { P.poly([[270, 612], [370, 612], [352, 700], [288, 700]], '#4a5bd0', 14); P.poly([[246, 574], [394, 574], [370, 618], [270, 618]], SUN, 14); palm(P, 320, 668, 44, S); }, 94); } },
    { id: 'yawn', name: '困了', eyes: ['shut', 'tired'], mouth: 'yawn', move: 'nod', art(P, f) { drop(P, f.l[0] - f.l[2] * 0.7, f.l[1] + f.l[2] * 0.75, 24, 0.3); puff(P, f.m[0] + f.m[2] + 70, f.m[1] + 60, 34); } },
    { id: 'sleep', name: '睡着了', eyes: 'shut', mouth: 'small', move: 'breathe', art(P, f) { P.text('Z', 500, 70, 88, '#a9c6ff', 0.1); P.text('Z', 580, -4, 112, '#a9c6ff', 0.2); const x = f.m[0] + 70, y = f.m[1] - 26; P.oval(x + 44, y - 4, 52, 52, '#bfe9ff', 11); P.line(ring(x + 44, y - 4, 32, 32, 200, 260, 3), 9, '#fff'); } },
    { id: 'night', name: '晚安', eyes: 'happy', mouth: 'smile', move: 'wave', blush: true, art(P, f, S) { P.c.save(); if (f.beak) { P.c.translate(34, 118); P.c.scale(0.9, 0.9); } else if (f.l[0] === 208) P.c.translate(0, 80); else if (f.l[0] === 160) P.c.translate(-20, 122); P.blob([[150, 66], [220, -40], [380, -74], [520, -10], [612, 120], [566, 130], [470, 60], [480, 84]], '#49b3f2', 15); P.blob([[132, 84], [150, 44], [320, 24], [492, 58], [500, 104], [320, 72]], '#fff8e6', 13); P.oval(596, 146, 34, 34, '#fff8e6', 12); P.c.restore(); HANDS.open(P, 590, 520, S, 0.3); } },
    { id: 'cold', name: '好冷', eyes: 'tight', mouth: 'teeth', move: 'shiver', shade: '#2c86ff', art(P) { for (const [x, y, r] of [[24, 110, 44], [604, 90, 50], [636, 330, 34]]) for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; P.line([[x - r * Math.cos(a), y - r * Math.sin(a)], [x + r * Math.cos(a), y + r * Math.sin(a)]], 20); } for (const [x, y, r] of [[24, 110, 44], [604, 90, 50], [636, 330, 34]]) for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; P.line([[x - r * Math.cos(a), y - r * Math.sin(a)], [x + r * Math.cos(a), y + r * Math.sin(a)]], 9, '#c9efff'); } } },
    { id: 'hungry', name: '饿了', eyes: 'down', mouth: 'small', move: 'nod', art(P, f, S) { drop(P, f.m[0] + f.m[2] * 0.62, f.m[1] + 34, 24); low(P, () => { const y = 590; for (const x of [230, 320, 410]) P.line([[x, y - 40], [x - 16, y - 66], [x + 10, y - 92], [x - 6, y - 118]], 9, '#fff8e6'); P.blob([[170, y - 16], [320, y - 34], [470, y - 16], [440, y + 90], [200, y + 90]], '#ff5a4d', 15); P.oval(320, y - 14, 148, 26, '#ffdc8a', 12); for (const k of [-90, -36, 20, 74]) P.line(ring(320 + k, y - 14, 28, 11, 180, 360, 4), 7, '#d98f2e'); P.text(tr('面'), 320, y + 46, 62, '#fff6e0'); palm(P, 170, y + 40, 44, S); palm(P, 470, y + 40, 44, S); }, 108); } },
    { id: 'again', name: '再来一局', eyes: 'star', mouth: 'grin', move: 'pop', art(P, f, S) { for (const [x, a, t, c] of [[470, -0.22, 'K', '#e2283c'], [548, 0.12, 'A', INK]]) { const q = (u, v) => spin(x + u, 520 + v, x, 560, a); P.poly([q(-54, -84), q(54, -84), q(54, 76), q(-54, 76)], '#fffaf0', 13); P.c.save(); P.c.translate(...q(0, -4)); P.c.rotate(a); P.c.font = 'bold 92px Georgia, serif'; P.c.textAlign = 'center'; P.c.textBaseline = 'middle'; P.c.fillStyle = c; P.c.fillText(t, 0, 0); P.c.restore(); } palm(P, 512, 610, 54, S); } },
  ]],
];
export const EMOTES = new Map(GROUPS.flatMap(g => g[1]).map(e => [e.id, e]));

// ================= 合成 =================
const heads = new Map();
const head = id => { if (!heads.has(id)) heads.set(id, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `emotes/${id}.png`; })); return heads.get(id); };
const canvas = n => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };

function paintFace(c, img, e, f, suit, seed) {
  const P = Pen(c, seed);
  c.drawImage(img, 0, 0, 640, 640);
  c.save();
  c.globalCompositeOperation = 'source-atop'; // 只染脸，不染外面
  if (e.shade) { const g = c.createLinearGradient(0, 40, 0, 560), top = e.shade; g.addColorStop(0, top + 'b8'); g.addColorStop(0.75, top + '10'); c.fillStyle = g; c.fillRect(0, 0, 640, 640); }
  if (e.torch) { const g = c.createRadialGradient(320, 660, 40, 320, 560, 560); g.addColorStop(0, '#ffe88a90'); g.addColorStop(0.45, '#2a205a30'); g.addColorStop(1, '#120d38e0'); c.fillStyle = g; c.fillRect(0, 0, 640, 640); }
  c.restore();
  if (e.blush) cheeks(P, f, '#ff5f78', 14); else cheeks(P, f);
  const [l, r] = Array.isArray(e.eyes) ? e.eyes : [e.eyes, e.eyes];
  if (f.beak) { if (e.mouth !== 'sick') beak(P, ...f.m, e.mouth); } else MOUTHS[e.mouth](P, ...f.m);
  EYES[l](P, ...f.l, -1);
  EYES[r](P, ...f.r, 1);
}
const cache = new Map();
/** 画好一个表情，返回两帧画布（线条轻轻抖动） */
export function sticker(char, id, px = 240) {
  const def = CHARS.find(c => c.id === char) || CHARS[0], key = `${def.id}/${id}/${px}`;
  if (!cache.has(key)) {
    if (cache.size > 160) cache.clear();
    const p = Promise.all([head(def.id), document.fonts ? document.fonts.load('40px Doodle', '哈嘿面' + tr('哈') + tr('嘿') + tr('面')).catch(() => 0) : 0]).then(([img]) => [1, 2].map(seed => draw(img, EMOTES.get(id), FACES[def.id], def.suit, px, seed)));
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return cache.get(key);
}
function draw(img, e, f, suit, px, seed) {
  const k = px / SIZE, a = canvas(px), c = a.getContext('2d');
  c.scale(k, k);
  if (e.split) { // 从中间裂成两半
    const face = canvas(px), g = face.getContext('2d'), zig = [[330, -40], [290, 110], [362, 210], [296, 330], [356, 440], [300, 540], [340, 700]];
    g.scale(k, k); paintFace(g, img, e, f, suit, seed);
    for (const s of [-1, 1]) {
      c.save(); c.translate(OX + s * 22, OY); c.rotate(s * 0.05); c.beginPath(); zig.forEach(p => c.lineTo(...p)); c.lineTo(s * 900, 700); c.lineTo(s * 900, -40); c.clip();
      c.drawImage(face, 0, 0, SIZE, SIZE);
      Pen(c, seed).line(zig.slice(1, -1), 14); c.restore();
    }
  } else { c.translate(OX, OY); paintFace(c, img, e, f, suit, seed); }
  if (e.art) e.art(Pen(c, seed + 40), f, suit);
  // 剪下来的贴纸边
  const out = canvas(px), o = out.getContext('2d'), w = px * 0.017;
  for (let i = 0; i < 16; i++) o.drawImage(a, w * Math.cos(i * TAU / 16), w * Math.sin(i * TAU / 16));
  o.globalCompositeOperation = 'source-in'; o.fillStyle = '#fff8e8'; o.fillRect(0, 0, px, px);
  o.globalCompositeOperation = 'source-over'; o.drawImage(a, 0, 0);
  return out;
}
