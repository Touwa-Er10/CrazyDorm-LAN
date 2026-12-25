package com.dorm.lightsout.core;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.List;
import java.util.Random;

/** 德州扑克。盲注 50/100，每人每手最多投 5000，加注以 50 为单位。 */
final class Holdem extends BetGame {
    static final int SMALL = 50, BIG = 100, CAP = 5000, STEP = 50;

    private final int[] board = new int[5];
    /** 已经翻开几张公共牌：0、3、4、5 */
    private int open;
    /** 这一圈目前要跟到多少，以及下次至少要加多少 */
    private int bet, minRaise;
    /** 大家都封顶之后一口气发完的公共牌张数，客户端据此放慢动画 */
    int runout;

    Holdem(List<Player> players, int dealerId, Random rnd) {
        super(players, dealerId, 2, rnd);
        for (int i = 0; i < 5; i++) board[i] = deck[dealt++];
        for (Seat s : seats) s.seen = true;
        // 两个人时庄家是小盲，先说话
        int small = seats.size() == 2 ? dealer : next(dealer), big = next(small);
        pay(seats.get(small), SMALL);
        pay(seats.get(big), BIG);
        bet = BIG;
        minRaise = BIG;
        at = next(big);
    }

    private int maxTo(Seat s) {
        return CAP - (s.put - s.street);
    }

    private int minTo(Seat s) {
        return Math.min(maxTo(s), bet + minRaise);
    }

    String act(Seat s, String type, JSONObject m) throws JSONException {
        if (type.equals("fold")) {
            fold(s);
            return null;
        }
        if (type.equals("call")) {
            int need = bet - s.street;
            pay(s, need);
            event(s, need == 0 ? "check" : "call", need);
        } else if (type.equals("raise")) {
            int to = m.optInt("to"), max = maxTo(s);
            if (bet >= max) return "已经封顶，不能再加了";
            if (to > max || to < minTo(s) || to % STEP != 0) return "加注要在 " + minTo(s) + " 到 " + max + " 之间，按 " + STEP + " 加";
            minRaise = Math.max(minRaise, to - bet);
            bet = to;
            pay(s, to - s.street);
            for (Seat x : seats) x.acted = false;
            event(s, to == max ? "cap" : "raise", to);
        } else {
            return "现在不能这样操作";
        }
        s.acted = true;
        moves++;
        advance();
        return null;
    }

    void advance() {
        boolean settled = true;
        for (Seat s : seats) if (!s.folded && (!s.acted || s.street != bet)) settled = false;
        if (!settled) {
            at = next(at);
            return;
        }
        boolean capped = false;
        for (Seat s : seats) if (!s.folded && s.put >= CAP) capped = true;
        if (open == 5 || capped) {
            runout = 5 - open;
            open = 5;
            finish();
            return;
        }
        open = open == 0 ? 3 : open + 1;
        bet = 0;
        minRaise = BIG;
        for (Seat s : seats) {
            s.acted = false;
            s.street = 0;
        }
        at = next(dealer);
    }

    void idle(Seat s) throws JSONException {
        if (s.street == bet) act(s, "call", null);
        else fold(s);
    }

    void bot(Seat s) throws JSONException {
        int need = bet - s.street, pot = pot(), foes = live() - 1;
        double win = equity(s, foes) + (rnd.nextDouble() - 0.5) * 0.12;
        double fair = 1.0 / (foes + 1);
        boolean canRaise = bet < maxTo(s);
        boolean bluff = rnd.nextInt(14) == 0;
        if (canRaise && (win > fair * 1.45 && rnd.nextInt(10) < 6 || bluff && need <= pot / 3)) {
            int to = bet + (int) (pot * (0.4 + rnd.nextDouble() * 0.6)) / STEP * STEP;
            if (win < 0.8) to = Math.min(to, Math.max(minTo(s), 1500));
            act(s, "raise", new JSONObject().put("to", Math.max(minTo(s), Math.min(maxTo(s), to))));
        } else if (need == 0 || win > (double) need / (pot + need) + 0.03) {
            act(s, "call", null);
        } else {
            fold(s);
        }
    }

    /** 随机发完剩下的牌，估算赢面 */
    private double equity(Seat s, int foes) {
        int[] rest = new int[Poker.DECK];
        int n = 0;
        for (int c = 0; c < Poker.DECK; c++) {
            boolean known = c == s.cards[0] || c == s.cards[1];
            for (int i = 0; i < open; i++) known |= board[i] == c;
            if (!known) rest[n++] = c;
        }
        double sum = 0;
        int runs = 160;
        for (int k = 0; k < runs; k++) {
            int need = 5 - open + foes * 2;
            for (int i = 0; i < need; i++) {
                int j = i + rnd.nextInt(n - i), t = rest[i];
                rest[i] = rest[j];
                rest[j] = t;
            }
            int[] h = new int[7];
            for (int i = 0; i < 5; i++) h[i] = i < open ? board[i] : rest[i - open];
            h[5] = s.cards[0];
            h[6] = s.cards[1];
            int mine = Poker.best5(h), tie = 1;
            boolean lost = false;
            for (int f = 0; f < foes && !lost; f++) {
                h[5] = rest[5 - open + f * 2];
                h[6] = rest[6 - open + f * 2];
                int v = Poker.best5(h);
                if (v > mine) lost = true;
                else if (v == mine) tie++;
            }
            if (!lost) sum += 1.0 / tie;
        }
        return sum / runs;
    }

    int value(Seat s) {
        return Poker.best5(known(s));
    }

    private int[] known(Seat s) {
        int[] h = new int[2 + open];
        h[0] = s.cards[0];
        h[1] = s.cards[1];
        System.arraycopy(board, 0, h, 2, open);
        return h;
    }

    int[] best(Seat s) {
        return Poker.five(known(s));
    }

    String name(int value) {
        return Poker.name5(value);
    }

    void describe(JSONObject o, Seat me) throws JSONException {
        JSONArray b = new JSONArray();
        for (int i = 0; i < open; i++) b.put(Poker.code(board[i]));
        o.put("board", b).put("runout", runout).put("cap", CAP);
        if (me == null || me.folded) return;
        if (open > 0) explain(o, me);
        if (!done) {
            o.put("need", bet - me.street).put("bet", bet).put("min", minTo(me)).put("max", maxTo(me)).put("step", STEP);
        }
    }
}
