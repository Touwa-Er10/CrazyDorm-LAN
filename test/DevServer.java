import com.dorm.lightsout.core.*;
import java.io.*;

/** 在电脑上跑同一套服务器，用浏览器当手机测试。参数：端口 网页目录 [加速倍数] [hall 表示多房间的公网模式] */
public class DevServer {
    public static void main(String[] a) throws Exception {
        final File web = new File(a[1]);
        int speed = a.length > 2 ? Integer.parseInt(a[2]) : 1;
        Hall hall = a.length > 3 ? new Hall(50, speed) : new Hall(new Room("testhost", System.nanoTime(), speed));
        new GameServer(hall, new Assets() {
            public InputStream open(String p) throws IOException {
                File f = new File(web, p);
                return f.isFile() ? new FileInputStream(f) : null;
            }
            public File apk() { return null; }
        }, Integer.parseInt(a[0])).start();
        System.out.println("http://127.0.0.1:" + a[0] + (a.length > 3 ? "/" : "/?key=testhost"));
        Thread.sleep(Long.MAX_VALUE);
    }
}
