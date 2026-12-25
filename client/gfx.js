// 画面风格：蜡笔材质、墨线描边，以及“夜里只有一盏灯”的光照。光照全在着色器里算，不用实时阴影，手机上才跑得动。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export { THREE };
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const loader = new THREE.TextureLoader();
export function texture(url) {
  const t = loader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.flipY = false; // 模型的贴图坐标从上往下数
  return t;
}
const crayon = loader.load('art/crayon.png');
crayon.wrapS = crayon.wrapT = THREE.RepeatWrapping;

/** 全场共用的灯光。改这里，所有材质一起变。 */
export const light = {
  uCray: { value: crayon },
  uLamp: { value: V(0, 3.1, 0) }, // 吊在桌子上方的台灯
  uLampOn: { value: 1 },
};

const VERT = `
varying vec3 vP; varying vec3 vN; varying vec3 vW; varying vec3 vWN; varying vec3 vC; varying vec2 vUv;
#ifdef USE_COLOR
#else
attribute vec3 color;
#endif
void main(){
  vP = position; vN = normal; vC = color; vUv = uv;
  vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vWN = normalize(mat3(modelMatrix)*normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = `
precision highp float;
varying vec3 vP; varying vec3 vN; varying vec3 vW; varying vec3 vWN; varying vec3 vC; varying vec2 vUv;
uniform sampler2D uCray; uniform vec3 uLamp; uniform float uLampOn;
uniform vec3 uTint; uniform vec3 uPaper; uniform float uScale; uniform float uGap; uniform float uGlow; uniform float uFloor; uniform float uFade; uniform float uCut;
#ifdef MAP
uniform sampler2D uMap;
#endif
float tri(float s, float o){
  vec3 b = pow(abs(vN), vec3(6.0)); b /= b.x+b.y+b.z; vec3 p = vP*s+o;
  return texture2D(uCray,p.zy).r*b.x + texture2D(uCray,p.xz).r*b.y + texture2D(uCray,vec2(-p.x,p.y)*vec2(0.6,1.3)).r*b.z;
}
void main(){
  vec3 c = vC*uTint; float a = 1.0;
#ifdef MAP
  vec4 m = texture2D(uMap, vUv); c *= m.rgb; a = m.a; if (a < uCut) discard;
#endif
  float g = clamp((tri(uScale,0.0)-0.80)/0.18,0.0,1.0);
  float big = clamp((tri(uScale*0.31,0.37)-0.80)/0.18,0.0,1.0);
  float cover = smoothstep(uGap-0.10, uGap+0.10, g*0.75+big*0.25);
  c *= mix(1.0, 0.82, smoothstep(0.75,0.25,big));
  c = mix(uPaper, c, max(cover,0.3));
  vec3 n = normalize(vWN) * (gl_FrontFacing ? 1.0 : -1.0);
  // 夜色打底，只留一点蓝
  vec3 lit = vec3(0.105,0.125,0.25);
  vec3 L = uLamp - vW; float d = length(L); L /= d;
  float nl = smoothstep(-0.03,0.05, dot(n,L)*0.5+0.5-0.47-(g-0.5)*0.30);
  // 灯罩把光收成一个锥，墙的上半截是暗的
  float cone = smoothstep(0.02,0.62, L.y);
  float fall = 1.0/(1.0+0.10*d*d);
  lit += uLampOn*vec3(1.30,1.02,0.66)*(0.22+0.78*nl)*cone*fall*1.18;
  if (uFloor > 0.0) { float r = length(vW.xz); lit *= mix(0.42, 1.0, smoothstep(1.15,1.75,r)); }
  vec3 col = mix(c*lit, c, uGlow)*uFade;
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;
const INK_VERT = `
uniform float uPx; uniform vec2 uRes;
float h(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
void main(){
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0);
  vec3 n = normalize(normalMatrix*normal); vec2 o = normalize(n.xy+1e-5);
  float w = uPx*(0.65+0.7*h(floor(position*9.0)));
  p.xy += o*w/uRes*2.0*p.w*clamp(3.2/p.w,0.45,1.5); p.z += 0.0008*p.w;
  gl_Position = p;
}`;
const INK_FRAG = `precision mediump float; uniform vec3 uInk; void main(){ gl_FragColor = vec4(uInk,1.0);
#include <colorspace_fragment>
}`;

const mats = new Set();
export function crayonMat({ color = '#ffffff', map = null, paper = '#141a38', scale = 0.5, gap = 0.16, glow = 0, floor = false, side = THREE.FrontSide, transparent = false, cut = 0.02 } = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, side, transparent, depthWrite: !transparent,
    defines: map ? { MAP: 1 } : {},
    uniforms: {
      ...light, uTint: { value: new THREE.Color(color) }, uPaper: { value: new THREE.Color(paper) }, uScale: { value: scale },
      uGap: { value: gap }, uGlow: { value: glow }, uFloor: { value: floor ? 1 : 0 }, uFade: { value: 1 }, uCut: { value: cut }, ...(map ? { uMap: { value: map } } : {}),
    },
  });
}
const inkRes = { value: new THREE.Vector2(1, 1) };
export function inkMat(px = 2.2, color = '#0a0d22') {
  const m = new THREE.ShaderMaterial({ vertexShader: INK_VERT, fragmentShader: INK_FRAG, side: THREE.BackSide, uniforms: { uRes: inkRes, uPx: { value: px }, uInk: { value: new THREE.Color(color) } } });
  mats.add(m);
  m.userData.px = px;
  return m;
}
export function setResolution(w, h, dpr) {
  inkRes.value.set(w, h);
  for (const m of mats) m.uniforms.uPx.value = m.userData.px * dpr;
}

/** 给几何体涂一个颜色，方便合并成一个网格一次画完 */
export function paint(geo, color) {
  const g = geo.index ? geo : geo.clone(), c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
/** 描边用的法线：同一位置的点取平均，方块的角才不会裂开 */
export function smoothNormals(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, sum = new Map(), key = i => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i), s = sum.get(k) || [0, 0, 0];
    s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i);
    sum.set(k, s);
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const s = sum.get(key(i)), l = Math.hypot(...s) || 1; out.set([s[0] / l, s[1] / l, s[2] / l], i * 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', p);
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  g.setIndex(geo.index);
  return g;
}
export function inked(geo, mat, px) {
  const m = new THREE.Mesh(geo, mat);
  m.add(new THREE.Mesh(smoothNormals(geo), inkMat(px)));
  return m;
}

/** 攒一堆刷了色的几何体，最后合成一个网格 */
export class Kit {
  constructor() { this.parts = []; }
  add(geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    let g = geo.index ? geo.clone() : geo;
    g.applyMatrix4(new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...scl)));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    this.parts.push(paint(g, color));
    return this;
  }
  box(w, h, d, color, pos, rot, r = 0.03) { return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), color, pos, rot); }
  cyl(r0, r1, h, color, pos, rot, seg = 20) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, pos, rot); }
  ball(r, color, pos, scl, seg = 16) { return this.add(new THREE.SphereGeometry(r, seg, seg * 0.6 | 0), color, pos, [0, 0, 0], scl); }
  geometry() { return mergeGeometries(this.parts); }
  mesh(opt = {}, px = 2.2) { const g = this.geometry(), m = crayonMat(opt); return px ? inked(g, m, px) : new THREE.Mesh(g, m); }
}

/** 在画布上画贴图 */
export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** 抖动的手绘线：同一条线描几遍 */
export function scribble(g, pts, width, color, jitter = 2, times = 2) {
  g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = 'round';
  for (let k = 0; k < times; k++) {
    g.beginPath();
    pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x + Math.sin(i * 7.3 + k * 2.1) * jitter, y + Math.cos(i * 5.7 + k * 3.3) * jitter));
    g.stroke();
  }
}
export const ring = (x, y, rx, ry = rx, a0 = 0, a1 = Math.PI * 2, n = 24) => Array.from({ length: n + 1 }, (_, i) => [x + rx * Math.cos(a0 + (a1 - a0) * i / n), y + ry * Math.sin(a0 + (a1 - a0) * i / n)]);
