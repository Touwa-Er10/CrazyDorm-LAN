package com.dorm.lightsout.server;

import com.dorm.lightsout.core.Assets;
import com.dorm.lightsout.core.GameServer;
import com.dorm.lightsout.core.Hall;

import java.io.File;
import java.io.InputStream;

/** 公网服务器（VPS）的入口：java -jar lights-out-server.jar [端口]。网页打包在 jar 里。 */
public final class Main {
    private static final int MAX_ROOMS = 50;

    public static void main(String[] args) throws Exception {
        int port = args.length > 0 ? Integer.parseInt(args[0]) : GameServer.PORT;
        new GameServer(new Hall(MAX_ROOMS, 1), new Assets() {
            public InputStream open(String path) {
                // 目录在 jar 里也能“打开”，只放行有扩展名的文件
                return path.indexOf('.') < 0 ? null : Main.class.getResourceAsStream("/web/" + path);
            }

            public File apk() {
                File f = new File("lights-out.apk");
                return f.isFile() ? f : null;
            }
        }, port).start();
        System.out.println("服务器已启动，端口 " + port);
        Thread.sleep(Long.MAX_VALUE);
    }
}
