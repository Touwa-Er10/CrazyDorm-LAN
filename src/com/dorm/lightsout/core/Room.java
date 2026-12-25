package com.dorm.lightsout.core;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * 一个房间：成员、规则、计时、电脑玩家都在这里，只有服务器上有一份。
 * 所有公开方法都加锁；客户端只收到自己该看到的内容，别人的手牌不会发出去。
 */
public final class Room {
    static final int MAX_PLAYERS = 8;
    static final int KEYS = 6;
    static final int DICE_PER_PLAYER = 5;

    static final char JOKER = 'J', DEVIL = 'D', CHAOS = 'C', MASTER = 'M';

    private static final long REVEAL_MS = 5400, AIM_MS = 15000, VERDICT_MS = 3400;
    /** 记分玩法每手结束后看结果的时间；有人亮牌就多留时间看大小，补发一张公共牌也多等一会 */
    private static final long SHOW_MS = 4500, COMPARE_MS = 4000, EACH_MS = 400, RUNOUT_MS = 900;
    /** 房主掉线多久后换人当房主（只用于公网服务器） */
    private static final long HOST_GONE_MS = 20000;
    /** 每轮开头发牌、看牌要花的时间，算在第一个人的限时之外 */
    private static final long DEAL_MS = 3500;
    private static final long OFFLINE_TURN_MS = 12000;
    private static final String[] BOT_NAMES = {"枕头", "拖鞋", "台灯", "暖水瓶", "闹钟", "蚊帐", "插线板"};

    enum Phase {LOBBY, PLAY, REVEAL, AIM, SWITCH, VERDICT, SHOW, OVER}

    private final Random rnd;
    /** 手机开的房间：拿着这个密钥的就是房主。公网服务器上是 null，谁先进来谁是房主 */
    private final String hostKey;
    private final String code;
    /** 离开又回来的人，分数要还给他 */
    private final Map<String, Long> bank = new LinkedHashMap<String, Long>();
    private long lastHuman = now();
    /** 测试时用来加快节奏，正常是 1 */
    private final int speed;
    private final List<Player> players = new ArrayList<Player>();
    private int nextId = 1;

    private Mode mode = Mode.DECK;
    private int turnSeconds = 45;

    private Phase phase = Phase.LOBBY;
    private int seq;
    private int round;
    /** 当前阶段到点的时间，0 表示不限时 */
    private long deadline;
    private long phaseStart;
    private long botAt;
    private int turn;
    private int starter;
    private int winner;
    private String notice = "";

    // 质疑扑克
    private char table;
    private int pile;
    private int lastBy;
    private final List<Character> lastCards = new ArrayList<Character>();
    // 骰子
    private int bidBy, bidQty, bidFace;
    private int actual;
    // 德州、炸金花
    private BetGame game;
    private int dealer;
    // 翻牌与处罚
    private int caller, accused;
    private String kind = "";
    private final List<Integer> aimPending = new ArrayList<Integer>();
    private final List<int[]> aimed = new ArrayList<int[]>();
    // 每次点名对应一次独立选择，已淘汰者跳过。
    private final List<Integer> pending = new ArrayList<Integer>();
    private int chooser, lastKey;
    private boolean shocked, automatic;

    public Room(String hostKey, long seed, int speed) {
        this(hostKey, "", seed, speed);
    }

    Room(String hostKey, String code, long seed, int speed) {
        this.code = code;
        this.hostKey = hostKey;
        this.rnd = new Random(seed);
        this.speed = Math.max(1, speed);
    }

    // ================= 进出房间 =================

    synchronized Player join(Conn conn, JSONObject m) throws JSONException {
        String token = clip(m.optString("token"), 64);
        if (token.length() < 8) {
            conn.send(error("加入失败，请刷新重试"));
            return null;
        }
        Player p = null;
        for (Player x : players) {
            if (!x.bot && !x.gone && x.token.equals(token)) p = x;
        }
        if (p == null) {
            int seats = 0;
            for (Player x : players) if (!x.gone) seats++;
            if (seats >= MAX_PLAYERS) {
                conn.send(new JSONObject().put("t", "full").toString());
                return null;
            }
            p = new Player(nextId++, token, false);
            Long back = bank.get(token);
            if (back != null) p.score = back;
            players.add(p);
        }
        Conn old = p.conn;
        p.conn = conn;
        p.offlineSince = 0;
        if (old != null && old != conn) {
            old.send(new JSONObject().put("t", "replaced").toString());
            old.close();
        }
        String name = clip(m.optString("name").trim(), 8);
        p.name = uniqueName(name.length() == 0 ? "舍友" + p.id : name, p);
        p.avatar = clip(m.optString("avatar"), 16);
        if (hostKey != null) p.host = hostKey.equals(m.optString("key"));
        else if (host() == null) p.host = true;
        lastHuman = now();
        broadcast();
        return p;
    }

    synchronized void disconnected(Player p, Conn conn) {
        if (p.conn != conn) return;
        p.conn = null;
        p.offlineSince = now();
        lastHuman = now();
        if (phase == Phase.LOBBY && !p.host) drop(p);
        broadcast();
    }

    /** 从名单里删掉，但记住他的分数 */
    private void drop(Player p) {
        players.remove(p);
        if (p.token.length() > 0 && (bank.size() < 200 || bank.containsKey(p.token))) bank.put(p.token, p.score);
    }

    private Player host() {
        for (Player p : players) if (p.host && !p.gone) return p;
        return null;
    }

    /** 公网房间里房主走了或一直不在线，换下一个在线的人 */
    private boolean passHost() {
        if (hostKey != null) return false;
        Player h = host();
        if (h != null && (h.online() || now() - h.offlineSince < HOST_GONE_MS / speed)) return false;
        for (Player p : players) {
            if (p.bot || p.gone || p.conn == null) continue;
            if (h != null) {
                h.host = false;
                if (phase == Phase.LOBBY) drop(h);
            }
            p.host = true;
            return true;
        }
        return false;
    }

    /** 已经多久没有真人在线，单位毫秒 */
    synchronized long idleMs() {
        for (Player p : players) if (!p.bot && p.conn != null) return 0;
        return now() - lastHuman;
    }

    private void remove(Player p) throws JSONException {
        Conn c = p.conn;
        p.conn = null;
        if (c != null) {
            c.send("{\"t\":\"kicked\"}");
            c.close();
        }
        p.gone = true;
        if (p.host && hostKey == null) {
            p.host = false;
            passHost();
        }
        if (phase == Phase.LOBBY || !p.inGame) {
            drop(p);
            return;
        }
        boolean was = p.alive;
        p.alive = false;
        p.hand.clear();
        p.dice = new int[0];
        if (!was || phase == Phase.OVER || phase == Phase.SHOW) return;
        if (game != null) {
            int moves = game.moves;
            game.leave(p);
            afterBet(moves);
            return;
        }
        if (phase == Phase.PLAY) {
            // 牌已经不完整了，直接重发一轮最不容易扯皮
            notice = p.name + " 离开了，这一轮重新开始";
            starter = p.id;
            nextRound();
        } else if (phase == Phase.SWITCH && p.id == chooser) {
            chooseNext();
        } else if (phase == Phase.AIM) {
            aimPending.remove(Integer.valueOf(p.id));
            if (aimPending.isEmpty()) resolveAims();
        }
    }

    synchronized int seatCount() {
        int n = 0;
        for (Player p : players) if (!p.gone) n++;
        return n;
    }

    synchronized boolean inLobby() {
        return phase == Phase.LOBBY;
    }

    // ================= 客户端操作 =================

    synchronized void handle(Player p, JSONObject m) throws JSONException {
        if (p.gone || !players.contains(p)) return;
        String t = m.optString("t");
        if (t.equals("emote")) {
            String e = clip(m.optString("e"), 8);
            String msg = new JSONObject().put("t", "emote").put("id", p.id).put("e", e).toString();
            for (Player x : players) if (x.conn != null) x.conn.send(msg);
            return;
        }
        if (t.equals("avatar")) {
            p.avatar = clip(m.optString("a"), 16);
            broadcast();
            return;
        }
        if (t.equals("leave")) {
            remove(p);
            broadcast();
            return;
        }
        if (p.host && hostAction(t, m)) {
            broadcast();
            return;
        }
        // 晚到的点击（比如刚好超时）直接忽略
        if (m.optInt("seq", -1) != seq) return;
        String err = null;
        if (phase == Phase.PLAY && game != null) {
            BetGame.Seat s = game.seat(p);
            if (s == null || s.folded || turn != p.id && !t.equals("look")) return;
            int moves = game.moves;
            err = game.act(s, t, m);
            if (err == null) afterBet(moves);
        } else if (phase == Phase.PLAY && turn == p.id && p.alive) {
            if (t.equals("play")) err = play(p, m.optJSONArray("cards"));
            else if (t.equals("bid")) err = bid(p, m.optInt("q"), m.optInt("f"));
            else if (t.equals("liar")) err = call(p, false);
            else if (t.equals("spot")) err = call(p, true);
        } else if (phase == Phase.SWITCH && t.equals("press")) {
            err = press(p, m.optInt("key"), false);
        } else if (phase == Phase.AIM && t.equals("aim")) {
            err = aim(p, m.optInt("target"));
        }
        if (err != null) {
            if (p.conn != null) p.conn.send(error(err));
        } else {
            broadcast();
        }
    }

    private boolean hostAction(String t, JSONObject m) throws JSONException {
        if (t.equals("kick")) {
            Player x = find(m.optInt("id"));
            if (x != null && !x.host && !x.gone) remove(x);
            return true;
        }
        if (t.equals("lobby")) {
            toLobby();
            return true;
        }
        if (t.equals("again")) {
            if (phase == Phase.OVER) {
                toLobby();
                start();
            }
            return true;
        }
        if (t.equals("settle")) {
            if (game != null && phase != Phase.OVER) settle();
            return true;
        }
        if (phase != Phase.LOBBY) return false;
        if (t.equals("reset")) {
            bank.clear();
            for (Player p : players) p.score = BetGame.START_SCORE;
            return true;
        }
        if (t.equals("mode")) {
            try {
                mode = Mode.valueOf(m.optString("mode"));
            } catch (IllegalArgumentException ignored) {
                // 旧版本客户端发来的未知模式，保持原样
            }
            return true;
        }
        if (t.equals("timer")) {
            int s = m.optInt("s");
            if (s == 0 || (s >= 15 && s <= 120)) turnSeconds = s;
            return true;
        }
        if (t.equals("bot")) {
            addBot();
            return true;
        }
        if (t.equals("start")) {
            start();
            return true;
        }
        return false;
    }

    private void addBot() {
        if (seatCount() >= MAX_PLAYERS) return;
        for (int i = 0; i < BOT_NAMES.length; i++) {
            boolean used = false;
            for (Player p : players) if (p.name.equals(BOT_NAMES[i])) used = true;
            if (used) continue;
            Player b = new Player(nextId++, "", true);
            b.name = BOT_NAMES[i];
            b.avatar = "";
            players.add(b);
            return;
        }
    }

    // ================= 对局流程 =================

    private void toLobby() {
        if (game != null) game.refund();
        game = null;
        for (int i = players.size() - 1; i >= 0; i--) {
            Player p = players.get(i);
            p.inGame = false;
            p.alive = false;
            p.hand.clear();
            p.dice = new int[0];
            if (p.gone || (!p.online() && !p.host)) drop(p);
        }
        notice = "";
        setPhase(Phase.LOBBY, 0);
    }

    private void start() {
        if (phase != Phase.LOBBY || players.size() < 2) return;
        for (Player p : players) {
            p.inGame = true;
            p.alive = true;
            p.liveKey = rnd.nextInt(KEYS);
            p.usedMask = 0;
        }
        round = 0;
        winner = 0;
        notice = "";
        starter = players.get(rnd.nextInt(players.size())).id;
        dealer = starter;
        if (mode.isMoney()) nextHand();
        else nextRound();
    }

    // ================= 德州、炸金花 =================

    /** 下一手能不能开：在线的不到两个人，或者只剩电脑，就先等等 */
    private boolean canDeal() {
        int n = 0;
        boolean human = false;
        for (Player p : players) {
            if (p.gone || !p.online()) continue;
            n++;
            human |= !p.bot;
        }
        return n >= 2 && human;
    }

    private void nextHand() {
        for (Player p : new ArrayList<Player>(players)) if (p.gone) drop(p);
        if (!canDeal()) {
            toLobby();
            notice = "人不够，先回到房间";
            return;
        }
        // 中途进来的人从这一手开始玩，掉线的人这一手不发牌
        for (Player p : players) {
            p.inGame = true;
            p.alive = p.online();
        }
        round++;
        dealer = nextAlive(dealer).id;
        game = mode == Mode.HOLDEM ? new Holdem(alive(), dealer, rnd) : new Golden(alive(), dealer, rnd);
        beginTurn(game.turnId());
        if (deadline != 0) deadline += DEAL_MS / speed;
        botAt += DEAL_MS / speed;
    }

    /** 有人行动之后：没动就只是看牌，动了就轮到下一个，打完了就亮结果 */
    private void afterBet(int movesBefore) {
        if (game.done) {
            int extra = game instanceof Holdem ? ((Holdem) game).runout : 0;
            setPhase(Phase.SHOW, SHOW_MS + RUNOUT_MS * extra + (game.shown() == 0 ? 0 : COMPARE_MS + EACH_MS * game.shown()));
        } else if (game.moves != movesBefore) {
            beginTurn(game.turnId());
        }
    }

    /** 收摊看总分。打到一半的这一手作废 */
    private void settle() {
        game.refund();
        Player best = null;
        for (Player p : players) if (!p.gone && (best == null || p.score > best.score)) best = p;
        winner = best == null ? 0 : best.id;
        setPhase(Phase.OVER, 0);
    }

    private void nextRound() {
        List<Player> alive = alive();
        if (alive.size() <= 1) {
            winner = alive.isEmpty() ? 0 : alive.get(0).id;
            if (winner != 0) alive.get(0).wins++;
            setPhase(Phase.OVER, 0);
            return;
        }
        round++;
        lastBy = 0;
        lastCards.clear();
        pile = 0;
        bidBy = bidQty = bidFace = 0;
        caller = accused = 0;
        kind = "";
        pending.clear();
        aimed.clear();
        aimPending.clear();
        if (mode.isDice()) {
            for (Player p : alive) {
                p.dice = new int[DICE_PER_PLAYER];
                for (int i = 0; i < DICE_PER_PLAYER; i++) p.dice[i] = 1 + rnd.nextInt(6);
                java.util.Arrays.sort(p.dice);
            }
        } else {
            deal(alive);
        }
        Player s = find(starter);
        if (s == null || !s.alive) s = nextAlive(starter);
        beginTurn(s.id);
        if (deadline != 0) deadline += DEAL_MS / speed;
        botAt += DEAL_MS / speed;
    }

    private void deal(List<Player> alive) {
        // 一副牌只够四个人，五人以上用两副
        int decks = alive.size() > 4 ? 2 : 1;
        List<Character> deck = new ArrayList<Character>();
        int each;
        if (mode == Mode.CHAOS) {
            table = "KQ".charAt(rnd.nextInt(2));
            add(deck, 'K', 5 * decks);
            add(deck, 'Q', 5 * decks);
            add(deck, CHAOS, decks);
            add(deck, MASTER, decks);
            each = 3;
        } else {
            table = "KQA".charAt(rnd.nextInt(3));
            add(deck, 'K', 6 * decks);
            add(deck, 'Q', 6 * decks);
            add(deck, 'A', 6 * decks);
            add(deck, JOKER, 2 * decks);
            if (mode == Mode.DEVIL && alive.size() >= 3) {
                deck.set(deck.indexOf(table), DEVIL);
            }
            each = 5;
        }
        Collections.shuffle(deck, rnd);
        int k = 0;
        for (Player p : alive) {
            p.hand.clear();
            for (int i = 0; i < each; i++) p.hand.add(deck.get(k++));
            Collections.sort(p.hand);
        }
    }

    private static void add(List<Character> deck, char c, int n) {
        for (int i = 0; i < n; i++) deck.add(c);
    }

    private void beginTurn(int id) {
        turn = id;
        setPhase(Phase.PLAY, turnSeconds * 1000L);
    }

    private void setPhase(Phase p, long ms) {
        phase = p;
        seq++;
        phaseStart = now();
        // 限时的回合不加速，只加速动画阶段
        deadline = ms == 0 ? 0 : phaseStart + (p == Phase.PLAY ? ms : ms / speed);
        botAt = phaseStart + (1400 + rnd.nextInt(2200)) / speed;
    }

    private int holders() {
        int n = 0;
        for (Player p : players) if (p.alive && !p.hand.isEmpty()) n++;
        return n;
    }

    /** 只剩一个人手里有牌时，不能再出，只能质疑 */
    private boolean mustCall() {
        if (mode.isDice()) return bidBy != 0 && bidQty >= totalDice() && bidFace == 6;
        return lastBy != 0 && holders() == 1;
    }

    private String play(Player p, JSONArray idx) {
        if (mode.isDice() || idx == null) return "现在不能出牌";
        if (mustCall()) return "只剩你有牌了，只能喊骗子";
        int max = mode == Mode.CHAOS ? 1 : 3;
        List<Integer> picks = new ArrayList<Integer>();
        for (int i = 0; i < idx.length(); i++) {
            int v = idx.optInt(i, -1);
            if (v < 0 || v >= p.hand.size() || picks.contains(v)) return "选的牌不对，再选一次";
            picks.add(v);
        }
        if (picks.isEmpty() || picks.size() > max) return "一次只能出 1" + (max > 1 ? " 到 3" : "") + " 张";
        List<Character> cards = new ArrayList<Character>();
        for (int v : picks) cards.add(p.hand.get(v));
        if (cards.contains(DEVIL) && cards.size() > 1) return "恶魔牌只能单独出";
        Collections.sort(picks);
        for (int i = picks.size() - 1; i >= 0; i--) p.hand.remove((int) picks.get(i));
        lastCards.clear();
        lastCards.addAll(cards);
        lastBy = p.id;
        pile += cards.size();
        notice = "";
        Player n = p;
        do {
            n = nextAlive(n.id);
        } while (n.hand.isEmpty());
        beginTurn(n.id);
        return null;
    }

    private int totalDice() {
        return alive().size() * DICE_PER_PLAYER;
    }

    private String bid(Player p, int q, int f) {
        if (!mode.isDice()) return "现在不能叫点";
        if (f < 1 || f > 6 || q < 1 || q > totalDice()) return "这个叫法不对";
        if (bidBy != 0 && !(q > bidQty || (q == bidQty && f > bidFace))) return "要比上一家叫得大";
        bidBy = p.id;
        bidQty = q;
        bidFace = f;
        notice = "";
        beginTurn(nextAlive(p.id).id);
        return null;
    }

    private String call(Player p, boolean spot) {
        accused = mode.isDice() ? bidBy : lastBy;
        if (accused == 0) return "还没有人出过，不能质疑";
        if (spot && mode != Mode.DICE_WILD) return "这个模式没有“正好”";
        caller = p.id;
        notice = "";
        pending.clear();
        if (mode.isDice()) {
            actual = 0;
            for (Player x : alive()) {
                for (int d : x.dice) {
                    // 「万能一」模式里 1 当万能点；叫的就是 1 时只算 1
                    if (d == bidFace || (mode == Mode.DICE_WILD && d == 1)) actual++;
                }
            }
            if (spot) kind = actual == bidQty ? "spot_ok" : "spot_bad";
            else kind = actual >= bidQty ? "truth" : "lie";
        } else {
            char c = lastCards.get(0);
            if (c == DEVIL) kind = "devil";
            else if (c == CHAOS) kind = "chaos";
            else if (c == MASTER) kind = "master";
            else {
                kind = "truth";
                for (char x : lastCards) if (x != table && x != JOKER) kind = "lie";
            }
        }
        setPhase(Phase.REVEAL, REVEAL_MS);
        return null;
    }

    /** 亮牌之后：决定谁受罚，或者先让人选目标 */
    private void afterReveal() {
        aimPending.clear();
        aimed.clear();
        starter = kind.equals("lie") ? accused : caller;
        if (mode.isDice()) {
            for (Player p : alive()) {
                if (kind.equals("lie") ? p.id == accused : kind.equals("spot_ok") ? p.id != caller : p.id == caller) pending.add(p.id);
            }
            chooseNext();
            return;
        }
        if (mode == Mode.CHAOS && !kind.equals("truth")) {
            for (Player p : alive()) {
                if (kind.equals("chaos") || p.id == (kind.equals("lie") ? caller : accused)) aimPending.add(p.id);
            }
            if (alive().size() == 2) {
                // 只有一个目标，不用选
                for (int id : new ArrayList<Integer>(aimPending)) aimed.add(new int[]{id, nextAlive(id).id});
                aimPending.clear();
            }
            if (aimPending.isEmpty()) resolveAims();
            else setPhase(Phase.AIM, AIM_MS);
            return;
        }
        List<Player> hurt = new ArrayList<Player>();
        for (Player p : alive()) {
            if (kind.equals("lie") ? p.id == accused : p.id == caller) hurt.add(p);
            else if (kind.equals("devil") && p.id != accused && !p.hand.isEmpty()) hurt.add(p);
        }
        for (Player p : hurt) pending.add(p.id);
        chooseNext();
    }

    private void chooseNext() {
        while (!pending.isEmpty()) {
            Player next = find(pending.remove(0));
            if (next == null || !next.alive || next.gone) continue;
            chooser = next.id;
            setPhase(Phase.SWITCH, 15000);
            return;
        }
        nextRound();
    }

    private String press(Player p, int key, boolean auto) {
        if (p == null || !p.alive || p.id != chooser || phase != Phase.SWITCH) return "还没轮到你";
        if (key < 1 || key > KEYS) return "请选择 1 到 6";
        int bit = 1 << (key - 1);
        if ((p.usedMask & bit) != 0) return "这个按钮已经按过了";
        p.usedMask |= bit;
        automatic = auto;
        lastKey = key;
        shocked = key - 1 == p.liveKey;
        if (shocked) p.alive = false;
        setPhase(Phase.VERDICT, VERDICT_MS);
        return null;
    }

    private String aim(Player p, int target) {
        if (!aimPending.contains(p.id)) return "这次不用你选";
        Player t = find(target);
        if (t == null || !t.alive || t == p) return "选一个还在的人";
        aimPending.remove(Integer.valueOf(p.id));
        aimed.add(new int[]{p.id, target});
        if (aimPending.isEmpty()) resolveAims();
        return null;
    }

    private void resolveAims() {
        // 所有点名先锁定，再依次让被点名者操作自己的电箱。
        for (int[] a : aimed) {
            Player by = find(a[0]), target = find(a[1]);
            if (by == null || by.gone || target == null || target.gone) continue;
            pending.add(target.id);
        }
        chooseNext();
    }

    // ================= 计时与代打 =================

    /** 服务器每 100 毫秒调用一次 */
    synchronized void tick() throws JSONException {
        long t = now();
        if (passHost()) broadcast();
        if (phase == Phase.LOBBY || phase == Phase.OVER) return;
        if (phase == Phase.SHOW) {
            if (t < deadline) return;
            // 有人刚好断线时多等一会，不急着散场
            if (!canDeal() && t - phaseStart < 40000 / speed) return;
            nextHand();
            broadcast();
            return;
        }
        if (phase == Phase.REVEAL) {
            if (t >= deadline) {
                afterReveal();
                broadcast();
            }
            return;
        }
        if (phase == Phase.SWITCH) {
            Player owner = find(chooser);
            if (t >= deadline || owner.bot && t >= botAt) {
                List<Integer> keys = new ArrayList<Integer>();
                for (int k = 0; k < KEYS; k++) if ((owner.usedMask & (1 << k)) == 0) keys.add(k + 1);
                press(owner, keys.get(rnd.nextInt(keys.size())), true);
                broadcast();
            }
            return;
        }
        if (phase == Phase.VERDICT) {
            if (t >= deadline) {
                chooseNext();
                broadcast();
            }
            return;
        }
        if (phase == Phase.AIM) {
            boolean late = t >= deadline;
            boolean changed = false;
            for (int id : new ArrayList<Integer>(aimPending)) {
                Player p = find(id);
                if (phase != Phase.AIM) break;
                if (late || p.bot && t >= botAt) {
                    List<Player> others = alive();
                    others.remove(p);
                    aim(p, others.get(rnd.nextInt(others.size())).id);
                    changed = true;
                }
            }
            if (changed) broadcast();
            return;
        }
        Player p = find(turn);
        boolean late = deadline != 0 && t >= deadline;
        boolean away = !p.online() && t - Math.max(p.offlineSince, phaseStart) >= OFFLINE_TURN_MS / speed;
        if (p.bot ? t >= botAt : late || away) {
            if (game != null) {
                int moves = game.moves;
                BetGame.Seat s = game.seat(p);
                if (p.bot) game.bot(s);
                else game.idle(s);
                afterBet(moves);
            } else if (mode.isDice()) autoBid(p, p.bot);
            else autoPlay(p, p.bot);
            broadcast();
        }
    }

    private void autoPlay(Player p, boolean smart) {
        if (mustCall()) {
            call(p, false);
            return;
        }
        List<Integer> truths = new ArrayList<Integer>(), lies = new ArrayList<Integer>();
        for (int i = 0; i < p.hand.size(); i++) {
            char c = p.hand.get(i);
            (c == table || c == JOKER ? truths : lies).add(i);
        }
        int devil = p.hand.indexOf(DEVIL);
        lies.remove(Integer.valueOf(devil));
        if (smart && lastBy != 0) {
            int decks = alive().size() > 4 ? 2 : 1;
            int total = (mode == Mode.CHAOS ? 5 : 8) * decks;
            double doubt = 0.08 + 0.12 * (lastCards.size() - 1) + 0.07 * truths.size();
            if (find(lastBy).hand.isEmpty()) doubt += 0.25;
            if (truths.isEmpty()) doubt += 0.1;
            if (truths.size() + lastCards.size() > total || rnd.nextDouble() < doubt) {
                call(p, false);
                return;
            }
        }
        JSONArray pick = new JSONArray();
        if (devil >= 0 && (truths.isEmpty() && lies.isEmpty() || smart && rnd.nextInt(3) == 0)) {
            pick.put(devil);
        } else {
            boolean honest = lies.isEmpty() || !truths.isEmpty() && rnd.nextInt(10) < 7;
            List<Integer> from = honest ? truths : lies;
            int n = mode != Mode.CHAOS && smart && from.size() > 1 && rnd.nextInt(3) == 0 ? 2 : 1;
            for (int i = 0; i < n; i++) pick.put((int) from.get(i));
        }
        play(p, pick);
    }

    private void autoBid(Player p, boolean smart) {
        int total = totalDice(), others = total - p.dice.length;
        if (mustCall()) {
            call(p, false);
            return;
        }
        if (bidBy == 0) {
            int f = smart ? p.dice[rnd.nextInt(p.dice.length)] : 2;
            bid(p, smart ? Math.max(1, total / 5) : 1, f);
            return;
        }
        if (smart) {
            double believe = chance(p, bidQty, bidFace, others);
            if (mode == Mode.DICE_WILD && believe > 0.35 && believe < 0.6 && rnd.nextInt(12) == 0) {
                call(p, true);
                return;
            }
            int bestQ = 0, bestF = 0;
            double best = -1;
            for (int f = 1; f <= 6; f++) {
                int q = f > bidFace ? bidQty : bidQty + 1;
                if (q > total) continue;
                double c = chance(p, q, f, others) + rnd.nextDouble() * 0.12;
                if (c > best) {
                    best = c;
                    bestQ = q;
                    bestF = f;
                }
            }
            if (bestQ == 0 || 1 - believe > best) {
                call(p, false);
                return;
            }
            bid(p, bestQ, bestF);
            return;
        }
        // 掉线或超时的真人：叫最小的一口，不替他冒险质疑
        if (bidFace < 6) bid(p, bidQty, bidFace + 1);
        else bid(p, bidQty + 1, 2);
    }

    /** 已知自己的骰子，场上至少有 q 个 f 的概率 */
    private double chance(Player p, int q, int f, int others) {
        boolean wild = mode == Mode.DICE_WILD && f != 1;
        int need = q;
        for (int d : p.dice) if (d == f || wild && d == 1) need--;
        if (need <= 0) return 1;
        double pr = wild ? 1 / 3.0 : 1 / 6.0, sum = 0;
        double term = Math.pow(1 - pr, others);
        for (int k = 0; k <= others; k++) {
            if (k >= need) sum += term;
            term = term * (others - k) / (k + 1) * pr / (1 - pr);
        }
        return sum;
    }

    // ================= 工具 =================

    private List<Player> alive() {
        List<Player> r = new ArrayList<Player>();
        for (Player p : players) if (p.alive) r.add(p);
        return r;
    }

    private Player find(int id) {
        for (Player p : players) if (p.id == id) return p;
        return null;
    }

    /** 按座位顺序的下一个还在场的人；id 自己已出局也能用 */
    private Player nextAlive(int id) {
        int at = 0;
        for (int i = 0; i < players.size(); i++) if (players.get(i).id == id) at = i;
        for (int k = 1; k <= players.size(); k++) {
            Player p = players.get((at + k) % players.size());
            if (p.alive) return p;
        }
        throw new IllegalStateException("场上没有人了");
    }

    private String uniqueName(String name, Player self) {
        String n = name;
        for (int k = 2; ; k++) {
            boolean used = false;
            for (Player p : players) if (p != self && !p.gone && n.equals(p.name)) used = true;
            if (!used) return n;
            n = name + k;
        }
    }

    private static String clip(String s, int max) {
        if (s.codePointCount(0, s.length()) <= max) return s;
        return s.substring(0, s.offsetByCodePoints(0, max));
    }

    private static long now() {
        return System.nanoTime() / 1000000L;
    }

    private static String error(String msg) throws JSONException {
        return new JSONObject().put("t", "error").put("msg", msg).toString();
    }

    // ================= 下发状态 =================

    private void broadcast() {
        for (Player p : new ArrayList<Player>(players)) {
            if (p.conn == null) continue;
            try {
                p.conn.send(view(p).toString());
            } catch (JSONException e) {
                throw new IllegalStateException(e);
            }
        }
    }

    private JSONObject view(Player me) throws JSONException {
        boolean open = phase == Phase.REVEAL || phase == Phase.VERDICT || phase == Phase.SWITCH || phase == Phase.AIM;
        JSONObject o = new JSONObject();
        o.put("t", "state").put("you", me.id).put("host", me.host).put("seq", seq).put("room", code);
        o.put("phase", phase.name()).put("mode", mode.name()).put("timer", turnSeconds);
        o.put("round", round).put("notice", notice).put("winner", winner);
        o.put("left", deadline == 0 ? -1 : Math.max(0, deadline - now()));
        JSONArray ps = new JSONArray();
        for (Player p : players) {
            if (p.gone && phase == Phase.LOBBY) continue;
            JSONObject x = new JSONObject();
            x.put("id", p.id).put("name", p.name).put("av", p.avatar).put("bot", p.bot).put("on", p.online());
            x.put("host", p.host).put("wins", p.wins).put("in", p.inGame).put("alive", p.alive).put("gone", p.gone);
            x.put("cards", p.hand.size()).put("used", p.usedMask).put("score", p.score);
            BetGame.Seat seat = game == null ? null : game.seat(p);
            if (seat != null) x.put("put", seat.put).put("bet", seat.street).put("fold", seat.folded).put("seen", seat.seen).put("cards", seat.folded ? 0 : seat.cards.length);
            if (mode.isDice() && open) x.put("dice", ints(p.dice));
            ps.put(x);
        }
        o.put("players", ps);
        if (phase == Phase.LOBBY) return o;
        o.put("turn", phase == Phase.PLAY ? turn : 0);
        if (mode.isMoney()) {
            if (phase != Phase.OVER && game != null) o.put("m", game.view(me));
            return o;
        }
        o.put("must", mustCall());
        if (mode.isDice()) {
            o.put("dice", ints(me.dice)).put("total", totalDice());
            if (bidBy != 0) o.put("bid", new JSONObject().put("by", bidBy).put("q", bidQty).put("f", bidFace));
            if (open) o.put("actual", actual);
        } else {
            o.put("table", String.valueOf(table)).put("pile", pile).put("hand", chars(me.hand));
            if (lastBy != 0) o.put("last", new JSONObject().put("by", lastBy).put("n", lastCards.size()));
        }
        if (open) {
            JSONObject r = new JSONObject().put("caller", caller).put("accused", accused).put("kind", kind);
            if (!mode.isDice()) r.put("cards", chars(lastCards));
            o.put("reveal", r);
        }
        if (phase == Phase.AIM) o.put("aim", new JSONArray(aimPending));
        if (phase == Phase.SWITCH || phase == Phase.VERDICT) o.put("chooser", chooser);
        if (phase == Phase.VERDICT) {
            o.put("key", lastKey).put("shocked", shocked).put("auto", automatic);
        }
        return o;
    }

    private static JSONArray ints(int[] a) {
        JSONArray r = new JSONArray();
        for (int v : a) r.put(v);
        return r;
    }

    private static JSONArray chars(List<Character> a) {
        JSONArray r = new JSONArray();
        for (char c : a) r.put(String.valueOf(c));
        return r;
    }
}
