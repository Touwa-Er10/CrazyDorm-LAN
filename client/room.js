// 场景：熄了灯的宿舍，地上支一张小桌，桌子上面吊着一盏台灯。
import { THREE, V, Kit, crayonMat, canvasTexture, scribble, ring } from './gfx.js';

export const TABLE_Y = 0.8, TABLE_R = 1.42, SEAT_R = 2.02, STOOL_Y = 0.34;
const BACK = -5;

function poster(w, h, draw) {
  return canvasTexture(w, h, (g) => { g.font = '40px Doodle, sans-serif'; g.textAlign = 'center'; draw(g, w, h); });
}
function sign(scene, tex, w, h, pos, rotY, tilt = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(1), 3));
  const m = new THREE.Mesh(g, crayonMat({ map: tex, gap: 0.02, scale: 0.8 }));
  m.position.set(...pos);
  m.rotation.set(0, rotY, tilt, 'YXZ');
  scene.add(m);
  return m;
}

function bunk(k, x, z, colors) {
  const s = Math.sign(x), W = 1.5, L = 3.6, wood = '#c98a4b', iron = '#6f86c9';
  for (const px of [-W / 2, W / 2]) for (const pz of [-L / 2, L / 2]) k.box(0.12, 3.5, 0.12, iron, [x + px, 1.75, z + pz]);
  for (const [i, y] of [[0, 0.62], [1, 2.35]]) {
    k.box(W, 0.12, L, wood, [x, y, z]);
    k.box(W - 0.08, 0.2, L - 0.1, '#f3efe2', [x, y + 0.15, z], [0, 0, 0], 0.08);
    k.box(W, 0.26, 2.3, colors[i], [x - s * 0.03, y + 0.27, z + 0.55], [0, 0, 0], 0.12); // 被子
    k.box(W - 0.4, 0.22, 0.6, colors[i + 2], [x, y + 0.34, z - 1.4], [0.15, 0, 0.05], 0.1); // 枕头
    k.box(0.07, 0.07, L, iron, [x - s * W / 2, y + 0.62, z]);
    k.box(0.07, 0.07, L, iron, [x - s * W / 2, y + 0.38, z]);
  }
  for (let i = 0; i < 6; i++) k.box(0.06, 0.06, 0.5, iron, [x - s * (W / 2 + 0.05), 0.55 + i * 0.38, z + L / 2 - 0.35]); // 梯子
  k.ball(0.36, colors[1], [x + s * 0.05, 2.75, z + 0.2], [1.5, 0.55, 2.4]); // 上铺睡着的人，只露出一团被子
}

export function buildRoom(scene) {
  scene.background = new THREE.Color('#070a1a');
  const shell = new Kit();
  shell.box(12,5,.2,'#5a76c8',[0,2.5,5.6]);
  shell.box(12,1.05,.06,'#3f9a86',[0,.52,5.46]);
  shell.box(12, 5, 0.2, '#5a76c8', [0, 2.5, BACK - 0.1], [0, 0, 0], 0.01);
  shell.box(0.2, 5, 12, '#5a76c8', [-4.7, 2.5, 0], [0, 0, 0], 0.01).box(0.2, 5, 12, '#5a76c8', [4.7, 2.5, 0], [0, 0, 0], 0.01);
  shell.box(12, 1.05, 0.06, '#3f9a86', [0, 0.52, BACK + 0.03], [0, 0, 0], 0.01); // 学校爱刷的绿墙裙
  shell.box(0.06, 1.05, 12, '#3f9a86', [-4.58, 0.52, 0], [0, 0, 0], 0.01).box(0.06, 1.05, 12, '#3f9a86', [4.58, 0.52, 0], [0, 0, 0], 0.01);
  scene.add(shell.mesh({ scale: 0.42, gap: 0.24 }, 0));
  const floor = new Kit();
  for (let i = -5; i < 5; i++) floor.box(0.98, 0.1, 11, i % 2 ? '#b98a5e' : '#a87850', [i + 0.5, -0.05, 0], [0, 0, 0], 0.01);
  scene.add(floor.mesh({ scale: 0.4, gap: 0.2, floor: true }, 1.6));
  const rug = new Kit().cyl(3.05, 3.05, 0.02, '#e0607e', [0, 0.012, 0], [0, 0, 0], 48).cyl(2.6, 2.6, 0.02, '#f2c14b', [0, 0.02, 0], [0, 0, 0], 48).cyl(2.25, 2.25, 0.02, '#3fae93', [0, 0.028, 0], [0, 0, 0], 48);
  scene.add(rug.mesh({ scale: 0.5, gap: 0.2, floor: true }, 1.6));

  const k = new Kit();
  bunk(k, -3.75, -2.2, ['#f08a5d', '#6a8df0', '#ffd45e', '#ff9fc0']);
  bunk(k, 3.75, -2.2, ['#8f6fe0', '#5fc27a', '#ff9fc0', '#ffd45e']);
  // 桌子
  k.cyl(TABLE_R, TABLE_R, 0.1, '#d99a55', [0, TABLE_Y - 0.05, 0], [0, 0, 0], 40);
  k.cyl(TABLE_R - 0.12, TABLE_R - 0.12, 0.02, '#2f8f74', [0, TABLE_Y + 0.004, 0], [0, 0, 0], 40);
  k.cyl(0.14, 0.2, 0.7, '#b87a40', [0, 0.36, 0]).cyl(0.6, 0.66, 0.08, '#b87a40', [0, 0.05, 0]);
  // 书桌、暖水瓶、拖鞋、脸盆
  k.box(1.5, 0.1, 0.8, '#c98a4b', [-1.95, 1.0, BACK + 0.5]).box(0.1, 1, 0.7, '#a86d38', [-2.6, 0.5, BACK + 0.5]).box(0.1, 1, 0.7, '#a86d38', [-1.3, 0.5, BACK + 0.5]);
  ['#e8543a', '#49b3f2', '#ffd23d', '#8fd66a', '#a07be0'].forEach((c, i) => k.box(0.1, 0.42 + (i % 3) * 0.06, 0.32, c, [-2.45 + i * 0.13, 1.28 + (i % 3) * 0.03, BACK + 0.4], [0, 0, i === 4 ? -0.2 : 0]));
  k.cyl(0.13, 0.17, 0.5, '#e8543a', [-1.55, 1.3, BACK + 0.5]).cyl(0.07, 0.11, 0.14, '#f4ead2', [-1.55, 1.61, BACK + 0.5]);
  k.cyl(0.36, 0.26, 0.2, '#ff8fb5', [1.75, 0.11, BACK + 0.55]);
  for (const [x, z, r, c] of [[-2.35, 1.2, 0.3, '#49b3f2'], [-2.0, 1.32, 0.5, '#49b3f2'], [2.75, 0.4, -0.5, '#ffb52e'], [2.5, 0.75, -1.2, '#ffb52e']]) k.box(0.2, 0.07, 0.46, c, [x, 0.05, z], [0, r, 0], 0.06).box(0.22, 0.1, 0.12, '#fff3d6', [x + Math.sin(r) * -0.05, 0.1, z - 0.05], [0, r, 0], 0.04);
  // 晾衣绳
  k.cyl(0.012, 0.012, 6.1, '#e9e2c8', [0, 3.62, -3.4], [0, 0, Math.PI / 2], 6);
  [['#e8543a', -1.9], ['#fff3d6', -1.25], ['#49b3f2', 1.35], ['#ffd23d', 1.95]].forEach(([c, x], i) => {
    k.box(0.46, 0.55, 0.06, c, [x, 3.32, -3.4], [0, 0, i % 2 ? 0.05 : -0.04]);
    if (i % 3 === 0) k.box(0.2, 0.2, 0.06, c, [x - 0.28, 3.5, -3.4], [0, 0, 0.6]).box(0.2, 0.2, 0.06, c, [x + 0.28, 3.5, -3.4], [0, 0, -0.6]);
  });
  scene.add(k.mesh({ scale: 0.55, gap: 0.12 }, 2.4));

  // 窗户和月亮
  const night = canvasTexture(256, 320, g => {
    g.fillStyle = '#26358f'; g.fillRect(0, 0, 256, 320);
    g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(165, 90, 38, 0, 7); g.fill();
    g.fillStyle = '#26358f'; g.beginPath(); g.arc(148, 80, 33, 0, 7); g.fill();
    for (const [x, y] of [[50, 60], [90, 130], [210, 170], [60, 220], [180, 250], [30, 140]]) scribble(g, [[x - 7, y], [x + 7, y], [x, y], [x, y - 7], [x, y + 7]], 3, '#ffe9a8', 1);
    g.fillStyle = '#1a2260'; g.fillRect(0, 270, 90, 50); g.fillRect(100, 240, 60, 80); g.fillRect(170, 280, 86, 40);
    g.fillStyle = '#ffd45e'; g.fillRect(115, 256, 10, 12);
    scribble(g, [[128, 0], [128, 320]], 12, '#c9b48a', 1); scribble(g, [[0, 150], [256, 150]], 12, '#c9b48a', 1); scribble(g, [[6, 6], [250, 6], [250, 314], [6, 314], [6, 6]], 18, '#c9b48a', 1);
  });
  sign(scene, night, 1.25, 1.55, [-1.95, 2.65, BACK + 0.02], 0).material.uniforms.uGlow.value = 0.55;
  sign(scene, poster(300, 380, (g, w, h) => {
    g.fillStyle = '#fff6dc'; g.fillRect(0, 0, w, h); scribble(g, [[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8], [8, 8]], 6, '#e8543a');
    g.fillStyle = '#e8543a'; g.font = '54px Doodle'; g.fillText(tr('宿舍守则'), w / 2, 74, w - 40);
    g.fillStyle = '#2a2536'; g.font = '32px Doodle'; ['十一点熄灯', '不许串门', '不许打牌', '不许骗人'].forEach((t, i) => g.fillText(tr(t), w / 2, 140 + i * 58, w - 40));
    scribble(g, [[70, 246], [230, 240]], 5, '#e8543a'); scribble(g, [[70, 304], [232, 300]], 5, '#e8543a');
  }), 0.95, 1.2, [1.75, 2.35, BACK + 0.02], 0, -0.04);

  // 灯：线、灯罩、灯泡
  const lamp = new THREE.Group();
  const shade = new Kit().add(new THREE.CylinderGeometry(0.13, 0.46, 0.34, 24, 1, true), '#f0654a', [0, 0.2, 0]).cyl(0.06, 0.13, 0.1, '#c9432c', [0, 0.41, 0]).cyl(0.012, 0.012, 3, '#1c2040', [0, 1.9, 0], [0, 0, 0], 6);
  lamp.add(shade.mesh({ side: THREE.DoubleSide, gap: 0.05 }, 2.2));
  const bulb = new Kit().ball(0.13, '#ffefb0', [0, 0.08, 0]).mesh({ glow: 1, gap: -0.3 }, 0);
  lamp.add(bulb);
  lamp.position.set(0, 3.05, -0.1);
  scene.add(lamp);

  buildDoor(scene);
  return { lamp, bulb };
}

function buildDoor(scene) {
  const root = new THREE.Group(), W = 1.3, H = 2.6;
  root.position.set(0, 0, BACK + 0.04);
  root.add(new Kit().box(0.14, H + 0.1, 0.16, '#8a5a34', [-W / 2 - 0.07, H / 2, 0]).box(0.14, H + 0.1, 0.16, '#8a5a34', [W / 2 + 0.07, H / 2, 0]).box(W + 0.28, 0.14, 0.16, '#8a5a34', [0, H + 0.05, 0])
    .box(W, H, 0.09, '#b9713c', [0, H / 2, 0.06]).box(W - 0.3, 0.8, 0.03, '#a05f30', [0, 0.65, 0.11]).ball(0.07, '#ffd23d', [W / 2 - 0.16, 1.2, 0.16]).box(0.6, 0.62, 0.03, '#26358f', [0, 1.95, 0.11]).box(0.05, 0.62, 0.05, '#8a5a34', [0, 1.95, 0.12]).box(0.6, 0.05, 0.05, '#8a5a34', [0, 1.95, 0.12]).mesh({ gap: 0.12 }, 2.4));
  scene.add(root);
}

export function stool(color) {
  return new Kit().cyl(0.4, 0.42, 0.12, color, [0, STOOL_Y - 0.06, 0]).cyl(0.06, 0.09, 0.3, '#8a5a34', [0.24, 0.15, 0.2]).cyl(0.06, 0.09, 0.3, '#8a5a34', [-0.24, 0.15, 0.2]).cyl(0.06, 0.09, 0.3, '#8a5a34', [0, 0.15, -0.28]).mesh({ gap: 0.1 }, 2.2);
}
