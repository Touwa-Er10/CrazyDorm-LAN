// 角色名单。换新角色：更新 web/chars 下的模型和此处名单，并同步检查表情定位及贴图。
import { THREE, V, crayonMat, inkMat, smoothNormals, paint, texture, Kit } from './gfx.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const CHARS = [
  { id: 'toast', name: tr('吐司'), suit: '#ffcf3d', line: tr('边边不许切') },
  { id: 'duck', name: tr('鸭子'), suit: '#ff9fd0', line: tr('嘴硬，但是真的') },
  { id: 'shroom', name: tr('蘑菇'), suit: '#8fd66a', line: tr('长在下铺') },
  { id: 'tako', name: tr('章鱼小丸子'), suit: '#49b3f2', line: tr('外脆里也慌') },
  { id: 'tv', name: tr('电视机'), suit: '#ff7a59', line: tr('没信号，别问') },
];
export const charOf = id => CHARS.find(c => c.id === id) || CHARS[0];

const cache = new Map(), faces = new Map();
const face = n => { if (!faces.has(n)) faces.set(n, crayonMat({ map: texture(`art/${n}.png`), gap: -0.3, transparent: true, side: THREE.DoubleSide })); return faces.get(n); };
const HEAD_Y = 0.86;

function loadModel(def) {
  if (cache.has(def.id)) return cache.get(def.id);
  const p = new GLTFLoader().loadAsync(`chars/${def.id}.glb`).then(gltf => {
    gltf.scene.updateMatrixWorld(true);
    const parts = { head: [], body: [] }, decals = { head: [], body: [] };
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      const g = new THREE.BufferGeometry(), src = o.geometry;
      for (const k of ['position', 'normal', 'uv']) {
        const a = src.attributes[k];
        if (!a) continue;
        const out = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) out[i * a.itemSize + j] = a.getComponent(i, j);
        g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize));
      }
      g.setIndex(src.index ? [...src.index.array] : [...Array(src.attributes.position.count).keys()]);
      g.applyMatrix4(o.matrixWorld);
      g.computeBoundingBox();
      const at = (g.boundingBox.min.y + g.boundingBox.max.y) / 2 > HEAD_Y ? 'head' : 'body';
      const [kind, ...rest] = o.material.name.split('_');
      if (kind === 'p') decals[at].push([g, rest.join('_').replace(/\.\d+$/, '')]);
      else { g.deleteAttribute('uv'); parts[at].push(paint(g, '#' + rest[0].slice(0, 6))); }
    });
    const out = {};
    for (const k of ['head', 'body']) {
      const g = parts[k].length ? mergeGeometries(parts[k]) : null;
      out[k] = { geo: g, ink: g && smoothNormals(g), decals: decals[k].map(([d, n]) => [paint(d, '#ffffff'), n]) };
    }
    return out;
  });
  cache.set(def.id, p);
  return p;
}

const armGeo = new THREE.CapsuleGeometry(0.075, 1, 4, 10);
/** 一个坐着的角色：头能歪能点，两只手能伸到指定位置 */
export class Actor {
  constructor(id) {
    this.root = new THREE.Group(); // 座位
    this.body = new THREE.Group(); // 跳、倒、被拖走
    this.head = new THREE.Group();
    this.root.add(this.body);
    this.body.add(this.head);
    this.skin = []; // 换角色时要拆掉的部件
    this.arms = [];
    this.hands = [V(-0.3, 0.72, 0.5), V(0.3, 0.72, 0.5)];
    this.phase = Math.random() * 9;
    this.set(id);
  }
  set(id) {
    if (this.id === id) return;
    this.id = id;
    const def = charOf(id);
    this.suit = def.suit;
    this.ready = loadModel(def).then(m => {
      if (this.id !== id) return;
      this.skin.forEach(o => o.removeFromParent());
      this.skin = [];
      this.arms = [];
      const mat = crayonMat({ paper: '#fff6e0', scale: 0.55, gap: 0.04 });
      this.head.position.y = HEAD_Y;
      for (const [k, to, dy] of [['head', this.head, -HEAD_Y], ['body', this.body, 0]]) {
        const g = new THREE.Group();
        g.position.y = dy;
        if (m[k].geo) g.add(new THREE.Mesh(m[k].geo, mat), new THREE.Mesh(m[k].ink, inkMat(2.6)));
        for (const [d, n] of m[k].decals) { const f = new THREE.Mesh(d, face(n)); f.renderOrder = 1; g.add(f); }
        to.add(g);
        this.skin.push(g);
      }
      const sm = crayonMat({ color: this.suit, paper: '#fff6e0', gap: 0.04 }), white = paint(armGeo.clone(), '#ffffff'), wb = paint(new THREE.SphereGeometry(0.1, 14, 10), '#ffffff');
      for (let i = 0; i < 2; i++) {
        const arm = new THREE.Mesh(white, sm), hand = new THREE.Mesh(wb, sm);
        arm.add(new THREE.Mesh(armGeo, inkMat(2.6)));
        hand.add(new THREE.Mesh(wb, inkMat(2.6)));
        this.body.add(arm, hand);
        this.skin.push(arm, hand);
        this.arms.push({ arm, hand });
      }
    });
  }
  /** 每帧：呼吸，把手臂接到手的位置 */
  update(t) {
    const b = Math.sin(t * 1.7 + this.phase);
    this.head.position.y = HEAD_Y + b * 0.012;
    this.head.rotation.z = (this.tilt || 0) + Math.sin(t * 0.6 + this.phase) * 0.035;
    this.head.rotation.y = this.turn || 0;
    this.head.rotation.x = this.nod || 0;
    this.arms.forEach(({ arm, hand }, i) => {
      const a = V((i ? 1 : -1) * 0.25, 0.66, 0), h = this.hands[i], d = h.clone().sub(a), l = d.length();
      hand.position.copy(h);
      arm.position.copy(a).addScaledVector(d, 0.5);
      arm.scale.set(1, l / 1.15, 1);
      arm.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    });
  }
  restHands() { return [V(-0.3, 0.72, 0.5), V(0.3, 0.72, 0.5)]; }
}
