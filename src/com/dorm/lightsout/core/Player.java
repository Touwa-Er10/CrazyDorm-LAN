package com.dorm.lightsout.core;

import java.util.ArrayList;
import java.util.List;

/** 一个座位。真人用 token 认领座位，断线重连后还是同一个人。 */
final class Player {
    final int id;
    final String token;
    final boolean bot;
    String name;
    String avatar;
    Conn conn;
    boolean host;
    /** 离线的起始时间，在线时为 0 */
    long offlineSince;
    int wins;
    /** 德州和炸金花的分数，换局、换玩法都留着，可以是负的 */
    long score = BetGame.START_SCORE;

    // ---- 对局状态 ----
    /** 本局参与者；中途进来的人是 false，等下一局 */
    boolean inGame;
    boolean alive;
    /** 已主动离开或被移出，回到房间时删除 */
    boolean gone;
    final List<Character> hand = new ArrayList<Character>();
    int liveKey; // 仅服务器知道，整局固定
    int usedMask;
    int[] dice = new int[0];

    Player(int id, String token, boolean bot) {
        this.id = id;
        this.token = token;
        this.bot = bot;
    }

    boolean online() {
        return bot || conn != null;
    }
}
