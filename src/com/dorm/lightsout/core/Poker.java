package com.dorm.lightsout.core;

import java.util.Random;

/**
 * 扑克牌的大小。一张牌是 0-51：点数 = c / 4 + 2（2 到 14，A 是 14），花色 = c % 4。
 * 牌力是一个整数，越大越强，相等就是平手；花色不分大小。
 */
final class Poker {
    static final int DECK = 52;
    private static final String[] FIVE = {"高牌", "一对", "两对", "三条", "顺子", "同花", "葫芦", "四条", "同花顺"};
    private static final String[] THREE = {"单张", "对子", "顺子", "金花", "同花顺", "豹子"};

    private Poker() {
    }

    static int rank(int c) {
        return c / 4 + 2;
    }

    static String code(int c) {
        return "" + "23456789TJQKA".charAt(c / 4) + "shdc".charAt(c % 4);
    }

    static int[] shuffled(Random rnd) {
        int[] d = new int[DECK];
        for (int i = 0; i < DECK; i++) d[i] = i;
        for (int i = DECK - 1; i > 0; i--) swap(d, i, rnd.nextInt(i + 1));
        return d;
    }

    private static void swap(int[] d, int i, int j) {
        int t = d[i];
        d[i] = d[j];
        d[j] = t;
    }

    // ================= 德州：5 到 7 张里挑最大的 5 张 =================

    static int best5(int[] cards) {
        int[] count = new int[15], suits = new int[4];
        int all = 0;
        for (int c : cards) {
            count[rank(c)]++;
            suits[c % 4] |= 1 << rank(c);
            all |= 1 << rank(c);
        }
        int flush = 0;
        for (int m : suits) if (Integer.bitCount(m) >= 5) flush = m;
        if (flush != 0 && straight(flush) != 0) return pack(8, straight(flush));
        int quad = top(count, 4, 0), trip = top(count, 3, 0);
        if (quad != 0) return pack(7, quad, high(all & ~(1 << quad)));
        if (trip != 0) {
            int pair = top(count, 2, trip);
            if (pair != 0) return pack(6, trip, pair);
        }
        if (flush != 0) return pack(5, tops(flush, 5));
        if (straight(all) != 0) return pack(4, straight(all));
        if (trip != 0) return pack(3, trip, tops(all & ~(1 << trip), 2));
        int p1 = top(count, 2, 0);
        if (p1 == 0) return pack(0, tops(all, 5));
        int p2 = top(count, 2, p1);
        if (p2 != 0) return pack(2, p1, p2, high(all & ~(1 << p1) & ~(1 << p2)));
        return pack(1, p1, tops(all & ~(1 << p1), 3));
    }

    static String name5(int value) {
        return value == pack(8, 14) ? "皇家同花顺" : FIVE[value >> 20];
    }

    // ================= 炸金花：3 张 =================

    static int three(int[] c) {
        int a = rank(c[0]), b = rank(c[1]), d = rank(c[2]);
        int mask = 1 << a | 1 << b | 1 << d;
        boolean flush = c[0] % 4 == c[1] % 4 && c[1] % 4 == c[2] % 4;
        if (a == b && b == d) return pack(5, a);
        if (Integer.bitCount(mask) == 2) {
            int pair = a == b || a == d ? a : b;
            return pack(1, pair, high(mask & ~(1 << pair)));
        }
        int hi = high(mask), straight = mask == (7 << (hi - 2)) ? hi : mask == (1 << 14 | 1 << 3 | 1 << 2) ? 3 : 0;
        if (straight != 0) return pack(flush ? 4 : 2, straight);
        return pack(flush ? 3 : 0, tops(mask, 3));
    }

    static String name3(int value) {
        return THREE[value >> 20];
    }

    // ================= 说清楚为什么大 =================

    /** 从 5 到 7 张里挑出算数的那 5 张，先比的排前面 */
    static int[] five(int[] cards) {
        int want = best5(cards), n = cards.length;
        for (int m = 0; m < 1 << n; m++) {
            if (Integer.bitCount(m) != 5) continue;
            int[] h = new int[5];
            for (int i = 0, k = 0; i < n; i++) if ((m >> i & 1) != 0) h[k++] = cards[i];
            if (best5(h) == want) return ordered(h);
        }
        throw new IllegalStateException("找不到最大的五张");
    }

    /** 张数多的在前，再按点数从大到小；A 当 1 用的顺子把 A 放最后 */
    static int[] ordered(int[] cards) {
        int[] h = cards.clone(), count = new int[15];
        for (int c : h) count[rank(c)]++;
        boolean low = count[14] == 1 && count[2] == 1 && count[3] == 1 && (h.length == 3 || count[4] == 1 && count[5] == 1);
        for (int i = 1; i < h.length; i++) {
            for (int j = i; j > 0 && weight(h[j], count, low) > weight(h[j - 1], count, low); j--) swap(h, j, j - 1);
        }
        return h;
    }

    private static int weight(int c, int[] count, boolean low) {
        int r = rank(c);
        return count[r] * 20 + (low && r == 14 ? 1 : r);
    }

    /** 带点数的说法，比如“一对 K”“葫芦 K 带 9” */
    static String detail(String name, int value) {
        String a = label(value >> 16 & 15), b = label(value >> 12 & 15);
        if (name.equals("皇家同花顺")) return name;
        if (name.equals("葫芦")) return name + " " + a + " 带 " + b;
        if (name.equals("两对")) return name + " " + a + " 和 " + b;
        if (name.contains("顺")) return name + "到 " + a;
        return name + " " + a;
    }

    private static String label(int r) {
        return r == 10 ? "10" : r < 2 ? "" : "" + "23456789TJQKA".charAt(r - 2);
    }

    // ================= 工具 =================

    /** 张数至少为 n 的最大点数，skip 除外；没有时返回 0 */
    private static int top(int[] count, int n, int skip) {
        for (int r = 14; r >= 2; r--) if (r != skip && count[r] >= n) return r;
        return 0;
    }

    private static int high(int mask) {
        return mask == 0 ? 0 : 31 - Integer.numberOfLeadingZeros(mask);
    }

    /** 最大的 n 个点数，每个占 4 位，靠左放满 5 格里的前 n 格 */
    private static int[] tops(int mask, int n) {
        int[] r = new int[n];
        for (int i = 0; i < n; i++) {
            r[i] = high(mask);
            mask &= ~(1 << r[i]);
        }
        return r;
    }

    /** 顺子里最大的点数；A2345 算 5；没有顺子返回 0 */
    private static int straight(int mask) {
        if ((mask & 1 << 14) != 0) mask |= 2;
        for (int hi = 14; hi >= 5; hi--) if ((mask >> (hi - 4) & 31) == 31) return hi;
        return 0;
    }

    private static int pack(int kind, int... r) {
        int v = kind;
        for (int i = 0; i < 5; i++) v = v << 4 | (i < r.length ? r[i] : 0);
        return v;
    }

    private static int pack(int kind, int first, int[] rest) {
        int[] r = new int[rest.length + 1];
        r[0] = first;
        System.arraycopy(rest, 0, r, 1, rest.length);
        return pack(kind, r);
    }
}
