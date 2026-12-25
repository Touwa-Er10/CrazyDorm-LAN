package com.dorm.lightsout.core;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.List;
import java.util.Random;

/**
 * 炸金花。底分 100；单注分四档，没看牌的人付一份，看过牌的付两份。
 * 打满 8 圈强制亮牌，所以一手最多输 100 + 8 × 1000 = 8100。
 */
final class Golden extends BetGame {
    static final int ANTE = 100, ROUNDS = 8;
    static final int[] UNITS = {100, 200, 300, 500};

    private int unit = UNITS[0];
    /** 刚刚比过牌的两个人和输家，下一个人行动后清掉 */
    private Seat duelBy, duelAt, duelLost;

    Golden(List<Player> players, int dealerId, Random rnd) {
        super(players, dealerId, 3, rnd);
        for (Seat s : seats) pay(s, ANTE);
        at = next(dealer);
    }

    private int price(Seat s, int unit) {
        return s.seen ? unit * 2 : unit;
    }

    String act(Seat s, String type, JSONObject m) throws JSONException {
        if (type.equals("look")) {
            if (s.seen) return "你已经看过牌了";
            s.seen = true;
            event(s, "look", 0);
            return null;
        }
        if (type.equals("fold")) {
            fold(s);
            return null;
        }
        if (type.equals("call")) {
            pay(s, price(s, unit));
            event(s, "call", price(s, unit));
        } else if (type.equals("raise")) {
            int u = m.optInt("to");
            boolean ok = false;
            for (int x : UNITS) if (x == u && u > unit) ok = true;
            if (!ok) return "单注只能加到更大的一档";
            unit = u;
            pay(s, price(s, u));
            event(s, "raise", price(s, u));
        } else if (type.equals("duel")) {
            if (s.turns == 0) return "第二圈开始才能比牌";
            Seat t = null;
            for (Seat x : seats) if (x.p.id == m.optInt("target")) t = x;
            if (t == null || t == s || t.folded) return "选一个还没弃牌的人";
            pay(s, price(s, unit));
            // 一样大算主动比的人输
            Seat lose = value(s) > value(t) ? t : s;
            s.show = t.show = true;
            duelBy = s;
            duelAt = t;
            duelLost = lose;
            lose.folded = true;
            event(s, "duel", price(s, unit)).put("at", t.p.id).put("lose", lose.p.id);
            s.turns++;
            moves++;
            if (live() == 1) finish();
            else advance();
            return null;
        } else {
            return "现在不能这样操作";
        }
        s.turns++;
        moves++;
        duelBy = duelAt = duelLost = null;
        advance();
        return null;
    }

    private int round() {
        int r = ROUNDS;
        for (Seat s : seats) if (!s.folded) r = Math.min(r, s.turns);
        return r;
    }

    void advance() {
        if (round() >= ROUNDS) finish();
        else at = next(at);
    }

    void idle(Seat s) throws JSONException {
        fold(s);
    }

    void bot(Seat s) throws JSONException {
        if (!s.seen && (s.turns > 1 || unit > 200 || rnd.nextInt(3) == 0)) act(s, "look", null);
        if (!s.seen) {
            if (rnd.nextInt(6) == 0 && unit < 300) act(s, "raise", new JSONObject().put("to", up()));
            else act(s, "call", null);
            return;
        }
        double one = strength(s), win = Math.pow(one, live() - 1);
        if (one > 0.9 && unit < 500 && rnd.nextInt(2) == 0 || unit < 300 && rnd.nextInt(16) == 0) {
            act(s, "raise", new JSONObject().put("to", up()));
        } else if (one < 0.45 && rnd.nextInt(8) != 0) {
            fold(s);
        } else if (s.turns > 0 && one < 0.93 && (rnd.nextInt(3) == 0 || win < 0.4)) {
            int i = at;
            for (int k = 1 + rnd.nextInt(live() - 1); k > 0; k--) i = next(i);
            act(s, "duel", new JSONObject().put("target", seats.get(i).p.id));
        } else {
            act(s, "call", null);
        }
    }

    private int up() {
        for (int u : UNITS) if (u > unit) return u;
        throw new IllegalStateException("单注已经最大");
    }

    /** 和随便一手牌单挑的胜率 */
    private double strength(Seat s) {
        int mine = value(s), win = 0, runs = 300;
        for (int k = 0; k < runs; k++) {
            int a = rnd.nextInt(52), b = rnd.nextInt(52), c = rnd.nextInt(52);
            if (a == b || b == c || a == c) {
                k--;
                continue;
            }
            if (mine > Poker.three(new int[]{a, b, c})) win++;
        }
        return win / (double) runs;
    }

    int value(Seat s) {
        return Poker.three(s.cards);
    }

    int[] best(Seat s) {
        return Poker.ordered(s.cards);
    }

    String name(int value) {
        return Poker.name3(value);
    }

    void describe(JSONObject o, Seat me) throws JSONException {
        o.put("unit", unit).put("units", units()).put("round", Math.min(ROUNDS, round() + 1)).put("rounds", ROUNDS);
        if (me == null) return;
        o.put("seen", me.seen);
        if (me.seen || done) explain(o, me);
        // 比牌的双方能看到对方的牌；赢家要是还闷着，就继续闷着，不告诉他
        if (!done && duelBy != null && (me == duelBy || me == duelAt) && (me.seen || me == duelLost)) {
            JSONArray r = new JSONArray();
            for (Seat s : new Seat[]{duelBy, duelAt}) {
                r.put(explain(new JSONObject().put("id", s.p.id).put("win", s != duelLost), s));
            }
            o.put("versus", r);
        }
        if (!done && !me.folded) o.put("need", price(me, unit)).put("duel", me.turns > 0);
    }

    private static JSONArray units() {
        JSONArray r = new JSONArray();
        for (int u : UNITS) r.put(u);
        return r;
    }
}
