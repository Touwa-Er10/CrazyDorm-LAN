// 背景音乐和音效，全部用程序现算，不带音频文件。
// 音乐开局前先在后台算成一整段再循环播，玩的时候不占手机性能；音效用到时才响。
const RATE = 24000, BEAT = 60 / 88, BARS = 24, LENGTH = BARS * 4 * BEAT, MUSIC = 0.5, SFX = 0.75;
const hz = midi => 440 * 2 ** ((midi - 69) / 12);

// ================= 曲子 =================
// 每小节一到两个和弦：[低音, 和弦音…]
const CH = {
  F: [41, 57, 60, 64], Em: [40, 58, 62, 67], A7: [45, 55, 61, 64], Dm: [38, 57, 60, 65], Cm: [36, 58, 63, 67], F7: [41, 57, 63, 67],
  Bb: [46, 57, 62, 65], Am: [45, 55, 60, 64], D7: [38, 54, 60, 64], Gm: [43, 58, 62, 65], C7: [36, 58, 62, 64],
};
const PART_A = ['F', 'Em A7', 'Dm', 'Cm F7', 'Bb', 'Am D7', 'Gm', 'C7'], PART_B = ['Bb', 'C7', 'Am', 'Dm', 'Gm', 'C7', 'F', 'Gm C7'];
// 旋律：每小节一串 [第几个八分音符, 音高, 响几拍]
const TUNE_A = [[[2, 69, .5], [3, 72, .5], [4, 76, 1], [6, 74, 1]], [[0, 70, 1], [2, 74, .5], [4, 73, 1], [6, 69, 1]], [[0, 77, 1.5], [3, 76, .5], [4, 74, 1], [6, 72, 1]], [[0, 75, 1], [2, 74, 1], [4, 72, 1], [6, 69, 1]],
  [[0, 74, 1], [3, 77, .5], [4, 81, 2]], [[0, 79, 1], [2, 76, 1], [4, 78, 1], [6, 74, 1]], [[0, 70, 1], [2, 74, .5], [3, 77, .5], [4, 74, 1.5]], [[0, 76, 1.5], [5, 67, .5], [6, 70, .5]]];
const TUNE_A2 = [...TUNE_A.slice(0, 4), [[0, 81, 1], [2, 77, .5], [3, 74, .5], [4, 77, 1.5]], [[0, 76, .5], [1, 79, .5], [2, 76, 1], [4, 72, 1], [6, 74, 1]], [[0, 77, .5], [2, 74, .5], [4, 70, .5], [6, 69, .5]], [[0, 67, .5], [2, 70, .5], [3, 72, .5], [4, 76, 1]]];
const TUNE_B = [[[0, 77, 2], [6, 74, 1]], [[0, 76, 2], [6, 72, 1]], [[0, 72, 1], [2, 76, 1], [4, 79, 2]], [[0, 77, 2]], [[2, 70, .5], [3, 74, .5], [4, 77, 1], [6, 79, 1]], [[0, 82, 1], [2, 79, 1], [4, 76, 1], [6, 70, 1]], [[0, 69, 1], [3, 72, .5], [4, 77, 2]], [[4, 74, .5], [5, 76, .5], [6, 67, 1]]];

function noiseBuffer(c, sec) {
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * sec), c.sampleRate), d = b.getChannelData(0);
  let seed = 7;
  for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = seed / 1073741823.5 - 1; }
  return b;
}
/** 一个会自己衰减的音 */
function tone(c, to, { f, end, type = 'sine', at, dur, vol, attack = 0.005 }) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (end) o.frequency.exponentialRampToValueAtTime(end, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + dur);
  o.connect(g).connect(to);
  o.start(at);
  o.stop(at + attack + dur + 0.02);
}
/** 一小撮噪声：刷子、纸牌、鼓皮都靠它 */
function hiss(c, to, buf, { at, dur, vol, f, q = 1, type = 'bandpass', end }) {
  const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf;
  b.type = type; b.Q.value = q;
  b.frequency.setValueAtTime(f, at);
  if (end) b.frequency.exponentialRampToValueAtTime(end, at + dur);
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(b).connect(g).connect(to);
  s.start(at, (at * 7.3) % Math.max(0.01, buf.duration - dur - 0.02), dur + 0.02);
}

/** 把整首曲子算成一段首尾相接的声音 */
export async function compose() {
  const tail = 2, Off = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new Off(2, Math.ceil((LENGTH + tail) * RATE), RATE);
  const noise = noiseBuffer(c, 2), master = c.createGain(), warm = c.createBiquadFilter();
  warm.type = 'lowpass'; warm.frequency.value = 8000;
  master.connect(warm).connect(c.destination);
  const bus = (vol, pan, cut) => {
    const g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), l = c.createBiquadFilter();
    g.gain.value = vol; l.type = 'lowpass'; l.frequency.value = cut;
    if (p.pan) p.pan.value = pan;
    g.connect(l).connect(p).connect(master);
    return g;
  };
  const keys = bus(0.6, -0.18, 2800), bass = bus(0.62, 0, 900), lead = bus(1.05, 0.22, 6500), drums = bus(1.3, 0, 11000);
  const echo = c.createDelay(1), back = c.createGain();
  echo.delayTime.value = BEAT * 0.75; back.gain.value = 0.26;
  lead.connect(echo); echo.connect(back).connect(echo); back.connect(master);
  const time = (bar, eighth) => (bar * 4 + Math.floor(eighth / 2) + (eighth % 2 ? 0.62 : 0)) * BEAT + 0.01; // 后半拍稍微拖一点
  const chords = [...PART_A, ...PART_A, ...PART_B], tune = [...TUNE_A, ...TUNE_A2, ...TUNE_B];
  for (let bar = 0; bar < BARS; bar++) {
    const names = chords[bar].split(' '), softer = bar >= 16;
    [0, 3, 4, 7].forEach((e, i) => {
      if (e === 7 && bar % 2) return;
      const n = CH[names[e < 4 ? 0 : names.length - 1]];
      n.slice(1).forEach((m, k) => {
        const at = time(bar, e) + k * 0.012, vol = (i % 2 ? 0.075 : 0.12);
        tone(c, keys, { f: hz(m), at, dur: i % 2 ? 0.45 : 1.3, vol, attack: 0.012 });
        tone(c, keys, { f: hz(m) * 2, at, dur: 0.35, vol: vol * 0.35, type: 'triangle' });
      });
    });
    const first = CH[names[0]][0], second = CH[names[names.length - 1]][0];
    for (const [e, m, d] of [[0, first, 0.6], [3, first + 12, 0.22], [4, names.length > 1 ? second : first + 7, 0.55], [7, second + (bar % 2 ? 12 : 7), 0.2]]) {
      tone(c, bass, { f: hz(m), at: time(bar, e), dur: d, vol: 0.34, attack: 0.01 });
      tone(c, bass, { f: hz(m) * 2, at: time(bar, e), dur: d * 0.6, vol: 0.1, type: 'triangle' });
    }
    for (const [e, m, d] of tune[bar]) {
      const at = time(bar, e);
      if (softer) { tone(c, lead, { f: hz(m), at, dur: 0.5 + d * BEAT, vol: 0.2, attack: 0.02 }); tone(c, lead, { f: hz(m) * 3, at, dur: 0.18, vol: 0.03 }); } // 颤音琴
      else { tone(c, lead, { f: hz(m), at, dur: 0.28 + d * 0.16, vol: 0.27 }); tone(c, lead, { f: hz(m) * 4, at, dur: 0.07, vol: 0.09 }); } // 木琴
    }
    for (const e of bar % 4 === 3 ? [0, 4, 5] : [0, 5]) tone(c, drums, { f: 105, end: 44, at: time(bar, e), dur: 0.2, vol: 0.4 });
    for (const e of [2, 6]) { hiss(c, drums, noise, { at: time(bar, e), dur: 0.13, vol: 0.2, f: 1900, q: 0.8 }); tone(c, drums, { f: 330, end: 210, at: time(bar, e), dur: 0.06, vol: 0.12, type: 'triangle' }); }
    for (let e = 0; e < 8; e++) hiss(c, drums, noise, { at: time(bar, e), dur: e % 2 ? 0.035 : 0.06, vol: e % 2 ? 0.05 : 0.09, f: 6500, type: 'highpass' });
  }
  const full = await c.startRendering(), n = Math.round(LENGTH * RATE), loop = c.createBuffer(2, n, RATE);
  for (let ch = 0; ch < 2; ch++) {
    const from = full.getChannelData(ch), to = loop.getChannelData(ch);
    to.set(from.subarray(0, n));
    for (let i = n; i < from.length; i++) to[i - n] += from[i]; // 尾音接回开头
  }
  return loop;
}

// ================= 音效 =================
const notes = (c, to, at, list, gap, o) => list.forEach((m, i) => tone(c, to, { f: hz(m), at: at + i * gap, dur: 0.2, vol: 0.2, type: 'triangle', ...o }));
const FX = {
  tap: (c, o, t) => tone(c, o, { f: 900, end: 520, at: t, dur: 0.04, vol: 0.09 }),
  tick: (c, o, t) => tone(c, o, { f: 1500, end: 1100, at: t, dur: 0.045, vol: 0.2, type: 'triangle' }),
  card: (c, o, t, n) => hiss(c, o, n, { at: t, dur: 0.09, vol: 0.8, f: 2600, end: 1100, q: 0.9 }),
  flip: (c, o, t, n) => { hiss(c, o, n, { at: t, dur: 0.07, vol: 0.6, f: 1500, end: 3600, q: 1.1 }); hiss(c, o, n, { at: t + 0.07, dur: 0.06, vol: 0.9, f: 1700, q: 1.2 }); },
  chip: (c, o, t) => [0, 0.045, 0.1].forEach((d, i) => tone(c, o, { f: 3100 + i * 420, at: t + d, dur: 0.06, vol: 0.15 })),
  dice: (c, o, t, n) => { for (let i = 0; i < 13; i++) hiss(c, o, n, { at: t + i * 0.082 + (i % 3) * 0.014, dur: 0.05, vol: 1.1, f: 1300 + (i * 733) % 1500, q: 4 }); },
  pop: (c, o, t) => tone(c, o, { f: 340, end: 780, at: t, dur: 0.08, vol: 0.2 }),
  turn: (c, o, t) => notes(c, o, t, [76, 81], 0.11, { dur: 0.32, type: 'sine', vol: 0.24 }),
  liar: (c, o, t, n) => { tone(c, o, { f: 190, end: 95, at: t, dur: 0.38, vol: 0.2, type: 'sawtooth' }); hiss(c, o, n, { at: t, dur: 0.25, vol: 0.3, f: 500, q: 0.7 }); },
  good: (c, o, t) => notes(c, o, t, [72, 76, 79], 0.08),
  bad: (c, o, t) => notes(c, o, t, [64, 60, 55], 0.13, { dur: 0.24, vol: 0.18 }),
  win(c, o, t, n) {
    notes(c, o, t, [67, 72, 76, 79], 0.1, { dur: 0.24, vol: 0.2 });
    for (const m of [72, 76, 79, 84]) tone(c, o, { f: hz(m), at: t + 0.42, dur: 0.9, vol: 0.12, type: 'triangle' });
    hiss(c, o, n, { at: t + 0.42, dur: 0.9, vol: 0.13, f: 5200, type: 'highpass' });
  },
  lose: (c, o, t) => [58, 57, 56, 55].forEach((m, i) => tone(c, o, { f: hz(m), end: hz(m - (i === 3 ? 2 : 0.4)), at: t + i * 0.27, dur: i === 3 ? 0.75 : 0.24, vol: 0.15, type: 'sawtooth', attack: 0.02 })),
  safe: (c, o, t) => { tone(c, o, { f: 480, end: 300, at: t, dur: 0.06, vol: 0.25, type: 'square' }); notes(c, o, t + 0.12, [76, 83], 0.08, { vol: 0.16 }); },
  zap(c, o, t, n) {
    for (let i = 0; i < 9; i++) { tone(c, o, { f: 90 + (i * 61) % 130, at: t + i * 0.085, dur: 0.06, vol: 0.17, type: 'sawtooth' }); hiss(c, o, n, { at: t + i * 0.085, dur: 0.05, vol: 0.3, f: 3000 + (i * 977) % 2500, q: 1.5 }); }
    tone(c, o, { f: 130, end: 42, at: t + 0.8, dur: 0.4, vol: 0.32 });
  },
};

// ================= 开关和播放 =================
const on = k => store.get(k, '1') === '1';
export const musicOn = () => on('music'), sfxOn = () => on('sfx');
let retired = false;
let ctx = null, noise = null, out = null, musicOut = null, song = null, playing = null;
const last = {};

export function sfx(name) {
  if (retired || !ctx || ctx.state !== 'running' || !sfxOn() || document.hidden) return;
  const t = ctx.currentTime;
  if (t - (last[name] ?? -1) < 0.04) return; // 同一下连着触发好几次，只响一声
  last[name] = t;
  FX[name](ctx, out, t + 0.005, noise);
}
/** 音乐让一让，sec 秒后回来 */
export function duck(sec) {
  if (!ctx || !musicOn()) return;
  const g = musicOut.gain, t = ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setTargetAtTime(MUSIC * 0.25, t, 0.08);
  g.setTargetAtTime(MUSIC, t + sec, 0.5);
}
async function playMusic() {
  if (!ctx || playing || !musicOn()) return;
  song = song || compose();
  let buffer;
  try { buffer = await song; } catch { return; } // 太旧的手机算不出来，就只有音效
  if (retired || playing || !musicOn()) return;
  playing = ctx.createBufferSource();
  playing.buffer = buffer;
  playing.loop = true;
  playing.connect(musicOut);
  const t = ctx.currentTime;
  musicOut.gain.cancelScheduledValues(t);
  musicOut.gain.setValueAtTime(0, t);
  musicOut.gain.setTargetAtTime(MUSIC, t, 0.6);
  playing.start();
}
export function toggle(k) {
  store.set(k, on(k) ? '0' : '1');
  if (k === 'sfx') {
    if (out) out.gain.setTargetAtTime(sfxOn() ? SFX : 0, ctx.currentTime, 0.008);
    return;
  }
  if (k !== 'music') return;
  if (musicOn()) playMusic();
  else if (playing) { playing.stop(); playing = null; }
}
/** 浏览器要等人碰一下屏幕才准出声 */
function wake() {
  if (retired || document.hidden) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!ctx) {
    ctx = new Ctx();
    noise = noiseBuffer(ctx, 1.5);
    const limit = ctx.createDynamicsCompressor();
    limit.connect(ctx.destination);
    out = ctx.createGain(); out.gain.value = sfxOn() ? SFX : 0; out.connect(limit);
    musicOut = ctx.createGain(); musicOut.gain.value = 0; musicOut.connect(limit);
  }
  if (ctx.state !== 'running') ctx.resume();
  playMusic();
}
for (const e of ['pointerup', 'touchend', 'keydown']) document.addEventListener(e, wake, true);
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button')) sfx('tap'); }, true);
// 切到后台就停，回来再接着放
document.addEventListener('visibilitychange', () => { if (ctx && !retired) { if (document.hidden) ctx.suspend(); else ctx.resume(); } });

export function stopAudio() {
  retired = true;
  if (playing) playing.stop();
  if (ctx) ctx.close().catch(() => {});
  playing = song = null;
}
