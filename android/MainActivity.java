package com.dorm.lightsout.lan;

import android.app.*;
import android.content.res.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.Toast;
import com.dorm.lightsout.core.*;
import java.io.*;
import java.net.*;
import java.util.*;
import org.json.JSONArray;

public class MainActivity extends Activity {
    private WebView view;
    private GameServer server;
    private boolean atHome;
    private static final int PORT=8123;

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        home();
    }
    void home() {
        if(server!=null){server.stop();server=null;}
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        open("file:///android_asset/web/home.html",true);
    }
    void open(String url,boolean local) {
        WebView old=view;
        atHome=local;
        WebView w=new WebView(this);
        view=w;
        w.setBackgroundColor(0xff10142b);
        WebSettings s=w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        if(local) w.addJavascriptInterface(new Launcher(),"Launcher");
        else if(server!=null) w.addJavascriptInterface(new Host(),"LightsOut");
        // 客人加载房主的页面，不向它开放原生接口，只允许回到本机首页。
        final boolean guest=!local && server==null;
        if(guest)s.setUserAgentString(s.getUserAgentString()+" CrazyDormGuest/1");
        final String base=url.split("[?]")[0];
        w.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){
                if(guest && r.isForMainFrame() && "dorm-lan://home".equals(r.getUrl().toString())){
                    v.post(()->{if(v==view && server==null)home();});
                }
                return true;
            }
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String u=r.getUrl().toString();
                if(u.startsWith(local?"file:///android_asset/web/":base))return null;
                return new WebResourceResponse("text/plain","utf-8",new ByteArrayInputStream(new byte[0]));
            }
            public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){
                if(!local && r.isForMainFrame() && view==v) {
                    Toast.makeText(MainActivity.this,text("join_failed"),Toast.LENGTH_LONG).show();
                    v.post(()->{if(v==view)home();});
                }
            }
        });
        setContentView(w);
        if(old!=null){old.stopLoading();old.destroy();}
        w.loadUrl(url);
    }
    /** 玩家在首页选的语言；没选过是空的，跟着手机走 */
    private String lang() { return getPreferences(MODE_PRIVATE).getString("lang",""); }
    private String langParam() { return lang().isEmpty()?"":"&lang="+lang(); }
    private String text(String name) {
        Configuration c=new Configuration(getResources().getConfiguration());
        if(!lang().isEmpty())c.setLocale(Locale.forLanguageTag(lang()));
        Resources r=createConfigurationContext(c).getResources();
        return r.getString(r.getIdentifier(name,"string",getPackageName()));
    }
    private void setLang(String code) {
        if(!code.matches("[a-zA-Z-]{2,8}"))return;
        getPreferences(MODE_PRIVATE).edit().putString("lang",code).apply();
        runOnUiThread(()->view.loadUrl(view.getUrl()));
    }
    static boolean privateIP(InetAddress a) {
        return a instanceof Inet4Address && a.isSiteLocalAddress();
    }
    static JSONArray addressesNow() {
        List<String> list=new ArrayList<>();
        try {
            for(NetworkInterface n:Collections.list(NetworkInterface.getNetworkInterfaces())){
                String id=n.getName();
                if(!n.isUp() || n.isLoopback() || id.matches("^(rmnet|tun|ccmni|dummy|p2p|v4-|clat|ppp).*")) continue;
                for(InetAddress a: Collections.list(n.getInetAddresses())) if(privateIP(a)){
                    String entry=a.getHostAddress()+":"+PORT;
                    if(id.matches("^(ap|swlan|softap).*"))list.add(0,entry);else list.add(entry);
                }
            }
        }catch(SocketException ignored){}
        return new JSONArray(list);
    }
    public class Host {
        @JavascriptInterface public void lang(String code){setLang(code);}
        @JavascriptInterface public String addresses(){return addressesNow().toString();}
        @JavascriptInterface public void vibrate(String pattern){
            Vibrator v=(Vibrator)getSystemService(VIBRATOR_SERVICE);
            if(v!=null && v.hasVibrator())v.vibrate(65);
        }
        @JavascriptInterface public void home(){runOnUiThread(MainActivity.this::home);}
    }
    public class Launcher {
        @JavascriptInterface public void lang(String code){setLang(code);}
        @JavascriptInterface public void host(String name){
            runOnUiThread(()->{
                if(!atHome)return;
                String key=UUID.randomUUID().toString();
                try {
                    server=new GameServer(new Hall(new Room(key,new java.security.SecureRandom().nextLong(),1)),new Assets(){
                        public InputStream open(String path) throws IOException{
                            if(!path.matches("[a-zA-Z0-9_./-]+") || path.startsWith("/") || path.startsWith("home."))return null;
                            try{return getAssets().open("web/"+path);}catch(FileNotFoundException e){return null;}
                        }
                        public File apk(){return new File(getApplicationInfo().sourceDir);}
                    },PORT);
                    server.start();
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    open("http://127.0.0.1:"+PORT+"/?key="+key+"&name="+Uri.encode(name)+langParam(),false);
                }catch(IOException e){
                    Toast.makeText(MainActivity.this,text("host_failed"),Toast.LENGTH_LONG).show();
                }
            });
        }
        @JavascriptInterface public void join(String ip,String name){
            if(!ip.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}"))return;
            try{
                InetAddress a=InetAddress.getByName(ip);
                if(!privateIP(a) || !ip.equals(a.getHostAddress()))return;
                runOnUiThread(()->{if(atHome)open("http://"+ip+":"+PORT+"/?app=1&name="+Uri.encode(name)+langParam(),false);});
            }catch(IOException ignored){}
        }
    }
    private void leaveTable(){
        if(server!=null){home();return;}
        WebView guest=view;
        guest.evaluateJavascript("window.dispatchEvent(new Event('lan-leave'))", null);
        // 兼容旧版房主的页面和已经断网的客人。
        guest.postDelayed(()->{if(view==guest && !isFinishing())home();},1600);
    }
    @Override public void onBackPressed(){
        if(atHome){finish();return;}
        new AlertDialog.Builder(this).setMessage(text(server==null?"leave_table":"close_room"))
            .setNegativeButton(text("keep_playing"),null).setPositiveButton(text("go_home"),(d,i)->leaveTable()).show();
    }
    @Override public void onWindowFocusChanged(boolean f){super.onWindowFocusChanged(f);if(f)getWindow().getDecorView().setSystemUiVisibility(5894);}
    @Override protected void onPause(){view.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();view.onResume();}
    @Override protected void onDestroy(){if(server!=null)server.stop();view.destroy();super.onDestroy();}
}
