package com.dorm.lightsout.core;

/** 牌型大小的检查：java com.dorm.lightsout.core.PokerTest，全对时打印“通过”。 */
public class PokerTest {
    static int[] c(String s) {
        String[] p = s.split(" ");
        int[] r = new int[p.length];
        for (int i = 0; i < r.length; i++) r[i] = "23456789TJQKA".indexOf(p[i].charAt(0)) * 4 + "shdc".indexOf(p[i].charAt(1));
        return r;
    }

    static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
    }

    public static void main(String[] a) {
        // 每行从大到小；第二列是应有的牌型
        String[][] five = {
                {"As Ks Qs Js Ts 2h 3d", "皇家同花顺"}, {"9h 8h 7h 6h 5h Ah Kd", "同花顺"}, {"5c 4c 3c 2c Ac Kc 9d", "同花顺"},
                {"9s 9h 9d 9c Ks 2h 2d", "四条"}, {"9s 9h 9d 9c Qs Qh Qd", "四条"}, {"Ks Kh Kd 2s 2h 2d 5c", "葫芦"}, {"Qs Qh Qd As Ah 3d 3c", "葫芦"},
                {"As 9s 7s 4s 2s Kd Kh", "同花"}, {"Ks Qs 9s 4s 3s 2s Ah", "同花"}, {"As Kd Qh Jc Ts 2h 3d", "顺子"}, {"6s 5d 4h 3c 2s Ah Ad", "顺子"}, {"5s 4d 3h 2c As Kh Kd", "顺子"},
                {"7s 7d 7h Ac Ks 3h 2d", "三条"}, {"As Ad 3h 3c Ks Kh 2d", "两对"}, {"As Ad 3h 3c Ks 9h 2d", "两对"}, {"As Ad 3h 3c Qs 9h 2d", "两对"},
                {"As Ad Kh 8c 7s 3h 2d", "一对"}, {"As Ad Qh Jc 9s 3h 2d", "一对"}, {"As Kd Jh 9c 7s 3h 2d", "高牌"}, {"Ks Qd Jh 9c 7s 3h 2d", "高牌"}};
        String[][] three = {
                {"As Ah Ad", "豹子"}, {"2s 2h 2d", "豹子"}, {"Ks As Qs", "同花顺"}, {"4s 2s 3s", "同花顺"}, {"As 2s 3s", "同花顺"}, {"As Ks 2s", "金花"}, {"5s 3s 2s", "金花"},
                {"As Kd Qh", "顺子"}, {"2s 4d 3h", "顺子"}, {"3s Ad 2h", "顺子"}, {"As Ad 2h", "对子"}, {"Ks Kd Ah", "对子"}, {"Ks Qd Kh", "对子"}, {"As Kd Jh", "单张"}, {"5s 3d 2h", "单张"}};
        for (int i = 0; i < five.length; i++) {
            int v = Poker.best5(c(five[i][0]));
            check(Poker.name5(v).equals(five[i][1]), five[i][0] + " 判成了 " + Poker.name5(v));
            if (i > 0) check(Poker.best5(c(five[i - 1][0])) > v, five[i - 1][0] + " 应该大过 " + five[i][0]);
        }
        for (int i = 0; i < three.length; i++) {
            int v = Poker.three(c(three[i][0]));
            check(Poker.name3(v).equals(three[i][1]), three[i][0] + " 判成了 " + Poker.name3(v));
            if (i > 0) check(Poker.three(c(three[i - 1][0])) > v, three[i - 1][0] + " 应该大过 " + three[i][0]);
        }
        check(Poker.best5(c("As Ks Qd Jh 9c 3d 2h")) == Poker.best5(c("Ad Kh Qs Jc 9d 4d 2s")), "只比前五张，应该打平");
        String[][] why = {
                {"Ks Kh 9d 9c Kd 2h 3s", "葫芦 K 带 9", "Ks Kh Kd 9d 9c"}, {"As 2h 3d 4c 5s Kd Kh", "顺子到 5", "5s 4c 3d 2h As"},
                {"As Ad 3h 3c Ks 9h 2d", "两对 A 和 3", "As Ad 3h 3c Ks"}, {"Ts Td Ah 8c 7s 3h 2d", "一对 10", "Ts Td Ah 8c 7s"}};
        for (String[] w : why) {
            int v = Poker.best5(c(w[0]));
            check(Poker.detail(Poker.name5(v), v).equals(w[1]), w[0] + " 说成了 " + Poker.detail(Poker.name5(v), v));
            check(java.util.Arrays.equals(Poker.five(c(w[0])), c(w[2])), w[0] + " 挑出来的五张不对");
        }
        check(java.util.Arrays.equals(Poker.ordered(c("As 3d 2h")), c("3d 2h As")), "A23 的顺序不对");
        // 所有五张牌的牌型数量是已知的，全部数一遍
        int[] n = new int[9], want = {1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40};
        int[] h = new int[5];
        for (h[0] = 0; h[0] < 52; h[0]++) for (h[1] = h[0] + 1; h[1] < 52; h[1]++) for (h[2] = h[1] + 1; h[2] < 52; h[2]++)
            for (h[3] = h[2] + 1; h[3] < 52; h[3]++) for (h[4] = h[3] + 1; h[4] < 52; h[4]++) n[Poker.best5(h) >> 20]++;
        check(java.util.Arrays.equals(n, want), "德州牌型数量不对：" + java.util.Arrays.toString(n));
        int[] t = new int[6], wantT = {16440, 3744, 720, 1096, 48, 52};
        for (int i = 0; i < 52; i++) for (int j = i + 1; j < 52; j++) for (int k = j + 1; k < 52; k++) t[Poker.three(new int[]{i, j, k}) >> 20]++;
        check(java.util.Arrays.equals(t, wantT), "炸金花牌型数量不对：" + java.util.Arrays.toString(t));
        System.out.println("通过");
    }
}
