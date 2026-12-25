package com.dorm.lightsout.core;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/**
 * 记分玩法的一手牌。分数可以是负的，没有“没钱了”这回事；
 * 代价是每人每手投入有封顶，而且封顶对所有人一样，所以不需要边池。
 * 投入时立刻从分数里扣，结束时把整池分给赢家，全场总分始终不变。
 */
abstract class BetGame {
    static final int START_SCORE = 10000;

    static final class Seat {
        final Player p;
        int[] cards;
        boolean folded;
        /** 炸金花：看过牌没有；德州一直是 true */
        boolean seen;
        /** 德州：这一圈表过态没有 */
        boolean acted;
        /** 这一手一共投了多少、这一圈投了多少 */
        int put, street;
        /** 炸金花：行动过几次 */
        int turns;
        /** 比牌或摊牌走到最后，结束时亮牌 */
        boolean show;
        int won;

        Seat(Player p) {
            this.p = p;
        }
    }

    final List<Seat> seats = new ArrayList<Seat>();
    final Random rnd;
    final int[] deck;
    int dealt;
    /** 庄家在 seats 里的位置 */
    final int dealer;
    /** 轮到谁，在 seats 里的位置 */
    int at;
    boolean done;
    /** 每行动一次加一；看牌不算 */
    int moves;
    /** 最近一次动作，给客户端演动画 */
    private int eventId;
    private JSONObject event;

    BetGame(List<Player> players, int dealerId, int cardsEach, Random rnd) {
        this.rnd = rnd;
        deck = Poker.shuffled(rnd);
        int d = 0;
        for (Player p : players) {
            if (p.id == dealerId) d = seats.size();
            seats.add(new Seat(p));
        }
        dealer = d;
        for (Seat s : seats) {
            s.cards = new int[cardsEach];
            for (int i = 0; i < cardsEach; i++) s.cards[i] = deck[dealt++];
        }
    }

    // ================= 每种玩法自己实现 =================

    /** 轮到的人（或随时看牌的人）做一个动作；返回 null 表示成功，否则是给他看的提示 */
    abstract String act(Seat s, String type, JSONObject m) throws JSONException;

    /** 超时或掉线：能不花分就不花，否则弃牌 */
    abstract void idle(Seat s) throws JSONException;

    abstract void bot(Seat s) throws JSONException;

    abstract int value(Seat s);

    abstract String name(int value);

    /** 算数的那几张牌，先比的排前面 */
    abstract int[] best(Seat s);

    abstract void describe(JSONObject o, Seat me) throws JSONException;

    // ================= 共用 =================

    final Seat seat(Player p) {
        for (Seat s : seats) if (s.p == p) return s;
        return null;
    }

    final int turnId() {
        return done ? 0 : seats.get(at).p.id;
    }

    final int pot() {
        int n = 0;
        for (Seat s : seats) n += s.put;
        return n;
    }

    final int live() {
        int n = 0;
        for (Seat s : seats) if (!s.folded) n++;
        return n;
    }

    final int next(int i) {
        do {
            i = (i + 1) % seats.size();
        } while (seats.get(i).folded);
        return i;
    }

    final void pay(Seat s, int n) {
        s.put += n;
        s.street += n;
        s.p.score -= n;
    }

    final JSONObject event(Seat s, String kind, int n) throws JSONException {
        event = new JSONObject().put("no", ++eventId).put("id", s.p.id).put("k", kind).put("n", n);
        return event;
    }

    /** 有人离开：当他弃牌，已经投进去的留在池子里 */
    final void leave(Player p) throws JSONException {
        Seat s = seat(p);
        if (done || s == null || s.folded) return;
        if (seats.get(at) == s) {
            fold(s);
        } else {
            s.folded = true;
            s.show = false;
            event(s, "fold", 0);
            if (live() == 1) finish();
        }
    }

    final void fold(Seat s) throws JSONException {
        s.folded = true;
        s.show = false;
        event(s, "fold", 0);
        moves++;
        if (live() == 1) finish();
        else advance();
    }

    /** 当前的人动作完了，轮到下一个，或者进入下一圈 */
    abstract void advance();

    /** 分池：还没弃牌的人里牌最大的平分，除不尽的零头给庄家下家起最靠前的赢家 */
    final void finish() {
        done = true;
        int best = -1, n = 0, pot = pot();
        boolean compare = live() > 1;
        for (Seat s : seats) if (!s.folded) best = Math.max(best, compare ? value(s) : 0);
        List<Seat> winners = new ArrayList<Seat>();
        for (int k = 1; k <= seats.size(); k++) {
            Seat s = seats.get((dealer + k) % seats.size());
            if (s.folded) continue;
            if (compare) s.show = true;
            if ((compare ? value(s) : 0) == best) winners.add(s);
        }
        for (Seat s : winners) {
            s.won = pot / winners.size() + (n++ < pot % winners.size() ? 1 : 0);
            s.p.score += s.won;
        }
    }

    /** 中途收摊：这一手不算，投进去的退回来 */
    final void refund() {
        if (done) return;
        done = true;
        for (Seat s : seats) {
            s.p.score += s.put;
            s.put = 0;
        }
    }

    /** 牌型、说明和算数的牌，客户端用来排大小 */
    final JSONObject explain(JSONObject o, Seat s) throws JSONException {
        int v = value(s);
        return o.put("name", name(v)).put("text", Poker.detail(name(v), v)).put("best", codes(best(s))).put("value", v);
    }

    static JSONArray codes(int[] cards) {
        JSONArray r = new JSONArray();
        for (int c : cards) r.put(Poker.code(c));
        return r;
    }

    /** 要亮几家的牌；没有人比就是 0 */
    final int shown() {
        int n = 0;
        for (Seat s : seats) if (s.show) n++;
        return n;
    }

    final JSONObject view(Player p) throws JSONException {
        Seat me = seat(p);
        JSONObject o = new JSONObject();
        o.put("pot", pot()).put("dealer", seats.get(dealer).p.id);
        if (event != null) o.put("act", event);
        JSONArray hand = new JSONArray();
        if (me != null) for (int c : me.cards) hand.put(me.seen || done ? Poker.code(c) : "?");
        o.put("hand", hand);
        if (done) {
            JSONArray r = new JSONArray();
            for (Seat s : seats) {
                JSONObject x = new JSONObject().put("id", s.p.id).put("d", s.won - s.put).put("win", s.won > 0);
                if (s.show) {
                    x.put("cards", codes(s.cards)).put("out", s.folded);
                    explain(x, s);
                }
                r.put(x);
            }
            o.put("result", r);
        }
        describe(o, me);
        return o;
    }
}
