// 很小的动画工具：一段动画就是 0→1 的回调。换阶段时 flush，没播完的直接跳到结尾。
export const ease = { out: t => 1 - (1 - t) ** 3, io: t => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, back: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2, lin: t => t };
let list = [], clock = 0;
export const now = () => clock;
export function run(dur, fn, { delay = 0, e = ease.io, done } = {}) { list.push({ at: clock + delay, dur, fn, e, done }); }
export const later = (delay, fn) => run(0, () => {}, { delay, done: fn });
export function tick(dt) {
  clock += dt;
  const cur = list;
  list = [];
  const keep = cur.filter(a => {
    if (clock < a.at) return true;
    const t = a.dur ? Math.min(1, (clock - a.at) / a.dur) : 1;
    a.fn(a.e(t));
    if (t < 1) return true;
    if (a.done) a.done();
    return false;
  });
  list = keep.concat(list);
}
export function flush() {
  for (let guard = 0; list.length && guard < 20; guard++) {
    const cur = list.sort((a, b) => a.at - b.at);
    list = [];
    for (const a of cur) { a.fn(1); if (a.done) a.done(); }
  }
}
