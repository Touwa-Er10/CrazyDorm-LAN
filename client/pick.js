// 选角色：几个角色站在转盘上，左右划，选中的转到灯下
import { THREE, V, Kit, light } from './gfx.js';
import { Actor, CHARS } from './chars.js';
import { stool, STOOL_Y } from './room.js';

const R = 2.1;
export class Picker {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070a1a');
    this.camera = new THREE.PerspectiveCamera(42, 2, 0.05, 40);
    const k = new Kit().box(30, 8, 0.2, '#5a76c8', [0, 3, -5], [0, 0, 0], 0.01).box(30, 1, 0.1, '#3f9a86', [0, 0.5, -4.87], [0, 0, 0], 0.01);
    this.scene.add(k.mesh({ scale: 0.42, gap: 0.24 }, 0));
    const f = new Kit().box(30, 0.1, 12, '#a87850', [0, -0.06, 0], [0, 0, 0], 0.01).cyl(3.1, 3.1, 0.02, '#e0607e', [0, 0.012, 0], [0, 0, 0], 48).cyl(2.7, 2.7, 0.02, '#f2c14b', [0, 0.02, 0], [0, 0, 0], 48).cyl(1.4, 1.4, 0.02, '#3fae93', [0, 0.028, 0], [0, 0, 0], 40);
    this.scene.add(f.mesh({ scale: 0.45, gap: 0.18 }, 1.6));
    this.spin = new THREE.Group();
    this.scene.add(this.spin);
    this.actors = CHARS.map((c, i) => {
      const a = i / CHARS.length * Math.PI * 2, g = new THREE.Group(), actor = new Actor(c.id);
      g.position.set(Math.sin(a) * R, 0, Math.cos(a) * R);
      g.rotation.y = a;
      actor.root.position.y = STOOL_Y - 0.16;
      g.add(actor.root, stool(c.suit));
      this.spin.add(g);
      return actor;
    });
    this.index = 0;
    this.rot = 0;
  }
  get char() { const n = CHARS.length; return CHARS[((this.index % n) + n) % n]; }
  choose(id) { this.index = Math.max(0, CHARS.findIndex(c => c.id === id)); this.rot = -this.index / CHARS.length * Math.PI * 2; }
  update(dt, t) {
    const to = -this.index / CHARS.length * Math.PI * 2;
    this.rot += (to - this.rot) * (1 - Math.exp(-dt * 7));
    this.spin.rotation.y = this.rot;
    light.uLamp.value.set(0, 3.1, 1.9);
    light.uLampOn.value = 1.05;
    const front = this.char.id;
    this.actors.forEach(a => {
      const on = a.id === front;
      a.lift = (a.lift || 0) + ((on ? 1 : 0) - (a.lift || 0)) * (1 - Math.exp(-dt * 8));
      a.body.position.y = Math.abs(Math.sin(t * 3)) * 0.05 * a.lift;
      a.hands = [V(-0.3, 0.72, 0.42), V(0.3 + 0.15 * a.lift, 0.72 + 0.42 * a.lift, 0.42 - 0.2 * a.lift + Math.sin(t * 8) * 0.06 * a.lift)];
      a.update(t);
    });
    this.camera.position.set(0.5, 1.6, 5.6);
    this.camera.lookAt(0.95, 1.05, 0);
  }
}
