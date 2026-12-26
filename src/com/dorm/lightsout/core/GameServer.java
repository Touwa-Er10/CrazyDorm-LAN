package com.dorm.lightsout.core;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** 小服务器：发网页、收发 WebSocket 消息。可以跑在房主手机上，也可以跑在公网服务器上。 */
public final class GameServer {
    public static final int PORT = 8123;
    private static final int MAX_CONNECTIONS = 300;
    private static final int MAX_MESSAGE = 8192;

    private final Hall hall;
    private final Assets assets;
    private final ServerSocket socket;
    private final AtomicInteger open = new AtomicInteger();
    private final java.util.Set<Socket> clients = java.util.Collections.synchronizedSet(new java.util.HashSet<Socket>());
    private final java.util.Set<WsConn> peers = java.util.Collections.newSetFromMap(
            new java.util.concurrent.ConcurrentHashMap<WsConn, Boolean>());
    private final boolean localOnly;
    private volatile boolean running = true;

    public GameServer(Hall hall, Assets assets, int port) throws IOException {
        this.hall = hall;
        localOnly = hall.singleRoom();
        this.assets = assets;
        socket = new ServerSocket();
        socket.setReuseAddress(true);
        socket.bind(new InetSocketAddress(port));
    }

    public void start() {
        thread("accept", new Runnable() {
            public void run() {
                acceptLoop();
            }
        });
        thread("tick", new Runnable() {
            public void run() {
                while (running) {
                    hall.tick();
                    try {
                        Thread.sleep(100);
                    } catch (InterruptedException e) {
                        return;
                    }
                }
            }
        });
    }

    public void stop() {
        running = false;
        closeQuietly(socket);
        // 先让发送线程把关房通知发出去，避免客人把关房当成掉线反复重连。
        for (WsConn peer : peers) {
            peer.send("{\"t\":\"closed\"}");
            peer.close();
        }
        thread("shutdown", new Runnable() {
            public void run() {
                try { Thread.sleep(450); } catch (InterruptedException ignored) { }
                synchronized (clients) {
                    for (Socket c : clients) closeQuietly(c);
                }
            }
        });
    }

    private static void thread(String name, Runnable r) {
        Thread t = new Thread(r, "game-" + name);
        t.setDaemon(true);
        t.start();
    }

    private void acceptLoop() {
        while (running) {
            final Socket s;
            try {
                s = socket.accept();
            } catch (IOException e) {
                if (!running) return;
                continue;
            }
            if (localOnly && !s.getInetAddress().isLoopbackAddress() && !s.getInetAddress().isSiteLocalAddress()) {
                closeQuietly(s);
                continue;
            }
            if (open.get() >= MAX_CONNECTIONS) {
                closeQuietly(s);
                continue;
            }
            clients.add(s);
            if (!running) { clients.remove(s); closeQuietly(s); return; }
            open.incrementAndGet();
            thread("conn", new Runnable() {
                public void run() {
                    try {
                        serve(s);
                    } catch (IOException ignored) {
                        // 对方断开，正常情况
                    } finally {
                        closeQuietly(s);
                        clients.remove(s);
                        open.decrementAndGet();
                    }
                }
            });
        }
    }

    // ================= HTTP =================

    private void serve(Socket s) throws IOException {
        s.setSoTimeout(15000);
        s.setTcpNoDelay(true);
        InputStream in = new BufferedInputStream(s.getInputStream());
        OutputStream out = s.getOutputStream();
        String[] req = readLine(in).split(" ");
        if (req.length < 2) return;
        String wsKey = null, origin = null, host = null;
        String line;
        int lines = 0;
        while ((line = readLine(in)).length() > 0) {
            if (++lines > 100) return;
            int c = line.indexOf(':');
            if (c < 0) continue;
            String k = line.substring(0, c).trim().toLowerCase(Locale.ROOT), v = line.substring(c + 1).trim();
            if (k.equals("sec-websocket-key")) wsKey = v;
            else if (k.equals("origin")) origin = v;
            else if (k.equals("host")) host = v;
        }
        String path = req[1];
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        if (path.equals("/ws") && wsKey != null) {
            // 只接受本页面发起的连接，别的网站不能借舍友的浏览器连进来
            if (origin != null && !origin.equals("http://" + host) && !origin.equals("https://" + host)) {
                respond(out, "403 Forbidden", "text/plain", new byte[0]);
                return;
            }
            new WsConn(s, in, out).run(wsKey);
            return;
        }
        if (path.equals("/ping")) {
            try {
                respond(out, "200 OK", "application/json", hall.info().toString().getBytes("UTF-8"));
            } catch (JSONException e) {
                throw new IllegalStateException(e);
            }
            return;
        }
        if (path.equals("/app.apk")) {
            sendApk(out);
            return;
        }
        if (path.equals("/")) path = "/game.html";
        InputStream f = path.contains("..") ? null : assets.open(path.substring(1));
        if (f == null) {
            respond(out, "404 Not Found", "text/plain", "404".getBytes("UTF-8"));
            return;
        }
        byte[] body;
        try {
            body = readAll(f);
        } finally {
            f.close();
        }
        respond(out, "200 OK", type(path), body);
    }

    private void sendApk(OutputStream out) throws IOException {
        File f = assets.apk();
        if (f == null) {
            respond(out, "404 Not Found", "text/plain", "404".getBytes("UTF-8"));
            return;
        }
        out.write(("HTTP/1.1 200 OK\r\nContent-Type: application/vnd.android.package-archive\r\n"
                + "Content-Disposition: attachment; filename=\"lights-out.apk\"\r\nContent-Length: " + f.length()
                + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
        InputStream in = new FileInputStream(f);
        try {
            byte[] b = new byte[16384];
            int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
        } finally {
            in.close();
        }
        out.flush();
    }

    private static void respond(OutputStream out, String status, String type, byte[] body) throws IOException {
        out.write(("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
                + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
        out.write(body);
        out.flush();
    }

    private static String type(String p) {
        if (p.endsWith(".html")) return "text/html; charset=utf-8";
        if (p.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg")) return "image/jpeg";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    private static String readLine(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        int c;
        while ((c = in.read()) != '\n') {
            if (c < 0) throw new EOFException();
            if (c != '\r') b.append((char) c);
            if (b.length() > 8192) throw new IOException("请求过长");
        }
        return b.toString();
    }

    public static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] t = new byte[8192];
        int n;
        while ((n = in.read(t)) > 0) b.write(t, 0, n);
        return b.toByteArray();
    }

    private static void closeQuietly(java.io.Closeable c) {
        try {
            c.close();
        } catch (IOException ignored) {
            // 关不掉也没有别的办法
        }
    }

    // ================= WebSocket =================

    private final class WsConn implements Conn {
        private final Socket socket;
        private final InputStream in;
        private final OutputStream out;
        /** 每个连接单独排队发送，一个人网卡不会拖住全桌 */
        private final LinkedBlockingQueue<byte[]> queue = new LinkedBlockingQueue<byte[]>(200);
        private volatile boolean closing;

        WsConn(Socket socket, InputStream in, OutputStream out) {
            this.socket = socket;
            this.in = in;
            this.out = out;
        }

        void run(String key) throws IOException {
            out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                    + "Sec-WebSocket-Accept: " + accept(key) + "\r\n\r\n").getBytes("UTF-8"));
            out.flush();
            thread("send", new Runnable() {
                public void run() {
                    writeLoop();
                }
            });
            peers.add(this);
            Player me = null;
            Room room = null;
            try {
                while (true) {
                    String text = read();
                    if (text == null) return;
                    JSONObject m;
                    try {
                        m = new JSONObject(text);
                        if (m.optString("t").equals("hb")) continue;
                        if (me == null) {
                            if (!m.optString("t").equals("join")) continue;
                            room = hall.enter(this, m);
                            if (room != null) me = room.join(this, m);
                            if (me == null) close();
                        } else {
                            room.handle(me, m);
                        }
                    } catch (JSONException ignored) {
                        // 不是合法消息，忽略
                    }
                }
            } finally {
                close();
                peers.remove(this);
                if (me != null) room.disconnected(me, this);
            }
        }

        public void send(String text) {
            try {
                if (!queue.offer(frame(1, text.getBytes("UTF-8")))) closeQuietly(socket);
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        }

        public void close() {
            closing = true;
        }

        private void writeLoop() {
            try {
                while (true) {
                    byte[] b = queue.poll(closing ? 0 : 4000, TimeUnit.MILLISECONDS);
                    if (b == null) {
                        if (closing) break;
                        b = frame(9, new byte[0]);
                    }
                    out.write(b);
                    out.flush();
                }
            } catch (IOException ignored) {
                // 对方断开
            } catch (InterruptedException ignored) {
                // 退出
            }
            closeQuietly(socket);
        }

        /** 读一条文本消息；对方关闭时返回 null */
        private String read() throws IOException {
            ByteArrayOutputStream msg = new ByteArrayOutputStream();
            while (true) {
                int a = in.read(), b = in.read();
                if (b < 0) return null;
                int op = a & 15;
                int len = b & 127;
                if (len == 126) len = (must() << 8) | must();
                else if (len == 127) throw new IOException("消息过大");
                if ((b & 128) == 0 || msg.size() + len > MAX_MESSAGE) throw new IOException("消息不合法");
                int[] mask = {must(), must(), must(), must()};
                byte[] d = new byte[len];
                for (int i = 0; i < len; i++) d[i] = (byte) (must() ^ mask[i & 3]);
                if (op == 8) return null;
                if (op == 9) queue.offer(frame(10, d));
                if (op > 2) continue;
                msg.write(d);
                if ((a & 128) != 0) return new String(msg.toByteArray(), "UTF-8");
            }
        }

        private int must() throws IOException {
            int v = in.read();
            if (v < 0) throw new EOFException();
            return v;
        }
    }

    private static byte[] frame(int op, byte[] d) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(d.length + 10);
        b.write(0x80 | op);
        if (d.length < 126) {
            b.write(d.length);
        } else if (d.length < 65536) {
            b.write(126);
            b.write(d.length >> 8);
            b.write(d.length);
        } else {
            throw new IOException("消息过大");
        }
        b.write(d);
        return b.toByteArray();
    }

    private static String accept(String key) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-1")
                    .digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes("UTF-8"));
            return base64(h);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** java.util.Base64 要安卓 8 才有，这里自己写以支持安卓 6 */
    static String base64(byte[] d) {
        String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < d.length; i += 3) {
            int left = d.length - i;
            int v = (d[i] & 255) << 16 | (left > 1 ? (d[i + 1] & 255) << 8 : 0) | (left > 2 ? d[i + 2] & 255 : 0);
            s.append(abc.charAt(v >> 18 & 63)).append(abc.charAt(v >> 12 & 63));
            s.append(left > 1 ? abc.charAt(v >> 6 & 63) : '=').append(left > 2 ? abc.charAt(v & 63) : '=');
        }
        return s.toString();
    }
}
