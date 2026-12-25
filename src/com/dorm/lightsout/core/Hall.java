package com.dorm.lightsout.core;

import org.json.JSONException;
import org.json.JSONObject;

import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/** 房间名单。手机当房主时只有一间，直接进；放在公网服务器上时可以同时开很多间，凭房号进。 */
public final class Hall {
    private static final long CLOSE_AFTER_MS = 10 * 60 * 1000L;

    private final Room only;
    private final int max, speed;
    private final Map<String, Room> rooms = new HashMap<String, Room>();
    private final SecureRandom rnd = new SecureRandom();

    /** 只有一间的服务器 */
    public Hall(Room only) {
        this.only = only;
        this.max = 1;
        this.speed = 1;
    }

    /** 公网服务器，最多同时开 max 间 */
    public Hall(int max, int speed) {
        this.only = null;
        this.max = max;
        this.speed = speed;
    }

    /** 按加入消息找房间或新开一间；找不到时告诉对方原因并返回 null */
    synchronized Room enter(Conn conn, JSONObject m) throws JSONException {
        if (only != null) return only;
        if (!m.optBoolean("create")) {
            Room r = rooms.get(m.optString("room"));
            if (r == null) conn.send("{\"t\":\"noroom\"}");
            return r;
        }
        if (rooms.size() >= max) {
            conn.send("{\"t\":\"busy\"}");
            return null;
        }
        String code;
        do {
            code = String.valueOf(1000 + rnd.nextInt(9000));
        } while (rooms.containsKey(code));
        Room r = new Room(null, code, rnd.nextLong(), speed);
        rooms.put(code, r);
        return r;
    }

    boolean singleRoom() { return only != null; }

    void tick() {
        if (only != null) {
            tick(only);
            return;
        }
        Room[] all;
        synchronized (this) {
            for (Iterator<Room> i = rooms.values().iterator(); i.hasNext(); ) if (i.next().idleMs() > CLOSE_AFTER_MS) i.remove();
            all = rooms.values().toArray(new Room[0]);
        }
        for (Room r : all) tick(r);
    }

    /** 一间出错不能连累别的房间 */
    private static void tick(Room r) {
        try {
            r.tick();
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    synchronized JSONObject info() throws JSONException {
        JSONObject o = new JSONObject().put("app", "lightsout").put("hall", only == null);
        return only == null ? o.put("rooms", rooms.size()) : o.put("players", only.seatCount()).put("lobby", only.inLobby());
    }
}
