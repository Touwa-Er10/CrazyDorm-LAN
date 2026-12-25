package com.dorm.lightsout.core;
import java.util.*;
import java.lang.reflect.*;
import org.json.JSONObject;

public class LanTest {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    static class Wire implements Conn {
        String msg;
        public void send(String s){msg=s;}
        public void close(){}
    }
    static void set(Room r,String name,Object v)throws Exception{
        Field f=Room.class.getDeclaredField(name);f.setAccessible(true);f.set(r,v);
    }
    public static void main(String[] args)throws Exception{
        for(int price:Golden.UNITS)for(boolean seen:new boolean[]{false,true}){
            Golden g=new Golden(Arrays.asList(new Player(1,"a",false),new Player(2,"b",false),new Player(3,"c",false)),1,new Random(77));
            BetGame.Seat a=g.seats.get(1),b=g.seats.get(2);
            JSONObject target=new JSONObject().put("target",3);
            check(g.act(a,"duel",target)!=null);
            for(int i=0;i<3;i++)check(g.act(g.seats.get(g.at),i==0&&price>100?"raise":"call",new JSONObject().put("to",price))==null);
            if(seen)g.act(a,"look",null);
            long x=a.p.score,y=b.p.score;
            int put=a.put,fee=price*(seen?2:1);
            check(g.act(a,"duel",target)==null);
            check(x-a.p.score==fee && y==b.p.score && a.put==put+fee);
        }
        for(int k=1;k<=6;k++){
            Room r=new Room("host",1,1);
            Wire w=new Wire();
            JSONObject login=new JSONObject().put("token","123456789").put("key","host");
            Player p=r.join(w,login);
            r.join(new Wire(),new JSONObject().put("token","222222222"));
            r.handle(p,new JSONObject().put("t","start"));
            p.liveKey=k-1;
            int used=0;
            for(int i=0;i<=6;i++){
                int key=i==6?k:i+1;
                if(i!=6&&key==k)continue;
                set(r,"chooser",p.id);set(r,"phase",Room.Phase.SWITCH);
                Wire next=new Wire();
                check(r.join(next,login)==p && p.usedMask==used && p.liveKey==k-1);
                check(!next.msg.contains("liveKey"));
                int seq=new JSONObject(next.msg).getInt("seq");
                JSONObject press=new JSONObject().put("seq",seq).put("t","press");
                if(used!=0){
                    r.handle(p,press.put("key",1+Integer.numberOfTrailingZeros(used)));
                    check(p.usedMask==used && p.alive);
                }
                r.handle(p,press.put("key",key));
                used|=1<<(key-1);
                r.handle(p,press.put("key",key%6+1));
                check(p.usedMask==used && p.alive==(key!=k));
                if(key==k)check(used==63);
            }
        }
        System.out.println("PASS 8 duel prices and all six live-key positions, reconnect, duplicate and stale inputs");
    }
}
