// 和服务器（房主手机或 VPS）的连接。断了自动重连，座位靠 token 认领。
const params = new URLSearchParams(location.search);
for (const k of ['name', 'avatar', 'key']) if (params.get(k)) store.set(k, params.get(k));
let token = store.get('token', '');
if (!token) {
  token = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  store.set('token', token);
}
// 公网服务器上的房号；手机开的房间没有房号
export const room = { code: params.get('r') || '', create: false };
export function setRoom(code) {
  room.code = code || '';
  room.create = false;
  // 地址里只留房号：昵称和房主密钥不能跟着分享链接出去，刷新后还能回到原来的房间
  history.replaceState(null, '', location.pathname + (code ? '?r=' + code : ''));
}
setRoom(room.code);

let ws = null, retry = 0, ended = false, on = {};
export function connect(handlers) {
  if (handlers) on = handlers;
  ended = false;
  const mine = ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  mine.onopen = () => {
    if (ws !== mine || ended) { mine.close(); return; }
    retry = 0;
    send({ t: 'join', token, name: store.get('name', ''), avatar: store.get('avatar', ''), key: store.get('key', ''), room: room.code, create: room.create });
  };
  mine.onmessage = e => {
    if (ws !== mine || ended) return;
    const m = JSON.parse(e.data);
    if (['closed', 'kicked', 'full', 'replaced', 'noroom', 'busy'].includes(m.t)) ended = true;
    if (m.t === 'state' && (m.room !== room.code || room.create || !location.search !== !m.room)) setRoom(m.room);
    if (on[m.t]) on[m.t](m);
  };
  mine.onclose = () => {
    if (ended || mine !== ws) return;
    retry++;
    on.lost();
    setTimeout(() => { if (!ended && ws === mine) connect(); }, Math.min(4000, 500 * retry));
  };
}
export function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
setInterval(() => send({ t: 'hb' }), 5000);
// 手机锁屏再亮起时，旧连接可能已经死了，马上重连
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && ws && ws.readyState > 1 && !ended) { ws.onclose = null; connect(); }
});


// 等房主确认离开，断网时也不要重连旧房间。
export function leaveRoom(done) {
  if (ended) return;
  ended = true;
  const old = ws;
  ws = null;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (old) old.close();
    done();
  };
  if (!old || old.readyState !== WebSocket.OPEN) return finish();
  old.onclose = finish;
  old.onmessage = e => { if (['kicked', 'closed'].includes(JSON.parse(e.data).t)) finish(); };
  old.send(JSON.stringify({ t: 'leave' }));
  setTimeout(finish, 1200);
}
